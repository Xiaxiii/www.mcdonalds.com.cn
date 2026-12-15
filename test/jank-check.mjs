// 2.7.8 运行中的卡顿记录：别的代码卡住页面时记为卡顿且不算在本扩展头上；本扩展处理计时；体检页显示结论
// 2.15.1 体检页改版：卡顿按时间画成 40 根柱，选中一根看这一段的结论；本扩展各项处理在「麦当劳自身耗时」里
// 用法：在仓库根目录起静态服务（python3 -m http.server 8765）；node test/jank-check.mjs
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`http://127.0.0.1:${process.env.PA_PORT || 8765}/test/site/index.html`);
await page.waitForFunction(() => window.__mcdonalds?.open);
// 模拟的第三方扩展「Fake-Heavy」占住页面 300 毫秒
await page.addScriptTag({ url: "/test/site/scripts/extensions/third-party/Fake-Heavy/heavy.js" });
await page.evaluate(() => window.__fakeHeavy(300));
await page.waitForTimeout(300);
// 本扩展处理：切换聊天、切换预设事件，翻几页
await page.evaluate(async () => { const c = window.SillyTavern.getContext(); await c.eventSource.emit(c.eventTypes.CHAT_CHANGED); await c.eventSource.emit(c.eventTypes.PRESET_CHANGED, { apiId: "openai" }); });
await page.evaluate(() => window.__mcdonalds.open("organize"));
await page.evaluate(() => window.__mcdonalds.open("conn"));
await page.evaluate(() => window.__mcdonalds.open("health"));
const hp = page.locator("[data-page=health]");
await hp.locator(".mdl-bar.is-sel").waitFor({ state: "attached" });
// 默认选中最卡的那一段：Fake-Heavy 的 300 毫秒
const main = await hp.locator('[data-mh="detail-main"]').innerText();
assert.match(main, /卡顿 \d+ 次，最长 \d+/, main);
assert.ok(Number(/最长 (\d+)/.exec(main)[1]) >= 250, main);
assert.ok(await hp.locator(".mdl-bar.is-sel").evaluate((b) => /\bis-l[1-3]\b/.test(b.className)), "选中的柱按卡顿程度上色");
assert.match(await hp.locator(".mdl-bar.is-sel").getAttribute("aria-label"), /卡顿 \d+ 次/, "柱子的读屏标签写明卡顿次数");
const headline = await hp.locator('[data-mh="headline"]').innerText();
assert.doesNotMatch(headline, /未检测到卡顿/, headline);
console.log("✓ 别的代码造成的卡顿被记录，画在卡顿记录图里：" + main + "；" + headline);
const start = await hp.locator('.mdl-bar[data-i="3"]').boundingBox();
const end = await hp.locator('.mdl-bar[data-i="31"]').boundingBox();
const touch = await page.context().newCDPSession(page);
const touchAt = async (type, box) => touch.send('Input.dispatchTouchEvent', {
  type, touchPoints: box ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] : []
});
await touchAt('touchStart', start);
await touchAt('touchMove', end);
await hp.locator('.mdl-bar.is-sel[data-i="31"]').waitFor();
await touchAt('touchEnd');
assert.equal(await hp.locator('.mdl-bar.is-sel').getAttribute('data-i'), '31');
// 本扩展各项处理耗时
await hp.locator('[data-mh="det-own"] > summary').click();
await page.waitForTimeout(400); // 2.14.0 <details> 展开有动效
const own = await hp.locator('[data-mh="body-own"]').innerText();
assert.match(own, /事件：切换聊天/);
assert.match(own, /显示页面：预设/);
console.log("✓ 本扩展各项处理有计时");
// 清空记录：先确认，清空后重新统计
await hp.locator('[data-h="clear"]').click();
await page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-actions .pa-btn", { hasText: "清空" }).click();
await page.waitForTimeout(400);
assert.doesNotMatch(await hp.locator('[data-mh="detail-main"]').innerText(), /最长 [3-9]\d\d/, "清空后不再有 300 毫秒那次");
console.log("✓ 清空记录后重新统计");
assert.deepEqual(errs, []);
await browser.close();
