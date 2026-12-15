// 清理页其他几项（角色卡、世界书、本地备份）+ 日落海岸配色。用法同 clean-check.mjs
// 2.15.1 清理页改版：顶部分「总览 / 本地备份 / 最近删除」；角色卡、世界书在总览「其他检查」里，点「查看」在弹窗里处理；
// 删除改为长按，按满直接删，不弹确认框，世界书进「最近删除」。扩展数据的清理视图在新版里没有入口，这里暂不检查
import { chromium } from "playwright";
import assert from "node:assert";
import { forwardPanelToasts, holdPress } from "./choose.mjs";
const S = new URL("./shots/", import.meta.url).pathname;
const exe = process.env.PW_CHROME || undefined;
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const deleted = [];
const charGets = [];
await page.route("**/api/characters/get", (r) => {
  const a = r.request().postDataJSON().avatar_url;
  charGets.push(a);
  const base = { name: "姜泰温", avatar: a, data: { description: "高中生", personality: "冷", scenario: "", first_mes: "你好", mes_example: "", tags: [] } };
  if (a === "jiang1.png") { base.data.description = "大学生"; base.data.first_mes = "嗨"; }
  r.fulfill({ json: base });
});
await page.route("**/api/characters/delete", (r) => { deleted.push(r.request().postDataJSON()); r.fulfill({ status: 200, body: "" }); });
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await forwardPanelToasts(page);
await page.evaluate(() => {
  const c = window.SillyTavern.getContext();
  c.getRequestHeaders = () => ({ "Content-Type": "application/json" });
  c.characters = [
    { name: "姜泰温", avatar: "jiang.png", shallow: true, data_size: 5000, date_last_chat: Date.now() - 864e5, chat_size: 120000 },
    { name: "姜泰温", avatar: "jiang1.png", shallow: true, data_size: 5000, date_last_chat: 0 },
    { name: "Julian", avatar: "julian.png", shallow: true, data_size: 3000 }
  ];
  c.characterId = 0;
  c.getCharacters = async () => { c.characters = c.characters.filter((x) => !window.__delChars?.includes(x.avatar)); };
  window.__mcdonalds.open("more");
});
await page.waitForTimeout(300);
await page.click('[data-m="clean"]'); await page.waitForTimeout(300);
const top = ".pa-sheet-mask:not(.pa-out)";
const ks = `${top} .mdl-kind-sheet`;
const kindText = () => page.$eval(ks, (x) => x.innerText);
const closeKind = async () => { await page.locator(`${top} .pa-sheet-actions .pa-btn`, { hasText: "完成" }).click(); await page.waitForTimeout(300); };
const trash = () => page.evaluate(() => JSON.parse(localStorage.getItem("mcd_recent_deleted_v1") || "[]").map((x) => `${x.kind}:${x.name}`));

// 角色卡：总览写明同名几组，点「查看」打开
await page.waitForFunction(() => /1 组同名/.test(document.querySelector('[data-mc="char-note"]')?.textContent || ""));
await page.click('[data-mc-act="view-char"]');
await page.waitForSelector(ks);
let txt = await kindText();
assert.match(txt, /同名 1 组/);
await page.waitForFunction((q) => document.querySelector(q)?.innerText.includes("不同之处"), ks, { timeout: 5000 });
assert.match(await kindText(), /不同之处：描述、开场白/, "按需加载的角色卡向服务器读取完整内容后逐项比较");
assert.deepEqual(charGets.sort(), ["jiang.png", "jiang1.png"]);
assert.ok(await page.$eval(`${ks} input[data-k="jiang.png"]`, (x) => x.disabled), "正在聊天的不能勾选");
await page.screenshot({ path: S + "m-2-char.png" });
// 忽略：这一组不再提示；「重新检测」后重新出现（1.9.0）
await page.click(`${ks} [data-x="ignore"]`); await page.waitForTimeout(150);
assert.match(await kindText(), /同名的都已忽略/); assert.ok(!(await page.$(`${ks} input[data-k="jiang1.png"]`)), "忽略后不再列出");
await page.click(`${ks} [data-x="recheck"]`); await page.waitForTimeout(250);
assert.match(await kindText(), /同名 1 组/, "重新检测后再次提示");
await page.waitForTimeout(300);
assert.equal(charGets.length, 4, "重新检测会重新读取内容");
// 删除（保留聊天记录）：不可恢复，长按 1.8 秒
await page.click(`${ks} input[data-k="jiang1.png"]`); await page.waitForTimeout(100);
await page.evaluate(() => { window.__delChars = ["jiang1.png"]; });
await page.click(`${ks} [data-x="del"]`); await page.waitForTimeout(250);
assert.deepEqual(deleted, [], "轻点删除不删");
await holdPress(page, page.locator(`${ks} [data-x="del"]`));
await page.waitForTimeout(300);
assert.deepEqual(deleted, [{ avatar_url: "jiang1.png", delete_chats: false }]);
assert.match(await kindText(), /没有同名/);
await closeKind();
assert.match(await page.$eval('[data-mc="char-note"]', (x) => x.textContent), /无同名角色/, "删完总览跟着更新");
console.log("✓ 角色卡：总览点「查看」比较同名卡，可忽略、重新检测，长按删除");

