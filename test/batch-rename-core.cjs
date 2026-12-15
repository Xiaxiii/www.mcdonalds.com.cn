const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../src/ui/batch-rename.js"), "utf8");
const { batchRule, batchSuggestions } = new Function(source + "\n return { batchRule, batchSuggestions };")();
const suggest = names => batchSuggestions(names.map(name => ({ name })));
for (const sep of [..."-－—：:_·/| 】]"]) {
  const prefix = "文风" + sep;
  assert.equal(suggest([prefix+"甲",prefix+"乙",prefix+"丙","其它","其它2"])[0][2],prefix);
}
assert.deepEqual(suggest(["文风-甲","文风-乙","其它","无前缀"]),[]);
assert.deepEqual(suggest(["甲","乙@X","丙@"]),[]);
assert.equal(suggest(["文风-甲@X","文风-乙@Y"]).length, 2);
assert.deepEqual(batchSuggestions([{name:"系统-甲",system:true},{name:"系统-乙"}]), []);
const strip = batchRule("strip",{ number:true, shell:true, trim:true });
for (const no of ["01.","1、","[1]","(1)","（1）"]) assert.equal(strip(" " + no + " 标题 "), "标题");
for (const name of ["【标题】","[标题]","「标题」","===标题===","✦标题✦"]) assert.equal(strip(name),"标题");
assert.equal(batchRule("strip",{sep:"：",cut:"@",trim:true})("文风： 短篇 @甲@乙"),"短篇");
assert.equal(batchRule("strip",{head:"A",tail:"B",sep:"-",cut:"@"})("A甲-乙@丙B"),"甲-乙@丙");
assert.equal(batchRule("replace",{find:"a.b",replace:"$&$1"})("A.B axb"),"$&$1 axb");
assert.equal(batchRule("replace",{find:"(a)",replace:"$1!",sensitive:true,regex:true})("Aa"),"Aa!");
assert.throws(() => batchRule("replace",{find:"[",regex:true}),SyntaxError);
for (const seq of ["01.","1.","01-","1-"]) {
  const t = batchRule("add",{seq,start:3,pre:"前",post:"后"});
  assert.equal(t("名",2),seq.replace("1","5") + "前名后");
}
console.log("批量改名快捷识别阈值、分隔符、序号、外层符号与替换规则通过");
