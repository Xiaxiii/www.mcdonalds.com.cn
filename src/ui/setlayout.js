// 2.15.21 扩展页设置框的自定义布局：块的顺序、显示与隐藏、间距、字号、圆角、按钮排列、折叠块打开时是否展开。
// 只管扩展页这个设置框，不碰麦当劳面板。编辑时改的是草稿，下面的预览跟着变；点「同步」才写进设置
// （和其他设置一样随酒馆设置存到服务器，换设备打开也是这个样子），点「取消」丢掉草稿。
// 块分三类：text、actions 单独一块；row 连着的几行合成一张卡片；fold 是可展开的折叠块，各自一张卡片
var SET_BLOCKS = [
  ["intro", "简介", "text"],
  ["actions", "打开和体检按钮", "actions"],
  ["name", "名称", "row"],
  ["version", "版本与检查更新", "row"],
  ["pull", "防止下拉误刷新", "row"],
  ["entry", "打开入口", "row"],
  ["compat", "加载与兼容", "fold"],
  ["log", "更新说明", "fold"],
  ["foot", "底部说明", "text"]
];
var SET_LAYOUT_OPTS = [
  ["density", "间距", [["compact", "紧凑"], ["normal", "标准"], ["roomy", "宽松"]]],
  ["font", "字号", [["s", "小"], ["m", "标准"], ["l", "大"]]],
  ["radius", "圆角", [["square", "方"], ["normal", "标准"], ["round", "圆"]]],
  ["actions", "按钮排列", [["row", "并排"], ["stack", "上下"]]]
];
function defaultSetLayout() {
  return { order: SET_BLOCKS.map(([id]) => id), hidden: [], density: "normal", font: "m", radius: "normal", actions: "row", open: [] };
}
// 存下来的布局可能来自旧版本或被手改过：认不出的块丢掉，新版本加的块插回它默认的位置（跟在默认顺序里的前一块后面）
function normSetLayout(raw) {
  const d = defaultSetLayout();
  if (!raw || typeof raw !== "object") return d;
  const known = new Set(d.order);
  const order = [];
  for (const id of Array.isArray(raw.order) ? raw.order : []) if (known.has(id) && !order.includes(id)) order.push(id);
  d.order.forEach((id, i) => {
    if (order.includes(id)) return;
    const prev = i ? order.indexOf(d.order[i - 1]) : -1;
    order.splice(prev + 1, 0, id);
  });
  const pick = (k) => SET_LAYOUT_OPTS.find(([key]) => key === k)[2].some(([v]) => v === raw[k]) ? raw[k] : d[k];
  const folds = SET_BLOCKS.filter((b) => b[2] === "fold").map(([id]) => id);
  return {
    order,
    hidden: d.order.filter((id) => Array.isArray(raw.hidden) && raw.hidden.includes(id)),
    density: pick("density"),
    font: pick("font"),
    radius: pick("radius"),
    actions: pick("actions"),
    open: folds.filter((id) => Array.isArray(raw.open) && raw.open.includes(id))
  };
}
function setLayout() {
  try {
    return normSetLayout(settings().setLayout);
  } catch {
    return defaultSetLayout();
  }
}
function sameSetLayout(a, b) {
  return JSON.stringify(normSetLayout(a)) === JSON.stringify(normSetLayout(b));
}
function saveSetLayout(L) {
  const n = normSetLayout(L);
  if (sameSetLayout(n, defaultSetLayout())) delete settings().setLayout;
  else settings().setLayout = n;
  saveSettings();
}
// 按布局拼出设置框的内容。parts 是每块的 HTML；连着的 row 合进一张卡片
function setBodyHtml(L, parts) {
  const kind = Object.fromEntries(SET_BLOCKS.map(([id, , k]) => [id, k]));
  let html = "", rows = "";
  const flush = () => {
    if (rows) html += `<div class="pa-set-card">${rows}</div>`;
    rows = "";
  };
  for (const id of L.order) {
    if (L.hidden.includes(id) || !parts[id]) continue;
    if (kind[id] === "row") rows += `<div class="pa-set-blk" data-blk="${id}">${parts[id]}</div>`;
    else {
      flush();
      html += parts[id];
    }
  }
  flush();
  return html;
}
function setBodyAttrs(L) {
  return `data-density="${L.density}" data-font="${L.font}" data-radius="${L.radius}" data-actions="${L.actions}"`;
}
var SET_DIY_GRIP = '<svg class="pa-set-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5h.01M10 3.5h.01M6 8h.01M10 8h.01M6 12.5h.01M10 12.5h.01" stroke-width="2.6"/></svg>';
function setDiyHtml(L) {
  const name = Object.fromEntries(SET_BLOCKS.map(([id, n]) => [id, n]));
  const items = L.order.map((id) => {
    const on = !L.hidden.includes(id);
    return `<li class="pa-set-diy-item${on ? "" : " is-off"}" data-id="${id}">
      <span class="pa-set-diy-grip" tabindex="0" role="button" aria-label="移动「${esc(name[id])}」：拖动，或按上下方向键">${SET_DIY_GRIP}</span>
      <span class="pa-set-diy-name">${esc(name[id])}</span>
      <label class="pa-set-switch">
        <input type="checkbox" data-diy-show="${id}" aria-label="显示「${esc(name[id])}」" ${on ? "checked" : ""}>
        <span class="pa-set-track" aria-hidden="true"><span class="pa-set-thumb"></span></span>
      </label>
    </li>`;
  }).join("");
  const segs = SET_LAYOUT_OPTS.map(([key, label, vals]) => `<div class="pa-set-row pa-set-diy-opt">
      <span class="pa-set-k-main">${label}</span>
      <div class="pa-set-seg" role="radiogroup" aria-label="${label}">${vals.map(([v, l]) => `<button type="button" role="radio" aria-checked="${L[key] === v}" data-diy-opt="${key}" data-v="${v}" tabindex="${L[key] === v ? 0 : -1}">${l}</button>`).join("")}</div>
    </div>`).join("");
  const folds = SET_BLOCKS.filter((b) => b[2] === "fold").map(([id, n]) => `<div class="pa-set-row pa-set-diy-opt">
      <span class="pa-set-k-main">「${esc(n)}」默认展开</span>
      <label class="pa-set-switch"><input type="checkbox" data-diy-open="${id}" aria-label="「${esc(n)}」默认展开" ${L.open.includes(id) ? "checked" : ""}><span class="pa-set-track" aria-hidden="true"><span class="pa-set-thumb"></span></span></label>
    </div>`).join("");
  return `<section class="pa-set-diy" aria-label="自定义布局">
    <div class="pa-set-diy-head"><b>自定义布局</b><span>拖动左边的点调顺序，关掉开关隐藏那一块。改完点「同步」，以后打开就是这个样子。</span></div>
    <ul class="pa-set-card pa-set-diy-list">${items}</ul>
    <div class="pa-set-card">${segs}${folds}</div>
    <div class="pa-set-diy-bar">
      <button type="button" class="pa-set-diy-reset" data-diy="reset">恢复默认</button>
      <div class="menu_button pa-set-secondary" data-diy="cancel" tabindex="0" role="button"><span>取消</span></div>
      <div class="menu_button pa-set-primary" data-diy="sync" tabindex="0" role="button"><span>同步</span></div>
    </div>
    <div class="pa-set-diy-label" aria-hidden="true">预览</div>
    <div class="pa-set-diy-live pa-set-sr" aria-live="polite"></div>
  </section>`;
}
// 编辑器：draft 是草稿，每次改动后调用 onChange 重画预览；onDone(true) 表示已同步
function mountSetDiy(host, { onChange, onDone }) {
  let draft = setLayout();
  const nameOf = Object.fromEntries(SET_BLOCKS.map(([id, n]) => [id, n]));
  const paint = (focusSel) => {
    host.innerHTML = setDiyHtml(draft);
    if (focusSel) host.querySelector(focusSel)?.focus();
    onChange(draft);
  };
  const say = (msg) => {
    const live = host.querySelector(".pa-set-diy-live");
    if (live) live.textContent = msg;
  };
  const move = (id, to) => {
    const from = draft.order.indexOf(id);
    if (from < 0 || to < 0 || to >= draft.order.length || to === from) return false;
    draft.order.splice(from, 1);
    draft.order.splice(to, 0, id);
    return true;
  };
  const finish = (sync) => {
    if (sync) saveSetLayout(draft);
    onDone(sync);
  };
  host.addEventListener("change", (e) => {
    const show = e.target.closest("[data-diy-show]");
    const op = e.target.closest("[data-diy-open]");
    if (show) {
      const id = show.dataset.diyShow;
      draft.hidden = draft.hidden.filter((x) => x !== id);
      if (!show.checked) draft.hidden.push(id);
      paint(`[data-diy-show="${id}"]`);
    } else if (op) {
      const id = op.dataset.diyOpen;
      draft.open = draft.open.filter((x) => x !== id);
      if (op.checked) draft.open.push(id);
      paint(`[data-diy-open="${id}"]`);
    }
  });
  const act = (e) => {
    const opt = e.target.closest("[data-diy-opt]");
    if (opt) {
      draft[opt.dataset.diyOpt] = opt.dataset.v;
      return paint(`[data-diy-opt="${opt.dataset.diyOpt}"][data-v="${opt.dataset.v}"]`);
    }
    const b = e.target.closest("[data-diy]");
    if (!b) return;
    if (b.dataset.diy === "reset") {
      draft = defaultSetLayout();
      paint("[data-diy=reset]");
      say("已恢复默认，点「同步」后生效");
    } else finish(b.dataset.diy === "sync");
  };
  host.addEventListener("click", act);
  host.addEventListener("keydown", (e) => {
    // 单选组：左右方向键换选项（和系统单选按钮一样）
    const opt = e.target.closest("[data-diy-opt]");
    if (opt && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const all = [...opt.parentElement.children];
      const next = all[(all.indexOf(opt) + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? all.length - 1 : 1)) % all.length];
      draft[next.dataset.diyOpt] = next.dataset.v;
      return paint(`[data-diy-opt="${next.dataset.diyOpt}"][data-v="${next.dataset.v}"]`);
    }
    const grip = e.target.closest(".pa-set-diy-grip");
    if (grip && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const id = grip.closest("[data-id]").dataset.id;
      const to = draft.order.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1);
      if (move(id, to)) {
        paint(`[data-id="${id}"] .pa-set-diy-grip`);
        say(`「${nameOf[id]}」移到第 ${to + 1} 位`);
      }
      return;
    }
    if (e.target.closest("[data-diy]") && e.target.closest(".menu_button") && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      act(e);
    }
  });
  // 拖动：手指或鼠标越过相邻一项的中线就换位，松手后重画预览
  let drag = null;
  host.addEventListener("pointerdown", (e) => {
    const grip = e.target.closest(".pa-set-diy-grip");
    if (!grip || e.button) return;
    e.preventDefault();
    const li = grip.closest("[data-id]");
    drag = { li, id: li.dataset.id, pid: e.pointerId, moved: false };
    li.classList.add("is-drag");
    try { grip.setPointerCapture(e.pointerId); } catch {}
  });
  host.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const list = drag.li.parentElement;
    for (const other of list.children) {
      if (other === drag.li) continue;
      const r = other.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      const before = drag.li.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING;
      if (before && e.clientY < mid) { list.insertBefore(drag.li, other); drag.moved = true; break; }
      if (!before && e.clientY > mid) { list.insertBefore(drag.li, other.nextSibling); drag.moved = true; }
    }
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    d.li.classList.remove("is-drag");
    if (!d.moved) return;
    draft.order = [...host.querySelectorAll(".pa-set-diy-list [data-id]")].map((x) => x.dataset.id);
    paint();
    say(`「${nameOf[d.id]}」移到第 ${draft.order.indexOf(d.id) + 1} 位`);
  };
  host.addEventListener("pointerup", drop);
  host.addEventListener("pointercancel", drop);
  paint();
  return { draft: () => draft };
}
