// 2.15.13 编辑方案顶部「和现在不一样」：只列出不同的几项；「用现在的覆盖」一次更新条目开关和勾选的人设、API 并保存；
// 去掉勾选的项不动；一样时不显示；方案没记的人设、API 不列出
import { chromium } from "playwright";
import assert from "node:assert";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await page.evaluate(() => {
  const c = window.SillyTavern.getContext();
  c.characters = [{ name: "沈砚", avatar: "shen.png" }]; c.characterId = "0";
  const m = window.__mock, live = m.live;
  const order = (live.prompt_order?.find((x) => x.character_id === 100001) || live.prompt_order?.[0])?.order || [];
  const states = {}; order.forEach((o, i) => { states[o.identifier] = i < 3 ? o.enabled === false : o.enabled !== false; });
  const conn = { siteId: "v", model: "gemini-4-argon", source: "custom", url: "https://v.example/v1" };
  c.extensionSettings.mcdonalds = {
    sites: [{ id: "v", name: "vertex逆", source: "custom", url: "https://v.example/v1", model: "gemini-4-argon", models: ["gemini-4-argon"] }],
    schemes: [
      { id: "a", name: "全不同", preset: m.names[m.names.length - 1], scope: "all", states, groupStates: {}, charKey: "shen.png", persona: "old.png", personaName: "旧人设", conn, siteId: "v" },
      { id: "b", name: "留着API", preset: m.names[m.names.length - 1], scope: "all", states: { ...states }, groupStates: {}, charKey: "shen.png", conn, siteId: "v" },
      { id: "c", name: "没记", preset: m.names[m.names.length - 1], scope: "all", states: {}, groupStates: {}, charKey: "shen.png" }
    ]
  };
  window.__mcdonalds.open("more", "schemes");
});
await page.waitForTimeout(600);
const top = ".pa-sheet-mask:not(.pa-out)";
const S = (id) => page.evaluate((id) => window.SillyTavern.getContext().extensionSettings.mcdonalds.schemes.find((x) => x.id === id), id);
const open = async (n) => { await page.locator(".pa-srow", { hasText: n }).locator("[data-a=edit]").click(); await page.waitForTimeout(500); };
const card = () => page.locator(`${top} .pa-sync`);

// 1) 全不同：条目开关、人设、API 都列出；点一下覆盖并关窗
await open("全不同");
const text = await card().innerText();
assert.match(text, /条目开关\s*3 处不同/);
assert.match(text, /人设[\s\S]*旧人设[\s\S]*→ 我/);
assert.match(text, /API[\s\S]*vertex逆[\s\S]*→ example\.com · claude-x/);
const box = await card().boundingBox(), name = await page.locator(`${top} [data-f=name]`).boundingBox();
assert.ok(box.y < name.y, "在表单最上面");
await page.click(`${top} [data-f=sync]`);
await page.waitForTimeout(500);
assert.equal(await page.locator(top).count(), 0, "覆盖后关窗");
let s = await S("a");
assert.equal(s.persona, "u.png");
assert.equal(s.conn.url, "https://example.com/v1");
await open("全不同");
assert.equal(await card().count(), 0, "和现在一样时不显示");
await page.keyboard.press("Escape"); await page.waitForTimeout(400);

// 2) 去掉 API 的勾：条目开关更新，API 不动
await open("留着API");
await page.uncheck(`${top} [data-sync=api]`);
await page.click(`${top} [data-f=sync]`);
await page.waitForTimeout(500);
s = await S("b");
assert.equal(s.conn.url, "https://v.example/v1", "去掉勾选的 API 不动");
await open("留着API");
assert.doesNotMatch(await card().innerText(), /条目开关/, "条目开关已更新");
await page.keyboard.press("Escape"); await page.waitForTimeout(400);

// 3) 方案没记人设和 API：不列出
await open("没记");
assert.equal(await card().count(), 0, "没记的人设、API 不算不同");
assert.deepStrictEqual(errs, [], "没有页面错误");
await browser.close();
console.log("scheme-sync-check ok");
