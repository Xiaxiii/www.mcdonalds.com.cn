// 与浏览器助手共用。自定义列允许乱序，未提供的耗时、价格、末次时间保持为空。
function monitorName(value) {
  if (typeof value !== "string") return "";
  const name = value.replace(/\s+/g, " ").trim();
  if (!name || name.length > 240 || /[\x00-\x1f]|sk-[a-z0-9_-]{20,}/i.test(name)) return "";
  return name;
}
function monitorMoney(value, unit = "") {
  const text = String(value || "").trim().replace(/\s+/g," ");
  const m = /^([¥￥$]|USD|CNY|RMB)?\s*(-?(?:\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.\d{1,8})?)\s*(元|美元|USD|CNY|RMB)?$/i.exec(text);
  if (!m) return null;
  const cur = x => /^(?:\$|USD|美元)$/i.test(x) ? "$" : "¥";
  if (m[1] && m[3] && cur(m[1]) !== cur(m[3])) return null;
  const symbol = m[1] || m[3] ? cur(m[1] || m[3]) : unit || "$";
  const amount = Number(m[2].replace(/[,，]/g,""));
  return ["¥","$"].includes(symbol) && Number.isFinite(amount) && Math.abs(amount) < 1e10 ? { amount, cur:symbol } : null;
}
function monitorRow(input) {
  const name = monitorName(input?.name);
  if (!name || !Number.isFinite(input.rate) || input.rate < 0 || input.rate > 100) return null;
  const seconds = Number.isFinite(input.seconds) && input.seconds >= 0 && input.seconds <= 86400 ? input.seconds : null;
  const last = typeof input.last === "string" ? input.last.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  const price = typeof input.price === "string" ? input.price.replace(/\s+/g, " ").trim().slice(0, 45) : "";
  return {name, rate:input.rate, seconds, last, price};
}
function monitorRatio(text) {
  if (typeof text!=="string") return null;
  const unit="(?:美元|美金|刀|USD|人民币|元|CNY|RMB)";
  const item="(?:[¥￥$]\\s*\\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?\\s*"+unit+")";
  const re=new RegExp("(?:^|[^0-9.])("+item+"[ \\t]*[=＝][ \\t]*"+item+")(?![0-9.])","gi");
  const parse=x=>({yuan:/[¥￥元]|人民币|CNY|RMB/i.test(x.replace("美元","刀")),n:Number(x.match(/\d+(?:\.\d+)?/)[0])});
  let found=null;
  for (const m of text.matchAll(re)) {
    const [a,b]=m[1].split(/[=＝]/).map(parse);
    if (a.yuan===b.yuan || !a.n || !b.n) continue;
    const price=a.yuan?a.n/b.n:b.n/a.n;
    if (!Number.isFinite(price) || price<=0 || (found && found.price!==price)) return null;
    found={text:m[1].slice(0,80),price};
  }
  return found;
}
function monitorColumns(header) {
  const cells = header.map(x => x.toLowerCase().replace(/近?\s*\d+\s*(?:小时|分钟|min|h|m)/g,"").replace(/[\s()（）:：%]/g,""));
  const index = r => cells.findIndex(c => r.test(c));
  return [index(/^(模型名?称?|模型id|模型\/渠道|渠道名?称?|model(name|id)?|name)$/), index(/^(成功率|可用率|请求成功率|success(rate)?|uptime|availability)$/),
    index(/^(平均)?(响应耗时|首字延迟|耗时|响应时间|延迟|时延|用时|latency|(avg|average)(time|latency|responsetime)|responsetime)(ms|s|秒|毫秒)?$/),
    index(/^(最后调用|最近调用时间|最后调用时间|上次调用|最后请求|最近调用|last(call|used|request))$/),index(/^(计费|倍率\/价格|pricing|价格|单价|调用价格|按次价格|price|cost)$/)];
}
function monitorTable(lines, mapping = null, now = Date.now()) {
  if (!Array.isArray(lines) || !lines.length) return null;
  const header = mapping ? -1 : lines.slice(0,8).findIndex(line => {
    const [name,rate] = monitorColumns(line);
    return name >= 0 && rate >= 0;
  });
  if (!mapping && header < 0) return null;
  const [n,r,s,l,p] = mapping || monitorColumns(lines[header]);
  if (!(n >= 0 && r >= 0) || n === r) return null;
  const rows = [];
  for (const cells of lines.slice(header+1,header+502)) {
    const rate = /^(\d{1,3}(?:\.\d+)?)\s*[%％]$/.exec(cells[r]?.trim());
    if (!rate) continue;
    const duration = /^(\d+(?:\.\d+)?)\s*(ms|s|秒|毫秒)?$/i.exec(cells[s]?.trim());
    const unit = duration?.[2] || lines[Math.max(0,header)]?.[s]?.match(/(ms|毫秒|秒|s)\s*[)）]?$/i)?.[1];
    const seconds = duration && unit ? Number(duration[1]) / (/ms|毫秒/i.test(unit) ? 1000 : 1) : null;
    const row = monitorRow({ name:cells[n],rate:Number(rate[1]),seconds,last:cells[l]?.trim(),price:cells[p]?.trim() });
    if (row) rows.push(row);
    if (rows.length === 500) break;
  }
  return rows.length ? { t:now, group:"", rows } : null;
}
function monitorPaste(text) {
  if (!text || text.length > 500000) return null;
  const lines = text.trim().split(/\r?\n/).map(x=>x.trim().split(/\t|\s{2,}/));
  if (/模型运行状态/.test(text)) {
    const report = sixParse(text);
    if (report?.group) return report;
  }
  return monitorTable(lines) || sixParse(text);
}
