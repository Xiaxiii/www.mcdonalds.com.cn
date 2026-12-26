// 只缓存轻快照。完整书只参与正在进行的读取或写回，所有方案共用三个读取名额。
const schemeWorldEntryCache = new Map();
const schemeWorldLoads = new Map();
const schemeWorldQueue = [];
let schemeWorldActive = 0;
function invalidateSchemeWorldEntries(name) {
  if (name == null) schemeWorldEntryCache.clear();
  else schemeWorldEntryCache.delete(name);
  // 失效时保留正在传输的请求，防止弱网下同一本书同时发出多个请求。
  for (const [key, task] of schemeWorldLoads) {
    if (name == null || key === name) task.stale = true;
  }
}
function runSchemeWorldQueue() {
  while (schemeWorldActive < 3 && schemeWorldQueue.length) {
    schemeWorldActive++;
    schemeWorldQueue.shift()();
  }
}
function cacheSchemeWorldData(name, data) {
  const snap = { ...worldEntryStatesFromData(data), at: Date.now(), error: "" };
  schemeWorldEntryCache.set(name, snap);
  return snap;
}
function loadSchemeWorldData(name) {
  const existing = schemeWorldLoads.get(name);
  if (existing) return existing.promise;
  const task = { stale: false };
  task.promise = new Promise(resolve => {
    schemeWorldQueue.push(async () => {
      task.stale = false;
      try {
        if (!mods.wi?.loadWorldInfo) throw new Error("当前酒馆不支持读取世界书");
        const data = await mods.wi.loadWorldInfo(name);
        if (!data?.entries || typeof data.entries !== "object") throw new Error("无法读取世界书");
        if (!task.stale) resolve({ data, snap: cacheSchemeWorldData(name, data) });
      } catch (e) {
        const snap = { states: {}, items: [], at: Date.now(), error: e?.message || "读取失败" };
        if (!task.stale) {
          schemeWorldEntryCache.set(name, snap);
          resolve({ snap });
        }
      } finally {
        schemeWorldActive--;
        schemeWorldLoads.delete(name);
        if (task.stale) resolve(loadSchemeWorldData(name));
        runSchemeWorldQueue();
      }
    });
  });
  schemeWorldLoads.set(name, task);
  runSchemeWorldQueue();
  return task.promise;
}
async function schemeWorldSnapshot(name, force = false) {
  if (!force && schemeWorldEntryCache.has(name)) return schemeWorldEntryCache.get(name);
  return (await loadSchemeWorldData(name)).snap;
}
function schemeWorldTargetCurrent(target) {
  return target.chat === chatKeyNow() && target.avatar === currentChar()?.avatar;
}
async function restoreSchemeWorldBook(name, states, skipped, target) {
  const { data, snap } = await loadSchemeWorldData(name);
  // 云端读取期间可能已经换了聊天，别把旧方案写进下一张卡共用的书。
  if (!schemeWorldTargetCurrent(target)) return;
  if (snap.error) throw new Error(snap.error);
  const { changes, missing } = planWorldEntryChanges(data, states);
  if (missing) skipped.add(`「${name}」缺失 ${missing} 条`);
  if (!changes.length) return;
  if (!mods.wi?.saveWorldInfo) throw new Error("当前酒馆不支持保存世界书");
  // 宿主可能返回共享对象，写入失败时保持原值。
  const entries = Array.isArray(data.entries) ? data.entries.slice() : { ...data.entries };
  for (const { key, on } of changes) entries[key] = { ...entries[key], disable: !on };
  const next = { ...data, entries };
  await mods.wi.saveWorldInfo(name, next, true);
  cacheSchemeWorldData(name, next);
  try { await mods.wi.reloadEditor?.(name); } catch { toast("世界书已保存，请重新打开酒馆编辑器", "warning"); }
  try { await pages.books?.refreshBook?.(name, next); } catch { toast("世界书已保存，请重新打开世界书页", "warning"); }
}
// 缺少层表示保持现状。空数组、空聊天书名和 false 都是明确保存的值。
function schemeRuleKey(rule) {
  return String(rule?.id ?? "").trim() || "name:" + String(rule?.scriptName ?? "").trim();
}
function schemeRules(d) {
  try { return presetRegexList(d); } catch { return []; }
}
function schemeRuleStates(rules) {
  return Object.fromEntries(rules.filter(Boolean).map(r => [schemeRuleKey(r), !r.disabled]));
}
function schemeLive(d) {
  const ci = currentChar();
  const world = { global: globalBooks() };
  const regex = { global: schemeRuleStates(globalRegexList()) };
  if (d) regex.preset = { scope: "all", states: schemeRuleStates(schemeRules(d)) };
  if (ci) {
    world.char = { extra: charExtraBooks(ci.key) };
    if (charPrimaryBook(ci)) world.char.ownOn = !ownBookOff(ci.key);
    regex.char = schemeRuleStates(charRegexList(ci));
  }
  if (hasChat()) world.chat = chatBook();
  return { world, regex };
}
function schemeWorldSummary(w) {
  const parts = [];
  if (w?.global) parts.push("全局 " + w.global.length + " 本");
  if (w?.char) parts.push("角色 " + ((w.char.extra?.length || 0) + Number(!!w.char.ownOn)) + " 本");
  if (w?.chat != null) parts.push(w.chat ? "聊天「" + w.chat + "」" : "聊天清空");
  if (w?.entries) parts.push(schemeWorldEntriesSummary(w.entries));
  return parts.join(" · ");
}
function schemeRxSummary(rx) {
  return [["预设", rx?.preset?.states], ["角色", rx?.char], ["全局", rx?.global]].filter(([,v]) => v)
    .map(([k,v]) => k + " " + Object.values(v).filter(Boolean).length + "/" + Object.keys(v).length).join(" · ");
}
function schemeLayerDiff(s, live) {
  const out = [], w = s.world, rx = s.regex, now = live.world;
  const same = (a,b) => {
    if (!a) return true;
    if (!b || a.length !== b.length) return false;
    const active = new Set(b);
    return a.every(x => active.has(x));
  };
  if (!same(w?.global, now.global)) out.push("全局世界书");
  if (w?.char && (!now.char || !same(w.char.extra, now.char.extra) ||
      w.char.ownOn != null && w.char.ownOn !== now.char.ownOn)) out.push("角色世界书");
  if (w?.chat != null && w.chat !== now.chat) out.push("聊天世界书");
  for (const [key, label] of [["preset","预设"],["global","全局"],["char","角色"]]) {
    const states = key === "preset" ? rx?.preset?.states : rx?.[key];
    if (!states) continue;
    const current = key === "preset" ? live.regex.preset?.states : live.regex[key];
    const n = Object.keys(states).filter(k => states[k] !== current?.[k]).length;
    if (n || !current) out.push(label + "正则" + (n ? " " + n + " 项" : ""));
  }
  return out;
}
// 同名且无编号的规则不能可靠区分，避免意外改写。
function schemeRuleChanges(rules, states, skipped) {
  const index = new Map();
  rules.forEach((r,i) => {
    if (!r) return;
    const key = schemeRuleKey(r);
    index.set(key, index.has(key) ? -1 : i);
  });
  const changes = [];
  for (const [key, on] of Object.entries(states || {})) {
    const i = index.get(key);
    if (i == null || i < 0 || typeof on !== "boolean") { skipped.add("缺失或重名的正则"); continue; }
    if (!rules[i].disabled !== on) changes.push([i, on]);
  }
  return changes;
}
async function restoreSchemeLayers(s, skipped, target) {
  const w = s.world, rx = s.regex;
  if (!w && !rx) return;
  const names = new Set(listWorldbooks());
  const valid = name => {
    if (names.has(name)) return true;
    skipped.add("已删除的世界书");
    return false;
  };
  const books = list => {
    const found = list.filter(valid);
    return list.length && !found.length ? null : found;
  };
  const ci = currentChar();
  const effective = ci && ci.avatar === target.avatar;
  const run = async (label, fn) => {
    try { await fn(); } catch (e) { skipped.add(label + "（" + e.message + "）"); }
  };
  if (w?.global) await run("全局世界书", () => {
    const desired = books(w.global);
    if (!desired) return;
    const prev = globalBooks();
    for (const name of prev) if (!desired.includes(name)) setGlobalBook(name, false);
    for (const name of desired) if (!prev.includes(name)) setGlobalBook(name, true);
  });
  if (w?.char) {
    if (!effective) skipped.add("角色世界书");
    else {
      if (w.char.ownOn != null) await run("角色自带书", () => {
        const name = charPrimaryBook(ci);
        if (!name || !valid(name) || !w.char.ownOn && !ownOffSupported()) skipped.add("角色自带书");
        else setOwnBookOff(ci.key, !w.char.ownOn);
      });
      if (w.char.extra) await run("角色附加书", () => {
        const extra = books(w.char.extra);
        if (extra) setCharExtraBooks(ci.key, extra);
      });
    }
  }
  if (w?.chat != null) await run("聊天世界书", async () => {
    if (!hasChat() || target.chat !== chatKeyNow()) skipped.add("聊天世界书");
    else if (chatBook() !== w.chat && (!w.chat || valid(w.chat))) await setChatBook(w.chat);
  });
  for (const [name, states] of Object.entries(w?.entries || {})) {
    if (!schemeWorldTargetCurrent(target)) return;
    if (valid(name)) await run("世界书条目「" + name + "」", () => restoreSchemeWorldBook(name, states, skipped, target));
    if (!schemeWorldTargetCurrent(target)) return;
  }
  if (rx?.global) await run("全局正则", () => writeRegexSwitches(null, schemeRuleChanges(globalRegexList(), rx.global, skipped)));
  if (rx?.char) await run("角色正则", async () => {
    if (!effective || currentChar()?.avatar !== ci.avatar) return skipped.add("角色正则");
    await writeRegexSwitches(ci, schemeRuleChanges(charRegexList(ci), rx.char, skipped));
  });
}
function schemeDraft(name) {
  const d = getDraft(name);
  return !d.dirty && d.savedSig && d.savedSig !== livePresetSig(name) ? getDraft(name, { fresh: true }) : d;
}
// 新建、编辑共用。分层勾选决定是否记录，层内复选框决定启用状态。
function schemeSections(d, scheme, persona, api) {
  const live = schemeLive(d), ci = currentChar();
  const w = scheme?.world, rx = scheme?.regex;
  const groups = d?.groups.groups || [];
  const initial = scheme ? scheme.scope : groups.filter(g => LIKELY.test(g.name)).map(g => g.id);
  const selected = Array.isArray(initial) ? groups.filter(g => initial.includes(g.id)) : [];
  const rules = schemeRules(d);
  const rg = regexSubgroups(d, rules) || [];
  const scope = rx?.preset?.scope ?? "all";
  if (Array.isArray(scope)) for (const id of scope) {
    if (!rg.some(g => g.id === id)) rg.push({ id, name: "已缺失分组 " + id, idx: [] });
  }
  const checked = v => v ? " checked" : "";
  const check = (attr, on, label) => `<label class="pa-inline-check"><input type="checkbox" ${attr}${checked(on)}> ${esc(label)}</label>`;
  const options = (names, saved, attr) => names.map(name => check(attr + ' value="' + esc(name) + '"', saved.includes(name), name)).join("");
  const availableBooks = new Set(listWorldbooks());
  const names = [...new Set([...availableBooks, ...(w?.global || []), ...(w?.char?.extra || []), w?.chat].filter(Boolean))];
  const own = charPrimaryBook(ci);
  const layer = (id, title, saved, available, content) => `<section class="pa-sl">${check('data-layer="' + id + '"' + (!available && !saved ? " disabled" : ""), saved, title)}
    <div data-layer-body="${id}">${content}</div>${available ? "" : '<small class="pa-hint">当前不可用</small>'}</section>`;
  const ruleList = (kind, list) => {
    const states = rx?.[kind] ?? live.regex[kind] ?? {};
    const labels = new Map(list.filter(Boolean).map(r => [schemeRuleKey(r), r.scriptName || r.id || "未命名"]));
    const missing = Object.keys(states).filter(k => !labels.has(k));
    if (!labels.size && !missing.length) return '<small>暂无正则</small>';
    const row = k => check('data-rule value="' + esc(k) + '"', Object.hasOwn(states,k) && states[k], labels.get(k) || k);
    const tools = prefix => `<div class="pa-sl-tools"><button type="button" class="pa-link" data-rall="1">${prefix}全选</button><button type="button" class="pa-link" data-rall="0">${prefix}全不选</button></div>`;
    const group = (name, keys, open) => `<div class="pa-sl-rgroup">
      <button type="button" class="pa-sl-rhead" data-rfold aria-expanded="${open}"><span>${esc(name)}</span><small></small><span class="pa-caret">${ICON.caret}</span></button>
      <div${open ? "" : " hidden"}>${tools("本组")}${keys.map(row).join("")}</div></div>`;
    const subs = regexSubgroups(null, list, kind, ci);
    const rows = subs ? subs.map(g => group(g.name, g.idx.map(i => schemeRuleKey(list[i])), subs.length <= 3 && !g.collapsed)).join("")
      : [...labels.keys()].map(row).join("");
    return tools("") + rows + (missing.length ? group("已缺失正则", missing, false) : "");
  };
  const section = (id,title,html) => `<details class="pa-tip-fold pa-sl-fold" data-part="${id}"><summary><b>${title}</b><small></small></summary><div class="pa-tip-body">${html}</div></details>`;
  const body = el(`<div class="pa-scheme-sections">
    ${section("prompts","提示词条目开关",`<fieldset class="pa-scope-set" ${d ? "" : "disabled"}>
      <label class="pa-inline-check"><input type="radio" name="pa-scope" value="all"${checked(!selected.length)}> 全部条目</label>
      <label class="pa-inline-check"><input type="radio" name="pa-scope" value="groups"${checked(selected.length)} ${groups.length ? "" : "disabled"}> 只保存勾选的分组</label>
      <div class="pa-groups-pick">${groups.map(g => check('data-g="' + esc(g.id) + '"', selected.includes(g), g.name)).join("")}</div></fieldset>`)}
    ${section("persona","人设","")}${section("api","主 API 与模型","")}
    ${section("world","世界书",
      layer("global","记录全局世界书",w?.global,true,options(names,w?.global ?? live.world.global,"data-book")) +
      layer("char","记录当前角色世界书",w?.char,ci,
        (own || w?.char?.ownOn != null ? check("data-own",w?.char?.ownOn ?? live.world.char?.ownOn,"自带书 · " + (own || "当前没有")) : "") +
        '<small>附加世界书</small>' + options(names.filter(n => n !== own || (w?.char?.extra ?? live.world.char?.extra)?.includes(n)),w?.char?.extra ?? live.world.char?.extra ?? [],"data-book")) +
      layer("chat","记录本聊天世界书",w?.chat != null,hasChat(),`<select class="pa-select" aria-label="本聊天世界书" data-chat-book><option value="">清空</option>${names.map(n => `<option${n === (w?.chat ?? live.world.chat) ? " selected" : ""} value="${esc(n)}">${esc(n)}</option>`).join("")}</select>`) +
      `<fieldset class="pa-sl pa-we">${check('data-we-layer="entries"',Object.keys(w?.entries || {}).length,"记录世界书条目开关")}
        <div data-we-books hidden><small>选择要记录的书。切换方案会更新共用书里的条目开关，不改变挂载。</small></div></fieldset>`)}
    ${section("regex","正则开关",
      layer("presetRx","记录预设自带正则",rx?.preset,d,`<label class="pa-inline-check"><input type="radio" name="pa-rscope" value="all"${checked(scope === "all")}> 全部正则</label>
        ${rg.length ? `<label class="pa-inline-check"><input type="radio" name="pa-rscope" value="groups"${checked(scope !== "all")}> 按百宝箱分组</label>` : ""}
        ${rg.map(g => check('data-rg value="' + esc(g.id) + '"',Array.isArray(scope) && scope.includes(g.id),g.name)).join("")}`) +
      layer("globalRx","记录全局正则",rx?.global,true,ruleList("global",globalRegexList())) +
      layer("charRx","记录当前角色正则",rx?.char,ci,ruleList("char",charRegexList(ci))))}
  </div>`);
  const q = sel => body.querySelector(sel);
  const many = sel => [...body.querySelectorAll(sel)];
  q("[data-part=persona] .pa-tip-body").append(persona.el);
  q("[data-part=api] .pa-tip-body").append(api.el);
  const entries = schemeEntryEditor(body, availableBooks, w?.entries || {});
  const enabled = id => q('[data-layer="' + id + '"]').checked;
  const picks = id => many('[data-layer-body="' + id + '"] [data-book]:checked').map(x => x.value);
  const read = (source = d, overwrite = false, summaryOnly = false) => {
    const now = overwrite ? schemeLive(source) : live;
    const different = source?.name !== d?.name;
    const range = different || q("[name=pa-scope]:checked").value === "all" ? "all" : many("[data-g]:checked").map(x => x.dataset.g);
    const world = {}, regex = {};
    if (enabled("global")) world.global = overwrite ? now.world.global : picks("global");
    if (enabled("char")) {
      world.char = overwrite ? now.world.char ?? w?.char : { extra: picks("char") };
      if (!overwrite && q("[data-own]")) world.char.ownOn = q("[data-own]").checked;
      if (!overwrite && !ci && w?.char) world.char = w.char;
    }
    if (enabled("chat")) world.chat = overwrite ? now.world.chat ?? w?.chat : q("[data-chat-book]").value;
    if (!summaryOnly) {
      const saved = entries.read(overwrite);
      if (saved) world.entries = saved;
    }
    if (enabled("presetRx")) {
      const rs = different || q("[name=pa-rscope]:checked")?.value === "all" ? "all" : many("[data-rg]:checked").map(x => x.value);
      const unchanged = rx?.preset && (!d || JSON.stringify(rs) === JSON.stringify(scope));
      const sourceRules = schemeRules(source);
      const sourceGroups = source === d ? rg : regexSubgroups(source, sourceRules) || [];
      const subset = rs === "all" ? sourceRules : sourceGroups.filter(g => rs.includes(g.id)).flatMap(g => g.idx.map(i => sourceRules[i]));
      regex.preset = !overwrite && unchanged ? rx.preset : { scope: rs, states: schemeRuleStates(subset) };
    }
    for (const k of ["global","char"]) if (enabled(k + "Rx")) {
      const picked = Object.fromEntries(many('[data-layer-body="' + k + 'Rx"] [data-rule]').map(x => [x.value,x.checked]));
      regex[k] = overwrite ? { ...picked, ...now.regex[k] } : picked;
    }
    return { scope: range, world: Object.keys(world).length ? world : null, regex: Object.keys(regex).length ? regex : null };
  };
  const update = () => {
    for (const node of many("[data-layer-body]")) node.hidden = !enabled(node.dataset.layerBody);
    for (const group of many(".pa-sl-rgroup")) {
      const inputs = group.querySelectorAll("[data-rule]");
      group.querySelector("small").textContent = group.querySelectorAll("[data-rule]:checked").length + "/" + inputs.length;
    }
    const result = read(d, false, true), conn = api.read();
    const apiSummary = conn
      ? [connLabel(conn, { model: false, group: false }), splitModelName(conn.model).name].filter(Boolean).join(" · ")
      : "";
    q("[data-part=api] summary small").title = connLabel(conn);
    const labels = { prompts: result.scope === "all" ? "全部条目" : result.scope.length + " 个分组",
      persona: persona.read().personaName, api: apiSummary,
      regex: schemeRxSummary(result.regex) };
    entries.setSummary(schemeWorldSummary(result.world));
    for (const [key,label] of Object.entries(labels)) q('[data-part="' + key + '"] summary small').textContent = label || "不记录";
  };
  body.addEventListener("change", e => {
    if (e.target.matches("[data-g]")) q("[name=pa-scope][value=groups]").checked = true;
    if (e.target.matches("[data-rg]")) q("[name=pa-rscope][value=groups]").checked = true;
    update();
  });
  body.addEventListener("click", e => {
    const head = e.target.closest("[data-rfold]");
    if (head) {
      const open = head.nextElementSibling.hidden;
      head.nextElementSibling.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
      return;
    }
    const btn = e.target.closest("[data-rall]");
    if (!btn) return;
    for (const input of btn.closest(".pa-sl-rgroup, .pa-sl").querySelectorAll("[data-rule]")) input.checked = btn.dataset.rall === "1";
    update();
  });
  update();
  return { body, read, entries };
}

