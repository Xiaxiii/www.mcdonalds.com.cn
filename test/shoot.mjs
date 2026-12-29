import { chromium } from "playwright";
import { choose } from "./choose.mjs";
const theme = process.argv[2] || "follow";
const out = (n) => `test/shots/${theme}-${n}.png`;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
await page.route("**/test/site/local/*.json", (r) => r.fulfill({ json: null }));
await page.route("**/favicon.ico", (r) => r.fulfill({ status: 204 }));
await page.goto(process.env.PA_TEST_URL || "http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await page.evaluate((theme) => {
  const m = window.__mock;
  const prompts = ["细雨", "初雪"].map((name, i) => ({
    identifier: "weather-" + i, name, role: "system",
    content: `<${name}>天气变化要符合时间和地点，注意描写远处的光线、街道上的声音和行人的反应。</${name}>`
  }));
  m.names.unshift("天气示例");
  m.presets.unshift({ prompts, prompt_order: [{ character_id: 100001, order: prompts.map(({ identifier }) => ({ identifier, enabled: true })) }], extensions: {} });
  window.SillyTavern.getContext().extensionSettings.mcdonalds = { theme, sutureLayout: "split" };
  window.__mcdonalds.open();
}, theme);
await page.waitForTimeout(400);
await page.screenshot({ path: out("1-organize") });
// 缝合页
await page.evaluate(() => window.__mcdonalds.open("suture"));
await page.waitForTimeout(300);
await choose(page, ".pa-src-name", "天气示例");
await page.waitForTimeout(300);
await page.screenshot({ path: out("2-suture") });
for (const id of ["weather-0", "weather-1"]) await page.click(`.pa-src-list [data-id="${id}"] .pa-name`);
await page.locator(".pa-dst-list .pa-row .pa-name").first().click();
await page.waitForTimeout(200);
await page.screenshot({ path: out("3-suture-picked") });
// 拖动分隔条
const sp = await page.locator(".pa-splitter:visible").boundingBox();
await page.mouse.move(sp.x + sp.width / 2, sp.y + sp.height / 2); await page.mouse.down(); await page.mouse.move(sp.x + sp.width / 2, sp.y - 160, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(200);
await page.screenshot({ path: out("4-suture-dragged") });
await page.click('[data-st="go"]');
await page.waitForTimeout(500);
await page.click(".pa-review [data-g=hook-all]");
await page.screenshot({ path: out("5-review"), fullPage: false });
await page.evaluate(() => document.querySelector(".pa-sheet-body").scrollTop = 520);
await page.waitForTimeout(100);
await page.screenshot({ path: out("6-review-scrolled") });
await page.click(".pa-sheet-actions .pa-btn-primary");
await page.waitForFunction(() => window.__mock.presets[1].prompts.some((p) => /初雪/.test(p.name)));
const check = await page.evaluate(() => {
  const z = window.__mock.presets[1];
  const cot = z.prompts.find((p) => p.name === "✨思维链：推演")?.content || "";
  return { saved: window.__saved || 0, hasEntry: z.prompts.some((p) => /初雪/.test(p.name)), cotLine: cot.split("\n").find((l) => /初雪/.test(l)) || null };
});
console.log("E2E:", JSON.stringify(check));
await page.screenshot({ path: out("7-after-stitch") });
await page.evaluate(() => window.__mcdonalds.open("cot"));
await page.waitForTimeout(400);
await page.screenshot({ path: out("9-cot") });
await page.evaluate(() => window.__mcdonalds.open("more", "look"));
await page.waitForTimeout(300);
await page.screenshot({ path: out("10-more") });

await page.waitForTimeout(200);
await page.screenshot({ path: out("11-look") });
console.log(errors.join("\n") || "no errors");
await browser.close();
