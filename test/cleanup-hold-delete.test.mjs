import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadHelpers() {
  const domSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/dom.js"), "utf8");
  const dStart = domSrc.indexOf("var TRASH_KEY");
  const dEnd = domSrc.indexOf("function emitTrashChanged()");
  assert.ok(dStart >= 0 && dEnd > dStart, "Expected trash/hold helpers in src/ui/dom.js");

  const healthSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/health.js"), "utf8");
  const hStart = healthSrc.indexOf("function mdlFmtSize(");
  const hEnd = healthSrc.indexOf("function mdlFmtRel(");
  assert.ok(hStart >= 0 && hEnd > hStart, "Expected mdlFmtSize in src/ui/health.js");

  const cleanSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/cleanup.js"), "utf8");
  const cStart = cleanSrc.indexOf("function mdlAllocate(");
  const cEnd = cleanSrc.indexOf("function mountCleanup(");
  assert.ok(cStart >= 0 && cEnd > cStart, "Expected mdlAllocate helpers in src/ui/cleanup.js");

  const moreSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/cleanmore.js"), "utf8");
  const mStart = moreSrc.indexOf("function trashCategoryOf(");
  const mEnd = moreSrc.indexOf("function mountCleanTrash(");
  assert.ok(mStart >= 0 && mEnd > mStart, "Expected trashCategoryOf in src/ui/cleanmore.js");

  const snippet = `(() => {\n${domSrc.slice(dStart, dEnd)}\n${healthSrc.slice(hStart, hEnd)}\n${cleanSrc.slice(cStart, cEnd)}\n${moreSrc.slice(mStart, mEnd)}\nreturn { holdDeleteSpec, trashPruneList, mdlAllocate, mdlCleanReason, mdlCleanSummary, mdlFormatTotalParts, trashCategoryOf };\n})()`;
  return vm.runInThisContext(snippet);
}

const {
  holdDeleteSpec,
  trashPruneList,
  mdlAllocate,
  mdlCleanReason,
  mdlCleanSummary,
  mdlFormatTotalParts,
  trashCategoryOf
} = loadHelpers();

test("holdDeleteSpec separates soft recoverable hold from slower hard irreversible hold", () => {
  const soft = holdDeleteSpec("soft");
  assert.equal(soft.hard, false);
  assert.equal(soft.ms, 950);
  assert.match(soft.holdLabel, /按住/);
  assert.match(soft.tapHint, /长按/);

  const hard = holdDeleteSpec("hard");
  assert.equal(hard.hard, true);
  assert.equal(hard.ms, 1800);
  assert.ok(hard.ms > soft.ms);
  assert.match(hard.holdLabel, /不可恢复/);
  assert.match(hard.tapHint, /不可恢复/);
});

test("trashPruneList keeps items within TTL and expires older or invalid items", () => {
  const now = 1_750_000_000_000;
  const day = 86_400_000;
  const { kept, expired } = trashPruneList([
    { id: "fresh", kind: "preset", at: now - 2 * day },
    { id: "edge", kind: "entry", at: now - 7 * day + 1000 },
    { id: "stale", kind: "world", at: now - 7 * day - 1000 },
    null,
    { kind: "broken" }
  ], now, 7);
  assert.deepEqual(kept.map((x) => x.id), ["fresh", "edge"]);
  assert.deepEqual(expired.map((x) => x.id), ["stale"]);
});

test("mdlAllocate guarantees exact 40-bar & 100% sums with non-zero minimum of 1", () => {
  const bars = mdlAllocate([{ value: 94 }, { value: 6 }], 40);
  assert.equal(bars.reduce((a, b) => a + b, 0), 40);
  assert.deepEqual(bars, [38, 2]);

  const pcts = mdlAllocate([{ value: 94 }, { value: 6 }], 100);
  assert.equal(pcts.reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(pcts, [94, 6]);

  // Very tiny non-zero group must still get at least 1 bar and 1%
  const tinyBars = mdlAllocate([{ value: 100000 }, { value: 10 }], 40);
  assert.equal(tinyBars.reduce((a, b) => a + b, 0), 40);
  assert.deepEqual(tinyBars, [39, 1]);

  const tinyPcts = mdlAllocate([{ value: 100000 }, { value: 10 }], 100);
  assert.equal(tinyPcts.reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(tinyPcts, [99, 1]);

  // Zero group stays 0
  const zeroBars = mdlAllocate([{ value: 500 }, { value: 0 }], 40);
  assert.deepEqual(zeroBars, [40, 0]);
  assert.deepEqual(mdlAllocate([{ value: 0 }, { value: 0 }], 40), [0, 0]);
});

test("mdlCleanSummary and mdlFormatTotalParts format cleanable & calm states truthfully", () => {
  const calm = mdlCleanSummary({ cleanables: [], presetBytes: 10240, extBytes: 656 });
  assert.equal(calm.statusKind, "good");
  assert.equal(calm.statusText, "状态良好");
  assert.equal(calm.headline, "暂无可清理项");
  assert.equal(calm.sub, "预设与扩展数据共占用 10.6 KB");

  const dirty = mdlCleanSummary({
    cleanables: [{ size: 4096 }, { size: 2048 }],
    presetBytes: 20480,
    extBytes: 1024
  });
  assert.equal(dirty.statusKind, "warn");
  assert.equal(dirty.statusText, "可清理");
  assert.equal(dirty.headline, "发现 2 项可清理内容，预计释放 6.0 KB");

  const afterClean = mdlCleanSummary({
    cleanables: [],
    presetBytes: 14336,
    extBytes: 1024,
    justCleaned: { count: 2, bytes: 6144 }
  });
  assert.equal(afterClean.sub, "已清理 2 项，释放 6.0 KB");

  assert.deepEqual(mdlFormatTotalParts(10900), { num: "10.6", unit: "KB" });
  assert.deepEqual(mdlFormatTotalParts(2 * 1024 * 1024), { num: "2.0", unit: "MB" });
  assert.equal(mdlCleanReason({ tags: [{ k: "same", ref: "默认" }] }), "与「默认」完全相同");
});

test("trashCategoryOf maps all supported item kinds into clean top-level trash groups", () => {
  assert.equal(trashCategoryOf("preset").key, "preset");
  assert.equal(trashCategoryOf("entry").key, "entry");
  assert.equal(trashCategoryOf("world").key, "world");
  assert.equal(trashCategoryOf("wb").key, "world");
  assert.equal(trashCategoryOf("wb_entry").key, "world");
  assert.equal(trashCategoryOf("regex").key, "regex");
  assert.equal(trashCategoryOf("ext").key, "ext");
  assert.equal(trashCategoryOf("scheme").key, "scheme");
  assert.equal(trashCategoryOf("site").key, "api");
  assert.equal(trashCategoryOf("aux").key, "api");
  assert.equal(trashCategoryOf("unknown").key, "other");
});
