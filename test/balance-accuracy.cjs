const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../src/maintenance/balance.js"), "utf8");
const site = (id) => ({ id, url: "https://example.com/v1", source: "custom", secretId: id, manualBalance: { at: 0, cur: "$", amount: 10 } });
const sites = [site("a"), site("b")];
const api = new Function("settings", "siteMulti", "saveSettings", source + `
  return { balViaST, balQuotaUnit, balanceValue, balToReal, cacheBillingMeta, balSetManual, balDeductManual, balSpent, balWindow, balRelay, setFetch: fn => balFetch = fn };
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
assert.equal(api.balWindow([first, {...next,cur:"¥"}],10,3).pairs,0);
const values=new Map();
global.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
global.userHandle=()=>"test";
const s=sites[1];
api.cacheBillingMeta(s,{quota_display_type:"CNY",usd_exchange_rate:7.3,price:7.3});
assert.equal(api.balToReal(s,10,"$"),10);
s.rmbRate=1.5;
assert.equal(api.balToReal(s,10,"$"),15);
assert.equal(api.balToReal(s,73,"¥"),15);
const unit=api.balQuotaUnit({quota_per_unit:500000,quota_display_type:"CNY",usd_exchange_rate:7.3});
const account={t:3,bal:unit.convert(5000000),cur:unit.cur,acct:true};
assert.equal(account.bal,73);
assert.equal(api.balanceValue(s,account).value,15);
const web={...s,manualBalance:{source:"web",amount:api.balToReal(s,73,"¥"),at:4,cur:"¥"}};
assert.deepEqual(api.balanceValue(web,account),{value:15,source:"web"});
assert.deepEqual(api.balanceValue(web,{...account,t:5}),{value:15,source:"acct"});
assert.equal(api.balToReal({...s,rmbMode:"raw"},73,"¥"),109.5);
const mixed=api.balWindow([first,{...next,used:11},{...first,cur:"¥",t:3},{...next,cur:"¥",used:74,t:4}],10,4,s);
assert.equal(mixed.pairs,2);assert.equal(mixed.sum,30);
api.balDeductManual(s,first,next);
assert.equal(s.manualBalance.amount,9.3);
global.scheduleConnSync=()=>{};
api.balSetManual(s,"¥300");api.balSetManual(s,"280");
assert.equal(s.manualBalance.cur,"¥");
(async () => {
  global.mods={openai:{oai_settings:{custom_include_headers:"X-Test: local"}}};
  global.liveConnection=()=>sites[0];
  global.sameModelEndpoint=(a,b)=>a.url===b.url;
  global.ctx=()=>({});
  global.stUrl=x=>x;
  let body;
  global.fetch=async (url,opts)=>{body=JSON.parse(opts.body);return new Response(JSON.stringify({success:true}))};
  await api.balViaST("https://other.example/api/status",{site:true,secretId:"other",url:"https://other.example"});
  assert.equal(body.custom_include_headers,"");
  await api.balViaST("https://example.com/api/status",{...sites[0],site:true});
  assert.equal(body.custom_include_headers,"X-Test: local");
  await api.balViaST("https://example.com/api/status",{site:true},'Authorization: ""');
  assert.equal(body.custom_include_headers,'Authorization: ""');
  api.setFetch(async url => url.endsWith("/subscription") ? { hard_limit_usd: 100 } : {});
  await assert.rejects(api.balRelay(sites[0].url, "mock"), /只查到额度上限/);
  api.setFetch(async url => ({ data: url.endsWith("/token")
    ? { total_available: 500000, total_used: 250000 }
    : { quota_per_unit: 500000, quota_display_type: "CNY", usd_exchange_rate: 7 } }));
  assert.deepEqual(await api.balRelay(sites[0].url, "mock"), { bal: 7, used: 3.5, cur: "¥", meter: "token" });
  console.log("✓ 同网址分账、跨币种、计数重置、用量缺失和人民币换算");
})();
