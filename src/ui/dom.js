var TRASH_KEY = "mcd_recent_deleted_v1";
var TRASH_DAYS = 7;
var TRASH_INLINE_MAX = 24 * 1024;
function holdDeleteSpec(mode) {
  const hard = mode === "hard";
  return {
    hard,
    ms: hard ? 1800 : 950,
    holdLabel: hard ? "不可恢复，继续按住…" : "继续按住删除…",
    tapHint: hard ? "此操作不可恢复，长按按钮删除" : "长按按钮即可删除"
  };
}
function trashPruneList(raw, now = Date.now(), days = TRASH_DAYS) {
  const ttl = days * 86400000;
  const list = Array.isArray(raw) ? raw : [];
  const kept = [], expired = [];
  for (const x of list) {
    if (!x || !x.id) continue;
    if ((now - Number(x.at || 0)) < ttl) kept.push(x);
    else expired.push(x);
  }
  return { kept, expired };
}
function emitTrashChanged() {
  try { window.dispatchEvent(new CustomEvent("pa-trash-changed")); } catch {}
}
function trashLoad() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRASH_KEY) || "[]");
    const { kept, expired } = trashPruneList(raw);
    if (expired.length && typeof trashBlobDel === "function") {
      for (const x of expired) if (x.inIdb) trashBlobDel(x.id);
    }
    if (kept.length !== (Array.isArray(raw) ? raw.length : 0)) localStorage.setItem(TRASH_KEY, JSON.stringify(kept));
    return kept;
  } catch { return []; }
}
function trashSave(list) {
  const capped = (Array.isArray(list) ? list : []).slice(0, 80);
  try {
    localStorage.setItem(TRASH_KEY, JSON.stringify(capped));
  } catch {
    // localStorage 满时剥离较旧条目的内联大块数据，优先保留索引与最新项
    const slim = capped.slice(0, 40).map((x, idx) => (idx > 6 && !x.inIdb && x.bytes > 8192 ? { ...x, data: null } : x));
    try { localStorage.setItem(TRASH_KEY, JSON.stringify(slim)); } catch {}
  }
  emitTrashChanged();
}
function trashAdd(kind, name, data, meta = "") {
  const list = trashLoad();
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let bytes = 0;
  try { bytes = new Blob([typeof data === "string" ? data : JSON.stringify(data ?? null)]).size; } catch {}
  const useIdb = bytes > TRASH_INLINE_MAX && typeof trashBlobPut === "function";
  const rec = {
    id,
    kind: String(kind || "other"),
    name: String(name || "未命名"),
    meta: String(meta || ""),
    bytes,
    at: Date.now(),
    inIdb: useIdb,
    data: useIdb ? null : data
  };
  if (useIdb) trashBlobPut(id, data).catch(() => {});
  list.unshift(rec);
  trashSave(list);
  return rec;
}
async function trashGetPayload(item) {
  if (!item) return null;
  if (item.data != null) return item.data;
  if (item.inIdb && typeof trashBlobGet === "function") return await trashBlobGet(item.id);
  return null;
}
function trashRemove(id) {
  const list = trashLoad();
  const hit = list.find((x) => x.id === id);
  if (hit?.inIdb && typeof trashBlobDel === "function") trashBlobDel(id);
  trashSave(list.filter((x) => x.id !== id));
}
function trashClear() {
  if (typeof trashBlobClear === "function") trashBlobClear();
  trashSave([]);
}
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c2) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c2]);
function toastHost() {
  if (!rootEl) return null;
  let host = rootEl.querySelector(":scope > .pa-toast-host");
  if (!host) {
    host = document.createElement("div");
    host.className = "pa-toast-host";
    host.setAttribute("aria-live", "polite");
    host.setAttribute("aria-atomic", "true");
    rootEl.append(host);
  }
  return host;
}
function toastIcon(type) {
  if (type === "success") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  if (type === "error") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  if (type === "warning") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5"/><circle cx="12" cy="16.5" r=".9" fill="currentColor" stroke="none"/></svg>';
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><circle cx="12" cy="8.2" r=".8" fill="currentColor" stroke="none"/></svg>';
}
function toast(msg, type = "info") {
  // 2.15.15 提示都是纯文字，显示时转义；不再删掉「<…>」，免得「<blend>」「<think>」这类标签名被吃掉
  const plain = String(msg ?? "").trim();
  const kind = ["success", "error", "warning", "info"].includes(type) ? type : "info";
  if (rootEl && !rootEl.hidden) {
    const host = toastHost();
    if (host) {
      const len = plain.length;
      const timeOut = kind === "error"
        ? Math.min(6500, Math.max(4600, 1800 + len * 95))
        : kind === "warning"
          ? Math.min(4600, Math.max(3000, 1400 + len * 80))
          : Math.min(3400, Math.max(2100, 1100 + len * 65));
      const dup = [...host.querySelectorAll(".pa-toast")].find((n) => n.dataset.msg === plain && n.dataset.kind === kind);
      const dismiss = (node) => {
        if (!node || node.dataset.closing) return;
        node.dataset.closing = "1";
        clearTimeout(node._paTimer);
        node.classList.add("is-leaving");
        setTimeout(() => node.remove(), 180);
      };
      if (dup) {
        clearTimeout(dup._paTimer);
        dup.classList.remove("is-leaving");
        delete dup.dataset.closing;
        dup._paTimer = setTimeout(() => dismiss(dup), timeOut);
        return;
      }
      const existing = [...host.querySelectorAll(".pa-toast:not([data-closing])")];
      while (existing.length >= 2) dismiss(existing.shift());
      const node = document.createElement("div");
      node.className = `pa-toast pa-toast-${kind}`;
      node.setAttribute("role", kind === "error" ? "alert" : "status");
      node.dataset.msg = plain;
      node.dataset.kind = kind;
      node.innerHTML = `<span class="pa-toast-ico" aria-hidden="true">${toastIcon(kind)}</span><span class="pa-toast-msg">${esc(plain)}</span>`;
      const close = () => dismiss(node);
      node.addEventListener("click", close);
      node.addEventListener("pointerup", close);
      host.append(node);
      node._paTimer = setTimeout(() => dismiss(node), timeOut);
      return;
    }
  }
  const t = globalThis.toastr;
  if (!t?.[kind]) return console.log("[麦当劳]", msg);
  // 2.8.0 点按即关闭，与酒馆其他提示一致
  // 2.11.17 停留时间按字数算（约每秒 8 字）：至少 3 秒、报错至少 6 秒，至多 8 秒
  const len = plain.length;
  const timeOut = Math.min(8e3, Math.max(kind === "error" ? 6e3 : 3e3, 1200 + len * 125));
  const $t = t[kind](msg, "", { timeOut, preventDuplicates: true, tapToDismiss: true, closeOnHover: false });
  tapToClose(t, $t);
}
// 2.8.8 酒馆的提示默认「悬停时暂停」：iOS 上第一下点按只算悬停，提示既不关闭、也不再倒计时。
// 本扩展的提示关掉悬停暂停（closeOnHover: false），并在手指抬起时直接关闭
function tapToClose(t, $t) {
  const node = $t?.[0];
  if (!node?.addEventListener) return;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    t.clear($t, { force: true });
  };
  node.addEventListener("click", close);
  node.addEventListener("pointerup", close);
}
var rootEl = null;
// 2.8.9 按住把手拖动排序。拖动中被拖的行只做位移、其余行让位，松手后才改顺序：
// 拖动中移动被按住的元素会让浏览器中断这次拖动（只挪一格就停，iOS 上直接取消）。
// 把手是按钮，聚焦后按 ↑ ↓ 也能移动。onDrop(from, to) 由调用方改数据并重画
function dragSort(container, { grip, row, onDrop }) {
  container.addEventListener("keydown", (e) => {
    const g = e.target.closest?.(grip);
    if (!g || !container.contains(g) || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    const rows = [...container.querySelectorAll(row)];
    const from = rows.indexOf(g.closest(row));
    const to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (from < 0 || to < 0 || to >= rows.length) return;
    e.preventDefault();
    onDrop(from, to, { keyboard: true });
  });
  container.addEventListener("pointerdown", (e) => {
    const g = e.target.closest?.(grip);
    if (!g || !container.contains(g) || e.button > 0) return;
    const me = g.closest(row);
    const rows = [...container.querySelectorAll(row)];
    const from = rows.indexOf(me);
    if (from < 0 || rows.length < 2) return;
    e.preventDefault();
    const rects = rows.map((r) => r.getBoundingClientRect());
    const gap = Math.max(0, rects[1].top - rects[0].bottom);
    const step = rects[from].height + gap;
    const mids = rects.map((r) => r.top + r.height / 2);
    const startY = e.clientY;
    let scroller = me.parentElement;
    while (scroller && scroller !== document.body && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const scroll0 = scroller?.scrollTop || 0;
    let to = from;
    me.classList.add("pa-dragging");
    try { g.setPointerCapture(e.pointerId); } catch {}
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      // 靠近滚动区上下边缘时跟着滚
      if (scroller && scroller !== document.body) {
        const sr = scroller.getBoundingClientRect();
        if (ev.clientY < sr.top + 40) scroller.scrollTop -= 10;
        else if (ev.clientY > sr.bottom - 40) scroller.scrollTop += 10;
      }
      const dy = ev.clientY - startY + ((scroller?.scrollTop || 0) - scroll0);
      const center = mids[from] + dy;
      to = mids.filter((m, i) => i !== from && m < center).length;
      me.style.transform = `translateY(${dy}px)`;
      rows.forEach((r, i) => {
        if (r === me) return;
        const shift = from < to && i > from && i <= to ? -step : from > to && i < from && i >= to ? step : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      me.classList.remove("pa-dragging");
      rows.forEach((r) => { r.style.transform = ""; });
      if (ev.type === "pointerup" && to !== from) onDrop(from, to, { keyboard: false });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  });
}
// 数组里把第 from 项移到第 to 项
function moveItem(list, from, to) {
  const [x] = list.splice(from, 1);
  list.splice(to, 0, x);
  return list;
}
// 2.8.8 只滚动 node 所在的那个滚动容器，让它居中（block = "start" 时靠上）。
// scrollIntoView 会连带滚动外层：模型很多时把整页（html）滚上去几百像素，面板和弹窗跟着上移，✕ 跑到屏幕外点不到
function scrollToView(node, block = "center", smooth = false) {
  if (!node?.isConnected) return;
  let box = node.parentElement;
  while (box && box !== document.body && box !== document.documentElement) {
    const oy = getComputedStyle(box).overflowY;
    if ((oy === "auto" || oy === "scroll") && box.scrollHeight > box.clientHeight + 1) break;
    box = box.parentElement;
  }
  if (!box || box === document.body || box === document.documentElement) return;
  const r = node.getBoundingClientRect(), br = box.getBoundingClientRect();
  const delta = block === "start" ? r.top - br.top : r.top - br.top - (box.clientHeight - r.height) / 2;
  if (Math.abs(delta) < 1) return;
  box.scrollTo({ top: box.scrollTop + delta, behavior: smooth ? "smooth" : "auto" });
}
// 等这一帧画出来再继续：先显示「正在…」，重活放到下一帧
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
// 2.5.0 最近点的按钮：菜单贴着它弹出，不再从屏幕底部升上来
var lastTap = null;
// 2.12.16 弹窗的关闭键、正在淡出的弹窗里点的不算：下一级菜单贴着它会悬在半空（旧弹窗 150ms 后才移除）
const noteTap = (e) => {
  const b = e.target?.closest?.("button, [role=button], [data-a], [data-act], [data-tool], [data-s]");
  if (!b || b.closest(".pa-sheet-x, .pa-out")) return;
  lastTap = { el: b, t: Date.now() };
};
function recentAnchor() {
  const a = lastTap?.el;
  return a && Date.now() - lastTap.t < 1500 && a.isConnected && a.offsetParent && !a.closest(".pa-out") ? a : null;
}
// 2.5.0 ⓘ 按钮（data-tipbtn）展开同一块里的说明（data-tipnote），整个面板共用，不用每处单独绑定
const onTipBtn = (e) => {
  const b = e.target?.closest?.("[data-tipbtn]");
  if (!b) return;
  e.preventDefault();
  let note = null;
  for (let p = b.parentElement; p && !note; p = p.parentElement) note = [...p.children].find((c) => c.hasAttribute("data-tipnote")) || null;
  if (!note) return;
  const open = accClosed(note);
  accHidden(note, open);
  b.setAttribute("aria-expanded", String(open));
  b.classList.toggle("on", open);
};
// 2.12.20 输入方式：按 Tab、方向键时给面板记 data-kbd，按下鼠标、手指时去掉；输入框的粗外圈只在键盘导航时出现
// 挂到 window/document 的手势随面板销毁，避免脚本重载后旧实例继续响应。
const panelEvents = new AbortController();
function panelListen(target, event, fn, capture = false) {
  target.addEventListener(event, fn, { capture, signal: panelEvents.signal });
}
const panelObservers = new Set();
function watchKbd() {
  panelListen(document, "keydown", (e) => { if (/^(Tab|Arrow|Home|End|PageUp|PageDown)/.test(e.key)) rootEl?.setAttribute("data-kbd", ""); }, true);
  panelListen(document, "pointerdown", () => rootEl?.removeAttribute("data-kbd"), true);
}
function setRoot(el2) {
  rootEl = el2;
  if (!el2) return;
  cleanups.push(() => {
    panelEvents.abort();
    for (const stop of panelObservers) stop();
    panelObservers.clear();
    rootEl = null;
  });
  watchKbd();
  el2.addEventListener("click", onInlineTip);
  el2?.addEventListener("click", noteTap, true);
  el2?.addEventListener("click", onTipBtn);
  if (el2) { watchSegs(el2); initDelMorph(el2); }
}
function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
// 2.5.12 酒馆的主题、其他扩展会改搜索框（方角白底、下面多一截底色），按类型改的、按类名改的都有。
// 输入框的外观直接写在元素上（行内 !important），样式表盖不过；玻璃主题用变量换边框和阴影。
// 外面那一层只清掉别人加的底色、边框、内外边距（类名也不再带 search）
var FIELD_STYLE = "-webkit-appearance:none!important;appearance:none!important;border-radius:8px!important;background-color:var(--pa-input-bg)!important;background-image:none!important;border:1px solid var(--pa-key-bc,var(--pa-line))!important;box-shadow:var(--pa-key-sh,none)!important;margin:0!important";
var BOX_STYLE = "background:transparent!important;background-image:none!important;border:0!important;box-shadow:none!important;padding:0!important;margin:0!important";
// 2.5.16 列表行（选预设、选模型）的底色同样写在元素上；选中等状态改 --pa-row-bg（见样式表）
var ROW_STYLE = "background-color:var(--pa-row-bg,var(--pa-card))!important;background-image:none!important";
// 2.5.17 列表外面几层（选预设、选模型）：别处的样式会给整块列表铺白底，把弹窗的画盖住；只清底色和阴影
var LIST_STYLE = "background:transparent!important;background-image:none!important;box-shadow:none!important";
// 2.5.15 复制文字。http 打开的酒馆（不是 https）里浏览器不给 navigator.clipboard，退回选中再复制；
// 传了输入框就选中框里的字，复制不了时选区还在，可以长按手动复制
// 2.12.27 触屏（pointer: coarse）上不自动把光标放进输入框：程序里的 .focus() 会直接拉起键盘，挡住半个面板。
// 只在鼠标、触控板这类精确指针下聚焦；触屏上只把框滚到看得见的地方，要打字时自己点一下。返回是否真的聚焦了
function canAutoFocus() {
  return typeof matchMedia !== "function" || !matchMedia("(pointer: coarse)").matches;
}
function softFocus(node, opt) {
  if (!node) return false;
  if (canAutoFocus()) { node.focus(opt); return true; }
  try { node.scrollIntoView({ block: "nearest" }); } catch {}
  return false;
}
async function copyText(text, input = null) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
  }
  const box = input || Object.assign(document.createElement("textarea"), { value: text });
  if (!input) {
    box.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;";
    box.readOnly = true; // 只读：选中复制时触屏不弹键盘
    (rootEl || document.body).append(box);
  }
  let ok = false;
  try {
    box.focus({ preventScroll: true });
    box.select();
    box.setSelectionRange(0, box.value.length);
    ok = document.execCommand("copy");
  } catch {}
  if (!input) box.remove();
  return ok;
}
function sheet(opt) {
  return new Promise((resolve) => {
    // place：省略时手机上从底部升起、电脑上居中（大窗口）；"center" 屏幕中间偏上的小卡片；"pop" 贴着 anchor 弹出的菜单
    const place = opt.place === "pop" && opt.anchor ? "pop" : opt.place === "center" ? "center" : (!opt.wide && !opt.cls?.includes("picker") ? "auto" : "");
    const fullM = place !== "pop" && (!!opt.wide || /\bpa-sheet-(tall|edit)\b/.test(opt.cls || ""));
    const wrap = el(`<div class="pa-sheet-mask${place ? ` pa-mask-${place}` : ""}${fullM ? " pa-mask-full-m" : ""}"><div class="pa-sheet ${opt.wide ? "pa-sheet-wide" : ""}${place ? ` pa-sheet-${place}` : ""}${fullM ? " pa-sheet-full-m" : ""}${opt.cls ? ` ${opt.cls}` : ""}" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(opt.title)}">
            ${place !== "pop" ? '<div class="pa-sheet-grab" role="button" tabindex="0" aria-label="上滑或点击展开全屏" aria-expanded="false" title="上滑或点击展开全屏"><i></i></div>' : ""}
            <div class="pa-sheet-head"><b>${esc(opt.title)}</b><button class="pa-icon-btn pa-sheet-x" aria-label="关闭"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
            <div class="pa-sheet-body"></div>
            <div class="pa-sheet-actions"></div></div></div>`);
    const body = wrap.querySelector(".pa-sheet-body");
    if (typeof opt.body === "string") body.innerHTML = opt.body;
    else if (opt.body) body.append(opt.body);
    const acts = wrap.querySelector(".pa-sheet-actions");
    // 选择框打开时的文字：关窗后它变了，就把新值滚进来（选中时文字可能在关窗前就已换好）
    const anchorText0 = place === "pop" ? opt.anchor?.textContent : null;
    const done = (v) => {
      if (wrap.classList.contains("pa-out")) return;
      // 2.12.19 贴边菜单先播 130ms 柔退（.is-closing），再卸载
      wrap.classList.add("pa-out", "is-closing");
      // 2.14.0 退场时长与 CSS 动效对齐：下拉 180ms、抽屉/中窗 210ms、菜单 150ms
      // 2.15.0 模型下拉（placeRare）自己播收起动画，并等模型框换成新名字后再卸载
      const rare = wrap._rareClose;
      const outMs = rare ? rare() : wrap.querySelector(".pa-pop-drop") ? 180 : wrap.querySelector(".pa-sheet-pop") ? 150 : 210;
      setTimeout(() => rare ? wrap._rareEnd(() => wrap.remove()) : wrap.remove(), outMs);
      if (place === "pop" && !rare) rollTrigger(opt.anchor, anchorText0);
      document.removeEventListener("keydown", onKey, true);
      wrap.dispatchEvent(new Event("pa-closed"));
      resolve(v);
    };
    // 2.12.16 选中列表项后直接关窗：不模拟点 ✕（会触发 guardDirty 询问、被记成最近点的按钮）
    wrap._close = done;
    for (const a of opt.actions || [{ label: "确定", kind: "primary", value: true }]) {
      const hmode = a.holdDelete ? (a.holdDelete === "hard" ? "hard" : "soft") : "";
      const b = el(`<button class="pa-btn ${a.kind ? "pa-btn-" + a.kind : ""}${hmode ? ` pa-hdel${hmode === "hard" ? " pa-hdel-hard" : ""}` : ""}"${hmode ? ` data-hdel="${hmode}"${a.holdLabel ? ` data-hdel-label="${esc(a.holdLabel)}"` : ""}` : ""}>${esc(a.label)}</button>`);
      b.addEventListener("click", async () => {
        if (a.validate) {
          const ok = await a.validate(wrap);
          if (!ok) return;
        }
        done(typeof a.value === "function" ? a.value(wrap) : a.value);
      });
      acts.append(b);
    }
    if (!(opt.actions || []).length) acts.remove();
    // 2.8.7 guardDirty：填过字的窗口，点窗口外、按 Esc、返回手势、点 ✕ 时先问一句，免得误触丢掉刚写的内容；「取消」按钮照常直接关
    // guardDirty 传函数时由调用方给出「填了什么」的摘要（如站点窗口里看过的密钥不算改动）
    const snap = () => typeof opt.guardDirty === "function" ? opt.guardDirty(wrap) : JSON.stringify([...wrap.querySelectorAll(".pa-sheet-body :is(input, textarea, select)")].map((x) => x.type === "checkbox" || x.type === "radio" ? x.checked : x.value));
    let snap0 = null, asking = false;
    const dismiss = async () => {
      if (asking) return;
      if (opt.guardDirty && snap0 !== null && snap() !== snap0) {
        asking = true;
        const saveBtn = acts.querySelector(".pa-btn-primary");
        if (saveBtn && !saveBtn.disabled) {
          const choice = await sheet({
            place: "center",
            title: "有未保存的修改",
            body: '<p class="pa-p">这个窗口里的修改尚未保存。</p>',
            actions: [
              { label: "继续编辑", value: "stay" },
              { label: "放弃", kind: "danger-soft", value: "drop" },
              { label: saveBtn.textContent.trim() || "保存", kind: "primary", value: "save" }
            ]
          });
          asking = false;
          if (choice === "save") { saveBtn.click(); return; }
          if (choice !== "drop") return;
        } else {
          const ok = await confirmBox("放弃未保存的修改", "这个窗口里的修改尚未保存。", "放弃修改", true, "继续编辑");
          asking = false;
          if (!ok) return;
        }
      }
      done(null);
    };
    wrap.querySelector(".pa-sheet-x").addEventListener("click", dismiss);
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) dismiss();
    });
    // 叠着好几个弹窗时，Esc 和 Tab 只给最上面那个
    const isTop = () => {
      const all = (rootEl || document.body).querySelectorAll(".pa-sheet-mask:not(.pa-out)");
      return all[all.length - 1] === wrap;
    };
    const onKey = (e) => {
      if (!isTop()) return;
      if (e.key === "Escape") {
        // 弹窗里就地编辑的输入框（如备份改名）自己处理 Esc：只取消编辑，不关弹窗
        if (e.target?.closest?.("[data-esc-local]")) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        dismiss();
        return;
      }
      // 2.11.26 菜单里上下键在选项之间移动，Home / End 到头尾
      if (place === "pop" && !e.target.closest?.('[role="tab"]') && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        const f = [...wrap.querySelectorAll(".pa-pick-item, .pa-npick-item, .pa-mpick-item, .pa-kname")].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        e.preventDefault();
        const i = f.indexOf(document.activeElement);
        const n = e.key === "Home" ? 0 : e.key === "End" ? f.length - 1 : e.key === "ArrowDown" ? (i + 1) % f.length : (i <= 0 ? f.length : i) - 1;
        f[n].focus();
        return;
      }
      if (e.key === "Tab") {
        // 焦点留在弹窗里
        const f = [...wrap.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]')].filter((x) => !x.disabled && x.getAttribute("tabindex") !== "-1" && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && (i <= 0)) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && (i === -1 || i === f.length - 1)) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    const back = document.activeElement;
    const restoreFocus = () => { try { if (back?.isConnected) back.focus({ preventScroll: true }); } catch {} };
    wrap.addEventListener("pa-closed", restoreFocus);
    // 2.8.8 打开弹窗不应滚动酒馆页面本身；滚动了（聚焦、外部脚本）就滚回去，免得面板和弹窗整体上移
    const docEl = document.scrollingElement || document.documentElement;
    const docY = docEl.scrollTop;
    (rootEl || document.body).append(wrap);
    if (place !== "pop") {
      const rootRect = (rootEl || document.documentElement).getBoundingClientRect();
      const vh = rootEl?.clientHeight || window.innerHeight || 700;
      let hdrBottom = 0;
      for (const sel of [".pa-top", ".pa-subtabs", ".pa-subnav", ".pa-suture-tabs", ".pa-head"]) {
        for (const el2 of (rootEl || document).querySelectorAll(sel)) {
          if (!el2.offsetParent || el2.closest(".pa-sheet-mask")) continue;
          const b = el2.getBoundingClientRect().bottom - rootRect.top;
          if (b > hdrBottom && b < vh * 0.24) hdrBottom = b;
        }
      }
      const topGap = Math.round(Math.max(vh * 0.125, Math.min(vh * 0.17, hdrBottom ? hdrBottom + 8 : vh * 0.14)));
      wrap.style.setProperty("--pa-sheet-top", `${topGap}px`);
    }
    if (place === "auto") {
      // 2.14.0 同步一次决定中窗还是大弹窗，避免首帧播放抽屉动效后在 rAF 突然跳成中窗
      const sh = wrap.querySelector(".pa-sheet");
      if (sh && wrap.isConnected) {
        const vh = rootEl?.clientHeight || window.innerHeight || 700;
        if (sh.offsetHeight < vh * 0.58) {
          wrap.classList.add("pa-mask-center");
          sh.classList.add("pa-sheet-center");
        } else {
          wrap.classList.add("pa-mask-full-m");
          sh.classList.add("pa-sheet-tall-float", "pa-sheet-full-m");
        }
      }
    }

    if (opt.sheetClass) wrap.querySelector(".pa-sheet")?.classList.add(...String(opt.sheetClass).split(/\s+/).filter(Boolean));
    if (place === "pop") placePop(wrap, opt.anchor, opt.popWidth);
    opt.onMount?.(wrap);
    // 2.15.0 内容多到要在框里滚的弹窗：桌面端下沿延伸到合适高度，移动端大窗直接铺满当前面板高度
    if (place !== "pop") {
      const sh = wrap.querySelector(".pa-sheet");
      const grab = wrap.querySelector(".pa-sheet-grab");
      const head = wrap.querySelector(".pa-sheet-head");
      const setExpanded = (on) => {
        if (!sh || !wrap.isConnected) return;
        const next = !!on;
        wrap.classList.toggle("pa-sheet-expanded", next);
        sh.classList.toggle("pa-sheet-expanded", next);
        if (grab) {
          grab.setAttribute("aria-expanded", String(next));
          grab.setAttribute("aria-label", next ? "下滑或点击恢复半屏" : "上滑或点击展开全屏");
          grab.title = next ? "下滑或点击恢复半屏" : "上滑或点击展开全屏";
        }
        const ta = sh.querySelector(".pa-edit-text");
        if (ta) requestAnimationFrame(() => ta.dispatchEvent(new Event("input")));
      };
      const isExpandable = () => !!sh && !wrap.classList.contains("pa-writing") && (sh.classList.contains("pa-sheet-full-m") || sh.classList.contains("pa-sheet-wide"));
      let justDragged = false, outsideGrab = false;
      if (grab) {
        grab.addEventListener("click", (e) => {
          // 手机浏览器可能把窗外的触点吸到附近的拖柄上，合成 click 时坐标也会变。
          const outside = outsideGrab && e.detail > 0;
          outsideGrab = false;
          if (justDragged || !isExpandable()) return;
          if (outside) return dismiss();
          setExpanded(!sh.classList.contains("pa-sheet-expanded"));
        });
        grab.addEventListener("keydown", (e) => {
          if ((e.key === "Enter" || e.key === " ") && isExpandable()) {
            e.preventDefault();
            setExpanded(!sh.classList.contains("pa-sheet-expanded"));
          }
        });
      }
      // 2.24.4 二次上滑抽屉手势：拖动顶条/标题栏实时跟手，上滑展开全屏，下滑回半屏或关闭
      const onHandleDown = (e) => {
        if (!isExpandable() || e.button > 0) return;
        if (e.target.closest?.("button, a, input, select")) return;
        const isMobile = (rootEl?.clientWidth || window.innerWidth || 800) < 760;
        if (!isMobile) return;
        const handle = e.currentTarget;
        outsideGrab = handle === grab && e.pointerType === "touch" && document.elementFromPoint(e.clientX, e.clientY) === wrap;
        if (outsideGrab) return;
        const expanded0 = sh.classList.contains("pa-sheet-expanded");
        // 编辑窗和软键盘都会改变上沿。沿用按下时的实际位置，拖动中不再量布局。
        const css = getComputedStyle(wrap);
        const minTop = parseFloat(css.getPropertyValue("--pa-sat")) || 0;
        const startTop = parseFloat(css.paddingTop) || 0;
        const baseTop = expanded0 ? Math.max(minTop, parseFloat(css.getPropertyValue("--pa-sheet-top")) || 0) : startTop;
        const y0 = e.clientY, t0 = performance.now(), pid = e.pointerId;
        let active = false, lastDy = 0, dragFrame = 0;
        const paintDrag = () => {
          dragFrame = 0;
          const nextTop = Math.round(startTop + lastDy);
          // 临时覆盖弹窗的固定内边距和入场动画，松手后交回样式表。
          wrap.style.setProperty("padding-top", Math.max(minTop, Math.min(baseTop, nextTop)) + "px", "important");
          if (nextTop > baseTop) sh.style.setProperty("transform", `translate3d(0, ${nextTop - baseTop}px, 0)`, "important");
          else sh.style.removeProperty("transform");
        };
        const move = (ev) => {
          if (ev.pointerId !== pid) return;
          const dy = ev.clientY - y0;
          if (!active && Math.abs(dy) < 6) return;
          if (!active) {
            active = true;
            wrap.classList.add("pa-sheet-dragging");
            sh.classList.add("pa-sheet-dragging");
            try { handle.setPointerCapture(pid); } catch {}
          }
          lastDy = dy;
          if (!dragFrame) dragFrame = requestAnimationFrame(paintDrag);
        };
        const end = (ev) => {
          if (ev.pointerId !== pid) return;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", end);
          if (!active) return;
          justDragged = true;
          setTimeout(() => { justDragged = false; }, 160);
          wrap.classList.remove("pa-sheet-dragging");
          sh.classList.remove("pa-sheet-dragging");
          cancelAnimationFrame(dragFrame);
          wrap.style.removeProperty("padding-top");
          sh.style.removeProperty("transform");
          if (ev.type === "pointercancel") return;
          const dt = Math.max(16, performance.now() - t0);
          const vy = lastDy / dt;
          if (!expanded0) {
            if (lastDy < -36 || vy < -0.35) setExpanded(true);
            else if (lastDy > 96 || (lastDy > 48 && vy > 0.45)) dismiss();
          } else {
            if (lastDy > 48 || vy > 0.35) setExpanded(false);
          }
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
      };
      grab?.addEventListener("pointerdown", onHandleDown);
      head?.addEventListener("pointerdown", onHandleDown);
      // 2.24.4 内容区直接二次上滑：在半屏状态向上滑动内容，自动丝滑拉升至全屏
      // 2.15.10 只在内容已经滚到底（或本来就不用滚）时才算二次上滑：内容还能往下滚时上滑、滚滚轮是在看下面的内容，不展开
      const canScrollOn = (t) => {
        for (let n = t instanceof Element ? t : t?.parentElement; n; n = n.parentElement) {
          if (n.scrollHeight > n.clientHeight + 2 && (n === body || /auto|scroll/.test(getComputedStyle(n).overflowY)) && n.scrollTop + n.clientHeight < n.scrollHeight - 2) return true;
          if (n === body) return false;
        }
        return false;
      };
      let bodySwipe = null;
      body.addEventListener("pointerdown", (e) => {
        bodySwipe = null;
        if (!isExpandable() || sh.classList.contains("pa-sheet-expanded")) return;
        if ((rootEl?.clientWidth || window.innerWidth || 800) >= 760) return;
        if (e.target.closest?.("input, textarea, select") || canScrollOn(e.target)) return;
        bodySwipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }, { passive: true });
      body.addEventListener("pointermove", (e) => {
        if (!bodySwipe || e.pointerId !== bodySwipe.id) return;
        const dx = e.clientX - bodySwipe.x, dy = e.clientY - bodySwipe.y;
        if (dy < -36 && Math.abs(dy) > Math.abs(dx) * 1.35) {
          bodySwipe = null;
          setExpanded(true);
        }
      }, { passive: true });
      const clrSwipe = () => { bodySwipe = null; };
      body.addEventListener("pointerup", clrSwipe, { passive: true });
      body.addEventListener("pointercancel", clrSwipe, { passive: true });
      // 滚到底以后停一下再往下滚才展开，免得一口气滚到底时惯性把弹窗拉成全屏
      let wheelAt = 0;
      body.addEventListener("wheel", (e) => {
        if (!isExpandable() || sh.classList.contains("pa-sheet-expanded") || (rootEl?.clientWidth || window.innerWidth || 800) >= 760) return;
        const now = performance.now();
        const idle = now - wheelAt > 300;
        wheelAt = now;
        if (e.deltaY > 18 && idle && !canScrollOn(e.target)) setExpanded(true);
      }, { passive: true });
      const grow = (late) => {
        const bd = sh?.querySelector(".pa-sheet-body");
        if (!sh || !bd || !wrap.isConnected || wrap.classList.contains("pa-mask-grow")) return;
        if (bd.scrollHeight <= bd.clientHeight + 4) return;
        const h0 = sh.offsetHeight;
        const isMobile = (rootEl?.clientWidth || window.innerWidth || 800) < 760;
        if (isMobile) {
          wrap.classList.add("pa-mask-full-m");
          sh.classList.add("pa-sheet-full-m");
          return;
        }
        wrap.style.setProperty("--pa-grow-top", Math.max(16, Math.round(sh.offsetTop)) + "px");
        wrap.classList.add("pa-mask-grow");
        sh.classList.add("pa-sheet-grow");
        // 已经画出来以后才发现要延伸：从原高度平滑长到底，不跳
        if (late && !reduceMotion() && sh.animate) sh.animate([{ height: h0 + "px" }, { height: sh.offsetHeight + "px" }], { duration: 260, easing: EASE_OUT });
      };
      grow(false);
      requestAnimationFrame(() => grow(true));
    }
    if (place === "pop") popHighlight(wrap.querySelector(".pa-sheet"));
    if (opt.guardDirty) snap0 = snap();
    const first = wrap.querySelector("input:not([type=checkbox]):not([type=radio]), textarea");
    // 2.12.27 focusInput 也不再在触屏上弹键盘（硬性要求）：只有精确指针才把光标放进第一个框
    if (first && !opt.noFocus && canAutoFocus() && (opt.focusInput || matchMedia("(pointer:fine)").matches)) first.focus();
    else wrap.querySelector(".pa-sheet")?.focus({ preventScroll: true });
    if (docEl.scrollTop !== docY) docEl.scrollTop = docY;
  });
}
// 2.5.0 原地改名：把这段文字换成输入框，回车或点别处保存，Esc 取消。返回新名字，没改返回 null
// 2.12.15 wrap：长名称折行、框随内容变高，手机上改长名称也看得到全文（单行框只露出一截）。回车仍是保存
function inlineEdit(target, value, { placeholder = "", selectAll = true, wrap = false } = {}) {
  return new Promise((resolve) => {
    const old = target.innerHTML;
    const input = wrap
      ? el(`<textarea class="pa-input pa-inline-input pa-inline-wrap" rows="1" placeholder="${esc(placeholder)}" maxlength="120" aria-label="新名称" autocomplete="off" spellcheck="false"></textarea>`)
      : el(`<input class="pa-input pa-inline-input" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="120" aria-label="新名称">`);
    if (wrap) {
      input.value = value;
      const fit = () => { input.style.height = "auto"; input.style.height = input.scrollHeight + 2 + "px"; };
      input.addEventListener("input", () => {
        if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/[\r\n]+/g, "");
        fit();
      });
      requestAnimationFrame(fit);
    }
    target.innerHTML = "";
    target.append(input);
    target.classList.add("pa-inline-editing");
    let finished = false;
    let offTap = null;
    const finish = (v) => {
      if (finished) return;
      finished = true;
      if (offTap) document.removeEventListener("pointerdown", offTap, true);
      target.classList.remove("pa-inline-editing");
      target.innerHTML = old;
      resolve(v && v !== value ? v : null);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !imeEnter(e)) { e.preventDefault(); finish(input.value.trim()); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
    });
    input.addEventListener("blur", () => finish(input.value.trim()));
    for (const t of ["click", "pointerdown"]) input.addEventListener(t, (e) => e.stopPropagation());
    setTimeout(() => {
      if (!softFocus(input)) {
        // 触屏没聚焦就不会有 blur：点到框外面时按「没改」收起
        offTap = (e) => { if (!target.contains(e.target) && document.activeElement !== input) finish(null); };
        document.addEventListener("pointerdown", offTap, true);
        return;
      }
      if (selectAll) input.select();
      else input.setSelectionRange(input.value.length, input.value.length);
    }, 40);
  });
}
// 贴着按钮放菜单：宽度按内容（样式里限定 184–300px）；按钮在左半边时左对齐、右半边时右对齐，不出边；
// 下面放得下就放下面，否则放上面。2.11.25 弹出动画从按钮那一角长出来
// 2.12.19 popWidth：与选框等宽的下拉（如副 API 功能卡的模型框），宽度跟着 anchor
// 2.12.30 选择框（预设名、来源类型、模型框）弹出的是下拉，不是菜单：
// 宽度不小于选择框、内容更宽时按内容（不超过内容区）；左边和选择框对齐；盖在选择框上展开，
// 从选择框的形状长出来（clip-path），关时缩回去。标题行和选择框说的是一回事，不显示
var DROP_TRIGGER = ".pa-namebtn, .pa-typebtn, .pa-model-btn, .pa-raux-card, .pa-select";
// 2.15.0 弹簧缓动（RareUI 用 motion 的 duration + bounce 弹簧）：阻尼比 = 1 − bounce，在整段时长内衰减到千分之一，
// 采样成 CSS linear()；不支持 linear() 的浏览器（iOS 16 及更早）退回接近的贝塞尔曲线
var springCache = {};
function springEase(bounce) {
  if (springCache[bounce]) return springCache[bounce];
  let out = "cubic-bezier(0.22, 1, 0.36, 1)";
  try {
    if (window.CSS?.supports?.("animation-timing-function", "linear(0, 1)")) {
      const z = 1 - bounce, w = 6.9 / z, wd = w * Math.sqrt(1 - z * z), pts = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push(i === 40 ? 1 : +(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t))).toFixed(4));
      }
      out = `linear(${pts.join(", ")})`;
    }
  } catch {}
  return springCache[bounce] = out;
}
// 2.15.0 模型下拉复刻 RareUI Model Picker：
// 面板摆在当前模型那一行正好压住模型框的位置（名字对名字），放不下时整体上移，可以盖到模型框上面；
// 打开时一个和模型框同形的窗口从框的位置张开成整个面板，底板（阴影、描边）同步从框的大小长到面板大小；
// 选中后被选的那一行带着名字回到模型框里，其余部分收拢消失；没选就收回当前模型那一行
var RARE_OPEN = 240, RARE_CLOSE = 180, RARE_ROW = ".pa-krow, .pa-mpick-item";
// 颜色字符串（rgb()/rgba()/color(srgb …)）叠在不透明底色 under（[r, g, b]）上，得到不透明的 [r, g, b]
function opaqueOn(css, under) {
  const m = String(css || "").match(/[\d.]+/g);
  if (!m || m.length < 3) return under;
  const srgb = /^color\(srgb/.test(css);
  const n = m.map(Number);
  const c = srgb ? n.slice(0, 3).map((v) => v * 255) : n.slice(0, 3);
  const al = /transparent/.test(css) ? 0 : n.length > 3 ? n[3] : 1;
  return c.map((v, i) => Math.round(v * al + under[i] * (1 - al)));
}
const rgbStr = (c) => `rgb(${c.join(", ")})`;
function placeRare(wrap, box, anchor) {
  wrap.classList.add("pa-mask-drop", "pa-mask-rare");
  box.classList.add("pa-pop-drop", "pa-pop-plain");
  // 面板的底色、描边、阴影都交给底板（box 自己透明），底板在模型框的样子和面板的样子之间过渡
  const bcs = getComputedStyle(box);
  const panel = { bg: bcs.backgroundColor, bd: bcs.borderTopColor, sh: bcs.boxShadow && bcs.boxShadow !== "none" ? bcs.boxShadow : "" };
  box.classList.add("pa-pop-rare");
  anchor.classList.add("pa-drop-active", "pa-rare-src");
  if (anchor.hasAttribute("aria-expanded")) anchor.setAttribute("aria-expanded", "true");
  const acs = getComputedStyle(anchor);
  box.style.setProperty("--pa-rare-fs", acs.fontSize);
  box.style.setProperty("--pa-rare-fw", acs.fontWeight);
  const host = (rootEl || document.body).getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const PR = 16, edge = 8;
  // 面板上沿最高到页头、子页签下面（minTop），下沿不压底部导航（maxBottom）
  const mainEl = rootEl?.querySelector(".pa-main");
  const mainTop = mainEl ? Math.round(mainEl.getBoundingClientRect().top - host.top) : edge;
  const minTop = Math.max(edge, mainTop + 6);
  const tabsEl = rootEl?.querySelector(".pa-tabs");
  const tabsRect = tabsEl?.getBoundingClientRect();
  const bottomNavTop = tabsRect && tabsRect.top > host.top + host.height * 0.5 ? Math.round(tabsRect.top - host.top) : host.height;
  const maxBottom = Math.max(minTop + 260, bottomNavTop - edge - 6);
  const availSpan = Math.max(240, maxBottom - minTop);
  box.style.left = box.style.top = "0px";
  box.style.bottom = "auto";
  box.style.minWidth = "0";
  box.style.maxWidth = "none";
  box.style.width = "max-content";
  const natural = a.width >= 440 ? 440 : box.offsetWidth;
  const w = Math.round(Math.min(Math.max(a.width, Math.min(natural, 440), 312), host.width - edge * 2));
  box.style.width = box.style.maxWidth = w + "px";
  const capH = Math.min(availSpan, Math.max(360, Math.min(540, Math.round(host.height * 0.66))));
  box.style.maxHeight = capH + "px";
  const list = box.querySelector(".pa-mpick-list");
  const cur = box.querySelector(".pa-krow.on, .pa-mpick-item.on");
  const shown = (row) => {
    if (!row?.isConnected) return false;
    const r = row.getBoundingClientRect(), lr = list?.getBoundingClientRect();
    return r.height > 0 && (!lr || r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1);
  };
  if (cur && list && list.scrollHeight > list.clientHeight) {
    const lr = list.getBoundingClientRect(), cr = cur.getBoundingClientRect();
    list.scrollTop = Math.max(0, list.scrollTop + cr.top - lr.top - Math.round((list.clientHeight - cr.height) / 3));
  }
  let h = box.offsetHeight;
  const left = Math.round(Math.min(Math.max(a.left - host.left, edge), host.width - edge - w));
  // 2.15.10 面板贴着模型框张开：当前模型那一行压在模型框上（没有当前模型时，面板上沿对齐模型框上沿），
  // 放不下时整体上下挪，仍不越过页头和底部导航。原先固定摆在内容区中上部，模型框在弹窗下半截时面板离它很远，
  // 盖住上面的选项，而模型框本身在面板打开时是隐藏的，看上去就是一个空框
  const b0 = box.getBoundingClientRect();
  const rowMid = cur && shown(cur) ? cur.getBoundingClientRect().top - b0.top + cur.offsetHeight / 2 : null;
  const aMid = a.top - host.top + a.height / 2;
  const want = rowMid != null ? aMid - rowMid : a.top - host.top;
  const top = Math.round(Math.max(minTop, Math.min(want, maxBottom - Math.min(h, capH))));
  const availH = Math.max(220, Math.min(maxBottom - top, capH));
  box.style.left = left + "px";
  box.style.top = top + "px";
  box.style.maxHeight = availH + "px";
  // 被页头或底部挡住、当前行没落在模型框上：列表还能滚就滚一点补上
  if (rowMid != null && list && list.scrollHeight > list.clientHeight) {
    const miss = Math.round(cur.getBoundingClientRect().top + cur.offsetHeight / 2 - host.top - aMid);
    if (Math.abs(miss) > 2) list.scrollTop += miss;
  }
  h = box.offsetHeight;
  // 底板：阴影和描边在它身上，不被面板的 clip-path 裁掉
  const surf = el('<i class="pa-rare-surface" aria-hidden="true"></i>');
  wrap.insertBefore(surf, box);
  // 与常规贴边弹窗/卡片完全对齐：直接以 .pa-rare-surface（同 .pa-sheet-pop 配色）作为实色不透明底，不再叠出偏粉偏暗色差
  const dark = !!rootEl?.classList.contains("pa-dark");
  const scs = getComputedStyle(surf);
  const base = opaqueOn(scs.backgroundColor, dark ? [28, 30, 36] : [255, 255, 255]);
  panel.bg = rgbStr(base);
  panel.bd = scs.borderTopColor || panel.bd;
  panel.sh = scs.boxShadow && scs.boxShadow !== "none" ? scs.boxShadow : panel.sh;
  Object.assign(surf.style, { left: left + "px", top: top + "px", width: w + "px", height: h + "px", borderRadius: PR + "px", backgroundColor: panel.bg, borderColor: panel.bd });
  if (panel.sh) surf.style.boxShadow = panel.sh;
  const collapsed = (rect, x, y, width, height) =>
    `translate3d(${rect.left - x}px, ${rect.top - y}px, 0) scale(${rect.width / Math.max(1, width)}, ${rect.height / Math.max(1, height)})`;
  const layers = [surf, box];
  for (const node of layers) node.style.transformOrigin = "0 0";
  if (!reduceMotion() && box.animate) {
    const from = collapsed(a, left + host.left, top + host.top, w, h);
    // 底板从锚点展开。文字只平移淡入，避免字形压扁和行高、触控范围随动画变化。
    surf.animate([{ transform: from, opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: RARE_OPEN, easing: springEase(0.08) });
    const dy = Math.max(-12, Math.min(12, a.top - host.top - top));
    box.animate([{ transform: `translate3d(0, ${dy}px, 0)`, opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: RARE_OPEN - 60, delay: 60, fill: "backwards", easing: "ease-out" });
  }
  // 搜索、换显示方式、多选让面板变高变矮：底板跟着
  let hNow = h, wNow = w;
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    if (wrap.classList.contains("pa-out")) return;
    const nh = box.offsetHeight, nw = box.offsetWidth;
    if (nh === hNow && nw === wNow) return;
    hNow = nh;
    wNow = nw;
    surf.style.width = nw + "px";
    surf.style.height = nh + "px";
  }) : null;
  const stopSize = () => { ro?.disconnect(); panelObservers.delete(stopSize); };
  panelObservers.add(stopSize);
  ro?.observe(box);
  box.addEventListener("click", (e) => {
    const r = e.target.closest?.("[data-m]");
    if (r) wrap._rareTo = r.closest(RARE_ROW) || r;
  }, true);
  const text0 = anchor.textContent;
  wrap._rareClose = () => {
    stopSize();
    if (reduceMotion() || !box.animate) return 0;
    const target = anchor.isConnected ? anchor.getBoundingClientRect() : a;
    const hostRect = wrap.getBoundingClientRect();
    const end = collapsed(target, hostRect.left + box.offsetLeft, hostRect.top + box.offsetTop, box.offsetWidth, box.offsetHeight);
    for (const node of layers) {
      node.animate([{ offset: 1, transform: end, opacity: 0 }], {
        duration: RARE_CLOSE, easing: springEase(0.04), fill: "forwards"
      });
    }
    return RARE_CLOSE;
  };
  // 选了新模型：收回的那一行停在模型框上，等模型框换成新名字（或整张卡重画）再拿掉，中间不露出旧名字
  wrap._rareEnd = (remove) => {
    const t0 = Date.now();
    const tick = () => {
      if (wrap._rareTo && anchor.isConnected && anchor.textContent === text0 && Date.now() - t0 < 700) return requestAnimationFrame(tick);
      anchor.classList.remove("pa-rare-src", "pa-drop-active");
      if (anchor.hasAttribute("aria-expanded")) anchor.setAttribute("aria-expanded", "false");
      const r = wrap.querySelector(".pa-rare-surface")?.getBoundingClientRect();
      remove();
      // 框重新出现时，右端的双箭头淡入（RareUI：0 → 45%，250ms）
      const now = anchor.isConnected ? anchor : r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".pa-model-btn");
      if (!reduceMotion()) now?.querySelector(".pa-updown")?.animate?.([{ opacity: 0 }, { opacity: 0.45 }], { duration: 250, easing: "ease-out" });
    };
    tick();
  };
}
function placeDropdown(wrap, box, anchor) {
  if (box.classList.contains("pa-pop-model") && anchor.matches?.(".pa-model-btn")) return placeRare(wrap, box, anchor);
  wrap.classList.add("pa-mask-drop");
  box.classList.add("pa-pop-drop", "pa-pop-plain");
  anchor.classList.add("pa-drop-active");
  wrap.addEventListener("pa-closed", () => {
    anchor.classList.remove("pa-drop-active");
  }, { once: true });
  const host = (rootEl || document.body).getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const edge = 10, gap = 6;
  box.style.minWidth = "0";
  box.style.maxWidth = "none";
  box.style.width = "max-content";
  const natural = box.offsetWidth;
  const w = Math.min(Math.max(a.width, natural, 196), host.width - edge * 2);
  const left = Math.min(Math.max(a.left - host.left, edge), host.width - edge - w);
  box.style.width = box.style.maxWidth = Math.round(w) + "px";
  box.style.left = Math.round(left) + "px";
  const roomDown = host.bottom - a.bottom - gap - edge;
  const roomUp = a.top - host.top - gap - edge;
  const down = box.offsetHeight <= roomDown || roomDown >= roomUp;
  const ox = Math.min(Math.max(Math.round((a.left + a.right) / 2 - host.left - left), 16), Math.max(16, Math.round(w) - 16));
  if (down) {
    box.style.top = Math.round(a.bottom - host.top + gap) + "px";
    box.style.maxHeight = Math.max(140, Math.round(roomDown)) + "px";
    box.style.transformOrigin = `${ox}px top`;
    box.style.setProperty("--pa-pop-dy", "-6px");
  } else {
    box.style.bottom = Math.round(host.bottom - a.top + gap) + "px";
    box.style.maxHeight = Math.max(140, Math.round(roomUp)) + "px";
    box.style.transformOrigin = `${ox}px bottom`;
    box.style.setProperty("--pa-pop-dy", "6px");
  }
  const listEl = box.querySelector(".pa-npick-list, .pa-mpick-list");
  const selRow = box.querySelector(".pa-npick-item.on, .pa-mpick-item.on, [aria-selected='true']");
  if (selRow && listEl && listEl.scrollHeight > listEl.clientHeight) {
    listEl.scrollTop = Math.max(0, selRow.offsetTop - listEl.clientHeight / 2 + selRow.offsetHeight / 2);
  }
}
// 2.12.30 下拉、菜单里的选项：一块底色跟着手指 / 鼠标 / 键盘焦点在选项间滑动，离开后回到当前选中的那项
var POP_ITEMS = ".pa-pick-item, .pa-npick-item, .pa-mpick-item";
function popHighlight(box) {
  if (!box.querySelector(POP_ITEMS)) return;
  box.classList.add("pa-pop-hlon");
  const selected = () => [...box.querySelectorAll(POP_ITEMS)].find((x) => x.classList.contains("on") || x.getAttribute("aria-selected") === "true" || x.getAttribute("aria-current") === "true");
  const moveTo = (item, instant = false) => {
    const list = item?.parentElement;
    box.querySelectorAll(".pa-pop-hl").forEach((h) => { if (h.parentElement !== list) h.style.opacity = "0"; });
    if (!item || !list) return;
    let hl = list.querySelector(":scope > .pa-pop-hl");
    if (!hl) {
      if (getComputedStyle(list).position === "static") list.style.position = "relative";
      hl = el('<i class="pa-pop-hl" aria-hidden="true"></i>');
      list.prepend(hl);
      instant = true;
    }
    if (instant) hl.style.transition = "none";
    hl.style.transform = `translate(${item.offsetLeft}px, ${item.offsetTop}px)`;
    hl.style.width = item.offsetWidth + "px";
    hl.style.height = item.offsetHeight + "px";
    hl.style.opacity = "1";
    if (instant) { void hl.offsetWidth; hl.style.transition = ""; }
  };
  requestAnimationFrame(() => moveTo(selected(), true));
  const follow = (e) => { const it = e.target.closest?.(POP_ITEMS); if (it && box.contains(it)) moveTo(it); };
  box.addEventListener("pointerover", follow);
  box.addEventListener("pointerdown", follow);
  box.addEventListener("focusin", follow);
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") moveTo(selected()); });
}
// 2.12.30 选完以后，选择框里的字换成新值时从下方滚进来（带一点模糊），像模型选择器那样
function rollTrigger(anchor, before) {
  if (!anchor?.matches?.(DROP_TRIGGER) || before == null) return;
  const r = anchor.getBoundingClientRect();
  const t0 = Date.now();
  const tick = () => {
    const t = anchor.isConnected ? anchor : document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(DROP_TRIGGER);
    if (t && t.textContent !== before) return replay(t.querySelector("span") || t, "pa-valroll", 520);
    if (Date.now() - t0 < 1500) setTimeout(tick, 60);
  };
  setTimeout(tick, 200); // 等下拉缩回选择框后再滚，免得被盖住
}
function placePop(wrap, anchor, popWidth = false) {
  const box = wrap.querySelector(".pa-sheet");
  if (anchor.matches?.(DROP_TRIGGER)) return placeDropdown(wrap, box, anchor);
  if (popWidth) { box.classList.add("pa-pop-match"); box.style.width = Math.max(220, anchor.getBoundingClientRect().width) + "px"; }
  // 2.11.26 标题和点的那一行、那个按钮说的一样（如「推荐缝合位置」「新建」）就不显示；说的是哪一组、哪个方案时留着
  const title = (box.querySelector(".pa-sheet-head b")?.textContent || "").trim();
  const near = anchor.closest(".pa-aux-row, .pa-aux-ch, .pa-row, .pa-srow, .pa-site, .pa-sgroup > header") || anchor;
  if (!title || `${near.textContent} ${anchor.getAttribute("aria-label") || ""} ${anchor.title || ""}`.includes(title)) box.classList.add("pa-pop-plain");
  const host = (rootEl || document.body).getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const gap = 6, edge = 8;
  let w = Math.min(box.offsetWidth, host.width - edge * 2);
  const anchorMid = (a.left + a.right) / 2 - host.left;
  let left = Math.min(Math.max(anchorMid - w / 2, edge), host.width - w - edge);
  if (host.width < 600 && !popWidth && w >= host.width * .8) {
    w = host.width - edge * 2;
    box.style.width = box.style.maxWidth = w + "px";
    left = edge;
  }
  box.style.left = left + "px";
  const below = host.bottom - a.bottom - gap - edge;
  const above = a.top - host.top - gap - edge;
  const h = box.offsetHeight;
  const down = h <= below || below >= above;
  if (down) {
    box.style.top = a.bottom - host.top + gap + "px";
    box.style.maxHeight = below + "px";
  } else {
    box.style.bottom = host.bottom - a.top + gap + "px";
    box.style.maxHeight = above + "px";
  }
  // 从按钮所在的位置长出来
  const ox = Math.min(Math.max((a.left + a.right) / 2 - host.left - left, 12), w - 12);
  box.style.transformOrigin = `${Math.round(ox)}px ${down ? "top" : "bottom"}`;
  box.style.setProperty("--pa-pop-dy", down ? "-6px" : "6px");
}
async function confirmBox(title, text, okLabel = "确定", danger = false, cancelLabel = "取消") {
  const r = await sheet({ title, place: "center", body: `<p class="pa-p">${esc(text)}</p>`, actions: [{ label: cancelLabel, value: false }, { label: okLabel, kind: danger ? "danger" : "primary", value: true }] });
  return !!r;
}
// 2.6.1 删除前提醒备份，不强制：「下载备份」交给浏览器下载，弹窗不关、写明下载了什么；「删除」不管下没下载都删。
// download() 负责下载并返回写在弹窗里的说明（HTML，已转义）。返回 true 才删
async function confirmDeleteOfferBackup(title, html, download) {
  let note = "";
  for (;;) {
    const v = await sheet({
      title,
      place: "center",
      body: `${html}${note ? `<p class="pa-hint pa-dl-note">${note}</p>` : ""}`,
      actions: [{ label: "取消", value: null }, { label: note ? "重新下载" : "下载备份", value: "dl" }, { label: "删除", kind: "danger", value: "del" }]
    });
    if (v === "del") return true;
    if (v !== "dl") return false;
    note = await download();
  }
}
// 2.12.15 宽屏左右两栏中间的拖动条：拖动或用方向键调右栏宽度（占 host 宽度的百分比），按 key 记在设置里。
// host 的样式用 --pa-pane 定右栏宽度
function paneSplit(host, splitter, key, def = 44) {
  const clamp = (v) => Math.min(72, Math.max(28, Number(v) || def));
  const apply = (v) => { const r = clamp(v); host.style.setProperty("--pa-pane", r + "%"); splitter.setAttribute("aria-valuenow", String(Math.round(100 - r))); return r; };
  const saved = () => settings().paneSplit?.[key] ?? def;
  const save = (v) => { (settings().paneSplit ||= {})[key] = Math.round(v); saveSettings(); };
  splitter.setAttribute("aria-orientation", "vertical");
  splitter.setAttribute("aria-valuemin", "28");
  splitter.setAttribute("aria-valuemax", "72");
  apply(saved());
  splitter.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("pa-dragging");
    const rect = host.getBoundingClientRect();
    let last = null;
    const move = (ev) => { last = apply((rect.right - ev.clientX) / rect.width * 100); };
    const up = () => {
      splitter.classList.remove("pa-dragging");
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      splitter.removeEventListener("pointercancel", up);
      if (last != null) save(last);
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
    splitter.addEventListener("pointercancel", up);
  });
  splitter.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: 4, ArrowRight: -4 }[e.key];
    if (!k) return;
    e.preventDefault();
    save(apply(saved() + k));
  });
  splitter.addEventListener("dblclick", () => save(apply(def)));
}
const splitterHtml = (label) => `<div class="pa-splitter pa-vsplit" role="separator" tabindex="0" aria-label="${esc(label)}" title="拖动调整两栏宽度，双击恢复"><span></span></div>`;
async function promptBox(title, value = "", placeholder = "", { allowEmpty = false } = {}) {
  return sheet({
    title,
    place: "center",
    body: `<input class="pa-input" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="120" aria-label="${esc(title)}" autocomplete="off">`,
    actions: [{ label: "取消", value: null }, { label: "确定", kind: "primary", value: (w) => w.querySelector("input").value.trim() || (allowEmpty ? "" : null) }],
    onMount: (w) => {
      const i = w.querySelector("input");
      i.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !imeEnter(e)) w.querySelector(".pa-btn-primary").click();
      });
      setTimeout(() => { if (softFocus(i)) i.select(); }, 60);
    }
  });
}
// 2.5.0 选项不多的菜单贴着刚点的按钮弹出（点外面关掉）；选项多或带说明时放在屏幕中间
// 菜单选项开头的「＋」「↑」「↓」字符 → 画的图标（和其他线条图标一致）。返回 { text, icon }
function menuIcon(label) {
  const t = String(label ?? "");
  const m = /^\s*([＋+↑↓])\s+/.exec(t);
  if (!m) return { text: t, icon: "" };
  const key = { "＋": "plus", "+": "plus", "↑": "arrowUp", "↓": "arrowDown" }[m[1]];
  return { text: t.slice(m[0].length), icon: `<span class="pa-mi" aria-hidden="true">${ICON[key]}</span>` };
}
async function pickBox(title, items, { hint = "", anchor = recentAnchor(), cls = "" } = {}) {
  const body = el(`<div>${hint ? `<p class="pa-hint">${esc(hint)}</p>` : ""}<div class="pa-pick"></div></div>`);
  const list = body.querySelector(".pa-pick");
  let resolveFn;
  const pop = !!anchor && !hint && items.length <= 9;
  // 先填好选项再弹出，贴按钮时才量得准高度
  // item.pair：一行放两个短按钮（如 ↑ 上移、↓ 下移），值写成 "序号.0" / "序号.1"；item.danger：删除类，标危险色、前面隔一条线
  // 2.11.26 开头的「＋」「↑」「↓」换成画的图标：成对的放在文字前，单独一行的放在右边
  list.innerHTML = items.map((it, i) => {
    if (it.pair) return `<div class="pa-pick-pair">${it.pair.map((p, j) => { const L = menuIcon(p.label); return `<button class="pa-pick-item" data-v="${i}.${j}">${L.icon}<span class="pa-pick-label">${esc(L.text)}</span></button>`; }).join("")}</div>`;
    const L = menuIcon(it.label);
    const hmode = it.holdDelete ? (it.holdDelete === "hard" ? "hard" : "soft") : "";
    return `<button class="pa-pick-item${it.danger ? " pa-pick-danger" : ""}${L.icon ? " pa-has-mi" : ""}${hmode ? ` pa-hdel${hmode === "hard" ? " pa-hdel-hard" : ""}` : ""}" data-v="${i}"${hmode ? ` data-hdel="${hmode}"${it.holdLabel ? ` data-hdel-label="${esc(it.holdLabel)}"` : ""}` : ""}><span class="pa-pick-label">${esc(L.text)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}${L.icon}</button>`;
  }).join("") || '<p class="pa-hint">无可选项</p>';
  const p = sheet({ title, body, place: pop ? "pop" : "center", anchor, sheetClass: cls, actions: pop ? [] : [{ label: "取消", value: null }], onMount: (w) => {
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b) return;
      const [i, j] = b.dataset.v.split(".");
      resolveFn(j === undefined ? items[Number(i)].value : items[Number(i)].pair[Number(j)].value);
      w._close(null);
    });
  } });
  let picked = null;
  resolveFn = (v) => {
    picked = v;
  };
  await p;
  return picked;
}
// 2.12.1 滚动引导条：滚动时右边出现一条细滑块，停下后淡出；内容放得下时不出现。2.12.3 更细、用主题色，停下 0.6 秒淡出
// 酒馆主题常把滚动条藏起来，长窗口里看不出还能往下滑、滑到了哪里。host 是定位容器（position 非 static），滑块不挡点击
function scrollHint(box, host = box?.parentElement) {
  if (!box || !host) return () => {};
  const bar = document.createElement("i");
  bar.className = "pa-scrollhint";
  bar.setAttribute("aria-hidden", "true");
  host.append(bar);
  let timer = 0, raf = 0;
  const paint = (hold = 600) => {
    raf = 0;
    const H = box.clientHeight, S = box.scrollHeight;
    if (!box.isConnected || S <= H + 2) { bar.classList.remove("on"); return; }
    const h = Math.max(28, H * H / S);
    const y = box.offsetTop + (H - h) * (box.scrollTop / (S - H));
    bar.style.height = `${Math.round(h)}px`;
    bar.style.transform = `translateY(${Math.round(y)}px)`;
    bar.classList.add("on");
    clearTimeout(timer);
    timer = setTimeout(() => bar.classList.remove("on"), hold);
  };
  box.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => paint()); }, { passive: true });
  return (hold = 900) => requestAnimationFrame(() => paint(hold));
}
// textarea 没有公开光标坐标。按相同的行宽和字体量到当前段落，保留自动折行与空行。
// 文末直接使用原生滚动高度，不排版副本。不复制输入框本身，不改变焦点或选区。
function entryCaretTop(ta, css, row) {
  const end = ta.selectionEnd;
  if (end === ta.textLength) {
    return Math.max(0, ta.scrollHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - row);
  }
  const probe = document.createElement("div");
  const zoom = parseFloat(css.zoom) || 1;
  probe.style.cssText = "all:initial;position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;contain:strict;overflow:hidden;height:0;";
  for (const key of ["fontFamily", "fontSize", "fontStyle", "fontWeight", "fontStretch", "lineHeight", "letterSpacing", "wordSpacing", "whiteSpace", "overflowWrap", "wordBreak", "tabSize", "textIndent", "direction"]) {
    probe.style[key] = css[key];
  }
  probe.style.zoom = zoom;
  probe.style.width = (ta.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) + "px";
  const value = ta.value, next = value.indexOf("\n", end);
  probe.textContent = value.slice(0, next < 0 ? value.length : next) + "\u200b";
  const range = document.createRange();
  range.setStart(probe.firstChild, end);
  range.collapse(true);
  document.body.append(probe);
  try {
    const rect = range.getBoundingClientRect();
    if (!rect.height) return null;
    const y = (rect.top + rect.height / 2 - probe.getBoundingClientRect().top) / zoom;
    return Math.floor(y / row) * row;
  } finally {
    probe.remove();
  }
}

