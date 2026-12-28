import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadHealthHelpers() {
  const src = fs.readFileSync(path.join(process.cwd(), "src/ui/health.js"), "utf8");
  const start = src.indexOf("function mdlFmtMs(");
  const end = src.indexOf("async function collectHealth(");
  assert.ok(start >= 0 && end > start, "Expected pure mdl* helpers in src/ui/health.js");

  const diagSrc = fs.readFileSync(path.join(process.cwd(), "src/maintenance/diagnostics.js"), "utf8");
  const dStart = diagSrc.indexOf("var REQ_CATS =");
  const dEnd = diagSrc.indexOf("function loadWindow(");
  assert.ok(dStart >= 0 && dEnd > dStart, "Expected splitStartupRequests in src/maintenance/diagnostics.js");

  const snippet = `(() => {\n${diagSrc.slice(dStart, dEnd)}\n${src.slice(start, end)}\nreturn { mdlFmtMs, mdlFmtAxisSec, mdlFmtSize, mdlFmtRel, mdlFmtUptime, mdlJankLevel, mdlBuildBuckets, mdlPickDefaultBucket, mdlHealthVerdict, mdlBuildStartupWaterfall, mdlBucketDetail, splitStartupRequests };\n})()`;
  return vm.runInThisContext(snippet);
}

const {
  mdlFmtMs,
  mdlFmtAxisSec,
  mdlFmtSize,
  mdlFmtRel,
  mdlFmtUptime,
  mdlJankLevel,
  mdlBuildBuckets,
  mdlPickDefaultBucket,
  mdlHealthVerdict,
  mdlBuildStartupWaterfall,
  mdlBucketDetail,
  splitStartupRequests
} = loadHealthHelpers();

test("number & size formatters follow section 2.5 rules", () => {
  assert.equal(mdlFmtMs(81), "81 ms");
  assert.equal(mdlFmtMs(7.9), "7.9 ms");
  assert.equal(mdlFmtMs(1400), "1.4 秒");
  assert.equal(mdlFmtAxisSec(0), "0 s");
  assert.equal(mdlFmtAxisSec(1500), "1.5 s");
  assert.equal(mdlFmtAxisSec(2000), "2 s");
  assert.equal(mdlFmtSize(656), "0.6 KB");
  assert.equal(mdlFmtSize(1024 * 1024), "1.0 MB");
  assert.equal(mdlFmtRel(12000), "刚才");
  assert.equal(mdlFmtRel(8 * 60000), "8 分钟前");
  assert.equal(mdlFmtRel(8 * 60000, true), "约 8 分钟前");
  assert.equal(mdlFmtUptime(45000), "不足 1 分钟");
  assert.equal(mdlFmtUptime(18 * 60000), "18 分钟");
});

test("mdlBuildBuckets builds exactly 40 buckets with beforeOpen, heat levels, and work lane", () => {
  const now = 20 * 60000;
  const start = now - 30 * 60000;
  const openedAt = 0; // opened 20 min ago -> first ~13 buckets are beforeOpen
  const events = [
    { at: 10 * 60000, ms: 85, byMdl: false, owners: ["酒馆本身"], own: [] },
    { at: 15 * 60000, ms: 160, byMdl: false, owners: ["扩展A"], own: [] },
    { at: 19.5 * 60000, ms: 240, byMdl: true, owners: ["麦当劳"], own: ["刷新"] }
  ];
  const work = [{ start: 19.4 * 60000, end: 19.6 * 60000, ms: 4, label: "显示页面：体检" }];
  const buckets = mdlBuildBuckets(events, work, start, now, openedAt);

  assert.equal(buckets.length, 40);
  assert.equal(buckets[0].beforeOpen, true);
  assert.equal(buckets[0].level, 0);
  assert.equal(buckets[39].beforeOpen, false);
  assert.equal(buckets[39].level, 3);
  assert.equal(buckets[39].byMdl, true);
  assert.equal(buckets[39].mdlWorked, true);
  assert.equal(mdlPickDefaultBucket(buckets), 39);
  assert.equal(mdlJankLevel(0), 0);
  assert.equal(mdlJankLevel(99), 1);
  assert.equal(mdlJankLevel(100), 2);
  assert.equal(mdlJankLevel(200), 3);

  const dBefore = mdlBucketDetail(buckets[0], now, "麦当劳");
  assert.equal(dBefore.main, "该时段酒馆尚未启动");
  const dPeak = mdlBucketDetail(buckets[39], now, "麦当劳");
  assert.match(dPeak.main, /卡顿 1 次，最长 240 ms/);
  assert.equal(dPeak.sub, "麦当劳参与此次处理");

  // 同一时间段里，另一条短卡顿不能改变最长一次的归因。两种采集顺序都要覆盖。
  const mixed = [events[2], { at: events[2].at + 1, ms: 310, byMdl: false }];
  for (const list of [mixed, [...mixed].reverse()]) {
    const peak = mdlBuildBuckets(list, [], start, now, openedAt)[39];
    assert.equal(peak.maxMs, 310);
    assert.equal(peak.byMdl, false);
    assert.equal(peak.mdlWorked, true);
  }

  // 5000 events + 5000 work entries must stay fast (O(N+M+40))
  const manyEv = Array.from({ length: 5000 }, (_, i) => ({ at: start + i * 360, ms: 60 + (i % 180), byMdl: false }));
  const manyWk = Array.from({ length: 5000 }, (_, i) => ({ start: start + i * 360, end: start + i * 360 + 2, ms: 2 }));
  const t0 = performance.now();
  const stress = mdlBuildBuckets(manyEv, manyWk, start, now, 0);
  const dt = performance.now() - t0;
  assert.equal(stress.length, 40);
  assert.ok(dt < 30, `Expected single-pass bucketing of 10k items < 30ms, got ${dt.toFixed(2)}ms`);
});

