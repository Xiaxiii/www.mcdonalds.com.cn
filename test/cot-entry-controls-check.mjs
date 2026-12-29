// 检查页的手动身份、关联与单目标写入，以及缝合预览重算。
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { choose } from "./choose.mjs";

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const fixture = (entries) => ({
  prompts: entries.map(([identifier, name, content]) => ({ identifier, name, content, role: "system", injection_position: 0 })),
  prompt_order: [{ character_id: 100001, order: entries.map(([identifier]) => ({ identifier, enabled: identifier !== "c" })) }],
  extensions: {}
});
const target = fixture([
  ["x", "物品自然消耗", "<选开>食物会消耗</选开>"],
  ["y", "剧情设计", "<选开>注意节奏</选开>"],
  ["z", "细节约束", "<细节约束>确保人物的服装、配饰和所处场合一致，维持时间与空间的连贯性。</细节约束>  \n"],
  ["empty", "空条目", ""],
  ...["a","b","c"].map((id, i) => [id, "COT " + "甲乙丙"[i], "- 检查<选开>"])
]);
const source = fixture(["雨天", "晴天"].map((v, i) => ["s"+i, v, v+"时角色在街上遇到邻居，反复擦拭随身物品，说话前先停顿，回答只说半句。"]));
const errors = [];
async function boot(width, tab) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 500, hasTouch: width < 500 });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => { errors.push(e.message); console.error(e.message); });
  if (width > 1000 && tab === "cot") await page.addInitScript(() => localStorage.setItem("mcdonalds:fontSize", "160"));
  await page.goto(process.env.PA_TEST_URL || "http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(({ target, source, tab }) => {
    const m = window.__mock;
    m.names.splice(0, m.names.length, "目标", "来源");
    m.presets.splice(0, m.presets.length, target, source);
    m.live.preset_settings_openai = "目标";
    Object.assign(m.live, structuredClone(target));
    Object.assign(window.SillyTavern.getContext().extensionSettings.mcdonalds, { sutureLayout: "split", cotManual: { 目标: { z: false } } });
    window.__mcdonalds.open(tab);
  }, { target, source, tab });
  return page;
}
const top = (p) => p.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet").last();
const action = (p, text) => top(p).locator(".pa-sheet-actions button").filter({ hasText: text }).click();
const option = (p, id) => top(p).locator(`.pa-cot-option input[value="${id}"]`);
const contents = (p) => p.evaluate(() => window.__mock.presets[0].prompts.map((x) => x.content));
const before = target.prompts.map((x) => x.content);
async function undo(p) {
  await p.click("[data-g=undo]");
  await p.waitForFunction((b) => JSON.stringify(window.__mock.presets[0].prompts.map((x) => x.content)) === JSON.stringify(b), before);
}
try {
  for (const width of [390, 1280]) {
    const p = await boot(width, "cot");
    if (width > 1000) assert.equal(await p.locator(".pa-cot").evaluate((e) => getComputedStyle(e).getPropertyValue("--pa-k").trim()), "1.60");
    await p.click(".pa-cot [data-f=mention]");
    await p.click("[data-mention-link=x]");
    await option(p,"b").check();
    await action(p,"保存关联");
    await p.click(".pa-cot [data-f=all]");
    const row = (id) => p.locator(".pa-cov").filter({ has: p.locator(`[data-mention-link=${id}]`) });
    assert.match(await row("x").textContent(), /手动关联 → COT 乙/);
    assert.match(await row("y").textContent(), /选开 → COT 甲/);
    assert.deepEqual(await p.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.cotMentionOverrides.目标), { x: "b" });
    await p.click("[data-g=close]");
    await p.locator(".pa-cot").waitFor({ state: "hidden" });
    await p.evaluate(() => window.__mcdonalds.open("cot"));
    await p.click(".pa-cot [data-f=all]");
    await row("x").filter({ hasText: "手动关联 → COT 乙" }).waitFor();
    await p.click("[data-mention-link=x]");
    await option(p,"a").check();
    await action(p,"取消");
    await row("x").filter({ hasText: "手动关联 → COT 乙" }).waitFor();
    await p.click("[data-mention-link=x]");
    await action(p,"恢复自动识别");
    await row("x").filter({ hasText: "选开 → COT 甲" }).waitFor();
    assert.deepEqual(await contents(p), before);
    console.log(width, "关联隔离与恢复通过");
    await p.click("[data-hook=z]");
    await top(p).locator("[data-h=q]").fill(" ");
    await action(p,"确认添加");
    await action(p,"取消");
    assert.deepEqual(await contents(p), before);
    await p.click("[data-hook=z]");
    await top(p).locator("[data-h=q]").fill("检查细节吗？");
    await top(p).locator("[data-text-target]").click();
    assert.equal(await option(p,"z").count(),0);
    await option(p,"b").check();
    await action(p,"确认");
    await top(p).locator("[data-text-target=b]").waitFor();
    assert.equal(await top(p).locator("[data-h=q]").inputValue(),"检查细节吗？");
    await action(p,"确认添加");
    await p.waitForFunction(() => window.__mock.presets[0].prompts.find((x) => x.identifier === "b").content.includes("检查细节吗？"));
    assert.deepEqual(await contents(p), before.map((v,i) => i === 5 ? v+"\n- 检查细节吗？" : v));
    await undo(p);
    console.log(width, "指定文字目标与撤销通过");
    await p.click("[data-markpick]");
    assert.ok(await top(p).locator(".pa-btn-primary").isDisabled());
    assert.ok(await option(p,"empty").isDisabled());
    assert.equal(await option(p,"c").count(),0);
    await option(p,"x").check();
    await action(p,"取消");
    await p.click("[data-markpick]");
    assert.ok(!await option(p,"x").isChecked());
    await option(p,"x").check();
    const search = top(p).locator("input[type=search]");
    await search.fill("剧情");
    assert.ok(await option(p,"x").isHidden());
    await option(p,"y").check();
    await search.fill("");
    assert.ok(await option(p,"x").isChecked());
    await action(p,"确认指定 2 项");
    await p.locator("[data-mark=x]").waitFor({ state:"attached" });
    assert.deepEqual(await p.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.cotManual.目标), { z:false, x:true, y:true });
    assert.deepEqual(await contents(p),before);
    console.log(width, "搜索、多选、取消通过");
    await p.close();
  }
  const p = await boot(1280, "suture");
  await choose(p,".pa-src-name","来源");
  await choose(p,".pa-dst-picker .pa-namebtn","目标");
  for (const id of ["s0","s1"]) await p.click(`.pa-src-list [data-id=${id}] .pa-name`);
  await p.click(".pa-dst-list [data-id=y] .pa-name");
  await p.click("[data-st=go]");
  await p.click(".pa-review [data-g=hook-all]");
  for (const [i,id] of ["a","b"].entries()) {
    const art = p.locator(".pa-review .pa-item").nth(i);
    if (!await art.evaluate((e) => e.classList.contains("open"))) await art.locator(".pa-item-head").click();
    await art.locator("[data-c=hq]").fill("问句"+i);
    await art.locator("[data-text-target]").click();
    await option(p,id).check();
    await action(p,"确认");
    await art.locator(`[data-text-target=${id}]`).waitFor();
  }
  await p.click("[data-g=hook-none]");
  await p.click("[data-g=hook-all]");
  await action(p,"确认缝合");
  await p.waitForFunction(() => window.__mock.presets[0].prompts.length === 9);
  const out = await p.evaluate(() => window.__mock.presets[0].prompts);
  for (const [i,id] of ["a","b","c"].entries()) assert.equal(out.find((x) => x.identifier === id).content,"- 检查<选开>" + (i<2 ? "\n- 问句"+i : ""));
  await undo(p);
  console.log("缝合两条分开写入、重算与撤销通过");
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
