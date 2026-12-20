import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let sent = 0;
  await page.route('**/api/backends/chat-completions/generate', r => {
    sent++;
    return r.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.goto('http://127.0.0.1:8765/test/site/index.html');
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async () => {
    const c = window.SillyTavern.getContext();
    c.extensionSettings.mcdonalds = { sites: [{ id: 's1', name: '中转', source: 'custom', url: 'https://example.com/v1', model: 'claude-x', models: ['claude-x', 'claude-y', 'gemini-z'] }], activeSiteId: 's1' };
    c.ChatCompletionService = { presetToGeneratePayload: async (a, b, o) => o };
    window.__mcdonalds.open('conn');
    await c.eventSource.emit('generation_started', 'normal');
    await c.eventSource.emit('message_received', 1);
    await c.eventSource.emit('generation_ended');
  });
  await page.click('[data-a=livemodel]');
  await page.click('[data-v=recent]');
  const rows = page.locator('.pa-mpick-list [data-m]');
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /已回复/);
  assert.equal(sent, 0);
  await page.screenshot({ path: 'test/shots/recent-models.png' });
  await rows.first().click();
  await page.locator("[data-v=recent]").waitFor({ state: "detached" });
  await page.click('.pa-live [data-a=testmodel]');
  await page.locator('.pa-live .pa-live-resslot .bad').waitFor();
  await page.click('[data-a=livemodel]');
  await rows.first().waitFor();
  assert.equal(await page.locator('[data-v=recent]').count(), 0);
  assert.match(await rows.first().innerText(), /测试失败/);
  assert.equal(sent, 1);
  assert.deepEqual(errors, []);
  console.log('✓ 回复自动记入近期成功，测试失败后移除，不额外发送消息');
} finally { await browser.close(); }
