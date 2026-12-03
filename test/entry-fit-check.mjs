// 2.15.9 编辑条目（世界书、预设）：正文框打开后字体晚到、框变窄，字重新折行，框要跟着重量，末尾几行不能被裁掉
import { chromium } from "playwright";
import assert from "node:assert";
const S = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
const long = Array.from({ length: 60 }, (_, i) => `第 ${i + 1} 行：港口常年起雾，码头在东边，夜里有灯笼，末班车 23:40。`).join("\n");
await page.evaluate(async (long) => {
  const wi = await import("/test/site/scripts/world-info.js");
  wi.world_names.push("长书");
  globalThis.__wiStore["长书"] = { entries: { 0: { uid: 0, comment: "长条目", content: long, key: [], constant: true, position: 0, order: 100, disable: false, displayIndex: 0 } } };
}, long);
const clip = (sheet) => page.$eval(`${sheet} .pa-edit-text`, (t) => t.scrollHeight - t.clientHeight);
// 模拟网络字体到了：字变宽、折行变多；酒馆里中文字体按字分片下载，每片下完都会发 loadingdone
const reflow = () => page.evaluate(() => {
  const st = document.createElement("style");
  st.id = "late-font";
  st.textContent = ".pa-edit-text { font-size: 1.25em !important; letter-spacing: .3em !important; }";
  document.head.append(st);
  document.fonts.dispatchEvent(new Event("loadingdone"));
});
const unflow = () => page.evaluate(() => document.getElementById("late-font")?.remove());

// 世界书条目
await page.evaluate(() => window.__mcdonalds.open("preset"));
await page.waitForTimeout(300);
await page.click('.pa-subnav [data-tab="books"]');
await page.waitForTimeout(400);
await page.click('.pa-bk-row[data-book="长书"] .pa-name');
await page.waitForSelector(".pa-wbe-row");
await page.click('.pa-wbe-row[data-uid="0"]');
await page.waitForSelector(".pa-sheet-wbentry");
await page.waitForTimeout(500);
assert.ok(await clip(".pa-sheet-wbentry") <= 2, "打开时正文框装下全部正文");
await reflow();
await page.waitForTimeout(200);
assert.ok(await clip(".pa-sheet-wbentry") <= 2, "字体晚到、折行变多后正文框跟着增高");
await page.$eval(".pa-sheet-wbentry .pa-sheet-body", (b) => { b.scrollTop = b.scrollHeight; });
await page.waitForTimeout(150);
const lastVisible = await page.$eval(".pa-sheet-wbentry", (sh) => {
  const ta = sh.querySelector(".pa-edit-text"), body = sh.querySelector(".pa-sheet-body");
  return ta.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 1;
});
assert.ok(lastVisible, "滚到底能看到正文最后一行");
await page.screenshot({ path: S + "entry-fit-wb.png" });
// 插入位置不是「按深度」时，下拉框和上面的框一样宽（隐藏的深度、角色两格不留空隙）
const posGap = await page.$eval(".pa-sheet-wbentry", (sh) => {
  const pos = sh.querySelector("[data-w=position]").getBoundingClientRect(), ord = sh.querySelector("[data-w=order]").getBoundingClientRect();
  return Math.round(ord.right - pos.right);
});
assert.ok(Math.abs(posGap) <= 1, `插入位置下拉框右边和上面对齐（差 ${posGap}px）`);
await unflow();
await page.setViewportSize({ width: 300, height: 844 });
await page.waitForTimeout(500);
assert.ok(await clip(".pa-sheet-wbentry") <= 2, "窗口变窄后正文框跟着增高");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await page.locator(".pa-sheet-wbentry .pa-sheet-actions .pa-btn", { hasText: "取消" }).click();
await page.waitForTimeout(400);

// 预设条目
await page.evaluate(() => window.__mcdonalds.open("organize"));
await page.waitForTimeout(500);
await page.locator(".pa-list .pa-ghead .pa-gname").first().click();
await page.waitForTimeout(300);
await page.evaluate(() => {
  const r = [...document.querySelectorAll(".pa-list .pa-row:not(.pa-sep)")].find((x) => x.offsetParent && !x.querySelector(".pa-chip-dim"));
  r.querySelector("[data-act=peek]").click();
});
await page.waitForSelector(".pa-sheet-edit [data-f=content]");
await page.fill(".pa-sheet-edit [data-f=content]", long);
await page.waitForTimeout(200);
assert.ok(await clip(".pa-sheet-edit") <= 2, "预设条目：正文框装下全部正文");
await reflow();
await page.waitForTimeout(200);
assert.ok(await clip(".pa-sheet-edit") <= 2, "预设条目：字体晚到后正文框跟着增高");
await unflow();
await page.setViewportSize({ width: 300, height: 844 });
await page.waitForTimeout(500);
assert.ok(await clip(".pa-sheet-edit") <= 2, "预设条目：窗口变窄后正文框跟着增高");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
// 展开正文：短正文时正文框撑满弹窗剩下的高度
await page.fill(".pa-sheet-edit [data-f=content]", "短正文");
await page.waitForTimeout(150);
const h0 = await page.$eval(".pa-sheet-edit .pa-edit-text", (t) => t.getBoundingClientRect().height);
await page.click(".pa-sheet-edit .pa-expand");
await page.waitForTimeout(400);
const fill = await page.$eval(".pa-sheet-edit", (sh) => {
  const t = sh.querySelector(".pa-edit-text").getBoundingClientRect(), b = sh.querySelector(".pa-sheet-body").getBoundingClientRect();
  return { h: t.height, gap: Math.round(b.bottom - t.bottom) };
});
assert.ok(fill.h > h0 + 100 && fill.gap <= 24, `展开后正文框撑满弹窗：${JSON.stringify({ h0, ...fill })}`);
await page.click(".pa-sheet-edit .pa-expand");
await page.waitForTimeout(300);
await page.locator(".pa-sheet-edit .pa-sheet-actions .pa-btn", { hasText: "取消" }).click();
await page.waitForTimeout(400);

// 正则：查找、替换为框窗口变窄后也跟着增高
await page.evaluate(() => {
  const live = window.__mock.live;
  live.extensions = { ...(live.extensions || {}), regex_scripts: [{ id: "long1", scriptName: "长正则", findRegex: "<details>[\\s\\S]*?</details>".repeat(20), replaceString: "<p>$1</p>\n".repeat(30), placement: [2], disabled: false }] };
});
await page.evaluate(() => window.__mcdonalds.open("preset"));
await page.waitForTimeout(300);
await page.click('.pa-subnav [data-tab="rx"]');
await page.waitForTimeout(500);
await page.getByText("长正则", { exact: true }).first().click();
await page.waitForSelector(".pa-sheet .pa-rx-ta");
await page.waitForTimeout(400);
const rxClip = () => page.$$eval(".pa-sheet .pa-rx-ta", (ts) => Math.max(...ts.map((t) => t.scrollHeight - t.clientHeight)));
assert.ok(await rxClip() <= 2, "正则：打开时查找、替换为框装下全部内容");
await page.setViewportSize({ width: 300, height: 844 });
await page.waitForTimeout(500);
assert.ok(await rxClip() <= 2, "正则：窗口变窄后框跟着增高");

assert.deepStrictEqual(errs, [], "没有页面错误");
await browser.close();
console.log("entry-fit-check ok");
