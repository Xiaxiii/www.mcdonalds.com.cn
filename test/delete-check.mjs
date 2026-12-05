// 删除入口（2.12.15）：预设、世界书、正则都在搜索旁放垃圾桶，多选删除（正在用的预设不能删）；世界书条目页书名旁的垃圾桶删这一本。删前可下载备份。
// 用法：在仓库根目录 bash test/run-browser.sh
import { chromium } from "playwright";
import assert from "node:assert";
import { fileURLToPath } from "node:url";
import { forwardPanelToasts, holdPress } from "./choose.mjs";
const S = fileURLToPath(new URL("./shots/", import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const deleted = [];
await page.route("**/api/presets/delete", async (r) => { deleted.push(JSON.parse(r.request().postData()).name); await r.fulfill({ status: 200, body: "{}" }); });
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
await forwardPanelToasts(page);
const top = ".pa-sheet-mask:not(.pa-out)";
await page.evaluate(() => {
  window.__toasts = [];
  // 无头 Chromium 会把中文文件名换成「download」，这里记下请求的文件名
  window.__dl = []; const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); return click.call(this); };
  window.toastr = Object.fromEntries(["success", "info", "warning", "error"].map((k) => [k, (m) => { window.__toasts.push(`${k}:${m}`); return { on() {} }; }]));
  // 和酒馆一样：预设名称表是同一个对象（测试页默认每次按名字数组重新生成）
  const m = window.__mock, ctx = window.SillyTavern.getContext(), pm0 = ctx.getPresetManager();
  const P = (id, name) => ({ identifier: id, name, content: "正文", role: "system" });
  m.names.push("旧预设"); m.presets.push({ prompts: [P("a", "开头")], prompt_order: [{ character_id: 100001, order: [{ identifier: "a", enabled: true }] }] });
  const pn = Object.fromEntries(m.names.map((n, i) => [n, i]));
  ctx.getPresetManager = () => ({ ...pm0, getPresetList: () => ({ presets: m.presets, preset_names: pn }) });
  ctx.extensionSettings.regex = [{ id: "g1", scriptName: "去掉多余空行", findRegex: "/\\n{3,}/g", replaceString: "\\n\\n", placement: [2], disabled: false }, { id: "g2", scriptName: "状态栏美化", findRegex: "/<status>/g", replaceString: "", placement: [2], disabled: false }];
});
const toasts = () => page.evaluate(() => window.__toasts);
// 2.15.1 起菜单里的删除是红色的长按项，按满直接删，不再弹确认框
const holdItem = async (text) => {
  const item = page.locator(`${top} .pa-pick-item`, { hasText: text });
  assert.ok(await item.evaluate((x) => x.classList.contains("pa-pick-danger") && x.matches("[data-hdel]")), `「${text}」是红色的长按删除项`);
  await holdPress(page, item);
};

const nextTo = (a, b) => page.evaluate(([a, b]) => { const x = document.querySelector(a).getBoundingClientRect(), y = document.querySelector(b).getBoundingClientRect(); return y.left - x.right; }, [a, b]);
// 2.15.0 预设选择浮层的多选删除：行本身是按钮，按下切换勾选（aria-pressed），正在用的禁用
const pickRows = () => page.$$eval(`${top} .pa-dm-item`, (xs) => xs.map((x) => (x.disabled ? "×" : x.getAttribute("aria-pressed") === "true" ? "✓" : "·") + x.querySelector(".pa-dm-name").textContent));
const tick = (name) => page.locator(`${top} .pa-dm-item`, { hasText: name }).click();
// 2.14.0 多选删除：点一下垃圾桶抽屉里的 ✓ 只提示，按住 1.56 秒才删除，不弹确认框
const okBox = async (pg) => { await page.waitForTimeout(450); return page.locator(`[data-page=${pg}] .pa-rdb-open .pa-rdb-ok`).boundingBox(); }; // 等抽屉滑出动画结束再量位置
const tapOk = async (pg) => { const b = await okBox(pg); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(300); };
const holdOk = async (pg, ms = 1750) => { const b = await okBox(pg); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(500); };
const trash = () => page.evaluate(() => JSON.parse(localStorage.getItem("mcd_recent_deleted_v1") || "[]").map((x) => `${x.kind}:${x.name}`));

