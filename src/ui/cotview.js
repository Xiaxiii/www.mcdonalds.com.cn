var LEVEL = {
  var: ["pa-lv-ok", "变量读到"],
  chain: ["pa-lv-ok", "间接读到"],
  mention: ["pa-lv-maybe", "文字提及"],
  none: ["pa-lv-none", "未提及"]
};
async function repairAllVariables(d, manual = {}) {
  const version = d.rev;
  const work = new Draft(d.name, d.toPreset());
  const normalized = applyWrapperNormalization(work);
  const issues = analyze(work, manual).issues.filter((i) => i.kind === "dead" || i.kind === "cotfrag");
  const keys = [...new Set(issues.map((i) => i.varName))];
  const plans = [], skipped = [];
  for (const key of keys) {
    try { plans.push(variableRepairPlan(work, key, manual)); }
    catch (e) { skipped.push({ key, reason: e.message }); }
  }
  if (!keys.length && !normalized.length) return toast("未发现可自动补读的变量");
  const byAnchor = new Map();
  for (const plan of plans) {
    if (!byAnchor.has(plan.last)) byAnchor.set(plan.last, []);
    byAnchor.get(plan.last).push(plan);
  }
  const nm = (id) => esc(work.prompt(id)?.name || id);
  // 先列出要改什么，确认后再改
  const can = plans.length || normalized.length;
  const body = el(`<div>
    ${normalized.length ? `<h3 class="pa-h">整理外层包裹（${normalized.length}）</h3><ul class="pa-notes">${normalized.map((x) => `<li>「${nm(x.id)}」去掉没人读取的外层 {{setvar::${esc(x.outer.name)}}}，保留里面的写入</li>`).join("")}</ul>` : ""}
    ${byAnchor.size ? `<h3 class="pa-h">新增读取条目（${byAnchor.size}）</h3><ul class="pa-notes">${[...byAnchor].map(([last, list]) => `<li>在「${nm(last)}」之后新增「变量读取 · ${esc(list.map((p) => p.name).join("、"))}」，正文：${esc(list.map((p) => p.macro).join(" "))}</li>`).join("")}</ul>` : ""}
    ${skipped.length ? `<h3 class="pa-h">不自动修改，需人工核对（${skipped.length}）</h3>${skipped.map((x) => `<div class="pa-card"><b>${esc(x.key)}</b><p>${esc(x.reason)}</p></div>`).join("")}` : ""}
    <p class="pa-hint">仅补缺失的读取、整理可确认的多余包裹。计数、思维链片段、脚本/条件和执行顺序需人工核对。修改后可在页头撤销。</p></div>`);
  const ok = await sheet({ title: "修复变量问题", place: "center", cls: "pa-sheet-repair", body, noFocus: true, actions: can ? [{ label: "取消", value: false }, { label: "修改", kind: "primary", value: true }] : [{ label: "知道了", kind: "primary", value: false }] });
  if (!ok) return;
  if (drafts.get(d.name) !== d || d.rev !== version) return toast("预设已变化，请重新打开修复方案", "warning");
  mutate(d, "修复变量问题", (x) => {
    applyWrapperNormalization(x);
    for (const [last, list] of byAnchor) {
      x.insertPrompts([{ prompt: {
        identifier: uid(), name: "变量读取 · " + list.map((p) => p.name).join("、"),
        content: list.map((p) => p.macro).join("\n"), role: "system",
        system_prompt: false, marker: false, injection_position: 0, injection_depth: 4, injection_order: 100
      }, enabled: true }], { after: last }, x.groupOf(last));
    }
  });
  toast(`已修改：整理包裹 ${normalized.length} 个，新增读取 ${byAnchor.size} 条`, "success");
}

// 手动身份、文字关联和添加一行共用搜索列表，确认前只改临时选择。
function cotEntryLabel(d, id, index) {
  const group = d.group(d.groupOf(id))?.name || "未分组";
  return `${d.prompt(id)?.name || id} · ${group} · #${index + 1}`;
}
async function chooseCotEntries(d, mode, source = null, current = null) {
  const multi = mode === "mark", link = mode === "link";
  const a = analyze(d), cots = new Set(a.cotIds);
  const cov = a.coverage.get(source), auto = cov?.auto || cov;
  const selected = new Set();
  const rows = d.withReadIndex(() => d.order.flatMap(({ identifier: id }, i) => {
    const p = d.prompt(id), cot = cots.has(id), active = d.isActive(id);
    if (id === source || !p || d.isMarker(id)) return [];
    if (multi ? cot || !active : link ? !cot : p.content != null && typeof p.content !== "string") return [];
    const disabled = multi && !String(p.content || "").trim();
    const hit = link && a.mentionFor(source, id);
    const note = disabled ? "正文为空，无法指定" : link ? hit ? `匹配 ${hit.via}` : "未检测到对应文字" : multi ? "" : !active ? "已关闭" : cot ? "思维链" : "普通条目";
    const label = cotEntryLabel(d, id, i);
    return [{ id, label, note, disabled, rank: link ? Number(!hit) : Number(!cot) + Number(!active) }];
  }).sort((x, y) => x.rank - y.rank));
  if (current && rows.some((r) => r.id === current)) selected.add(current);
  const info = link ? `<div>当前条目 · ${esc(d.prompt(source)?.name || source)}</div>
    <div>自动识别 · ${auto?.cot ? esc(auto.via) + " → " + esc(d.prompt(auto.cot)?.name || auto.cot) : "未提及"}</div>
    <p class="pa-hint">仅修改插件中的关联，不会修改任何条目的正文。</p>` : "";
  const body = el(`<div class="pa-form pa-cot-choices">${info}
    <input class="pa-input" type="search" aria-label="搜索条目名称或分组" placeholder="搜索条目名称或分组">
    <div class="pa-cot-options" role="group" aria-label="候选条目">${rows.map((r) => `<label class="pa-cot-option">
      <input type="${multi ? "checkbox" : "radio"}" name="cot-choice" value="${esc(r.id)}" ${selected.has(r.id) ? "checked" : ""} ${r.disabled ? "disabled" : ""}>
      <span>${esc(r.label)}<small class="pa-dim">${esc(r.note)}</small></span></label>`).join("")}
      <p class="pa-hint" ${rows.length ? "hidden" : ""}>没有可选条目</p>
    </div></div>`);
  const options = [...body.querySelectorAll(".pa-cot-option")];
  body.querySelector("input[type=search]").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    options.forEach((o, i) => { o.hidden = !rows[i].label.toLowerCase().includes(q); });
    body.querySelector(".pa-cot-options p").hidden = options.some((o) => !o.hidden);
  });
  const validate = () => {
    const fresh = analyze(d);
    const ok = selected.size && drafts.get(d.name) === d && d.withReadIndex(() => [...selected].every((id) =>
      multi ? d.isActive(id) && !d.isMarker(id) && !fresh.cotIds.includes(id) && String(d.prompt(id)?.content || "").trim()
        : link ? fresh.cotIds.includes(id) && ["mention", "none"].includes(fresh.coverage.get(source)?.level)
        : canWriteHook(d, id) && id !== source));
    if (!ok) toast("条目已变化，请重新选择", "warning");
    return !!ok;
  };
  return sheet({ title: multi ? "手动指定思维链" : link ? "修改文字提及关联" : "添加到条目",
    body, wide: true, noFocus: true, onMount: (w) => {
      const btn = w.querySelector(".pa-sheet-actions .pa-btn-primary");
      const paint = () => {
        btn.disabled = !selected.size;
        if (multi) btn.textContent = `确认指定 ${selected.size} 项`;
      };
      body.addEventListener("change", ({ target }) => {
        if (target.name !== "cot-choice") return;
        if (!multi) selected.clear();
        if (target.checked) selected.add(target.value);
        else selected.delete(target.value);
        paint();
      });
      paint();
    }, actions: [
      ...(link && (cov?.manual || cov?.invalid) ? [{ label: "恢复自动识别", value: false }] : []),
      { label: "取消", value: null },
      { label: link ? "保存关联" : "确认", kind: "primary", validate, value: () => multi ? [...selected] : [...selected][0] }
    ] });
}

