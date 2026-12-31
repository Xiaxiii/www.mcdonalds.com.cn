// 用 Chromium 跑 iOS 专用样式和可视区变化，真机的系统缩放行为另测。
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
  await page.locator(".pa-list .pa-ghead .pa-gname").first().click();
  await page.locator(".pa-list .pa-row:not(.pa-sep):visible .pa-name").first().tap();
  const ta = page.locator(".pa-sheet-edit .pa-edit-text");
  await ta.waitFor();
  await page.waitForTimeout(400);
  const fonts = await ta.evaluate(t => {
    const root = document.getElementById("mcd-root");
    const sheet = t.closest(".pa-sheet");
    const name = sheet.querySelector("[data-f=name]");
    const results = [];
    const size = el => {
      const cs = getComputedStyle(el);
      return +(parseFloat(cs.fontSize) * (parseFloat(cs.zoom) || 1)).toFixed(2);
    };
    for (const locked of [false, true]) {
      root.classList.toggle("pa-nozoom", locked);
      for (const k of [.85, 1, 1.25, 1.6]) {
        root.style.setProperty("--pa-k", k);
        results.push([size(root), size(name), size(t)]);
      }
    }
    root.classList.remove("pa-nozoom");
    root.style.setProperty("--pa-k", ".85");
    return results;
  });
  console.log("面板、名称、正文的显示字号", fonts);
  await ta.fill("长正文。".repeat(650));
  await page.waitForTimeout(250);
  const resize = async (height, offsetTop) => {
    await page.evaluate(([height, offsetTop]) => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: offsetTop }
      });
      visualViewport.dispatchEvent(new Event("resize"));
    }, [height, offsetTop]);
    await page.waitForTimeout(180);
  };
  const measure = () => ta.evaluate(t => {
    const box = t.closest(".pa-sheet-body"), sheet = t.closest(".pa-sheet");
    const body = box.getBoundingClientRect(), r = t.getBoundingClientRect();
    const offset = visualViewport.offsetTop;
    const css = getComputedStyle(t), zoom = parseFloat(css.zoom) || 1;
    const above = parseFloat(css.paddingTop) * zoom, below = (parseFloat(css.scrollPaddingBottom) || 0) * zoom;
    return {
      top: sheet.getBoundingClientRect().top - offset,
      body: body.height, row: parseFloat(css.lineHeight) * zoom, above, below,
      endSpace: parseFloat(css.paddingBottom) * zoom - below,
      innerScroll: t.scrollHeight - t.clientHeight,
      visible: Math.round(r.height - above - below),
      bottom: body.bottom - offset,
      sheetEnd: sheet.getBoundingClientRect().bottom - offset,
      fade: css.maskImage.includes("linear-gradient"),
      glass: ["::before", "::after"].every(side => {
        const layer = getComputedStyle(box, side);
        return layer.pointerEvents === "none" && layer.backdropFilter.includes("blur(");
      }),
      scroll: box.scrollTop, overflow: box.scrollWidth - box.clientWidth
    };
  });
  await ta.evaluate(t => {
    t.closest(".pa-sheet-body").scrollTop = 0;
    t.focus({ preventScroll: true });
  });
  const start = await measure();
  assert.equal(start.top, 24);
  assert.ok(await page.locator(".pa-sheet-edit .pa-writing-done").isHidden());
  await resize(352, 93);
  const open = await measure();
  await resize(305, 122);
  const short = await measure();
  await resize(352, 93);
  const again = await measure();
  console.log({ start, open, short, again });
  for (const [base, name, content] of fonts) {
    assert.ok(Math.abs(name - base) < .1 && Math.abs(content - base) < .1, "字号跟随面板");
  }
  for (const g of [open, short, again]) {
    assert.ok(Math.abs(g.top) <= 1, "书写时切换候选栏上沿保持原位");
    assert.ok(g.overflow <= 1 && g.innerScroll > 0 && g.scroll === 0, "键盘弹出后仅正文框可以滚动");
    assert.ok(g.above >= 47 && g.below >= 15 && g.visible >= g.body - 65 - g.row, "上下边缘留白");
    assert.ok(Math.abs(g.endSpace - g.row) < 1, "文末在渐隐区上方另留一行可滚动空间");
    assert.ok(g.fade && g.glass, "上下边缘渐隐模糊，不截获手势");
    assert.ok(g.sheetEnd > g.bottom + 50, "背景延续到可视区下方");
    assert.ok(Math.abs(g.visible - Math.round(g.visible / g.row) * g.row) <= 1, "正文恰好显示整数行");
  }
  assert.ok(open.visible >= 275 && short.visible >= 225 && open.bottom <= 352.5 && short.bottom <= 305.5);
  await ta.evaluate(t => t.blur());
  await resize(812, 0);
  const closed = await measure();
  assert.equal(closed.top, start.top);
  assert.ok(!closed.fade && !closed.glass, "收起键盘后不保留边缘模糊");
  assert.ok(await page.locator(".pa-sheet-edit .pa-sheet-actions").isVisible());
  assert.ok(Math.abs(closed.scroll - again.scroll) <= 1, "收起键盘不回跳到最初位置");
  // 移动到文末再换行，确保整行都能看到，且不会在中文选词期间滚动。
  await ta.focus();
  await resize(353, 0);
  for (const [y, direction] of [[14, -1], [344, 1]]) {
    const before = await ta.evaluate(t => { t.scrollTop = 480; return t.scrollTop; });
    await page.touchscreen.tap(88, y);
    await page.waitForTimeout(200);
    const after = await ta.evaluate(t => t.scrollTop);
    assert.ok((after - before) * direction > 10, "轻点模糊区时光标回到清晰区 " + JSON.stringify({y,before,after}));
  }
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("这是最后一行");
  await page.waitForTimeout(350);
  assert.ok(await ta.evaluate(t => t.value.endsWith("这是最后一行") &&
    t.scrollTop + t.clientHeight >= t.scrollHeight - 2), "文末换行没有被底部裁掉");
  const composing = await ta.evaluate(t => {
    t.dispatchEvent(new CompositionEvent("compositionstart"));
    t.scrollTop = t.scrollHeight - t.clientHeight - 6;
    return t.scrollTop;
  });
  await page.waitForTimeout(300);
  assert.equal(await ta.evaluate(t => t.scrollTop), composing, "选词中保持原位置");
  await ta.evaluate(t => { t.dispatchEvent(new CompositionEvent("compositionend")); t.blur(); });
  await resize(812, 0);
  for (const scale of [.85, 1.6]) {
    await ta.evaluate((t, scale) => {
      t.closest("#mcd-root").style.setProperty("--pa-k", scale);
    }, scale);
    await page.waitForTimeout(180);
    const end = await ta.evaluate(t => {
      const box = t.closest(".pa-sheet-body");
      box.scrollTop = box.scrollHeight;
      return {
        clipped: t.scrollHeight - t.clientHeight,
        below: t.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
      };
    });
    assert.ok(end.clipped <= 2 && end.below <= 1, "长文末行未被遮挡 " + JSON.stringify(end));
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