// 世界书：复制一本相同的、加一本空的
// 已删除角色卡留下的：「X's Lorebook」X 不在；带 originalData 且对不上；已删角色的附加世界书。现有角色的不算
await page.evaluate(() => {
  const s = globalThis.__wiStore, e = { 1: { uid: 1, comment: "c", content: "设定", key: ["k"] } };
  s["Alice's Lorebook"] = { entries: structuredClone(e) };
  s["Julian's Lorebook"] = { entries: { 1: { uid: 1, comment: "jl", content: "Julian", key: ["jl"] } } };
  s["旧卡世界书"] = { entries: { 1: { uid: 1, comment: "o", content: "旧卡", key: ["o"] } }, originalData: { name: "旧卡世界书", entries: [] } };
  s["姜泰温世界书"] = { entries: { 1: { uid: 1, comment: "j", content: "姜", key: ["j"] } }, originalData: { name: "姜泰温", entries: [] } };
  s["附加残留"] = { entries: { 1: { uid: 1, comment: "a", content: "附加", key: ["a"] } } };
  s["附加在用"] = { entries: { 1: { uid: 1, comment: "b", content: "附加2", key: ["b"] } } };
});
await page.evaluate(async () => {
  const m = await import("/test/site/scripts/world-info.js");
  m.world_info.charLore = [{ name: "gone", extraBooks: ["附加残留"] }, { name: "julian", extraBooks: ["附加在用"] }];
});
await page.evaluate(() => { const s = globalThis.__wiStore; s["示例世界书-副本"] = structuredClone(s["示例世界书"]); s["空的"] = { entries: {} }; });
await page.evaluate(async () => { const m = await import("/test/site/scripts/world-info.js"); m.world_names.push("示例世界书-副本", "空的", "Alice's Lorebook", "Julian's Lorebook", "旧卡世界书", "姜泰温世界书", "附加残留", "附加在用"); });
// 总览里先快速检查，发现重复、空书后点「查看」
await page.evaluate(async () => {
  const wi = await import("/test/site/scripts/world-info.js");
  const book = "Rose's Lorebook";
  wi.world_names.push(book);
  globalThis.__wiStore[book] = { entries: { 1: { uid: 1, comment: "Rose", content: "玫瑰", key: ["Rose"] } } };
  window.SillyTavern.getContext().extensionSettings.mcdonalds.schemes.push({ id: "keep", name: "保留", preset: window.__mock.names[0], world: { char: { extra: [book] } } });
});
await page.click('[data-mc-act="check-world"]');
await page.waitForSelector('[data-mc="world-btn"][data-mc-act="view-world"]:not([hidden])', { timeout: 10000 });
assert.match(await page.$eval('[data-mc="world-note"]', (x) => x.textContent), /1 本重复[\s\S]*本空书/);
await page.click('[data-mc-act="view-world"]');
await page.waitForSelector(ks);
await page.click(`${ks} [data-x="scan"]`);
await page.waitForFunction((q) => document.querySelector(q)?.innerText.includes("重新检查"), ks, { timeout: 10000 });
txt = await kindText();
assert.match(txt, /条目完全相同（1 组）/); assert.match(txt, /全局启用/); assert.match(txt, /没有条目的世界书（\d）/);
assert.match(txt, /已删除角色卡留下的（3）/);
const leftNames = await page.$$eval(`${ks} .pa-ck-left input[data-k]`, (xs) => xs.map((x) => x.dataset.k).sort());
assert.deepEqual(leftNames, ["Alice's Lorebook", "旧卡世界书", "附加残留"].sort(), "现有角色的、附加在现有角色上的不算");
assert.match(await page.$eval(`${ks} .pa-ck-left`, (x) => x.innerText), /原角色「Alice」/);
await page.click(`${ks} [data-x="pickleft"]`); await page.waitForTimeout(100);
assert.match(txt, /方案「保留」/);
assert.equal(await page.locator(`${ks} input[data-k="Rose's Lorebook"]`).isChecked(), false);
assert.equal(await page.$$eval(`${ks} .pa-ck-left input:checked`, (xs) => xs.length), 3, "一键勾选残留");
assert.equal(await page.$(`${ks} [data-x="pickleft"]`), null, "都勾上后按钮消失");
for (const k of leftNames) await page.click(`${ks} .pa-ck-left input[data-k="${k}"]`);
await page.waitForTimeout(100);
await page.screenshot({ path: S + "m-3-world.png" });
const wbHas = (n) => page.evaluate(async (n) => (await import("/test/site/scripts/world-info.js")).world_names.includes(n), n);
// 轻点不删；长按删除，删掉的进「最近删除」
await page.click(`${ks} input[data-k="示例世界书-副本"]`); await page.waitForTimeout(100);
assert.equal(await page.$eval(`${ks} [data-x="del"]`, (x) => x.textContent), "删除");
await page.click(`${ks} [data-x="del"]`); await page.waitForTimeout(250);
assert.ok(await wbHas("示例世界书-副本"), "轻点删除不删");
await holdPress(page, page.locator(`${ks} [data-x="del"]`));
assert.ok(!(await wbHas("示例世界书-副本")));
assert.ok((await trash()).includes("world:示例世界书-副本"), "删掉的世界书进「最近删除」");
await page.click(`${ks} input[data-k="空的"]`); await page.waitForTimeout(100);
await holdPress(page, page.locator(`${ks} [data-x="del"]`));
assert.ok(!(await wbHas("空的")));
// 2.6.3 酒馆的 deleteWorldInfo 返回 false（它的名单里没有这本书）：改用接口删；本来就不在了也算删掉；失败的合成一条提示
await page.evaluate(async () => {
  window.__toasts = [];
  window.toastr = Object.fromEntries(["success", "info", "warning", "error"].map((k) => [k, (m) => window.__toasts.push(`${k}:${m}`)]));
  const m = await import("/test/site/scripts/world-info.js");
  for (const n of ["Alice's Lorebook", "附加残留"]) m.world_names.splice(m.world_names.indexOf(n), 1);
});
let delCalls = 0;
await page.route("**/api/worldinfo/delete", (r) => { delCalls++; const n = JSON.parse(r.request().postData()).name; r.fulfill(n === "附加残留" ? { status: 500, body: `World info file ${n}.json doesn't exist.` } : { status: 200, body: "ok" }); });
await page.click(`${ks} input[data-k="Alice's Lorebook"]`); await page.waitForTimeout(100);
await page.click(`${ks} input[data-k="附加残留"]`); await page.waitForTimeout(100);
await holdPress(page, page.locator(`${ks} [data-x="del"]`));
await page.waitForTimeout(300);
const wbToasts = await page.evaluate(() => window.__toasts.splice(0));
assert.equal(delCalls, 2, "两本都改用接口删");
assert.ok(!wbToasts.some((t) => t.startsWith("error:")), wbToasts.join("|"));
assert.ok(wbToasts.some((t) => t.startsWith("success:已删除 2 本世界书")), wbToasts.join("|"));
await page.unroute("**/api/worldinfo/delete");
await closeKind();
console.log("✓ 世界书：总览检查后点「查看」，找出重复、空书、已删角色留下的；长按删除进「最近删除」");

