import assert from "node:assert/strict";
import { chromium } from "playwright";
import { expandAll } from "./choose.mjs";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
page.setDefaultTimeout(6000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
try {
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(() => {
    const m = window.__mock;
    const prompts = ["文风-通俗文学毛姆", "文风-阴郁纪实@NATAMI", "文风-简约@Y", "Chat History", "重复", ...Array.from({ length: 15 }, (_, i) => `补丁-${i + 1}`)].map((name,i) =>
      ({ identifier: "p" + i, name, marker: i === 3, content: "正文", role: "system" }));
    const preset = { prompts, prompt_order: [{ character_id: 100001, order: prompts.map(p => ({ identifier: p.identifier, enabled: true })) }],
      extensions: { baibaiToolkit: { presetPromptGroups: { version: 1, groups: [{ id: "g1", name: "风格" }, { id: "g2", name: "补丁" }],
        prompts: Object.fromEntries(prompts.flatMap((p, i) => i === 4 ? [] : [[p.identifier, { groupId: i < 4 ? "g1" : "g2" }]])) } } } };
    Object.assign(m.live, structuredClone(preset));
    Object.assign(m.presets[m.names.indexOf(m.live.preset_settings_openai)], preset);
    window.__mcdonalds.open("organize");
  });
  await page.waitForTimeout(400);
  await expandAll(page);
  const rows = page.locator(".pa-list .pa-row");
  const names = () => rows.locator(".pa-name").allTextContents();
  const before = await names();
  await page.click(".pa-org-mode");
  for (let i = 0; i < 4; i++) await rows.nth(i).click();
  await page.click("[data-sel=more]");
  const item = page.locator(".pa-sheet-mask:not(.pa-out) .pa-pick-item").first();
  assert.match(await item.innerText(), /批量改名/);
  await item.click();
  const dialog = page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-br");
  const apply = dialog.locator(".pa-btn-primary");
  const field = k => dialog.locator('[data-br="' + k + '"]');
  const row = i => dialog.locator('[data-br-row="' + i + '"]');
  const layout = async () => {
    await page.waitForTimeout(260);
    assert.equal(await dialog.evaluate(el => [el,...el.querySelectorAll(".pa-sheet-body,.pa-br-controls,.pa-br-list,.pa-br-fields")].every(x => x.scrollWidth <= x.clientWidth + 1)), true);
    assert.ok(await dialog.locator(".pa-br-list").evaluate(x => x.clientHeight > 100));
  };
  await layout();
  assert.ok(await apply.isDisabled());
  await dialog.locator("[data-quick=head]").click();
  await dialog.locator("[data-quick=cut]").click();
  assert.equal(await row(1).locator("div > div:nth-child(2)").first().textContent(), "→ 阴郁纪实");
  assert.match(await row(3).innerText(), /系统条跳过/);
  await row(0).locator("[data-tune]").click();
  await dialog.locator(".pa-br-tune input").fill("重复");
  await dialog.locator("[data-fix]").click();
  assert.match(await row(0).innerText(), /重名.*已微调/);
  await page.screenshot({path:"test/shots/batch-rename.png"});
  await apply.click();
  await page.waitForTimeout(420);
  assert.deepEqual((await names()).slice(0,4), ["重复","阴郁纪实","简约","Chat History"]);
  await page.locator("[data-g=undo]:visible").first().click();
  await page.waitForTimeout(350);
  assert.deepEqual(await names(), before);
  if (await page.locator("[data-sel=none]").isVisible()) await page.click("[data-sel=none]");
  await page.locator(".pa-list [data-act=gmenu]").first().click();
  await page.getByText("批量改组内条目名", {exact:true}).click();
  assert.equal(await dialog.locator(".pa-br-row").count(), 4);
  await field("head").fill("文风-通俗文学毛姆");
  assert.ok(await field("sep").isDisabled());
  assert.match(await row(0).innerText(), /结果为空，保持原名/);
  assert.ok(await apply.isDisabled());
  await dialog.locator("[data-reset]").click();
  await row(0).locator("[data-tune]").click();
  await dialog.locator(".pa-br-tune input").fill("  ");
  await dialog.locator("[data-fix]").click();
  assert.match(await row(0).innerText(), /结果为空，保持原名/);
  assert.ok(await apply.isDisabled());
  await row(0).locator("[data-tune]").click();
  await dialog.locator("[data-restore]").click();
  assert.doesNotMatch(await row(0).innerText(), /已微调/);
  await dialog.locator("[data-mode=replace]").click();
  await layout();
  await field("find").fill("文风");
  await field("replace").fill("$&");
  assert.match(await row(0).innerText(), /→ \$&-/);
  await field("regex").check();
  await field("find").fill("[");
  assert.ok(await apply.isDisabled());
  assert.match(await dialog.locator("[role=alert]").innerText(),/正则有误/);
  await field("find").fill("(文风)-");
  await field("replace").fill("$1：");
  assert.match(await row(0).innerText(), /→ 文风：/);
  await dialog.locator("[data-mode=add]").click();
  await layout();
  assert.ok(await field("start").isDisabled());
  await field("seq").selectOption("01.");
  await field("only").check();
  assert.equal(await dialog.locator(".pa-br-row").count(), 3);
  await field("system").check();
  assert.match(await row(3).innerText(), /→ 04.Chat History/);
  await dialog.locator("[data-reset]").click();
  assert.ok(await apply.isDisabled());
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.locator('.pa-list [data-gid="g2"] [data-act=gmenu]').first().click();
  await page.getByText("批量改组内条目名", { exact: true }).click();
  assert.equal(await dialog.locator(".pa-br-row").count(), 15);

  const scroller = dialog.locator(".pa-sheet-body");
  const footer = dialog.locator(".pa-sheet-actions");
  const header = dialog.locator(".pa-sheet-head");
  const edges = async () => [(await header.boundingBox()).y, (await footer.boundingBox()).y].map(Math.round);
  const scrollTop = () => scroller.evaluate(el => el.scrollTop);
  const last = dialog.locator(".pa-br-row").last();
  const touch = await page.context().newCDPSession(page);
  const swipeUp = async y => {
    const x = 165;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 12; i++) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 14 }] });
      await page.waitForTimeout(16);
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(350);
  };

  await layout();
  const fixedEdges = await edges();
  assert.ok(await scroller.evaluate(el => el.scrollHeight > el.clientHeight + 400));
  for (const sel of [".pa-br-controls", ".pa-br-list"]) {
    assert.equal(await dialog.locator(sel).evaluate(el => getComputedStyle(el).overflowY), "visible");
  }
  const controls = await dialog.locator(".pa-br-controls").boundingBox();
  await swipeUp(controls.y + 200);
  const afterRules = await scrollTop();
  assert.ok(afterRules > 40, "从规则区开始滑动，弹窗内容整体向下滚");
  const list = await dialog.locator(".pa-br-list").boundingBox();
  const frame = await scroller.boundingBox();
  await swipeUp(Math.max(frame.y + 200, list.y + 30));
  assert.ok(await scrollTop() > afterRules + 40, "从预览区继续滑动，沿用同一个滚动位置");
  assert.deepEqual(await edges(), fixedEdges, "滚动时标题和底部操作栏固定");
  await last.scrollIntoViewIfNeeded();
  assert.equal(await last.evaluate(el => {
    const bottom = el.closest(".pa-sheet-body").getBoundingClientRect().bottom;
    return el.getBoundingClientRect().bottom <= bottom + 1;
  }), true, "可完整滚到最后一条");

  await page.setViewportSize({ width: 1020, height: 810 });
  await layout();
  await scroller.evaluate(el => { el.scrollTop = 0; });
  const desktopEdges = await edges();
  const desktopBody = await scroller.boundingBox();
  await page.mouse.move(desktopBody.x + 100, desktopBody.y + 200);
  await page.mouse.wheel(0, 550);
  await page.waitForFunction(() => document.querySelector(".pa-sheet-br .pa-sheet-body").scrollTop > 100);
  assert.deepEqual(await edges(), desktopEdges);
  assert.deepEqual(errors, []);
  console.log("批量改名、整批撤销、组内入口、空名、系统条、重名、正则和窄屏检查通过");
} catch (e) {
  await page.screenshot({path:"test/shots/br-failure.png"});
  console.error(errors);
  throw e;
} finally { await browser.close(); }
