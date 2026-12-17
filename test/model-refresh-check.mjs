// 主、副 API 刷新模型时，返回的名单替换旧名单，当前模型仍可手动使用。
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const lists = new Map();
  await page.route("**/api/secrets/rotate", (route) => route.fulfill({ status: 404 }));
  await page.route("**/api/backends/chat-completions/status", async (route) => {
    const secret = await page.evaluate(() => window.activeRefreshKey());
    const list = lists.get(secret);
    await route.fulfill(list ? { json: { data: list.map((id) => ({ id })) } } : { status: 401 });
  });
  await page.goto(process.env.PA_TEST_URL || "http://127.0.0.1:8765/test/site/index.html");
  await page.waitForFunction(() => window.__mcdonalds?.open);
  await page.evaluate(async () => {
    const { secret_state } = await import("/test/site/scripts/secrets.js");
    secret_state.api_key_custom.push({ id: "main", active: true }, { id: "group" }, { id: "aux" });
    window.activeRefreshKey = () => secret_state.api_key_custom.find((k) => k.active)?.id;
    document.body.insertAdjacentHTML("beforeend", `<div hidden><input id="custom_model_id" value="retired"><select id="model_custom_select"><option value="">None</option><option value="retired">retired</option><option value="native-old">native-old</option></select></div>`);
    const live = window.__mock.live;
    live.custom_model = "retired";
    $("#custom_model_id").on("input", function () { live.custom_model = this.value; });
    $("#model_custom_select").val("retired").on("change", function () { $("#custom_model_id").val(this.value).trigger("input"); });
    window.refreshSettings = { sites: [{ id: "main", secretId: "main", name: "主站", source: "custom", url: live.custom_url, model: "retired", models: ["retired", "cache-old"] }], activeSiteId: "main", aux: { channels: [{ id: "standalone", secretId: "aux", name: "独立渠道", url: "https://aux.example/v1", model: "aux-old", models: ["aux-old"] }], use: {} } };
    window.SillyTavern.getContext().extensionSettings.mcdonalds = window.refreshSettings;
    window.__mcdonalds.open("conn");
  });

  const top = page.locator(".pa-sheet-mask:not(.pa-out)").last();
  const settings = () => page.evaluate(() => window.refreshSettings);
  const options = () => page.locator("#model_custom_select option").evaluateAll((items) => items.map((item) => item.value).filter(Boolean));
  const togglePicker = () => page.locator("[data-a=livemodel]").click();
  const closePicker = async () => {
    await page.keyboard.press("Escape");
    await page.locator(".pa-mpick").waitFor({ state: "detached" });
  };
  const refreshMain = async () => {
    await page.locator("[data-a=livefetch]").click();
    await page.locator("[data-a=livefetch]:enabled").waitFor();
  };

  lists.set("main", ["fresh-a", "fresh-b", "fresh-b"]);
  await refreshMain();
  assert.deepEqual(await options(), ["fresh-a", "fresh-b"]);
  assert.deepEqual((await settings()).sites[0].models, ["fresh-a", "fresh-b"]);
  assert.equal(await page.locator("#custom_model_id").inputValue(), "retired");
  await togglePicker();
  assert.deepEqual(await top.locator(".pa-mpick-item").evaluateAll((items) => items.map((item) => item.dataset.m)), ["fresh-a", "fresh-b"]);
  assert.match(await top.locator(".pa-mcur-miss").textContent(), /retired/);
  await closePicker();

  lists.set("main", []);
  await refreshMain();
  assert.deepEqual(await options(), []);
  assert.deepEqual((await settings()).sites[0].models, []);
  await page.evaluate(() => {
    document.querySelector("#model_custom_select").add(new Option("native-old", "native-old"));
    window.__mcdonalds.open("aux");
    window.__mcdonalds.open("conn");
  });
  assert.deepEqual(await options(), [], "页面重绘时酒馆的旧选项不能覆盖空名单");
  await togglePicker();
  await top.locator(".pa-mcur-miss").waitFor();
  assert.equal(await top.locator(".pa-mpick-item").count(), 0);
  await top.locator(".pa-mfind-in").fill("manual-model");
  await top.locator("[data-m=manual-model]").waitFor();
  await closePicker();
  console.log("✓ 主 API 刷新替换原生下拉和站点名单，空名单不显示旧模型，仍可手填");

  lists.set("main", ["linked-a", "linked-b"]);
  await refreshMain();
  lists.delete("main");
  await refreshMain();
  assert.deepEqual(await options(), ["linked-a", "linked-b"], "单次请求失败保留上次结果");
  await page.evaluate(() => window.__mcdonalds.open("aux"));
  await page.locator('.pa-aux [data-a="add"]').click();
  await top.getByText("从主 API 的站点添加", { exact: true }).click();
  await top.locator('[data-v="main"]').click();
  await top.locator(".pa-mpick").waitFor();
  assert.deepEqual(await top.locator(".pa-mpick-item").evaluateAll((items) => items.map((item) => item.dataset.m)), ["linked-a", "linked-b"]);
  await closePicker();

  const save = () => top.getByRole("button", { name: "保存", exact: true }).click();
  const editAux = () => page.locator('[data-ch="standalone"] [data-a="edit"]').click();
  const refreshAux = async () => {
    const refresh = top.locator("[data-f=fetch]");
    await refresh.click();
  };
  lists.set("aux", ["aux-fresh"]);
  await editAux();
  await refreshAux();
  await top.locator(".pa-mpick").waitFor();
  assert.deepEqual(await top.locator(".pa-mpick-item").evaluateAll((items) => items.map((item) => item.dataset.m)), ["aux-fresh"]);
  await closePicker();
  await save();
  await top.waitFor({ state: "hidden" });
  assert.deepEqual((await settings()).aux.channels[0].models, ["aux-fresh"]);
  assert.equal(await page.evaluate(() => window.activeRefreshKey()), "main");
  await editAux();
  lists.set("aux", []);
  await refreshAux();
  await page.getByText("站点未返回模型，可手动输入模型名称", { exact: true }).waitFor();
  assert.equal(await top.locator(".pa-mpick").count(), 0);
  await save();
  await top.waitFor({ state: "hidden" });
  assert.deepEqual((await settings()).aux.channels[0].models, []);
  console.log("✓ 副 API 同源站点只列最新模型，独立渠道的候选和保存记录同步替换");

  await page.evaluate(() => {
    const site = window.refreshSettings.sites[0];
    site.keys = [
      { id: "k1", name: "分组一", secretId: "main", model: "retired", models: ["retired"] },
      { id: "k2", name: "分组二", secretId: "group", models: ["group-old"] }
    ];
    site.keyId = "k1";
    window.__mcdonalds.open("conn");
  });
  lists.set("main", ["group-fresh"]);
  await refreshMain();
  assert.deepEqual((await settings()).sites[0].keys.map((k) => k.models), [["group-fresh"], []]);
  assert.deepEqual(await options(), ["group-fresh"]);
  assert.equal(await page.evaluate(() => window.activeRefreshKey()), "main");
  await togglePicker();
  await top.locator(".pa-kname").waitFor();
  assert.deepEqual(await top.locator(".pa-kname").evaluateAll((items) => items.map((item) => item.dataset.m)), ["group-fresh"]);
  console.log("✓ 多密钥部分失败时不把失败分组的旧模型塞回候选，酒馆仍使用原密钥");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