// 本地备份
await page.evaluate(async () => { for (let i = 0; i < 5; i++) await new Promise((res, rej) => { const rq = indexedDB.open("mcdonalds", 2); rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains("backups")) d.createObjectStore("backups", { keyPath: "id", autoIncrement: true }).createIndex("preset", "preset"); if (!d.objectStoreNames.contains("assets")) d.createObjectStore("assets"); }; rq.onerror = () => rej(rq.error); rq.onsuccess = () => { const t = rq.result.transaction("backups", "readwrite"); t.objectStore("backups").add({ preset: "P1", reason: "x", time: i, data: { prompts: ["z".repeat(1000)] } }); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); }; }); });
await page.click('[data-top="local"]'); await page.waitForTimeout(600);
const local = ".mdl-clean .mdl-clean-sub";
assert.match(await page.$eval(local, (x) => x.innerText), /本地备份\n5 份 · /); // 2.14.0 备份统计改为「本地备份 / N 份 · 大小」
await page.screenshot({ path: S + "m-4-local.png" });
// 2.4.2：保留份数、立即精简、自动备份开关
assert.ok(await page.$eval('[data-x="trim"]', (x) => x.disabled), "没超出默认 10 份时不能精简");
assert.equal(await page.locator('[data-bk="dec"]').count(), 0, "自动备份设置默认折起");
await page.click('.pa-bk-head b'); await page.waitForTimeout(300);
for (let i = 0; i < 7; i++) await page.click('[data-bk="dec"]');
assert.equal(await page.$eval('[data-bk="n"]', (x) => x.value), "3");
assert.equal(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.backupMax), 3);
await page.fill('[data-bk="n"]', "99"); await page.press('[data-bk="n"]', "Tab"); await page.waitForTimeout(100);
assert.equal(await page.$eval('[data-bk="n"]', (x) => x.value), "30", "上限 30");
await page.fill('[data-bk="n"]', "3"); await page.press('[data-bk="n"]', "Tab"); await page.waitForTimeout(100);
// 精简不可恢复：按钮写明超出几份，长按 1.8 秒执行
assert.equal((await page.$eval('[data-x="trim"]', (x) => x.textContent)).trim(), "精简超出 (2)");
await holdPress(page, page.locator('[data-x="trim"]'));
await page.waitForTimeout(800);
assert.match(await page.$eval(local, (x) => x.innerText), /本地备份\n3 份 · /);
await page.screenshot({ path: S + "m-4b-local-trim.png" });
await page.click(".pa-bk-set .pa-switch"); await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.autoBackup), false);
assert.match(await page.$eval(".pa-bk-set", (x) => x.innerText), /已关闭/);
assert.ok(await page.$eval('[data-bk="n"]', (x) => x.disabled), "关闭后份数不能改");
await page.screenshot({ path: S + "m-4c-local-off.png" });
await page.click(".pa-bk-set .pa-switch"); await page.waitForTimeout(150);
console.log("✓ 本地备份：保留份数、长按精简、自动备份开关");
// 回到总览
await page.click('[data-top="overview"]'); await page.waitForTimeout(300);
assert.ok(await page.locator(".mdl-clean .mdl-verdict").isVisible());
// 日落海岸
await page.click('[data-m="look"]'); await page.click('[data-theme-id="dusk"]'); await page.waitForTimeout(200);
await page.screenshot({ path: S + "m-5-dusk.png" });
await page.evaluate(() => window.__mcdonalds.open("organize")); await page.waitForTimeout(300);
await page.screenshot({ path: S + "m-6-dusk-organize.png" });
assert.deepEqual(errs, []);
console.log("清理其他几项检查全部通过");
await browser.close();