// 键盘缩小编辑窗后，按需滚动表单。记住手指落在长文中的位置，用户自己滚动后不再纠正。
function keepEntryTextVisible(wrap) {
  const ta = wrap.querySelector(".pa-edit-text");
  if (!ta || !window.matchMedia?.("(pointer: coarse)").matches) return;
  wrap.classList.add("pa-entry-mask");
  // 始终保留同一个输入框，避免重建时打断选词或丢失选区。
  const done = el(`<button type="button" class="pa-writing-done" aria-label="结束输入，返回编辑条目" title="结束输入">${ICON.check}</button>`);
  ta.closest(".pa-sheet-body").before(done);
  done.addEventListener("pointerdown", e => e.preventDefault());
  done.addEventListener("click", () => ta.blur());
  // 惯性滚动刚结束时，浏览器可能只送达触摸按下和松开，没有合成 click。
  // 仅给原地轻触的保存按钮补一次；正常点击、拖走、多指和关闭都会取消。
  const save = wrap.querySelector(".pa-sheet-actions .pa-btn-primary");
  let press = null, fallback = 0;
  const cancelSave = () => { press = null; clearTimeout(fallback); };
  if (save) {
    wrap.addEventListener("pointerdown", e => {
      cancelSave();
      if (e.pointerType === "touch" && e.isPrimary && save.contains(e.target)) press = e;
    }, true);
    save.addEventListener("pointermove", e => {
      if (press && Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > 8) cancelSave();
    });
    save.addEventListener("pointercancel", cancelSave);
    save.addEventListener("click", cancelSave, true);
    save.addEventListener("pointerup", e => {
      const start = press;
      press = null;
      if (!start || e.pointerId !== start.pointerId || e.timeStamp - start.timeStamp > 450 ||
          Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 8 ||
          !save.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
      fallback = setTimeout(() => {
        if (save.isConnected && !save.disabled && !wrap.classList.contains("pa-out") &&
            save.contains(document.elementFromPoint(e.clientX, e.clientY))) save.click();
      }, 380);
    });
    wrap.addEventListener("pa-closed", cancelSave, { once: true });
  }
  const box = ta.closest(".pa-sheet-body");
  let frame = 0, manual = false, tap = null;
  // 阅读时整张表单滚动。写正文时只让原生 textarea 滚动，避免 iOS 在两层之间交接手势。
  let writing = false, previous = 0, first = 0, settle = 0, touching = false, composing = false;
  const scale = () => parseFloat(getComputedStyle(ta).zoom) || 1;
  const rowHeight = () => parseFloat(getComputedStyle(ta).lineHeight);
  let followCaret = false;
  const revealCaret = () => {
    if (!writing || !followCaret || touching || composing || manual || document.activeElement !== ta ||
        ta.selectionStart !== ta.selectionEnd || ta.scrollHeight <= ta.clientHeight + 1) return;
    const cs = getComputedStyle(ta), row = parseFloat(cs.lineHeight);
    const room = ta.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.scrollPaddingBottom);
    if (!row || room < row) return;
    const y = entryCaretTop(ta, cs, row);
    if (y == null) return;
    const inset = room >= 4 * row ? row : 0;
    if (y < ta.scrollTop - 1) ta.scrollTop = Math.max(0, y - inset);
    else if (y + row + inset > ta.scrollTop + room + 1) ta.scrollTop = y + row + inset - room;
  };
  const revealTap = () => {
    if (tap == null || manual) return;
    const row = rowHeight();
    const y = tap / scale();
    const cs = getComputedStyle(ta);
    const clearHeight = ta.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.scrollPaddingBottom);
    if (y < ta.scrollTop || y + row > ta.scrollTop + clearHeight) {
      ta.scrollTop = Math.floor(Math.max(0, y - clearHeight + 2 * row) / row) * row;
    }
  };
  wrap._paSetWriting = on => {
    if (writing === on) return;
    writing = on;
    clearTimeout(settle);
    if (on) {
      previous = box.scrollTop;
      const offset = Math.max(0, box.getBoundingClientRect().top - ta.getBoundingClientRect().top);
      wrap.classList.add("pa-writing");
      const row = rowHeight();
      if (offset || tap != null) ta.scrollTop = Math.floor(offset / scale() / row) * row;
      revealTap();
      first = ta.scrollTop;
    } else {
      const top = ta.scrollTop, y = top * scale();
      wrap.classList.remove("pa-writing");
      ta.dispatchEvent(new Event("pa-fit"));
      ta.scrollTop = 0;
      // 手动读到长文中间时，收键盘后仍从同一段继续读。
      if (Math.abs(top - first) < 1) box.scrollTop = previous;
      else box.scrollTop += ta.getBoundingClientRect().top - box.getBoundingClientRect().top + y;
      touching = composing = followCaret = false;
    }
  };
  // 手指和惯性滑动结束后才对齐最近一行。选字、输入和拖动过程中不写滚动位置。
  const settleRows = () => {
    clearTimeout(settle);
    if (!writing || touching || composing) return;
    settle = setTimeout(() => {
      if (!writing || touching || composing || ta.selectionStart !== ta.selectionEnd) return;
      const row = rowHeight(), top = ta.scrollTop;
      const remaining = ta.scrollHeight - ta.clientHeight - top;
      if (top <= 0 || remaining <= 1) return;
      // 浏览器换行时可能只露出光标，文末还差几像素才显示完整一行。
      if (remaining < row / 2 && (manual || ta.selectionEnd === ta.value.length)) {
        ta.scrollTop = ta.scrollHeight;
      } else if (manual) {
        const next = Math.round(top / row) * row;
        if (Math.abs(top - next) > 1) ta.scrollTop = next;
      }
    }, 160);
  };
  const beginTouch = () => { touching = true; clearTimeout(settle); };
  const endTouch = () => { touching = false; settleRows(); };
  const onInput = () => {
    tap = null;
    manual = false;
    if (writing && !composing) { followCaret = true; schedule(); }
    settleRows();
  };
  const onComposition = e => {
    composing = e.type === "compositionstart";
    if (composing) clearTimeout(settle);
    else onInput();
  };
  const onCaretKey = e => {
    if (/^(Arrow|Home|End|Page)/.test(e.key)) onInput();
  };
  ta.addEventListener("keyup", onCaretKey);
  ta.addEventListener("compositionstart", onComposition);
  ta.addEventListener("compositionend", onComposition);
  ta.addEventListener("scroll", settleRows, { passive: true });
  ta.addEventListener("touchstart", beginTouch, { passive: true });
  ta.addEventListener("touchend", endTouch, { passive: true });
  ta.addEventListener("touchcancel", endTouch, { passive: true });
  ta.addEventListener("input", onInput);
  const align = () => {
    frame = 0;
    if (!wrap.isConnected) return;
    if (!wrap.classList.contains("pa-ime")) {
      manual = false;
      return;
    }
    if (manual || document.activeElement !== ta) return;
    if (writing) return followCaret ? revealCaret() : revealTap();
    const text = ta.getBoundingClientRect(), body = box.getBoundingClientRect();
    // 正文优先用满键盘上方的空间，长文中点到的那一行也要留在视野内。
    // 只向下滚动必要的距离，收键盘时不强行滚回旧位置。
    const visible = Math.min(text.height, Math.max(0, body.height - 4));
    const line = tap == null ? 0 : Math.min(text.height, tap + 28);
    const delta = text.top + Math.max(visible, line) - body.bottom;
    if (delta > 1) box.scrollTop += delta;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(align);
  };
  let edgePress = null;
  const onPress = e => {
    followCaret = false;
    tap = null;
    edgePress = writing && e.isPrimary ? { time: e.timeStamp, top: ta.scrollTop } : null;
    if (document.activeElement !== ta || !wrap.classList.contains("pa-ime")) {
      tap = e.clientY - ta.getBoundingClientRect().top;
    }
  };
  // 轻点模糊区时让光标所在行回到清晰区。拖动、选词或浏览器已滚动时不干预。
  const onEdgeClick = e => {
    const start = edgePress;
    edgePress = null;
    if (!start || !writing || composing || e.detail !== 1 || e.timeStamp - start.time > 450 ||
        ta.selectionStart !== ta.selectionEnd || Math.abs(ta.scrollTop - start.top) > 1) return;
    const css = getComputedStyle(ta);
    const y = (e.clientY - ta.getBoundingClientRect().top) / scale();
    const top = parseFloat(css.paddingTop), bottom = ta.clientHeight - parseFloat(css.scrollPaddingBottom);
    const delta = y < top ? y - top : y > bottom ? y - bottom : 0;
    manual = false;
    followCaret = true;
    if (!delta) return;
    const row = rowHeight();
    ta.scrollTop += Math.sign(delta) * Math.ceil(Math.abs(delta) / row) * row;
  };
  const onFocus = () => { manual = false; schedule(); };
  const onBlur = () => { tap = null; };
  const onManual = () => {
    edgePress = null;
    tap = null;
    if (wrap.classList.contains("pa-ime")) manual = true;
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  if (ro) ro.observe(box);
  else window.visualViewport?.addEventListener("resize", schedule);
  ta.addEventListener("pointerdown", onPress, { passive: true });
  ta.addEventListener("click", onEdgeClick);
  ta.addEventListener("focus", onFocus);
  ta.addEventListener("blur", onBlur);
  box.addEventListener("touchmove", onManual, { passive: true });
  box.addEventListener("wheel", onManual, { passive: true });
  const stop = () => {
    ro?.disconnect();
    if (!ro) window.visualViewport?.removeEventListener("resize", schedule);
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    delete wrap._paSetWriting;
    ta.removeEventListener("scroll", settleRows);
    ta.removeEventListener("touchstart", beginTouch);
    ta.removeEventListener("touchend", endTouch);
    ta.removeEventListener("touchcancel", endTouch);
    ta.removeEventListener("input", onInput);
    ta.removeEventListener("keyup", onCaretKey);
    ta.removeEventListener("compositionstart", onComposition);
    ta.removeEventListener("compositionend", onComposition);
    ta.removeEventListener("pointerdown", onPress);
    ta.removeEventListener("click", onEdgeClick);
    ta.removeEventListener("focus", onFocus);
    ta.removeEventListener("blur", onBlur);
    box.removeEventListener("touchmove", onManual);
    box.removeEventListener("wheel", onManual);
    panelObservers.delete(stop);
  };
  panelObservers.add(stop);
  wrap.addEventListener("pa-closed", stop, { once: true });
}

