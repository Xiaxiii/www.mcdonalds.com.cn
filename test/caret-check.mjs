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
    window.__mcdonalds.open("organize");
    const style = document.getElementById("mcd-style");
    style.textContent = style.textContent.replaceAll("@supports (-webkit-touch-callout: none)", "@supports (display: flex)");
  });
  const resize = async (height, offsetTop) => {
    await page.evaluate(([height, offsetTop]) => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: offsetTop }
      });
      visualViewport.dispatchEvent(new Event("resize"));
    }, [height, offsetTop]);
    await page.waitForTimeout(300);
  };
  // 面板内的普通输入框。模拟 Safari 只缩可视区，页面高度不变。
  const list = page.locator(".pa-scroll.pa-list:visible").first();
  await list.evaluate(b => {
    const field = document.createElement("input");
    field.className = "pa-input";
    field.id = "caret-test-field";
    b.append(field);
    b.scrollTop = b.scrollHeight;
    field.focus({preventScroll:true});
  });
  await resize(348, 72);
  const main = await page.locator("#caret-test-field").evaluate(t => {
    const r = t.getBoundingClientRect();
    return { top: r.top - visualViewport.offsetTop, bottom: r.bottom - visualViewport.offsetTop };
  });
  console.log("普通输入框", main);
  await page.locator("#caret-test-field").evaluate(t => { t.blur(); t.remove(); });
  await resize(812, 0);
  await list.evaluate(b => { b.scrollTop = 0; });
  await page.locator(".pa-list .pa-ghead .pa-gname").first().click();
  await page.locator(".pa-list .pa-row:not(.pa-sep):visible .pa-name").first().tap();
  const ta = page.locator(".pa-sheet-edit .pa-edit-text");
  await ta.waitFor();
  await page.waitForTimeout(400);
  const lines = Array.from({length: 100}, (_, i) => "段落 " + i);
  await ta.fill(lines.join("\n"));
  await resize(353, 0);
  const position = async () => ta.evaluate(t => {
    const css = getComputedStyle(t), row = parseFloat(css.lineHeight);
    const line = t.value.slice(0, t.selectionStart).split("\n").length - 1;
    const top = line * row - t.scrollTop;
    const height = t.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.scrollPaddingBottom);
    return { top, below: height - top - row, row, line, height, outer: t.closest(".pa-sheet-body").scrollTop };
  });
  // 中途换段，模拟浏览器仅将光标移到原生边界，未避开底部模糊区域。
  await ta.evaluate(t => {
    const css = getComputedStyle(t);
    const i = t.value.indexOf("段落 50");
    t.setSelectionRange(i, i);
    t.scrollTop = parseFloat(css.paddingTop) + 51 * parseFloat(css.lineHeight) - t.clientHeight + 2;
    t.dispatchEvent(new Event("input", {bubbles: true}));
  });
  await page.waitForTimeout(350);
  const middle = await position();
  await resize(262, 109);
  const smaller = await position();
  console.log({middle, smaller});
  assert.ok(main.top >= 0 && main.bottom <= 348, "普通输入框在键盘上方");
  for (const result of [middle,smaller]) {
    assert.ok(result.top >= -1 && result.below >= result.row - 1 && !result.outer, "当前行完整可见");
  }
  // 用原生 scrollHeight 减去已知的尾部行数，独立验证中文自动换行后的光标位置。
  await ta.fill("长段落包含中文和 English 123，自动折行。".repeat(60) + "\n当前段\n" + lines.join("\n"));
  const measure = () => ta.evaluate((t) => {
    const css = getComputedStyle(t), row = parseFloat(css.lineHeight);
    const end = t.scrollHeight - parseFloat(css.paddingBottom) - 100 * row - t.scrollTop;
    return { below: t.clientHeight - parseFloat(css.scrollPaddingBottom) - end, row };
  });
  await ta.evaluate(t => {
    const css = getComputedStyle(t), start = t.value.indexOf("当前段");
    t.setSelectionRange(start, start);
    t.scrollTop = t.scrollHeight - parseFloat(css.paddingBottom) - 100 * parseFloat(css.lineHeight) - t.clientHeight;
    t.dispatchEvent(new CompositionEvent("compositionstart"));
    t.dispatchEvent(new InputEvent("input", { isComposing: true, bubbles: true }));
  });
  await page.waitForTimeout(180);
  assert.ok((await measure()).below < 0, "选词期间不抢滚动");
  await ta.evaluate(t => t.dispatchEvent(new CompositionEvent("compositionend")));
  await page.waitForTimeout(250);
  const wrapped = await measure();
  console.log("自动折行", wrapped);
  assert.ok(Math.abs(wrapped.below - wrapped.row) <= 2, "中文选词结束后当前行回到清晰区域");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
