// 模拟 iOS 的可视区独立平移，以及 TT 移动宿主直接缩小 WebView 的情况。
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
async function test(native) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  if (native) await page.addInitScript(() => {
    window.__TAURITAVERN_HOST__ = { kind: "mobile", platform: "ios" };
    window.__TAURITAVERN__ = { abiVersion: 2, api: { layout: { snapshot: () => ({
      version: 2, safeInsets: { top: 0, bottom: 0 }, ime: { bottom: 0, viewportBottomInset: 0, keyboardOffset: 0 }
    }) } } };
  });
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  if (native) await page.addStyleTag({ content: "#mcd-safe-probe{padding:47px 0 34px!important}" });
  await page.evaluate(() => window.__mcdonalds.open("organize"));
  await page.locator(".pa-list .pa-ghead .pa-gname").first().click();
  await page.waitForTimeout(320);
  await page.evaluate(() => {
    const row = [...document.querySelectorAll(".pa-list .pa-row:not(.pa-sep)")].find(r => r.offsetParent && !r.querySelector(".pa-chip-dim"));
    row.querySelector(".pa-name").click();
  });
  const sheet = page.locator(".pa-sheet-edit"), ta = sheet.locator(".pa-edit-text");
  await sheet.waitFor();
  await page.waitForTimeout(420);
  const start = (await sheet.boundingBox()).y;
  // 拖动中上沿应跟手。超过展开阈值后收到系统取消，仍要恢复原位。
  const grip = sheet.locator(".pa-sheet-grab");
  const rect = await grip.boundingBox();
  const touch = await page.context().newCDPSession(page);
  const move = (type, dy) => touch.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchCancel" ? [] : [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 + dy }]
  });
  await move("touchStart", 0);
  await move("touchMove", -21);
  await page.waitForFunction(y => Math.abs(document.querySelector(".pa-sheet-edit").getBoundingClientRect().y - y) <= 1, start - 21, {timeout: 2500});
  await move("touchMove", -41);
  await move("touchCancel");
  await page.waitForTimeout(400);
  assert.equal(await grip.getAttribute("aria-expanded"), "false");
  assert.equal((await sheet.boundingBox()).y, start);
  await grip.tap();
  await page.waitForTimeout(380);
  assert.equal(await grip.getAttribute("aria-expanded"), "true", "轻点拖柄仍能展开");
  await grip.tap();
  await page.waitForTimeout(380);
  assert.equal((await sheet.boundingBox()).y, start);
  await touch.detach();
  await ta.fill("第一行\n".repeat(100));
  await ta.evaluate(t => {
    t.blur();
    const b = t.closest(".pa-sheet-body");
    b.scrollTop = 460;
    const y = b.getBoundingClientRect().bottom - 70;
    window.tapY = y - t.getBoundingClientRect().top;
    t.dispatchEvent(new PointerEvent("pointerdown", { clientY: y }));
    t.focus({ preventScroll: true });
  });
  const resize = async (height, offsetTop) => {
    await page.evaluate(([height, offsetTop]) => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: offsetTop }
      });
      visualViewport.dispatchEvent(new Event("resize"));
    }, [height, offsetTop]);
    await page.waitForTimeout(230);
  };
  if (native) await page.setViewportSize({ width: 390, height: 333 });
  await resize(native ? 202 : 333, native ? 80 : 0);
  const root = page.locator("#mcd-root");
  assert.equal((await root.boundingBox()).height, native ? 333 : 844);
  assert.equal((await sheet.boundingBox()).y, 0, "写正文时用满安全区内高度");
  const point = await ta.evaluate(t => {
    const b = t.closest(".pa-sheet-body").getBoundingClientRect();
    const css = getComputedStyle(t);
    const top = b.top + parseFloat(css.paddingTop);
    const y = top + window.tapY - t.scrollTop;
    return { y, top, bottom: b.bottom - parseFloat(css.scrollPaddingBottom), edge: b.bottom };
  });
  assert.ok(point.y >= point.top && point.y <= point.bottom, JSON.stringify(point));
  assert.ok(await sheet.locator(".pa-sheet-actions").isHidden());
  assert.ok(await sheet.locator(".pa-sheet-head").isHidden());
  const done = await sheet.locator(".pa-writing-done").boundingBox();
  assert.ok(done && done.y >= 0 && done.y + done.height <= point.top && point.edge >= 332 && point.edge - point.bottom >= 16);
  if (native) {
    for (const name of ["--pa-sat", "--pa-sab"])
      assert.equal(await root.evaluate((r, k) => getComputedStyle(r).getPropertyValue(k).trim(), name), "0px");
  } else {
    const counts = await root.evaluate(async r => {
      let reads = 0, writes = 0;
      const rect = r.getBoundingClientRect;
      r.getBoundingClientRect = function () { reads++; return rect.call(this); };
      const observer = new MutationObserver(list => { writes += list.length; });
      observer.observe(r, { attributes: true, attributeFilter: ["style"] });
      for (let i = 1; i <= 18; ++i) {
        Object.defineProperty(visualViewport, "offsetTop", { configurable: true, value: i * 5 });
        visualViewport.dispatchEvent(new Event("scroll"));
        await new Promise(requestAnimationFrame);
      }
      observer.disconnect();
      delete r.getBoundingClientRect;
      return { reads, writes };
    });
    assert.deepEqual(counts, { reads: 0, writes: 0 });
    assert.equal((await sheet.boundingBox()).y - 90, 0);
    console.log("18 次平移", counts);
  }
  const manual = await ta.evaluate(t => {
    t.scrollTop = 380;
    const offset = t.scrollTop;
    t.blur();
    return offset;
  });
  await page.waitForTimeout(720);
  assert.equal((await sheet.boundingBox()).y, start + (native ? 0 : 90), "失焦后等待键盘落下");
  if (native) await page.setViewportSize({ width: 390, height: 844 });
  else await resize(780, 45);
  await resize(844, 480);
  assert.equal((await sheet.boundingBox()).y, start);
  const restored = await ta.evaluate(t => t.closest(".pa-sheet-body").getBoundingClientRect().top - t.getBoundingClientRect().top);
  assert.ok(Math.abs(restored - manual) <= 1, JSON.stringify({restored, manual}));
  if (!native) await page.evaluate(() => { delete visualViewport.height; delete visualViewport.offsetTop; });
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const button = await sheet.locator(".pa-sheet-actions .pa-btn-primary").boundingBox();
    assert.ok(button.y >= 0 && button.y + button.height <= height + 1, JSON.stringify(button));
  }
  // 惯性滚动后的触屏有时只有 pointerdown/up，没有 click。拖出、长按、取消都不能触发补点。
  const button = sheet.locator(".pa-sheet-actions .pa-btn-primary");
  const gesture = kind => button.evaluate(async (b, kind) => {
    const rect = b.getBoundingClientRect();
    const fire = (type, dx = 0) => b.dispatchEvent(new PointerEvent(type, {
      pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true,
      clientX: rect.x + rect.width / 2 + dx, clientY: rect.y + rect.height / 2
    }));
    fire("pointerdown");
    if (kind === "move") fire("pointermove", 20);
    if (kind === "hold") await new Promise(resolve => setTimeout(resolve, 500));
    if (kind === "cancel") fire("pointercancel");
    fire("pointerup");
    if (kind === "click") b.click();
  }, kind);
  await button.evaluate(b => {
    window.saveClicks = 0;
    b.addEventListener("click", () => window.saveClicks++);
  });
  for (const kind of ["move", "hold", "cancel"]) {
    await gesture(kind);
    await page.waitForTimeout(440);
    assert.equal(await page.evaluate(() => window.saveClicks), 0, kind);
  }
  await gesture(native ? "click" : "tap");
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.saveClicks), 1);
  await sheet.waitFor({ state: "detached", timeout: 3000 });
  assert.deepEqual(errors, []);
  console.log(native ? "TT 2.5.1" : "浏览器", { start, point, manual });
  await page.close();
}
try {
  await test(false);
  await test(true);
} finally { await browser.close(); }
