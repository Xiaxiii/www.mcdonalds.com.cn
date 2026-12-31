// 两行虚拟密钥。仅在测试页面中编辑，不读取真实凭据，也不提交表单。
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 402, height: 812 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(process.env.PA_TEST_URL || "http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(() => {
    const keys = ["a", "b"].map(id => ({ id, name: id, model: "demo", models: ["demo"] }));
    window.SillyTavern.getContext().extensionSettings.mcdonalds = {
      sites: [{ id: "dummy", name: "两组测试", source: "custom", url: "https://example.invalid/v1", model: "demo", keys, keyId: "b" }]
    };
    window.__mcdonalds.open("conn");
    const style = document.getElementById("mcd-style");
    style.textContent = style.textContent.replaceAll("@supports (-webkit-touch-callout: none)", "@supports (display: flex)");
  });
  await page.locator('[data-a=edit][aria-label*="两组测试"]:visible').first().click({ timeout: 5000 });
  const field = page.locator(".pa-sheet .pa-key-val").nth(1);
  await field.waitFor({ timeout: 5000 });
  await page.waitForTimeout(350);
  const viewport = async (height, offsetTop) => {
    await page.evaluate(([height, offsetTop]) => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: offsetTop }
      });
      visualViewport.dispatchEvent(new Event("resize"));
    }, [height, offsetTop]);
    await page.waitForTimeout(260);
  };
  const read = (target = field) => target.evaluate(t => {
    const box = t.closest(".pa-sheet-body");
    const area = box.getBoundingClientRect(), r = t.getBoundingClientRect(), pan = visualViewport.offsetTop;
    return { focused: document.activeElement === t, scroll: box.scrollTop,
      y: r.top - pan, above: r.top - area.top, below: area.bottom - r.bottom,
      background: document.querySelector(".pa-shell").getBoundingClientRect().top - pan };
  });
  await field.tap();
  await viewport(410, 118);
  await field.evaluate(t => {
    const box = t.closest(".pa-sheet-body");
    box.scrollTop += t.getBoundingClientRect().top - box.getBoundingClientRect().top - 62;
  });
  await page.waitForTimeout(100);
  const p1 = await read();
  // 模拟键盘候选栏出现后浏览器延迟把弹窗滚回第一项，可视区高度并未改变。
  await field.evaluate(t => { t.closest(".pa-sheet-body").scrollTop = 0; });
  await viewport(410, 5);
  const p2 = await read();
  console.log({p1, p2});
  for (const state of [p1, p2]) assert.ok(state.focused && state.above >= -1 && state.below >= -1);
  assert.ok(Math.abs(p1.y - p2.y) <= 2, "键盘平移后密钥行保持可见位置");
  assert.ok(Math.abs(p1.background - p2.background) <= 2, "弹窗背后不跳动");
  // 手动下拉到顶部不抢回位置，重新输入才露出当前框。
  await field.evaluate(t => {
    const box = t.closest(".pa-sheet-body");
    box.dispatchEvent(new Event("touchmove"));
    box.scrollTop = 0;
  });
  await page.waitForTimeout(200);
  assert.equal((await read()).scroll, 0);
  await page.keyboard.type("test-only");
  await page.waitForTimeout(200);
  assert.ok((await read()).below >= -1, "再次输入时回到当前框");
  await viewport(321, 83);
  const small = await read();
  assert.ok(small.focused && small.above >= -1 && small.below >= -1);
  assert.equal(await field.inputValue(), "test-only");
  const first = page.locator(".pa-sheet .pa-key-val").first();
  for (const target of [first, field]) {
    await target.evaluate(t => t.focus({ preventScroll: true }));
    await page.waitForTimeout(100);
    await target.evaluate(t => { t.closest(".pa-sheet-body").scrollTop = 0; });
    await page.waitForTimeout(200);
    const state = await read(target);
    assert.ok(state.focused && state.above >= -1 && state.below >= -1, "切换密钥后只跟随当前框");
  }
  await field.blur();
  await viewport(812, 0);
  assert.equal(await page.locator(".pa-shell").evaluate(t => t.style.translate), "");
  assert.ok(await field.isVisible());
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
