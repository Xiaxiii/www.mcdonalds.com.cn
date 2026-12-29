var repainting = false;
function repaint(node, html) {
  repainting = true;
  try {
    if (node.isConnected) node.outerHTML = html;
  } finally {
    repainting = false;
  }
}
// 2.12.17 缝后开关：三段「全关 | 按来源 | 全开」，现在是哪一种就亮哪一段；逐条改过、哪段都不是时都不亮（滑块淡出）
// 2.12.20 一行：左「缝后开启 n/N」，右滑动三段
function sutureEnableTools() {
  return `<div class="pa-tc-row pa-enablebar" data-enable-tools role="group" aria-label="本次缝合的开启状态">
    <span class="pa-tc-k" data-enable-count aria-live="polite"></span>
    <div class="pa-seg pa-seg-s" role="group" aria-label="缝后开关"><button type="button" data-enable="off" aria-pressed="false">全关</button><button type="button" data-enable="source" aria-pressed="false" title="每条恢复成来源里的开关状态">按来源</button><button type="button" data-enable="on" aria-pressed="false">全开</button></div></div>`;
}
function bindSutureEnableTools(body, items) {
  const tools = body.querySelector("[data-enable-tools]");
  const refresh = () => {
    const count = items.filter((it) => it.enabled).length;
    const now = count === items.length ? "on" : count === 0 ? "off" : items.every((it) => it.enabled === (it.srcEnabled !== false)) ? "source" : "";
    const edited = !now || now !== "source" && items.some((it) => it.enabled !== (it.srcEnabled !== false)) && count > 0 && count < items.length;
    body.querySelectorAll(".pa-items .pa-item").forEach((art) => { const inp = art.querySelector("[data-c=on]"); if (inp) art.classList.toggle("pa-item-off", !inp.checked); });
    tools.querySelector("[data-enable-count]").textContent = `缝后开启 ${count}/${items.length}${edited ? " · 已单改" : ""}`;
    tools.querySelectorAll("[data-enable]").forEach((b) => { const on = b.dataset.enable === now; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    const seg = tools.querySelector(".pa-seg");
    now ? seg.removeAttribute("data-none") : seg.setAttribute("data-none", "1");
    body.dispatchEvent(new CustomEvent("pa-enable-change"));
  };
  tools.addEventListener("click", (e) => {
    const k = e.target.closest("[data-enable]")?.dataset.enable;
    if (!k) return;
    for (const it of items) it.enabled = k === "on" ? true : k === "off" ? false : it.srcEnabled !== false;
    // 仅更新预览选择，不重算写法/思维链，也不改目标预设；确认缝合后才写入。
    body.querySelectorAll(".pa-items [data-c=on]").forEach((input) => {
      const it = items[Number(input.closest(".pa-item")?.dataset.i)];
      if (it) input.checked = it.enabled;
    });
    refresh();
  });
  body.addEventListener("change", (e) => {
    if (e.target.matches(".pa-items [data-c=on]")) refresh();
  });
  refresh();
}
// 2.12.20 条目头：左边旋转箭头 + 名称 + 一行安静状态，右边缝后开关；点头部在下面呼吸展开详情
// 2.12.22 展开按钮和开关并排放在头部里，不再把开关套进可点的头部（读屏、键盘各自能找到）
function sutureItemHead(i, open, name, sub, warnN, enabled) {
  return `<header class="pa-item-head"><button type="button" class="pa-item-tog" data-c="toggle" aria-expanded="${!!open}" aria-controls="pa-item-acc-${i}">${CARET_SVG}<span class="pa-item-t"><span class="pa-item-name">${esc(name)}</span><span class="pa-item-meta"><small class="pa-item-sub">${sub}</small>${warnN ? `<span class="pa-chip pa-chip-warn">提醒 ${warnN}</span>` : ""}</span></span></button><label class="pa-switch pa-item-on" title="缝后开启。不想缝这一条，请回到来源里取消选择"><input type="checkbox" data-c="on" aria-label="缝后开启「${esc(name)}」" ${enabled ? "checked" : ""}><i></i></label></header>`;
}
function bindItemAcc(box, items, onOpen) {
  box.addEventListener("click", (e) => {
    if (e.target.closest("input, .pa-item-on")) return;
    const head = e.target.closest(".pa-item-head");
    const tog = head?.querySelector(":scope > .pa-item-tog");
    if (!tog) return;
    const art = head.closest(".pa-item");
    const it = items[Number(art.dataset.i)];
    it.open = !it.open;
    art.classList.toggle("open", it.open);
    accSet(art.querySelector(":scope > .pa-acc"), it.open, tog);
    onOpen?.(art, it);
  });
}
var sutureQueryMem = {};
var sutureDefaultLayout = () => window.matchMedia?.("(max-width: 759px)").matches ? "switch" : "split";
function mountSuture(page, app) {
  const st = {
    srcType: "preset",
    srcPreset: null,
    srcWorld: null,
    fileDraft: null,
    // 2.6.1 文件来源的种类：preset / world / regex；world 时条目在 fileWorld
    fileKind: null,
    fileWorld: null,
    picked: /* @__PURE__ */ new Map(),
    // key -> {name, content, prompt, from}
    // 2.6.4 分组折叠：记展开了哪些组（按分组名，见 foldKeys），其余收起。2.6.5 存进设置（sutureFold），重新加载后保持最后一次的状态
    fold: /* @__PURE__ */ new Map(),
    dstFor: null,
    marker: null,
    newName: null,
    pasteN: 0,
    worldCache: /* @__PURE__ */ new Map(),
    // 1.6.0 目标可以是世界书
    dstType: "preset",
    dstWorld: null,
    wbDraft: null,
    wbMarker: null
  };
  // 2.8.0 两种布局：split 分栏（从、到同屏）；switch 切换（一次只显示一栏，顶部切换）
  // 2.12.16 没手动选过时按屏宽：窄屏（< 760px）切换、宽屏分栏
  const layout = () => {
    const v = settings().sutureLayout;
    return v === "switch" || v === "split" ? v : sutureDefaultLayout();
  };
  let side = "src";
  page.innerHTML = `
    <div class="pa-swbar" role="tablist" aria-label="来源与目标"><button type="button" role="tab" data-sw="src">从<small class="pa-sw-n"></small></button><button type="button" role="tab" data-sw="dst">到<small class="pa-sw-pos"></small></button></div>
    <div class="pa-suture pa-compact">
        <div class="pa-pane pa-src">
            <div class="pa-pane-head pa-fromto"><b class="pa-ft">从</b>
                <button class="pa-typebtn" data-st="srctype" type="button" aria-label="来源类型"><span>预设</span><i aria-hidden="true">▾</i></button>
                <div class="pa-src-pick"></div>
                <button class="pa-icon-btn pa-qbtn" data-st="srcsearch" aria-label="搜索来源条目" title="搜索条目">${ICON.search}</button>
                <button class="pa-icon-btn pa-src-menu" data-st="srcmenu" aria-label="更多操作" title="更多操作">${ICON.more}</button>
            </div>
            <div class="pa-findrow pa-qrow pa-morph-q" data-qside="src" hidden><div class="pa-morph-box"><svg class="pa-morph-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-find pa-morph-in" type="search" inputmode="search" enterkeyhint="search" autocorrect="off" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="搜索来源条目" aria-label="搜索来源条目"><button type="button" class="pa-morph-clr" data-qclr="src" aria-label="清空搜索" hidden>×</button></div><button type="button" class="pa-btn pa-btn-s pa-qx pa-morph-cancel" data-qx="src">取消</button></div>
            <div class="pa-src-stat" data-st="srcstat" hidden><span class="pa-src-cnt" data-src-cnt></span><button type="button" class="pa-src-tkbtn" data-st="srctk" aria-pressed="false" hidden><i class="pa-tkdot" aria-hidden="true"></i><span data-src-tk></span></button></div>
            <div class="pa-scroll pa-src-list"></div>
        </div>
        <div class="pa-splitter" role="separator" tabindex="0" aria-label="拖动调整两栏大小" title="拖动调整大小"><span></span></div>
        <div class="pa-pane pa-dst">
            <div class="pa-pane-head pa-fromto"><b class="pa-ft">到</b>
                <button class="pa-typebtn" data-st="dsttype" type="button" aria-label="目标类型"><span>预设</span><i aria-hidden="true">▾</i></button>
                <div class="pa-dst-picker"></div>
                <div class="pa-dst-wbslot" hidden></div>
                <button class="pa-icon-btn pa-qbtn" data-st="dstsearch" aria-label="搜索目标条目" title="搜索条目">${ICON.search}</button>
                <button class="pa-icon-btn" data-st="newgroup" aria-label="新建分组" title="新建分组">${ICON.plus}</button>
            </div>
            <div class="pa-findrow pa-qrow pa-morph-q" data-qside="dst" hidden><div class="pa-morph-box"><svg class="pa-morph-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="pa-input pa-find pa-morph-in" type="search" inputmode="search" enterkeyhint="search" autocorrect="off" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="搜索目标条目" aria-label="搜索目标条目"><button type="button" class="pa-morph-clr" data-qclr="dst" aria-label="清空搜索" hidden>×</button></div><button type="button" class="pa-btn pa-btn-s pa-qx pa-morph-cancel" data-qx="dst">取消</button></div>
            <div class="pa-scroll pa-dst-list"></div>
        </div>
    </div>
    <div class="pa-stitchbar pa-sbar">
        <div class="pa-stitch-info"><button class="pa-link pa-picked-n" data-st="picked" title="查看已选的条目">未选条目</button><div class="pa-where-row"><span class="pa-where">未选位置</span><button class="pa-aiplace" data-st="aiplace" type="button" hidden title="让 AI 看目标预设的目录，推荐放在哪">${ICON.spark}AI 推荐</button><button class="pa-aiplace" data-st="aiqueue" type="button" aria-label="继续下一组 AI 推荐" hidden></button></div></div>
        <button class="pa-btn pa-hdel" data-st="wbundo" data-hdel="soft" hidden>撤销</button>
        <button class="pa-btn" data-st="clear" title="清空已选的条目和缝合位置">清空</button>
        <button class="pa-btn pa-btn-primary" data-st="go" disabled>预览</button>
    </div>
    <div class="pa-ngbar pa-createpill pa-delpill" hidden>
        <span class="pa-delpill-ico pa-create-ico" aria-hidden="true">${ICON.plus}</span>
        <input type="text" class="pa-input pa-create-in pa-ng-in" data-st="nginput" placeholder="分组名称 · 点列表选位置" maxlength="40" autocomplete="off">
        <button type="button" class="pa-btn pa-btn-s pa-sq" data-st="ngcancel" aria-label="取消新建">✕</button>
    </div>`;
  const srcPick = page.querySelector(".pa-src-pick");
  const srcStat = page.querySelector('[data-st="srcstat"]');
  const srcCnt = page.querySelector("[data-src-cnt]");
  const srcTkBtn = page.querySelector('[data-st="srctk"]');
  const srcTkText = page.querySelector("[data-src-tk]");
  const srcList = page.querySelector(".pa-src-list");
  const dstList = page.querySelector(".pa-dst-list");
  const bar = page.querySelector(".pa-sbar");
  const swbar = page.querySelector(".pa-swbar");
  srcTkBtn?.addEventListener("click", () => {
    settings().tkEach = !tkEach();
    saveSettings();
    renderSrc();
  });
  function paintLayout() {
    const sw = layout() === "switch";
    sutureEl.classList.toggle("pa-sw", sw);
    sutureEl.dataset.sw = side;
    swbar.hidden = !sw;
    swbar.dataset.side = side;
    swbar.querySelectorAll("[data-sw]").forEach((b) => {
      const on = b.dataset.sw === side;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
  }
  function setSide(v) {
    const was = side;
    side = v;
    paintLayout();
    // 2.12.27 从 ⇄ 到：新的一栏从点的那一侧滑入
    if (was !== v && layout() === "switch") {
      const pane = (v === "src" ? srcList : dstList).closest(".pa-src, .pa-dst") || (v === "src" ? srcList : dstList);
      pane.style.setProperty("--pa-sec-dx", v === "dst" ? "14px" : "-14px");
      replay(pane, "pa-swenter", 320);
    }
  }
  swbar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sw]");
    if (b) setSide(b.dataset.sw);
  });
  const ngbar = page.querySelector(".pa-ngbar");
  const dstPicker = presetPicker(page.querySelector(".pa-dst-picker"), (name) => {
    st.marker = null;
    setFocusPreset(name);
  }, { label: "" });
  const target = () => getDraft(focusPreset());
  // ---- 上下（宽屏是左右）分区可以拖动调大小，记住比例
  const sutureEl = page.querySelector(".pa-suture");
  const splitter = page.querySelector(".pa-splitter");
  const applySplit = (v) => {
    const r = Math.min(85, Math.max(15, Number(v) || 50));
    sutureEl.style.setProperty("--pa-split", r + "%");
    return r;
  };
  applySplit(settings().sutureSplit ?? 45);
  paintLayout();
  splitter.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("pa-dragging");
    const rect = sutureEl.getBoundingClientRect();
    const vertical = getComputedStyle(sutureEl).gridTemplateColumns.split(" ").length < 3;
    let last = null;
    const move = (ev) => {
      const ratio = vertical ? (ev.clientY - rect.top) / rect.height * 100 : (ev.clientX - rect.left) / rect.width * 100;
      last = applySplit(ratio);
    };
    const up = () => {
      splitter.classList.remove("pa-dragging");
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      splitter.removeEventListener("pointercancel", up);
      if (last != null) {
        settings().sutureSplit = Math.round(last);
        saveSettings();
      }
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
    splitter.addEventListener("pointercancel", up);
  });
  splitter.addEventListener("keydown", (e) => {
    const k = { ArrowUp: -5, ArrowLeft: -5, ArrowDown: 5, ArrowRight: 5 }[e.key];
    if (!k) return;
    e.preventDefault();
    settings().sutureSplit = applySplit((settings().sutureSplit ?? 45) + k);
    saveSettings();
  });
  // 来源类型：预设 / 世界书 / 文件 / 粘贴
  // 2.12.17「正则」不再混在来源类型里，放到来源旁「⋯」的工具菜单
  const SRC_TYPES = [["preset", "预设"], ["world", "世界书"], ["regex", "正则"], ["file", "文件"], ["paste", "粘贴"]];
  // 正则来源（选中「正则」或读入正则文件）：来源栏显示正则列表，目标锁定为预设正则
  const regexSource = () => st.srcType === "regex" || (st.srcType === "file" && st.fileKind === "regex");
  function paintSrcHead() {
    page.querySelector('[data-st="srctype"] span').textContent = SRC_TYPES.find(([k]) => k === st.srcType)[1];
  }
  async function setSrcType(type) {
    if (type === "regex") return regexSuture({ ask: true });
    if (!type || type === st.srcType) return;
    st.srcType = type;
    renderSrcPick();
    renderSrc();
    renderBar();
  }
  function renderSrcPick() {
    paintSrcHead();
    page.querySelector('[data-st="srcsearch"]').hidden = st.srcType === "paste" || regexSource();
    if (st.srcType === "preset") {
      const names = listPresets();
      if (!st.srcPreset || !names.includes(st.srcPreset)) st.srcPreset = names.find((n) => n !== focusPreset()) || names[0];
      srcPick.innerHTML = nameBtnHtml(st.srcPreset, "pa-src-name");
    } else if (st.srcType === "world") {
      const names = listWorldbooks();
      if (!st.srcWorld || !names.includes(st.srcWorld)) st.srcWorld = names[0] || null;
      srcPick.innerHTML = names.length ? nameBtnHtml(st.srcWorld, "pa-src-name") : '<span class="pa-hint">没有世界书</span>';
    } else if (st.srcType === "file") {
      srcPick.innerHTML = `<label class="pa-namebtn pa-file" title="${esc(fileName() || "")}"><span>${esc(fileName() || "选择文件")}</span><i aria-hidden="true">${ICON.folder}</i><input type="file" accept=".json,application/json,text/plain" hidden></label>`;
    } else {
      srcPick.innerHTML = '<span class="pa-hint pa-src-paste">粘贴一段文字</span>';
    }
  }
  srcPick.addEventListener("click", async (e) => {
    if (!e.target.closest(".pa-src-name")) return;
    if (st.srcType === "preset") {
      const using = currentPresetName();
      const v = await pickName({ title: "从哪个预设", current: st.srcPreset, items: listPresets().map((n) => ({ value: n, sub: n === using ? "使用中" : n === focusPreset() ? "目标" : "" })) });
      if (!v || v === st.srcPreset) return;
      st.srcPreset = v;
    } else if (st.srcType === "world") {
      const v = await pickName({ title: "从哪本世界书", current: st.srcWorld, items: listWorldbooks().map((n) => ({ value: n })) });
      if (!v) return;
      st.srcWorld = v;
      st.worldCache.delete(v); // 每次选择都重新读，酒馆里改过的内容才能看到
    }
    renderSrcPick();
    renderSrc();
  });
  srcPick.addEventListener("change", async (e) => {
    if (e.target.matches("input[type=file]")) {
      const f = e.target.files[0];
      if (!f) return;
      e.target.value = "";
      try {
        const data = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
        const name = f.name.replace(/\.json$/i, "");
        const got = readSourceFile(name, data);
        Object.assign(st, got);
        renderSrcPick();
        renderSrc();
        renderBar();
        if (st.fileKind === "regex") regexSuture();
      } catch (err) {
        toast("无法读取文件：" + err.message, "error");
      }
    }
  });
  // 2.6.1 文件来源认三种：聊天补全预设（prompts）、世界书（entries，含角色卡内嵌的 character_book）、正则（酒馆导出的单条、多条或 regex_scripts）
  const isRegexScript = (x) => !!x && typeof x === "object" && typeof x.findRegex === "string";
  function readSourceFile(name, data) {
    // 只有正则、没有提示词条目的预设文件按正则文件处理
    if (Array.isArray(data?.prompts) && (data.prompts.length || !data.extensions?.regex_scripts?.length)) return { fileKind: "preset", fileDraft: new Draft(name, data), fileWorld: null };
    const book = data?.entries ?? data?.character_book?.entries ?? data?.data?.character_book?.entries;
    if (book && typeof book === "object") {
      const items = worldItems(`wf:${name}`, Object.values(book));
      if (items.length) return { fileKind: "world", fileDraft: null, fileWorld: { name, items } };
    }
    const scripts = isRegexScript(data) ? [data] : Array.isArray(data) && data.length && data.every(isRegexScript) ? data
      : Array.isArray(data?.regex_scripts) ? data.regex_scripts : Array.isArray(data?.extensions?.regex_scripts) ? data.extensions.regex_scripts : null;
    if (scripts?.length) return { fileKind: "regex", fileDraft: new Draft(name, { prompts: [], extensions: { regex_scripts: scripts } }), fileWorld: null };
    throw new Error("无法识别。支持聊天补全预设、世界书、正则文件");
  }
  const fileName = () => st.fileKind === "world" ? st.fileWorld?.name : st.fileDraft?.name;
  function regexSourceDraft() {
    if (st.srcType === "file") return st.fileKind === "world" ? null : st.fileDraft;
    return (st.srcType === "preset" || st.srcType === "regex") && st.srcPreset ? getDraft(st.srcPreset) : null;
  }
  // 正则来源：列出条数，按钮打开缝合正则窗口
  function renderRegexSrc() {
    let d = null, n = 0;
    try {
      d = regexSourceDraft();
      n = d ? presetRegexList(d).length : 0;
    } catch (e) {
      srcList.innerHTML = `<p class="pa-empty">${esc(e.message)}</p>`;
      return;
    }
    srcList.dataset.kind = "regex";
    if (!d) {
      srcList.innerHTML = `<p class="pa-empty">${st.srcType === "file" ? "请选择文件" : "没有预设"}</p>`;
      return;
    }
    let to = "";
    try { to = st.dstType === "preset" ? target().name : ""; } catch {}
    srcList.innerHTML = `<div class="pa-card pa-rx-src"><b>「${esc(d.name)}」中有 ${n} 条正则</b>
      <p class="pa-hint">${n ? to ? `缝入目标预设「${esc(to)}」，可逐条选择。` : "正则只能缝入预设，请将目标切换为「预设」。" : "文件中没有正则。"}</p>
      ${n && to ? '<div class="pa-card-act"><button class="pa-btn" data-st="regex" type="button">选择正则</button></div>' : ""}</div>`;
  }
  // 2.6.4 分组折叠按「分组名 + 同名第几个」记，不按分组编号：预设重新读取时，没有编号的分组（entryGrouping）每次分到新编号，
  // 按编号记就对不上，所有组都显示成展开，收起后再进来又展开。记的是展开的组，对不上的一律收起
  function foldKeys(d) {
    const seen = new Map(), out = new Map();
    for (const g of d.groups.groups) {
      const n = seen.get(g.name) || 0;
      seen.set(g.name, n + 1);
      out.set(g.id, `${g.name}\u0001${n}`);
    }
    return out;
  }
  const collapsedFrom = (d, open) => {
    const keys = foldKeys(d);
    return new Set(d.groups.groups.filter((g) => !open.has(keys.get(g.id))).map((g) => g.id));
  };
  function foldStore() {
    const s = settings();
    if (!s.sutureFold || typeof s.sutureFold !== "object" || Array.isArray(s.sutureFold)) s.sutureFold = {};
    return s.sutureFold;
  }
  // key：来源「src:类型:预设名」，目标「dst:预设名」
  function openSetFor(key) {
    if (!st.fold.has(key)) st.fold.set(key, new Set(Array.isArray(foldStore()[key]) ? foldStore()[key] : []));
    return st.fold.get(key);
  }
  function toggleOpen(d, key, gid, on) {
    const k = foldKeys(d).get(gid);
    if (!k) return;
    const open = openSetFor(key);
    if (on ?? !open.has(k)) open.add(k);
    else open.delete(k);
    // 最近改过的排在后面，只留最近 40 个预设的记录
    const store = foldStore();
    delete store[key];
    if (open.size) store[key] = [...open];
    const keys = Object.keys(store);
    for (const x of keys.slice(0, Math.max(0, keys.length - 40))) delete store[x];
    saveSettings();
  }
  // 2.15.7 来源栏条目数与 token 统计（预设 / 文件预设 / 世界书）
  function paintSrcTkBtn(sum, title) {
    if (!srcTkBtn || !srcTkText) return;
    if (sum === null || !tkS.fn) {
      srcTkBtn.hidden = true;
      return;
    }
    srcTkBtn.hidden = false;
    const busy = sum === void 0, stalled = busy && tkStalled();
    const label = !busy ? `共 ${tkFmt(sum)} tk` : stalled ? "tk 数不出来" : "统计 tk 中";
    let tip = title;
    if (stalled) tip = "酒馆的分词器 10 秒没有回应，可换个模型或刷新页面后再看";
    else if (busy) tip = tkPending() ? `正在数 token，还剩 ${tkPending()} 条` : "正在读取，稍后显示 token 数";
    if (busy && !stalled) {
      clearTimeout(tkS.watchT);
      tkS.watchT = setTimeout(tkNotify, TK_STALL_MS + 200);
    }
    const on = tkEach();
    if (srcTkText.textContent !== label) srcTkText.textContent = label;
    srcTkBtn.setAttribute("aria-pressed", String(on));
    srcTkBtn.setAttribute("aria-busy", String(busy));
    srcTkBtn.classList.toggle("pa-tk-busy", busy && !stalled);
    srcTkBtn.setAttribute("aria-label", `${label}，每条显示 token 数`);
    srcTkBtn.title = `${tip}。点按${on ? "收起" : "显示"}每条的 token 数`;
  }
  function paintSrcTk() {
    if (!srcStat) return;
    const kind = srcList.dataset.kind;
    if (kind === "draft" && srcList._draft) {
      const d = srcList._draft;
      const nonMarkers = d.order.filter((o) => !d.isMarker(o.identifier));
      const enabledN = nonMarkers.filter((o) => d.isActive(o.identifier)).length;
      srcStat.hidden = false;
      srcCnt.textContent = `共 ${nonMarkers.length} 条 · 已开 ${enabledN} 条`;
      if (tkSync()) {
        paintSrcTkBtn(tkPresetTotal(d), "来源中生效条目的 token 合计，不含系统位置");
        if (srcList.classList.contains("pa-tk-on")) {
          d.withReadIndex(() => {
            const en = new Map(d.order.map((x) => [x.identifier, x.enabled !== false]));
            srcList.querySelectorAll(".pa-row[data-id] > .pa-tk").forEach((x) => {
              const id = x.parentElement.dataset.id;
              if (d.isMarker(id) || !String(d.prompt(id)?.content || "").trim()) return;
              const t = tkFmt(tkOfEntry(d, id));
              if (x.textContent !== t) x.textContent = t;
            });
            const heads = srcList.querySelectorAll(".pa-ghead > .pa-gtk");
            const blocks = heads.length ? new Map(d.blocks().filter((k) => k.groupId).map((k) => [`${k.groupId}\u0001${k.ids.at(-1) || ""}`, k])) : null;
            heads.forEach((x) => {
              const head = x.parentElement, b = blocks.get(`${head.dataset.gid}\u0001${head.dataset.last}`);
              if (!b) return;
              const t = tkFmt(tkSumOf(d, b.ids, (i) => en.get(i)));
              if (x.textContent !== t) x.textContent = t;
            });
          });
        }
      } else {
        paintSrcTkBtn(null, "");
      }
      return;
    }
    if (kind === "world" && Array.isArray(srcList._items)) {
      const items = srcList._items;
      const enabledItems = items.filter((it) => it.enabled);
      srcStat.hidden = false;
      srcCnt.textContent = `共 ${items.length} 条 · 已开 ${enabledItems.length} 条`;
      if (tkSync()) {
        paintSrcTkBtn(tkSumTexts(enabledItems.map((it) => it.content)), "已开启条目的 token 合计");
        if (srcList.classList.contains("pa-tk-on")) {
          const byId = new Map(items.map((it) => [it.id, it]));
          srcList.querySelectorAll(".pa-row[data-wid] > .pa-tk").forEach((x) => {
            const it = byId.get(x.parentElement.dataset.wid);
            if (!it || !String(it.content || "").trim()) return;
            const t = tkFmt(tkGet(it.content));
            if (x.textContent !== t) x.textContent = t;
          });
        }
      } else {
        paintSrcTkBtn(null, "");
      }
      return;
    }
    srcStat.hidden = true;
  }
  // 世界书条目列表（酒馆里的世界书和世界书文件共用）。
  // 2.11.34 列表块按 --n 预估高度（content-visibility），世界书这里以前没写，重画时高度先按一行算，点选条目后列表跳回顶部
  function renderWorldRows(items, from) {
    srcList.dataset.kind = "world";
    srcList._items = items;
    srcList._from = from;
    const tk = tkSync() && tkEach();
    srcList.classList.toggle("pa-tk-on", tk);
    const wq = qOf("src").toLowerCase();
    const shown = wq ? items.filter((it) => String(it.name).toLowerCase().includes(wq) || String(it.content || "").toLowerCase().includes(wq)) : items;
    srcList.innerHTML = qBar("src") + (wq ? `<div class="pa-qsum">匹配 <b>${shown.length}</b> 条（名称或正文）</div>` : "") + `<div class="pa-loose" style="--n:${shown.length}">${shown.map((it) => `<div class="pa-row${st.picked.has(it.id) ? " pa-sel" : ""}${it.enabled ? "" : " pa-off"}" data-wid="${esc(it.id)}" tabindex="0"><span class="pa-check"></span><span class="pa-name">${markText(it.name, wq)}</span>${tk ? `<small class="pa-tk">${String(it.content || "").trim() ? tkFmt(tkGet(it.content)) : ""}</small>` : ""}<button class="pa-icon-btn pa-peek" data-act="peek" aria-label="查看或编辑" title="查看或编辑">${ICON.eye}</button></div>`).join("") || `<p class="pa-empty">${wq ? "没有匹配的条目" : "没有条目"}</p>`}</div>`;
    paintSrcTk();
  }
  // 2.11.34 重画同一个来源（点选条目、展开分组）时保住列表的滚动位置；换了来源从头显示
  let srcShown = "";
  async function renderSrc() {
    const shownKey = `${st.srcType}:${st.srcType === "preset" ? st.srcPreset : st.srcType === "world" ? st.srcWorld : st.srcType === "file" ? fileName() : ""}`;
    const top = shownKey === srcShown ? srcList.scrollTop : 0;
    srcShown = shownKey;
    await renderSrcBody();
    if (srcList.scrollTop !== top) srcList.scrollTop = top;
  }
  async function renderSrcBody() {
    if (regexSource()) {
      if (srcStat) srcStat.hidden = true;
      return renderRegexSrc();
    }
    const keyOf = (id) => `${st.srcType}:${st.srcType === "preset" ? st.srcPreset : st.srcType === "file" ? st.fileDraft?.name : ""}:${id}`;
    if (st.srcType === "preset" || st.srcType === "file" && st.fileKind !== "world") {
      let d;
      try {
        d = st.srcType === "preset" ? st.srcPreset ? getDraft(st.srcPreset) : null : st.fileDraft;
      } catch (e) {
        if (srcStat) srcStat.hidden = true;
        srcList.innerHTML = `<p class="pa-empty">${esc(e.message)}</p>`;
        return;
      }
      if (!d) {
        if (srcStat) srcStat.hidden = true;
        srcList.innerHTML = `<p class="pa-empty">${st.srcType === "file" ? "请选择文件" : "没有预设"}</p>`;
        return;
      }
      const ck = `${st.srcType}:${d.name}`;
      st.srcFoldKey = `src:${ck}`;
      st.srcCollapsed = collapsedFrom(d, openSetFor(st.srcFoldKey));
      const sel = new Set(d.order.map((o) => o.identifier).filter((id) => st.picked.has(keyOf(id))));
      const tk = tkSync() && tkEach();
      srcList.classList.toggle("pa-tk-on", tk);
      srcList.innerHTML = qBar("src") + renderList(d, { mode: "source", selected: sel, collapsed: st.srcCollapsed, query: qOf("src"), searchBody: st.srcBody, tk });
      srcList.dataset.kind = "draft";
      srcList._draft = d;
      srcList._keyOf = keyOf;
      paintSrcTk();
    } else if (st.srcType === "file" && st.fileKind === "world") {
      renderWorldRows(st.fileWorld.items, `世界书文件 ${st.fileWorld.name}`);
    } else if (st.srcType === "world") {
      if (!st.srcWorld) {
        if (srcStat) srcStat.hidden = true;
        srcList.innerHTML = '<p class="pa-empty">没有世界书</p>';
        return;
      }
      // 记下发请求时选的是哪本：网慢时用户可能已经换了别的书，旧结果不能记到新书名下
      const wname = st.srcWorld;
      let items = st.worldCache.get(wname);
      if (!items) {
        if (srcStat) srcStat.hidden = true;
        srcList.innerHTML = '<p class="pa-empty">读取中…</p>';
        try {
          items = await readWorldbook(wname);
          st.worldCache.set(wname, items);
        } catch (e) {
          if (st.srcType === "world" && st.srcWorld === wname) srcList.innerHTML = `<p class="pa-empty">读取失败：${esc(e.message)}</p>`;
          return;
        }
        if (st.srcType !== "world" || st.srcWorld !== wname) return;
      }
      renderWorldRows(items, `世界书 ${wname}`);
    } else {
      if (srcStat) srcStat.hidden = true;
      srcList.dataset.kind = "paste";
      const pasted = [...st.picked.entries()].filter(([k]) => k.startsWith("paste:"));
      srcList.innerHTML = `<div class="pa-form pa-paste">
                <input class="pa-input" data-p="name" placeholder="条目名称">
                <textarea class="pa-input pa-text pa-text-s" data-p="content" placeholder="条目正文。变量写法会按目标预设自动调整"></textarea>
                <button class="pa-btn pa-btn-soft" data-p="add">加入</button>
                ${pasted.length ? `<p class="pa-hint">已加入：${pasted.map(([, v]) => esc(v.name)).join("、")}</p>` : ""}
            </div>`;
    }
    renderBar();
  }
  srcList.addEventListener("click", async (e) => {
    const qa = e.target.closest("[data-act=qedit],[data-act=qclear],[data-act=qbody]")?.dataset.act;
    if (qa === "qedit") return softFocus(qRow("src").querySelector("input"));
    if (qa === "qclear") { setQuery("src", ""); return saveSettings(); }
    if (qa === "qbody") { st.srcBody = !st.srcBody; return renderSrc(); }
    const kind = srcList.dataset.kind;
    if (kind === "paste") {
      if (e.target.closest("[data-p=add]")) {
        const name = srcList.querySelector("[data-p=name]").value.trim() || `粘贴条目${st.pasteN + 1}`;
        const content = srcList.querySelector("[data-p=content]").value;
        if (!content.trim()) return toast("正文为空");
        st.picked.set(`paste:${++st.pasteN}`, { name, content, prompt: null, from: "粘贴" });
        renderSrc();
      }
      return;
    }
    const peekBtn = e.target.closest("[data-act=peek]");
    if (kind === "world") {
      const r = e.target.closest("[data-wid]");
      if (!r) return;
      const it = srcList._items.find((x) => x.id === r.dataset.wid);
      if (peekBtn) return st.srcType === "file" ? editFileWorldEntry(it, qOf("src")) : editWorldEntry(st.srcWorld, it.uid, it.name, it.content, qOf("src"));
      st.picked.has(it.id) ? st.picked.delete(it.id) : st.picked.set(it.id, { name: it.name, content: it.content, prompt: null, from: srcList._from, raw: it.raw });
      return paintPicked();
    }
    const d = srcList._draft;
    const head = e.target.closest(".pa-ghead");
    if (head) {
      const gid = head.dataset.gid;
      if (e.target.closest("[data-act=gselect]")) {
        const ids = d.order.filter((o) => d.groupOf(o.identifier) === gid).map((o) => o.identifier).filter((id2) => !d.isMarker(id2));
        const all = ids.every((id2) => st.picked.has(srcList._keyOf(id2)));
        for (const id2 of ids) {
          const k2 = srcList._keyOf(id2);
          if (all) st.picked.delete(k2);
          else {
            const p2 = d.prompt(id2);
            st.picked.set(k2, { name: p2.name, content: p2.content, prompt: p2, from: d.name, srcDraft: d, srcId: id2 });
          }
        }
        return paintPicked();
      }
      const sec = e.target.closest(".pa-group"), opening = !!sec?.classList.contains("pa-collapsed");
      return foldMotion(sec, opening, () => { toggleOpen(d, st.srcFoldKey, gid); renderSrc(); }, () => srcList.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
    }
    const row = e.target.closest(".pa-row");
    if (!row) return;
    const id = row.dataset.id;
    const p = d.prompt(id);
    if (peekBtn) return editPresetEntry(d, id, qOf("src"));
    if (d.isMarker(id)) return toast("系统位置条目不能缝合");
    const k = srcList._keyOf(id);
    st.picked.has(k) ? st.picked.delete(k) : st.picked.set(k, { name: p.name, content: p.content, prompt: p, from: d.name, srcDraft: d, srcId: id });
    paintPicked();
  });
  // 2.11.36 点选条目、整组选择只改列表里的勾选状态，不重画整个来源列表：
  // 1200 条的预设每点一下要重新生成、排版一遍，手机上一次 200 多毫秒，连着点就卡
  function paintPicked() {
    const d = srcList._draft;
    if (srcList.dataset.kind === "world") {
      for (const r of srcList.querySelectorAll(".pa-row[data-wid]")) r.classList.toggle("pa-sel", st.picked.has(r.dataset.wid));
    } else if (srcList.dataset.kind === "draft" && d) {
      for (const r of srcList.querySelectorAll(".pa-row[data-id]")) r.classList.toggle("pa-sel", st.picked.has(srcList._keyOf(r.dataset.id)));
      // 整组都选上时组头打勾（和 renderList 的算法一样：这一段的条目全在已选里）
      const blocks = d.blocks();
      for (const sec of srcList.querySelectorAll(".pa-group")) {
        const head = sec.querySelector(":scope > .pa-ghead");
        const b = blocks.find((x) => x.groupId === sec.dataset.gid && (x.ids[0] || "") === head?.dataset.first);
        const all = !!b && !b.empty && b.ids.length > 0 && b.ids.every((x) => st.picked.has(srcList._keyOf(x)));
        sec.classList.toggle("pa-gsel", all);
        head?.querySelector("[data-act=gselect]")?.setAttribute("aria-pressed", String(all));
      }
    } else return renderSrc();
    renderBar();
  }
  // 「查看」弹窗可以直接改（和整理页一样，点了正文才弹键盘）：
  // 已安装预设存回预设（可撤销），文件只改这次读入的内容，世界书写回世界书（写前备份）。已选的条目跟着更新
  function syncPicked(test, patch, rawPatch) {
    for (const v of st.picked.values()) {
      if (!test(v)) continue;
      Object.assign(v, patch);
      if (v.raw && rawPatch) Object.assign(v.raw, rawPatch);
    }
  }
  async function editPresetEntry(d, id, searchQuery = "") {
    const p = d.prompt(id);
    if (!p) return;
    const file = d === st.fileDraft;
    const r = await editEntrySheet(p, { marker: d.isMarker(id), searchQuery, hint: file ? "只改这次读入的文件内容，不会写回文件。" : `保存后写入预设「${d.name}」，可撤销。` });
    if (!r) return;
    // 弹窗开着时草稿可能被换过（切换预设、别处修改），按名称重新取
    let dd = d;
    if (!file) {
      try { dd = getDraft(d.name); } catch (e) { return toast(e.message, "error"); }
    }
    const cur = dd.prompt(id);
    if (!cur) return toast("条目已不存在，未保存", "warning");
    const next = entryChanges(cur, r);
    if (!next) return;
    if (file) Object.assign(cur, next);
    else mutate(dd, "编辑条目", (x) => Object.assign(x.prompt(id), next));
    syncPicked((v) => v.srcId === id && v.from === dd.name, { name: cur.name, content: cur.content, prompt: cur, srcDraft: dd });
    renderSrc();
    toast("已保存", "success");
  }
  // 2.6.1 世界书文件里的条目：只改这次读入的内容
  async function editFileWorldEntry(it, searchQuery = "") {
    const r = await editEntrySheet({ name: it.name, content: it.content }, { promptOnly: true, searchQuery, hint: "只改这次读入的文件内容，不会写回文件。" });
    if (!r || r.name === it.name && r.content === it.content) return;
    Object.assign(it, { name: r.name, content: r.content });
    Object.assign(it.raw, { comment: r.name, content: r.content });
    const v = st.picked.get(it.id);
    if (v) Object.assign(v, { name: r.name, content: r.content });
    renderSrc();
    toast("已保存", "success");
  }
  async function editWorldEntry(wname, uid, name, content, searchQuery = "") {
    const r = await editEntrySheet({ name, content }, { promptOnly: true, searchQuery, hint: `保存后写入世界书「${wname}」。` });
    if (!r || r.name === name && r.content === content) return;
    const fields = { content: r.content };
    if (r.name !== name) fields.comment = r.name;
    try {
      await backupPut(`世界书：${wname}`, await mods.wi.loadWorldInfo(wname), "编辑前");
    } catch (e) {
      if (!await confirmBox("备份失败", `编辑前备份世界书「${wname}」没有成功（${e.message}）。仍要保存吗？`, "仍要保存")) return;
    }
    try {
      await updateWorldEntry(wname, uid, fields);
    } catch (e) {
      return toast("保存失败：" + e.message, "error");
    }
    syncPicked((v) => v.raw && String(v.raw.uid) === String(uid) && v.from === `世界书 ${wname}`, { name: r.name, content: r.content }, fields);
    st.worldCache.delete(wname);
    toast("已保存", "success");
    if (st.srcType === "world" && st.srcWorld === wname) renderSrc();
    if (st.dstType === "world" && st.dstWorld === wname) {
      try { await loadWbDraft(true); } catch {}
      renderDst();
    }
  }
  // 世界书目标：把条目包装成一个只读的「预设」，列表、选位置都沿用预设那一套（没有分组）
  async function loadWbDraft(force = false) {
    const names = listWorldbooks();
    if (!st.dstWorld || !names.includes(st.dstWorld)) st.dstWorld = names[0] || null;
    if (!st.dstWorld) {
      st.wbDraft = null;
      return;
    }
    if (!force && st.wbDraft?.name === st.dstWorld) return;
    const wname = st.dstWorld;
    const data = await mods.wi.loadWorldInfo(wname);
    // 读的时候用户换了别的书：丢掉这次结果
    if (st.dstWorld !== wname) return;
    const list = wiSorted(data);
    const prompts = list.map((e) => ({ identifier: `wb${e.uid}`, name: e.comment || (e.key || []).join(",") || `条目${e.uid}`, content: e.content || "", role: "system", system_prompt: false, marker: false, injection_position: 0 }));
    const dd = new Draft(wname, { prompts, prompt_order: [{ character_id: 100001, order: list.map((e) => ({ identifier: `wb${e.uid}`, enabled: !e.disable })) }] });
    dd.wb = Object.fromEntries(list.map((e) => [`wb${e.uid}`, e]));
    if (st.wbDraft?.name !== wname) st.wbMarker = null;
    st.wbDraft = dd;
    st.wbMarker = fixPlace(dd, st.wbMarker);
  }
  // 2.13.0 目标列表顶部的「放到最前」（列表里原来的「↑ 最前面」槽位只留作标记的落点，样式里藏起来）
  function topChip(marker, draft) {
    const on = marker?.at === "top";
    let locText = "点下方条目选择插入位置";
    if (on) locText = "列表最前";
    else if (marker?.id && draft) {
      const p = draft.prompt?.(marker.id);
      if (p?.name) locText = `「${p.name}」之后`;
      else locText = "已选位置";
    }
    return `<div class="pa-dst-status"><span class="pa-dst-st-dot${marker ? " on" : ""}" aria-hidden="true"></span><span class="pa-dst-st-txt"><small>插入落点</small><b>${esc(locText)}</b></span><button type="button" class="pa-dst-toppill${on ? " on" : ""}" data-act="top">${on ? "已置顶" : "放最前"}</button></div>`;
  }
  async function renderDstWorld() {
    const slot = page.querySelector(".pa-dst-wbslot");
    try {
      await loadWbDraft();
    } catch (e) {
      dstList.innerHTML = `<p class="pa-empty">读取失败：${esc(e.message)}</p>`;
      return;
    }
    slot.innerHTML = st.dstWorld ? nameBtnHtml(st.dstWorld, "pa-dst-wb") : '<span class="pa-hint">没有世界书</span>';
    const d = st.wbDraft;
    if (!d) {
      dstList.innerHTML = '<p class="pa-empty">没有世界书</p>';
      return renderBar();
    }
    const top = dstList.scrollTop;
    dstList.classList.add("pa-placing");
    dstList.innerHTML = qBar("dst") + (qOf("dst") ? "" : topChip(st.wbMarker, d)) + renderList(d, { mode: "target", place: true, inside: false, collapsed: new Set(), marker: st.wbMarker, markLabel: "缝合位置", highlight: st.highlight || void 0, query: qOf("dst"), searchBody: st.dstBody });
    bar.hidden = false;
    setActionBar(ngbar, false);
    dstList.scrollTop = top;
    renderBar();
  }
  // 目标类型：预设 / 世界书
  function setDstType(type) {
    if (!type || type === st.dstType) return;
    st.dstType = type;
    st.newName = null;
    page.querySelector('[data-st="dsttype"] span').textContent = type === "world" ? "世界书" : "预设";
    page.querySelector(".pa-dst-picker").hidden = type !== "preset";
    page.querySelector(".pa-dst-wbslot").hidden = type !== "world";
    renderSrcPick();
    renderDst();
    // 页头的保存状态、备份按钮跟着目标类型（缝到世界书时不显示预设的「撤销」）
    if (typeof updateSavebar === "function") updateSavebar();
  }
  page.querySelector(".pa-dst-wbslot").addEventListener("click", async (e) => {
    if (!e.target.closest(".pa-dst-wb")) return;
    const v = await pickName({ title: "到哪本世界书", current: st.dstWorld, items: listWorldbooks().map((n) => ({ value: n })) });
    if (!v || v === st.dstWorld) return;
    st.dstWorld = v;
    st.wbMarker = null;
    renderDst();
  });
  function renderDst() {
    // 新建分组只对预设目标有意义
    const ngBtn = page.querySelector('.pa-pane [data-st="newgroup"]');
    if (ngBtn) ngBtn.hidden = st.dstType === "world";
    if (st.dstType === "world") return renderDstWorld();
    let d;
    try {
      d = target();
    } catch (e) {
      dstList.innerHTML = `<p class="pa-empty">${esc(e.message)}</p>`;
      return;
    }
    dstPicker.set(d.name);
    if (st.dstFor !== d.name) {
      st.dstFor = d.name;
      st.marker = null;
    }
    // 位置指向的条目/分组已经不在了（换了预设、被撤销、被别的插件改过）就清掉
    st.marker = fixPlace(d, st.marker);
    st.dstFoldKey = `dst:${d.name}`;
    st.dstCollapsed = collapsedFrom(d, openSetFor(st.dstFoldKey));
    const top = dstList.scrollTop;
    dstList.classList.add("pa-placing");
    const dstQuick = st.newName || qOf("dst") ? "" : topChip(st.marker, d);
    dstList.innerHTML = qBar("dst") + dstQuick + renderList(d, { mode: "target", place: true, inside: !st.newName, collapsed: st.dstCollapsed, marker: st.newName ? null : st.marker, markLabel: "缝合位置", highlight: st.highlight || void 0, query: qOf("dst"), searchBody: st.dstBody });
    bar.hidden = !!st.newName;
    setActionBar(ngbar, !!st.newName);
    // 2.18.0 底部胶囊内联命名 + 上方点选位置
    dstList.scrollTop = top;
    renderBar();
  }
  dstList.addEventListener("click", (e) => {
    const qa = e.target.closest("[data-act=qedit],[data-act=qclear],[data-act=qbody]")?.dataset.act;
    if (qa === "qedit") return softFocus(qRow("dst").querySelector("input"));
    if (qa === "qclear") { setQuery("dst", ""); return saveSettings(); }
    if (qa === "qbody") { st.dstBody = !st.dstBody; return renderDst(); }
    if (st.dstType === "world") {
      const d2 = st.wbDraft;
      if (!d2) return;
      if (e.target.closest("[data-act]")?.dataset.act === "peek") {
        const id = e.target.closest(".pa-row").dataset.id;
        const p = d2.prompt(id);
        return editWorldEntry(d2.name, d2.wb[id].uid, p.name, p.content, qOf("dst"));
      }
      const m2 = placeFromClick(d2, e, false);
      if (!m2) return;
      st.wbMarker = m2;
      return moveMark(m2) ? renderBar() : renderDst();
    }
    const d = target();
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "peek") {
      return editPresetEntry(d, e.target.closest(".pa-row").dataset.id, qOf("dst"));
    }
    const head = e.target.closest(".pa-ghead");
    if (head && act === "collapse") {
      const gid = head.dataset.gid, sec = head.closest(".pa-group"), opening = !!sec?.classList.contains("pa-collapsed");
      return foldMotion(sec, opening, () => { toggleOpen(d, st.dstFoldKey, gid); renderDst(); }, () => dstList.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
    }
    const m = placeFromClick(d, e, !st.newName);
    if (!m) return;
    if (st.newName) {
      const inp = ngbar.querySelector(".pa-ng-in");
      const gname = (inp?.value || "").trim();
      if (!gname) {
        toast("先在底部输入新分组名称");
        inp?.focus();
        return;
      }
      // 新建空白分组：放好以后，缝合位置就定在这个新组里
      const p = placeOf(d, m);
      let gid = null;
      mutate(d, `新建分组「${gname}」`, (x) => { gid = x.createEmptyGroup(gname, p.where.index === 0 ? "" : p.where.after); });
      toast(`已新建分组「${gname}」`, "success");
      st.newName = null;
      toggleOpen(d, st.dstFoldKey, gid, true);
      st.marker = { at: "gstart", gid };
      renderDst();
      scrollToView(dstList.querySelector(`.pa-group[data-gid="${CSS.escape(gid)}"]`));
      return;
    }
    st.marker = m;
    if (moveMark(m)) renderBar();
    else renderDst();
  });
  // 2.11.36 换缝合位置只挪「缝合位置」标记，不重画整个目标列表。
  // 要放的地方不在列表里（被搜索筛掉、分组收着）时返回 false，照旧整个重画
  function moveMark(m) {
    const el2 = (h) => { const t = document.createElement("template"); t.innerHTML = h; return t.content.firstElementChild; };
    let anchor = null;
    if (m.at === "top") anchor = dstList.querySelector('.pa-slot[data-act="top"]');
    else if (m.at === "gstart") anchor = dstList.querySelector(`.pa-slot-in[data-gid="${CSS.escape(m.gid)}"]`);
    else if (m.at === "row") anchor = dstList.querySelector(`.pa-row[data-id="${CSS.escape(m.id)}"]`);
    else if (m.at === "block") anchor = m.id ? dstList.querySelector(`.pa-ghead[data-last="${CSS.escape(m.id)}"]`)?.closest(".pa-group") : dstList.querySelector(`.pa-group.pa-gempty-box[data-gid="${CSS.escape(m.gid)}"]`);
    if (!anchor) return false;
    // 撤掉旧标记；它占着「↑ 最前面」「↑ 组内最前」的位置时，把按钮放回去
    for (const mk of dstList.querySelectorAll(".pa-insert-mark")) {
      const prev = mk.previousElementSibling;
      if (mk.parentElement.classList.contains("pa-gbody") && !prev) {
        const sec = mk.closest(".pa-group");
        mk.replaceWith(el2(`<button class="pa-slot pa-slot-in" data-act="gstart" data-gid="${esc(sec.dataset.gid)}">${sec.classList.contains("pa-gempty-box") ? "↓ 放入此组" : "↑ 组内最前"}</button>`));
      } else if (!prev?.matches(".pa-row, .pa-group")) mk.replaceWith(el2('<button class="pa-slot" data-act="top">↑ 最前面</button>'));
      else mk.remove();
    }
    dstList.querySelectorAll(".pa-row.pa-at").forEach((x) => x.classList.remove("pa-at"));
    dstList.querySelectorAll(".pa-has-at, .pa-after-at").forEach((x) => x.classList.remove("pa-has-at", "pa-after-at"));
    dstList.querySelectorAll(".pa-at-chip").forEach((x) => x.remove());
    const mark = el2('<div class="pa-insert-mark">缝合位置</div>');
    if (m.at === "top" || m.at === "gstart") {
      if (m.at === "gstart") anchor.closest(".pa-group")?.classList.add("pa-has-at");
      anchor.replaceWith(mark);
    } else if (m.at === "row") {
      anchor.classList.add("pa-at");
      anchor.closest(".pa-group")?.classList.add("pa-has-at");
      anchor.after(mark);
    } else {
      anchor.classList.add("pa-after-at");
      anchor.after(mark);
    }
    // 顶部「插入落点」状态条跟着换成新位置（和整个重画时一样）
    const status = dstList.querySelector(".pa-dst-status");
    if (status) status.replaceWith(el2(topChip(m, target())));
    return true;
  }
  // ---- 🔍 搜索：点放大镜在栏头下方展开输入框，边打边在「从」「到」的列表里筛出来（和预设页一样）；
  // 2.12.17 搜的词只在面板开着时记着（切页签回来还在），关掉面板就清空，不再隔天还悄悄筛着列表
  if (settings().sutureQuery) { delete settings().sutureQuery; saveSettings(); }
  const qStore = () => sutureQueryMem;
  const qKey = (side) => side === "src" ? (st.srcType === "world" ? "qSrcWb" : "qSrc") : (st.dstType === "world" ? "qDstWb" : "qDst");
  const qOf = (side) => String(qStore()[qKey(side)] || "").trim();
  const qRow = (side) => page.querySelector(`.pa-qrow[data-qside="${side}"]`);
  const qOpen = { src: false, dst: false };
  const qBar = () => "";
  function paintQBtns() {
    for (const side of ["src", "dst"]) {
      const q = qOf(side), row = qRow(side), inp = row.querySelector("input");
      const off = side === "src" && (st.srcType === "paste" || regexSource());
      const open = !off && !!(q || qOpen[side]);
      row.hidden = !open;
      const paneEl = row.parentElement;
      paneEl?.classList.toggle("pa-pane-q-active", open);
      if (open && paneEl) {
        const pr = paneEl.getBoundingClientRect();
        const pickEl = side === "src"
          ? paneEl.querySelector(".pa-src-pick")
          : (st.dstType === "world" ? paneEl.querySelector(".pa-dst-wbslot") : paneEl.querySelector(".pa-dst-picker"));
        const qbtnEl = paneEl.querySelector(`[data-st="${side}search"]`);
        if (pickEl && qbtnEl && pr.width > 0) {
          const a = pickEl.getBoundingClientRect();
          const b = qbtnEl.getBoundingClientRect();
          const l = Math.max(8, Math.round(a.left - pr.left));
          const r = Math.max(8, Math.round(pr.right - b.right));
          row.style.setProperty("left", l + "px", "important");
          row.style.setProperty("right", r + "px", "important");
        }
      }
      if (document.activeElement !== inp && inp.value.trim() !== q) inp.value = q;
      const clr = row.querySelector(`[data-qclr="${side}"]`);
      if (clr) clr.hidden = !inp.value;
      page.querySelector(`[data-st="${side}search"]`).classList.toggle("on", open);
    }
  }
  function setQuery(side, v) {
    qStore()[qKey(side)] = v;
    if (!v) st[side === "src" ? "srcBody" : "dstBody"] = false;
    side === "src" ? renderSrc() : renderDst();
  }
  for (const side of ["src", "dst"]) {
    const inp = qRow(side).querySelector("input");
    onSearchInput(inp, () => setQuery(side, inp.value.trim()));
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !imeEnter(e)) { e.preventDefault(); inp.blur(); } });
    qRow(side).querySelector(".pa-qx").addEventListener("click", () => closeSearch(side));
    qRow(side).querySelector(`[data-qclr="${side}"]`)?.addEventListener("click", () => { const i = qRow(side).querySelector("input"); i.value = ""; setQuery(side, ""); softFocus(i); });
  }
  function closeSearch(side) {
    qOpen[side] = false;
    qRow(side).querySelector("input").value = "";
    if (qOf(side)) setQuery(side, ""); else paintQBtns();
  }
  function searchBox(side) {
    if (!qRow(side).hidden) return closeSearch(side);
    qOpen[side] = true;
    paintQBtns();
    softFocus(qRow(side).querySelector("input"));
  }
  function searchSrc() { if (st.srcType !== "paste") return searchBox("src"); }
  function searchDst() { return searchBox("dst"); }
  function renderBar() {
    paintQBtns();
    const n = st.picked.size;
    let d = null;
    try {
      d = st.dstType === "world" ? st.wbDraft : target();
    } catch {
    }
    const m = st.dstType === "world" ? st.wbMarker : st.marker;
    const pn = bar.querySelector(".pa-picked-n");
    pn.innerHTML = n ? `已选 ${n} 条<span class="fold-caret" aria-hidden="true">${FOLD_SVG}</span>` : "未选条目";
    pn.disabled = !n;
    bar.querySelector(".pa-where").textContent = d && m ? `位置：${st.dstType === "world" ? `世界书「${d.name}」，` : ""}${placeText(d, m)}` : st.dstType === "world" ? "在「到」点条目选位置" : "在「到」点选位置";
    bar.querySelector("[data-st=go]").disabled = !(n && m);
    bar.querySelector("[data-st=aiplace]").hidden = !(n && st.dstType === "preset" && d);
    const qn = st.aiQueue?.[0]?.items.length || 0;
    const qb = bar.querySelector("[data-st=aiqueue]");
    qb.hidden = !(qn && !n && st.dstType === "preset");
    qb.textContent = `接着缝 ${qn} 条`;
    qb.setAttribute("aria-label", `接着缝 ${qn} 条，继续下一组 AI 推荐`);
    if (!qb.hidden) bar.querySelector(".pa-where").textContent = "AI 推荐的下一组";
    swbar.querySelector(".pa-sw-n").textContent = n ? ` ${n}` : "";
    swbar.querySelector(".pa-sw-pos").textContent = m ? " ✓" : "";
    if (layout() === "switch" && !(d && m) && n) bar.querySelector(".pa-where").textContent = "切到「到」点选位置";
    bar.querySelector("[data-st=clear]").hidden = !(n || m);
    const undo = bar.querySelector("[data-st=wbundo]");
    undo.hidden = !(st.dstType === "world" && st.lastWb && st.lastWb.name === st.dstWorld);
    if (!undo.hidden) undo.textContent = `撤销刚缝的 ${st.lastWb.uids.length} 条`;
  }
  // 2.11.23 AI 推荐位置：把目标预设的目录和已选条目经「连接 → 副 API」发给模型，点「放这里」就选上。
  // 2.11.31 按作用分组，每组写明条目、位置、原因；有几组时一次缝一组：点「放这里」只留这一组，
  // 其余各组带着推荐位置排队，缝完后底栏「接着缝」。关掉窗口即取消请求。
  // 2.11.35 推荐记录：同一批条目、同一个目标预设（发出去的内容一样）每次推荐都留下，最多 5 次，窗口顶部切换对照；
  // 有两次以上时每组写明「几次里有几次推荐这里」。存在本浏览器，留最近 10 批。再打开时用的 API 和最近一次一样就直接显示，不一样就重新推荐
  st.aiQueue = [];
  const AIP_KEY = "mcdonalds:aiplace", AIP_RUNS = 5, AIP_BATCHES = 10;
  let aipMem = null;
  const aipAll = () => {
    if (!aipMem) {
      try { aipMem = JSON.parse(localStorage.getItem(AIP_KEY) || "{}"); } catch { aipMem = {}; }
      if (!aipMem || typeof aipMem !== "object" || Array.isArray(aipMem)) aipMem = {};
    }
    return aipMem;
  };
  const aipRuns = (sig) => (Array.isArray(aipAll()[sig]?.runs) ? aipAll()[sig].runs : []).filter((x) => x && Array.isArray(x.result?.groups));
  function aipSave(sig, runs) {
    const all = aipAll();
    all[sig] = { at: Date.now(), runs: runs.slice(-AIP_RUNS) };
    aipMem = Object.fromEntries(Object.entries(all).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, AIP_BATCHES));
    try { localStorage.setItem(AIP_KEY, JSON.stringify(aipMem)); } catch {}
  }
  const aipTime = (t) => {
    const x = new Date(t), p = (n) => String(n).padStart(2, "0"), hm = `${p(x.getHours())}:${p(x.getMinutes())}`;
    return x.toDateString() === new Date().toDateString() ? hm : `${x.getMonth() + 1}-${x.getDate()} ${hm}`;
  };
  async function aiPlace() {
    if (st.dstType !== "preset" || !st.picked.size) return;
    let d;
    try { d = target(); } catch (e) { return toast(e.message, "warning"); }
    const keys = [...st.picked.keys()];
    const items = keys.map((k) => st.picked.get(k));
    const req = buildPlaceRequest(d, items);
    const sig = hashStr(JSON.stringify([d.name, req.messages[1].content]));
    const size = req.chars >= 1e4 ? `${(req.chars / 1e4).toFixed(1).replace(/\.0$/, "")} 万字` : `${req.chars} 字`;
    const body = el(`<div class="pa-aip">
        <p class="pa-hint pa-aux-use"><span data-x="label">${esc(auxTarget("suture").name)}</span><span class="pa-aip-size"> · 约 ${size}</span><button class="pa-link" data-x="aux" type="button">更改</button></p>
        <div class="pa-aip-res" aria-live="polite"></div>
      </div>`);
    const res = body.querySelector(".pa-aip-res");
    // 2.12.6 点了「放这里」：窗口关上后直接打开缝合预览（写法、思维链接入），不停在缝合页让人以为已经缝好
    // 2.12.7 缝完一组，窗口自动再打开，只列还没缝的组（用这次的推荐结果，不再请求）；预览里取消就停下
    let controller = null, tick = 0, views = [], win = null, runs = aipRuns(sig), cur = -1, chosen = null;
    const doneG = new Set();
    const close = () => win?.querySelector(".pa-sheet-x")?.click();
    // 推荐记录：两次以上（或这次没推荐成、之前有）时显示「第 1 次 / 第 2 次」，下面小字是时间；换过模型时再写一行这次用的模型
    const runsRow = () => {
      if (runs.length < 2 && !(runs.length && cur < 0)) return "";
      const tabs = runs.map((r, i) => `<button type="button" role="tab" aria-selected="${i === cur}" data-x="run" data-r="${i}" title="${esc(r.label || "")}"><span>第 ${i + 1} 次</span><small>${esc(aipTime(r.at))}</small></button>`).join("");
      const mixed = new Set(runs.map((r) => r.label)).size > 1;
      return `<div class="pa-aip-runs" role="tablist" aria-label="推荐记录">${tabs}</div>${mixed && runs[cur] ? `<p class="pa-aip-runmeta">${esc(runs[cur].label || "")}</p>` : ""}`;
    };
    // 每条条目在某一次推荐里排到的第一个位置
    const posKey = (m) => {
      const f = m && fixPlace(d, m);
      return f ? JSON.stringify(f) : "";
    };
    const bestByEntry = (r) => {
      const map = new Map();
      for (const g of r.result.groups) {
        const k = (g.places || []).map((p) => posKey(p.marker)).find(Boolean) || "";
        for (const n of g.entries) map.set(n, k);
      }
      return map;
    };
    // 这一组的位置在几次推荐里出现：一次推荐里这组过半的条目排到同一个位置就算
    const agreeText = (v) => {
      if (runs.length < 2 || !v.places[0]) return "";
      const k = JSON.stringify(v.places[0].marker);
      const n = runs.map(bestByEntry).filter((m) => v.entries.filter((e) => m.get(e) === k).length * 2 > v.entries.length).length;
      return n === runs.length ? `<p class="pa-aip-agree pa-aip-all">${n} 次都推荐这里</p>` : `<p class="pa-aip-agree">${runs.length} 次里 ${n} 次推荐这里</p>`;
    };
    // 2.11.33 一组一段：组名和条数（点开看全部条目，点「收起」合上）→ 放到哪（加粗）和原因、「放这里」→ 其他位置收起
    const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    const TO = '<svg class="pa-aip-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v7a4 4 0 0 0 4 4h9"/><path d="m15 11 4 4-4 4"/></svg>';
    // 组名：模型起的 → 第一条分隔条目的标题 → 来源预设里共同的分组 → 第一条的名字
    const groupName = (v) => {
      if (v.name) return v.name.replace(/^[「『"]+|[」』"]+$/g, "");
      const dv = v.names.map(placeDivider).find((x) => x && x.kind !== "close");
      if (dv) return dv.title.split(/[·・｜|]/)[0].trim() || dv.title;
      const gs = new Set(v.items.map((it) => {
        const g = it?.srcDraft && it.srcId ? it.srcDraft.groupOf(it.srcId) : null;
        return g ? placeFlat(it.srcDraft.group(g)?.name) : "";
      }));
      const g = gs.size === 1 ? [...gs][0] : "";
      return g || (v.names.length > 1 ? `${v.names[0]} 等` : v.names[0]);
    };
    // 条目一行一条；分隔条目（┌──本体文风──┐ 之类）只留标题，当小标题
    const listHtml = (v) => v.names.map((n) => {
      const dv = placeDivider(n);
      return dv ? `<li class="pa-aip-div${dv.kind === "close" ? " pa-aip-end" : ""}" title="${esc(n)}">${esc(dv.title)}</li>` : `<li>${esc(n)}</li>`;
    }).join("");
    const placeRow = (gi, p, i) => `<div class="pa-aip-place${i ? "" : " pa-aip-best"}">${i ? "" : TO}
        <div class="pa-aip-pt"><p class="pa-aip-pos">${esc(placeText(d, p.marker))}</p>${p.reason ? `<p class="pa-aip-why">${esc(p.reason)}</p>` : ""}${i ? "" : agreeText(views[gi])}</div>
        <button class="pa-btn pa-btn-s${!i && gi === 0 && !doneG.size ? " pa-btn-primary" : ""}" data-x="use" data-g="${gi}" data-i="${i}" type="button">放这里</button>
      </div>`;
    const card = (v, gi) => {
      const best = v.places[0], alt = v.places.slice(1), few = v.names.length <= 3, name = groupName(v);
      return `<section class="pa-aip-grp" data-g="${gi}">
          <div class="pa-aip-head">
            <h3 class="pa-aip-name" title="${esc(name)}">${esc(name)}</h3>
            ${few ? `<span class="pa-aip-n">${v.names.length} 条</span>` : `<button class="pa-aip-n pa-aip-tog" data-x="list" data-g="${gi}" type="button" aria-expanded="false" aria-controls="pa-aip-l${gi}"><span>${v.names.length} 条</span>${CHEV}</button>`}
          </div>
          ${few ? `<p class="pa-aip-few">${v.names.map(esc).join("、")}</p>` : `<ol class="pa-aip-list" id="pa-aip-l${gi}" hidden>${listHtml(v)}</ol>`}
          ${best ? placeRow(gi, best, 0) : `<div class="pa-aip-place"><span class="pa-aip-ic"></span><div class="pa-aip-pt"><p class="pa-aip-pos pa-aip-none">没有推荐位置</p></div><button class="pa-btn pa-btn-s" data-x="only" data-g="${gi}" type="button">只选这几条</button></div>`}
          ${alt.length ? `<button class="pa-link pa-aip-more" data-x="alt" data-g="${gi}" type="button" aria-expanded="false" aria-controls="pa-aip-a${gi}"><span>其他位置 ${alt.length}</span>${CHEV}</button>
          <div class="pa-aip-alt" id="pa-aip-a${gi}" hidden>${alt.map((p, i) => placeRow(gi, p, i + 1)).join("")}</div>` : ""}
        </section>`;
    };
    const againBtn = (text) => `<button class="pa-link pa-aip-again" data-x="again" type="button"${runs.length >= AIP_RUNS ? ` title="最多留 ${AIP_RUNS} 次，再推荐会去掉最早的一次"` : ""}>${text}</button>`;
    const showRun = (i) => d.withReadIndex(() => {
      cur = i;
      const r = runs[i].result;
      views = r.groups.map((g) => ({ name: g.name || "", entries: g.entries, keys: g.entries.map((n) => keys[n - 1]), items: g.entries.map((n) => items[n - 1]), names: g.entries.map((n) => items[n - 1]?.name || "条目"), places: g.places.map((p) => ({ ...p, marker: fixPlace(d, p.marker) })).filter((p) => p.marker) }));
      res.innerHTML = runsRow() + (r.cut ? `<p class="pa-hint pa-aip-cut">回复被截断：收到 ${r.cut} 组，其余条目在最后一组，没有推荐位置。</p>` : "") + views.map(card).join("") + againBtn("重新推荐");
    });
    // 缝完一组后：位置按缝完的目标预设重新核对，只列还没缝的组；第一组的第一个位置为主按钮
    const showLeft = () => d.withReadIndex(() => {
      for (const v of views) v.places = v.places.map((p) => ({ ...p, marker: fixPlace(d, p.marker) })).filter((p) => p.marker);
      const left = views.map((v, gi) => [v, gi]).filter(([, gi]) => !doneG.has(gi));
      res.innerHTML = left.map(([v, gi]) => card(v, gi)).join("");
      res.querySelector(".pa-aip-best [data-x=use]")?.classList.add("pa-btn-primary");
    });
    const run = async () => {
      controller = new AbortController();
      cur = -1;
      const label = auxLabel(auxTarget("suture"));
      body.querySelector('[data-x="label"]').textContent = auxTarget("suture").name;
      const t0 = Date.now();
      res.innerHTML = '<div class="pa-aip-wait"><span class="pa-spin" aria-hidden="true">' + ICON.refresh + '</span><span>正在推荐… <span data-x="sec">0</span> 秒</span><button class="pa-btn pa-btn-s" data-x="cancel" type="button">取消</button></div>';
      tick = setInterval(() => { const x = res.querySelector('[data-x="sec"]'); if (x) x.textContent = String(Math.round((Date.now() - t0) / 1e3)); }, 1e3);
      try {
        // 2.12.7 回复上限 8192：带思考的模型先花掉一部分，4000 时 JSON 常被截断
        const r = await auxRequest("suture", req.messages, { signal: controller.signal, maxTokens: 8192, timeout: 18e4 });
        const parsed = parsePlaceReply(r.text, req.map, items.length);
        runs = [...aipRuns(sig), { at: Date.now(), label, result: parsed }].slice(-AIP_RUNS);
        aipSave(sig, runs);
        if (body.isConnected) showRun(runs.length - 1);
      } catch (e) {
        if (!body.isConnected) return;
        res.innerHTML = runsRow() + (/已取消$/.test(e.message) ? `<p class="pa-hint">已取消。</p>${againBtn("重新推荐")}`
          : `<p class="pa-warn"${e.raw ? ` title="${esc(e.raw)}"` : ""}>${esc(e.message)}</p>${againBtn("重试")}`);
      } finally {
        clearInterval(tick);
        controller = null;
      }
    };
    // 只选上这一组的条目；还没缝的其余各组带着各自最好的位置排队（关掉窗口后在底栏「接着缝」）
    const pairs = (w) => w.keys.map((k, n) => [k, w.items[n]]).filter(([, it]) => it);
    const keepGroup = (gi) => {
      st.aiQueue = views.filter((_, j) => j !== gi && !doneG.has(j)).map((w) => ({ target: d.name, marker: w.places[0]?.marker || null, items: pairs(w) })).filter((q) => q.items.length);
      st.picked.clear();
      for (const [k, it] of pairs(views[gi])) st.picked.set(k, it);
      renderSrc();
      return st.aiQueue.reduce((n, q) => n + q.items.length, 0);
    };
    body.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-x]");
      const x = btn?.dataset.x;
      if (x === "cancel") return controller?.abort();
      if (x === "again") return run();
      if (x === "aux") { close(); return app.show?.("aux"); }
      if (x === "run") {
        const focused = document.activeElement === btn;
        showRun(Number(btn.dataset.r));
        if (focused) res.querySelector('[data-x="run"][aria-selected="true"]')?.focus();
        return;
      }
      const gi = Number(btn?.dataset.g);
      const v = views[gi];
      // 条目列表、其他位置：再点一下收起
      if ((x === "list" || x === "alt") && v) {
        const box = body.querySelector(`#${btn.getAttribute("aria-controls")}`);
        box.hidden = !box.hidden;
        btn.setAttribute("aria-expanded", String(!box.hidden));
        btn.firstElementChild.textContent = !box.hidden ? "收起" : x === "list" ? `${v.names.length} 条` : `其他位置 ${v.places.length - 1}`;
        return;
      }
      if (x === "only" && v) {
        const rest = keepGroup(gi);
        close();
        return toast(`已选这 ${v.keys.length} 条，到「到」一栏选位置${rest ? `；其余 ${rest} 条稍后「接着缝」` : ""}`);
      }
      if (x !== "use" || !v) return;
      const p = v.places[Number(btn.dataset.i)];
      let now;
      try { now = target(); } catch { now = null; }
      const m = now && now.name === d.name ? fixPlace(now, p.marker) : null;
      if (!m) return toast("目标预设变了，这个位置已经不在了，请重新推荐", "warning");
      chosen = { gi, m };
      close();
    });
    for (let round = 0; ; round++) {
      chosen = null;
      const left = views.length - doneG.size;
      await sheet({ title: round ? `AI 推荐位置 · 还剩 ${left} 组` : "AI 推荐位置", body, actions: [], onMount: (w) => {
        win = w;
        if (round) showLeft();
        else if (runs.length && runs.at(-1).label === auxLabel(auxTarget("suture"))) showRun(runs.length - 1);
        else run();
      } });
      controller?.abort();
      clearInterval(tick);
      if (!chosen) return;
      const { gi, m } = chosen;
      keepGroup(gi);
      st.marker = m;
      // 组内的位置：先把那一组展开，才看得见位置标记
      const gid = m.at === "gstart" ? m.gid : m.at === "row" ? d.groupOf(m.id) : null;
      if (gid && st.dstFoldKey) toggleOpen(d, st.dstFoldKey, gid, true);
      if (layout() === "switch") setSide("dst");
      renderDst();
      scrollToView(dstList.querySelector(".pa-insert-mark"));
      // 预览里取消：停在缝合页，这一组和位置都还选着，其余的在底栏「接着缝」
      if (!await review()) return;
      doneG.add(gi);
      if (doneG.size >= views.length) return;
    }
  }
  // 2.11.31 接着缝：选上排队的下一组和它推荐的位置
  async function aiQueueNext() {
    const q = st.aiQueue.shift();
    if (!q) return;
    st.picked.clear();
    for (const [k, v] of q.items) st.picked.set(k, v);
    let d = null;
    try { d = target(); } catch {}
    st.marker = d && d.name === q.target && q.marker ? fixPlace(d, q.marker) : null;
    if (st.marker) {
      const gid = st.marker.at === "gstart" ? st.marker.gid : st.marker.at === "row" ? d.groupOf(st.marker.id) : null;
      if (gid && st.dstFoldKey) toggleOpen(d, st.dstFoldKey, gid, true);
    }
    renderSrc();
    renderDst();
    // 2.12.6 位置还在：直接打开缝合预览；位置没了才停在缝合页让人重选。2.12.7 缝好后接着打开下一组的预览
    if (st.marker) {
      scrollToView(dstList.querySelector(".pa-insert-mark"));
      if (await review() && st.aiQueue.length) return aiQueueNext();
      return;
    }
    toast(`已选 ${q.items.length} 条，在「到」一栏选位置`);
  }
  // ask：来源不是预设或含正则的文件时（世界书、粘贴等），先问从哪个预设缝
  async function regexSuture({ ask = false } = {}) {
    if (st.dstType !== "preset") return toast("正则只能缝入预设，请将目标切换为「预设」");
    try {
      let source = regexSourceDraft();
      if (!source && ask) {
        const v = await pickName({ title: "缝合哪个预设的正则", current: st.srcPreset, items: listPresets().map((n) => ({ value: n, sub: n === focusPreset() ? "目标" : "" })) });
        if (!v) return;
        source = getDraft(v);
      }
      if (!source) return toast(st.srcType === "file" && st.fileKind === "world" ? "世界书文件不含正则" : "请先选择来源预设或文件");
      await presetRegexDialog(source, target());
      if (regexSource()) renderSrc();
    } catch (err) { toast("正则缝制失败：" + err.message, "error"); }
  }
  page.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-st]")?.dataset.st;
    if (!a) return;
    // 取消：清掉已选的条目和缝合位置
    if (a === "clear") {
      st.picked.clear();
      st.aiQueue = [];
      st.marker = null;
      st.wbMarker = null;
      renderSrc();
      renderDst();
    }
    if (a === "go") st.dstType === "world" ? reviewWorld() : review();
    if (a === "aiplace") return aiPlace();
    if (a === "aiqueue") return aiQueueNext();
    if (a === "regex") return regexSuture();
    if (a === "migrate") return migrateAsk();
    if (a === "picked") return pickedSheet();
    if (a === "srcsearch") return searchSrc();
    if (a === "dstsearch") return searchDst();
    if (a === "srctype") return setSrcType(await pickName({ title: "从哪里缝", current: st.srcType, search: false, items: SRC_TYPES.map(([k, l]) => ({ value: k, label: l, sub: { file: "预设、世界书或正则" }[k] || "" })) }));
    if (a === "dsttype") return setDstType(await pickName({ title: "缝到哪里", current: st.dstType, search: false, items: st.srcType === "regex" ? [{ value: "preset", label: "预设正则" }] : [{ value: "preset", label: "预设" }, { value: "world", label: "世界书" }] }));
    if (a === "srcmenu") {
      // 2.6.1 缝合正则移到来源类型「正则」；预设文件里的正则从这里缝
      let fileRegex = 0;
      try { fileRegex = st.srcType === "file" && st.fileKind === "preset" ? presetRegexList(st.fileDraft).length : 0; } catch {}
      const menuItems = [
        ...(fileRegex ? [{ label: "缝合文件中的正则", sub: `文件中有 ${fileRegex} 条正则`, value: "regex" }] : []),
        { label: "搬到新版", sub: "只搬走旧版里自己缝入的条目，按原位置放进新版", value: "migrate" },
        { label: "合并新版", sub: "对比新版和自改旧版，逐条勾选更新并入旧版", value: "merge" }
      ];
      const v = await pickBox("工具", menuItems, { cls: "pa-pop-rich" });
      if (v === "regex") return regexSuture();
      if (v === "regexask") return regexSuture({ ask: true });
      if (v === "migrate") return migrateAsk();
      if (v === "merge") return mergeNewVersion();
    }
    if (a === "wbundo") undoWorld();
    if (a === "newgroup") {
      st.newName = true;
      renderDst();
      const inp = ngbar.querySelector(".pa-ng-in");
      if (inp) { inp.value = ""; setTimeout(() => inp.focus(), 30); }
    }
    if (a === "ngcancel") {
      st.newName = null;
      renderDst();
    }
  });
  // 2.12.17 选旧版、新版：一个窗口两个下拉框，可一键互换。默认按来源、目标填好
  async function pickVersions(title, oldName, newName) {
    const names = listPresets();
    const opt = (cur) => `<option value="">（选一个预设）</option>${names.map((n) => `<option value="${esc(n)}"${n === cur ? " selected" : ""}>${esc(n)}</option>`).join("")}`;
    const body = el(`<div class="pa-form pa-verpick">
        <label class="pa-field"><span>旧版</span><select class="pa-select" data-v="old">${opt(oldName)}</select></label>
        <button type="button" class="pa-btn pa-btn-s pa-verswap" data-v="swap">⇄ 互换</button>
        <label class="pa-field"><span>新版</span><select class="pa-select" data-v="new">${opt(newName)}</select></label>
      </div>`);
    body.querySelector("[data-v=swap]").addEventListener("click", () => {
      const a = body.querySelector("[data-v=old]"), b = body.querySelector("[data-v=new]");
      [a.value, b.value] = [b.value, a.value];
    });
    return sheet({ title, place: "center", body, noFocus: true, actions: [{ label: "取消", value: null }, { label: "下一步", kind: "primary", validate: (w) => {
      const o = w.querySelector("[data-v=old]").value, n = w.querySelector("[data-v=new]").value;
      if (!o || !n) { toast("请选好旧版和新版"); return false; }
      if (o === n) { toast("旧版和新版是同一个预设"); return false; }
      return true;
    }, value: (w) => ({ old: w.querySelector("[data-v=old]").value, neu: w.querySelector("[data-v=new]").value }) }] });
  }
  // 搬到新版：来源、目标都是预设且不同时直接比对；否则先选旧版、新版
  async function migrateAsk() {
    const src = st.srcType === "preset" ? st.srcPreset : null;
    const dst = st.dstType === "preset" ? focusPreset() : null;
    if (src && dst && src !== dst) return migrate(src, dst);
    const r = await pickVersions("搬到新版", src, dst);
    if (r) return migrate(r.old, r.neu);
  }
  // 2.10.0 合并新版：来源（预设或预设文件）= 新版，目标预设 = 旧版。2.12.17 方向不对时可在窗口里互换，来源、目标不是预设时先选
  async function mergeNewVersion() {
    const fromFile = st.srcType === "file" && st.fileKind === "preset";
    try {
      let neu = fromFile ? st.fileDraft : st.srcType === "preset" && st.srcPreset ? getDraft(st.srcPreset) : null;
      let old = st.dstType === "preset" ? target() : null;
      if (!neu || !old || !fromFile && neu.name === old.name) {
        const r = await pickVersions("合并新版", old?.name || null, neu && !fromFile ? neu.name : null);
        if (!r) return;
        neu = getDraft(r.neu);
        old = getDraft(r.old);
      }
      const run = (n, o) => presetMergeDialog(n, o, { onSwap: listPresets().includes(n.name) && listPresets().includes(o.name) ? () => run(getDraft(o.name), getDraft(n.name)) : null });
      await run(neu, old);
    } catch (err) { toast("无法合并：" + err.message, "error"); }
  }
  // 已选条目清单：跨预设、世界书、粘贴选的都在这里，可以单独去掉
  async function pickedSheet() {
    if (!st.picked.size) return;
    const body = el('<div class="pa-pick"></div>');
    const paint = () => {
      const rows = [...st.picked.entries()];
      body.innerHTML = rows.map(([k, v]) => `<div class="pa-pick-item pa-picked-row"><span><b>${esc(v.name || "（无名）")}</b><small>${esc(v.from || "")}</small></span><button class="pa-btn pa-btn-s" data-k="${esc(k)}">去掉</button></div>`).join("") || '<p class="pa-hint">没有已选的条目</p>';
    };
    paint();
    body.addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]");
      if (!b) return;
      st.picked.delete(b.dataset.k);
      paint();
      renderSrc();
    });
    await sheet({ title: "已选的条目", place: "center", body, actions: [{ label: "完成", kind: "primary", value: true }] });
    renderSrc();
  }
  // 这条材料所在的来源分组是不是整组都选了（酒馆位置条目不算）
  function sourceGroups(entries) {
    const picked = new Map(), complete = new Map();
    for (const { src } of entries) {
      const sd = src.srcDraft;
      if (!sd) continue;
      if (!picked.has(sd.name)) picked.set(sd.name, new Set());
      picked.get(sd.name).add(src.srcId);
    }
    for (const { src } of entries) {
      const sd = src.srcDraft;
      if (!sd || complete.has(sd)) continue;
      const groups = new Map();
      sd.withReadIndex(() => {
        for (const { identifier: id } of sd.order) {
          const g = sd.groupOf(id);
          if (!g || sd.isMarker(id)) continue;
          if (!picked.get(sd.name).has(id)) groups.set(g, null);
          else if (!groups.has(g)) groups.set(g, { key: `${sd.name}|${g}`, name: sd.group(g)?.name || "分组" });
        }
      });
      complete.set(sd, groups);
    }
    return complete;
  }
  // spec（1.6.0 搬到新版用）：{ entries: [{ src, marker, hook }] }，每条可以有自己的位置；不传时用左边选中的条目和右边选的位置
  async function review(spec = null) {
    const d = target();
    let entries;
    if (spec) entries = spec.entries.map((e) => ({ ...e, marker: fixPlace(d, e.marker) || { at: "top" } }));
    else {
      const marker = fixPlace(d, st.marker);
      if (!marker) return renderDst();
      entries = [...st.picked.values()].map((src) => ({ src, marker }));
    }
    if (!entries.length) return;
    const tgtProf = profilePreset(d);
    const previewRev = d.rev;
    const targetVars = d.withReadIndex(() => hookIndex(d, tgtProf.a));
    const complete = spec ? null : sourceGroups(entries);
    const posCache = /* @__PURE__ */ new Map();
    const posOf = (marker) => {
      const k = JSON.stringify(marker);
      if (!posCache.has(k)) {
        const pw = placeOf(d, marker);
        posCache.set(k, { key: k, marker, where: pw.where, gid: pw.gid, t: inferTarget(d, pw.where, pw.gid), tgtWr: wrappersAt(d, tgtProf, insertionIndex(d, pw.where)) });
      }
      return posCache.get(k);
    };
    const srcProfs = /* @__PURE__ */ new Map();
    const items = entries.map(({ src, marker, hook, enabled }) => {
      let desc = null;
      if (src.srcDraft && src.srcId) {
        try {
          if (!srcProfs.has(src.srcDraft)) srcProfs.set(src.srcDraft, profilePreset(src.srcDraft));
          desc = describeEntry(src.srcDraft, src.srcId, srcProfs.get(src.srcDraft));
        } catch (e) {
          console.warn("[麦当劳] 来源分析失败", e);
        }
      }
      // 缝后开关默认与来源条目一致：来源开着就勾选，关着就不勾选（看条目自身开关，不看分组总开关）
      const from = enabled ?? (src.srcDraft && src.srcId ? src.srcDraft.order.find((o) => o.identifier === src.srcId)?.enabled !== false : true);
      return { src: { ...src, sections: desc?.inside || [] }, desc, choice: hook ? { hook: true } : {}, autoHook: !!spec && !hook, manual: null, enabled: from, srcEnabled: from, srcGroup: complete?.get(src.srcDraft)?.get(src.srcDraft.groupOf(src.srcId)) || null, pos: posOf(marker) };
    });
    // 缝来的格式条目要靠来源预设的显示正则美化；目标没有对应正则时提醒，缝完可一起缝正则
    const regexDeps = /* @__PURE__ */ new Map();
    const bySource = new Map();
    for (const it of items) {
      const sd = it.src.srcDraft;
      if (!sd || sd === d) continue;
      if (!bySource.has(sd)) bySource.set(sd, []);
      bySource.get(sd).push(it);
    }
    for (const [sd, rows] of bySource) {
      const deps = presetRegexFormatDeps(sd, d, rows.map((it) => it.src.content));
      const indices = new Set();
      rows.forEach((it, i) => {
        it.regexDeps = deps[i];
        deps[i].forEach((x) => indices.add(x.index));
      });
      if (indices.size) regexDeps.set(sd, indices);
    }
    const single = posCache.size === 1;
    const P0 = items[0].pos;
    const { gid, t } = P0;
    const marker = P0.marker;
    const tgtWr = P0.tgtWr;
    // 整组选中的来源分组：成员排在一起（在第一次出现的位置），缝到组外时可以保持成组
    const groupKeys = [];
    for (const it of items) if (it.srcGroup && !groupKeys.some((g) => g.key === it.srcGroup.key)) groupKeys.push(it.srcGroup);
    items.splice(0, items.length, ...items.reduce((acc, it) => {
      if (!it.srcGroup) acc.push(it);
      else if (!acc.some((x) => x.srcGroup?.key === it.srcGroup.key)) acc.push(...items.filter((x) => x.srcGroup?.key === it.srcGroup.key));
      return acc;
    }, []));
    const grpDefault = groupKeys.length ? "keep" : "none";
    const grpOpts = [...(groupKeys.length ? [["keep", `保留原分组`]] : []), ["none", "不分组"], ["new", "放入新分组"]];
    const grpRow = gid || !single || spec ? "" : `<div class="pa-tc-field pa-grp-row"><span class="pa-tc-k">归入分组</span>
                <input type="hidden" data-g="grp" value="${grpDefault}">
                <div class="pa-seg pa-seg-s pa-grp-seg" role="radiogroup" aria-label="归入分组">
                    ${grpOpts.map(([val, lbl]) => `<button type="button" role="radio" class="${val === grpDefault ? "on" : ""}" aria-checked="${val === grpDefault}" data-grp-opt="${val}">${esc(lbl)}</button>`).join("")}
                </div>
                <input class="pa-input pa-input-s" data-g="gname" placeholder="新分组名称" hidden></div>`;
    const fromLabel = (it) => {
      const f = String(it.src.from || "").replace(/^世界书\s*/, "");
      return f && f !== "粘贴" ? f : "";
    };
    const nameOf = (it) => it.customName ?? (settings().nameWithSource && fromLabel(it) ? `${it.src.name}（来自${fromLabel(it)}）` : it.src.name);
    const analysisLines = [
      tgtProf.lines.length ? `<b class="pa-sub">目标预设怎样让条目生效</b><ul class="pa-notes">${tgtProf.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "",
      ...[...srcProfs].map(([sd, pr]) => pr.lines.length ? `<b class="pa-sub">来源「${esc(sd.name)}」怎样让条目生效</b><ul class="pa-notes">${pr.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "")
    ].join("");
    // 2.12.20 总控卡收成三行：去向摘要（详情 ▾ 展开分组、写法、注明来源）、缝后开启、接入思维链
    const detId = accId("tc");
    const details = `${grpRow}
                <div class="pa-tc-field" data-mode-sec><span class="pa-tc-k">条目写法</span>
                <div class="pa-modebar"><span class="pa-modebar-n" aria-live="polite"></span><div class="pa-seg pa-seg-s" role="group" aria-label="条目写法"><button type="button" data-g="mode-raw" aria-pressed="false">原样</button><button type="button" data-g="mode-fix" aria-pressed="false">按目标写法</button></div></div>
                <small data-mode-hint></small>
                <label class="pa-inline-check"><input type="checkbox" data-g="inj" ${settings().followTargetInjection ? "checked" : ""}> 角色和位置也随目标</label>
                ${analysisLines ? `<details class="pa-explain"><summary>分析</summary><div class="pa-explain-body">${analysisLines}</div></details>` : ""}
                </div>
                <div class="pa-tc-from"><label class="pa-inline-check"><input type="checkbox" data-g="from" ${settings().nameWithSource ? "checked" : ""}> 名称后注明来源</label><small>记住此偏好</small></div>`;
    const body = el(`<div class="pa-review">
            <div class="pa-target-card">
                <div class="pa-tc-row pa-tc-where">
                    <div class="pa-tc-t"><b>${single ? `到${esc(placeText(d, marker))}` : `缝到 ${posCache.size} 个位置`}</b><small data-tc-sum></small></div>
                    <button type="button" class="pa-btn pa-btn-s pa-tc-more" data-g="more" aria-expanded="false" aria-controls="${detId}">详情${CARET_SVG}</button>
                </div>
                ${accBox(`<div class="pa-tc-det">${details}</div>`, false, detId)}
                ${sutureEnableTools()}
                <div class="pa-tc-row pa-hookbar" title="每接入一条，思考多一个问题"><span class="pa-tc-k pa-hookbar-n"></span><div class="pa-seg pa-seg-s" role="group" aria-label="接入思维链"><button type="button" data-g="hook-none" aria-pressed="false">不接入</button><button type="button" data-g="hook-rec" aria-pressed="false">推荐</button><button type="button" data-g="hook-all" aria-pressed="false">全部</button></div></div>
                <p class="pa-warn pa-hookbar-warn" hidden></p>
            </div>
            <div class="pa-items"></div>
        </div>`);
    const box = body.querySelector(".pa-items");
    const initName = (() => {
      const id = findInitEntry(d);
      return id ? d.prompt(id)?.name : null;
    })();
    // 正文缩略预览：开头几行 + 结尾几行（变量、标题这些改动通常就在头尾）
    const snip = (text) => {
      const lines = String(text || "").split("\n").filter((l) => l.trim() && !/^\s*(-{3,}|\*{3,}|={3,})\s*$/.test(l));
      const cut = (l) => (l = l.trim(), l.length > 46 ? l.slice(0, 46) + "…" : l);
      const show = lines.length <= 5 ? lines.map(cut) : [...lines.slice(0, 2).map(cut), "⋯", ...lines.slice(-2).map(cut)];
      return esc(show.join("\n"));
    };
    const hookBlock = (it) => {
      const h = it.hook;
      if (h.status !== "hook") return `<div class="pa-hook pa-hook-${esc(h.status)}"><small><b>思维链：</b>${esc(h.text)}</small></div>`;
      const cotName = esc(d.prompt(h.cotId)?.name || "");
      const more = (h.cotIds || []).length > 1 ? `（共 ${h.cotIds.length} 个思维链版本）` : "";
      let detail = "";
      if (it.hookOn && h.mode === "text") {
        detail = hookFields(d, h, true);
      } else if (it.hookOn && (h.mode === "append" || h.mode === "slot")) {
        detail = `<label class="pa-field pa-field-wide"><span>${h.mode === "slot" ? "登记的问句" : "追加的内容"}</span><input class="pa-input" data-c="hq" value="${esc(h.question)}"></label>
            <small>条目末尾添加 {{${h.mode === "slot" ? "setvar" : "addvar"}::${esc(h.varName)}::…}}。「${cotName}」已读取「${esc(h.varName)}」，思维链不变。</small>`;
      } else if (it.hookOn) {
        detail = `<div class="pa-item-ctl">
                <label class="pa-field"><span>问句变量</span><input class="pa-input pa-input-s" data-c="hv" value="${esc(h.varName)}"></label>
                <label class="pa-field pa-field-wide"><span>思维链中的问句</span><input class="pa-input" data-c="hq" value="${esc(h.question)}"></label></div>
            ${h.clash ? `<p class="pa-warn">目标中已有变量「${esc(h.varName)}」，同名会互相覆盖，请更换名称</p>` : ""}
            <small>条目末尾添加 {{setvar::${esc(h.varName)}::…}}；${initName ? `「${esc(initName)}」中添加一行清空` : "未找到初始化条目，不添加清空"}；「${cotName}」${more}中${h.anchorVar ? `在 {{getvar::${esc(h.anchorVar)}}} 之后` : ""}添加 {{getvar::${esc(h.varName)}}}。</small>`;
      }
      return `<div class="pa-hook">
            <label class="pa-inline-check"><input type="checkbox" data-c="hook" ${it.hookOn ? "checked" : ""}> <b>接入思维链</b>${h.on ? '<span class="pa-chip pa-chip-cot">推荐</span>' : ""}</label>
            <small>${esc(h.text)}${it.hookOn || h.on ? "" : "。" + esc(h.offHint || "")}</small>${(h.warns || []).map((w) => `<p class="pa-warn">${esc(w)}</p>`).join("")}${detail}</div>`;
    };
    const renderItem = (it, i, analysis = tgtProf.a) => {
      const { t, where, gid, tgtWr } = it.pos;
      const src = { ...it.src, name: it.src.name };
      const base = { ...it.choice };
      delete base.shape;
      const planFix = planItem(src, t, base);
      const planSlot = t.slot && !planFix.slotAllowed ? planItem(src, t, { ...base, shape: t.slot.shape }) : null;
      const rawContent = String(it.src.content || "");
      const same = planFix.content.trim() === rawContent.trim();
      let mode = it.choice.mode || (same ? "raw" : "fix");
      if (mode === "slot" && !planSlot) mode = "fix";
      it.mode = mode;
      // 两边写法相同、又没有多选一可加时，只有原样一种缝法，不参与顶部的批量切换
      it.choosable = !(same && !planSlot);
      const chosen = mode === "raw" ? { content: rawContent, label: planFix.label, want: { shape: "plain" }, slotAllowed: false } : mode === "slot" ? planSlot : planFix;
      it.plan = chosen;
      const taken = new Set(items.filter((o) => o !== it && o.hookOn && o.hook?.varName).map((o) => o.hook.varName));
      const srcCot = it.desc?.cot ? ["var", "chain", "mention"].includes(it.desc.cot.level) : null;
      const collectors = chosen.want?.shape === "wrap" && chosen.want.varName === t.varName ? t.readerIds.filter((r) => !isCotEntry(d, r)) : [];
      try {
        it.hook = planHook(d, where, gid, { content: chosen.content, name: it.src.name, label: planFix.label }, { taken, textTarget: it.choice.textTarget, varName: it.choice.hookVar || void 0, question: it.choice.hookQ ?? void 0, srcCot, allowSlot: mode === "slot" || planFix.slotAllowed, collector: collectors.length ? d.prompt(collectors[0])?.name : null, analysis });
      } catch (e) {
        console.warn("[麦当劳] 思维链检查失败", e);
        it.hook = { status: "skip", on: false, text: "思维链检查出错，已跳过" };
      }
      // 搬到新版：没有缝合记录的条目，原预设的思维链读取过它就默认接入
      if (it.autoHook && it.choice.hook === void 0) it.choice.hook = !!it.hook.on;
      // 1.4.1：默认不接入（每接入一条，思维链就多一问，思考时间变长）；推荐与否见 hook.on，由顶部「推荐接入」一键勾选
      it.hookOn = it.hook.status === "hook" && !!it.choice.hook;
      if (it.hookOn && it.hook.mode === "text") it.choice.textTarget = it.hook.cotId;
      it.finalContent = it.hookOn ? contentWithHook(chosen.content, it.hook) : chosen.content;
      // 两边差异提醒（不管哪种缝法都要知道的）
      const warns = [];
      const sp = it.src.prompt;
      if (sp?.injection_position === 1) warns.push(`来源中此条目插入聊天记录（深度 ${sp.injection_depth ?? 4}）。原样缝合时保留；按目标写法缝合时${settings().followTargetInjection ? "改为普通位置" : "同样保留"}`);
      if ((sp?.injection_trigger || []).length) warns.push("来源中此条目只在特定生成类型下发送，此设置一并保留");
      const raw = it.src.raw;
      if (raw && !raw.constant && (raw.key || []).length) warns.push(`在世界书中按关键词触发（${raw.key.slice(0, 4).join("、")}${raw.key.length > 4 ? "等" : ""}），缝进预设后会一直生效`);
      if (hasScript(it.src.content || "")) warns.push("含脚本（如 EJS），需要安装相应插件才能生效");
      if (hasConditional(it.src.content || "")) warns.push("含 {{if}} 条件，条件中的变量需在目标中存在");
      for (const dep of it.regexDeps || []) warns.push(`这条要求输出 ${dep.mark}，来源预设靠正则「${dep.name}」显示成美化，目标预设没有对应正则，缝入后只显示原文。确认缝合后可一起缝入`);
      for (const k of it.desc?.needsVars || []) {
        const nm2 = k.replace(/^全局:/, "");
        const has = targetVars.writers.has(nm2);
        if (!has) warns.push(`读取变量「${nm2}」，目标中没有条目写入此变量，该部分将为空`);
      }
      for (const w of it.desc?.inside || []) {
        const tw = tgtProf.wrappers.find((x) => x.name === w);
        if (!tw || tgtWr.includes(w)) continue;
        warns.push(`来源中此条目位于 ${tw.label} 之内。目标的 ${tw.label} 在「${d.prompt(tw.openId)?.name}」与「${d.prompt(tw.closeId)?.name}」之间，当前位置不在其中`);
      }
      const card = (value, title, sub, content, notes = []) => `<label class="pa-mode${mode === value ? " on" : ""}">
            <span class="pa-mode-head"><input type="radio" name="pa-mode-${i}" data-c="mode" value="${value}" ${mode === value ? "checked" : ""}><b>${esc(title)}</b><small>${esc(sub)}</small></span>
            <pre class="pa-snip">${snip(content)}</pre>
            ${notes.length && mode === value ? `<ul class="pa-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</label>`;
      const modes = same && !planSlot ? card("raw", "原样缝合", "两边写法相同，无需调整", rawContent) : [
        card("raw", "原样缝合", "不调整写法", rawContent),
        card("fix", "按目标写法缝合", `按「${d.name}」的写法调整`, planFix.content, [...(planFix.changes.length ? planFix.changes : ["正文不变，位置和角色与目标一致"]), ...planFix.warnings.map((w) => "注意：" + w)]),
        planSlot ? card("slot", `按目标写法缝合，并加入多选一「${t.slot.varName}」`, "开启后，同类中已开启的一条会被替换", planSlot.content, planSlot.changes) : ""
      ].join("");
      const showAdv = mode !== "raw" && (/[{]{2}/.test(chosen.content) || t.headerTpl || t.tagTpl || t.ownTag);
      const modeLabel = { raw: "原样", fix: "按目标写法", slot: "加入多选一" }[mode];
      const hookSub = it.hook.status !== "hook" ? "" : it.hookOn ? " · 接入思维链" : it.hook.on ? " · 推荐接思维链" : " · 可接思维链";
      // 默认收起，只显示一行状态；点开在下面呼吸展开详情
      return `<article class="pa-item${it.open ? " open" : ""}${it.enabled ? "" : " pa-item-off"}" data-i="${i}">
                ${sutureItemHead(i, it.open, nameOf(it), esc(modeLabel + hookSub), warns.length, it.enabled)}
                ${accBox(`<div class="pa-item-body">
                ${warns.length ? `<div class="pa-item-warns">${warns.map((w) => `<p class="pa-warn">${esc(w)}</p>`).join("")}</div>` : ""}
                <label class="pa-field"><span>条目名称</span><input class="pa-input pa-input-s" data-c="name" value="${esc(nameOf(it))}"></label>
                ${single ? "" : `<small class="pa-from">位置：${esc(placeText(d, it.pos.marker))}</small>`}
                ${it.desc ? `<details class="pa-was"><summary>在「${esc(it.src.from || "")}」中的作用</summary><ul class="pa-notes">${it.desc.lines.map((l) => `<li>${esc(l)}</li>`).join("")}${it.desc.cot ? `<li>${esc(it.desc.cot.text)}</li>` : ""}</ul></details>` : `<small class="pa-from">来自 ${esc(it.src.from || "")}</small>`}
                <div class="pa-modes" role="radiogroup">${modes}</div>
                ${hookBlock(it)}
                ${showAdv ? `<details class="pa-adv" ${it.choice.adv ? "open" : ""}><summary>高级</summary>
                <div class="pa-item-ctl">
                    <label class="pa-field"><span>标题或标签中的名称</span><input class="pa-input pa-input-s" data-c="label" value="${esc(planFix.label)}"></label>
                    ${chosen.want?.varName && (chosen.want.shape === "wrap" || chosen.want.shape === "tagname") ? `<label class="pa-field"><span>变量</span><input class="pa-input pa-input-s" data-c="var" value="${esc(chosen.want.varName)}"></label>
                    <label class="pa-field"><span>写入方式</span><select class="pa-select" data-c="op"><option value="add" ${chosen.want.op !== "set" ? "selected" : ""}>可叠加（开启几条就拼几条，addvar）</option><option value="set" ${chosen.want.op === "set" ? "selected" : ""}>多选一（只有最后一条开着的生效，setvar）</option></select></label>` : ""}
                    ${planFix.sourceShape.extras?.length ? `<label class="pa-inline-check"><input type="checkbox" data-c="extras" ${it.choice.keepExtras ? "checked" : ""}> 保留来源中的 ${planFix.sourceShape.extras.length} 个附加宏</label>` : ""}
                </div></details>` : ""}
                <details class="pa-body" ${it.bodyOpen ? "open" : ""}><summary>缝合后的完整正文${it.manual != null ? "（已手动修改）" : ""}</summary>
                <textarea class="pa-input pa-text" data-c="content" spellcheck="false">${esc(it.manual ?? it.finalContent)}</textarea>
                ${it.manual != null ? '<button class="pa-link" data-c="reset">撤销手动修改，按上方选项重新生成</button>' : ""}</details>
                </div>`, it.open, `pa-item-acc-${i}`)}
            </article>`;
    };
    const rerender = (art, it) => {
      const i = Number(art.dataset.i);
      it.bodyOpen = art.querySelector(".pa-body")?.open || void 0;
      it.choice.adv = art.querySelector(".pa-adv")?.open || void 0;
      repaint(art, d.withReadIndex(() => renderItem(it, i)));
    };
    const renderItems = () => d.withReadIndex(() => items.map((it, i) => renderItem(it, i)).join(""));
    box.innerHTML = renderItems();
    // 思维链批量选择：全部接入 / 推荐接入 / 全部不接入
    const hookable = () => items.filter((it) => it.hook?.status === "hook");
    // 缝后关着的条目不推荐接入：思维链会去想一条没开的内容
    const recommended = () => hookable().filter((it) => it.hook.on && it.enabled);
    const paintHookBar = () => {
      const bar = body.querySelector(".pa-hookbar");
      const hk = hookable(), recs = recommended();
      const n = hk.length, rec = recs.length;
      const on = items.filter((it) => it.hookOn);
      bar.hidden = !n;
      bar.querySelector("[data-g=hook-rec]").textContent = `推荐 ${rec}`;
      bar.querySelector(".pa-hookbar-n").textContent = `接入思维链 ${on.length}/${n}`;
      const now = !on.length ? "hook-none" : rec && on.length === rec && recs.every((it) => it.hookOn) ? "hook-rec" : on.length === n ? "hook-all" : "";
      bar.querySelectorAll("[data-g]").forEach((b) => { const x = b.dataset.g === now; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      const seg = bar.querySelector(".pa-seg");
      now ? seg.removeAttribute("data-none") : seg.setAttribute("data-none", "1");
      const warn = body.querySelector(".pa-hookbar-warn");
      warn.hidden = !n || rec <= 10;
      warn.textContent = rec > 10 ? `推荐的 ${rec} 条在来源中已被思维链读取。全部接入将增加 ${rec} 个思考问题，思考变长、易爆思维链。整套缝合时，只接入需重点落实的几条。` : "";
    };
    paintHookBar();
    // 写法批量切换：只算能选的条目；「全部按目标写法」不动已选多选一的条目
    const modeTarget = single ? `目标：${t.summary}${tgtWr.length ? `，在 <${tgtWr.join("> / <")}> 内` : ""}` : "";
    const grpSel = body.querySelector("[data-g=grp]");
    const grpName = body.querySelector("[data-g=gname]");
    const paintSum = () => {
      const ch = items.filter((it) => it.choosable);
      const fix = ch.filter((it) => it.mode !== "raw").length;
      const grp = !grpSel ? "" : grpSel.value === "keep" ? "保留原分组" : grpSel.value === "new" ? (grpName.value.trim() ? `放入新分组「${grpName.value.trim()}」` : "放入新分组") : "不分组";
      const mode = ch.length ? `按目标写法 ${fix}/${ch.length}` : "原样（与目标一致）";
      body.querySelector("[data-tc-sum]").textContent = [grp, mode, body.querySelector("[data-g=from]").checked ? "注明来源" : ""].filter(Boolean).join(" · ");
    };
    const paintModeBar = () => {
      const sec = body.querySelector("[data-mode-sec]");
      const ch = items.filter((it) => it.choosable);
      // 没有可选的条目时只写一行说明；有可选的条目时是「原样 | 按目标写法」滑动两段
      const none = !ch.length;
      sec.querySelector(".pa-modebar .pa-seg").hidden = none;
      sec.querySelector("[data-g=inj]").closest("label").hidden = none;
      const fix = ch.filter((it) => it.mode !== "raw").length;
      sec.querySelector(".pa-modebar-n").textContent = none ? "全部原样，两边写法相同" : `按目标写法 ${fix}/${ch.length}`;
      const now = none ? "" : fix === 0 ? "mode-raw" : fix === ch.length ? "mode-fix" : "";
      sec.querySelectorAll(".pa-modebar [data-g]").forEach((b) => { const x = b.dataset.g === now; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      const seg = sec.querySelector(".pa-modebar .pa-seg");
      now ? seg.removeAttribute("data-none") : seg.setAttribute("data-none", "1");
      const sameN = items.length - ch.length;
      const note = [modeTarget, !none && sameN ? `${sameN} 条两边写法相同` : ""].filter(Boolean).join("；");
      const hint = sec.querySelector("[data-mode-hint]");
      hint.textContent = note;
      hint.hidden = !note;
      paintSum();
    };
    paintModeBar();
    body.querySelector(".pa-modebar").addEventListener("click", (e) => {
      const g = e.target.closest("[data-g]")?.dataset.g;
      if (!g) return;
      for (const it of items) {
        if (!it.choosable) continue;
        const next = g === "mode-raw" ? "raw" : it.mode === "raw" ? "fix" : it.mode;
        if (next === it.mode) continue;
        it.choice.mode = next;
        it.manual = null;
      }
      box.innerHTML = renderItems();
      paintHookBar();
      paintModeBar();
    });
    body.querySelector("[data-g=more]").addEventListener("click", (e) => {
      const btn = e.currentTarget, acc = body.querySelector(`#${detId}`);
      accSet(acc, !acc.classList.contains("open"), btn);
    });
    body.querySelector(".pa-hookbar").addEventListener("click", (e) => {
      const g = e.target.closest("[data-g]")?.dataset.g;
      if (!g) return;
      for (const it of hookable()) {
        it.choice.hook = g === "hook-all" ? true : g === "hook-rec" ? !!it.hook.on && it.enabled : false;
        if (it.hook.mode !== "text") it.manual = null;
      }
      box.innerHTML = renderItems();
      paintHookBar();
    });
    bindSutureEnableTools(body, items);
    body.addEventListener("pa-enable-change", () => paintHookBar());
    const grpSeg = body.querySelector(".pa-grp-seg");
    const applyGrp = (val) => {
      if (!grpSel || !val) return;
      grpSel.value = val;
      grpSeg?.querySelectorAll("[data-grp-opt]").forEach((b) => {
        const on = b.dataset.grpOpt === val;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", String(on));
      });
      if (grpName) {
        grpName.hidden = val !== "new";
        if (!grpName.hidden) softFocus(grpName);
      }
      paintSum();
    };
    grpSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-grp-opt]");
      if (!btn) return;
      applyGrp(btn.dataset.grpOpt);
    });
    grpSeg?.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const btns = [...grpSeg.querySelectorAll("[data-grp-opt]")];
      const idx = btns.findIndex((b) => b.classList.contains("on"));
      if (idx < 0 || !btns.length) return;
      e.preventDefault();
      const next = btns[(idx + (e.key === "ArrowRight" ? 1 : btns.length - 1)) % btns.length];
      applyGrp(next.dataset.grpOpt);
      next.focus();
    });
    grpSel?.addEventListener("change", () => applyGrp(grpSel.value));
    grpName?.addEventListener("input", paintSum);
    box.addEventListener("input", (e) => {
      if (e.target.dataset.c !== "hq") return;
      const art = e.target.closest(".pa-item");
      const it = items[Number(art.dataset.i)];
      if (it.hook.mode !== "text") return;
      it.choice.hookQ = e.target.value;
      editHookQuestion(it.hook, it.choice.hookQ, art);
    });
    box.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-text-target]");
      if (!btn) return;
      const art = btn.closest(".pa-item");
      const it = items[Number(art.dataset.i)];
      const targetId = await chooseCotEntries(d, "write", null, it.hook.cotId);
      if (!targetId || !art.isConnected) return;
      it.choice.textTarget = targetId;
      it.choice.hookQ = it.hook.question;
      rerender(art, it);
      paintHookBar();
    });
    body.querySelector("[data-g=from]").addEventListener("change", (e) => {
      settings().nameWithSource = e.target.checked;
      saveSettings();
      paintSum();
      box.querySelectorAll(".pa-item").forEach((art) => {
        const it = items[Number(art.dataset.i)];
        const inp = art.querySelector("[data-c=name]");
        if (it.customName == null) {
          if (inp) inp.value = nameOf(it);
          art.querySelector(".pa-item-name").textContent = nameOf(it);
        }
      });
    });
    box.addEventListener("change", (e) => {
      const art = e.target.closest(".pa-item");
      // 重画时，正在编辑的输入框被移走会再触发一次 change（失焦），忽略这一次
      if (!art || !art.isConnected || repainting) return;
      const it = items[Number(art.dataset.i)];
      const c2 = e.target.dataset.c;
      if (c2 === "on") {
        it.enabled = e.target.checked;
        return paintHookBar();
      }
      if (c2 === "name") {
        it.customName = e.target.value;
        art.querySelector(".pa-item-name").textContent = e.target.value;
        return;
      }
      if (c2 === "content") {
        it.manual = e.target.value;
        return;
      }
      if (c2 === "mode") it.choice.mode = e.target.value;
      if (c2 === "var") it.choice.varName = e.target.value.trim();
      if (c2 === "op") it.choice.op = e.target.value;
      if (c2 === "label") it.choice.label = e.target.value;
      if (c2 === "extras") it.choice.keepExtras = e.target.checked;
      if (c2 === "hook") it.choice.hook = e.target.checked;
      if (c2 === "hv") it.choice.hookVar = e.target.value.replace(/[{}:：\s]/g, "");
      if (c2 === "hq" && it.hook.mode === "text") return;
      if (c2 === "hq") it.choice.hookQ = e.target.value.trim() || void 0;
      if (c2 !== "hook" || it.hook.mode !== "text") it.manual = null;
      rerender(art, it);
      paintHookBar();
      if (c2 === "mode") paintModeBar();
    });
    bindItemAcc(box, items);
    box.addEventListener("click", (e) => {
      if (e.target.dataset.c !== "reset") return;
      const art = e.target.closest(".pa-item");
      const it = items[Number(art.dataset.i)];
      it.manual = null;
      rerender(art, it);
      paintHookBar();
    });
    const ok = await sheet({ title: spec?.title || `缝合 ${items.length} 条到「${d.name}」`, body, wide: true, noFocus: true, actions: [{ label: "取消", value: null }, {
      label: "确认缝合",
      kind: "primary",
      validate: () => {
        const lines = new Set();
        const current = target();
        for (const it of items) {
          if (!it.choice.hook || !it.choice.textTarget) continue;
          const h = it.hook;
          const stale = current !== d || d.rev !== previewRev || !it.hookOn || h.mode !== "text" || h.cotId !== it.choice.textTarget;
          const key = JSON.stringify([h.cotId, h.line?.trim()]);
          const error = stale ? "目标已变化，请重新打开缝合预览" : textHookError(d, h) || (lines.has(key) && "同一目标有重复问句");
          if (error) { toast(`${nameOf(it)} · ${error}`, "warning"); return false; }
          lines.add(key);
        }
        if (grpSel?.value === "new" && !grpName.value.trim()) {
          const det = grpName.closest(".pa-acc[data-acc]");
          if (det && !det.classList.contains("open")) accSet(det, true, body.querySelector("[data-g=more]"));
          if (softFocus(grpName)) requestAnimationFrame(() => grpName.focus());
          toast("请填写新分组名称");
          return false;
        }
        return true;
      },
      value: (w) => ({ inj: w.querySelector("[data-g=inj]").checked, grp: grpSel?.value || "none", gname: grpName?.value.trim() || "" })
    }] });
    if (!ok) return false;
    settings().followTargetInjection = ok.inj;
    saveSettings();
    let newIds = [];
    const inits = [];
    const hooked = [];
    const hookedIdx = /* @__PURE__ */ new Set();
    mutate(d, spec ? "搬到新版" : `缝合 ${items.length} 条`, (x) => {
      const build = (it) => {
        const t2 = it.pos.t;
        const content = it.manual ?? it.finalContent ?? it.plan.content;
        const prompt = buildPrompt(x, it.src, { content }, t2, { keepSourceInjection: it.mode === "raw" || !ok.inj });
        prompt.name = nameOf(it);
        const v = it.plan.want;
        if ((v.shape === "wrap" || v.shape === "tagname") && v.varName && v.varName !== t2.varName) {
          const initId = t2.initId || findInitEntry(x);
          if (initId && ensureInit(x, v.varName, initId)) inits.push(v.varName);
        }
        return { prompt, enabled: it.enabled };
      };
      // 同一位置的条目一起插入，保持原来的先后顺序
      const byPos = /* @__PURE__ */ new Map();
      items.forEach((it, i) => (byPos.get(it.pos.key) || byPos.set(it.pos.key, []).get(it.pos.key)).push(i));
      newIds = new Array(items.length);
      for (const [k, idxs] of byPos) {
        const P = posCache.get(k);
        const ids = x.insertPrompts(idxs.map((i) => build(items[i])), P.where, P.gid);
        idxs.forEach((i, j) => { newIds[i] = ids[j]; });
      }
      if (!gid && ok.grp === "new") x.createGroup(ok.gname, newIds);
      if (!gid && ok.grp === "keep") {
        // 整组选中的来源分组：在目标里照原名建组（它们已经排在一起了）
        for (const g of groupKeys) {
          const mem = newIds.filter((_, i) => items[i].srcGroup?.key === g.key);
          if (mem.length) x.createGroup(g.name, mem);
        }
      }
      // 挂进思维链：同一个位置挂好几条时，按缝合顺序一条接一条往下排
      const chain = /* @__PURE__ */ new Map();
      items.forEach((it, i) => {
        if (!it.hookOn || it.hook?.status !== "hook") return;
        const h = { ...it.hook };
        const content = x.prompt(newIds[i])?.content || "";
        if (h.mode !== "text" && !content.includes(`var::${h.varName}::`)) return; // 手动改正文时删掉了问句，就不挂
        // 预览已逐项核对。前一条可能刚写入同一目标，在最新正文中继续定位。
        if (h.mode === "text") h.targetContent = String(x.prompt(h.cotId).content || "");
        const key = `${h.cotId}|${h.mode === "text" ? h.needle || "" : h.anchorVar || ""}`;
        if (chain.has(key)) {
          if (h.mode === "text") h.needle = chain.get(key);
          else h.anchorVar = chain.get(key);
        }
        const r = applyHook(x, h);
        if (r.ok) {
          chain.set(key, h.mode === "text" ? h.line.trim() : h.varName);
          hooked.push(`${nameOf(it)} → ${r.cotName}`);
          hookedIdx.add(i);
        }
      });
      // 1.6.0：记下哪些条目是缝进来的（来源、是否接入思维链），预设更新后「搬到新版」靠它找回
      const ext = x.preset.extensions || (x.preset.extensions = {});
      const rec = ext.presetAtelier && typeof ext.presetAtelier === "object" ? ext.presetAtelier : (ext.presetAtelier = {});
      const live = new Set(x.order.map((o) => o.identifier));
      rec.stitched = (Array.isArray(rec.stitched) ? rec.stitched : []).filter((r) => live.has(r.id));
      // 只记编号、时间、是否接入思维链；不记来源预设名，分享预设时不会带出你缝过哪些预设
      items.forEach((it, i) => rec.stitched.push({ id: newIds[i], at: Date.now(), ...(hookedIdx.has(i) ? { cot: 1 } : {}) }));
      for (const r of rec.stitched) delete r.from;
    });
    if (!spec) st.picked.clear();
    // 下次接着往后缝：落在新分组里就放在这组后面，否则接在最后一条后面
    const lastNew = newIds[newIds.length - 1];
    st.marker = !gid && d.groupOf(lastNew) ? fixPlace(d, { at: "block", id: lastNew }) : { at: "row", id: lastNew };
    toast(`已缝合 ${newIds.length} 条${hooked.length ? `，${hooked.length} 条接入思维链` : ""}${inits.length ? `，初始化条目已添加变量 ${inits.join("、")}` : ""}`, "success");
    for (const [sd, set] of regexDeps) {
      const names = [...set].map((i) => presetRegexList(sd)[i]?.scriptName || "未命名正则");
      const go = await sheet({ place: "center", title: "一起缝显示正则？", body: `<p class="pa-p">刚缝入的条目要求特定输出格式，来源「${esc(sd.name)}」用正则「${esc(names.join("」「"))}」将其显示为美化。目标预设缺少对应正则，不缝入则聊天中只显示原文。</p><p class="pa-hint">下一步打开正则缝合，已预选这几条。</p>`, actions: [{ label: "以后再说", value: false }, { label: "去缝正则", kind: "primary", value: true }] });
      if (go) {
        try { await presetRegexDialog(sd, d, { preselect: [...set] }); } catch (err) { toast("正则缝制失败：" + err.message, "error"); }
      }
    }
    if (gid) toggleOpen(d, `dst:${d.name}`, gid, true);
    st.highlight = new Set(newIds);
    renderSrc();
    renderDst();
    scrollToView(dstList.querySelector(".pa-flash"));
    setTimeout(() => {
      st.highlight = null;
    }, 1500);
    return true;
  }

  // ---- 1.6.0 缝进世界书：没有思维链和分组；每条可设触发方式、插入位置、深度、顺序
  async function reviewWorld() {
    try {
      await loadWbDraft(true);
    } catch (e) {
      return toast("读取世界书失败：" + e.message, "error");
    }
    const d = st.wbDraft;
    const marker = d && fixPlace(d, st.wbMarker);
    if (!marker) return renderDst();
    const { where } = placeOf(d, marker);
    const t = inferTarget(d, where, null);
    const afterId = marker.at === "top" ? null : marker.id;
    const firstId = d.order[0]?.identifier;
    const anchor = d.wb[afterId || firstId] || null;
    const roleNum = (r) => ({ system: 0, user: 1, assistant: 2 })[r] ?? 0;
    const base = { position: anchor?.position ?? 0, depth: anchor?.depth ?? 4, role: anchor?.role ?? 0, order: anchor?.order ?? 100 };
    // 预设和本世界书里写入过的变量（读取没人写的变量时提醒）
    const written = new Set();
    const addW = (txt) => listVarMacros(txt || "").forEach((m) => { if ((m.op === "set" || m.op === "add") && !isBlankValue(m.value)) written.add(m.name); });
    Object.values(d.wb).forEach((e) => addW(e.content));
    try {
      getDraft(focusPreset()).preset.prompts.forEach((x) => addW(x.content));
    } catch {
    }
    const items = [...st.picked.values()].map((src) => {
      const raw = src.raw;
      const sp = src.prompt;
      const wb = raw ? { constant: !!raw.constant, keys: (raw.key || []).join(", "), position: raw.position ?? 0, depth: raw.depth ?? 4, role: raw.role ?? 0, order: raw.order ?? 100, from: true }
        : { constant: true, keys: "", ...base, ...(sp?.injection_position === 1 ? { position: 4, depth: sp.injection_depth ?? 4, role: roleNum(sp.role) } : {}) };
      const from = raw ? !raw.disable : src.srcDraft && src.srcId ? src.srcDraft.order.find((o) => o.identifier === src.srcId)?.enabled !== false : true;
      return { src: { ...src, sections: [] }, wb, choice: {}, manual: null, enabled: from, srcEnabled: from, open: false };
    });
    const snip = (text) => {
      const lines = String(text || "").split("\n").filter((l) => l.trim());
      const cut = (l) => (l = l.trim(), l.length > 46 ? l.slice(0, 46) + "…" : l);
      return esc((lines.length <= 5 ? lines.map(cut) : [...lines.slice(0, 2).map(cut), "⋯", ...lines.slice(-2).map(cut)]).join("\n"));
    };
    const posName = (v) => WI_POS.find(([k]) => k === Number(v))?.[1] || "角色定义之前";
    const renderItem = (it, i) => {
      const raw = String(it.src.content || "");
      const plan = planItem({ ...it.src }, t, it.choice);
      const same = plan.content.trim() === raw.trim();
      const mode = same ? "raw" : it.choice.mode || "fix";
      it.content = mode === "raw" ? raw : plan.content;
      const warns = [];
      for (const m of listVarMacros(it.content)) if (m.op === "get" && !written.has(m.name)) warns.push(`读取变量「${m.name}」，世界书和当前预设中都没有条目写入此变量，该部分将为空`);
      if (hasScript(raw)) warns.push("含脚本（如 EJS），需要安装相应插件才能生效");
      if (hasConditional(raw)) warns.push("含 {{if}} 条件，条件中的变量需存在");
      if (!it.wb.constant && !it.wb.keys.trim()) warns.push("按关键词触发但没有填写关键词，条目不会生效");
      const card = (value, title, sub, content) => `<label class="pa-mode${mode === value ? " on" : ""}">
            <span class="pa-mode-head"><input type="radio" name="pa-wmode-${i}" data-c="mode" value="${value}" ${mode === value ? "checked" : ""}><b>${esc(title)}</b><small>${esc(sub)}</small></span>
            <pre class="pa-snip">${snip(content)}</pre>${mode === value && value === "fix" && plan.changes.length ? `<ul class="pa-notes">${plan.changes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</label>`;
      const w = it.wb;
      const wsub = `${mode === "raw" ? "原样" : "按目标写法"} · ${w.constant ? "常驻" : "关键词"} · ${posName(w.position)}${Number(w.position) === 4 ? ` ${w.depth}` : ""}`;
      return `<article class="pa-item${it.open ? " open" : ""}${it.enabled ? "" : " pa-item-off"}" data-i="${i}">
        ${sutureItemHead(i, it.open, it.name ?? it.src.name, esc(wsub), warns.length, it.enabled)}
        ${accBox(`<div class="pa-item-body">
          ${warns.length ? `<div class="pa-item-warns">${warns.map((x) => `<p class="pa-warn">${esc(x)}</p>`).join("")}</div>` : ""}
          <label class="pa-field"><span>条目名称</span><input class="pa-input pa-input-s" data-c="name" value="${esc(it.name ?? it.src.name)}"></label>
          <small class="pa-from">来自 ${esc(it.src.from || "")}${w.from ? "，沿用原世界书中的触发和插入设置" : ""}</small>
          <div class="pa-modes" role="radiogroup">${same ? card("raw", "原样缝合", "两边写法相同，无需调整", raw) : card("raw", "原样缝合", "不调整写法", raw) + card("fix", "按目标写法缝合", `按「${d.name}」的写法调整`, plan.content)}</div>
          <div class="pa-item-ctl pa-wbset">
            <label class="pa-field"><span>触发</span><select class="pa-select pa-select-s" data-c="constant"><option value="1" ${w.constant ? "selected" : ""}>常驻（一直生效）</option><option value="0" ${w.constant ? "" : "selected"}>按关键词触发</option></select></label>
            ${w.constant ? "" : `<label class="pa-field pa-field-wide"><span>关键词（逗号分隔）</span><input class="pa-input pa-input-s" data-c="keys" value="${esc(w.keys)}"></label>`}
            <label class="pa-field"><span>插入位置</span><select class="pa-select pa-select-s" data-c="position">${WI_POS.map(([k, l]) => `<option value="${k}" ${Number(w.position) === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            ${Number(w.position) === 4 ? `<label class="pa-field"><span>深度</span><input class="pa-input pa-input-s" type="number" min="0" data-c="depth" value="${esc(w.depth)}"></label>
            <label class="pa-field"><span>角色</span><select class="pa-select pa-select-s" data-c="role">${[[0, "系统"], [1, "用户"], [2, "AI"]].map(([k, l]) => `<option value="${k}" ${Number(w.role) === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
            <label class="pa-field"><span>顺序</span><input class="pa-input pa-input-s" type="number" data-c="order" value="${esc(w.order)}"></label>
          </div>
          <details class="pa-body" ${it.bodyOpen ? "open" : ""}><summary>缝合后的完整正文${it.manual != null ? "（已手动修改）" : ""}</summary>
            <textarea class="pa-input pa-text" data-c="content" spellcheck="false">${esc(it.manual ?? it.content)}</textarea></details>
        </div>`, it.open, `pa-item-acc-${i}`)}</article>`;
    };
    const wdetId = accId("tc");
    const body = el(`<div class="pa-review">
        <div class="pa-target-card">
          <div class="pa-tc-row pa-tc-where">
            <div class="pa-tc-t"><b>到世界书「${esc(d.name)}」，${esc(placeText(d, marker))}</b></div>
            <button type="button" class="pa-btn pa-btn-s pa-tc-more" data-g="more" aria-expanded="false" aria-controls="${wdetId}">详情${CARET_SVG}</button>
          </div>
          ${accBox(`<div class="pa-tc-det"><small>位置决定条目在世界书编辑器中的排列。实际发送顺序由每条的「插入位置」和「顺序」决定，默认与${anchor ? `「${esc(d.prompt(afterId || firstId)?.name || "")}」` : "世界书默认值"}相同。预设条目缝入后默认「常驻」，与在预设中一样一直生效。</small></div>`, false, wdetId)}
          ${sutureEnableTools()}</div>
        <div class="pa-items"></div></div>`);
    const box = body.querySelector(".pa-items");
    const paint = () => { box.innerHTML = items.map(renderItem).join(""); };
    paint();
    bindSutureEnableTools(body, items);
    box.addEventListener("change", (e) => {
      const art = e.target.closest(".pa-item");
      // 重画时，正在编辑的输入框被移走会再触发一次 change（失焦），忽略这一次
      if (!art || !art.isConnected || repainting) return;
      const it = items[Number(art.dataset.i)];
      const c2 = e.target.dataset.c, v = e.target.value;
      if (c2 === "on") return void (it.enabled = e.target.checked);
      if (c2 === "name") return void (it.name = v, art.querySelector(".pa-item-name").textContent = v);
      if (c2 === "content") return void (it.manual = v);
      if (c2 === "keys") it.wb.keys = v;
      if (c2 === "mode") { it.choice.mode = v; it.manual = null; }
      if (c2 === "constant") it.wb.constant = v === "1";
      if (c2 === "position") it.wb.position = Number(v);
      if (c2 === "depth") it.wb.depth = Math.max(0, Number(v) || 0);
      if (c2 === "role") it.wb.role = Number(v);
      if (c2 === "order") it.wb.order = Number(v) || 0;
      it.bodyOpen = art.querySelector(".pa-body")?.open || void 0;
      repaint(art, renderItem(it, Number(art.dataset.i)));
    });
    bindItemAcc(box, items);
    body.querySelector("[data-g=more]").addEventListener("click", (e) => {
      const acc = body.querySelector(`#${wdetId}`);
      accSet(acc, !acc.classList.contains("open"), e.currentTarget);
    });
    const ok = await sheet({ title: `缝合 ${items.length} 条到世界书「${d.name}」`, body, wide: true, noFocus: true, actions: [{ label: "取消", value: null }, { label: "确认缝合", kind: "primary", value: true }] });
    if (!ok) return;
    const fields = items.map((it) => {
      const w = it.wb;
      const raw = it.src.raw ? structuredClone(it.src.raw) : {};
      delete raw.uid;
      delete raw.displayIndex;
      return {
        ...raw,
        comment: it.name ?? it.src.name,
        content: it.manual ?? it.content,
        constant: w.constant,
        key: w.constant && !w.keys.trim() ? raw.key || [] : w.keys.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
        position: w.position,
        depth: w.depth,
        role: w.role,
        order: w.order,
        disable: !it.enabled
      };
    });
    // 写之前备份整本世界书（存在本浏览器，「更多 → 清理 → 本地备份」可见）
    try {
      await backupPut(`世界书：${d.name}`, await mods.wi.loadWorldInfo(d.name), "缝合前");
    } catch (e) {
      if (!await confirmBox("备份失败", `缝合前备份世界书「${d.name}」没有成功（${e.message}）。仍可在缝合后用底栏的「撤销」删掉刚缝进去的条目。继续缝合吗？`, "继续缝合")) return;
    }
    try {
      const uids = await writeWorldEntries(d.name, fields, afterId ? d.wb[afterId]?.uid : null);
      st.lastWb = { name: d.name, uids };
      st.worldCache.delete(d.name);
      st.picked.clear();
      await loadWbDraft(true);
      st.wbMarker = { at: "row", id: `wb${uids[uids.length - 1]}` };
      st.highlight = new Set(uids.map((u) => `wb${u}`));
      toast(`已缝合 ${uids.length} 条到世界书「${d.name}」`, "success");
      renderSrc();
      await renderDst();
      scrollToView(dstList.querySelector(".pa-flash"));
      setTimeout(() => { st.highlight = null; }, 1500);
    } catch (e) {
      toast("写入世界书失败：" + e.message, "error");
    }
  }
  // 世界书不在撤销记录里：单独记下刚缝进去的条目，可以删回去
  async function undoWorld() {
    const last = st.lastWb;
    if (!last) return;
    try {
      const data = await mods.wi.loadWorldInfo(last.name);
      const gone = new Set(last.uids.map(String));
      for (const k of Object.keys(data.entries || {})) if (gone.has(String(data.entries[k].uid))) delete data.entries[k];
      wiSorted(data).forEach((e, i) => { e.displayIndex = i; });
      await mods.wi.saveWorldInfo(last.name, data, true);
      try { mods.wi.reloadEditor?.(last.name); } catch {}
      st.lastWb = null;
      st.worldCache.delete(last.name);
      st.wbMarker = null;
      await loadWbDraft(true);
      toast("已撤销", "success");
      renderDst();
    } catch (e) {
      toast("撤销失败：" + e.message, "error");
    }
  }
  // ---- 1.6.0 搬到新版：来源 = 旧版，目标 = 新版。把旧版里缝进去的条目按原位置搬过去
  async function migrate(oldName, newName) {
    if (!oldName || !newName) return;
    if (oldName === newName) return toast("旧版和新版是同一个预设");
    const neu = getDraft(newName);
    const old = getDraft(oldName);
    const rec = new Map((old.preset.extensions?.presetAtelier?.stitched || []).map((r) => [r.id, r]));
    const norm = (x) => String(x || "").replace(/\s+/g, "");
    const newIds = new Set(neu.order.map((o) => o.identifier));
    const newContent = new Set(neu.preset.prompts.map((p) => norm(p.content)).filter(Boolean));
    const newByName = new Map(neu.preset.prompts.map((p) => [p.name, p.identifier]));
    const order = old.order.map((o) => o.identifier);
    const inNew = (id) => newIds.has(id) && !rec.has(id) ? id : (() => {
      const nm = old.prompt(id)?.name;
      const hit = nm && newByName.get(nm);
      return hit && !rec.has(id) ? hit : null;
    })();
    const cands = [];
    order.forEach((id, i) => {
      if (old.isMarker(id)) return;
      const p = old.prompt(id);
      if (!p) return;
      const recorded = rec.has(id);
      // 新版里已经有（同 id 或正文完全一样）的，不用搬
      if (newContent.has(norm(p.content)) && norm(p.content)) return;
      if (!recorded && (newIds.has(id) || newByName.has(p.name))) return;
      // 位置：往前找最近一个新版里也有的条目，放在它后面
      let anchor = null;
      for (let j = i - 1; j >= 0 && !anchor; j--) anchor = inNew(order[j]);
      const og = old.groupOf(id), ag = anchor ? neu.groupOf(anchor) : null;
      const sameGroup = og && anchor && old.group(og)?.name === neu.group(ag)?.name;
      const marker = !anchor ? { at: "top" } : ag && !sameGroup ? { at: "block", id: anchor } : { at: "row", id: anchor };
      cands.push({ id, p, recorded, marker, on: recorded, hook: !!rec.get(id)?.cot });
    });
    if (!cands.length) return toast(`「${old.name}」中没有找到需要搬到「${neu.name}」的条目`);
    const body = el(`<div>
      <p class="pa-p">从「${esc(old.name)}」搬到「${esc(neu.name)}」。有缝合记录的条目已勾选；没有记录、但新版中没有的条目未勾选，可能是后来添加的，也可能是作者在新版中删除的，需自行核对。</p>
      <div class="pa-mig">${cands.map((c, i) => `<label class="pa-crow${c.on ? " on" : ""}"><input type="checkbox" data-i="${i}" ${c.on ? "checked" : ""}>
        <span class="pa-crow-main"><b>${esc(c.p.name || c.id)}</b><span class="pa-crow-tags">${c.recorded ? '<span class="pa-chip pa-chip-cot">缝合记录</span>' : '<span class="pa-chip">新版中没有</span>'}${c.hook ? '<span class="pa-chip">原先接入思维链</span>' : ""}<span class="pa-chip pa-chip-dim">${esc(placeText(neu, fixPlace(neu, c.marker) || { at: "top" }))}</span></span></span></label>`).join("")}</div>
      <p class="pa-hint">下一步会打开缝合预览，可逐条检查写法和思维链。早于 1.6.0 缝合的条目没有记录，只能按「新版中没有」找出。</p></div>`);
    body.addEventListener("change", (e) => {
      const i = e.target.dataset.i;
      if (i == null) return;
      cands[Number(i)].on = e.target.checked;
      e.target.closest(".pa-crow").classList.toggle("on", e.target.checked);
    });
    const ok = await sheet({ title: `搬到新版：找到 ${cands.length} 条`, body, wide: true, noFocus: true, actions: [{ label: "⇄ 互换新旧", value: "swap" }, { label: "取消", value: null }, { label: "下一步：预览", kind: "primary", value: true }] });
    if (ok === "swap") return migrate(newName, oldName);
    if (!ok) return;
    const pick = cands.filter((c) => c.on);
    if (!pick.length) return toast("没有勾选条目");
    // 预览写进「到」那一栏的预设：选的新版不是它时，先把目标换成新版
    if (st.dstType !== "preset") setDstType("preset");
    if (focusPreset() !== neu.name) { st.marker = null; setFocusPreset(neu.name); }
    await review({
      title: `搬 ${pick.length} 条到「${neu.name}」`,
      // 开关沿用旧版里的状态（旧版保留了几种文风只开一种，搬过去也只开那一种）
      entries: pick.map((c) => ({ src: { name: c.p.name, content: c.p.content, prompt: c.p, from: old.name, srcDraft: old, srcId: c.id }, marker: c.marker, hook: c.hook || void 0, enabled: old.order.find((o) => o.identifier === c.id)?.enabled !== false }))
    });
  }
  const off = onDraftChange((name, kind) => {
    if (kind !== "status" && name === focusPreset() && draftViewVisible(page) && st.dstType === "preset") renderDst();
  });
  const offTk = tkSubscribe(() => { if (draftViewVisible(page)) paintSrcTk(); });
  return {
    toggleLayout() {
      settings().sutureLayout = layout() === "switch" ? "split" : "switch";
      saveSettings();
      paintLayout();
      return layout();
    },
    layout,
    dstType: () => st.dstType,
    dstName: () => st.dstType === "world" ? st.dstWorld : null,
    // 没手动选过布局时，屏宽跨过 760px 跟着换
    relayout: paintLayout,
    tkRepaint: () => renderSrc(),
    // 关面板时清空搜索词，下次打开列表不再按旧词筛
    clearQuery() {
      for (const k of Object.keys(sutureQueryMem)) delete sutureQueryMem[k];
      qOpen.src = qOpen.dst = false;
      st.srcBody = st.dstBody = false;
    },
    render() {
      paintLayout();
      dstPicker.refresh();
      renderSrcPick();
      renderSrc();
      renderDst();
    },
    destroy() {
      off();
      offTk();
    }
  };
}

