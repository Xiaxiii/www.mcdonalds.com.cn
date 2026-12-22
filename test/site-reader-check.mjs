// 浏览器与酒馆均为本地测试页面，模拟 chrome.* 的消息传递，使用打包的七个文件。
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const read=name=>execFileSync(process.platform==='win32'?'python':'python3',['-c',
  'import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))','dist/钦天监-1.1.0.zip',name],{encoding:'utf8'});
const manifest=JSON.parse(read('manifest.json'));
assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
assert(!manifest.host_permissions);
assert.equal(manifest.name,"钦天监");
assert.deepEqual(manifest.optional_host_permissions,["https://*/*","http://*/*"]);
const {sixParse,monitorRatio}=new Function(read("parser.js")+";return {sixParse,monitorRatio}")();
assert.equal(sixParse("model-no-calls — — —\n[0.65x]gemini-4-carbon 12.3s 98.5% 12/20 13:59").rows[0].name,"[0.65x]gemini-4-carbon");
assert.equal(monitorRatio("1美元=1.5元").price,1.5);
assert.equal(monitorRatio("$1 = ¥0.8").price,0.8);
assert.equal(monitorRatio("1 元 = 2 刀").price,0.5);
assert.equal(monitorRatio("1:2"),null);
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
  p.setDefaultTimeout(15000);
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
  const chrome={runtime:{id:'test',onMessage:{addListener(){}}},storage:{local:{get:()=>local},session:{get:()=>session}},tabs:{onUpdated:{addListener(){}},onRemoved:{addListener(){}},
    sendMessage(id,msg){assert.equal(id,1);return pc.evaluate(m=>new Promise(r=>window.bridge(m,{id:'test'},r)),msg)}}};
  const {forward,restoreReader}=new Function('chrome',read('worker.js')+';return {forward,restoreReader};')(chrome);
  const rank=new Function('chrome',read('worker.js')+';return readerRank;')(chrome);
  assert.equal(rank({origin:'https://api.demo.example'},new URL('https://panel.demo.example/pricing')),1);
  assert.equal(rank({origin:'https://a.workers.dev'},new URL('https://b.workers.dev')),0);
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
    await p.exposeFunction('ping',msg=>chrome.tabs.sendMessage(1,msg));
    await p.exposeFunction('forget',key=>{delete local[key]});
    await p.exposeFunction('store',({area,value})=>Object.assign(area==='session'?session:local,value));
    await p.evaluate(({id,url,local,session})=>{
      const area=name=>({remove:window.forget,get:()=>name==='session'?session:local,set:value=>window.store({area:name,value})});
      window.chrome={permissions:{request:async()=>false},tabs:{sendMessage:(id,msg)=>window.ping(msg),query:()=>[{id,url}]},storage:{session:area('session'),local:area('local')},
        scripting:{executeScript:({files,func,args})=>window.execute({files,code:func?.toString(),args})}};
    },{id,url:target.url(),local,session});
    await p.addScriptTag({content:read('popup.js')});
    return p;
  }
  const bind=await popup(pc,1);
  await bind.click('#bind');
  await bind.getByText(/已连接 3/).waitFor();
  // 已绑定的酒馆刷新时，等候异步挂载，并沿用绑定会话。
  const origin=new URL(pc.url()).origin;
  const oldKey=session.receiver.key;
  let injected=0;
  chrome.permissions={contains:async ({origins})=>origins[0]===origin+"/*"};
  chrome.storage.local.set=async o=>Object.assign(local,o);
  chrome.storage.session.set=async o=>Object.assign(session,o);
  chrome.scripting={executeScript:async({target,func,args})=>{
    injected++;
    assert.equal(target.tabId,1);
    return [{result:await pc.evaluate('('+func.toString()+')(...'+JSON.stringify(args)+')')}];
  }};
  await restoreReader(3,"https://unrelated.example/");
  assert.equal(injected,0);
  await pc.evaluate(()=>{
    const style=document.querySelector("#mcd-style");style.id="late-style";
    window.bridge=null;setTimeout(()=>style.id="mcd-style",350);
  });
  await restoreReader(1,pc.url());
  assert.equal(session.receiver.key,oldKey);
  assert.equal(injected,1);
  assert(await chrome.tabs.sendMessage(1,{type:"mcd-ping",key:oldKey}));
  const pop=await popup(src,2);
  await pop.getByText(/识别到 1 个模型/).waitFor();
  assert.equal(await pop.inputValue('#target'),'');
  assert.equal(await pop.locator('#target option').count(),2);
  await pop.selectOption('#target',{label:'一号站'});
  assert(await pop.isChecked('#money'));
  await pop.uncheck('#money');
  assert(!await pop.isChecked('#refresh'));
  assert.equal(messages.length,0);
  await pop.locator('summary',{hasText:'手动指定位置'}).click();
  await pop.click('#rescan');
  await pop.waitForTimeout(100);
  assert(Object.hasOwn(local,'rule:'+url));
  await pop.uncheck('#money');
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
  const prompt=pc.locator('.pa-sheet-mask:not(.pa-out) [aria-label="同步网页余额"]');
  await prompt.getByText("保留现有").click();
  assert.match(await pc.locator(".pa-bal-total").innerText(),/29\.00/);
  assert(!/35.63/.test(await pc.locator(".pa-six-link").innerText()));
  // 新会话再次收到同一笔余额，可重新决定是否覆盖。
  const second=await tavern();
  await second.click('[data-g="close"]');
  await second.locator('#mcd-root').waitFor({state:'hidden'});
  await second.evaluate(data=>document.dispatchEvent(new CustomEvent("mcd-reader-delivery",{detail:JSON.stringify(data)})),{id:msg.id,balance:messages.at(-1).balance});
  assert.equal(await second.locator('[aria-label="同步网页余额"]').count(),0);
  await second.evaluate(()=>window.__mcdonalds.open('conn'));
  await second.getByText("以后自动覆盖",{exact:true}).click();
  await second.locator('.pa-bal-total',{hasText:'35.63'}).waitFor();
  assert.match(await second.locator('.pa-bal-main').innerText(),/网页/);
  await second.close();
  await src.evaluate(()=>{document.querySelector('#amount').textContent='$35.64';return window.tick()});
  await prompt.getByText("以后自动覆盖").click();
  await pc.locator('.pa-bal-total',{hasText:'35.64'}).waitFor();
  await src.evaluate(()=>{document.querySelector('#amount').textContent='$35.63';return window.tick()});
  await pc.locator('.pa-bal-total',{hasText:'35.63'}).waitFor();
  assert.equal(messages.at(-1).balance.amount,35.63);
  await src.evaluate(()=>{history.replaceState(null,'','?page=2');document.querySelector('#rate').textContent='99%';return window.tick()});
  assert.equal(messages.at(-1).table.rows[0].rate,99);
  assert.equal(messages.at(-1).balance,null);
  await src.evaluate(()=>{document.querySelector('#amount').textContent='$34.50';return window.tick()});
  assert.equal(messages.at(-1).table,null);
  await pc.locator('.pa-bal-total',{hasText:'34.50'}).waitFor();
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
  assert.deepEqual(multi.balance,{amount:32.88,cur:'$'});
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
  assert.equal(JSON.parse(file).manual[0].amount,34.5);
  const phone=await tavern(true);
  await phone.locator('.pa-bal-total',{hasText:'34.50'}).waitFor();
  await phone.click('[data-a=monitor-all]');
  await phone.locator('.pa-six-row').nth(1).waitFor();
  await phone.waitForTimeout(800);
  assert.match(await phone.locator('.pa-six-row').first().innerText(),/99%/);
  assert.equal(await phone.locator('[data-family="4C"]').count(),0);
  assert.equal(await phone.locator('[data-family="4A"]').count(),0);
  await phone.click('[data-family="其他"]');
  assert.equal(await phone.locator('.pa-six-row').count(),2);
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
  assert(await wallet.isChecked('#money'));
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
  const restored=[];
  chrome.permissions.contains=async()=>true;
  const savedWatch={siteId:msg.id,origin:"https://demo.example",models:true,money:false,refresh:true,watch:true};
  local["watch:"+origin+"|https://demo.example"]=savedWatch;
  local["pref:"+origin+"|"+msg.id]=savedWatch;
  session["choice:"+origin+"|https://demo.example|2"]=msg.id;
  chrome.scripting.executeScript=async o=>{restored.push(o);return []};
  await restoreReader(99,url);
  assert.equal(restored.length,0,"同域多账号的新标签不能盲选");
  await restoreReader(2,url);
  assert.deepEqual(restored[0].files,["parser.js","page.js"]);
  assert.equal(restored[1].args[0].key,oldKey);
  assert.equal(restored[1].args[0].refresh,true);
  const extra=await src.evaluate(()=>{
    document.body.innerHTML='<table><tr><th>模型/渠道</th><th>近60分钟成功率</th><th>首字延迟</th></tr></table><table><tr><td>test</td><td>90%</td><td>400ms</td></tr></table><div><span><i></i>可用额度</span><b>¥73</b></div><p>余额 ¥73</p><p>1 美元 = 1.5 元</p>';
    const split=window.mcdPage.scan({});
    document.body.innerHTML='<div><div><span>alpha</span><span>91%</span><span>1s</span></div></div>';
    return [split,window.mcdPage.scan({map:[0,1,2]})];
  });
  assert.equal(extra[0].balance.ratio.price,1.5);
  assert.equal(extra[0].table.rows[0].seconds,0.4);
  assert.equal(extra[1].table.rows[0].rate,91);
  assert.deepEqual(errors,[]);
  console.log('✓ 通用助手打包、解析、弹窗与转发、点选、断开、多站对比、网页余额确认、手机同步与清除');
} finally {await b.close()}
