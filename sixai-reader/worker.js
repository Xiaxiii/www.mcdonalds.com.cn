// activeTab 只允许在用户点击图标的标签页临时连接。刷新或关闭该页后自动解除。
async function connect(tab) {
  let badge = "!";
  try {
    const [reply] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async () => {
        if (!document.querySelector("#mcd-style")) return "请先打开酒馆，再点读取助手。";
        const send = snapshot => {
          if (snapshot && Date.now() - snapshot.t < 3600000)
            document.dispatchEvent(new CustomEvent("mcd-six-status", { detail: JSON.stringify(snapshot) }));
        };
        if (!globalThis.mcdSixBound) {
          chrome.storage.onChanged.addListener((changes, area) => {
            if (area === "local" && changes.snapshot) send(changes.snapshot.newValue);
          });
          globalThis.mcdSixBound = true;
        }
        const { snapshot } = await chrome.storage.local.get("snapshot");
        send(snapshot);
        return "已连接。保持此酒馆标签页和 SixAI 模型广场打开，刷新酒馆后请重新点击。";
      }
    });
    if (reply.result?.startsWith("已连接")) badge = "ON";
    await chrome.action.setTitle({ tabId: tab.id, title: reply.result });
  } catch {}
  await chrome.action.setBadgeText({ tabId: tab.id, text: badge });
}
chrome.action.onClicked.addListener(connect);