// 正则：原地多选删除模式（留在列表页、底部出现全选、删除栏，不自动展开搜索）
await page.evaluate(() => window.__mcdonalds.open("rx"));
await page.waitForTimeout(400);
assert.strictEqual(await page.locator(".pa-rx-row .pa-del").count(), 0, "行上不再有垃圾桶");
assert.ok(await nextTo("[data-page=rx] [data-r=add]", "[data-page=rx] [data-r=delmany]") < 12, "垃圾桶紧挨 ＋");
await page.screenshot({ path: S + "delete-1-rx.png" });
await page.click("[data-page=rx] [data-r=delmany]");
await page.waitForSelector("[data-page=rx] .pa-rx-delbar:not([hidden])");
assert.strictEqual(await page.locator(".pa-sheet-mask:not(.pa-out)").count(), 0, "正则多选删除不再弹出底部抽屉");
assert.ok(await page.locator("[data-page=rx] .pa-findrow").isHidden(), "进多选删除不自动展开搜索框（列表不往下跳）");
assert.ok(await page.locator("[data-page=rx] [data-rd=confirm]").isHidden(), "底栏不放删除按钮，改为长按 ✓");
assert.match(await page.textContent("[data-page=rx] .pa-rx-delbar"), /长按右上 ✓ 删除/);
await page.locator(".pa-rx-row", { hasText: "去掉多余空行" }).click();
assert.match(await page.textContent("[data-page=rx] .pa-rx-delbar"), /已选 1 条/);
await tapOk("rx");
assert.strictEqual((await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.regex.length)), 2, "只点一下 ✓ 不删除");
// 2.15.1 起轻点 ✓ 直接收起删除模式；按到一半松手才提示长按，勾选保留
assert.ok(await page.locator("[data-page=rx] .pa-rx-delbar").isHidden(), "轻点 ✓ 收起删除模式");
await page.click("[data-page=rx] [data-r=delmany]");
await page.waitForSelector("[data-page=rx] .pa-rx-delbar:not([hidden])");
await page.locator(".pa-rx-row", { hasText: "去掉多余空行" }).click();
assert.match(await page.textContent("[data-page=rx] .pa-rx-delbar"), /已选 1 条/);
await holdOk("rx", 600);
assert.strictEqual((await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.regex.length)), 2, "没按满就松手不删除");
assert.ok((await toasts()).some((t) => t.includes("长按 ✓ 确认删除")), "按到一半松手时提示长按：" + (await toasts()).join("|"));
assert.match(await page.textContent("[data-page=rx] .pa-rx-delbar"), /已选 1 条/, "按到一半松手，勾选还在");
await holdOk("rx");
assert.strictEqual(await page.locator(".pa-sheet-mask:not(.pa-out)").count(), 0, "按满直接删除，不弹确认框");
assert.deepStrictEqual(await page.evaluate(() => window.SillyTavern.getContext().extensionSettings.regex.map((r) => r.scriptName)), ["状态栏美化"]);
assert.ok(await page.locator("[data-page=rx] .pa-rx-delbar").isHidden(), "删完自动退出多选删除模式");
assert.ok((await toasts()).some((t) => t.includes("已删除 1 条正则（本地备份留存 7 天）")));
assert.deepStrictEqual(await trash(), ["regex:去掉多余空行"], "删掉的正则进「最近删除」");
console.log("✓ 正则：原地多选删除");

