import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({executablePath:process.env.PW_CHROME || undefined});
const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
page.setDefaultTimeout(12000);
const errors = [];
page.on("pageerror",e => errors.push(e.message));
page.on("console",m => { if (m.type() === "error") errors.push(m.text()); });
const group = kind => page.locator(`.pa-rx-sec[data-kind="${kind}"] .pa-rx-grp`).first();
const toggle = kind => group(kind).locator(".pa-rx-gswitch input");
const name = page.locator('.pa-rx-pane [data-x="name"]');
try {
  await page.route(/\/(ako|local\/[^/]+)\.json$/,r => r.fulfill({json:null}));
  await page.route("**/favicon.ico",r => r.fulfill({status:204}));
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(() => {
    const c = window.host = SillyTavern.getContext(), m = window.__mock;
    const rules = () => ["a","b","c"].map((id,i) => ({id,scriptName:"规则"+id,disabled:i===1,
      findRegex:"/foo/g",replaceString:"bar",placement:[2],markdownOnly:true}));
    const scope = {groups:[{id:"g",name:"长组名"+"group".repeat(10)}],scripts:{a:{groupId:"g"},b:{groupId:"g"}}};
    c.extensionSettings.baiBaiToolkit = {regexListGroups:{scopes:{
      global:scope,"scoped:lin.png":scope,["preset:openai:"+m.live.preset_settings_openai]:scope
    }}};
    m.live.extensions.regex_scripts = rules();
    m.presets[m.names.indexOf(m.live.preset_settings_openai)].extensions.regex_scripts = rules();
    c.characterId = "0";
    c.characters = [{name:"林",avatar:"lin.png",data:{extensions:{regex_scripts:rules()}}}];
    c.extensionSettings.regex = rules();
    window.writes = 0;
    window.refuse = true;
    c.writeExtensionField = async (id,key,data) => {
      writes++;
      if (refuse) throw new Error("模拟拒绝写入");
      c.characters[id].data.extensions[key] = data;
    };
    c.extensionSettings.mcdonalds = {schemes:[{id:"old",name:"测试方案",charKey:"lin.png",preset:m.live.preset_settings_openai,states:{},groupStates:{},
      regex:{global:{a:true,b:false,c:true,deleted:true},char:{a:true,b:true,c:false}}}]};
    window.__mcdonalds.open("rx");
  });
  await toggle("char").waitFor();
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    await page.waitForTimeout(320);
    const issues = await page.locator(".pa-rx-list").evaluate(list => {
      const bad = [...list.querySelectorAll(".pa-rx-grp,.pa-rx-ghead,.pa-rx-row")].filter(el => el.scrollWidth > el.clientWidth+1).map(el => el.className);
      for (const g of list.querySelectorAll(".pa-rx-grp")) {
        const right = sel => g.querySelector(sel).getBoundingClientRect().right;
        if (Math.abs(right(".pa-rx-gswitch") - right(".pa-rx-row .pa-switch")) > 1) bad.push(g.dataset.fk);
      }
      return bad;
    });
    assert.deepEqual(issues,[],width + JSON.stringify(issues));
  }
  assert.equal(await group("char").getAttribute("data-fk"),"char:lin.png::g");
  assert.equal(await group("global").getAttribute("data-fk"),"global::g");
  await page.screenshot({path:"test/shots/rx-scope.png"});
  const fold = group("global").locator("[data-r=gfold]");
  await fold.press("Enter");
  assert.equal(await fold.getAttribute("aria-expanded"),"false");
  assert.equal(await group("char").locator("[data-r=gfold]").getAttribute("aria-expanded"),"true");
  await fold.press("Space");
  await group("char").locator(".pa-name").first().click();
  await name.fill("编辑栏未保存");
  await toggle("char").click();
  assert.equal(await page.evaluate(() => host.characters[0].data.extensions.regex_scripts[0].disabled),false);
  await page.evaluate(() => window.refuse=false);
  await toggle("char").click();
  await toggle("char").click();
  assert.deepEqual(await page.evaluate(() => [writes,host.characters[0].data.extensions.regex_scripts.map(r => r.disabled)]),[3,[false,false,false]]);
  assert.equal(await name.inputValue(),"编辑栏未保存");
  await page.locator(".pa-rx-pane [data-ep=save]").click();
  assert.equal(await page.evaluate(() => host.characters[0].data.extensions.regex_scripts[0].scriptName),"编辑栏未保存");
  await page.evaluate(() => { window.saves = 0; host.saveSettingsDebounced = () => saves++; });
  await toggle("global").press("Space");
  assert.equal(await fold.getAttribute("aria-expanded"),"true");
  await toggle("global").press("Space");
  assert.deepEqual(await page.evaluate(() => [saves,host.extensionSettings.regex.map(r => r.disabled)]),[2,[false,false,false]]);
  await toggle("preset").click();
  assert.equal(await group("preset").locator(".pa-count").textContent(),"0/2");
  await page.locator("[data-r=delmany]").click();
  assert.equal(await page.locator(".pa-rx-gswitch").count(),0);
  await page.locator("[data-r=delmany]").click();
  await page.evaluate(() => window.__mcdonalds.open("schemes"));
  await page.locator(".pa-srow [data-a=edit]").click();
  const dialog = page.locator(".pa-sheet-scheme");
  const regex = dialog.locator("[data-part=regex]");
  await regex.locator("summary").click();
  await regex.locator("[data-layer=presetRx]").check();
  await regex.locator("[data-rg][value=g]").check();
  const global = regex.locator("[data-layer-body=globalRx]");
  const first = global.locator(".pa-sl-rgroup").first();
  await first.getByText("本组全选",{exact:true}).click();
  assert.equal(await first.locator("small").textContent(),"2/2");
  const last = global.locator(".pa-sl-rgroup").last();
  assert.match(await last.innerText(),/已缺失正则/);
  assert.equal(await last.locator("[data-rfold]").getAttribute("aria-expanded"),"false");
  await regex.locator("[data-layer-body=charRx] .pa-sl-rgroup").first().getByText("本组全不选").click();
  await page.setViewportSize({width:320,height:800});
  await page.waitForTimeout(400);
  assert.deepEqual(await regex.evaluate(x => [...x.querySelectorAll(".pa-sl,.pa-sl-rgroup,.pa-sl-rhead,.pa-sl-tools")].filter(n => n.scrollWidth > n.clientWidth+1).map(n => n.className)),[]);
  await first.scrollIntoViewIfNeeded();
  await page.screenshot({path:"test/shots/rx-group-320.png"});
  await dialog.locator(".pa-sheet-actions .pa-btn-primary").click();
  const result = await page.evaluate(() => host.extensionSettings.mcdonalds.schemes[0].regex);
  assert.deepEqual(result.global,{a:true,b:true,c:true,deleted:true});
  assert.deepEqual(result.char,{a:false,b:false,c:false});
  assert.deepEqual(result.preset.scope,["g"]);
  assert.deepEqual(errors,[]);
  console.log("三作用域分组、批量写入、失败回滚、宽屏表单、键盘、方案缺失项和窄屏检查通过");
} catch (e) {
  console.error(errors);
  await page.screenshot({path:"test/shots/rx-scope-error.png"});
  throw e;
} finally { await browser.close(); }