// 编辑只读写 draftEntries。分页、搜索和折叠都不参与保存，也不影响未显示的开关。
function schemeEntryEditor(body, available, saved) {
  const root = body.querySelector(".pa-we");
  const enabled = root.querySelector("[data-we-layer]");
  const books = root.querySelector("[data-we-books]");
  const summary = body.querySelector("[data-part=world] summary small");
  const draftEntries = new Map();
  const selected = new Set(Object.keys(saved));
  const panels = new Map();
  const active = () => body.isConnected && !body.closest(".pa-out");
  let base = "", total = 0, on = 0;
  function paintSummary() {
    const text = enabled.checked && selected.size ? `条目 ${selected.size} 本（${on}/${total} 开）` : "";
    summary.textContent = [base, text].filter(Boolean).join(" · ") || "不记录";
  }
  function read(overwrite) {
    if (!enabled.checked || !selected.size) return null;
    return Object.fromEntries([...selected].map(name => [name, overwrite
      ? panels.get(name).snap.states : Object.fromEntries(draftEntries.get(name) || [])]));
  }
  function ready() {
    if (!enabled.checked) return true;
    for (const name of selected) if (!draftEntries.has(name)) {
      toast(`「${name}」${panels.get(name).snap?.error ? "读取失败，请重试或取消勾选" : "正在读取，请稍候"}`, "warning");
      return false;
    }
    return true;
  }
  async function refresh() {
    if (!enabled.checked) return true;
    const names = [...selected];
    const results = await Promise.all(names.map(name => panels.get(name).load(true, true)));
    if (!active()) return false;
    if (!results.every(Boolean)) {
      body.querySelector("[data-part=world]").open = true;
      toast("有世界书读取失败，未覆盖方案。请重试或取消勾选。", "warning");
      return false;
    }
    return true;
  }
  const events = ctx().eventTypes || ctx().event_types;
  if (!events?.WORLDINFO_UPDATED) books.append(el('<small class="pa-hint">酒馆无法通知条目变动。在别处修改后，请重新打开方案页核对。</small>'));
  if (!mods.wi?.reloadEditor) books.append(el('<small class="pa-hint">切换后，已打开的酒馆世界书编辑器需手动重开。</small>'));
  books.hidden = !enabled.checked;
  enabled.addEventListener("change", () => { books.hidden = !enabled.checked; });
  for (const name of new Set([...selected, ...available])) {
    const panel = el(`<div class="pa-we-book">
      <div class="pa-we-head">
        <label class="pa-inline-check"><input type="checkbox" data-we-book value="${esc(name)}"><span>${esc(name)}</span></label>
        <small aria-live="polite"></small><button type="button" class="pa-link" data-we-fold aria-expanded="false">展开</button>
      </div>
      <div class="pa-we-body" hidden></div></div>`);
    books.append(panel);
    const pick = panel.querySelector("[data-we-book]");
    const count = panel.querySelector("small");
    const fold = panel.querySelector("[data-we-fold]");
    const area = panel.querySelector(".pa-we-body");
    const state = { snap: null, load };
    panels.set(name, state);
    pick.checked = selected.has(name);
    let n = 0, timer, request = 0;
    function setDraft(states) {
      const draft = new Map(Object.entries(states));
      draftEntries.set(name, draft);
      n = [...draft.values()].filter(Boolean).length;
      if (pick.checked) { total += draft.size; on += n; }
    }
    if (pick.checked) setDraft(saved[name]);
    function paintCount() {
      fold.hidden = !pick.checked;
      const draft = draftEntries.get(name);
      count.textContent = !pick.checked ? "" : !available.has(name) ? "已缺失" : state.snap?.error ? "读取失败"
        : draft ? `${n}/${draft.size} 开` : "读取中…";
      paintSummary();
    }
    function expand(open) {
      area.hidden = !open;
      fold.setAttribute("aria-expanded", String(open));
      fold.textContent = open ? "收起" : "展开";
      fold.setAttribute("aria-label", fold.textContent + "「" + name + "」");
      if (open && !area.childElementCount) void load();
    }
    async function load(force = false, overwrite = false) {
      if (!overwrite) clearTimeout(timer);
      const id = ++request;
      if (!overwrite) area.innerHTML = "<small>正在读取…</small>";
      const snap = available.has(name) ? await schemeWorldSnapshot(name, force) : { error: "这本书已删除，保存时保留原记录。" };
      if (!active() || id !== request) return false;
      state.snap = snap;
      if (snap.error) {
        area.innerHTML = `<small>读取失败，${esc(snap.error)}</small> <button type="button" class="pa-link" data-we-retry>重试</button>`;
        area.querySelector("button").onclick = () => load(true);
        expand(pick.checked);
        paintCount();
        return false;
      }
      if (overwrite && draftEntries.has(name)) return true;
      if (!draftEntries.has(name)) setDraft(snap.states);
      const draft = draftEntries.get(name);
      paintCount();
      const missing = [...draft.keys()].filter(uid => !Object.hasOwn(snap.states,uid));
      const items = snap.items.concat(missing.map(uid => ({ uid, name: "已缺失条目 " + uid })));
      if (!items.length) {
        area.innerHTML = "<small>这本书没有条目</small>";
        return true;
      }
      area.innerHTML = `<input class="pa-input" data-we-filter aria-label="筛选条目" placeholder="按名称或编号筛选条目…" inputmode="search" autocomplete="off">
        <div class="pa-we-rows"></div><button type="button" class="pa-link" data-we-more hidden></button>`;
      const filter = area.querySelector("[data-we-filter]");
      const rows = area.querySelector(".pa-we-rows");
      const more = area.querySelector("[data-we-more]");
      let matches = items, shown = 0;
      function nextPage() {
        const page = matches.slice(shown, shown + 60);
        rows.insertAdjacentHTML("beforeend", page.map(x => {
          const checked = draft.has(x.uid) ? draft.get(x.uid) : x.on;
          return `<label class="pa-inline-check"><input type="checkbox" data-we-uid="${esc(x.uid)}"${checked ? " checked" : ""}><span>${esc(x.name)}${x.constant ? " · 常驻" : ""}${draft.has(x.uid) ? "" : "（未记录）"}</span></label>`;
        }).join(""));
        shown += page.length;
        more.hidden = shown >= matches.length;
        more.textContent = `显示更多（剩余 ${matches.length - shown} 条）`;
      }
      more.onclick = nextPage;
      filter.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!active() || !rows.isConnected) return;
          const q = filter.value.trim().toLowerCase();
          matches = q ? items.filter(x => x.name.toLowerCase().includes(q) || x.uid.includes(q)) : items;
          shown = 0;
          rows.scrollTop = 0;
          rows.innerHTML = matches.length ? "" : "<small>没有匹配的条目</small>";
          nextPage();
        }, 120);
      };
      rows.onchange = e => {
        e.stopPropagation();
        const input = e.target, uid = input.dataset.weUid;
        const delta = Number(input.checked) - Number(!!draft.get(uid));
        if (!draft.has(uid)) {
          total++;
          const label = input.nextElementSibling;
          label.textContent = label.textContent.replace(/（未记录）$/, "");
        }
        draft.set(uid, input.checked);
        n += delta;
        on += delta;
        paintCount();
      };
      nextPage();
      return true;
    }
    pick.onchange = () => {
      const sign = pick.checked ? 1 : -1;
      if (pick.checked) selected.add(name);
      else selected.delete(name);
      total += sign * (draftEntries.get(name)?.size || 0);
      on += sign * n;
      expand(pick.checked);
      paintCount();
    };
    fold.onclick = () => expand(area.hidden);
    fold.setAttribute("aria-label", "展开「" + name + "」");
    paintCount();
  }
  if (!panels.size) books.innerHTML = "<small>暂无世界书</small>";
  return { read, ready, refresh, setSummary(text) { base = text; paintSummary(); } };
}
