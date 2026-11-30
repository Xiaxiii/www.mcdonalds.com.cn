// 搜索词在单条条目（名称 + 正文）里的命中定位：纯计算，便于弹窗里像列表一样给出清晰提示与跳转
function findEntrySearchHits({ name = "", content = "", query = "", maxHits = 200 } = {}) {
  const rawQ = String(query || "").trim();
  if (!rawQ) return { query: "", nameCount: 0, contentCount: 0, total: 0, ranges: [] };
  const q = rawQ.toLowerCase();
  const qLen = q.length;
  const countIn = (src) => {
    const low = String(src || "").toLowerCase();
    let n = 0;
    let pos = 0;
    while (pos <= low.length - qLen) {
      const idx = low.indexOf(q, pos);
      if (idx < 0) break;
      n++;
      pos = idx + qLen;
    }
    return n;
  };
  const nameCount = countIn(name);
  const text = String(content || "");
  const lowText = text.toLowerCase();
  const ranges = [];
  let contentCount = 0;
  let pos = 0;
  let line = 1;
  let lastLineScan = 0;
  while (pos <= lowText.length - qLen) {
    const idx = lowText.indexOf(q, pos);
    if (idx < 0) break;
    contentCount++;
    if (ranges.length < maxHits) {
      for (let i = lastLineScan; i < idx; i++) {
        if (text.charCodeAt(i) === 10) line++;
      }
      lastLineScan = idx;
      const beforeStart = Math.max(0, idx - 18);
      const afterEnd = Math.min(text.length, idx + qLen + 26);
      const before = (beforeStart > 0 ? "…" : "") + text.slice(beforeStart, idx).replace(/\s+/g, " ");
      const match = text.slice(idx, idx + qLen);
      const after = text.slice(idx + qLen, afterEnd).replace(/\s+/g, " ") + (afterEnd < text.length ? "…" : "");
      ranges.push({ start: idx, end: idx + qLen, line, before, match, after });
    }
    pos = idx + qLen;
  }
  return {
    query: rawQ,
    nameCount,
    contentCount,
    total: nameCount + contentCount,
    ranges
  };
}

function buildSearchHitSummary(hits) {
  if (!hits || !hits.query) return "";
  const parts = [];
  if (hits.nameCount > 0) parts.push(`名称 ${hits.nameCount} 处`);
  if (hits.contentCount > 0) parts.push(`正文 ${hits.contentCount} 处`);
  if (!parts.length) return "由分组名或标签匹配";
  return parts.join(" · ");
}
