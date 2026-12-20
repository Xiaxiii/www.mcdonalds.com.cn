// 浏览器与酒馆均为本地测试页面，模拟 chrome.* 的消息传递，使用打包的六个文件。
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const read=name=>execFileSync('unzip',['-p','dist/site-reader-1.0.2.zip',name],{encoding:'utf8'});
const manifest=JSON.parse(read('manifest.json'));
assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
assert(!manifest.host_permissions);
const {monitorMoney,monitorPaste,monitorTable}=new Function(read('parser.js')+';return {monitorMoney,monitorPaste,monitorTable}')();
assert.deepEqual(monitorMoney('￥1,200.98'),{cur:'¥',amount:1200.98});
assert.equal(monitorMoney('12.34').amount,12.34);
assert.equal(monitorMoney('$12.34元'),null);
assert.equal(monitorMoney('充值 30 元'),null);
assert.equal(monitorPaste('模型名称\t请求成功率\t平均延迟\nabc\t19%\t3毫秒').rows[0].seconds,0.003);
assert.equal(monitorTable([['Model','Uptime'],['A','105%'],['B','—']]),null);
assert.equal(monitorTable([['A','89%']],[0,1]).rows[0].rate,89);
assert.equal(monitorTable([['Model','Uptime'],...Array(505).fill(['A','90%'])]).rows.length,500);
const {monitorValid,monitorIndex,monitorStore,monitorUrl}=new Function('userHandle','hashStr',
  ['src/maintenance/sixai.js','src/maintenance/monitor-parser.js','src/maintenance/connection-sync.js','src/maintenance/site-monitor.js']
  .map(f=>readFileSync(f,'utf8')).join('\n')+';return {monitorValid,monitorIndex,monitorStore,monitorUrl}')(()=>account,x=>x);
let account='person1';
const key=monitorStore({id:'s1'});
account='person2';
assert.notEqual(key,monitorStore({id:'s1'}));
const route='http://demo.example/w?account=1#/wallet';
assert.equal(monitorUrl(route),route);
const report=monitorTable([['模型','成功率','最后调用','价格'],
  ['claude-sonnet-4@20250514','99%','3   分钟前',' $3 /  $15 '],
  ['<model>','100%','刚刚','免费']]);
assert.deepEqual(report.rows.map(({name,last,price})=>[name,last,price]),[
  ['claude-sonnet-4@20250514','3 分钟前','$3 / $15'],['<model>','刚刚','免费']]);
