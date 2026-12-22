// 本地模拟模型广场与酒馆，测试时不请求真实 SixAI。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const browser = await chromium.launch({executablePath:process.env.PW_CHROME || undefined});
const files = new Map(), errors = [];
const model = '[1.55x]【gemini-按量B级】gemini-4-carbon';
const other = '[0.65x]【Gemini | 4A & 4C】gemini-4-carbon';
async function tavern(mobile) {
  const p = await browser.newPage(mobile ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Android Mobile'} : {});
  p.setDefaultTimeout(5500);
  p.on('pageerror', e=>errors.push(e.message));
  await p.route('**/user/files/*',r=>{
    const body = files.get(r.request().url().split('/').pop());
    return r.fulfill(body ? {body} : {status:404});
  });
  await p.route('**/api/files/upload',r=>{
    const {name,data} = r.request().postDataJSON();
    files.set(name,Buffer.from(data,'base64').toString());
    return r.fulfill({json:{path:'/user/files/'+name}});
  });
  await p.route('https://api.sixai.cc/**',r=>{ errors.push('unexpected SixAI request'); return r.abort(); });
  await p.goto('http://127.0.0.1:8765/test/site/index.html');
  await p.waitForFunction(()=>window.__mcdonalds?.open);
  await p.evaluate(async ({model,other})=>{
    const m = await import('/test/site/scripts/openai.js');
    const url = 'https://api.sixai.cc/v1';
    Object.assign(m.oai_settings,{custom_url:url,custom_model:model});
    SillyTavern.getContext().extensionSettings.mcdonalds={sites:[{id:'six',name:'SixAI',url,source:'custom',model,models:[model,other],modelsFetched:true}],activeSiteId:'six',connectionSync:true};
    window.__mcdonalds.open('conn');
  },{model,other});
  return p;
}
try {
  const pc=await tavern(false);
  const stamp = await pc.evaluate(()=>new Date().toTimeString().slice(0,5));
  const header = '模型运行状态\ndefault · 成功率近60分钟 · '+stamp+' 更新\n刷新\n模型 平均耗时 成功率 最后调用\n';
  const text=header+other+'\t49.6s\t100%\t12/19 22:31\n[0.03/次]【普通】gemini-3.8-flash\t14.1s\t98%\t12/19 23:16';
  await pc.click('[data-a=six-status]');
  await pc.click('.pa-six-panel details:first-child summary');
  await pc.fill('.pa-six-panel textarea',text);
  await pc.click('.pa-six-panel [data-import]');
  assert.equal(await pc.locator('.pa-six-row').count(),2);
  assert.match(await pc.locator('[data-a=six-status]').innerText(),/当前渠道未匹配/);
  const parser=readFileSync('src/maintenance/sixai.js','utf8').split('// END SIX PARSER')[0];
  const parse=new Function(parser+';return sixParse;')();
  const snap=parse(text+'\n'+model+'\t36.4s\t95.2%\t12/19 23:16');
  await pc.evaluate(s=>document.dispatchEvent(new CustomEvent('mcd-six-status',{detail:JSON.stringify(s)})),snap);
  await pc.waitForFunction(()=>document.querySelector('.pa-six-link').innerText.includes('95.2%'));
  await pc.waitForFunction(()=>document.querySelector('.pa-conn-sync small').textContent.includes('上次同步'));
  await pc.waitForTimeout(900);
  const phone=await tavern(true);
  await phone.locator('.pa-six-link',{hasText:'95.2%'}).waitFor();
  await phone.screenshot({path:'test/shots/six-card.png'});
  await phone.click('[data-a=livemodel]');
  const labels=phone.locator('.pa-six-name small');
  await labels.first().waitFor();
  assert.match(await labels.nth(0).innerText(),/95.2% · 36.4s/);
  assert.match(await labels.nth(1).innerText(),/100% · 49.6s/);
  await phone.waitForTimeout(350);
  await phone.screenshot({path:'test/shots/six-picker.png'});
  await phone.locator('.pa-mpick-item').first().click();
  await phone.locator('.pa-mpick').waitFor({state:'detached'});
  await phone.click('[data-a=six-status]');
  await phone.waitForTimeout(350);
  await phone.screenshot({path:'test/shots/six-status.png'});
  await phone.fill('.pa-six-panel input[type=search]','1.55x');
  assert.equal(await phone.locator('.pa-six-row').count(),1);
  await phone.fill('.pa-six-panel input[type=search]','');
  await phone.click('[data-family="4C"]');
  let calls=0;
  await phone.route('**/api/backends/chat-completions/status',async r=>{
    const req=r.request().postDataJSON();
    assert.equal(req.custom_url,'https://api.sixai.cc/api/model-status?group=default#');
    assert.equal(req.custom_include_headers,'Authorization: ""');
    assert.ok(!req.secret_id);
    const now=Math.floor(Date.now()/1000)+1;
    const row={model_name:other,group:'default',stats_scope:'rolling_60m',avg_latency_ms:12300,success_rate:93.52};
    const data={group:'default',generated_at:now,stale:++calls>1,models:[{model_name:other,last_request_at:now-50}],
      card_models:[row,{...row,group:'other'},{...row,success_rate:null},{...row,model_name:'gemini-4-argon'}]};
    await r.fulfill({json:{success:true,data}});
  });
  await phone.click('[data-six-refresh]');
  await phone.locator('[data-feedback]',{hasText:'已获取'}).waitFor();
  assert.equal(await phone.locator('.pa-six-row').count(),1);
  assert.match(await phone.locator('.pa-six-row').innerText(),/93.5% · 12.3s/);
  await phone.click('[data-six-refresh]');
  await phone.locator('[data-feedback]',{hasText:'已保留'}).waitFor();
  assert.equal(calls,2);
  assert.match(await phone.locator('.pa-six-row').innerText(),/93.5%/);
  await phone.locator('.pa-six-row').first().click();
  await phone.locator('.pa-monitor-sheet').waitFor({state:'detached'});
  assert.equal(await phone.evaluate(()=>SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].model),other);
  const fresh=await tavern(false);
  let requested=[];
  await fresh.route('**/api/backends/chat-completions/status',async r=>{
    const body=r.request().postDataJSON();
    assert.equal(body.custom_include_headers,'Authorization: ""');
    assert(!body.secret_id);
    requested.push(body.custom_url);
    await r.fulfill({json:{data:[{monitors:[{title:"Gemini",uptime:0.981,ping:235}]}]}});
  });
  await fresh.evaluate(()=>{const s=SillyTavern.getContext().extensionSettings.mcdonalds.sites[0];s.url="https://monitor.example/v1";});
  await fresh.click('[data-a=monitor-all]');
  await fresh.selectOption('.pa-six-panel select','0');
  assert.equal(requested.length,0);
  assert.equal(await fresh.locator('.pa-six-top a').getAttribute('href'),'https://monitor.example/pricing');
  await fresh.click('[data-six-refresh]');
  await fresh.locator('.pa-six-row',{hasText:'98.1%'}).waitFor();
  assert.deepEqual(requested,['https://monitor.example/api/model-status?group=default#','https://monitor.example/api/uptime/status#']);
  assert.deepEqual(errors,[]);
  console.log('✓ 表格导入、分渠道匹配、跨设备同步、手机搜索与模型列表显示');
} finally {await browser.close();}