// 2.15.9 正文框随内容增高，整个窗口一起滚，框里不单独滚。打开时量一次不够：网络字体（中文字体按字分片下载）晚到，
// 或框变宽变窄（转屏、出现滚动条、展开全屏）后字会重新折行，框比内容矮，末尾几行被裁掉又滚不到。这些时候都重量一次
function autoGrow(ta, minH = () => 0) {
  if (!ta) return () => {};
  let frame = 0, lastWidth = 0, lastLength = 0, shrink = false, ro, stopped = false;
  const fonts = document.fonts;
  const fit = (measure = true) => {
    if (stopped || !ta.isConnected || ta.closest(".pa-writing")) return;
    if (ta.matches(".pa-sheet.pa-sheet-edit .pa-edit-text") && CSS.supports("field-sizing", "content")) {
      ta.style.removeProperty("height");
      stop();
      return;
    }
    lastLength = ta.value.length;
    const min = minH();
    if (!measure && !shrink) {
      const height = ta.scrollHeight, current = ta.clientHeight;
      if (height > current) ta.style.height = Math.max(min, height + ta.offsetHeight - current) + "px";
      return;
    }
    shrink = false;
    const box = ta.closest(".pa-sheet-body, .pa-editpane-body");
    const top = box?.scrollTop;
    ta.style.flexGrow = "0";
    ta.style.setProperty("overflow-y", "hidden", "important");
    ta.style.height = "0px";
    const edge = ta.offsetHeight - ta.clientHeight;
    ta.style.height = Math.max(min, ta.scrollHeight + edge) + "px";
    ta.style.removeProperty("overflow-y");
    ta.style.flexGrow = "";
    if (box && top != null) box.scrollTop = top;
  };
  const later = () => {
    if (frame || stopped) return;
    frame = requestAnimationFrame(() => { frame = 0; fit(false); });
  };
  const measure = () => { shrink = true; later(); };
  const stop = () => {
    stopped = true;
    ro?.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(initial);
    fonts?.removeEventListener?.("loadingdone", measure);
    panelObservers.delete(stop);
  };
  ta.addEventListener("input", (e) => {
    // 删除换行和自动折行都可能缩短正文。仅在可能回缩时重新量自然高度。
    if (ta.value.length <= lastLength || e.inputType === "insertFromPaste" || e.inputType === "historyUndo") shrink = true;
    later();
  });
  ta.addEventListener("pa-fit", () => fit());
  const initial = setTimeout(() => ta.isConnected ? measure() : stop(), 350);
  panelObservers.add(stop);
  measure();
  fonts?.ready?.then(measure).catch?.(() => {});
  fonts?.addEventListener?.("loadingdone", measure);
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver((es) => {
      if (!ta.isConnected) return stop();
      const width = Math.round(es[0].contentRect.width);
      if (width && width !== lastWidth) { lastWidth = width; measure(); }
    });
    ro.observe(ta);
  }
  return fit;
}
function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

