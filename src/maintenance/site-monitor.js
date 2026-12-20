// 一个已保存站点对应一个来源设置。改 API 或来源地址时不复用旧绑定。
function monitorUrl(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.origin + u.pathname + u.search + u.hash;
  } catch { return null; }
}
function monitorSites() {
  return settings().sites.filter(s => s.id && s.source === "custom" && /^https?:\/\//i.test(s.url || ""));
}
function monitorId(site) {
  return hashStr(JSON.stringify([site.id,site.source,site.url,site.readStatusUrl || "",site.readWalletUrl || ""]));
}
function monitorStore(site) {
  return "mcdonalds:monitor:" + userHandle() + ":" + monitorId(site);
}
function monitorValid(raw) {
  const now = Date.now();
  const valid = (t, age) => Number.isFinite(t) && t <= now + 60000 && now - t < age;
  const clear = valid(raw?.clear, 864e5) ? raw.clear : 0;
  const result = clear ? { clear } : {};
  const a = raw?.table, b = raw?.balance;
  if (valid(a?.t, 36e5) && a.t > clear && Array.isArray(a.rows) && a.rows.length <= 500) {
    const rows = a.rows.map(monitorRow).filter(Boolean);
    if (rows.length) result.table = { t:a.t, group:monitorName(a.group)?.slice(0,50) || "", rows };
  }
  if (valid(b?.t,864e5) && b.t > clear && connAmount(b) && Math.abs(b.amount) < 1e10)
    result.balance = { t:b.t, amount:b.amount, cur:b.cur };
  return result;
}
function monitorGet(site) {
  if (!site) return {};
  try { return monitorValid(JSON.parse(localStorage.getItem(monitorStore(site)))); } catch { return {}; }
}
function monitorSave(site, raw, remote=false) {
  if (!site || site.source !== "custom") return false;
  const prev=monitorGet(site), incoming=monitorValid(raw);
  const next={...prev};
  let accepted=false;
  for (const k of ["clear","table","balance"]) {
    const t = k==="clear" ? incoming.clear : incoming[k]?.t;
    const old = k==="clear" ? prev.clear : prev[k]?.t;
    if (!t || t < (old || 0) || (k!=="clear" && t <= (prev.clear || 0)) || (remote && t===old)) continue;
    next[k]=incoming[k];
    accepted=true;
  }
  if (!accepted) return false;
  const clean=monitorValid(next);
  if (JSON.stringify(prev) === JSON.stringify(clean)) return true;
  try { localStorage.setItem(monitorStore(site), JSON.stringify(clean)); } catch { return false; }
  if (!remote) { balEmit("monitor"); scheduleConnSync(); }
  return true;
}
function monitorMerge(files) {
  const sites=monitorSites();
  const known = new Map(sites.map(s=>[monitorId(s),s]));
  const six=sites.filter(s=>sixSite(s) && !s.readStatusUrl);
  for (const file of files) {
    if (file.six && six.length===1) monitorSave(six[0],{table:file.six},true);
    if (Array.isArray(file.monitors)) for (const entry of file.monitors) {
      const s=known.get(entry?.id);
      if (s) monitorSave(s,entry,true);
    }
  }
  const monitors=[];
  for (const [id,site] of known) {
    const values=monitorGet(site);
    if (Object.keys(values).length) monitors.push({id,...values});
  }
  return monitors.length ? monitors : undefined;
}
function bindSiteReader() {
  const legacy = () => monitorSites().filter(s=>sixSite(s) && !s.readStatusUrl);
  const prior = legacy();
  if (prior.length===1) {
    try { monitorSave(prior[0], {table:JSON.parse(localStorage.getItem("mcdonalds:six-status:"+userHandle()))},true); } catch {}
  }
  const receive = e => {
    if (typeof e.detail!=="string" || e.detail.length>500000) return;
    try {
      const raw=JSON.parse(e.detail);
      if (e.type==="mcd-six-status") {
        const list=legacy();
        if (list.length===1) monitorSave(list[0],{table:raw});
      } else if (monitorSave(monitorSites().find(s=>monitorId(s)===raw.id),{table:raw.table,balance:raw.balance})) e.preventDefault();
    } catch {}
  };
  const list = () => {
    const sites=monitorSites().map(s=>({
      id:monitorId(s),name:String(s.name || "未命名").slice(0,80),
      origin:balOrigin(s.url),status:monitorUrl(s.readStatusUrl),wallet:monitorUrl(s.readWalletUrl)
    })).filter(s=>s.status!==null && s.wallet!==null && /^https?:\/\/[^/?#@]+$/.test(s.origin));
    document.dispatchEvent(new CustomEvent("mcd-reader-sites",{detail:JSON.stringify(sites)}));
  };
  const bindings={"mcd-reader-query":list,"mcd-reader-delivery":receive,"mcd-six-status":receive};
  for (const [name,fn] of Object.entries(bindings)) document.addEventListener(name,fn);
  const timer=setInterval(()=>{
    if (!document.hidden && rootEl2 && !rootEl2.hidden && current==="conn" && rootEl2.querySelector("[data-monitor-time]")) balEmit("monitor");
  },30000);
  cleanups.push(()=>{
    for (const [name,fn] of Object.entries(bindings)) document.removeEventListener(name,fn);
    clearInterval(timer);
  });
}
function monitorIndex(table) {
  const map=new Map();
  if (!table || monitorStale(table)) return map;
  for (const row of table.rows) {
    const key=sixKey(row.name);
    map.set(key,map.has(key)?null:row);
  }
  return map;
}
function monitorStale(row) { return Date.now()-row.t>=900000; }
function monitorTime(t) {
  const d=new Date(t);
  return [d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,"0")).join(":");
}
function monitorMetric(row) {
  return row.rate+"%"+(row.seconds==null?"":" · "+Number(row.seconds.toFixed(2))+"s");
}
function monitorWallet(b) {
  return b ? `网页余额 ${fmtMoney(b.amount,b.cur)} · ${monitorTime(b.t)}${monitorStale(b)?" 已过期":""}` : "";
}
function monitorSummary(live) {
  if (live.source!=="custom") return "";
  const site=balSiteOf(live);
  if (!site) return "";
  const { table, balance }=monitorGet(site);
  const row=monitorIndex(table).get(sixKey(live.model||""));
  const label=!table ? "查看、导入或配置来源" : monitorStale(table) ? monitorTime(table.t)+" 的数据已过期" :
    [table.group, row?monitorMetric(row):"当前渠道未匹配",monitorTime(table.t)].filter(Boolean).join(" · ");
  return `<button type="button" class="pa-six-link" data-a="six-status" ${table||balance?"data-monitor-time":""}>
    <b>${sixSite(site)?"SixAI 状态":"模型状态"}</b><span>${esc(label)}${balance && balShown()?`<small>${esc(monitorWallet(balance))}</small>`:""}</span><span aria-hidden="true">›</span></button>`;
}
