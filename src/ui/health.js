// 2.15.7 体检页（新手版）：四块固定骨架 + 40 条等宽卡顿图 + 麦当劳工作线 + 固定 DOM 原地更新（≤ 2 ms）
// 数据采集和判定逻辑沿用 maintenance/diagnostics.js 与 maintenance/jank.js。

// ---- 2.15.7 纯计算与格式化函数（供单测与渲染共用，不碰 DOM）
function mdlFmtMs(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return "—";
  const v = Math.max(0, Number(ms));
  if (v < 1000) {
    if (v > 0 && v < 10) {
      const s = v.toFixed(1).replace(/\.0$/, "");
      return `${s} ms`;
    }
    return `${Math.round(v)} ms`;
  }
  return `${(v / 1000).toFixed(1)} 秒`;
}

function mdlFmtAxisSec(ms) {
  const v = Math.max(0, Number(ms) || 0);
  if (v === 0) return "0 s";
  if (v < 1000) return `${Math.round(v)} ms`;
  return `${Number((v / 1000).toFixed(1))} s`;
}

function mdlFmtSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  const kb = n / 1024;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb.toFixed(1)} KB`;
}

function mdlFmtRel(agoMs, approx) {
  const v = Math.max(0, Number(agoMs) || 0);
  if (v < 30000) return "刚才";
  const pre = approx ? "约 " : "";
  if (v < 3600000) return `${pre}${Math.max(1, Math.round(v / 60000))} 分钟前`;
  const h = (v / 3600000).toFixed(1).replace(/\.0$/, "");
  return `${pre}${h} 小时前`;
}

function mdlFmtUptime(ms) {
  const v = Math.max(0, Number(ms) || 0);
  if (v < 60000) return "不足 1 分钟";
  if (v < 3600000) return `${Math.round(v / 60000)} 分钟`;
  const h = (v / 3600000).toFixed(1).replace(/\.0$/, "");
  return `${h} 小时`;
}

function mdlJankLevel(maxMs) {
  const v = Number(maxMs) || 0;
  if (v <= 0) return 0;
  if (v < 100) return 1;
  if (v < 200) return 2;
  return 3;
}

function mdlBuildBuckets(events, work, windowStart, windowEnd, openedAt) {
  const COUNT = 40;
  const openT = Number.isFinite(Number(openedAt)) ? Number(openedAt) : 0;
  const span = Math.max(1, windowEnd - windowStart);
  const step = span / COUNT;
  const evList = Array.isArray(events) ? events : [];
  const wkList = Array.isArray(work) ? work : [];
  const buckets = new Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const start = windowStart + i * step;
    const end = start + step;
    buckets[i] = {
      index: i,
      start,
      end,
      beforeOpen: end <= openT,
      count: 0,
      maxMs: 0,
      mdlWorked: false,
      byMdl: false,
      owners: [],
      own: [],
      level: 0
    };
  }
  // 单遍 O(N) 归桶，避免 40×N 双层循环在长会话下造成主线程卡顿
  for (let j = 0; j < evList.length; j++) {
    const e = evList[j];
    if (!e || !(Number(e.ms) > 0)) continue;
    const at = Number(e.at);
    if (at < windowStart || at > windowEnd) continue;
    let idx = Math.floor((at - windowStart) / step);
    if (idx >= COUNT) idx = COUNT - 1;
    if (idx < 0) continue;
    const b = buckets[idx];
    b.count++;
    const ms = Number(e.ms);
    // 详情显示的是该时段最长一次卡顿，不能把另一次较短的处理算到它头上。
    const involved = !!e.byMdl || (Array.isArray(e.own) && e.own.length > 0);
    if (involved) b.mdlWorked = true;
    if (ms > b.maxMs) {
      b.maxMs = ms;
      b.byMdl = involved;
    } else if (ms === b.maxMs && involved) b.byMdl = true;
    if (Array.isArray(e.owners)) {
      for (let k = 0; k < e.owners.length; k++) {
        const o = e.owners[k];
        if (o && b.owners.indexOf(o) < 0) b.owners.push(o);
      }
    }
    if (Array.isArray(e.own)) {
      for (let k = 0; k < e.own.length; k++) {
        const o = e.own[k];
        if (o && b.own.indexOf(o) < 0) b.own.push(o);
      }
    }
  }
  for (let j = 0; j < wkList.length; j++) {
    const w = wkList[j];
    if (!w) continue;
    const ws = Number(w.start);
    const we = Number(w.end);
    if (we <= windowStart || ws >= windowEnd) continue;
    let i0 = Math.floor((Math.max(ws, windowStart) - windowStart) / step);
    let i1 = Math.floor((Math.min(we, windowEnd) - windowStart) / step);
    if (i0 < 0) i0 = 0;
    if (i1 >= COUNT) i1 = COUNT - 1;
    for (let i = i0; i <= i1; i++) {
      const b = buckets[i];
      if (!b.beforeOpen && we > b.start && ws < b.end) b.mdlWorked = true;
    }
  }
  for (let i = 0; i < COUNT; i++) {
    const b = buckets[i];
    b.level = b.beforeOpen ? 0 : mdlJankLevel(b.maxMs);
  }
  return buckets;
}

function mdlPickDefaultBucket(buckets) {
  if (!Array.isArray(buckets) || !buckets.length) return -1;
  let best = -1;
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    if (b.beforeOpen || b.count <= 0) continue;
    if (best < 0 || b.maxMs > buckets[best].maxMs || (b.maxMs === buckets[best].maxMs && i > best)) {
      best = i;
    }
  }
  return best >= 0 ? best : buckets.length - 1;
}

function mdlHealthVerdict({ name = "麦当劳", mode = "loaf", jankCount = 0, mdlBlameCount = 0, ownMaxMs = 0, startupMs = null, startupBytes = 0 } = {}) {
  const mdlIssue = mdlBlameCount > 0 || ownMaxMs >= 50;
  let statusKind = "good";
  let statusText = "运行正常";
  let headline = "运行流畅，未检测到卡顿";
  if (mode === "none") {
    headline = `${name}运行正常`;
  } else if (mdlIssue) {
    statusKind = "warn";
    statusText = "发现问题";
    headline = mdlBlameCount > 0
      ? `${name}参与了 ${mdlBlameCount} 次卡顿`
      : `${name}存在耗时偏慢的操作`;
  } else if (jankCount > 0) {
    headline = `检测到 ${jankCount} 次卡顿，非${name}引起`;
  }
  const startupStatus = startupMs == null
    ? null
    : startupMs < 3000
      ? { kind: "good", text: "正常" }
      : { kind: "warn", text: "偏慢" };
  const dataStatus = startupBytes < 500 * 1024
    ? { kind: "good", text: "正常" }
    : { kind: "warn", text: "偏大" };
  const ownStatus = ownMaxMs < 16.7
    ? { kind: "good", text: "正常" }
    : { kind: "warn", text: "偏慢" };
  return { statusKind, statusText, headline, startupStatus, dataStatus, ownStatus };
}

function mdlBuildStartupWaterfall(report) {
  const r = report || {};
  const startupMs = r.readyAt != null ? r.readyAt : (r.startupEnd != null ? r.startupEnd : (r.loadEvent || r.domReady || null));
  const groups = Array.isArray(r.groups) ? r.groups : [];
  const byCat = Object.fromEntries(groups.map((g) => [g.cat, g]));
  const ORDER = ["settings", "chars", "charGet", "chats", "extList", "extFiles", "media", "settingsSave"];
  const rows = [];
  if (r.domReady) rows.push({ label: "页面就绪", start: 0, end: r.domReady, n: 1 });
  for (let i = 0; i < ORDER.length; i++) {
    const g = byCat[ORDER[i]];
    if (g && g.start != null && g.end != null) {
      rows.push({ label: g.label, start: g.start, end: g.end, n: g.n });
    }
  }
  const maxRowEnd = rows.reduce((m, x) => Math.max(m, Number(x.end) || 0), 0);
  const rawMax = Math.max(Number(startupMs) || 0, maxRowEnd, 1000);
  const scaleMs = Math.ceil(rawMax / 1000) * 1000;
  const bars = rows.map((row) => {
    const left = Math.max(0, Math.min(96, (row.start / scaleMs) * 100));
    const width = Math.max(2.5, Math.min(100 - left, ((row.end - row.start) / scaleMs) * 100));
    return {
      ...row,
      left: Number(left.toFixed(2)),
      width: Number(width.toFixed(2))
    };
  });
  const lateNotes = [];
  const late = Array.isArray(r.lateReqs) ? r.lateReqs : [];
  if (late.length && startupMs != null) {
    const byLate = new Map();
    for (let i = 0; i < late.length; i++) {
      const req = late[i];
      const lbl = (typeof CAT_LABEL !== "undefined" && CAT_LABEL[req.cat]) || req.label || req.cat || "其他";
      let entry = byLate.get(lbl);
      if (!entry) byLate.set(lbl, entry = { label: lbl, n: 0, maxStart: 0 });
      entry.n++;
      if (req.start > entry.maxStart) entry.maxStart = req.start;
    }
    for (const item of byLate.values()) {
      const delta = Math.max(0, item.maxStart - startupMs);
      const after = delta < 60000
        ? `约 ${Math.max(1, Math.round(delta / 1000))} 秒`
        : `约 ${Math.max(1, Math.round(delta / 60000))} 分钟`;
      lateNotes.push(`${item.label}${item.n > 1 ? ` ×${item.n}` : ""} 在启动后${after}才加载，不计入`);
    }
  }
  return { startupMs, scaleMs, bars, lateNotes };
}

function mdlBucketDetail(bucket, windowEnd, name) {
  if (!bucket) return { main: "暂无采样数据", sub: "" };
  if (bucket.beforeOpen) return { main: "该时段酒馆尚未启动", sub: "" };
  const when = mdlFmtRel(windowEnd - bucket.end);
  if (bucket.count <= 0) {
    return {
      main: `${when}，运行流畅`,
      sub: bucket.mdlWorked ? `${name}有操作记录` : ""
    };
  }
  return {
    main: `${when}，卡顿 ${bucket.count} 次，最长 ${mdlFmtMs(bucket.maxMs)}`,
    sub: bucket.byMdl
      ? `${name}参与此次处理`
      : bucket.mdlWorked
        ? `${name}同期有活动，非主因`
        : `非${name}引起`
  };
}

// ---- 数据采集（沿用现有实现，不在首屏同步阻塞）
async function collectHealth() {
  const c2 = ctx();
  const m = measureLoad();
  const out = { ...m, warn: [], tips: [] };
  await new Promise((resolve) => setTimeout(resolve, 0));
  out.presets = (await measureRows(presetSizeRows())).sort((a, b) => b.size - a.size);
  out.presetTotal = out.presets.reduce((n, x) => n + x.size, 0);
  out.presetByApi = PRESET_APIS.map(([api, label]) => {
    const l = out.presets.filter((x) => x.api === api);
    return { api, label, n: l.length, size: l.reduce((n, x) => n + x.size, 0) };
  }).filter((x) => x.n);
  const es = c2.extensionSettings || {};
  out.extData = (await measureRows(extensionSizeRows(es))).sort((a, b) => b.size - a.size);
  out.extDataTotal = out.extData.reduce((n, x) => n + x.size, 0);
  const chars = c2.characters || [];
  out.charCount = chars.length;
  out.lazyChars = chars.length > 0 && chars.some((ch) => ch?.shallow);
  out.chatLen = (c2.chat || []).length;
  // 逐条计量，保留消息附带的候选回复、元数据和转义开销。
  const chat = (c2.chat || []).slice();
  out.chatSize = 2 + Math.max(0, chat.length - 1);
  let start = performance.now();
  for (const message of chat) {
    out.chatSize += jsonSize(message);
    if (performance.now() - start >= 6) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  const pu = c2.powerUserSettings || {};
  out.autoLoadChat = pu.auto_load_chat;
  out.chatTruncation = pu.chat_truncation;
  out.worldCount = (mods.wi?.world_names || []).length;
  try {
    const r = await fetch(stUrl("api/extensions/discover"), { headers: c2.getRequestHeaders?.() || {} });
    if (r.ok) {
      const list = await r.json();
      const disabled = new Set(es.disabledExtensions || []);
      out.extTotal = list.filter((x) => x.type !== "system").length;
      out.extEnabled = list.filter((x) => x.type !== "system" && !disabled.has(x.name)).length;
    }
  } catch {
  }
  out.groups = summarizeRequests(m.reqs);
  out.byCat = Object.fromEntries(out.groups.map((g) => [g.cat, g]));
  out.gaps = diagGaps(m);
  return out;
}

var MDL_CHEV_SVG = '<svg class="mdl-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
var MDL_HEAT_VARS = ["var(--mdl-heat-0)", "var(--mdl-heat-1)", "var(--mdl-heat-2)", "var(--mdl-heat-3)"];
var MDL_LEVEL_LABELS = ["流畅", "轻微卡顿", "明显卡顿", "严重卡顿"];

function mountHealth(sec, { goClean } = {}) {
  const name = () => appName();
  const barMarkup = Array.from({ length: 40 }, (_, i) => `<button type="button" class="mdl-bar is-before" data-i="${i}" aria-label="第 ${i + 1} 段，酒馆尚未启动"></button>`).join("");
  const laneMarkup = Array.from({ length: 40 }, () => `<span class="mdl-lane-cell"></span>`).join("");

  sec.innerHTML = `<div class="pa-scroll mdl-page mdl-health">
    <header class="mdl-verdict">
      <div class="mdl-verdict-top">
        <span class="mdl-badge is-good" data-mh="badge"><i class="mdl-dot" aria-hidden="true"></i><span data-mh="badge-txt">运行正常</span></span>
        <button type="button" class="mdl-btn" data-h="run">重新检查</button>
      </div>
      <div class="mdl-verdict-main">
        <h3 class="mdl-verdict-title" data-mh="headline">正在检查运行状态…</h3>
        <p class="mdl-verdict-sub" data-mh="sub">持续监测中</p>
      </div>
    </header>

    <section class="mdl-hero" aria-label="卡顿记录">
      <div class="mdl-hero-head">
        <h4 class="mdl-sec-title">卡顿记录</h4>
        <div class="mdl-seg mdl-seg-compact" role="group" aria-label="时间范围">
          <button type="button" data-win="30m" aria-pressed="true">30 分钟</button>
          <button type="button" data-win="2h" aria-pressed="false">2 小时</button>
          <button type="button" data-win="all" aria-pressed="false">全部</button>
        </div>
      </div>
      <div class="mdl-strip-group">
        <div class="mdl-strip" data-mh="strip" role="group" aria-label="按时间分布的卡顿条形图">${barMarkup}</div>
        <div class="mdl-lane" data-mh="lane" aria-hidden="true">${laneMarkup}</div>
        <div class="mdl-axis">
          <span data-mh="ax-l">30 分钟前</span>
          <span data-mh="ax-c">15 分钟前</span>
          <span data-mh="ax-r">现在</span>
        </div>
      </div>
      <div class="mdl-detail" data-mh="detail" aria-live="polite">
        <span class="mdl-detail-main" data-mh="detail-main">正在采样…</span>
        <span class="mdl-detail-sub" data-mh="detail-sub"></span>
      </div>
      <div class="mdl-legend" aria-hidden="true">
        <span class="mdl-leg-item"><i class="mdl-swatch" style="background:var(--mdl-heat-0)"></i>流畅</span>
        <span class="mdl-leg-item"><i class="mdl-swatch" style="background:var(--mdl-heat-1)"></i>轻微</span>
        <span class="mdl-leg-item"><i class="mdl-swatch" style="background:var(--mdl-heat-2)"></i>明显</span>
        <span class="mdl-leg-item"><i class="mdl-swatch" style="background:var(--mdl-heat-3)"></i>严重</span>
        <span class="mdl-leg-item mdl-leg-lane"><i class="mdl-swatch-line"></i><span data-mh="lane-lbl">${esc(name())}工作线</span></span>
      </div>
    </section>

    <section class="mdl-block" aria-label="检查项">
      <div class="mdl-list">
        <details class="mdl-item" data-mh="det-startup">
          <summary class="mdl-row">
            <span class="mdl-row-name">启动速度</span>
            <span class="mdl-row-right">
              <span class="mdl-row-val" data-mh="val-startup">—</span>
              <span class="mdl-badge" data-mh="st-startup" hidden><span data-mh="st-startup-txt"></span></span>
              ${MDL_CHEV_SVG}
            </span>
          </summary>
          <div class="mdl-item-body" data-mh="body-startup"></div>
        </details>
        <details class="mdl-item" data-mh="det-data">
          <summary class="mdl-row">
            <span class="mdl-row-name">启动时加载的数据</span>
            <span class="mdl-row-right">
              <span class="mdl-row-val" data-mh="val-data">—</span>
              <span class="mdl-badge" data-mh="st-data" hidden><span data-mh="st-data-txt"></span></span>
              ${MDL_CHEV_SVG}
            </span>
          </summary>
          <div class="mdl-item-body" data-mh="body-data"></div>
        </details>
        <details class="mdl-item" data-mh="det-own">
          <summary class="mdl-row">
            <span class="mdl-row-name"><span data-mh="own-name">${esc(name())}</span>自身耗时</span>
            <span class="mdl-row-right">
              <span class="mdl-row-val" data-mh="val-own">0 ms</span>
              <span class="mdl-badge is-good" data-mh="st-own"><span data-mh="st-own-txt">正常</span></span>
              ${MDL_CHEV_SVG}
            </span>
          </summary>
          <div class="mdl-item-body" data-mh="body-own"></div>
        </details>
      </div>
    </section>

    <footer class="mdl-links">
      <button type="button" class="mdl-textlink" data-h="about">口径说明</button>
      <span class="mdl-sep" aria-hidden="true">·</span>
      <button type="button" class="mdl-textlink" data-h="export">导出报告</button>
      <span class="mdl-sep" aria-hidden="true">·</span>
      <button type="button" class="mdl-textlink" data-h="clear">清空卡顿记录</button>
    </footer>
  </div>`;

  // 缓存所有固定 DOM 节点引用，后续更新零重建
  const q = (k) => sec.querySelector(`[data-mh="${k}"]`);
  const dom = {
    badge: q("badge"),
    badgeTxt: q("badge-txt"),
    headline: q("headline"),
    sub: q("sub"),
    strip: q("strip"),
    bars: [...sec.querySelectorAll('[data-mh="strip"] > .mdl-bar')],
    lanes: [...sec.querySelectorAll('[data-mh="lane"] > .mdl-lane-cell')],
    axL: q("ax-l"),
    axC: q("ax-c"),
    axR: q("ax-r"),
    detailMain: q("detail-main"),
    detailSub: q("detail-sub"),
    laneLbl: q("lane-lbl"),
    ownName: q("own-name"),
    valStartup: q("val-startup"),
    stStartup: q("st-startup"),
    stStartupTxt: q("st-startup-txt"),
    detStartup: q("det-startup"),
    bodyStartup: q("body-startup"),
    valData: q("val-data"),
    stData: q("st-data"),
    stDataTxt: q("st-data-txt"),
    detData: q("det-data"),
    bodyData: q("body-data"),
    valOwn: q("val-own"),
    stOwn: q("st-own"),
    stOwnTxt: q("st-own-txt"),
    detOwn: q("det-own"),
    bodyOwn: q("body-own"),
    winBtns: [...sec.querySelectorAll("[data-win]")]
  };

  for (let i = 0; i < dom.bars.length; i++) {
    dom.bars[i]._mdlKey = "b";
    dom.bars[i]._mdlSig = "b";
  }
  for (let i = 0; i < dom.lanes.length; i++) {
    dom.lanes[i]._mdlOn = false;
  }

  let lastReport = null;
  let winMode = "30m";
  let buckets = [];
  let windowEnd = 0;
  let selIdx = -1;
  let userPicked = false;
  let lastCollectAt = 0;
  let collecting = false;
  let detailsDirty = { startup: true, data: true, own: true };

  function setTxt(el, s) {
    if (el._t !== s) {
      el._t = s;
      el.textContent = s;
    }
  }

  function setStatusBadge(el, txtEl, st) {
    if (!st) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    if (el.hidden) el.hidden = false;
    const cls = `mdl-badge is-${st.kind}`;
    if (el._c !== cls) {
      el._c = cls;
      el.className = cls;
    }
    setTxt(txtEl, st.text);
  }

  function syncBarAria(i) {
    const b = buckets[i];
    const bar = dom.bars[i];
    if (!b || !bar) return;
    const lbl = b.beforeOpen
      ? `第 ${i + 1} 段，酒馆尚未启动`
      : `${mdlFmtRel(windowEnd - b.end)}，${b.count ? `${MDL_LEVEL_LABELS[b.level]}，卡顿 ${b.count} 次，最长 ${mdlFmtMs(b.maxMs)}` : "运行流畅"}`;
    if (bar._mdlLbl !== lbl) {
      bar._mdlLbl = lbl;
      bar.setAttribute("aria-label", lbl);
    }
  }

  function paintDetail(idx, jSnap) {
    if (!buckets.length) return;
    const clamped = Math.max(0, Math.min(buckets.length - 1, idx));
    if (selIdx !== clamped) {
      if (selIdx >= 0 && selIdx < dom.bars.length) {
        dom.bars[selIdx].classList.remove("is-sel");
        dom.bars[selIdx].setAttribute("aria-pressed", "false");
      }
      selIdx = clamped;
      dom.bars[selIdx].classList.add("is-sel");
      dom.bars[selIdx].setAttribute("aria-pressed", "true");
    }
    const mode = jSnap ? jSnap.mode : jankSummary({ fast: true }).mode;
    if (mode === "none") {
      setTxt(dom.detailMain, "当前浏览器不支持监测页面卡顿");
      setTxt(dom.detailSub, "");
      return;
    }
    const info = mdlBucketDetail(buckets[selIdx], windowEnd, name());
    setTxt(dom.detailMain, info.main);
    setTxt(dom.detailSub, info.sub);
  }

  function paintStartupDetail() {
    if (!dom.detStartup.open) return;
    detailsDirty.startup = false;
    const wf = mdlBuildStartupWaterfall(lastReport);
    if (!wf.bars.length) {
      dom.bodyStartup.innerHTML = `<p class="mdl-muted">本次启动未记录到阶段耗时。</p>`;
      return;
    }
    const mid = wf.scaleMs / 2;
    const wfHtml = `<div class="mdl-wf">${wf.bars.map((b) => `<div class="mdl-wf-row">
      <span class="mdl-wf-lbl">${esc(b.label)}${b.n > 1 ? ` ×${b.n}` : ""}</span>
      <span class="mdl-wf-track"><span class="mdl-wf-bar" style="left:${b.left}%;width:${b.width}%"></span></span>
      <span class="mdl-wf-ms">${esc(mdlFmtMs(b.end))}</span>
    </div>`).join("")}
    <div class="mdl-wf-axis"><span>0 s</span><span>${esc(mdlFmtAxisSec(mid))}</span><span>${esc(mdlFmtAxisSec(wf.scaleMs))}</span></div></div>`;
    const notesHtml = wf.lateNotes.length
      ? `<p class="mdl-muted mdl-note-gap">${esc(wf.lateNotes.join("；"))}。</p>`
      : "";
    const groups = lastReport?.groups || [];
    const tblHtml = groups.length
      ? `<div class="mdl-mini-table">${groups.slice(0, 8).map((g) => `<div class="mdl-mini-tr"><span>${esc(g.label)}（${g.n} 笔）</span><span>${esc(mdlFmtMs(g.busy))}</span></div>`).join("")}</div>`
      : "";
    dom.bodyStartup.innerHTML = wfHtml + notesHtml + tblHtml;
  }

  function paintDataDetail() {
    if (!dom.detData.open) return;
    detailsDirty.data = false;
    const r = lastReport;
    if (!r) {
      dom.bodyData.innerHTML = `<p class="mdl-muted">正在统计数据…</p>`;
      return;
    }
    const rows = [
      ["全部预设", `${r.presets?.length || 0} 份`, mdlFmtSize(r.presetTotal || 0)],
      ["扩展设置", `${r.extData?.length || 0} 项`, mdlFmtSize(r.extDataTotal || 0)],
      ["角色卡", `${r.charCount || 0} 张`, r.lazyChars ? "按需加载" : "启动时读取"]
    ];
    if (r.settingsOnce > 0) rows.push(["设置请求实际传输", r.settingsCount > 1 ? `${r.settingsCount} 次` : "1 次", mdlFmtSize(r.settingsOnce)]);
    dom.bodyData.innerHTML = `<div class="mdl-mini-table">${rows.map(([k, m, v]) => `<div class="mdl-mini-tr"><span>${esc(k)}<small class="mdl-mini-sub"> · ${esc(m)}</small></span><span>${esc(v)}</span></div>`).join("")}</div>
      <p class="mdl-muted mdl-note-gap">「启动时加载的数据」统计启动时读取的全部类型预设和设置，与「清理」页的「空间占用」统计范围不同。${goClean ? ' <button type="button" class="mdl-textlink" data-h="clean">前往清理</button>' : ""}</p>`;
  }

  function paintOwnDetail(jSnap) {
    if (!dom.detOwn.open) return;
    detailsDirty.own = false;
    const j = jSnap || jankSummary({ fast: true });
    if (!j.own.length) {
      dom.bodyOwn.innerHTML = `<p class="mdl-muted">暂无耗时记录。</p>`;
      return;
    }
    dom.bodyOwn.innerHTML = `<div class="mdl-mini-table">${j.own.slice(0, 12).map((x) => `<div class="mdl-mini-tr"><span>${esc(x.label)}<small class="mdl-mini-sub"> · ${x.n} 次</small></span><span>最长 ${esc(mdlFmtMs(x.max))}</span></div>`).join("")}</div>`;
  }

  function paintFast() {
    const j = jankSummary({ fast: true });
    const n = name();
    setTxt(dom.laneLbl, `${n}工作线`);
    setTxt(dom.ownName, n);

    windowEnd = j.now;
    const openT = Number.isFinite(j.openedAt) ? j.openedAt : 0;
    const winMs = winMode === "30m" ? 30 * 60000 : winMode === "2h" ? 2 * 3600000 : Math.max(60000, windowEnd - openT);
    const windowStart = winMode === "all" ? openT : windowEnd - winMs;
    buckets = mdlBuildBuckets(j.stalls, j.work, windowStart, windowEnd, openT);

    for (let i = 0; i < 40; i++) {
      const b = buckets[i];
      const bar = dom.bars[i];
      const lane = dom.lanes[i];
      const key = b.beforeOpen ? "b" : String(b.level);
      if (bar._mdlKey !== key) {
        bar._mdlKey = key;
        const base = b.beforeOpen ? "mdl-bar is-before" : `mdl-bar is-l${b.level}`;
        bar.className = selIdx === i ? `${base} is-sel` : base;
      }
      const sig = b.beforeOpen ? "b" : `${b.level}:${b.count}:${Math.round(b.maxMs)}`;
      if (bar._mdlSig !== sig) {
        bar._mdlSig = sig;
        syncBarAria(i);
      }
      const on = !b.beforeOpen && b.mdlWorked;
      if (lane._mdlOn !== on) {
        lane._mdlOn = on;
        lane.classList.toggle("is-on", on);
      }
    }

    if (winMode === "30m") {
      setTxt(dom.axL, "30 分钟前");
      setTxt(dom.axC, "15 分钟前");
    } else if (winMode === "2h") {
      setTxt(dom.axL, "2 小时前");
      setTxt(dom.axC, "1 小时前");
    } else {
      setTxt(dom.axL, "启动时");
      setTxt(dom.axC, mdlFmtRel((windowEnd - windowStart) / 2, true));
    }
    setTxt(dom.axR, "现在");

    const nextIdx = userPicked && selIdx >= 0 && selIdx < 40 ? selIdx : mdlPickDefaultBucket(buckets);
    paintDetail(nextIdx, j);

    const ownMaxMs = j.own.length ? j.own[0].max : 0;
    const r = lastReport;
    const startupMs = r ? (r.readyAt != null ? r.readyAt : (r.startupEnd != null ? r.startupEnd : (r.loadEvent || r.domReady || null))) : null;
    const startupBytes = r ? (r.presetTotal || 0) + (r.extDataTotal || 0) : 0;
    const v = mdlHealthVerdict({
      name: n,
      mode: j.mode,
      jankCount: j.count,
      mdlBlameCount: j.overlapped,
      ownMaxMs,
      startupMs,
      startupBytes
    });

    const badgeCls = `mdl-badge is-${v.statusKind}`;
    if (dom.badge._c !== badgeCls) {
      dom.badge._c = badgeCls;
      dom.badge.className = badgeCls;
    }
    setTxt(dom.badgeTxt, v.statusText);
    setTxt(dom.headline, v.headline);
    const up = mdlFmtUptime(windowEnd - openT);
    setTxt(dom.sub, `酒馆已运行${/^\d/.test(up) ? ` ${up}` : up}，持续监测中`);

    setTxt(dom.valStartup, startupMs != null ? mdlFmtMs(startupMs) : (r ? "未测得" : "检测中"));
    setStatusBadge(dom.stStartup, dom.stStartupTxt, r ? v.startupStatus : null);

    setTxt(dom.valData, r ? mdlFmtSize(startupBytes) : "检测中");
    setStatusBadge(dom.stData, dom.stDataTxt, r ? v.dataStatus : null);

    setTxt(dom.valOwn, ownMaxMs > 0 ? `最长 ${mdlFmtMs(ownMaxMs)}` : "0 ms");
    setStatusBadge(dom.stOwn, dom.stOwnTxt, v.ownStatus);

    detailsDirty.startup = true;
    detailsDirty.data = true;
    detailsDirty.own = true;
    if (dom.detStartup.open) paintStartupDetail();
    if (dom.detData.open) paintDataDetail();
    if (dom.detOwn.open) paintOwnDetail(j);
  }

  async function runCollect() {
    if (collecting) return;
    collecting = true;
    lastCollectAt = Date.now();
    try {
      lastReport = await collectHealth();
    } catch (e) {
      toast(`检查出错：${e.message}`, "error");
    } finally {
      collecting = false;
    }
    if (sec.isConnected) paintFast();
  }

  function openAboutSheet() {
    const j = jankSummary();
    const r = lastReport;
    const modeDesc = {
      loaf: "使用浏览器「长动画帧（LoAF）」接口：单帧超过 50 ms 记为一次卡顿，并记录各脚本耗时。",
      longtask: "使用浏览器「长任务」接口：主线程被连续占住超过 50 ms 记为一次卡顿。",
      timer: "当前浏览器未开放长帧接口，按每秒计时器延迟超过 120 ms 估算。",
      none: "当前浏览器未提供页面卡顿监测接口。"
    }[j.mode] || "未测得。";
    const readyTxt = r?.readyAt != null ? mdlFmtMs(r.readyAt) : (r?.readySource === "late" ? "未记录（本扩展加载时酒馆已启动完成）" : "未记录");
    const gaps = (r?.gaps || []).map((g) => `<li>${esc(g)}</li>`).join("");
    sheet({
      place: "center",
      title: "口径说明",
      body: `<div class="mdl-about">
        <p>${esc(modeDesc)}</p>
        <p>启动时间点：页面 DOM 就绪 ${esc(r?.domReady ? mdlFmtMs(r.domReady) : "未取得")}，酒馆启动完成（APP_READY）${esc(readyTxt)}。启动之后才发起的请求单独标注，不画进启动瀑布图。</p>
        <p>卡顿程度：轻微 50～99 ms，明显 100～199 ms，严重 200 ms 及以上。页面总结论仅反映${esc(name())}自身是否参与卡顿。</p>
        ${gaps ? `<ul class="mdl-about-list">${gaps}</ul>` : ""}
      </div>`,
      actions: [{ label: "知道了", kind: "primary", value: true }]
    });
  }

  function exportReport() {
    if (!lastReport) {
      toast("请稍等检查完成后再导出");
      return;
    }
    const report = buildDiagReport({
      version: VERSION,
      kind: BUILD_KIND,
      measure: lastReport,
      presets: lastReport.presets,
      extData: lastReport.extData,
      charCount: lastReport.charCount,
      lazyChars: lastReport.lazyChars,
      compat: typeof lastCompatSummary === "function" ? lastCompatSummary() : null
    });
    const t = new Date();
    const stamp = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}-${String(t.getHours()).padStart(2, "0")}${String(t.getMinutes()).padStart(2, "0")}`;
    downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), `diagnostics-${stamp}.json`);
    toast("已导出诊断报告，不含预设正文、聊天内容和密钥");
  }

  // 手指横向滑过条形时跟随选中，纵向手势仍滚动页面。
  let scrub = null;
  dom.strip.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.pointerType === "mouse" || e.button !== 0) return;
    scrub = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false };
  });
  dom.strip.addEventListener("pointermove", (e) => {
    if (scrub?.id !== e.pointerId) return;
    if (!scrub.active) {
      const dx = Math.abs(e.clientX - scrub.x);
      if (dx < 6 || dx <= Math.abs(e.clientY - scrub.y)) return;
      scrub.active = true;
      dom.strip.setPointerCapture(e.pointerId);
    }
    const { left, width } = dom.strip.getBoundingClientRect();
    if (!width) return;
    const idx = Math.max(0, Math.min(dom.bars.length - 1, Math.floor((e.clientX - left) / width * dom.bars.length)));
    if (idx !== selIdx) {
      userPicked = true;
      paintDetail(idx);
    }
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    dom.strip.addEventListener(type, (e) => { if (scrub?.id === e.pointerId) scrub = null; });
  }

  // 事件委托：40 根条形共享鼠标、点击和键盘监听。
  dom.strip.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const b = e.target.closest(".mdl-bar");
    if (!b) return;
    const idx = Number(b.dataset.i);
    if (idx !== selIdx) {
      userPicked = true;
      paintDetail(idx);
    }
  });
  dom.strip.addEventListener("focusin", (e) => {
    const b = e.target.closest(".mdl-bar");
    if (!b) return;
    const idx = Number(b.dataset.i);
    syncBarAria(idx);
    if (idx !== selIdx) {
      userPicked = true;
      paintDetail(idx);
    }
  });
  dom.strip.addEventListener("click", (e) => {
    const b = e.target.closest(".mdl-bar");
    if (!b) return;
    userPicked = true;
    paintDetail(Number(b.dataset.i));
  });
  dom.strip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const b = e.target.closest(".mdl-bar");
    if (!b) return;
    e.preventDefault();
    const cur = Number(b.dataset.i);
    const next = Math.max(0, Math.min(39, cur + (e.key === "ArrowRight" ? 1 : -1)));
    userPicked = true;
    paintDetail(next);
    dom.bars[next]?.focus();
  });

  // 折叠项展开时按需渲染内部明细
  dom.detStartup.addEventListener("toggle", () => { if (dom.detStartup.open && detailsDirty.startup) paintStartupDetail(); });
  dom.detData.addEventListener("toggle", () => { if (dom.detData.open && detailsDirty.data) paintDataDetail(); });
  dom.detOwn.addEventListener("toggle", () => { if (dom.detOwn.open && detailsDirty.own) paintOwnDetail(); });

  sec.addEventListener("click", async (e) => {
    const w = e.target.closest("[data-win]");
    if (w) {
      const next = w.dataset.win;
      if (next && next !== winMode) {
        winMode = next;
        userPicked = false;
        for (let i = 0; i < dom.winBtns.length; i++) {
          dom.winBtns[i].setAttribute("aria-pressed", String(dom.winBtns[i] === w));
        }
        paintFast();
      }
      return;
    }
    const h = e.target.closest("[data-h]")?.dataset.h;
    if (!h) return;
    if (h === "run") {
      userPicked = false;
      paintFast();
      runCollect();
    } else if (h === "about") {
      openAboutSheet();
    } else if (h === "export") {
      exportReport();
    } else if (h === "clean") {
      goClean?.();
    } else if (h === "clear") {
      const ok = await confirmBox("清空卡顿记录", "清空后，本次运行期间的卡顿与耗时记录将归零并重新统计。", "清空");
      if (!ok) return;
      jankClear();
      userPicked = false;
      paintFast();
      toast("已清空卡顿记录");
    }
  });

  // 实时更新节流：rAF + 至多每秒 1 次；页面隐藏、面板关闭或酒馆生成时暂停
  let liveTimer = 0;
  let liveRaf = 0;
  let lastLivePaint = 0;
  function isPageActive() {
    if (!sec.isConnected || sec.hidden || document.hidden) return false;
    const root = sec.closest("#mcd-root");
    if (root && root.hidden) return false;
    if (document.body.classList.contains("is_generating")) return false;
    try { if (ctx()?.is_send_press) return false; } catch {}
    return true;
  }
  function scheduleLivePaint() {
    if (!isPageActive() || liveRaf || liveTimer) return;
    const wait = Math.max(0, 1000 - (Date.now() - lastLivePaint));
    const fire = () => {
      liveTimer = 0;
      if (!isPageActive()) return;
      liveRaf = requestAnimationFrame(() => {
        liveRaf = 0;
        if (!isPageActive()) return;
        lastLivePaint = Date.now();
        paintFast();
      });
    };
    if (wait > 0) liveTimer = setTimeout(fire, wait);
    else fire();
  }
  const unsub = typeof jankSubscribe === "function" ? jankSubscribe(scheduleLivePaint) : () => {};
  if (typeof cleanups !== "undefined") {
    cleanups.push(() => {
      unsub();
      clearTimeout(liveTimer);
      cancelAnimationFrame(liveRaf);
    });
  }

  return {
    render() {
      // 同步部分只原地更新 40 根条形和摘要文字（< 1 ms）；重型采集放到下一帧异步执行
      paintFast();
      if (!lastReport || Date.now() - lastCollectAt > 3000) {
        setTimeout(() => { if (sec.isConnected && !sec.hidden) runCollect(); }, 0);
      }
    }
  };
}
