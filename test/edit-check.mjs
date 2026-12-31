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
const entryId = await page.evaluate(() => {
  const r = [...document.querySelectorAll(".pa-list .pa-row:not(.pa-sep)")].find((x) => x.offsetParent && !x.querySelector(".pa-chip-dim"));
  r.querySelector(".pa-name").click();
  return r.dataset.id;
});
await page.waitForTimeout(400);
const box = async (sel) => page.locator(sel).boundingBox();
const sh = await box(".pa-sheet-edit");
// 编辑窗上沿为短条保留少量空间，下沿贴底，聚焦时保持原位。
assert.ok(sh && sh.y > 0 && sh.y <= 24 && Math.abs(844 - sh.y - sh.height) <= 1, JSON.stringify(sh));
const fits = () => page.evaluate(() => { const t = document.querySelector(".pa-sheet-edit .pa-edit-text"); return t.scrollHeight <= t.clientHeight + 2; });
assert.ok(await fits(), "正文框不在框里单独滚动");
const longText = Array.from({ length: 80 }, (_, i) => `第 ${i + 1} 行`).join("\n");
await page.fill(".pa-sheet [data-f=content]", longText); await page.waitForTimeout(150);
assert.ok(await fits(), "内容变长时正文框跟着增高");
// 2.15.45 只看弹窗能否滚动会漏掉正文被酒馆的 90dvh 限高截断。最后一段用手指从正文内滑到底。
const cdp = await page.context().newCDPSession(page);
const swipeToEnd = async () => {
  const point = await page.locator(".pa-sheet-edit .pa-edit-text").evaluate(t => {
    const b = t.closest(".pa-writing") ? t : t.closest(".pa-sheet-body");
    b.scrollTop = b.scrollHeight - b.clientHeight - 90;
    const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 30;
    return { x, y, inText: document.elementFromPoint(x, y) === t };
  });
  assert.ok(point.inText, "手势从正文内开始");
  const touch = (type, dy) => cdp.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: point.x, y: point.y - dy }]
  });
  await touch("touchStart", 0);
  for (let i = 1; i <= 8; i++) {
    await touch("touchMove", 18 * i);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
  await page.waitForFunction(() => {
    const t = document.querySelector(".pa-sheet-edit .pa-edit-text"), b = t.closest(".pa-sheet-body");
    if (t.closest(".pa-writing")) return t.scrollTop > 200 && t.scrollTop + t.clientHeight >= t.scrollHeight - 1;
    return b.scrollTop > 200 && t.getBoundingClientRect().bottom <= b.getBoundingClientRect().bottom + 1;
  }, null, { timeout: 3000 });
  if (!await page.locator(".pa-writing").count()) {
    assert.ok(await fits(), "最后一行没有被正文框裁掉");
    return;
  }
  // 键盘仍开着，从最后一行反向下拉，验证手势能拉回被挡在上面的内容。
  const field = page.locator(".pa-writing .pa-edit-text");
  const before = await field.evaluate(t => t.scrollTop);
  for (const atTop of [false, true]) {
    if (atTop) await field.evaluate(t => { t.scrollTop = 72; });
    const drag = (type, dy) => touch(type, 170 - dy);
    await drag("touchStart", 0);
    for (let i = 1; i <= 9; i++) {
      await drag("touchMove", i * 17);
      await page.waitForTimeout(24);
    }
    await drag("touchEnd", 0);
    await page.waitForTimeout(550);
    const pos = await field.evaluate(t => ({
      y: t.scrollTop, outer: t.closest(".pa-sheet-body").scrollTop,
      focus: document.activeElement === t, win: window.scrollY
    }));
    assert.ok(pos.focus && pos.outer === 0 && pos.win === 0, JSON.stringify(pos));
    assert.ok(atTop ? Math.abs(pos.y) < 1 : pos.y < before - 60, JSON.stringify({before, pos, atTop}));
  }
};
await swipeToEnd();
await page.evaluate(() => { document.querySelector(".pa-sheet-edit .pa-sheet-body").scrollTop = 0; });
await page.fill(".pa-sheet [data-f=content]", "短正文"); await page.waitForTimeout(150);
const ta = await box(".pa-sheet-edit .pa-edit-text");
await page.screenshot({ path: S + "e-1-edit.png" });
await page.click(".pa-expand"); await page.waitForTimeout(250);
const full = await box(".pa-sheet-edit .pa-edit-text");
assert.ok(full.height > ta.height + 100, "展开后正文更高");
assert.ok(await page.locator(".pa-sheet [data-f=name]").isHidden(), "展开时收起其他设置");
await page.screenshot({ path: S + "e-2-max.png" });
await page.fill(".pa-sheet [data-f=content]", longText);
await swipeToEnd();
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
const visibleTextHeight = () => page.locator(".pa-sheet-edit .pa-edit-text").evaluate(t => {
  const text = t.getBoundingClientRect(), body = t.closest(".pa-sheet-body").getBoundingClientRect();
  const cs = getComputedStyle(t);
  return Math.min(text.bottom, body.bottom) - Math.max(text.top, body.top) - parseFloat(cs.paddingTop) - parseFloat(cs.scrollPaddingBottom);
});
// 浏览器聚焦时正文还在视野内，键盘升起后名称和位置两行曾把正文挤到仅剩一行。
await page.locator(".pa-sheet-edit .pa-sheet-body").evaluate(b => { b.scrollTop = 0; });
for (const [height, top] of [[333, 0], [414, 0], [414, 90]]) {
  await viewport(height, top);
  assert.equal((await box("#mcd-root")).height, 844);
  const done = await box(".pa-sheet-edit .pa-writing-done");
  assert.ok(done && done.y >= top && done.y + done.height <= top + 44, JSON.stringify(done));
  assert.ok(await page.locator(".pa-sheet-edit .pa-sheet-actions").isHidden());
  assert.ok(await visibleTextHeight() >= height - 85, "勾下方整行显示正文");
  assert.ok(await page.locator(".pa-sheet-edit .pa-sheet-body").evaluate(b => b.scrollHeight <= b.clientHeight + 1), "书写时外层不滚动");
}
// 名称和正文之间切换，键盘不一定再次触发 resize。
await page.focus(".pa-sheet-edit [data-f=name]");
await page.waitForSelector(".pa-sheet-edit .pa-sheet-actions:visible");
assert.ok(await page.locator(".pa-sheet-edit .pa-writing-done").isHidden());
await page.locator(".pa-sheet-edit .pa-edit-text").evaluate(t => {
  t.closest(".pa-sheet-body").scrollTop = 0;
  t.focus({ preventScroll: true });
});
await page.waitForTimeout(150);
assert.ok(await visibleTextHeight() >= 160, "从名称切回正文时重新露出正文");
assert.equal(await page.inputValue(".pa-sheet [data-f=content]"), "改过的正文");
// 点击勾只收键盘。保持原输入框、选区和草稿，不能触发保存。
{
  const field = page.locator(".pa-sheet-edit .pa-edit-text");
  const original = await field.elementHandle();
  await field.evaluate(t => t.setSelectionRange(2, 3));
  await page.locator(".pa-sheet-edit .pa-writing-done").tap();
  await page.waitForSelector(".pa-sheet-edit .pa-sheet-actions:visible");
  assert.ok(await original.evaluate(t => t.isConnected && document.activeElement !== t && t.selectionStart === 2 && t.selectionEnd === 3));
  assert.equal(await field.inputValue(), "改过的正文");
  assert.notEqual(await page.evaluate(id => window.__mock.live.prompts.find(p => p.identifier === id)?.content, entryId), "改过的正文");
}
await page.fill(".pa-sheet [data-f=content]", longText);
await page.waitForSelector(".pa-sheet-edit .pa-writing-done:visible");
await swipeToEnd();
await page.evaluate(() => document.activeElement.blur());
// 收键盘时浏览器先恢复高度，偏移量有可能等到失焦保护期之后仍是旧值。
await viewport(844, 560);
await page.waitForTimeout(410);
assert.equal((await box("#mcd-root")).y, 0, "布局高度已恢复，不能把整个面板推到屏幕下方");
assert.ok((await box(".pa-sheet-edit .pa-sheet-actions")).y < 844);
await viewport(844, 0);
assert.ok((await box(".pa-sheet-edit")).height > 414);
await page.tap(".pa-sheet-edit .pa-sheet-actions .pa-btn-primary");
await page.waitForFunction(({ id, text }) => window.__mock.live.prompts.find(p => p.identifier === id)?.content === text,
  { id: entryId, text: longText }, { timeout: 5000 });
assert.deepEqual(errs, []);
console.log("编辑条目检查通过");
await browser.close();
