// 1.7.0「清理」的其他几栏：扩展数据、角色卡、世界书、本地备份。
// 只有「扩展数据」和「角色卡」会影响酒馆打开速度（设置文件、角色列表每次打开都下载）；世界书、本地备份只是整理。

// 酒馆自身的设置项，不能删
var CORE_EXT_KEYS = new Set(["disabledExtensions", "autoConnect", "notifyUpdates", "apiUrl", "apiKey", KEY]);
// 酒馆内置功能存在 extension_settings 里的键
var BUILTIN_EXT_KEYS = { note: "作者注释", caption: "图片描述", expressions: "表情", connectionManager: "连接配置", dice: "骰子", gallery: "图库", memory: "总结", quickReply: "快速回复（旧版）", quickReplyV2: "快速回复", regex: "正则", tts: "语音朗读", sd: "图片生成", chromadb: "ChromaDB", translate: "翻译", vectors: "向量存储", variables: "变量", attachments: "附件", character_attachments: "角色附件", disabledAttachments: "附件", cfg: "CFG", objective: "目标", rvc: "RVC", speech_recognition: "语音识别", hypebot: "HypeBot", idle: "空闲提醒", assets: "资源下载", tokenCounter: "Token 计数", gallery_folders: "图库", regex_presets: "正则预设", disabled_attachments: "附件", expressionOverrides: "表情", character_allowed_regex: "正则", preset_allowed_regex: "正则" };
// 名字和扩展文件夹对不上、但已经核对过归属的键（扩展名见 maintenance/compat.js 的 PROVIDERS）
var KNOWN_EXT_KEYS = { tavern_helper: "tavernHelper", baiBaiToolkit: "baibaiTools" };
var normKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9一-龥]/g, "");
// 键排好序再转成文字：两本世界书字段顺序不同，内容一样时也能算出同一个指纹
function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
// discoverExtensions 在 maintenance/compat.js
// 按名称推测这个键属于哪个已安装的扩展（推测，可能不准）
function guessOwner(key, exts) {
  if (BUILTIN_EXT_KEYS[key]) return { builtin: BUILTIN_EXT_KEYS[key] };
  const kid = KNOWN_EXT_KEYS[key];
  if (kid === "self") return { builtin: "本扩展" };
  if (kid) {
    const pv = PROVIDERS.find((x) => x.id === kid);
    const ext = exts?.find((x) => pv.match?.(x)) || null;
    return { known: pv.name, running: !!pv.running?.(), ext };
  }
  if (!exts) return null;
  const nk = normKey(key);
  if (nk.length < 2) return null;
  for (const x of exts) {
    const nf = normKey(x.base), nd = normKey(x.manifest?.display_name);
    if (nf && (nf === nk || nf.includes(nk) || nk.length >= 4 && nk.includes(nf) && nf.length >= 3)) return { ext: x };
    if (nd && (nd === nk || nd.includes(nk) || nk.length >= 4 && nk.includes(nd) && nd.length >= 3)) return { ext: x };
  }
  return null;
}
// 实际检测：下载每个扩展的脚本（顺着相对路径的 import 往下找），看里面有没有用到这个键
async function scanExtensionCode(exts, keys, onProgress) {
  const used = Object.fromEntries(keys.map((k) => [k, []]));
  const res = keys.map((k) => {
    const e = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [k, new RegExp(`["'\`]${e}["'\`]|\\.${e}\\b`)];
  });
  // 没查完的扩展（文件太多或读取失败），它们有可能用到这些数据
  const partial = [];
  for (const [i, x] of exts.entries()) {
    onProgress?.(i + 1, exts.length, x.manifest?.display_name || x.base);
    const entry = x.manifest?.js;
    if (!entry) continue;
    const root = new URL(`scripts/extensions/${x.name}/`, document.baseURI);
    const queue = [new URL(entry, root).href];
    const seen = new Set();
    let failed = false;
    while (queue.length && seen.size < 400) {
      const u = queue.shift();
      if (seen.has(u)) continue;
      seen.add(u);
      let text = "";
      // 任何一个文件没读到，这个扩展都算没查完
      try {
        const r = await fetch(u);
        if (!r.ok) {
          failed = true;
          continue;
        }
        text = await r.text();
      } catch {
        failed = true;
        continue;
      }
      for (const [k, re] of res) if (re.test(text) && !used[k].includes(x)) used[k].push(x);
      // 只跟进扩展自己文件夹里的模块
      for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)["'](\.{1,2}\/[^"']+)["']/g)) {
        const next = new URL(m[1], u).href;
        if (next.startsWith(root.href) && !seen.has(next)) queue.push(next);
      }
    }
    if (queue.length || failed) partial.push(x);
  }
  return { used, partial };
}
// 角色卡同名提示里点了「忽略」的组。只记在内存里：这次打开酒馆期间不再提示；
// 点「重新检测」或下次打开酒馆重新检测时清空，提示会再出现。组里的角色卡有增减时算新的一组。
var ignoredCharDups = new Set();
// 同名角色卡的完整内容：酒馆按需加载时列表里只有名字和头像（shallow），这里向服务器单独读取同名的几张来比较
var fullChars = new Map();
async function loadFullChar(avatar) {
  if (fullChars.has(avatar)) return fullChars.get(avatar);
  const p = (async () => {
    const r = await stPost("api/characters/get", { avatar_url: avatar });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  })();
  fullChars.set(avatar, p);
  try {
    const v = await p;
    fullChars.set(avatar, v);
    return v;
  } catch (e) {
    fullChars.set(avatar, e instanceof Error ? e : new Error(String(e)));
    throw e;
  }
}
async function deleteCharacterKeepChats(avatar) {
  const r = await stPost("api/characters/delete", { avatar_url: avatar, delete_chats: false });
  if (!r.ok) throw new Error(`删除失败（${r.status}）`);
}
// 2.6.3 酒馆的 deleteWorldInfo 在它的名单里找不到这本书、或后台没删掉时只返回 false，不给原因。
// 这时直接调删除接口；删完或本来就不在了都算删掉，删不掉时写明酒馆给的原因
async function deleteWorldbook(name) {
  if (typeof mods.wi?.deleteWorldInfo === "function" && await mods.wi.deleteWorldInfo(name) !== false) return;
  const r = await stPost("api/worldinfo/delete", { name });
  const text = r.ok ? "" : await r.text().catch(() => "");
  try { await mods.wi?.updateWorldInfoList?.(); } catch {}
  if (r.ok || !listWorldbooks().includes(name)) return;
  if (/exist|ENOENT|not found/i.test(text)) throw new Error("酒馆找不到这本世界书的文件，刷新页面后再试");
  throw new Error(`酒馆返回 ${r.status}${text && text.length < 80 && !/<\w/.test(text) ? `：${text.trim()}` : ""}`);
}
async function backupAll(measure = false) {
  return backupMetadata(null, measure);
}
async function backupDel(id) {
  await tx("backups", "readwrite", (s) => s.delete(id));
}

