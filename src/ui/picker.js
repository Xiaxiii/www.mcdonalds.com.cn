// 名称选择：一个小按钮「名称 ▾」，点开是带搜索的列表（预设、世界书多的时候好找）。
// 预设、世界书的列表一律带搜索（不看数量），外面就不再另放搜索框；只有几个固定选项的（来源类型、排序）传 search:false。
// 代替系统下拉框：系统下拉框在手机上又大又长，也不能搜索。

/**
 * @param {{title:string, items:{value:string,label?:string,sub?:string}[], current?:string, search?:boolean}} o
 * @returns {Promise<string|null>}
 */
// extra：搜索框旁边的一个按钮（例如「取消归属」），点了就返回它的 value
async function pickName({ title, items, current = null, search, extra = null, manage = null } = {}) {
  const useSearch = search ?? (!!manage || items.length >= 6);
  // 2.15.2 顶部一行：左边搜索胶囊（带清空），右边（能删除时）垃圾桶——预设/可删列表始终保留搜索框
  const q0 = useSearch ? `<div class="pa-npick-qwrap"><svg class="pa-npick-qico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-npick-q" type="text" inputmode="search" enterkeyhint="search" autocorrect="off" spellcheck="false" placeholder="搜索" autocapitalize="off" autocomplete="off" aria-label="搜索"><button type="button" class="pa-npick-clr" aria-label="清空搜索" hidden>×</button></div>` : "";
  const ex = extra ? `<button class="pa-btn pa-btn-s pa-npick-extra${extra.value === current ? " on" : ""}" type="button" data-v="${esc(extra.value)}">${esc(extra.label)}</button>` : "";
  const trash = manage ? `<button type="button" class="pa-icon-btn pa-del pa-npick-trash" data-np="delmany" aria-pressed="false" aria-label="${esc(manage.title || "删除预设")}" title="多选${esc(manage.title || "删除预设")}"></button>` : "";
  const topInner = q0 + ex + trash;
  const body = el(`<div class="pa-npick" style="${LIST_STYLE}">${topInner ? `<div class="pa-npick-top${trash ? " pa-npick-has-trash" : ""}" style="${LIST_STYLE}">${topInner}</div>` : ""}<div class="pa-npick-dmhead" hidden></div><div class="pa-npick-list" style="${LIST_STYLE}" role="listbox"></div><p class="pa-hint pa-dl-note" hidden></p></div>`);
  const q = body.querySelector(".pa-npick-q");
  const qClr = body.querySelector(".pa-npick-clr");
  const trashBtn = body.querySelector(".pa-npick-trash");
  if (trashBtn) enhanceTrashBtn(trashBtn);
  const dmHead = body.querySelector(".pa-npick-dmhead");
  const box = body.querySelector(".pa-npick-list");
  const dlNote = body.querySelector(".pa-dl-note");
  let picked = null;
  let delMode = false;
  let dmItems = [];
  const dmSel = new Set();
  let wrapEl = null;
  const kw = () => (q?.value || "").trim().toLowerCase();
  const dmHits = () => { const k = kw(); return dmItems.filter((it) => !k || String(it.label ?? it.name).toLowerCase().includes(k) || String(it.why || it.sub || "").toLowerCase().includes(k)); };
  const paint = () => {
    const k = kw();
    if (qClr) qClr.hidden = !q.value;
    if (delMode && manage) {
      const hits = dmHits();
      const can = hits.filter((it) => !it.disabled);
      const allOn = can.length > 0 && can.every((it) => dmSel.has(it.name));
      const n = dmSel.size, unit = manage.unit || "个";
      dmHead.hidden = false;
      // confirm：给垃圾桶的 ✓ 判断「有没有选中」用，不显示
      dmHead.innerHTML = `<div class="pa-dm-bar"><span class="pa-dm-count"><b class="${n ? "is-on" : ""}">${n}</b><span>已选 ${n} ${unit}</span></span><span class="pa-dm-acts">${manage.download ? `<button type="button" class="pa-dm-btn" data-np="dl" ${n ? "" : "disabled"}>备份</button>` : ""}<button type="button" class="pa-dm-btn" data-np="all" ${can.length ? "" : "disabled"}>${allOn ? "取消全选" : "全选"}</button></span><button type="button" data-np="confirm" hidden ${n ? "" : "disabled"}></button></div><p class="pa-dm-foot"><span>长按右上角 ✓ 删除 · 轻点收起</span>${manage.hint ? `<span>${esc(manage.hint.replace(/[。.]$/, ""))}</span>` : ""}</p>`;
      trashBtn?.querySelector(".pa-rdb-ok")?.classList.toggle("is-ready", n > 0);
      box.setAttribute("role", "group");
      box.innerHTML = hits.map((it) => `<button type="button" class="pa-npick-item pa-dm-item${it.disabled ? " pa-off" : ""}${dmSel.has(it.name) ? " pa-sel" : ""}" data-dm-name="${esc(it.name)}" aria-pressed="${dmSel.has(it.name)}" ${it.disabled ? "disabled" : ""}><span class="pa-check" aria-hidden="true"></span><span class="pa-dm-t"><span class="pa-dm-name">${esc(it.label ?? it.name)}</span>${it.why || it.sub ? `<small>${esc(it.why || it.sub)}</small>` : ""}</span></button>`).join("") || '<p class="pa-hint">没有匹配的</p>';
      return;
    }
    dmHead.hidden = true;
    dmHead.innerHTML = "";
    dlNote.hidden = true;
    dlNote.innerHTML = "";
    box.setAttribute("role", "listbox");
    const hits = items.filter((it) => !k || String(it.label ?? it.value).toLowerCase().includes(k) || String(it.sub || "").toLowerCase().includes(k));
    // 2.11.26 当前选中的标一个勾；开头的「＋」换成画的图标
    box.innerHTML = hits.map((it) => {
      const on = it.value === current;
      const L = menuIcon(it.label ?? it.value);
      const mark = on ? `<span class="pa-mi pa-mi-check" aria-hidden="true">${ICON.check}</span>` : L.icon;
      return `<button class="pa-npick-item${on ? " on" : ""}${mark ? " pa-has-mi" : ""}" style="${ROW_STYLE}" data-v="${esc(it.value)}" role="option" aria-selected="${on}"><span>${esc(L.text)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}${mark}</button>`;
    }).join("") || '<p class="pa-hint">没有匹配的</p>';
  };
  onSearchInput(q, () => paint(), items.length > 150 ? 120 : 0);
  paint();
  // 2.12.25 贴着按钮下拉展开，给足舒适宽度（不因触发按钮窄而被压成细条）
  const anchor = recentAnchor();
  const pop = !!anchor;
  await sheet({ title, body, noFocus: true, actions: [], place: pop ? "pop" : "center", anchor, cls: pop ? "pa-pop-picker" : `pa-sheet-picker${items.length > 10 ? " pa-sheet-tall" : ""}`, onMount: (w) => {
    wrapEl = w;
    const headTitle = w.querySelector(".pa-sheet-head b");
    const setMode = (on) => {
      delMode = on;
      dmSel.clear();
      dlNote.hidden = true;
      dlNote.innerHTML = "";
      if (on && manage) dmItems = manage.items();
      if (headTitle) headTitle.textContent = on ? (manage.title || "删除预设") : title;
      trashBtn?.setAttribute("aria-pressed", String(on));
      trashBtn?.classList.toggle("on", on);
      syncTrashButton(trashBtn, false);
      paint();
      replayShown(box, "pa-mode-in", 320);
    };
    body.querySelector(".pa-npick-extra")?.addEventListener("click", (e) => {
      picked = e.currentTarget.dataset.v;
      w._close(null);
    });
    qClr?.addEventListener("click", () => { q.value = ""; paint(); q.focus(); });
    trashBtn?.addEventListener("click", () => setMode(!delMode));
    dmHead.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-np]")?.dataset.np;
      if (act === "all") {
        const can = dmHits().filter((it) => !it.disabled);
        const allOn = can.length > 0 && can.every((it) => dmSel.has(it.name));
        for (const it of can) allOn ? dmSel.delete(it.name) : dmSel.add(it.name);
        return paint();
      }
      if (act === "dl" && manage?.download) {
        const chosen = dmItems.filter((it) => dmSel.has(it.name));
        if (!chosen.length) return;
        const msg = await manage.download(chosen);
        dlNote.innerHTML = msg;
        dlNote.hidden = !msg;
      }
    });
    box.addEventListener("click", (e) => {
      if (delMode) {
        const r = e.target.closest("[data-dm-name]");
        if (!r || r.disabled) return;
        const name = r.dataset.dmName;
        dmSel.has(name) ? dmSel.delete(name) : dmSel.add(name);
        return paint();
      }
      const b = e.target.closest("[data-v]");
      if (!b) return;
      picked = b.dataset.v;
      w._close(null);
    });
    // 按住垃圾桶抽屉里的 ✓ 1.56 秒：删除选中的项（先存进「最近删除」）
    trashBtn?.addEventListener("pa-rdb-commit", async () => {
      const chosen = dmItems.filter((it) => dmSel.has(it.name));
      if (!chosen.length || !manage?.onDelete) return;
      for (const it of chosen) { try { const data = manage.snapshot?.(it.name); if (data) trashAdd(manage.kind || "preset", it.name, data); } catch {} }
      const ok = await manage.onDelete(chosen);
      if (ok !== false) wrapEl._close(null);
    });
    scrollToView(box.querySelector(".on"));
  } });
  return picked;
}

