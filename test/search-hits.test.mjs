import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadSearchHits() {
  const src = fs.readFileSync(path.join(process.cwd(), "src/core/search-hits.js"), "utf8");
  return vm.runInThisContext(`(() => {\n${src}\nreturn { findEntrySearchHits, buildSearchHitSummary };\n})()`);
}

const { findEntrySearchHits, buildSearchHitSummary } = loadSearchHits();

test("findEntrySearchHits returns empty result for blank query", () => {
  const r = findEntrySearchHits({ name: "NSFW优化", content: "allow nsfw", query: "   " });
  assert.equal(r.total, 0);
  assert.equal(r.ranges.length, 0);
  assert.equal(buildSearchHitSummary(r), "");
});

test("findEntrySearchHits finds case-insensitive name and content hits with line numbers", () => {
  const content = "第一行普通内容\n第二行包含 NSFW 规则\n第三行再来一次 nsfw 设定";
  const r = findEntrySearchHits({ name: "弥赛亚NSFW", content, query: "nsfw" });
  assert.equal(r.nameCount, 1);
  assert.equal(r.contentCount, 2);
  assert.equal(r.total, 3);
  assert.equal(r.ranges.length, 2);
  assert.equal(r.ranges[0].line, 2);
  assert.equal(r.ranges[0].match, "NSFW");
  assert.equal(r.ranges[1].line, 3);
  assert.equal(r.ranges[1].match, "nsfw");
  assert.equal(buildSearchHitSummary(r), "名称 1 处 · 正文 2 处");
});

test("findEntrySearchHits handles special regex characters and group/tag-only match summary", () => {
  const r = findEntrySearchHits({ name: "普通条目", content: "使用 {{setvar::foo}} 写入", query: "{{setvar::" });
  assert.equal(r.nameCount, 0);
  assert.equal(r.contentCount, 1);
  assert.equal(r.ranges[0].match, "{{setvar::");
  assert.equal(buildSearchHitSummary(r), "正文 1 处");

  const tagOnly = findEntrySearchHits({ name: "性爱流程", content: "无关键词正文", query: "NSFW" });
  assert.equal(tagOnly.total, 0);
  assert.equal(buildSearchHitSummary(tagOnly), "由分组名或标签匹配");
});

test("style.css avoids font-weight 500/600 that triggers PingFang SC fallback on iOS Safari custom fonts", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  const bad = css.match(/font-weight\s*:\s*(500|600)\b/g) || [];
  assert.equal(bad.length, 0, `Found disallowed font-weight 500/600 declarations: ${bad.slice(0, 6).join(", ")}`);
});