function mountCleanKind(kind, box, hooks = {}) {
  const S = { sel: new Set(), busy: false };
  const actBar = (n, size, btns) => n ? `<div class="pa-ck-act"><b>已选 ${n} 个${size ? ` · ${fmtSize(size)}` : ""}</b>${btns}</div>` : "";
  const chk = (id, on, locked) => `<input type="checkbox" data-x="pick" data-k="${esc(id)}" ${on ? "checked" : ""} ${locked ? "disabled" : ""}>`;
  let sizes = new Map(), leftNames = [], extensionRows = [];
  const deleteButton = kind === "char"
    ? '<button type="button" class="pa-btn pa-btn-danger-soft pa-hdel pa-hdel-hard" data-x="del" data-hdel="hard">删除（保留聊天记录）</button>'
    : '<button type="button" class="pa-btn pa-btn-danger-soft pa-hdel" data-x="del" data-hdel="soft">删除</button>';
  function paintPicked(key) {
    const selector = key == null ? '[data-x="pick"]' : `[data-x="pick"][data-k="${CSS.escape(key)}"]`;
    for (const cb of box.querySelectorAll(selector)) {
      cb.checked = S.sel.has(cb.dataset.k);
      cb.closest(".pa-crow").classList.toggle("on", cb.checked);
    }
    const bytes = [...S.sel].reduce((n, k) => n + (sizes.get(k) || 0), 0);
    hooks.onSel?.(bytes, S.sel.size);
    box.querySelector(".pa-ck-act")?.remove();
    if (S.sel.size) box.insertAdjacentHTML("beforeend", actBar(S.sel.size, bytes, deleteButton));
    if (leftNames.length) {
      const n = leftNames.filter((name) => !S.sel.has(name)).length;
      const header = box.querySelector(".pa-ck-left")?.previousElementSibling;
      header?.querySelector('[data-x="pickleft"]')?.remove();
      if (n) header?.insertAdjacentHTML("beforeend", `<button type="button" class="pa-golink" data-x="pickleft">勾选 ${n} 本</button>`);
    }
  }
  box.addEventListener("change", ({ target }) => {
    if (target.dataset.x !== "pick") return;
    const k = target.dataset.k;
    target.checked ? S.sel.add(k) : S.sel.delete(k);
    paintPicked(k);
  });

  // ---------- 扩展数据 ----------
  if (kind === "ext") {
    let exts = null, scan = null, err = "";
    const rows = () => {
      const es = ctx().extensionSettings || {};
      return Object.keys(es).map((k) => {
        const size = jsonSize(es[k]);
        const owner = guessOwner(k, exts);
        const users = scan?.used[k];
        let state, label;
        if (CORE_EXT_KEYS.has(k)) [state, label] = ["core", k === KEY ? "本扩展" : "酒馆设置"];
        else if (owner?.builtin) [state, label] = ["used", owner.builtin === "本扩展" ? "本扩展" : `酒馆内置：${owner.builtin}`];
        else if (owner?.known && (owner.running || owner.ext)) [state, label] = ["used", `${owner.known}${owner.running ? "在用" : owner.ext?.enabled === false ? "（已停用）" : "（已安装）"}`];
        else if (owner?.known && exts) [state, label] = ["maybe", `${owner.known}的数据，没有找到${owner.known}，可能已卸载`];
        else if (users?.length) [state, label] = ["used", `检测：${users.map((x) => x.manifest?.display_name || x.base).slice(0, 2).join("、")}${users.some((x) => !x.enabled) ? "（已停用）" : ""}在用`];
        else if (scan && owner?.ext) [state, label] = ["maybe", `检测：未找到使用者，但名称像「${owner.ext.manifest?.display_name || owner.ext.base}」，请确认`];
        else if (scan && scan.partial.length) [state, label] = ["maybe", `检测：未找到使用者，但「${scan.partial.map((x) => x.manifest?.display_name || x.base).slice(0, 2).join("、")}」没有查完，请确认`];
        else if (scan) [state, label] = ["orphan", "检测：已安装扩展的代码里没找到它，疑似卸载残留，删除前请核对"];
        else if (owner?.ext) [state, label] = ["used", `推测属于：${owner.ext.manifest?.display_name || owner.ext.base}${owner.ext.enabled ? "" : "（已停用）"}`];
        else [state, label] = ["maybe", "可能已卸载"];
        return { k, size, state, label };
      }).sort((a, b) => b.size - a.size);
    };
    const draw = () => {
      const list = extensionRows = rows();
      sizes = new Map(list.map((r) => [r.k, r.size]));
      const total = list.reduce((n, r) => n + r.size, 0);
      const max = list[0]?.size || 1;
      const pick = list.filter((r) => S.sel.has(r.k));
      const pickSize = pick.reduce((n, r) => n + r.size, 0);
      const orphans = list.filter((r) => r.state === "orphan");
      const maybes = list.filter((r) => r.state === "maybe");
      const orphanSize = orphans.reduce((n, r) => n + r.size, 0);
      const maybeSize = maybes.reduce((n, r) => n + r.size, 0);
      const issueCount = scan ? orphans.length : maybes.length;
      const issueBytes = scan ? orphanSize : maybeSize;
      const pct = (v) => total > 0 ? Math.round(v / total * 100) : 0;
      hooks.onStats?.({
        count: list.length,
        bytes: total,
        issues: issueCount,
        issueBytes,
        scanned: !!scan,
        sub: scan
          ? (orphans.length ? `${list.length} 项 · ${orphans.length} 项疑似残留` : `${list.length} 项 · 正常`)
          : (maybes.length ? `${list.length} 项 · ${maybes.length} 项待确认` : `${list.length} 项 · 正常`)
      });
      hooks.onSel?.(pickSize, pick.length);
      box.innerHTML = `
        <div class="pa-clean-sec-head">
          <div class="pa-clean-bar">
            <span class="pa-clean-meta"><b>扩展数据</b> · ${list.length} 项 · ${fmtSize(total)}${orphans.length ? ` · <span class="pa-warn">疑似残留 ${orphans.length} 项</span>` : ""}</span>
            <div class="pa-clean-tools">
              ${orphans.length ? `<button type="button" class="pa-golink" data-x="pickorphans">勾选 ${orphans.length} 项疑似残留</button>` : ""}
              <button type="button" class="pa-btn pa-btn-s pa-btn-soft" data-x="scan" ${S.busy ? "disabled" : ""}>${S.busy ? "检测中…" : scan ? "重新检测" : "实际检测"}</button>
              ${tip(`<p>设置文件每次打开酒馆都要下载，每次保存都要上传，删掉已卸载扩展的残留数据能减少传输量。</p>
                <p>「可能已卸载」按名称推测；「实际检测」会扫描已安装扩展代码核对引用，结果供参考。</p>
                <p>正在使用的数据不可勾选。长按删除后会自动收入「最近删除」留存 ${TRASH_DAYS} 天。</p>`)}
            </div>
          </div>
          ${S.busy ? '<p class="pa-hint pa-ck-prog"></p>' : ""}
          ${scan ? `<p class="pa-hint">${orphans.length ? "勾选后请逐项核对名称再长按删除。" : "未发现疑似残留数据。"}${scan.partial.length ? `「${scan.partial.map((x) => x.manifest?.display_name || x.base).join("、")}」未完整扫描，标「请确认」项需人工判断。` : ""}</p>` : ""}
        </div>
        ${err ? `<p class="pa-warn">${esc(err)}</p>` : ""}
        <div class="pa-clist">${list.map((r) => `<label class="pa-crow${S.sel.has(r.k) ? " on" : ""}${r.state === "core" || r.state === "used" ? " pa-locked" : ""}">
          ${chk(r.k, S.sel.has(r.k), r.state === "core" || r.state === "used")}
          <span class="pa-crow-main"><b>${esc(r.k)}</b><small class="pa-crow-sub${r.state === "orphan" ? " is-warn" : ""}">${esc(r.label)}</small></span>
          <span class="pa-crow-size"><i class="pa-bar"><b style="width:${Math.max(2, Math.round(r.size / max * 100))}%"></b></i><em>${fmtSize(r.size)} <small class="pa-crow-pct">${pct(r.size)}%</small></em></span></label>`).join("")}</div>
        ${actBar(pick.length, pickSize, deleteButton)}`;
    };
    box.addEventListener("click", async (e) => {
      const x = e.target.closest("[data-x]")?.dataset.x;
      if (!x || S.busy) return;
      if (x === "scan") {
        S.busy = true;
        draw();
        try {
          exts ||= await discoverExtensions();
          const keys = Object.keys(ctx().extensionSettings || {}).filter((k) => !CORE_EXT_KEYS.has(k) && !BUILTIN_EXT_KEYS[k]);
          scan = await scanExtensionCode(exts, keys, (i, n, nm) => {
            const p = box.querySelector(".pa-ck-prog");
            if (p) p.textContent = `正在检测 ${i}/${n}：${nm}`;
          });
          for (const k of [...S.sel]) if (scan.used[k]?.length) S.sel.delete(k);
        } catch (er) {
          err = er.message;
        }
        S.busy = false;
        return draw();
      }
      if (x === "pickorphans") {
        for (const r of extensionRows) if (r.state === "orphan") S.sel.add(r.k);
        return paintPicked();
      }
      if (x === "del") {
        const keys = [...S.sel];
        if (!keys.length) return;
        const es = ctx().extensionSettings;
        for (const k of keys) {
          try { trashAdd("ext", k, structuredClone(es[k]), "扩展设置数据"); } catch {}
          delete es[k];
          S.sel.delete(k);
        }
        ctx().saveSettingsDebounced();
        toast(`已删除 ${keys.length} 项扩展数据，可在「最近删除」恢复`, "success");
        return draw();
      }
    });
    draw();
    discoverExtensions().then((x) => { exts = x; if (box.isConnected) draw(); }).catch((er) => { err = er.message; if (box.isConnected) draw(); });
    return;
  }

  // ---------- 角色卡 ----------
  if (kind === "char") {
    const draw = () => {
      const c = ctx();
      const chars = c.characters || [];
      const cur = chars[Number(c.characterId)]?.avatar;
      const groups = new Map();
      let totalBytes = 0;
      for (const ch of chars) {
        totalBytes += Number(ch?.data_size) || 0;
        const k = String(ch?.name || "").trim().toLowerCase();
        if (!k) continue;
        (groups.get(k) || groups.set(k, []).get(k)).push(ch);
      }
      const dupKey = (g) => `${String(g[0].name || "").trim().toLowerCase()}\n${g.map((ch) => ch.avatar).sort().join("\n")}`;
      const allDups = [...groups.values()].filter((g) => g.length > 1);
      const dups = allDups.filter((g) => !ignoredCharDups.has(dupKey(g)));
      const nIgnored = allDups.length - dups.length;
      for (const g of allDups) if (ignoredCharDups.has(dupKey(g))) for (const ch of g) S.sel.delete(ch.avatar);
      const FIELDS = [["description", "描述"], ["personality", "性格"], ["scenario", "场景"], ["first_mes", "开场白"], ["mes_example", "示例对话"], ["alternate_greetings", "备选开场白"], ["system_prompt", "系统提示"], ["post_history_instructions", "历史后指令"], ["creator_notes", "作者备注"], ["character_book", "角色书"], ["tags", "标签"], ["extensions", "扩展数据"]];
      const fullOf = (ch) => {
        if (!ch.shallow) return ch;
        const v = fullChars.get(ch.avatar);
        return v && !(v instanceof Promise) && !(v instanceof Error) ? v : null;
      };
      const fieldVals = (ch) => {
        const f = fullOf(ch);
        if (!f) return null;
        const src = f.data && typeof f.data === "object" ? f.data : f;
        return FIELDS.map(([k]) => hashStr(stableJson(src[k] ?? f[k] ?? null)));
      };
      const need = allDups.flat().filter((ch) => ch.shallow && !fullChars.has(ch.avatar));
      if (need.length && !S.loadingFull) {
        S.loadingFull = true;
        Promise.allSettled(need.map((ch) => loadFullChar(ch.avatar))).then(() => { S.loadingFull = false; if (box.isConnected) draw(); });
      }
      sizes = new Map(chars.map((ch) => [ch.avatar, Number(ch.data_size) || 0]));
      const pickList = chars.filter((ch) => S.sel.has(ch.avatar));
      const pickBytes = pickList.reduce((n, ch) => n + (Number(ch?.data_size) || 0), 0);
      hooks.onStats?.({
        count: chars.length,
        bytes: totalBytes,
        issues: dups.length,
        issueBytes: 0,
        scanned: true,
        sub: dups.length ? `${dups.length} 组同名` : allDups.length ? "同名已忽略" : "无同名"
      });
      hooks.onSel?.(pickBytes, pickList.length);
      box.innerHTML = `
        <div class="pa-clean-sec-head">
          <div class="pa-clean-bar">
            <span class="pa-clean-meta"><b>角色卡</b> · ${chars.length} 张 · ${dups.length ? `<span class="pa-warn">同名 ${dups.length} 组</span>` : allDups.length ? "同名的都已忽略" : "没有同名"}${nIgnored && dups.length ? ` · 已忽略 ${nIgnored} 组` : ""}</span>
            <div class="pa-clean-tools">
              ${dups.length > 1 ? '<button type="button" class="pa-golink" data-x="ignoreall">全部忽略</button>' : ""}
              ${allDups.length || nIgnored ? `<button type="button" class="pa-btn pa-btn-s pa-btn-soft" data-x="recheck" ${S.busy ? "disabled" : ""}>重新检测</button>` : ""}
              ${tip(`<p>角色列表每次打开酒馆都要下载，删除重复的角色卡能减少一些。</p>
                <p>同名角色卡逐项比较描述、性格、场景、开场白、示例对话、角色书、标签等文字内容，列出不同之处。不比较头像图片。</p>
                <p>删除时保留聊天记录。正在聊天的角色卡不能勾选；角色卡删除不可恢复，需长按红色按钮确认。</p>`)}
            </div>
          </div>
        </div>
        ${dups.length ? dups.map((g) => {
          const vals = g.map(fieldVals);
          const failed = g.some((ch) => fullChars.get(ch.avatar) instanceof Error);
          const unknown = vals.some((x) => x == null);
          const diff = unknown ? [] : FIELDS.filter((_, i) => new Set(vals.map((v) => v[i])).size > 1).map(([, l]) => l);
          const same = !unknown && !diff.length;
          const keep = g.reduce((a, b) => (Number(b.date_last_chat) || 0) > (Number(a.date_last_chat) || 0) ? b : a);
          const label = same ? "文字设定相同（未比较头像图片）" : unknown ? (failed ? "读取失败，无法比较" : "正在读取内容…") : `不同之处：${diff.join("、")}`;
          return `<h3 class="pa-h pa-dup-h">${esc(g[0].name)}<span class="pa-chip ${same ? "pa-ctag-same" : "pa-chip-dim"}">${esc(label)}</span><button type="button" class="pa-golink pa-dup-ign" data-x="ignore" data-g="${esc(dupKey(g))}" title="这次打开酒馆期间不再提示这一组">忽略</button></h3>
          <div class="pa-clist">${g.map((ch) => `<label class="pa-crow${S.sel.has(ch.avatar) ? " on" : ""}${ch.avatar === cur ? " pa-locked" : ""}">${chk(ch.avatar, S.sel.has(ch.avatar), ch.avatar === cur)}
            <span class="pa-crow-main"><b>${esc(ch.avatar)}</b><span class="pa-crow-tags">${ch.avatar === cur ? '<span class="pa-chip pa-chip-cot">正在聊天</span>' : ""}${ch === keep && ch.date_last_chat ? '<span class="pa-chip pa-ctag-use">最近聊过</span>' : ""}${ch.date_last_chat ? `<span class="pa-chip pa-chip-dim">${relDay(Number(ch.date_last_chat)).replace("用过", "聊过")}</span>` : '<span class="pa-chip pa-chip-dim">没有聊过</span>'}${ch.chat_size ? `<span class="pa-chip pa-chip-dim">聊天 ${fmtSize(ch.chat_size)}</span>` : ""}</span></span>
            <span class="pa-crow-size"><em>${ch.data_size ? fmtSize(ch.data_size) : ""}</em></span></label>`).join("")}</div>`;
        }).join("") : '<p class="pa-empty">没有发现同名重复的角色卡。</p>'}
        ${actBar(pickList.length, pickBytes, deleteButton)}`;
    };
    box.addEventListener("click", async (e) => {
      const xb = e.target.closest("[data-x]");
      const x = xb?.dataset.x;
      if (S.busy) return;
      if (x === "ignore") {
        e.preventDefault();
        ignoredCharDups.add(xb.dataset.g);
        return draw();
      }
      if (x === "ignoreall") {
        for (const b of box.querySelectorAll('[data-x="ignore"]')) ignoredCharDups.add(b.dataset.g);
        return draw();
      }
      if (x === "recheck") {
        ignoredCharDups.clear();
        fullChars.clear();
        S.busy = true;
        draw();
        try {
          await ctx().getCharacters?.();
        } catch {}
        S.busy = false;
        return draw();
      }
      if (x !== "del") return;
      const list = [...S.sel];
      if (!list.length) return;
      S.busy = true;
      let n = 0;
      const fail = [];
      for (const a of list) {
        try {
          await deleteCharacterKeepChats(a);
          S.sel.delete(a);
          n++;
        } catch (er) {
          fail.push(`${a}：${er.message}`);
        }
      }
      try {
        await ctx().getCharacters?.();
      } catch {}
      S.busy = false;
      if (n) toast(`已永久删除 ${n} 张角色卡（聊天记录已保留）`, "success");
      if (fail.length) toast(fail.slice(0, 2).join("；"), "error");
      draw();
    });
    draw();
    return;
  }

  // ---------- 世界书 ----------
  if (kind === "world") {
    let res = null;
    const chars = () => ctx().characters || [];
    const fileBase = (a) => String(a || "").replace(/\.[^.]+$/, "");
    const charLore = () => {
      const lore = mods.wi?.world_info?.charLore;
      return Array.isArray(lore) ? lore : [];
    };
    const usage = () => {
      const out = Object.create(null);
      const add = (n, w) => n && (out[n] ||= []).push(w);
      for (const n of mods.wi?.selected_world_info || []) add(n, "全局启用");
      for (const ch of chars()) add(ch?.data?.extensions?.world, `角色「${ch.name}」绑定`);
      const byFile = new Map(chars().map((ch) => [fileBase(ch.avatar), ch]));
      for (const l of charLore()) {
        const ch = byFile.get(l?.name);
        if (ch) for (const n of l.extraBooks || []) add(n, `角色「${ch.name}」附加`);
      }
      add(ctx().chatMetadata?.world_info, "当前聊天绑定");
      for (const { world, name } of settings().schemes || []) {
        if (!world) continue;
        for (const n of new Set([...(world.global || []), ...(world.char?.extra || []), world.chat])) add(n, "方案「" + name + "」");
      }
      return out;
    };
    const leftoverOf = (name, data, use) => {
      if (use[name]?.length) return null;
      const names = new Set(chars().map((ch) => ch.name));
      const files = new Set(chars().map((ch) => fileBase(ch.avatar)));
      const lore = charLore().find((l) => !files.has(l?.name) && (l.extraBooks || []).includes(name));
      if (lore) return { from: lore.name, why: "已删角色的附加世界书" };
      const m = /^(.+)'s Lorebook(?: \(\d+\))?$/.exec(name);
      if (m) return names.has(m[1]) ? null : { from: m[1], why: "角色卡已不在" };
      if (data?.originalData && typeof data.originalData === "object") {
        const own = [name, data.originalData.name].filter(Boolean);
        if (own.some((x) => names.has(x)) || chars().some((ch) => own.includes(ch?.data?.character_book?.name))) return null;
        return { from: null, why: "来自角色卡，角色已不在" };
      }
      return null;
    };
    const draw = () => {
      const names = listWorldbooks();
      const use = usage();
      const pickN = [...S.sel].length;
      const groups = res ? [...res.byHash.values()].filter((g) => g.length > 1) : [];
      const left = res ? res.left.filter((w) => !use[w.name]?.length) : [];
      sizes = res?.sizeMap || new Map();
      leftNames = left.map((w) => w.name);
      const dupExtra = groups.reduce((n, g) => n + (g.length - 1), 0);
      const issueCount = res ? (dupExtra + res.empty.length + left.length) : 0;
      const totalBytes = res ? res.totalBytes : 0;
      const pickSize = res ? [...S.sel].reduce((n, nm) => n + (res.sizeMap.get(nm) || 0), 0) : 0;
      hooks.onStats?.({
        count: names.length,
        bytes: totalBytes,
        issues: issueCount,
        issueBytes: 0,
        scanned: !!res,
        sub: res
          ? (issueCount ? `${names.length} 本 · ${issueCount} 项可整理` : `${names.length} 本 · 正常`)
          : (names.length ? "按需检查重复/空书" : "暂无世界书")
      });
      hooks.onSel?.(pickSize, pickN);
      let html = `
        <div class="pa-clean-sec-head">
          <div class="pa-clean-bar">
            <span class="pa-clean-meta"><b>世界书</b> · ${names.length} 本${res ? (issueCount ? ` · <span class="pa-warn">${issueCount} 项可整理</span>` : " · 无异常") : ""}</span>
            <div class="pa-clean-tools">
              <button type="button" class="pa-btn pa-btn-s pa-btn-soft" data-x="scan" ${S.busy ? "disabled" : ""}>${S.busy ? "检查中…" : res ? "重新检查" : "检查全部世界书"}</button>
              ${tip(`<p>世界书只在用到时才下载，删除不会让酒馆打开变快，只是更整齐。</p>
                <p>检查会读取全部世界书，找出条目完全相同、没有条目、已删除角色卡留下的三类。长按删除后会自动收入「最近删除」留存 ${TRASH_DAYS} 天。</p>
                <p>标有「绑定」「附加」「全局启用」的世界书删除后，对应的角色或聊天将失去它。</p>`)}
            </div>
          </div>
          ${S.busy ? '<p class="pa-hint pa-ck-prog"></p>' : ""}
        </div>`;
      if (res) {
        const row = (w, extra = "") => `<label class="pa-crow${S.sel.has(w.name) ? " on" : ""}">${chk(w.name, S.sel.has(w.name), false)}
          <span class="pa-crow-main"><b>${esc(w.name)}</b><span class="pa-crow-tags"><span class="pa-chip pa-chip-dim">${w.n} 条</span>${extra}${(use[w.name] || []).map((u) => `<span class="pa-chip pa-ctag-use">${esc(u)}</span>`).join("")}</span></span>
          <span class="pa-crow-size"><em>${fmtSize(w.size)}</em></span></label>`;
        const leftTag = (w) => `<span class="pa-chip pa-ctag-old">${esc(w.from ? `原角色「${w.from}」· ${w.why}` : w.why)}</span>`;
        if (res.failed.length) html += `<p class="pa-warn">${res.failed.length} 本读取失败，没有参与比对：${esc(res.failed.slice(0, 4).join("、"))}${res.failed.length > 4 ? " 等" : ""}</p>`;
        html += groups.length ? `<h3 class="pa-h">条目完全相同（${groups.length} 组）</h3>${groups.map((g) => `<div class="pa-clist pa-ck-group">${g.map((w) => row(w)).join("")}</div>`).join("")}` : '<p class="pa-empty">没有条目完全相同的世界书。</p>';
        if (res.empty.length) html += `<h3 class="pa-h">没有条目的世界书（${res.empty.length}）</h3><div class="pa-clist">${res.empty.map((w) => row(w)).join("")}</div>`;
        const byScheme = [...res.byHash.values()].flat().filter(w => use[w.name]?.some(tag => tag.startsWith("方案「")));
        const shown = new Set(groups.flat().map(w => w.name));
        const protectedBooks = byScheme.filter(w => !shown.has(w.name));
        if (protectedBooks.length) html += `<h3 class="pa-h">方案在用（${protectedBooks.length}）</h3><div class="pa-clist">${protectedBooks.map(w => row(w)).join("")}</div>`;
        const leftOff = left.filter((w) => !S.sel.has(w.name));
        html += left.length ? `<div class="pa-hrow"><h3 class="pa-h">已删除角色卡留下的（${left.length}）</h3>${leftOff.length ? `<button type="button" class="pa-golink" data-x="pickleft">勾选 ${leftOff.length} 本</button>` : ""}</div><div class="pa-clist pa-ck-left">${left.map((w) => row(w, leftTag(w))).join("")}</div>` : '<p class="pa-empty">没有已删除角色卡留下的世界书。</p>';
      } else {
        html += '<p class="pa-empty">点击「检查全部世界书」分析重复、空书和已删角色残留。</p>';
      }
      html += actBar(pickN, pickSize, deleteButton);
      box.innerHTML = html;
    };
    box.addEventListener("click", async (e) => {
      const x = e.target.closest("[data-x]")?.dataset.x;
      if (!x || S.busy) return;
      if (x === "scan") {
        S.busy = true;
        draw();
        const names = listWorldbooks();
        const byHash = new Map(), empty = [], failed = [], left = [];
        const sizeMap = new Map();
        let totalBytes = 0;
        const use = usage();
        res = null;
        for (const [i, n] of names.entries()) {
          const p = box.querySelector(".pa-ck-prog");
          if (p) p.textContent = `正在读取 ${i + 1}/${names.length}：${n}`;
          try {
            const data = await mods.wi.loadWorldInfo(n);
            const list = wiSorted(data);
            const sz = jsonSize(data);
            totalBytes += sz;
            sizeMap.set(n, sz);
            const w = { name: n, n: list.length, size: sz };
            const lo = leftoverOf(n, data, use);
            if (lo) left.push({ ...w, ...lo });
            if (!list.length) { empty.push(w); continue; }
            const h = hashStr(JSON.stringify(list.map((e2) => {
              const { uid: _u, displayIndex: _d, ...rest } = e2;
              return stableJson(rest);
            })));
            (byHash.get(h) || byHash.set(h, []).get(h)).push(w);
          } catch {
            failed.push(n);
          }
        }
        res = { byHash, empty, failed, left, totalBytes, sizeMap };
        S.busy = false;
        return draw();
      }
      if (x === "pickleft") {
        for (const name of leftNames) S.sel.add(name);
        return paintPicked();
      }
      if (x === "del") {
        const list = [...S.sel];
        if (!list.length) return;
        S.busy = true;
        let ok = 0;
        const fail = [];
        for (const n of list) {
          try {
            try {
              const snap = await mods.wi.loadWorldInfo(n);
              if (snap && typeof snap === "object") trashAdd("world", n, snap, `${Object.keys(snap.entries || {}).length} 条`);
            } catch {}
            await deleteWorldbook(n);
            S.sel.delete(n);
            ok++;
          } catch (er) {
            fail.push(`「${n}」${er.message}`);
          }
        }
        if (fail.length) toast(`${fail.length} 本没有删除：${fail.slice(0, 3).join("；")}${fail.length > 3 ? " 等" : ""}`, "error");
        if (res) {
          const curNames = listWorldbooks();
          for (const g of res.byHash.values()) for (let i = g.length - 1; i >= 0; i--) if (!curNames.includes(g[i].name)) g.splice(i, 1);
          res.empty = res.empty.filter((w) => curNames.includes(w.name));
          res.left = res.left.filter((w) => curNames.includes(w.name));
          res.failed = res.failed.filter((n) => curNames.includes(n));
          for (const n of list) {
            if (!curNames.includes(n)) {
              res.totalBytes = Math.max(0, res.totalBytes - (res.sizeMap.get(n) || 0));
              res.sizeMap.delete(n);
            }
          }
        }
        S.busy = false;
        if (ok) toast(`已删除 ${ok} 本世界书，可在「最近删除」恢复`, "success");
        return draw();
      }
    });
    draw();
    return;
  }

  // ---------- 本地备份（本扩展在这个浏览器里存的东西） ----------
  if (kind === "local") {
    let info = null;
    const bkIsOpen = () => foldGet("clean", "backup", false);
    const load = async () => {
      const all = await backupAll(true).catch(() => []);
      const by = new Map();
      for (const b of all) {
        const g = by.get(b.preset) || by.set(b.preset, { name: b.preset, list: [], size: 0 }).get(b.preset);
        g.list.push(b);
        g.size += b.bytes;
      }
      for (const g of by.values()) g.list.sort((a, b) => b.time - a.time);
      let drafts = 0, draftN = 0;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k?.startsWith("mcdonalds:recovery:")) { draftN++; drafts += (localStorage.getItem(k) || "").length * 2; }
        }
      } catch {}
      const est = await navigator.storage?.estimate?.().catch(() => null);
      info = { groups: [...by.values()].sort((a, b) => b.size - a.size), total: [...by.values()].reduce((n, g) => n + g.size, 0), count: all.length, drafts, draftN, est };
    };
    const setCard = () => {
      const on = backupOn(), n = backupMax();
      return `<div class="pa-bk-set${on ? "" : " pa-off"}${bkIsOpen() ? " open" : ""}">
          <div class="pa-bk-row pa-bk-head" data-bk="fold" role="button" tabindex="0" aria-expanded="${bkIsOpen()}"><span class="pa-sgcaret pa-acc-caret" aria-hidden="true">${FOLD_SVG}</span><span class="pa-bk-t"><b>自动备份</b><small class="pa-bk-sum">${on ? `每个预设 / 世界书保留 ${n} 份` : "已关闭"}</small></span><label class="pa-switch"><input type="checkbox" data-bk="on" aria-label="自动备份" ${on ? "checked" : ""}><i></i></label></div>
          ${on ? "" : '<p class="pa-bk-warn">已关闭。此后的修改无法从备份恢复。</p>'}
          ${!bkIsOpen() ? "" : `<div class="pa-bk-body">${on ? '<p class="pa-hint">修改预设、世界书前自动备份，可从页头的备份按钮恢复。</p>' : ""}
          <div class="pa-bk-row pa-bk-cnt"><span>每个预设保留</span><span class="pa-bk-num"><span class="pa-bk-step"><button type="button" data-bk="dec" aria-label="减少" ${on && n > 1 ? "" : "disabled"}>−</button><input data-bk="n" inputmode="numeric" aria-label="保留份数" value="${n}" ${on ? "" : "disabled"}><button type="button" data-bk="inc" aria-label="增加" ${on && n < 30 ? "" : "disabled"}>＋</button></span>份</span></div></div>`}</div>`;
    };
    const extra = () => {
      const n = backupMax();
      const over = (info?.groups || []).filter((g) => g.list.length > n);
      const list = over.flatMap((g) => g.list.slice(n));
      return { n, groups: over.length, list, size: list.reduce((t, b) => t + b.bytes, 0) };
    };
    const draw = () => {
      if (!info) { box.innerHTML = setCard() + '<p class="pa-hint">正在统计…</p>'; return; }
      const max = info.groups[0]?.size || 1;
      const ex = extra();
      box.innerHTML = setCard() + `
        <div class="pa-card pa-bk-panel">
          <div class="pa-bk-panel-head">
            <div class="pa-bk-panel-meta">
              <b>本地备份</b>
              <small>${info.count} 份 · ${fmtSize(info.total)}${info.draftN ? ` · 草稿 ${info.draftN} 份` : ""}</small>
            </div>
            ${tip(`<p>这些备份只存在这个浏览器里，不影响酒馆打开速度；占用过多时，iPad、手机可能清除网站数据或重新加载页面。</p>
              ${info.draftN ? `<p>未保存的草稿约 ${fmtSize(info.drafts)}。</p>` : ""}
              ${info.est?.usage ? `<p>这个网站在本浏览器中共占用约 ${fmtSize(info.est.usage)}（含酒馆和其他扩展）。</p>` : ""}
              <p>精简与清空备份均不可恢复，需长按红色按钮执行。</p>`)}
          </div>
          <div class="pa-bk-panel-acts">
            <button type="button" class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel pa-hdel-hard" data-x="trim" data-hdel="hard" ${ex.list.length ? "" : "disabled"}>${ex.list.length ? `精简超出 (${ex.list.length})` : "立即精简"}</button>
            <button type="button" class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel pa-hdel-hard" data-x="clear" data-hdel="hard" ${info.count ? "" : "disabled"}>清空备份</button>
          </div>
          <div class="pa-rank pa-bkrank">${info.groups.map((g) => `<button type="button" class="pa-bkrank-row" data-x="bk" data-k="${esc(g.name)}" title="查看「${esc(g.name)}」的备份，下载或恢复"><span>${esc(g.name)}<small class="pa-bk-cnt"> ${g.list.length} 份</small></span><i class="pa-bar"><b style="width:${Math.max(3, Math.round(g.size / max * 100))}%"></b></i><em>${fmtSize(g.size)}</em><i class="pa-bkrank-go" aria-hidden="true">›</i></button>`).join("") || '<p class="pa-hint pa-bk-empty">暂无历史备份</p>'}</div>
        </div>`;
    };
    const setMax = (v) => {
      const n = Math.min(30, Math.max(1, Math.round(Number(v)) || backupMax()));
      settings().backupMax = n;
      saveSettings();
      draw();
    };
    box.addEventListener("change", (e) => {
      const k = e.target.dataset?.bk;
      if (k === "on") {
        settings().autoBackup = e.target.checked;
        saveSettings();
        draw();
      } else if (k === "n") setMax(e.target.value);
    });
    box.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches?.('[data-bk="fold"]')) { e.preventDefault(); e.target.click(); }
    });
    box.addEventListener("click", async (e) => {
      const bk = e.target.closest("[data-bk]")?.dataset.bk;
      if (bk === "dec" || bk === "inc") return setMax(backupMax() + (bk === "inc" ? 1 : -1));
      if (bk === "fold") {
        if (e.target.closest(".pa-switch")) return;
        if (bkIsOpen()) {
          foldSet("clean", "backup", false);
          const set = box.querySelector(".pa-bk-set");
          set?.classList.remove("open");
          if (await accOut(set?.querySelector(".pa-bk-body"))) draw();
          return;
        }
        foldSet("clean", "backup", true);
        draw();
        return accIn(box.querySelector(".pa-bk-body"));
      }
      const xb = e.target.closest("[data-x]");
      const x = xb?.dataset.x;
      if (!x || S.busy || !info) return;
      if (x === "bk") return backupsSheet(xb.dataset.k, { onChange: () => load().then(draw) });
      let del;
      if (x === "clear") {
        del = info.groups.flatMap((g) => g.list);
        if (!del.length) return;
      } else if (x === "trim") {
        const ex = extra();
        if (!ex.list.length) return;
        del = ex.list;
      } else return;
      S.busy = true;
      for (const b of del) await backupDel(b.id).catch(() => {});
      S.busy = false;
      toast(`已删除 ${del.length} 份本地备份`, "success");
      info = null;
      draw();
      await load();
      draw();
    });
    draw();
    load().then(draw);
  }
}

