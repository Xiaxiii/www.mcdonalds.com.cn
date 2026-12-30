// 逐个切换配色，核对最终显示的背景，避免只检查设置值或根节点标记。
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(() => window.__mcdonalds.open("more", "look"));
  const root = page.locator("#mcd-root");
  const shell = root.locator(".pa-shell");
  const themes = await root.locator("[data-theme-id]").evaluateAll((bs) => bs.map((b) => b.dataset.themeId));
  assert.ok(themes.includes("oat") && themes.includes("dusk"));
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#376690";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(",")[1];
  });
  const upload = async () => {
    await page.setInputFiles("[data-bg=file]", { name: "sample.png", mimeType: "image/png", buffer: Buffer.from(image, "base64") });
    await page.waitForSelector(".pa-has-bg .pa-shell");
  };
  const bg = () => shell.evaluate((el) => getComputedStyle(el).backgroundImage);
  const select = async (id) => {
    await root.locator(`[data-theme-id="${id}"]`).click();
    await page.waitForSelector(`#mcd-root[data-theme="${id}"]`);
  };
  await select("oat");
  const original = await bg();
  await upload();
  const misses = [];
  for (const id of themes) {
    await select(id);
    if (!(await bg()).includes("blob:")) misses.push(id);
  }
  await select("oat");
  await page.locator("[data-bg=veil]").fill("20");
  const veil = await root.evaluate((el) => el.style.getPropertyValue("--pa-bg-veil"));
  await page.click("[data-bg=off]");
  await page.waitForSelector(".pa-has-bg", { state: "detached" });
  assert.equal(await bg(), original, "移除自定义图片后恢复配色");
  assert.deepEqual(misses, [], "自定义背景被以下配色覆盖");
  await upload();
  assert.ok((await bg()).includes("blob:"), "在油画主题下重新选图也可见");
  assert.ok((await bg()).includes(veil), "保留遮罩浓度");
  assert.deepEqual(errors, []);
  console.log(themes.length + " 种配色的壁纸、遮罩和恢复检查通过");
} finally {
  await browser.close();
}