function hookPreview(h) {
  const at = textHookPosition(h);
  const where = at.after ? `在「${at.after}」之后` : at.close ? `在 ${at.close} 之前` : "在正文末尾";
  return `${where}\n${h.line}`;
}
function hookFields(d, h, stitch = false) {
  const label = cotEntryLabel(d, h.cotId, d.order.findIndex((o) => o.identifier === h.cotId));
  return `<div class="pa-field pa-field-wide"><span>添加到条目</span>
    <button type="button" class="pa-btn pa-cot-target" aria-haspopup="dialog" data-text-target="${esc(h.cotId)}">${esc(label)} ▾</button></div>
    <label class="pa-field pa-field-wide"><span>添加内容</span><input class="pa-input" ${stitch ? 'data-c="hq"' : 'data-h="q"'} value="${esc(h.question)}"></label>
    <div class="pa-cot-preview" data-text-preview>${esc(hookPreview(h))}</div>
    <small class="pa-hint">本次只写入所选条目。${!h.active ? "条目已关闭，不会自动开启。" : ""}${!h.isCot && h.active ? "只添加文字，不会将它指定为思维链。" : ""}</small>`;
}
function editHookQuestion(h, value, box) {
  h.question = value;
  h.line = h.prefix + value.trim().replace(/[\r\n]+/g, " ");
  box.querySelector("[data-text-preview]").textContent = hookPreview(h);
}
async function addTextHook(d, id, h) {
  const p = d.prompt(id), source = p.content;
  const plan = (target) => planHook(d, { after: id }, d.groupOf(id), { content: p.content, name: p.name, selfId: id }, { textTarget: target, question: h.question });
  const body = el(`<div class="pa-form">${hookFields(d, h)}</div>`);
  body.addEventListener("input", (e) => editHookQuestion(h, e.target.value, body));
  body.addEventListener("click", async (e) => {
    if (!e.target.closest("[data-text-target]")) return;
    const target = await chooseCotEntries(d, "write", id, h.cotId);
    if (!target) return;
    const next = plan(target);
    if (next.mode !== "text") return toast(next.text, "warning");
    h = next;
    body.innerHTML = hookFields(d, h);
  });
  const validate = () => {
    const err = textHookError(d, h);
    if (err) { toast(err, "warning"); return false; }
    const now = plan(h.cotId);
    if (drafts.get(d.name) !== d || !d.isActive(id) || d.prompt(id)?.content !== source || now.mode !== "text" || now.line !== h.line || now.needle !== h.needle || now.isCot !== h.isCot) {
      toast("条目已变化，请重新打开预览", "warning");
      return false;
    }
    return true;
  };
  const ok = await sheet({ title: `将「${p.name}」接入思维链`, body, wide: true, noFocus: true, actions: [
    { label: "取消", value: null }, { label: "用变量接入", value: "var" },
    { label: "确认添加", kind: "primary", validate, value: true }
  ] });
  if (ok === "var") return varHookDialog(d, id, { cotId: h.isCot ? h.cotId : null });
  if (!ok) return;
  mutate(d, `添加一行：${p.name}`, (x) => applyHook(x, h));
  toast(`已添加到「${d.prompt(h.cotId).name}」`, "success");
}

