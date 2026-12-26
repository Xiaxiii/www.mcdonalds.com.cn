// 世界书条目以 uid 对照。宿主的 entries 键可能与 uid 不同，写回时保留原键。
function worldEntryStatesFromData(data) {
  const items = Object.entries(data.entries).filter(([,e]) => e && typeof e === "object")
    .sort(([a,x], [b,y]) => (x.displayIndex ?? x.order ?? 0) - (y.displayIndex ?? y.order ?? 0)
      || Number(x.uid ?? a) - Number(y.uid ?? b))
    .map(([key,e]) => {
      const uid = String(e.uid ?? key);
      const name = String(e.comment || "").trim() || (Array.isArray(e.key) && e.key.join("、").trim()) || "条目 " + uid;
      return { uid, name, on: !e.disable, constant: !!e.constant };
    });
  return { states: Object.fromEntries(items.map(x => [x.uid, x.on])), items };
}
function planWorldEntryDiff(savedEntries, liveEntriesMap) {
  let changed = 0, missingBooks = 0, pending = 0;
  for (const [name, states] of Object.entries(savedEntries || {})) {
    const live = liveEntriesMap.get(name);
    if (!liveEntriesMap.has(name) || live?.error) { pending++; continue; }
    if (!live) { missingBooks++; continue; }
    for (const [uid,on] of Object.entries(states)) {
      if (live.states[uid] !== on) changed++;
    }
  }
  return { changed, missingBooks, pending };
}
function planWorldEntryChanges(data, savedStates) {
  const index = new Map();
  for (const [key,e] of Object.entries(data.entries)) {
    if (!e || typeof e !== "object") continue;
    const uid = String(e.uid ?? key);
    index.set(uid, index.has(uid) ? null : key);
  }
  const changes = [];
  let missing = 0;
  for (const [uid,on] of Object.entries(savedStates)) {
    const key = index.get(uid);
    if (key == null || typeof on !== "boolean") { missing++; continue; }
    if (!data.entries[key].disable !== on) changes.push({ key, uid, on });
  }
  return { changes, missing };
}
function schemeWorldEntriesSummary(entries) {
  const books = Object.values(entries || {});
  if (!books.length) return "";
  let on = 0, total = 0;
  for (const states of books) for (const enabled of Object.values(states)) {
    total++;
    if (enabled) on++;
  }
  return `条目 ${books.length} 本（${on}/${total} 开）`;
}
function renameSchemeWorldEntries(entries, oldName, newName) {
  if (!entries || !Object.hasOwn(entries, oldName) || oldName === newName) return false;
  Object.defineProperty(entries, newName, { value: entries[oldName], enumerable: true, writable: true, configurable: true });
  delete entries[oldName];
  return true;
}
