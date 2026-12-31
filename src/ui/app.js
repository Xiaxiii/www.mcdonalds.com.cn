// 2.7.0 导航：手机底部五栏「预设 · 方案 · 连接 · 回复 · 更多」；宽屏（≥1000px）改为左侧栏，「更多」里的工具直接列在侧栏
var NAV_ICON = {
  preset: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
  schemes: '<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1Z"/>',
  conn: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0V8Z"/><path d="M12 17v4"/>',
  reply: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5 4V5.5Z"/><path d="M8 9h8M8 12h5"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  suture: '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8v8"/><path d="M6 8c0 2.8 3.2 4 9.5 4"/>',
  clean: '<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5.5 8.5V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V8.5"/><path d="M10 12.5h4"/>',
  health: '<path d="M3 12h4l2.5-6 5 12 2.5-6h4"/>',
  check: '<path d="M9 3.5h6v3H9z"/><path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2"/><path d="m9 14 2 2 4-4"/>',
  look: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'
};
// 2.8.0 手机底部五栏「预设 · 缝合 · 检查 · 连接 · 更多」：缝合单列；检查含回复格式、思维链、变量；方案移入更多
var NAV = [
  ["preset", "预设", "work"], ["suture", "缝合", "work"], ["check", "检查", "work"], ["conn", "连接", "work"],
  ["more", "更多", "phone"],
  ["schemes", "方案", "tool"], ["clean", "清理", "tool"], ["health", "体检", "tool"], ["look", "设置", "tool"]
];
// 各页面所属栏目；「检查」「更多」在页头下方分页
var SECTION_OF = { organize: "preset", books: "preset", rx: "preset", suture: "suture", reply: "check", cot: "check", vars: "check", conn: "conn", aux: "conn", schemes: "more", clean: "more", health: "more", look: "more" };
// 2.11.23 连接分「主 API」（酒馆当前连接、站点）和「副 API」（麦当劳自己的 AI 功能用哪个 API）
// 2.12.0 预设下分「条目」「世界书」「正则」
var SUBNAV = { preset: [["organize", "条目"], ["books", "世界书"], ["rx", "正则"]], check: [["cot", "思维链"], ["vars", "变量"], ["reply", "回复"]], conn: [["conn", "主 API"], ["aux", "副 API"]], more: [["schemes", "方案"], ["clean", "清理"], ["health", "体检"], ["look", "设置"]] };
var PAGE_TITLE = { organize: "预设", books: "预设", rx: "预设", suture: "缝合", reply: "检查", cot: "检查", vars: "检查", conn: "连接", aux: "连接", schemes: "方案", clean: "清理", health: "体检", look: "设置" };
var PAGE_EL = {};
var navSvg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICON[k]}</svg>`;
var rootEl2;
var pages = {};
var current = "organize";
var lastCheckPage = "cot";
var lastPresetPage = "organize";
var cleanups = [];
function injectStyle() {
  document.getElementById("mcd-style")?.remove();
  const s = document.createElement("style");
  s.id = "mcd-style";
  s.textContent = style_default;
  document.head.append(s);
}
// TT 2.5.1 移动端把安全区和停靠键盘扣在 WebView 外。网页端、旧宿主按浏览器可视区计算。
function ttContentViewport() {
  try {
    const host = window.__TAURITAVERN__;
    if (window.__TAURITAVERN_HOST__?.kind !== "mobile" || host?.abiVersion !== 2) return false;
    const snap = host.api?.layout?.snapshot?.();
    return snap?.version === 2 && snap.ime?.viewportBottomInset === 0 && snap.ime?.keyboardOffset === 0 &&
      snap.ime?.bottom === 0 && snap.safeInsets?.top === 0 && snap.safeInsets?.bottom === 0;
  } catch { return false; }
}
function measureViewport(r, native, w, h) {
  if (native) return { top: 0, bottom: 0, offset: 0 };
  let probe = document.getElementById("mcd-safe-probe");
  if (!probe) {
    probe = document.createElement("div");
    probe.id = "mcd-safe-probe";
    probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
    document.documentElement.append(probe);
  }
  const cs = getComputedStyle(probe);
  const t = parseFloat(cs.paddingTop) || 0, b = parseFloat(cs.paddingBottom) || 0;
  const sw = window.screen?.width || 0, sh = window.screen?.height || 0;
  const screenH = w > h ? Math.min(sw, sh) : Math.max(sw, sh);
  const gap = screenH && h ? Math.max(0, screenH - h) : 0;
  const offset = r.hidden ? 0 : r.getBoundingClientRect().top - probe.getBoundingClientRect().top - (parseFloat(r.style.top) || 0);
  return {
    top: t && gap >= t - 2 ? 0 : t,
    bottom: b && t > 0 && gap >= t + b - 2 ? 0 : b,
    offset: Math.abs(offset) > 1 ? Math.round(offset) : 0
  };
}
function fitKeyboardSheet(r, wrap, gap, pan, writing) {
  const old = r._paImeWrap;
  if (old && old !== wrap) {
    old._paSetWriting?.(false);
    old.classList.remove("pa-ime");
    old.style.removeProperty("--pa-vv-gap");
    old.firstElementChild?.style.removeProperty("translate");
    old.firstElementChild?.style.removeProperty("top");
  }
  // Safari 会平移整个可视区。遮罩下面的页面也跟弹窗一起抵消平移。
  if (old !== wrap || (wrap && r._paImePan !== pan)) {
    const shell = r.querySelector(":scope > .pa-shell");
    if (shell) shell.style.translate = wrap && pan ? "0 " + pan + "px" : "";
  }
  r._paImeWrap = wrap;
  if (!wrap) return;
  if (old !== wrap) wrap.classList.add("pa-ime");
  // 高度变化才重排表单。单独平移时只移动弹窗和背景，不改变整个子树继承的 CSS 变量。
  if (old !== wrap || r._paImeGap !== gap) wrap.style.setProperty("--pa-vv-gap", gap + "px");
  if (old !== wrap || r._paImePan !== pan) {
    const style = wrap.firstElementChild.style;
    if ("translate" in style) style.translate = pan ? "0 " + pan + "px" : "";
    else style.top = pan ? pan + "px" : "";
  }
  wrap._paSetWriting?.(writing);
  r._paImeGap = gap;
  r._paImePan = pan;
}
function syncViewport(fresh = false) {
  const r = rootEl2;
  if (!r) return;
  const vv = window.visualViewport;
  const w = Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
  const active = document.activeElement;
  const focused = !r.hidden && r.contains(active) && isEditableNode(active);
  const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
  const frame = focused ? active.closest(".pa-mask-full-m") : null;
  const held = !focused && r._paImeWrap?.isConnected && !r._paImeWrap.classList.contains("pa-out") ? r._paImeWrap : null;
  if (fresh || r._paLayoutApi !== window.__TAURITAVERN__?.api?.layout) {
    r._paLayoutApi = window.__TAURITAVERN__?.api?.layout;
    r._paNativeFrame = ttContentViewport();
  }
  const native = r._paNativeFrame;
  const layoutH = Math.round((native ? window.innerHeight : document.documentElement.clientHeight) || window.innerHeight || 0);
  const visible = native || !vv || vv.height < 80 ? layoutH : Math.round(vv.height);
  const reset = r._paBaseW !== w || fresh && !focused;
  if (reset) { r._paBaseW = w; r._paBaseVh = visible; }
  // iOS 失焦早于键盘落下。即使滑动超过 600ms，也一直保留弹窗直到可视区恢复。
  const typing = focused || held || r._paKbHold > Date.now();
  const loss = Math.max(layoutH, r._paBaseVh) - visible;
  const keyboard = !!typing && (loss >= 100 || visible < r._paBaseVh && !!(held || frame && coarse));
  if (!typing || visible > r._paBaseVh) r._paBaseVh = visible;
  // 只有全屏弹窗自行扣除键盘高度。普通表单直接使用可视区的高度和偏移。
  const sheet = keyboard ? frame || held : null;
  const h = native || !sheet ? visible : Math.max(visible, Math.min(r._paBaseVh, layoutH));
  // 收起键盘时 offsetTop 可能还停在上一帧。
  const pan = native ? 0 : Math.max(0, Math.min((sheet ? h : layoutH) - visible, Math.round(vv?.offsetTop || 0)));
  const scroll = window.scrollY;
  if (fresh || reset || r._paLastVh !== h || r._paScrollY !== scroll || r._paNativeMeasured !== native) {
    r._paMetrics = measureViewport(r, native, w, h);
    r._paScrollY = scroll;
    r._paNativeMeasured = native;
    const vp = document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "";
    r.classList.toggle("pa-nozoom", /maximum-scale\s*=\s*1(?:\.0+)?(?=[,;\s]|$)|user-scalable\s*=\s*(no|0)\b/i.test(vp));
  }
  const { top, bottom, offset } = r._paMetrics;
  const targetTop = (sheet ? 0 : pan) - offset;
  if (h > 0 && r._paLastVh !== h) {
    r._paLastVh = h;
    r.style.setProperty("--pa-vh", h + "px");
  }
  if (r._paLastSat !== top) { r._paLastSat = top; r.style.setProperty("--pa-sat", top + "px"); }
  if (r._paLastSab !== bottom) { r._paLastSab = bottom; r.style.setProperty("--pa-sab", bottom + "px"); }
  if (!r.hidden && r.style.top !== targetTop + "px") r.style.top = targetTop + "px";
  // 仅手机软键盘打开且正在写正文时收起操作栏。名称框、外接键盘和普通阅读保留工具。
  const writing = !!(sheet && w < 760 && frame && sheet.classList.contains("pa-entry-mask") && active.classList.contains("pa-edit-text"));
  fitKeyboardSheet(r, sheet, h - visible, pan, writing);
  r.classList.toggle("pa-kb-open", w <= 999 && !frame && !sheet && (keyboard || focused && coarse && !native));
  const field = keyboard && focused && !writing && coarse ? active : null;
  if ((r._paFieldWatch?.field ?? null) !== field) {
    r._paFieldWatch?.stop();
    r._paFieldWatch = field ? watchMobileField(field) : null;
  }
  r._paFieldWatch?.schedule();
}
// iOS 在密码建议栏出现或切换输入法后，可能再次滚动表单。仅校正已经移出视野的输入框。
// 只记几何位置，不读取密钥，也不重新聚焦或滚动宿主页面。
function watchMobileField(field) {
  const box = field.closest(".pa-sheet-body, .pa-editpane-body, .pa-scroll");
  if (!box) return null;
  let frame = 0, manual = false, anchor = null;
  const check = () => {
    frame = 0;
    if (manual || !field.isConnected || document.activeElement !== field) return;
    const area = box.getBoundingClientRect(), rect = field.getBoundingClientRect();
    const y = rect.top - area.top, limit = area.height - rect.height;
    if (limit < 0 || !rect.height) return;
    if (y >= -1 && y <= limit + 1) {
      anchor = y;
      return;
    }
    const gap = Math.min(8, limit / 2);
    const target = Math.max(gap, Math.min(limit - gap, anchor ?? limit / 2));
    box.scrollTop += y - target;
  };
  const schedule = () => {
    if (!manual && !frame) frame = requestAnimationFrame(check);
  };
  const pause = () => { manual = true; };
  const resume = () => { manual = false; schedule(); };
  const events = new AbortController();
  const opts = { passive: true, signal: events.signal };
  box.addEventListener("scroll", schedule, opts);
  box.addEventListener("touchmove", pause, opts);
  box.addEventListener("wheel", pause, opts);
  field.addEventListener("input", resume, opts);
  field.addEventListener("click", resume, opts);
  const stop = () => {
    events.abort();
    cancelAnimationFrame(frame);
  };
  return { field, schedule, stop };
}
function isEditableNode(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA") return !el.readOnly && !el.disabled;
  if (el.tagName !== "INPUT" || el.readOnly || el.disabled) return false;
  const t = (el.type || "text").toLowerCase();
  return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "hidden"].includes(t);
}
function syncActing() {
  rootEl2?.classList.toggle("pa-acting", !!rootEl2.querySelector(".pa-page:not([hidden]) :is(.pa-delbar, .pa-clean-act, .pa-sites-pill, .pa-ngbar):not([hidden])"));
}
function setActionBar(bar, visible) {
  if (bar.hidden === !visible) return;
  bar.hidden = !visible;
  syncActing();
}
function buildRoot() {
  document.getElementById("mcd-root")?.remove();
  const navBtn = ([k, l, grp]) => `<button type="button" class="pa-nav-${grp}" data-nav="${k}" aria-label="${l}">${navSvg(k)}<span>${l}</span></button>`;
  rootEl2 = el(`<div id="mcd-root" class="mcd-root" hidden>
        <div class="pa-shell">
            <nav class="pa-tabs" aria-label="主导航">
                <div class="pa-brand"><span class="pa-logo" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg></span><span class="pa-brand-t"><b class="pa-appname">${esc(appName())}</b><small>v${esc(VERSION)} · by EC</small></span></div>
                <span class="pa-navgl">工作</span>
                ${NAV.filter((x) => x[2] !== "tool").map(navBtn).join("")}
                <span class="pa-navgl">工具</span>
                ${NAV.filter((x) => x[2] === "tool").map(navBtn).join("")}
                <i class="pa-tabs-ink" aria-hidden="true"></i>
            </nav>
            <header class="pa-top">
                <div class="pa-head-t"><small class="pa-kicker"><span class="pa-appname">${esc(appName())}</span><span class="pa-by">by EC</span></small><h2 class="pa-title"></h2></div>
                <div class="pa-savebar" role="status" hidden>
                    <span class="pa-dirty-text"></span>
                    <button class="pa-btn" data-g="undo">撤销</button>
                    <button class="pa-btn pa-btn-primary" data-g="save" hidden>重试保存</button>
                </div>
                <button class="pa-icon-btn pa-sulayout" data-g="sulayout" aria-label="切换缝合布局" hidden></button>
                <button type="button" class="pa-org-mode" aria-pressed="false" hidden>整理</button>
                <button class="pa-icon-btn pa-backup-btn" data-g="backups" aria-label="备份" title="备份（只存在这个浏览器里）"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/></svg></button>
                <button class="pa-icon-btn pa-close" data-g="close" aria-label="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
            </header>
            <div class="pa-subnav" role="tablist" hidden></div>
            <button type="button" class="pa-tkbar" data-tkeye aria-pressed="false" hidden><i class="pa-tkdot" aria-hidden="true"></i><span class="pa-tktotal" data-tktotal></span></button>
            <main class="pa-main">${Object.keys(SECTION_OF).filter((k) => !PAGE_EL[k]).map((k) => `<section class="pa-page" data-page="${k}" hidden></section>`).join("")}</main>
        </div>
    </div>`);
  document.body.append(rootEl2);
  setRoot(rootEl2);
  syncViewport(true);
  let vpRaf = 0, settleVv = 0, kbHoldT = 0;
  let narrowLayout = sutureDefaultLayout();
  const syncNextFrame = () => {
    if (rootEl2.hidden || vpRaf) return;
    vpRaf = requestAnimationFrame(() => {
      vpRaf = 0;
      if (rootEl2.hidden) return;
      syncViewport();
      // 缝合分栏只在跨过宽度断点时改变。
      const next = sutureDefaultLayout();
      if (next === narrowLayout) return;
      narrowLayout = next;
      placeTabsInk(false);
      if (current === "suture" && !settings().sutureLayout) { pages.suture?.relayout?.(); paintSutureLayoutBtn(true); }
    });
  };
  const onVp = () => {
    if (rootEl2.hidden) return;
    syncNextFrame();
    clearTimeout(settleVv);
    settleVv = setTimeout(syncNextFrame, 180);
  };
  const onFocusOut = (e) => {
    if (!isEditableNode(e.target)) return;
    clearTimeout(kbHoldT);
    rootEl2._paKbHold = Date.now() + 600;
    kbHoldT = setTimeout(syncNextFrame, 650);
    syncNextFrame();
  };
  rootEl2.addEventListener("focusin", syncNextFrame, true);
  rootEl2.addEventListener("focusout", onFocusOut, true);
  window.addEventListener("resize", onVp, { passive: true });
  window.addEventListener("orientationchange", onVp, { passive: true });
  window.visualViewport?.addEventListener("resize", onVp, { passive: true });
  window.visualViewport?.addEventListener("scroll", onVp, { passive: true });
  window.addEventListener("scroll", onVp, { passive: true });
  cleanups.push(() => {
    rootEl2?._paFieldWatch?.stop();
    cancelAnimationFrame(vpRaf);
    clearTimeout(settleVv);
    clearTimeout(kbHoldT);
    rootEl2?.removeEventListener("focusin", syncNextFrame, true);
    rootEl2?.removeEventListener("focusout", onFocusOut, true);
    window.removeEventListener("resize", onVp);
    window.removeEventListener("orientationchange", onVp);
    window.visualViewport?.removeEventListener("resize", onVp);
    window.visualViewport?.removeEventListener("scroll", onVp);
    window.removeEventListener("scroll", onVp);
  });
  const app = {
    showOrganize(ids) {
      show("organize");
      pages.organize.focusIds?.(ids);
    },
    show: (k) => show(k)
  };
  const pageEl = (k) => rootEl2.querySelector(`[data-page="${k}"]`);
  const look = mountLook(pageEl("look"), { goBackup: () => { show("clean"); pages.clean?.showKind?.("local"); } });
  const plan = mountPlan(pageEl("schemes"), pageEl("conn"));
  look.setOptsRender(plan.opts);
  pages = {
    organize: mountOrganize(pageEl("organize"), app),
    books: mountBooks(pageEl("books")),
    rx: mountRegexPage(pageEl("rx")),
    cot: mountCot(pageEl("cot"), app),
    vars: mountVariables(pageEl("vars")),
    schemes: plan.schemes,
    conn: plan.conn,
    aux: mountAux(pageEl("aux"), app),
    reply: mountReply(pageEl("reply"), { go: (k) => show(k) }),
    suture: mountSuture(pageEl("suture"), app),
    clean: mountCleanup(pageEl("clean")),
    health: mountHealth(pageEl("health"), { goClean: () => show("clean") }),
    look
  };
  applyTheme(rootEl2);
  // 键盘：在条目行、分组头、当作按钮用的行（站点名、导入文件等）上按回车或空格，等于点一下
  rootEl2.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " " || e.defaultPrevented) return;
    const t = e.target;
    if (!(t instanceof HTMLElement) || !t.matches('.pa-row, .pa-ghead, [role="button"]:not(button)')) return;
    e.preventDefault();
    t.click();
  });
  rootEl2.querySelector(".pa-tabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-nav]");
    if (t) show(t.dataset.nav);
  });
  // 2.12.7 页签行右侧：token 合计＋开关（每条显示 token 数）；条目页、世界书页共用一个设置。2.12.8 圆点＋合计合成一个按钮
  rootEl2.querySelector("[data-tkeye]").addEventListener("click", () => {
    settings().tkEach = settings().tkEach !== true;
    saveSettings();
    pages[PAGE_EL[current] || current]?.tkRepaint?.();
  });
  // 页签行右边给合计按钮留的宽度跟着它的实际宽度（数字位数、文字大小都会变）
  if (typeof ResizeObserver === "function") {
    const tkbar = rootEl2.querySelector(".pa-tkbar"), subnav = rootEl2.querySelector(".pa-subnav");
    // 2.15.0 写回放到下一帧、宽度没变不写：在回调里直接改页签行会让 Safari 报「ResizeObserver loop」
    let tkW = "", tkRaf = 0;
    const tkObs = new ResizeObserver(([e]) => {
      const w = Math.ceil(e.borderBoxSize?.[0]?.inlineSize ?? tkbar.offsetWidth);
      if (!w || w + "px" === tkW) return;
      tkW = w + "px";
      cancelAnimationFrame(tkRaf);
      tkRaf = requestAnimationFrame(() => subnav.style.setProperty("--pa-tkw", tkW));
    });
    tkObs.observe(tkbar);
    cleanups.push(() => tkObs.disconnect());
  }
  rootEl2.querySelector(".pa-subnav").addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab], [data-m]");
    if (!t) return;
    const was = current;
    show(t.dataset.tab || t.dataset.m);
    // 2.12.19 主动点页签换页：内容区轻轻浮入（160ms）；首屏、状态小刷新不播
    // 2.14.3 show() 已经播了进场动画时不再重播一次（重播要强制排版）
    const pageEl = rootEl2.querySelector(`.pa-page[data-page="${PAGE_EL[current] || current}"]`);
    if (current !== was && !pageEl?.classList.contains("pa-subenter")) replay(pageEl, "pa-subenter", 200);
  });
  // 2.12.27 底部导航的选中块：宽度变化时跟着重新落位（不播动画）
  if (typeof ResizeObserver === "function") {
    const nav = rootEl2.querySelector(".pa-tabs");
    const navObs = new ResizeObserver(() => placeTabsInk(false));
    navObs.observe(nav);
    cleanups.push(() => navObs.disconnect());
  }
  // 页签墨线：字号、宽度变化时跟着重新落位
  if (typeof ResizeObserver === "function") {
    const sn = rootEl2.querySelector(".pa-subnav");
    const inkObs = new ResizeObserver(() => placeSubnavInk(sn, false));
    inkObs.observe(sn);
    cleanups.push(() => inkObs.disconnect());
  }
  rootEl2.querySelector(".pa-shell").addEventListener("click", async (e) => {
    const g = e.target.closest(".pa-top [data-g], .pa-savebar [data-g]")?.dataset.g;
    if (!g) return;
    if (g === "close") return close();
    if (g === "undo") {
      const gStack = window.__paGlobalUndo || [];
      let d = null;
      try { d = getDraft(focusPreset()); } catch {}
      // 非预设页或全局撤销栈有更新的操作时，优先执行全局撤销
      if (gStack.length && (!isPresetPage() || !d?.history?.length)) {
        const step = gStack.pop();
        try { step.undo?.(); } catch {}
        toast(`已撤销：${step.label || "上一步操作"}`);
        updateSavebar();
        return;
      }
      if (d) {
        const label = d.undo();
        if (label) {
          toast(`已撤销：${label}`);
          emitChange(d.name);
        }
      }
    }
    if (g === "backups") return openPageBackups();
    if (g === "sulayout") {
      pages.suture?.toggleLayout?.();
      return paintSutureLayoutBtn(true);
    }
    if (g === "save") {
      const name = focusPreset();
      if (saveBlocked.has(name)) return resolveSaveProblem(name);
      const btn = e.target.closest("button");
      btn.disabled = true;
      btn.textContent = "保存中…";
      try {
        await saveDraft(name, "保存");
        toast("已保存", "success");
      } catch (err) {
        handleSaveError(name, err);
      }
      btn.disabled = false;
      updateSavebar();
    }
  });
  cleanups.push(onDraftChange(updateSavebar));
  for (const page of Object.values(pages)) if (page?.destroy) cleanups.push(() => page.destroy());
  cleanups.push(() => document.getElementById("mcd-safe-probe")?.remove());
}
// 2.12.16 页头的保存状态、「撤销」只在改预设草稿的页面出现（条目、正则、思维链、变量、缝合到预设）；
// 其他页面只在这个预设保存失败、暂停保存时出现，免得在世界书页点「撤销」撤掉了预设里的修改
function isPresetPage() {
  if (current === "suture") return pages.suture?.dstType?.() !== "world";
  return current === "organize" || current === "rx" || current === "cot" || current === "vars";
}
window.__paGlobalUndo = window.__paGlobalUndo || [];
window.__paPushUndo = (label, undo) => { window.__paGlobalUndo.push({ label, undo }); if (window.__paGlobalUndo.length > 30) window.__paGlobalUndo.shift(); updateSavebar(); };
function updateSavebar() {
  if (!rootEl2) return;
  const bar = rootEl2.querySelector(".pa-savebar");
  let d = null;
  try {
    d = getDraft(focusPreset());
  } catch {
  }
  // 修改即时自动保存；改过之后显示保存状态和「撤销」
  // 2.11.21 上次保存失败、这次正在重试（再改一下）：显示保存中，不显示上次的失败和「重试保存」
  const err = saveErrors.has(d?.name) && !saveJobs.has(d?.name) && !d?.confirming;
  const blocked = d ? saveBlocked.get(d.name) : null;
  const gUndo = (window.__paGlobalUndo || []).length > 0;
  const pending = (!!d?.history.length && !d.confirming) || gUndo;
  const saving = !err && !blocked && !!(saveJobs.has(d?.name) || d?.dirty || d?.confirming);
  // 预设以外的页面不显示预设的保存状态，只在有可撤销的站点删除、或保存出错时显示
  bar.hidden = isPresetPage() ? !pending && !err && !blocked && !saving : !gUndo && !err && !blocked;
  bar.classList.toggle("pa-save-err", !!(err || blocked));
  bar.classList.toggle("pa-saving", saving);
  const dirtyText = rootEl2.querySelector(".pa-dirty-text");
  dirtyText.textContent = blocked
    ? (blocked.kind === "conflict" ? "已暂停保存：预设在别处被改过" : "已暂停保存：备份失败")
    : err ? `保存失败：${String(saveErrors.get(d.name)).slice(0, 40)}` : saving ? "保存中…" : "已自动保存";
  dirtyText.dataset.short = blocked ? "已暂停" : err ? "保存失败" : saving ? "保存中" : "已保存";
  dirtyText.title = (err || blocked) && !isPresetPage() ? `预设「${d.name}」：${dirtyText.textContent}` : dirtyText.textContent;
  const saveBtn = rootEl2.querySelector("[data-g=save]");
  saveBtn.hidden = !err && !blocked;
  saveBtn.textContent = blocked ? "处理" : "重试保存";
  const undo = rootEl2.querySelector("[data-g=undo]");
  undo.hidden = !pending || !isPresetPage();
  const last = d?.history[d.history.length - 1]?.label;
  undo.title = `撤销：${last || "上一步"}`;
  undo.setAttribute("aria-label", undo.title);
  paintBackupBtn();
}
// 页头的备份按钮跟着页面：预设相关页管当前预设，世界书页管世界书，其他页不显示（清理页自己有「本地备份」）
function paintBackupBtn() {
  const b = rootEl2?.querySelector("[data-g=backups]");
  if (!b) return;
  const wb = current === "books" || current === "suture" && pages.suture?.dstType?.() === "world";
  const on = wb || isPresetPage();
  b.hidden = !on;
  if (!on) return;
  const t = wb ? "世界书备份" : `「${focusPreset()}」的备份`;
  b.title = `${t}（只存在这个浏览器里）`;
  b.setAttribute("aria-label", t);
}
function openPageBackups() {
  if (current === "books") {
    const open = pages.books?.openWorldbook?.();
    return open ? backupsSheet(WB_KEY + open) : worldBackupsPick();
  }
  if (current === "suture" && pages.suture?.dstType?.() === "world") {
    const n = pages.suture?.dstName?.();
    return n ? backupsSheet(WB_KEY + n) : worldBackupsPick();
  }
  return backupsSheet(focusPreset());
}
// 页面键：organize cot schemes conn reply suture clean health look；栏目键 preset、more 打开上次所在的分页。
// 兼容旧写法：open("more", "health") 等
function resolvePage(key, sub) {
  if (key === "more" && sub && SECTION_OF[sub]) return sub;
  if (key === "api") return "conn";
  if (key === "preset") return lastPresetPage;
  if (key === "check") return lastCheckPage;
  if (/^reply-/.test(key)) return "reply";
  if (key === "more") {
    const m = settings().moreTab;
    return SUBNAV.more.some(([k]) => k === m) ? m : "clean";
  }
  return SECTION_OF[key] ? key : "organize";
}
// 2.15.0 换页时旧页面不直接消失：仍带 hidden（代码里找当前页不受影响），用类名强制显示、叠在新页面上淡出，淡完再收起
// 2.24.4 补偿顶部二级页签显隐造成的 .pa-main 纵向位移（如 预设 ⇄ 缝合），旧页原地水平淡出不闪跳
function leavePage(el, dx, dy = 0) {
  if (!el || reduceMotion() || !el.animate) return;
  el.getAnimations?.().forEach((x) => x.id === "pa-leave" && x.cancel());
  el.classList.add("pa-page-leaving");
  const from = dy ? `translate3d(0, ${dy}px, 0)` : "translate3d(0, 0, 0)";
  const to = `translate3d(${Math.round(-0.55 * dx)}px, ${dy}px, 0)`;
  const a = el.animate([{ opacity: 1, transform: from }, { opacity: 0, transform: to }], { id: "pa-leave", duration: 120, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
  const done = () => { el.classList.remove("pa-page-leaving"); a.cancel(); };
  a.onfinish = done;
  a.oncancel = () => el.classList.remove("pa-page-leaving");
}
function show(key, sub) {
  const k = resolvePage(key, sub);
  const sec = SECTION_OF[k];
  const wasVisible = !rootEl2.hidden && (PAGE_EL[current] || current) === (PAGE_EL[k] || k) && rootEl2.dataset.paShown === "1";
  const prevSec = rootEl2.dataset.paSec || "";
  current = k;
  if (k === "conn" && !wasVisible) scheduleConnSync();
  if (k !== "organize") {
    rootEl2.classList.remove("pa-selecting");
    rootEl2.querySelector(".pa-org-mode").hidden = true;
  }
  if (sec === "check") lastCheckPage = k;
  if (sec === "preset") lastPresetPage = k;
  if (sec === "more" && settings().moreTab !== k) {
    settings().moreTab = k;
    saveSettings();
  }
  rootEl2.dataset.paSec = sec;
  rootEl2.querySelectorAll(".pa-tabs [data-nav]").forEach((b) => {
    const on = b.dataset.nav === sec || b.dataset.nav === k;
    if (on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const inkAnimate = rootEl2.dataset.paShown === "1";
  const mainEl = rootEl2.querySelector(".pa-main");
  const mainTopBefore = inkAnimate && mainEl ? mainEl.getBoundingClientRect().top : null;
  const subnav = rootEl2.querySelector(".pa-subnav");
  const subs = SUBNAV[sec];
  subnav.hidden = !subs;
  subnav.classList.toggle("pa-subnav-more", sec === "more");
  if (subs) {
    const attr = sec === "more" ? "data-m" : "data-tab";
    // 2.12.19 同一栏目内换页签只换选中状态，底部墨线滑过去；换栏目才重画页签
    const sig = subs.map(([sk]) => sk).join(",");
    if (subnav.dataset.sig !== sig) {
      subnav.dataset.sig = sig;
      subnav.classList.add("subnav-inked");
      subnav.innerHTML = subs.map(([sk, l]) => `<button type="button" role="tab" ${attr}="${sk}" aria-selected="${sk === k}" class="${sk === k ? "on" : ""}">${l}</button>`).join("") + '<i class="subnav-ink" aria-hidden="true"></i>';
      subnav._inkPlaced = false;
      // 2.15.0 换栏目时整排页签换成新的：淡入，不硬切
      if (rootEl2.dataset.paShown === "1") replayShown(subnav, "pa-sub-swap", 260);
    } else {
      subnav.querySelectorAll("[role=tab]").forEach((b) => {
        const on = (b.dataset.tab || b.dataset.m) === k;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
      });
    }
  }
  // 2.13.0 底栏、页签的墨线等这一帧的页面画完后再一起量、一起放：换页时只排一次版，不再中途强制排版三次
  cancelAnimationFrame(rootEl2._inkRaf);
  rootEl2._inkRaf = requestAnimationFrame(() => {
    placeTabsInk(inkAnimate);
    if (subs) placeSubnavInk(subnav);
  });
  // token 合计只在条目页、世界书页，由页面填数字时再显示
  rootEl2.querySelector(".pa-tkbar").hidden = true;
  const titleEl = rootEl2.querySelector(".pa-title");
  if (titleEl && titleEl.textContent !== PAGE_TITLE[k]) {
    titleEl.textContent = PAGE_TITLE[k];
    if (rootEl2.dataset.paShown === "1") replay(titleEl, "pa-title-swap", 200);
  }
  paintSutureLayoutBtn(sec === "suture");
  const pk = PAGE_EL[k] || k;
  const prevKey = rootEl2.dataset.paPageKey || "";
  rootEl2.dataset.paPageKey = k;
  const nextPage = rootEl2.querySelector(`.pa-page[data-page="${pk}"]`);
  const pageWasHidden = !!nextPage?.hidden;
  const prevPage = prevKey ? rootEl2.querySelector(`.pa-page[data-page="${PAGE_EL[prevKey] || prevKey}"]`) : null;
  if (nextPage) {
    nextPage.getAnimations?.().forEach((x) => x.id === "pa-leave" && x.cancel());
    nextPage.classList.remove("pa-page-leaving");
  }
  rootEl2.querySelectorAll(".pa-page").forEach((p) => {
    p.hidden = p.dataset.page !== pk;
  });
  const enter = pageWasHidden ? replayShown : replay;
  try {
    const subLabel = SUBNAV[sec]?.find(([x]) => x === k)?.[1];
    jankTime(`显示页面：${sec === "more" ? subLabel : PAGE_TITLE[k] + (subLabel ? " · " + subLabel : "")}`, () => pages[pk].render(k, !wasVisible));
  } catch (e) {
    console.error(e);
    toast("出错：" + e.message, "error");
  }
  syncActing();
  // 2.15.0 彻底消灭硬切：先同步备好新页面内容，再启动同栏目滑入 + 旧页面淡出，避免首帧被 DOM 重建吃掉动画
  if (nextPage && rootEl2.dataset.paShown === "1" && prevKey && prevKey !== k) {
    const mainDy = mainTopBefore != null && mainEl ? Math.round(mainTopBefore - mainEl.getBoundingClientRect().top) : 0;
    let dx = 12;
    if (prevSec === sec && subs) {
      const subOrder = subs.map((x) => x[0]);
      dx = subOrder.indexOf(k) < subOrder.indexOf(prevKey) ? -12 : 12;
      nextPage.style.setProperty("--pa-sub-dx", dx + "px");
      enter(nextPage, "pa-subenter", 240);
    } else if (prevSec && prevSec !== sec) {
      const order = NAV.map((x) => x[0]);
      dx = order.indexOf(sec) < order.indexOf(prevSec) ? -14 : 14;
      nextPage.style.setProperty("--pa-sec-dx", dx + "px");
      enter(nextPage, "pa-secenter", 280);
    } else {
      enter(nextPage, "pa-subenter", 220);
    }
    if (prevPage && prevPage !== nextPage) leavePage(prevPage, dx, mainDy);
  }
  updateSavebar();
}
// 2.25.1 移动端底部五栏（灵动展开）：支持左右滑选切换栏目，避免无效重排
function bindTabsDrag(nav) {
  if (!nav || nav._dragBound) return;
  nav._dragBound = true;
  let ds = null;
  const mobileBtns = () => [...nav.querySelectorAll('[data-nav].pa-nav-work, [data-nav].pa-nav-phone')].filter((b) => b.offsetWidth > 0);
  nav.addEventListener("pointerdown", (e) => {
    if (window.innerWidth >= 1000) return;
    const btns = mobileBtns();
    if (btns.length < 2) return;
    ds = { rect: nav.getBoundingClientRect(), x: e.clientX, moved: false, btns };
  });
  nav.addEventListener("pointermove", (e) => {
    if (!ds) return;
    if (!ds.moved && Math.abs(e.clientX - ds.x) > 12) {
      ds.moved = true;
      try { nav.setPointerCapture(e.pointerId); } catch {}
    }
  });
  const endDrag = (e) => {
    if (!ds) return;
    const { moved, rect, btns } = ds;
    ds = null;
    if (!moved) return;
    const inner = Math.max(1, rect.width);
    const rel = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / inner));
    const idx = Math.floor(rel * btns.length);
    const target = btns[idx]?.dataset.nav;
    if (target) show(target);
  };
  nav.addEventListener("pointerup", endDrag);
  nav.addEventListener("pointercancel", endDrag);
}
function placeTabsInk() {
  const nav = rootEl2?.querySelector(".pa-tabs");
  if (!nav) return;
  bindTabsDrag(nav);
}
// 2.12.19 二级页签底部 2px 墨线：挂载首帧直接落位，之后换页签时滑过去（transform + width）
function placeSubnavInk(sn, animate = true) {
  const ink = sn?.querySelector(".subnav-ink");
  const on = sn?.querySelector("[role=tab].on");
  if (!ink || !on || sn.hidden || !on.offsetWidth) return;
  const pad = 12;
  const first = !sn._inkPlaced || !animate;
  if (first) ink.style.transition = "none";
  ink.style.width = Math.max(0, on.offsetWidth - pad * 2) + "px";
  ink.style.transform = `translateX(${on.offsetLeft + pad}px)`;
  if (first) { void ink.offsetWidth; ink.style.transition = ""; }
  sn._inkPlaced = true;
}
// 2.8.0 缝合页顶栏的布局按钮：分栏 ⇄ 切换。图标画的是点下去之后的样子
const LAYOUT_ICON = {
  split: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15"/></svg>',
  switch: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17"/></svg>'
};
function paintSutureLayoutBtn(on) {
  const b = rootEl2?.querySelector(".pa-sulayout");
  if (!b) return;
  b.hidden = !on;
  if (!on) return;
  const next = (pages.suture?.layout?.() || sutureDefaultLayout()) === "switch" ? "split" : "switch";
  b.innerHTML = LAYOUT_ICON[next];
  const label = next === "split" ? "改为分栏：从、到同屏" : "改为切换：一次显示一栏";
  b.setAttribute("aria-label", label);
  b.title = label;
}
function open(tab, sub) {
  if (!rootEl2) buildRoot();
  rootEl2.querySelectorAll(".pa-page").forEach((page) => { page.hidden = true; });
  dropClean();
  setFocusPreset(currentPresetName());
  applyTheme(rootEl2);
  rootEl2.hidden = false;
  syncViewport(true);
  document.documentElement.classList.add("mcd-open");
  document.getElementById("mcd-ball")?.setAttribute("hidden", "");
  rootEl2.dataset.paShown = "";
  const shell = rootEl2.querySelector(".pa-shell");
  shell.classList.remove("pa-shell-out");
  rootEl2.classList.remove("pa-closing");
  show(tab || current, sub);
  rootEl2.dataset.paShown = "1";
  replay(shell, "pa-shell-in", 360);
  pushBackState();
  setTimeout(flushAsks, 0);
}
// 安卓返回手势 / 浏览器返回键：先关面板，而不是离开酒馆
var backArmed = false;
function pushBackState() {
  if (backArmed) return;
  try {
    history.pushState({ ...(history.state || {}), paOpen: true }, "");
    backArmed = true;
  } catch {}
}
// 先退出当前页的整理或批量删除，再响应关闭面板。
function selectionExitButton() {
  return [...rootEl2.querySelectorAll(".pa-page:not([hidden]) [data-esc-del], .pa-org-mode[aria-pressed=true]")].find((b) => b.offsetParent);
}
function onPopState() {
  if (!backArmed) return;
  backArmed = false;
  if (!rootEl2 || rootEl2.hidden) return;
  // 有弹窗时，返回只关弹窗
  const masks = rootEl2.querySelectorAll(".pa-sheet-mask:not(.pa-out)");
  if (masks.length) {
    masks[masks.length - 1].querySelector(".pa-sheet-x")?.click();
    pushBackState();
    return;
  }
  const exit = selectionExitButton();
  if (exit) {
    exit.click();
    pushBackState();
    return;
  }
  // 2.12.0 世界书条目页盖住列表时，返回先回到列表
  const bkBack = rootEl2.querySelector(".pa-page:not([hidden]) .pa-bk-detail:not([hidden]) [data-esc-back]");
  if (bkBack?.offsetParent) {
    bkBack.click();
    pushBackState();
    return;
  }
  close({ fromBack: true });
}
function onRootKey(e) {
  if (e.key !== "Escape" || !rootEl2 || rootEl2.hidden) return;
  if (rootEl2.querySelector(".pa-sheet-mask")) return; // 弹窗自己处理
  const t = e.target;
  if (t?.classList?.contains("pa-inline-input")) return; // 原地改名自己处理
  // 2.8.7 Esc 一次只退一层：搜索框里清除并收起搜索，编辑栏里关编辑栏，其他输入框里先移走光标；都不是时才关面板
  if (t instanceof HTMLElement && rootEl2.contains(t)) {
    const row = t.closest(".pa-findrow");
    if (row) {
      e.preventDefault();
      const pg = row.closest(".pa-page");
      const x = row.querySelector(".pa-qx") || pg?.querySelector('[data-tool="search"]');
      if (x) x.click();
      else { t.value = ""; t.dispatchEvent(new Event("input", { bubbles: true })); t.blur(); }
      (pg?.querySelector(row.dataset.qside ? `[data-st="${row.dataset.qside}search"]` : '[data-tool="search"]'))?.focus({ preventScroll: true });
      return;
    }
    // 2.12.0 世界书的条目页（手机上盖住列表）：先回到列表
    const bk = t.closest(".pa-bk-detail");
    const bkBack = bk?.querySelector("[data-esc-back]");
    if (bkBack?.offsetParent) {
      e.preventDefault();
      bkBack.click();
      return;
    }
    const pane = t.closest(".pa-editpane");
    if (pane) {
      e.preventDefault();
      pane.querySelector('[data-ep="x"]')?.click();
      return;
    }
    if (t.matches("input:not([type=checkbox]):not([type=radio]), textarea, select")) {
      e.preventDefault();
      t.blur();
      return;
    }
  }
  const exit = selectionExitButton();
  if (exit) {
    e.preventDefault();
    exit.click();
    return;
  }
  const bkOpen = rootEl2.querySelector(".pa-page:not([hidden]) .pa-bk-detail:not([hidden]) [data-esc-back]");
  if (bkOpen?.offsetParent) {
    e.preventDefault();
    bkOpen.click();
    return;
  }
  // 宽屏编辑栏开着时，先关编辑栏
  const openPane = rootEl2.querySelector('.pa-page:not([hidden]) .pa-editpane:not([hidden]) [data-ep="x"]');
  if (openPane) {
    e.preventDefault();
    openPane.click();
    return;
  }
  e.preventDefault();
  close();
}
async function close({ fromBack = false } = {}) {
  // 已经发出的保存撤不回来：先等它们结束，再看还剩哪些没存上
  if (saveJobs.size) {
    toast("正在等保存完成…");
    for (const job of [...saveJobs.values()]) { try { await job; } catch {} }
  }
  const dirty = dirtyDrafts().filter((d) => !saveBlocked.has(d.name));
  const blocked = dirtyDrafts().filter((d) => saveBlocked.has(d.name));
  if (blocked.length) {
    if (fromBack) pushBackState();
    for (const d of blocked) await resolveSaveProblem(d.name);
    if (dirtyDrafts().some((d) => saveBlocked.has(d.name))) return;
  }
  if (dirty.length) {
    if (fromBack) pushBackState();
    const r = await sheet({
      place: "center",
      title: "有未保存的修改",
      body: `<p class="pa-p">${dirty.map((d) => `「${esc(d.name)}」`).join("")}有还没存上的修改。</p><p class="pa-hint">「放弃」只丢掉还没存上的部分；之前已经自动保存的修改不会撤回${backupOn() ? "，需要时可在页头的备份里恢复到修改前" : ""}。</p>`,
      actions: [{ label: "暂不处理（下次打开仍在）", value: "keep" }, { label: "放弃没存上的部分", kind: "danger", value: "drop" }, { label: "全部保存", kind: "primary", value: "save" }]
    });
    if (!r) return;
    if (r === "keep") dirty.forEach((d) => checkpoint(d));
    if (r === "drop") dirty.forEach((d) => dropDraft(d.name));
    if (r === "save") {
      for (const d of dirty) {
        try {
          await saveDraft(d.name, "保存");
        } catch (e) {
          handleSaveError(d.name, e);
          return;
        }
      }
      toast("已全部保存", "success");
    }
  }
  endDraftBatches();
  pages.suture?.clearQuery?.();
  // 2.12.27 关面板：先淡出、略往下沉（160ms），再隐藏；减少动态效果时直接隐藏
  const shell = rootEl2.querySelector(".pa-shell");
  if (!rootEl2.hidden && !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    shell.classList.remove("pa-shell-in");
    shell.classList.add("pa-shell-out");
    rootEl2.classList.add("pa-closing");
    await new Promise((r) => setTimeout(r, 160));
    if (!shell.classList.contains("pa-shell-out")) return; // 淡出途中又被打开了
  }
  shell.classList.remove("pa-shell-out");
  rootEl2.classList.remove("pa-closing");
  rootEl2._paFieldWatch?.stop();
  rootEl2._paFieldWatch = null;
  rootEl2.hidden = true;
  document.documentElement.classList.remove("mcd-open");
  document.getElementById("mcd-ball")?.removeAttribute("hidden");
  flushPresetNotice();
  flushChatReload();
  if (backArmed) {
    backArmed = false;
    try { history.back(); } catch {}
  }
}
function addMenuEntry() {
  if (document.getElementById("mcd-menu-entry")) return;
  const menu = document.getElementById("extensionsMenu");
  if (!menu) return;
  const item = el(`<div id="mcd-menu-entry" class="list-group-item flex-container flexGap5 interactable" tabindex="0" role="listitem">
        <div class="fa-solid fa-scissors extensionsMenuExtensionButton"></div><span class="pa-appname">${esc(appName())}</span></div>`);
  item.addEventListener("click", () => open());
  item.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  });
  menu.append(item);
  applyMenuEntry();
  // 别的扩展加载有先有后，有的晚于本扩展才往魔棒菜单里加，本项的位置就会跟着变。始终把它挪回最下面
  // 2.11.1 别的扩展也这样「保持最下面」时（如同时安装焦香鸡翅），两边会无休止地互相挪动，页面卡死。
  // 一秒内挪动超过 3 次即停止，让出最下面的位置
  let moves = 0, since = 0;
  const keepLast = new MutationObserver(() => {
    if (!item.isConnected || item.parentElement !== menu || menu.lastElementChild === item) return;
    const now = Date.now();
    if (now - since > 1e3) { since = now; moves = 0; }
    if (++moves > 3) return keepLast.disconnect();
    menu.append(item);
  });
  keepLast.observe(menu, { childList: true });
  cleanups.push(() => keepLast.disconnect());
}
// 1.3.4：扩展页里的设置框，照酒馆扩展的标准样子做：标题带版本号，按钮横排，能检查更新、看更新说明
var EXT_DIR = (() => {
  if (BUILD_KIND !== "extension") return null;
  try {
    return (/\/third-party\/([^/?#]+)\//.exec(decodeURIComponent(import.meta.url)) || [])[1] || null;
  } catch {
    return null;
  }
})();
function changelogSections() {
  const parts = String(CHANGELOG || "").split(/\n(?=\d+\.\d+(?:\.\d+)?[^\n]*\n)/);
  return parts.slice(1).map((t) => {
    const nl = t.indexOf("\n");
    return { head: t.slice(0, nl).trim(), body: t.slice(nl + 1).trim() };
  });
}
async function extensionType() {
  try {
    const r = await fetch(stUrl("api/extensions/discover"), { headers: ctx().getRequestHeaders?.() || {} });
    const list = r.ok ? await r.json() : [];
    return list.find((x) => x.name === `third-party/${EXT_DIR}`)?.type || "local";
  } catch {
    return "local";
  }
}
async function extApi(path) {
  const r = await fetch(stUrl(`api/extensions/${path}`), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ctx().getRequestHeaders?.() || {} },
    body: JSON.stringify({ extensionName: EXT_DIR, global: await extensionType() === "global" })
  });
  if (!r.ok) throw new Error((await r.text().catch(() => "")) || r.statusText || `HTTP ${r.status}`);
  return r.json();
}
async function manifestVersion(url) {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok ? String((await r.json())?.version || "") : "";
  } catch {
    return "";
  }
}
var PA_SET_ICO = {
  open: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="4.5" cy="4.5" r="2"/><circle cx="4.5" cy="11.5" r="2"/><path d="M13.5 3.5L6.2 10.2M6.2 5.8l7.3 6.7"/></svg>',
  health: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8.5h3l1.7-4.5 2.4 8 1.9-5 1.2 1.5h2.8"/></svg>',
  edit: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.2 2.6l2.2 2.2-7.8 7.8-2.8.6.6-2.8 7.8-7.8z"/></svg>',
  check: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-6.8"/></svg>',
  close: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  sync: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.3-3.4M13 2.8v2.7h-2.7"/></svg>',
  down: '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8.2M4.8 7.8L8 11l3.2-3.2M3 13.5h10"/></svg>',
  chev: '<svg class="pa-set-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>'
};
function syncSettingsCardTheme(boxEl) {
  const box = boxEl || document.getElementById("mcd-settings");
  if (!box) return;
  try {
    const cs = getComputedStyle(box);
    const bodyCs = getComputedStyle(document.body);
    const ink = readColor(cs.color) || readColor(bodyCs.getPropertyValue("--SmartThemeBodyColor").trim()) || { r: 30, g: 31, b: 34 };
    const isDark = themeLuminance(ink) > 0.35;
    box.dataset.setTone = isDark ? "dark" : "light";
    box.style.colorScheme = isDark ? "dark" : "light";
    box.style.setProperty("--set-ink", themeRgb(ink));
    box.style.setProperty("--set-on-ink", isDark ? "#151619" : "#ffffff");
    const accent = readColor(bodyCs.getPropertyValue("--SmartThemeQuoteColor").trim());
    if (accent) box.style.setProperty("--set-accent", themeRgb(accent));
  } catch {
  }
}
function addSettingsEntry() {
  if (document.getElementById("mcd-settings")) return;
  const host2 = document.getElementById("extensions_settings2") || document.getElementById("extensions_settings");
  if (!host2) return;

  const kind = BUILD_KIND === "extension" ? "" : " · 脚本版";
  const box = el(`<div id="mcd-settings" class="pa-set">
    <div class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header">
        <b><span class="pa-appname">${esc(appName())}</span><span class="pa-set-badge">v${esc(VERSION)}</span></b>
        <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
      </div>
      <div class="inline-drawer-content">
        <div class="pa-set-body">
          <div class="pa-set-intro">整理预设、跨预设缝合、角色卡世界书与正则联动、回复检查、连接与体检清理。</div>
          <div class="pa-set-btns">
            <div class="menu_button menu_button_icon pa-set-primary" data-a="open" tabindex="0" role="button">${PA_SET_ICO.open}<span>打开<span class="pa-appname">${esc(appName())}</span></span></div>
            <div class="menu_button menu_button_icon pa-set-secondary" data-a="health" tabindex="0" role="button">${PA_SET_ICO.health}<span>体检</span></div>
          </div>
          <div class="pa-set-card">
            <div class="pa-set-row pa-set-namerow">${nameRowHtml()}</div>
            <div class="pa-set-row">
              <span class="pa-set-k">版本</span>
              <span class="pa-set-v">${esc(VERSION)}${kind}<small class="pa-set-by">by EC</small></span>
              ${EXT_DIR ? `<div class="menu_button menu_button_icon pa-set-mini" data-a="check" tabindex="0" role="button">${PA_SET_ICO.sync}<span>检查更新</span></div>` : ""}
            </div>
            <div class="pa-set-status" hidden></div>
            <div class="pa-set-row pa-set-optrow">
              <div class="pa-set-kwrap">
                <span class="pa-set-k-main">防止下拉误刷新</span>
                <div class="pa-set-why" data-a="why" tabindex="0" role="button" aria-label="说明" aria-expanded="false" title="说明">?</div>
              </div>
              <label class="pa-set-switch" title="防止下拉误刷新">
                <input type="checkbox" data-opt="noPullRefresh" aria-label="防止下拉误刷新" ${settings().noPullRefresh !== false ? "checked" : ""}>
                <span class="pa-set-track" aria-hidden="true"><span class="pa-set-thumb"></span></span>
              </label>
            </div>
            <div class="pa-set-note pa-set-whynote" hidden>在页面顶部往下拖时，浏览器会刷新整个酒馆（iPhone、iPad 的 Safari 最常见，安卓 Chrome 也会）。开启后阻止这种刷新，浏览器自带的刷新按钮仍可正常使用。</div>
            <div class="pa-set-row pa-set-optrow">
              <span class="pa-set-k-main">打开入口</span>
              <span class="pa-set-selectwrap">
                <select class="text_pole pa-set-select" data-opt="entry" aria-label="打开入口">${ENTRY_MODES.map(([k, l]) => `<option value="${k}" ${k === entryMode() ? "selected" : ""}>${l}</option>`).join("")}</select>
                ${PA_SET_ICO.chev}
              </span>
            </div>
            <div class="pa-set-note pa-noentry" ${entryMode() === "none" ? "" : "hidden"}>${NO_ENTRY_NOTE}</div>
          </div>
          <div class="pa-set-folds">
            <div class="pa-set-maint"></div>
            <details class="pa-set-log pa-set-fold"><summary><span class="pa-set-fold-t">更新说明</span><small class="pa-set-sum">${esc(VERSION)}</small>${PA_SET_ICO.chev}</summary><div class="pa-set-logs"></div></details>
          </div>
          <div class="pa-set-foot">除上方按钮与入口外，也可在聊天框发送 <code>/mcd</code> 打开<span class="pa-set-sep" aria-hidden="true">·</span><a href="https://github.com/Xiaxiii/www.mcdonalds.com.cn" target="_blank" rel="noopener">GitHub</a></div>
        </div>
      </div>
    </div>
  </div>`);
  const details = box.querySelector(".pa-set-log");
  const logs = details.querySelector(".pa-set-logs");
  let loading = false;
  details.addEventListener("toggle", async () => {
    if (!details.open || loading || logs.dataset.ready) return;
    loading = true;
    logs.textContent = "正在读取更新说明…";
    try {
      if (!CHANGELOG && BUILD_KIND === "extension") {
        const res = await fetch(new URL("./CHANGELOG.txt", import.meta.url));
        if (!res.ok) throw new Error(String(res.status));
        CHANGELOG = await res.text();
      }
      const log = changelogSections();
      if (!log.length) throw new Error("没有找到更新说明");
      logs.innerHTML = log.slice(0, 2).map((x) => `<div class="pa-set-logv"><b>${esc(x.head)}</b><div>${esc(x.body).replace(/\n/g, "<br>")}</div></div>`).join("");
      logs.dataset.ready = "1";
    } catch {
      logs.textContent = "更新说明读取失败，收起后重新展开可重试。";
    } finally { loading = false; }
  });
  // 维护模块的卡片自己处理点击（data-c），和这里的 data-a 分开
  const card = mountCompatCard(box.querySelector(".pa-set-maint"), { openHealth: () => open("health") });
  box.querySelector(".inline-drawer-toggle")?.addEventListener("click", () => setTimeout(() => { syncSettingsCardTheme(box); card.refresh(); }, 0));
  const status = box.querySelector(".pa-set-status");
  const say = (html, cls = "") => {
    status.hidden = false;
    status.className = "pa-set-status " + cls;
    status.innerHTML = html;
  };
  let busy = false;
  async function act(a, btn) {
    if (a === "open") return open();
    if (a === "health") return open("health");
    if (a === "reload") return location.reload();
    if (a === "why") {
      const n = box.querySelector(".pa-set-whynote");
      n.hidden = !n.hidden;
      btn?.setAttribute("aria-expanded", String(!n.hidden));
      return;
    }
    // 改名就在这一行里改，不弹浏览器自带的输入框
    if (a === "rename") {
      const row = box.querySelector(".pa-set-namerow");
      row.innerHTML = `<span class="pa-set-k">名称</span><input class="text_pole pa-set-input" maxlength="30" value="${esc(appName())}" placeholder="${esc(DEFAULT_APP_NAME)}" aria-label="扩展名称">
        <div class="menu_button menu_button_icon pa-set-mini pa-set-mini-ok" data-a="rename-ok" tabindex="0" role="button">${PA_SET_ICO.check}<span>保存</span></div>
        <div class="menu_button menu_button_icon pa-set-mini" data-a="rename-cancel" tabindex="0" role="button">${PA_SET_ICO.close}<span>取消</span></div>`;
      const input = row.querySelector("input");
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !imeEnter(ev)) { ev.preventDefault(); act("rename-ok", null); }
        if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); act("rename-cancel", null); }
      });
      if (softFocus(input)) input.select();
      return;
    }
    if (a === "rename-ok" || a === "rename-cancel") {
      const row = box.querySelector(".pa-set-namerow");
      if (a === "rename-ok") {
        const v = String(row.querySelector("input")?.value || "").trim();
        settings().appName = v && v !== DEFAULT_APP_NAME ? v : "";
        saveSettings();
      }
      row.innerHTML = nameRowHtml();
      refreshAppName();
      return;
    }
    if (busy) return;
    busy = true;
    const icon = btn?.querySelector(".pa-set-ico, i");
    icon?.classList.add("is-spin");
    try {
      if (a === "check") {
        say("正在检查更新…");
        const v = await extApi("version");
        if (v.isUpToDate) {
          // 已经更新过但还没刷新页面时，磁盘上的版本比正在运行的新：显示磁盘上的，并提示刷新
          const disk = await manifestVersion(stUrl(`scripts/extensions/third-party/${EXT_DIR}/manifest.json`)) || VERSION;
          say(disk !== VERSION ? `<span>已是最新版本（${esc(disk)}），刷新页面后生效。</span><div class="menu_button menu_button_icon pa-set-mini" data-a="reload" tabindex="0" role="button">${PA_SET_ICO.sync}<span>刷新页面</span></div>` : `<span>已是最新版本（${esc(VERSION)}）。</span>`, "ok");
        } else {
          const remote = await manifestVersion(`https://raw.githubusercontent.com/Xiaxiii/www.mcdonalds.com.cn/${encodeURIComponent(v.currentBranchName || "main")}/manifest.json`);
          if (remote && cmpVer(remote.split(".").map(Number), VERSION.split(".").map(Number)) < 0) {
            say(`<span>当前版本 ${esc(VERSION)} 高于仓库版本 ${esc(remote)}，无需更新。</span>`, "ok");
            return;
          }
          say(`<span>检测到新版本${remote ? `（${esc(remote)}）` : ""}。</span><div class="menu_button menu_button_icon pa-set-mini pa-set-mini-ok" data-a="update" tabindex="0" role="button">${PA_SET_ICO.down}<span>更新</span></div>`, "new");
        }
      } else if (a === "update") {
        say("正在更新…");
        const v = await extApi("update");
        if (v.isUpToDate) say("<span>已是最新版本。</span>", "ok");
        else say(`<span>已更新${await manifestVersion(stUrl(`scripts/extensions/third-party/${EXT_DIR}/manifest.json`)).then((x) => x ? `到 ${esc(x)}` : "")}，刷新页面后生效。</span><div class="menu_button menu_button_icon pa-set-mini" data-a="reload" tabindex="0" role="button">${PA_SET_ICO.sync}<span>刷新页面</span></div>`, "ok");
      }
    } catch (e) {
      say(`<span>更新失败：${esc(e.message).slice(0, 200)}<br>可在「扩展管理」中更新。</span>`, "bad");
    } finally {
      icon?.classList.remove("is-spin");
      busy = false;
    }
  }
  const handler = (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !box.contains(b)) return;
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    act(b.dataset.a, b);
  };
  box.addEventListener("click", handler);
  box.addEventListener("keydown", handler);
  box.addEventListener("change", (e) => {
    if (e.target.closest("[data-opt=entry]")) return setEntryMode(e.target.value);
    const t = e.target.closest("[data-opt=noPullRefresh]");
    if (!t) return;
    settings().noPullRefresh = t.checked;
    saveSettings();
    applyPullGuard();
  });
  host2.append(box);
  syncSettingsCardTheme(box);
}
// 1.5.1：iOS Safari 在页面顶部下拉会刷新整页（酒馆没有关掉这个行为），玩着玩着就被刷新了。
// 给 html、body 加 overscroll-behavior-y: none 即可阻止（Safari 16 起支持）。只影响「拖到顶再往下拖」，不影响正常滚动。
function applyPullGuard() {
  let st = document.getElementById("mcd-pull-guard");
  const on = settings().noPullRefresh !== false;
  if (on && !st) {
    st = document.createElement("style");
    st.id = "mcd-pull-guard";
    st.textContent = "html, body { overscroll-behavior-y: none; }";
    document.head.append(st);
  } else if (!on && st) st.remove();
}
// 2.3.5 悬浮球：点一下打开，按住拖动换位置，松手贴到左右边。默认关闭，扩展页设置框和「更多 → 外观」里开关
var BALL = 44, BALL_GAP = 8;
// 2.5.4 入口自选：魔棒菜单、悬浮球、两个都要；2.6.1 加「都不要」，这时从扩展页的「打开」按钮或 /mcd 打开。
// 以前开了悬浮球的（floatBall），魔棒菜单也一直在，算「两个都要」
var ENTRY_MODES = [["wand", "魔棒菜单"], ["ball", "悬浮球"], ["both", "两个都要"], ["none", "都不要"]];
var NO_ENTRY_NOTE = "从扩展页设置框点「打开」，或在聊天输入框发送 /mcd。";
function entryMode() {
  const s = settings();
  if (ENTRY_MODES.some(([k]) => k === s.entry)) return s.entry;
  return s.floatBall === true ? "both" : "wand";
}
function setEntryMode(mode) {
  if (!ENTRY_MODES.some(([k]) => k === mode)) return;
  settings().entry = mode;
  settings().floatBall = mode === "ball" || mode === "both";
  saveSettings();
  applyFloatBall();
  applyMenuEntry();
  const sel = document.querySelector("#mcd-settings [data-opt=entry]");
  if (sel) sel.value = mode;
  document.querySelectorAll("#mcd-root [data-entry]").forEach((b) => b.classList.toggle("on", b.dataset.entry === mode));
  document.querySelectorAll(".pa-noentry").forEach((n) => { n.hidden = mode !== "none"; });
}
// 魔棒菜单项用 display 藏：酒馆给菜单项的 flex 样式会盖过 hidden 属性
function applyMenuEntry() {
  const item = document.getElementById("mcd-menu-entry");
  if (item) item.style.display = entryMode() === "ball" || entryMode() === "none" ? "none" : "";
}
// 位置按可移动范围的比例存，换横竖屏、改窗口大小后仍在同一侧。
// 球固定在 left/top 0，位置全用 transform 表示：拖动、贴边都不触发重新排版
function moveBall(ball, x, y) {
  ball.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}