async function hookExistingDialog(d, id) {
  const p = d.prompt(id);
  if (!p) return;
  const gid = d.groupOf(id);
  const plan0 = planHook(d, { after: id }, gid, { content: p.content, name: p.name, selfId: id });
  if (plan0.status !== "hook") {
    await sheet({ place: "center", title: p.name, body: `<p class="pa-p">${esc(plan0.text)}</p>`, actions: [{ label: "确定", value: true }] });
    return;
  }
  if (plan0.mode === "text") return addTextHook(d, id, plan0);
  const initId = findInitEntry(d);
  const cotName = esc(d.prompt(plan0.cotId)?.name || "");
  let how;
  if (plan0.mode === "append") how = `<label class="pa-field"><span>追加的内容</span><input class="pa-input" data-h="q" value="${esc(plan0.question)}"></label>
      <p class="pa-hint">「${esc(p.name)}」末尾添加 {{addvar::${esc(plan0.varName)}::内容}}。思维链已读取该变量，不改动。</p>`;
  else how = `<label class="pa-field"><span>问句变量</span><input class="pa-input" data-h="v" value="${esc(plan0.varName)}"></label>
      <label class="pa-field"><span>思维链中的问句</span><input class="pa-input" data-h="q" value="${esc(plan0.question)}"></label>
      <p class="pa-hint">「${esc(p.name)}」末尾添加 {{setvar::变量::问句}}；${initId ? `「${esc(d.prompt(initId)?.name)}」中添加一行清空` : "未找到初始化条目，不添加清空"}；「${cotName}」中${plan0.anchorVar ? `在 {{getvar::${esc(plan0.anchorVar)}}} 之后` : ""}添加一行读取。${plan0.removeRange ? "沿用条目里原有的问句。" : ""}</p>`;
  const body = el(`<div class="pa-form"><p class="pa-p">${esc(plan0.text)}。</p>${(plan0.warns || []).map((w) => `<p class="pa-warn">${esc(w)}</p>`).join("")}${how}</div>`);
  const ok = await sheet({ title: `将「${p.name}」接入思维链`, place: "center", body, wide: true, actions: [{ label: "取消", value: null }, { label: "接入", kind: "primary", value: (w) => ({ v: (w.querySelector("[data-h=v]")?.value || "").replace(/[{}:：\s]/g, ""), q: (w.querySelector("[data-h=q]")?.value || "").trim() }) }] });
  if (!ok) return;
  const plan = planHook(d, { after: id }, gid, { content: p.content, name: p.name, selfId: id }, { varName: ok.v && ok.v !== plan0.varName ? ok.v : void 0, question: ok.q || void 0 });
  if (plan.status !== "hook") return toast(plan.text);
  if (plan.clash) return toast(`变量「${plan.varName}」在预设中已有其他用途，请更换名称`, "warning");
  mutate(d, `接入思维链：${p.name}`, (x) => {
    const q = x.prompt(id);
    q.content = contentWithHook(q.content, plan);
    applyHook(x, plan);
  });
  toast(`已接入「${d.prompt(plan.cotId)?.name}」`, "success");
}
// 2.11.29 取消接入：列出要去掉的几处，确认后去掉，可在页头撤销
async function unhookDialog(d, id, manual = {}) {
  const p = d.prompt(id);
  const plan = p ? planUnhook(d, id, manual) : null;
  if (!plan) return toast("这一条不是用变量接入的，没有可去掉的读取", "warning");
  const nm = (x) => esc(d.prompt(x)?.name || x);
  const code = (t) => `<code>${esc(t.length > 64 ? `${t.slice(0, 60)}…}}` : t)}</code>`;
  const g = plan.scope === "global" ? "global" : "";
  const items = [`<li>「${nm(id)}」：去掉 ${plan.writes.map(code).join("、")}</li>`];
  if (plan.cotIds.length) items.push(`<li>${plan.cotIds.map((x) => `「${nm(x)}」`).join("")}：去掉读取 ${code(`{{get${g}var::${plan.name}}}`)}</li>`);
  if (plan.initId) items.push(`<li>「${nm(plan.initId)}」：去掉清空 ${code(`{{set${g}var::${plan.name}::}}`)}</li>`);
  const shared = plan.others.length ? `<p class="pa-hint">${plan.others.slice(0, 3).map((x) => `「${nm(x)}」`).join("")}${plan.others.length > 3 ? ` 等 ${plan.others.length} 条` : ""}也写入变量「${esc(plan.name)}」，思维链的读取和清空保留。</p>` : "";
  const ok = await sheet({ place: "center", title: `取消接入「${p.name}」`, body: `<ul class="pa-notes pa-unhook">${items.join("")}</ul>${shared}<p class="pa-hint">去掉后可在页头撤销。</p>`, actions: [{ label: "保留", value: false }, { label: "取消接入", kind: "danger", value: true }] });
  if (!ok) return;
  mutate(d, `取消接入思维链：${p.name}`, (x) => applyUnhook(x, plan));
  toast(`已取消接入「${p.name}」`, "success");
}
// 思维链各行做成「放在哪一行之后」的选项；值是插在第几行之前
function cotLineOptions(content) {
  const lines = String(content || "").split("\n");
  return `<option value="0">（最前面）</option>` + lines.map((l, i) => `<option value="${i + 1}">${i + 1}. ${esc(l.trim().slice(0, 40) || "（空行）")}</option>`).join("");
}
// 2.11.19 用变量接入：条目末尾写入问句变量，所选思维链在选定的行读取，初始化条目每轮清空（没有就在最前面新建）。
// 思维链已用变量读取附近条目时，沿用它的写法（多选一、追加、编号变量名、照邻居的问句）
async function varHookDialog(d, id, { cotId = null } = {}) {
  const p = d.prompt(id);
  if (!p) return;
  const version = d.rev;
  const gid = d.groupOf(id);
  const item = { content: p.content, name: p.name, selfId: id };
  const cotIds = analyze(d).cotIds.filter((x) => x !== id);
  // 变量名、问句改过就按填的来；没改过的跟着所选思维链和行重新生成
  const st = { cot: cotId && cotIds.includes(cotId) ? cotId : null, line: null, v: "", q: "", vTouched: false, qTouched: false };
  const planNow = () => planHook(d, { after: id }, gid, item, { viaVar: true, cotId: st.cot, line: st.line, varName: st.vTouched && st.v || void 0, question: st.qTouched && st.q || void 0 });
  let plan = planNow();
  if (plan.status !== "hook") {
    await sheet({ place: "center", title: p.name, body: `<p class="pa-p">${esc(plan.text)}</p>`, actions: [{ label: "确定", value: true }] });
    return;
  }
  st.cot = plan.cotId;
  const nm = (x) => esc(d.prompt(x)?.name || x);
  const body = el(`<div class="pa-form pa-varhook">
    <div data-k="head"></div>
    <label class="pa-field"><span>思维链</span><select class="pa-input" data-k="cot">${cotIds.map((x) => `<option value="${esc(x)}">${nm(x)}</option>`).join("")}</select></label>
    <label class="pa-field" data-own><span>放在哪一行之后</span><select class="pa-input" data-k="line"></select></label>
    <label class="pa-field" data-own><span>问句变量</span><input class="pa-input" data-h="v" name="varName" autocomplete="off" spellcheck="false" translate="no" aria-describedby="pa-err-varhook"><small class="pa-field-err" id="pa-err-varhook" data-k="verr" aria-live="polite" hidden></small></label>
    <label class="pa-field"><span>思维链中的问句</span><input class="pa-input" data-h="q" name="question" autocomplete="off"></label>
    <p class="pa-hint" data-k="how"></p>
    <details class="pa-card" open data-own><summary>加入后的思维链</summary><pre class="pa-pre" data-k="preview" translate="no"></pre></details></div>`);
  const $ = (sel) => body.querySelector(sel);
  const cotSel = $("[data-k=cot]"), lineSel = $("[data-k=line]"), vIn = $("[data-h=v]"), qIn = $("[data-h=q]"), verr = $("[data-k=verr]");
  const fillLines = () => { lineSel.innerHTML = cotLineOptions(d.prompt(st.cot)?.content); };
  const show = () => {
    const own = plan.mode === "own";
    const cotName = nm(plan.cotId);
    $("[data-k=head]").innerHTML = `<p class="pa-p">${esc(plan.text)}。</p>${(plan.warns || []).map((w) => `<p class="pa-warn">${esc(w)}</p>`).join("")}`;
    for (const x of body.querySelectorAll("[data-own]")) x.hidden = !own;
    if (!st.qTouched) qIn.value = plan.question;
    if (own) {
      if (!st.vTouched) vIn.value = plan.varName;
      lineSel.value = String(plan.line ?? 0);
      const g = plan.scope === "global" ? "global" : "";
      const macro = `{{get${g}var::${plan.varName}}}`;
      const lines = String(d.prompt(plan.cotId)?.content || "").split("\n");
      const at = Math.min(plan.line ?? lines.length, lines.length);
      $("[data-k=preview]").innerHTML = [...lines.slice(0, at).map(esc), `<mark>${esc(macro)}</mark>`, ...lines.slice(at).map(esc)].join("\n");
      const initId = findInitEntry(d);
      const init = plan.createInit ? "在最前面新增「变量初始化」，每轮清空该变量" : initId ? `「${nm(initId)}」中添加一行清空` : "";
      $("[data-k=how]").innerHTML = `「${esc(p.name)}」末尾添加 <code translate="no">{{set${g}var::${esc(plan.varName)}::问句}}</code>；${init ? init + "；" : ""}「${cotName}」${plan.line ? `第 ${plan.line} 行之后` : "最前面"}添加 <code translate="no">${esc(macro)}</code>${plan.cotIds?.length > 1 ? `（另有 ${plan.cotIds.length - 1} 个版本加在同一变量的读取之后）` : ""}。可在页头撤销。`;
    } else {
      const g = plan.scope === "global" ? "global" : "";
      $("[data-k=how]").innerHTML = `「${esc(p.name)}」末尾添加 <code translate="no">{{${plan.mode === "append" ? "add" : "set"}${g}var::${esc(plan.varName)}::问句}}</code>。「${cotName}」已读取该变量，不改动。可在页头撤销。`;
    }
  };
  cotSel.value = st.cot;
  fillLines();
  show();
  const replan = () => { plan = planNow(); show(); };
  cotSel.addEventListener("change", () => { st.cot = cotSel.value; st.line = null; fillLines(); replan(); });
  lineSel.addEventListener("change", () => { st.line = Number(lineSel.value); replan(); });
  const readInputs = () => {
    st.v = vIn.value.replace(/[{}:：\s]/g, "");
    st.q = qIn.value.trim();
  };
  vIn.addEventListener("input", () => { st.vTouched = true; verr.hidden = true; });
  vIn.addEventListener("change", () => { readInputs(); replan(); });
  qIn.addEventListener("input", () => { st.qTouched = true; });
  const check = () => {
    readInputs();
    plan = planNow();
    const bad = plan.mode === "own" && !st.v ? "填写变量名" : plan.clash ? `变量「${plan.varName}」在预设中已有其他用途，请换一个名称` : "";
    verr.textContent = bad;
    verr.hidden = !bad;
    if (bad) softFocus(vIn);
    return !bad;
  };
  const ok = await sheet({ title: `将「${p.name}」用变量接入思维链`, place: "center", body, wide: true, noFocus: true, guardDirty: true, actions: [{ label: "取消", value: false }, { label: "接入", kind: "primary", value: true, validate: check }] });
  if (!ok) return;
  if (drafts.get(d.name) !== d || d.rev !== version) return toast("预设已变化，请重新打开", "warning");
  let r = null;
  mutate(d, `用变量接入思维链：${p.name}`, (x) => {
    const q = x.prompt(id);
    q.content = contentWithHook(q.content, plan);
    r = applyHook(x, plan);
  });
  toast(`已用变量「${plan.varName}」接入「${d.prompt(plan.cotId)?.name}」${r?.initCreated ? "，并在最前面新增「变量初始化」" : ""}`, "success");
}
// 2.15.2 AI 推荐批量接入思维链：构造精简提示词与容错 JSON 解析（纯函数，便于单测）
function buildCotRecommendMessages(cotName, cotContent, entries) {
  const lines = String(cotContent || "").split("\n");
  const numberedCot = lines.slice(0, 120).map((l, i) => `${i + 1}: ${l.slice(0, 120)}`).join("\n");
  const entryText = entries.map((e, i) => {
    const snip = String(e.content || "").replace(/\s+/g, " ").trim().slice(0, 140);
    const flags = [e.group || "未分组", e.active ? "已开启" : "未开启", e.level === "mention" ? "文字提及" : e.active ? "未提及" : ""].filter(Boolean).join(" / ");
    return `[${i + 1}] ${e.name}（${flags}）: ${snip || "（空）"}`;
  }).join("\n");
  return [
    {
      role: "system",
      content: [
        "你是 SillyTavern 预设工程师，协助决定哪些条目值得通过问句变量接入思维链（CoT），以及应插入在思维链哪一行之后。",
        "选择原则：优先选对回复质量影响显著的核心条目（文风/叙事要求、人设/角色塑造、核心玩法与状态推进、强约束规则）；跳过纯格式/分隔/破限/冗余说明。数量保持克制（通常 2-8 条），避免思维链膨胀。",
        "只输出合法 JSON，不要附带其他解释：",
        '{"line": 整数行号(0表示最前，1..N表示第k行之后), "picks": [{"index": 条目编号(从1开始), "reason": "12字内理由"}], "summary": "一句简短建议"}'
      ].join("\n")
    },
    {
      role: "user",
      content: `目标思维链「${cotName || "思维链"}」（共 ${lines.length} 行）：\n${numberedCot}\n\n候选条目（共 ${entries.length} 条）：\n${entryText}`
    }
  ];
}
function parseCotRecommendReply(raw, entryCount, lineCount) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("模型未返回内容");
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("未在回复中找到有效 JSON");
  let data;
  try {
    data = JSON.parse(candidate.slice(start, end + 1));
  } catch {
    throw new Error("AI 回复 JSON 解析失败，请重试");
  }
  const maxLine = Math.max(0, Number(lineCount) || 0);
  const line = Number.isInteger(data.line) ? Math.max(0, Math.min(maxLine, data.line)) : null;
  const rawPicks = Array.isArray(data.picks) ? data.picks : Array.isArray(data.items) ? data.items : [];
  const seen = new Set();
  const picks = [];
  for (const item of rawPicks) {
    const idx = typeof item === "number" ? item : Number(item?.index ?? item?.id);
    if (!Number.isInteger(idx) || idx < 1 || idx > entryCount || seen.has(idx)) continue;
    seen.add(idx);
    const reason = typeof item === "object" && item?.reason ? String(item.reason).trim().slice(0, 28) : "";
    picks.push({ index: idx, reason });
  }
  const summary = typeof data.summary === "string" ? data.summary.trim().slice(0, 120) : "";
  return { line, picks, summary };
}
// 2.11.20 批量用变量接入：勾选多条（开着的、关着的都行），各写入一个问句变量，思维链在选定的行按预设顺序依次读取
async function batchVarHookDialog(d, cotId = null, app = null) {
  const a = analyze(d);
  if (!a.cotIds.length) return toast("未识别到开启的思维链，可在「手动指定思维链」中指定", "warning");
  const cands = varHookCandidates(d, a);
  if (!cands.length) {
    await sheet({ place: "center", title: "批量用变量接入", body: `<p class="pa-p">暂无可接入条目（其余条目已通过变量读取，或为思维链与分隔条目）。</p>`, actions: [{ label: "确定", value: true }] });
    return;
  }
  const version = d.rev;
  // 默认思维链：卡片上点的那条；从列表上方进来时，取文字提及最多的那条
  const mentionCot = (() => {
    const n = new Map();
    for (const c2 of a.coverage.values()) if (c2.level === "mention" && c2.cot) n.set(c2.cot, (n.get(c2.cot) || 0) + 1);
    return [...n].sort((x, y) => y[1] - x[1])[0]?.[0];
  })();
  const st = { cot: cotId && a.cotIds.includes(cotId) ? cotId : mentionCot || mainCotOf(d, a.cotIds), line: null, sel: new Set(), aiReasons: new Map() };
  const nm = (x) => esc(d.prompt(x)?.name || x);
  // 按分组列出，组名一行可整组勾选
  const groups = [];
  const byKey = new Map();
  for (const c of cands) {
    const gid = d.groupOf(c.id) || "";
    if (!byKey.has(gid)) {
      byKey.set(gid, { gid, name: gid ? d.group(gid)?.name || "未命名分组" : "未分组", ids: [] });
      groups.push(byKey.get(gid));
    }
    byKey.get(gid).ids.push(c.id);
  }
  const candOf = new Map(cands.map((c) => [c.id, c]));
  const status = (c) => !c.active ? `<span class="pa-lv pa-lv-none">未开启</span>` : `<span class="pa-lv ${LEVEL[c.level]?.[0] || "pa-lv-none"}">${LEVEL[c.level]?.[1] || ""}</span>`;
  const aiTarget = auxTarget("cot");
  const SPARK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>';
  const body = el(`<div class="pa-form pa-varbatch">
    <p class="pa-p">为所选条目写入问句变量，并在思维链指定行按序插入读取；条目关闭时对应变量为空，无需再改思维链。</p>
    <div class="pa-vb-ai">
      <div class="pa-vb-ai-row">
        <button type="button" class="pa-btn pa-btn-soft pa-btn-s pa-vb-aibtn" data-ai="run">${SPARK_SVG}<span>AI 推荐接入</span></button>
        <span class="pa-vb-ai-src" data-ai="src">${esc(aiTarget.name)}${aiTarget.model ? ` · ${esc(aiTarget.model)}` : ""}</span>
        ${app?.show ? '<button type="button" class="pa-link pa-vb-aich" data-ai="aux">切换 API</button>' : ""}
      </div>
      <div class="pa-vb-ai-note" data-ai="note" hidden></div>
    </div>
    <label class="pa-field"><span>思维链</span><select class="pa-input" data-k="cot">${a.cotIds.map((x) => `<option value="${esc(x)}">${nm(x)}</option>`).join("")}</select></label>
    <label class="pa-field"><span>放在哪一行之后</span><select class="pa-input" data-k="line"></select></label>
    <div class="pa-vb" role="group" aria-label="要接入的条目">${groups.map((g, gi) => `<div class="pa-vb-g">
      <label class="pa-vb-row pa-vb-ghead"><input type="checkbox" data-vg="${gi}" aria-label="整组勾选：${esc(g.name)}"><span class="pa-vb-name">${esc(g.name)}</span><small>${g.ids.length} 条</small></label>
      ${g.ids.map((id) => `<label class="pa-vb-row" data-vrow="${esc(id)}"><input type="checkbox" data-vid="${esc(id)}"><span class="pa-vb-main"><span class="pa-vb-name">${nm(id)}</span><small class="pa-vb-ai-why" data-aiwhy="${esc(id)}" hidden></small></span>${status(candOf.get(id))}</label>`).join("")}</div>`).join("")}</div>
    <div data-k="warns"></div>
    <p class="pa-hint" data-k="how"></p>
    <details class="pa-card" open><summary>加入后的思维链</summary><pre class="pa-pre" data-k="preview" translate="no"></pre></details></div>`);
  const $ = (sel) => body.querySelector(sel);
  const cotSel = $("[data-k=cot]"), lineSel = $("[data-k=line]"), aiBtn = $('[data-ai="run"]'), aiNote = $('[data-ai="note"]');
  cotSel.value = st.cot;
  const fillLines = () => { lineSel.innerHTML = cotLineOptions(d.prompt(st.cot)?.content); };
  let batch = null, aiCtrl = null, aiTick = 0, wrapRef = null;
  const preview = {};
  const checks = new Map([...body.querySelectorAll("[data-vid]")].map((x) => [x.dataset.vid, x]));
  const reasons = new Map([...body.querySelectorAll("[data-aiwhy]")].map((x) => [x.dataset.aiwhy, x]));
  const groupChecks = [...body.querySelectorAll("[data-vg]")];
  let paintFrame = 0;
  const paint = () => {
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    batch = planVarHookBatch(d, [...st.sel], { cotId: st.cot, line: st.line, analysis: a, preview });
    const own = batch.done.filter((x) => x.plan.mode === "own" && x.plan.cotId === st.cot);
    const at = Number.isInteger(batch.line) ? batch.line : hookLine(d, { cotId: st.cot }, st.line).line;
    lineSel.value = String(at);
    for (const c of cands) {
      const cb = checks.get(c.id);
      if (cb && cb.checked !== st.sel.has(c.id)) cb.checked = st.sel.has(c.id);
      const why = reasons.get(c.id);
      if (why) {
        const txt = st.aiReasons.get(c.id) || "";
        const label = txt ? `AI：${txt}` : "";
        if (why.textContent !== label) why.textContent = label;
        if (why.hidden !== !txt) why.hidden = !txt;
      }
    }
    groups.forEach((g, gi) => {
      const box = groupChecks[gi];
      const n = g.ids.filter((id) => st.sel.has(id)).length;
      box.checked = n === g.ids.length;
      box.indeterminate = n > 0 && n < g.ids.length;
    });
    // 同一句提醒（如排在思维链之后）合成一条，前面列出是哪几条
    const warns = new Map();
    for (const x of batch.done) for (const w of x.plan.warns || []) warns.set(w, [...(warns.get(w) || []), x.id]);
    for (const x of batch.skipped) warns.set(x.text, [...(warns.get(x.text) || []), x.id]);
    $("[data-k=warns]").innerHTML = [...warns].map(([w, ids]) => `<p class="pa-warn">${ids.map((id) => `「${nm(id)}」`).join("")}：${esc(w)}</p>`).join("");
    const lines = String(d.prompt(st.cot)?.content || "").split("\n");
    const pos = Math.min(at, lines.length);
    const macros = own.map((x) => `{{get${x.plan.scope === "global" ? "global" : ""}var::${x.plan.varName}}}`);
    $("[data-k=preview]").innerHTML = [...lines.slice(0, pos).map(esc), ...macros.map((m) => `<mark>${esc(m)}</mark>`), ...lines.slice(pos).map(esc)].join("\n");
    const others = batch.done.filter((x) => x.plan.mode !== "own" || x.plan.cotId !== st.cot);
    const initId = a.hookIndex?.initId;
    const init = !own.length ? "" : own.some((x) => x.plan.createInit) ? "顶部新增「变量初始化」用于每轮清空；" : initId ? `「${nm(initId)}」补充清空；` : "";
    $("[data-k=how]").innerHTML = !batch.done.length ? "勾选要接入的条目，或点击上方「AI 推荐接入」。" : `${own.length ? `为 ${own.length} 条写入 <code translate="no">{{setvar::变量::问句}}</code>；${init}「${nm(st.cot)}」${at ? `第 ${at} 行后` : "开头"}插入 ${own.length} 行读取。` : ""}${others.map((x) => `「${nm(x.id)}」沿用已有变量「${esc(x.plan.varName)}」。`).join("")}支持页头撤销。`;
    const ok = body.closest(".pa-sheet")?.querySelector(".pa-btn-primary");
    if (ok) {
      ok.disabled = !batch.done.length;
      ok.textContent = batch.done.length ? `接入 ${batch.done.length} 条` : "接入";
    }
  };
  const runAiRecommend = async () => {
    if (aiCtrl) { aiCtrl.abort(); return; }
    aiCtrl = new AbortController();
    const t0 = Date.now();
    aiBtn.innerHTML = `<span class="pa-spin" aria-hidden="true">${ICON.refresh}</span><span>分析中 <em data-ai="sec">0</em>s · 取消</span>`;
    aiNote.hidden = true;
    aiNote.className = "pa-vb-ai-note";
    aiTick = setInterval(() => {
      const s = aiBtn.querySelector('[data-ai="sec"]');
      if (s) s.textContent = String(Math.round((Date.now() - t0) / 1e3));
    }, 1e3);
    try {
      const cotP = d.prompt(st.cot);
      const cotLines = String(cotP?.content || "").split("\n");
      const entryList = cands.map((c) => {
        const p = d.prompt(c.id);
        const gid = d.groupOf(c.id);
        return { id: c.id, name: p?.name || c.id, content: p?.content || "", group: gid ? d.group(gid)?.name || "" : "", active: c.active, level: c.level };
      });
      const messages = buildCotRecommendMessages(cotP?.name || "", cotP?.content || "", entryList);
      const res = await auxRequest("cot", messages, { signal: aiCtrl.signal, maxTokens: 2048, timeout: 9e4, temperature: 0.2 });
      const parsed = parseCotRecommendReply(res.text, entryList.length, cotLines.length);
      if (!body.isConnected) return;
      st.aiReasons.clear();
      st.sel.clear();
      for (const pk of parsed.picks) {
        const entry = entryList[pk.index - 1];
        if (!entry) continue;
        st.sel.add(entry.id);
        if (pk.reason) st.aiReasons.set(entry.id, pk.reason);
      }
      if (parsed.line !== null) st.line = parsed.line;
      paint();
      aiNote.hidden = false;
      aiNote.innerHTML = parsed.picks.length
        ? `<span>已推荐 <b>${parsed.picks.length}</b> 条${parsed.line !== null ? `，建议插在第 ${parsed.line} 行后` : ""}${parsed.summary ? ` · ${esc(parsed.summary)}` : ""}。可自由增减勾选。</span>`
        : `<span>${esc(parsed.summary || "AI 认为当前候选条目暂无必须接入思维链的项，可按需手动勾选。")}</span>`;
    } catch (err) {
      if (!body.isConnected) return;
      aiNote.hidden = false;
      aiNote.className = "pa-vb-ai-note is-err";
      aiNote.textContent = /已取消$/.test(err.message) ? "已取消推荐。" : err.message;
    } finally {
      clearInterval(aiTick);
      aiTick = 0;
      aiCtrl = null;
      if (body.isConnected) aiBtn.innerHTML = `${SPARK_SVG}<span>${st.aiReasons.size ? "重新推荐" : "AI 推荐接入"}</span>`;
    }
  };
  fillLines();
  body.addEventListener("click", (e) => {
    const act = e.target.closest("[data-ai]")?.dataset.ai;
    if (act === "run") return runAiRecommend();
    if (act === "aux" && app?.show) { wrapRef?._close(false); app.show("aux"); }
  });
  body.addEventListener("change", (e) => {
    const t = e.target;
    if (t === cotSel) { st.cot = cotSel.value; st.line = null; fillLines(); }
    else if (t === lineSel) st.line = Number(lineSel.value);
    else if (t.dataset.vid) t.checked ? st.sel.add(t.dataset.vid) : st.sel.delete(t.dataset.vid);
    else if (t.dataset.vg) {
      const g = groups[Number(t.dataset.vg)];
      for (const id of g.ids) t.checked ? st.sel.add(id) : st.sel.delete(id);
      for (const id of g.ids) { const b = checks.get(id); if (b) b.checked = t.checked; }
    } else return;
    if (!paintFrame) paintFrame = requestAnimationFrame(paint);
  });
  const ok = await sheet({ title: "批量用变量接入", body, wide: true, noFocus: true, guardDirty: true, onMount: (w) => { wrapRef = w; paint(); w.addEventListener("pa-closed", () => aiCtrl?.abort(), { once: true }); }, actions: [{ label: "取消", value: false }, { label: "接入", kind: "primary", value: true, validate: () => { if (paintFrame) paint(); return !!batch?.done.length; } }] });
  cancelAnimationFrame(paintFrame);
  if (!ok) return;
  if (drafts.get(d.name) !== d || d.rev !== version) return toast("预设已变化，请重新打开", "warning");
  let r = null;
  mutate(d, `批量用变量接入思维链（${batch.done.length} 条）`, (x) => { r = applyVarHookBatch(x, batch); });
  toast(`已用变量接入 ${r?.count ?? 0} 条到「${d.prompt(batch.cotId)?.name}」${r?.initCreated ? "，并新增「变量初始化」" : ""}`, "success");
}
function mountCot(page, app) {
  const st = { filter: "none" };
  page.innerHTML = `
        <div class="pa-toolbar"><div class="pa-picker-slot"></div></div>
        <div class="pa-scroll pa-cot"></div>`;
  const box = page.querySelector(".pa-cot");
  const picker = presetPicker(page.querySelector(".pa-picker-slot"), (n) => setFocusPreset(n), { use: true });
  // 2.7.7 变量检查只在「检查 → 变量」页，正文格式只在「检查 → 回复」页
  // 2.12.20「一键修复变量读取」只在有待核对的变量读取时出现在结论卡里，工具栏不再有无上下文的「修复」
  const updateCot = (d, key, changes) => {
    if (drafts.get(d.name) !== d) return toast("预设已变化，请重新打开", "warning");
    const s = settings();
    const next = { ...d[key], ...changes };
    for (const id of Object.keys(next)) if (next[id] === null) delete next[id];
    s[key] = { ...s[key], [d.name]: next };
    draftMemo.delete(d);
    saveSettings();
    render();
  };
  let lastSig = "";
  let lastCtx = null;
  function renderCovList(d, a, nm) {
    const groupsOrder = [];
    const byGroup = /* @__PURE__ */ new Map();
    for (const [id, c2] of a.coverage) {
      const ok = st.filter === "all" || (st.filter === "ok" ? c2.level === "var" || c2.level === "chain" : c2.level === st.filter);
      if (!ok) continue;
      const g = d.groupOf(id);
      const gname = g ? d.group(g)?.name : "未分组";
      if (!byGroup.has(gname)) {
        byGroup.set(gname, []);
        groupsOrder.push(gname);
      }
      byGroup.get(gname).push([id, c2]);
    }
    let out = "";
    for (const gname of groupsOrder) {
      out += `<div class="pa-cov-group" style="--n:${byGroup.get(gname).length}"><h4>${esc(gname)}</h4>`;
      for (const [id, c2] of byGroup.get(gname)) {
        const [cls, label] = LEVEL[c2.level];
        const via = c2.manual ? `手动关联 → ${nm(c2.cot)}${c2.via ? "" : "（未检测到对应文字）"}`
          : (c2.invalid ? "原关联已失效 · " : "") + (c2.level === "none" ? (c2.invalid ? "未提及" : "") : `${esc(c2.via)} → ${nm(c2.cot)}`);
        const link = c2.level === "mention" || c2.invalid ? `<button class="pa-link" data-mention-link="${esc(id)}">修改关联</button>` : "";
        const act = c2.level === "none" ? `<button class="pa-btn pa-btn-soft pa-hookbtn" data-hook="${esc(id)}">接入思维链</button>`
          : c2.level === "mention" ? `<button class="pa-link" data-varhook="${esc(id)}" data-cot="${esc(c2.cot)}">用变量接入</button>`
          : c2.level === "var" ? `<button class="pa-link pa-unhookbtn" data-unhook="${esc(id)}">取消接入</button>` : "";
        out += `<div class="pa-cov"><span class="pa-lv ${cls}">${c2.manual ? "手动关联" : label}</span><span class="pa-cov-name" title="${nm(id)}">${nm(id)}</span>${via ? `<small>${via}</small>` : ""}<div class="pa-cov-actions">${link}${act}</div></div>`;
      }
      out += "</div>";
    }
    return out || '<p class="pa-hint">无</p>';
  }
  function render() {
    let d;
    try {
      d = getDraft(focusPreset());
    } catch (e) {
      lastSig = "";
      lastCtx = null;
      box.innerHTML = `<p class="pa-empty">${esc(e.message)}</p>`;
      return;
    }
    picker.set(d.name);
    // 2.7.8 分析结果按预设改动缓存（手动指定的思维链也算在缓存键里）；条目名查索引
    const manual = d.cotManual;
    const manualKey = JSON.stringify([manual, d.cotMentionOverrides]);
    const sig = `${draftId(d)}|${d.rev}|${manualKey}`;
    if (sig === lastSig && box.firstElementChild) return;
    lastSig = sig;
    const a = memoByDraft(d, "cot:" + manualKey, () => analyze(d, manual));
    const names = new Map(d.preset.prompts.map((p) => [p.identifier, p.name]));
    const nm = (id) => esc(names.get(id) || id);
    lastCtx = { d, a, nm };
    const dead = a.issues.filter((i) => i.kind === "dead" || i.kind === "cotfrag");
    const counts = { var: 0, chain: 0, mention: 0, none: 0 };
    for (const c2 of a.coverage.values()) counts[c2.level]++;
    const cotVarReads = a.cot.reduce((n, c2) => n + c2.reads.length, 0);
    const okN = counts.var + counts.chain;
    const style = !a.cotIds.length ? "" : cotVarReads >= 3 && okN >= counts.mention ? "以变量读取为主" : cotVarReads >= 3 ? "变量读取与文字提及并用" : "以文字提及为主，不读取变量";
    // 2.5.0 结论就是「待核对」的标题，下面是要核对的条目，四个数字放在条目下面；没有问题时只留一行
    const styleLine = a.cotIds.length ? `思维链${style}` : "未识别到开启的思维链，可在下方手动指定";
    const info = `<button class="pa-why" type="button" data-tipbtn aria-label="说明" aria-expanded="false" title="说明">${INFO_ICON}</button>`;
    const legendNote = `<div class="pa-whynote" data-tipnote hidden><ul class="pa-legend">
                <li><span class="pa-lv pa-lv-ok">变量读到</span><span>思维链用 {{getvar}} 读取该条目写入的变量。</span></li>
                <li><span class="pa-lv pa-lv-maybe">文字提及</span><span>思维链写到该条目的名称或标签，也算接入；关掉条目后这句仍在思维链里。</span></li>
                <li><span class="pa-lv pa-lv-none">未提及</span><span>思维链没有写到该条目。规则、破限、格式类条目无需接入。</span></li>
                <li><span class="pa-lv pa-lv-none" style="color:var(--pa-warn)">待核对</span><span>内容存入变量后，没有开启的条目读取，未进入提示词。脚本、世界书和其他扩展的读取无法识别。</span></li>
                <li><span class="pa-lv pa-lv-term">修复范围</span><span>识别 setvar、getvar、addvar、incvar、decvar、hasvar 及全局写法。自动修复只补缺失的读取、整理缝合留下的多余包裹；计数、条件、脚本、读写顺序及 MVU、酒馆助手等变量系统需人工核对。</span></li>
                <li><span class="pa-lv pa-lv-term">加入思维链读取</span><span>用于思维链片段（变量名多以 cot 结尾）。在对应卡片上操作，可选思维链和插入行。</span></li>
                <li><span class="pa-lv pa-lv-term">接入思维链</span><span>位于页面底部「未提及」列表各条右侧。按本预设原有写法加入读取或提及，可撤销。</span></li>
                <li><span class="pa-lv pa-lv-term">用变量接入</span><span>位于「文字提及」各条右侧。条目末尾写入问句变量，思维链在选定的行读取，每轮清空；关掉条目后这一行为空。思维链不读变量也可以用。多条一起接入：点列表上方「批量用变量接入」或思维链卡片上的「接入条目」，关着的条目也能勾选。</span></li>
                <li><span class="pa-lv pa-lv-term">取消接入</span><span>位于「变量读到」各条右侧。去掉条目里写入问句变量的那句、思维链里读取它的那行、初始化条目里清空它的那行；其他条目也写这个变量时，只去掉这一条的写入。可撤销。</span></li>
                <li><span class="pa-lv pa-lv-term">手动指定思维链</span><span>思维链未被识别时手动指定；误判的，在该条下点「不是思维链」。</span></li>
            </ul></div>`;
    let deadHtml = "";
    if (dead.length) {
      // 一行写清是哪条、哪个变量、为什么；原因和操作收起，点开看
      for (const i of dead) {
        const vn = esc(i.varName.replace(/^全局:/, ""));
        const similar = (i.similar || []).map((k) => k.replace(/^全局:/, ""));
        // 写入方是思维链本身，或变量名以 cot 结尾：内容是思考步骤，要由思维链读，不能补成普通读取
        const forCot = i.kind === "cotfrag" || i.ids.every((id) => a.cotIds.includes(id));
        // 读它的是另一套关着的思维链时，不提供「开启」：会同时开两套思维链
        const offCot = forCot ? (i.readersOff || []).filter((id) => isCotEntry(d, id, d.cotManual)) : [];
        const offIds = (i.readersOff || []).filter((id) => !offCot.includes(id));
        const off = (i.readersOff || []).map((id) => `「${nm(id)}」`).join("");
        const tag = similar.length ? "名字对不上" : off ? "读取它的条目关着" : forCot ? "思维链没读" : "没有条目读取";
        const why = similar.length
          ? `写入的是「${vn}」，读取的是「${esc(similar.join("」「"))}」。酒馆变量名区分大小写和空格，不一致即读不到。`
          : forCot
            ? `该条将思考步骤写入「${vn}」，需在思维链中以 {{getvar::${vn}}} 读取。${off ? `读取方 ${off} 未开启。` : "当前思维链未读取该变量。"}${offCot.length ? "读取方属于另一套思维链，建议直接在当前思维链补充读取，避免并行。" : ""}`
            : off
              ? `内容存入变量「${vn}」，读取方 ${off} 未开启，未进入提示词。开启前请核对原用途。`
              : `内容存入变量「${vn}」，无开启条目读取。若由脚本、世界书或其他扩展消费，以实际提示词为准。`;
        // 同一条目可能写多个变量：下方「变量读到/间接读到」说的是另一个变量，这里只说这一个
        const other = i.ids.filter((id) => ["var", "chain"].includes(a.coverage.get(id)?.level)).map((id) => `「${nm(id)}」经变量「${esc(String(a.coverage.get(id).via).split(" → ")[0].replace(/^全局:/, ""))}」已被思维链读到`);
        // 2.5.1 两行：条目名在上、原因胶囊固定在右边，变量名小字在下
        deadHtml += `<details class="pa-card pa-card-warn pa-dead"><summary><span class="pa-dead-main"><b class="pa-dead-name">${i.ids.map((id) => nm(id)).join("、")}</b><small class="pa-dead-var">变量「${vn}」</small></span><span class="pa-chip pa-chip-warn">${tag}</span></summary>
                    <p class="pa-hint">${why}</p>${other.length ? `<p class="pa-hint">${other.join("；")}，与本条不矛盾：本条指变量「${vn}」。</p>` : ""}
                    <div class="pa-card-act">${similar.length ? similar.map((k) => `<button class="pa-btn pa-btn-soft pa-btn-s" data-rename="${esc(i.varName)}" data-to="${esc((i.varName.startsWith("全局:") ? "全局:" : "") + k)}">改成「${esc(k)}」</button>`).join("") : ""}${offIds.length ? `<button class="pa-btn pa-btn-soft pa-btn-s" data-fix="${esc(offIds.join("|"))}">开启读取它的条目</button>` : ""}
                    ${forCot ? `<button class="pa-btn pa-btn-s" data-cotread="${esc(i.varName)}">加入思维链读取</button>` : `<button class="pa-btn pa-btn-s" data-repair="${esc(i.varName)}">查看修复方案</button>`}<button class="pa-link" data-goto="${esc(i.ids.join("|"))}">在预设页查看</button></div></details>`;
      }
    }
    // 2.5.0 标题和各项分开：标题一行不加框，每一项各自一个框
    let html = dead.length
      ? `<div class="pa-verdict-head">
            <div class="pa-verdict-top"><p class="pa-verdict-copy"><span class="pa-verdict-t"><b>${dead.length} 项变量读取待核对</b>${info}</span><small class="pa-verdict-sub">${styleLine}</small></p><button class="pa-btn pa-btn-primary pa-btn-s pa-verdict-btn" data-repair-all type="button" aria-label="一键修复变量读取">一键修复</button></div>
            ${legendNote}
        </div>
        <div class="pa-cards pa-dead-list">${deadHtml}</div>`
      : `<div class="pa-verdict-line${a.cotIds.length ? " pa-good" : ""}"><div class="pa-verdict-top"><p>${a.cotIds.length ? "没有读取问题 · " : ""}${styleLine}</p>${info}</div>${legendNote}</div>`;
    html += `<div class="pa-cot-sum">
            <div><b>${a.cotIds.length}</b><span>思维链</span></div>
            <div><b>${okN}</b><span>变量读到</span></div>
            <div><b>${counts.mention}</b><span>文字提及</span></div>
            <div><b>${counts.none}</b><span>未提及</span></div>
        </div>
        ${a.openers.length > 1 ? `<div class="pa-card pa-card-warn"><b>同时开着 ${a.openers.length} 套思维链开头</b>
            <p class="pa-hint">${a.openers.map((id) => `「${nm(id)}」`).join("")}均以思考标签开头，模型会连写多套思考，篇幅变长、易爆思维链。通常只开一套，以条目名称或作者说明为准。</p>
            <div class="pa-card-act"><button class="pa-link" data-goto="${esc(a.openers.join("|"))}">在预设页查看</button></div></div>` : ""}`;
    html += `<div class="pa-row-head"><h3 class="pa-h">思维链读取的变量</h3><button class="pa-link" data-markpick="1">手动指定思维链</button></div>`;
    html += '<div class="pa-cards">';
    for (const c2 of a.cot) {
      const reads = c2.reads.map((r) => `<li><span class="pa-chip">${esc(r.name)}</span>${r.suppliers.length ? r.suppliers.map((s) => `<span class="pa-sup">${nm(s)}</span>`).join("") : '<span class="pa-sup pa-dim">无开启的选项（为空）</span>'}</li>`).join("");
      html += `<details class="pa-card"><summary><b>${nm(c2.id)}</b><small>${c2.reads.length ? `读取 ${c2.reads.length} 个变量` : "不读取变量（文字提及）"}</small></summary>
                ${reads ? `<ul class="pa-reads">${reads}</ul>` : ""}
                ${c2.mentions.length ? `<p class="pa-hint">文中出现的标签和英文词：${c2.mentions.slice(0, 12).map(esc).join("、")}</p>` : ""}
                <div class="pa-card-act pa-cot-act"><button class="pa-link" data-mark="${esc(c2.id)}" data-v="0">不是思维链</button><button class="pa-btn pa-btn-soft pa-btn-s" data-cotpick="${esc(c2.id)}">接入条目</button></div></details>`;
    }
    html += "</div>";
    html += `<div class="pa-row-head"><h3 class="pa-h">开启条目与思维链的关联</h3>${a.cotIds.length ? `<button class="pa-link" data-batchhook="1">批量用变量接入</button>` : ""}</div>
            <p class="pa-hint">手动指定可多选。修改关联只影响插件识别。添加一行只写入所选条目，接入过多会增加思考耗时。</p>
            <div class="pa-seg pa-seg-s" role="tablist">
                ${[["none", `未提及 ${counts.none}`], ["mention", `文字提及 ${counts.mention}`], ["ok", `变量读到 ${counts.var + counts.chain}`], ["all", "全部"]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${st.filter === k}" data-f="${k}" class="${st.filter === k ? "on" : ""}">${l}</button>`).join("")}
            </div>`;
    html += `<div class="pa-cov-list">${renderCovList(d, a, nm)}</div>`;
    if (a.optional.length) {
      html += `<details class="pa-card pa-optional"><summary>思维链已预留、但没有开启选项的变量（${a.optional.length}）</summary>
                <ul class="pa-reads">${a.optional.map((o) => `<li><span class="pa-chip">${esc(o.varName)}</span>${o.ids.map((id) => `<span class="pa-sup">${nm(id)}</span>`).join("")}</li>`).join("")}</ul></details>`;
    }
    box.innerHTML = html;
  }
  box.addEventListener("click", async (e) => {
    const d = getDraft(focusPreset());
    if (e.target.closest("[data-repair-all]")) { try { await repairAllVariables(d, d.cotManual); } catch(err) { toast("修复失败："+err.message,"error"); } return; }
    const repair = e.target.closest("[data-repair]");
    if (repair) { try { await repairVariableDialog(d, repair.dataset.repair, d.cotManual); } catch(err) { toast(err.message, "error"); } return; }
    const cr = e.target.closest("[data-cotread]");
    if (cr) { try { await cotReadDialog(d, cr.dataset.cotread, d.cotManual); } catch(err) { toast(err.message, "error"); } return; }
    const rn = e.target.closest("[data-rename]");
    if (rn) { try { await renameWritesDialog(d, rn.dataset.rename, rn.dataset.to); } catch(err) { toast(err.message, "error"); } return; }
    const hk = e.target.closest("[data-hook]");
    if (hk) { try { await hookExistingDialog(d, hk.dataset.hook); } catch(err) { toast("接入思维链失败：" + err.message, "error"); } return; }
    const uh = e.target.closest("[data-unhook]");
    if (uh) { try { await unhookDialog(d, uh.dataset.unhook, d.cotManual); } catch(err) { toast("取消接入失败：" + err.message, "error"); } return; }
    const vh = e.target.closest("[data-varhook]");
    if (vh) { try { await varHookDialog(d, vh.dataset.varhook, { cotId: vh.dataset.cot }); } catch(err) { toast("用变量接入失败：" + err.message, "error"); } return; }
    const cp = e.target.closest("[data-cotpick]");
    if (cp) { try { await batchVarHookDialog(d, cp.dataset.cotpick, app); } catch(err) { toast("用变量接入失败：" + err.message, "error"); } return; }
    if (e.target.closest("[data-batchhook]")) { try { await batchVarHookDialog(d, null, app); } catch(err) { toast("用变量接入失败：" + err.message, "error"); } return; }
    const f = e.target.closest("[data-f]");
    if (f) {
      if (st.filter === f.dataset.f) return;
      st.filter = f.dataset.f;
      const seg = f.closest(".pa-seg");
      seg?.querySelectorAll("[data-f]").forEach((b) => {
        const on = b.dataset.f === st.filter;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
      });
      const covList = box.querySelector(".pa-cov-list");
      if (covList && lastCtx) {
        covList.innerHTML = renderCovList(lastCtx.d, lastCtx.a, lastCtx.nm);
        replay(covList, "pa-soft-in-box", 210);
      } else {
        lastSig = "";
        render();
      }
      return;
    }
    const fix = e.target.closest("[data-fix]");
    if (fix) {
      const ids = fix.dataset.fix.split("|");
      // 只开这几条，并去掉所在分组的「关」标记；不带动组里其他条目
      mutate(d, "开启读取条目", (x) => {
        x.setEnabled(ids, true);
        for (const id of ids) {
          const g = x.group(x.groupOf(id));
          if (g && g.enabled === false) {
            g.enabled = true;
            delete g.restoreOn;
          }
        }
      });
      toast(`已开启 ${ids.length} 条`, "success");
      return;
    }
    const go = e.target.closest("[data-goto]");
    if (go) return app.showOrganize(go.dataset.goto.split("|"));
    const link = e.target.closest("[data-mention-link]");
    if (link) {
      const id = link.dataset.mentionLink;
      const c = analyze(d).coverage.get(id);
      const target = await chooseCotEntries(d, "link", id, c?.invalid ? null : c?.cot);
      if (target != null) updateCot(d, "cotMentionOverrides", { [id]: target || null });
      return;
    }
    if (e.target.closest("[data-markpick]")) {
      const ids = await chooseCotEntries(d, "mark");
      if (ids?.length) updateCot(d, "cotManual", Object.fromEntries(ids.map((id) => [id, true])));
      return;
    }
    const mk = e.target.closest("[data-mark]");
    if (mk) updateCot(d, "cotManual", { [mk.dataset.mark]: mk.dataset.v === "1" });
  });
  const off = onDraftChange((name, kind) => {
    if (kind !== "status" && name === focusPreset() && draftViewVisible(page)) render();
  });
  return { render: () => {
    picker.refresh();
    render();
  }, destroy: off };
}

// 思维链片段：选一条思维链和放在哪一行，预览后加入 {{getvar::片段}}
async function cotReadDialog(d, key, manual = {}) {
  const version = d.rev;
  let plan = cotReadPlan(d, key, null, null, manual);
  const name = (id) => esc(d.prompt(id)?.name || id);
  const body = el(`<div class="pa-form">
    <p class="pa-p">在思维链中插入 <code>${esc(plan.macro)}</code>，思考阶段即可读取该步骤（支持页头撤销）。</p>
    <label class="pa-field"><span>加到哪条思维链</span><select class="pa-input" data-k="cot">${plan.choices.map((id) => `<option value="${esc(id)}">${name(id)}</option>`).join("")}</select></label>
    <label class="pa-field"><span>放在哪一行之后</span><select class="pa-input" data-k="line"></select></label>
    <p class="pa-hint">默认位置：最后一个片段读取之后；没有则放在结束标签或最后一个分步标题之前。</p>
    <details class="pa-card" open><summary>加入后的思维链</summary><pre class="pa-pre" data-k="preview"></pre></details></div>`);
  const cotSel = body.querySelector("[data-k=cot]"), lineSel = body.querySelector("[data-k=line]");
  const fillLines = () => {
    lineSel.innerHTML = cotLineOptions(d.prompt(plan.cotId)?.content);
    lineSel.value = String(plan.line);
  };
  const show = () => { body.querySelector("[data-k=preview]").textContent = plan.content; };
  cotSel.value = plan.cotId;
  fillLines(); show();
  cotSel.addEventListener("change", () => { plan = cotReadPlan(d, key, cotSel.value, null, manual); fillLines(); show(); });
  lineSel.addEventListener("change", () => { plan = cotReadPlan(d, key, cotSel.value, Number(lineSel.value), manual); show(); });
  const ok = await sheet({ title: `加入思维链读取：${key.replace(/^全局:/, "")}`, place: "center", body, wide: true, actions: [{ label: "取消", value: false }, { label: "加入", kind: "primary", value: true }] });
  if (!ok) return;
  if (drafts.get(d.name) !== d || d.rev !== version) return toast("预设已变化，请重新打开", "warning");
  mutate(d, `加入思维链读取：${plan.name}`, (x) => { x.prompt(plan.cotId).content = plan.content; });
  toast(`已在「${d.prompt(plan.cotId)?.name}」加入读取`, "success");
}
async function renameWritesDialog(d, from, to) {
  const plan = renameWritesPlan(d, from, to);
  const a = from.replace(/^全局:/, ""), b = to.replace(/^全局:/, "");
  const ok = await sheet({ place: "center", title: "统一变量名", body: `<p class="pa-p">将写入宏中的「${esc(a)}」改为读取用的「${esc(b)}」：</p><ul class="pa-notes">${plan.edits.map((x) => `<li>「${esc(d.prompt(x.id)?.name || x.id)}」${x.count} 处</li>`).join("")}</ul><p class="pa-hint">只改 setvar、addvar、incvar、decvar 中的变量名，可撤销。</p>`, actions: [{ label: "取消", value: false }, { label: "改名", kind: "primary", value: true }] });
  if (!ok) return;
  const now = renameWritesPlan(d, from, to);
  mutate(d, `统一变量名：${b}`, (x) => { for (const e of now.edits) x.prompt(e.id).content = e.content; });
  toast(`已改名 ${now.edits.reduce((n, e) => n + e.count, 0)} 处`, "success");
}

// 单个变量的修复方案：先说明要加什么，确认后再加
async function repairVariableDialog(d, key, manual = {}) {
  let plan;
  try {
    plan = variableRepairPlan(d, key, manual);
  } catch (e) {
    await sheet({ place: "center", title: "需人工核对", body: `<p class="pa-p">${esc(e.message)}</p>`, actions: [{ label: "确定", value: true }] });
    return;
  }
  const version = d.rev;
  const p = d.prompt(plan.last);
  const body = el(`<div><p class="pa-p">新增条目「变量读取 · ${esc(plan.name)}」，放在「${esc(p.name)}」之后（最后一个写入该变量的开启条目），角色为系统，正文：</p>
    <pre class="pa-pre">${esc(plan.macro)}</pre>
    <p class="pa-hint">思维链不改动。内容会进入上下文，模型是否采用需在实际发送的提示词中核对。</p></div>`);
  const ok = await sheet({ title: "补充变量读取", place: "center", body, wide: true, actions: [{ label: "取消", value: false }, { label: "添加", kind: "primary", value: true }] });
  if (!ok) return;
  if (drafts.get(d.name) !== d || d.rev !== version) return toast("预设已变化，请重新打开修复方案", "warning");
  variableRepairPlan(d, key, manual);
  mutate(d, "补充变量读取", (x) => x.insertPrompts([{
    prompt: { identifier: uid(), name: "变量读取 · " + plan.name, content: plan.macro, role: "system", system_prompt: false, marker: false, injection_position: 0, injection_depth: 4, injection_order: 100 },
    enabled: true
  }], { after: plan.last }, d.groupOf(plan.last)));
  toast("已添加读取条目", "success");
}
