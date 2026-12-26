import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({executablePath: process.env.PW_CHROME || undefined});
const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
page.setDefaultTimeout(12000);
const errors = [];
page.on("pageerror",e => errors.push(e.message));
page.on("console",m => { if (m.type() === "error") errors.push(m.text()); });
const dialog = page.locator(".pa-sheet-mask:not(.pa-out) .pa-sheet-scheme");
const row = page.locator(".pa-srow").filter({hasText:"共享设定"});
const book = "共同世界" + "LongBookName".repeat(3);
const panel = dialog.locator(".pa-we-book").filter({hasText:book});
const entry = uid => panel.locator(`[data-we-uid="${uid}"]`);
const snapshot = () => page.evaluate(() => window.host.extensionSettings.mcdonalds.schemes.at(-1));
const loads = () => page.evaluate(() => window.reads.length);
const cancel = () => dialog.getByRole("button",{name:"取消",exact:true}).click();
const open = async () => {
  await page.locator("[data-s=new]").click();
  await dialog.locator("[data-part=world] summary").click();
  await dialog.locator("[data-we-layer]").check();
};
try {
  // 仓库的非公开可选预设在本地没有，模拟空响应。
  await page.route(/\/(ako|local\/[^/]+)\.json$/,r => r.fulfill({json:null}));
  await page.route("**/favicon.ico",r => r.fulfill({status:204}));
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async book => {
    const wi = await import("/test/site/scripts/world-info.js");
    window.host = SillyTavern.getContext();
    window.book = book;
    wi.world_names.push(book,"慢书");
    __wiStore[book] = { entries:Object.fromEntries(Array.from({length:321},(_,uid) =>
      [uid,{uid,comment:uid === 0 ? "LongEntry".repeat(6) : "人物设定 " + uid,content:"保留全文",disable:false}])) };
    __wiStore["慢书"] = {entries:{}};
    window.reads = [];
    window.fail = true;
    window.__wiBeforeLoad = async name => {
      reads.push(name);
      await new Promise(r => setTimeout(r,800));
      if (name === book && window.fail) throw new Error("网络超时");
    };
    window.__mcdonalds.open("schemes");
  },book);
  await open();
  await dialog.locator("[data-f=name]").fill("共享设定");
  await panel.locator("[data-we-book]").check();
  assert.match(await panel.innerText(),/读取中/);
  await panel.locator("[data-we-retry]").waitFor();
  assert.match(await panel.innerText(),/读取失败/);
  await page.evaluate(() => window.fail = false);
  await panel.locator("[data-we-retry]").click();
  await entry(0).waitFor();
  assert.equal(await panel.locator("[data-we-uid]").count(),60);
  assert.equal(await loads(),2);
  for (const width of [320,390,768,1024,1440,390]) {
    await page.setViewportSize({width,height:844});
    await page.waitForTimeout(350);
    const bad = await dialog.evaluate(d => {
      const issues = [...d.querySelectorAll(".pa-sheet-body,.pa-form,.pa-sl-fold,.pa-tip-body,.pa-we,.pa-we *:not(input),.pa-sheet-actions")]
        .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth+1).map(n => [n.className,n.clientWidth,n.scrollWidth]);
      for (const el of d.querySelectorAll(".pa-we-head,.pa-sheet-actions")) {
        const rects = [...el.children].filter(n => n.offsetWidth).map(n => n.getBoundingClientRect());
        if (rects.some((r,i) => i && rects[i-1].right > r.left+1 && rects[i-1].bottom > r.top+1)) issues.push("重叠");
      }
      return issues;
    });
    assert.deepEqual(bad,[],String(width) + JSON.stringify(bad));
    if (width === 320 || width === 1024) {
      await panel.locator("[data-we-filter]").evaluate(x => x.scrollIntoView({block:"center"}));
      await page.screenshot({path:`test/shots/entry-${width}.png`});
    }
  }
  await entry(1).uncheck();
  await panel.locator("[data-we-more]").click();
  assert.equal(await panel.locator("[data-we-uid]").count(),120);
  await entry(111).uncheck();
  const filter = panel.locator("[data-we-filter]");
  await filter.fill("设定 320");
  await entry(320).uncheck();
  assert.equal(await panel.locator("[data-we-uid]").count(),1);
  await filter.fill("");
  await entry(1).waitFor();
  assert.ok(!await entry(1).isChecked());
  assert.match(await panel.innerText(),/318\/321/);
  await dialog.locator(".pa-sheet-actions .pa-btn-primary").click();
  await row.getByText(/未一致/).waitFor();
  const states = (await snapshot()).world.entries[book];
  assert.equal(Object.keys(states).length,321);
  assert.deepEqual(Object.keys(states).filter(k => !states[k]),["1","111","320"]);
  await page.waitForTimeout(3000);
  assert.equal(await loads(),2,"定时检查不读书");
  await row.locator("[data-a=apply]").click();
  await row.getByText("使用中").waitFor();
  assert.deepEqual(await page.evaluate(() => [__wiSaved,__wiStore[book].entries[320].disable,__wiStore[book].entries[1].content]),[1,true,"保留全文"]);
  assert.equal(await loads(),3,"恢复有变化的书只读一次");
  await row.locator("[data-a=apply]").click();
  await page.waitForTimeout(1300);
  assert.equal(await loads(),4);
  assert.equal(await page.evaluate(() => __wiSaved),1);
  await page.evaluate(() => { __wiStore[book].entries[111].disable = false; });
  await row.locator("[data-a=edit]").click();
  const refresh = dialog.locator("[data-f=refresh]");
  await refresh.click();
  assert.ok(await refresh.isDisabled());
  await dialog.waitFor({state:"hidden"});
  assert.equal((await snapshot()).world.entries[book]["111"],true);
  assert.equal(await loads(),5);
  await page.evaluate(async () => {
    __wiStore[book].entries[111].disable = true;
    await host.eventSource.emit("wi_settings");
  });
  await row.getByText(/正在核对/).waitFor();
  assert.doesNotMatch(await row.innerText(),/未一致/);
  await row.getByText(/未一致/).waitFor();
  // 只有条目开关不一样，进入已绑定的聊天也要自动恢复。
  await page.evaluate(async () => {
    host.chatId = "另一段聊天";
    host.chatMetadata.mcdonaldsScheme = host.extensionSettings.mcdonalds.schemes.at(-1).id;
    await host.eventSource.emit("chat_changed", host.chatId);
  });
  await page.waitForFunction(() => !__wiStore[book].entries[111].disable);
  await row.getByText("使用中").waitFor();
  assert.equal(await page.evaluate(() => __wiSaved),2);
  // 同时改书级挂载和三本书的条目时，宿主会发出挂载变动事件。
  await page.evaluate(() => {
    const sc = host.extensionSettings.mcdonalds.schemes.at(-1);
    sc.world.global = [];
    sc.world.entries["示例世界书"] = {1:false};
    sc.world.entries["空白世界书"] = {};
    reads.length = 0;
  });
  await row.locator("[data-a=apply]").click();
  await page.waitForFunction(() => __wiStore["示例世界书"].entries[1].disable);
  await row.getByText("使用中").waitFor();
  assert.deepEqual(await page.evaluate(() => reads.slice().sort()),[book,"示例世界书","空白世界书"].sort());
  await open();
  await dialog.locator('[data-we-book][value="慢书"]').check();
  await cancel();
  await page.waitForTimeout(1000);
  assert.deepEqual(errors,[]);
  console.log("世界书慢读重试、321 条筛选分页、五档宽度、对比、恢复和强制覆盖通过");
} catch (e) {
  console.error(errors);
  await page.screenshot({path:"test/shots/entry-error.png"});
  throw e;
} finally { await browser.close(); }
