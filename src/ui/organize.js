// 1.7.5 双层分组提示。去掉过一次又出现，说明有别的地方拿旧版本写回来了：说清楚是谁（本机能抓到时）、该怎么办
function dupBannerHtml(d, dups) {
  const fixed = settings().mirrorFixed?.[d.name];
  const w = settings().mirrorWrites?.[d.name];
  const when = (t) => { const x = new Date(t); return `${x.getMonth() + 1}/${x.getDate()} ${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`; };
  const names = esc(dups.slice(0, 4).map((g) => g.name).join("、")) + (dups.length > 4 ? " 等" : "");
  if (!fixed) return `<div class="pa-card pa-card-warn pa-dupgroups"><p><b>这个预设的分组存了两份，所以每个分组里又套了一层同名分组。</b></p><small>预设里同时有柏宝箱分组和另一种分组格式（entryGrouping），两个扩展各显示一层。共 ${dups.length} 个分组重复：${names}。去掉重复的一层后，条目和分组都不变。</small><div class="pa-card-act"><button class="pa-btn pa-btn-primary pa-btn-s" data-dup="fix">去掉重复的一层</button></div></div>`;
  const who = w && w.at > fixed
    ? `${when(w.at)} 在这台设备上，是${w.by ? `「${esc(w.by)}」` : "酒馆的「保存预设」"}把旧分组写回了预设。`
    : "这台设备上没看到谁写回来的，多半是另一台设备或另一个浏览器标签页里开着的酒馆：它内存里还是旧版本，一保存就把旧分组写回去了。";
  const known = w && w.at > fixed && w.by;
  const todo = known
    ? `「${esc(w.by)}」会把它自己记着的分组写进预设（entryGrouping），关掉它的条目分组功能也照写，去掉多少次都会回来。<br>只要酒馆里分组显示正常（没有套两层），这份数据留着不影响使用，点「保留，不再提示」即可；之后麦当劳保存时也不再动它，不会和它来回改。`
    : "先把其他设备、其他标签页里的酒馆刷新一下（或关掉），再点「再去掉一次」。如果分组显示已经正常，也可以点「保留，不再提示」。";
  return `<div class="pa-card pa-card-warn pa-dupgroups"><p><b>重复的一层去掉过（${when(fixed)}），又被写回来了。</b></p><small>${who}<br>${todo}<br>共 ${dups.length} 个分组重复：${names}。</small><div class="pa-card-act"><button class="pa-btn pa-btn-primary pa-btn-s" data-dup="keep">保留，不再提示</button><button class="pa-btn pa-btn-s" data-dup="fix">再去掉一次</button></div></div>`;
}
// 编辑条目弹窗（整理页、缝合页共用）。打开时不把光标放进输入框：手机上点了正文才弹键盘。
// promptOnly：世界书条目只有名称和正文。返回填写的值，取消返回 null；由调用方决定写到哪里
// 2.7.2 表单拆出来：手机用弹窗，宽屏整理页用右侧编辑栏
function entryForm(p, { marker = false, promptOnly = false, hint = "", searchQuery = "" } = {}) {
  const s = detectShape(p.content);
  const info = s.shape === "wrap" || s.shape === "tagname" ? `${SHAPE_LABEL[s.shape]}「${s.varName}」` : SHAPE_LABEL[s.shape];
  const depthPos = p.injection_position === 1;
  const sq = String(searchQuery || "").trim();
  // 角色和位置各只有两三项。直接点选，保留原生单选的键盘操作和未保存检测。
  const choice = (key, label, options, value) => {
    const name = uid();
    if (!options.some(([v]) => v === value)) value = options[0][0];
    return `<div class="pa-field pa-entry-choice"><span>${label}</span>
      <div role="radiogroup" aria-label="${label}">${options.map(([v, text]) =>
        `<label><input type="radio" name="${name}" data-f="${key}" value="${v}" ${v === value ? "checked" : ""}><span>${text}</span></label>`
      ).join("")}</div></div>`;
  };
  const body = el(`<div class="pa-form">
          ${hint ? `<p class="pa-hint pa-edit-where">${esc(hint)}</p>` : ""}
          ${sq ? `<div class="pa-edit-hits" data-eh="bar"><div class="pa-eh-top"><span class="pa-eh-summary" data-eh="sum"></span><div class="pa-eh-nav" data-eh="nav" hidden><span class="pa-eh-idx" data-eh="idx"></span><button type="button" class="pa-eh-btn" data-eh="prev" aria-label="上一处匹配" title="上一处">‹</button><button type="button" class="pa-eh-btn" data-eh="next" aria-label="下一处匹配" title="下一处">›</button><button type="button" class="pa-eh-btn pa-eh-go" data-eh="jump">定位</button></div></div><div class="pa-eh-snip" data-eh="snip" hidden></div></div>` : ""}
          <label class="pa-field"><span>名称</span><input class="pa-input" data-f="name" autocomplete="off" value="${esc(p.name || "")}"></label>
          ${marker ? '<p class="pa-hint">系统位置条目，正文由酒馆填入，这里只能改名称。</p>' : `
          ${promptOnly ? "" : `<div class="pa-item-ctl pa-entry-fields">
            ${choice("role", "角色", [["system", "系统"], ["user", "用户"], ["assistant", "AI"]], p.role || "system")}
            ${choice("pos", "位置", [["0", "按条目顺序"], ["1", "插入聊天记录（按深度）"]], depthPos ? "1" : "0")}
            <label class="pa-field" data-show="depth" ${depthPos ? "" : "hidden"}><span>深度</span><input class="pa-input" type="number" min="0" data-f="depth" value="${esc(p.injection_depth ?? 4)}"></label>
            <label class="pa-field" data-show="depth" ${depthPos ? "" : "hidden"}><span>同深度时的顺序</span><input class="pa-input" type="number" data-f="order" value="${esc(p.injection_order ?? 100)}"></label>
          </div>`}
          <div class="pa-edit-bar"><p class="pa-hint">写法：${esc(info)}</p><button type="button" class="pa-icon-btn pa-expand" data-f="expand" aria-label="展开正文" title="展开正文">${ICON.expand}</button></div>
          <textarea class="pa-input pa-text pa-edit-text" data-f="content" spellcheck="false" aria-label="正文">${esc(p.content || "")}</textarea>`}
      </div>`);
  // 2.8.5 正文框随内容增高，整个窗口一起滚动，不在框里单独滚
  const ta = body.querySelector(".pa-edit-text");
  const nameIn = body.querySelector("[data-f=name]");
  if (sq) {
    const sumEl = body.querySelector('[data-eh="sum"]');
    const navEl = body.querySelector('[data-eh="nav"]');
    const idxEl = body.querySelector('[data-eh="idx"]');
    const snipEl = body.querySelector('[data-eh="snip"]');
    let hitData = null;
    let curIdx = 0;
    const renderHits = (keepIdx = true) => {
      hitData = findEntrySearchHits({ name: nameIn?.value || "", content: ta?.value || "", query: sq });
      const summary = buildSearchHitSummary(hitData);
      sumEl.innerHTML = `搜索 <mark>${esc(sq)}</mark> · ${esc(summary)}`;
      const n = hitData.ranges.length;
      if (!n) {
        navEl.hidden = true;
        snipEl.hidden = true;
        return;
      }
      if (!keepIdx || curIdx >= n) curIdx = 0;
      navEl.hidden = false;
      idxEl.textContent = `${curIdx + 1}/${n}`;
      const r = hitData.ranges[curIdx];
      snipEl.hidden = false;
      snipEl.innerHTML = `<span class="pa-eh-ln">第 ${r.line} 行</span><span class="pa-eh-txt">${esc(r.before)}<mark>${esc(r.match)}</mark>${esc(r.after)}</span>`;
    };
    let hitTimer;
    const jumpTo = (nextIdx) => {
      clearTimeout(hitTimer);
      renderHits(true);
      const n = hitData?.ranges?.length || 0;
      if (!n || !ta) return;
      curIdx = ((nextIdx % n) + n) % n;
      renderHits(true);
      const r = hitData.ranges[curIdx];
      try {
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(r.start, r.end);
      } catch {}
      const box = ta.closest(".pa-sheet-body, .pa-editpane-body");
      if (box) {
        const totalLines = Math.max(1, (ta.value.match(/\n/g) || []).length + 1);
        const ratio = Math.max(0, Math.min(1, (r.line - 1) / totalLines));
        const taTop = ta.offsetTop;
        const targetY = Math.max(0, taTop + ratio * ta.scrollHeight - box.clientHeight * 0.35);
        box.scrollTo({ top: targetY, behavior: reduceMotion() ? "auto" : "smooth" });
      }
    };
    renderHits(false);
    const scheduleHits = () => {
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => { if (body.isConnected) renderHits(true); }, 200);
    };
    ta?.addEventListener("input", scheduleHits);
    nameIn?.addEventListener("input", scheduleHits);
    body.querySelector('[data-eh="prev"]')?.addEventListener("click", () => jumpTo(curIdx - 1));
    body.querySelector('[data-eh="next"]')?.addEventListener("click", () => jumpTo(curIdx + 1));
    body.querySelector('[data-eh="jump"]')?.addEventListener("click", () => jumpTo(curIdx));
    snipEl?.addEventListener("click", () => jumpTo(curIdx));
  }
  // 始终按完整正文高度展开，让整个编辑框（名称/角色/位置/正文）一起上滑阅读；字体晚到、框宽变了都重量（见 autoGrow）
  autoGrow(ta, () => ta.closest(".pa-sheet-expanded") ? 340 : 220);
  // 展开：正文占满弹窗（或编辑栏），其他设置先收起；再点一次恢复。触屏上不顺手聚焦，免得一展开就弹键盘
  body.querySelector("[data-f=expand]")?.addEventListener("click", (e) => {
    const sh = body.closest(".pa-sheet, .pa-editpane");
    const on = !sh.classList.contains("pa-sheet-max");
    sh.classList.toggle("pa-sheet-max", on);
    e.currentTarget.innerHTML = on ? ICON.collapse : ICON.expand;
    e.currentTarget.setAttribute("aria-label", on ? "收起正文" : "展开正文");
    e.currentTarget.title = on ? "收起正文" : "展开正文";
    ta?.dispatchEvent(new Event("input"));
    if (matchMedia("(pointer:fine)").matches) body.querySelector("[data-f=content]")?.focus({ preventScroll: true });
  });
  body.querySelector(".pa-entry-fields")?.addEventListener("change", (e) => {
    if (e.target.dataset.f !== "pos") return;
    body.querySelectorAll("[data-show=depth]").forEach((x) => { x.hidden = e.target.value !== "1"; });
  });
  const read = () => {
    const v = (k) => body.querySelector(`[data-f=${k}]`)?.value;
    const picked = (k) => body.querySelector(`[data-f=${k}]:checked`)?.value;
    return { name: v("name"), content: v("content"), role: picked("role"), pos: picked("pos"), depth: v("depth"), order: v("order") };
  };
  const initial = JSON.stringify(read());
  return { body, read, dirty: () => JSON.stringify(read()) !== initial };
}
// 编辑条目弹窗（整理页、缝合页共用）。输入时不保存；点「保存」才写入，点「取消」或 ✕ 不改动
// 2.12.17 onDelete：关窗前确认并删除，返回 true 才关窗（确认框点「取消」时窗口和内容都在）；
// onCopy(填的值)：把现在填的内容另存一条，返回 "copy"；focusName：打开时光标放进名称框（新建条目）
async function editEntrySheet(p, { marker = false, promptOnly = false, hint = "", title = "编辑条目", onDelete = null, onCopy = null, focusName = false, searchQuery = "" } = {}) {
  const f = entryForm(p, { marker, promptOnly, hint, searchQuery });
  return sheet({
    title, body: f.body, wide: true, noFocus: true, guardDirty: true,
    onMount: (w) => {
      if (!marker) {
        w.querySelector(".pa-sheet").classList.add("pa-sheet-edit");
        keepEntryTextVisible(w);
      }
      if (focusName) setTimeout(() => { const n = w.querySelector("[data-f=name]"); if (softFocus(n)) n.select(); }, 60);
    },
    actions: [
      ...onDelete ? [{ label: "删除", kind: "danger-soft", value: "delete", holdDelete: true, validate: async () => !!await onDelete() }] : [],
      ...onCopy ? [{ label: "复制", value: "copy", validate: async () => !!await onCopy(f.read()) }] : [],
      { label: "取消", value: null }, { label: "保存", kind: "primary", value: f.read }
    ]
  });
}
// 把弹窗填的值换成条目字段；只返回有变化的部分（没有变化返回 null）
function entryChanges(cur, r) {
  const next = { name: r.name };
  if (r.content !== void 0) {
    next.content = r.content;
    if (r.role !== void 0) {
      next.role = r.role || "system";
      next.injection_position = r.pos === "1" ? 1 : 0;
      if (next.injection_position === 1) {
        next.injection_depth = Math.max(0, Math.floor(Number(r.depth) || 0));
        next.injection_order = Math.floor(Number(r.order) || 100);
      }
    }
  }
  const changed = Object.entries(next).some(([k, v]) => (cur[k] ?? (k === "role" ? "system" : k === "injection_position" ? 0 : "")) !== v);
  return changed ? next : null;
}
// 每份草稿对象一个编号：换了草稿（重新读取、丢弃后重建）时列表要重画
var draftIds = /* @__PURE__ */ new WeakMap();
var draftIdNext = 0;
function draftId(d) {
  if (!draftIds.has(d)) draftIds.set(d, ++draftIdNext);
  return draftIds.get(d);
}
function mountOrganize(page) {
  const st = {
    sorting: false,
    selected: /* @__PURE__ */ new Set(),
    collapsed: null,
    collapsedFor: null,
    query: "",
    // null：普通；"move"：给选中的条目选位置；"newgroup"：给新分组选位置
    mode: null,
    newName: "",
    keep: [],
    highlight: /* @__PURE__ */ new Set()
  };
  page.innerHTML = `
        <div class="pa-toolbar">
            <div class="pa-picker-slot"></div>
            <button class="pa-icon-btn" data-tool="search" aria-label="搜索条目" title="搜索条目">${ICON.search}</button>
            <button class="pa-icon-btn pa-tools-more" data-tool="add" aria-label="新建" title="新建条目或分组">${ICON.plus}</button>
            <button class="pa-icon-btn pa-tools-more" data-tool="menu" aria-label="工具" title="工具">${ICON.more}</button>
            <div class="pa-findrow pa-qrow pa-morph-q" hidden><div class="pa-morph-box"><svg class="pa-morph-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-find pa-morph-in" type="text" inputmode="search" enterkeyhint="search" autocorrect="off" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="搜索条目名称、分组或关键字" aria-label="搜索条目"><button type="button" class="pa-morph-clr" data-tool="searchclear" aria-label="清空搜索" hidden>×</button></div><button type="button" class="pa-btn pa-btn-s pa-qx pa-morph-cancel" data-tool="searchclose">取消</button></div>
            <div class="pa-tools">
                <button class="pa-btn pa-btn-soft" data-tool="newgroup">＋ 新建分组</button>
                <button class="pa-btn pa-btn-soft" data-tool="newentry">＋ 新建条目</button>
                <button class="pa-btn pa-btn-soft" data-tool="smart">智能分组</button>
                <button class="pa-btn pa-btn-soft" data-tool="fold">全部折叠</button>
                <button class="pa-btn pa-btn-soft" data-tool="import">导入</button>
            </div>
        </div>
        <div class="pa-scroll pa-list" role="list"></div>
        <div class="pa-movebar pa-delpill pa-movepill" hidden>
            <b class="pa-move-n"></b>
            <div class="pa-mv-acts">
                <button class="pa-btn pa-btn-s pa-sq pa-mv-undo" data-mv="undo" aria-label="撤回上一步" title="撤回上一步" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></button>
                <button class="pa-btn pa-btn-s pa-sq" data-mv="up" aria-label="上移一位" title="上移一位">${ICON.arrowUp}</button>
                <button class="pa-btn pa-btn-s pa-sq" data-mv="down" aria-label="下移一位" title="下移一位">${ICON.arrowDown}</button>
                <button class="pa-btn pa-btn-s pa-btn-primary" data-mv="cancel">完成</button>
                <button class="pa-btn pa-btn-s pa-sq" data-mv="abort" aria-label="退出移动" title="退出移动">✕</button>
            </div>
        </div>
        <div class="pa-createpill pa-delpill" hidden>
            <span class="pa-delpill-ico pa-create-ico" aria-hidden="true">${ICON.plus}</span>
            <input class="pa-input pa-create-in" type="text" autocomplete="off" placeholder="输入名称，点列表选位置" aria-label="新建名称">
            <div class="pa-delbar-acts">
                <button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-cr="ok">确定</button>
                <button type="button" class="pa-btn pa-btn-s pa-sq" data-cr="cancel" aria-label="取消新建" title="取消">✕</button>
            </div>
        </div>
        <div class="pa-selbar pa-delpill pa-selpill" hidden>
            <span class="pa-delpill-ico pa-selpill-n" aria-hidden="true">0</span>
            <button type="button" class="pa-link pa-selpill-all" data-sel="all">全选</button>
            <div class="pa-selpill-acts">
                <button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-sel="moveto">移动</button>
                <button type="button" class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel" data-sel="delete" data-hdel="soft">删除</button>
                <button type="button" class="pa-btn pa-btn-s pa-sq" data-sel="more" aria-label="更多操作" title="更多操作">${ICON.more}</button>
                <button type="button" class="pa-btn pa-btn-s pa-sq pa-selcancel" data-sel="none" aria-label="退出多选" title="取消">✕</button>
            </div>
        </div>
        ${splitterHtml("拖动调整列表和编辑栏的宽度")}
        <aside class="pa-editpane" aria-label="编辑条目" hidden></aside>`;
  const list = page.querySelector(".pa-list");
  const modeBtn = rootEl.querySelector(".pa-org-mode");
  const narrow = matchMedia("(max-width: 999px)");
  paneSplit(page, page.querySelector(":scope > .pa-vsplit"), "org");
  const selbar = page.querySelector(".pa-selbar");
  let cancelGroupName = null;
  const movebar = page.querySelector(".pa-movebar");
  const createpill = page.querySelector(".pa-createpill");
  const createIn = createpill.querySelector(".pa-create-in");
  const search = page.querySelector(".pa-find");
  const picker = presetPicker(page.querySelector(".pa-picker-slot"), (name) => {
    st.selected.clear();
    st.sorting = false;
    st.mode = null;
    setFocusPreset(name);
  }, {
    use: true,
    manage: {
      title: "删除预设",
      buttonLabel: "删除预设",
      unit: "个",
      hint: "删除后酒馆里找不回来，需要的话先下载备份。",
      items: () => {
        const cur = currentPresetName(), users = presetUsers();
        return listPresets().map((n) => ({ name: n, label: n, disabled: n === cur, why: n === cur ? "正在用，先在酒馆里换一个才能删" : users[n]?.length ? `${users[n].join("、")}用着它，删除后无法套用` : "" }));
      },
      download: async (xs) => {
        for (const x of xs) downloadBlob(new Blob([JSON.stringify(readPreset(x.name), null, 4)], { type: "application/json" }), `${x.name}.json`);
        return `已让浏览器下载 ${xs.length} 个文件（${esc(xs.map((x) => `${x.name}.json`).join("、"))}），可在下载记录里确认。`;
      },
      onDelete: deletePresetsList,
      kind: "preset",
      snapshot: (name) => readPreset(name)
    }
  });
  const draft = () => getDraft(focusPreset());
  // 2.6.8 分组折叠记住最后一次的状态：按「预设名 + 分组名（同名第几个）」存在设置里（fold.org），没动过的组按预设里存的状态。
  // 以前只在内存里记、按分组编号记：重新加载或切换预设后回到预设里存的状态，编号变了也对不上，合上的组又展开
  function orgFoldKeys(d) {
    const seen = new Map(), out = new Map();
    for (const g of d.groups.groups) {
      const n = seen.get(g.name) || 0;
      seen.set(g.name, n + 1);
      out.set(g.id, `${d.name}\u0001${g.name}\u0001${n}`);
    }
    return out;
  }
  function setOpen(d, gid, on, keys = orgFoldKeys(d)) {
    const k = keys.get(gid);
    if (k) foldSet("org", k, on, 600);
  }
  function ensureCollapsed(d) {
    const keys = orgFoldKeys(d);
    st.collapsedFor = d.name;
    st.collapsed = new Set(d.groups.groups.filter((g) => !foldGet("org", keys.get(g.id), !g.collapsed)).map((g) => g.id));
  }
  const allFolded = (d) => d.groups.groups.length > 0 && d.groups.groups.every((g) => st.collapsed.has(g.id));
  function render(foldGroup) {
    // 2.15.0 进出移动、新建模式时，列表里新出现的插槽、勾选圈弹入（只在模式变化的那次重画播，不随每次勾选重播）
    const modeFlip = (st.mode || "") !== (st._rMode ?? "");
    st._rMode = st.mode || "";
    if (modeFlip) queueMicrotask(() => replayShown(list, "pa-mode-in", 320));
    let d;
    try {
      d = draft();
    } catch (e) {
      list.innerHTML = `<p class="pa-empty">${esc(e.message)}</p>`;
      return;
    }
    ensureCollapsed(d);
    picker.set(d.name);
    if (st.selected.size) {
      const ids = new Set(d.order.map((o) => o.identifier));
      for (const id of st.selected) if (!ids.has(id)) st.selected.delete(id);
    }
    const placing = !!st.mode;
    const top = list.scrollTop;
    // 1.7.5 双层分组提示
    const dups = placing || st.query || settings().mirrorIgnore?.[d.name] ? [] : d.dupEntryGroups();
    const dupBanner = dups.length ? dupBannerHtml(d, dups) : "";
    const fragments = placing || st.query ? [] : fragmentedGroups(d);
    const repairBanner = fragments.length ? `<div class="pa-card pa-group-repair"><p><b>检测到 ${fragments.length} 个分组被拆成多段</b></p><small>${esc(fragments.slice(0, 4).map((g) => `${g.name}（${g.parts} 段）`).join("、"))}${fragments.length > 4 ? " 等" : ""}。可以按已有归属收拢到各组首段，先预览再应用。</small><div class="pa-card-act"><button class="pa-btn pa-btn-s" data-repair-groups>归整分组</button></div></div>` : "";
    const tk = tkSync() && tkEach();
    // 2.12.15 切回这一页、草稿和显示条件都没变时不重建列表（大预设整列表重建要几十到上百毫秒，切页就卡一下）
    const sig = JSON.stringify([draftId(d), d.rev, currentPresetName(), placing, st.mode, st.query, st.searchBody, [...st.selected], [...(st.collapsed || [])], [...st.highlight], tk, dupBanner.length, repairBanner.length, settings().mirrorIgnore?.[d.name], d.cotManual, d.groupGate]);
    if (sig !== st.listSig || !list.firstElementChild) {
      st.listSig = sig;
      const opts = { mode: "organize", place: placing, inside: st.mode !== "newgroup", selected: (st.mode === "newgroup" || st.mode === "newentry") ? void 0 : st.selected, collapsed: st.collapsed, query: st.query, searchBody: st.searchBody, highlight: st.highlight, tk };
      const sections = typeof foldGroup === "string" && !st.query && list.querySelectorAll(`.pa-group[data-gid="${CSS.escape(foldGroup)}"]`);
      if (sections?.length) {
        // 同一组可能拆成多段，按原顺序只替换这些段。
        const tmp = document.createElement("div");
        tmp.innerHTML = renderList(d, { ...opts, onlyGroup: foldGroup });
        for (const section of sections) {
          const next = tmp.firstElementChild;
          section.replaceWith(next);
          readyTris(next);
        }
      } else {
        list.innerHTML = dupBanner + repairBanner + renderList(d, opts);
        readyTris(list);
      }
      list.scrollTop = top;
    }
    list.classList.toggle("pa-tk-on", tk);
    paintTkTotal(d);
    if (pane.id && (pane.preset !== d.name || !d.prompt(pane.id) || !wideEdit())) closePane();
    else markPaneRow();
    list.classList.toggle("pa-placing", placing);
    syncListMode();
    const n = st.selected.size;
    const creating = st.mode === "newgroup" || st.mode === "newentry";
    selbar.hidden = n === 0 || placing;
    movebar.hidden = st.mode !== "move";
    createpill.hidden = !creating;
    rootEl?.classList.toggle("pa-selecting", !selbar.hidden || !movebar.hidden || !createpill.hidden);
    const selNum = selbar.querySelector(".pa-selpill-n");
    if (selNum) selNum.textContent = String(n);
    const wholeOne = st.mode === "move" && st.keep.length === 1 && d.order.filter((o) => d.groupOf(o.identifier) === st.keep[0]).length === n;
    page.querySelector(".pa-move-n").textContent = wholeOne ? `移动「${d.group(st.keep[0])?.name || "分组"}」` : `移动 ${n} 条`;
    if (st.mode !== "move") st.mvSteps = 0;
    const mvUndo = movebar.querySelector("[data-mv=undo]");
    if (mvUndo) mvUndo.disabled = st.mode !== "move" || !st.mvSteps;
    if (creating) {
      createIn.placeholder = st.mode === "newgroup"
        ? (st.pendingPlace ? "输入分组名后点确定" : "分组名称 · 点列表选位置")
        : (st.pendingPlace ? "输入条目名后点确定" : "条目名称 · 点列表选位置");
    }
    list.classList.toggle("pa-move-has-topbtn", placing);
    page.querySelector("[data-tool=fold]").textContent = allFolded(d) ? "全部展开" : "全部折叠";
    if (st.highlight.size) {
      const first = list.querySelector(".pa-flash");
      scrollToView(first);
      setTimeout(() => {
        st.highlight.clear();
        list.querySelectorAll(".pa-flash").forEach((x) => x.classList.remove("pa-flash"));
      }, 1600);
    }
  }
  // 2.3.6 只改选中状态时不重建整个列表：直接改各行、各组的勾选样式和底栏
  function paintSel() {
    cancelGroupName?.();
    const d = draft();
    syncListMode();
    list.querySelectorAll(".pa-row[data-id]").forEach((r) => r.classList.toggle("pa-sel", st.selected.has(r.dataset.id)));
    const counts = new Map();
    for (const { identifier } of d.order) {
      const gid = d.groupOf(identifier);
      if (gid) counts.set(gid, (counts.get(gid) ?? true) && st.selected.has(identifier));
    }
    list.querySelectorAll(".pa-group[data-gid]:not(.pa-gempty-box)").forEach((sec) => {
      const gid = sec.dataset.gid;
      const all = !!counts.get(gid);
      sec.classList.toggle("pa-gsel", all);
      sec.querySelector(":scope > .pa-ghead [data-act=gselect]")?.setAttribute("aria-pressed", String(all));
    });
    const n = st.selected.size;
    selbar.hidden = n === 0;
    rootEl?.classList.toggle("pa-selecting", !selbar.hidden);
    const selNum = selbar.querySelector(".pa-selpill-n");
    if (selNum) selNum.textContent = String(n);
    if (!n) return;
    const vis = visibleRows();
    const allSel = vis.length && vis.every((id) => st.selected.has(id));
    selbar.querySelector('[data-sel="all"]').textContent = allSel ? "全不选" : "全选";
  }
  // 手机的「整理」沿用原来的多选和拖动。未选中任何条目时也能拖动，选位置时让位给移动或新建。
  function syncListMode() {
    if (st.mode || !st.selected.size) cancelGroupName?.();
    if (!narrow.matches || st.mode) st.sorting = false;
    const mobile = narrow.matches && !st.mode;
    const sorting = mobile && (st.sorting || st.selected.size > 0);
    list.classList.toggle("pa-org-read", mobile && !sorting);
    list.classList.toggle("pa-org-sort", sorting);
    if (page.hidden) return;
    modeBtn.hidden = !mobile;
    if (modeBtn.getAttribute("aria-pressed") === String(sorting)) return;
    modeBtn.setAttribute("aria-pressed", String(sorting));
    modeBtn.textContent = sorting ? "完成" : "整理";
  }
  panelListen(narrow, "change", syncListMode);
  modeBtn.addEventListener("click", () => {
    st.sorting = !list.classList.contains("pa-org-sort");
    st.selected.clear();
    paintSel();
  });
  // 只在名称区计时，不抢开关、滚动或拖动手柄。松手后补发的 click 不能再取消刚才的勾选。
  let press = null, suppressTap = false;
  const cancelPress = () => { clearTimeout(press?.timer); press = null; };
  const cancelSwipe = () => {
    if (!press) return;
    suppressTap = true;
    cancelPress();
  };
  panelListen(window, "pointerdown", () => { cancelPress(); suppressTap = false; }, true);
  list.addEventListener("pointerdown", (e) => {
    if (!list.classList.contains("pa-org-read") || e.button !== 0 || !e.isPrimary) return;
    const row = e.target.closest(".pa-namebox")?.closest(".pa-row[data-id]");
    if (!row) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      press = null;
      if (!list.contains(row) || page.hidden || rootEl.hidden || !list.classList.contains("pa-org-read")) return;
      suppressTap = true;
      const y = row.getBoundingClientRect().top;
      st.sorting = true;
      st.selected.add(row.dataset.id);
      paintSel();
      // 左右控件换位后长名称可能多折一行，手指下的条目留在原处。
      list.scrollTop += row.getBoundingClientRect().top - y;
    }, 420) };
  });
  panelListen(window, "pointermove", (e) => {
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) cancelSwipe();
  }, true);
  panelListen(window, "pointerup", cancelPress, true);
  panelListen(window, "pointercancel", cancelPress, true);
  panelListen(window, "blur", cancelPress);
  list.addEventListener("scroll", cancelSwipe, { passive: true });
  list.addEventListener("contextmenu", (e) => {
    if (narrow.matches && e.target.closest(".pa-row .pa-namebox")) e.preventDefault();
  });
  list.addEventListener("click", (e) => {
    if (!suppressTap || !e.detail) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // 2.12.6 token 数：页签行右侧是生效条目的合计；数字陆续数出来时就地改，不重画列表。2.12.8 开关是「● 共 N tk」那个按钮
  function paintTkTotal(d) {
    if (page.hidden) return;
    const sum = tkPresetTotal(d);
    tkPaintBar("共", sum, "开着的条目合计，不含聊天记录等系统位置");
  }
  function paintTk() {
    let d;
    try { d = draft(); } catch { return; }
    paintTkTotal(d);
    if (!list.classList.contains("pa-tk-on")) return;
    d.withReadIndex(() => {
      const en = new Map(d.order.map((x) => [x.identifier, x.enabled !== false]));
      list.querySelectorAll(".pa-row[data-id] > .pa-tk").forEach((x) => {
        const id = x.parentElement.dataset.id;
        if (d.isMarker(id) || !String(d.prompt(id)?.content || "").trim()) return;
        const t = tkFmt(tkOfEntry(d, id));
        if (x.textContent !== t) x.textContent = t;
      });
      const heads = list.querySelectorAll(".pa-ghead > .pa-gtk");
      const blocks = heads.length ? new Map(d.blocks().filter((k) => k.groupId).map((k) => [`${k.groupId}\u0001${k.ids.at(-1) || ""}`, k])) : null;
      heads.forEach((x) => {
        const head = x.parentElement, b = blocks.get(`${head.dataset.gid}\u0001${head.dataset.last}`);
        if (!b) return;
        const t = tkFmt(tkSumOf(d, b.ids, (i) => en.get(i)));
        if (x.textContent !== t) x.textContent = t;
      });
    });
  }
  function tkToggle() {
    settings().tkEach = !tkEach();
    saveSettings();
    render();
  }
  // 删除选中的预设（由预设选择器卡片内的「删除预设…」触发）
  async function deletePresetsList(pick) {
    if (!pick?.length) return false;
    const done = [], fail = [];
    for (const x of pick) {
      try {
        await quiesceDraft(x.name);
        await deletePresetFile(x.name);
        done.push(x.name);
      } catch (e) {
        fail.push(`${x.name}：${e.message}`);
      }
    }
    if (done.includes(focusPreset())) setFocusPreset(currentPresetName());
    if (done.length) toast(done.length === 1 ? `已删除预设「${done[0]}」，可在「清理 → 最近删除」恢复` : `已删除 ${done.length} 个预设，可在「清理 → 最近删除」恢复`, "success");
    if (fail.length) toast("没删掉：" + fail.join("；"), "error");
    return true;
  }
  // 页签行的眼睛改了设置之后
  const tkRepaint = () => render();
  const offTk = tkSubscribe(() => { if (draftViewVisible(page)) paintTk(); });
  const visibleRows = () => [...list.querySelectorAll(".pa-row[data-id]")].filter((r) => !r.closest(".pa-collapsed")).map((r) => r.dataset.id);
  const ordered = () => {
    const d = draft();
    return d.sortByOrder([...st.selected]);
  };
  // 纸卡滑位：条目/分组排序后的轻量位移过渡（大列表或减少动态时跳过）
  // 2.15.0 改用公共的 glide：分组和组内的行不再叠加位移，新出现的行淡入
  const glideList = (fn) => glide(list, ".pa-row[data-id], .pa-group[data-gid]", (n) => n.dataset.id ? `r:${n.dataset.id}` : `g:${n.dataset.gid}`, fn);
  // gid：放进哪个组；null＝放在组外（整组选中的分组保持成组）
  function doMove(where, gid, label = "移动") {
    const d = draft();
    const ids = ordered();
    glideList(() => {
      mutate(d, label, (x) => x.place(ids, where, gid, { keep: st.keep }));
      st.mode = null;
      st.keep = [];
      st.selected.clear();
      if (gid) setOpen(d, gid, true);
      flash(ids);
      render();
    });
    toast(`已移动 ${ids.length} 条`, "success");
  }
  function flash(ids) {
    ids.forEach((i) => st.highlight.add(i));
  }
  function showGroup(gid) {
    setOpen(draft(), gid, true);
    render();
    scrollToView(list.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
  }
  function startNewGroup() {
    st.newName = "";
    st.pendingPlace = null;
    st.mode = "newgroup";
    createIn.value = "";
    render();
  }
  function startNewEntry() {
    st.newName = "";
    st.pendingPlace = null;
    st.mode = "newentry";
    createIn.value = "";
    render();
  }
  function commitNewGroup(m) {
    const name = createIn.value.trim();
    if (!name) {
      st.pendingPlace = m || st.pendingPlace;
      render();
      softFocus(createIn);
      toast(st.pendingPlace ? "已选好位置，请输入分组名称" : "请输入分组名称");
      return;
    }
    const d = draft();
    const target = m || st.pendingPlace;
    const anchor = target ? ((placeOf(d, target).where.index === 0) ? "" : placeOf(d, target).where.after) : (d.order.length ? d.order[d.order.length - 1].identifier : "");
    let gid = null;
    mutate(d, `新建分组「${name}」`, (x) => { gid = x.createEmptyGroup(name, anchor); });
    toast(`已新建分组「${name}」`, "success");
    st.mode = null;
    st.pendingPlace = null;
    createIn.value = "";
    showGroup(gid);
  }
  function commitNewEntry(m) {
    const name = createIn.value.trim();
    if (!name && m) {
      st.pendingPlace = m;
      render();
      softFocus(createIn);
      toast("已选好位置，请输入条目名称");
      return;
    }
    const finalName = name || "新条目";
    const d = draft();
    const target = m || st.pendingPlace;
    let where = { index: d.order.length };
    let gid = null;
    if (target) {
      const p = placeOf(d, target);
      where = p.where;
      gid = p.gid ?? null;
    }
    const blank = { name: finalName, content: "", role: "system", injection_position: 0, injection_depth: 4, injection_order: 100 };
    let id = null;
    mutate(d, `新建条目「${finalName}」`, (x) => {
      [id] = x.insertPrompts([{ prompt: { identifier: uid(), system_prompt: false, marker: false, injection_trigger: [], forbid_overrides: false, ...blank }, enabled: true }], where, gid);
    });
    st.mode = null;
    st.pendingPlace = null;
    createIn.value = "";
    st.selected.clear();
    const g = d.groupOf(id);
    if (g) setOpen(d, g, true);
    flash([id]);
    render();
    toast(`已新建「${finalName}」`, "success");
    if (wideEdit()) openPane(getDraft(d.name), id);
  }
  createpill.addEventListener("click", (e) => {
    const cr = e.target.closest("[data-cr]")?.dataset.cr;
    if (cr === "cancel") {
      st.mode = null;
      st.pendingPlace = null;
      createIn.value = "";
      return render();
    }
    if (cr === "ok") {
      if (st.mode === "newgroup") return commitNewGroup(null);
      if (st.mode === "newentry") return commitNewEntry(null);
    }
  });
  createIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (st.mode === "newgroup") commitNewGroup(null);
      else if (st.mode === "newentry") commitNewEntry(null);
    } else if (e.key === "Escape") {
      e.preventDefault();
      st.mode = null;
      st.pendingPlace = null;
      createIn.value = "";
      render();
    }
  });
  function applyGroupTri(gid, target) {
    const d = draft();
    const cur = d.groupTriState(gid);
    if (target === cur) {
      patchSwitch({ kind: "group", gid });
      return;
    }
    if (target === "mid" && cur === "all" && !d.hasGroupSnap(gid)) {
      patchSwitch({ kind: "group", gid });
      toast("暂无自定义开关快照，可先手动调整组内条目");
      return;
    }
    patchNext = { kind: "group", gid };
    const label = target === "off" ? "分组全关" : target === "all" ? "分组全开" : "分组恢复自定义";
    mutate(d, label, (x) => x.setGroupTriState(gid, target));
  }
  // 2.12.20 点胶囊任意位置循环：有自定义组合时 自定义 → 全开 → 全关 → 自定义；没有时 全开 ⇄ 全关
  function triNext(d, gid) {
    const cur = d.groupTriState(gid);
    const mixed = cur === "off" && d.order.some((o) => d.groupOf(o.identifier) === gid && o.enabled === false);
    const hasMid = cur === "mid" || mixed || d.hasGroupSnap(gid);
    if (!hasMid) return cur === "all" ? "off" : "all";
    return cur === "mid" ? "all" : cur === "all" ? "off" : "mid";
  }
  list.addEventListener("click", async (e) => {
    if (e.target.closest("[data-repair-groups]")) return repairGroups(draft());
    if (e.target.closest("[data-act=qbody]")) {
      st.searchBody = !st.searchBody;
      return render();
    }
    if (e.target.closest("[data-dup=keep]")) {
      if (!settings().mirrorIgnore || typeof settings().mirrorIgnore !== "object") settings().mirrorIgnore = {};
      settings().mirrorIgnore[draft().name] = true;
      saveSettings();
      toast("这个预设里的 entryGrouping 保留，不再提示；麦当劳保存时也不再动它", "success");
      return render();
    }
    if (e.target.closest("[data-dup=fix]")) {
      if (settings().mirrorIgnore) delete settings().mirrorIgnore[draft().name];
      const d = draft();
      const n = d.dupEntryGroups().length;
      mutate(d, "去掉重复的分组", (x) => {
        const dupKeys = new Set(x.dupEntryGroups().map((g) => `${g.id}|${g.name}`));
        const eg = x.preset.extensions.entryGrouping.filter((g) => !g || !dupKeys.has(`${g.id}|${g.name}`));
        if (eg.length) x.preset.extensions.entryGrouping = eg;
        else delete x.preset.extensions.entryGrouping;
      });
      if (!settings().mirrorFixed || typeof settings().mirrorFixed !== "object") settings().mirrorFixed = {};
      settings().mirrorFixed[d.name] = Date.now();
      watchMirrorWrites();
      saveSettings();
      toast(`已去掉 ${n} 个重复的分组`, "success");
      return;
    }
    const d = draft();
    const actEl = e.target.closest("[data-act]");
    const act = actEl?.dataset.act;
    const rowEl = e.target.closest(".pa-row");
    const head = e.target.closest(".pa-ghead");
    if (act === "drag" || act === "gdrag") return;
    if (e.target.closest(".pa-switch") && act !== "toggle" && act !== "gtoggle") return;
    if (act === "toggle") {
      patchNext = { kind: "row", id: rowEl.dataset.id };
      mutate(d, "开关", (x) => x.setEnabled([rowEl.dataset.id], actEl.checked));
      return;
    }
    if (act === "peek") {
      e.stopPropagation();
      return peek(d, rowEl.dataset.id);
    }
    if (st.mode && act === "collapse" && head) {
      const gid = head.dataset.gid, opening = st.collapsed.has(gid);
      return foldMotion(head.closest(".pa-group"), opening, () => { setOpen(d, gid, opening); render(gid); }, () => list.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
    }
    if (st.mode) {
      const m = placeFromClick(d, e, st.mode !== "newgroup");
      if (!m) return;
      if (st.mode === "newgroup") return commitNewGroup(m);
      if (st.mode === "newentry") return commitNewEntry(m);
      if (m.at === "row" && st.selected.has(m.id)) return toast("不能移到自身之后");
      if (m.at === "block" && m.id) {
        const b = d.blocks().find((x) => x.ids.includes(m.id));
        if (b?.ids.every((i) => st.selected.has(i))) return toast("不能移到自身之后");
      }
      const p = placeOf(d, m);
      return doMove(p.where, p.gid, m.at === "block" ? "移到组后" : m.at === "gstart" ? "移入分组" : m.at === "top" ? "移到最前" : "移动");
    }
    if (head) {
      const gid = head.dataset.gid;
      if (act === "collapse" || !act) {
        const opening = st.collapsed.has(gid);
        return foldMotion(head.closest(".pa-group"), opening, () => { setOpen(d, gid, opening); render(gid); }, () => list.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
      }
      if (act === "gtoggle") return applyGroupTri(gid, triNext(d, gid));
      if (act === "gmenu") return groupMenu(d, gid);
      if (act === "gselect") {
        const ids = d.order.filter((o) => d.groupOf(o.identifier) === gid).map((o) => o.identifier);
        const all = ids.every((i) => st.selected.has(i));
        ids.forEach((i) => all ? st.selected.delete(i) : st.selected.add(i));
        return paintSel();
      }
      return;
    }
    if (rowEl) {
      const id = rowEl.dataset.id;
      if (list.classList.contains("pa-org-read")) return peek(d, id);
      st.selected.has(id) ? st.selected.delete(id) : st.selected.add(id);
      paintSel();
    }
  });
  const syncOrgClr = () => { const c = page.querySelector('[data-tool="searchclear"]'); if (c) c.hidden = !search.value; };
  onSearchInput(search, () => {
    syncOrgClr();
    if (!search.value.trim()) st.searchBody = false;
    st.query = search.value;
    render();
  });
  page.querySelector(".pa-toolbar").addEventListener("click", async (e) => {
    let t = e.target.closest("[data-tool]")?.dataset.tool;
    if (!t) return;
    const d = draft();
    if (t === "menu") {
      const r = await addMenu("工具", [
        { label: "智能分组", value: "smart" },
        { label: allFolded(d) ? "全部展开" : "全部折叠", value: "fold" }
      ], "导入", e.target.closest("button"), "预设、世界书、正则");
      if (!r) return;
      if (r.file) return importFile(r.file);
      t = r.value;
    }
    if (t === "import") {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ".json,application/json,text/plain";
      inp.onchange = () => { if (inp.files?.[0]) importFile(inp.files[0]); };
      inp.click();
      return;
    }
    if (t === "searchclear") {
      search.value = "";
      syncOrgClr();
      if (st.query) { st.query = ""; render(); }
      softFocus(search);
      return;
    }
    if (t === "search" || t === "searchclose") {
      const bar = page.querySelector(".pa-toolbar");
      const row = page.querySelector(".pa-findrow");
      const open = t === "search" && row.hidden;
      row.hidden = !open;
      bar.classList.toggle("pa-q-active", open);
      if (!open) {
        search.value = "";
        syncOrgClr();
        if (st.query) {
          st.query = "";
          render();
        }
      } else {
        syncOrgClr();
        softFocus(search);
      }
      return;
    }
    if (t === "add") {
      t = await pickBox("新建", [
        { label: "＋ 新建条目", value: "newentry" },
        { label: "＋ 新建分组", value: "newgroup" }
      ]);
      if (!t) return;
    }
    if (t === "newgroup") return startNewGroup();
    if (t === "newentry") return startNewEntry();
    if (t === "clickorder") {
      settings().keepClickOrder = !settings().keepClickOrder;
      saveSettings();
      toast(`多选排列：${settings().keepClickOrder ? "按点选先后" : "保持原顺序"}`);
      return render();
    }
    if (t === "fold") {
      const openAll = allFolded(d);
      const keys = orgFoldKeys(d);
      d.groups.groups.forEach((g) => setOpen(d, g.id, openAll, keys));
      render();
    }
    if (t === "smart") smartGroups(d);
  });
  movebar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-mv]")?.dataset.mv;
    if (a === "cancel") {
      if (st.mode === "move") st.selected.clear();
      st.mode = null;
      st.keep = [];
      st.mvSteps = 0;
      return render();
    }
    if (a === "abort") {
      const d = draft();
      while (st.mvSteps > 0 && d.history.length) {
        d.undo();
        st.mvSteps--;
      }
      emitChange(d.name);
      st.selected.clear();
      st.mode = null;
      st.keep = [];
      return render();
    }
    if (st.mode !== "move") return;
    if (a === "undo") {
      const d = draft();
      if (!st.mvSteps || !d.history.length) return;
      st.mvSteps--;
      glideList(() => { d.undo(); emitChange(d.name); render(); });
      return;
    }
    if (a === "top") doMove({ index: 0 }, null, "置顶");
    if (a === "end") doMove({ index: draft().order.length }, null, "移到最后");
    if (a === "up" || a === "down") {
      const ids = ordered();
      glideList(() => {
        const d = draft(), top = d.history[d.history.length - 1];
        mutate(d, "移动", (x) => x.moveStep(ids, a === "up" ? -1 : 1));
        if (d.history[d.history.length - 1] !== top) st.mvSteps = (st.mvSteps || 0) + 1;
        flash(ids);
        render();
      });
    }
  });
  selbar.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-sel]")?.dataset.sel;
    if (!a) return;
    const ids = ordered();
    if (a === "none") {
      st.sorting = false;
      st.selected.clear();
      return paintSel();
    }
    if (a === "all") {
      // 只选看得见的：折叠分组里的条目不选，免得接着「关闭」「删除」动到看不见的条目；已全选时再点为取消全选
      const vis = visibleRows();
      if (vis.length && vis.every((id) => st.selected.has(id))) st.selected.clear();
      else vis.forEach((id) => st.selected.add(id));
      return paintSel();
    }
    if (a === "more") {
      const moreItems = [
        { label: "复制", value: "copy" },
        { label: "移入分组", value: "intogroup" },
        { label: "移出分组", value: "ungroup" },
        { label: "按变量名排序", value: "sorttags" }
      ];
      if (st.query.trim() && ids.length === 1) moreItems.unshift({ label: "跳到位置", value: "locate" });
      moreItems.unshift({ label: "批量改名", value: "batchRename" });
      const v = await pickBox(`已选 ${ids.length} 条`, moreItems);
      if (!v) return;
      return selAction(v);
    }
    return selAction(a);
  });
  async function selAction(a) {
    const d = draft();
    const ids = ordered();
    if (a === "batchRename") return batchRename(d, ids);
    if (a === "newgroup") {
      const name = await new Promise((resolve) => {
        cancelGroupName?.();
        const pill = el(`<div class="pa-delpill pa-createpill pa-inline-createpill"><div class="pa-cp-row"><span class="pa-delpill-ico pa-create-ico" aria-hidden="true">${ICON.plus}</span><input class="pa-input pa-create-in" type="text" autocomplete="off" placeholder="分组名称（如：文风）" maxlength="60"><button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-cp="ok">确定</button><button type="button" class="pa-btn pa-btn-s pa-sq" data-cp="cancel" aria-label="取消">✕</button></div></div>`);
        // 两栏共用底部位置，直接替换，避免退场动画期间透出多选按钮。
        selbar.replaceWith(pill);
        const inp = pill.querySelector(".pa-create-in");
        const focusTimer = setTimeout(() => inp.focus(), 20);
        const finish = (v) => {
          clearTimeout(focusTimer);
          cancelGroupName = null;
          pill.replaceWith(selbar);
          resolve(v);
        };
        cancelGroupName = () => finish(null);
        pill.addEventListener("click", (ev) => {
          const act = ev.target.closest("[data-cp]")?.dataset.cp;
          if (act === "cancel") return finish(null);
          if (act === "ok") {
            const v = (inp.value || "").trim();
            if (!v) { toast("请先输入分组名称"); inp.focus(); return; }
            finish(v);
          }
        });
        inp.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape") { ev.stopPropagation(); finish(null); }
          if (ev.key === "Enter") {
            ev.preventDefault();
            const v = (inp.value || "").trim();
            if (!v) { toast("请先输入分组名称"); return; }
            finish(v);
          }
        });
      });
      if (!name) return;
      let gid = null;
      mutate(d, "建成分组", (x) => { gid = x.createGroup(name, ids, { keepClickOrder: settings().keepClickOrder }); });
      st.selected.clear();
      flash(ids);
      toast(`已建成分组「${name}」`, "success");
      return showGroup(gid);
    }
    if (a === "intogroup") {
      const groups = d.groups.groups.filter((g) => !d.isEmptyGroup(g.id) || g.anchor !== void 0).map((g) => ({ label: g.name, sub: `${d.order.filter((o) => d.groupOf(o.identifier) === g.id).length} 条`, value: g.id }));
      groups.push({ label: "＋ 新建分组", value: "__new" });
      const gid = await pickBox("移入分组", groups, { hint: "条目排在组内最后" });
      if (!gid) return;
      if (gid === "__new") return selAction("newgroup");
      mutate(d, "移入分组", (x) => x.moveIntoGroup(ids, gid, { keepClickOrder: settings().keepClickOrder }));
      st.selected.clear();
      flash(ids);
      setOpen(d, gid, true);
      return render();
    }
    if (a === "sorttags") {
      await sortTagsDialog(d, ids);
      return render();
    }
    if (a === "locate") {
      const targetId = ids[0];
      if (!targetId) return;
      const gid = d.groupOf(targetId);
      if (gid) setOpen(d, gid, true);
      st.query = "";
      st.searchBody = false;
      search.value = "";
      const bar = page.querySelector(".pa-toolbar");
      const qrow = page.querySelector(".pa-findrow");
      if (qrow) qrow.hidden = true;
      bar?.classList.remove("pa-q-active");
      st.selected.clear();
      flash([targetId]);
      render();
      requestAnimationFrame(() => {
        const elRow = list.querySelector(`.pa-row[data-id="${CSS.escape(targetId)}"]`);
        elRow?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    if (a === "moveto") {
      st.mode = "move";
      st.keep = d.groups.groups
        .filter((g) => {
          const mem = d.order.filter((o) => d.groupOf(o.identifier) === g.id).map((o) => o.identifier);
          return mem.length > 0 && mem.every((id) => st.selected.has(id));
        })
        .map((g) => g.id);
      return render();
    }
    if (a === "on" || a === "off") {
      mutate(d, a === "on" ? "批量开启" : "批量关闭", (x) => x.setEnabled(ids, a === "on"));
      return paintSel();
    }
    if (a === "copy") {
      if (ids.some((id) => d.isMarker(id))) return toast("系统位置条目（如聊天记录、角色描述）不能复制", "warning");
      let made = [];
      mutate(d, `复制 ${ids.length} 条`, (x) => {
        for (const id of [...ids].reverse()) {
          const p = x.prompt(id);
          const on = x.order.find((o) => o.identifier === id)?.enabled !== false;
          made.push(...x.insertPrompts([{ prompt: { ...clone(p), identifier: uid(), name: `${p.name || id}（副本）` }, enabled: on }], { after: id }, x.groupOf(id)));
        }
      });
      st.selected.clear();
      flash(made);
      toast(`已复制 ${made.length} 条`, "success");
      return render();
    }
    if (a === "ungroup") {
      mutate(d, "移出分组", (x) => x.removeFromGroup(ids));
      return;
    }
    if (a === "delete") {
      if (ids.some((id) => d.isMarker(id))) return toast("选中的条目包含系统位置条目（如聊天记录、角色描述），不能删除", "warning");
      for (const id of ids) {
        const p = d.prompt(id);
        if (p) {
          const on = d.order.find((o) => o.identifier === id)?.enabled !== false;
          trashAdd("entry", p.name || id, { preset: d.name, prompt: clone(p), enabled: on, groupId: d.groupOf(id) || null }, `预设「${d.name}」`);
        }
      }
      mutate(d, "删除", (x) => x.deletePrompts(ids));
      st.selected.clear();
      toast(`已删除 ${ids.length} 条，可在「清理 → 最近删除」恢复`, "success");
      return render();
    }
  }
  async function groupMenu(d, gid) {
    const g = d.group(gid);
    if (d.isEmptyGroup(gid)) {
      const v2 = await pickBox(`分组「${g?.name}」`, [{ label: "重命名", value: "rename" }, { label: "删除空分组", value: "dissolve", danger: true, holdDelete: true }]);
      if (v2 === "rename") {
        const name = await promptBox("分组名称", g.name);
        if (name) mutate(d, "重命名分组", (x) => x.renameGroup(gid, name));
      }
      if (v2 === "dissolve") mutate(d, "删除空分组", (x) => x.dissolveGroup(gid));
      return;
    }
    const parts = d.blocks().filter((b) => b.groupId === gid).length;
    const items = [
      { label: "重命名", value: "rename" },
      { label: "批量改组内条目名", value: "batchRename" },
      { label: "移动整组", value: "move" }
    ];
    if (parts > 1) items.push({ label: `合并分散的 ${parts} 段`, value: "gather" });
    items.push({ label: "解散分组", sub: "条目保留在原位置", value: "dissolve", danger: true, holdDelete: true });
    const v = await pickBox(`分组「${g?.name}」`, items);
    if (v === "batchRename") return batchRename(d, d.order.filter(o => d.groupOf(o.identifier) === gid).map(o => o.identifier));
    if (!v) return;
    if (v === "rename") {
      const name = await promptBox("分组名称", g.name);
      if (name) mutate(d, "重命名分组", (x) => x.renameGroup(gid, name));
    }
    if (v === "move") {
      st.selected = new Set(d.order.filter((o) => d.groupOf(o.identifier) === gid).map((o) => o.identifier));
      st.keep = [gid];
      st.mode = "move";
      render();
    }
    if (v === "gather") return repairGroups(d, gid);
    if (v === "dissolve") mutate(d, "解散分组", (x) => x.dissolveGroup(gid));
  }
  // 新建条目：2.12.17 直接打开编辑窗（光标在名称框），点「保存」才写入；放在选中的那条后面（没选就放最后）
  async function newEntry() {
    const d = draft();
    const sel = ordered();
    const after = sel.length ? sel[sel.length - 1] : null;
    const blank = { name: "", content: "", role: "system", injection_position: 0, injection_depth: 4, injection_order: 100 };
    const r = await editEntrySheet(blank, { title: "新建条目", hint: after ? `保存后放在「${d.prompt(after)?.name || after}」后面。` : "保存后放在最后。", focusName: true });
    if (!r || typeof r !== "object") return;
    const dd = getDraft(d.name);
    const f = entryChanges(blank, r) || {};
    const name = String(r.name || "").trim() || "新条目";
    const at = after && dd.prompt(after) ? after : null;
    let id = null;
    mutate(dd, `新建条目「${name}」`, (x) => {
      const where = at ? { after: at } : { index: x.order.length };
      [id] = x.insertPrompts([{ prompt: { identifier: uid(), system_prompt: false, marker: false, injection_trigger: [], forbid_overrides: false, ...blank, ...f, name }, enabled: true }], where, at ? x.groupOf(at) : null);
    });
    st.selected.clear();
    const g = dd.groupOf(id);
    if (g) setOpen(dd, g, true);
    flash([id]);
    render();
    toast(`已新建「${name}」`, "success");
    if (wideEdit()) openPane(getDraft(d.name), id);
  }
  // 2.12.17 编辑窗、编辑栏里的「复制」「删除」（系统位置条目没有）。cur：编辑框里现在填的值，复制时带上没保存的修改
  function copyEntry(d, id, cur = null) {
    const dd = getDraft(d.name);
    const p = dd.prompt(id);
    if (!p) { toast("条目已不存在", "warning"); return null; }
    const ch = cur ? entryChanges(p, cur) || {} : {};
    let made = null;
    mutate(dd, "复制条目", (x) => {
      const on = x.order.find((o) => o.identifier === id)?.enabled !== false;
      const base = { ...clone(p), ...ch };
      [made] = x.insertPrompts([{ prompt: { ...base, identifier: uid(), name: `${base.name || id}（副本）` }, enabled: on }], { after: id }, x.groupOf(id));
    });
    flash([made]);
    render();
    toast("已复制，放在原条目后面", "success");
    return made;
  }
  async function deleteEntry(d, id) {
    const dd = getDraft(d.name);
    const p = dd.prompt(id);
    if (!p) return false;
    const on = dd.order.find((o) => o.identifier === id)?.enabled !== false;
    trashAdd("entry", p.name || id, { preset: d.name, prompt: clone(p), enabled: on, groupId: dd.groupOf(id) || null }, `预设「${d.name}」`);
    mutate(getDraft(d.name), "删除条目", (x) => x.deletePrompts([id]));
    st.selected.delete(id);
    render();
    toast(`已删除「${p.name || id}」，可在「清理 → 最近删除」恢复`, "success");
    return true;
  }
  // 2.7.2 宽屏（≥1000px）在右侧编辑栏里编辑，列表不被遮住；手机仍用弹窗
  const paneEl = page.querySelector(".pa-editpane");
  let pane = { id: null, preset: null, form: null };
  const wideEdit = () => matchMedia("(min-width: 1000px)").matches;
  function markPaneRow() {
    list.querySelectorAll(".pa-row.pa-editing").forEach((r) => r.classList.remove("pa-editing"));
    if (pane.id) list.querySelector(`.pa-row[data-id="${CSS.escape(pane.id)}"]`)?.classList.add("pa-editing");
  }
  function closePane() {
    // 光标在编辑栏里时，关闭后回到这一条的「查看或编辑」按钮，键盘操作不断开
    const back = paneEl.contains(document.activeElement) ? pane.id : null;
    pane = { id: null, preset: null, form: null };
    paneEl.hidden = true;
    paneEl.replaceChildren();
    page.classList.remove("pa-edit-open");
    markPaneRow();
    if (back) list.querySelector(`.pa-row[data-id="${CSS.escape(back)}"] [data-act="peek"]`)?.focus({ preventScroll: true });
  }
  async function openPane(d, id, { force = false } = {}) {
    if (!force && pane.form?.dirty() && pane.id !== id && !await confirmBox("放弃未保存的修改", `「${paneEl.querySelector(".pa-editpane-head b")?.textContent || ""}」的修改尚未保存。`, "放弃修改", true, "继续编辑")) return;
    const p = d.prompt(id);
    if (!p) return closePane();
    const marker = d.isMarker(id);
    const form = entryForm(p, { marker, searchQuery: st.query.trim() });
    pane = { id, preset: d.name, form };
    paneEl.innerHTML = `<div class="pa-editpane-head"><b></b><button class="pa-icon-btn" data-ep="x" aria-label="关闭编辑栏" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="pa-editpane-body"></div>
      <div class="pa-editpane-foot">${marker ? "" : '<button class="pa-btn pa-btn-danger-soft pa-ep-del pa-hdel" data-ep="del" data-hdel="soft">删除</button><button class="pa-btn" data-ep="copy" title="把现在填的内容另存一条，放在这条后面">复制</button>'}<button class="pa-btn" data-ep="close">取消</button><button class="pa-btn pa-btn-primary" data-ep="save">保存</button></div>`;
    paneEl.querySelector(".pa-editpane-head b").textContent = p.name || id;
    paneEl.querySelector(".pa-editpane-body").append(form.body);
    paneEl.hidden = false;
    page.classList.add("pa-edit-open");
    markPaneRow();
  }
  function savePane() {
    const dd = getDraft(pane.preset);
    const cur = dd?.prompt(pane.id);
    if (!cur) {
      toast("条目已不存在，未保存", "warning");
      return closePane();
    }
    const next = entryChanges(cur, pane.form.read());
    if (next) {
      const id = pane.id;
      mutate(dd, "编辑条目", (x) => Object.assign(x.prompt(id), next));
      toast("已保存", "success");
    }
    openPane(getDraft(pane.preset), pane.id, { force: true });
  }
  // ✕ 和 Esc：有没保存的修改时先问；「取消」直接放弃
  let paneAsking = false;
  paneEl.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-ep]")?.dataset.ep;
    if (a === "close") closePane();
    else if (a === "save") savePane();
    else if (a === "copy" && pane.id) {
      const made = copyEntry(getDraft(pane.preset), pane.id, pane.form.read());
      if (made) openPane(getDraft(pane.preset), made, { force: true });
    } else if (a === "del" && pane.id) {
      if (await deleteEntry(getDraft(pane.preset), pane.id)) closePane();
    }
    else if (a === "x") {
      if (paneAsking) return;
      if (pane.form?.dirty()) {
        paneAsking = true;
        const ok = await confirmBox("放弃未保存的修改", `「${paneEl.querySelector(".pa-editpane-head b")?.textContent || ""}」的修改尚未保存。`, "放弃修改", true, "继续编辑");
        paneAsking = false;
        if (!ok) return;
      }
      closePane();
    }
  });
  async function peek(d, id) {
    const p = d.prompt(id);
    if (!p) return;
    if (wideEdit()) return openPane(d, id);
    const marker = d.isMarker(id);
    const r = await editEntrySheet(p, { marker, searchQuery: st.query.trim(), onDelete: marker ? null : () => deleteEntry(d, id), onCopy: marker ? null : (cur) => !!copyEntry(d, id, cur) });
    if (!r || typeof r !== "object") return;
    // 弹窗开着时草稿可能被换过（切换预设、别处修改），按名称重新取
    const dd = getDraft(d.name);
    const cur = dd.prompt(id);
    if (!cur) return toast("条目已不存在，未保存", "warning");
    const next = entryChanges(cur, r);
    if (!next) return;
    mutate(dd, "编辑条目", (x) => Object.assign(x.prompt(id), next));
    toast("已保存", "success");
  }
  async function repairGroups(d, groupId) {
    const fragments = fragmentedGroups(d).filter((g) => !groupId || g.groupId === groupId);
    if (!fragments.length) return toast("没有需要归整的分散分组");
    const original = JSON.stringify(d.toPreset());
    const positions = new Map(d.order.map((o, i) => [o.identifier, i + 1]));
    const body = el(`<div><p class="pa-hint">按已有分组归属，把同组条目集中到该组首次出现的位置。保留组内先后、条目正文和开关。此操作会调整预设的条目顺序，请核对预览后应用；之后可撤销。</p>
      <div class="pa-sug">${fragments.map((g, i) => `<label class="pa-sug-item"><span class="pa-inline-check"><input type="checkbox" data-gather="${i}" checked></span><span class="pa-sug-main"><b>${esc(g.name)}</b><small>${g.parts} 段 · ${g.ids.length} 条 · 汇到「${esc(d.prompt(g.ids[0])?.name || g.ids[0])}」所在首段</small></span></label>`).join("")}</div>
      <div data-group-preview></div></div>`);
    const selected = () => fragments.filter((g, i) => body.querySelector(`[data-gather="${i}"]`).checked).map((g) => g.groupId);
    const paint = () => {
      const plan = planGroupGather(d, selected());
      body.querySelector("[data-group-preview]").innerHTML = `<p class="pa-hint">${plan.groups.length ? `将归整 ${plan.groups.length} 个分组，共 ${plan.groups.reduce((n, g) => n + g.ids.length, 0)} 条成员。` : "未选择分组，不会移动条目。"}只按已有归属归整；未分组条目不会被猜测归类。</p><details><summary>查看归整后的完整顺序（${plan.order.length} 条）</summary><ol class="pa-group-preview">${plan.order.map((o, i) => `<li data-preview-id="${esc(o.identifier)}"><b>${esc(d.prompt(o.identifier)?.name || o.identifier)}</b><small>${esc(d.group(d.groupOf(o.identifier))?.name || "未分组")} · 原第 ${positions.get(o.identifier)} 条 → 第 ${i + 1} 条 · ${o.enabled === false ? "关闭" : "开启"}</small></li>`).join("")}</ol></details>`;
      const apply = body.closest(".pa-sheet")?.querySelector(".pa-btn-primary");
      if (apply) apply.disabled = plan.groups.length === 0;
    };
    body.addEventListener("change", paint);
    const result = await sheet({ title: "归整分散分组", body, wide: true, noFocus: true, onMount: paint, actions: [{ label: "取消", value: null }, { label: "应用归整", kind: "primary", value: selected }] });
    if (!result?.length) return;
    if (focusPreset() !== d.name || getDraft(d.name) !== d || JSON.stringify(d.toPreset()) !== original) return toast("预设已变化，请重新预览归整", "warning");
    const plan = planGroupGather(d, result);
    if (!plan.groups.length) return;
    mutate(d, "归整分散分组", (x) => { findOrderList(x.preset).order = plan.order; });
    toast(`已归整 ${plan.groups.length} 个分组，可撤销`, "success");
    render();
  }
  async function smartGroups(d) {
    const fragments = fragmentedGroups(d);
    if (fragments.length) {
      const mode = await pickBox("智能分组", [
        { label: `归整分散的 ${fragments.length} 个分组`, sub: "按已有归属集中到各组首段，先预览再应用", value: "gather" },
        { label: "识别未分组条目并归入分组", sub: "识别分组标记，可移入已有分组或新建", value: "new" }
      ]);
      if (!mode) return;
      if (mode === "gather") return repairGroups(d);
    }
    const scan = groupingSuggestions(d), rows = [...scan.suggestions, ...scan.unassigned];
    if (!rows.length) return toast("当前没有待归组的条目");
    const original = JSON.stringify(d.toPreset());
    const positions = new Map(d.order.map((o, i) => [o.identifier, i + 1]));
    const rowHtml = (g, i) => {
      const target = g.targetGroupId ? `group:${g.targetGroupId}` : g.needsChoice ? "choose" : "new";
      return `<div class="pa-sug-item" data-grouping-row="${i}"><label class="pa-inline-check"><input type="checkbox" data-grouping-on="${i}" ${g.needsChoice ? "" : "checked"} aria-label="采用${esc(g.name)}的归组建议"></label><div class="pa-sug-main"><b>${esc(g.name)} · ${g.ids.length} 条</b><small title="${esc(g.reason)}">${esc(g.reason)}</small>
        <label>归入分组 <select class="pa-select" data-grouping-target="${i}"><option value="choose" ${target === "choose" ? "selected" : ""}>请选择目标</option><option value="new" ${target === "new" ? "selected" : ""}>＋ 新建分组</option>${d.groups.groups.map((group) => `<option value="group:${esc(group.id)}" ${target === `group:${group.id}` ? "selected" : ""}>${esc(group.name)}</option>`).join("")}</select></label>
        <input class="pa-input pa-input-s" data-grouping-name="${i}" value="${esc(g.name)}" maxlength="120" aria-label="新分组名称" ${target === "new" ? "" : "hidden"}>
        <details><summary>查看 ${g.ids.length} 条成员</summary><ul>${g.ids.map((id) => `<li>${esc(d.prompt(id)?.name || id)}</li>`).join("")}</ul></details></div></div>`;
    };
    const body = el(`<div><p class="pa-hint">识别分组标题、明确分类前缀和组内共用变量，可移入已有分组，也可新建。先核对目标与完整顺序；移入已有分组时会收拢该分组的分散成员，应用后可撤销。</p>
      ${scan.suggestions.length ? `<div class="pa-sug">${scan.suggestions.map(rowHtml).join("")}</div>` : '<p class="pa-hint">暂未识别出明确归属，下面仍可手动指定目标分组。</p>'}
      ${scan.unassigned.length ? `<details data-grouping-unassigned><summary>未识别归属的 ${scan.unassigned.length} 条（可手动指定）</summary><p class="pa-hint">默认保持未分组。选择目标后会勾选该条目，应用前仍可取消。</p><div class="pa-sug">${scan.unassigned.map((g, i) => rowHtml(g, i + scan.suggestions.length)).join("")}</div></details>` : ""}
      <div data-grouping-preview></div></div>`);
    let plan = null;
    const paint = () => {
      const choices = []; let invalid = false;
      rows.forEach((g, i) => {
        const target = body.querySelector(`[data-grouping-target="${i}"]`).value;
        const name = body.querySelector(`[data-grouping-name="${i}"]`);
        name.hidden = target !== "new";
        if (!body.querySelector(`[data-grouping-on="${i}"]`).checked) return;
        if (target === "choose" || target === "new" && !name.value.trim()) { invalid = true; return; }
        choices.push({ ids: g.ids, name: name.value.trim(), targetGroupId: target.startsWith("group:") ? target.slice(6) : null });
      });
      const preview = body.querySelector("[data-grouping-preview]");
      plan = null;
      try {
        if (invalid) throw new Error("请为已勾选的建议选择目标，并填写新分组名称");
        plan = planGroupingAssignments(d, choices);
        const names = new Map(plan.groups.groups.map((g) => [g.id, g.name]));
        preview.innerHTML = `<p class="pa-hint">将归组 ${plan.assignedIds.length} 条，新建 ${plan.newGroupIds.length} 个分组。未勾选的条目保留原有归属。</p><details><summary>查看应用后的完整顺序（${plan.order.length} 条）</summary><ol class="pa-group-preview">${plan.order.map((o, i) => `<li data-grouping-preview-id="${esc(o.identifier)}"><b>${esc(d.prompt(o.identifier)?.name || o.identifier)}</b><small>${esc(names.get(plan.groups.prompts[o.identifier]?.groupId) || "未分组")} · 原第 ${positions.get(o.identifier)} 条 → 第 ${i + 1} 条 · ${o.enabled === false ? "关闭" : "开启"}</small></li>`).join("")}</ol></details>`;
      } catch (e) { preview.textContent = e.message; }
      const apply = body.closest(".pa-sheet")?.querySelector(".pa-btn-primary");
      if (apply) apply.disabled = !plan?.assignedIds.length;
    };
    body.addEventListener("change", (e) => {
      if (e.target.matches("[data-grouping-target]")) body.querySelector(`[data-grouping-on="${e.target.dataset.groupingTarget}"]`).checked = e.target.value !== "choose";
      paint();
    });
    body.addEventListener("input", (e) => { if (e.target.matches("[data-grouping-name]")) paint(); });
    const result = await sheet({ title: "识别并归入分组", body, wide: true, noFocus: true, onMount: paint, actions: [{ label: "取消", value: null }, { label: "应用分组", kind: "primary", value: () => plan }] });
    if (!result?.assignedIds.length) return;
    if (focusPreset() !== d.name || getDraft(d.name) !== d || JSON.stringify(d.toPreset()) !== original) return toast("预设已变化，请重新识别分组", "warning");
    mutate(d, "识别并归入分组", (x) => { findOrderList(x.preset).order = result.order; x.groups = result.groups; });
    result.newGroupIds.forEach((id) => setOpen(d, id, false));
    toast(`已归组 ${result.assignedIds.length} 条，可撤销`, "success");
    render();
  }
  // ---- 拖动：条目左侧的把手拖条目；分组头左侧的把手拖整个分组
  // 2.12.25 移动 ≥ 5px 才真正进入拖动状态（变灰、出浮层），轻点把手没拖动不再把整条变灰；监听挂在 window 上避免松手漏收
  let drag = null;
  function startDrag(dr) {
    if (dr.started) return;
    dr.started = true;
    if (dr.group) dr.head?.closest(".pa-group")?.classList.add("pa-dragging");
    else dr.ids.forEach((i) => list.querySelector(`.pa-row[data-id="${CSS.escape(i)}"]`)?.classList.add("pa-dragging"));
    dr.ghost = el(`<div class="pa-ghost">${ICON.grip}<span>${esc(dr.label)}</span></div>`);
    page.append(dr.ghost);
    dr.line = el('<div class="pa-drop-line"></div>');
    list.append(dr.line);
    try { dr.h.setPointerCapture(dr.pid); } catch {}
    moveGhost(dr.x, dr.y);
    dr.raf = requestAnimationFrame(autoScroll);
  }
  const onDragMove = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      startDrag(drag);
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
  };
  const onDragUp = (e) => { if (drag && e.pointerId === drag.pid) endDrag(true); };
  const onDragCancel = (e) => { if (drag && (!e.pointerId || e.pointerId === drag.pid)) endDrag(false); };
  list.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".pa-handle");
    if (!h || st.mode) return;
    e.preventDefault();
    const d = draft();
    const head = h.closest(".pa-ghead");
    let ids, label, group = null;
    if (head) {
      group = head.dataset.gid;
      ids = d.order.filter((o) => d.groupOf(o.identifier) === group).map((o) => o.identifier);
      label = `分组「${d.group(group)?.name || ""}」`;
    } else {
      const id = h.closest(".pa-row").dataset.id;
      ids = st.selected.has(id) ? ordered() : [id];
      label = `${d.prompt(id)?.name || id}${ids.length > 1 ? ` 等 ${ids.length} 条` : ""}`;
    }
    drag = { h, head, ids, label, group, ghost: null, line: null, target: null, started: false, x0: e.clientX, y0: e.clientY, y: e.clientY, x: e.clientX, raf: 0, pid: e.pointerId };
    window.addEventListener("pointermove", onDragMove, { passive: false });
    window.addEventListener("pointerup", onDragUp);
    window.addEventListener("pointercancel", onDragCancel);
  });
  // 拖整个分组：只能落在分组之间或散条目之间
  function groupTarget(under, y, lr) {
    const d = draft();
    const sec = under?.closest?.(".pa-group");
    const loose = !sec && under?.closest?.(".pa-loose .pa-row");
    const box = sec || loose;
    if (!box || !list.contains(box) || sec?.dataset.gid === drag.group) return null;
    const r = box.getBoundingClientRect();
    const upper = y < r.top + r.height / 2;
    const lineY = (upper ? r.top - 3 : r.bottom + 3) - lr.top + list.scrollTop;
    if (loose) return { where: upper ? { before: loose.dataset.id } : { after: loose.dataset.id }, gid: null, lineY };
    const hd = sec.querySelector(".pa-ghead");
    const gid = hd.dataset.gid;
    if (upper) return { where: hd.dataset.first ? { before: hd.dataset.first } : d.afterEmpty(gid), gid: null, lineY };
    return { where: hd.dataset.last ? { after: hd.dataset.last } : { ...d.afterEmpty(gid), behind: gid }, gid: null, lineY };
  }
  function moveGhost(x, y) {
    drag.x = x;
    drag.y = y;
    const pr = page.getBoundingClientRect();
    drag.ghost.style.transform = `translate(12px, ${y - pr.top - 18}px)`;
    drag.ghost.style.visibility = "hidden";
    const under = document.elementFromPoint(x, y);
    drag.ghost.style.visibility = "";
    const lr = list.getBoundingClientRect();
    let target = null;
    let lineY = null;
    if (drag.group) {
      target = groupTarget(under, y, lr);
      lineY = target?.lineY ?? null;
    } else {
      const row = under?.closest?.(".pa-row");
      const head = under?.closest?.(".pa-ghead");
      if (row && list.contains(row) && !drag.ids.includes(row.dataset.id)) {
        const r = row.getBoundingClientRect();
        const after = y > r.top + r.height / 2;
        target = { where: after ? { after: row.dataset.id } : { before: row.dataset.id }, gid: draft().groupOf(row.dataset.id) };
        lineY = (after ? r.bottom : r.top) - lr.top + list.scrollTop;
      } else if (head && list.contains(head)) {
        // 组头上半＝放在这组前面（组外）；下半：展开着或空分组＝放进组内最前，折叠着＝这组后面（组外）
        const r = head.getBoundingClientRect();
        const box = head.closest(".pa-group").getBoundingClientRect();
        const upper = y < r.top + r.height / 2;
        const gid = head.dataset.gid;
        const empty = !head.dataset.first;
        const open = !head.closest(".pa-group").classList.contains("pa-collapsed");
        if (empty) {
          target = { where: draft().afterEmpty(gid), gid };
          lineY = r.bottom - lr.top + list.scrollTop;
        } else if (upper) {
          target = { where: { before: head.dataset.first }, gid: null };
          lineY = box.top - lr.top + list.scrollTop - 3;
        } else if (open) {
          target = { where: { before: head.dataset.first }, gid };
          lineY = r.bottom - lr.top + list.scrollTop;
        } else {
          target = { where: { after: head.dataset.last }, gid: null };
          lineY = box.bottom - lr.top + list.scrollTop + 3;
        }
      }
    }
    drag.target = target;
    if (lineY == null) drag.line.style.display = "none";
    else {
      drag.line.style.display = "block";
      drag.line.style.top = `${lineY - 1}px`;
    }
  }
  function autoScroll() {
    if (!drag) return;
    const r = list.getBoundingClientRect();
    const edge = 56;
    let dy = 0;
    if (drag.y < r.top + edge) dy = -Math.ceil((r.top + edge - drag.y) / 4);
    else if (drag.y > r.bottom - edge) dy = Math.ceil((drag.y - (r.bottom - edge)) / 4);
    if (dy) {
      list.scrollTop += dy;
      moveGhost(drag.x, drag.y);
    }
    drag.raf = requestAnimationFrame(autoScroll);
  }
  const endDrag = (commit) => {
    if (!drag) return;
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragUp);
    window.removeEventListener("pointercancel", onDragCancel);
    cancelAnimationFrame(drag.raf);
    drag.ghost?.remove();
    drag.line?.remove();
    list.querySelectorAll(".pa-dragging").forEach((n) => n.classList.remove("pa-dragging"));
    const { ids, target, group, started } = drag;
    drag = null;
    if (!started) return;
    if (!commit || !target) return render();
    const d = draft();
    if (group && !ids.length) {
      // 空分组：只改它跟在哪一条后面
      const w = target.where;
      const anchor = w.index === 0 ? "" : w.after !== void 0 ? w.after : (() => {
        const k = d.order.findIndex((o) => o.identifier === w.before);
        return k > 0 ? d.order[k - 1].identifier : "";
      })();
      mutate(d, "移动分组", (x) => {
        x.group(group).anchor = anchor;
      });
      return;
    }
    glideList(() => {
      mutate(d, group ? "移动分组" : "拖动", (x) => x.place(ids, target.where, target.gid, { keep: group ? [group] : [] }));
      flash(ids);
      render();
    });
  };
  // 拖动结束与移动事件由 window 监听（见上方 onDragMove/Up/Cancel）
  const paintTriEl = paintTri;
  // 2.3.6 单条开关、分组开关只改了开关状态：就地改这一行（或这一组）和计数，不重建整个列表
  let patchNext = null;
  function patchSwitch(p) {
    const d = draft();
    const en = new Map(d.order.map((x) => [x.identifier, x.enabled !== false]));
    if (p.kind === "group") {
      const off = d.groupOff(p.gid);
      const triState = d.groupTriState(p.gid);
      const blocks = d.blocks().filter((x) => x.groupId === p.gid);
      list.querySelectorAll(`.pa-group[data-gid="${CSS.escape(p.gid)}"]`).forEach((sec, idx) => {
        sec.classList.toggle("pa-goff", off);
        const b = blocks[idx] || blocks[0];
        const ids = b?.ids || [];
        const onN = ids.filter((i) => en.get(i)).length;
        paintTriEl(sec.querySelector(":scope > .pa-ghead [data-act=gtoggle]"), triState, onN, ids.length);
        const gtk = sec.querySelector(":scope > .pa-ghead > .pa-gtk");
        if (gtk) gtk.textContent = tkFmt(tkSumOf(d, ids, (i) => en.get(i)));
        sec.querySelectorAll(":scope > .pa-gbody > .pa-row[data-id]").forEach((row) => {
          const on = en.get(row.dataset.id);
          row.classList.toggle("pa-off", !on);
          const box = row.querySelector("[data-act=toggle]");
          if (box) box.checked = !!on;
        });
      });
      paintTkTotal(d);
      return true;
    }
    const row = list.querySelector(`.pa-row[data-id="${CSS.escape(p.id)}"]`);
    const b = d.blocks().find((x) => x.ids.includes(p.id));
    if (!row || !b) return false;
    row.classList.toggle("pa-off", !en.get(p.id));
    const box = row.querySelector("[data-act=toggle]");
    if (box) box.checked = en.get(p.id);
    const sec = row.closest(".pa-group");
    if (sec) {
      const onN = b.ids.filter((i) => en.get(i)).length;
      const gtk = sec.querySelector(":scope > .pa-ghead > .pa-gtk");
      if (gtk) gtk.textContent = tkFmt(tkSumOf(d, b.ids, (i) => en.get(i)));
      if (b.groupId) paintTriEl(sec.querySelector(":scope > .pa-ghead [data-act=gtoggle]"), d.groupTriState(b.groupId), onN, b.ids.length);
    }
    paintTkTotal(d);
    return true;
  }
  const off = onDraftChange((name, kind) => {
    const p = patchNext;
    patchNext = null;
    if (kind !== "status" && name === focusPreset() && draftViewVisible(page)) {
      if (p && kind === "content" && patchSwitch(p)) return;
      render();
    }
  });
  return { render: () => {
    picker.refresh();
    render();
  }, destroy: () => { cancelPress(); endDrag(false); off(); offTk(); }, tkToggle, tkRepaint, focusIds: (ids) => {
    const d = draft();
    ids.forEach((i) => {
      const g = d.groupOf(i);
      if (g) setOpen(d, g, true);
    });
    flash(ids);
    render();
  } };
}
