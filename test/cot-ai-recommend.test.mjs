import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadCotHelpers() {
  const src = fs.readFileSync(path.join(process.cwd(), "src/ui/cotview.js"), "utf8");
  const start = src.indexOf("function buildCotRecommendMessages(");
  const end = src.indexOf("// 2.11.20 批量用变量接入");
  assert.ok(start >= 0 && end > start, "Expected helper functions in src/ui/cotview.js");
  const snippet = `(() => {\n${src.slice(start, end)}\nreturn { buildCotRecommendMessages, parseCotRecommendReply };\n})()`;
  return vm.runInThisContext(snippet);
}

const { buildCotRecommendMessages, parseCotRecommendReply } = loadCotHelpers();

test("buildCotRecommendMessages builds system and user messages with numbered CoT and entries", () => {
  const msgs = buildCotRecommendMessages(
    "✨思维链",
    "<thinking>\n1. 回顾状态\n2. 规划文风\n</thinking>",
    [
      { name: "场景推进", content: "每段推进新动作", group: "写作指导", active: true, level: "none" },
      { name: "人物塑造", content: "保持角色一致性", group: "", active: false, level: "mention" },
    ],
  );
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].role, "system");
  assert.equal(msgs[1].role, "user");
  assert.match(msgs[1].content, /1: <thinking>/);
  assert.match(msgs[1].content, /\[1\] 场景推进（写作指导 \/ 已开启 \/ 未提及）: 每段推进新动作/);
  assert.match(msgs[1].content, /\[2\] 人物塑造（未分组 \/ 未开启 \/ 文字提及）: 保持角色一致性/);
});

test("parseCotRecommendReply handles fenced JSON, deduplication, bounds clamping, and truncation", () => {
  const raw = [
    "这里是推荐结果：",
    "```json",
    JSON.stringify({
      line: 99,
      picks: [
        { index: 2, reason: "直接决定角色行为一致性与对话张力，建议作为思维链核心检查项" },
        { index: 2, reason: "重复索引应跳过" },
        { index: 0, reason: "越界低值" },
        { index: 5, reason: "越界高值" },
        1,
      ],
      summary: "建议优先接入人设与场景推进两条。",
    }),
    "```",
  ].join("\n");

  const parsed = parseCotRecommendReply(raw, 3, 6);
  assert.equal(parsed.line, 6);
  assert.equal(parsed.summary, "建议优先接入人设与场景推进两条。");
  assert.deepEqual(parsed.picks, [
    { index: 2, reason: "直接决定角色行为一致性与对话张力，建议作为思维链核心检查项".slice(0, 28) },
    { index: 1, reason: "" },
  ]);
});

test("parseCotRecommendReply rejects empty or non-JSON responses clearly", () => {
  assert.throws(() => parseCotRecommendReply("", 3, 4), /未返回内容/);
  assert.throws(() => parseCotRecommendReply("没有 JSON", 3, 4), /有效 JSON/);
  assert.throws(() => parseCotRecommendReply("{broken json}", 3, 4), /解析失败/);
});
