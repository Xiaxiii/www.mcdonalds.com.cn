// 用本地表格和模拟的 chrome.* 接口检验浏览器扩展的读取及消息传递。无需外部连接。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const browser = await chromium.launch({executablePath:process.env.PW_CHROME || undefined});
try {
  const source = readFileSync('src/maintenance/sixai.js', 'utf8');
  const parser = source.slice(source.indexOf('function sixParse('),source.indexOf('// END SIX PARSER'));
  const pc = await browser.newPage();
  const pricing = await browser.newPage();
  const errors = [];
  for (const p of [pricing,pc]) p.on('pageerror',e=>errors.push(e.message));
  await pc.setContent('<style id="mcd-style"></style>');
  await pc.evaluate(()=>{
    window.chrome = {action:{onClicked:{addListener(f){window.start=f}},setTitle(){},setBadgeText({text}){window.badge=text}},
      scripting:{async executeScript({func}){return [{result:await func()}]}},
      storage:{onChanged:{addListener(f){window.update=f}},local:{get(){return {}}}}};
    document.addEventListener('mcd-six-status',e=>window.snapshot=JSON.parse(e.detail));
  });
  await pc.addScriptTag({path:'sixai-reader/worker.js'});
  await pc.evaluate(()=>window.start({id:1}));
  assert.equal(await pc.evaluate(()=>window.badge),'ON');
  await pricing.exposeFunction('deliver',data=>pc.evaluate(v=>window.update({snapshot:{newValue:v.snapshot}},'local'),data));
  await pricing.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`
   <div>测试账号信息不应上传</div>
   <section><h2>模型运行状态</h2><div>default · 成功率近60分钟 · <span id="stamp"></span> 更新</div><button onclick="window.clicks++">刷新</button>
   <table><thead><tr><th>模型</th><th>平均耗时</th><th>成功率</th><th>最后调用</th></tr></thead>
   <tbody><tr><td>[0.65x]【Gemini | 4A & 4C】gemini-4-carbon</td><td>49.6s</td><td id="rate">100%</td><td>12/19 22:31</td></tr></tbody></table></section>`}));
  await pricing.goto('http://127.0.0.1:8765/pricing');
  await pricing.clock.install();
  await pricing.evaluate(()=>{
    window.clicks=0;
    document.querySelector('#stamp').textContent=new Date().toTimeString().slice(0,5);
    window.chrome={runtime:{id:'test'},storage:{local:{set:deliver}}};
  });
  await pricing.addScriptTag({content:parser});
  await pricing.addScriptTag({path:'sixai-reader/reader.js'});
  await pc.waitForFunction(()=>window.snapshot?.rows?.length===1,null,{timeout:3000});
  const snapshot=await pc.evaluate(()=>window.snapshot);
  assert.equal(snapshot.rows[0].rate,100);
  assert.equal(snapshot.rows[0].seconds,49.6);
  assert.doesNotMatch(JSON.stringify(snapshot),/测试账号信息/);
  await pricing.evaluate(()=>document.querySelector('#rate').textContent='77.4%');
  await pricing.clock.fastForward(5000);
  await pc.waitForFunction(()=>window.snapshot.rows[0].rate===77.4,null,{timeout:3000});
  assert.equal(await pricing.evaluate(()=>window.clicks),0);
  await pricing.check('input');
  await pricing.clock.fastForward(301000);
  assert.equal(await pricing.evaluate(()=>window.clicks),1);
  assert.deepEqual(errors,[]);
  console.log('✓ 从模拟广场表格读取、转发状态，表外信息不传输，自动刷新需手动开启');
} finally {await browser.close();}
