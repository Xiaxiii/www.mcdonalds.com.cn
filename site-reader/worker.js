// 绑定只保存至浏览器会话。转发前核对来源标签和目标绑定，接收页刷新后旧绑定失效。
async function forward(message, sender) {
  if (!["mcd-report","mcd-alive"].includes(message?.type) || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return false;
  const { receiver } = await chrome.storage.session.get("receiver");
  if (!receiver || receiver.key !== message.key || receiver.tab === sender.tab.id) return false;
  const page = new URL(sender.url);
  if (!/^https?:$/.test(page.protocol) || page.origin + page.pathname !== message.source) return false;
  const target = receiver.sites.find(s => s.id === message.id);
  if (!target) return false;
  const match = route => {
    if (!route) return target.origin === page.origin;
    const r = new URL(route);
    return r.origin === page.origin && r.pathname === page.pathname &&
      (!r.search || r.search === page.search) && (!r.hash || r.hash === page.hash);
  };
  if (message.type === "mcd-alive") return match(target.status) &&
    await chrome.tabs.sendMessage(receiver.tab,{type:"mcd-ping",key:receiver.key},{frameId:0});
  const data = {id:target.id};
  if (match(target.status) && message.table) data.table = message.table;
  if (match(target.wallet) && message.balance) data.balance = message.balance;
  if ((!data.table && !data.balance) || JSON.stringify(data).length > 500000) return false;
  return await chrome.tabs.sendMessage(receiver.tab, {type:"mcd-deliver",key:receiver.key,data}, {frameId:0});
}
chrome.runtime.onMessage.addListener((message,sender,reply) => {
  if (!["mcd-report","mcd-alive"].includes(message?.type)) return;
  forward(message,sender).then(reply,()=>reply(false));
  return true;
});
chrome.tabs.onRemoved.addListener(async tab => {
  const { receiver } = await chrome.storage.session.get("receiver");
  if (tab === receiver?.tab) await chrome.storage.session.remove("receiver");
});
