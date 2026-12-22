// 使用酒馆当前账号的用户文件。电脑和移动端各写一份，避免两边同时保存时覆盖对方。
// 文件仅含连接指纹和白名单内的记录。不上传站点配置、网址、密钥或对话。
const connSync = { paused: false, busy: false, pending: false, last: 0, error: "", timer: 0, stopped: false };
const connDevices = ["desktop", "mobile"];
function connFile(device) {
  return `mcd-connections-v1-${device}.txt`;
}
function connDevice() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 ? "mobile" : "desktop";
}
async function readConnFile(device, signal) {
  const res = await fetch(stUrl("user/files/" + connFile(device)), { cache: "no-store", signal, redirect: "manual" });
  checkTavernAccess(res);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("读取失败 " + res.status);
  const data = await res.json().catch(() => null);
  if (data?.version !== 1 || !Array.isArray(data.balances) || !Array.isArray(data.models) || !Array.isArray(data.manual)) {
    throw new Error("同步文件格式不符");
  }
  return data;
}
function connAmount(r) {
  return r && ["¥", "$"].includes(r.cur) && Number.isFinite(r.amount);
}
function connManual(site) {
  const mb = site.manualBalance;
  if (connAmount(mb)) return { at: mb.at, through: mb.through || mb.at, amount: mb.amount, cur: mb.cur, ...(mb.source==="web"?{source:"web"}:{}) };
  if (site.manualClearedAt) return { at: site.manualClearedAt, cleared: true };
  return null;
}
function connRows(rows, now) {
  const byTime = new Map();
  for (const r of rows) {
    if (!Number.isFinite(r?.t) || r.t < now - BAL_KEEP || r.t > now + 6e4 || !["¥", "$"].includes(r.cur)) continue;
    if (!(r.bal == null || Number.isFinite(r.bal)) || !(r.used == null || Number.isFinite(r.used))) continue;
    byTime.set(r.t, { t: r.t, bal: r.bal ?? null, used: r.used ?? null, cur: r.cur,
      meter: ["token", "billing"].includes(r.meter) ? r.meter : undefined,
      gen: r.gen === true || undefined, unl: r.unl === true || undefined, acct: r.acct === true || undefined });
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t).slice(-BAL_MAX);
}
// 仅恢复本机已配置的连接。合并历史不调用扣费逻辑，避免同步一次扣一次。
function mergeConnFiles(files) {
  const now = Date.now();
  const balances = [], manual = [], scopes = new Map();
  const remote = new Map();
  for (const file of files) {
    for (const entry of file.balances) {
      if (typeof entry?.id !== "string" || !Array.isArray(entry.rows)) continue;
      remote.set(entry.id, (remote.get(entry.id) || []).concat(entry.rows.slice(-BAL_MAX)));
    }
  }
  for (const { id, live } of balTargets()) {
    const tag = hashStr(id);
    const local = balRecords(live);
    const rows = connRows([...local, ...(remote.get(tag) || [])], now);
    if (!rows.length) continue;
    balances.push({ id: tag, rows });
    if (JSON.stringify(rows) !== JSON.stringify(local)) balSave(live, rows);
  }
  for (const site of settings().sites) {
    for (const k of siteMulti(site) ? site.keys : [site]) {
      const scope = modelScope(site, k);
      scopes.set(hashStr(scope), scope);
    }
    const id = hashStr(JSON.stringify([site.id, site.source, site.url || ""]));
    let best = connManual(site);
    for (const file of files) {
      const m = file.manual.find((x) => x?.id === id);
      if (!Number.isFinite(m?.at) || m.at > now + 6e4 || (!m.cleared && !connAmount(m))) continue;
      const through = Number.isFinite(m.through) && m.through <= now + 6e4 ? m.through : m.at;
      if (best && (best.at > m.at || best.at === m.at && (best.through || best.at) >= through)) continue;
      best = m.cleared ? { at: m.at, cleared: true } : { at: m.at, through, amount: m.amount, cur: m.cur, ...(m.source==="web"?{source:"web"}:{}) };
    }
    if (!best) continue;
    manual.push({ id, ...best });
    if (best.cleared) {
      delete site.manualBalance;
      site.manualClearedAt = best.at;
    } else {
      delete site.manualClearedAt;
      site.manualBalance = best;
    }
  }
  const latest = new Map();
  function add(scope, r) {
    if (!scope || typeof r.model !== "string" || !r.model || !["已回复", "测试成功", "测试失败"].includes(r.result)) return;
    if (!Number.isFinite(r.t) || r.t < now - 864e5 || r.t > now + 6e4) return;
    const key = JSON.stringify([scope, r.model]);
    if (!latest.has(key) || latest.get(key).t < r.t) latest.set(key, { scope, model: r.model, result: r.result, t: r.t });
  }
  for (const r of recentModels()) add(r.scope, r);
  for (const file of files) for (const r of file.models) add(scopes.get(r?.id), r);
  const merged = [...latest.values()].sort((a, b) => b.t - a.t).slice(0, 200);
  localStorage.setItem(modelHistoryKey(), JSON.stringify(merged));
  const models = [];
  for (const { scope, ...r } of merged) {
    const id = hashStr(scope);
    if (scopes.has(id) && !/https?:\/\/|\bsk-[\w-]{10}|authorization:/i.test(r.model)) models.push({ id, ...r });
  }
  return { version: 1, balances, manual, models, monitors: monitorMerge(files) };
}
function scheduleConnSync() {
  if (!settings().connectionSync || connSync.stopped || connSync.paused) return;
  clearTimeout(connSync.timer);
  connSync.timer = setTimeout(() => syncConnections(), 400);
}
async function syncConnections(force = false) {
  if (connSync.stopped || (connSync.paused && !force) || !settings().connectionSync || !settings().sites.length) return;
  if (connSync.busy) { connSync.pending = true; return; }
  clearTimeout(connSync.timer);
  connSync.busy = true;
  const user = userHandle();
  const controller = new AbortController();
  connSync.controller = controller;
  const timer = setTimeout(() => controller.abort(), 15000);
  const valid = () => !connSync.stopped && userHandle() === user && settings().connectionSync;
  if (force) balEmit("all");
  try {
    // 先读一份，遇到登录要求就停止，避免同一轮同时弹出两次登录框。
    const data = [];
    for (const d of connDevices) data.push(await readConnFile(d, controller.signal));
    if (!valid() || !settings().sites.length) return;
    const own = data[connDevices.indexOf(connDevice())];
    const manualState=()=>JSON.stringify(settings().sites.map(s=>[s.manualBalance,s.manualClearedAt]));
    const before=manualState();
    const combined = mergeConnFiles(data.filter(Boolean));
    if (manualState()!==before) saveSettings();
    const body = JSON.stringify(combined);
    if (body !== JSON.stringify(own) && (own || combined.monitors || combined.balances.length || combined.manual.length || combined.models.length)) {
      const name = connFile(connDevice());
      const encoded = await blobToBase64(new Blob([body]));
      if (!valid()) return;
      const res = await fetch(stUrl("api/files/upload"), {
        method: "POST", headers: ctx().getRequestHeaders?.() || { "Content-Type": "application/json" },
        body: JSON.stringify({ name, data: encoded }), signal: controller.signal, redirect: "manual"
      });
      checkTavernAccess(res);
      if (!res.ok || !(await res.json()).path?.endsWith("/" + name)) throw new Error("保存失败 " + res.status);
    }
    connSync.paused = false;
    connSync.last = Date.now();
    connSync.error = "";
  } catch (e) {
    if (valid()) {
      if (e instanceof TavernAccessError) connSync.paused = true;
      connSync.error = connSync.paused ? "同步已暂停，请确认酒馆登录和权限" : "同步失败，保留本机记录";
      console.warn("[麦当劳] 跨设备同步失败", e.name, e.message);
    }
  } finally {
    clearTimeout(timer);
    connSync.busy = false;
    if (valid()) balEmit("all");
    if (connSync.pending) { connSync.pending = false; scheduleConnSync(); }
  }
}
function bindConnSync() {
  const refresh = () => {
    if (!document.hidden && settings().connectionSync) scheduleConnSync();
  };
  const timer = setInterval(() => {
    if (rootEl2 && !rootEl2.hidden && current === "conn") refresh();
  }, 45000);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  refresh();
  cleanups.push(() => {
    connSync.stopped = true;
    clearInterval(timer);
    clearTimeout(connSync.timer);
    connSync.controller?.abort();
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
  });
}
