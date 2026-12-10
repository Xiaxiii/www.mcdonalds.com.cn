// 2.15.21 扩展页设置框「自定义布局」：编辑时只改预览，点「同步」才存；取消丢掉草稿；存下的布局下次打开照样生效。用法同 clean-check.mjs
import { chromium } from "playwright";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const exe = process.env.PW_CHROME || undefined;
const browser = await chromium.launch({ executablePath: exe });
const errs = [];
async function load(width, saved) {
  const page = await browser.newPage({ viewport: { width, height: 1100 }, deviceScaleFactor: 1, hasTouch: width < 600, isMobile: width < 600 });
  page.on("pageerror", (e) => errs.push(e.message));
  if (saved) await page.addInitScript((L) => { window.__presetLayout = L; }, saved);
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.SillyTavern);
  // 测试页的 extensionSettings 每次都是空的：在扩展启动前塞进已存的布局，模拟「同步后再打开」
  await page.evaluate(() => { if (window.__presetLayout) window.SillyTavern.getContext().extensionSettings.mcdonalds = { setLayout: window.__presetLayout }; });
  await page.waitForSelector("#mcd-settings .pa-set-body");
  return page;
}
const blocks = (page) => page.$$eval("#mcd-settings .pa-set-body > *", (xs) => xs.map((x) => x.matches(".pa-set-card") ? "card:" + [...x.querySelectorAll(":scope > [data-blk]")].map((b) => b.dataset.blk).join(",") : x.className.split(" ")[0]));
const saved = (page) => page.evaluate(() => {
  const all = window.SillyTavern.getContext().extensionSettings;
  const k = Object.keys(all).find((x) => all[x] && typeof all[x] === "object" && "noPullRefresh" in all[x]);
  return all[k]?.setLayout ?? null;
});

// 1. 默认布局和以前一样：简介、按钮、四行设置一张卡、两个折叠块、底部说明（带「自定义布局」按钮）
let page = await load(820);
assert.deepEqual(await blocks(page), ["pa-set-intro", "pa-set-btns", "card:name,version,pull,entry", "pa-set-maint", "pa-set-log", "pa-set-foot"]);
assert.ok(await page.$("#mcd-settings .pa-set-foot [data-a=diy]"), "自定义布局按钮在底部说明那一行");

// 2. 进入编辑：改动只进预览，不存
await page.click("#mcd-settings [data-a=diy]");
await page.waitForSelector("#mcd-settings .pa-set-diy");
await page.waitForTimeout(700); // 等进入编辑时的平滑滚动停下，坐标才准
assert.equal(await page.$eval("#mcd-settings .pa-set-body", (b) => b.inert && b.classList.contains("is-preview")), true, "预览不可点");
await page.click('#mcd-settings .pa-set-diy-item[data-id=intro] .pa-set-switch');
await page.click('#mcd-settings [data-diy-opt=density][data-v=compact]');
await page.click('#mcd-settings [data-diy-opt=actions][data-v=stack]');
await page.click('#mcd-settings .pa-set-diy-item[data-id=log] .pa-set-switch');
assert.ok(!(await page.$("#mcd-settings .pa-set-body .pa-set-intro")), "预览里简介已隐藏");
assert.equal(await page.$eval("#mcd-settings .pa-set-body", (b) => b.dataset.density), "compact");
assert.equal(await saved(page), null, "没点同步前不存");
// 键盘：把「防止下拉误刷新」上移两位，排到名称前面，和名称分开不了（都是行，仍在一张卡里）
await page.focus('#mcd-settings .pa-set-diy-item[data-id=pull] .pa-set-diy-grip');
await page.keyboard.press("ArrowUp");
await page.keyboard.press("ArrowUp");
assert.equal(await page.evaluate(() => document.activeElement.closest("[data-id]")?.dataset.id), "pull", "移完焦点还在同一项");
// 拖动：把「底部说明」拖到最上面
const grip = await page.$('#mcd-settings .pa-set-diy-item[data-id=foot] .pa-set-diy-grip');
const gb = await grip.boundingBox();
const tb = await (await page.$('#mcd-settings .pa-set-diy-item[data-id=intro]')).boundingBox();
await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(gb.x + gb.width / 2, gb.y + (tb.y - 6 - gb.y) * i / 12);
await page.mouse.up();
const order = await page.$$eval("#mcd-settings .pa-set-diy-item", (xs) => xs.map((x) => x.dataset.id));
assert.deepEqual(order, ["foot", "intro", "actions", "pull", "name", "version", "entry", "compat", "log"]);
await page.screenshot({ path: S + "lay-1-edit.png", fullPage: true });

