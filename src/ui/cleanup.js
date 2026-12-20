// 2.15.7 清理页（新手版）：顶部三段切换（总览 / 本地备份 / 最近删除）+ 四块固定骨架 + 40 根空间占用条形图 + 固定 DOM 原地更新（≤ 2 ms）
// 预设扫描、归档、恢复及角色卡/世界书清理能力沿用现有实现。

// 记录每个预设最近一次被选用的时间（酒馆本身不记）。只记名称和时间。
function notePresetUse(name, { save = true } = {}) {
  if (!name) return;
  const s = settings();
  if (!s.presetUse || typeof s.presetUse !== "object") s.presetUse = {};
  if (!s.presetUseSince) s.presetUseSince = Date.now();
  s.presetUse[name] = Date.now();
  if (save) saveSettings();
}
function archiveList() {
  const s = settings();
  if (!Array.isArray(s.archive)) s.archive = [];
  return s.archive;
}
function relDay(t) {
  if (!t) return "";
  const d = Math.floor((Date.now() - t) / 864e5);
  return d <= 0 ? "今天用过" : d === 1 ? "昨天用过" : `${d} 天前用过`;
}
function dateStr(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// 哪些预设被方案或酒馆的「连接配置」用着
function presetUsers() {
  const out = {};
  const add = (n, why) => (out[n] ||= []).push(why);
  for (const s of settings().schemes || []) if (s.preset) add(s.preset, `方案「${s.name}」`);
  for (const p of ctx().extensionSettings?.connectionManager?.profiles || []) if (p?.preset) add(p.preset, `连接配置「${p.name}」`);
  return out;
}
function presetText(name) {
  const { presets } = pm().getPresetList();
  const idx = presetIndex(name);
  const data = name === currentPresetName() ? readPreset(name) : presets[idx];
  return JSON.stringify(data ?? null);
}
// 从归档恢复一个预设。被方案套用时也会调用（方案对应的预设已归档 → 自动恢复后再切换）。
async function restoreArchived(entry, { ask = true } = {}) {
  const text = await userFileGetText(entry.path, entry.gz);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("归档文件已损坏，无法读取");
  }
  if (listPresets().includes(entry.name)) {
    if (ask && !await confirmBox("已有同名预设", `预设文件夹中已有「${entry.name}」。恢复会用归档的版本覆盖它，是否继续？`, "覆盖")) return false;
  }
  await restorePresetFile(entry.name, data);
  const list = archiveList();
  const i = list.indexOf(entry);
  if (i >= 0) list.splice(i, 1);
  saveSettings();
  await userFileDel(entry.path).catch((e) => console.warn("[麦当劳] 归档文件删除失败", e));
  dropDraft(entry.name);
  return true;
}
async function restoreArchivedByName(name) {
  const e = archiveList().find((x) => x.name === name);
  if (!e) return false;
  toast(`正在从归档恢复「${name}」…`);
  return restoreArchived(e, { ask: false });
}

// ---- 2.15.7 纯计算函数（最大余数法分条与百分比，供单测与渲染共用）
function mdlAllocate(groups, total) {
  const T = Math.max(0, Math.round(Number(total) || 0));
  const list = Array.isArray(groups) ? groups : [];
  const sum = list.reduce((a, g) => a + Math.max(0, Number(g?.value) || 0), 0);
  if (!sum || !T) return list.map(() => 0);
  const raw = list.map((g) => (Math.max(0, Number(g?.value) || 0) / sum) * T);
  const base = raw.map((x) => (x > 0 ? Math.max(1, Math.floor(x)) : 0));
  let diff = T - base.reduce((a, b) => a + b, 0);
  if (diff > 0) {
    const order = raw.map((x, i) => ({ i, rem: x - base[i] })).sort((a, b) => b.rem - a.rem);
    for (let k = 0; k < diff && k < order.length; k++) base[order[k].i]++;
  } else if (diff < 0) {
    const order = base.map((b, i) => ({ i, b })).filter((x) => x.b > 1).sort((a, b) => b.b - a.b);
    for (let k = 0; k < -diff && k < order.length; k++) base[order[k].i]--;
  }
  return base;
}

function mdlCleanReason(row) {
  const t = row?.tags?.[0];
  if (!t) return "可清理";
  if (t.k === "same") return t.ref ? `与「${t.ref}」完全相同` : "内容完全相同";
  if (t.k === "old") return t.ref ? `有新版「${t.ref}」` : "有更新版本";
  if (t.k === "series") return t.ref ? `与「${t.ref}」同系列` : "同系列副本";
  if (t.k === "near") return t.ref ? `与「${t.ref}」条目相近` : "条目高度重合";
  return t.t || "可清理";
}

