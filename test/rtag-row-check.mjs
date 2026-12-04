// 2.15.11 回复页「匹配标签」：必需标签填了当前对话没用到的标签时，提示放到下一行，
// 输入框和上面两行一样占满标签右边、右边对齐，标签名不被截断，提示不伸出卡片
import { chromium } from "playwright";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const errs = [];
for (const width of [390, 320]) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
  await page.evaluate(() => {
    const s = window.SillyTavern.getContext().extensionSettings;
    const name = window.__mock.live.preset_settings_openai;
    s.mcdonalds = { ...(s.mcdonalds || {}), replyGuard: { [name]: { bodyTag: "content", thinkingTag: "", requiredTags: ["lxs_status"], enabled: false, autoFix: false } } };
    window.__mcdonalds.open("check");
  });
  await page.waitForTimeout(300);
  await page.click('.pa-subnav [data-tab="reply"]');
  await page.waitForSelector('.pa-rtag-req [data-r="unused"]:not([hidden])');
  await page.waitForTimeout(200);
  const m = await page.$eval(".pa-rtags", (card) => {
    const cr = card.getBoundingClientRect();
    const rows = [...card.querySelectorAll(".pa-rt-row")].map((r) => {
      const i = r.querySelector("input").getBoundingClientRect(), rr = r.getBoundingClientRect();
      return { right: Math.round(i.right), top: Math.round(i.top - rr.top), clipped: r.querySelector("input").scrollWidth > r.querySelector("input").clientWidth };
    });
    const hint = card.querySelector('.pa-rtag-req [data-r="unused"]').getBoundingClientRect();
    const inp = card.querySelector(".pa-rtag-req input").getBoundingClientRect();
    return { rows, hintBelow: hint.top >= inp.bottom, hintInside: hint.right <= cr.right && hint.left >= cr.left };
  });
  const [a, b, c] = m.rows;
  assert.ok(Math.abs(c.right - a.right) <= 1 && Math.abs(c.right - b.right) <= 1, `${width}px：必需标签输入框右边和上面两行对齐 ${JSON.stringify(m.rows)}`);
  assert.ok(Math.abs(c.top - b.top) <= 1, `${width}px：必需标签输入框和上面一样在行里的位置`);
  assert.ok(!c.clipped, `${width}px：标签名没有被截断`);
  assert.ok(m.hintBelow && m.hintInside, `${width}px：没用到的提示在输入框下面、不伸出卡片`);
  await page.screenshot({ path: S + `rtag-row-${width}.png` });
  await page.close();
}
assert.deepStrictEqual(errs, [], "没有页面错误");
await browser.close();
console.log("rtag-row-check ok");