// 按钮的 HTML：名称过长时省略，整名放在 title 里
function nameBtnHtml(name, cls = "", placeholder = "请选择") {
  return `<button class="pa-namebtn ${cls}" type="button" title="${esc(name || "")}"><span>${esc(name || placeholder)}</span><i aria-hidden="true"><svg class="pa-chev-ud" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg></i></button>`;
}

// use：显示「切换」按钮，在酒馆中切换到选中的预设（2.11.7）；manage：预设选择器底部的管理/删除预设入口
function presetPicker(slot, onPick, { label = "预设", use = false, manage = null } = {}) {
  slot.innerHTML = `<div class="pa-picker">${label ? `<span>${esc(label)}</span>` : ""}${nameBtnHtml("")}${use ? '<button class="pa-btn pa-btn-s pa-use-preset" type="button" hidden>切换</button>' : ""}</div>`;
  const btn = slot.querySelector(".pa-namebtn");
  const useBtn = slot.querySelector(".pa-use-preset");
  btn.setAttribute("aria-label", label || "预设");
  let current2 = null;
  const paintBtn = () => {
    const using = currentPresetName();
    btn.title = current2 || "";
    btn.querySelector("span").textContent = current2 || "请选择";
    btn.classList.toggle("pa-using", !!current2 && current2 === using);
    if (useBtn) {
      useBtn.hidden = !current2 || current2 === using;
      useBtn.title = current2 ? `在酒馆中切换到「${current2}」` : "";
      useBtn.setAttribute("aria-label", useBtn.title || "切换预设");
    }
  };
  useBtn?.addEventListener("click", async () => {
    const name = current2;
    if (!name || name === currentPresetName()) return;
    useBtn.disabled = true;
    try {
      // 这个预设还有没存完的修改：先存，酒馆切换时读到的才是最新内容
      if (drafts.get(name)?.dirty) await saveDraft(name, "切换前保存");
      await selectPreset(name);
      toast(`已切换到「${name}」`, "success");
    } catch (e) {
      toast("切换失败：" + e.message, "error");
    } finally {
      useBtn.disabled = false;
      paintBtn();
    }
  });
  btn.addEventListener("click", async () => {
    const using = currentPresetName();
    const v = await pickName({ title: label ? `选择${label}` : "选择预设", current: current2, search: true, items: listPresets().map((n) => ({ value: n, sub: n === using && n !== current2 ? "使用中" : "" })), manage });
    paintBtn();
    if (!v || v === current2) return;
    current2 = v;
    paintBtn();
    onPick(v);
  });
  return {
    set(name) {
      current2 = name;
      paintBtn();
    },
    refresh: paintBtn,
    el: btn
  };
}
