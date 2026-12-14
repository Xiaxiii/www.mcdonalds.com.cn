// 编辑条目：弹窗居中、至少占半屏高度（2.14.0；原为 80%），正文框随内容增高、整个窗口一起滚动（2.8.5）；展开按钮让正文占满整屏，再点恢复
import { chromium } from "playwright";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await page.evaluate(() => window.__mcdonalds.open("organize")); await page.waitForTimeout(500);
await page.locator(".pa-list .pa-ghead .pa-gname").first().click(); await page.waitForTimeout(300);
await page.evaluate(() => {
  const r = [...document.querySelectorAll(".pa-list .pa-row:not(.pa-sep)")].find((x) => x.offsetParent && !x.querySelector(".pa-chip-dim"));
  r.querySelector("[data-act=peek]").click();
});
await page.waitForTimeout(400);
const box = async (sel) => page.locator(sel).boundingBox();
const sh = await box(".pa-sheet-edit");
// 2.14.0 编辑窗浮在中间（不贴底）；2.15.0 内容多到要滚时上沿不动、下沿延伸到页面底部（留 12px）
assert.ok(sh && sh.height >= 844 * 0.5 && sh.y >= 40 && 844 - sh.y - sh.height <= 24, `编辑窗上沿居中、向下延伸到底：${JSON.stringify(sh)}`);
const fits = () => page.evaluate(() => { const t = document.querySelector(".pa-sheet-edit .pa-edit-text"); return t.scrollHeight <= t.clientHeight + 2; });
assert.ok(await fits(), "正文框不在框里单独滚动");
await page.fill(".pa-sheet [data-f=content]", Array.from({ length: 80 }, (_, i) => `第 ${i + 1} 行`).join("\n")); await page.waitForTimeout(150);
assert.ok(await fits(), "内容变长时正文框跟着增高");
const scrolls = await page.evaluate(() => { const b = document.querySelector(".pa-sheet-edit .pa-sheet-body"); b.scrollTop = 99999; return b.scrollTop > 200; });
assert.ok(scrolls, "整个窗口可以往下滚");
await page.evaluate(() => { document.querySelector(".pa-sheet-edit .pa-sheet-body").scrollTop = 0; });
await page.fill(".pa-sheet [data-f=content]", "短正文"); await page.waitForTimeout(150);
const ta = await box(".pa-sheet-edit .pa-edit-text");
await page.screenshot({ path: S + "e-1-edit.png" });
await page.click(".pa-expand"); await page.waitForTimeout(250);
const full = await box(".pa-sheet-edit .pa-edit-text");
assert.ok(full.height > ta.height + 100, "展开后正文更高");
assert.ok(await page.locator(".pa-sheet [data-f=name]").isHidden(), "展开时收起其他设置");
await page.screenshot({ path: S + "e-2-max.png" });
await page.fill(".pa-sheet [data-f=content]", "改过的正文");
await page.click(".pa-expand"); await page.waitForTimeout(200);
assert.ok(await page.locator(".pa-sheet [data-f=name]").isVisible(), "再点恢复");
assert.equal(await page.inputValue(".pa-sheet [data-f=content]"), "改过的正文", "展开收起不丢内容");
// 只缩可视区，布局高度保持 844。模拟键盘弹出、平移和收起。
await page.focus(".pa-edit-text");
const viewport = async (height, offsetTop) => {
  await page.evaluate(([height, offsetTop]) => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: height },
      offsetTop: { configurable: true, value: offsetTop }
    });
    visualViewport.dispatchEvent(new Event(offsetTop ? "scroll" : "resize"));
  }, [height, offsetTop]);
  await page.waitForTimeout(350);
};
for (const top of [0, 90]) {
  await viewport(414, top);
  assert.equal((await box("#mcd-root")).height, 844);
  const save = await box(".pa-sheet-edit .pa-sheet-actions .pa-btn-primary");
  assert.ok(save.y >= top && save.y + save.height <= top + 414, JSON.stringify(save));
  assert.ok(await page.locator(".pa-sheet-edit .pa-sheet-body").evaluate(b => b.scrollHeight > b.clientHeight), "键盘打开时可滚动编辑窗");
}
await page.evaluate(() => document.activeElement.blur());
await viewport(844, 0);
assert.ok((await box(".pa-sheet-edit")).height > 414);
assert.deepEqual(errs, []);
console.log("编辑条目检查通过");
await browser.close();
