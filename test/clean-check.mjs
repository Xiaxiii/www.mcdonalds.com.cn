// 清理页（可清理项、全部预设、旧归档恢复）和加载体检的端到端检查
// 2.15.1 清理页改版：总览列出「可清理项」，默认全选（2.15.15 起方案在用的不勾），清理后进「最近删除」；不再新建归档，旧版留下的归档仍可恢复，套用方案时自动恢复
// 用法：在仓库根目录起静态服务（python3 -m http.server 8765）；node test/clean-check.mjs
import { chromium } from "playwright";
import { gzipSync } from "node:zlib";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const exe = process.env.PW_CHROME || undefined;
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
// 模拟酒馆服务器：用户文件、预设保存/删除
const files = new Map(), calls = { del: [], save: [], fdel: [] };
await page.route("**/api/files/delete", (r) => { const p = r.request().postDataJSON().path; calls.fdel.push(p); files.delete(p); r.fulfill({ status: 200, body: "" }); });
await page.route("**/user/files/**", (r) => {
  const k = decodeURIComponent(new URL(r.request().url()).pathname).replace(/^.*?(user\/files\/)/, "$1");
  const b = files.get(k);
  b ? r.fulfill({ body: b, contentType: "application/gzip" }) : r.fulfill({ status: 404 });
});
await page.route("**/api/presets/delete", (r) => { calls.del.push(r.request().postDataJSON()); r.fulfill({ status: 200, body: "" }); });
await page.route("**/api/presets/save", (r) => { const b = r.request().postDataJSON(); calls.save.push(b); r.fulfill({ json: { name: b.name } }); });
// 旧版留下的两份归档：一份有方案用着
const archived = (name) => ({ prompts: [{ identifier: "x", name: "归档条目", content: `${name}的内容，足够长，可以算指纹。` }], prompt_order: [] });
files.set("user/files/pa-preset-1.json.gz", gzipSync(JSON.stringify(archived("旧归档"))));
files.set("user/files/pa-preset-2.json.gz", gzipSync(JSON.stringify(archived("另一份"))));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });

