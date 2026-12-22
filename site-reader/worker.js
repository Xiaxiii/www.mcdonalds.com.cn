// 会话中校验目标标签和随机标识。授权的来源可在页面加载后恢复绑定。
async function forward(message, sender) {
  if (!["mcd-report","mcd-alive"].includes(message?.type) || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return false;
  const { receiver } = await chrome.storage.session.get("receiver");
  if (!receiver || receiver.key !== message.key || receiver.tab === sender.tab.id) return false;
  const page = new URL(sender.url);
  if (!/^https?:$/.test(page.protocol) || page.origin + page.pathname !== message.source) return false;
  const target = receiver.sites.find(s => s.id === message.id);
  if (!target) return false;
  const binding="origin:"+receiver.origin+"|"+page.origin;
  const bound=(await chrome.storage.local.get(binding))[binding];
  if (!readerRank(target,page,bound)) return false;
  const match = route => !route || readerRoute(route,page);
  if (message.type === "mcd-alive") return match(target.status) &&
    await chrome.tabs.sendMessage(receiver.tab,{type:"mcd-ping",key:receiver.key},{frameId:0});
  const data = {id:target.id};
  if (bound===target.id) data.boundOrigin=page.origin;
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

async function restoreReader(tabId,url) {
  const u=new URL(url);
  if (!/^https?:$/.test(u.protocol) || !await readerAllowed(u.origin)) return;
  const saved=(await chrome.storage.local.get("receiver")).receiver;
  if (!saved) return;
  if (u.origin===saved.origin) {
    const prior=(await chrome.storage.session.get("receiver")).receiver;
    if (prior && prior.tab!==tabId) return;
    const receiver=await connectReader(tabId,u.origin,15000,prior);
    if (receiver && !prior) {
      for (const tab of await chrome.tabs.query({})) {
        if (tab.url && new URL(tab.url).origin!==saved.origin) restoreReader(tab.id,tab.url).catch(()=>{});
      }
    }
    return;
  }
  const name="watch:"+saved.origin+"|"+u.origin;
  const scope=saved.origin+"|"+u.origin;
  const choice="choice:"+scope+"|"+tabId;
  const session=(await chrome.storage.session.get(choice))[choice];
  const local=await chrome.storage.local.get(null);
  const watch=session?local["pref:"+saved.origin+"|"+session]:local[name];
  if (!local[name] || !watch?.watch || watch.origin!==u.origin) return;
  const {receiver}=await chrome.storage.session.get("receiver");
  if (!receiver || receiver.origin!==saved.origin) return;
  const site=receiver.sites.find(s=>s.id===watch.siteId);
  if (!site) return;
  const bound="origin:"+saved.origin+"|"+u.origin;
  const rank=readerRank(site,u,local[bound]);
  if (!rank || !session && receiver.sites.some(s=>s!==site && readerRank(s,u,local[bound])>=rank)) return;
  const target={tabId}, k=ruleKey(u), rules=(await chrome.storage.local.get(k))[k] || {};
  await chrome.scripting.executeScript({target,files:["parser.js","page.js"]});
  const cfg={...watch,id:site.id,key:receiver.key,rules,locks:site,watch:true,resume:true};
  await chrome.scripting.executeScript({target,func:c=>location.origin===c.origin && globalThis.mcdPage.start(c),args:[cfg]});
}
chrome.tabs.onUpdated.addListener((tabId,info,tab)=>{
  if (info.status==="complete" && tab.url) restoreReader(tabId,tab.url).catch(()=>{});
});