// 2.15.3 纯函数：最近删除分类映射（供单测与最近删除栏目共用）
function trashCategoryOf(kind) {
  const k = String(kind || "");
  if (k === "preset") return { key: "preset", label: "预设" };
  if (k === "entry") return { key: "entry", label: "条目" };
  if (k === "world" || k === "wb" || k === "wb_entry") return { key: "world", label: "世界书" };
  if (k === "regex") return { key: "regex", label: "正则" };
  if (k === "ext") return { key: "ext", label: "扩展数据" };
  if (k === "scheme") return { key: "scheme", label: "方案" };
  if (k === "site" || k === "aux") return { key: "api", label: "站点与渠道" };
  return { key: "other", label: "其他" };
}

// 2.15.3 独立「最近删除」栏目：按分类筛选、7 天留存、一键原位恢复、JSON 导出、长按清空
function mountCleanTrash(box, hooks = {}) {
  const KIND_TAG = {
    preset: "预设",
    entry: "预设条目",
    world: "世界书",
    wb: "世界书",
    wb_entry: "世界书条目",
    regex: "正则",
    ext: "扩展数据",
    scheme: "方案",
    site: "API 站点",
    aux: "副 API 渠道"
  };
  const CAT_ORDER = ["preset", "entry", "world", "regex", "ext", "scheme", "api", "other"];
  let filter = "all";
  let busy = false;
  const daysLeft = (at) => Math.max(1, Math.ceil((TRASH_DAYS * 86400000 - (Date.now() - Number(at || 0))) / 86400000));

  const draw = () => {
    const all = trashLoad();
    const counts = new Map();
    for (const item of all) {
      const cat = trashCategoryOf(item.kind);
      counts.set(cat.key, (counts.get(cat.key) || 0) + 1);
    }
    if (filter !== "all" && !counts.get(filter)) filter = "all";
    const visible = filter === "all" ? all : all.filter((item) => trashCategoryOf(item.kind).key === filter);
    const totalBytes = all.reduce((n, x) => n + (Number(x.bytes) || 0), 0);
    const tabs = [["all", `全部 ${all.length}`]];
    for (const key of CAT_ORDER) {
      const cnt = counts.get(key);
      if (!cnt) continue;
      const sample = all.find((x) => trashCategoryOf(x.kind).key === key);
      tabs.push([key, `${trashCategoryOf(sample?.kind).label} ${cnt}`]);
    }
    box.innerHTML = `
      <div class="pa-trash-view">
        <div class="pa-trash-head">
          <div class="pa-trash-ht">
            <b>最近删除</b>
            <small>留存 ${TRASH_DAYS} 天 · 共 ${all.length} 项${totalBytes ? ` · ${fmtSize(totalBytes)}` : ""}</small>
          </div>
          <button type="button" class="pa-btn pa-btn-s pa-btn-danger-soft pa-hdel pa-hdel-hard" data-x="trashclear" data-hdel="hard" ${all.length ? "" : "disabled"}>清空最近删除</button>
        </div>
        ${tabs.length > 2 ? `<div class="pa-trash-filters"><div class="soft-tabs" role="tablist" aria-label="按分类筛选最近删除">${tabs.map(([k, l]) => `<button type="button" role="tab" data-tf="${k}" class="${filter === k ? "on" : ""}" aria-selected="${filter === k}">${l}</button>`).join("")}</div></div>` : ""}
        ${visible.length ? `<div class="pa-clist pa-trash-list">${visible.map((t) => {
          const parts = [KIND_TAG[t.kind] || "已删除", t.meta || "", t.bytes ? fmtSize(t.bytes) : "", `剩 ${daysLeft(t.at)} 天`].filter(Boolean);
          return `<div class="pa-trash-row">
            <div class="pa-trash-info">
              <b>${esc(t.name)}</b>
              <small>${esc(parts.join(" · "))}</small>
            </div>
            <div class="pa-trash-acts">
              <button type="button" class="pa-btn pa-btn-s" data-x="trashdl" data-tid="${esc(t.id)}">导出</button>
              <button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-x="trashrestore" data-tid="${esc(t.id)}">恢复</button>
            </div>
          </div>`;
        }).join("")}</div>` : `<p class="pa-empty">最近 ${TRASH_DAYS} 天内没有可恢复的删除记录。可恢复的预设、条目、世界书、正则、方案、站点与扩展数据在长按删除后会自动保留在这里。</p>`}
      </div>`;
  };

  box.addEventListener("click", async (e) => {
    const tabBtn = e.target.closest("[data-tf]");
    const tf = tabBtn?.dataset.tf;
    if (tf) {
      const focused = document.activeElement === tabBtn;
      filter = tf;
      draw();
      if (focused) box.querySelector('[data-tf][aria-selected="true"]')?.focus({ preventScroll: true });
      return;
    }
    const xb = e.target.closest("[data-x]");
    const x = xb?.dataset.x;
    if (!x || busy) return;
    if (x === "trashclear") {
      trashClear();
      toast("已清空最近删除", "success");
      hooks.onChanged?.();
      return draw();
    }
    const item = trashLoad().find((t) => t.id === xb.dataset.tid);
    if (!item) return;
    if (x === "trashdl") {
      const payload = await trashGetPayload(item);
      if (payload == null) return toast("该项目数据已丢失，无法导出", "error");
      const out = item.kind === "regex" ? (payload?.rule || payload) : item.kind === "entry" ? (payload?.prompt || payload) : item.kind === "wb_entry" ? (payload?.entry || payload) : payload;
      downloadBlob(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), `${item.name}.json`);
      return toast(`已导出「${item.name}」`, "success");
    }
    if (x === "trashrestore") {
      busy = true;
      try {
        const payload = await trashGetPayload(item);
        if (payload == null) throw new Error("快照数据已丢失");
        if (item.kind === "preset") {
          await restorePresetFile(item.name, payload);
          emitChange(currentPresetName());
          trashRemove(item.id);
          toast(`已恢复预设「${item.name}」`, "success");
        } else if (item.kind === "entry") {
          const targetPreset = payload.preset && listPresets().includes(payload.preset) ? payload.preset : focusPreset();
          const d = getDraft(targetPreset);
          const pr = clone(payload.prompt || payload);
          if (!pr.identifier || d.prompt(pr.identifier)) pr.identifier = uid();
          const gid = payload.groupId && d.group(payload.groupId) ? payload.groupId : null;
          mutate(d, `恢复条目「${item.name}」`, (px) => {
            px.insertPrompts([{ prompt: pr, enabled: payload.enabled !== false }], { index: px.order.length }, gid);
          });
          trashRemove(item.id);
          toast(`已恢复条目「${item.name}」至「${targetPreset}」`, "success");
        } else if (item.kind === "wb_entry") {
          const book = payload.book;
          if (!book || !listWorldbooks().includes(book)) throw new Error(`原世界书「${book || "未知"}」已不存在，可先点导出备份`);
          await writeWorldEntries(book, [payload.entry]);
          trashRemove(item.id);
          toast(`已恢复条目「${item.name}」至世界书「${book}」`, "success");
        } else if (item.kind === "world" || item.kind === "wb") {
          await mods.wi.saveWorldInfo(item.name, payload, true);
          if (Array.isArray(mods.wi.world_names) && !mods.wi.world_names.includes(item.name)) mods.wi.world_names.push(item.name);
          try { await mods.wi.updateWorldInfoList?.(); } catch {}
          trashRemove(item.id);
          toast(`已恢复世界书「${item.name}」`, "success");
        } else if (item.kind === "regex") {
          const rule = clone(payload.rule || payload);
          if (payload.kind === "global") {
            insertGlobalRegex(rule);
          } else if (payload.kind === "char") {
            const ci = Number(ctx().characterId);
            if (!Number.isFinite(ci) || !ctx().characters?.[ci]) throw new Error("请先打开对应角色再恢复角色正则，或点导出备份");
            await insertCharRegex(ci, rule);
          } else {
            const targetPreset = payload.preset && listPresets().includes(payload.preset) ? payload.preset : focusPreset();
            const d = getDraft(targetPreset);
            mutate(d, `恢复正则「${item.name}」`, (px) => { presetRegexList(px).push(rule); });
          }
          trashRemove(item.id);
          toast(`已恢复正则「${item.name}」`, "success");
        } else if (item.kind === "ext") {
          ctx().extensionSettings[item.name] = clone(payload);
          ctx().saveSettingsDebounced();
          trashRemove(item.id);
          toast(`已恢复扩展数据「${item.name}」`, "success");
        } else if (item.kind === "scheme") {
          const s = settings();
          if (!Array.isArray(s.schemes)) s.schemes = [];
          const copy = clone(payload);
          if (!copy.id || s.schemes.some((x) => x.id === copy.id)) copy.id = uid();
          s.schemes.push(copy);
          saveSettings();
          trashRemove(item.id);
          toast(`已恢复方案「${item.name}」`, "success");
        } else if (item.kind === "site") {
          const s = settings();
          if (!Array.isArray(s.sites)) s.sites = [];
          const copy = clone(payload);
          if (!copy.id || s.sites.some((x) => x.id === copy.id)) copy.id = uid();
          s.sites.push(copy);
          saveSettings();
          trashRemove(item.id);
          toast(`已恢复站点「${item.name}」`, "success");
        } else if (item.kind === "aux") {
          const a = auxSettings();
          if (!Array.isArray(a.channels)) a.channels = [];
          const copy = clone(payload);
          if (!copy.id || a.channels.some((x) => x.id === copy.id)) copy.id = uid();
          a.channels.push(copy);
          saveSettings();
          trashRemove(item.id);
          toast(`已恢复副 API 渠道「${item.name}」`, "success");
        } else {
          downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `${item.name}.json`);
          toast(`已导出「${item.name}」用于手动导入恢复`, "success");
        }
        hooks.onChanged?.();
      } catch (err) {
        toast("恢复失败：" + (err?.message || err), "error");
      } finally {
        busy = false;
      }
      return draw();
    }
  });

  draw();
}

