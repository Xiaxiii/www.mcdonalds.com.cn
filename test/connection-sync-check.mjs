import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const files = new Map(), errors = [];
let fail = false, writes = 0, reads = 0, usage = 100;
const cors = { 'access-control-allow-origin': '*' };
async function device(mobile) {
  const page = await browser.newPage(mobile ? { viewport: { width: 390, height: 844 }, userAgent: "Android Mobile", isMobile: true, hasTouch: true } : {});
  page.setDefaultTimeout(7000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/user/files/*', r => {
    reads++;
    const body = files.get(r.request().url().split('/').pop());
    return r.fulfill(fail ? { status: 503 } : body ? { body } : { status: 404 });
  });
  await page.route('**/api/files/upload', r => {
    const { name, data } = r.request().postDataJSON();
    const body = Buffer.from(data, 'base64').toString();
    assert.doesNotMatch(body, /sk-secret|example.com|不要上传|secret-ref|private-note|secretId|Authorization/);
    files.set(name, body);
    writes++;
    return r.fulfill({ json: { path: '/user/files/' + name } });
  });
  await page.route('**/api/secrets/find', r => r.fulfill({ json: { value: 'sk-secret' } }));
  await page.route('https://example.com/v1/dashboard/billing/subscription', r => r.fulfill({ json: { hard_limit_usd: 1e8 }, headers: cors }));
  await page.route('https://example.com/v1/dashboard/billing/usage**', r => r.fulfill({ json: { total_usage: usage }, headers: cors }));
  await page.goto('http://127.0.0.1:8765/test/site/index.html');
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async mobile => {
    const sec = await import('/test/site/scripts/secrets.js');
    sec.secret_state.api_key_custom.push({ id: 'secret-ref', value: 'est', active: true });
    const c = window.SillyTavern.getContext();
    const model = mobile ? 'claude-y' : 'claude-x';
    c.chat[1].mes = '不要上传';
    const m = await import('/test/site/scripts/openai.js');
    m.oai_settings.custom_model = model;
    c.extensionSettings.mcdonalds = { sites: [{ id: 's1', name: '中转', source: 'custom', url: 'https://example.com/v1', model, models: ['claude-x','claude-y','unused'], secretId: 'secret-ref', note: 'private-note' }], activeSiteId: 's1' };
    window.__mcdonalds.open('conn');
    await c.eventSource.emit('generation_started', 'normal');
    await c.eventSource.emit('message_received', 1);
    await c.eventSource.emit('generation_ended');
  }, mobile);
  return page;
}
async function enable(page) {
  await page.locator('.pa-conn-sync .pa-switch').click();
  await page.locator('.pa-conn-sync').getByText(/上次同步/).waitFor();
}
async function sync(page) {
  const done = page.waitForResponse(r => r.url().includes('user/files/'));
  await page.click('[data-a=syncnow]');
  await done;
  await page.locator('[data-a=syncnow]:enabled').waitFor();
}
async function records(page) {
  return page.evaluate(() => {
    const read = prefix => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('mcdonalds:' + prefix + ':'))?.[1] || '[]');
    return [read('balance').length, read('model-history').map(x => x.model).sort(), window.SillyTavern.getContext().extensionSettings.mcdonalds.sites[0].manualBalance?.amount];
  });
}
async function manual(page, amount) {
  await page.click('.pa-live [data-a=balset]');
  await page.locator('.pa-sheet input').fill(amount);
  await page.click('.pa-sheet .pa-btn-primary');
  await page.locator('.pa-live [data-a=balq]:enabled').waitFor();
}
try {
  const [pc, phone] = await Promise.all([device(false), device(true)]);
  await manual(pc, '$30');
  assert.equal(reads + writes, 0);
  await Promise.all([enable(pc), enable(phone)]);
  assert.equal(files.size, 2);
  await sync(phone);
  await sync(pc);
  assert.deepEqual(await records(phone), [1, ['claude-x','claude-y'], 30]);
  assert.deepEqual(await records(pc), await records(phone));
  console.log('✓ 默认关闭，电脑与手机同时写入，合并余额与两个模型，未上传凭据、网址或对话');
  usage = 170;
  await phone.click('[data-a=balq]');
  await phone.locator('.pa-bal-total', { hasText: /^29\.30$/ }).waitFor();
  await sync(phone);
  await sync(pc);
  const before = writes;
  await sync(pc);
  await sync(phone);
  assert.equal(writes, before);
  assert.deepEqual(await records(pc), [2, ['claude-x','claude-y'], 29.3]);
  assert.deepEqual(await records(pc), await records(phone));
  console.log('✓ 反复同步不重复扣费，不重复上传');
  await phone.screenshot({ path: 'test/shots/connection-sync.png' });
  fail = true;
  await sync(phone);
  await phone.locator('.pa-conn-sync').getByText(/同步失败/).waitFor();
  assert.equal(writes, before);
  assert.deepEqual(await records(pc), await records(phone));
  fail = false;
  await manual(pc, '');
  await sync(pc);
  await sync(phone);
  assert.equal((await records(phone))[2], undefined);
  await phone.locator('.pa-conn-sync .pa-switch').click();
  assert.equal(await phone.locator('[data-a=syncnow]').count(), 0);
  assert.deepEqual(errors, []);
  console.log('✓ 读取失败保留本地记录，恢复后同步清除手填余额，可随时关闭');
} finally { await browser.close(); }