test("mdlHealthVerdict judges page status solely by 麦当劳 and applies row thresholds", () => {
  const calmOtherJank = mdlHealthVerdict({
    name: "麦当劳",
    mode: "loaf",
    jankCount: 12,
    mdlBlameCount: 0,
    ownMaxMs: 4.2,
    startupMs: 1400,
    startupBytes: 320 * 1024
  });
  assert.equal(calmOtherJank.statusKind, "good");
  assert.equal(calmOtherJank.statusText, "运行正常");
  assert.equal(calmOtherJank.headline, "检测到 12 次卡顿，非麦当劳引起");
  assert.equal(calmOtherJank.startupStatus.text, "正常");
  assert.equal(calmOtherJank.dataStatus.text, "正常");
  assert.equal(calmOtherJank.ownStatus.text, "正常");

  const ownProblem = mdlHealthVerdict({
    name: "麦当劳",
    mode: "loaf",
    jankCount: 2,
    mdlBlameCount: 1,
    ownMaxMs: 22,
    startupMs: 4500,
    startupBytes: 600 * 1024
  });
  assert.equal(ownProblem.statusKind, "warn");
  assert.equal(ownProblem.statusText, "发现问题");
  assert.equal(ownProblem.startupStatus.text, "偏慢");
  assert.equal(ownProblem.dataStatus.text, "偏大");
  assert.equal(ownProblem.ownStatus.text, "偏慢");
});

test("splitStartupRequests isolates post-startup late requests from startup waterfall", () => {
  const origin = "http://localhost:3000";
  const entries = [
    { name: `${origin}/api/settings/get`, startTime: 200, responseEnd: 650, duration: 450, transferSize: 40000, decodedBodySize: 120000 },
    { name: `${origin}/api/characters/all`, startTime: 660, responseEnd: 1180, duration: 520, transferSize: 20000, decodedBodySize: 80000 },
    { name: `${origin}/api/extensions/discover`, startTime: 300000, responseEnd: 300050, duration: 50, transferSize: 4000, decodedBodySize: 12000 },
    { name: `${origin}/api/extensions/discover`, startTime: 305000, responseEnd: 305040, duration: 40, transferSize: 4000, decodedBodySize: 12000 }
  ];
  const { reqs, lateReqs, startupEnd } = splitStartupRequests(entries, { readyAt: 1400, domReady: 300 }, origin);
  assert.equal(startupEnd, 1400);
  assert.equal(reqs.length, 2);
  assert.equal(lateReqs.length, 2);
  assert.equal(lateReqs[0].cat, "extList");

  const wf = mdlBuildStartupWaterfall({
    readyAt: 1400,
    domReady: 300,
    groups: [
      { cat: "settings", label: "主设置", n: 1, start: 200, end: 650, busy: 450 },
      { cat: "chars", label: "角色卡列表", n: 1, start: 660, end: 1180, busy: 520 }
    ],
    lateReqs
  });
  assert.equal(wf.scaleMs, 2000);
  assert.equal(wf.bars.length, 3);
  assert.equal(wf.lateNotes.length, 1);
  assert.match(wf.lateNotes[0], /扩展清单 ×2 在启动后约 5 分钟才加载，不计入/);
});
