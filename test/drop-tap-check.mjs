// 2.15.10 下拉框和模型下拉在手机上的点开方式：
// 1) 编辑方案里的模型下拉贴着模型框张开，当前模型那一行压在模型框上，不跑到上面盖住别的选项
// 2) 手指点一下下拉框，菜单打开后不会被抬手那次点击关掉（安卓上一闪就关）
// 3) 从下拉框上开始滑动是在滚页面，不打开菜单
// 4) 弹窗内容还能往下滚时滚滚轮只滚内容，不展开全屏
import { chromium } from "playwright";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await page.evaluate(() => {
  const c = window.SillyTavern.getContext();
  c.characters = [{ name: "沈砚", avatar: "shen.png" }, { name: "林栖", avatar: "lin.png" }];
  c.characterId = "0";
  const models = ["gemini-4-argon", "gemini-3-pro", "gemini-3-flash", "claude-x", "gpt-9", "deepseek-v9"];
  c.extensionSettings.mcdonalds = {
    sites: [{ id: "v", name: "vertex逆", source: "custom", url: "https://v.example/v1", model: "gemini-4-argon", models }],
    schemes: [{ id: "old", name: "旧方案", preset: window.__mock.names[0], scope: "all", states: {}, groupStates: {}, charKey: "shen.png", conn: { siteId: "v", model: "gemini-4-argon", source: "custom" }, siteId: "v" }]
  };
  window.__mcdonalds.open("more", "schemes");
});
await page.waitForTimeout(500);
const grp = page.locator(".pa-sgroup", { hasText: "沈砚" });
if (!(await grp.evaluate((x) => x.classList.contains("open")))) { await grp.locator(".pa-sghead").click(); await page.waitForTimeout(250); }
await page.locator(".pa-srow", { hasText: "旧方案" }).locator("[data-a=edit]").click();
await page.waitForTimeout(500);
const top = ".pa-sheet-mask:not(.pa-out)";
const box = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, mid: r.top + r.height / 2 }; });

// 1) 模型下拉
await page.click(".pa-sheet [data-part=api] summary");
await page.waitForTimeout(350);
await page.locator(".pa-sheet [data-f=apimodelbtn]").scrollIntoViewIfNeeded();
await page.screenshot({ path: S + "scheme-api.png" });
const mb = await box(`${top} [data-f=apimodelbtn]`);
const anchor = await page.locator(`${top} [data-f=apimodelbtn]`).boundingBox();
await page.touchscreen.tap(anchor.x + anchor.width / 2, mb.mid);
await page.waitForSelector(".pa-pop-rare");
await page.waitForTimeout(400);
const pop = await box(".pa-pop-rare"), cur = await box(".pa-pop-rare .pa-mpick-item.on, .pa-pop-rare .pa-krow.on");
assert.ok(Math.abs(cur.mid - mb.mid) <= 6, `当前模型那一行压在模型框上（行 ${Math.round(cur.mid)}，框 ${Math.round(mb.mid)}）`);
assert.ok(pop.top <= mb.top && pop.bottom >= mb.bottom, "面板盖住模型框");
await page.screenshot({ path: S + "drop-tap-model.png" });
await page.keyboard.press("Escape");
await page.waitForTimeout(600);

// 2) 点一下下拉框：菜单留着，能选
await page.locator(".pa-sheet [data-f=char]").scrollIntoViewIfNeeded();
const cs = await box(`${top} [data-f=char]`);
await page.touchscreen.tap(90, cs.mid);
// 同一触摸还可能给新遮罩或菜单项补发点击，中间没有新的 pointerdown。
await page.evaluate(() => {
  const mask = document.querySelector(".pa-mask-drop:not(.pa-out)");
  mask.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  mask.querySelector(".pa-npick-item").dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
});
await page.waitForTimeout(600);
assert.equal(await page.locator(`${top} .pa-npick-select`).count(), 1, "点一下下拉框，菜单打开后不会马上关掉");
await page.screenshot({ path: S + "drop-tap-select.png" });
const it = await box(`${top} .pa-npick-select .pa-npick-item[data-v="lin.png"]`);
await page.touchscreen.tap(80, it.mid);
await page.waitForTimeout(500);
assert.equal(await page.locator(".pa-npick-select").count(), 0, "选了以后菜单关掉");
assert.equal(await page.$eval(`${top} [data-f=char]`, (s) => s.value), "lin.png", "选中的值写回下拉框");

// 3) 从下拉框上开始往上滑：不打开菜单
const cdp = await ctx.newCDPSession(page);
const swipe = async (x, y0, y1) => {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (y1 - y0) * i / 8 }] }); await page.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
};
const cs2 = await box(`${top} [data-f=char]`);
await swipe(90, cs2.mid, cs2.mid - 120);
assert.equal(await page.locator(".pa-npick-select").count(), 0, "从下拉框上开始滑动不打开菜单");

// 4) 滚轮：内容还能滚时只滚内容
await page.$eval(`${top} .pa-sheet-body`, (b) => { b.scrollTop = 0; });
const canScroll = await page.$eval(`${top} .pa-sheet-body`, (b) => b.scrollHeight > b.clientHeight + 2);
await page.mouse.move(100, 600);
await page.mouse.wheel(0, 40);
await page.waitForTimeout(300);
const w = await page.$eval(`${top} .pa-sheet`, (s) => ({ expanded: s.classList.contains("pa-sheet-expanded"), st: s.querySelector(".pa-sheet-body").scrollTop }));
if (canScroll) assert.ok(!w.expanded && w.st > 0, `内容还能滚时滚轮只滚内容：${JSON.stringify(w)}`);

assert.deepStrictEqual(errs, [], "没有页面错误");
await browser.close();
console.log("drop-tap-check ok");
