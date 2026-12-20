const by = id => document.getElementById(id);
const say = message => { by("message").textContent=message; };
const safe = fn => async () => {
  try { await fn(); }
  catch (e) {
    console.error(e);
    say("未完成，"+(e.message || String(e)));
  }
};
async function setup() {
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const target={tabId:tab.id};
  const url=new URL(tab.url);
  const source=url.origin+url.pathname;
  by("where").textContent=url.origin;
  const run=async (func,...args)=>(await chrome.scripting.executeScript({target,func,args}))[0].result;
  const {receiver}=await chrome.storage.session.get("receiver");
  by("disconnect").hidden=!receiver;
  by("disconnect").onclick=safe(async()=>{await chrome.storage.session.remove("receiver");window.close();});
  if (await run(()=>!!document.querySelector("#mcd-style"))) {
    by("tavern").hidden=false;
    by("bind").onclick=safe(async()=>{
      const key=crypto.randomUUID();
      const sites=await run(key=>{
        let sites=[];
        const list=e=>{sites=JSON.parse(e.detail);};
        document.addEventListener("mcd-reader-sites",list,{once:true});
        document.dispatchEvent(new Event("mcd-reader-query"));
        document.removeEventListener("mcd-reader-sites",list);
        if (!sites.length) return [];
        if (globalThis.mcdBridge) chrome.runtime.onMessage.removeListener(globalThis.mcdBridge);
        globalThis.mcdBridge=(msg,sender,reply)=>{
          if (sender.id!==chrome.runtime.id || msg.key!==key) return;
          if (msg.type==="mcd-ping") return reply(true);
          if (msg.type!=="mcd-deliver") return;
          const event=new CustomEvent("mcd-reader-delivery",{detail:JSON.stringify(msg.data),cancelable:true});
          reply(!document.dispatchEvent(event));
        };
        chrome.runtime.onMessage.addListener(globalThis.mcdBridge);
        return sites;
      }, key);
      if (!sites?.length) return say("请升级麦当劳、保存自定义站点，再点连接。");
      await chrome.storage.session.set({receiver:{key,tab:tab.id,origin:url.origin,sites}});
      say("已连接 "+sites.length+" 个站点。请到模型广场或钱包页点助手。");
      by("disconnect").hidden=false;
    });
    return;
  }
  if (!receiver) return say("先在酒馆标签页点助手，连接当前酒馆。");
  if (!/^https?:$/.test(url.protocol)) return say("只支持 HTTP 或 HTTPS 站点页面。");
  const match = (site,field)=>{
    if (!site[field]) return site.origin===url.origin;
    const r=new URL(site[field]);
    return r.origin===url.origin && r.pathname===url.pathname &&
      (!r.search || r.search===url.search) && (!r.hash || r.hash===url.hash);
  };
  const sites=receiver.sites.filter(s=>match(s,"status")||match(s,"wallet"));
  if (!sites.length) return say("页面与已保存站点不符。请到酒馆的「模型状态」设置监控或钱包地址，再重新连接助手。");
  await chrome.scripting.executeScript({target,files:["parser.js","page.js"]});
  by("source").hidden=false;
  by("stop").hidden=false;
  by("where").textContent=url.origin+" → "+receiver.origin;
  const key = "rule:" + source;
  let rules=(await chrome.storage.local.get(key))[key] || {};
  let result;
  for (const s of sites) by("target").add(new Option(s.name,s.id));
  if (sites.length>1) by("target").selectedIndex=-1;
  function chosen(){ return sites.find(s=>s.id===by("target").value); }
  function options(){
    const s=chosen();
    by("models").checked=!!(s && result.table && match(s,"status"));
    by("models").disabled=!by("models").checked;
    by("money").checked=false;
    by("money").disabled=!(s && result.balance && match(s,"wallet"));
    by("refresh").checked=false;
    refreshState();
    by("send").disabled=by("models").disabled && by("money").disabled;
  }
  function refreshState(){
    by("refresh").disabled=!result.canRefresh || !by("models").checked || !by("watch").checked;
    if(by("refresh").disabled) by("refresh").checked=false;
  }
  by("models").onchange=by("watch").onchange=refreshState;
  let retryTimer, generation=0;
  async function scan(attempt=0){
    clearTimeout(retryTimer);
    const request=++generation;
    by("mapping").value=rules.map?.map(n=>n>=0?n+1:"").join(",") || "";
    const snapshot=await run(r=>globalThis.mcdPage.scan(r),rules);
    if (request!==generation) return;
    result=snapshot;
    const {table,balance,multiple}=result;
    by("review").hidden=!table;
    by("rows").textContent=(table?.rows||[]).map(r=>[r.name,r.rate+"%",r.seconds==null?"":r.seconds+"s",r.last,r.price].filter(Boolean).join(" · ")).join("\n");
    const wait=!table && !multiple && !balance && attempt<(result.loading?30:10) && ((!rules.table && !rules.map) || (result.loading && source==="https://api.sixai.cc/pricing"));
    by("count").textContent=table ? result.total ? table.rows.length+" / "+result.total+" 条有成功率" : "识别到 "+table.rows.length+" 个模型" :
      multiple ? "识别到多张表" : balance ? "已识别网页余额" : wait ? (result.loading ? "站点正在同步模型状态…" : "等待状态表加载…") : "未识别到模型状态";
    by("preview").textContent=[
      table ? table.rows.slice(0,2).map(r=>r.name+" · "+r.rate+"%").join("\n") :
        multiple ? "请用「点选表格」指定其中一张。" :
        wait ? "正在自动重试，请保持弹窗打开。" :
        !balance ? "请确认页面显示模型名和成功率，或手动点选表格。" : "",
      balance ? "网页余额 "+balance.amount : ""
    ].filter(Boolean).join("\n");
    options();
    say(sites.length>1 && !chosen()?"同一地址有多个站点，请先选目标。":"");
    if (wait && (!by("manual").open || result.loading)) retryTimer=setTimeout(safe(()=>scan(attempt+1)),1000);
    else if (!table && !balance) by("manual").open=true;
  }
  by("retry").onclick=safe(()=>scan());
  by("manual").ontoggle=()=>{
    if (by("manual").open) {
      clearTimeout(retryTimer);
      if (result && !result.table && !result.balance && !result.multiple) {
        by("count").textContent="未识别到模型状态";
        by("preview").textContent="表格加载完成后可重新扫描，或点选表格。";
      }
    }
  };
  by("target").onchange=()=>{say("");options();};
  function edits(){
    const raw=by("mapping").value.trim();
    const map=raw?raw.split(/[,，]/).map(x=>x.trim()?Number(x)-1:-1):null;
    if (map && (map.length<2 || map.length>5 || map[0]<0 || map[1]<0 || map[0]===map[1] || map.some(n=>!Number.isInteger(n)||n< -1||n>99))) throw Error("列号不正确");
    return {...rules,map};
  }
  by("rescan").onclick=safe(async()=>{rules=edits();await chrome.storage.local.set({[key]:rules});await scan();});
  by("reset").onclick=safe(async()=>{await run(()=>globalThis.mcdPage.stop());await chrome.storage.local.remove(key);rules={};await scan();});
  for(const [id,field] of [["pickTable","table"],["pickMoney","amount"]]) by(id).onclick=safe(async()=>{
    await run((field,key,rules)=>globalThis.mcdPage.pick(field,key,rules),field,key,edits());
    window.close();
  });
  by("stop").onclick=safe(async()=>{await run(()=>globalThis.mcdPage.stop());say("本页跟随已停止");});
  by("send").onclick=safe(async()=>{
    const models=by("models").checked, money=by("money").checked;
    const site=chosen();
    if (!site || !(models || money)) return say("请先选择站点和发送内容。");
    const hash=(models && site.status && new URL(site.status).hash) ||
      (money && site.wallet && new URL(site.wallet).hash) || "";
    const ok=await run(c=>globalThis.mcdPage.start(c),{source,key:receiver.key,id:site.id,rules,models,money,watch:by("watch").checked,refresh:models&&by("refresh").checked,hash});
    say(ok?"已发送到 "+site.name+"。请在酒馆的「站点监控」查看该站。":"未发送。请重新预览，或在酒馆重新连接。");
  });
  await scan();
}
safe(setup)();
