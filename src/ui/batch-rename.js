// 只根据可编辑的条目推荐规则，应用时始终从原名重新计算。
const batchNumber = /^\s*(?:\d+[.、]|\[\d+\]|\(\d+\)|（\d+）)\s*/u;
const batchShell = /^(?:【(.*)】|\[(.*)\]|「(.*)」|===(.*)===|✦(.*)✦)$/u;
function batchSuggestions(items) {
  const names = items.filter(x => !x.system).map(x => x.name);
  const counts = new Map(), result = [];
  for (const name of names) {
    const prefix = name.match(/^.+?[-－—：:_·/| 】\]]/u)?.[0];
    if (prefix) counts.set(prefix, (counts.get(prefix) || 0) + 1);
  }
  const [prefix,n] = [...counts].sort((a,b) => b[1] - a[1])[0] || [];
  if (n >= Math.max(2, Math.ceil(names.length * .6))) result.push(["head", "去前缀「" + prefix + "」", prefix]);
  if (names.filter(x => /.+@.+/.test(x)).length >= 2) result.push(["cut","去 @署名","@"]);
  if (names.filter(x => batchNumber.test(x)).length >= 2) result.push(["number","去开头序号",true]);
  if (names.filter(x => batchShell.test(x)).length >= 2) result.push(["shell","去外层符号",true]);
  return result.slice(0,3);
}
function batchRule(mode, f) {
  if (mode === "replace") {
    if (!f.find) return name => name;
    const pattern = f.regex ? f.find : f.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(pattern, f.sensitive ? "g" : "gi");
    return name => name.replace(re, f.regex ? f.replace : () => f.replace);
  }
  if (mode === "add") return (name, i) => {
    const num = String((Number(f.start) || 0) + i);
    const seq = f.seq ? num.padStart(f.seq.length - 1, "0") + f.seq.slice(-1) : "";
    return seq + f.pre + name + f.post;
  };
  return name => {
    let value = f.trim ? name.trim() : name;
    if (f.head && value.startsWith(f.head)) value = value.slice(f.head.length);
    if (!f.head && f.sep && value.includes(f.sep)) value = value.slice(value.indexOf(f.sep) + 1);
    if (f.tail && value.endsWith(f.tail)) value = value.slice(0, -f.tail.length);
    if (!f.tail && f.cut && value.includes(f.cut)) value = value.slice(0, value.indexOf(f.cut));
    if (f.trim) value = value.trim();
    if (f.number) value = value.replace(batchNumber, "");
    if (f.shell) value = value.replace(batchShell, (_, a,b,c,d,e) => a ?? b ?? c ?? d ?? e);
    return f.trim ? value.trim() : value;
  };
}
function batchComparison(before, after) {
  if (before === after) return [esc(before),esc(after)];
  // 借用逐行差异算法，按 Unicode 字符标记首尾或中间多处改动。
  let oldHtml = "", newHtml = "";
  for (const [kind, ch] of mergeLineDiff([...before].join("\n"), [...after].join("\n"))) {
    if (kind === "ctx") { oldHtml += esc(ch); newHtml += esc(ch); }
    if (kind === "del") oldHtml += "<del>" + esc(ch) + "</del>";
    if (kind === "add") newHtml += "<ins>" + esc(ch) + "</ins>";
  }
  return [oldHtml, newHtml];
}
async function batchRename(d, ids) {
  const chosen = new Set(ids);
  const items = d.withReadIndex(() => d.order.filter(o => chosen.has(o.identifier) && d.prompt(o.identifier)).map(o => ({
    id: o.identifier, name: d.prompt(o.identifier).name || "", system: d.isMarker(o.identifier)
  })));
  if (!items.length) return toast("没有可改名的条目");
  const rev = d.rev, fixes = new Map(), suggestions = batchSuggestions(items);
  const text = (k,label,attrs = "") => `<label>${label}<input class="pa-input" data-br="${k}" autocomplete="off" ${attrs}></label>`;
  const select = (k,label,opts,none = "不处理") => `<label>${label}<select class="pa-select" data-br="${k}"><option value="">${none}</option>${opts.map(v => `<option value="${v}">${v === " " ? "空格" : v}</option>`).join("")}</select></label>`;
  const check = (k,label,on = false) => `<label class="pa-inline-check"><input data-br="${k}" type="checkbox" ${on ? "checked" : ""}>${label}</label>`;
  const body = el(`<div class="pa-br">
    <div class="pa-br-controls">
      ${suggestions.length ? `<div class="pa-br-tools pa-br-quick"><small>快捷识别</small>${suggestions.map(([key,label]) => `<button type="button" class="pa-btn pa-btn-s" data-quick="${key}">${esc(label)}</button>`).join("")}</div>` : ""}
      <div class="pa-seg" aria-label="改名规则">${[["strip","去头去尾"],["replace","查找替换"],["add","加前后缀"]].map(([k,v]) => `<button type="button" data-mode="${k}">${v}</button>`).join("")}</div>
      <div class="pa-br-fields" data-fields="strip">
        ${text("head","去开头文本")}${select("sep","或删到分隔符",["-","：",":"," "])}
        ${text("tail","去结尾文本")}${select("cut","或从符号截断到尾",["@","（","(","-"])}
        <div class="pa-br-tools">${check("number","去开头序号")}${check("shell","去外层符号")}${check("trim","清首尾空格",true)}</div>
      </div>
      <div class="pa-br-fields" data-fields="replace">
        ${text("find","查找内容")}${text("replace","替换为",'placeholder="留空删除"')}
        <div class="pa-br-tools">${check("regex","正则模式（支持 $1）")}${check("sensitive","区分大小写")}</div>
      </div>
      <div class="pa-br-fields" data-fields="add">
        ${text("pre","添加前缀")}${text("post","添加后缀")}${select("seq","开头序号",["01.","1.","01-","1-"],"不加序号")}${text("start","起始编号",'type="number" min="0" step="1" value="1"')}
      </div>
      <div class="pa-br-error" role="alert" hidden></div>
    </div>
    <div class="pa-br-top"><b aria-live="polite"></b><div class="pa-br-tools">${items.some(x => x.system) ? check("system","含系统条") : ""}${check("only","只看改动")}<button type="button" class="pa-link" data-reset>重置</button></div></div>
    <div class="pa-br-list"></div>
  </div>`);
  const fields = [...body.querySelectorAll("[data-br]")], list = body.querySelector(".pa-br-list");
  const field = k => body.querySelector('[data-br="' + k + '"]');
  const error = body.querySelector(".pa-br-error");
  let mode = "strip", button, changes, editing = -1;
  const paint = () => {
    const f = Object.fromEntries(fields.map(x => [x.dataset.br, x.type === "checkbox" ? x.checked : x.value]));
    for (const b of body.querySelectorAll("[data-mode]")) b.classList.toggle("on", b.dataset.mode === mode);
    for (const box of body.querySelectorAll("[data-fields]")) box.hidden = box.dataset.fields !== mode;
    for (const [key,,v] of suggestions) body.querySelector('[data-quick="' + key + '"]').setAttribute("aria-pressed", String(mode === "strip" && f[key] === v && !(key === "cut" && f.tail)));
    field("sep").disabled = !!f.head;
    field("cut").disabled = !!f.tail;
    field("start").disabled = !f.seq;
    body.querySelector("[data-reset]").hidden = !fixes.size && mode === "strip" && fields.every(x => x.type === "checkbox" ? x.checked === x.defaultChecked : x.value === (x.defaultValue || ""));
    let rule, invalid = "";
    try {
      if (mode === "add" && f.seq && (!f.start || !field("start").validity.valid || !Number.isSafeInteger(Number(f.start)))) throw new Error("请输入非负整数");
      rule = batchRule(mode, f);
    } catch (e) { invalid = mode === "replace" ? "正则有误：" + e.message : e.message; }
    error.hidden = !invalid;
    error.textContent = invalid;
    field("find").setAttribute("aria-invalid", String(mode === "replace" && !!invalid));
    const counts = new Map();
    const count = name => counts.set(name, (counts.get(name) || 0) + 1);
    for (const p of d.preset.prompts) if (!chosen.has(p.identifier)) count(p.name);
    let index = 0, skipped = 0, empty = 0, dup = 0;
    const rows = items.map((x,i) => {
      const skip = x.system && !f.system;
      const result = skip || !rule ? x.name : fixes.get(i) ?? rule(x.name, index);
      if (skip) skipped++; else index++;
      const blank = !skip && !result.trim();
      if (blank) empty++;
      const name = blank ? x.name : result;
      count(name);
      return { ...x, i, old: x.name, name, skip, blank, changed: x.name !== name };
    });
    changes = rows.filter(x => x.changed);
    const html = [];
    for (const { i, old, name, skip, blank, changed } of rows) {
      const duplicate = changed && counts.get(name) > 1;
      if (duplicate) dup++;
      if (f.only && !changed && i !== editing) continue;
      const [a,b] = batchComparison(old, name);
      const notes = [skip ? "系统条跳过" : blank ? "结果为空，保持原名" : "", duplicate && "重名", !skip && fixes.has(i) && "已微调"].filter(Boolean);
      html.push(`<div class="pa-br-row" data-br-row="${i}"><div><div>${a}</div><div>→ ${b}</div><small>${notes.join(" · ")}</small></div>
        <button type="button" class="pa-icon-btn" data-tune="${i}" aria-label="微调${esc(old)}" ${skip ? "disabled" : ""}>${ICON.pencil}</button>
        ${editing === i && !skip ? `<div class="pa-br-tune"><input class="pa-input" aria-label="微调名称" value="${esc(fixes.get(i) ?? name)}"><button class="pa-link" data-fix>确定</button><button class="pa-link" data-restore>还原</button></div>` : ""}</div>`);
    }
    list.innerHTML = html.join("") || '<p class="pa-empty">暂无改动</p>';
    body.querySelector(".pa-br-top b").textContent = [`共 ${items.length} 条`,`将改 ${changes.length} 条`,empty && `空名保留 ${empty} 条`, skipped && `跳过系统条 ${skipped}`, dup && `重名 ${dup} 条`].filter(Boolean).join(" · ");
    button.disabled = !!invalid || !changes.length || editing !== -1;
    button.textContent = `应用改名（${changes.length}）`;
  };
  body.addEventListener("input", e => { if (e.target.matches("[data-br]") && e.target.tagName !== "SELECT" && e.target.type !== "checkbox") paint(); });
  body.addEventListener("change", e => { if (e.target.matches("select[data-br], input[type=checkbox][data-br]")) { editing = -1; paint(); } });
  body.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode) mode = b.dataset.mode;
    else if (b.dataset.quick) {
      const [k,,v] = suggestions.find(x => x[0] === b.dataset.quick);
      const input = field(k);
      mode = "strip";
      if (k === "cut") field("tail").value = "";
      if (input.type === "checkbox") input.checked = !input.checked;
      else input.value = b.getAttribute("aria-pressed") === "true" ? "" : v;
    } else if (b.hasAttribute("data-reset")) {
      fixes.clear();
      mode = "strip";
      for (const x of fields) {
        if (x.type === "checkbox") x.checked = x.defaultChecked;
        else x.value = x.defaultValue || "";
      }
    } else if (b.dataset.tune != null) {
      editing = editing === Number(b.dataset.tune) ? -1 : Number(b.dataset.tune);
      paint();
      list.querySelector(".pa-br-tune input")?.focus();
      return;
    } else if (b.hasAttribute("data-fix")) fixes.set(editing, list.querySelector(".pa-br-tune input").value);
    else if (b.hasAttribute("data-restore")) fixes.delete(editing);
    else return;
    editing = -1;
    paint();
  });
  const ok = await sheet({ title: "批量改名", body, wide: true, cls: "pa-sheet-br", noFocus: true, guardDirty: true,
    onMount(w) { button = w.querySelector(".pa-btn-primary"); paint(); },
    actions: [{ label: "取消", value: null }, { label: "应用改名", kind: "primary", value: true,
      validate() {
        if (drafts.get(d.name) !== d || d.rev !== rev) { toast("预设已变化，请重新打开批量改名", "warning"); return false; }
        return !button.disabled && !!changes.length;
      } }]
  });
  if (!ok) return;
  mutate(d, "批量改名", draft => {
    const prompts = draft.promptMap();
    for (const x of changes) prompts.get(x.id).name = x.name;
  });
  toast(`已改名 ${changes.length} 条，可撤销`, "success");
}
