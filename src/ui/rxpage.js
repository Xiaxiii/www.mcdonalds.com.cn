// 2.12.0 预设 → 正则：开关预设、角色卡、全局三处的正则，可搜索。2.12.4 点行或眼睛编辑：名称、查找、替换、修剪、作用于、改哪里、宏、深度；可删除。
// 预设的正则走预设的草稿（自动保存、可撤销）；角色卡的写回角色卡；全局的写回酒馆设置。
var RX_PLACE = { 1: "用户输入", 2: "AI 输出", 3: "快捷命令", 5: "世界书", 6: "推理" };
function regexSubgroups(d, rules, kind = "preset", ci) {
  const scope = kind === "char" ? "scoped:" + ci?.avatar : kind === "global" ? "global" : "preset:openai:" + d?.name;
  return regexScopeGroups(rules, scope, ctx().extensionSettings, d?.preset?.extensions?.baibaiToolkit?.regexGroups);
}
// 编辑一条正则。返回新的字段（保留原有的其他字段），取消返回 null，删除返回 "delete"
var RX_SUB = [[0, "不替换"], [1, "原样替换"], [2, "转义后替换"]];
function rxScopeNote(md, pr) {
  const s = presetRegexRuleScope({ markdownOnly: md, promptOnly: pr });
  return md || pr ? `现在：${s}` : `现在：${s}，直接改聊天记录里的原文`;
}
// 2.12.15 表单单独拿出来：手机上放进弹窗，宽屏放在列表右边的编辑栏
function regexEditForm(rule) {
  const place = new Set(Array.isArray(rule.placement) ? rule.placement : []);
  const sub = rule.substituteRegex === true ? 1 : Number(rule.substituteRegex) || 0;
  const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? String(v) : "";
  const body = el(`<div class="pa-form pa-rx-form">
      <label class="pa-field"><span>名称</span><input class="pa-input" data-x="name" autocomplete="off" value="${esc(rule.scriptName || "")}" aria-describedby="pa-rx-name-err"></label>
      <small class="pa-field-err" id="pa-rx-name-err" data-err="name" hidden></small>
      <label class="pa-field"><span>查找</span><textarea class="pa-input pa-rx-ta" data-x="find" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no" placeholder="/内容/g" aria-describedby="pa-rx-find-help pa-rx-find-err">${esc(rule.findRegex || "")}</textarea></label>
      <small class="pa-hint pa-rx-help" id="pa-rx-find-help">写成 /内容/标志，例如 /&lt;状态&gt;([\\s\\S]*?)&lt;\\/状态&gt;/g；不带斜杠时整段当作正则。</small>
      <small class="pa-field-err" id="pa-rx-find-err" data-err="find" hidden></small>
      <label class="pa-field"><span>替换为</span><textarea class="pa-input pa-rx-ta" data-x="replace" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no" placeholder="留空：删掉匹配到的内容" aria-describedby="pa-rx-rep-help">${esc(rule.replaceString || "")}</textarea></label>
      <small class="pa-hint pa-rx-help" id="pa-rx-rep-help">$1 是第一个括号里的内容，{{match}} 是整段匹配。</small>
      <label class="pa-field"><span>修剪掉（每行一个）</span><textarea class="pa-input pa-rx-ta" data-x="trim" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no">${esc((Array.isArray(rule.trimStrings) ? rule.trimStrings : []).join("\n"))}</textarea></label>
      <fieldset class="pa-rx-set" aria-describedby="pa-rx-place-err"><legend>作用于</legend>
        <div class="pa-rx-checks">${Object.entries(RX_PLACE).map(([k, l]) => `<label class="pa-inline-check"><input type="checkbox" data-place="${k}" ${place.has(Number(k)) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
        <small class="pa-field-err" id="pa-rx-place-err" data-err="place" hidden></small>
      </fieldset>
      <fieldset class="pa-rx-set"><legend>改哪里</legend>
        <div class="pa-rx-checks"><label class="pa-inline-check"><input type="checkbox" data-x="md" ${rule.markdownOnly ? "checked" : ""}><span>只改显示</span></label><label class="pa-inline-check"><input type="checkbox" data-x="pr" ${rule.promptOnly ? "checked" : ""}><span>只改发给模型的内容</span></label></div>
        <small class="pa-hint" data-x="scope">${esc(rxScopeNote(!!rule.markdownOnly, !!rule.promptOnly))}</small>
      </fieldset>
      <div class="pa-item-ctl pa-rx-more">
        <label class="pa-field"><span>查找里的宏</span><select class="pa-select" data-x="sub">${RX_SUB.map(([k, l]) => `<option value="${k}" ${sub === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="pa-field"><span>最小深度</span><input class="pa-input" type="number" min="-1" inputmode="numeric" autocomplete="off" data-x="min" placeholder="不限" value="${num(rule.minDepth)}"></label>
        <label class="pa-field"><span>最大深度</span><input class="pa-input" type="number" min="0" inputmode="numeric" autocomplete="off" data-x="max" placeholder="不限" value="${num(rule.maxDepth)}"></label>
      </div>
      <label class="pa-inline-check"><input type="checkbox" data-x="edit" ${rule.runOnEdit ? "checked" : ""}><span>编辑消息时也运行</span></label>
    </div>`);
  const q = (k) => body.querySelector(`[data-x=${k}]`);
  // 2.15.9 框宽变了、字体晚到也重量（见 autoGrow），长正则不再被裁掉末尾几行
  body.querySelectorAll(".pa-rx-ta").forEach((ta) => autoGrow(ta));
  const paintScope = () => { q("scope").textContent = rxScopeNote(q("md").checked, q("pr").checked); };
  q("md").addEventListener("change", paintScope);
  q("pr").addEventListener("change", paintScope);
  const setErr = (k, msg) => {
    const e = body.querySelector(`[data-err=${k}]`);
    e.hidden = !msg;
    e.textContent = msg || "";
    const field = k === "name" ? q("name") : k === "find" ? q("find") : null;
    if (field) { if (msg) field.setAttribute("aria-invalid", "true"); else field.removeAttribute("aria-invalid"); }
  };
  const depth = (v) => { const t = String(v).trim(); if (!t) return null; const n = Math.floor(Number(t)); return Number.isFinite(n) ? n : null; };
  const read = () => {
    const placement = [...body.querySelectorAll("[data-place]")].filter((x) => x.checked).map((x) => Number(x.dataset.place));
    return {
      ...rule,
      scriptName: q("name").value.trim(),
      findRegex: q("find").value,
      replaceString: q("replace").value,
      trimStrings: q("trim").value.split("\n").map((x) => x.trim()).filter(Boolean),
      placement,
      markdownOnly: q("md").checked,
      promptOnly: q("pr").checked,
      runOnEdit: q("edit").checked,
      substituteRegex: Number(q("sub").value) || 0,
      minDepth: depth(q("min").value),
      maxDepth: depth(q("max").value)
    };
  };
  // 名称、查找必填，查找要能被酒馆解析，至少作用于一处；有错时写在对应的框下面，焦点移到第一个错处
  const validate = () => {
    const v = read();
    const errs = [];
    setErr("name", v.scriptName ? "" : (errs.push(q("name")), "名称不能空着"));
    let findErr = "";
    if (!v.findRegex.trim()) findErr = "查找不能空着";
    else { try { regexFromText(v.findRegex); } catch (e) { findErr = `酒馆解析不了这个正则：${e.message}`; } }
    if (findErr) errs.push(q("find"));
    setErr("find", findErr);
    setErr("place", v.placement.length ? "" : (errs.push(body.querySelector("[data-place]")), "至少选一处，不然这条正则不会运行"));
    softFocus(errs[0]);
    return !errs.length;
  };
  return { body, read, validate };
}
// 2.12.16 onDelete 在窗口关闭前问「删除正则」并删掉：在确认框点「取消」时窗口和填写的内容都还在
// 2.12.17 onCopy：「复制」把表单里现在的内容另存一条（放在这条后面），返回 "copy"
async function regexEditSheet(rule, { onDelete, onCopy, title } = {}) {
  const { body, read, validate } = regexEditForm(rule);
  return sheet({
    title: title || rule.scriptName || "编辑正则", body, wide: true, noFocus: true, guardDirty: true,
    actions: [...onDelete ? [{ label: "删除", kind: "danger-soft", value: "delete", holdDelete: true, validate: async () => !!await onDelete() }] : [],
      ...onCopy ? [{ label: "复制", value: "copy", validate: async () => await validate() && !!await onCopy(read()) }] : [],
      { label: "取消", value: null }, { label: "保存", kind: "primary", value: read, validate }],
    onMount: (w) => {
      const sh = w.querySelector(".pa-sheet");
      sh.classList.add("pa-sheet-rxedit");
      scrollHint(w.querySelector(".pa-sheet-body"), sh);
    }
  });
}
function mountRegexPage(page) {
  const st = { query: "", delMode: false, delSel: new Set() };
  page.innerHTML = `
    <div class="pa-toolbar">
      <div class="pa-picker-slot"></div>
      <button class="pa-icon-btn" data-r="search" aria-label="搜索正则" title="搜索正则">${ICON.search}</button>
      <button class="pa-icon-btn" data-r="add" aria-label="新建或导入正则" title="新建或导入正则">${ICON.plus}</button>
      <button class="pa-icon-btn pa-del" data-r="delmany" aria-label="删除正则" aria-pressed="false" title="多选删除正则">${ICON.trash}</button>
      <div class="pa-findrow pa-qrow pa-morph-q" hidden><div class="pa-morph-box"><svg class="pa-morph-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-find pa-morph-in" type="text" inputmode="search" enterkeyhint="search" autocorrect="off" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="搜索正则名称或查找内容" aria-label="搜索正则"><button type="button" class="pa-morph-clr" data-r="searchclear" aria-label="清空搜索" hidden>×</button></div><button type="button" class="pa-btn pa-btn-s pa-qx pa-morph-cancel" data-r="searchclose">取消</button></div>
    </div>
    <div class="pa-scroll pa-rx-list" role="list" aria-label="正则"></div>
    <div class="pa-selbar pa-delbar pa-rx-delbar pa-delpill" hidden>
      <span class="pa-delpill-ico" aria-hidden="true">0</span>
      <div class="pa-delpill-txt">
        <b class="pa-selcount">已选 0 条</b>
        <small class="pa-delpill-sub">点选下方条目以删除</small>
      </div>
      <div class="pa-delbar-acts">
        <button class="pa-btn pa-btn-s pa-delpill-all" data-rd="all">全选</button>
        <button class="pa-btn pa-btn-s" data-rd="cancel" data-esc-del hidden>取消</button>
        <button class="pa-btn pa-btn-s pa-btn-danger" data-rd="confirm" disabled hidden>删除</button>
      </div>
    </div>
    ${splitterHtml("拖动调整正则列表和编辑栏的宽度")}
    <aside class="pa-editpane pa-rx-pane" aria-label="编辑正则" hidden></aside>`;
  const list = page.querySelector(".pa-rx-list");
  const delBar = page.querySelector(".pa-rx-delbar");
  const paneEl = page.querySelector(".pa-rx-pane");
  paneSplit(page, page.querySelector(":scope > .pa-vsplit"), "rx");
  const search = page.querySelector(".pa-find");
  // 2.12.15 宽屏：点一条正则在右边编辑栏里改，和条目、世界书一样左右两栏
  const wide = () => window.matchMedia?.("(min-width: 1000px)").matches;
  const pane = { kind: null, i: -1, rule: null, form: null, start: "" };
  const paneDirty = () => !!pane.form && JSON.stringify(pane.form.read()) !== pane.start;
  function closePane() {
    pane.kind = null; pane.i = -1; pane.rule = null; pane.form = null;
    paneEl.hidden = true;
    paneEl.innerHTML = "";
    page.classList.remove("pa-edit-open");
    list.querySelectorAll(".pa-rx-row.pa-editing").forEach((x) => x.classList.remove("pa-editing"));
  }
  async function openPane(kind, i, r) {
    if (paneDirty() && !(pane.kind === kind && pane.i === i) && !await confirmBox("放弃未保存的修改", `「${presetRegexRuleName(pane.rule)}」的修改尚未保存。`, "放弃修改", true, "继续编辑")) return;
    const form = regexEditForm({ ...r });
    Object.assign(pane, { kind, i, rule: r, form, start: JSON.stringify(form.read()) });
    paneEl.innerHTML = `<div class="pa-editpane-head"><b></b><button class="pa-icon-btn" data-ep="x" aria-label="关闭编辑栏" title="关闭"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="pa-editpane-body"></div>
      <div class="pa-editpane-foot"><button class="pa-btn pa-btn-danger-soft pa-ep-del pa-hdel" data-ep="del" data-hdel="soft">删除</button><button class="pa-btn" data-ep="copy" title="把现在填的内容另存一条，放在这条后面">复制</button><button class="pa-btn" data-ep="close">取消</button><button class="pa-btn pa-btn-primary" data-ep="save">保存</button></div>`;
    paneEl.querySelector(".pa-editpane-head b").textContent = presetRegexRuleName(r);
    paneEl.querySelector(".pa-editpane-body").append(form.body);
    paneEl.hidden = false;
    page.classList.add("pa-edit-open");
    list.querySelectorAll(".pa-rx-row").forEach((x) => x.classList.toggle("pa-editing", x.dataset.kind === kind && Number(x.dataset.i) === i));
  }
  paneEl.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-ep]")?.dataset.ep;
    if (!a || !pane.form) return;
    if (a === "x" || a === "close") {
      if (paneDirty() && !await confirmBox("放弃未保存的修改", `「${presetRegexRuleName(pane.rule)}」的修改尚未保存。`, "放弃修改", true, "继续编辑")) return;
      return closePane();
    }
    const { kind, i, rule } = pane;
    if (a === "del") {
      if (await remove(kind, i, rule)) closePane();
      return;
    }
    if (a === "copy") {
      if (!await pane.form.validate()) return;
      const at = await duplicate(kind, i, pane.form.read());
      if (at != null) { const cur = ruleOf(kind, at); if (cur) openPane(kind, at, cur); }
      return;
    }
    if (a === "save") {
      if (!await pane.form.validate()) return;
      const next = { ...pane.form.read(), disabled: rule.disabled };
      if (await applyEdit(kind, i, rule, next)) {
        const cur = ruleOf(kind, i);
        if (cur) openPane(kind, i, cur);
        else closePane();
      }
    }
  });
  const picker = presetPicker(page.querySelector(".pa-picker-slot"), (name) => setFocusPreset(name), { use: true });
  // 每段：{ kind, title, rules, note, allow }
  function groups() {
    const out = [];
    let d = null;
    try { d = getDraft(focusPreset()); } catch {}
    if (d) {
      let rules = [], bad = "";
      try { rules = presetRegexList(d); } catch (e) { bad = e.message; }
      const act = presetRegexActivationInfo(d.name);
      const note = bad || (act.extensionDisabled ? "酒馆的正则扩展已停用，这里的开关暂不生效。" : rules.length && !act.allowed ? "酒馆还没允许这个预设的正则，现在都不生效。" : "");
      out.push({ kind: "preset", title: `预设「${d.name}」`, rules, d, note, allow: rules.length && !act.allowed && !act.extensionDisabled && !bad ? "preset" : "", empty: "这个预设没有自带正则。" });
    }
    const ci = currentChar();
    if (ci) {
      const rules = charRegexList(ci);
      out.push({ kind: "char", title: `角色卡「${ci.name}」`, rules, ci, note: rules.length && !charRegexAllowed(ci) ? "酒馆还没允许这张角色卡的正则，现在都不生效。" : "", allow: rules.length && !charRegexAllowed(ci) ? "char" : "", empty: "这张角色卡没有自带正则。" });
    }
    out.push({ kind: "global", title: "全局", rules: globalRegexList(), note: "", allow: "", empty: "还没有全局正则。" });
    return out;
  }
  function hit(rule, q) {
    return !q || presetRegexRuleName(rule).toLowerCase().includes(q) || String(rule?.findRegex || "").toLowerCase().includes(q);
  }
  let displayedRules = new Map();
  const displayedGroups = new Map();
  const displayedRule = (el) => displayedRules.get(el.dataset.kind)?.[Number(el.dataset.i)];
  function render() {
    picker.refresh();
    try { picker.set(focusPreset()); } catch {}
    const q = st.query.trim().toLowerCase();
    const top = list.scrollTop;
    let html = "", shownAny = false;
    const rowHtml = (g, i) => {
      const r = g.rules[i];
      const name = presetRegexRuleName(r);
      const on = !r.disabled;
      const where = (Array.isArray(r.placement) ? r.placement : []).map((p) => RX_PLACE[p]).filter(Boolean);
      const picked = st.delMode && st.delSel.has(r);
      return `<div class="pa-row pa-rx-row${on ? "" : " pa-off"}${!st.delMode && pane.kind === g.kind && pane.i === i ? " pa-editing" : ""}${picked ? " pa-sel" : ""}" data-kind="${g.kind}" data-i="${i}" tabindex="0">
          ${st.delMode ? '<span class="pa-check" aria-hidden="true"></span>' : ""}
          <span class="pa-namebox"><span class="pa-nameline"><span class="pa-name" title="${esc(name)}">${markText(name, q)}</span></span><small class="pa-meta"><span>${esc(presetRegexRuleScope(r))}</span>${where.length ? `<span>${esc(where.join("、"))}</span>` : ""}</small></span>
          ${st.delMode ? "" : `<label class="pa-switch"><input type="checkbox" data-r="toggle" aria-label="开启「${esc(name)}」" ${on ? "checked" : ""}><i></i></label>`}
        </div>`;
    };
    const onCount = (g, idx) => idx.filter((i) => g.rules[i] && !g.rules[i].disabled).length;
    const sections = groups();
    displayedGroups.clear();
    displayedRules = new Map(sections.map((g) => [g.kind, g.rules.slice()]));
    if (st.delSel.size) {
      const live = new Set(sections.flatMap((g) => g.rules));
      for (const r of st.delSel) if (!live.has(r)) st.delSel.delete(r);
    }
    for (const g of sections) {
      const idx = g.rules.map((r, i) => i).filter((i) => g.rules[i] && typeof g.rules[i] === "object" && hit(g.rules[i], q));
      if (q && !idx.length) continue;
      shownAny = shownAny || idx.length > 0;
      const onN = g.rules.filter((r) => r && !r.disabled).length;
      const subs = regexSubgroups(g.d, g.rules, g.kind, g.ci);
      let rows, visN = idx.length;
      if (subs) {
        const shownSet = new Set(idx);
        visN = 0;
        rows = subs.map((sg) => {
          const mine = sg.idx.filter((i) => shownSet.has(i));
          if (!mine.length) return "";
          const prefix = g.d ? g.d.name : g.ci ? "char:" + g.ci.avatar : "global";
          const fk = `${prefix}::${sg.id}`;
          const count = onCount(g, sg.idx);
          const key = String(displayedGroups.size);
          displayedGroups.set(key, { g, idx: sg.idx });
          const col = !q && !foldGet("rx", fk, !sg.collapsed);
          visN += 1 + (col ? 0 : mine.length);
          return `<div class="pa-rx-grp${col ? " pa-collapsed" : ""}" data-fk="${esc(fk)}">
            <div class="pa-rx-ghead">
              <button type="button" data-r="gfold" aria-expanded="${!col}"><span class="pa-icon-btn pa-caret" aria-hidden="true">${ICON.caret}</span><span class="pa-rx-gname">${markText(sg.name, q)}</span><span class="pa-count">${count}/${sg.idx.length}</span></button>
              ${st.delMode ? "" : `<label class="pa-switch pa-rx-gswitch${count && count < sg.idx.length ? " pa-partial" : ""}"><input type="checkbox" data-r="group" data-group="${key}" aria-label="${count ? "关闭" : "开启"}整组「${esc(sg.name)}」" ${count ? "checked" : ""}><i></i></label>`}
            </div>
            <div class="pa-rx-gbody">${mine.map((i) => rowHtml(g, i)).join("")}</div>
          </div>`;
        }).join("");
      } else rows = idx.map((i) => rowHtml(g, i)).join("");
      const note = g.note ? `<p class="pa-gnote pa-gnote-warn">${esc(g.note)}${g.allow ? ` <button class="pa-link" data-r="allow" data-kind="${g.allow}">允许</button>` : ""}</p>` : "";
      const col = !q && !foldGet("rx", g.kind, true);
      html += `<section class="pa-group pa-rx-sec${col ? " pa-collapsed" : ""}" data-kind="${g.kind}">
        <header class="pa-ghead" data-r="fold" role="button" tabindex="0" aria-expanded="${!col}"><span class="pa-icon-btn pa-caret" aria-hidden="true">${ICON.caret}</span><span class="pa-gname">${esc(g.title)}</span>${g.rules.length ? `<span class="pa-count">${onN}/${g.rules.length}</span>` : ""}</header>
        <div class="pa-gbody" style="--n:${Math.max(1, visN)}">${note}${rows || (g.rules.length ? "" : `<p class="pa-gnote">${esc(g.empty)}</p>`)}</div>
      </section>`;
    }
    if (q && !shownAny) html = '<p class="pa-empty">没有匹配的正则</p>';
    list.innerHTML = html;
    list.scrollTop = top;
    paintDelBar();
  }
  function visibleRules() {
    return [...list.querySelectorAll(".pa-rx-row")]
      .filter((r) => !r.closest(".pa-collapsed"))
      .map(displayedRule)
      .filter(Boolean);
  }
  function paintDelBar() {
    const btn = page.querySelector("[data-r=delmany]");
    btn?.classList.toggle("on", st.delMode);
    btn?.setAttribute("aria-pressed", String(st.delMode));
    page.classList.toggle("pa-rx-delmode", st.delMode);
    setActionBar(delBar, st.delMode);
    if (!st.delMode) return syncTrashButton(btn, false);
    list.querySelectorAll(".pa-rx-row").forEach((el2) => {
      const r = displayedRule(el2);
      el2.classList.toggle("pa-sel", !!r && st.delSel.has(r));
    });
    const n = st.delSel.size;
    delBar.querySelector(".pa-selcount").textContent = `已选 ${n} 条`;
    delBar.classList.toggle("has-sel", n > 0);
    const ico = delBar.querySelector(".pa-delpill-ico"); if (ico) ico.textContent = String(n);
    const sub = delBar.querySelector(".pa-delpill-sub"); if (sub) sub.textContent = "长按右上 ✓ 删除";
    const vis = visibleRules();
    const allSel = vis.length > 0 && vis.every((r) => st.delSel.has(r));
    delBar.querySelector("[data-rd=all]").textContent = allSel ? "全不选" : "全选";
    const del = delBar.querySelector("[data-rd=confirm]");
    del.disabled = !n;
    syncTrashButton(btn, !!n);
    del.hidden = true;
    delBar.querySelector("[data-rd=cancel]").hidden = false;
  }
  function setDelMode(on) {
    if (on) {
      const total = groups().reduce((sum, g) => sum + g.rules.filter((r) => r && typeof r === "object").length, 0);
      if (!total) return toast("没有可删的正则");
    }
    // 2.12.17 进多选删除不再自动展开搜索框
    st.delMode = !!on;
    st.delSel.clear();
    if (st.delMode) closePane();
    render();
    replayShown(list, "pa-mode-in", 320); // 2.15.0 勾选圈弹入，不硬切
  }
  function ruleOf(kind, i) {
    if (kind === "preset") { try { return presetRegexList(getDraft(focusPreset()))[i]; } catch { return null; } }
    if (kind === "char") return charRegexList(currentChar())[i];
    return globalRegexList()[i];
  }
  async function writeSwitches(kind, ci, changes) {
    if (kind === "char" && !ci) throw new Error("没有打开角色");
    const editing = ci && pane.kind === kind && charRegexList(ci)[pane.i] === pane.rule ? pane.rule : null;
    await writeRegexSwitches(ci, changes);
    // 有的宿主会替换整个数组。只换编辑目标，不重建表单。
    if (editing && pane.rule === editing && currentChar()?.avatar === ci.avatar) pane.rule = charRegexList(ci)[pane.i];
  }
  async function toggleGroup(input) {
    const { g, idx } = displayedGroups.get(input.dataset.group);
    const on = input.checked, wrap = input.closest(".pa-rx-grp");
    const shown = displayedRules.get(g.kind);
    try {
      if (idx.some(i => ruleOf(g.kind, i) !== shown[i])) throw new Error("正则列表已变动，请重试");
      const changes = idx.filter(i => !!g.rules[i].disabled === on).map(i => [i, on]);
      if (!changes.length) return;
      if (g.d) {
        mutate(g.d, on ? "开启整组正则" : "关闭整组正则", () => {
          for (const [i] of changes) g.rules[i].disabled = !on;
        });
        if (g.d.name === currentPresetName()) for (const [i] of changes) noteRegexDisplay(g.rules[i]);
      } else {
        if (g.ci) list.querySelectorAll('[data-kind="char"] .pa-switch input').forEach(x => x.disabled = true);
        await writeSwitches(g.kind, g.ci, changes);
      }
    } catch (e) {
      toast("修改失败：" + e.message, "error");
    } finally {
      if (wrap.isConnected) render();
      if (document.activeElement === document.body) {
        list.querySelector(`.pa-rx-grp[data-fk="${CSS.escape(wrap.dataset.fk)}"] .pa-rx-gswitch input`)?.focus({ preventScroll: true });
      }
    }
  }
  async function toggle(kind, i, on) {
    try {
      if (kind === "preset") {
        const d = getDraft(focusPreset());
        const rule = presetRegexList(d)[i];
        if (!rule) throw new Error("这条正则已不存在");
        mutate(d, on ? "开启正则" : "关闭正则", (x) => { presetRegexList(x)[i].disabled = !on; });
        if (d.name === currentPresetName()) noteRegexDisplay(rule);
        return;
      } else await writeSwitches(kind, kind === "char" ? currentChar() : null, [[i, on]]);
    } catch (e) {
      toast("修改失败：" + e.message, "error");
    }
    render();
  }
  // 删除一条正则：编辑窗口里的「删除」走这里。预设的可在页头撤销
  // 删掉了返回 true；取消、没删成返回 false
  async function remove(kind, i, r = ruleOf(kind, i)) {
    if (!r) return false;
    const name = presetRegexRuleName(r);
    if (ruleOf(kind, i) !== r) { toast("这条正则已变动，没有删除，请重试", "warning"); return false; }
    try {
      const scopeLabel = kind === "preset" ? `预设「${focusPreset()}」` : kind === "char" ? "角色卡正则" : "全局正则";
      trashAdd("regex", name, { kind, preset: kind === "preset" ? focusPreset() : null, rule: clone(r) }, scopeLabel);
      if (kind === "preset") {
        const d = getDraft(focusPreset());
        mutate(d, "删除正则", (x) => { presetRegexList(x).splice(i, 1); });
        if (d.name === currentPresetName()) noteRegexDisplay(r);
      } else if (kind === "char") await deleteCharRegex(currentChar(), i);
      else deleteGlobalRegex(i);
      toast(`已删除「${name}」，可在「清理 → 最近删除」恢复`, "success");
    } catch (e) {
      toast("删除失败：" + e.message, "error");
      render();
      return false;
    }
    if (kind !== "preset") render();
    return true;
  }
  // 2.12.17 写入一条新正则（新建、复制）：放在 at，返回它的位置；没写成返回 null
  async function insertRule(kind, rule, at) {
    try {
      if (kind === "preset") {
        const d = getDraft(focusPreset());
        mutate(d, "新建正则", (x) => {
          const ext = x.preset.extensions ||= {};
          const list = Array.isArray(ext.regex_scripts) ? ext.regex_scripts : (ext.regex_scripts = []);
          list.splice(at ?? list.length, 0, rule);
        });
        if (d.name === currentPresetName()) noteRegexDisplay(rule);
        at ??= presetRegexList(d).length - 1;
      } else if (kind === "char") {
        const ci = currentChar();
        if (!ci) throw new Error("没有打开角色");
        await insertCharRegex(ci, rule, at);
        at ??= charRegexList(ci).length - 1;
      } else {
        insertGlobalRegex(rule, at);
        at ??= globalRegexList().length - 1;
      }
    } catch (e) {
      toast("保存失败：" + e.message, "error");
      return null;
    }
    if (kind !== "preset") render();
    return at;
  }
  // 复制一条：用表单里现在的内容（没保存的修改也带上），放在原来那条后面
  async function duplicate(kind, i, cur) {
    const copy = { ...structuredClone(cur), id: uid(), scriptName: `${presetRegexRuleName(cur)}（副本）` };
    const at = await insertRule(kind, copy, i + 1);
    if (at != null) toast(`已复制为「${copy.scriptName}」`, "success");
    return at;
  }
  const RX_BLANK = () => ({ id: uid(), scriptName: "", findRegex: "", replaceString: "", trimStrings: [], placement: [2], disabled: false, markdownOnly: false, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
  async function createRule() {
    const where = [];
    try { getDraft(focusPreset()); where.push({ label: "预设", value: "preset" }); } catch {}
    if (currentChar()) where.push({ label: "角色卡", value: "char" });
    where.push({ label: "全局", value: "global" });
    const picked = await new Promise((resolve) => {
      page.querySelector(".pa-inline-createpill")?.remove();
      let curScope = where[0]?.value || "global";
      const pill = el(`<div class="pa-delpill pa-createpill pa-inline-createpill has-scopes">
        <div class="pa-cp-scopes">${where.map((s, idx) => `<button type="button" class="pa-cp-sc${idx === 0 ? " on" : ""}" data-sc="${esc(s.value)}">${esc(s.label)}</button>`).join("")}</div>
        <div class="pa-cp-row">
          <span class="pa-delpill-ico pa-create-ico" aria-hidden="true">${ICON.plus}</span>
          <input class="pa-input pa-create-in" type="text" autocomplete="off" placeholder="正则名称（选填）" maxlength="60">
          <button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-cp="ok">继续</button>
          <button type="button" class="pa-btn pa-btn-s pa-sq" data-cp="cancel" aria-label="取消">✕</button>
        </div>
      </div>`);
      page.append(pill);
      rootEl?.classList.add("pa-selecting");
      const inp = pill.querySelector(".pa-create-in");
      setTimeout(() => inp?.focus(), 20);
      const finish = (v) => { softRemove(pill); rootEl?.classList.remove("pa-selecting"); resolve(v); };
      pill.addEventListener("click", (ev) => {
        const sc = ev.target.closest("[data-sc]")?.dataset.sc;
        if (sc) {
          curScope = sc;
          pill.querySelectorAll("[data-sc]").forEach((b) => b.classList.toggle("on", b.dataset.sc === sc));
          return;
        }
        const act = ev.target.closest("[data-cp]")?.dataset.cp;
        if (act === "cancel") return finish(null);
        if (act === "ok") return finish({ scope: curScope, name: (inp.value || "").trim() });
      });
      inp.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") { ev.stopPropagation(); finish(null); }
        if (ev.key === "Enter") { ev.preventDefault(); finish({ scope: curScope, name: (inp.value || "").trim() }); }
      });
    });
    if (!picked) return;
    const kind = picked.scope;
    const blank = RX_BLANK();
    if (picked.name) blank.scriptName = picked.name;
    const next = await regexEditSheet(blank, { title: "新建正则" });
    if (!next || typeof next !== "object") return;
    const at = await insertRule(kind, next);
    if (at == null) return;
    toast(`已新建「${presetRegexRuleName(next)}」`, "success");
    const ci = kind === "char" ? currentChar() : null;
    if (ci && !charRegexAllowed(ci)) toast("酒馆还没允许这张角色卡的正则，在列表里点「允许」后生效", "warning");
  }
  async function peek(kind, i) {
    const r = ruleOf(kind, i);
    if (!r) return;
    if (wide()) return openPane(kind, i, r);
    const next = await regexEditSheet(r, { onDelete: () => remove(kind, i, r), onCopy: async (cur) => await duplicate(kind, i, cur) != null });
    if (!next || next === "delete" || next === "copy") return;
    return applyEdit(kind, i, r, next);
  }
  // 写回改好的正则。成功返回 true
  async function applyEdit(kind, i, r, next) {
    // 编辑窗口开着时，预设、角色或列表可能变了：按同一个位置再取一次，对不上就不写
    const cur = ruleOf(kind, i);
    if (cur !== r && !(kind === "preset" && cur && cur.id === r.id)) { toast("这条正则已变动，没有保存，请重新打开", "warning"); return false; }
    try {
      if (next === "delete") { await remove(kind, i, r); return false; }
      else {
        if (kind === "preset") {
          const d = getDraft(focusPreset());
          mutate(d, "编辑正则", (x) => { presetRegexList(x)[i] = next; });
          if (d.name === currentPresetName() && (r.markdownOnly || next.markdownOnly)) noteRegexDisplay({ markdownOnly: true });
        } else if (kind === "char") await saveCharRegex(currentChar(), i, next);
        else saveGlobalRegex(i, next);
        toast("已保存", "success");
        if (kind !== "preset") render();
        return true;
      }
    } catch (e) {
      toast("保存失败：" + e.message, "error");
    }
    render();
    return false;
  }
  list.addEventListener("click", (e) => {
    const a = e.target.closest("[data-r]");
    if (e.target.closest(".pa-rx-gswitch")) {
      e.stopPropagation();
      if (a?.dataset.r === "group") void toggleGroup(a);
      return;
    }
    if (a?.dataset.r === "fold") {
      const sec = a.closest(".pa-rx-sec"), opening = sec.classList.contains("pa-collapsed");
      return foldMotion(sec, opening, () => { foldSet("rx", sec.dataset.kind, opening); render(); }, () => list.querySelector(`.pa-rx-sec[data-kind="${CSS.escape(sec.dataset.kind)}"]`));
    }
    if (a?.dataset.r === "gfold") {
      const grp = a.closest(".pa-rx-grp"), opening = grp.classList.contains("pa-collapsed");
      return foldMotion(grp, opening, () => { foldSet("rx", grp.dataset.fk, opening, 400);
        const focused = document.activeElement === a;
        render();
        if (focused) list.querySelector(`.pa-rx-grp[data-fk="${CSS.escape(grp.dataset.fk)}"] [data-r=gfold]`)?.focus({ preventScroll: true }); }, () => list.querySelector(`.pa-rx-grp[data-fk="${CSS.escape(grp.dataset.fk)}"]`));
    }
    if (a?.dataset.r === "allow") {
      if (a.dataset.kind === "preset") allowPresetRegex(focusPreset());
      else { const ci = currentChar(); if (ci) allowCharRegex(ci); }
      toast("已允许，这些正则按各自的开关生效", "success");
      noteRegexDisplay({ markdownOnly: true });
      return render();
    }
    const row = e.target.closest(".pa-rx-row");
    if (!row) return;
    const kind = row.dataset.kind, i = Number(row.dataset.i);
    if (st.delMode) {
      const r = displayedRule(row);
      if (!r) return;
      st.delSel.has(r) ? st.delSel.delete(r) : st.delSel.add(r);
      return paintDelBar();
    }
    if (a?.dataset.r === "toggle") return void toggle(kind, i, a.checked);
    if (e.target.closest(".pa-switch")) return;
    peek(kind, i);
  });
  delBar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-rd]")?.dataset.rd;
    if (!a) return;
    if (a === "cancel") return setDelMode(false);
    if (a === "all") {
      const vis = visibleRules();
      if (vis.length && vis.every((r) => st.delSel.has(r))) vis.forEach((r) => st.delSel.delete(r));
      else vis.forEach((r) => st.delSel.add(r));
      return paintDelBar();
    }
    if (a === "confirm") return void backupSelectedRules();
  });
  function backupSelectedRules() {
    const pick = [];
    for (const g of groups()) for (const r of g.rules) {
      if (r && typeof r === "object" && st.delSel.has(r)) pick.push(r);
    }
    if (!pick.length) return;
    downloadBlob(new Blob([JSON.stringify(pick, null, 2)], { type: "application/json" }), `正则备份-${pick.length}条.json`);
    toast(`已备份 ${pick.length} 条正则`, "success");
  }
  // 原地多选删除选中的正则。预设的可在页头撤销
  async function removeSelected() {
    const pick = [];
    for (const g of groups()) for (const r of g.rules) {
      if (r && typeof r === "object" && st.delSel.has(r)) pick.push({ kind: g.kind, rule: r });
    }
    if (!pick.length) return;
    let n = 0;
    const fail = [];
    for (const item of pick) {
      const scopeLabel = item.kind === "preset" ? `预设「${focusPreset()}」` : item.kind === "char" ? "角色卡正则" : "全局正则";
      trashAdd("regex", presetRegexRuleName(item.rule), { kind: item.kind, preset: item.kind === "preset" ? focusPreset() : null, rule: clone(item.rule) }, scopeLabel);
    }
    for (const kind of ["preset", "char", "global"]) {
      const mine = pick.filter((x) => x.kind === kind);
      if (!mine.length) continue;
      try {
        if (kind === "preset") {
          const d = getDraft(focusPreset());
          const idx = mine.map((x) => presetRegexList(d).indexOf(x.rule)).filter((i) => i >= 0).sort((a, b) => b - a);
          if (!idx.length) continue;
          mutate(d, "删除正则", (x) => { for (const i of idx) presetRegexList(x).splice(i, 1); });
          if (d.name === currentPresetName()) noteRegexDisplay({ markdownOnly: true });
          n += idx.length;
        } else {
          const list2 = kind === "char" ? charRegexList(currentChar()) : globalRegexList();
          const idx = mine.map((x) => list2.indexOf(x.rule)).filter((i) => i >= 0).sort((a, b) => b - a);
          for (const i of idx) {
            if (kind === "char") await deleteCharRegex(currentChar(), i);
            else deleteGlobalRegex(i);
            n++;
          }
        }
      } catch (e) {
        fail.push(e.message);
      }
    }
    if (n < pick.length && !fail.length) fail.push(`${pick.length - n} 条已变动`);
    if (n) toast(`已删除 ${n} 条正则（本地备份留存 ${TRASH_DAYS} 天）`, "success");
    if (fail.length) toast("没删完：" + fail.join("；"), "error");
    setDelMode(false);
  }
  page.addEventListener("pa-rdb-commit", () => void removeSelected(true));
  page.querySelector(".pa-toolbar").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-r]")?.dataset.r;
    if (b === "delmany") return void setDelMode(!st.delMode);
    if (b === "add") {
      const r = await addMenu("正则", [{ label: "＋ 新建正则", value: "new" }], "导入正则文件", e.target.closest("button"));
      if (r?.value === "new") return createRule();
      if (r?.file) { await importFile(r.file, "regex"); render(); }
      return;
    }
    if (b === "searchclear") {
      search.value = "";
      const c = page.querySelector('[data-r="searchclear"]'); if (c) c.hidden = true;
      if (st.query) { st.query = ""; render(); }
      softFocus(search);
      return;
    }
    if (b !== "search" && b !== "searchclose") return;
    const bar = page.querySelector(".pa-toolbar");
    const r = page.querySelector(".pa-findrow");
    const open = b === "search" && r.hidden;
    r.hidden = !open;
    bar.classList.toggle("pa-q-active", open);
    if (!open) {
      search.value = "";
      const c = page.querySelector('[data-r="searchclear"]'); if (c) c.hidden = true;
      if (st.query) { st.query = ""; render(); }
    } else softFocus(search);
  });
  onSearchInput(search, () => { st.query = search.value; render(); });
  const off = onDraftChange((name, kind) => {
    if (name === focusPreset() && kind !== "status" && draftViewVisible(page)) render();
  });
  return { render, destroy: off, onChat: render };
}
