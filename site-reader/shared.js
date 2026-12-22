// 由打包脚本放到弹窗和后台脚本开头。授权仍以精确 origin 校验。
function readerDomain(origin) {
  const h=new URL(origin).hostname.toLowerCase().replace(/\.$/,"");
  if (!h.includes(".") || h.includes(":") || /^[\d.]+$/.test(h) || /(^|\.)localhost$/.test(h)) return "";
  const blocked="workers.dev pages.dev vercel.app netlify.app hf.space zeabur.app railway.app onrender.com clawcloudrun.com fly.dev github.io appspot.com herokuapp.com cloudfront.net azurewebsites.net blogspot.com gitlab.io".split(" ");
  if (blocked.some(x=>h===x || h.endsWith("."+x))) return "";
  const parts=h.split(".");
  const n=/^(co|com|net|org|gov|ac|edu|ne|or|go|id|gob|mil|nom|asn|firm|gen|ind|nic|sch|lg|ad|gr|ed|ge|web|biz|info)\.[a-z]{2}$/.test(parts.slice(-2).join("."))?3:2;
  return parts.length<n?"":parts.slice(-n).join(".");
}
function readerRoute(route,u) {
  if (!route) return false;
  const r=new URL(route);
  return r.origin===u.origin && r.pathname===u.pathname && (!r.search || r.search===u.search) && (!r.hash || r.hash===u.hash);
}
function readerRank(s,u,bound) {
  if (readerRoute(s.status,u)||readerRoute(s.wallet,u)||s.boundOrigin===u.origin||(bound && bound===s.id)) return 3;
  if (s.origin===u.origin) return 2;
  const domain=readerDomain(u.origin);
  return domain && readerDomain(s.origin)===domain ? 1:0;
}
function ruleKey(u) {
  return "rule:"+u.origin+u.pathname+(u.hash.startsWith("#/")?u.hash.split("?")[0]:"");
}
function bindReaderPage(key,origin,wait) {
  if (location.origin!==origin) return [];
  return (async()=>{
    const end=Date.now()+wait;
    do {
      let sites=[];
      if (document.querySelector("#mcd-style")) {
        const list=e=>{sites=JSON.parse(e.detail);};
        document.addEventListener("mcd-reader-sites",list,{once:true});
        document.dispatchEvent(new Event("mcd-reader-query"));
        document.removeEventListener("mcd-reader-sites",list);
      }
      if (sites.length) {
        if (globalThis.mcdBridge) chrome.runtime.onMessage.removeListener(globalThis.mcdBridge);
        globalThis.mcdBridge=(msg,sender,reply)=>{
          if (sender.id!==chrome.runtime.id || msg.key!==key || location.origin!==origin) return;
          if (msg.type==="mcd-ping") return reply(true);
          if (msg.type!=="mcd-deliver") return;
          const event=new CustomEvent("mcd-reader-delivery",{detail:JSON.stringify(msg.data),cancelable:true});
          reply(!document.dispatchEvent(event));
        };
        chrome.runtime.onMessage.addListener(globalThis.mcdBridge);
        return sites;
      }
      if (wait) await new Promise(resolve=>setTimeout(resolve,250));
    } while (Date.now()<end);
    return [];
  })();
}
async function connectReader(tab,origin,wait=0,prior=null) {
  const key=prior?.key || crypto.randomUUID();
  const sites=(await chrome.scripting.executeScript({target:{tabId:tab},func:bindReaderPage,args:[key,origin,wait]}))[0]?.result;
  if (!sites?.length) return null;
  const receiver={key,origin,tab,sites};
  if (wait && (await chrome.storage.local.get("receiver")).receiver?.origin!==origin) return null;
  await chrome.storage.local.set({receiver:{origin,sites}});
  await chrome.storage.session.set({receiver});
  return receiver;
}
async function readerAllowed(origin) {
  try {return await chrome.permissions.contains({origins:[origin+"/*"]});} catch {return false;}
}
async function activeReceiver() {
  const {receiver}=await chrome.storage.session.get("receiver");
  if (receiver) {
    try {
      if (await chrome.tabs.sendMessage(receiver.tab,{type:"mcd-ping",key:receiver.key},{frameId:0})) return receiver;
    } catch {}
  }
  const saved=(await chrome.storage.local.get("receiver")).receiver;
  if (!saved || !await readerAllowed(saved.origin)) return null;
  const tabs=(await chrome.tabs.query({})).filter(t=>t.url && new URL(t.url).origin===saved.origin);
  const tab=tabs.find(t=>t.id===receiver?.tab) || (tabs.length===1?tabs[0]:null);
  return tab?connectReader(tab.id,saved.origin,15000,receiver):null;
}