// 世界书详情页：顶栏只留 ← 书名 + 🔍 + ＋ + ⋯；单条目 ⋯ 支持复制/删除；顶栏 ⋯ 管整本书与批量删条目
await page.evaluate(() => window.__mcdonalds.open("books"));
await page.waitForTimeout(400);
assert.ok(await nextTo("[data-page=books] .pa-bk-bar [data-b=add]", "[data-page=books] .pa-bk-bar [data-b=delmany]") < 12, "列表的垃圾桶紧挨 ＋");
await page.locator('.pa-bk-row[data-book="示例世界书"] .pa-name').click();
await page.waitForTimeout(400);
assert.strictEqual(await page.locator(".pa-bk-dhead .pa-del, .pa-bk-dhead .pa-bk-rename").count(), 0, "详情页顶栏不再外露铅笔和垃圾桶");
assert.strictEqual(await page.locator('.pa-bk-dhead [data-e="bookmenu"]').count(), 1, "详情页顶栏提供 ⋯ 菜单");
await page.screenshot({ path: S + "delete-2-book.png" });
// 单条目 ⋯ 复制一条再删掉
const beforeCnt = await page.locator(".pa-wbe-row").count();
if (beforeCnt > 0) {
  await page.locator(".pa-wbe-row .pa-wbe-more").first().click();
  await page.locator(`${top} .pa-pick-item`, { hasText: "复制一条" }).click();
  await page.waitForTimeout(350);
  assert.strictEqual(await page.locator(".pa-wbe-row").count(), beforeCnt + 1, "单条目 ⋯ 可复制一条");
  await page.locator(".pa-wbe-row .pa-wbe-more").nth(1).click();
  await page.locator(`${top} .pa-pick-item`, { hasText: "删除条目" }).click();
  await page.waitForTimeout(300);
  assert.strictEqual(await page.locator(".pa-wbe-row").count(), beforeCnt + 1, "轻点「删除条目」不删");
  assert.ok((await toasts()).some((t) => t.includes("长按按钮即可删除")), "轻点时提示长按");
  await holdItem("删除条目");
  assert.strictEqual(await page.locator(".pa-wbe-row").count(), beforeCnt, "单条目 ⋯ 可删除条目");
}
// 顶栏 ⋯ 删整本书：2.15.1 起不再先下载备份，删掉的书进「最近删除」，可恢复
await page.click('.pa-bk-dhead [data-e="bookmenu"]');
await holdItem("删除这本世界书");
const books = () => page.evaluate(async () => { const wi = await import("/test/site/scripts/world-info.js"); return [...wi.world_names]; });
assert.ok(!(await books()).includes("示例世界书"), "整本书删掉：" + (await books()).join());
assert.ok(await page.locator(".pa-bk-detail").isHidden(), "回到世界书列表");
assert.ok((await toasts()).some((t) => t.includes("已删除世界书「示例世界书」")));
assert.ok((await trash()).includes("world:示例世界书"), "删掉的书进「最近删除」");
// 列表上方的垃圾桶：原地多选删除
const left = await books();
await page.click("[data-page=books] .pa-bk-bar [data-b=delmany]");
await page.waitForSelector("[data-page=books] .pa-bk-delbar:not([hidden])");
assert.strictEqual(await page.locator(".pa-sheet-mask:not(.pa-out)").count(), 0, "世界书列表多选删除不弹底部抽屉");
await page.click("[data-page=books] [data-bd=all]");
assert.match(await page.textContent("[data-page=books] .pa-bk-delbar"), new RegExp(`已选 ${left.length} 本`));
await tapOk("books");
assert.deepStrictEqual(await books(), left, "只点一下 ✓ 不删除");
// 2.15.1 起轻点 ✓ 收起删除模式：重新进入、全选再长按
assert.ok(await page.locator("[data-page=books] .pa-bk-delbar").isHidden(), "轻点 ✓ 收起删除模式");
await page.click("[data-page=books] .pa-bk-bar [data-b=delmany]");
await page.waitForSelector("[data-page=books] .pa-bk-delbar:not([hidden])");
await page.click("[data-page=books] [data-bd=all]");
assert.match(await page.textContent("[data-page=books] .pa-bk-delbar"), new RegExp(`已选 ${left.length} 本`));
await holdOk("books");
assert.strictEqual(await page.locator(".pa-sheet-mask:not(.pa-out)").count(), 0, "按满直接删除，不弹确认框");
assert.deepStrictEqual(await books(), [], "勾选的书都删掉");
assert.deepStrictEqual((await trash()).filter((x) => x.startsWith("world:")).sort(), [...left, "示例世界书"].map((n) => `world:${n}`).sort(), "删掉的书进「最近删除」");
console.log("✓ 世界书：详情页双层 ⋯；列表原地多选删除");

// 预设：工具栏不再外露垃圾桶，收进预设选择器（2.12.24 起为贴着按钮的浮层）
await page.evaluate(() => window.__mcdonalds.open("organize"));
await page.waitForTimeout(400);
assert.strictEqual(await page.locator("[data-page=organize] [data-tool=delpreset]").count(), 0, "条目页工具栏不再外露删预设垃圾桶");
await page.click("[data-page=organize] .pa-picker-slot .pa-namebtn");
await page.waitForSelector(`${top} .pa-sheet-pop`);
// 2.15.0 删除预设是搜索框右边的垃圾桶图标，交互和正则一样：点开多选，勾选后长按 ✓ 删除
assert.ok(await page.locator(`${top} .pa-npick-top .pa-npick-trash[data-np=delmany]`).isVisible(), "垃圾桶在搜索框右边");
await page.click(`${top} [data-np=delmany]`);
await page.waitForTimeout(350);
const rows = await pickRows();
assert.ok(rows.some((x) => x.startsWith("×")), "正在用的不能勾：" + rows.join());
await tick("旧预设");
await Promise.all([page.waitForEvent("download"), page.locator(`${top} [data-np=dl]`).click()]);
assert.deepStrictEqual((await page.evaluate(() => window.__dl)).slice(-1), ["旧预设.json"]);
await page.waitForSelector(`${top} .pa-dl-note`);
assert.deepStrictEqual((await pickRows()).filter((x) => x.startsWith("✓")), ["✓旧预设"], "下载后勾选不变");
{
  await page.waitForTimeout(450); // 等 ✓ 滑出
  const b = await page.locator(`${top} .pa-rdb-open .pa-rdb-ok`).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(1750); await page.mouse.up();
  await page.waitForTimeout(600);
}
assert.deepStrictEqual(deleted, ["旧预设"], "调用酒馆删除接口");
assert.ok((await trash()).includes("preset:旧预设"), "删掉的预设进「最近删除」");
console.log("✓ 预设：在预设选择浮层里删除（垃圾桶 → 勾选 → 长按 ✓），正在用的不能删");

assert.deepStrictEqual(errs, []);
console.log("删除检查通过");
await browser.close();