// 3. 取消：草稿丢掉，回到原样
await page.click('#mcd-settings [data-diy=cancel]');
assert.ok(!(await page.$("#mcd-settings .pa-set-diy")));
assert.deepEqual(await blocks(page), ["pa-set-intro", "pa-set-btns", "card:name,version,pull,entry", "pa-set-maint", "pa-set-log", "pa-set-foot"]);
assert.equal(await saved(page), null);

// 4. 再来一次并同步
await page.click("#mcd-settings [data-a=diy]");
await page.waitForTimeout(700);
await page.click('#mcd-settings .pa-set-diy-item[data-id=intro] .pa-set-switch');
await page.click('#mcd-settings [data-diy-opt=radius][data-v=round]');
await page.click('#mcd-settings [data-diy-opt=font][data-v=l]');
await page.click('#mcd-settings .pa-set-switch:has([data-diy-open=compat])');
await page.focus('#mcd-settings .pa-set-diy-item[data-id=compat] .pa-set-diy-grip');
for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowUp");
await page.click('#mcd-settings [data-diy=sync]');
assert.ok(!(await page.$("#mcd-settings .pa-set-diy")));
const L = await saved(page);
assert.deepEqual(L.hidden, ["intro"]);
assert.equal(L.radius, "round");
assert.deepEqual(L.open, ["compat"]);
assert.deepEqual(L.order.slice(0, 3), ["compat", "intro", "actions"]);
assert.deepEqual(await blocks(page), ["pa-set-maint", "pa-set-btns", "card:name,version,pull,entry", "pa-set-log", "pa-set-foot"]);
assert.equal(await page.$eval("#mcd-settings .pa-set-maint details", (d) => d.open), true, "加载与兼容默认展开");
assert.equal(await page.$eval("#mcd-settings .pa-set-body", (b) => b.inert), false, "同步后能正常点");
// 同步后的设置框照常能用：改名、开关
await page.click('#mcd-settings [data-opt=noPullRefresh]');
assert.ok(!(await page.$("#mcd-pull-guard")));
await page.click('#mcd-settings [data-opt=noPullRefresh]');
await page.close();

// 5. 「同步后再打开」：已存的布局一启动就生效；底部说明不是最后一块时，自定义布局按钮单独一行
page = await load(390, { order: ["foot", "actions", "entry", "compat", "name", "version", "pull", "log", "intro"], hidden: ["intro", "log"], density: "roomy", font: "s", radius: "square", actions: "stack", open: [] });
assert.deepEqual(await blocks(page), ["pa-set-foot", "pa-set-btns", "card:entry", "pa-set-maint", "card:name,version,pull", "pa-set-foot"]);
assert.ok(await page.$("#mcd-settings .pa-set-foot-diy [data-a=diy]"));
const cols = await page.$eval("#mcd-settings .pa-set-btns", (x) => getComputedStyle(x).gridTemplateColumns.split(" ").length);
assert.equal(cols, 1, "按钮上下排");
const over = await page.$eval("#mcd-settings", (b) => [...b.querySelectorAll(".pa-set-row, .pa-set-foot, .pa-set-btns")].filter((x) => x.scrollWidth > x.clientWidth + 2).map((x) => x.className));
assert.deepEqual(over, [], "窄屏不横向溢出");
await page.$eval("#mcd-settings", (b) => b.scrollIntoView());
await page.screenshot({ path: S + "lay-2-saved-390.png", fullPage: true });
// 窄屏编辑器也放得下
await page.click("#mcd-settings [data-a=diy]");
const over2 = await page.$eval("#mcd-settings .pa-set-diy", (b) => [...b.querySelectorAll(".pa-set-row, .pa-set-diy-item, .pa-set-diy-bar")].filter((x) => x.scrollWidth > x.clientWidth + 2).map((x) => x.className));
assert.deepEqual(over2, [], "编辑器窄屏不横向溢出");
await page.screenshot({ path: S + "lay-3-edit-390.png", fullPage: true });
// 恢复默认后同步：设置里不留 setLayout
await page.click('#mcd-settings [data-diy=reset]');
await page.click('#mcd-settings [data-diy=sync]');
assert.equal(await saved(page), null, "恢复默认后不存布局");
await page.close();

// 6. 存下的布局认不出的块丢掉，缺的块按默认位置补回
page = await load(820, { order: ["log", "bogus", "intro"], hidden: ["bogus", "foot"], density: "huge" });
assert.deepEqual(await blocks(page), ["pa-set-log", "pa-set-intro", "pa-set-btns", "card:name,version,pull,entry", "pa-set-maint", "pa-set-foot"]);
assert.equal(await page.$eval("#mcd-settings .pa-set-body", (b) => b.dataset.density), "normal");
await page.close();

assert.deepEqual(errs, []);
console.log("自定义布局检查通过");
await browser.close();