// 加几个「可清理」的预设：旧版本、完全相同的两份；再加一个方案用着旧版本
await page.evaluate(() => {
  const m = window.__mock;
  const zsx = m.presets[m.names.length - 1];
  const old = structuredClone(zsx);
  old.prompts = old.prompts.slice(0, Math.floor(old.prompts.length * 0.8));
  const twin = { prompts: [{ identifier: "a", name: "甲", content: "双人成行的第一条，内容足够长，可以算指纹。" }, { identifier: "b", name: "乙", content: "双人成行的第二条，内容足够长，可以算指纹。" }], prompt_order: [] };
  m.names.push("【众生相】Claude-Lite-v1.7", "双人成行 V6.0", "双人成行 V6.0(1)", "独立的小预设");
  m.presets.push(old, twin, structuredClone(twin), { prompts: [{ identifier: "z", content: "完全不同的内容，独立存在，不该被标记。" }] });
  // 让预设列表像酒馆一样是同一个对象（删除后能看到变化）
  const c = window.SillyTavern.getContext();
  const base = c.getPresetManager();
  const map = Object.fromEntries(m.names.map((n, i) => [n, i]));
  c.getPresetManager = () => ({ ...base, getPresetList: () => ({ presets: m.presets, preset_names: map }) });
  c.getRequestHeaders = () => ({ "Content-Type": "application/json" });
  c.extensionSettings.mcdonalds = {
    schemes: [{ id: "s1", name: "旧文风", preset: "【众生相】Claude-Lite-v1.7", scope: "all", states: {}, groupStates: {} },
      { id: "s2", name: "归档方案", preset: "旧归档预设", scope: "all", states: {}, groupStates: {} }],
    archive: [{ name: "旧归档预设", path: "user/files/pa-preset-1.json.gz", gz: true, at: Date.now() - 864e5, size: 300 },
      { name: "另一份归档", path: "user/files/pa-preset-2.json.gz", gz: true, at: Date.now() - 864e5, size: 300 }]
  };
  window.__mcdonalds.open("more");
});
await page.waitForTimeout(300);
await page.click('[data-m="clean"]');
const rowSel = '[data-mc="clean-list"] .mdl-check-row';
await page.waitForSelector(rowSel);
await page.waitForTimeout(300);
// 可清理项：旧版本、重复的一份；写明原因；首次扫描默认全选，方案在用的除外（2.15.15）
const rows = await page.$$eval(rowSel, (xs) => xs.map((x) => ({ name: x.querySelector(".mdl-row-name").textContent, why: x.querySelector(".mdl-row-sub").textContent, on: x.querySelector("input").checked })));
console.log(rows.map((r) => `${r.name} | ${r.why}`).join("\n"));
assert.deepEqual(rows.map((r) => r.name).sort(), ["【众生相】Claude-Lite-v1.7", "双人成行 V6.0(1)"].sort(), "可清理：旧版本 + 重复的一份");
assert.match(rows.find((r) => r.name.startsWith("【众生相】")).why, /有新版/);
assert.match(rows.find((r) => r.name === "双人成行 V6.0(1)").why, /与「双人成行 V6\.0」完全相同/);
assert.match(rows.find((r) => r.name.startsWith("【众生相】")).why, /方案「旧文风」在用/, "方案用着的预设写明谁在用");
assert.deepEqual(rows.map((r) => [r.name, r.on]).sort(), [["【众生相】Claude-Lite-v1.7", false], ["双人成行 V6.0(1)", true]].sort(), "默认勾选没人用的，方案在用的不勾");
assert.match(await page.$eval('[data-mc="clean-btn"]', (x) => x.textContent), /^清理所选 1 项/);
await page.click('[data-mc-act="toggle-all"]');
assert.match(await page.$eval('[data-mc="clean-btn"]', (x) => x.textContent), /^清理所选 2 项/, "全选连在用的也勾上");
await page.click('[data-mc-act="toggle-all"]');
assert.equal(await page.$eval('[data-mc="clean-btn"]', (x) => x.textContent), "请先勾选清理项");
await page.click(`${rowSel}:has-text("双人成行") input`);
assert.match(await page.$eval('[data-mc="clean-btn"]', (x) => x.textContent), /^清理所选 1 项/);
await page.screenshot({ path: S + "c-1-suggest.png" });
// 全部预设：展开后每份一行，当前用的标出来
await page.click('[data-mc="det-presets"] > summary');
await page.waitForTimeout(400);
const all = await page.$$eval('[data-mc="preset-list"] .mdl-preset-row', (xs) => xs.map((x) => x.innerText));
assert.equal(all.length, await page.evaluate(() => window.__mock.names.length), "全部预设每份一行");
assert.equal(all.filter((x) => /当前使用/.test(x)).length, 1, "当前预设标「当前使用」");
// 只清重复的那份（旧版本有方案用着，留着）
await page.click('[data-mc-act="clean-sel"]');
await page.waitForFunction(() => /已清理 1 项/.test(document.querySelector('[data-mc="sub"]')?.textContent || ""), null, { timeout: 10000 });
assert.deepEqual(calls.del.map((x) => x.name), ["双人成行 V6.0(1)"], "删了重复的那份");
const names1 = await page.evaluate(() => Object.keys(window.SillyTavern.getContext().getPresetManager().getPresetList().preset_names));
assert.ok(!names1.includes("双人成行 V6.0(1)") && names1.includes("【众生相】Claude-Lite-v1.7"));
assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("mcd_recent_deleted_v1") || "[]").some((x) => x.kind === "preset" && x.name === "双人成行 V6.0(1)")), "清掉的进「最近删除」");
await page.screenshot({ path: S + "c-2-cleaned.png" });
console.log("✓ 可清理项写明原因、默认全选；全部预设标出当前；清理进「最近删除」");

// 套用方案 → 自动从旧归档恢复
await page.click('.pa-tabs [data-nav="more"]'); await page.click('.pa-subnav [data-m="schemes"]');
await page.waitForTimeout(200);
const card = page.locator(".pa-srow", { hasText: "归档方案" });
assert.match(await card.innerText(), /已归档/);
await card.locator('[data-a="apply"]').click();
await page.waitForTimeout(1200);
assert.equal(calls.save.length, 1, "套用方案时恢复了归档");
assert.equal(calls.save[0].name, "旧归档预设");
assert.ok(Array.isArray(calls.save[0].preset.prompts), "恢复的是完整预设");
assert.ok(!files.has("user/files/pa-preset-1.json.gz"), "恢复后归档文件删除");
// 在清理页「查看已归档」里恢复另一份
await page.click('.pa-tabs [data-nav="more"]');
await page.click('[data-m="clean"]');
await page.waitForTimeout(300);
if (!(await page.$eval('[data-mc="det-presets"]', (x) => x.open))) await page.click('[data-mc="det-presets"] > summary');
await page.waitForTimeout(400);
assert.match(await page.$eval('[data-mc-act="view-arch"]', (x) => x.textContent), /查看已归档（1）/);
await page.click('[data-mc-act="view-arch"]');
await page.locator('.pa-sheet-mask:not(.pa-out) [data-arch="restore"]').click();
await page.waitForTimeout(800);
assert.equal(calls.save.length, 2);
assert.equal(calls.save[1].name, "另一份归档");
assert.equal(files.size, 0);
const names2 = await page.evaluate(() => Object.keys(window.SillyTavern.getContext().getPresetManager().getPresetList().preset_names));
assert.ok(names2.includes("旧归档预设") && names2.includes("另一份归档"));
await page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-actions .pa-btn", { hasText: "关闭" }).click();
await page.waitForTimeout(300);
console.log("✓ 旧版留下的归档：套用方案时自动恢复，也可在「查看已归档」里恢复");