const now=Date.now(),table={t:now,rows:[{name:'a',rate:32}]},balance={amount:12,cur:'$',t:now};
assert.equal(monitorIndex({...table,t:now-900001}).size,0);
assert.equal(monitorIndex({...table,rows:table.rows.concat(table.rows)}).get('a'),null);
assert.deepEqual(monitorValid({table:{...table,t:now-3600000},balance:{...balance,t:now-86400000}}),{});
assert.deepEqual(monitorValid({clear:now,table,balance}),{clear:now});
assert.deepEqual(monitorValid({table:{...table,t:now+90000},balance:{...balance,cur:'?'}}),{});
const errors=[],files=new Map(), session={},local={},messages=[];
const b=await chromium.launch({executablePath:process.env.PW_CHROME||undefined});
async function page(opts) {
  const p=await b.newPage(opts);
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  return p;
}
async function tavern(mobile=false) {
  const p=await page(mobile?{isMobile:true,hasTouch:true,userAgent:'Android Mobile',viewport:{width:390,height:844}}:{});
  await p.route('**/user/files/*',r=>{
    const body=files.get(r.request().url().split('/').pop());
    return r.fulfill(body?{body}:{status:404});
  });
  await p.route('**/api/files/upload',r=>{
    const {name,data}=r.request().postDataJSON();
    files.set(name,Buffer.from(data,'base64').toString());
    return r.fulfill({json:{path:'/user/files/'+name}});
  });
  await p.route('https://**',r=>{errors.push('unexpected external request');return r.abort();});
  await p.goto('http://127.0.0.1:8765/test/site/index.html');
  await p.waitForFunction(()=>window.__mcdonalds?.open);
  await p.evaluate(async ()=>{
    const {oai_settings}=await import('/test/site/scripts/openai.js');
    const url='https://demo.example/v1';
    Object.assign(oai_settings,{custom_url:url,custom_model:'alpha'});
    const sites=[{id:'one',name:'一号站',url,source:'custom',model:'alpha',manualBalance:{amount:29,cur:'$',at:Date.now()-60000}},
      {id:'two',name:'二号站',url:url+'/b',source:'custom',model:'beta'},
      {id:'three',name:'三号站',url:'https://other.example/v1',readStatusUrl:'http://demo.example/models?group=a',readWalletUrl:'https://demo.example/#/wallet',source:'custom'}];
    SillyTavern.getContext().extensionSettings.mcdonalds={sites,activeSiteId:'one',connectionSync:true};
    window.__mcdonalds.open('conn');
    window.chrome={runtime:{id:'test',onMessage:{addListener(f){window.bridge=f},removeListener(){}}}};
  });
  await p.locator('.pa-six-link').waitFor();
  return p;
}
try {
  const pc=await tavern(),src=await page();
  const url='https://demo.example/pricing';
  await src.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:`
  <form><section><span role="button" aria-label="重新加载数据" onclick="window.clicks++"></span>
  <table><tr><th>Model Name</th><th>Average latency (ms)</th><th>Success Rate</th><th>Price</th></tr>
  <tr><td>alpha</td><td>1800</td><td id="rate">91%</td><td>$0.04/call</td></tr></table></section>
  <div><span>账户余额</span><b id="amount">$35.63</b></div>
  </form><div>私密备注</div>`}));
  await src.goto(url);
  const chrome={runtime:{id:'test',onMessage:{addListener(){}}},storage:{session:{get:()=>session}},tabs:{onRemoved:{addListener(){}},
    sendMessage(id,msg){assert.equal(id,1);return pc.evaluate(m=>new Promise(r=>window.bridge(m,{id:'test'},r)),msg)}}};
  const forward=new Function('chrome',read('worker.js')+';return forward;')(chrome);
  const sender={id:'test',frameId:0,tab:{id:2},url};
  await src.exposeFunction('send',v=>{messages.push(v);return forward(v,{...sender,url:src.url()})});
  await src.exposeFunction('saveRule',obj=>Object.assign(local,obj));
  await src.evaluate(()=>{
    window.clicks=0;
    window.chrome={runtime:{id:'test',sendMessage:window.send},storage:{local:{set:window.saveRule},onChanged:{addListener(){},removeListener(){}}}};
    const orig=Date.now; window.restoreClock=()=>Date.now=orig;
    window.advance=()=>Date.now=()=>orig()+301000;
    window.setInterval=fn=>{window.tick=fn;return 1};
    window.clearInterval=()=>window.tick=null;
  });
  async function popup(target,id) {
    const p=await page({viewport:{width:346,height:595}});
    await p.goto('http://127.0.0.1:8765/');
    await p.setContent(read('popup.html').replace('<script src="popup.js"></script>',''));
    await p.exposeFunction('execute',async ({files,code,args})=>{
      if(files) {for(const name of files) await target.addScriptTag({content:read(name)});return [];}
      return [{result:await target.evaluate('('+code+')(...'+JSON.stringify(args)+')')}];
    });
    await p.exposeFunction('store',({area,value})=>Object.assign(area==='session'?session:local,value));
    await p.evaluate(({id,url,local,session})=>{
      const area=name=>({get:()=>name==='session'?session:local,set:value=>window.store({area:name,value})});
      window.chrome={tabs:{query:()=>[{id,url}]},storage:{session:area('session'),local:area('local')},
        scripting:{executeScript:({files,func,args})=>window.execute({files,code:func?.toString(),args})}};
    },{id,url:target.url(),local,session});
    await p.addScriptTag({content:read('popup.js')});
    return p;
  }
  const bind=await popup(pc,1);
  await bind.click('#bind');
  await bind.getByText(/已连接 3/).waitFor();
  const pop=await popup(src,2);
  await pop.getByText(/识别到 1 个模型/).waitFor();
  assert.equal(await pop.inputValue('#target'),'');
  assert.equal(await pop.locator('#target option').count(),2);
  await pop.selectOption('#target',{label:'一号站'});
  assert(!await pop.isChecked('#money'));
  assert(!await pop.isChecked('#refresh'));
  assert.equal(messages.length,0);
  await pop.locator('summary',{hasText:'手动指定位置'}).click();
  await pop.click('#rescan');
  await pop.waitForTimeout(100);
  assert(Object.hasOwn(local,'rule:'+url));
  await pop.selectOption('#target',{label:'一号站'});
  await src.evaluate(()=>document.querySelector('#rate').textContent='92%');
  await pop.check('#refresh');
  await pop.click('#send');
  await pop.getByText(/已发送到/).waitFor();
  assert.equal(messages[0].balance,null);
  const msg=messages[0];
  assert.equal(msg.table.rows[0].rate,92);
  assert.equal(await forward(msg,{...sender,url:'https://else.example/pricing'}),false);
  assert.equal(await forward({...msg,key:'invalid'},sender),false);
  assert.equal(await forward({...msg,id:session.receiver.sites[2].id},sender),false);
  assert.equal(await forward(msg,{...sender,frameId:3}),false);
  await pop.locator('#manual summary').click();
  await pop.check('#money');
  await pop.screenshot({path:'test/shots/reader-popup.png'});
  await pop.click('#send');
  await pc.locator('.pa-six-link',{hasText:'35.63'}).waitFor();
  assert.equal(messages.at(-1).balance.amount,35.63);
  await src.evaluate(()=>{history.replaceState(null,'','?page=2');document.querySelector('#rate').textContent='99%';return window.tick()});
  assert.equal(messages.at(-1).table.rows[0].rate,99);
  assert.equal(messages.at(-1).balance,null);
  await src.evaluate(()=>{document.querySelector('#amount').textContent='$34.50';return window.tick()});
  assert.equal(messages.at(-1).table,null);
  await src.evaluate(()=>{window.advance();return window.tick()});
  assert.equal(await src.evaluate(()=>window.clicks),1);
  session.receiver.key='disconnected';
  await src.evaluate(()=>{const now=Date.now();Date.now=()=>now+310000;return window.tick()});
  assert.equal(await src.evaluate(()=>window.clicks),1);
  assert(await src.evaluate(()=>!window.tick));
  await src.evaluate(()=>{
    document.body.insertAdjacentHTML('beforeend','<table><tr><th>模型</th><th>成功率</th></tr><tr><td>other</td><td>80%</td></tr></table><p id="num">32.88</p>');
    window.mcdPage.pick('amount','rule',{unit:'¥'});
  });
  await src.click('#num');
  await src.waitForTimeout(100);
  assert(!JSON.stringify(local).includes('32.88'));
  const multi=await src.evaluate(r=>window.mcdPage.scan(r),local.rule);
  assert.equal(multi.multiple,true);
  assert.deepEqual(multi.balance,{amount:32.88,cur:'¥'});
  await src.evaluate(r=>window.mcdPage.pick('table','rule',r),local.rule);
  await src.click('#rate');
  await src.waitForTimeout(100);
  assert.equal((await src.evaluate(r=>window.mcdPage.scan(r),local.rule)).table.rows[0].name,'alpha');
  await pc.click('[data-a=monitor-all]');
  await pc.selectOption('.pa-six-panel select','1');
  await pc.click('.pa-six-panel details:first-child summary');
  await pc.fill('.pa-six-panel textarea','模型\t成功率\t价格\nalpha\t89%\t¥0.03/次');
  await pc.click('[data-import]');
  await pc.waitForTimeout(1350);
  const file=files.get('mcd-connections-v1-desktop.txt');
  assert(!/example|私密备注|receiver|one"/.test(file));
  const records=JSON.parse(file).monitors;
  assert.equal(records.length,2);
  assert.equal(records[0].table.rows[0].seconds,1.8);
  assert.equal(records[0].balance.amount,34.5);
  assert.equal(JSON.parse(file).manual[0].amount,29);
  const phone=await tavern(true);
  await phone.locator('.pa-six-link',{hasText:'34.50'}).waitFor();
  await phone.click('[data-a=monitor-all]');
  await phone.locator('.pa-six-row').nth(1).waitFor();
  await phone.waitForTimeout(800);
  assert.match(await phone.locator('.pa-six-row').first().innerText(),/99%/);
  await phone.click('[data-family="4C"]');
  await phone.click('[data-family="4A"]');
  assert.equal(await phone.locator('[data-family][aria-pressed=true]').count(),2);
  assert.equal(await phone.locator('.pa-six-row').count(),0);
  await phone.click('[data-family=""]');
  await phone.locator('.pa-six-row').nth(1).waitFor();
  await phone.screenshot({path:'test/shots/monitor-compare.png'});
  await phone.selectOption('.pa-six-panel select','2');
  await phone.locator('[data-jump="0"]').waitFor();
  assert(await phone.locator('.pa-six-panel [type=search]').isHidden());
  await phone.evaluate(()=>document.querySelector('#mcd-root').dataset.theme='mist');
  await phone.waitForTimeout(350);
  await phone.screenshot({path:'test/shots/monitor-empty.png'});
  await phone.click('[data-jump="0"]');
  assert.equal(await phone.inputValue('.pa-six-panel select'),'0');
  await phone.screenshot({path:'test/shots/monitor-data.png'});
  await phone.click('[data-config] summary');
  await phone.click('[data-clear]');
  await phone.locator('.pa-six-row').waitFor({state:'detached'});
  await phone.waitForTimeout(1200);
  assert(JSON.parse(files.get('mcd-connections-v1-mobile.txt')).monitors[0].clear);
  await phone.fill('[data-url=status]',route);
  await phone.click('[data-save]');
  assert.match(await phone.locator('.pa-six-panel [role=status]').innerText(),/已保存/);
  assert.equal(await phone.evaluate(()=>SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].readStatusUrl),route);

  // 第三个站点分别使用带查询参数的 HTTP 监控页和 Hash 钱包页。
  session.receiver.key=msg.key;
  const third=session.receiver.sites[2];
  const http={...msg,source:'http://demo.example/models',id:third.id};
  assert.equal(await forward(http,{...sender,url:third.status}),true);
  assert.equal(await forward(http,{...sender,url:http.source+'?group=b'}),false);
  await src.evaluate(()=>{
    window.restoreClock();
    history.replaceState(null,'','/#/wallet');
  });
  const wallet=await popup(src,2);
  await wallet.locator('#preview',{hasText:'网页余额'}).waitFor();
  await wallet.selectOption('#target',{label:'三号站'});
  assert(await wallet.isDisabled('#models'));
  assert(!await wallet.isChecked('#money'));
  await wallet.check('#money');
  await wallet.click('#send');
  await wallet.getByText(/已发送到 三号站/).waitFor();
  assert.equal(messages.at(-1).id,third.id);
  assert.equal(messages.at(-1).balance.amount,34.5);
  const count=messages.length;
  await src.evaluate(()=>{location.hash='#/other';return window.tick()});
  assert(await src.evaluate(()=>!window.tick));
  assert.equal(messages.length,count);
  // 模型广场先显示同步提示，随后渲染带图标的标题和分层 div 行。
  await src.evaluate(()=>{
    history.replaceState(null,'','/pricing/new');
    document.body.innerHTML='<section><h3><i></i>模型运行状态</h3><div>default 分组 · 成功率近60分钟</div><div id="status">正在同步模型状态...</div></section>';
  });
  const grid=await popup(src,2);
  await grid.locator('#count',{hasText:'正在同步'}).waitFor();
  await src.evaluate(()=>{
    const stamp=new Date().toTimeString().slice(0,5);
    document.querySelector('h3+div').textContent+=' · '+stamp+' 更新';
    document.querySelector('#status').innerHTML='<div><b>模型</b><b>平均耗时</b><b>成功率</b><b>最近调用</b></div><div><div><span>[0.065/次]【抗截断】gemini-4-hydrogen</span><span>20.7s</span><span><i></i>100%</span><span>12/20 10:27</span></div><div><span>[0.65x]【Gemini | 4A &amp; 4C】gemini-4-carbon</span><span>50s</span><span>99%</span><span>12/20 10:57</span></div></div>';
  });
  await grid.locator('#count',{hasText:'识别到 2 个模型'}).waitFor();
  await grid.selectOption('#target',{label:'一号站'});
  await grid.screenshot({path:'test/shots/reader-grid.png'});
  const parsed=await src.evaluate(()=>window.mcdPage.scan({}).table);
  assert.equal(parsed.group,'default');
  assert.deepEqual(parsed.rows.map(r=>[r.rate,r.seconds,r.last]),[[100,20.7,'12/20 10:27'],[99,50,'12/20 10:57']]);
  await grid.click('#retry');
  await grid.locator('#count',{hasText:'识别到 2 个模型'}).waitFor();
  console.log('✓ 已打开弹窗自动等到状态表，识别最近调用、图标标题和分层网格，跨站切换成功');
  assert.deepEqual(errors,[]);
  console.log('✓ 通用助手打包、解析、弹窗与转发、点选、断开、多站对比、手填隔离、手机同步与清除');
} finally {await b.close()}
