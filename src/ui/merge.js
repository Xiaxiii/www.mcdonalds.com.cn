// 2.10.0 合并新版（缝合页 → 来源旁「⋯」）：来源 = 新版，目标 = 自己改过的旧版。
// 逐条比对提示词、预设内置正则、酒馆助手脚本，每条选保留旧版、采用新版、加入或删除；可拖动调整顺序，确认后并入目标，也可只导出文件
var MERGE_TABS = [["prompts", "提示词"], ["regex", "正则"], ["scripts", "酒馆助手脚本"]];
var MERGE_FILTERS = [["all", "全部"], ["changed", "改动"], ["added", "新增"], ["removed", "新版已删"], ["same", "无改"]];
var MERGE_TAG = { changed: "改动", added: "新增", removed: "已删", same: "无改" };
var MERGE_PROMPT_LABELS = { role: "角色", injection_position: "插入位置", injection_depth: "深度", injection_order: "同深度时的顺序", system_prompt: "系统提示", marker: "占位标记" };
var MERGE_CHOICES = {
  changed: [["keep", "旧版"], ["new", "新版"]],
  added: [["skip", "忽略"], ["new", "加入"]],
  removed: [["keep", "保留"], ["skip", "删除"]]
};
// 差异正文：改动的条目里，连续 8 行以上没改的折成一行提示，只留前后各 3 行
function mergeDiffHtml(diff, fold) {
  const out = [];
  const line = (t, l) => out.push(`<span class="pa-mdl pa-mdl-${t}">${esc((t === "add" ? "+ " : t === "del" ? "- " : "  ") + l)}</span>`);
  for (let i = 0; i < diff.length; i++) {
    if (fold && diff[i][0] === "ctx") {
      let j = i;
      while (j < diff.length && diff[j][0] === "ctx") j++;
      const n = j - i, head = i === 0 ? 0 : 3, tail = j === diff.length ? 0 : 3;
      if (n >= 8 && n > head + tail) {
        for (let k = i; k < i + head; k++) line("ctx", diff[k][1]);
        out.push(`<span class="pa-mdl pa-mdl-gap">${n - head - tail} 行未改动</span>`);
        for (let k = j - tail; k < j; k++) line("ctx", diff[k][1]);
        i = j - 1;
        continue;
      }
    }
    line(diff[i][0], diff[i][1]);
  }
  return out.join("") || '<span class="pa-mdl pa-mdl-gap">正文为空</span>';
}
// 2.12.17 onSwap：窗口里「⇄ 互换」把旧版、新版对调重新比对，不用回到缝合页把来源和目标调过来
async function presetMergeDialog(nextDraft, baseDraft, { onSwap = null } = {}) {
  let plan;
  try { plan = mergePlan(baseDraft, nextDraft); }
  catch (error) { toast("无法比对：" + error.message, "error"); return false; }
  const sigOf = () => presetSig(baseDraft.preset) + JSON.stringify(baseDraft.groups);
  const sig0 = sigOf();
  const managed = drafts.get(baseDraft.name) === baseDraft;
  const stale = () => managed && drafts.get(baseDraft.name) !== baseDraft || sigOf() !== sig0;
  const tabs = MERGE_TABS.filter(([k]) => k === "prompts" || mergeItems(plan, k).length);
  let tab = "prompts", filter = "all", wrap = null, panelOpen = false;
  const open = new Set();

  const exportFile = () => {
    try {
      if (stale()) throw new Error("目标预设已在别处改动，请关闭后重新比对");
      downloadPresetJson(baseDraft.name, mergedPreset(plan), "合并");
      toast("已导出合并后的预设文件，目标预设未改动", "success");
    } catch (error) { toast("导出失败：" + error.message, "error"); }
    return false;
  };

  // 页签并入顶栏同行，省出列表垂直空间
  const tabsEl = tabs.length > 1
    ? el(`<div data-seg-static class="pa-seg pa-merge-tabs${tabs.length > 2 ? " is-many" : ""}" role="tablist" aria-label="比对内容">${tabs.map(([k, l]) => `<button type="button" role="tab" data-mtab="${k}">${l}</button>`).join("")}</div>`)
    : null;

  const body = el(`<div class="pa-merge">
    <div class="pa-m-panel" hidden>
      <div class="pa-mpanel-sec">
        <div class="pa-mpanel-ver">
          <div class="pa-mpver-row"><small>旧版（保留改动）</small><b>${esc(baseDraft.name)}</b></div>
          <div class="pa-mpver-row"><small>新版（导入来源）</small><b>${esc(nextDraft.name)}</b></div>
        </div>
        ${onSwap ? `<button type="button" class="pa-mpanel-btn" data-mswap><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 7h11m0 0-2.8-2.8M15.5 7l-2.8 2.8M15.5 13h-11m0 0 2.8-2.8M4.5 13l2.8 2.8"/></svg><span>互换新旧版本</span></button>` : ""}
      </div>
      <div class="pa-mpanel-sec pa-mpanel-batch" data-mpanel-batch>
        <small class="pa-mpanel-lbl">批量处理改动项</small>
        <div class="pa-mpanel-row">
          <button type="button" class="pa-mbatch-btn" data-mbatch="new">改动全选新版</button>
          <button type="button" class="pa-mbatch-btn" data-mbatch="keep">改动全选旧版</button>
        </div>
      </div>
      <div class="pa-mpanel-sec pa-mpanel-export">
        <button type="button" class="pa-mpanel-btn" data-mexport><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5v9m0 0-3.2-3.2M10 12.5l3.2-3.2M4 15.5h12"/></svg><span>导出合并后的文件</span></button>
      </div>
    </div>
    <div class="pa-m-filters-bar">
      <div class="pa-merge-filters" role="group" aria-label="筛选">${MERGE_FILTERS.map(([k, l]) => `<button type="button" class="pa-mfilter" data-mfilter="${k}"><span class="pa-mfilter-lbl">${l}</span><small></small></button>`).join("")}</div>
      <div class="pa-mdesk-batch" data-mdesk-batch>
        <button type="button" class="pa-mbatch-btn" data-mbatch="new">改动全选新版</button>
        <button type="button" class="pa-mbatch-btn" data-mbatch="keep">改动全选旧版</button>
      </div>
    </div>
    <div class="pa-m-scroll">
      <div class="pa-merge-list"></div>
    </div>
    <div class="pa-m-summary">
      <div class="pa-mmeter" aria-hidden="true"><i data-mm="changed"></i><i data-mm="added"></i><i data-mm="removed"></i><i data-mm="same"></i></div>
      <span data-mstat aria-live="polite"></span>
    </div>
  </div>`);

  const list = body.querySelector(".pa-merge-list");
  const panel = body.querySelector(".pa-m-panel");
  const headTools = el(`<div class="pa-mhead-tools">
    <button type="button" class="pa-mhead-more" data-mtools aria-expanded="false" aria-label="版本、批量与导出" title="版本、批量与导出"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="10" r="1.4"/><circle cx="10" cy="10" r="1.4"/><circle cx="15" cy="10" r="1.4"/></svg><span class="pa-mhead-more-txt">更多</span></button>
  </div>`);

  const setPanel = (v) => {
    panelOpen = !!v;
    panel.hidden = !panelOpen;
    wrap?.toggleAttribute("data-esc-local", panelOpen);
    if (panelOpen) panel.querySelector("[data-mswap], [data-mpanel-batch]:not([hidden]) button, [data-mexport]")?.focus({ preventScroll: true });
    else if (panel.contains(document.activeElement)) headTools.querySelector("button").focus();
    wrap?.querySelectorAll("[data-mtools]").forEach((b) => {
      b.classList.toggle("on", panelOpen);
      b.setAttribute("aria-expanded", String(panelOpen));
    });
  };

  const shown = () => {
    const items = mergeItems(plan, tab);
    const byKey = new Map(items.map((it) => [it.key, it]));
    const seq = tab === "scripts" ? items : mergeSyncOrder(plan, tab).map((k) => byKey.get(k)).filter(Boolean);
    return seq.filter((it) => filter === "all" || it.type === filter);
  };

  const rowHtml = (it, n) => {
    const renameOnly = it.renamed && it.type === "changed" && (tab === "prompts" ? (it.a.content || "") === (it.b.content || "") && !mergePromptFields(it.a, it.b).length : tab === "regex" && mergeRegexBlob({ ...it.a, scriptName: "" }) === mergeRegexBlob({ ...it.b, scriptName: "" }));
    const choices = MERGE_CHOICES[it.type];
    const off = (it.type === "added" || it.type === "removed") && it.choice === "skip";
    const name = it.name || "（未命名）";
    const tagType = it.type;
    const isOpen = open.has(it.key);
    return `<div class="pa-mgrow${off ? " pa-mgrow-off" : ""}${isOpen ? " open" : ""}${choices ? " pa-mgrow-act" : ""}" data-key="${esc(it.key)}" data-type="${tagType}">
      <div class="pa-mgrow-head">
        <div class="pa-mgrow-main">
          ${tab === "scripts" ? "" : `<button type="button" class="pa-mgrip" aria-label="拖动排序：${esc(name)}（方向键上下移动）" title="拖动排序">${ICON.grip}</button>`}
          <span class="pa-mtag pa-mtag-${tagType}">${renameOnly ? "改名" : MERGE_TAG[it.type]}</span>
          <button type="button" class="pa-mname" data-mopen aria-expanded="${isOpen}"><span class="pa-mname-txt"><small>${n}.</small> ${esc(name)}</span><svg class="pa-mchev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg></button>
        </div>
        ${choices ? `<div class="pa-mgrow-ctrls">
          <div data-seg-static data-seg-radio class="pa-seg pa-seg-s pa-mchoice" role="radiogroup" aria-label="${esc(name)}">${choices.map(([c, l]) => {
            const on = it.choice === c;
            return `<button type="button" role="radio" data-mc="${c}" class="${on ? "on" : ""}" aria-checked="${on}" tabindex="${on ? 0 : -1}">${l}</button>`;
          }).join("")}</div>
        </div>` : ""}
      </div>
      <div class="pa-mbody"${isOpen ? "" : " hidden"}>${isOpen ? bodyHtml(it) : ""}</div>
    </div>`;
  };

  const bodyHtml = (it) => {
    const fields = tab === "prompts" && it.type === "changed" ? mergePromptFields(it.a, it.b).map((key) => MERGE_PROMPT_LABELS[key]) : [];
    const note = it.type === "removed" ? "新版中已没有这一条，以下为旧版内容。"
      : fields.length ? `变化的字段：${fields.join("、")}。`
      : tab === "scripts" && it.type === "changed" ? `变化的字段：${mergeScriptFields(it.a, it.b).join("、") || "无"}。以下为代码差异。` : "";
    return `${note ? `<p class="pa-hint">${esc(note)}</p>` : ""}<div class="pa-mdiff">${mergeDiffHtml(mergeItemDiff(tab, it), it.type === "changed")}</div>`;
  };

  const paintHead = () => {
    const s = mergeStats(plan, tab);
    if (tabsEl) {
      tabsEl.querySelectorAll("[data-mtab]").forEach((b) => {
        const on = b.dataset.mtab === tab;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
        setAttr(b, "tabindex", on ? "0" : "-1");
      });
    }
    body.querySelectorAll("[data-mfilter]").forEach((b) => {
      const k = b.dataset.mfilter, on = k === filter;
      b.classList.toggle("on", on);
      b.classList.toggle("is-zero", k !== "all" && !s[k]);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector("small").textContent = String(s[k]);
    });
    const meter = body.querySelector(".pa-mmeter");
    if (meter) {
      meter.hidden = !s.all;
      meter.querySelectorAll("[data-mm]").forEach((seg) => {
        const v = s[seg.dataset.mm] || 0;
        seg.hidden = !v;
        seg.style.flex = v ? `${v} 0 0` : "0 0 0";
      });
    }
    body.querySelector("[data-mstat]").innerHTML =
      `<span class="pa-mstat-seg">改动 ${s.changed} 条，采用新版 <b>${s.useNew}</b><span class="pa-mstat-sep" aria-hidden="true"> ·</span></span> ` +
      `<span class="pa-mstat-seg">新增 ${s.added} 条，加入 <b>${s.addIn}</b><span class="pa-mstat-sep" aria-hidden="true"> ·</span></span> ` +
      `<span class="pa-mstat-seg">新版已删 ${s.removed} 条，删除 <b>${s.dropOut}</b></span>`;
    body.querySelector("[data-mpanel-batch]").hidden = !s.changed;
    body.querySelector("[data-mdesk-batch]").hidden = !s.changed;
    const go = wrap?.querySelector(".pa-sheet-actions .pa-btn-primary");
    if (go) go.disabled = !mergeTouches(plan);
  };

  const paint = (movedKey = null) => {
    paintHead();
    list.dataset.tab = tab;
    const rows = shown();
    if (!rows.length) {
      list.innerHTML = `<p class="pa-empty">${filter === "all" ? "两个版本中都没有这类内容。" : "这一类下没有条目。"}</p>`;
      return;
    }
    if (tab !== "prompts") {
      list.innerHTML = rows.map((it, i) => rowHtml(it, i + 1)).join("");
      return;
    }
    // 提示词：分组变了就插一行组头。组头只是标注，条目顺序照合并后的顺序
    const groupMap = mergeGroupMap(plan), info = mergeGroupInfo(plan);
    const count = new Map();
    for (const it of rows) count.set(groupMap[it.key] || "", (count.get(groupMap[it.key] || "") || 0) + 1);
    const existing = movedKey == null ? null : new Map([...list.querySelectorAll(".pa-mgrow")].map((r) => [r.dataset.key, r]));
    if (existing) {
      list.querySelectorAll(".pa-mgroup").forEach((node) => node.remove());
      existing.get(movedKey).remove();
    }
    let last = null, html = "";
    rows.forEach((it, i) => {
      const gid = groupMap[it.key] || "";
      if (gid !== last) {
        const g = info.get(gid);
        const chip = !gid ? "" : g?.newName ? '<span class="pa-chip">改名</span>' : g?.status === "added" ? '<span class="pa-chip pa-chip-cot">新增分组</span>' : g?.status === "removed" ? '<span class="pa-chip pa-chip-dim">新版已无此组</span>' : "";
        html += `<div class="pa-mgroup"><b>${gid ? esc(g?.newName ? `${g.name} → ${g.newName}` : g?.name || "（未命名分组）") : "未分组"}</b>${chip}<small>${count.get(gid)} 条</small></div>`;
        last = gid;
      }
      if (!existing) html += rowHtml(it, i + 1);
      else {
        const row = existing.get(it.key);
        if (it.key === movedKey) list.insertBefore(row, existing.get(rows[i + 1]?.key) || null);
        const number = row.querySelector(".pa-mname-txt small");
        if (number.textContent !== `${i + 1}.`) number.textContent = `${i + 1}.`;
        if (html) row.insertAdjacentHTML("beforebegin", html);
        html = "";
      }
    });
    if (!existing) list.innerHTML = html;
  };

  const keyOf = (node) => node.closest(".pa-mgrow")?.dataset.key;
  const onAction = (e) => {
    const toolsBtn = e.target.closest("[data-mtools]");
    if (toolsBtn) {
      setPanel(!panelOpen);
      return;
    }
    if (panelOpen && !e.target.closest(".pa-m-panel")) setPanel(false);
    if (e.target.closest("[data-mswap]") && onSwap) {
      setPanel(false);
      wrap?._close?.("swap");
      return;
    }
    if (e.target.closest("[data-mexport]")) {
      setPanel(false);
      exportFile();
      return;
    }
    const t = e.target.closest("[data-mtab]");
    if (t) {
      tab = t.dataset.mtab;
      filter = "all";
      open.clear();
      body.querySelector(".pa-merge-filters").scrollLeft = 0;
      body.querySelector(".pa-m-scroll").scrollTop = 0;
      return paint();
    }
    const f = e.target.closest("[data-mfilter]");
    if (f) {
      filter = f.dataset.mfilter;
      body.querySelector(".pa-m-scroll").scrollTop = 0;
      return paint();
    }
    const batch = e.target.closest("[data-mbatch]");
    if (batch) {
      const changed = mergeChooseChanged(plan, tab, batch.dataset.mbatch);
      if (panelOpen) setPanel(false);
      if (changed) paint();
      return;
    }
    const c = e.target.closest("[data-mc]");
    if (c) {
      const key = keyOf(c);
      if (!mergeChoose(plan, tab, key, c.dataset.mc)) return;
      const row = c.closest(".pa-mgrow");
      row.classList.toggle("pa-mgrow-off", c.dataset.mc === "skip");
      for (const btn of row.querySelectorAll("[data-mc]")) {
        btn.classList.toggle("on", btn === c);
        btn.setAttribute("aria-checked", String(btn === c));
        btn.tabIndex = btn === c ? 0 : -1;
      }
      if (tab === "prompts" && row.dataset.type === "changed") paint(key);
      else paintHead();
      c.focus({ preventScroll: true });
      return;
    }
    const o = e.target.closest("[data-mopen]");
    if (o) {
      const row = o.closest(".pa-mgrow"), key = row.dataset.key, on = !open.has(key);
      on ? open.add(key) : open.delete(key);
      row.classList.toggle("open", on);
      o.setAttribute("aria-expanded", String(on));
      const box = row.querySelector(".pa-mbody");
      box.hidden = !on;
      if (on && !box.firstChild) box.innerHTML = bodyHtml(mergeItems(plan, tab).find((it) => it.key === key));
    }
  };
  body.addEventListener("click", onAction);

  // 拖动排序。往下拖：放在上一行后面，归上一行的组；往上拖：放在下一行前面，归下一行的组
  dragSort(list, {
    grip: ".pa-mgrip", row: ".pa-mgrow",
    onDrop(from, to, { keyboard }) {
      const keys = shown().map((it) => it.key);
      const key = keys[from];
      const rest = keys.filter((_, i) => i !== from);
      const prev = rest[to - 1], nextKey = rest[to];
      const down = to > from;
      const ref = down || nextKey === void 0 ? prev : nextKey;
      if (ref === void 0) return;
      const after = ref === prev;
      const gid = tab === "prompts" ? mergeGroupMap(plan)[ref] || null : void 0;
      if (!mergeMove(plan, tab, key, ref, after, gid)) return;
      paint();
      if (keyboard) [...list.querySelectorAll(".pa-mgrow")].find((r) => r.dataset.key === key)?.querySelector(".pa-mgrip")?.focus();
    }
  });
  paint();

  const accepted = await sheet({
    title: "合并新版",
    body,
    wide: true,
    noFocus: true,
    guardDirty: () => JSON.stringify([MERGE_TABS.map(([key]) => [mergeItems(plan, key).map((it) => it.choice), plan.order[key]]), [...plan.groupOverrides]]),
    cls: "pa-sheet-merge",
    actions: [
      { label: "导出文件", value: false, validate: exportFile },
      { label: "并入旧版", kind: "primary", value: true, validate: () => {
        if (stale()) { toast("目标预设已在别处改动，请关闭后重新比对", "error"); return false; }
        return mergeTouches(plan);
      } }
    ],
    onMount: (mounted) => {
      wrap = mounted;
      mounted.addEventListener("keydown", (e) => {
        if (panelOpen && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setPanel(false);
        }
      });
      const head = mounted.querySelector(".pa-sheet-merge > .pa-sheet-head");
      const closeBtn = head?.querySelector(".pa-sheet-x");
      if (head && closeBtn) {
        if (tabsEl) head.insertBefore(tabsEl, closeBtn);
        head.insertBefore(headTools, closeBtn);
        head.addEventListener("click", (e) => {
          if (e.target.closest("[data-mtools], [data-mtab]")) onAction(e);
        });
      }
      const expBtn = mounted.querySelector(".pa-sheet-actions > button:not(.pa-btn-primary)");
      if (expBtn) expBtn.classList.add("pa-mact-export");
      paintHead();
    }
  });
  if (accepted === "swap") return onSwap();
  if (!accepted) return false;
  try {
    let stats;
    mutate(baseDraft, `合并新版「${nextDraft.name}」`, (d) => { stats = applyMerge(plan, d); });
    const sum = (k) => stats.prompts[k] + stats.regex[k] + stats.scripts[k];
    toast(`已并入「${baseDraft.name}」：采用新版 ${sum("useNew")} 条，加入 ${sum("addIn")} 条，删除 ${sum("dropOut")} 条，可撤销`, "success");
    return true;
  } catch (error) {
    // 写到一半出错：退回合并前的状态
    if (baseDraft.history.length && baseDraft.history[baseDraft.history.length - 1].label === `合并新版「${nextDraft.name}」`) { baseDraft.undo(); emitChange(baseDraft.name); }
    toast("合并失败，目标预设未改动：" + error.message, "error");
    return false;
  }
}