// 说明文字默认收起：一行小字「ⓘ 说明」，点开再看。手机屏幕小，长段说明不要一上来就铺满
// 2.4.1 解释句默认收起：标题或选项旁一个 ⓘ，点开才显示；bindWhy 挂在外层容器上
// ⓘ 字符在不少字体里偏上偏小，和文字对不齐；画一个圆圈 i
// 2.5.7 输入法正在选字时按的回车（确认拼音候选）不算提交。Safari 在这个回车上报 keyCode 229
const imeEnter = (e) => e.isComposing || e.keyCode === 229;
// 2.5.7 搜索框：停一下再筛，连打几个字只筛一次（大预设在手机上筛一次要一两百毫秒）；
// 拼音还没选字时不筛（输入法每打一个字母都会触发 input）；清空时立刻恢复
function onSearchInput(input, run, delay = 120) {
  if (!input) return;
  let timer = 0;
  const go = () => { clearTimeout(timer); timer = 0; run(input.value); };
  input.addEventListener("input", (e) => {
    if (e.isComposing) return;
    clearTimeout(timer);
    if (!input.value.trim() || delay <= 0) return go();
    timer = setTimeout(go, delay);
  });
  input.addEventListener("compositionend", () => { clearTimeout(timer); timer = setTimeout(go, 0); });
}
const INFO_ICON = '<svg class="pa-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/></svg>';
const whyBtn = (key) => `<button class="pa-why" type="button" data-why="${key}" aria-label="说明" aria-expanded="false" title="说明">${INFO_ICON}</button>`;
const whyNote = (key, html) => `<div class="pa-whynote" data-whynote="${key}" hidden>${html}</div>`;
function bindWhy(box) {
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-why]");
    if (!b || !box.contains(b)) return;
    // 在 label 里时不让它顺带勾选或聚焦
    e.preventDefault();
    const note = box.querySelector(`[data-whynote="${CSS.escape(b.dataset.why)}"]`);
    if (!note) return;
    // 2.12.19 说明呼吸展开、收起（收起动画中再点一下照样展开）
    const open = accClosed(note);
    accHidden(note, open);
    b.setAttribute("aria-expanded", String(open));
  });
}
function tip(inner, label = "说明", { caret = false } = {}) {
  if (!String(inner || "").trim()) return "";
  // 2.8.5 按钮留在原位，说明在所在行下方展开（行内为弹性布局时排到最后、占满整行）
  // 2.12.19 caret：「详情 ▾」样式（不带 ⓘ），展开时箭头翻转
  const face = caret ? `${esc(label)}<span class="pa-tip-caret" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></span>` : `${INFO_ICON}${esc(label)}`;
  return `<button type="button" class="pa-tip${caret ? " pa-tip-more" : ""}${label ? "" : " pa-tip-ico"}" data-tip aria-expanded="false"${label ? "" : ' aria-label="说明"'}>${face}</button><div class="pa-tip-body" hidden>${inner}</div>`;
}
// 2.24.3 所有 <details>（含 .pa-breathe）统一交由 initDelMorph 的单一 WAAPI 引擎展开/收起，避免双监听重复触发与重播帧
function onInlineTip(e) {
  const b = e.target.closest?.(".pa-tip[data-tip]");
  const body = b?.nextElementSibling;
  if (!body?.classList.contains("pa-tip-body")) return;
  const on = accClosed(body);
  accHidden(body, on);
  b.setAttribute("aria-expanded", String(on));
}

