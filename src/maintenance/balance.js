// 2.8.0 余额记录：查询当前连接的余额，每次结果记在本浏览器（localStorage），据此算上一轮、近 24 / 48 小时用量。
// 支持：中转站（OneAPI / NewAPI 的 /dashboard/billing 接口）、OpenRouter、DeepSeek。
// 用量按相邻两次记录相减：有累计用量的用累计用量，只有余额的取余额下降部分，充值不计入。
// 2.11.12 all：正在「查全部站点」时，还没查完的连接（balIdent）；siteErr：查全部站点时失败的连接及原因
var BAL = { paused: false, busy: false, err: "", listeners: new Set(), all: null, siteErr: new Map() };
const BAL_KEEP = 7 * 864e5;
const BAL_MAX = 400;
// 2.9.1 余额显示可关：关掉后连接页不显示余额、不自动查询
function balShown() {
  return settings().balanceShow !== false;
}
function balSupported(source) {
  return source === "custom" || source === "openrouter" || source === "deepseek";
}
// 一条连接一份记录：类型 + 网址 + 密钥编号。2.11.4 站点填了系统访问令牌时查的是账户余额，同一站点的各个密钥共用一份：类型 + 站点 + 用户 ID
function balIdent(live = liveConnection()) {
  const acct = balAcctOf(live);
  if (acct) return [live.source, balOrigin(live.url), `acct:${acct.uid || ""}`].join("\u0001");
  return [live.source, (live.url || "").replace(/\/+$/, ""), live.secretId || ""].join("\u0001");
}
function balOrigin(url) {
  try { return new URL(url).origin; } catch { return String(url || "").replace(/\/+$/, ""); }
}
// 2.11.4 账户余额：NewAPI / OneAPI 站点「个人设置」里生成的系统访问令牌，加上用户 ID。
// 2.11.6 令牌存进酒馆密钥库（与中转站密钥同类，标签注明「系统访问令牌」），站点上只记编号，换设备、换浏览器都能用。
// 酒馆版本较旧、没有密钥库时，仍只存在本浏览器（acct.localId）
function balAcctOf(live = liveConnection()) {
  if (live?.source !== "custom") return null;
  const site = balSiteOf(live);
  return site?.acct && (site.acct.secretId || balAcctLocal(site)) ? site.acct : null;
}
function balAcctLocal(site) {
  return site?.acct ? getLocalKey({ id: `${site.id}.acct`, localId: site.acct.localId || `${site.id}.acct` }) : null;
}
// { value } 拿到令牌全文；{ secretId } 只有密钥库编号（酒馆不让读回时，查询经酒馆后台转发，令牌不出酒馆）
async function balAcctToken(site) {
  const a = site?.acct;
  if (!a) return {};
  if (a.secretId) {
    const got = await revealSecret("custom", a.secretId);
    return got.value ? { value: got.value, secretId: a.secretId } : { secretId: a.secretId };
  }
  const v = balAcctLocal(site);
  return v ? { value: v } : {};
}
const balAcctLabel = (site) => `麦当劳·${site.name || "站点"}·系统访问令牌`;
// token 为空：停用（删掉令牌）
async function balSetAcct(site, uid, token) {
  const old = site.acct;
  const localId = old?.localId || `${site.id}.acct`;
  uid = String(uid || "").trim();
  token = String(token || "").trim().replace(/^Bearer\s+/i, "");
  if (!token) {
    if (old?.secretId) await dropKey("custom", old.secretId);
    setLocalKey(localId, null);
    delete site.acct;
    return true;
  }
  if (multiKeySupported()) {
    const secretId = await storeKey("custom", token, balAcctLabel(site));
    if (old?.secretId && old.secretId !== secretId) await dropKey("custom", old.secretId);
    setLocalKey(localId, null);
    site.acct = { uid, secretId };
    return true;
  }
  if (!setLocalKey(localId, token)) return false;
  site.acct = { uid, localId };
  return true;
}
// 2.11.6 以前只存在本浏览器的令牌，存进酒馆密钥库，别的设备就能用。返回存进去的个数
var balAcctUploading = null;
function balAcctUpload() {
  if (balAcctUploading) return balAcctUploading;
  balAcctUploading = (async () => {
    if (!multiKeySupported()) return 0;
    let n = 0;
    for (const site of settings().sites || []) {
      if (!site.acct || site.acct.secretId) continue;
      const token = balAcctLocal(site);
      if (!token) continue;
      try {
        if (await balSetAcct(site, site.acct.uid, token)) n++;
      } catch (e) {
        console.warn("[麦当劳] 系统访问令牌存入密钥库失败", site.name, e);
      }
    }
    if (n) saveSettings();
    return n;
  })().finally(() => { balAcctUploading = null; });
  return balAcctUploading;
}
function balStoreKey(id) {
  return `mcdonalds:balance:${userHandle()}:${id}`;
}
function balRecords(live = liveConnection()) {
  try {
    const v = JSON.parse(localStorage.getItem(balStoreKey(balIdent(live))) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function balSave(live, list) {
  const cut = Date.now() - BAL_KEEP;
  const keep = list.filter((r) => r.t >= cut).slice(-BAL_MAX);
  try {
    localStorage.setItem(balStoreKey(balIdent(live)), JSON.stringify(keep));
  } catch {}
}
// 2.11.3 余额记录随站点导出、导入。site：{ source, url }；secretId：这把密钥在酒馆密钥库里的编号
function balRecordsOf(site, secretId) {
  return balRecords({ source: site.source, url: site.url, secretId: secretId || null });
}
// 并入另一份记录：同一时刻的只留一条。返回新增条数
function balMerge(site, secretId, add) {
  const ok = Array.isArray(add) ? add.filter((r) => r && typeof r === "object" && Number.isFinite(r.t)) : [];
  if (!ok.length) return 0;
  const live = { source: site.source, url: site.url, secretId: secretId || null };
  if (balAcctOf(live)) return 0;
  const have = balRecords(live), seen = new Set(have.map((r) => r.t));
  const fresh = ok.filter((r) => !seen.has(r.t));
  if (fresh.length) balSave(live, [...have, ...fresh].sort((a, b) => a.t - b.t));
  return fresh.length;
}
// 同一浏览器里焦香鸡翅记下的余额记录：类型、网址相同，且密钥全文相同（按密钥编号向酒馆读回比对）
async function balFromJichi(source, url, keyText) {
  if (!keyText) return [];
  const prefix = `presetAtelier:balance:${userHandle()}:`;
  const want = `${source}\u0001${String(url || "").replace(/\/+$/, "")}\u0001`;
  let names = [];
  try { names = Object.keys(localStorage).filter((k) => k.startsWith(prefix + want)); } catch { return []; }
  for (const name of names) {
    const sid = name.slice((prefix + want).length);
    if (!sid) continue;
    const got = await revealSecret(source, sid).catch(() => ({}));
    if (got.value !== keyText) continue;
    try {
      const v = JSON.parse(localStorage.getItem(name) || "[]");
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  }
  return [];
}
function onBalance(fn) {
  BAL.listeners.add(fn);
  return () => BAL.listeners.delete(fn);
}
function balEmit(kind) {
  for (const fn of BAL.listeners) {
    try { fn(kind); } catch {}
  }
}
// 站点某个密钥只存在本浏览器里时的全文（旧版酒馆没有密钥库）
function balLocalKey(site, k = siteKey(site)) {
  return k && (k.localKey || k.legacyKey) ? getLocalKey({ id: site.id, localId: k.localId, legacyKey: k.legacyKey }) : null;
}
// 当前连接的密钥全文：使用中的站点记在本浏览器的优先，其次酒馆密钥库
async function balKey(live) {
  const active = settings().sites.find((x) => x.id === settings().activeSiteId);
  if (active && active.source === live.source && (live.source !== "custom" || (active.url || "") === (live.url || ""))) {
    const v = balLocalKey(active);
    if (v) return { value: v };
  }
  if (!live.secretId) return {};
  return revealSecret(live.source, live.secretId);
}
// 仅用于应返回 JSON 或纯文本的酒馆接口。登录跳转和权限错误不能按站点故障反复重试。
class TavernAccessError extends Error {}
function checkTavernAccess(res) {
  if (res.status === 401 || res.status === 403 || res.type === "opaqueredirect" ||
      (res.ok && /text\/html/i.test(res.headers.get("content-type") || ""))) {
    throw new TavernAccessError("酒馆需要登录或未授权，请确认后手动重试");
  }
}
// 2.8.8 浏览器拦下（跨域）时，中转站经酒馆后台查询：借用酒馆拉取模型列表的接口（/status），
// 网址末尾加「#」，酒馆拼上的「/models」落在 # 之后不发出，请求的就是余额接口本身；secret_id 指定用当前连接的密钥。
// 酒馆收到站点的非 2xx 时只回 { error: true }，看不到状态码，按「站点返回错误」处理。返回 null 表示这条路走不通
async function balViaST(url, live, headers = null, signal = undefined) {
  // 2.11.12 查的不是当前连接（live.site）又没有密钥库编号时，酒馆会用当前连接的密钥，不能发给别的站点；附加请求头自带令牌时除外
  if (live.site && !live.secretId && !/^Authorization:/im.test(headers || "")) return null;
  let r;
  try {
    const customHeaders = headers ?? ((!live?.site || sameModelEndpoint(live,liveConnection())) ? mods.openai?.oai_settings?.custom_include_headers : "");
    r = await fetch(stUrl("api/backends/chat-completions/status"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...ctx().getRequestHeaders?.() || {} },
      body: JSON.stringify({ chat_completion_source: "custom", custom_url: `${url}#`, custom_include_headers: customHeaders, ...live.secretId ? { secret_id: live.secretId } : {} }),
      cache: "no-store", redirect: "manual", signal
    });
  } catch {
    return null;
  }
  checkTavernAccess(r);
  if (!r.ok) return null;
  const d = await r.json().catch(() => null);
  if (!d || d.error === true) return { failed: true };
  return { data: d };
}
// 站点的 Bearer 只能用于站点直连。复用到酒馆 /proxy 会覆盖酒馆的 Basic 登录凭据。
async function balFetch(url, key, live = null) {
  // 读不到密钥全文（allowKeysExposure 为 false）时，中转站只走酒馆后台，密钥不出酒馆
  if (!key) {
    const via = live?.source === "custom" ? await balViaST(url, live) : null;
    if (via?.data) return via.data;
    throw new Error(via?.failed ? "站点返回错误（经酒馆转发）" : live?.site ? "取不到这个站点的密钥" : "取不到当前连接的密钥");
  }
  const opt = { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, cache: "no-store", credentials: "omit" };
  let r;
  try {
    r = await fetch(url, opt);
  } catch {
    if (live?.source === "custom") {
      const via = await balViaST(url, live);
      if (via?.data) return via.data;
      if (via?.failed) throw new Error("站点返回错误（经酒馆转发）");
    }
    throw new Error("余额请求失败，请检查网络或站点跨域设置");
  }
  if (r.status === 401 || r.status === 403) throw new Error("密钥无效或无权查询余额");
  if (!r.ok) throw new Error(`站点返回 ${r.status}`);
  const d = await r.json().catch(() => null);
  if (!d) throw new Error("站点返回的不是余额数据");
  return d;
}
const balNum = (v) => typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() && isFinite(+v) ? +v : null;
// 中转站：/v1/dashboard/billing/subscription 给额度上限，/v1/dashboard/billing/usage 给累计用量（单位：美分）
function siteMetaKey(site) { return "mcdonalds:site-meta:"+userHandle()+":"+site.id; }
function siteMeta(site) {
  try { return JSON.parse(localStorage.getItem(siteMetaKey(site))) || {}; } catch { return {}; }
}
function saveMeta(site,patch) {
  if (!site?.id) return;
  try { localStorage.setItem(siteMetaKey(site),JSON.stringify({...siteMeta(site),...patch})); } catch {}
}
function cacheBillingMeta(site,st) {
  if (!st || !Object.keys(st).length) return;
  saveMeta(site,{displayType:st.quota_display_type,usdRate:balNum(st.usd_exchange_rate),
    topupPrice:balNum(st.price),updatedAt:Date.now()});
}
async function loadBillingMeta(site,origin) {
  if (!site || Date.now()-siteMeta(site).updatedAt<21600000) return;
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),5000);
  try {
    const r=await balViaST(origin+"/api/status",{site:true},'Authorization: ""',ctl.signal);
    if (balOrigin(site.url)===origin) cacheBillingMeta(site,r?.data?.data);
  } catch {} finally { clearTimeout(timer); }
}
function balToReal(site,amount,cur) {
  if (!Number.isFinite(amount)) return null;
  const rate=site?.rmbRate;
  if (site?.source!=="custom" || !Number.isFinite(rate) || rate<=0 || rate===1) return amount;
  if (site.rmbMode!=="raw" && cur==="¥") {
    const meta=siteMeta(site);
    if (meta.displayType==="CNY" && meta.usdRate>0) amount/=meta.usdRate;
  }
  const value=amount*rate;
  return Number.isFinite(value)?value:null;
}
function balanceValue(site,rec) {
  const m=site?.manualBalance, finite=rec && !rec.unl && Number.isFinite(rec.bal);
  if (m && (!finite || (m.source==="web" ? m.at>=rec.t : !rec.acct)))
    return {value:m.amount,source:m.source==="web"?"web":"manual"};
  return finite ? {value:balToReal(site,rec.bal,rec.cur),source:rec.acct?"acct":"api"} : {value:null,source:"none"};
}
async function balRelay(base, key, live = null) {
  const u = new URL(base);
  const path = u.pathname.replace(/\/+$/, "");
  const roots = [...new Set([u.origin + path, u.origin + "/v1", u.origin])];
  let lastErr = null, missingUsage = false;
  for (const root of roots) {
    try {
      const sub = await balFetch(`${root}/dashboard/billing/subscription`, key, live);
      const hard = balNum(sub.hard_limit_usd ?? sub.system_hard_limit_usd);
      if (hard == null) throw new Error("站点没有余额接口");
      const end = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
      const start = new Date(Date.now() - 99 * 864e5).toISOString().slice(0, 10);
      let used = null;
      try {
        const us = await balFetch(`${root}/dashboard/billing/usage?start_date=${start}&end_date=${end}`, key, live);
        const cents = balNum(us.total_usage);
        if (cents != null) used = cents / 100;
      } catch (e) { if (e instanceof TavernAccessError) throw e; }
      if (used == null) { missingUsage = true; continue; }
      // 不限额度的令牌，上限是一个极大的数
      if (live) loadBillingMeta(balSiteOf(live),u.origin).catch(()=>{});
      if (hard >= 1e7) return { bal: null, used, cur: "$", unlimited: true, meter: "billing" };
      return { bal: hard - used, used, cur: "$", meter: "billing" };
    } catch (e) {
      if (e instanceof TavernAccessError) throw e;
      lastErr = e;
      // 一个地址被拦截（如该路径 404 时不带跨域头），其余地址照样试
      if (/无效/.test(e.message)) break;
    }
  }
  // 2.9.3 没有 /dashboard/billing 的 NewAPI 站点：再试令牌用量接口 /api/usage/token（额度单位按站点的 quota_per_unit 折算，默认 500000 = $1）
  try {
    const d = (await balFetch(`${u.origin}/api/usage/token`, key, live))?.data;
    const left = balNum(d?.total_available), spent = balNum(d?.total_used);
    if (left != null || d?.unlimited_quota) {
      let st = {};
      try { st = (await balFetch(`${u.origin}/api/status`, key, live))?.data || {}; } catch (e) { if (e instanceof TavernAccessError) throw e; }
      if (live) cacheBillingMeta(balSiteOf(live),st);
      const { cur, convert } = balQuotaUnit(st);
      const used = spent != null ? convert(spent) : null;
      if (d.unlimited_quota) return { bal: null, used, cur, unlimited: true, meter: "token" };
      return { bal: convert(left), used, cur, meter: "token" };
    }
  } catch (e) { if (e instanceof TavernAccessError) throw e; }
  if (missingUsage) throw new Error("只查到额度上限，未查到用量，无法计算余额");
  if (/经酒馆转发/.test(lastErr?.message || "")) throw new Error(key ? "浏览器拦截了直接请求（站点不允许跨域），经酒馆转发也未查到余额" : "经酒馆转发查询，站点未返回余额");
  throw lastErr && !/站点返回 404/.test(lastErr.message) ? lastErr : new Error("站点没有余额接口（仅支持 OneAPI / NewAPI 类中转站）");
}
async function balQueryRaw(live, key) {
  if (live.source === "openrouter") {
    const d = (await balFetch("https://openrouter.ai/api/v1/credits", key)).data || {};
    const total = balNum(d.total_credits);
    const used = balNum(d.total_usage);
    if (total == null || used == null) throw new Error("OpenRouter 没有返回余额");
    return { bal: total - (used || 0), used, cur: "$" };
  }
  if (live.source === "deepseek") {
    const d = await balFetch("https://api.deepseek.com/user/balance", key);
    const info = (d.balance_infos || []).find((x) => x.currency === "CNY") || (d.balance_infos || [])[0];
    const bal = balNum(info?.total_balance);
    if (bal == null) throw new Error("DeepSeek 没有返回余额");
    return { bal, used: null, cur: info.currency === "USD" ? "$" : "¥" };
  }
  if (live.source === "custom") {
    if (!live.url) throw new Error(live.site ? "站点没有网址" : "当前连接没有网址");
    return balRelay(live.url, key, live);
  }
  throw new Error("此连接类型没有余额接口");
}
// 2.11.4 账户余额：/api/user/self 给剩余额度 quota、已用额度 used_quota；/api/status 给换算单位（quota_per_unit，默认 500000 = $1）。
// 令牌放在 Authorization，用户 ID 放在 New-Api-User（NewAPI 要求）。浏览器拦下（跨域）时经酒馆后台转发：这两项写进附加请求头，盖过酒馆自己的 Authorization
async function balAccount(live, acct, tok) {
  const origin = balOrigin(live.url);
  const uidHead = acct.uid ? { "New-Api-User": String(acct.uid) } : {};
  const get = async (path, headers, viaHeaders = headers) => {
    let r = null;
    // 读不回令牌全文时不直接请求，只经酒馆后台转发
    if (!path.startsWith("/api/user/") || tok.value) {
      try { r = await fetch(origin + path, { headers: { Accept: "application/json", ...headers }, cache: "no-store", credentials: "omit" }); } catch (e) { if (e instanceof TavernAccessError) throw e; }
    }
    if (r) {
      if (r.status === 401 || r.status === 403) throw new Error("系统访问令牌或用户 ID 不对");
      if (!r.ok) throw new Error(`站点返回 ${r.status}`);
      const d = await r.json().catch(() => null);
      if (!d) throw new Error("站点返回的不是账户数据");
      return d;
    }
    // 经酒馆转发：令牌在密钥库里时由酒馆按编号取出放进 Authorization，只附加用户 ID；否则令牌写进附加请求头
    const yaml = Object.entries(viaHeaders).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n");
    const via = await balViaST(origin + path, path.startsWith("/api/user/") && tok.secretId ? { ...live, secretId: tok.secretId } : live, yaml || "{}");
    if (via?.data) return via.data;
    throw new Error(via?.failed ? "站点拒绝了查询（经酒馆转发），请核对系统访问令牌和用户 ID" : "请求被浏览器拦截，经酒馆转发也未成功");
  };
  if (!tok.value && !tok.secretId) throw new Error("没有系统访问令牌，请在「账户查询设置」中重新填写");
  const auth = tok.value ? { Authorization: `Bearer ${tok.value}`, ...uidHead } : uidHead;
  const self = await get("/api/user/self", auth, tok.secretId ? uidHead : auth);
  if (self?.success === false) throw new Error(self.message ? `站点：${self.message}` : "系统访问令牌或用户 ID 不对");
  const q = balNum(self?.data?.quota), u = balNum(self?.data?.used_quota);
  if (q == null) throw new Error("站点没有返回账户额度");
  let st = {};
  try { st = (await get("/api/status", {},{Authorization:""}))?.data || {}; } catch (e) { if (e instanceof TavernAccessError) throw e; }
  cacheBillingMeta(balSiteOf(live),st);
  const { cur, convert } = balQuotaUnit(st);
  return { bal: convert(q), used: u != null ? convert(u) : null, cur, acct: true };
}
function balQuotaUnit(st) {
  const per = balNum(st.quota_per_unit) || 5e5;
  const rate = st.quota_display_type === "CNY" ? balNum(st.usd_exchange_rate) : null;
  return { cur: rate ? "¥" : "$", convert: (v) => Math.round(v / per * (rate || 1) * 1e6) / 1e6 };
}
// 查一条连接并记下，失败时抛出。getKey：取密钥全文，返回 { value } / { blocked } / {}
async function balRun(live, getKey, gen = false) {
  const id = balIdent(live);
  const acct = balAcctOf(live);
  let r;
  if (acct) r = await balAccount(live, acct, await balAcctToken(balSiteOf(live)));
  else {
    const k = await getKey();
    // 中转站读不到密钥时改由酒馆后台查询；其他类型仍需密钥全文
    if (live.source !== "custom" || live.site && !live.secretId) {
      if (k.blocked) throw new Error("酒馆不允许读取密钥（config.yaml 中 allowKeysExposure 为 false）");
      if (!k.value) throw new Error(!live.site ? "取不到当前连接的密钥" : live.secretId ? "取不到这个站点的密钥" : "没有保存密钥，点站点名填写");
    }
    r = await balQueryRaw(live, k.value || null);
  }
  if (id !== balIdent(live)) throw new Error("账户已切换，请重新查询");
  const list = balRecords(live);
  const rec = { t: Date.now(), bal: r.bal, used: r.used, cur: r.cur, meter: r.meter, gen: gen || undefined, unl: r.unlimited || undefined, acct: r.acct || undefined };
  list.push(rec);
  balSave(live, list);
  balDeductManual(live, list[list.length - 2], rec);
  scheduleConnSync();
  BAL.siteErr.delete(id);
  return r;
}
// 查一次并记下。gen：生成结束后自动查的（用于「上一轮」）
async function balanceQuery({ gen = false, quiet = false } = {}) {
  const live = liveConnection();
  if (!balSupported(live.source) || BAL.busy || (quiet && BAL.paused)) return null;
  BAL.busy = true;
  // 2.9.1 报错记在查询的那条连接上：换站点后不再显示上一个站点的报错
  BAL.err = "";
  BAL.errFor = balIdent(live);
  BAL.siteErr.delete(BAL.errFor);
  balEmit();
  try {
    const result = await balRun(live, () => balKey(live), gen);
    BAL.paused = false;
    return result;
  } catch (e) {
    if (e instanceof TavernAccessError) BAL.paused = true;
    BAL.err = e.message || String(e);
    BAL.siteErr.set(BAL.errFor, BAL.err);
    if (!quiet) console.warn("[麦当劳] 查询余额失败", e);
    return null;
  } finally {
    BAL.busy = false;
    balEmit();
  }
}
// 2.11.12 一键查询全部站点：每个站点（多密钥站点的每个分组）当作一条连接来查，不必先切换过去。
// 填了系统访问令牌的站点查一次账户余额，各分组共用。结果照常记下，站点列表、当前连接的余额跟着更新
function balLiveOf(site, k = siteKey(site)) {
  return { source: site.source, url: site.url || "", secretId: k?.secretId || null, site: true, siteId: site.id };
}
function balTargets(sites = settings().sites || []) {
  const out = [], seen = new Set();
  for (const site of sites) {
    if (!balSupported(site.source)) continue;
    for (const k of siteMulti(site) ? site.keys : [site]) {
      const live = balLiveOf(site, k);
      const id = balIdent(live);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ site, k, live, id, name: siteMulti(site) && !balAcctOf(live) ? `${site.name}·${keyName(site, k)}` : site.name });
    }
  }
  return out;
}
// 站点某个密钥在「查全部站点」中的状态：{ busy, err }
function balSiteState(site, k = siteKey(site)) {
  const id = balIdent(balLiveOf(site, k));
  return { busy: !!BAL.all?.has(id), err: BAL.siteErr.get(id) || "" };
}
// 同时查 3 个。返回 { sites: 站点数, ok: 查到的连接数, bad: [{ name, why }] }。
// 2.11.15 BAL.all 记着正在查的连接：查全部站点时已在查询中返回 null；查单个站点（编辑窗口保存后）时跳过已在查的
async function balQueryTargets(list) {
  list = list.filter((t) => !BAL.all?.has(t.id));
  const bad = [];
  let ok = 0, i = 0, accessError = null;
  if (!BAL.all) BAL.all = new Set();
  for (const t of list) { BAL.all.add(t.id); BAL.siteErr.delete(t.id); }
  balEmit("all");
  const cur = balIdent();
  const worker = async () => {
    while (i < list.length) {
      const t = list[i++];
      try {
        if (accessError) throw accessError;
        await balRun(t.live, async () => {
          const v = balLocalKey(t.site, t.k);
          return v ? { value: v } : t.k.secretId ? revealSecret(t.site.source, t.k.secretId) : {};
        });
        ok++;
        if (t.id === cur && BAL.errFor === cur) BAL.err = "";
      } catch (e) {
        if (e instanceof TavernAccessError) { accessError = e; BAL.paused = true; }
        const why = e.message || String(e);
        BAL.siteErr.set(t.id, why);
        bad.push({ name: t.name, why });
      } finally {
        BAL.all?.delete(t.id);
        if (!BAL.all?.size) BAL.all = null;
        balEmit("all");
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
  } finally {
    if (!BAL.all?.size) BAL.all = null;
    balEmit("all");
  }
  return { sites: new Set(list.map((x) => x.site.id)).size, ok, bad };
}
async function balQueryAll() {
  if (BAL.all) return null;
  BAL.siteErr = new Map();
  return balQueryTargets(balTargets());
}
function balQuerySite(site) {
  return balQueryTargets(balTargets([site]));
}
// 2.8.5 手填余额：接口查不到账户余额（如不限额度的令牌）时，在站点上记下余额；
// 之后每次查询到的用量从中扣除（同一站点的各个密钥共用这份余额）。只扣填写之后的用量
function balSiteOf(live = liveConnection()) {
  const url = (live.url || "").replace(/\/+$/, "");
  const s = settings();
  const same = (x) => x.source === live.source && (live.source !== "custom" || (x.url || "").replace(/\/+$/, "") === url);
  if (live.siteId) return s.sites.find(x => x.id === live.siteId && same(x)) || null;
  const matches = s.sites.filter(same);
  const keyed = live.secretId ? matches.filter((x) => (siteMulti(x) ? x.keys : [x]).some((k) => k.secretId === live.secretId)) : [];
  const pool = keyed.length ? keyed : matches;
  return pool.find((x) => x.id === s.activeSiteId) || (pool.length === 1 ? pool[0] : null);
}
function balDeductManual(live, prev, rec) {
  const site=balSiteOf(live), mb=site?.manualBalance;
  if (!mb || !prev || prev.t < mb.at || (mb.source==="web" ? !rec.unl && rec.bal!=null : rec.acct)) return;
  const spent = balToReal(site,balSpent(prev,rec),rec.cur);
  if (!(spent > 0)) return;
  mb.amount = Math.round((mb.amount - spent) * 1e8) / 1e8;
  mb.through = rec.t;
  saveSettings();
}
// 「50」「$50.5」「¥1,200」「30 元」「-1.2」→ { amount, cur }；格式不对返回 null
function balParseAmount(text) {
  const t = String(text || "").trim().replace(/[,，\s]/g, "").replace(/^[−–]/, "-");
  const m = /^(-)?([$¥￥]|US\$)?(-)?(\d+(?:\.\d+)?)(元|块|CNY|RMB|USD|美元|刀)?$/i.exec(t);
  if (!m) return null;
  const yuan = /[¥￥]/.test(m[2] || "") || /^(元|块|CNY|RMB)$/i.test(m[5] || "");
  return { amount: (m[1] || m[3] ? -1 : 1) * Number(m[4]), cur: yuan ? "¥" : "$" };
}
function balSetManual(site, text) {
  if (!String(text || "").trim()) { delete site.manualBalance; site.manualClearedAt = Date.now(); saveSettings(); scheduleConnSync(); balEmit(); return true; }
  const p = balParseAmount(text);
  if (!p || !Number.isFinite(p.amount)) return false;
  if (!/[$¥￥元块刀]|CNY|RMB|USD/i.test(text)) p.cur=site.manualBalance?.cur || "$";
  site.manualBalance = { amount: p.amount, cur: p.cur, at: Date.now() };
  delete site.manualClearedAt;
  scheduleConnSync();
  saveSettings();
  balEmit();
  return true;
}
// 站点列表里显示的余额：手填的优先，其次这个站点（当前密钥，或传入的分组 k）最近一次查到的余额
function balSiteText(site, k = siteKey(site)) {
  const rec = balRecords(balLiveOf(site, k)).at(-1);
  const {value}=balanceValue(site,rec);
  return value!=null ? fmtMoney(value) : rec?.unl ? "不限额度" : "";
}
// 两次记录之间的用量
function balSpent(a, b) {
  if (a.cur !== b.cur || a.meter !== b.meter || !!a.acct !== !!b.acct) return null;
  if (a.used != null && b.used != null) return b.used >= a.used ? b.used - a.used : null;
  if (a.bal != null && b.bal != null) return Math.max(0, a.bal - b.bal);
  return null;
}
function balWindow(list, ms, now = Date.now(), site = null) {
  const from = now - ms;
  let sum = 0;
  let pairs = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i].t < from) continue;
    // 窗口起点之前的最后一条也参与，算跨过起点的那一段
    const value = balToReal(site,balSpent(list[i - 1], list[i]),list[i].cur);
    if (value == null) continue;
    sum += value;
    pairs++;
  }
  const since = list.find((r) => r.t >= from) || null;
  const covered = list.some((r) => r.t <= from);
  return { sum, pairs, since: covered ? null : since?.t || null };
}
function balanceSummary(live = liveConnection()) {
  const list = balRecords(live);
  const now = Date.now();
  const lastRec = list[list.length - 1] || null;
  const prev = list[list.length - 2] || null;
  const site=balSiteOf(live), mb=site?.manualBalance;
  return {
    manual: mb ? { amount: mb.amount, cur: mb.cur } : null,
    site, display:balanceValue(site,lastRec),
    supported: balSupported(live.source),
    busy: BAL.busy,
    err: BAL.siteErr.get(balIdent(live)) || (BAL.errFor === balIdent(live) ? BAL.err : ""),
    last: lastRec,
    round: lastRec && prev ? { v: balToReal(site,balSpent(prev,lastRec),lastRec.cur), gen: !!lastRec.gen } : null,
    d1: balWindow(list, 864e5, now, site),
    d2: balWindow(list, 2 * 864e5, now, site),
    count: list.length
  };
}
function balClear(live = liveConnection()) {
  try { localStorage.removeItem(balStoreKey(balIdent(live))); } catch {}
  BAL.err = "";
  BAL.siteErr.delete(balIdent(live));
  balEmit();
}
function fmtMoney(v) {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  const digits = a === 0 ? 2 : a < 0.01 ? 4 : a < 1 ? 3 : 2;
  return `${v < 0 ? "−" : ""}${a.toFixed(digits)}`;
}
// 生成结束后自动查（设置里打开时）；10 秒内不重复
function bindBalanceWatch(on, et2) {
  setTimeout(() => balAcctUpload().catch(() => {}), 3e3);
  on(et2.GENERATION_ENDED, () => {
    if (!settings().balanceAuto || !balShown()) return;
    if (Date.now() - (balRecords().at(-1)?.t || 0) < 1e4) return;
    const id = balIdent();
    setTimeout(() => {
      if (settings().balanceAuto && balShown() && id === balIdent()) balanceQuery({ gen: true, quiet: true });
    }, 1500);
  });
}
