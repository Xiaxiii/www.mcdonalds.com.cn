// 模拟酒馆拒绝访问，不向实际站点发送请求。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let reads = 0, uploads = 0, redirects = 0, proxies = 0, relays = 0;
  let fileResponse = { status: 401 }, uploadResponse = {status:403};
  let blocked = false;
  await page.route('**/user/files/*', r => { reads++; return r.fulfill(fileResponse); });
  await page.route('**/api/files/upload', r => {
    uploads++;
    return r.fulfill(uploadResponse || {json:{path:'user/files/'+r.request().postDataJSON().name}});
  });
  await page.route('**/login', r => { redirects++; return r.fulfill({status:200}); });
  await page.route('**/proxy/**', r => { proxies++; return r.fulfill({status:401}); });
  await page.route('**/api/secrets/find', r => r.fulfill({json:{ value:'mock-value' }}));
  await page.route('https://example.com/**', r => r.abort());
  await page.route('**/api/backends/chat-completions/status', r => {
    relays++;
    return r.fulfill(blocked ? {status:401} : {json:{error:true}});
  });
  await page.goto('http://127.0.0.1:8765/test/site/index.html');
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async () => {
    const sec = await import('/test/site/scripts/secrets.js');
    sec.secret_state.api_key_custom.push({id:'k1', value:'key', active:true});
    const s = window.SillyTavern.getContext().extensionSettings;
    s.mcdonalds = { sites: [{id:'s1',source:'custom',url:'https://example.com/v1',secretId:'k1',name:'示例',model:'claude-x',manualBalance:{amount:5,cur:'$',at:Date.now()}}], activeSiteId:'s1', balanceAuto:true };
    window.__mcdonalds.open('conn');
  });
  const query = page.locator('.pa-live [data-a=balq]');
  await query.click();
  await page.locator('.pa-bal').getByText(/跨域/).waitFor();
  assert.equal(proxies,0);
  assert.ok(relays > 0);
  blocked = true;
  const before = relays;
  await query.click();
  await page.locator('.pa-bal').getByText(/酒馆需要登录/).waitFor();
  await page.evaluate(()=>window.SillyTavern.getContext().eventSource.emit('generation_ended'));
  await page.waitForTimeout(1750);
  assert.equal(relays,before+1);
  console.log('✓ 跨域和转发失败后未再使用酒馆代理，酒馆拒绝后暂停自动查余额');
  const retry=page.locator('[data-a=syncnow]');
  const paused=page.locator('.pa-conn-sync').getByText(/同步已暂停/);
  await page.locator('.pa-conn-sync .pa-switch').click();
  await paused.waitFor();
  assert.equal(reads,1);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(650);
  assert.equal(reads,1);
  for (const response of [{status:302,headers:{location:'/login'}},{contentType:'text/html',body:'<html>login</html>'}]) {
    fileResponse = response;
    const n=reads;
    await retry.click();
    await paused.waitFor();
    assert.equal(reads,n+1);
  }
  assert.equal(redirects,0);
  assert.equal(uploads,0);
  fileResponse={status:404};
  await retry.click();
  await paused.waitFor();
  assert.equal(uploads,1);
  uploadResponse=null;
  await retry.click();
  await page.locator('.pa-conn-sync').getByText(/上次同步/).waitFor();
  assert.equal(uploads,2);
  assert.deepEqual(errors,[]);
  console.log('✓ 文件读取与上传遇 401、403、重定向或登录页后暂停，手动重试可恢复');
} finally {await browser.close();}
