// 预设条目：短按编辑，长按只选一次，滚动不触发，拖动已勾选的条目保持相对顺序。
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.setDefaultTimeout(6500);
const list = page.locator("[data-page=organize] .pa-list");
const row = n => list.locator('[data-id="p' + n + '"]');
const mode = page.locator(".pa-org-mode");
const editor = page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-edit");
const shot = name => page.screenshot({ path: new URL("./shots/org-" + name + ".png", import.meta.url).pathname });
const center = async (loc, frac = .5) => {
  const { x, y, width, height } = await loc.boundingBox();
  return { x: x + width / 2, y: y + height * frac };
};
const cdp = await page.context().newCDPSession(page);
const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type: "touch" + type, touchPoints });
const stroke = async (from, to, pause = 0) => {
  await touch("Start", from);
  for (let i = 1; i <= 8; i++) {
    await touch("Move", { x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 });
    await page.waitForTimeout(17);
  }
  if (pause) await page.waitForTimeout(pause);
  await touch("End");
};
try {
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(() => {
    const names = ["（选一）故事模式-小说叙事（细腻心理与环境描写）", "（选一）故事模式-灰暗写实（克制冷峻与现实张力）",
      "（选一）故事模式-弱化旁白（高频对话推进剧情节奏）", "（选一）抢话加强：严禁代写用户台词与内心独白",
      "（选一）抢话加强：仅在场景转折处保留半步悬念", "（选一）抢话加强：严格在角色回复结束瞬间停笔",
      "文风校准：克制形容词堆砌与生硬翻译腔", "状态同步：跨回合维持时间线与随身物品一致",
      "WritingStyle".repeat(9), ...Array.from({ length: 12 }, (_, i) => "补充规则 " + (i + 1))];
    const prompts = names.map((name, i) => ({ identifier: "p" + i, name, content: "请使用自然、流畅的语言。", role: "system" }));
    const preset = { prompts, extensions: {}, prompt_order: [{ character_id: 100001, order: prompts.map((p, i) => ({ identifier: p.identifier, enabled: [2, 3, 6].includes(i) })) }] };
    const m = window.__mock;
    Object.assign(m.live, structuredClone(preset));
    Object.assign(m.presets[m.names.indexOf(m.live.preset_settings_openai)], preset);
    window.__mcdonalds.open("organize");
  });
  await row(0).waitFor();
  await page.waitForTimeout(420);
  assert.equal(await mode.textContent(), "整理");
  assert.equal(await list.locator(".pa-check:visible, .pa-handle:visible, .pa-peek:visible").count(), 0);
  await shot("read");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(120);
    assert.ok(await list.evaluate(l => l.scrollWidth <= l.clientWidth + 1 && [...l.querySelectorAll(".pa-name")].every(n =>
      n.clientWidth && n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1)), "中英文整名都能看到");
  }
  await row(0).locator(".pa-switch").tap();
  assert.ok(await row(0).locator("input").isChecked());
  assert.equal(await editor.count(), 0);
  await row(0).locator(".pa-name").tap();
  await editor.waitFor();
  await page.waitForTimeout(370);
  await editor.locator('[data-f=role][value="assistant"]').tap();
  await editor.locator('[data-f=pos][value="1"]').tap();
  assert.equal(await page.locator(".pa-npick-select").count(), 0);
  await editor.locator("[data-f=depth]").fill("6");
  await editor.locator("[data-f=order]").fill("80");
  await editor.locator('[data-f=pos][value="0"]').tap();
  assert.ok(await editor.locator("[data-f=depth]").isHidden());
  await editor.locator('[data-f=pos][value="1"]').tap();
  await shot("edit");
  await editor.locator(".pa-sheet-actions .pa-btn-primary").tap();
  await page.waitForFunction(() => window.__mock.live.prompts[0].role === "assistant");
  assert.deepEqual(await page.evaluate(() => {
    const p = window.__mock.live.prompts[0];
    return [p.injection_position, p.injection_depth, p.injection_order];
  }), [1, 6, 80]);
  await page.waitForTimeout(380);
  const start = await center(row(3).locator(".pa-name"));
  await stroke(start, { ...start, y: start.y - 125 }, 450);
  assert.ok(await list.evaluate(l => l.scrollTop > 20));
  assert.equal(await mode.textContent(), "整理");
  assert.equal(await editor.count(), 0);
  await list.evaluate(l => { l.scrollTop = 0; });
  await page.waitForTimeout(180);
  await touch("Start", await center(row(0).locator(".pa-name")));
  await page.waitForTimeout(540);
  assert.equal(await mode.textContent(), "完成");
  await touch("End");
  await page.waitForTimeout(120);
  assert.equal(await list.locator(".pa-sel").count(), 1);
  assert.ok(await row(0).locator(".pa-switch").isHidden());
  assert.ok(await row(0).locator(".pa-handle").isVisible());
  await row(2).locator(".pa-name").tap();
  assert.equal(await page.locator(".pa-selpill-n").textContent(), "2");
  await shot("sort");
  // 把手拖到目标后停稳再松开，避免 Chromium 把接下来点「完成」当成停止惯性滚动。
  await stroke(await center(row(0).locator(".pa-handle")), await center(row(4), .78), 150);
  await page.waitForFunction(() => document.querySelector(".pa-list .pa-row").dataset.id === "p1");
  assert.deepEqual((await list.locator(".pa-row").evaluateAll(rs => rs.map(r => r.dataset.id))).slice(0,5), ["p1","p3","p4","p0","p2"]);
  await mode.tap();
  await page.locator("[data-page=organize] .pa-selbar").waitFor({ state: "hidden" });
  assert.equal(await list.locator(".pa-sel").count(), 0);
  assert.ok(await row(0).locator(".pa-switch").isVisible());
  await mode.tap();
  await list.locator(".pa-handle").first().waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await mode.textContent(), "整理");
  assert.ok(await list.isVisible());
  await page.tap("[data-tab=books]");
  await mode.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("手机条目编辑、滚动、长按、多选、拖动和退出检查通过");
} finally {
  await browser.close();
}