// ---------- 2.12.19 呼吸微交互：展开收起、原地补丁、三态图标、分段滑块 ----------
const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE_ACC = "cubic-bezier(0.2, 0, 0, 1)";
// 展开：从 1px 长到内容高度（220ms），结束后清掉行内样式；收起：缩到 0 后 resolve，由调用方移除或藏起
function accIn(node, ms = 220) {
  node && (node._accTok = {});
  if (!node?.isConnected || reducedMotion() || typeof node.animate !== "function") return Promise.resolve();
  // 2.15.15 只有还在播的动画才算打断；收起后留下的旧动画会让重新展开从全高开始，看不到展开
  const interrupting = node._accAnim?.playState === "running";
  const fromH = interrupting ? node.offsetHeight : 1;
  const fromO = interrupting ? (parseFloat(getComputedStyle(node).opacity) || 0.35) : 0.35;
  node._accAnim?.cancel();
  // 2.15.15 量排版高度，不量 scrollHeight：开关、小按钮的触控热区（绝对定位的伪元素）伸出底边会把 scrollHeight 撑高，
  // 展开到最后会缩回一截、跳一下
  const h = node.offsetHeight || node.scrollHeight;
  if (!h) return Promise.resolve();
  node.style.overflow = "hidden";
  const a = node.animate([{ height: fromH + "px", opacity: fromO }, { height: h + "px", opacity: 1 }], { duration: ms, easing: EASE_ACC });
  node._accAnim = a;
  return a.finished.catch(() => {}).then(() => { if (node._accAnim === a) { node._accAnim = null; node.style.overflow = ""; } });
}
function accOut(node, ms = 220) {
  if (!node?.isConnected || reducedMotion() || typeof node.animate !== "function") return Promise.resolve(true);
  const tok = node._accTok = {};
  const fromH = node.offsetHeight;
  const fromO = parseFloat(getComputedStyle(node).opacity) || 1;
  node._accAnim?.cancel();
  node.style.overflow = "hidden";
  const a = node.animate([{ height: fromH + "px", opacity: fromO }, { height: "0px", opacity: 0 }], { duration: ms, easing: EASE_ACC, fill: "forwards" });
  node._accAnim = a;
  return a.finished.catch(() => {}).then(() => node._accTok === tok);
}
// 用 hidden 显隐的说明、详情：展开时先去掉 hidden 再长出来，收起时缩回去再加 hidden
// 收起动画进行中也算「收着」：再点一下就重新展开
const accClosed = (node) => node.hidden || !!node._closing;
async function accHidden(node, open) {
  if (!node) return;
  if (open) {
    node._closing = false;
    node.hidden = false;
    node.classList.add("open");
    return accIn(node);
  }
  node.classList.remove("open");
  node._closing = true;
  if (!await accOut(node)) return;
  node._closing = false;
  node.hidden = true;
  node._accAnim?.cancel();
  node._accAnim = null;
  node.style.overflow = "";
}
// 2.12.20 网格呼吸抽屉：<div class="pa-acc" data-acc><div class="pa-acc-in" inert>…</div></div>，
// grid-template-rows 在 0fr 和 1fr 之间过渡；收起时内层 inert（不能点、不能 Tab 进去）
var accSeq = 0;
var FOLD_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';
var DOWN_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';
const CARET_SVG = '<svg class="pa-acc-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';
function accBox(inner, open = false, id = "", extra = "") {
  return `<div class="pa-acc${open ? " open" : ""}${extra ? " " + extra : ""}" data-acc${id ? ` id="${id}"` : ""}><div class="pa-acc-in"${open ? "" : " inert"}>${inner}</div></div>`;
}
function accSet(acc, open, btn) {
  if (!acc) return;
  acc.classList.toggle("open", !!open);
  const inn = acc.querySelector(":scope > .pa-acc-in");
  if (inn) open ? inn.removeAttribute("inert") : inn.setAttribute("inert", "");
  if (btn) btn.setAttribute("aria-expanded", String(!!open));
}
const accId = (p = "acc") => `pa-${p}-${++accSeq}`;
// 原地补丁：把 fresh 的属性、子节点同步到 live 上，结构相同的节点原地复用，不整块重建（选中底色、折叠状态、过渡都留得住）。
// 标签或 data-id / data-k / data-ch / data-use 不同时才换掉那个节点（带 data-morph-keep 的只看标签，如当前连接卡换站点时）；换进来的元素交给 onEnter（给状态胶囊加入场动效）
const morphKey = (n) => n.nodeType === 1 ? n.hasAttribute("data-morph-keep") ? n.tagName : `${n.tagName}|${n.getAttribute("data-id") ?? n.getAttribute("data-k") ?? n.getAttribute("data-ch") ?? n.getAttribute("data-use") ?? n.getAttribute("data-site") ?? ""}` : `#${n.nodeType}`;
// 说明（data-whynote）展开着就让它开着：只同步文字，不动 hidden、class、style
const MORPH_HOLD = new Set(["hidden", "class", "style"]);
function morphEl(x, y, onEnter) {
  const hold = x.hasAttribute("data-whynote");
  for (const { name } of [...x.attributes]) if (!y.hasAttribute(name) && !(hold && MORPH_HOLD.has(name))) x.removeAttribute(name);
  for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value && !(hold && MORPH_HOLD.has(name))) x.setAttribute(name, value);
  if (x.tagName === "INPUT") {
    if (x.checked !== y.checked) x.checked = y.checked;
    if (x.type !== "file" && x.type !== "checkbox" && x.value !== y.value) x.value = y.value;
  }
  morphChildren(x, y, onEnter);
}
function morphChildren(live, fresh, onEnter) {
  const a = [...live.childNodes], b = [...fresh.childNodes];
  for (let i = 0; i < b.length; i++) {
    const x = a[i], y = b[i];
    if (!x) { live.append(y); if (y.nodeType === 1) onEnter?.(y); continue; }
    if (morphKey(x) !== morphKey(y)) { x.replaceWith(y); if (y.nodeType === 1) onEnter?.(y); continue; }
    // Unchanged site cards contain only labels and buttons, no live form fields.
    if (y.nodeType === 1 && y.classList.contains("pa-sitecard") && x.isEqualNode(y)) continue;
    if (y.nodeType === 1) morphEl(x, y, onEnter);
    else if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
  }
  for (let i = b.length; i < a.length; i++) a[i].remove();
}
function morphHtml(box, html, onEnter) {
  const t = document.createElement("template");
  t.innerHTML = html;
  morphChildren(box, t.content, onEnter);
}
// 重播一次性动效（呼吸、回响）：去掉类名、强制重排再加上，ms 后去掉
function replay(node, cls, ms = 700) {
  if (!node) return;
  // 2.14.3 只有类名还在（上一次没播完）时才需要强制排版来重新开始；不在时直接加上，动画照样从头播
  if (node.classList.contains(cls)) {
    node.classList.remove(cls);
    void node.offsetWidth;
  }
  node.classList.add(cls);
  clearTimeout(node[`_rp_${cls}`]);
  node[`_rp_${cls}`] = setTimeout(() => node.classList.remove(cls), ms);
}
// 2.15.0 动效公共件：系统开了「减少动态效果」时一律直接切换
const reduceMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)", EASE_INOUT = "cubic-bezier(0.4, 0, 0.2, 1)";
// 分组折叠 / 展开：收起时先把组内容收到 0 高再重画；展开时先重画再从 0 高展开。后面的分组被平滑推开或拉回
// sec：被点的分组；apply：重画；find：重画后找回同一个分组
function foldMotion(sec, opening, apply, find) {
  const bodyOf = (s) => s?.querySelector(":scope > .pa-gbody, :scope > .pa-rx-gbody");
  const caretOf = (s) => s?.querySelector(":scope > .pa-ghead .pa-caret svg, :scope > .pa-rx-ghead .pa-caret svg");
  if (reduceMotion() || !sec?.isConnected || !sec.animate) return apply();
  if (!opening) {
    // 收起动画还没播完又点了一下：倒着播回去，停在展开，不重画
    const f0 = sec._paFolding;
    if (f0) {
      f0.back = !f0.back;
      f0.anim.reverse();
      f0.caret?.reverse();
      clearTimeout(f0.timer);
      f0.timer = setTimeout(f0.finish, f0.ms + 120);
      return;
    }
    const b = bodyOf(sec), h = b?.offsetHeight || 0;
    const style0 = sec._paOpenStyle !== void 0 ? sec._paOpenStyle : b?.getAttribute("style");
    if (sec._paOpenAnim) {
      sec._paOpenAnim.cancel();
      sec._paOpenAnim = null;
      sec._paOpenCaret?.cancel();
      sec._paOpenCaret = null;
      sec._paOpenStyle = void 0;
    }
    if (!h) return apply();
    b.style.overflow = "clip";
    const ms = Math.min(260, 160 + h / 8);
    const f = { back: false, done: false, ms };
    sec._paFolding = f;
    f.caret = caretOf(sec)?.animate([{ transform: "rotate(90deg)" }, { transform: "rotate(0deg)" }], { duration: ms, easing: EASE_INOUT, fill: "forwards" });
    f.anim = b.animate([{ height: h + "px", opacity: 1 }, { height: "0px", opacity: 0 }], { duration: ms, easing: EASE_INOUT, fill: "forwards" });
    f.finish = () => {
      if (f.done) return;
      f.done = true;
      sec._paFolding = null;
      clearTimeout(f.timer);
      if (f.back) {
        f.anim.cancel();
        f.caret?.cancel();
        restoreStyle(b, style0);
        return;
      }
      apply();
    };
    f.anim.onfinish = f.finish;
    f.timer = setTimeout(f.finish, ms + 120);
    return;
  }
  apply();
  const s2 = find?.(), b = bodyOf(s2), h = b?.offsetHeight || 0;
  if (!h) return;
  const ms = Math.min(300, 180 + h / 8);
  const style0 = b.getAttribute("style");
  b.style.overflow = "clip";
  const ca = caretOf(s2)?.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], { duration: ms, easing: EASE_OUT });
  const a = b.animate([{ height: "0px", opacity: 0 }, { height: h + "px", opacity: 1 }], { duration: ms, easing: EASE_OUT });
  s2._paOpenAnim = a;
  s2._paOpenCaret = ca;
  s2._paOpenStyle = style0;
  a.onfinish = a.oncancel = () => {
    if (s2._paOpenAnim !== a) return;
    s2._paOpenAnim = null;
    s2._paOpenCaret = null;
    s2._paOpenStyle = void 0;
    restoreStyle(b, style0);
  };
}
// 动画结束后把 style 原样放回（只删属性会改写 style 的文字）
function restoreStyle(n, s) {
  if (s == null) n.removeAttribute("style");
  else n.setAttribute("style", s);
}
// 底部输入胶囊等浮层关闭：向下淡出后再移除
function softRemove(n, ms = 160) {
  if (!n?.isConnected) return;
  if (reduceMotion() || !n.animate) return n.remove();
  n.classList.add("pa-leaving");
  const a = n.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 14px" }], { duration: ms, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
  const go = () => n.remove();
  a.onfinish = a.oncancel = go;
  setTimeout(go, ms + 120);
}
// 列表重排（FLIP）：fn 改动并重画前后量一次位置，留下来的项从旧位置滑到新位置，新出现的项淡入。
// 只处理视口附近的项；分组整体移动时，组内的行只补自己相对分组的位移，不叠加两次
function glide(list, sel, keyOf, fn) {
  if (reduceMotion() || !list?.isConnected) return fn();
  const nodes = [...list.querySelectorAll(sel)];
  if (!nodes.length || nodes.length > 240) return fn();
  const lr = list.getBoundingClientRect(), near = (r) => r.bottom >= lr.top - 120 && r.top <= lr.bottom + 120;
  const before = new Map();
  for (const n of nodes) { const r = n.getBoundingClientRect(); if (near(r)) { const k = keyOf(n); if (k && !before.has(k)) before.set(k, r.top); } }
  fn();
  if (!list.isConnected) return;
  const lr2 = list.getBoundingClientRect(), shift = new Map();
  for (const n of list.querySelectorAll(sel)) {
    const r = n.getBoundingClientRect();
    if (r.bottom < lr2.top || r.top > lr2.bottom) continue;
    const k = keyOf(n), old = k ? before.get(k) : void 0;
    if (old === void 0) {
      if (before.size) n.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE_OUT });
      continue;
    }
    let dy = old - r.top;
    const host = n.parentElement?.closest(sel);
    if (host && shift.has(host)) dy -= shift.get(host);
    shift.set(n, (shift.get(host) || 0) + dy);
    if (Math.abs(dy) < 1 || Math.abs(dy) > 560) continue;
    n.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 240, easing: EASE_OUT });
  }
}
// 刚从隐藏变成显示的元素：CSS 动画本来就会从头播，加上类名即可，不必强制排版
function replayShown(node, cls, ms = 700) {
  if (!node) return;
  node.classList.add(cls);
  clearTimeout(node[`_rp_${cls}`]);
  node[`_rp_${cls}`] = setTimeout(() => node.classList.remove(cls), ms);
}
// 三态叠化图标：idle / busy（转圈）/ ok（勾），三层常驻，切状态只改 data-st，不重建按钮
var SPIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-8-8"/></svg>';
const icoMorph = (idle, st = "idle") => `<span class="ico-morph" data-st="${st}" aria-hidden="true"><i class="im-idle">${idle}</i><i class="im-busy">${SPIN_SVG}</i><i class="im-ok">${ICON.check}</i></span>`;
function setIco(btn, st) {
  const m = btn?.querySelector?.(".ico-morph");
  if (m && m.dataset.st !== st) m.dataset.st = st;
}
// 分段槽滑块：.pa-seg 里选中的按钮（.on / aria-pressed / aria-selected）下面垫一块白底，换选项时滑过去。
// 整块重画后按「同一组按钮」记下的上次位置起步，看起来也是滑过去的
// 2.12.22 位置按 getBoundingClientRect 取小数像素；没有自带语义的分段槽补上单选组语义（radiogroup / radio / aria-checked）和方向键
var segLast = new Map();
const segOn = (b) => b.classList.contains("on") || b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-selected") === "true";
const segSig = (seg) => seg.getAttribute("aria-label") || [...seg.children].filter((c) => c.tagName === "BUTTON").map((c) => c.textContent.replace(/[\d\s]+/g, "")).join("|");
const segBtns = (seg) => [...seg.children].filter((c) => c.tagName === "BUTTON");
const tabBtns = (tablist) => segBtns(tablist).filter((b) => b.getAttribute("role") === "tab" && !b.disabled && !b.hidden);
const setAttr = (n, k, v) => { if (n.getAttribute(k) !== v) n.setAttribute(k, v); };
const segScale = (seg) => {
  const r = seg.getBoundingClientRect();
  return {
    r,
    sx: seg.offsetWidth > 0 && r.width > 0 ? r.width / seg.offsetWidth : 1,
    sy: seg.offsetHeight > 0 && r.height > 0 ? r.height / seg.offsetHeight : 1
  };
};
const segBox = (seg, b) => {
  // 2.15.2 补偿祖先容器入场缩放（如弹窗 scale(0.95) 动效期间），确保滑块按局部布局像素精准对齐
  const { r, sx, sy } = segScale(seg);
  const q = b.getBoundingClientRect();
  return { x: (q.left - r.left) / sx - seg.clientLeft, y: (q.top - r.top) / sy - seg.clientTop, w: q.width / sx, h: q.height / sy };
};
// 按钮本身用 aria-pressed / aria-selected / role 表达状态的不动；其余补成单选组，选中项可 Tab 到，其他项用方向键到达
function segAria(seg, btns, on) {
  const plain = btns.length > 1 && btns.every((b) => !b.hasAttribute("aria-pressed") && !b.hasAttribute("aria-selected") && (!b.hasAttribute("role") || b.getAttribute("role") === "radio"));
  if (!plain) return;
  setAttr(seg, "data-seg-radio", "");
  if (!seg.hasAttribute("role")) seg.setAttribute("role", "radiogroup");
  const focusOn = on || btns.find((b) => !b.disabled) || btns[0];
  for (const b of btns) {
    setAttr(b, "role", "radio");
    setAttr(b, "aria-checked", String(b === on));
    setAttr(b, "tabindex", b === focusOn ? "0" : "-1");
  }
}
// 一批分段按钮先统一读取位置，再写入滑块。逐条插入后测宽会反复触发布局。
function placeSegInks(segments) {
  const groups = segments.map((seg) => {
    const btns = segBtns(seg), on = btns.find(segOn);
    segAria(seg, btns, on);
    return { seg, on, ink: seg.querySelector(":scope > .pa-seg-ink") };
  });
  for (const g of groups) {
    if (g.on?.offsetWidth && !g.seg._segDrag?.on) g.to = segBox(g.seg, g.on);
  }
  const animate = [];
  const put = (ink, p) => {
    ink.style.width = p.w + "px";
    ink.style.height = p.h + "px";
    ink.style.transform = `translate(${p.x}px, ${p.y}px)`;
  };
  for (let { seg, on, ink, to } of groups) {
    if (!on) { if (ink) ink.style.opacity = "0"; continue; }
    if (!to) continue;
    const sig = segSig(seg);
    if (!ink) {
      ink = document.createElement("i");
      ink.className = "pa-seg-ink";
      ink.setAttribute("aria-hidden", "true");
      seg.prepend(ink);
      seg.classList.add("pa-seg-inked");
      const from = segLast.get(sig);
      if (from) {
        ink.style.transition = "none";
        put(ink, from);
        animate.push({ ink, to });
      } else put(ink, to);
    } else {
      ink.style.opacity = "";
      put(ink, to);
    }
    segLast.set(sig, to);
  }
  if (animate.length) {
    void animate[0].ink.offsetWidth;
    for (const { ink, to } of animate) { ink.style.transition = ""; put(ink, to); }
  }
}
// 方向键：左右（上下）换到相邻一项并选中，Home / End 到两端；跳过禁用项
function segKey(e) {
  if (e.defaultPrevented) return;
  const b = e.target.closest?.('.pa-seg > button, [role="tablist"] > button[role="tab"]');
  const seg = b?.parentElement;
  const tabs = seg?.getAttribute("role") === "tablist";
  if (!tabs && !seg?.hasAttribute("data-seg-radio")) return;
  const btns = tabs ? tabBtns(seg) : segBtns(seg).filter((x) => !x.disabled && !x.hidden);
  const i = btns.indexOf(b);
  if (i < 0) return;
  const k = e.key;
  let j = -1;
  const vertical = seg.getAttribute("aria-orientation") === "vertical";
  if (k === "ArrowRight" && !vertical || k === "ArrowDown" && (!tabs || vertical)) j = (i + 1) % btns.length;
  else if (k === "ArrowLeft" && !vertical || k === "ArrowUp" && (!tabs || vertical)) j = (i - 1 + btns.length) % btns.length;
  else if (k === "Home") j = 0;
  else if (k === "End") j = btns.length - 1;
  if (j < 0) return;
  e.preventDefault();
  btns[j].focus();
  if (!segOn(btns[j])) btns[j].click();
}
// 横向拖动滑块：按下后水平移动 ≥ 6px 且比竖直多才算拖（竖直滑动照常滚页面），滑块跟手；松手吸到最近的一项并选中
function segDown(e) {
  if (e.button !== 0 || reducedMotion()) return;
  const seg = e.target.closest?.(".pa-seg.pa-seg-inked");
  const ink = seg?.querySelector(":scope > .pa-seg-ink");
  if (!ink || !e.target.closest(".pa-seg > button")) return;
  const btns = segBtns(seg).filter((b) => !b.disabled && !b.hidden);
  if (btns.length < 2) return;
  const d = { x0: e.clientX, y0: e.clientY, on: false, id: e.pointerId };
  seg._segDrag = d;
  const boxes = () => btns.map((b) => segBox(seg, b));
  const move = (ev) => {
    if (ev.pointerId !== d.id) return;
    const dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(dy)) return;
      d.on = true;
      d.bx = boxes();
      const cur = btns.find(segOn);
      d.start = cur ? segBox(seg, cur) : d.bx[0];
      seg.classList.add("pa-seg-drag");
      try { seg.setPointerCapture(d.id); } catch {}
    }
    const min = d.bx[0].x, max = d.bx[d.bx.length - 1].x + d.bx[d.bx.length - 1].w - d.start.w;
    const sx = segScale(seg).sx || 1;
    const x = Math.max(min, Math.min(max, d.start.x + dx / sx));
    ink.style.transform = `translate(${x}px, ${d.start.y}px)`;
    d.x = x;
  };
  const up = (ev) => {
    if (ev.pointerId !== d.id) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    seg.classList.remove("pa-seg-drag");
    const dragged = d.on;
    d.on = false;
    seg._segDrag = null;
    if (!dragged) return;
    // 拖完只拦原生 click，不拦下面脚本触发的选中点击
    const eat = (c) => { if (!c.isTrusted) return; c.stopPropagation(); c.preventDefault(); };
    seg.addEventListener("click", eat, { capture: true });
    setTimeout(() => seg.removeEventListener("click", eat, { capture: true }), 0);
    const mid = d.x + d.start.w / 2;
    let best = 0;
    d.bx.forEach((p, k) => { if (Math.abs(p.x + p.w / 2 - mid) < Math.abs(d.bx[best].x + d.bx[best].w / 2 - mid)) best = k; });
    const pick = btns[best];
    if (ev.type === "pointerup" && !segOn(pick)) pick.click();
    placeSegInks([seg]);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}
