const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../src/maintenance/balance.js"), "utf8");
const site = (id) => ({ id, url: "https://example.com/v1", source: "custom", secretId: id, manualBalance: { at: 0, cur: "$", amount: 10 } });
const sites = [site("a"), site("b")];
const api = new Function("settings", "siteMulti", "saveSettings", source + `
  return { balDeductManual, balSpent, balWindow, balRelay, setFetch: fn => balFetch = fn };
`)(() => ({ sites, activeSiteId: "a" }), () => false, () => {});
const first = { t: 1, cur: "$", used: 1, meter: "billing" };
const next = { ...first, t: 2, used: 1.2 };
api.balDeductManual(sites[1], first, next);
assert.deepEqual(sites.map(s => s.manualBalance.amount), [10, 9.8]);
for (const change of [{ meter: "token" }, { used: 0 }, { used: null }]) {
  const other = { ...next, ...change };
  assert.equal(api.balSpent(first, other), null);
  assert.equal(api.balWindow([first, other], 10, 3).pairs, 0);
}
api.balDeductManual(sites[1], { ...first, cur: "¥" }, { ...next, cur: "¥" });
assert.equal(sites[1].manualBalance.amount, 9.6);
assert.equal(api.balWindow([first, {...next,cur:"¥"}],10,3).pairs,1);
(async () => {
  api.setFetch(async url => url.endsWith("/subscription") ? { hard_limit_usd: 100 } : {});
  await assert.rejects(api.balRelay(sites[0].url, "mock"), /只查到额度上限/);
  api.setFetch(async url => ({ data: url.endsWith("/token")
    ? { total_available: 500000, total_used: 250000 }
    : { quota_per_unit: 500000, quota_display_type: "CNY", usd_exchange_rate: 7 } }));
  assert.deepEqual(await api.balRelay(sites[0].url, "mock"), { bal: 7, used: 3.5, cur: "¥", meter: "token" });
  console.log("✓ 同网址分账、跨币种、计数重置、用量缺失和人民币换算");
})();
