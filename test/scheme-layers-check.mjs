import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const dialog = page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-scheme");
const save = () => dialog.locator(".pa-sheet-actions .pa-btn-primary").click();
const row = name => page.locator(".pa-srow").filter({ has: page.locator(".pa-srow-main b", { hasText: name }) });
const get = () => page.evaluate(() => window.SillyTavern.getContext().extensionSettings.mcdonalds.schemes.at(-1));
const width = async () => {
  await page.waitForTimeout(350);
  const overflow = await dialog.evaluate(x => [...x.querySelectorAll(".pa-sheet-body,.pa-form,.pa-scheme-sections,.pa-sl-fold,.pa-tip-body")].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className));
  assert.deepEqual(overflow, []);
};
try {
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async () => {
    const wi = window.wiTest = await import("/test/site/scripts/world-info.js");
    const c = window.hostTest = window.SillyTavern.getContext(), m = window.__mock;
    c.characterId = "0";
    c.characters = [{name:"林遥",avatar:"lin.png",data:{extensions:{world:"示例世界书",regex_scripts:[{id:"c",scriptName:"角色规则",disabled:true}]}}}];
    c.writeExtensionField = async (id, key, data) => { c.characters[id].data.extensions[key] = data; };
    wi.world_info.charLore = [{name:"lin",extraBooks:["空白世界书"]}];
    c.chatMetadata.world_info = "示例世界书";
    c.extensionSettings.regex = [{scriptName:" 测试 ",disabled:false}];
    const preset = { prompts:[{identifier:"a",name:"甲",content:"x"}],prompt_order:[{character_id:100001,order:[{identifier:"a",enabled:true}]}],
      extensions: {regex_scripts:[{id:" p ",scriptName:"预设正则",disabled:false},{id:"p2",scriptName:"其它",disabled:true}],
        baibaiToolkit:{presetPromptGroups:{version:1,groups:[{id:"grp",name:"甲乙"}],prompts:{a:{groupId:"grp"}}},
        regexGroups:{version:1,groups:[{id:"rx1",name:"组一"},{id:"rx2",name:"组二"}],scripts:{" p ":{groupId:"rx1"},p2:{groupId:"rx2"}}}}}};
    Object.assign(m.live, structuredClone(preset));
    Object.assign(m.presets[m.names.indexOf(m.live.preset_settings_openai)], preset);
    c.extensionSettings.mcdonalds = { schemes:[{id:"legacy",name:"旧方案",preset:m.live.preset_settings_openai,charKey:"lin.png",states:{},groupStates:{}}] };
    window.__mcdonalds.open("schemes");
  });
  await row("旧方案").locator("[data-a=apply]").click();
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => [wiTest.selected_world_info, hostTest.extensionSettings.regex[0].disabled]), [["示例世界书"],false]);
  await row("旧方案").locator("[data-a=edit]").click();
  assert.ok(await dialog.locator('[name=pa-scope][value=all]').isChecked());
  await save();
  await page.click(".pa-head-btn[data-s=new]");
  await dialog.locator("[data-f=name]").fill("闭环");
  await width();
  assert.ok(await dialog.locator('[name=pa-scope][value=all]').isChecked());
  for (const part of ["world","regex"]) {
    await dialog.locator('[data-part="' + part + '"] summary').click();
    for (const input of await dialog.locator('[data-part="' + part + '"] [data-layer]').all()) await input.check();
    await width();
  }
  await dialog.locator("[data-rg][value=rx1]").check();
  await save();
  await page.waitForTimeout(400);
  const first = await get();
  assert.deepEqual(first.world,{global:["示例世界书"],char:{extra:["空白世界书"],ownOn:true},chat:"示例世界书"});
  assert.deepEqual(first.regex,{global:{"name:测试":true},char:{c:false},preset:{scope:["rx1"],states:{p:true}}});
  const r = row("闭环");
  await page.evaluate(() => {
    wiTest.selected_world_info.length = 0;
    wiTest.world_info.charLore.length = 0;
    hostTest.chatMetadata.world_info = "";
    hostTest.extensionSettings.mcdonalds.bookOwnOff = {lin:true};
    hostTest.extensionSettings.regex[0].disabled = true;
    hostTest.characters[0].data.extensions.regex_scripts[0].disabled = false;
    const live = window.__mock.live;
    live.extensions.regex_scripts[0].disabled = true;
    live.extensions.regex_scripts[1].disabled = false;
    live.prompt_order[0].order[0].enabled = false;
    window.__saved = 0;
  });
  await r.getByText(/未一致/).waitFor();
  assert.match(await r.innerText(), /提示词条目开关.*全局世界书.*角色世界书.*聊天世界书.*预设正则 1 项.*全局正则 1 项.*角色正则 1 项/s);
  await page.screenshot({path:"test/shots/scheme-diff.png"});
  await r.locator("[data-a=apply]").click();
  await r.getByText("使用中").waitFor();
  assert.deepEqual(await page.evaluate(() => [window.__saved, window.__mock.live.extensions.regex_scripts.map(r => r.disabled),
    window.__mock.live.prompt_order[0].order[0].enabled, wiTest.selected_world_info, wiTest.world_info.charLore[0].extraBooks,
    hostTest.chatMetadata.world_info, hostTest.extensionSettings.regex[0].disabled, hostTest.characters[0].data.extensions.regex_scripts[0].disabled]),
    [1,[false,false],true,["示例世界书"],["空白世界书"],"示例世界书",false,true]);
  await page.evaluate(() => {
    wiTest.selected_world_info.length = 0;
    hostTest.chatMetadata.world_info = "";
    hostTest.extensionSettings.regex[0].disabled = true;
  });
  await r.getByText(/未一致/).waitFor();
  await r.locator("[data-a=edit]").click();
  await width();
  await page.screenshot({path:"test/shots/scheme-p0.png"});
  await dialog.locator("[data-f=refresh]").click();
  await r.getByText("使用中").waitFor();
  assert.deepEqual((await get()).world.global, []);
  assert.equal((await get()).world.chat, "");
  assert.equal((await get()).regex.global["name:测试"], false);
  // 单独改变世界书和正则，切换聊天时仍应触发自动套用，允许清空两种书。
  await page.evaluate(async () => {
    const c = hostTest;
    c.chatId = "second";
    c.chatMetadata.mcdonaldsScheme = c.extensionSettings.mcdonalds.schemes.at(-1).id;
    wiTest.selected_world_info.push("示例世界书");
    c.chatMetadata.world_info = "示例世界书";
    c.extensionSettings.regex[0].disabled = false;
    await c.eventSource.emit("chat_changed", "second");
  });
  await page.waitForFunction(() => !wiTest.selected_world_info.length && !hostTest.chatMetadata.world_info && hostTest.extensionSettings.regex[0].disabled);
  // 缺失目标和群聊不会阻断可恢复的层。
  await page.evaluate(() => {
    const sc = hostTest.extensionSettings.mcdonalds.schemes.at(-1);
    sc.world.global = ["已删除", "空白世界书"];
    sc.regex.global.deleted = true;
    hostTest.extensionSettings.regex[0].disabled = false;
    hostTest.groupId = "group";
    hostTest.characters[0].data.extensions.regex_scripts[0].disabled = false;
  });
  await r.getByText(/未一致/).waitFor();
  await r.locator("[data-a=apply]").click();
  await page.waitForFunction(() => hostTest.extensionSettings.regex[0].disabled);
  assert.deepEqual(await page.evaluate(() => [wiTest.selected_world_info,hostTest.characters[0].data.extensions.regex_scripts[0].disabled]), [["空白世界书"],false]);
  await page.evaluate(() => {
    hostTest.groupId = null;
    const m = window.__mock;
    m.names.push("替换预设");
    m.presets.push(structuredClone(m.presets[0]));
    m.live.preset_settings_openai = "替换预设";
    m.live.prompt_order[0].order[0].enabled = false;
  });
  await r.locator("[data-a=edit]").click();
  assert.match(await dialog.locator(".pa-sl-refresh").innerText(), /替换为当前预设「替换预设」/);
  await dialog.locator("[data-f=name]").fill("新名称");
  await dialog.locator("[data-f=refresh]").click();
  await page.waitForFunction(() => hostTest.extensionSettings.mcdonalds.schemes.at(-1).name === "新名称");
  assert.equal((await get()).preset,"替换预设");
  assert.equal((await get()).states.a,false);
  const plainModel = "gemini-4-argon-普按次1-0.22";
  const rawModel = "[0.22/次]【{抗截断}gemini】{抗截断}" + plainModel;
  await page.evaluate(model => {
    const st = hostTest.extensionSettings.mcdonalds;
    st.sites = [{ id: "six", name: "six", source: "custom", url: "https://example.test/v1", keyId: "all",
      keys: [
        { id: "all", name: "All", model, models: [model] },
        { id: "other", name: "备用", model: "other", models: ["other"] }
      ] }];
    Object.assign(st.schemes.at(-1), { siteId: "six", conn: {
      source: "custom", url: "https://example.test/v1", siteId: "six", keyId: "all", model
    } });
  }, rawModel);
  await row("新名称").locator("[data-a=edit]").click();
  const api = dialog.locator('[data-part="api"]');
  const summary = api.locator("summary small");
  assert.equal(await summary.textContent(), "six · " + plainModel);
  assert.equal(await summary.evaluate(el => getComputedStyle(el).whiteSpace), "nowrap");
  await api.locator("summary").click();
  await width();
  const modelBtn = api.locator('[data-f="apimodelbtn"]');
  const siteBtn = api.locator('[data-f="api"]').locator("..");
  assert.ok((await modelBtn.boundingBox()).y > (await siteBtn.boundingBox()).y, "站点和模型分行");
  assert.equal(await modelBtn.locator(".pa-mn").textContent(), plainModel);
  assert.equal(await modelBtn.locator(".pa-model-key").textContent(), "All");
  assert.equal(await modelBtn.locator(".pa-mtags").isVisible(), false);
  assert.equal(await modelBtn.getAttribute("title"), rawModel + " · All");
  await page.screenshot({ path: "test/shots/scheme-api-compact.png" });
  await modelBtn.click();
  const picked = page.locator(".pa-pop-rare [data-m][title]").filter({ hasText: plainModel }).first();
  await picked.waitFor();
  assert.equal(await picked.getAttribute("title"), rawModel);
  assert.match(await picked.locator(".pa-mtags").innerText(), /0\.22\/次/);
  await page.keyboard.press("Escape");
  await page.locator(".pa-pop-rare").waitFor({ state: "hidden" });
  await save();
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await get()).conn.model, rawModel);
  assert.equal((await get()).conn.keyId, "all");
  assert.deepEqual(errors, []);
  console.log("旧方案、六层记录、差异、单次写入、未选正则分组、实时覆盖和窄屏检查通过");
} catch (e) {
  await page.screenshot({path:"test/shots/scheme-error.png"});
  console.error(errors);
  throw e;
} finally { await browser.close(); }