function watchSegs(root) {
  if (typeof MutationObserver !== "function" || typeof requestAnimationFrame !== "function") return;
  const dirty = new Set();
  const seen = new WeakSet();
  let raf = 0;
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver((es) => { for (const e of es) dirty.add(e.target.classList.contains("pa-seg") ? e.target : e.target.parentElement); flush(); }) : null;
  root.addEventListener("keydown", segKey);
  root.addEventListener("pointerdown", segDown);
  const flush = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const segments = [];
      for (const s of dirty) {
        if (!s?.isConnected) continue;
        if (s.getAttribute("role") === "tablist") {
          const tabs = tabBtns(s);
          const active = tabs.find(segOn) || tabs[0];
          for (const b of segBtns(s)) {
            if (b.getAttribute("role") === "tab") setAttr(b, "tabindex", b === active ? "0" : "-1");
          }
        }
        if (!s.classList.contains("pa-seg") || s.hasAttribute("data-seg-static")) continue;
        if (ro && !seen.has(s)) { seen.add(s); ro.observe(s); }
        // 按钮里的数字、文字变了宽度也跟着量（如「全部 12」变成「全部 3」）
        if (ro) for (const b of segBtns(s)) if (!seen.has(b)) { seen.add(b); ro.observe(b); }
        segments.push(s);
      }
      dirty.clear();
      if (segments.length) placeSegInks(segments);
    });
  };
  const BIG = ".pa-list, .pa-src-list, .pa-dst-list, .pa-mpick-list, .pa-npick-list";
  const SEGMENTS = '.pa-seg, [role="tablist"]';
  const mo = new MutationObserver((ms) => {
    for (const m of ms) {
      const t = m.target;
      if (m.type === "attributes") {
        if (t.parentElement?.matches(SEGMENTS)) dirty.add(t.parentElement);
        else if (m.attributeName === "data-seg-radio" && t.matches(SEGMENTS)) dirty.add(t);
        continue;
      }
      if (t.matches?.(SEGMENTS)) { dirty.add(t); continue; }
      if (t.closest?.(BIG)) continue;
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1 || n.classList.contains("pa-seg-ink")) continue;
        if (n.matches(SEGMENTS)) dirty.add(n);
        for (const s of n.querySelectorAll(SEGMENTS)) dirty.add(s);
      }
    }
    if (dirty.size) flush();
  });
  cleanups.push(() => { mo.disconnect(); ro?.disconnect(); cancelAnimationFrame(raf); dirty.clear(); });
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-pressed", "aria-selected", "aria-checked", "data-seg-radio", "hidden", "disabled"] });
  for (const s of root.querySelectorAll(SEGMENTS)) dirty.add(s);
  if (dirty.size) flush();
  // 弹窗或容器入场动效结束后复核一次滑块位置，杜绝任何过渡期间的偏移残留
  root.addEventListener("animationend", (e) => {
    const t = e.target;
    if (!t || t.nodeType !== 1) return;
    if (t.classList.contains("pa-seg")) dirty.add(t);
    else if (t.classList.contains("pa-sheet") || t.classList.contains("pa-page")) {
      for (const s of t.getElementsByClassName("pa-seg")) dirty.add(s);
    }
    if (dirty.size) flush();
  }, true);
}

