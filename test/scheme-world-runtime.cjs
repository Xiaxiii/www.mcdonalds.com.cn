const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const code = ["host.js","maintenance/charbooks.js","core/scheme-world.js","ui/scheme-layers.js"]
  .map(file => fs.readFileSync(path.join(__dirname,"../src",file),"utf8")).join("\n");
async function run() {
  const names = ["甲","乙","丙","丁","戊","己","庚"];
  const store = new Map(names.map(name => [name,{entries:{a:{uid:1,content:"正文",disable:false}}}]));
  const reads = [], writes = [], refreshed = [];
  let active = 0, peak = 0, fail = false;
  const wi = {
    world_names:names,
    async loadWorldInfo(name) {
      reads.push(name);
      peak = Math.max(peak,++active);
      const data = store.get(name);
      await new Promise(r => setTimeout(r,5));
      active--;
      if (fail) throw new Error("网络中断");
      return data;
    },
    async saveWorldInfo(name,data,immediate) {
      assert.equal(immediate,true);
      writes.push(name);
      store.set(name,data);
    },
    async deleteWorldInfo(name) { store.delete(name); }
  };
  const schemes = [{world:{entries:{甲:{"1":false}}}},{world:{entries:{甲:{"1":true}},global:["甲"]}},{}];
  const api = new Function("wi","schemes","refreshed",code + `
    mods.wi = wi;
    const chatKeyNow = () => wi.chat;
    const pages = { books:{refreshBook(name){refreshed.push(name);}} };
    const settings = () => ({schemes}), saveSettings = () => {};
    const globalThis = {SillyTavern:{getContext:() => ({})}};
    return {schemeWorldSnapshot, schemeWorldEntryCache, invalidateSchemeWorldEntries, restoreSchemeLayers,
      writeWorldEntries, updateWorldEntry, deleteWorldEntries, renameWorldbook};
  `)(wi,schemes,refreshed);
  const {schemeWorldSnapshot:load,schemeWorldEntryCache:cache} = api;
  await Promise.all([...names,...names,...names].map(name => load(name)));
  assert.equal(peak,3);
  assert.deepEqual(reads,names);
  assert.deepEqual(Object.keys(cache.get("甲")).sort(),["at","error","items","states"]);
  assert.ok(!JSON.stringify([...cache]).includes("正文"));
  const pending = load("甲",true);
  api.invalidateSchemeWorldEntries("甲");
  store.set("甲",{entries:{}});
  const snap = await pending;
  assert.deepEqual(snap.items,[]);
  assert.equal(snap.error,"");
  assert.equal(cache.get("甲"),snap);
  fail = true;
  assert.match((await load("甲",true)).error,/网络中断/);
  fail = false;
  await load("甲",true);
  await api.writeWorldEntries("甲",[{comment:"新建",content:"正文"}]);
  assert.ok(!cache.has("甲") && cache.has("乙"));
  await load("甲");
  await api.updateWorldEntry("甲",0,{disable:true});
  assert.ok(!cache.has("甲"));
  await load("甲");
  await api.deleteWorldEntries("甲",[0]);
  assert.ok(!cache.has("甲"));
  await api.renameWorldbook("甲","新书");
  assert.deepEqual(schemes.map(s => s.world?.entries),[{"新书":{1:false}},{"新书":{1:true}},undefined]);
  assert.deepEqual(schemes[1].world.global,["新书"]);
  reads.length = writes.length = 0;
  const skipped = new Set();
  const sc = {world:{entries:{不存在:{},乙:{1:true},丙:{1:false,2:true},丁:{1:false}}}};
  await api.restoreSchemeLayers(sc,skipped,{});
  assert.equal(skipped.size,2);
  assert.deepEqual(reads,["乙","丙","丁"]);
  assert.deepEqual(writes,["丙","丁"]);
  assert.deepEqual(refreshed,writes);
  assert.equal(cache.get("丙").states["1"],false);
  assert.equal(store.get("丙").entries.a.content,"正文");
  assert.equal(store.get("丙").entries.a.disable,true);
  const stale = api.restoreSchemeLayers({world:{entries:{乙:{1:false}}}},new Set(),{});
  wi.chat = "新聊天";
  await stale;
  assert.equal(store.get("乙").entries.a.disable,false);
  console.log("✓ 世界书三路并发、同名去重、失效竞态、改名迁移、缺失跳过与逐书最小写入");
}
run().catch(e => { console.error(e); process.exitCode = 1; });
