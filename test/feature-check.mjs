// 1.8.0 新功能的端到端检查：新建、复制、编辑角色和位置，已选清单，设置框改名，站点模型，缝进世界书后撤销。
// 用法同 clean-check.mjs
import { chromium } from "playwright";
import { choose, chooseSrcType, chooseDstType, expandAll, organizeTool, holdPress } from "./choose.mjs";
import assert from "node:assert";
const exe = process.env.PW_CHROME || undefined;
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1024, height: 1000 } });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
const ok = (m) => console.log("✓", m);
const live = () => page.evaluate(() => window.__mock.live.prompts);

// 1) 新建条目：2.14.0 在底部胶囊里填名称，再点列表里的条目，放在它后面；编辑角色、插入位置、深度，点保存才写进去
await page.evaluate(() => window.__mcdonalds.open("organize"));
await page.waitForTimeout(400);
await expandAll(page); await page.waitForTimeout(200);
const firstId = await page.locator(".pa-list .pa-row").first().getAttribute("data-id");
await organizeTool(page, "newentry"); await page.waitForTimeout(200);
await page.fill("[data-page=organize] .pa-createpill .pa-create-in", "测试新条目");
await page.locator(".pa-list .pa-row").first().click(); await page.waitForTimeout(400);
// 2.7.2 宽屏在右侧编辑栏里编辑
assert.equal(await page.$eval(".pa-editpane-head b", (x) => x.textContent), "测试新条目");
await page.fill(".pa-editpane [data-f=content]", "新条目的正文");
await page.check('.pa-editpane [data-f=role][value="user"]');
await page.check('.pa-editpane [data-f=pos][value="1"]');
await page.fill(".pa-editpane [data-f=depth]", "2");
await page.click('.pa-editpane [data-ep="save"]'); await page.waitForTimeout(800);
await page.click('.pa-editpane [data-ep="close"]');
const made = (await live()).find((p) => p.name === "测试新条目");
assert.ok(made, "新条目已保存");
assert.equal(made.content, "新条目的正文");
assert.equal(made.role, "user");
assert.equal(made.injection_position, 1);
assert.equal(made.injection_depth, 2);
const order = await page.evaluate(() => window.__mock.live.prompt_order.find((o) => Number(o.character_id) === 100001).order.map((o) => o.identifier));
assert.equal(order[order.indexOf(firstId) + 1], made.identifier, "放在点选的条目后面");
ok("新建条目，编辑角色和插入位置");

// 1b) 搜索：先列名称、标签、分组名匹配的；只在正文里出现的要点开才列，并显示正文里匹配的那一句
await page.click('[data-tool="search"]').catch(() => {});
await page.fill(".pa-find", "文风");
await page.waitForTimeout(300);
let sum = await page.$eval(".pa-qsum", (x) => x.textContent);
assert.match(sum, /分组名匹配 \d+ 条/);
assert.match(sum, /正文里还有 \d+ 条/);
assert.equal(await page.locator(".pa-list .pa-hitline").count(), 0, "默认不列只在正文里出现的");
await page.click(".pa-qsum [data-act=qbody]"); await page.waitForTimeout(200);
assert.ok(await page.locator(".pa-list .pa-hitline").count() > 0, "点开后列出，并显示正文出处");
assert.match(await page.locator(".pa-list .pa-hitline").first().textContent(), /^正文：.*文风/);
await page.fill(".pa-find", ""); await page.waitForTimeout(200);
await page.click('[data-tool="search"]').catch(() => {});
ok("搜索分名称和正文两层");

// 2) 复制：副本放在原条目后面
await page.locator(".pa-list .pa-row", { hasText: "测试新条目" }).first().click();
await page.click('[data-sel="more"]'); // 2.14.0「复制」收在多选胶囊的「更多」里
await page.locator(".pa-sheet-mask:not(.pa-out) .pa-pick-item", { hasText: "复制" }).click(); await page.waitForTimeout(800);
const copy = (await live()).find((p) => p.name === "测试新条目（副本）");
assert.ok(copy && copy.content === "新条目的正文" && copy.identifier !== made.identifier);
ok("复制条目");

// 3) 缝合：已选清单里可以逐条去掉；新建分组在目标列表里
await page.evaluate(() => window.__mcdonalds.open("suture")); await page.waitForTimeout(400);
await page.locator(".pa-src-list .pa-ghead").first().click(); await page.waitForTimeout(150);
const rows = page.locator(".pa-src-list .pa-row:visible");
await rows.nth(0).click(); await rows.nth(1).click(); await page.waitForTimeout(150);
assert.match(await page.$eval(".pa-picked-n", (x) => x.textContent), /已选 2 条/);
await page.click(".pa-picked-n"); await page.waitForTimeout(200);
await page.locator(".pa-picked-row button").first().click(); await page.waitForTimeout(150);
assert.equal(await page.locator(".pa-picked-row").count(), 1);
await page.click(".pa-sheet-actions .pa-btn-primary"); await page.waitForTimeout(200);
assert.match(await page.$eval(".pa-picked-n", (x) => x.textContent), /已选 1 条/);
assert.equal(await page.locator(".pa-pane [data-st=newgroup]:visible").count(), 1); // 2.13.0 新建分组在目标栏搜索旁
ok("已选清单逐条去掉；新建分组在目标列表里");

