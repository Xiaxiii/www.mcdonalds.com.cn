// 2.15.12 回复页「必需标签」按角色卡保存：填的标签记在正在聊的角色卡上；换卡后显示那张卡的；
// 卡没填过时沿用预设里以前填的；正文标签仍按预设保存
import { chromium } from "playwright";
import assert from "node:assert";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8765/test/site/index.html");
await page.waitForFunction(() => window.__mcdonalds?.open, null, { timeout: 15000 });
const name = await page.evaluate(() => {
  const c = window.SillyTavern.getContext();
  c.characters = [{ name: "沈砚", avatar: "shen.png" }, { name: "林栖", avatar: "lin.png" }];
  c.characterId = "0";
  const name = window.__mock.live.preset_settings_openai;
  c.extensionSettings.mcdonalds = { ...(c.extensionSettings.mcdonalds || {}), replyGuard: { [name]: { bodyTag: "content", thinkingTag: "", requiredTags: ["old_status"] } } };
  window.__mcdonalds.open("check");
  return name;
});
await page.waitForTimeout(300);
await page.click('.pa-subnav [data-tab="reply"]');
await page.waitForSelector('[data-r="required"]');
const S = () => page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds);
const field = () => page.inputValue('[data-r="required"]');
const swap = (id) => page.evaluate(async (id) => { const c = window.SillyTavern.getContext(); c.characterId = id; await c.eventSource.emit("chat_changed"); }, id);

assert.equal(await field(), "old_status", "卡没填过：沿用预设里以前填的");
assert.match(await page.textContent('[data-r="stamp"]'), /必需标签按角色卡/);
// 只动别的设置，不替这张卡存一份必需标签
await page.fill('[data-r="body"]', "main");
await page.dispatchEvent('[data-r="body"]', "change");
let st = await S();
assert.equal(st.replyGuard[name].bodyTag, "main", "正文标签按预设保存");
assert.ok(!st.replyCardTags?.["shen.png"], "没改必需标签时不替这张卡存");
// 改必需标签：记在沈砚卡上，预设里原来填的不动
await page.fill('[data-r="required"]', "lxs_status");
await page.dispatchEvent('[data-r="required"]', "change");
st = await S();
assert.deepStrictEqual(st.replyCardTags["shen.png"], ["lxs_status"], "必需标签记在正在聊的角色卡上");
assert.deepStrictEqual(st.replyGuard[name].requiredTags, ["old_status"], "预设里原来填的留着");
// 换到林栖：显示预设里以前填的；再换回沈砚：显示沈砚自己的
await swap("1");
await page.waitForTimeout(300);
assert.equal(await field(), "old_status", "换到没填过的卡：沿用预设里以前填的");
await page.fill('[data-r="required"]', "");
await page.dispatchEvent('[data-r="required"]', "change");
st = await S();
assert.deepStrictEqual(st.replyCardTags["lin.png"], [], "清空也记在这张卡上");
await swap("0");
await page.waitForTimeout(300);
assert.equal(await field(), "lxs_status", "换回沈砚：显示沈砚自己的");
assert.equal(await page.inputValue('[data-r="body"]'), "main", "正文标签不随角色卡变");
assert.deepStrictEqual(errs, [], "没有页面错误");
await browser.close();
console.log("reply-card-check ok");
