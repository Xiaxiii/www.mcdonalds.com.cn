// SixAI 模型广场只提供一份分组快照。保留完整渠道标签，严禁按基础模型名猜测。
function sixSite(site) {
  return site?.source === "custom" && balOrigin(site.url) === "https://api.sixai.cc";
}
function sixKey(name) {
  return name.replace(/\s+/g, "").replaceAll("【", "[").replaceAll("】", "]");
}
// 浏览器扩展和粘贴导入共用解析器。只保留有四列、单位和调用时间的行。
function sixParse(text, now = Date.now(), structuredRows = null) {
  if (typeof text !== "string" || text.length > 500000) return null;
  const raw = text.replace(/[\u200b-\u200d\ufeff]/g, "").replace(/[^\S\r\n]+/g, " ").trim();
  const head = /模型运行状态\s*([^·•\s]{1,50})(?:\s+分组)?\s*[·•]\s*成功率近\s*60\s*分钟\s*[·•]\s*([01]?\d|2[0-3]):([0-5]\d)\s*更新/.exec(raw);
  const columns = /模型\s*平均耗时\s*成功率\s*(?:最后|最近)调用/.exec(raw);
  const start = columns ? columns.index + columns[0].length : 0;
  const rows = structuredRows || [];
  const lines = /([^%\r\n—]{1,240}?)\s+(?:(\d+(?:\.\d+)?)\s*(ms|s|秒)|—)\s+(\d+(?:\.\d+)?)\s*%\s+((?:\d{4}[-/])?\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?|刚刚|\d+\s*(?:分钟|小时)前|—)/g;
  if (!structuredRows) for (const match of raw.slice(start).matchAll(lines)) {
    const name = match[1].trim();
    if (!name || /[<>%]|https?:|sk-[a-zA-Z0-9]{10}/i.test(name) || Number(match[4]) > 100) continue;
    rows.push({ name, seconds: match[2]==null ? null : Number(match[2]) / (match[3] === "ms" ? 1000 : 1), rate: Number(match[4]), last: match[5] });
    if (rows.length >= 500) break;
  }
  if (!rows.length) return null;
  let t = now;
  if (head) {
    const clock = new Date(now);
    clock.setHours(+head[2], +head[3], 0, 0);
    if (clock.getTime() > now + 60000) clock.setDate(clock.getDate() - 1);
    t = clock.getTime();
  }
  return { t, group: head?.[1] || "", rows };
}
// END SIX PARSER

function sixRefreshable(site) {
  return sixSite(site) && (!site.readStatusUrl || /^https:\/\/api\.sixai\.cc\/pricing\/?$/.test(site.readStatusUrl));
}
function sixPublicTable(payload,wantGroup="default") {
  const d=payload?.data;
  if (!payload?.success || d?.group!==wantGroup || d.stale || !Number.isFinite(d.generated_at) ||
      !Array.isArray(d.card_models) || !Array.isArray(d.models)) return null;
  const t=d.generated_at*1000;
  if (t>Date.now()+60000 || monitorStale({t})) return null;
  const last=new Map(d.models.map(m=>[m?.model_name,m?.last_request_at]));
  const rows=[];
  for (const m of d.card_models) {
    if (m?.group!==wantGroup || m.stats_scope!=="rolling_60m") continue;
    const ts=last.get(m.model_name), date=new Date(ts*1000);
    const stamp=Number.isFinite(ts) && ts>0 && ts<=d.generated_at+60 ?
      [date.getMonth()+1,date.getDate()].map(v=>String(v).padStart(2,"0")).join("/")+" "+monitorTime(ts*1000) : "";
    const row=monitorRow({name:m.model_name,rate:m.success_rate,seconds:Number.isFinite(m.avg_latency_ms)?m.avg_latency_ms/1000:null,last:stamp});
    if (row) {
      row.rate=Number(row.rate.toFixed(1));
      rows.push(row);
    }
  }
  return rows.length ? {t,group:d.group,rows:rows.slice(0,500)} : null;
}
function publicUptimeTable(payload) {
  const data=payload?.data ?? payload;
  const rows=[];
  const groups=Array.isArray(data)?data:[data];
  for (const group of groups) {
    for (const m of Array.isArray(group?.monitors)?group.monitors:[group]) {
      const v=balNum(m?.uptime ?? m?.status), ms=balNum(m?.ping ?? m?.avg_ping);
      if (v==null) continue;
      const r=monitorRow({name:m?.name || m?.title,rate:Number((v<=1?v*100:v).toFixed(2)),seconds:ms==null?null:ms/1000});
      if (r) rows.push(r);
      if (rows.length>=500) break;
    }
    if (rows.length>=500) break;
  }
  return rows.length?{t:Date.now(),group:"Uptime",rows}:null;
}
async function sixRefresh(site,signal,group="default") {
  const origin=balOrigin(site.url);
  if (!origin) return "请先设置站点网址";
  const id=monitorId(site), cleared=monitorGet(site).clear;
  const paths=["/api/model-status?group="+encodeURIComponent(group)];
  if (!sixSite(site)) paths.push("/api/uptime/status");
  let table=null;
  for (const path of paths) {
    const via=await balViaST(origin+path,{site:true},'Authorization: ""',signal);
    if (signal.aborted) return "刷新超时，请重试";
    if (!via?.data) continue;
    table=path.includes("uptime")?publicUptimeTable(via.data):sixPublicTable(via.data,group);
    if (table) break;
    if (via.data?.data?.stale) return "暂无有效的新状态，已保留原记录";
  }
  if (!table) return sixSite(site)?"SixAI 暂无有效的新状态，已保留原记录":"本站未公开状态接口，可用钦天监读取网页或粘贴状态表";
  if (!monitorSites().some(s=>monitorId(s)===id) || monitorId(site)!==id || monitorGet(site).clear!==cleared) return "来源或记录已变更，请重新刷新";
  if (!monitorSave(site,{table})) return "未保存，数据较旧或存储空间不足";
  return "已获取 "+monitorTime(table.t)+" 的模型状态"+(table.group==="Uptime"?"":" · 近 60 分钟");
}
