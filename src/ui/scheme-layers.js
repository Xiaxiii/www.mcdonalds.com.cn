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
  if (rx?.global) await run("全局正则", () => {
    for (const [i,on] of schemeRuleChanges(globalRegexList(), rx.global, skipped)) setGlobalRegexOn(i, on);
  });
  if (rx?.char) await run("角色正则", async () => {
    if (!effective || currentChar()?.avatar !== ci.avatar) return skipped.add("角色正则");
    const list = charRegexList(ci);
    const changes = schemeRuleChanges(list, rx.char, skipped);
    if (!changes.length) return;
    const next = list.slice();
    for (const [i,on] of changes) next[i] = { ...list[i], disabled: !on };
    await writeCharRegex(ci, next);
    for (const [i,on] of changes) {
      list[i].disabled = !on;
      if (currentChar()?.avatar === ci.avatar) syncNativeRegexBox("#saved_scoped_scripts", list[i]);
      noteRegexDisplay(list[i]);
    }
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
  const checked = v => v ? " checked" : "";
  const check = (attr, on, label) => `<label class="pa-inline-check"><input type="checkbox" ${attr}${checked(on)}> ${esc(label)}</label>`;
  const options = (names, saved, attr) => names.map(name => check(attr + ' value="' + esc(name) + '"', saved.includes(name), name)).join("");
  const names = [...new Set([...listWorldbooks(), ...(w?.global || []), ...(w?.char?.extra || []), w?.chat].filter(Boolean))];
  const own = charPrimaryBook(ci);
  const layer = (id, title, saved, available, content) => `<section class="pa-sl">${check('data-layer="' + id + '"' + (!available && !saved ? " disabled" : ""), saved, title)}
    <div data-layer-body="${id}">${content}</div>${available ? "" : '<small class="pa-hint">当前不可用</small>'}</section>`;
  const ruleList = (kind, list) => {
    const states = rx?.[kind] ?? live.regex[kind] ?? {};
    const labels = new Map(list.filter(Boolean).map(r => [schemeRuleKey(r), r.scriptName || r.id || "未命名"]));
    for (const k of Object.keys(states)) if (!labels.has(k)) labels.set(k, k + "（不可用）");
    return labels.size ? `<div class="pa-sl-tools"><button type="button" class="pa-link" data-rall="1">全选</button><button type="button" class="pa-link" data-rall="0">全不选</button></div>` +
      [...labels].map(([k,label]) => check('data-rule value="' + esc(k) + '"', states[k], label)).join("") : '<small>暂无正则</small>';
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
      layer("chat","记录本聊天世界书",w?.chat != null,hasChat(),`<select class="pa-select" aria-label="本聊天世界书" data-chat-book><option value="">清空</option>${names.map(n => `<option${n === (w?.chat ?? live.world.chat) ? " selected" : ""} value="${esc(n)}">${esc(n)}</option>`).join("")}</select>`))}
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
  const enabled = id => q('[data-layer="' + id + '"]').checked;
  const picks = id => many('[data-layer-body="' + id + '"] [data-book]:checked').map(x => x.value);
  const read = (source = d, overwrite = false) => {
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
    if (enabled("presetRx")) {
      const rs = different || q("[name=pa-rscope]:checked")?.value === "all" ? "all" : many("[data-rg]:checked").map(x => x.value);
      const unchanged = rx?.preset && (!d || JSON.stringify(rs) === JSON.stringify(scope));
      const sourceRules = schemeRules(source);
      const sourceGroups = source === d ? rg : regexSubgroups(source, sourceRules) || [];
      const subset = rs === "all" ? sourceRules : sourceGroups.filter(g => rs.includes(g.id)).flatMap(g => g.idx.map(i => sourceRules[i]));
      regex.preset = !overwrite && unchanged ? rx.preset : { scope: rs, states: schemeRuleStates(subset) };
    }
    for (const k of ["global","char"]) if (enabled(k + "Rx")) {
      regex[k] = overwrite ? now.regex[k] ?? rx?.[k] : Object.fromEntries(many('[data-layer-body="' + k + 'Rx"] [data-rule]').map(x => [x.value,x.checked]));
    }
    return { scope: range, world: Object.keys(world).length ? world : null, regex: Object.keys(regex).length ? regex : null };
  };
  const update = () => {
    for (const node of many("[data-layer-body]")) node.hidden = !enabled(node.dataset.layerBody);
    const result = read(), conn = api.read();
    const apiSummary = conn
      ? [connLabel(conn, { model: false, group: false }), splitModelName(conn.model).name].filter(Boolean).join(" · ")
      : "";
    q("[data-part=api] summary small").title = connLabel(conn);
    const labels = { prompts: result.scope === "all" ? "全部条目" : result.scope.length + " 个分组",
      persona: persona.read().personaName, api: apiSummary,
      world: schemeWorldSummary(result.world), regex: schemeRxSummary(result.regex) };
    for (const [key,label] of Object.entries(labels)) q('[data-part="' + key + '"] summary small').textContent = label || "不记录";
  };
  body.addEventListener("change", e => {
    if (e.target.matches("[data-g]")) q("[name=pa-scope][value=groups]").checked = true;
    if (e.target.matches("[data-rg]")) q("[name=pa-rscope][value=groups]").checked = true;
    update();
  });
  body.addEventListener("click", e => {
    const btn = e.target.closest("[data-rall]");
    if (!btn) return;
    for (const input of btn.closest(".pa-sl").querySelectorAll("[data-rule]")) input.checked = btn.dataset.rall === "1";
    update();
  });
  update();
  return { body, read };
}
