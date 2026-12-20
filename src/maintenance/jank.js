// 2.7.8 运行中的卡顿记录：页面卡顿（浏览器长任务）和本扩展自身处理的耗时，
// 供「体检 → 运行中的卡顿」判断卡顿是不是本扩展造成的。只记时间和名称，不记内容，只在内存里。
// 优先用「长动画帧」（新版 Chrome、Edge、安卓，可归到具体扩展），其次用长任务；Safari 都不提供，改用计时器延迟估算。
var JANK = { since: performance.now(), mode: "none", stalls: [], own: new Map(), ownSlow: [], work: [], scripts: new Map(), layout: { n: 0, ms: 0 }, started: false, subs: new Set() };
var JANK_KEEP = 900;
function jankNotify() {
  for (const fn of JANK.subs) {
    try { fn(); } catch {}
  }
}
function jankSubscribe(fn) {
  if (typeof fn !== "function") return () => {};
  JANK.subs.add(fn);
  return () => JANK.subs.delete(fn);
}
function jankStart() {
  if (JANK.started) return;
  JANK.started = true;
  try {
    // 2.7.9 新版 Chrome、Edge、安卓浏览器提供「长动画帧」记录：能看到卡住的这一帧里是哪个文件的脚本在跑，
    // 据此把卡顿归到具体扩展（只取文件地址里的扩展目录名，不读脚本内容）
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("long-animation-frame")) {
      const po = new PerformanceObserver((list) => { for (const e of list.getEntries()) jankFrame(e); });
      po.observe({ type: "long-animation-frame", buffered: true });
      JANK.mode = "loaf";
      cleanups.push(() => po.disconnect());
      return;
    }
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("longtask")) {
      const po = new PerformanceObserver((list) => { for (const e of list.getEntries()) jankStall(e.startTime, e.duration); });
      po.observe({ type: "longtask", buffered: true });
      JANK.mode = "longtask";
      cleanups.push(() => po.disconnect());
      return;
    }
  } catch {
  }
  // 每秒一次的计时器，晚到超过 120 毫秒记为一次卡顿；页面在后台时浏览器会放慢计时器，不计
  let expect = 0, timer = 0;
  const arm = () => { expect = performance.now() + 1e3; timer = setTimeout(tick, 1e3); };
  const tick = () => {
    const late = performance.now() - expect;
    if (late > 120 && !document.hidden) jankStall(expect, late);
    arm();
  };
  const onVis = () => { clearTimeout(timer); if (!document.hidden) arm(); };
  document.addEventListener("visibilitychange", onVis);
  onVis();
  JANK.mode = "timer";
  cleanups.push(() => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); });
}
function jankStall(at, ms, owners = []) {
  const end = at + ms;
  // 同步处理按完成时间入列，嵌套调用的开始时间不一定有序。
  const slow = JANK.ownSlow, own = [];
  let lo = 0, hi = slow.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (slow[mid].at + slow[mid].ms <= at) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < slow.length; i++) if (slow[i].at < end) own.push(slow[i].label);
  const uniqOwn = [...new Set(own)];
  const byMdl = uniqOwn.length > 0 || owners.some((o) => String(o).includes("本扩展"));
  JANK.stalls.push({ at, ms, own: uniqOwn, owners, byMdl });
  if (JANK.stalls.length > JANK_KEEP + 100) JANK.stalls.splice(0, JANK.stalls.length - JANK_KEEP);
  jankNotify();
}
// 脚本地址 → 来源：第三方扩展按目录名，酒馆内置扩展、酒馆本身分开
function jankOwner(url) {
  const u = String(url || "");
  if (!u) return "页面内联脚本或浏览器";
  let m = /\/scripts\/extensions\/third-party\/([^/?#]+)\//.exec(u);
  if (m) {
    const dir = decodeURIComponent(m[1]);
    return typeof EXT_DIR !== "undefined" && dir === EXT_DIR ? `${appName()}（本扩展）` : `扩展「${dir}」`;
  }
  m = /\/scripts\/extensions\/([^/?#]+)\//.exec(u);
  if (m) return `酒馆内置扩展「${decodeURIComponent(m[1])}」`;
  try {
    const x = new URL(u, location.href);
    if (x.origin === location.origin) return "酒馆本身";
    return x.host;
  } catch {
    return "其他";
  }
}
function jankFrame(e) {
  const ms = e.duration;
  const at = e.startTime;
  const owners = new Set();
  for (const sc of e.scripts || []) {
    if (!(sc.duration >= 5)) continue;
    const who = jankOwner(sc.sourceURL);
    owners.add(who);
    let r = JANK.scripts.get(who);
    if (!r) JANK.scripts.set(who, r = { n: 0, ms: 0, forced: 0 });
    r.n++;
    r.ms += sc.duration;
    r.forced += sc.forcedStyleAndLayoutDuration || 0;
  }
  // 这一帧里脚本之外、浏览器重新计算样式和排版的时间
  if (e.styleAndLayoutStart > 0) {
    const layout = at + ms - e.styleAndLayoutStart;
    if (layout >= 5) { JANK.layout.n++; JANK.layout.ms += layout; }
  }
  jankStall(at, ms, [...owners]);
}
function jankOwn(label, at, ms) {
  let s = JANK.own.get(label);
  if (!s) JANK.own.set(label, s = { n: 0, total: 0, max: 0 });
  s.n++;
  s.total += ms;
  if (ms > s.max) s.max = ms;
  JANK.work.push({ start: at, end: at + Math.max(0, ms), label, ms });
  if (JANK.work.length > JANK_KEEP + 100) JANK.work.splice(0, JANK.work.length - JANK_KEEP);
  if (ms >= 16) {
    JANK.ownSlow.push({ label, at, ms });
    if (JANK.ownSlow.length > JANK_KEEP + 100) JANK.ownSlow.splice(0, JANK.ownSlow.length - JANK_KEEP);
  }
}
// 包一层计时：只计同步部分（异步处理里真正占住页面的也是同步部分）
function jankWrap(label, fn) {
  return function(...args) {
    const t0 = performance.now();
    try {
      return fn.apply(this, args);
    } finally {
      jankOwn(label, t0, performance.now() - t0);
    }
  };
}
function jankTime(label, fn) {
  return jankWrap(label, fn)();
}
function jankClear() {
  JANK.since = performance.now();
  JANK.stalls.length = 0;
  JANK.ownSlow.length = 0;
  JANK.work.length = 0;
  JANK.own.clear();
  JANK.scripts.clear();
  JANK.layout = { n: 0, ms: 0 };
  jankNotify();
}
// 汇总给体检页：卡顿次数、最长、与本扩展重叠的次数，本扩展各项处理的次数和最长耗时
function jankSummary({ fast = false } = {}) {
  const stalls = JANK.stalls;
  let severe = 0;
  let longest = 0;
  let overlapped = 0;
  const blame = fast ? null : new Map();
  for (let i = 0; i < stalls.length; i++) {
    const s = stalls[i];
    if (s.ms >= 200) severe++;
    if (s.ms > longest) longest = s.ms;
    if (s.byMdl || s.own.length) {
      overlapped++;
      if (blame) {
        for (let k = 0; k < s.own.length; k++) {
          const l = s.own[k];
          blame.set(l, (blame.get(l) || 0) + 1);
        }
      }
    }
  }
  const own = [];
  for (const [label, s] of JANK.own) {
    own.push({ label, n: s.n, max: s.max, avg: s.total / s.n });
  }
  own.sort((a, b) => b.max - a.max);
  const now = performance.now();
  return {
    mode: JANK.mode,
    openedAt: 0,
    since: JANK.since,
    now,
    minutes: (now - JANK.since) / 6e4,
    count: stalls.length,
    severe,
    longest,
    overlapped,
    blame: blame ? [...blame].sort((a, b) => b[1] - a[1]) : [],
    own,
    work: fast ? JANK.work : JANK.work.slice(),
    scripts: fast ? [] : [...JANK.scripts].map(([who, r]) => ({ who, ...r })).sort((a, b) => b.ms - a.ms),
    layout: JANK.layout,
    stalls: fast ? stalls : stalls.slice(),
    recent: fast ? [] : stalls.slice(-12).reverse()
  };
}
