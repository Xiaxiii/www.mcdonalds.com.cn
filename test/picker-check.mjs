// 1.9.0：预设、世界书的选择列表不看数量一律带搜索；缝合页的条目搜索框点放大镜才出现（2.8.1）。用法同 clean-check.mjs
import { chromium } from "playwright";
import assert from "node:assert";
const exe = process.env.PW_CHROME || undefined;
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await page.evaluate(() => window.__mcdonalds.open("suture"));
await page.waitForTimeout(500);
assert.equal(await page.$(".pa-src .pa-findrow:not([hidden]), .pa-src-q"), null, "缝合页的条目搜索框默认收起");
// 2.14.0 列表有 6 项以上才带搜索
const presetCount = () => page.evaluate(() => Object.keys(window.SillyTavern.getContext().getPresetManager().getPresetList().preset_names).length);
await page.click(".pa-src-pick .pa-namebtn"); await page.waitForSelector(".pa-npick-item");
assert.equal(await page.$(".pa-npick-q"), null, `预设少时不带搜索（${await presetCount()} 个预设）`);
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
await page.evaluate(() => { const m = window.__mock; for (let i = 1; i <= 6; i++) { m.names.push(`备用预设${i}`); m.presets.push(structuredClone(m.presets[0])); } });
await page.click(".pa-src-pick .pa-namebtn"); await page.waitForSelector(".pa-npick-item");
assert.ok(await page.$(".pa-npick-q"), `预设列表带搜索（${await presetCount()} 个预设）`);
const before = await page.$$eval(".pa-npick-item", (x) => x.length);
const first = await page.$eval(".pa-npick-item span", (x) => x.textContent);
await page.fill(".pa-npick-q", first);
const after = await page.$$eval(".pa-npick-item", (x) => x.length);
assert.ok(after >= 1 && after <= before, "搜索能筛选");
// 2.12.24 预设列表也改为贴着按钮展开的浮层，没有 ✕，按 Esc 关
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
// 来源类型这种几个固定选项的，不带搜索
await page.click('[data-st="srctype"]'); await page.waitForSelector(".pa-npick-item");
assert.equal(await page.$(".pa-npick-q"), null, "来源类型不带搜索");
// 2.11.25 贴着按钮的菜单没有 ✕，按 Esc 关
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
assert.equal(await page.locator(".pa-sheet-mask:not(.pa-out)").count(), 0, "Esc 关掉菜单");
assert.deepEqual(errs, []);
console.log("选择列表检查全部通过");
await browser.close();