function mdlCleanSummary({ cleanables = [], presetBytes = 0, extBytes = 0, justCleaned = null } = {}) {
  const totalBytes = Math.max(0, Number(presetBytes) || 0) + Math.max(0, Number(extBytes) || 0);
  const cleanBytes = cleanables.reduce((n, x) => n + (Number(x.size) || 0), 0);
  const hasClean = cleanables.length > 0;
  const statusKind = hasClean ? "warn" : "good";
  const statusText = hasClean ? "可清理" : "状态良好";
  const headline = hasClean
    ? `发现 ${cleanables.length} 项可清理内容，预计释放 ${mdlFmtSize(cleanBytes)}`
    : "暂无可清理项";
  const sub = justCleaned
    ? `已清理 ${justCleaned.count} 项，释放 ${mdlFmtSize(justCleaned.bytes)}`
    : `预设与扩展数据共占用 ${mdlFmtSize(totalBytes)}`;
  return { totalBytes, cleanBytes, statusKind, statusText, headline, sub };
}

function mdlFormatTotalParts(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  const kb = n / 1024;
  if (kb >= 1024) return { num: (kb / 1024).toFixed(1), unit: "MB" };
  return { num: kb.toFixed(1), unit: "KB" };
}

function mountCleanup(sec) {
  const TOP_TABS = [["overview", "总览"], ["local", "本地备份"], ["trash", "最近删除"]];
  const barMarkup = Array.from({ length: 40 }, () => `<span class="mdl-bar"></span>`).join("");

  sec.innerHTML = `<div class="pa-scroll mdl-page mdl-clean">
    <div class="mdl-seg mdl-seg-full" role="group" aria-label="清理视图">
      ${TOP_TABS.map(([k, l]) => `<button type="button" data-top="${k}" aria-pressed="${k === "overview"}">${l}</button>`).join("")}
    </div>

    <div class="mdl-clean-overview" data-mc="overview">
      <header class="mdl-verdict">
        <div class="mdl-verdict-top">
          <span class="mdl-badge is-good" data-mc="badge"><i class="mdl-dot" aria-hidden="true"></i><span data-mc="badge-txt">状态良好</span></span>
          <button type="button" class="mdl-btn" data-mc-act="rescan">重新扫描</button>
        </div>
        <div class="mdl-verdict-main">
          <h3 class="mdl-verdict-title" data-mc="headline">正在扫描存储占用…</h3>
          <p class="mdl-verdict-sub" data-mc="sub">预设与扩展数据共占用 0.0 KB</p>
        </div>
      </header>

      <section class="mdl-hero" aria-label="空间占用">
        <div class="mdl-hero-head">
          <h4 class="mdl-sec-title">空间占用</h4>
          <span class="mdl-big-size"><strong data-mc="total-num">0.0</strong><span class="mdl-big-unit" data-mc="total-unit">KB</span></span>
        </div>
        <div class="mdl-strip-group">
          <div class="mdl-strip mdl-strip-static" data-mc="strip" role="img" aria-label="空间占用：预设占 0%，扩展数据占 0%">${barMarkup}</div>
          <p class="mdl-cap">每根代表 2.5%</p>
        </div>
        <div class="mdl-breakdown">
          <div class="mdl-bd-row">
            <span class="mdl-bd-left"><i class="mdl-swatch" style="background:var(--mdl-accent)" aria-hidden="true"></i><span class="mdl-bd-name">预设</span><span class="mdl-bd-cnt" data-mc="cnt-preset">0 份</span></span>
            <span class="mdl-bd-right"><span class="mdl-bd-size" data-mc="sz-preset">0.0 KB</span><span class="mdl-bd-pct" data-mc="pct-preset">0%</span></span>
          </div>
          <div class="mdl-bd-row">
            <span class="mdl-bd-left"><i class="mdl-swatch" style="background:var(--mdl-accent-light)" aria-hidden="true"></i><span class="mdl-bd-name">扩展数据</span><span class="mdl-bd-cnt" data-mc="cnt-ext">0 项</span></span>
            <span class="mdl-bd-right"><span class="mdl-bd-size" data-mc="sz-ext">0.0 KB</span><span class="mdl-bd-pct" data-mc="pct-ext">0%</span></span>
          </div>
        </div>
      </section>

      <section class="mdl-block" data-mc="clean-sec" hidden aria-label="可清理项">
        <div class="mdl-sec-head">
          <h4 class="mdl-sec-title">可清理项</h4>
          <button type="button" class="mdl-textlink" data-mc-act="toggle-all">全不选</button>
        </div>
        <div class="mdl-list" data-mc="clean-list"></div>
        <div class="mdl-cta-wrap">
          <button type="button" class="mdl-btn-primary" data-mc-act="clean-sel" data-mc="clean-btn">清理所选 0 项（0.0 KB）</button>
          <p class="mdl-btn-note" data-mc="clean-note">已清理项将移入「最近删除」，支持随时恢复</p>
        </div>
      </section>

      <section class="mdl-block" aria-label="其他检查">
        <div class="mdl-sec-head"><h4 class="mdl-sec-title">其他检查</h4></div>
        <div class="mdl-list">
          <div class="mdl-row">
            <span class="mdl-row-lead">
              <span class="mdl-row-name">角色卡</span>
              <span class="mdl-row-sub" data-mc="char-cnt">0 张</span>
            </span>
            <span class="mdl-row-right">
              <span class="mdl-row-note" data-mc="char-note">无同名角色</span>
              <span class="mdl-badge is-good" data-mc="char-ok">正常</span>
              <button type="button" class="mdl-btn-inline" data-mc-act="view-char" data-mc="char-btn" hidden>查看</button>
            </span>
          </div>
          <div class="mdl-row">
            <span class="mdl-row-lead">
              <span class="mdl-row-name">世界书</span>
              <span class="mdl-row-sub" data-mc="world-cnt">0 本</span>
            </span>
            <span class="mdl-row-right">
              <span class="mdl-row-note" data-mc="world-note">尚未检查重复与空书</span>
              <span class="mdl-badge is-good" data-mc="world-ok" hidden>正常</span>
              <button type="button" class="mdl-btn-inline" data-mc-act="check-world" data-mc="world-btn">检查</button>
            </span>
          </div>
        </div>
      </section>

      <section class="mdl-block" aria-label="全部预设">
        <div class="mdl-list">
          <details class="mdl-item" data-mc="det-presets">
            <summary class="mdl-row">
              <span class="mdl-row-lead">
                <span class="mdl-row-name">全部预设</span>
                <span class="mdl-row-sub" data-mc="all-preset-cnt">0 份</span>
              </span>
              <span class="mdl-row-right">
                <button type="button" class="mdl-sort-btn" data-mc-act="sort" data-mc="sort-btn">按大小</button>
                ${MDL_CHEV_SVG}
              </span>
            </summary>
            <div class="mdl-item-body mdl-preset-body" data-mc="preset-list"></div>
          </details>
        </div>
      </section>
    </div>

    <div class="mdl-clean-sub" data-mc="subview" hidden></div>
  </div>`;

  const q = (k) => sec.querySelector(`[data-mc="${k}"]`);
  const dom = {
    topBtns: [...sec.querySelectorAll("[data-top]")],
    overview: q("overview"),
    subview: q("subview"),
    badge: q("badge"),
    badgeTxt: q("badge-txt"),
    headline: q("headline"),
    sub: q("sub"),
    totalNum: q("total-num"),
    totalUnit: q("total-unit"),
    strip: q("strip"),
    bars: [...sec.querySelectorAll('[data-mc="strip"] > .mdl-bar')],
    cntPreset: q("cnt-preset"),
    szPreset: q("sz-preset"),
    pctPreset: q("pct-preset"),
    cntExt: q("cnt-ext"),
    szExt: q("sz-ext"),
    pctExt: q("pct-ext"),
    cleanSec: q("clean-sec"),
    toggleAllBtn: sec.querySelector('[data-mc-act="toggle-all"]'),
    cleanList: q("clean-list"),
    cleanBtn: q("clean-btn"),
    cleanNote: q("clean-note"),
    charCnt: q("char-cnt"),
    charNote: q("char-note"),
    charOk: q("char-ok"),
    charBtn: q("char-btn"),
    worldCnt: q("world-cnt"),
    worldNote: q("world-note"),
    worldOk: q("world-ok"),
    worldBtn: q("world-btn"),
    detPresets: q("det-presets"),
    allPresetCnt: q("all-preset-cnt"),
    sortBtn: q("sort-btn"),
    presetList: q("preset-list")
  };

  const st = {
    top: "overview",
    sort: "size",
    rows: [],
    cleanables: [],
    sel: new Set(),
    extCount: 0,
    extBytes: 0,
    charCount: 0,
    charDupGroups: 0,
    worldCount: 0,
    worldChecked: false,
    worldChecking: false,
    worldIssues: 0,
    worldSummary: "",
    busy: false,
    scannedOnce: false,
    justCleaned: null,
    presetListDirty: true
  };

  function syncTrashTab() {
    const btn = sec.querySelector('[data-top="trash"]');
    if (!btn) return;
    const n = trashLoad().length;
    btn.textContent = n ? `最近删除 ${n}` : "最近删除";
  }
  const onTrashEvent = () => {
    syncTrashTab();
    if (st.top === "trash" && sec.isConnected) mountTrashSub();
  };
  window.addEventListener("pa-trash-changed", onTrashEvent);
  if (typeof cleanups !== "undefined") cleanups.push(() => window.removeEventListener("pa-trash-changed", onTrashEvent));

  let metricsVersion = 0;
  function readQuickMetrics() {
    const version = ++metricsVersion;
    const es = ctx().extensionSettings || {};
    st.extCount = Object.keys(es).length;
    measureRows(extensionSizeRows(es)).then((rows) => {
      if (version !== metricsVersion) return;
      st.extBytes = rows.reduce((n, row) => n + row.size, 0);
      if (sec.isConnected && st.top === "overview") paintOverview();
    });
    try {
      const chars = ctx().characters || [];
      const groups = new Map();
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        const k = String(ch?.name || "").trim().toLowerCase();
        if (!k) continue;
        let g = groups.get(k);
        if (!g) groups.set(k, g = []);
        g.push(ch);
      }
      const dupKey = (g) => `${String(g[0].name || "").trim().toLowerCase()}\n${g.map((ch) => ch.avatar).sort().join("\n")}`;
      let dups = 0;
      for (const g of groups.values()) {
        if (g.length > 1 && !(typeof ignoredCharDups !== "undefined" && ignoredCharDups.has(dupKey(g)))) dups++;
      }
      st.charCount = chars.length;
      st.charDupGroups = dups;
    } catch {}
    try {
      st.worldCount = listWorldbooks().length;
    } catch {}
  }

  function paintSelectionBar() {
    const picked = st.cleanables.filter((x) => st.sel.has(x.id));
    const pickedBytes = picked.reduce((n, x) => n + x.size, 0);
    const allChecked = st.cleanables.length > 0 && picked.length === st.cleanables.length;
    dom.toggleAllBtn.textContent = allChecked ? "全不选" : "全选";
    if (picked.length > 0) {
      dom.cleanBtn.textContent = `清理所选 ${picked.length} 项（${mdlFmtSize(pickedBytes)}）`;
    } else {
      dom.cleanBtn.textContent = "请先勾选清理项";
    }
    const anyHard = picked.some((x) => x.recoverable === false);
    dom.cleanNote.textContent = anyHard
      ? "所选内容清理后无法恢复"
      : "已清理项将移入「最近删除」，支持随时恢复";
  }

  function paintCleanablesList() {
    if (!st.cleanables.length) {
      dom.cleanSec.hidden = true;
      dom.cleanList.innerHTML = "";
      return;
    }
    dom.cleanSec.hidden = false;
    dom.cleanList.innerHTML = st.cleanables.map((item) => `<label class="mdl-row mdl-check-row">
      <input type="checkbox" class="mdl-chk" data-mc-pick="${esc(item.id)}" ${st.sel.has(item.id) ? "checked" : ""}>
      <span class="mdl-row-lead">
        <span class="mdl-row-name">${esc(item.name)}</span>
        <span class="mdl-row-sub">${esc(item.reason)}</span>
      </span>
      <span class="mdl-row-val">${esc(mdlFmtSize(item.size))}</span>
    </label>`).join("");
    paintSelectionBar();
  }

  function paintAllPresets() {
    if (!dom.detPresets.open) return;
    st.presetListDirty = false;
    const total = st.rows.reduce((n, r) => n + r.size, 0) || 1;
    const by = {
      size: (a, b) => b.size - a.size,
      used: (a, b) => (b.lastUse || 0) - (a.lastUse || 0) || b.size - a.size,
      name: (a, b) => a.name.localeCompare(b.name, "zh")
    }[st.sort] || ((a, b) => b.size - a.size);
    const sorted = st.rows.slice().sort(by);
    const archN = archiveList().length;
    const rowsHtml = sorted.length
      ? sorted.map((r) => {
        const w = Math.max(2, Math.min(100, Math.round((r.size / total) * 100)));
        const used = r.lastUse ? relDay(r.lastUse) : "";
        return `<div class="mdl-preset-row">
          <div class="mdl-preset-top">
            <span class="mdl-preset-title">
              <span class="mdl-row-name">${esc(r.name)}</span>
              ${r.current ? '<span class="mdl-tag-cur">当前使用</span>' : ""}
              ${used ? `<span class="mdl-row-sub">${esc(used)}</span>` : ""}
            </span>
            <span class="mdl-row-val">${esc(mdlFmtSize(r.size))}</span>
          </div>
          <div class="mdl-thin-track" aria-hidden="true"><div class="mdl-thin-fill" style="width:${w}%"></div></div>
        </div>`;
      }).join("")
      : `<p class="mdl-muted">暂无预设。</p>`;
    dom.presetList.innerHTML = `${rowsHtml}
      <div class="mdl-preset-foot">
        <button type="button" class="mdl-textlink" data-mc-act="view-arch">查看已归档（${archN}）</button>
      </div>`;
  }

  function paintOverview() {
    const presetBytes = st.rows.reduce((n, r) => n + r.size, 0);
    const sum = mdlCleanSummary({
      cleanables: st.cleanables,
      presetBytes,
      extBytes: st.extBytes,
      justCleaned: st.justCleaned
    });

    dom.badge.className = `mdl-badge is-${sum.statusKind}`;
    dom.badgeTxt.textContent = sum.statusText;
    dom.headline.textContent = st.scannedOnce ? sum.headline : "正在扫描存储占用…";
    dom.sub.textContent = sum.sub;

    const parts = mdlFormatTotalParts(sum.totalBytes);
    dom.totalNum.textContent = parts.num;
    dom.totalUnit.textContent = parts.unit;

    const groups = [{ key: "preset", value: presetBytes }, { key: "ext", value: st.extBytes }];
    const barCounts = mdlAllocate(groups, 40);
    const pcts = mdlAllocate(groups, 100);

    for (let i = 0; i < 40; i++) {
      const bar = dom.bars[i];
      const bg = !sum.totalBytes
        ? "var(--mdl-groove)"
        : i < barCounts[0]
          ? "var(--mdl-accent)"
          : "var(--mdl-accent-light)";
      if (bar._mdlBg !== bg) {
        bar._mdlBg = bg;
        bar.style.background = bg;
      }
    }
    dom.strip.setAttribute("aria-label", `空间占用：预设占 ${pcts[0]}%，扩展数据占 ${pcts[1]}%`);

    dom.cntPreset.textContent = `${st.rows.length} 份`;
    dom.szPreset.textContent = mdlFmtSize(presetBytes);
    dom.pctPreset.textContent = `${pcts[0]}%`;
    dom.cntExt.textContent = `${st.extCount} 项`;
    dom.szExt.textContent = mdlFmtSize(st.extBytes);
    dom.pctExt.textContent = `${pcts[1]}%`;

    // 角色卡行
    dom.charCnt.textContent = `${st.charCount} 张`;
    if (st.charDupGroups > 0) {
      dom.charNote.textContent = `${st.charDupGroups} 组同名`;
      dom.charOk.hidden = true;
      dom.charBtn.hidden = false;
    } else {
      dom.charNote.textContent = "无同名角色";
      dom.charOk.hidden = false;
      dom.charBtn.hidden = true;
    }

    // 世界书行
    dom.worldCnt.textContent = `${st.worldCount} 本`;
    if (st.worldChecking) {
      dom.worldNote.textContent = "正在检查…";
      dom.worldOk.hidden = true;
      dom.worldBtn.hidden = true;
    } else if (!st.worldChecked) {
      dom.worldNote.textContent = st.worldCount ? "尚未检查重复与空书" : "暂无世界书";
      dom.worldOk.hidden = !st.worldCount ? false : true;
      dom.worldBtn.hidden = !st.worldCount;
      dom.worldBtn.textContent = "检查";
      dom.worldBtn.dataset.mcAct = "check-world";
    } else if (st.worldIssues === 0) {
      dom.worldNote.textContent = "无重复或空书";
      dom.worldOk.hidden = false;
      dom.worldBtn.hidden = true;
    } else {
      dom.worldNote.textContent = st.worldSummary || `${st.worldIssues} 项可整理`;
      dom.worldOk.hidden = true;
      dom.worldBtn.hidden = false;
      dom.worldBtn.textContent = "查看";
      dom.worldBtn.dataset.mcAct = "view-world";
    }

    // 全部预设行
    dom.allPresetCnt.textContent = `${st.rows.length} 份`;
    dom.sortBtn.textContent = { size: "按大小", used: "按最近使用", name: "按名称" }[st.sort] || "按大小";
    st.presetListDirty = true;
    if (dom.detPresets.open) paintAllPresets();
  }

  async function scanPresetsAsync() {
    if (st.busy) return;
    const names = listPresets();
    const { presets } = pm().getPresetList();
    const cur = currentPresetName();
    const list = [];
    let slice = performance.now();
    for (let i = 0; i < names.length; i++) {
      const n = names[i];
      const obj = n === cur ? null : presets[presetIndex(n)];
      const known = scanCached(obj);
      if (known) {
        list.push({ name: n, data: obj, full: known.full, size: known.size, prints: known.prints });
        continue;
      }
      let text;
      try {
        text = n === cur ? presetText(n) : JSON.stringify(obj ?? null);
      } catch {
        continue;
      }
      const data = n === cur ? JSON.parse(text) : obj;
      const sum = { full: hashStr(text), size: utf8Len(text), prints: promptPrints(data) };
      if (obj && typeof obj === "object") scanCache.set(obj, { ...sum, at: Date.now() });
      list.push({ name: n, data, ...sum });
      if (performance.now() - slice > 20) {
        await new Promise((r) => setTimeout(r, 0));
        slice = performance.now();
      }
    }
    st.rows = scanPresets(list, { current: cur, inUse: presetUsers(), lastUse: settings().presetUse || {} });
    const prevIds = new Set(st.cleanables.map((x) => x.id));
    st.cleanables = st.rows.filter((r) => r.suggest && !r.current).map((r) => ({
      id: `preset:${r.name}`,
      kind: "preset",
      name: r.name,
      size: r.size,
      // 2.15.15 方案、连接配置用着的预设写明谁在用，且不默认勾选：清掉后套用那个方案会报「预设已不存在」
      reason: [...r.inUse.map((w) => `${w}在用`), mdlCleanReason(r)].join(" · "),
      inUse: r.inUse.length > 0,
      recoverable: true
    }));
    // 初次扫描默认全选；后续刷新保留用户勾选状态，新出现的默认勾选；有人在用的都不默认勾选
    if (!st.scannedOnce) {
      st.sel = new Set(st.cleanables.filter((x) => !x.inUse).map((x) => x.id));
    } else {
      const valid = new Set(st.cleanables.map((x) => x.id));
      for (const id of [...st.sel]) if (!valid.has(id)) st.sel.delete(id);
      for (const item of st.cleanables) if (!prevIds.has(item.id) && !item.inUse) st.sel.add(item.id);
    }
    st.scannedOnce = true;
    if (sec.isConnected && st.top === "overview") {
      paintOverview();
      paintCleanablesList();
    }
  }

  async function doCleanSelected() {
    const picked = st.cleanables.filter((x) => st.sel.has(x.id));
    if (!picked.length) {
      toast("请先勾选要清理的项");
      return;
    }
    const anyHard = picked.some((x) => x.recoverable === false);
    if (anyHard) {
      const ok = await confirmBox("确认清理", `将清理 ${picked.length} 项内容，清理后无法恢复，是否继续？`, "继续清理");
      if (!ok) return;
    }
    st.busy = true;
    dom.cleanBtn.disabled = true;
    let doneCount = 0;
    let doneBytes = 0;
    const fail = [];
    for (let i = 0; i < picked.length; i++) {
      const item = picked[i];
      dom.cleanBtn.textContent = `正在清理 ${i + 1}/${picked.length}…`;
      try {
        if (item.kind === "preset") {
          await quiesceDraft(item.name);
          try {
            const text = presetText(item.name);
            const parsed = JSON.parse(text);
            trashAdd("preset", item.name, parsed, mdlFmtSize(utf8Len(text)));
          } catch {}
          await deletePresetFile(item.name);
          st.sel.delete(item.id);
          doneCount++;
          doneBytes += item.size;
        }
      } catch (e) {
        fail.push(`${item.name}：${e.message}`);
      }
    }
    st.busy = false;
    dom.cleanBtn.disabled = false;
    if (doneCount > 0) {
      st.justCleaned = { count: doneCount, bytes: doneBytes };
      toast(`已清理 ${doneCount} 项，可在「最近删除」找回`, "success");
    }
    if (fail.length) toast(`${fail.length} 项清理失败：${fail.slice(0, 2).join("；")}`, "error");
    emitChange(currentPresetName());
    syncTrashTab();
    await scanPresetsAsync();
  }

  async function checkWorldbooksInline() {
    if (st.worldChecking) return;
    st.worldChecking = true;
    paintOverview();
    try {
      const names = listWorldbooks();
      const byHash = new Map();
      let empty = 0;
      let dupExtra = 0;
      for (let i = 0; i < names.length; i++) {
        try {
          const data = await mods.wi.loadWorldInfo(names[i]);
          const list = wiSorted(data);
          if (!list.length) { empty++; continue; }
          const h = hashStr(JSON.stringify(list.map((e2) => {
            const { uid: _u, displayIndex: _d, ...rest } = e2;
            return stableJson(rest);
          })));
          let g = byHash.get(h);
          if (!g) byHash.set(h, g = []);
          g.push(names[i]);
        } catch {}
      }
      for (const g of byHash.values()) if (g.length > 1) dupExtra += g.length - 1;
      st.worldIssues = dupExtra + empty;
      const parts = [];
      if (dupExtra > 0) parts.push(`${dupExtra} 本重复`);
      if (empty > 0) parts.push(`${empty} 本空书`);
      st.worldSummary = parts.join("、");
      st.worldChecked = true;
    } catch (e) {
      toast(`世界书检查失败：${e.message}`, "error");
    } finally {
      st.worldChecking = false;
      if (sec.isConnected && st.top === "overview") paintOverview();
    }
  }

  function openKindSheet(kind, title) {
    const wrap = document.createElement("div");
    wrap.className = "mdl-kind-sheet";
    mountCleanKind(kind, wrap, {});
    sheet({
      title,
      wide: true,
      body: wrap,
      actions: [{ label: "完成", kind: "primary", value: true }]
    }).finally(() => {
      readQuickMetrics();
      if (sec.isConnected && st.top === "overview") paintOverview();
    });
  }

  function openArchiveSheet() {
    const wrap = document.createElement("div");
    wrap.className = "mdl-arch-sheet";
    const drawArch = () => {
      const list = archiveList();
      if (!list.length) {
        wrap.innerHTML = `<p class="mdl-muted">暂无已归档预设。</p>`;
        return;
      }
      wrap.innerHTML = `<div class="mdl-list">${list.map((a, i) => `<div class="mdl-row">
        <span class="mdl-row-lead">
          <span class="mdl-row-name">${esc(a.name)}</span>
          <span class="mdl-row-sub">${esc(dateStr(a.at))} 归档 · ${esc(mdlFmtSize(a.size || 0))}</span>
        </span>
        <span class="mdl-row-right">
          <button type="button" class="mdl-btn-inline" data-arch="restore" data-i="${i}">恢复</button>
          <button type="button" class="mdl-btn-inline" data-arch="dl" data-i="${i}">下载</button>
          <button type="button" class="mdl-btn-inline pa-hdel pa-hdel-hard" data-arch="del" data-i="${i}" data-hdel="hard">删除</button>
        </span>
      </div>`).join("")}</div>`;
    };
    wrap.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-arch]");
      if (!b) return;
      const a = archiveList()[Number(b.dataset.i)];
      if (!a) return;
      const act = b.dataset.arch;
      b.disabled = true;
      try {
        if (act === "restore") {
          if (await restoreArchived(a)) {
            toast(`已恢复「${a.name}」`, "success");
            emitChange(currentPresetName());
          }
          drawArch();
        } else if (act === "dl") {
          const text = await userFileGetText(a.path, a.gz);
          downloadBlob(new Blob([JSON.stringify(JSON.parse(text), null, 4)], { type: "application/json" }), `${a.name}.json`);
        } else if (act === "del") {
          await userFileDel(a.path);
          const list = archiveList();
          const idx = list.indexOf(a);
          if (idx >= 0) list.splice(idx, 1);
          saveSettings();
          toast(`已删除归档「${a.name}」`, "success");
          drawArch();
        }
      } catch (err) {
        toast(err.message, "error");
      } finally {
        b.disabled = false;
      }
    });
    drawArch();
    sheet({
      title: `已归档预设（${archiveList().length}）`,
      wide: true,
      body: wrap,
      actions: [{ label: "关闭", kind: "primary", value: true }]
    }).finally(() => {
      if (sec.isConnected && st.top === "overview") scanPresetsAsync();
    });
  }

  function mountLocalSub() {
    const fresh = document.createElement("div");
    fresh.className = "mdl-clean-sub";
    fresh.dataset.mc = "subview";
    sec.querySelector('[data-mc="subview"]').replaceWith(fresh);
    dom.subview = fresh;
    mountCleanKind("local", fresh, {});
  }

  function mountTrashSub() {
    const fresh = document.createElement("div");
    fresh.className = "mdl-clean-sub";
    fresh.dataset.mc = "subview";
    sec.querySelector('[data-mc="subview"]').replaceWith(fresh);
    dom.subview = fresh;
    mountCleanTrash(fresh, { onChanged: syncTrashTab });
  }

  function activateTop(top) {
    st.top = top;
    for (let i = 0; i < dom.topBtns.length; i++) {
      dom.topBtns[i].setAttribute("aria-pressed", String(dom.topBtns[i].dataset.top === top));
    }
    dom.overview.hidden = top !== "overview";
    const subEl = sec.querySelector('[data-mc="subview"]');
    subEl.hidden = top === "overview";
    if (top === "overview") {
      readQuickMetrics();
      paintOverview();
      paintCleanablesList();
      return;
    }
    if (top === "local") return mountLocalSub();
    if (top === "trash") return mountTrashSub();
  }

  dom.detPresets.addEventListener("toggle", () => {
    if (dom.detPresets.open && st.presetListDirty) paintAllPresets();
  });

  sec.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-mc-pick]");
    if (!chk) return;
    const id = chk.dataset.mcPick;
    if (chk.checked) st.sel.add(id);
    else st.sel.delete(id);
    paintSelectionBar();
  });

  sec.addEventListener("click", async (e) => {
    const topBtn = e.target.closest("[data-top]");
    if (topBtn && !st.busy) {
      activateTop(topBtn.dataset.top);
      return;
    }
    const actBtn = e.target.closest("[data-mc-act]");
    if (!actBtn || st.busy) return;
    const act = actBtn.dataset.mcAct;
    if (act === "sort") {
      e.preventDefault();
      e.stopPropagation();
      const v = await pickName({
        title: "排序方式",
        current: st.sort,
        search: false,
        items: [{ value: "size", label: "按大小" }, { value: "used", label: "按最近使用" }, { value: "name", label: "按名称" }]
      });
      if (v && v !== st.sort) {
        st.sort = v;
        paintOverview();
        if (dom.detPresets.open) paintAllPresets();
      }
      return;
    }
    if (act === "rescan") {
      st.justCleaned = null;
      st.scannedOnce = false;
      paintOverview();
      setTimeout(() => scanPresetsAsync(), 0);
    } else if (act === "toggle-all") {
      const allOn = st.cleanables.length > 0 && st.cleanables.every((x) => st.sel.has(x.id));
      st.sel = allOn ? new Set() : new Set(st.cleanables.map((x) => x.id));
      dom.cleanList.querySelectorAll("[data-mc-pick]").forEach((cb) => { cb.checked = !allOn; });
      paintSelectionBar();
    } else if (act === "clean-sel") {
      doCleanSelected();
    } else if (act === "view-char") {
      openKindSheet("char", "角色卡同名检查");
    } else if (act === "check-world") {
      checkWorldbooksInline();
    } else if (act === "view-world") {
      openKindSheet("world", "世界书检查");
    } else if (act === "view-arch") {
      openArchiveSheet();
    }
  });

  function render() {
    // 进入页面时重置一次性清理提示，同步部分仅原地刷摘要（< 1 ms），扩展统计与预设扫描延后到下一帧
    st.justCleaned = null;
    syncTrashTab();
    if (st.top === "overview") {
      paintOverview();
      paintCleanablesList();
      setTimeout(() => {
        if (!sec.isConnected || sec.hidden || st.top !== "overview") return;
        readQuickMetrics();
        paintOverview();
        scanPresetsAsync();
      }, 0);
    } else if (st.top === "local") {
      mountLocalSub();
    } else if (st.top === "trash") {
      mountTrashSub();
    }
  }

  function showKind(k) {
    if (k === "local" || k === "trash" || k === "overview") return activateTop(k);
    if (k === "char") return openKindSheet("char", "角色卡同名检查");
    if (k === "world") return openKindSheet("world", "世界书检查");
    if (k === "ext") return openKindSheet("ext", "扩展数据");
    activateTop("overview");
  }

  return { render, showKind };
}