// 4) 缝进世界书后可以撤销
await chooseDstType(page, "world"); await page.waitForTimeout(400);
await choose(page, ".pa-dst-wb", "示例世界书"); await page.waitForTimeout(400);
const wbCount = () => page.evaluate(async () => Object.keys((await import("/test/site/scripts/world-info.js")).loadWorldInfo ? (await (await import("/test/site/scripts/world-info.js")).loadWorldInfo("示例世界书")).entries : {}).length);
const n0 = await wbCount();
await page.locator(".pa-dst-list .pa-row").first().click(); await page.waitForTimeout(150);
await page.click('[data-st="go"]'); await page.waitForTimeout(500);
await page.click(".pa-sheet-actions .pa-btn-primary"); await page.waitForTimeout(800);
assert.equal(await wbCount(), n0 + 1);
assert.ok(await page.isVisible('[data-st="wbundo"]'));
// 2.15.1 起「撤销」是长按按钮，按满直接撤销，不弹确认框；轻点不撤销
await page.click('[data-st="wbundo"]'); await page.waitForTimeout(200);
assert.equal(await wbCount(), n0 + 1, "轻点撤销不撤销");
await holdPress(page, page.locator('[data-st="wbundo"]')); await page.waitForTimeout(400);
assert.equal(await wbCount(), n0, "撤销后条目数恢复");
ok("缝进世界书后撤销");

// 5) 2.11.5 站点模型跟随当前模型：酒馆里换了模型，使用中站点记的模型一起改，不再另行提示
await page.evaluate(() => {
  document.body.insertAdjacentHTML("beforeend", '<select id="model_custom_select"><option value="m-a">m-a</option><option value="m-b">m-b</option></select><input id="custom_model_id">');
  const s = window.SillyTavern.getContext().extensionSettings.mcdonalds;
  s.sites = [{ id: "s1", name: "中转A", source: "custom", url: "https://example.com/v1", model: "m-a", models: [] }];
  s.activeSiteId = "s1";
  window.__mock.live.custom_model = "m-b";
});
await page.click('.pa-tabs [data-nav="conn"]'); await page.waitForTimeout(400);
assert.equal(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].model), "m-b");
assert.equal(await page.locator(".pa-live-diff").count(), 0, "不再显示「站点记的是」");
ok("站点模型跟随当前模型");
// 酒馆切换预设时读入预设里存的模型：这期间不跟随；切完后在酒馆里换模型照常跟随
await page.evaluate(async () => {
  const ev = window.SillyTavern.getContext().eventSource;
  await ev.emit("oai_before", {});
  window.__mock.live.custom_model = "m-preset";
  await ev.emit("cc_model_changed", "m-preset");
  await ev.emit("oai_after");
});
assert.equal(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].model), "m-b", "切换预设读入的模型不写进站点");
await page.waitForTimeout(2200);
await page.evaluate(() => { window.__mock.live.custom_model = "m-a"; return window.SillyTavern.getContext().eventSource.emit("cc_model_changed", "m-a"); });
assert.equal(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].model), "m-a");
ok("切换预设读入预设模型时不跟随，之后换模型照常跟随");

// 6) 设置框改名：在行内改，不弹浏览器输入框
await page.click(".pa-close"); await page.waitForTimeout(200);
await page.click("#mcd-settings .inline-drawer-toggle");
await page.click('#mcd-settings [data-a="rename"]'); await page.waitForTimeout(100);
await page.fill("#mcd-settings .pa-set-input", "我的麦当劳");
await page.keyboard.press("Enter"); await page.waitForTimeout(150);
assert.equal(await page.$eval("#mcd-settings .pa-set-namerow .pa-appname", (x) => x.textContent), "我的麦当劳");
assert.equal(await page.$eval("#mcd-menu-entry .pa-appname", (x) => x.textContent), "我的麦当劳");
await page.click('#mcd-settings [data-a="rename"]'); await page.waitForTimeout(100);
await page.fill("#mcd-settings .pa-set-input", "");
await page.click('#mcd-settings [data-a="rename-ok"]'); await page.waitForTimeout(150);
assert.equal(await page.$eval("#mcd-menu-entry .pa-appname", (x) => x.textContent), "麦当劳", "留空恢复默认");
ok("设置框行内改名，留空恢复默认");

assert.deepEqual(errs, []);
console.log("新功能检查全部通过");
await browser.close();