// 2.13.0 正则、世界书的多选删除：垃圾桶按钮开盖变形，右侧伸出 ✓（点一下等于底部胶囊的「删除」，都会先弹确认框）。
// ✓ 只是指针快捷方式，不进 Tab 顺序；键盘和读屏用底部胶囊里的「删除」「取消」按钮
function enhanceTrashBtn(btn) {
  if (!btn || btn._rdbReady) return;
  btn._rdbReady = true;
  btn.classList.add("pa-rdb-host");
  btn.innerHTML = `<svg class="pa-rdb-outer-ring" viewBox="0 0 88 38" preserveAspectRatio="none" aria-hidden="true"><rect class="pa-rdb-outer-fg" x="1.5" y="1.5" width="85" height="35" rx="17.5" ry="17.5" pathLength="100"/></svg>
    <span class="pa-rdb-trigger">
      <svg class="pa-rdb-bin-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path class="pa-rdb-wall" d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
        <g class="pa-rdb-lid"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></g>
      </svg>
    </span>
    <span class="pa-rdb-drawer" aria-hidden="true"><span class="pa-rdb-notch"></span>
      <span class="pa-rdb-ok" title="长按删除选中的项">
        <svg class="pa-rdb-chk-svg" viewBox="0 0 24 24" aria-hidden="true"><path class="pa-rdb-chk" d="M5.5 12.6 10 17.1 18.8 8.3"/></svg>
      </span>
    </span>`;
}
function syncTrashButton(btn, ready) {
  if (!btn) return;
  enhanceTrashBtn(btn);
  const open = btn.getAttribute("aria-pressed") === "true";
  btn.classList.toggle("pa-rdb-open", open);
  btn.closest(".pa-toolbar, .pa-bk-bar, .pa-npick-top")?.classList.toggle("pa-del-active", open);
  btn.querySelector(".pa-rdb-ok")?.classList.toggle("is-ready", ready);
}
function initDelMorph(root) {
  if (!root || root._delMorph) return;
  root._delMorph = true;
  // 2.24.3 全站 <details> 单一 WAAPI 展开/收起引擎（彻底杜绝与 CSS ::details-content 双重动画及收起尾帧回弹）
  const detailsCssH = (node) => {
    const r = node.getBoundingClientRect().height;
    const cs = getComputedStyle(node);
    if (cs.boxSizing === "border-box") return r;
    return Math.max(0, r - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - (parseFloat(cs.borderTopWidth) || 0) - (parseFloat(cs.borderBottomWidth) || 0));
  };
  const detailsClosedH = (det, sum) => {
    const cs = getComputedStyle(det);
    const scs = getComputedStyle(sum);
    const sumH = sum.getBoundingClientRect().height + (parseFloat(scs.marginTop) || 0) + (parseFloat(scs.marginBottom) || 0);
    if (cs.boxSizing === "border-box") {
      return Math.max(0, sumH + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0));
    }
    return Math.max(0, sumH);
  };
  root.addEventListener("click", (ev) => {
    const sum = ev.target.closest?.("summary");
    if (!sum || ev.target.closest?.("button, a, input, select, label")) return;
    const det = sum.parentElement;
    if (!det || det.tagName !== "DETAILS") return;
    if (det.closest?.(".mdl-page")) return;
    if (reduceMotion() || typeof det.animate !== "function") return;
    ev.preventDefault();
    const isClosing = det.open && !det._paClosing;
    const startH = detailsCssH(det);
    if (det._paAnim) {
      const old = det._paAnim;
      det._paAnim = null;
      old.cancel();
    }
    if (isClosing) {
      const endH = detailsClosedH(det, sum);
      det._paClosing = true;
      det.classList.add("pa-closing");
      if (startH - endH < 1) {
        det.open = false;
        det._paClosing = false;
        det.classList.remove("pa-closing");
        det.style.overflow = "";
        return;
      }
      det.style.overflow = "hidden";
      const anim = det.animate(
        [{ height: `${startH}px` }, { height: `${endH}px` }],
        { duration: 210, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
      det._paAnim = anim;
      const done = () => {
        if (det._paAnim !== anim) return;
        det._paAnim = null;
        det.open = false;
        det._paClosing = false;
        det.classList.remove("pa-closing");
        det.style.overflow = "";
        anim.cancel();
      };
      anim.onfinish = done;
      anim.oncancel = () => {
        if (det._paAnim !== anim) return;
        det._paAnim = null;
        det._paClosing = false;
        det.classList.remove("pa-closing");
        det.style.overflow = "";
      };
    } else {
      det._paClosing = false;
      det.classList.remove("pa-closing");
      det.open = true;
      const endH = detailsCssH(det);
      if (endH - startH < 1) {
        det.style.overflow = "";
        return;
      }
      det.style.overflow = "hidden";
      const anim = det.animate(
        [{ height: `${startH}px` }, { height: `${endH}px` }],
        { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
      det._paAnim = anim;
      const done = () => {
        if (det._paAnim !== anim) return;
        det._paAnim = null;
        det.style.overflow = "";
      };
      anim.onfinish = done;
      anim.oncancel = () => {
        if (det._paAnim !== anim) return;
        det._paAnim = null;
        det.style.overflow = "";
      };
    }
  });
  // 2.20.0 全局拦截原生 <select class="pa-select">，改为毛玻璃等宽下拉菜单，彻底告别系统灰方框
  // 2.15.10 手指抬起、且没有滑动才打开。原先一按下就打开：从框上开始滑动页面也会弹出菜单；
  // 安卓上抬手后的那次点击会落到刚铺上的遮罩上，被当成点了菜单外面，菜单一闪就关
  let selOpenLock = false, selTap = null, openingTap = null;
  const releaseTap = () => { openingTap = null; };
  panelListen(window, "pointerdown", releaseTap, true);
  panelListen(window, "keydown", releaseTap, true);
  root.addEventListener("pointerdown", (ev) => {
    const sel = ev.target.closest?.("select.pa-select");
    if (!sel || sel.disabled || sel.multiple || selOpenLock || ev.button > 0) return;
    // 不弹系统自带的下拉
    ev.preventDefault();
    ev.stopPropagation();
    selTap = { sel, id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  }, true);
  panelListen(window, "pointermove", (ev) => {
    if (selTap && ev.pointerId === selTap.id && Math.hypot(ev.clientX - selTap.x, ev.clientY - selTap.y) > 10) selTap = null;
  }, true);
  panelListen(window, "pointercancel", (ev) => { if (selTap && ev.pointerId === selTap.id) selTap = null; }, true);
  panelListen(window, "pointerup", (ev) => {
    const t = selTap;
    if (!t || ev.pointerId !== t.id) return;
    selTap = null;
    if (!t.sel.isConnected || t.sel.disabled || selOpenLock) return;
    openSelect(t.sel);
  }, true);
  // 一次触摸可能给原控件和新遮罩各补一次点击。只拦这次手势，下一次按下立即放行。
  panelListen(document, "click", (ev) => {
    if (!openingTap || !ev.detail || Date.now() > openingTap.until) return;
    if (!openingTap.sel.contains(ev.target) && !openingTap.mask.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
  const openSelect = (sel) => {
    selOpenLock = true;
    const opts = [...sel.options].filter((o) => !o.hidden).map((o) => ({
      label: o.textContent.trim(),
      value: o.value,
      disabled: o.disabled,
      active: o.value === sel.value
    }));
    const body = el(`<div class="pa-npick pa-npick-select"><div class="pa-npick-list" role="listbox">${opts.map((o) =>
      `<button type="button" class="pa-npick-item${o.active ? " on" : ""}" role="option" aria-selected="${o.active}" data-v="${esc(o.value)}"${o.disabled ? " disabled" : ""}><span class="pa-npick-t">${esc(o.label)}</span>${o.active ? '<i class="pa-npick-chk" aria-hidden="true">✓</i>' : ""}</button>`
    ).join("")}</div></div>`);
    sheet({
      title: sel.getAttribute("aria-label") || "选择",
      body,
      place: "pop",
      anchor: sel,
      actions: [],
      onMount: (w) => {
        openingTap = { sel, mask: w, until: Date.now() + 700 };
        w.addEventListener("pa-closed", releaseTap, { once: true });
        body.addEventListener("click", (ce) => {
          const item = ce.target.closest("[data-v]");
          if (!item || item.disabled) return;
          const nv = item.dataset.v;
          if (sel.value !== nv) {
            sel.value = nv;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
          w._close(nv);
        });
      }
    }).finally(() => { selOpenLock = false; });
  };
  const confirmOf = (btn) => {
    // 2.15.0 下拉框（预设选择）里的垃圾桶：选中状态在下拉框自己的删除栏里
    if (btn.matches('[data-np="delmany"]')) return btn.closest(".pa-npick")?.querySelector('[data-np="confirm"]') || null;
    const page = btn.closest(".pa-page");
    if (!page) return null;
    if (btn.matches('[data-r="delmany"]')) return page.querySelector('.pa-rx-delbar [data-rd="confirm"]');
    if (btn.matches('[data-b="delmany"]')) return page.querySelector('.pa-bk-delbar [data-bd="confirm"]');
    return null;
  };
  let holdTimer = 0, holdOk = null, holdHost = null, holdDone = false, holdStart = 0, drawerQuickBypass = false;
  const stopHold = (showHint = false) => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    if (holdOk) { holdOk.classList.remove("is-holding"); holdOk = null; }
    if (holdHost) holdHost.classList.remove("is-holding");
    if (showHint && !holdDone) toast("长按 ✓ 确认删除；轻点可关闭删除模式");
    holdHost = null;
  };
  root.addEventListener("pointerdown", (e) => {
    const drawer = e.target.closest?.(".pa-rdb-drawer");
    if (!drawer) return;
    const host = drawer.closest(".pa-rdb-host");
    if (!host || !host.classList.contains("pa-rdb-open")) return;
    const c = confirmOf(host);
    // 2.15.2 未勾选任何项时，直接允许单击 ✓ 区域原地收起垃圾桶，无需挪手回左侧图标
    if (!c || c.disabled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stopHold(false);
    holdDone = false;
    holdStart = Date.now();
    holdHost = host;
    holdOk = host.querySelector(".pa-rdb-ok");
    try { drawer.setPointerCapture(e.pointerId); } catch {}
    holdOk?.classList.add("is-holding");
    holdHost?.classList.add("is-holding");
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      holdDone = true;
      const target = holdHost;
      if (holdOk) { holdOk.classList.remove("is-holding"); holdOk = null; }
      if (holdHost) holdHost.classList.remove("is-holding");
      holdHost = null;
      if (target) target.dispatchEvent(new CustomEvent("pa-rdb-commit", { bubbles: true }));
    }, 1560);
  }, true);
  // 2.24.0 站点原位长按删除（1560ms 红圈，无二次确认弹窗，松手取消）
  let sHoldT = 0, sHoldBtn = null;
  const stopSHold = (hint = false) => {
    if (sHoldT) { clearTimeout(sHoldT); sHoldT = 0; }
    if (sHoldBtn) { sHoldBtn.classList.remove("is-holding"); sHoldBtn = null; }
    if (hint) toast("长按垃圾桶删除站点");
  };
  root.addEventListener("pointerdown", (ev) => {
    const b = ev.target.closest?.(".pa-hold-del, .pa-hold-del-batch");
    if (!b || b.disabled) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    stopSHold(false);
    sHoldBtn = b;
    try { b.setPointerCapture(ev.pointerId); } catch {}
    b.classList.add("is-holding");
    const sid = b.dataset.holdSite;
    sHoldT = setTimeout(() => {
      sHoldT = 0;
      const targetBtn = sHoldBtn;
      if (sHoldBtn) { sHoldBtn.classList.remove("is-holding"); sHoldBtn = null; }
      if (targetBtn?.classList.contains("pa-hold-del-batch")) {
        targetBtn.dispatchEvent(new CustomEvent("pa-sites-batch-del", { bubbles: true }));
      } else {
        targetBtn?.dispatchEvent(new CustomEvent("pa-site-hold-del", { bubbles: true, detail: { siteId: sid } }));
      }
    }, 1560);
  }, true);
  ["pointerup", "pointercancel"].forEach((ev) => {
    panelListen(window, ev, () => {
      if (holdTimer) {
        const heldMs = Date.now() - holdStart;
        const target = holdHost;
        // 2.15.2 轻点（< 260ms，非长按）直接原地关闭删除模式；长按中途松手（>= 260ms）保留勾选项并提示继续长按
        if (ev === "pointerup" && heldMs < 260 && target) {
          stopHold(false);
          drawerQuickBypass = true;
          target.click();
          drawerQuickBypass = false;
          holdDone = true;
          setTimeout(() => { holdDone = false; }, 350);
        } else {
          stopHold(ev === "pointerup");
          if (ev === "pointerup") {
            holdDone = true;
            setTimeout(() => { holdDone = false; }, 350);
          }
        }
      }
      if (sHoldT) stopSHold(ev === "pointerup");
      // 松手后的那次点击已经吞掉；触屏长按后浏览器不一定补发点击，过一会儿也清掉，免得吞掉下一次正常点按
      if (holdDone) setTimeout(() => { holdDone = false; }, 350);
    }, true);
  });
  root.addEventListener("click", (e) => {
    if (drawerQuickBypass) return;
    const host = e.target.closest?.(".pa-rdb-host");
    if (!host) return;
    // 2.14.1 长按删完或已由轻点收起时，松手补发的这次点击吞掉，不再重复触发
    if (holdDone) {
      holdDone = false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!host.classList.contains("pa-rdb-open")) return;
    // 2.15.2 展开状态下，点击 ✓ 抽屉区域（未长按时）直接透传给 host 收起，原地即可关闭
    if (e.target.closest(".pa-rdb-drawer")) {
      return;
    }
    host.classList.add("pa-rdb-kept");
    setTimeout(() => host.classList.remove("pa-rdb-kept"), 480);
  }, true);

  // 2.15.3 全局统一长按删除（按钮内横向进度填充，松手取消，满格直接执行，无二次确认弹窗）
  let hdelTimer = 0, hdelBtn = null, hdelBypass = null, hdelMoved = false, hdelX = 0, hdelY = 0, hdelOrigHtml = null, hdelOrigMinW = "", hdelMode = "soft";
  const restoreHdel = (btn) => {
    if (!btn) return;
    btn.classList.remove("is-holding", "is-hard-holding");
    btn.style.removeProperty("--pa-hd-ms");
    if (hdelOrigHtml !== null) {
      btn.innerHTML = hdelOrigHtml;
      hdelOrigHtml = null;
    }
    btn.style.minWidth = hdelOrigMinW;
    hdelOrigMinW = "";
  };
  const cancelHdel = (showHint) => {
    if (hdelTimer) { clearTimeout(hdelTimer); hdelTimer = 0; }
    const btn = hdelBtn;
    const mode = hdelMode;
    const moved = hdelMoved;
    hdelBtn = null;
    hdelMoved = false;
    restoreHdel(btn);
    if (showHint && btn && !moved) {
      const spec = holdDeleteSpec(mode);
      toast(btn.dataset.hdelHint || spec.tapHint);
    }
  };
  const startHdel = (btn, x, y, pointerId = null) => {
    if (!btn || btn.disabled) return;
    cancelHdel(false);
    const mode = btn.dataset.hdel === "hard" ? "hard" : "soft";
    const spec = holdDeleteSpec(mode);
    hdelBtn = btn;
    hdelMode = mode;
    hdelX = x;
    hdelY = y;
    hdelMoved = false;
    hdelOrigMinW = btn.style.minWidth;
    const rect = btn.getBoundingClientRect();
    if (rect.width > 0 && !btn.classList.contains("pa-icon-btn")) btn.style.minWidth = `${Math.ceil(rect.width)}px`;
    if (mode === "hard" && !btn.classList.contains("pa-icon-btn")) {
      hdelOrigHtml = btn.innerHTML;
      const lbl = btn.dataset.hdelLabel || spec.holdLabel;
      const pickLbl = btn.querySelector(".pa-pick-label");
      if (pickLbl) pickLbl.textContent = lbl;
      else btn.textContent = lbl;
    } else {
      hdelOrigHtml = null;
    }
    btn.style.setProperty("--pa-hd-ms", `${spec.ms}ms`);
    btn.classList.add("is-holding");
    if (mode === "hard") btn.classList.add("is-hard-holding");
    if (pointerId != null) { try { btn.setPointerCapture(pointerId); } catch {} }
    hdelTimer = setTimeout(() => {
      hdelTimer = 0;
      const target = hdelBtn;
      hdelBtn = null;
      restoreHdel(target);
      if (!target || !target.isConnected || target.disabled) return;
      hdelBypass = target;
      try {
        target.dispatchEvent(new CustomEvent("pa-hdel-commit", { bubbles: true }));
        target.click();
      } finally {
        setTimeout(() => { if (hdelBypass === target) hdelBypass = null; }, 80);
      }
    }, spec.ms);
  };
  root.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const btn = e.target.closest?.("[data-hdel]");
    if (!btn || btn.disabled) return;
    startHdel(btn, e.clientX, e.clientY, e.pointerId);
  }, true);
  panelListen(window, "pointermove", (e) => {
    if (!hdelBtn) return;
    if (Math.hypot(e.clientX - hdelX, e.clientY - hdelY) > 10) {
      hdelMoved = true;
      cancelHdel(false);
    }
  }, true);
  cleanups.push(() => { stopHold(); cancelHdel(false); });
  panelListen(window, "pointerup", () => { if (hdelBtn) cancelHdel(true); }, true);
  panelListen(window, "pointercancel", () => { if (hdelBtn) cancelHdel(false); }, true);
  root.addEventListener("keydown", (e) => {
    if (e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
    const btn = e.target?.closest?.("[data-hdel]");
    if (!btn || btn.disabled) return;
    e.preventDefault();
    startHdel(btn, 0, 0, null);
  }, true);
  root.addEventListener("keyup", (e) => {
    if ((e.key === "Enter" || e.key === " ") && hdelBtn) cancelHdel(true);
  }, true);
  root.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-hdel]");
    if (!btn) return;
    if (hdelBypass === btn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
