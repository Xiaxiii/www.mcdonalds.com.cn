function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url || "";
  }
}
// 2.5.0 按系列分类：一个密钥里 Claude、Gemini、GPT 混在一起时按名字分段。认不出的归「其他」
var MODEL_FAMILIES = [
  ["Claude", /claude|opus|sonnet|haiku/],
  ["Gemini", /gemini|gemma|imagen|veo\d|nano.?banana/],
  ["GPT", /gpt|chatgpt|dall-?e|davinci|codex|sora|(^|[^a-z0-9])o[1-9](?![0-9])/],
  ["DeepSeek", /deepseek/],
  ["Grok", /grok/],
  ["Qwen", /qwen|qwq/],
  ["Kimi", /kimi|moonshot/],
  ["GLM", /glm|zhipu/],
  ["豆包", /doubao/],
  ["MiniMax", /minimax|abab/],
  ["Llama", /llama/],
  ["Mistral", /mistral|mixtral|codestral|magistral/]
];
var FAMILY_ORDER = [...MODEL_FAMILIES.map(([n]) => n), "其他"];
function modelFamily(m) {
  const full = String(m || "").toLowerCase();
  // 中转站常在前面加「[0.07/次][出图gemini3]」这样的标签，先看去掉标签后的模型名
  const bare = full.replace(/^(\s*[\[【(（][^\]】)）]*[\]】)）])+\s*/, "");
  const find = (t) => MODEL_FAMILIES.find(([, re]) => re.test(t))?.[0];
  return find(bare) || find(full) || "其他";
}
function familyGroups(models) {
  const map = new Map();
  for (const m of models) {
    const f = modelFamily(m);
    if (!map.has(f)) map.set(f, []);
    map.get(f).push(m);
  }
  return [...map].sort((a, b) => FAMILY_ORDER.indexOf(a[0]) - FAMILY_ORDER.indexOf(b[0])).map(([name, list]) => ({ name, list }));
}
// 2.5.7 密钥框仍用密码框（键盘不记、读屏不念）。有的扩展或主题按「密码框」改样式（方角、白底），盖过麦当劳的：
// 外观写在元素自己的 style 上并加 !important，任何样式表都盖不过；颜色取配色变量，毛玻璃配色另给边框和内阴影
const KEY_INPUT_STYLE = FIELD_STYLE;
// 分段标题（按分类、按分组共用）
const secHead = (id, label, n, open, sub = "") => `<button type="button" class="pa-ksec" data-fold="${esc(id)}" aria-expanded="${open}"><span class="pa-sgcaret pa-acc-caret" aria-hidden="true">${FOLD_SVG}</span><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}<span class="pa-ksec-n">${n}</span></button>`;
const viewSeg = (views) => views.length > 1 ? `<div class="pa-seg pa-seg-s pa-kview" role="tablist" aria-label="模型显示方式">${views.map(([v, label]) => `<button type="button" data-v="${v}" role="tab">${label}</button>`).join("")}</div>` : "";
// 排序把手：两列三行小圆点
const ICON_GRIP = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.75 7.75 10 4.5l3.25 3.25"/><path d="M6.75 12.25 10 15.5l3.25-3.25"/></svg>';
const CHECK_MARK = '<span class="pa-mcheck" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg></span>';
// 2.15.0 模型框右端的上下双箭头（RareUI 选择器的 ChevronsUpDown）：面板以当前模型为中心向上下展开
const UPDOWN_SVG = '<svg viewBox="0 0 24 24"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>';
// 仅记录本机最近一天的实际回复和手动测试，不保存消息内容或错误原文。
function modelHistoryKey() {
  return "mcdonalds:model-history:" + userHandle();
}
function modelScope(site, key = site) {
  return JSON.stringify([site.source, (site.url || "").replace(/\/+$/, ""), key?.secretId || key?.localId || ""]);
}
function recentModels() {
  try {
    const now = Date.now();
    return JSON.parse(localStorage.getItem(modelHistoryKey()) || "[]").filter((r) => r?.t <= now && now - r.t < 864e5);
  } catch { return []; }
}
function noteModel(live, result) {
  if (!live?.model || !live.source) return;
  const scope = modelScope(live);
  const list = recentModels().filter((r) => r.scope !== scope || r.model !== live.model);
  list.unshift({ scope, model: live.model, result, t: Date.now() });
  try { localStorage.setItem(modelHistoryKey(), JSON.stringify(list.slice(0, 200))); } catch {}
  scheduleConnSync();
}
function bindModelHistory(on, events) {
  let pending = null;
  on(events.GENERATION_STARTED, (type, opts, dry) => {
    if (dry || type === "quiet" || type === "impersonate") return;
    const live = liveConnection();
    pending = live.mainApi === "openai" ? live : null;
  });
  on(events.MESSAGE_RECEIVED, (i) => {
    const msg = ctx().chat?.[i];
    if (!pending || !msg || msg.is_user || msg.is_system || !msg.mes?.trim()) return;
    const live = liveConnection();
    if (modelScope(pending) === modelScope(live) && pending.model === live.model) noteModel(pending, "已回复");
    pending = null;
  });
  for (const event of [events.GENERATION_STOPPED, events.GENERATION_ENDED, events.CHAT_CHANGED]) on(event, () => { pending = null; });
}
// 分类规则与手动选择分开保存。旧版只有 keyword，继续按单个字面字符串匹配。
function modelTerms(value) {
  return value.split(/[,，、]/).map((v) => v.trim()).filter(Boolean);
}
function modelRule(c) {
  if (typeof c.keyword !== "string" || !c.keyword.trim()) return {};
  const keyword = c.keyword.trim();
  if (!["any", "all"].includes(c.matchMode)) return { keyword };
  if (!modelTerms(keyword).length) return {};
  const exclude = typeof c.exclude === "string" ? c.exclude.trim() : "";
  return { keyword, matchMode: c.matchMode, ...(exclude ? { exclude } : {}) };
}
// 1.4.0：模型选择框。系统下拉框在平板上又宽又长，改为带搜索的列表，高度限制在屏幕内
// 2.5.0：一个选择框管单密钥和多密钥站点。
// 「按模型」平铺；「按分类」自建分类在前，没分进去的按系列（Claude、Gemini…）自动分段；「按分组」（多密钥）一个分组一段。
// 自建分类记在站点上（site.modelCats），一个模型可以同时在几个分类里。点「多选」勾选模型，新建分类或加入已有分类。
// 多密钥站点每个模型后面标出哪些分组有它，点模型名用排在上面的分组，点标签换；超过 2 个收成「+N」。
async function modelPicker({ site = null, keys = null, list = [], fetched = false, cur = "", curKey = null, title = "选择模型" }) {
  const multi = Array.isArray(keys) && keys.length > 1;
  const kname = (k) => keyName(site, k);
  // 刷新结果为空也是一份有效名单。当前模型可以手动使用，但不算站点返回的选项。
  const all = multi ? [...new Set(keys.flatMap((k) => k.models || []))] : [...new Set((list.length || fetched ? list : [cur]).filter(Boolean))];
  const allSet = new Set(all);
  const ownersOf = new Map(all.map((m) => [m, []]));
  if (multi) for (const k of keys) for (const m of new Set(k.models || [])) ownersOf.get(m).push(k);
  // 只保存手选名单和关键词。每次打开用最新模型列表匹配，不把命中结果写回手选名单。
  const matches = (rule) => {
    if (!rule.keyword) return [];
    const raw = rule.keyword.toLowerCase();
    const include = rule.matchMode ? modelTerms(raw) : [raw];
    const exclude = modelTerms((rule.exclude || "").toLowerCase());
    return all.filter((m) => {
      const name = m.toLowerCase();
      const has = (term) => name.includes(term);
      return (rule.matchMode === "all" ? include.every(has) : include.some(has)) && !exclude.some(has);
    });
  };
  const members = (c) => new Set([...c.models.filter((m) => allSet.has(m)), ...matches(c)]);
  const cats = () => site?.modelCats || [];
  const canCat = !!site || familyGroups(all).length > 1;
  const views = [["model", "按模型"], ...canCat ? [["cat", "按分类"]] : [], ...multi ? [["group", "按分组"]] : []];
  const history = new Map();
  const recent = [];
  const successful = new Set();
  if (site) {
    const records = recentModels();
    for (const k of multi ? keys : [site]) {
      const scope = modelScope(site, k);
      const rows = new Map();
      history.set(k, rows);
      for (const r of records) {
        if (r.scope !== scope || !allSet.has(r.model) || multi && !ownersOf.get(r.model).includes(k)) continue;
        rows.set(r.model, r);
        if (r.result !== "测试失败") {
          recent.push({ ...r, k });
          successful.add(r.model);
        }
      }
    }
    recent.sort((a, b) => b.t - a.t);
    if (recent.length) views.push(["recent", "近期成功"]);
  }
  const status = (m, k) => {
    const r = history.get(k)?.get(m);
    if (!r) return "";
    const minutes = Math.floor((Date.now() - r.t) / 60000);
    const ago = minutes < 1 ? "刚刚" : minutes < 60 ? minutes + "分钟前" : Math.floor(minutes / 60) + "小时前";
    return `<small class="pa-hint">${ago}${esc(r.result)}</small>`;
  };
  const saved = (site && (multi || site.modelView) ? site.modelView : settings().modelView) || "";
  let mode = { family: "cat", cat: "cat", group: "group", recent: "recent" }[saved] || "model";
  if (!views.some(([v]) => v === mode)) mode = "model";
  // 默认展开：多密钥的第一个分组；当前模型所在的第一个分类，没有就是它的系列
  const firstCat = cats().find((c) => members(c).has(cur));
  // 2.6.8 段落的展开、收起记住最后一次的状态（按站点存在设置 fold.mpick 里）；没动过的段落按默认：多密钥的第一个分组、当前模型所在的分类或系列
  const secDefault = new Set([multi ? keys[0].id : "", firstCat ? `c:${firstCat.id}` : `f:${modelFamily(cur || all[0])}`]);
  const secKey = (id) => `${site?.id || "live"}\u0001${id}`;
  const secOpen = {
    has: (id) => foldGet("mpick", secKey(id), secDefault.has(id)),
    set: (id, on) => foldSet("mpick", secKey(id), on, 300)
  };
  // 2.8.0 搜索时段落默认全部展开，也可逐段收起；换了搜索词重新全部展开，不改记住的展开状态
  const qClosed = new Set();
  let qLast = "";
  const isOpen = (id) => query() ? !qClosed.has(id) : secOpen.has(id);
  const more = new Set();
  // 多选：sel 是勾选的模型；editing 是正在编辑模型的分类
  let selecting = false;
  let editing = null;
  const sel = new Set();
  const body = el(`<div class="pa-mpick" style="${LIST_STYLE}">${viewSeg(views)}
      <div class="pa-mfind pa-mfind-ghost"><div class="pa-mfind-box"><svg class="pa-mfind-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-mfind-in" type="text" inputmode="search" enterkeyhint="search" autocorrect="off" spellcheck="false" aria-label="搜索或输入模型名" placeholder="搜索或输入模型名" autocapitalize="off" autocomplete="off"></div>${site ? '<button type="button" class="pa-swpill pa-edit-pill pa-keyword-add" hidden>关键词分类</button><button type="button" class="pa-swpill pa-edit-pill pa-selbtn">多选</button>' : ""}</div>
      <div class="pa-mseltools" hidden><span class="pa-selcnt"></span><button type="button" class="pa-link pa-selall"></button><button type="button" class="pa-link pa-selnone">清空</button><span class="pa-selacts"></span>
        <div class="pa-newcat" hidden><input class="pa-input" placeholder="分类名，如 Gemini 逆向、0.07/次" maxlength="60" aria-label="新分类名"><button type="button" class="pa-swpill pa-edit-pill" data-act="newcancel">取消</button><button type="button" class="pa-swpill" data-act="newok">确定</button></div></div>
      ${cur && (list.length || fetched || multi && keys.some((k) => k.modelsFetched)) && !allSet.has(cur) ? `<p class="pa-hint pa-mcur-miss">当前模型「${esc(cur)}」不在此站点的列表中</p>` : ""}
      <div class="pa-mpick-list" style="${LIST_STYLE}" role="listbox"></div></div>`);
  const input = body.querySelector("input");
  const box = body.querySelector(".pa-mpick-list");
  let picked = null;
  const query = () => input.value.trim();
  const hit = (m) => {
    const ql = query().toLowerCase();
    return (mode !== "recent" || successful.has(m)) && (!ql || m.toLowerCase().includes(ql));
  };
  const chip = (m, k) => {
    const on = m === cur && k.id === curKey;
    return `<button type="button" class="pa-kchip${on ? " on" : ""}" data-m="${esc(m)}" data-k="${esc(k.id)}" aria-pressed="${on}">${esc(kname(k))}${status(m, k)}</button>`;
  };
  const selRow = (m) => `<button type="button" class="pa-mpick-item pa-selrow${sel.has(m) ? " picked" : ""}" style="${ROW_STYLE}" data-sel="${esc(m)}" aria-label="${esc(m)}" aria-pressed="${sel.has(m)}"><span class="pa-mrow"><span class="pa-selbox" aria-hidden="true"></span>${modelLabel(m)}</span></button>`;
  const six = monitorGet(site).table;
  const metrics = monitorIndex(six);
  const pickerLabel = (m) => {
    const r = metrics.get(sixKey(m));
    return !r ? modelLabel(m) : `<span class="pa-six-name">${modelLabel(m)}<small>监控 · ${esc(six.group || "本站")} · ${monitorMetric(r)} · ${monitorTime(six.t)}</small></span>`;
  };
  const plainRow = (m, k = null) => {
    const on = m === cur && (!multi || k?.id === curKey);
    return `<button class="pa-mpick-item${on ? " on" : ""}" style="${ROW_STYLE}" data-m="${esc(m)}"${k ? ` data-k="${esc(k.id)}"` : ""} title="${esc(m)}" aria-label="${esc(m)}"${on ? ' aria-current="true"' : ""}><span class="pa-mrow">${pickerLabel(m)}${mode === "recent" && k ? `<em class="pa-chip">${esc(kname(k))}</em>` : ""}${status(m, k || site)}${on ? CHECK_MARK : ""}</span></button>`;
  };
  const keyRow = (m) => {
    const owners = ownersOf.get(m);
    const on = m === cur;
    let tail;
    if (owners.length <= 2) tail = owners.map((k) => chip(m, k)).join("");
    else if (more.has(m)) tail = owners.map((k) => chip(m, k)).join("") + `<button type="button" class="pa-kmore" data-more="${esc(m)}" aria-expanded="true" aria-label="收起分组">收起</button>`;
    else {
      const shown = owners.find((k) => on && k.id === curKey) || owners[0];
      tail = chip(m, shown) + `<button type="button" class="pa-kmore" data-more="${esc(m)}" aria-expanded="false" aria-label="还有 ${owners.length - 1} 个分组">+${owners.length - 1}</button>`;
    }
    return `<div class="pa-krow${on ? " on" : ""}"><button type="button" class="pa-kname" data-m="${esc(m)}" data-k="${esc(owners[0].id)}" title="${esc(m)}" aria-label="${esc(m)}"${on ? ' aria-current="true"' : ""}><span class="pa-mrow">${pickerLabel(m)}${on ? CHECK_MARK : ""}</span></button>${tail}</div>`;
  };
  const row = (m) => selecting ? selRow(m) : multi ? keyRow(m) : plainRow(m);
  const custom = () => {
    const q = query();
    return !selecting && q && !allSet.has(q) ? `<button class="pa-mpick-item pa-mpick-custom" style="${ROW_STYLE}" data-m="${esc(q)}"${multi ? ` data-k="${esc(keys[0].id)}"` : ""}>使用「${esc(q)}」</button>` : "";
  };
  const none = '<p class="pa-hint">没有匹配的模型，可直接输入名称</p>';
  const paint = () => {
    body.querySelectorAll(".pa-kview button").forEach((b) => {
      b.classList.toggle("on", b.dataset.v === mode);
      b.setAttribute("aria-selected", b.dataset.v === mode);
    });
    box.classList.toggle("pa-kpick", multi || mode !== "model");
    const q = query();
    if (q !== qLast) {
      qClosed.clear();
      qLast = q;
    }
    if (mode === "recent") {
      const hits = recent.filter((r) => hit(r.model));
      box.innerHTML = '<p class="pa-hint">近 24 小时收到回复或测试成功的模型</p>' +
        ((selecting ? [...new Set(hits.map((r) => r.model))].map(selRow) : hits.map((r) => plainRow(r.model, multi ? r.k : null))).join("") || '<p class="pa-hint">没有匹配的记录</p>');
    } else if (mode === "model") {
      box.innerHTML = custom() + all.filter(hit).map(row).join("") || none;
    } else if (mode === "cat") {
      const grouped = new Set();
      const tagAuto = cats().length > 0;
      let html = "";
      for (const c of cats()) {
        const present = [...members(c)];
        for (const m of present) grouped.add(m);
        const ms = present.filter(hit);
        if (q && !ms.length) continue;
        const id = `c:${c.id}`;
        const open = isOpen(id);
        html += `<div class="pa-ksec-wrap">${secHead(id, c.name, present.length, open, c.keyword ? "关键词" : "")}<button type="button" class="pa-icon-btn pa-cat-more" data-catmenu="${esc(c.id)}" aria-label="分类「${esc(c.name)}」的操作">⋯</button></div>${open ? ms.map(row).join("") : ""}`;
      }
      for (const f of familyGroups(all.filter((m) => !grouped.has(m)))) {
        const ms = f.list.filter(hit);
        if (q && !ms.length) continue;
        const id = `f:${f.name}`;
        const open = isOpen(id);
        html += secHead(id, f.name, f.list.length, open, tagAuto ? "自动" : "") + (open ? ms.map(row).join("") : "");
      }
      box.innerHTML = custom() + html || none;
    } else {
      box.innerHTML = keys.map((k) => {
        const ms = (k.models || []).filter(hit);
        const open = isOpen(k.id);
        const kc = !selecting && q && !(k.models || []).includes(q) ? `<button class="pa-mpick-item pa-mpick-custom" style="${ROW_STYLE}" data-m="${esc(q)}" data-k="${esc(k.id)}">使用「${esc(q)}」</button>` : "";
        const items = ms.map((m) => selecting ? selRow(m) : plainRow(m, k)).join("");
        const empty = !ms.length && !kc ? `<p class="pa-hint">${(k.models || []).length ? "没有匹配的模型" : "还没有模型列表，可在搜索框输入模型名称"}</p>` : "";
        return secHead(k.id, kname(k), (k.models || []).length, open, k.keyMask || "") + (open ? kc + items + empty : "");
      }).join("");
    }
    // 多选工具条：在搜索框下面，不用滑到底
    const bar = body.querySelector(".pa-mseltools");
    bar.hidden = !selecting;
    if (!selecting) bar.querySelector(".pa-newcat").hidden = true;
    const btn = body.querySelector(".pa-selbtn");
    if (btn) {
      const showKeyword = mode === "cat" && !selecting;
      body.querySelector(".pa-keyword-add").hidden = !showKeyword;
      input.placeholder = showKeyword ? "搜索模型" : "搜索或输入模型名";
      btn.textContent = selecting ? "取消" : "多选";
      btn.classList.toggle("pa-edit-pill", !selecting);
    }
    if (selecting) {
      const n = all.filter(hit).length;
      bar.querySelector(".pa-selall").textContent = q ? `全选搜索结果（${n}）` : `全选（${n}）`;
      bar.querySelector(".pa-selnone").hidden = !sel.size;
      bar.querySelector(".pa-selcnt").textContent = editing ? `「${editing.name}」${editing.keyword ? "手动" : ""}已选 ${sel.size}` : `已选 ${sel.size}`;
      bar.querySelector(".pa-selacts").innerHTML = editing
        ? '<button type="button" class="pa-swpill pa-edit-pill" data-act="cancel">取消</button><button type="button" class="pa-swpill" data-act="save">保存</button>'
        : `${cats().length ? '<button type="button" class="pa-swpill pa-edit-pill" data-act="addto">加入</button>' : ""}<button type="button" class="pa-swpill" data-act="newcat">新建分类</button>`;
    }
  };
  const stopSelect = () => {
    selecting = false;
    editing = null;
    sel.clear();
  };
  const saveCats = () => {
    if (!site.modelCats) site.modelCats = [];
    saveSettings();
  };
  const editKeyword = async (cat) => {
    const form = el(`<div class="pa-keyword-form">
      ${cat ? "" : '<label class="pa-field"><span>分类名</span><input class="pa-input" maxlength="60" placeholder="如 Gemini 4 Carbon"></label>'}
      <label class="pa-field"><span>模型名包含</span><input class="pa-input" name="include" value="${esc(cat ? cat.keyword || "" : input.value.trim())}" placeholder="如 Gemini，4，Carbon"></label>
      <div class="pa-seg pa-seg-s" role="group" aria-label="匹配方式">
        <button type="button" data-match="any">满足任一</button>
        <button type="button" data-match="all">满足全部</button>
      </div>
      <label class="pa-field"><span>排除关键词（可选）</span><input class="pa-input" name="exclude" value="${esc(cat?.exclude || "")}" placeholder="如 Preview，Test"></label>
      <p class="pa-hint">多个词用逗号或顿号分隔，不区分大小写。命中任一排除词就跳过。手动加入的模型不受影响。</p>
      <p class="pa-hint" aria-live="polite"></p></div>`);
    const fields = form.querySelectorAll("input");
    const word = form.querySelector("[name=include]");
    const exclude = form.querySelector("[name=exclude]");
    const preview = form.querySelector("[aria-live]");
    const buttons = form.querySelectorAll("[data-match]");
    let matchMode = cat?.matchMode || "any";
    const readRule = () => modelRule({ keyword: word.value, matchMode, exclude: exclude.value });
    const update = () => {
      for (const b of buttons) {
        const on = b.dataset.match === matchMode;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
      }
      const rule = readRule();
      preview.textContent = rule.keyword ? `当前匹配 ${matches(rule).length} 个模型` : cat ? "清空包含词后只保留手动加入的模型" : "请填写包含词";
    };
    for (const b of buttons) b.addEventListener("click", () => {
      matchMode = b.dataset.match;
      update();
    });
    form.addEventListener("input", update);
    update();
    const saved = await sheet({
      title: cat ? `「${cat.name}」的关键词` : "新建关键词分类", place: "center", body: form,
      actions: [{ label: "取消", value: null }, { label: "保存", kind: "primary", value: true, validate: () => {
        if (!readRule().keyword && exclude.value.trim()) {
          toast("请填写包含词，或同时清空排除词", "info");
          softFocus(word);
          return false;
        }
        if (cat) return true;
        const name = fields[0].value.trim();
        const duplicate = cats().some((c) => c.name === name);
        if (name && !duplicate && readRule().keyword) return true;
        toast(!name ? "请填写分类名" : duplicate ? "分类已存在，可在 ⋯ 里设置关键词" : "请填写关键词", "info");
        softFocus(!name || duplicate ? fields[0] : word);
        return false;
      } }],
      onMount: (w) => {
        form.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" || imeEnter(e)) return;
          if (!e.target.matches("input")) return;
          e.preventDefault();
          if (e.target !== word && e.target !== exclude) softFocus(word);
          else w.querySelector(".pa-btn-primary").click();
        });
        softFocus(fields[0]);
      }
    });
    if (!saved) return;
    if (!cat) {
      cat = { id: uid(), name: fields[0].value.trim(), models: [] };
      (site.modelCats ||= []).push(cat);
    }
    for (const key of ["keyword", "matchMode", "exclude"]) delete cat[key];
    Object.assign(cat, readRule());
    site.modelView = "cat";
    secOpen.set(`c:${cat.id}`, true);
    saveCats();
    input.value = "";
    paint();
    const heading = [...box.querySelectorAll("[data-catmenu]")].find((b) => b.dataset.catmenu === cat.id);
    heading?.scrollIntoView({ block: "nearest" });
  };
  body.querySelector(".pa-keyword-add")?.addEventListener("click", () => editKeyword());
  onSearchInput(input, () => paint(), all.length > 150 ? 120 : 0);
  paint();
  // 列表长时窗口固定高度，只滚列表，搜索框和工具条一直在上面
  // 2.12.30 从模型框点开时是贴着模型框的下拉（从框里长出来），其他入口仍是底部弹窗
  const anchor = recentAnchor();
  const drop = !!anchor?.matches?.(".pa-model-btn");
  await sheet({ title: `${title}（${all.length}）`, body, noFocus: !drop, place: drop ? "pop" : "", anchor: drop ? anchor : null, cls: `pa-sheet-picker${drop ? " pa-pop-model" : all.length > 10 ? " pa-sheet-tall" : ""}`, actions: [], onMount: (w) => {
    body.querySelector(".pa-kview")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b || b.dataset.v === mode) return;
      mode = b.dataset.v;
      if (site && (mode === "recent" || multi || site.modelView || site.modelCats?.length)) site.modelView = mode;
      else settings().modelView = mode;
      saveSettings();
      paint();
    });
    body.querySelector(".pa-selbtn")?.addEventListener("click", () => {
      if (selecting) stopSelect();
      else selecting = true;
      paint();
    });
    body.querySelector(".pa-selall").addEventListener("click", () => {
      all.filter(hit).forEach((m) => sel.add(m));
      paint();
    });
    // 清空：去掉全部勾选（只在搜索时，就只去掉搜索结果里的）
    body.querySelector(".pa-selnone").addEventListener("click", () => {
      if (query()) all.filter(hit).forEach((m) => sel.delete(m));
      else sel.clear();
      paint();
    });
    const newBox = body.querySelector(".pa-newcat");
    const newInput = newBox.querySelector("input");
    // 新建分类：名字就在工具条里填
    const makeCat = () => {
      const name = newInput.value.trim();
      if (!name) return softFocus(newInput);
      if (!site.modelCats) site.modelCats = [];
      const c = { id: uid(), name, models: all.filter((m) => sel.has(m)) };
      site.modelCats.push(c);
      saveCats();
      secOpen.set(`c:${c.id}`, true);
      toast(`已新建「${name}」，${c.models.length} 个模型`, "success");
      newInput.value = "";
      stopSelect();
      mode = "cat";
      input.value = "";
      paint();
    };
    newInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !imeEnter(e)) { e.preventDefault(); makeCat(); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); newBox.hidden = true; }
    });
    body.querySelector(".pa-mseltools").addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (!act) return;
      if (act === "newok") return makeCat();
      if (act === "newcancel") {
        newBox.hidden = true;
        newInput.value = "";
        return;
      }
      if (act === "cancel") {
        stopSelect();
        return paint();
      }
      if (act === "save") {
        editing.models = [...editing.models.filter((m) => !allSet.has(m)), ...all.filter((m) => sel.has(m))];
        saveCats();
        toast(`「${editing.name}」已保存，${members(editing).size} 个模型`, "success");
        stopSelect();
        return paint();
      }
      if (!sel.size) return toast("先勾选模型", "info");
      if (act === "newcat") {
        newBox.hidden = false;
        softFocus(newInput);
        return;
      }
      if (act === "addto") {
        const id = await pickBox("加入哪个分类", cats().map((c) => ({ label: c.name, sub: `${members(c).size} 个模型`, value: c.id })));
        const c = cats().find((x) => x.id === id);
        if (!c) return;
        const before = c.models.length;
        c.models = [...new Set([...c.models, ...all.filter((m) => sel.has(m))])];
        saveCats();
        secOpen.set(`c:${c.id}`, true);
        toast(`已加入「${c.name}」，新增 ${c.models.length - before} 个`, "success");
      }
      stopSelect();
      mode = "cat";
      input.value = "";
      paint();
    });
    box.addEventListener("click", async (e) => {
      const mo = e.target.closest("[data-more]");
      if (mo) {
        more.has(mo.dataset.more) ? more.delete(mo.dataset.more) : more.add(mo.dataset.more);
        return paint();
      }
      const cm = e.target.closest("[data-catmenu]");
      if (cm) {
        const c = cats().find((x) => x.id === cm.dataset.catmenu);
        if (!c) return;
        const a = await pickBox(`分类「${c.name}」`, [{ label: "编辑模型", sub: c.keyword ? "只调整手动加入的模型" : "勾选要留下的模型", value: "edit" }, { label: "设置关键词", sub: c.keyword || "按模型名自动匹配", value: "keyword" }, { label: "改名", value: "rename" }, { label: "删除分类", sub: "长按删除 · 模型不受影响", value: "del", danger: true, holdDelete: true }]);
        if (a === "keyword") return editKeyword(c);
        if (a === "edit") {
          selecting = true;
          editing = c;
          sel.clear();
          c.models.forEach((m) => allSet.has(m) && sel.add(m));
        } else if (a === "rename") {
          // 就在分类标题上改名
          const wrapEl = cm.closest(".pa-ksec-wrap");
          const name = wrapEl ? await inlineEdit(wrapEl, c.name) : await promptBox("分类改名", c.name);
          if (name) {
            c.name = name;
            saveCats();
          }
        } else if (a === "del") {
          site.modelCats = cats().filter((x) => x !== c);
          saveCats();
          toast(`已删除分类「${c.name}」`, "success");
        }
        return paint();
      }
      const f = e.target.closest("[data-fold]");
      if (f) {
        const id = f.dataset.fold;
        if (query()) qClosed.has(id) ? qClosed.delete(id) : qClosed.add(id);
        else secOpen.set(id, !secOpen.has(id));
        return paint();
      }
      const sr = e.target.closest("[data-sel]");
      if (sr) {
        sel.has(sr.dataset.sel) ? sel.delete(sr.dataset.sel) : sel.add(sr.dataset.sel);
        return paint();
      }
      const b = e.target.closest("[data-m]");
      if (!b) return;
      if (multi) {
        let k = b.dataset.k;
        // 点的是已选中的模型名，保留现在的分组
        if (b.classList.contains("pa-kname") && b.dataset.m === cur && (ownersOf.get(cur) || []).some((x) => x.id === curKey)) k = curKey;
        picked = { model: b.dataset.m, keyId: k };
      } else picked = b.dataset.m;
      w._close(null);
    });
    // 模型框下拉由 placeRare 定好了滚动位置（当前模型压在模型框上），这里不再居中
    if (!drop) scrollToView(box.querySelector(".pa-krow.on, .pa-mpick-item.on"));
  } });
  // 2.8.8 选中后先让窗口收起（约 160 毫秒的淡出），再交给酒馆换模型：酒馆换模型要重算提示词，
  // 在手机上要占住页面一两秒，同步做时窗口停在屏幕上、点 ✕ 也没反应
  // 2.15.0 模型框下拉：等选中的那一行收回模型框（RARE_CLOSE）再换，名字落定后整张卡才重画
  if (picked) await sleep(drop && !reduceMotion() ? RARE_CLOSE : 180);
  return picked;
}
// site：传了就能建分类（分类记在站点上）
function pickModel(list, cur, { title = "选择模型", site = null, fetched = site?.modelsFetched } = {}) {
  return modelPicker({ site, list, fetched, cur, title });
}
// 多密钥站点：选模型时一并选分组。cur：{ keyId, model }，返回 { model, keyId }
function pickKeyModel(site, cur, { title = "选择模型" } = {}) {
  return modelPicker({ site, keys: site.keys, cur: cur?.model || "", curKey: cur?.keyId || null, title });
}
// 2.8.8 中转站的模型名常带标签：「爱琴海」按次vt-gemini-3.1-pro[0.086]。拆成模型名和标签两行显示：
// 首尾的括号段（[] 【】 () （） 「」 『』 {}）、紧贴在英文模型名前的中文（按次、按量）算标签；拆完没剩下模型名时整名照旧
const TAG_OPEN = "[【(（「『<《{";
const TAG_CLOSE = { "[": "]", "【": "】", "(": ")", "（": "）", "「": "」", "『": "』", "<": ">", "《": "》", "{": "}" };
function splitModelName(m) {
  let s = String(m || "").trim();
  const head = [], tail = [];
  for (let guard = 0; guard < 6 && s && TAG_OPEN.includes(s[0]); guard++) {
    const end = s.indexOf(TAG_CLOSE[s[0]], 1);
    if (end < 0) break;
    head.push(s.slice(1, end).trim());
    s = s.slice(end + 1).trim();
  }
  const cjk = /^([㐀-鿿豈-﫿]{1,8})\s*(?=[A-Za-z])/.exec(s);
  if (cjk) {
    head.push(cjk[1]);
    s = s.slice(cjk[0].length);
  }
  for (let guard = 0; guard < 6 && s; guard++) {
    const close = s[s.length - 1];
    const open = Object.keys(TAG_CLOSE).find((k) => TAG_CLOSE[k] === close);
    const start = open ? s.lastIndexOf(open, s.length - 2) : -1;
    if (start <= 0) break;
    tail.unshift(s.slice(start + 1, -1).trim());
    s = s.slice(0, start).trim();
  }
  if (!s) return { name: String(m || "").trim(), tags: [] };
  return { name: s, tags: [...head, ...tail].filter(Boolean) };
}
// 模型名里的「/」「_」「:」后允许换行（「-」后浏览器本就会换）
const modelNameHtml = (name) => esc(name).replace(/([/_:])(?=[^\s])/g, "$1<wbr>");
function modelLabel(m) {
  const { name, tags } = splitModelName(m);
  return `<span class="pa-mlabel"><span class="pa-mn">${modelNameHtml(name)}</span>${tags.length ? `<span class="pa-mtags">${tags.map((t) => `<span>${esc(t)}</span>`).join("")}</span>` : ""}</span>`;
}
// 换模型按钮里的模型名和分组名，箭头不动
function setModelBtn(b, m, key = "") {
  b.querySelector(".pa-mlabel").outerHTML = m ? modelLabel(m) : '<span class="pa-mlabel"><span class="pa-mn">选择模型</span></span>';
  b.querySelector(".pa-model-key")?.remove();
  if (key) b.querySelector(".pa-mlabel").insertAdjacentHTML("afterend", `<em class="pa-chip pa-chip-cot pa-model-key">${esc(key)}</em>`);
}
// arrow：有模型列表可选时才显示 ▾（2.4.1 当前连接拉取到列表后才出现）
// key：多密钥站点当前分组的名称，跟在模型名后面
const modelBtn = (cur, attr, arrow = true, key = "") => `<button class="pa-model-btn" ${attr}${arrow ? ' aria-haspopup="listbox" aria-expanded="false"' : ""} title="${esc([cur, key].filter(Boolean).join(" · "))}">${cur ? modelLabel(cur) : '<span class="pa-mlabel"><span class="pa-mn">选择模型</span></span>'}${key ? `<em class="pa-chip pa-chip-cot pa-model-key">${esc(key)}</em>` : ""}${arrow ? `<i class="pa-drop-caret pa-updown" aria-hidden="true">${UPDOWN_SVG}</i>` : ""}</button>`;
// 2.3.3 推理格式记录：列表里看每个预设记住的设置，点「修改」手动改
var REASONING_FLAGS = [["auto_parse", "自动解析"], ["add_to_prompts", "添加到提示词"], ["auto_expand", "自动展开"], ["show_hidden", "显示隐藏内容"]];
const showBreaks = (s) => String(s ?? "").replace(/\r?\n/g, "↵");
function reasoningSummary(r) {
  const wrap = r.prefix || r.suffix ? `${showBreaks(r.prefix)} … ${showBreaks(r.suffix)}` : "无前后缀";
  const flags = [r.auto_parse ? "自动解析" : "不自动解析", ...REASONING_FLAGS.slice(1).filter(([k]) => r[k] === true).map(([, label]) => label)];
  return [r.name, wrap, flags.join("、")].filter(Boolean).join(" · ");
}
function reasoningTemplates() {
  try {
    const list = ctx().getPresetManager?.("reasoning")?.getPresetList?.()?.presets;
    if (Array.isArray(list) && list.length) return list.filter((t) => t?.name);
  } catch {}
  return [...document.querySelectorAll("#reasoning_select option")].map((o) => ({ name: o.value })).filter((t) => t.name);
}
// live：这是当前预设、跟随开着，保存即改酒馆现在的设置
async function editReasoning(name, init, live) {
  const base = { ...(reasoningNow() || {}), ...init };
  const has = (k) => base[k] !== undefined;
  const tpls = reasoningTemplates();
  if (has("name") && base.name && !tpls.some((t) => t.name === base.name)) tpls.unshift({ name: base.name });
  const text = (k, label) => has(k) ? `<label class="pa-field"><span>${label}<i class="pa-rws"></i></span><textarea class="pa-input pa-rtext" data-k="${k}" rows="2" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label>` : "";
  const body = el(`<div class="pa-form">
      <p class="pa-hint">${live ? "当前预设：保存后立即改酒馆「推理内容格式化」的设置。" : "切到这个预设时套用。"}</p>
      ${has("name") ? `<label class="pa-field"><span>模板</span>${tpls.length ? `<select class="pa-select" data-k="name">${tpls.map((t) => `<option value="${esc(t.name)}"${t.name === base.name ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select>` : `<input class="pa-input" data-k="name" value="${esc(base.name)}">`}</label>` : ""}
      ${text("prefix", "前缀")}${text("suffix", "后缀")}${text("separator", "分隔符")}
      <div class="pa-rflags">${REASONING_FLAGS.filter(([k]) => has(k)).map(([k, label]) => `<label class="pa-inline-check"><input type="checkbox" data-k="${k}"${base[k] ? " checked" : ""}> ${label}</label>`).join("")}</div>
      ${has("max_additions") ? `<label class="pa-field"><span>添加到提示词的最大条数</span><input class="pa-input" type="number" min="0" max="999" step="1" inputmode="numeric" data-k="max_additions" value="${esc(base.max_additions)}"></label>` : ""}
    </div>`);
  // 只有换行或空格时框里看着是空的，在标题旁标出来
  const mark = (t) => { t.closest(".pa-field").querySelector(".pa-rws").textContent = t.value && !t.value.trim() ? `（${showBreaks(t.value).replace(/ /g, "␣")}）` : ""; };
  // 前后缀常以换行开头，写进 HTML 会被吞掉，所以直接赋值
  body.querySelectorAll("textarea[data-k]").forEach((t) => {
    t.value = String(base[t.dataset.k] ?? "");
    mark(t);
    t.addEventListener("input", () => mark(t));
  });
  // 换模板时和酒馆一样带出该模板的前缀、后缀、分隔符
  body.querySelector("select[data-k=name]")?.addEventListener("change", (e) => {
    const t = tpls.find((x) => x.name === e.target.value);
    for (const k of ["prefix", "suffix", "separator"]) {
      const box = body.querySelector(`textarea[data-k=${k}]`);
      if (box && typeof t?.[k] === "string") {
        box.value = t[k];
        mark(box);
      }
    }
  });
  return sheet({
    title: `推理格式：${name}`,
    body,
    noFocus: true,
    guardDirty: true,
    actions: [{ label: "取消", value: null }, { label: "保存", kind: "primary", value: (w) => {
      const out = { ...init };
      w.querySelectorAll("[data-k]").forEach((x) => {
        const k = x.dataset.k;
        if (x.type === "checkbox") out[k] = x.checked;
        else if (k === "max_additions") {
          const n = Math.round(Number(x.value));
          out[k] = x.value.trim() !== "" && Number.isFinite(n) ? Math.min(999, Math.max(0, n)) : base[k];
        } else out[k] = x.value;
      });
      return out;
    } }]
  });
}
// 测试结果前的小圆圈图标：画出来的，勾和感叹号在圆里居中（字符在不同字体里会偏）
var RES_OK = '<svg class="pa-res-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M4.9 8.2l2.1 2.1 4.1-4.4"/></svg>';
var RES_BAD = '<svg class="pa-res-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M8 4.4v4.5"/><circle class="pa-res-dot" cx="8" cy="11.4" r=".9"/></svg>';
// 2.5.0 测试消息失败时的原因：站点给的报错原文，加一句最简单的解释
function apiErrorText(data) {
  const e = data?.error;
  let m = (typeof e === "object" && e ? e.message || e.msg : typeof e === "string" ? e : "") || data?.message || "";
  // 中转站常把上游的报错整个塞进 message 里，再拆一层
  for (let i = 0; i < 2 && typeof m === "string" && /^\s*\{/.test(m); i++) {
    try {
      const inner = JSON.parse(m);
      m = inner?.error?.message || inner?.message || (typeof inner?.error === "string" ? inner.error : "") || m;
    } catch { break; }
  }
  return typeof m === "string" ? m.trim() : "";
}
// 酒馆后台自己出错时只回 500，站点真正的状态码常写在报错文字里
// 站点常只写英文说法（如「Service Unavailable」），不写数字；酒馆有时还回 200
var HTTP_PHRASES = [[/bad request/i, 400], [/unauthori[sz]ed/i, 401], [/payment required/i, 402], [/forbidden/i, 403], [/not found/i, 404], [/request time-?out/i, 408], [/payload too large|entity too large/i, 413], [/too many requests/i, 429], [/internal server error/i, 500], [/bad gateway/i, 502], [/service unavailable/i, 503], [/gateway time-?out/i, 504]];
function errStatus(status, text) {
  const t = String(text || "");
  const inText = t.match(/\b(40[0-9]|41[0-9]|42[0-9]|5[0-2][0-9])\b/);
  const vague = !status || status < 400 || status === 500;
  if (inText && vague) return Number(inText[1]);
  const phrase = HTTP_PHRASES.find(([re]) => re.test(t))?.[1];
  if (phrase && vague) return phrase;
  return status >= 400 ? status : 0;
}
var API_ERROR_WORDS = [
  [/quota|insufficient|balance|credit|余额|额度|欠费/i, "额度不足"],
  [/invalid.{0,12}(api.?key|token|令牌)|incorrect api key|api key not valid|unauthori[sz]ed|无效的令牌|令牌.{0,6}(无效|过期|不存在)/i, "密钥无效"],
  [/model.?not.?found|does not exist|no available channel|无可用渠道|not support(ed)?.{0,10}model|模型不存在|不支持.{0,4}模型/i, "该分组无此模型"],
  [/rate.?limit|too many requests|请求过于频繁|频率限制/i, "请求太频繁"],
  [/context.?length|maximum context|too long|tokens? .{0,20}exceed|超出.{0,6}长度/i, "内容超长"],
  [/safety|blocked|content.?filter|审核|违规/i, "被审核拦截"],
  [/overloaded|过载/i, "上游过载"]
];
// 笼统的说法：有状态码时用状态码的解释
var API_ERROR_VAGUE = [
  [/timed? ?out|超时|没有回复/i, "超时"],
  [/failed to fetch|networkerror|load failed/i, "连不上酒馆"]
];
var API_STATUS_WORDS = { 400: "请求参数不对", 401: "密钥无效", 402: "余额不足", 403: "无权限", 404: "模型或网址不存在", 408: "超时", 413: "内容超长", 429: "太频繁或额度用完", 500: "站点出错", 502: "上游连不上", 503: "暂无可用渠道", 504: "上游超时", 520: "站点异常", 521: "服务器未开", 522: "连接超时", 523: "连不上服务器", 524: "处理超时", 529: "上游过载" };
// 一句话的问题：「503 暂无可用渠道」；都对不上时用报错原文
function explainApiError(status, text) {
  const word = API_ERROR_WORDS.find(([re]) => re.test(text || ""))?.[1];
  const vague = API_ERROR_VAGUE.find(([re]) => re.test(text || ""))?.[1];
  // 都对不上时也只写中文，英文原文点这一行看
  const why = word || API_STATUS_WORDS[status] || vague || (status >= 500 ? "站点出错" : status >= 400 ? "请求被拒绝" : String(text || "").trim() ? "未知错误" : "没有回复");
  return [status || "", why].filter(Boolean).join(" ");
}
// 2.5.10 站点文件：导出成 JSON，导入时也认别处常见的写法（url / baseUrl / api_key …）
var SITE_FILE_FORMAT = "麦当劳-站点";
var SITE_URL_FIELDS = ["url", "baseUrl", "baseURL", "base_url", "customUrl", "customURL", "custom_url", "apiUrl", "apiURL", "api_url", "api-url", "apiBase", "api_base", "apiHost", "api_host", "endpoint", "proxyUrl", "reverseProxy", "reverse_proxy", "host", "server"];
var SITE_KEY_FIELDS = ["key", "apiKey", "api_key", "apikey", "APIKey", "API_KEY", "token", "secret", "proxy_password", "sk"];
var SITE_NAME_FIELDS = ["name", "groupName", "siteName", "configName", "title", "label", "alias"];
var SITE_MODEL_FIELDS = ["model", "defaultModel", "default_model", "modelName", "model_name"];
var SITE_MODELS_FIELDS = ["models", "modelList", "model_list"];
var SITE_NOTE_FIELDS = ["note", "notes", "remark", "description", "desc"];
function sitePick(o, names) {
  for (const n of names) {
    const v = o?.[n];
    if (v != null && v !== "") return v;
  }
  return void 0;
}
// 模型可以是字符串，也可以是对象（customModel / model / id / name；别处的 name 常带站点前缀，排在后面）
const siteModelId = (m) => (typeof m === "string" ? m : String(m?.customModel || m?.model || m?.id || m?.name || "")).trim();
function siteModelsOf(v) {
  if (typeof v === "string") return v.split(/[\r\n,]+/).map((x) => x.trim()).filter(Boolean);
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((m) => !m?.isPlaceholder).map(siteModelId).filter(Boolean))];
}
function siteKeysIn(o) {
  const textKeys = (t) => String(t || "").split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean);
  const arr = sitePick(o, ["keys", "apiKeys", "api_keys", "tokens"]);
  if (Array.isArray(arr)) {
    return arr.flatMap((k) => {
      if (typeof k === "string") return textKeys(k).map((key) => ({ name: "", key }));
      if (!k || typeof k !== "object") return [];
      const key = String(sitePick(k, SITE_KEY_FIELDS) || "").trim();
      return [{ name: String(sitePick(k, ["name", "label", "group", "title"]) || "").trim(), key, model: String(sitePick(k, SITE_MODEL_FIELDS) || "").trim(), models: siteModelsOf(sitePick(k, SITE_MODELS_FIELDS)), ...(Array.isArray(k.balance) ? { balance: k.balance } : {}) }];
    });
  }
  const one = sitePick(o, SITE_KEY_FIELDS);
  return typeof one === "string" ? textKeys(one).map((key) => ({ name: "", key })) : [];
}
// 一个对象像不像站点：自定义类型要有 http 开头的网址；其他类型（OpenAI、Claude…）认 source
// catNames：文件里的分类（编号 → 名称），模型对象带 categoryIds 时据此建分类
function siteFromObject(o, fallbackName = "", catNames = new Map()) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const source = typeof o.source === "string" && SOURCES[o.source] ? o.source : "custom";
  const url = String(sitePick(o, SITE_URL_FIELDS) || "").trim();
  if (source === "custom" && !/^https?:\/\/\S+$/i.test(url)) return null;
  let host = "";
  try { host = url ? new URL(url).host : ""; } catch {}
  const rawModels = sitePick(o, SITE_MODELS_FIELDS);
  const models = siteModelsOf(rawModels);
  const active = Array.isArray(rawModels) ? rawModels.find((m) => m && typeof m === "object" && m.isActive && !m.isPlaceholder) : null;
  const model = String(sitePick(o, SITE_MODEL_FIELDS) || (active && siteModelId(active)) || "").trim();
  // 分类：我们自己的文件是 cats: [{ name, models }]；别处是模型上的 categoryIds
  const cats = new Map();
  const keywords = new Map();
  for (const c of Array.isArray(o.cats) ? o.cats : []) if (c?.name) {
    const name = String(c.name);
    cats.set(name, new Set(siteModelsOf(c.models)));
    keywords.set(name, modelRule(c));
  }
  if (Array.isArray(rawModels)) for (const m of rawModels) {
    if (!m || typeof m !== "object" || m.isPlaceholder) continue;
    const id = siteModelId(m);
    for (const cid of new Set([...(Array.isArray(m.categoryIds) ? m.categoryIds : []), m.categoryId].filter(Boolean))) {
      const name = catNames.get(String(cid));
      if (!id || !name) continue;
      if (!cats.has(name)) cats.set(name, new Set());
      cats.get(name).add(id);
    }
  }
  const keys = siteKeysIn(o);
  if (!keys.length) keys.push({ name: "", key: "" });
  for (const k of keys) {
    if (!k.model) k.model = keys.length === 1 ? model : "";
    if (!k.models?.length) k.models = models;
  }
  const name = String(sitePick(o, SITE_NAME_FIELDS) || fallbackName || host || SOURCES[source].label).trim();
  return { name, source, url: source === "custom" ? url : "", note: String(sitePick(o, SITE_NOTE_FIELDS) || "").trim(), keys, cats: [...cats].map(([n, ms]) => ({ name: n, models: [...ms], ...keywords.get(n) })).filter((c) => c.models.length || c.keyword) };
}
function parseSiteFile(text) {
  const data = JSON.parse(String(text).replace(/^\uFEFF/, ""));
  // 先找分类表：键名带 categor 的数组，元素有 id 和 name
  const catNames = new Map();
  const findCats = (v, depth) => {
    if (depth > 5 || !v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (Array.isArray(x) && /categor/i.test(k)) for (const c of x) if (c?.id != null && c?.name) catNames.set(String(c.id), String(c.name));
      if (x && typeof x === "object") findCats(x, depth + 1);
    }
  };
  findCats(data, 0);
  const out = [];
  const walk = (v, depth, name = "") => {
    if (depth > 5 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const me = siteFromObject(v, name, catNames);
    if (me) return out.push(me);
    for (const [k, x] of Object.entries(v)) walk(x, depth + 1, k);
  };
  walk(data, 0);
  return out;
}
// 2.11.5 站点模型跟随当前模型：在酒馆或本扩展里换了模型，使用中站点（当前分组）记的模型一起改，两处显示一致。
// 酒馆切换预设时会读入预设里存的模型，方案套用、切换连接时网址和模型先后变化，这些过程中不跟随
var modelSyncHold = 0;
function holdModelSync(ms) {
  modelSyncHold = Math.max(modelSyncHold, Date.now() + ms);
}
function followLiveModel() {
  if (Date.now() < modelSyncHold || connApplying > 0 || typeof applying !== "undefined" && applying) return false;
  const live = liveConnection();
  if (!live.model) return false;
  const s = settings();
  const active = s.sites?.find((x) => x.id === s.activeSiteId);
  const norm = (u) => String(u || "").replace(/\/+$/, "");
  if (!active || active.source !== live.source || live.source === "custom" && norm(active.url) !== norm(live.url)) return false;
  const k = siteKey(active);
  if (!k || siteMulti(active) && live.secretId && k.secretId !== live.secretId || k.model === live.model) return false;
  k.model = live.model;
  saveSettings();
  return true;
}
function keyMaskOf(text) {
  return text.length > 8 ? `${text.slice(0, 3)}…${text.slice(-4)}` : "已保存";
}
// liveBox：当前连接；sitesBox：站点列表；optsBox：两个选项（「方案」页把方案放在当前连接和选项之间）
function mountApi(liveBox, sitesBox, optsBox = sitesBox) {
  const sites = () => settings().sites;
  const activeSite = () => { const s=settings(); return s.sites.find(x=>x.id===s.activeSiteId); };
  // 2.4.0 底部选项行、2.5.0 多密钥站点点开的：2.6.6 起记住最后一次的展开、收起（foldGet / foldSet）
  const shortLabel = (source) => (SOURCES[source]?.label || source || "—").split("（")[0];
  // 2.5.0 测试结果：写在模型那一行下面；换了模型就不显示
  let liveTest = null;
  let sitesEditing = false;
  const sitesSel = new Set();
  // 2.5.0 ⋯ 在卡片里原地展开详情，不再弹窗
  // 酒馆实际在用的模型（测试用的就是它）
  const usingModel = (live = liveConnection()) => {
    const c = ctx();
    return (typeof c.getChatCompletionModel === "function" ? c.getChatCompletionModel() : "") || live.model || "";
  };
  function legacyModelList(site, live) {
    const key = siteKey(site);
    return key && !key.modelsFetched && (!key.secretId || key.secretId === live.secretId) ? key.models || [] : [];
  }
  // 2.8.0 余额：总余额、上一轮、近 24 / 48 小时用量。只在有余额接口的连接类型显示
  const hm = (t) => {
    const d = new Date(t);
    const p2 = (n) => String(n).padStart(2, "0");
    const today = new Date().toDateString() === d.toDateString();
    return `${today ? "" : `${d.getMonth() + 1}-${d.getDate()} `}${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  // 2.8.8 余额三行。2.12.19「三行齐平」：余额（主数值 + 上一轮、24h 用量）……右端查询圆钮；自动（每轮对话后查询、账户设置／填余额）……右端开关；
  // 每行左边的小标题和右边的控件各对齐一条线。两行包在可收放的 .pa-bal-acc 里，勾「显示余额」时平滑展开、收起
  let lastBalTotal = "";
  function rateField(s) {
    return `<label class="pa-field" data-show="custom"><span>折算比例（1 额度 = ? 元）</span><input class="pa-input" data-f="rate" type="text" inputmode="decimal" placeholder="留空或填 1 不折算" value="${esc(s.rmbRate || "")}"></label>
      <label data-show="custom"><input type="checkbox" data-f="raw" ${s.rmbMode==="raw"?"checked":""}> 直接乘网页显示数值</label>`;
  }
  function rateOk(v) {
    if (!v || Number.isFinite(+v) && +v>0) return true;
    toast("比例请填写大于零的数字","warning");
    return false;
  }
  function setRate(s,v,raw) {
    if (+v>0 && +v!==1) s.rmbRate=+v; else delete s.rmbRate;
    if (raw && s.rmbRate) s.rmbMode="raw"; else delete s.rmbMode;
  }
  async function rateEditor(s) {
    if (!s) return;
    const w=el(`<div>${rateField(s)}<p class="pa-hint">填写购买 1 站内美元实付的人民币金额。下方参考价需核实后使用。</p></div>`);
    const input=w.querySelector("[data-f=rate]");
    const meta=siteMeta(s);
    for (const [name,v] of [["网页识别",meta.webPrice],["站点接口",meta.topupPrice]]) {
      if (!Number.isFinite(v) || v<=0) continue;
      const b=el(`<button type="button" class="pa-btn pa-btn-s">${name} · 1 额度 = ${v} 元，填入</button>`);
      b.onclick=()=>{input.value=v;};
      w.append(b);
    }
    const ok=await sheet({place:"center",title:"实付比例",body:w,actions:[{label:"取消"},{label:"保存",kind:"primary",validate:()=>rateOk(input.value.trim()),value:true}]});
    if (ok) {
      setRate(s,input.value.trim(),w.querySelector("[data-f=raw]").checked);
      saveSettings();balEmit("all");render();
    }
  }
  function balCard(live) {
    const b = balanceSummary(live);
    if (!b.supported || !balShown()) return "";
    const cur = b.last?.cur || "$";
    const apiBal = ["acct","api"].includes(b.display.source);
    const total = b.display.value!=null ? fmtMoney(b.display.value) : b.last?.unl ? "不限额度" : "";
    const rate=live.source==="custom"?b.site?.rmbRate:null;
    const chip=rate>0 && rate!==1 ? `<button type="button" class="pa-chip pa-chip-dim pa-chip-btn" data-a="balrate" title="按 1 额度 = ${esc(rate)} 元折算，点击修改">×${esc(rate)}</button>` : "";
    let pause = "";
    if (!apiBal && b.manual) {
      if (b.err) pause = "查询失败，余额未更新";
      else if (!b.last || b.last.t < b.site.manualBalance.at) pause = "等待首次同步";
      else if (b.last.used == null && b.last.bal == null) pause = "无用量数据，已暂停扣减";
      else if (b.round && b.round.v == null) pause = "用量无法比较，已重新同步起点";
    }
    const used = pause ? [pause] : b.err && b.last ? ["上次查询结果"] : b.last ? [`${b.round && !b.round.gen ? "距上次查询" : "上一轮"} ${b.round ? fmtMoney(b.round.v, cur) : "—"}`, `24h ${b.d1.pairs ? fmtMoney(b.d1.sum, cur) : "—"}`] : [];
    const canSet = !apiBal && b.site;
    const when = b.busy ? "正在查询…" : b.display.source==="web" ? hm(b.site.manualBalance.at)+" 网页更新" : b.last ? `${hm(b.last.t)} 更新` : "尚未查询";
    const manual = b.display.source==="web" ? '<span class="pa-chip pa-chip-dim">网页</span>' : !apiBal && b.manual ? '<span class="pa-chip pa-chip-dim" title="手填的余额，按每次查到的用量扣减">手填</span>' : b.last?.acct && apiBal ? '<span class="pa-chip pa-chip-dim" title="站点账户的余额，用系统访问令牌查询">账户</span>' : "";
    // 2.11.4 中转站：用系统访问令牌查账户余额
    const links = [canSet ? `<button class="pa-link pa-bal-set" data-a="balset" type="button">${b.manual ? "改余额" : "填余额"}</button>` : "",
      live.source === "custom" && b.site ? `<button class="pa-link pa-bal-set" data-a="balacct" type="button">账户设置</button><button class="pa-link pa-bal-set" data-a="balrate" type="button">比例</button>` : ""].filter(Boolean).join("");
    const sub = used.length ? used.join(" · ") : total ? when : "";
    return `<div class="pa-bal pa-live-kv" aria-label="余额">
        <span class="pa-kv-k">余额</span>
        <div class="pa-kv-v pa-bal-top"><span class="pa-bal-main">${total ? `<b class="pa-bal-total pa-num" title="${esc(when)}">${esc(total)}</b>${manual}${chip}` : `<span class="pa-bal-time">${esc(when)}</span>`}${sub ? `<small class="pa-bal-used pa-num" title="${esc(when)}">${esc(sub)}</small>` : ""}</span>
          <button class="pa-icon-btn pa-bal-q has-morph" data-a="balq" type="button" aria-label="查询余额" title="查询余额（${esc(when)}）"${b.busy ? " disabled" : ""}>${icoMorph(ICON.refresh, b.busy ? "busy" : "idle")}</button></div>
        ${b.err ? `<p class="pa-live-res bad pa-kv-full">${RES_BAD}${esc(b.err)}${live.source === "custom" && b.site && !b.site.acct ? "。可在「账户设置」尝试查询账户余额。" : ""}</p>` : ""}
        <span class="pa-kv-k">自动</span>
        <div class="pa-kv-v pa-bal-acts"><span class="pa-bal-autot">每轮对话后查询${links ? `<span class="pa-bal-links">${links}</span>` : ""}</span><label class="pa-switch pa-bal-auto" title="每轮生成后自动查询余额"><input type="checkbox" data-o="balauto" aria-label="每轮生成后自动查询余额" ${settings().balanceAuto ? "checked" : ""}><i></i></label></div>
      </div>`;
  }
  // 2.11.7 流式输出：开关按「预设 + 站点」记下，切换预设或连接后自动套用
  // 2.11.8 一行写完：说明只写「跟随预设」或「已单独记录」，预设名、站点名放进提示；开关靠右，与余额的查询按钮同一条边
  function streamRow() {
    const combo = streamCombo();
    if (!combo) return "";
    const rule = streamRule(combo);
    const on = liveStream();
    const tip = rule === null ? `跟随预设「${combo.preset}」里存的设置` : `已记在「${combo.preset}」+「${combo.label}」`;
    return `<span class="pa-kv-k">流式</span><div class="pa-kv-v pa-stream"><span class="pa-stream-note" title="${esc(tip)}">${rule === null ? "跟随预设" : "已单独记录"}</span>${rule === null ? "" : '<button class="pa-link" data-a="streamforget" type="button" title="不再单独记录，跟随预设">改回跟随</button>'}<label class="pa-switch" title="流式输出（逐字显示）"><input type="checkbox" data-o="livestream" ${on ? "checked" : ""} aria-label="流式输出"><i></i></label></div>`;
  }
  // 2.12.19 原地补丁：切换站点、分组、模型时只改变了的字和类名，卡片节点不重建（底色、展开状态、过渡都在）
  // 换进来的状态胶囊（使用中 ⇄ 切换）轻轻放大入场
  const chipEnter = (n) => { if (n.matches?.(".pa-swpill, .pa-chip, .pa-site-del")) replay(n, "chip-enter", 260); };
  // 切换后顶部卡片：内容轻浮入场 + 一次柔绿边线回响
  let pendingSwap = false;
  // 测试、拉取进行中（三态图标：闪电 / 转圈 / 勾）
  let liveBusy = "", liveFlash = "";
  const flash = (what) => { liveFlash = what; setTimeout(() => { if (liveFlash === what) { liveFlash = ""; setIco(liveBox.querySelector(what === "test" ? ".pa-live-test" : ".pa-live-fetch"), "idle"); } }, 1200); };
  // 一键查余额：钱包圆钮横向舒展露出进度（1/N …），查完叠化成 ✓ 停 950ms 后收回
  const wallet = { st: "idle", total: 0, timer: 0 };
  let busySites = new Set();
  function render() {
    withRenderSettings(() => {
      renderLive();
      renderSites();
      renderOpts();
    });
  }
  function renderLive() {
    // 2.11.6 本浏览器里还有没存进酒馆密钥库的系统访问令牌：存进去，别的设备就能用
    if (multiKeySupported() && sites().some((x) => x.acct && !x.acct.secretId && balAcctLocal(x))) balAcctUpload().then((n) => { if (n) render(); }).catch(() => {});
    const live = liveConnection();
    const s = settings();
    const active = sites().find((x) => x.id === s.activeSiteId);
    const src = SOURCES[live.source];
    const sameSite = sameModelEndpoint(active, live);
    // 2.5.0 多密钥站点：在酒馆里换了密钥、正好是这个站点的另一个分组，跟着记过去
    if (sameSite && siteMulti(active) && live.secretId && siteKey(active).secretId !== live.secretId) {
      const k = active.keys.find((x) => x.secretId === live.secretId);
      if (k) {
        active.keyId = k.id;
        saveSettings();
      }
    }
    const ak = sameSite ? siteKey(active) : null;
    const refreshed = refreshedLiveModelOptions(live);
    const liveModels = refreshed || liveModelOptions(live);
    if (refreshed && live.source === "custom" && !connApplying) replaceCustomModelOptions(refreshed, live.model);
    // 尚未明确拉取的单密钥旧站点仍可从酒馆同步已加载的列表。
    if (!refreshed && !connApplying && ak && !siteMulti(active) && !ak.modelsFetched && (!ak.secretId || ak.secretId === live.secretId) && liveModels.length && JSON.stringify(ak.models || []) !== JSON.stringify(liveModels)) {
      ak.models = liveModels;
      saveSettings();
    }
    followLiveModel();
    const dot = `<span class="pa-dot pa-tag-ok-pill ${live.online ? "pa-dot-on" : ""}">${live.online ? "已连接" : "未连接"}</span>`;
    // 2.8.1 当前连接：名称、网址、模型、余额；测试、拉取、编辑为标题行的小图标，编辑一步打开站点窗口
    // 2.12.19 测试结果放在标题行的槽位里（单行，放不下省略），不撑高卡片
    const sub = live.url || src?.label || "";
    const bal = balCard(live);
    const res = liveTest && liveTest.model === usingModel(live) && liveTest.source === live.source && liveTest.url === (live.url || "") && liveTest.secretId === (live.secretId || null) ? liveTest : null;
    const testSt = liveBusy === "test" ? "busy" : liveFlash === "test" ? "ok" : "idle";
    const fetchSt = liveBusy === "fetch" ? "busy" : liveFlash === "fetch" ? "ok" : "idle";
    const html = `<div class="pa-row-head"><h3 class="pa-h">酒馆当前连接</h3>${balSupported(live.source) ? `<label class="pa-balshow"><input type="checkbox" data-o="balshow" ${balShown() ? "checked" : ""}>显示余额</label>` : ""}</div>
        <article class="pa-card pa-site pa-site-on pa-live live-card" data-morph-keep${active ? ` data-id="${esc(active.id)}"` : ""}>
          <div class="live-swap-body">
            <header>${dot}<b class="pa-live-name" title="${esc(src?.label || live.source || "")}">${esc(active ? active.name : shortLabel(live.source))}</b>${active ? "" : '<button class="pa-chip pa-chip-dim pa-chip-btn" data-a="capture" title="保存为站点">保存为站点</button>'}<span class="pa-live-resslot">${res ? `<span class="pa-live-res ${res.ok ? "ok" : "bad"}"${res.raw ? ` title="${esc(res.raw)}" data-a="testraw" role="button" tabindex="0"` : ` title="${esc(res.text)}"`}>${res.ok ? RES_OK : RES_BAD}${esc(res.text)}</span>` : ""}</span><span class="pa-live-ic">
              ${live.source === "custom" ? `<button class="pa-icon-btn pa-live-fetch has-morph" data-a="livefetch" type="button" aria-label="拉取模型列表" title="拉取模型列表"${fetchSt === "busy" ? " disabled" : ""}>${icoMorph(ICON.refresh, fetchSt)}</button>` : ""}
              <button class="pa-icon-btn pa-live-test has-morph" data-a="testmodel" type="button" aria-label="发送测试消息" title="发一句 Hi 测试，看选中的模型能不能用"${testSt === "busy" ? " disabled" : ""}>${icoMorph(ICON.bolt, testSt)}</button>
              ${active ? `<button class="pa-icon-btn pa-live-edit" data-a="edit" type="button" aria-label="编辑站点" title="编辑站点（网址、密钥、备注、删除）">${ICON.pencil}</button>` : ""}</span></header>
            ${sub && sub !== src?.label ? `<p class="pa-live-url pa-mono" title="${esc(sub)}">${esc(sub)}</p>` : ""}
            <div class="pa-live-model model-box">${modelBtn(live.model, 'data-a="livemodel"', !!refreshed || liveModels.length > 0 || sameSite && (siteMulti(active) || legacyModelList(active, live).length > 0), ak ? keyName(active, ak) : "")}</div>
            ${monitorSummary(live)}
          </div>
          ${balSupported(live.source) ? `<div class="pa-acc pa-bal-acc${bal ? " open" : ""}">${bal}</div>` : ""}
          ${(() => { const st = streamRow(); return st ? `<div class="pa-live-kv pa-live-stream">${st}</div>` : ""; })()}
        </article>`;
    if (liveBox.querySelector(".pa-live")) morphHtml(liveBox, html);
    else liveBox.innerHTML = html;
    // 余额刷新：主数值变了就柔绿一闪
    const tot = liveBox.querySelector(".pa-bal-total");
    const tv = tot?.textContent || "";
    if (tot && lastBalTotal && tv !== lastBalTotal) replay(tot, "bal-fresh", 900);
    lastBalTotal = tv;
    if (pendingSwap) {
      if (pendingSwap !== "model") {
        replay(liveBox.querySelector(".live-swap-body"), "is-breathing", 260);
        replay(liveBox.querySelector(".live-card"), "just-switched", 600);
      }
      pendingSwap = false;
    }
  }
  function renderModelChange(target) {
    withRenderSettings(() => {
      renderLive();
      if (target) renderSites(target);
    });
  }
  function siteUsage(s) {
    const usage = new Map();
    for (const sc of s.schemes) {
      const id = schemeConn(sc)?.siteId;
      if (!id) continue;
      if (!usage.has(id)) usage.set(id, new Set());
      usage.get(id).add(sc.preset);
    }
    return id => [...(usage.get(id) || [])];
  }
  function siteTitle(x, used, st) {
    return [x.model || "未选模型", used.length ? `用于 ${used.join("、")}` : "", st.err ? `余额查询失败：${st.err}` : ""].filter(Boolean).join(" · ");
  }
  function renderSchemeOptions() {
    renderOpts();
    // 保存方案时只同步已有站点名称的提示，保留连接页和站点卡片。
    const names = sitesBox.querySelectorAll(".pa-site-name");
    if (!names.length) return;
    const usedBy = siteUsage(settings());
    const byId = new Map(sites().map((x) => [String(x.id), x]));
    for (const name of names) {
      const x = byId.get(name.closest(".pa-sitecard")?.dataset.id);
      if (!x) continue;
      const title = siteTitle(x, usedBy(x.id), balShown() ? balSiteState(x) : {});
      if (name.title !== title) name.title = title;
    }
  }
  function renderSites(changedModel = null) {
    const s = settings();
    const usedBy = siteUsage(s);
    // 2.8.9 编辑站点时左侧出现把手，拖动或按 ↑ ↓ 调整站点顺序。2.12.19 把手槽常驻（平时宽 0），进整理态时滑出来
    const siteGrip = (x) => `<button type="button" class="pa-key-grip pa-site-grip" data-a="sitegrip" aria-label="「${esc(x.name)}」：拖动或按上下方向键调整顺序" title="拖动调整顺序">${ICON_GRIP}</button>`;
    const gripSlot = (x) => `<span class="grip-slot">${sitesEditing ? `${siteGrip(x)}<button type="button" class="pa-site-chk${sitesSel.has(x.id) ? " on" : ""}" data-a="sitetoggle" aria-label="选中站点" aria-pressed="${sitesSel.has(x.id)}">${sitesSel.has(x.id) ? "✓" : ""}</button>` : ""}</span>`;
    const delBtn = (x) => `<button class="pa-icon-btn pa-site-del pa-hold-del" data-a="del" data-hold-site="${esc(x.id)}" type="button" aria-label="长按删除「${esc(x.name)}」" title="长按删除"><svg class="pa-hd-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="pa-hd-fg" cx="18" cy="18" r="16" pathLength="100"/></svg>${ICON.trash}</button>`;
    const onChip = '<span class="pa-chip pa-site-on-chip">使用中</span>';
    const useBtn = '<button class="pa-swpill" data-a="use" type="button">切换</button>';
    // 2.4.0：站点不分组，每个站点一个独立的框（和方案下面的选项一样）
    const siteRow = (x) => {
      const used = usedBy(x.id);
      const on = x.id === s.activeSiteId;
      if (siteMulti(x)) return multiRow(x, on, used);
      const st = balShown() ? balSiteState(x) : {};
      const bal = balShown() ? balSiteText(x) : "";
      const sub = !balShown() ? x.model ? splitModelName(x.model).name : "未选模型" : st.busy ? "正在查询…" : st.err ? bal ? `余额 ${bal} · 未更新` : `查询失败：${st.err}` : bal ? `余额 ${bal}` : "余额未知";
      return `<div class="pa-sgroup pa-sitecard pa-site${on ? " pa-srow-on" : ""}${sitesEditing && sitesSel.has(x.id) ? " is-selected" : ""}" data-id="${esc(x.id)}">
            ${gripSlot(x)}<div class="pa-srow-main pa-site-name site-main" data-a="edit" role="button" tabindex="${sitesEditing ? -1 : 0}" aria-label="编辑「${esc(x.name)}」" title="${esc(siteTitle(x, used, st))}"><b>${esc(x.name)}</b><small class="pa-site-model pa-num${st.err && !st.busy ? " pa-site-bad" : ""}">${esc(sub)}</small></div>
            <span class="site-actions">${sitesEditing ? delBtn(x) : on ? onChip : useBtn}</span></div>`;
    };
    // 2.5.0 多密钥站点：点开每个分组一行，各有「切换」；折起时小字是当前分组和模型。
    // 2.12.19 收起时行尾除「N 组 ▸」外还有「切换」（切到上次用的分组）；整理态下分组收起、只留垃圾桶
    const multiRow = (x, on, used) => {
      const open = foldGet("sites", x.id) && !sitesEditing;
      const k = siteKey(x);
      const bal = balShown() ? balSiteText(x) : "";
      // 2.11.12 查全部站点时各分组分别查：折起时写查询中、失败几组；展开后每个分组写自己的余额。
      // 账户余额只查一次、手填余额各分组共用，都只写在上面
      const sts = balShown() ? x.keys.map((y) => balSiteState(x, y)) : [];
      const acct = !!balAcctOf(balLiveOf(x, k));
      const allBusy = sts.some((y) => y.busy);
      const nBad = allBusy ? 0 : sts.filter((y) => y.err).length;
      const balInfo = !balShown() ? "" : allBusy ? "正在查询…" : bal ? `余额 ${bal}` : "余额未知";
      const bad = nBad ? `<span class="pa-site-bad">${acct ? "查询失败" : `${nBad} 组查询失败`}</span>` : "";
      const info = [on ? esc(keyName(x, k)) : "", balInfo && esc(balInfo), bad].filter(Boolean).join(" · ");
      const lines = open ? `<div class="pa-klines pa-acc open">${x.keys.map((y, i) => {
        const cur = on && y.id === k.id;
        const ys = !acct && sts[i] || {};
        const yt = !ys.busy && !ys.err && balShown() && !acct && !x.manualBalance ? balSiteText(x, y) : "";
        const yb = ys.busy ? "正在查询…" : ys.err ? `<span class="pa-site-bad">查询失败：${esc(ys.err)}</span>` : yt ? `余额 ${esc(yt)}` : "";
        return `<div class="pa-kline${cur ? " pa-srow-on" : ""}" data-k="${esc(y.id)}" data-a="edit"><div class="pa-srow-main"><b>${esc(keyName(x, y))}</b><small class="pa-num"${ys.err ? ` title="${esc(ys.err)}"` : ""}>${[esc(y.model || "未选模型"), yb].filter(Boolean).join(" · ")}</small></div><span class="site-actions">${cur ? onChip : useBtn}</span></div>`;
      }).join("")}</div>` : "";
      // 和单密钥站点一样：点「切换」切换，点右边「N 组」展开、收起，点其他地方打开编辑窗口
      return `<div class="pa-sgroup pa-sitecard pa-site pa-site-multi${sitesEditing && sitesSel.has(x.id) ? " is-selected" : ""}${on ? " pa-srow-on" : ""}${open ? " open" : ""}" data-id="${esc(x.id)}">
            <div class="pa-site-mhead site-main" data-a="edit" role="button" tabindex="${sitesEditing ? -1 : 0}" aria-label="编辑「${esc(x.name)}」">
            ${gripSlot(x)}<div class="pa-srow-main"><b>${esc(x.name)}</b>${info ? `<small class="pa-site-model pa-num">${info}</small>` : ""}</div>
            <span class="site-actions">${sitesEditing ? delBtn(x) : `${on ? onChip : useBtn}<button class="pa-swpill pa-fold-pill" data-a="sitefold" type="button" aria-expanded="${open}" aria-label="${x.keys.length} 个分组，${open ? "收起" : "展开"}"><span>${x.keys.length} 组</span><span class="fold-caret" aria-hidden="true">${FOLD_SVG}</span></button>`}</span></div>${lines}</div>`;
    };
    // 2.12.19 标题右边：[钱包]（能查余额时）[＋][⋯]，都是 32px 圆钮；⋯ 里是排序与删除、导入、导出。
    // 整理态：[＋] 加钉在 ⋯ 原位的「完成」，右边界、高度不变
    if (changedModel && !sitesEditing) {
      const card=sitesBox.querySelector('.pa-sitecard[data-id="'+CSS.escape(changedModel.id)+'"]');
      if (card) {
        morphEl(card,el(siteRow(changedModel)),chipEnter);
        return;
      }
    }
    const n = sites().length;
    if (!n) sitesEditing = false;
    const balAll = balShown() && sites().some((x) => balSupported(x.source));
    const allBusy = !!BAL.all;
    const wst = allBusy ? "busy" : wallet.st === "ok" ? "ok" : "idle";
    const left = BAL.all?.size || 0;
    const wlabel = allBusy ? `${Math.max(0, wallet.total - left)}/${Math.max(wallet.total, left)}` : wallet.st === "ok" || wallet.st === "closing" ? "已更新" : "";
    const balAllBtn = balAll ? `<button class="pa-head-ico pa-balall wallet-btn has-morph${wst !== "idle" ? " is-open" : ""}" data-a="balall" type="button" aria-label="${allBusy ? "正在查询全部站点的余额" : "查询全部站点的余额"}" title="查询全部站点的余额"${allBusy ? " disabled" : ""}>${icoMorph(ICON.wallet, wst)}<span class="wallet-lbl-slot"><span class="wallet-lbl pa-num">${wlabel}</span></span></button>` : "";
    const addBtn = `<button class="pa-head-ico pa-head-add" data-a="new" type="button" aria-label="添加站点" title="添加站点">${ICON.plus}</button>`;
    const editBtn = n ? `<button class="pa-head-ico" data-a="sitesedit" type="button" aria-label="排序与删除站点" title="排序与删除站点">${ICON.pencil}</button>` : "";
    const selCnt = sitesSel.size;
    const allSel = n > 0 && sites().every((x) => sitesSel.has(x.id));
    // 2.24.0 小铅笔左移拉出胶囊（同正则删除键变形交互）：左侧伸出「全选 / 导入 / 导出」，再点小铅笔收起退出
    const editMorph = n ? `<div class="pa-edit-morph${sitesEditing ? " open" : ""}">
      <div class="pa-em-drawer" aria-hidden="${!sitesEditing}">
        <button type="button" class="pa-em-btn" data-a="sitesall">${allSel ? "全不选" : "全选"}</button>
        <button type="button" class="pa-em-btn" data-a="importsites">导入</button>
        <button type="button" class="pa-em-btn${selCnt ? " on" : ""}" data-a="exportsitesnow">导出${selCnt ? `(${selCnt})` : ""}</button>
        <button type="button" class="pa-em-trash pa-hold-del-batch${selCnt ? " ready" : ""}" data-a="delsiteshint"${selCnt ? "" : " disabled"} aria-label="长按批量删除已选站点" title="${selCnt ? "长按删除已选站点" : "先勾选要删除的站点"}"><svg class="pa-hd-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="pa-hd-fg" cx="18" cy="18" r="15.5" pathLength="100"/></svg>${ICON.trash}</button>
      </div>
      <button class="pa-head-ico pa-em-trig${sitesEditing ? " on" : ""}" data-a="${sitesEditing ? "sitesdone" : "sitesedit"}" type="button" aria-pressed="${sitesEditing}" aria-label="${sitesEditing ? "完成编辑" : "编辑、导入导出站点"}" title="${sitesEditing ? "完成" : "编辑、导入导出"}">${ICON.pencil}</button>
    </div>` : "";
    const headBtns = `<span class="pa-head-idle${sitesEditing ? " is-out" : ""}">${balAllBtn}${addBtn}</span>${editMorph}`;
    // 绑定站点原位长按删除事件（只绑一次）
    if (!sitesBox._siteDelBound) {
      sitesBox._siteDelBound = true;
      sitesBox.addEventListener("pa-sites-batch-del", () => {
        const picked = sites().filter((x) => sitesSel.has(x.id));
        if (!picked.length) return;
        const snapSites = JSON.parse(JSON.stringify(sites()));
        const snapActive = settings().activeSiteId;
        for (const t of picked) dropSite(t);
        sitesSel.clear();
        window.__paPushUndo?.(`批量删除 ${picked.length} 个站点`, () => {
          settings().sites = snapSites;
          settings().activeSiteId = snapActive;
          saveSettings();
          render();
        });
        toast(`已删除 ${picked.length} 个站点（酒馆密钥库中的密钥不会删除，可点顶栏撤销）`, "success");
        if (!sites().length) sitesEditing = false;
        render();
      });
      sitesBox.addEventListener("pa-site-hold-del", (ev) => {
        const sid = ev.detail?.siteId;
        const target = sites().find((x) => x.id === sid);
        if (!target) return;
        const snapSites = JSON.parse(JSON.stringify(sites()));
        const snapActive = settings().activeSiteId;
        dropSite(target);
        sitesSel.delete(sid);
        window.__paPushUndo?.(`删除站点「${target.name}」`, () => {
          settings().sites = snapSites;
          settings().activeSiteId = snapActive;
          saveSettings();
          render();
        });
        toast(`已删除「${target.name}」（酒馆密钥库中的密钥不会删除，可点顶栏撤销）`, "success");
        render();
      });
    }
    const syncOn = !!s.connectionSync;
    const syncText = !syncOn ? "将余额、近期模型和网页监控记录存入本账号的酒馆文件"
      : connSync.busy ? "正在同步…" : connSync.error || (connSync.last ? `上次同步 ${hm(connSync.last)}` : "等待同步");
    const syncRow = `<div class="pa-srow pa-conn-sync">
      <div class="pa-srow-main"><b>跨设备同步</b><small role="status">${esc(syncText)}</small></div>
      ${syncOn ? `<button type="button" class="pa-link" data-a="syncnow" ${connSync.busy ? "disabled" : ""}>${connSync.error ? "重试" : "立即同步"}</button>` : ""}
      <label class="pa-switch"><input type="checkbox" data-o="connsync" aria-label="跨设备同步余额记录和近期模型" ${syncOn ? "checked" : ""}><i></i></label>
    </div>`;
    const html = `
        <div class="pa-row-head"><h3 class="pa-h">站点${n ? whyBtn("sites") : ""}</h3><div class="pa-head-btns">${headBtns}</div></div>
        ${n ? `${whyNote("sites", sitesEditing ? "按住左侧把手拖动调整顺序，点垃圾桶删除站点。" : `点站点名修改详情、填余额。${balAll ? "点钱包查询全部站点的余额。" : ""}点 ⋯ 排序、删除站点，或导入、导出站点文件。导出的文件可在重装、换设备后导入。`)}<div class="pa-site-list">${sites().map(siteRow).join("")}</div>` : '<p class="pa-empty">暂无站点。可点 ＋ 添加、<span class="pa-nobr"><button class="pa-link" data-a="importsites" type="button">从文件导入</button>，</span>或保存上方的当前连接。</p>'}
        ${!sitesEditing && monitorSites().length ? '<button type="button" data-a="monitor-all" class="pa-link pa-monitor-all">站点监控与跨站对比</button>' : ""}
        ${n && !sitesEditing ? syncRow : ""}
        <input type="file" accept=".json,application/json,text/plain" data-import-sites hidden>`;
    // 站点顺序、个数不变时原地补丁；增删、导入、排序后整块重画
    const sig = `${sites().map((x) => x.id).join(",")}|${n}`;
    sitesBox.classList.toggle("is-curating", sitesEditing);
    if (sitesBox._sig === sig && sitesBox.querySelector(".pa-row-head")) morphHtml(sitesBox, html, chipEnter);
    else sitesBox.innerHTML = html;
    sitesBox._sig = sig;
    // 查全部余额时：哪个站点刚查完，那张卡轻轻泛一下淡绿
    const nowBusy = new Set(BAL.all?.size && balShown() ? sites().filter((x) => (siteMulti(x) ? x.keys : [x]).some((y) => balSiteState(x, y).busy)).map((x) => x.id) : []);
    for (const id of busySites) if (!nowBusy.has(id)) replay(sitesBox.querySelector(`.pa-sitecard[data-id="${CSS.escape(id)}"]`), "bal-breath", 700);
    busySites = nowBusy;
  }
  function renderOpts() {
    const s = settings();
    const info = (t, d) => `<div class="pa-srow"><div class="pa-srow-main"><b>${t}</b><small>${d}</small></div></div>`;
    const follow = s.reasoningFollowPreset === true;
    const rows = follow ? reasoningRows() : [];
    const kept = Object.keys(s.reasoningByPreset || {}).length;
    const reasoningBody = follow
      ? rows.map(reasoningRow).join("") + '<button class="pa-srow pa-optadd" data-a="reasoningadd" type="button">＋ 给其他预设设置</button>'
      : info("开启后", "离开预设时记下推理格式，切回时恢复") + (kept ? `<div class="pa-srow"><div class="pa-srow-main"><b>已记住 ${kept} 个预设</b></div><button class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel pa-hdel-hard" data-a="reasoningclear" data-hdel="hard">清除</button></div>` : "");
    if (optsBox === sitesBox) return;
    optsBox.innerHTML = `
        ${optCard("chattoast", `<input type="checkbox" data-o="chattoast" aria-label="换角色或聊天时，提示当前预设和模型" ${s.chatToast !== false ? "checked" : ""}>`, "换角色或聊天时，提示当前预设和模型", 0,
          info("换角色或聊天", "弹出当前预设和模型，3 秒后消失") + info("换预设", "API 不变") + info("切换方案", "预设、条目开关、人设一起换；方案记了 API 的也换"))}
        ${optCard("reasoning", `<input type="checkbox" data-o="reasoningfollow" aria-label="切换预设时，同时切换推理格式" ${follow ? "checked" : ""}>`, "切换预设时，同时切换推理格式", rows.length, reasoningBody)}`;
  }
  // 2.4.0 选项行：点这一行展开说明。2.12.16 左边箭头加标题展开，右边独立的开关（和「自动备份」一致）
  function optCard(key, check, label, count, body) {
    const on = foldGet("opts", key);
    return `<section class="pa-sgroup pa-optgroup${on ? " open" : ""}" data-w="${key}">
        <header class="pa-sghead pa-opthead" data-a="optfold" role="button" tabindex="0" aria-expanded="${on}"><span class="pa-sgcaret pa-acc-caret" aria-hidden="true">${FOLD_SVG}</span><span class="pa-optlabel">${label}</span>${count ? `<span class="pa-optcount">${count}</span>` : ""}<label class="pa-switch pa-optcheck">${check}<i></i></label></header>
        ${on ? `<div class="pa-sgbody">${body}</div>` : ""}</section>`;
  }
  // 跟随开着时，当前预设的记录就是酒馆现在的设置（离开时会照它记下），所以显示实时值，不给删除
  function reasoningRows() {
    const store = reasoningStore();
    const live = reasoningNow();
    const rows = Object.keys(store).filter((n) => n !== reasoningPreset).sort((a, b) => a.localeCompare(b, "zh")).map((n) => ({ name: n, r: store[n], cur: false }));
    if (reasoningPreset && live) rows.unshift({ name: reasoningPreset, r: live, cur: true });
    return rows;
  }
  // 2.4.0：前缀放进小方框，自动解析用圆点表示；完整设置在悬停提示里
  function reasoningRow(x) {
    const tag = showBreaks(x.r.prefix).trim();
    return `<div class="pa-srow pa-rrow${x.cur ? " pa-srow-on" : ""}" data-name="${esc(x.name)}">
          <div class="pa-srow-main"><b title="${esc(x.name)}">${esc(x.name)}</b>${x.cur ? '<span class="pa-chip">当前</span>' : ""}<small class="pa-rfmt" title="${esc(reasoningSummary(x.r))}"><code class="pa-rtag">${esc(tag || "无前缀")}</code><span class="pa-rauto${x.r.auto_parse ? " on" : ""}">${x.r.auto_parse ? "自动解析" : "不解析"}</span></small></div>
          <button class="pa-btn pa-btn-s" data-a="reasoningedit">修改</button>${x.cur ? "" : '<button class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel" data-a="reasoningdel" data-hdel="soft">删除</button>'}
        </div>`;
  }
  async function getModels(site) {
    return withSiteKey(site, () => fetchModelList(site));
  }
  // 2.5.0 多密钥站点：每个分组各拉一次模型列表。返回 { ok, bad: [失败的分组名] }
  async function fetchAllKeys(site, keys = site.keys) {
    const failed = [];
    const results = new Map();
    for (const k of keys) {
      try {
        results.set(k, await getModels(keyView(site, k.id)));
      } catch (e) {
        failed.push(k);
        console.warn("[麦当劳] 拉取模型失败", keyName(site, k), e);
      }
    }
    // 部分成功时，失败分组的旧名单不能混进本次结果。全部失败时保留上次的名单。
    if (results.size) for (const k of keys) Object.assign(k, { models: results.get(k) || [], modelsFetched: true });
    return { ok: results.size, bad: failed.map((k) => keyName(site, k)) };
  }
  const failMsg = (site, k) => `「${keyName(site, k)}」密钥请求失败（额度用完或已失效）`;
  // 编辑窗口里的一个密钥：已有的带着密钥库编号、模型；新加的只有编号
  const blankKey = () => ({ id: uid(), name: "", secretId: null, keyMask: "", localKey: false, model: "", models: [] });
  function dropSite(site) {
    trashAdd("site", site.name || "未命名站点", structuredClone(site), site.url ? hostOf(site.url) : SOURCES[site.source]?.label || "API 站点");
    settings().schemes.filter((sc) => schemeConn(sc)?.siteId === site.id).forEach((sc) => { sc.conn = { ...schemeConn(sc), siteId: null }; delete sc.siteId; });
    settings().sites = sites().filter((x) => x.id !== site.id);
    if (settings().activeSiteId === site.id) settings().activeSiteId = null;
    saveSettings();
  }
  async function editSite(site) {
    const isNew = !site;
    const s = site ? structuredClone(site) : { id: uid(), name: "", source: "custom", url: "", model: "", models: [], secretId: null, keyMask: "", note: "" };
    // 单密钥站点的密钥就是站点自己；进窗口时统一成一组，保存时一个就写回站点上
    let ks = siteMulti(s) ? s.keys : [{ id: uid(), name: "", secretId: s.secretId || null, keyMask: s.keyMask || "", localKey: !!s.localKey, localId: s.localId || (s.localKey || s.legacyKey ? s.id : undefined), legacyKey: s.legacyKey, model: s.model || "", models: s.models || [], modelsFetched: s.modelsFetched }];
    let curKey = siteMulti(s) ? siteKey(s).id : ks[0].id;
    const body = el(`<div class="pa-form">
            <label class="pa-field"><span>名称</span><input class="pa-input" data-f="name" value="${esc(s.name)}" placeholder="例如：某中转站"></label>
            <label class="pa-field"><span>类型</span><select class="pa-select" data-f="source">${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}" ${k === s.source ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
            <label class="pa-field" data-show="custom"><span>网址</span><input class="pa-input" data-f="url" value="${esc(s.url)}" placeholder="https://…/v1" inputmode="url" autocapitalize="off"></label>
            <div class="pa-field"><span class="pa-keyhead">密钥<button class="pa-icon-btn pa-key-add" data-f="keyadd" type="button" aria-label="加一个密钥" title="加一个密钥（同一站点的其他分组）">＋</button></span><div class="pa-keys" data-f="keys"></div></div>
            <div class="pa-field"><span>模型</span>${modelBtn(s.model, 'data-f="modelbtn" type="button"')}<input type="hidden" data-f="model" value="${esc(s.model || "")}"></div>
            <button class="pa-btn pa-btn-soft" data-f="fetch" type="button" data-show="custom">获取模型列表</button>
            ${balShown() ? `<div class="pa-field pa-acct" data-show="custom"><span class="pa-keyhead">账户余额查询${s.acct ? '<button class="pa-link pa-acct-off" data-f="acctoff" type="button">停用</button>' : ""}</span>
              <div class="pa-acct-row"><input class="pa-input pa-num pa-acct-uid" data-f="uid" value="${esc(s.acct?.uid || "")}" placeholder="用户 ID" aria-label="用户 ID" inputmode="numeric" autocomplete="off"><input class="pa-input pa-acct-tok" data-f="token" type="password" style="${KEY_INPUT_STYLE}" placeholder="${s.acct ? "系统访问令牌已保存，留空不改" : "系统访问令牌"}" aria-label="系统访问令牌" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore autocapitalize="off" autocorrect="off" spellcheck="false"></div>
              <small class="pa-hint" data-f="accthint">${s.acct ? "已开启：查的是整个账户的余额，各个密钥共用。" : "NewAPI、OneAPI 类中转站：在站点网页「个人设置」生成系统访问令牌，用户 ID 在同一页。填好后查整个账户的余额，密钥不限额度时也能查到。"}</small></div>` : ""}
            ${rateField(s)}
            ${s.webBalanceAuto?'<label data-show="custom"><input type="checkbox" data-f="webauto" checked> 自动用网页余额覆盖现有金额</label>':""}
            <label class="pa-field"${balShown() ? "" : " hidden"}><span>手填余额</span><input class="pa-input pa-num" data-f="bal" value="${esc(s.manualBalance ? fmtMoney(s.manualBalance.amount, s.manualBalance.cur) : "")}" placeholder="接口查不到余额时填，如 50、300" inputmode="decimal" autocomplete="off"><small class="pa-hint">首次查询建立起点，之后按站点用量差额扣减。查不到用量时需手动更新。</small></label>
            <label class="pa-field"><span>备注</span><textarea class="pa-input pa-note" data-f="note" rows="1" placeholder="例如：月卡至 11 月">${esc(s.note || "")}</textarea></label>
            <p class="pa-hint">${multiKeySupported() ? "密钥存入酒馆密钥库，本扩展只记录编号。" : "酒馆版本较旧，没有密钥库。密钥只保存在这个浏览器里，不写进酒馆设置文件；换设备、换浏览器需要重新填写。"}</p>
        </div>`);
    const keysBox = body.querySelector("[data-f=keys]");
    const hasKey = (k) => !!(k.secretId || k.localKey || k.legacyKey);
    // 框里还没存的密钥文字，按编号记下（重画密钥行时不丢）
    const typed = new Map();
    // 点了眼睛、正显示明文的密钥；已保存的密钥能看到时记在 revealed（只放在提示文字里，不当成新填的）
    const shown = new Set();
    const revealed = new Map();
    // 看不了时，在这一行下面说一句为什么
    const keyNote = new Map();
    const syncTyped = () => {
      keysBox.querySelectorAll(".pa-keyrow").forEach((row) => {
        const k = ks.find((x) => x.id === row.dataset.k);
        if (!k) return;
        // 2.5.15 框里是看到的已存密钥（没改）时，不算新填的，保存时不再存一遍
        const v = row.querySelector("[data-f=key]").value.trim();
        if (v && v === revealed.get(k.id)) typed.delete(k.id);
        else typed.set(k.id, v);
        const n = row.querySelector("[data-f=keyname]");
        if (n) k.name = n.value.trim();
      });
    };
    const paintKeys = () => {
      const many = ks.length > 1;
      keysBox.classList.toggle("pa-keys-many", many);
      keysBox.innerHTML = ks.map((k, i) => {
        const ph = hasKey(k) ? (k.keyMask ? `${k.keyMask} · 留空不改` : "不修改请留空") : many ? "粘贴密钥，可多行" : "留空则使用酒馆当前密钥，可多行粘贴";
        const cnt = (k.models || []).length ? `<span class="pa-key-cnt" title="拉取到的模型">✓ ${k.models.length}</span>` : "";
        return `<div class="pa-keyrow" data-k="${esc(k.id)}">
            ${many ? `<button type="button" class="pa-key-grip" aria-label="密钥 ${i + 1}：拖动或按上下方向键调整顺序" title="拖动调顺序，排在上面的优先">${ICON_GRIP}</button><input class="pa-input pa-key-name" data-f="keyname" value="${esc(k.name)}" placeholder="密钥 ${i + 1}" aria-label="密钥 ${i + 1} 的名称（分组名，可不填）">` : ""}
            <input class="pa-input pa-key-val" data-f="key" type="${shown.has(k.id) ? "text" : "password"}" style="${KEY_INPUT_STYLE}" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(ph)}" aria-label="${many ? `密钥 ${i + 1}` : "密钥"}" value="${esc(typed.get(k.id) || shown.has(k.id) && revealed.get(k.id) || "")}">
            <button class="pa-icon-btn pa-key-eye${shown.has(k.id) ? " on" : ""}" data-f="keyeye" type="button" aria-pressed="${shown.has(k.id)}" aria-label="${shown.has(k.id) ? "隐藏密钥" : "显示密钥"}" title="${shown.has(k.id) ? "隐藏密钥" : "显示密钥"}">${ICON.eye}</button>
            ${shown.has(k.id) && (typed.get(k.id) || revealed.get(k.id)) ? `<button class="pa-icon-btn pa-key-copy" data-f="keycopy" type="button" aria-label="复制密钥" title="复制密钥">${ICON.copy}</button>` : ""}
            ${cnt}${many ? `<button class="pa-icon-btn pa-key-del" data-f="keydel" type="button" aria-label="删除这个密钥" title="删除这个密钥">✕</button>` : ""}
          </div>${keyNote.has(k.id) ? `<p class="pa-hint pa-key-note">${esc(keyNote.get(k.id))}</p>` : ""}`;
      }).join("");
    };
    paintKeys();
    const sync = (w) => {
      const custom = w.querySelector("[data-f=source]").value === "custom";
      w.querySelectorAll("[data-show=custom]").forEach((x) => {
        x.hidden = !custom;
      });
    };
    const viewSite = () => ({ ...s, keys: ks, keyId: curKey });
    const setModel = (w, m, keyId = curKey) => {
      if (keyId) curKey = keyId;
      const k = ks.find((x) => x.id === curKey) || ks[0];
      k.model = m;
      w.querySelector("[data-f=model]").value = m;
      const b = w.querySelector("[data-f=modelbtn]");
      const kn = ks.length > 1 ? keyName(viewSite(), k) : "";
      b.title = [m, kn].filter(Boolean).join(" · ");
      setModelBtn(b, m, kn);
    };
    const readModel = (w) => w.querySelector("[data-f=model]").value.trim();
    const read = (w) => {
      syncTyped();
      return {
        name: w.querySelector("[data-f=name]").value.trim(),
        source: w.querySelector("[data-f=source]").value,
        url: w.querySelector("[data-f=url]").value.trim(),
        model: readModel(w),
        note: w.querySelector("[data-f=note]").value.trim(),
        webAuto:w.querySelector("[data-f=webauto]")?.checked,
        rate:w.querySelector("[data-f=rate]").value.trim(),rawRate:w.querySelector("[data-f=raw]").checked,
        bal: w.querySelector("[data-f=bal]").value.trim(),
        uid: w.querySelector("[data-f=uid]")?.value.trim() || "",
        token: w.querySelector("[data-f=token]")?.value.trim().replace(/^Bearer\s+/i, "") || "",
        acctOff
      };
    };
    // 2.11.15 账户余额查询的「停用」：保存时才删令牌
    let acctOff = false;
    // 这个对话框里存进密钥库的新密钥。取消时删掉；同一个对话框里换过、删掉的，旧的也删掉
    const madeKeys = [];
    const madeLocal = [];
    const localIdOf = (k) => k.localId || (ks.length > 1 || ks[0] !== k ? `${s.id}.${k.id}` : s.id);
    const persistKey = async (k, v) => {
      const text = typed.get(k.id);
      if (!text) return;
      if (multiKeySupported()) {
        const label = ks.length > 1 ? `麦当劳\xB7${v.name || "站点"}\xB7${keyName(viewSite(), k)}` : `麦当劳\xB7${v.name || "站点"}`;
        const id = await storeKey(v.source, text, label);
        madeKeys.push({ source: v.source, id });
        k.secretId = id;
        delete k.legacyKey;
      } else {
        const lid = localIdOf(k);
        if (!setLocalKey(lid, text)) throw new Error("浏览器不允许保存密钥（可能是无痕模式）");
        madeLocal.push(lid);
        k.localKey = true;
        k.localId = lid;
        delete k.legacyKey;
      }
      k.keyMask = keyMaskOf(text);
      k.models = [];
      delete k.modelsFetched;
      typed.delete(k.id);
    };
    const clearChangedEndpointModels = (v) => {
      if (sameModelEndpoint(s, v)) return;
      for (const k of ks) {
        k.models = [];
        delete k.modelsFetched;
      }
    };
    // 多个密钥时，新加了却没填的行不算
    const liveKeys = () => {
      if (ks.length < 2) return ks;
      const hit = ks.filter((k) => hasKey(k) || typed.get(k.id));
      return hit.length ? hit : [ks[0]];
    };
    const r = await sheet({
      title: isNew ? "添加站点" : `编辑「${s.name}」`,
      body,
      noFocus: !isNew,
      guardDirty: (w) => JSON.stringify([read(w), ks.map((k) => [k.id, k.name, typed.get(k.id) || ""])]),
      onMount: (w) => {
        sync(w);
        setModel(w, (ks.find((x) => x.id === curKey) || ks[0]).model || "");
        w.querySelector("[data-f=source]").addEventListener("change", () => sync(w));
        w.querySelector("[data-f=acctoff]")?.addEventListener("click", (e) => {
          acctOff = !acctOff;
          e.currentTarget.textContent = acctOff ? "不停用" : "停用";
          w.querySelector("[data-f=accthint]").textContent = acctOff ? "保存后停用，删除保存的令牌；改回按密钥查余额。" : "已开启：查的是整个账户的余额，各个密钥共用。";
          w.querySelector("[data-f=uid]").disabled = w.querySelector("[data-f=token]").disabled = acctOff;
        });
        w.querySelector("[data-f=keyadd]").addEventListener("click", () => {
          syncTyped();
          ks.push(blankKey());
          paintKeys();
          setModel(w, readModel(w));
        });
        // 眼睛：显示、隐藏密钥。刚填的直接看；已保存的，用本浏览器留的那份，没有再问酒馆
        keysBox.addEventListener("click", async (e) => {
          const eye = e.target.closest("[data-f=keyeye]");
          if (!eye) return;
          syncTyped();
          const id = eye.closest(".pa-keyrow").dataset.k;
          const k = ks.find((x) => x.id === id);
          if (shown.has(id)) shown.delete(id);
          else {
            shown.add(id);
            if (!typed.get(id) && hasKey(k) && !revealed.has(id)) {
              // 只存在这个浏览器里的（旧版酒馆）直接读；存在酒馆密钥库的去问酒馆
              const local = !k.secretId ? getLocalKey({ id: s.id, localId: k.localId, legacyKey: k.legacyKey }) : null;
              const got = local ? { value: local } : k.secretId ? await revealSecret(w.querySelector("[data-f=source]").value, k.secretId) : {};
              if (got.value) revealed.set(id, got.value);
              else {
                shown.delete(id);
                keyNote.set(id, got.blocked ? "这把密钥是更新前或在别的浏览器里存的，这里没留底。重新粘贴一次保存，以后就能看；或在酒馆的 config.yaml 里把 allowKeysExposure 改成 true，重启酒馆。" : k.secretId ? "没取到这个密钥，可能已从酒馆密钥库删除。重新粘贴一次就行。" : "这个密钥只存在这个浏览器里，看不了全文；要确认就重新粘贴一次。");
              }
            }
          }
          paintKeys();
        });
        keysBox.addEventListener("click", async (e) => {
          const b = e.target.closest("[data-f=keycopy]");
          if (!b) return;
          const input = b.closest(".pa-keyrow").querySelector("[data-f=key]");
          const text = input.value.trim();
          if (!text) return;
          const ok = await copyText(text, input);
          toast(ok ? "已复制" : "复制失败，长按框里的密钥手动复制", ok ? "success" : "warning");
        });
        keysBox.addEventListener("click", (e) => {
          if (!e.target.closest("[data-f=keydel]")) return;
          syncTyped();
          const id = e.target.closest(".pa-keyrow").dataset.k;
          ks = ks.filter((k) => k.id !== id);
          typed.delete(id);
          if (curKey === id) curKey = ks[0].id;
          paintKeys();
          setModel(w, (ks.find((x) => x.id === curKey) || ks[0]).model || "");
        });
        keysBox.addEventListener("input", (e) => {
          if (e.target.matches("[data-f=keyname]")) {
            syncTyped();
            setModel(w, readModel(w));
          }
        });
        // 一次粘贴多行：一行一个密钥，拆成多行
        keysBox.addEventListener("paste", (e) => {
          const box = e.target.closest("[data-f=key]");
          if (!box) return;
          const lines = (e.clipboardData?.getData("text") || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
          if (lines.length < 2) return;
          e.preventDefault();
          syncTyped();
          const id = box.closest(".pa-keyrow").dataset.k;
          let i = ks.findIndex((k) => k.id === id);
          typed.set(id, lines[0]);
          for (const line of lines.slice(1)) {
            const k = blankKey();
            ks.splice(++i, 0, k);
            typed.set(k.id, line);
          }
          paintKeys();
          setModel(w, readModel(w));
          toast(`已拆成 ${lines.length} 个密钥，可在左边填分组名`, "success");
        });
        // 2.8.9 按住把手拖动调顺序（排在上面的优先），也可聚焦把手后按 ↑ ↓
        dragSort(keysBox, { grip: ".pa-key-grip", row: ".pa-keyrow", onDrop: (from, to, how) => {
          syncTyped();
          keyNote.clear();
          moveItem(ks, from, to);
          paintKeys();
          setModel(w, readModel(w));
          if (how.keyboard) keysBox.querySelectorAll(".pa-key-grip")[to]?.focus();
        } });
        // 2.9.1 备注随内容增高，长备注在手机上完整显示
        const note = w.querySelector("[data-f=note]");
        const fitNote = () => { note.style.height = "auto"; note.style.height = note.scrollHeight + 2 + "px"; };
        note.addEventListener("input", fitNote);
        requestAnimationFrame(fitNote);
        setTimeout(fitNote, 350);
        w.querySelector("[data-f=modelbtn]").addEventListener("click", async () => {
          syncTyped();
          const view = viewSite();
          if (ks.length > 1) {
            const m = await pickKeyModel(view, { keyId: curKey, model: readModel(w) });
            s.modelView = view.modelView;
            if (view.modelCats) s.modelCats = view.modelCats;
            if (m) setModel(w, m.model, m.keyId);
            return;
          }
          const m = await pickModel(ks[0].models || [], readModel(w), { site: s, fetched: !!ks[0].modelsFetched });
          if (m) setModel(w, m);
        });
        w.querySelector("[data-f=fetch]").addEventListener("click", async (ev) => {
          const v = read(w);
          if (!v.url) return toast("请填写网址");
          const btn = ev.target;
          btn.disabled = true;
          btn.textContent = "获取中…";
          try {
            const use = liveKeys();
            for (const k of use) await persistKey(k, v);
            clearChangedEndpointModels(v);
            Object.assign(s, { source: v.source, url: v.url, name: v.name || s.name });
            if (use.length > 1) {
              const view = { ...viewSite(), keys: use };
              const { ok, bad } = await fetchAllKeys(view, use);
              paintKeys();
              const n = new Set(use.flatMap((k) => k.models || [])).size;
              if (bad.length) toast(`${bad.map((x) => `「${x}」`).join("")}密钥请求失败（额度用完或已失效）`, "warning");
              if (ok && n) {
                toast(`已获取 ${n} 个模型，可在上方「模型」中选用`, "success");
              } else if (ok) toast("站点未返回模型，可手动输入模型名称", "warning");
            } else {
              const k = use[0];
              const models = await getModels({ ...s, secretId: k.secretId, localId: k.localId, localKey: k.localKey, legacyKey: k.legacyKey });
              Object.assign(k, { models, modelsFetched: true });
              paintKeys();
              if (models.length) {
                toast(`已获取 ${models.length} 个模型，可在上方「模型」中选用`, "success");
              }
              else toast("站点未返回模型，可手动输入模型名称", "warning");
            }
          } catch (err) {
            toast("获取失败：" + err.message, "error");
          }
          btn.disabled = false;
          btn.textContent = "获取模型列表";
        });
      },
      actions: [...isNew ? [] : [{ label: "删除", kind: "danger-soft", value: "del", holdDelete: true }], { label: "取消", value: null }, {
        label: "保存",
        kind: "primary",
        validate: (w) => {
          const v = read(w);
          if (!v.name) {
            toast("请填写名称");
            return false;
          }
          if (v.source === "custom" && !v.url) {
            toast("自定义类型需填写网址");
            return false;
          }
          if (v.source === "custom" && v.uid && !v.token && !s.acct && !v.acctOff) {
            toast("请粘贴系统访问令牌，或清空用户 ID", "warning");
            softFocus(w.querySelector("[data-f=token]"));
            return false;
          }
          if (!rateOk(v.rate)) return false;
          if (v.bal && !balParseAmount(v.bal)) {
            toast("余额格式不对，如 50、$50.5、¥300");
            return false;
          }
          return true;
        },
        value: read
      }]
    });
    if (!r || r === "del") {
      for (const k of madeKeys) await dropKey(k.source, k.id);
      if (isNew) for (const id of madeLocal) setLocalKey(id, null);
      if (r === "del") {
        dropSite(site);
        render();
      }
      return;
    }
    const final = liveKeys();
    clearChangedEndpointModels(r);
    try {
      for (const k of final) await persistKey(k, r);
    } catch (e) {
      for (const k of madeKeys) await dropKey(k.source, k.id);
      return toast("密钥保存失败，站点未保存：" + e.message, "error");
    }
    const keep = new Set(final.map((k) => k.secretId).filter(Boolean));
    for (const k of madeKeys) if (!keep.has(k.id)) await dropKey(k.source, k.id);
    if (s.id && s.source==="custom" && balOrigin(s.url)!==balOrigin(r.url)) {
      try {localStorage.removeItem(siteMetaKey(s));} catch {}
      delete s.readerOrigin;
      delete s.webBalanceAuto;
    }
    Object.assign(s, { name: r.name, source: r.source, url: r.source === "custom" ? r.url : "", note: r.note });
    // 2.11.15 账户余额查询：令牌存进酒馆密钥库（标签用保存后的站点名）；只改了用户 ID 时只改编号
    let acctNew = false;
    try {
      if (r.acctOff && s.acct) await balSetAcct(s, "", "");
      else if (r.source === "custom" && r.token) {
        if (await balSetAcct(s, r.uid, r.token)) acctNew = true;
        else toast("浏览器不允许保存令牌（可能是无痕模式），账户余额查询未开启", "error");
      } else if (s.acct && r.uid !== (s.acct.uid || "")) {
        s.acct.uid = r.uid;
        acctNew = true;
      }
    } catch (e) {
      toast("令牌保存失败，账户余额查询未开启：" + e.message, "error");
    }
    // 余额框没改（仍是当前余额）时不重设起点
    if (r.webAuto===false) delete s.webBalanceAuto;
    if (s.source==="custom") setRate(s,r.rate,r.rawRate);
    const balWas = s.manualBalance ? fmtMoney(s.manualBalance.amount, s.manualBalance.cur) : "";
    const balNew = r.bal !== balWas;
    if (balNew) balSetManual(s, r.bal);
    for (const f of ["secretId", "keyMask", "localKey", "localId", "legacyKey", "model", "models", "modelsFetched", "keys", "keyId"]) delete s[f];
    if (final.length > 1) {
      s.keys = final.map((k) => {
        const out = { id: k.id, name: k.name, secretId: k.secretId || null, keyMask: k.keyMask || "", model: k.model || "", models: k.models || [] };
        if (k.modelsFetched) out.modelsFetched = true;
        if (k.localKey) Object.assign(out, { localKey: true, localId: localIdOf(k) });
        return out;
      });
      s.keyId = final.some((k) => k.id === curKey) ? curKey : final[0].id;
    } else {
      // 一个密钥：照旧记在站点上
      const k = final[0];
      Object.assign(s, { secretId: k.secretId || null, keyMask: k.keyMask || "", model: k.model || r.model || "", models: k.models || [] });
      if (k.modelsFetched) s.modelsFetched = true;
      if (k.localKey) {
        s.localKey = true;
        if (localIdOf(k) !== s.id) s.localId = localIdOf(k);
      }
      if (k.legacyKey) s.legacyKey = k.legacyKey;
    }
    const list = sites();
    const i = list.findIndex((x) => x.id === s.id);
    if (i >= 0) list[i] = s;
    else list.push(s);
    saveSettings();
    render();
    if (balNew && s.manualBalance && settings().activeSiteId === s.id) balanceQuery({ quiet: true });
    // 填好账户余额查询就查一次这个站点，不必先切换过去
    if (acctNew && balShown()) {
      balQuerySite(s).then((q) => {
        const bad = q?.bad?.[0];
        if (bad) toast(`已保存；「${s.name}」账户余额没查到：${bad.why}`, "warning");
        else if (q?.ok) toast(`已保存；「${s.name}」账户余额 ${balSiteText(s)}`, "success");
      });
    }
    // 2.6.7 改的是当前连接的站点、又存了新密钥：storeKey 为了不打断当前连接会切回原来的密钥，
    // 当前连接就一直用旧密钥（测试报 401，「获取模型列表」临时换新密钥所以能拉到）。这里换上新密钥并重新连接
    if (settings().activeSiteId === s.id && (madeKeys.some((m) => keep.has(m.id)) || madeLocal.length)) {
      try {
        await applyConnection(siteMulti(s) ? keyView(s, s.keyId) : s);
        const on = liveConnection().online;
        toast(on ? "已保存，已用新密钥重新连接" : "已保存，用新密钥重新连接未成功，请检查网址和密钥", on ? "success" : "warning");
      } catch (e) {
        toast("已保存，但没能换上新密钥：" + e.message, "error");
      }
      render();
    }
  }
  // 2.5.10 导出、导入站点（JSON 文件）。单密钥站点在文件里也写成只有一个的 keys
  const keysOfSite = (s) => siteMulti(s) ? s.keys : [{ id: null, name: "", secretId: s.secretId || null, keyMask: s.keyMask || "", localKey: !!s.localKey, localId: s.localId, legacyKey: s.legacyKey, model: s.model || "", models: s.models || [] }];
  const savedKey = (k) => !!(k.secretId || k.localKey || k.legacyKey);
  async function keyTextOf(site, k) {
    if (k.secretId) return (await revealSecret(site.source, k.secretId)).value || "";
    if (k.localKey || k.legacyKey) return getLocalKey({ id: site.id, localId: k.localId, legacyKey: k.legacyKey }) || "";
    return "";
  }
  // 2.11.4 账户余额查询：用户 ID + 系统访问令牌。令牌只存在本浏览器
  async function acctSheet(site) {
    const had = !!site.acct;
    const body = el(`<div class="pa-form">
      <p class="pa-hint">在「${esc(site.name || "站点")}」网页的「个人设置」中生成「系统访问令牌」，复制到下面；用户 ID 在同一页。查到的是整个账户的余额，不受密钥额度限制。</p>
      <label class="pa-field"><span>用户 ID</span><input class="pa-input pa-num" data-f="uid" value="${esc(site.acct?.uid || "")}" placeholder="例如：1024" inputmode="numeric" autocomplete="off"></label>
      <label class="pa-field"><span>系统访问令牌</span><input class="pa-input" data-f="token" type="password" value="" placeholder="${had ? "已保存；留空则不改" : "粘贴令牌"}" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore autocapitalize="off" spellcheck="false"></label>
      <p class="pa-hint">${multiKeySupported() ? "令牌存入酒馆密钥库，换设备、换浏览器也能用。" : "酒馆版本较旧，没有密钥库。令牌只保存在这个浏览器里，换设备、换浏览器需要重新填写。"}</p>
    </div>`);
    const v = await sheet({
      title: "查询账户余额",
      body,
      place: "center",
      guardDirty: true,
      actions: [
        { label: "取消", value: null },
        ...had ? [{ label: "停用", value: "off" }] : [],
        { label: "保存并查询", kind: "primary", value: (w) => ({ uid: w.querySelector("[data-f=uid]").value, token: w.querySelector("[data-f=token]").value }),
          validate: (w) => {
            if (had || w.querySelector("[data-f=token]").value.trim()) return true;
            toast("请粘贴系统访问令牌", "warning");
            return false;
          } }
      ]
    });
    if (!v) return false;
    try {
      if (v === "off") { await balSetAcct(site, "", ""); toast("已停用账户余额查询"); return true; }
      // 令牌框留空：只改用户 ID
      if (!v.token.trim()) { site.acct.uid = String(v.uid || "").trim(); return true; }
      if (!await balSetAcct(site, v.uid, v.token)) { toast("浏览器不允许保存令牌（可能是无痕模式）", "error"); return false; }
      return true;
    } catch (e) {
      toast("保存令牌失败：" + e.message, "error");
      return false;
    }
  }
  const n0 = () => sites().length;
  // 2.12.19 ⋯：排序与删除（有站点时）；底部并排「导入」「导出」，没有站点时「导入」照样能点。
  // 选文件的输入框常驻在站点区里，菜单关掉也不打断系统的选文件窗口
  async function sitesMore(anchor) {
    const n = n0();
    const body = el(`<div class="pa-pick pa-sitesmore pa-sitesmore-v2"><div class="pa-sm-pair"><button type="button" class="pa-sm-pill" data-a="importsites" title="从 JSON 文件导入站点和密钥"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg><span>导入</span></button><button type="button" class="pa-sm-pill" data-a="exportsites"${n ? "" : " disabled"} title="存成 JSON 文件"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0-4 4m4-4 4 4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg><span>${sitesSel.size ? `导出已选 (${sitesSel.size})` : "导出全部"}</span></button></div></div>`);
    let pick = null;
    await sheet({ title: "站点", body, place: "pop", anchor, actions: [], onMount: (w) => {
      body.addEventListener("click", (e) => {
        const b = e.target.closest("[data-a]");
        if (!b || b.disabled) return;
        pick = b.dataset.a;
        if (pick === "importsites") sitesBox.querySelector("[data-import-sites]")?.click();
        w._close(null);
      });
    } });
    if (pick === "sitesedit") { sitesEditing = true; return render(); }
    if (pick === "exportsites") {
      const subset = sitesSel.size ? sites().filter((x) => sitesSel.has(x.id)) : null;
      return exportSites(anchor, subset);
    }
  }
  async function exportSites(btn, subset = null) {
    const list = subset || sites();
    if (!list.length) return toast("还没有站点");
    const how = await pickBox("导出站点", [
      { label: "含密钥", sub: "密钥为明文", value: "keys" },
      { label: "不含密钥", sub: "仅名称、网址、模型、备注", value: "bare" }
    ], { anchor: btn });
    if (!how) return;
    let missing = 0, blocked = 0;
    const out = [];
    for (const s of list) {
      const keys = [];
      for (const k of keysOfSite(s)) {
        const item = { name: k.name || "", model: k.model || "", models: k.models || [] };
        const bal = balRecordsOf(s, k.secretId);
        if (bal.length) item.balance = bal;
        if (how === "keys" && savedKey(k)) {
          // 2.11.2 读不到时分清原因：酒馆不允许读回密钥（allowKeysExposure 为 false），还是这把密钥已不存在
          const got = k.secretId ? await revealSecret(s.source, k.secretId) : { value: await keyTextOf(s, k) };
          if (got.value) item.key = got.value;
          else { missing++; if (got.blocked) blocked++; }
        }
        keys.push(item);
      }
      out.push({ name: s.name, source: s.source, url: s.url || "", note: s.note || "", keys, ...(s.modelCats?.length ? { cats: s.modelCats.map((c) => ({ name: c.name, models: c.models || [], ...modelRule(c) })) } : {}) });
    }
    // 文件名只用英文数字：有的浏览器遇到中文文件名会存成「download」
    const d = new Date(), two = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
    downloadBlob(new Blob([JSON.stringify({ format: SITE_FILE_FORMAT, version: 1, exported: d.toISOString(), sites: out }, null, 2)], { type: "application/json" }), `api-sites-${stamp}.json`);
    if (!missing) return toast(`已导出 ${out.length} 个站点${how === "keys" ? "（含密钥）" : ""}`, "success");
    toast(blocked
      ? `已导出 ${out.length} 个站点；${missing} 个密钥未写入：酒馆不允许读回已保存的密钥。在酒馆 config.yaml 中将 allowKeysExposure 改为 true，重启酒馆后再导出`
      : `已导出 ${out.length} 个站点；${missing} 个密钥读不到，未写入`, "warning");
  }
  // 同名、同网址的站点算同一个：更新它，不再新增
  const normUrl = (u) => String(u || "").trim().replace(/\/+$/, "").toLowerCase();
  const sameSite = (f) => sites().find((s) => s.source === f.source && s.name === f.name && normUrl(s.url) === normUrl(f.url));
  async function importSites(file) {
    let found;
    try {
      found = parseSiteFile(await file.text());
    } catch {
      return toast("不是 JSON 文件", "error");
    }
    if (!found.length) return toast("没找到站点（需有 http 开头的网址）", "warning");
    const plan = found.map((f) => ({ f, old: sameSite(f) }));
    const host = (u) => { try { return new URL(u).host; } catch { return u; } };
    const rows = plan.map(({ f, old }) => {
      const n = f.keys.filter((k) => k.key).length;
      const nm = new Set(f.keys.flatMap((k) => k.models || [])).size;
      const what = [old ? "更新" : "新增", f.url ? host(f.url) : SOURCES[f.source].label, n ? `${n} 个密钥` : "没有密钥", nm && `${nm} 个模型`, f.cats.length && `${f.cats.length} 个分类`].filter(Boolean);
      return `<div class="pa-imp-row"><b>${esc(f.name)}</b><small>${esc(what.join(" · "))}</small></div>`;
    }).join("");
    const updates = plan.filter((x) => x.old).length;
    const ok = await sheet({
      title: `导入 ${plan.length} 个站点`,
      place: "center",
      body: `<div class="pa-imp-list">${rows}</div>${updates ? '<p class="pa-hint">更新：同名同网址的站点，密钥和模型列表以文件为准。</p>' : ""}`,
      actions: [{ label: "取消", value: false }, { label: "导入", kind: "primary", value: true }]
    });
    if (!ok) return;
    let added = 0, updated = 0;
    const failed = [];
    for (const { f, old } of plan) {
      try {
        await saveImported(f, old);
        old ? updated++ : added++;
      } catch (e) {
        failed.push(`「${f.name}」${e.message}`);
      }
    }
    saveSettings();
    render();
    const done = [added && `新增 ${added} 个`, updated && `更新 ${updated} 个`].filter(Boolean).join("，");
    if (failed.length) toast(`${done ? done + "；" : ""}未导入：${failed.join("；")}`, "error");
    else toast(`已导入：${done}`, "success");
  }
  async function saveImported(f, old) {
    const s = old || { id: uid(), name: f.name, source: f.source, url: f.url, note: f.note };
    const before = old ? keysOfSite(old) : [];
    const made = [], madeLocal = [];
    const many = f.keys.length > 1;
    const keys = [];
    try {
      for (const [i, ik] of f.keys.entries()) {
        const prev = (ik.name && before.find((k) => k.name === ik.name)) || before[i] || null;
        const k = { id: (many && prev?.id) || uid(), name: ik.name || "", secretId: null, keyMask: "", model: ik.model || prev?.model || "", models: ik.models?.length ? ik.models : prev?.models || [] };
        const keepPrev = () => Object.assign(k, { secretId: prev.secretId || null, keyMask: prev.keyMask || "", localKey: !!prev.localKey, localId: prev.localId, legacyKey: prev.legacyKey });
        if (ik.key && prev && savedKey(prev) && await keyTextOf(s, prev) === ik.key) keepPrev();
        else if (ik.key) {
          if (multiKeySupported()) {
            k.secretId = await storeKey(f.source, ik.key, many ? `麦当劳·${f.name}·${ik.name || `密钥 ${i + 1}`}` : `麦当劳·${f.name}`);
            made.push(k.secretId);
          } else {
            const lid = many ? `${s.id}.${k.id}` : s.id;
            if (!setLocalKey(lid, ik.key)) throw new Error("浏览器不允许保存密钥（可能是无痕模式）");
            madeLocal.push(lid);
            Object.assign(k, { localKey: true, localId: lid });
          }
          k.keyMask = keyMaskOf(ik.key);
        } else if (prev && savedKey(prev)) keepPrev();
        keys.push(k);
      }
    } catch (e) {
      for (const id of made) await dropKey(f.source, id);
      for (const id of madeLocal) if (!old) setLocalKey(id, null);
      throw e;
    }
    if (f.note) s.note = f.note;
    // 分类按名称合并：同名的并进模型，没有的新建
    if (f.cats.length) {
      const mine = s.modelCats || (s.modelCats = []);
      for (const c of f.cats) {
        const hit = mine.find((x) => x.name === c.name);
        if (hit) {
          hit.models = [...new Set([...(hit.models || []), ...c.models])];
          if (c.keyword && !hit.keyword) Object.assign(hit, modelRule(c));
        } else mine.push({ id: uid(), ...c });
      }
    }
    for (const x of ["secretId", "keyMask", "localKey", "localId", "legacyKey", "model", "models", "modelsFetched", "keys", "keyId"]) delete s[x];
    if (many) {
      s.keys = keys.map((k) => {
        const o = { id: k.id, name: k.name, secretId: k.secretId, keyMask: k.keyMask, model: k.model, models: k.models };
        if (k.localKey) Object.assign(o, { localKey: true, localId: k.localId });
        if (k.legacyKey) o.legacyKey = k.legacyKey;
        return o;
      });
      s.keyId = old?.keyId && keys.some((k) => k.id === old.keyId) ? old.keyId : keys[0].id;
    } else {
      const k = keys[0];
      Object.assign(s, { secretId: k.secretId, keyMask: k.keyMask, model: k.model, models: k.models });
      if (k.localKey) {
        s.localKey = true;
        if (k.localId && k.localId !== s.id) s.localId = k.localId;
      }
      if (k.legacyKey) s.legacyKey = k.legacyKey;
    }
    // 2.11.3 余额记录：文件里带了就用文件的；没带的，从同一浏览器里的焦香鸡翅接过来
    for (const [i, ik] of f.keys.entries()) {
      const k = keys[i];
      if (!k) continue;
      const recs = ik.balance?.length ? ik.balance : await balFromJichi(f.source, s.url, ik.key);
      balMerge(s, k.secretId, recs);
    }
    if (!old) sites().push(s);
  }
  sitesBox.addEventListener("change", (e) => {
    const input = e.target.closest("[data-import-sites]");
    if (!input) return;
    const file = input.files?.[0];
    input.value = "";
    if (file) importSites(file);
  });
  const onChange = (e) => {
    const o = e.target.dataset.o;
    if (o === "chattoast") {
      settings().chatToast = e.target.checked;
      saveSettings();
    }
    if (o === "connsync") {
      settings().connectionSync = e.target.checked;
      saveSettings();
      connSync.error = "";
      connSync.last = 0;
      if (e.target.checked) syncConnections(true);
      else {
        clearTimeout(connSync.timer);
        connSync.controller?.abort();
        renderSites();
        toast("已停止同步，酒馆文件里的记录仍保留", "info");
      }
      return;
    }
    if (o === "balshow") {
      settings().balanceShow = e.target.checked;
      saveSettings();
      // 2.12.19 余额、自动两行平滑展开、收起，流式一行跟着贴近模型框
      const acc = liveBox.querySelector(".pa-bal-acc");
      if (e.target.checked) {
        render();
        accIn(liveBox.querySelector(".pa-bal-acc"));
        if (settings().balanceAuto) balanceQuery({ quiet: true });
      } else {
        acc?.classList.remove("open");
        acc?.querySelector(".pa-bal")?.classList.remove("pa-bal");
        renderSites();
        accOut(acc).then((done) => {
          if (!done || settings().balanceShow !== false) return;
          renderLive();
          acc?._accAnim?.cancel();
        });
      }
    }
    if (o === "livestream") {
      const combo = streamCombo();
      setLiveStream(e.target.checked);
      setStreamRule(combo, e.target.checked);
      if (combo) toast(`已记下：「${combo.preset}」配「${combo.label}」时${e.target.checked ? "流式" : "非流式"}输出`, "success");
      render();
    }
    if (o === "balauto") {
      settings().balanceAuto = e.target.checked;
      saveSettings();
      if (e.target.checked && Date.now() - (balanceSummary().last?.t || 0) > 6e4) balanceQuery();
    }
    if (o === "reasoningfollow") {
      settings().reasoningFollowPreset = e.target.checked;
      // 打开时先记下当前预设现在的推理格式
      if (e.target.checked) { initReasoningFollow(); rememberReasoning(); }
      saveSettings();
      render();
    }
  };
  for (const box of new Set([liveBox, sitesBox, optsBox])) box.addEventListener("change", onChange);
  const onClick = async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (!a) return;
    // 2.12.19 偏好卡：左边标题呼吸展开说明，右边开关独立
    if (a === "syncnow") return syncConnections(true);
    if (a === "balrate") return rateEditor(balSiteOf());
    if (a==="six-status" || a==="monitor-all") return monitorSheet(a==="monitor-all"?null:balSiteOf(),async (target,model)=>{
      if (!sites().includes(target)) throw new Error("站点已删除");
      const k=siteKey(target);
      if (target.id!==settings().activeSiteId || !sameModelEndpoint(target,liveConnection())) {
        const v=siteMulti(target)?keyView(target,k.id):target;
        const old=v.model;
        v.model=model;
        try {await applyConnection(v);} catch(err) {v.model=old;throw err;}
        if (siteMulti(target)) keepKeyId(target,v);
        settings().activeSiteId=target.id;
      }
      k.model=model;
      setLiveModel(model);
      saveSettings();
      pendingSwap="model";
      render();
      toast("已选择 "+model,"success");
    });
    if (a === "optfold") {
      if (e.target.closest(".pa-optcheck")) return;
      const card = e.target.closest("[data-w]");
      const k = card.dataset.w;
      if (foldGet("opts", k)) {
        foldSet("opts", k, false);
        card.classList.remove("open");
        if (await accOut(card.querySelector(".pa-sgbody"))) renderOpts();
        return;
      }
      foldSet("opts", k, true);
      renderOpts();
      return accIn(optsBox.querySelector(`[data-w="${k}"] .pa-sgbody`));
    }
    // 2.16.0 整理态下点卡片选中/取消选中该站点（用于批量导出）
    
    if (sitesEditing && a === "edit" && sitesBox.contains(e.target)) {
      const s0 = sites().find((x) => x.id === e.target.closest(".pa-site")?.dataset.id);
      if (s0) {
        if (sitesSel.has(s0.id)) sitesSel.delete(s0.id);
        else sitesSel.add(s0.id);
        render();
      }
      return;
    }
    const site = sites().find((x) => x.id === e.target.closest(".pa-site")?.dataset.id);
    return act(a, site, e.target.closest("button"), e.target);
  };
  // 2.9.1 换站点后按新连接查一次余额（开着「每轮自动」时），余额一栏不停留在上一个站点的状态
  const balAfterSwitch = () => {
    if (!balShown() || !settings().balanceAuto || !liveConnection().online) return;
    setTimeout(() => balanceQuery({ quiet: true }), 300);
  };
  // 2.5.0 用多密钥站点的某个分组连接：换成这个分组的密钥和它上次用的模型
  async function connectKey(target, keyId, btn = null) {
    const k = siteKey(target, keyId);
    if (btn) {
      btn.disabled = true;
      if (btn.querySelector("svg")) btn.classList.add("pa-busy");
      else if (!btn.classList.contains("pa-model-btn")) { btn.textContent = "连接中…"; btn.classList.add("pa-connecting"); }
    }
    try {
      const v = keyView(target, k.id);
      await applyConnection(v);
      keepKeyId(target, v);
      target.keyId = k.id;
      settings().activeSiteId = target.id;
      saveSettings();
      const live = liveConnection();
      toast(live.online ? `已连接「${target.name}」· ${keyName(target, k)}` : failMsg(target, k), live.online ? "success" : "warning");
      pendingSwap = true;
      balAfterSwitch();
    } catch (err) {
      toast(`「${keyName(target, k)}」切换失败：${err.message}`, "error");
    }
    return render();
  }
  // 2.5.0 测试：和酒馆的「发送测试消息」一样，用现在的连接和选中的模型发一句「Hi」，看模型能不能回。
  // 不先重新套用站点，免得把在酒馆里临时换的模型换回去
  async function testModel(btn = null) {
    const c = ctx();
    const svc = c.ChatCompletionService;
    if (typeof svc?.presetToGeneratePayload !== "function") {
      // 旧版酒馆没有独立请求接口：交给酒馆自己的测试按钮，结果看酒馆的提示
      const stBtn = globalThis.jQuery?.("#test_api_button");
      if (stBtn?.length) {
        stBtn.trigger("click");
        return toast("已让酒馆发送测试消息，结果看酒馆弹出的提示", "info");
      }
      return toast("这个酒馆版本不能单独发送测试消息，请到酒馆的 API 设置里点「测试消息」", "warning");
    }
    const live = liveConnection();
    const model = usingModel(live);
    if (!model) return toast("还没有选模型", "warning");
    const active = activeSite();
    const k = siteMulti(active) && sameModelEndpoint(active, live) ? siteKey(active) : null;
    liveBusy = "test";
    renderLive();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60e3);
    try {
      const payload = await svc.presetToGeneratePayload({}, {}, { model, messages: [{ role: "user", content: "Hi" }], stream: false, max_tokens: 300, n: 1 });
      // 自己发请求（和酒馆发聊天用同一个接口），才拿得到站点返回的状态码
      const res = await fetch(stUrl("api/backends/chat-completions/generate"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...c.getRequestHeaders?.() || {} },
        body: JSON.stringify(payload),
        cache: "no-cache",
        signal: controller.signal
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch {}
      if (!res.ok || data?.error) throw { status: res.status, message: apiErrorText(data) || text.trim() || res.statusText };
      if (!data || !Object.keys(data).length) throw new Error("未收到模型回复");
      liveTest = { model, source: live.source, url: live.url || "", secretId: live.secretId || null, ok: true, text: k ? `${keyName(active, k)} · Successful` : "Successful" };
      flash("test");
    } catch (err) {
      const raw = String(controller.signal.aborted ? "没有回复" : err?.message || "");
      const why = explainApiError(errStatus(err?.status, raw), raw);
      liveTest = { model, source: live.source, url: live.url || "", secretId: live.secretId || null, ok: false, text: k ? `${keyName(active, k)} · ${why}` : why, raw };
    } finally {
      clearTimeout(timer);
      noteModel({ ...live, model }, liveTest?.ok ? "测试成功" : "测试失败");
      liveBusy = "";
    }
    return render();
  }
  // btn：点的按钮（连接、获取时显示进度）；from：点的位置（找推理格式那一行）
  async function act(a, site, btn = null, from = null) {
    if (liveBusy === "fetch" && ["use", "reconnect", "livemodel", "sitemodel", "edit", "testmodel"].includes(a)) {
      return toast("正在拉取模型，请稍候");
    }
    // 图标按钮（测试的闪电）忙时闪动，文字按钮换成提示文字
    const busy = (t) => {
      if (!btn) return;
      btn.disabled = true;
      if (btn.querySelector("svg")) btn.classList.add("pa-busy");
      else btn.textContent = t;
    };
    if (a === "reasoningclear") {
      settings().reasoningByPreset = {};
      if (reasoningFollowOn()) rememberReasoning();
      saveSettings();
      toast("已清除所有推理格式记录", "success");
      return render();
    }
    if (a === "reasoningedit" || a === "reasoningadd") {
      let name = from?.closest(".pa-rrow")?.dataset.name;
      if (a === "reasoningadd") {
        const store = reasoningStore();
        const items = listPresets().filter((n) => n !== reasoningPreset && !store[n]).map((n) => ({ label: n, value: n }));
        if (!items.length) return toast("所有预设都已有记录", "info");
        name = await pickBox("给哪个预设设置推理格式", items, { hint: "先填入酒馆现在的设置，可再修改。" });
        if (!name) return;
      }
      const cur = name === reasoningPreset;
      const init = cur ? reasoningNow() : reasoningStore()[name] || reasoningNow();
      if (!init) return toast("酒馆没有「推理内容格式化」设置", "warning");
      const r = await editReasoning(name, init, cur);
      if (!r) return;
      reasoningStore()[name] = r;
      if (cur) applyReasoning(r);
      saveSettings();
      toast(cur ? "已改酒馆现在的推理格式" : `已保存「${name}」的推理格式`, "success");
      return render();
    }
    if (a === "reasoningdel") {
      const name = from?.closest(".pa-rrow")?.dataset.name;
      if (!name) return;
      delete reasoningStore()[name];
      saveSettings();
      toast(`已删除「${name}」的推理格式记录`, "success");
      return render();
    }
    // 2.12.19 分组子行原地呼吸展开、收起
    if (a === "sitefold") {
      const card = from?.closest(".pa-site-multi");
      if (foldGet("sites", site.id)) {
        foldSet("sites", site.id, false);
        card?.classList.remove("open");
        const lines = card?.querySelector(".pa-klines");
        if (lines) lines.classList.remove("open");
        if (await accOut(lines)) render();
        return;
      }
      foldSet("sites", site.id, true);
      render();
      return accIn(sitesBox.querySelector(`.pa-site-multi[data-id="${CSS.escape(site.id)}"] .pa-klines`));
    }
    // 2.5.0 多密钥站点正在用：选模型时一并选分组，换了分组就换密钥重新连接
    if (a === "livemodel") {
      const live = liveConnection();
      const active = activeSite();
      if (siteMulti(active) && sameModelEndpoint(active, live)) {
        const k0 = siteKey(active);
        const r = await pickKeyModel(active, { keyId: k0.id, model: live.model });
        if (!r) return render();
        const k = siteKey(active, r.keyId);
        k.model = r.model;
        if (k === k0) {
          setLiveModel(r.model);
          saveSettings();
          toast(`模型已切换为 ${r.model}`, "success");
          pendingSwap = "model";
          return renderModelChange(active);
        }
        return connectKey(active, k.id, btn);
      }
    }
    if (a === "livemodel" || a === "sitemodel") {
      const live = liveConnection();
      const active = activeSite();
      const target = a === "sitemodel" ? site : sameModelEndpoint(active, live) ? active : null;
      const refreshed = a === "livemodel" ? refreshedLiveModelOptions(live) : null;
      const liveModels = a === "livemodel" ? liveModelOptions(live) : [];
      const models = a === "sitemodel" ? target?.models || [] : refreshed || (liveModels.length ? liveModels : legacyModelList(target, live));
      const m = await pickModel(models, a === "livemodel" ? live.model : target?.model, { site: target || null, fetched: a === "livemodel" ? !!refreshed : target?.modelsFetched });
      if (!m) return;
      if (target) siteKey(target).model = m;
      // 2.12.30 只换模型：模型框里的新名字会滚进来，整张卡不再一起模糊闪一下
      if (a === "livemodel" || target?.id === settings().activeSiteId) { setLiveModel(m); pendingSwap = "model"; }
      saveSettings();
      toast(`模型已切换为 ${m}`, "success");
      return renderModelChange(target);
    }
    if (a === "livefetch") {
      if (liveBusy) return;
      const live = liveConnection();
      const active = activeSite();
      const same = sameModelEndpoint(active, live);
      if (live.source === "custom" && !live.url) return toast("当前连接没有网址", "warning");
      liveBusy = "fetch";
      renderLive();
      // 多密钥站点：每个分组各拉一次
      if (same && siteMulti(active)) {
        const { bad } = await fetchAllKeys(active);
        liveBusy = "";
        if (bad.length < active.keys.length) flash("fetch");
        saveSettings();
        const n = new Set(active.keys.flatMap((k) => k.models || [])).size;
        if (bad.length) toast(`${bad.map((x) => `「${x}」`).join("")}密钥请求失败（额度用完或已失效）`, "warning");
        if (bad.length < active.keys.length) toast(n ? `已拉取 ${n} 个模型，点模型框的 ▾ 选择` : "站点未返回模型，可点模型框手动填写", n ? "success" : "warning");
        return render();
      }
      try {
        const models = await getModels({ ...live, name: "当前连接" });
        if (same && (!active.secretId || active.secretId === live.secretId) && sites().includes(active)) {
          Object.assign(active, { models, modelsFetched: true });
          saveSettings();
        }
        if (sameModelConnection(live, liveConnection())) liveModelRefresh = { ...live, models };
        toast(models.length ? `已拉取 ${models.length} 个模型，点模型框的 ▾ 选择` : "站点未返回模型，可点模型框手动填写", models.length ? "success" : "warning");
        flash("fetch");
      } catch (err) {
        toast("拉取失败：" + err.message, "error");
      }
      liveBusy = "";
      return render();
    }
    if (a === "sitesmore") return sitesMore(btn);
    if (a === "importsites") return sitesBox.querySelector("[data-import-sites]")?.click();
    if (a === "sitesedit") {
      sitesEditing = true;
      sitesSel.clear();
      return render();
    }
    if (a === "sitetoggle" && site) {
      if (sitesSel.has(site.id)) sitesSel.delete(site.id);
      else sitesSel.add(site.id);
      return render();
    }
    if (a === "delsiteshint") {
      toast(sitesSel.size ? "长按垃圾桶图标批量删除已选站点" : "请先勾选要删除的站点");
      return;
    }
    if (a === "exportsitesnow") {
      const subset = sitesSel.size ? sites().filter((x) => sitesSel.has(x.id)) : null;
      return exportSites(btn, subset);
    }
    if (a === "sitesall") {
      const all = sites();
      if (all.length && all.every((x) => sitesSel.has(x.id))) sitesSel.clear();
      else all.forEach((x) => sitesSel.add(x.id));
      return render();
    }
    if (a === "exportselected") {
      const picked = sites().filter((x) => sitesSel.has(x.id));
      if (!picked.length) return toast("请先勾选要导出的站点");
      return exportSites(btn, picked);
    }
    // 退出整理态：先收回把手（190ms），再换回切换、使用中
    if (a === "sitesdone") {
      sitesBox.classList.remove("is-curating");
      await new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 190));
      sitesEditing = false;
      sitesSel.clear();
      return render();
    }
    if (a === "balset") {
      const site0 = balSiteOf();
      if (!site0) return;
      const mb = site0.manualBalance;
      const v = await promptBox(mb ? "改余额" : "填余额", mb ? fmtMoney(mb.amount, mb.cur) : "", "按站点用量差额扣减，查询失败时需手动更新。清空取消手填", { allowEmpty: true });
      if (v == null) return;
      if (!balSetManual(site0, v)) return toast("余额格式不对，如 50、$50.5、¥300", "warning");
      // 记下此刻的用量作为起点，之后的用量从余额里扣
      if (site0.manualBalance) balanceQuery({ quiet: true });
      return render();
    }
    if (a === "streamforget") {
      setStreamRule(streamCombo(), null);
      toast("已不再记录，流式开关跟随预设");
      return render();
    }
    if (a === "balacct") {
      const site0 = balSiteOf();
      if (!site0) return;
      if (await acctSheet(site0)) { saveSettings(); render(); balanceQuery(); }
      return;
    }
    if (a === "new") return editSite(null);
    if (a === "exportsites") return exportSites(btn);
    if (a === "edit") return editSite(site);
    if (a === "fetch") {
      busy("获取中…");
      if (siteMulti(site)) {
        const { bad } = await fetchAllKeys(site);
        saveSettings();
        if (bad.length) toast(`${bad.map((x) => `「${x}」`).join("")}密钥请求失败（额度用完或已失效）`, "warning");
        return render();
      }
      try {
        site.models = await getModels(site);
        saveSettings();
        toast(site.models.length ? `已获取 ${site.models.length} 个模型` : "站点未返回模型", site.models.length ? "success" : "warning");
      } catch (err) {
        toast("获取失败：" + err.message, "error");
      }
      return render();
    }
    if (a === "del") {
      toast("长按垃圾桶删除站点");
      return;
    }
    if (a === "testmodel") return testModel(btn);
    if (a === "balq") return balanceQuery();
    if (a === "balall") {
      clearTimeout(wallet.timer);
      wallet.total = balTargets().length;
      wallet.st = "busy";
      const r = await balQueryAll();
      if (!r) return;
      // 查完：钱包叠化成 ✓，停一会儿再收回成圆钮
      wallet.st = "ok";
      renderSites();
      wallet.timer = setTimeout(() => {
        const b = sitesBox.querySelector("[data-a=balall]");
        b?.classList.remove("is-open");
        setIco(b, "idle");
        wallet.st = "closing";
        wallet.timer = setTimeout(() => { wallet.st = "idle"; renderSites(); }, 240);
      }, 950);
      if (!r.bad.length) return toast(`已查询 ${r.sites} 个站点的余额`, "success");
      const why = r.bad.slice(0, 3).map((x) => `「${x.name}」${x.why}`).join("；") + (r.bad.length > 3 ? `；另有 ${r.bad.length - 3} 个` : "");
      return toast(`${r.ok ? `查到 ${r.ok} 个，` : ""}${r.bad.length} 个查询失败：${why}`, r.ok ? "warning" : "error");
    }
    if (a === "testraw") return liveTest?.raw && toast(`原文：${liveTest.raw.length > 300 ? liveTest.raw.slice(0, 300) + "…" : liveTest.raw}`, "info");
    if (a === "use" || a === "reconnect") {
      const target = a === "use" ? site : activeSite();
      if (siteMulti(target)) return connectKey(target, a === "use" ? from?.closest("[data-k]")?.dataset.k : siteKey(target).id, btn);
      busy("连接中…");
      try {
        if (target) {
          await applyConnection(target);
          settings().activeSiteId = target.id;
          saveSettings();
        } else {
          globalThis.jQuery("#api_button_openai").trigger("click");
          await waitConnect(15e3);
        }
        const live = liveConnection();
        toast(live.online ? `已连接${target ? `「${target.name}」` : ""}` : "已切换，未连接成功，请检查网址和密钥", live.online ? "success" : "warning");
        pendingSwap = true;
        balAfterSwitch();
      } catch (err) {
        toast("切换失败：" + err.message, "error");
      }
      return render();
    }
    if (a === "capture") {
      await readSecretState();
      const live = liveConnection();
      if (!SOURCES[live.source]) return toast("暂不支持保存当前连接类型", "warning");
      const s = { id: uid(), name: `${SOURCES[live.source].label.split("（")[0]}${live.url ? " " + hostOf(live.url) : ""}`, source: live.source, url: live.url || "", model: live.model || "", models: liveModelOptions(live), secretId: live.secretId, keyMask: live.secretMask, note: "" };
      if (refreshedLiveModelOptions(live)) s.modelsFetched = true;
      sites().push(s);
      settings().activeSiteId = s.id;
      saveSettings();
      toast("已保存为站点", "success");
      render();
    }
  }
  const onKey = (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".pa-sghead, .pa-site-mhead")) { e.preventDefault(); e.target.click(); }
  };
  bindWhy(sitesBox);
  dragSort(sitesBox, { grip: ".pa-site-grip", row: ".pa-site", onDrop: (from, to, how) => {
    moveItem(settings().sites, from, to);
    saveSettings();
    render();
    if (how.keyboard) sitesBox.querySelectorAll(".pa-site-grip")[to]?.focus();
  } });
  // 余额查询前后只换余额这一块
  onBalance((kind) => {
    // 2.11.12 查全部站点：每查完一个站点原地更新站点列表（2.12.19 起不整块重画）
    if (kind === "monitor") {
      if (!liveBox.isConnected || liveBox.closest("[hidden]")) return;
      const link=liveBox.querySelector(".pa-six-link");
      const html=monitorSummary(liveConnection());
      if (!link || !html) {
        if (link || html) withRenderSettings(renderLive);
        return;
      }
      const template=document.createElement("template");
      template.innerHTML=html;
      const fresh=template.content.firstElementChild;
      if (!link.isEqualNode(fresh)) morphEl(link,fresh);
      return;
    }
    if (kind === "all") return sitesBox.isConnected && render();
    // 查完（手填余额可能已扣减）站点列表的余额跟着变；查询中只换余额这一块
    if (!liveBox.isConnected || !liveBox.querySelector(".pa-bal")) return;
    if (!BAL.busy) return render();
    renderLive();
  });
  for (const box of new Set([liveBox, sitesBox, optsBox])) box.addEventListener("click", onClick);
  for (const box of new Set([sitesBox, optsBox])) box.addEventListener("keydown", onKey);
  return {
    render,
    renderOptions: () => withRenderSettings(renderSchemeOptions),
    renderConnection: () => withRenderSettings(() => {
      if (pendingWebBalances.size) setTimeout(flushWebBalances,0);
      renderLive();
      renderSites();
      // 直接进入连接页时也初始化两项共用偏好，后续刷新连接不重建它们。
      if (!optsBox.firstElementChild) renderOpts();
    })
  };
}