// 加载体检：模拟用户那次打开的请求记录
await page.evaluate(() => {
  const E = (name, start, dur, size, rs, extra) => ({ name: location.origin + name, startTime: start, duration: dur, requestStart: start + 20, transferSize: size, encodedBodySize: size, decodedBodySize: size * 4, responseStart: rs ?? start + 500, responseEnd: start + dur, initiatorType: "fetch", workerStart: 0, ...extra });
  const list = [
    E("/api/plugins/baibaoku/v1/settings/fast-get", 1200, 34600, 11.2 * 1048576, 3000),
    E("/api/characters/all", 2500, 20500, 2.7 * 1048576, 4000),
    E("/api/characters/get", 9000, 7000, 200000, 15000),
    E("/scripts/extensions/third-party/JS-Slash-Runner/dist/index.js", 1500, 9000, 900000, 2000),
    ...Array.from({ length: 8 }, (_, i) => E(`/thumbnail?type=avatar&file=秘密角色${i}.png`, 30000, 25600 - i * 100, 300, 55000)),
    E("/api/plugins/baibaoku/v1/settings/fast-save", 60000, 15600, 330, 75000),
    { name: "https://cdn.example.net/lib.js", startTime: 800, duration: 2400, requestStart: 0, responseStart: 0, responseEnd: 3200, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0, initiatorType: "script", workerStart: 0 }
  ];
  const orig = performance.getEntriesByType.bind(performance);
  performance.getEntriesByType = (t) => t === "resource" ? list : orig(t);
  globalThis.__mcdTiming.readyAt = 85100;
});
await page.click('[data-m="health"]');
const hp = page.locator("[data-page=health]");
await page.waitForFunction(() => /\d/.test(document.querySelector('[data-page=health] [data-mh="val-data"]')?.textContent || ""));
assert.equal(await hp.locator('[data-mh="val-startup"]').innerText(), "85.1 秒");
await hp.locator('[data-mh="det-startup"] > summary').click(); await page.waitForTimeout(400);
const st = await hp.locator('[data-mh="body-startup"]').innerText();
assert.match(st, /全部角色列表/); assert.match(st, /单张角色详情/);
assert.match(st, /头像与背景 ×8/);
assert.match(st, /外部网站（1 笔）/);
assert.doesNotMatch(await hp.innerText(), /秘密角色/, "页面不显示角色文件名");
await page.screenshot({ path: S + "c-5-health.png", fullPage: false });
// 口径说明：测不到的写明
await hp.locator('[data-h="about"]').click(); await page.waitForTimeout(300);
const about = await page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet").innerText();
assert.match(about, /聊天可操作.*没有记录/);
assert.match(about, /跨域限制，拿不到体积/);
await page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-actions .pa-btn", { hasText: "知道了" }).click(); await page.waitForTimeout(300);
// 导出报告（脱敏）
const rd = page.waitForEvent("download");
await hp.locator('[data-h="export"]').click();
const rep = JSON.parse(await (await import("node:fs")).promises.readFile(await (await rd).path(), "utf8"));
assert.equal(rep.format, "mcdonalds-diagnostics/1");
assert.equal(rep.timing.chatInteractive, null);
assert.ok(rep.categories.some((c) => c.cat === "settings" && c.providers["柏宝库"] === 1));
assert.ok(!JSON.stringify(rep).includes("秘密角色"), "报告不含角色文件名");
// 前往清理
await hp.locator('[data-mh="det-data"] > summary').click(); await page.waitForTimeout(400);
await hp.locator('[data-h="clean"]').click();
await page.waitForTimeout(300);
assert.ok(await page.$eval('[data-m="clean"]', (b) => b.classList.contains("on")));
console.log("✓ 体检：启动瀑布图按类别列出，口径说明写明测不到的，导出报告脱敏，可前往清理");

// 玫瑰芋泥
await page.click('[data-m="look"]');
await page.click('[data-theme-id="taro"]');
await page.waitForTimeout(200);
await page.screenshot({ path: S + "c-7-taro.png" });
await page.click('[data-m="clean"]');
await page.waitForTimeout(200);
await page.screenshot({ path: S + "c-8-taro-clean.png" });
await page.evaluate(() => window.__mcdonalds.open("organize"));
await page.waitForTimeout(300);
await page.screenshot({ path: S + "c-9-taro-organize.png" });
assert.deepEqual(errs, []);
console.log("清理与体检检查全部通过");
await browser.close();
