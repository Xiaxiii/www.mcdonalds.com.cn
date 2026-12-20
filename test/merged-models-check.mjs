// 在模拟酒馆内同时核对分组、近期成功、监控指标和离线版的更新提示。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport:{width:390,height:844},isMobile:true,hasTouch:true });
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const local=JSON.parse(readFileSync('manifest.json')).version;
  let version='2.15.30';
  await page.route('**/test/site/index.html',r=>r.fulfill({
    contentType:'text/html; charset=utf-8',
    body:readFileSync('test/site/index.html','utf8').replace('../../index.js?', './scripts/extensions/third-party/mcd/index.js?')
  }));
  await page.route('**/third-party/mcd/index.js*',r=>r.fulfill({path:'index.js',contentType:'application/javascript'}));
  await page.route('**/api/extensions/discover',r=>r.fulfill({json:[]}));
  await page.route('**/api/extensions/version',r=>r.fulfill({json:{isUpToDate:false,currentBranchName:'sneaky'}}));
  await page.route('https://raw.githubusercontent.com/**/sneaky/manifest.json',r=>r.fulfill({json:{version},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto('http://127.0.0.1:8765/test/site/index.html');
  const check=page.locator('#mcd-settings [data-a=check]');
  await check.click();
  const status=page.locator('.pa-set-status');
  await status.filter({hasText:'无需更新'}).waitFor();
  assert((await status.innerText()).includes(local));
  assert.equal(await status.locator('[data-a=update]').count(),0);
  version='2.15.100';
  await check.click();
  await status.locator('[data-a=update]').waitFor();
  assert((await status.innerText()).includes(version));
  console.log('✓ 2.15.30 不再显示为新版，更高版本仍可更新');
  await page.evaluate(async()=>{
    const c=SillyTavern.getContext();
    const site={id:'demo',name:'测试站',source:'custom',url:'https://example.com/v1',model:'claude-x',
      models:['claude-x','claude-x-preview','gemini-z'],modelView:'cat',
      modelCats:[{id:'c1',name:'我的常用',keyword:'Claude，X',matchMode:'all',exclude:'preview',models:['gemini-z']}]};
    c.extensionSettings.mcdonalds={sites:[site],activeSiteId:'demo'};
    window.__mcdonalds.open('conn');
    let id;
    document.addEventListener('mcd-reader-sites',e=>id=JSON.parse(e.detail)[0].id,{once:true});
    document.dispatchEvent(new Event('mcd-reader-query'));
    document.dispatchEvent(new CustomEvent('mcd-reader-delivery',{detail:JSON.stringify({
      id,table:{t:Date.now(),rows:[{name:'claude-x',rate:98,seconds:1.5}]}
    })}));
    await c.eventSource.emit('generation_started','normal');
    await c.eventSource.emit('message_received',1);
    await c.eventSource.emit('generation_ended');
  });
  await page.click('[data-a=livemodel]');
  await page.locator('.pa-keyword-add').waitFor();
  assert.equal(await page.locator('.pa-ksec-n').first().innerText(),'2');
  assert.deepEqual(await page.locator('.pa-mpick-list [data-m]').evaluateAll(nodes=>nodes.map(n=>n.dataset.m)),['gemini-z','claude-x']);
  const row=page.locator('.pa-mpick-list [data-m="claude-x"]');
  assert.match(await row.innerText(),/98% · 1.5s/);
  assert.match(await row.innerText(),/已回复/);
  await page.click('[data-v=recent]');
  assert.equal(await page.locator('.pa-mpick-list [data-m]').count(),1);
  assert.match(await row.innerText(),/98% · 1.5s/);
  await page.click('[data-v=cat]');
  await page.locator('.pa-keyword-add').waitFor();
  await page.waitForTimeout(450);
  await page.screenshot({path:'test/shots/merged-models.png'});
  assert.deepEqual(errors,[]);
  console.log('✓ 手机端按分类和近期成功切换，保留手选项、排除词、监控指标和回复记录');
} finally { await browser.close(); }