function placeBall(ball) {
  const p = settings().floatBallPos || { x: 1, y: 0.6 };
  const w = window.innerWidth, h = window.innerHeight;
  moveBall(ball, Math.round(BALL_GAP + Math.min(1, Math.max(0, p.x)) * Math.max(0, w - BALL - BALL_GAP * 2)), Math.round(BALL_GAP + Math.min(1, Math.max(0, p.y)) * Math.max(0, h - BALL - BALL_GAP * 2)));
}
function applyFloatBall() {
  let ball = document.getElementById("mcd-ball");
  if (entryMode() === "wand" || entryMode() === "none") return ball?.remove();
  if (ball) return placeBall(ball);
  ball = el(`<button id="mcd-ball" type="button" aria-label="打开${esc(appName())}" title="${esc(appName())}"><i class="fa-solid fa-scissors"></i></button>`);
  let start = null, moved = false, frame = 0, x = 0, y = 0;
  // 酒馆在 html 上监听 mousedown/touchstart，点到抽屉外就收起打开着的抽屉（扩展页等）。拖球、点球都不该让它收起
  for (const t of ["mousedown", "touchstart", "click"]) ball.addEventListener(t, (e) => e.stopPropagation());
  // 拖动时每帧最多改一次 transform
  const paint = () => {
    frame = 0;
    moveBall(ball, x, y);
  };
  ball.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const r = ball.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: window.innerWidth, h: window.innerHeight };
    moved = false;
    try { ball.setPointerCapture(e.pointerId); } catch {}
  });
  ball.addEventListener("pointermove", (e) => {
    if (!start) return;
    if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
    if (!moved) { moved = true; ball.classList.add("mcd-ball-drag"); }
    x = Math.min(start.w - BALL, Math.max(0, start.left + e.clientX - start.x));
    y = Math.min(start.h - BALL, Math.max(0, start.top + e.clientY - start.y));
    if (!frame) frame = requestAnimationFrame(paint);
  });
  const drop = () => {
    if (!start) return;
    const s0 = start;
    start = null;
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (!moved) return;
    settings().floatBallPos = { x: x + BALL / 2 < s0.w / 2 ? 0 : 1, y: Math.min(1, Math.max(0, (y - BALL_GAP) / Math.max(1, s0.h - BALL - BALL_GAP * 2))) };
    saveSettings();
    // 去掉拖动标记后再贴边：transform 的过渡从最后画出的拖动位置滑过去
    ball.classList.remove("mcd-ball-drag");
    placeBall(ball);
  };
  ball.addEventListener("pointerup", drop);
  ball.addEventListener("pointercancel", drop);
  // 拖动结束时浏览器还会补发一次 click，不算打开
  ball.addEventListener("click", () => {
    if (moved) { moved = false; return; }
    if (rootEl2 && !rootEl2.hidden) return;
    open();
  });
  if (rootEl2 && !rootEl2.hidden) ball.hidden = true;
  // 插入前就定好位置，否则 transform 的过渡会让球从左上角滑过来
  placeBall(ball);
  document.body.append(ball);
}
function registerSlash() {
  try {
    const c2 = ctx();
    if (c2.SlashCommandParser && c2.SlashCommand) {
      c2.SlashCommandParser.addCommandObject(c2.SlashCommand.fromProps({
        name: "mcd",
        aliases: ["麦当劳"],
        helpString: "打开麦当劳",
        callback: () => {
          open();
          return "";
        }
      }));
    } else if (c2.registerSlashCommand) {
      c2.registerSlashCommand("mcd", () => {
        open();
        return "";
      }, ["麦当劳"], "打开麦当劳");
    }
  } catch (e) {
    console.warn("[麦当劳] 注册斜杠命令失败", e);
  }
}
var applying = false;
// 自动套用只在「进入一个聊天」时做一次。酒馆和别的扩展在同一个聊天里也会反复发出聊天切换事件
// （重新载入聊天、改角色卡等），以前每次都套用，手动换的预设会被立刻换回去。现在同一个聊天只处理一次。
var handledChat = null;
function chatKeyNow() {
  try {
    return String(ctx().getCurrentChatId?.() || ctx().chatId || "");
  } catch {
    return "";
  }
}
function markChatHandled() {
  handledChat = chatKeyNow();
}
// 换角色、换聊天时弹一个小提示：现在用的预设和模型（3 秒后消失）
function chatInfoToast(scheme) {
  if (settings().chatToast === false) return;
  try {
    if ((ctx().mainApi || $("#main_api").val()) !== "openai") return;
    const t = globalThis.toastr;
    const preset = currentPresetName() || "（未选预设）";
    const model = liveConnection().model || "（未选模型）";
    const msg = `模型：${model}${scheme ? `\n方案：${scheme.name}` : ""}`;
    if (t?.info) tapToClose(t, t.info(msg, `预设：${preset}`, { timeOut: 3e3, extendedTimeOut: 1e3, closeOnHover: false, preventDuplicates: false, toastClass: "toast pa-chat-toast", escapeHtml: true, tapToDismiss: true }));
  } catch (e) {
    console.warn("[麦当劳] 提示当前预设失败", e);
  }
}
var onChatChanged = debounce(async () => {
  const key = chatKeyNow();
  if (!key || key === handledChat) return;
  handledChat = key;
  let applied = null;
  try {
    const t0 = performance.now();
    const job = autoApplyBinding();
    jankOwn("切换聊天：自动套用方案", t0, performance.now() - t0);
    applied = await job;
  } finally {
    // 等自动连回站点、预设切换的事件处理完，再读当前的预设和模型
    setTimeout(() => { if (chatKeyNow() === key) jankTime("切换聊天：提示预设和模型", () => chatInfoToast(applied)); }, 900);
  }
}, 600);
async function autoApplyBinding() {
  const bind = bindingNow();
  const id = bind?.id;
  if (!id) return null;
  const sc = settings().schemes.find((x) => x.id === id);
  if (!sc) return null;
  try {
    // 预设已归档：读不到，直接交给 applyScheme，它会先从归档恢复
    if (!listPresets().includes(sc.preset)) {
      return await applyScheme(sc, { quiet: true, silent: true }) ? sc : null;
    }
    const d = getDraft(sc.preset, { fresh: true });
    const presetOk = currentPresetName() === sc.preset;
    const personaOk = !sc.persona || currentPersona() === sc.persona;
    const siteOk = !connDiffers(schemeConn(sc));
    // 共用书可能在面板外被改过。进入绑定聊天时用实时数据核对，不能凭上次快照跳过。
    if (!sc.world?.entries && presetOk && personaOk && siteOk && schemeMatches(d, sc) && !schemeLayerDiff(sc, schemeLive(d)).length) return sc;
    return await applyScheme(sc, { quiet: true, silent: true }) ? sc : null;
  } catch (e) {
    console.warn("[麦当劳] 套用聊天绑定方案失败", e);
    toast(`套用本聊天绑定的方案「${sc.name}」失败：${e.message}`, "warning");
    return null;
  }
}
function whoFromStack(stack) {
  const names = [...String(stack || "").matchAll(/extensions\/third-party\/([^/?#]+)\//g)].map((m) => decodeURIComponent(m[1]));
  const other = names.find((n) => n !== EXT_DIR && !/mcdonalds|麦当劳/i.test(n));
  if (other) return other;
  const scripts = [...String(stack || "").matchAll(/scripts\/extensions\/([^/?#]+)\//g)].map((m) => m[1]).find((n) => n !== "third-party");
  return scripts ? `酒馆内置扩展 ${scripts}` : "";
}
function watchMirrorWrites() {
  const orig = window.fetch;
  if (typeof orig !== "function" || orig.__mcdWatch) return;
  const wrapped = function(input, init) {
    const t0 = performance.now();
    try {
      const url = typeof input === "string" ? input : input?.url || "";
      const body = init?.body;
      if (/api\/presets\/save/.test(url) && typeof body === "string" && body.includes("entryGrouping")) {
        const b = JSON.parse(body);
        const ext = b?.preset?.extensions;
        const bai = ext?.baibaiToolkit?.presetPromptGroups?.groups;
        if (b?.name && Array.isArray(ext?.entryGrouping) && Array.isArray(bai)) {
          const ids = new Set(bai.map((g) => g?.id).filter(Boolean));
          if (ext.entryGrouping.some((g) => g && ids.has(g.id)) && settings().mirrorFixed?.[b.name] && !settings().mirrorIgnore?.[b.name]) {
            const by = whoFromStack(new Error().stack);
            if (!settings().mirrorWrites || typeof settings().mirrorWrites !== "object") settings().mirrorWrites = {};
            settings().mirrorWrites[b.name] = { at: Date.now(), by };
            saveSettings();
            console.warn("[麦当劳] 有人把旧的重复分组写回了预设", b.name, by || "(酒馆保存预设)", new Error().stack);
          }
        }
      }
    } catch {
    }
    const ms = performance.now() - t0;
    if (ms > 1) jankOwn("保存预设时检查重复分组", t0, ms);
    return orig.apply(this, arguments);
  };
  wrapped.__mcdWatch = true;
  const origDesc = Object.getOwnPropertyDescriptor(window, "fetch");
  let patched = false;
  try {
    window.fetch = wrapped;
    patched = window.fetch === wrapped;
  } catch {
    if (!origDesc || origDesc.configurable) {
      try {
        Object.defineProperty(window, "fetch", { value: wrapped, writable: true, configurable: true });
        patched = window.fetch === wrapped;
      } catch {
      }
    }
  }
  if (patched) {
    cleanups.push(() => {
      if (window.fetch !== wrapped) return;
      try {
        if (origDesc) Object.defineProperty(window, "fetch", origDesc);
        else window.fetch = orig;
      } catch {
      }
    });
  }
}
// 1.9.8 规则：换预设，API 不变；切方案，恢复方案记录的 API。
// 去掉「切换预设后连回使用中站点」；关闭酒馆的「预设绑定连接」（只在升级后做一次，之后由用户在酒馆里自行决定）
function migrateApiRule() {
  const s = settings();
  if (s.apiRule === 2) return;
  s.apiRule = 2;
  s.keepApi = false;
  try { if (bindPresetToConnection()) setBindPresetToConnection(false); } catch {}
  saveSettings();
}
function bindEvents() {
  const c2 = ctx();
  const et2 = c2.eventTypes || c2.event_types;
  // 2.7.8 每个处理函数都计时，供「体检 → 运行中的卡顿」核对
  const EV_NAME = { WORLDINFO_ENTRIES_LOADED: "读入世界书", WORLDINFO_SETTINGS_UPDATED: "世界书开关变动", CHAT_CHANGED: "切换聊天", PRESET_CHANGED: "切换预设", GENERATION_STARTED: "开始生成", GENERATION_AFTER_COMMANDS: "生成前", GENERATION_ENDED: "生成结束", GENERATION_STOPPED: "停止生成" };
  const evLabel = (ev) => EV_NAME[Object.keys(et2).find((k) => et2[k] === ev)] || ev;
  const on = (ev, fn) => {
    if (!ev) return;
    const timed = jankWrap(`事件：${evLabel(ev)}`, fn);
    c2.eventSource.on(ev, timed);
    cleanups.push(() => c2.eventSource.removeListener?.(ev, timed));
  };
  on(et2.PRESET_CHANGED, (e) => {
    if (e?.apiId && e.apiId !== "openai") return;
    try { onPresetSwitchReasoning(e?.name); } catch (err) { console.warn("[麦当劳] 切换推理格式失败", err); }
    // 正则保存只刷新原生面板，保留正在操作的来源选择和缝合位置。
    if (presetRegexRefreshName && e?.apiId === "openai" && e?.name === presetRegexRefreshName) return;
    try { notePresetUse(currentPresetName()); } catch {}
    dropClean();
    // 整页重画（含预设下拉框里的「使用中」标记）
    if (rootEl2 && !rootEl2.hidden) show(current);
  });
  on(et2.CHAT_CHANGED, () => {
    onChatChanged();
    // 2.12.0 换了聊天（可能换了角色）：世界书、正则页跟着正在聊天的角色
    if (rootEl2 && !rootEl2.hidden && (current === "books" || current === "rx" || current === "reply")) pages[current]?.onChat?.();
  });
  const worldChanged = name => {
    invalidateSchemeWorldEntries(typeof name === "string" && name ? name : undefined);
    requestAnimationFrame(() => {
      if (rootEl2 && !rootEl2.hidden && current === "schemes") pages.schemes?.render();
    });
  };
  on(et2.WORLDINFO_UPDATED, worldChanged);
  on(et2.WORLDINFO_SETTINGS_UPDATED, () => {
    worldChanged();
    if (rootEl2 && !rootEl2.hidden && current === "books") pages.books?.onWorldSettings?.();
  });
  bindCharBooks(on, et2);
  // 2.11.5 站点模型跟随当前模型；切换预设读入预设里的模型时暂停，切完再等 2 秒（方案套用的连接在这期间完成）
  on(et2.OAI_PRESET_CHANGED_BEFORE, () => holdModelSync(1e4));
  on(et2.OAI_PRESET_CHANGED_AFTER, () => {
    modelSyncHold = Date.now() + 2e3;
    // 2.11.7 酒馆读入预设里存的流式开关之后，按「预设 + 站点」记下的值改回；方案切换连接时在 applyConnection 末尾再套用一次
    setTimeout(() => { try { applyStreamRule(); } catch {} }, 0);
  });
  on(et2.CHATCOMPLETION_MODEL_CHANGED, () => { if (followLiveModel() && rootEl2 && !rootEl2.hidden && (current === "conn" || current === "schemes")) show(current); });
  bindReplyGuard(on, et2);
  bindVariableWatch(on, et2);
  bindSemanticReview(on, et2);
  bindAuxApi(on, et2);
  bindBalanceWatch(on, et2);
  bindModelHistory(on, et2);
  bindConnSync();
  bindSiteReader();
}
async function start() {
  const prev = globalThis.__mcdonalds;
  if (prev && prev.kind === "extension" && BUILD_KIND === "script") {
    console.info("[麦当劳] 已经装了扩展版，脚本版不再启动");
    return;
  }
  if (prev?.destroy) {
    try {
      prev.destroy();
    } catch {
    }
  }
  jankStart();
  await initHost();
  migrateApiRule();
  if (Object.keys(settings().mirrorFixed || {}).length) watchMirrorWrites();
  const checkpointAll = () => { tkFlushDisk(); for (const d of dirtyDrafts()) checkpoint(d); };
  window.addEventListener("pagehide", checkpointAll);
  const hiddenCheckpoint = () => { if (document.hidden) { checkpointAll(); flushPresetNotice(); } };
  document.addEventListener("visibilitychange", hiddenCheckpoint);
  cleanups.push(() => { checkpointAll(); flushPresetNotice(); window.removeEventListener("pagehide", checkpointAll); document.removeEventListener("visibilitychange", hiddenCheckpoint); for(const t of autoTimers.values()) clearTimeout(t); });
  window.addEventListener("popstate", onPopState);
  document.addEventListener("keydown", onRootKey);
  cleanups.push(() => { window.removeEventListener("popstate", onPopState); document.removeEventListener("keydown", onRootKey); });
  injectStyle();
  try { applyPullGuard(); } catch {}
  // 1.8.0 去掉了后台中断补救，清掉它留下的记录
  try { localStorage.removeItem("mcdonalds:generating"); } catch {}
  try { delete settings().rescue; } catch {}
  try { if (migrateLegacyKeys(settings().sites)) saveSettings(); } catch {}
  cleanups.push(() => document.getElementById("mcd-pull-guard")?.remove());
  addMenuEntry();
  addSettingsEntry();
  try { applyFloatBall(); } catch {}
  const replaceBall = () => { const b = document.getElementById("mcd-ball"); if (b) placeBall(b); };
  window.addEventListener("resize", replaceBall);
  cleanups.push(() => { window.removeEventListener("resize", replaceBall); document.getElementById("mcd-ball")?.remove(); });
  registerSlash();
  bindEvents();
  try { notePresetUse(currentPresetName(), { save: false }); } catch {}
  initReasoningFollow();
  let tries = 0;
  const timer = setInterval(() => {
    addMenuEntry();
    addSettingsEntry();
    if (++tries > 20 || document.getElementById("mcd-menu-entry") && document.getElementById("mcd-settings")) clearInterval(timer);
  }, 1e3);
  globalThis.__mcdonalds = {
    version: VERSION,
    kind: BUILD_KIND,
    open,
    jank: jankSummary,
    destroy() {
      clearInterval(timer);
      cleanups.splice(0).forEach((f) => {
        try {
          f();
        } catch {
        }
      });
      document.getElementById("mcd-root")?.remove();
      document.getElementById("mcd-style")?.remove();
      document.getElementById("mcd-menu-entry")?.remove();
      document.getElementById("mcd-settings")?.remove();
      rootEl2 = null;
    }
  };
  console.log(`[麦当劳] ${VERSION} 已加载`);
}
// 备份：每批修改开始前自动备份一次修改前的版本，每个预设保留最近 backupMax() 份（2.4.2 可关闭）
// 2.12.16 key 是预设名，或「世界书：书名」。一个窗口列出全部备份，每行直接「下载」「恢复」，不再点一份再弹第二个窗口选操作。
// onChange：恢复后回调（如清理页重新统计）
var WB_KEY = "世界书：";
async function backupsSheet(key, { onChange } = {}) {
  const wb = key.startsWith(WB_KEY) ? key.slice(WB_KEY.length) : null;
  let list = [];
  try {
    // 旧备份在保存之后才清理（2.11.21），清理前可能多出一份：只列最近的 backupMax() 份
    list = (await backupList(key)).slice(0, backupMax());
  } catch (e) {
    return toast("读取备份失败：" + e.message, "error");
  }
  const what = wb ? `世界书「${wb}」` : `「${key}」`;
  if (!list.length) return toast(backupOn() ? `${what}暂无备份` : "自动备份已关闭，可在「清理 → 本地备份」开启");
  const stamp = (t) => new Date(t).toISOString().slice(0, 16).replace(/[-:T]/g, "");
  let editingId = null;
  const body = el(`<div class="pa-bkmodal-v2">
      <p class="pa-hint pa-bkmodal-note">共 ${list.length} 份 · 仅存本浏览器 · 点名称可改名</p>
      <div class="pa-clist pa-bklist pa-bklist-v2"></div>
    </div>`);
  const listEl = body.querySelector(".pa-bklist");
  const paintBk = () => {
    listEl.innerHTML = list.map((b) => {
      const cleanStep = (r) => String(r || "").replace(/^修改前[（(]之后[：:]\s*/, "").replace(/[）)]$/, "").trim() || "自动备份";
      const stepLabel = cleanStep(b.reason);
      const title = b.customName || stepLabel;
      const timeStr = new Date(b.time).toLocaleString();
      const sub = b.customName && b.reason ? `${timeStr} · ${stepLabel}` : timeStr;
      const isEd = editingId === b.id;
      return `<div class="pa-crow pa-bkrow">
        <span class="pa-crow-main">
          <span class="pa-bk-headline">${isEd
            ? `<input class="pa-input pa-bk-in" data-bk-in="${b.id}" value="${esc(b.customName || "")}" placeholder="${esc(b.reason || "备份名称")}" maxlength="60" aria-label="备份名称" data-esc-local>`
            : `<button type="button" class="pa-bk-namebtn" data-bkx="rename" data-id="${b.id}" title="点击自定义命名"><b class="pa-bk-name">${esc(title)}</b><svg class="pa-bk-pen" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>`}</span>
          <small class="pa-bk-time">${esc(sub)}</small>
        </span>
        <span class="pa-crow-btns"><button class="pa-btn pa-btn-s pa-bk-dl" data-bkx="dl" data-id="${b.id}">下载</button><button class="pa-btn pa-btn-s pa-btn-primary" data-bkx="restore" data-id="${b.id}">恢复</button></span>
      </div>`;
    }).join("");
    if (editingId != null) {
      const inp = listEl.querySelector(`[data-bk-in="${editingId}"]`);
      if (inp) {
        inp.focus(); inp.select();
        let done = false;
        const commit = async () => {
          if (done) return;
          done = true;
          const val = inp.value.trim();
          const item = list.find((x) => x.id === editingId);
          editingId = null;
          if (item && val !== (item.customName || "")) {
            try {
              await backupRename(item.id, val);
              item.customName = val;
            } catch (err) {
              toast("改名没有保存：" + err.message, "error");
            }
          }
          paintBk();
          listEl.querySelector(`[data-bkx="rename"][data-id="${item?.id}"]`)?.focus({ preventScroll: true });
        };
        inp.addEventListener("blur", commit);
        inp.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); inp.blur(); }
          if (ev.key === "Escape") { ev.preventDefault(); done = true; const id = editingId; editingId = null; paintBk(); listEl.querySelector(`[data-bkx="rename"][data-id="${id}"]`)?.focus({ preventScroll: true }); }
        });
      }
    }
  };
  paintBk();
  let restoreId = null;
  await sheet({
    title: `${what}的备份`,
    place: "center",
    body,
    actions: [],
    onMount: (w) => body.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-bkx]");
      if (!btn) return;
      const id = Number(btn.dataset.id);
      if (btn.dataset.bkx === "rename") {
        editingId = id;
        return paintBk();
      }
      if (btn.dataset.bkx === "restore") {
        restoreId = id;
        return w._close(null);
      }
      try {
        const b = await backupGet(id);
        if (!b) throw new Error("这份备份已不在");
        const safeName = b.customName ? `-${b.customName.replace(/[\\/:*?"<>|]/g, "_")}` : "";
        downloadBlob(new Blob([JSON.stringify(b.data, null, 4)], { type: "application/json" }), `${wb ?? key}${safeName}-备份-${stamp(b.time)}.json`);
      } catch (err) {
        toast("下载失败：" + err.message, "error");
      }
    })
  });
  if (restoreId == null) return;
  let b;
  try {
    b = await backupGet(restoreId);
    if (!b) throw new Error("这份备份已不在");
  } catch (e) {
    return toast("读取备份失败：" + e.message, "error");
  }
  if (wb != null) {
    if (!await restoreWorldBackup(wb, b)) return;
  } else {
    try {
      const d = getDraft(key);
      mutate(d, "恢复备份", (x) => x.replaceWith(b.data));
    } catch (e) {
      return toast("恢复失败：" + e.message, "error");
    }
    toast("已恢复，可撤销", "success");
  }
  onChange?.();
}
// 恢复世界书：先把现在的版本也备份一份（书还在时），再整本写回；整本删掉了的书会加回世界书列表
async function restoreWorldBackup(name, b) {
  const wi = mods.wi;
  if (typeof wi?.saveWorldInfo !== "function") { toast("酒馆版本较旧，不能在这里恢复世界书", "error"); return false; }
  const exists = listWorldbooks().includes(name);
  if (exists) {
    if (!backupOn() && !await confirmBox("恢复世界书", `自动备份已关闭，「${name}」现在的内容会被备份里的版本覆盖，找不回来。`, "恢复", true)) return false;
    try {
      await backupPut(WB_KEY + name, structuredClone(await wi.loadWorldInfo(name)), "恢复备份前");
    } catch (e) {
      if (!await confirmBox("备份失败", `恢复前备份「${name}」现在的内容没有成功（${e.message}）。仍要恢复吗？`, "仍要恢复", true)) return false;
    }
  }
  try {
    await wi.saveWorldInfo(name, structuredClone(b.data), true);
    if (!exists) {
      if (typeof wi.updateWorldInfoList === "function") await wi.updateWorldInfoList();
      else if (Array.isArray(wi.world_names) && !wi.world_names.includes(name)) wi.world_names.push(name);
    }
  } catch (e) {
    toast("恢复失败：" + e.message, "error");
    return false;
  }
  pages.books?.refreshBook?.(name);
  toast(`已恢复世界书「${name}」`, "success");
  return true;
}
// 世界书页没打开哪本书时：先选一本有备份的书
async function worldBackupsPick() {
  let all = [];
  try { all = await backupAll(); } catch (e) { return toast("读取备份失败：" + e.message, "error"); }
  const by = new Map();
  for (const b of all) {
    if (!String(b.preset).startsWith(WB_KEY)) continue;
    const g = by.get(b.preset) || by.set(b.preset, { n: 0, t: 0 }).get(b.preset);
    g.n++;
    g.t = Math.max(g.t, b.time);
  }
  if (!by.size) return toast(backupOn() ? "还没有世界书的备份。修改世界书前会自动备份" : "自动备份已关闭，可在「清理 → 本地备份」开启");
  const max = backupMax();
  const items = [...by].sort((a, b) => b[1].t - a[1].t).map(([k, g]) => ({ label: k.slice(WB_KEY.length), sub: `${Math.min(g.n, max)} 份 · 最近 ${new Date(g.t).toLocaleString()}`, value: k }));
  const k = await pickBox("世界书备份", items);
  if (k) return backupsSheet(k);
}
// 1.4.1：扩展名称可修改，默认「麦当劳」。酒馆「扩展管理」列表里的名称来自 manifest.json，无法按用户修改
var DEFAULT_APP_NAME = "麦当劳";
function appName() {
  try {
    return settings().appName || DEFAULT_APP_NAME;
  } catch {
    return DEFAULT_APP_NAME;
  }
}
function nameRowHtml() {
  return `<span class="pa-set-k">名称</span>
          <span class="pa-set-v pa-appname">${esc(appName())}</span>
          <div class="menu_button menu_button_icon pa-set-mini" data-a="rename" tabindex="0" role="button" title="修改名称（留空恢复默认）">${PA_SET_ICO.edit}<span>修改</span></div>`;
}
function refreshAppName() {
  document.querySelectorAll(".pa-appname").forEach((x) => { x.textContent = appName(); });
  const ball = document.getElementById("mcd-ball");
  if (ball) { ball.title = appName(); ball.setAttribute("aria-label", `打开${appName()}`); }
}
