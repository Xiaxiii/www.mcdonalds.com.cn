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
  const ver=chrome.runtime?.getManifest?.()?.version;
  if (ver && by("ver")) by("ver").textContent=ver;
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.url || !/^https?:/i.test(tab.url)) return say("请切换到酒馆或中转站网页后再点开钦天监");
  const target={tabId:tab.id};
  const url=new URL(tab.url);
  const source=url.origin+url.pathname;
  by("where").textContent=url.origin;
  const run=async (func,...args)=>(await chrome.scripting.executeScript({target,func,args}))[0].result;
  const ask=()=>chrome.permissions.request({origins:[url.origin+"/*"]}).catch(()=>false);
  const saved=(await chrome.storage.local.get("receiver")).receiver;
  by("disconnect").hidden=!saved;
  by("disconnect").onclick=safe(async()=>{
    await chrome.storage.local.remove("receiver");
    await chrome.storage.session.remove("receiver");
    window.close();
  });
  if (await run(()=>!!document.querySelector("#mcd-style"))) {
    by("tavern").hidden=false;
    by("bind").onclick=safe(async()=>{
      const permission=ask();
      const allowed=await permission;
      const receiver=await connectReader(tab.id,url.origin);
      if (!receiver) return say("请升级麦当劳、保存自定义站点，再点连接。");
      say("已连接 "+receiver.sites.length+" 个站点。"+(allowed?"刷新酒馆后会自动重连。":"本次连接有效，刷新后请重新连接。"));
      by("disconnect").hidden=false;
    });
    return;
  }
  const receiver=await activeReceiver().catch(()=>null);
  if (!receiver) return say("酒馆页面已关闭或未连接，请先在酒馆标签页点一次连接");
  const scope=receiver.origin+"|"+url.origin;
  const binding="origin:"+scope, watchKey="watch:"+scope, sessionKey="choice:"+scope+"|"+tab.id;
  const local=await chrome.storage.local.get(null);
  const ranks=receiver.sites.map(s=>readerRank(s,url,local[binding]));
  const best=Math.max(0,...ranks);
  const sites=receiver.sites.filter((s,i)=>!best || ranks[i]===best);
  const match=(s,field)=>!s[field] || readerRoute(s[field],url);
  await chrome.scripting.executeScript({target,files:["parser.js","page.js"]});
  by("source").hidden=false;
  let following=await run(()=>globalThis.mcdPage.status());
  by("stop").hidden=!following;
  by("where").textContent=url.origin+" → "+receiver.origin;
  const key=ruleKey(url);
  let rules=(await chrome.storage.local.get(key))[key] || {};
  let result;
  for (const s of sites) by("target").add(new Option(s.name,s.id));
  const choice=following?.id || (await chrome.storage.session.get(sessionKey))[sessionKey];
  if (!best || sites.length>1) by("target").value=sites.find(s=>s.id===choice)?.id || "";
  function chosen(){ return sites.find(s=>s.id===by("target").value); }
  const dirty=new Set();
  function options(){
    const s=chosen();
    const live=following && following.id===s?.id?following:null;
    const pref=live || local["pref:"+receiver.origin+"|"+s?.id];
    for (const [field,available] of [["models",s && result.table && match(s,"status")],["money",s && result.balance && match(s,"wallet")]]) {
      const routeAllowed=s && match(s,field==="money"?"wallet":"status");
      const canFollow=routeAllowed && by("watch").checked && (result.table || result.balance);
      by(field).disabled=!available && !live && !canFollow;
      if (!dirty.has(field)) {
        const wanted=pref?.[field] ?? true;
        by(field).checked=!!(live?live[field]:available ? (!result.table || !result.balance || wanted) : canFollow && wanted);
      }
    }
    for (const field of ["refresh","watch"]) if (!dirty.has(field)) by(field).checked=pref?.[field] ?? (field==="watch");
    refreshState();
    by("send").disabled=!s || (!result.table && result.total>0) || by("models").disabled && by("money").disabled;
  }
  function refreshState(){
    by("refresh").disabled=!result.canRefresh || !by("models").checked || !by("watch").checked;
  }
  for (const field of ["models","money","watch","refresh"]) by(field).onchange=()=>{dirty.add(field);refreshState();};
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
    const idle=!table && result.total>0;
    const wait=!idle && !table && !multiple && !balance && attempt<(result.loading?30:10) && ((!rules.card && !rules.table && !rules.map) || (result.loading && source==="https://api.sixai.cc/pricing"));
    by("count").textContent=idle ? "0 / "+result.total+" 条有成功率" : table ? result.total ? table.rows.length+" / "+result.total+" 条有成功率" : "识别到 "+table.rows.length+" 个模型" :
      multiple ? "识别到多张表" : balance ? "已识别网页余额" : wait ? (result.loading ? "站点正在同步模型状态…" : "等待状态表加载…") : "未识别到模型状态";
    by("preview").textContent=idle ?
      (result.hasPager ? "当前页暂无调用记录，可开启跟随后翻页，或手动翻页后重新扫描。" : "当前页暂无模型有成功率数据。") : [
      table ? table.rows.slice(0,2).map(r=>r.name+" · "+r.rate+"%").join("\n") :
        multiple ? "请用「点选表格或卡片」指定其中一张。" :
        wait ? "正在自动重试，请保持弹窗打开。" :
        !balance ? "请确认页面显示模型名和成功率，或手动点选表格或卡片。" : "",
      balance ? "网页余额 "+balance.amount : "",
      table && result.isCard && result.hasPager ? `已识别当前页 ${table.rows.length} 个模型，开启跟随后翻页会自动累加` : ""
    ].filter(Boolean).join("\n");
    options();
    say(following && chosen()?.id===following.id?"正在跟随本页 → "+chosen().name:!best?"未自动匹配域名，请选择对应站点":sites.length>1 && !chosen()?"同一地址有多个站点，请先选择具体账号。":"");
    if (wait && (!by("manual").open || result.loading)) retryTimer=setTimeout(safe(()=>scan(attempt+1)),1000);
    else if (!idle && !table && !balance) by("manual").open=true;
  }
  by("retry").onclick=safe(()=>scan());
  by("manual").ontoggle=()=>{
    if (by("manual").open) {
      clearTimeout(retryTimer);
      if (result && !result.table && !result.total && !result.balance && !result.multiple) {
        by("count").textContent="未识别到模型状态";
        by("preview").textContent="表格加载完成后可重新扫描，或点选表格。";
      }
    }
  };
  by("target").onchange=()=>{dirty.clear();say("");options();};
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
  by("stop").onclick=safe(async()=>{
    await run(()=>globalThis.mcdPage.stop());
    await chrome.storage.local.remove(watchKey);
    following=null;by("stop").hidden=true;say("本页跟随已停止");
  });
  by("send").onclick=safe(async()=>{
    const permission=by("watch").checked?ask():Promise.resolve(false);
    const site=chosen(), watch=by("watch").checked;
    const models=by("models").checked && !by("models").disabled;
    const money=by("money").checked && !by("money").disabled;
    if (!site || !(models || money)) return say("请先选择站点和发送内容。");
    if (!(models && result.table || money && result.balance)) return say("当前页未识别所选数据，请先重新扫描。");
    const granted=await permission;
    const config={origin:url.origin,siteId:site.id,models,money,watch,refresh:models&&by("refresh").checked};
    if (!best) await chrome.storage.local.set({[binding]:site.id});
    const ok=await run(c=>location.origin===c.origin && globalThis.mcdPage.start(c),
      {...config,key:receiver.key,id:site.id,rules,locks:site});
    if (!ok) {
      if (!best) await chrome.storage.local.remove(binding);
      return say("未发送。请重新预览，或在酒馆重新连接。");
    }
    await chrome.storage.session.set({[sessionKey]:site.id});
    const pref="pref:"+receiver.origin+"|"+site.id;
    local[pref]=config;
    await chrome.storage.local.set({[pref]:config});
    if (watch && granted) await chrome.storage.local.set({[watchKey]:config});
    else await chrome.storage.local.remove(watchKey);
    following=watch?{...config,id:site.id}:null;
    by("stop").hidden=!watch;
    say("已发送到 "+site.name+(watch?"。正在跟随本页"+(granted?"":"，刷新后需重连"):""));
  });
  await scan();
}
safe(setup)();
