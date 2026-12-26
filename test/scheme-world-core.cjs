const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const code = ["regex.js","scheme-world.js"].map(f => fs.readFileSync(path.join(__dirname,"../src/core",f),"utf8")).join("\n");
const { regexScopeGroups, worldEntryStatesFromData, planWorldEntryDiff, planWorldEntryChanges, schemeWorldEntriesSummary, renameSchemeWorldEntries } =
  new Function(code + "\nreturn { regexScopeGroups, worldEntryStatesFromData, planWorldEntryDiff, planWorldEntryChanges, schemeWorldEntriesSummary, renameSchemeWorldEntries };")();
const rules = ["a","b","c","d","e","f","g"].map(id => ({ id }));
const scope = {
  groups: [{id:" "},null,{id:"__pending_assignment"},{id:"__ungrouped"},{id:"z",order:5},
    {id:"a",name:"第一组",collapsed:true,order:1},{id:"a",name:"重复"}],
  scripts: {a:{groupId:"a",order:3}, b:{groupId:"a",order:1}, c:{groupId:"z"},
    d:{groupId:"__pending_assignment"}, e:{groupId:"__ungrouped"}, f:{groupId:"missing"}},
  ungrouped:{name:" UngrouPed "}
};
for (const key of ["global","scoped:lin.png","preset:openai:甲"]) {
  for (const toolkit of ["baibaiToolkit","baiBaiToolkit"]) {
    const settings = { [toolkit]: { regexListGroups:{scopes:{[key]:scope}} } };
    const groups = regexScopeGroups(rules,key,settings);
    assert.deepEqual(groups.map(g => g.idx),[[1,0],[2],[3,4,5,6]]);
    assert.equal(groups[0].name,"第一组");
    assert.equal(groups[0].collapsed,true);
    assert.equal(groups[2].name,"未分组");
    assert.equal(regexScopeGroups(rules.slice(3),key,settings),null);
    assert.equal(regexScopeGroups(rules,"scoped:other",settings),null);
    assert.equal(regexScopeGroups(rules,key,settings,{...scope,version:1,groups:[{id:"z",name:"随预设"}]})[0].name,"随预设");
  }
}
console.log("✓ 正则三作用域、大小写、便携优先、排序、重复与保留编号、未分组回退");
const data = { entries:Object.fromEntries(Array.from({length:300},(_,uid) => ["k"+uid,{
  uid, order:Math.floor(uid/2), displayIndex:uid === 299 ? -1 : undefined,
  comment:uid === 299 ? " 置顶 " : "", key:uid === 0 ? ["甲","乙"] : [], constant:uid === 299,
  content:"不能保留正文", disable:uid % 3 === 0
}])) };
const snap = worldEntryStatesFromData(data);
assert.equal(snap.items.length,300);
assert.deepEqual(snap.items.slice(0,3),[
  {uid:"299",name:"置顶",on:true,constant:true},{uid:"0",name:"甲、乙",on:false,constant:false},
  {uid:"1",name:"条目 1",on:true,constant:false}
]);
assert.ok(!JSON.stringify(snap).includes("正文"));
assert.equal(schemeWorldEntriesSummary({甲:snap.states}),"条目 1 本（200/300 开）");
const saved = {...snap.states, 0:true, 299:false, 301:false};
assert.deepEqual(planWorldEntryDiff({甲:saved,乙:{},丙:{},丁:{}},new Map([["甲",snap],["乙",null],["丁",{error:"未读到"}]])),
  {changed:3,missingBooks:1,pending:2});
assert.deepEqual(planWorldEntryChanges(data,snap.states),{changes:[],missing:0});
assert.deepEqual(planWorldEntryChanges(data,saved),{changes:[{key:"k0",uid:"0",on:true},{key:"k299",uid:"299",on:false}],missing:1});
assert.equal(data.entries.k0.disable,true);
const entries = {甲:saved,乙:snap.states};
assert.ok(renameSchemeWorldEntries(entries,"甲","__proto__"));
assert.equal(entries.__proto__,saved);
assert.equal(entries.乙,snap.states);
assert.equal(entries.甲,undefined);
assert.equal(renameSchemeWorldEntries(undefined,"甲","乙"),false);
console.log("✓ 300 条世界书轻快照、未读与失败、最小写回、改名及特殊书名");
