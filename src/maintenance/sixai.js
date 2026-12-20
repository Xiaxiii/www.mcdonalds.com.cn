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
  const raw = text.replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();
  const head = /模型运行状态\s*([^·•\s]{1,50})(?:\s+分组)?\s*[·•]\s*成功率近\s*60\s*分钟\s*[·•]\s*([01]?\d|2[0-3]):([0-5]\d)\s*更新/.exec(raw);
  const columns = /模型\s*平均耗时\s*成功率\s*(?:最后|最近)调用/.exec(raw);
  const start = columns ? columns.index + columns[0].length : 0;
  const rows = structuredRows || [];
  const lines = /([^%]{1,240}?)\s+(?:(\d+(?:\.\d+)?)\s*(ms|s|秒)|—)\s+(\d+(?:\.\d+)?)\s*%\s+((?:\d{4}[-/])?\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/g;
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
