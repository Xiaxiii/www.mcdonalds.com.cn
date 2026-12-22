function monitorFamily(raw) {
  const model=splitModelName(raw).name.trim().toLowerCase().split("/").pop();
  const m=/^(?:gemini[-_ ]*)?4[-_ ]*(carbon|argon|hydrogen|neon|c|a|h|n)(?:$|[-_ .:])/.exec(model);
  return m ? "4"+m[1][0].toUpperCase() : modelFamily(raw);
}
function monitorSheet(initial=balSiteOf(),onPick=null) {
  const sites=monitorSites();
  if (!sites.length) return toast("先保存一个自定义站点","info");
  const body=el(`<div class="pa-six-panel">
    <select class="pa-input" aria-label="查看站点">${sites.map((s,i)=>`<option value="${i}">${esc(s.name || "未命名")}</option>`).join("")}<option value="all">跨站对比</option></select>
    <div class="pa-six-top"><span class="pa-hint" data-summary></span><div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="button" class="pa-btn pa-btn-s pa-btn-primary" data-six-refresh>刷新状态</button><a class="pa-link" target="_blank" rel="noopener noreferrer">打开监控页 ↗</a></div></div>
    <div class="pa-hint" data-feedback aria-live="polite" hidden></div>
    <label data-group hidden>SixAI 分组<input class="pa-input" maxlength="50" placeholder="default"></label>
    <div data-arrived hidden></div>
    <div data-single>
      <details><summary>粘贴状态表</summary><p class="pa-hint">复制表头和数据。至少包含模型名和成功率（%），可带耗时、最后调用和价格。</p>
        <textarea class="pa-input" rows="3" maxlength="500000" aria-label="状态表"></textarea>
        <button type="button" class="pa-btn pa-btn-primary" data-import>导入状态</button></details>
      <details data-config><summary>设置来源与清除记录</summary>
        <p class="pa-hint">同域名可留空；独立页面填写完整网址，改动后请重新连接助手。</p>
        <label>监控页<input class="pa-input" type="url" data-url="status" placeholder="例如 https://status.example.com/models"></label>
        <label>钱包页<input class="pa-input" type="url" data-url="wallet" placeholder="例如 https://example.com/wallet"></label>
        <button type="button" class="pa-btn pa-btn-primary" data-save>保存来源</button>
        <button type="button" class="pa-link" data-clear>清除本站网页记录</button>
      </details><span data-note role="status" class="pa-hint"></span>
    </div>
    <div data-models role="group" aria-label="模型分类" style="display:flex;max-height:120px;overflow:auto;flex-wrap:wrap;align-items:center;gap:6px"></div>
    <input class="pa-input" type="search" aria-label="搜索渠道" placeholder="搜索模型、渠道或站点">
    <div data-rows></div></div>`);
  const q=sel=>body.querySelector(sel);
  const select=q("select"), search=q("input[type=search]"), note=q("[data-note]");
  select.value=initial && sites.includes(initial)?String(sites.indexOf(initial)):"all";
  const chosen=()=>sites[Number(select.value)];
  const filters=q("[data-models]");
  const pref="mcd.monitor.models.v1";
  let selected=new Set();
  try {
    const saved=JSON.parse(localStorage.getItem(pref));
    if (Array.isArray(saved)) selected=new Set(saved.filter(x=>typeof x==="string"));
  } catch {}
  filters.onclick=e=>{
    const button=e.target.closest("[data-family]");
    if (!button) return;
    const key=button.dataset.family;
    if (!key) selected.clear();
    else if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    try { localStorage.setItem(pref,JSON.stringify([...selected])); } catch {}
    paint();
  };
  const refresh=q("[data-six-refresh]"), feedback=q("[data-feedback]");
  let request=null;
  function cancelRefresh() {
    request?.abort();
    request=null;
    refresh.disabled=false;
    refresh.textContent="刷新状态";
    feedback.hidden=true;
  }
  refresh.onclick=async()=>{
    if (request || !chosen()) return;
    const ctl=request=new AbortController();
    refresh.disabled=true;
    refresh.textContent="刷新中…";
    feedback.hidden=true;
    const timeout=setTimeout(()=>ctl.abort(),15000);
    try {
      const s=chosen(), group=sixSite(s)?q("[data-group] input").value.trim() || "default":"default";
      if (sixSite(s) && (s.monitorGroup || "default")!==group) {s.monitorGroup=group;saveSettings();}
      const message=await sixRefresh(s,ctl.signal,group);
      if (request===ctl) feedback.textContent=message;
    } catch(e) {
      if (request===ctl) feedback.textContent=e instanceof TavernAccessError?e.message:"刷新失败，请稍后重试";
    } finally {
      clearTimeout(timeout);
      if (request===ctl) {
        cancelRefresh();
        feedback.hidden=false;
        paint();
      }
    }
  };
  let lastList="", visibleRows=[], picking=false;
  q("[data-rows]").onclick=async e=>{
    const btn=e.target.closest("[data-pick]");
    if (!btn || !onPick || picking) return;
    const item=visibleRows[Number(btn.dataset.pick)];
    if (!item) return;
    picking=true;
    try {
      await onPick(item.s,item.row.name);
      body.closest(".pa-sheet-mask")?._close();
    } catch(err) {toast(err.message,"error");}
    finally {picking=false;}
  };
  function paint() {
    const site=chosen(), summary=q("[data-summary]"), list=q("[data-rows]"), link=q("a");
    const data=monitorGet(site);
    const {table, balance}=data;
    const url=site && (site.readStatusUrl || balOrigin(site.url)+"/pricing");
    refresh.hidden=!site;
    q("[data-group]").hidden=!sixSite(site);
    link.hidden=!monitorUrl(url);
    if (!link.hidden) link.href=url;
    else link.removeAttribute("href");
    q("[data-single]").hidden=!site;
    summary.textContent=!site?"跨站对比 · 仅显示 15 分钟内的记录" : [
      table ? [table.group,table.rows.length+" 条",monitorTime(table.t)+(monitorStale(table)?" 已过期":"")].filter(Boolean).join(" · ") : "等待状态表",
      balShown()?monitorWallet(balance):""
    ].filter(Boolean).join(" ｜ ");
    const arrived=q("[data-arrived]");
    const others=[];
    if (site && !table) sites.forEach((other,i)=>{
      if (other===site) return;
      const report=monitorGet(other).table;
      if (report) others.push({i,name:other.name,report});
    });
    others.sort((a,b)=>b.report.t-a.report.t);
    arrived.hidden=!others.length;
    arrived.innerHTML=others.length ? '<p class="pa-hint">已收到其他站点的状态</p>'+others.slice(0,3).map(({i,name,report})=>
      `<button type="button" class="pa-monitor-jump" data-jump="${i}"><b>${esc(name || "未命名")}</b><span>${report.rows.length} 个模型 · ${monitorTime(report.t)}${monitorStale(report)?" 已过期":""} ›</span></button>`).join("") : "";
    const query=search.value.trim().toLowerCase();
    const counts=new Map();
    for (const key of selected) counts.set(key,0);
    const items=[];
    let total=0;
    for (const s of site?[site]:sites) {
      const snapshot=site?data:monitorGet(s);
      if (!snapshot.table || (!site && monitorStale(snapshot.table))) continue;
      for (const row of snapshot.table.rows) {
        total++;
        const key=monitorFamily(row.name);
        counts.set(key,(counts.get(key)||0)+1);
        if (selected.size && !selected.has(key)) continue;
        if ((s.name+" "+row.name).toLowerCase().includes(query)) items.push({s,row,snapshot});
      }
    }
    items.sort((a,b)=>b.row.rate-a.row.rate || (a.row.seconds??Infinity)-(b.row.seconds??Infinity));
    function chip(key,n) {
      const on=key?selected.has(key):!selected.size;
      return `<button type="button" data-family="${esc(key)}" aria-pressed="${on}" class="pa-btn pa-btn-s${on?" pa-btn-primary":""}" style="max-width:100%;overflow-wrap:anywhere;white-space:normal">${esc(key||"全部")} · ${n}</button>`;
    }
    const chips=chip("",total)+[...counts].map(([key,n])=>chip(key,n)).join("");
    if (filters.dataset.render!==chips) {
      filters.innerHTML=chips;
      filters.dataset.render=chips;
    }
    search.hidden=!total && !query;
    visibleRows=items;
    if (!items.length) {
      lastList="";
      list.innerHTML=`<p class="pa-hint">${query?"没有匹配的渠道":total?"所选分类暂无状态，点「全部」查看其他模型":sixRefreshable(site)?"点「刷新状态」获取 SixAI 近 60 分钟的模型状态。":site?"点「刷新状态」，或用钦天监读取模型广场。":"请先导入有效状态表。"}</p>`;
      return;
    }
    const html=`<p class="pa-hint">${site?"成功率 · 平均耗时 · 最后调用":"按成功率排列。请核对各站点统计窗口与价格单位。"}</p>` +
      items.map(({s,row,snapshot},i)=>{
        const detail=[!site?s.name:"",row.price,!site?snapshot.table.group:"",!site?monitorTime(snapshot.table.t):"",!site&&balShown()?monitorWallet(snapshot.balance):""].filter(Boolean).join(" · ");
        return `<button type="button" class="pa-six-row" title="切换到此模型" data-pick="${i}"><div class="pa-monitor-label">${modelLabel(row.name)}<small>${esc(detail)}</small></div><span>${monitorMetric(row)}<small>${esc(row.last)}</small></span></button>`;
      }).join("");
    if (html!==lastList) { list.innerHTML=html; lastList=html; }
  }
  function change() {
    cancelRefresh();
    const site=chosen();
    q("[data-url=status]").value=site?.readStatusUrl||"";
    q("[data-url=wallet]").value=site?.readWalletUrl||"";
    note.textContent="";
    q("textarea").value="";
    search.value="";
    q("[data-group] input").value=site?.monitorGroup || "default";
    paint();
    const table=monitorGet(site).table;
    if (sixSite(site) && (!table || monitorStale(table))) refresh.click();
  }
  q("[data-import]").onclick=()=>{
    const value=monitorPaste(q("textarea").value);
    if (!value || !monitorSave(chosen(),{table:value})) return note.textContent="未找到有效数据，或记录比现有数据更旧";
    q("textarea").value="";
    note.textContent="已导入 "+monitorGet(chosen()).table.rows.length+" 条";
    paint();
  };
  q("[data-save]").onclick=()=>{
    const s=chosen();
    const status=monitorUrl(q("[data-url=status]").value.trim());
    const wallet=monitorUrl(q("[data-url=wallet]").value.trim());
    if (status===null || wallet===null) return note.textContent="请填写有效的 http 或 https 地址";
    cancelRefresh();
    s.readStatusUrl=status;
    s.readWalletUrl=wallet;
    saveSettings();
    note.textContent="已保存，请重新连接浏览器助手";
    balEmit("all");
    scheduleConnSync();
  };
  q("[data-clear]").onclick=()=>{
    cancelRefresh();
    if (monitorSave(chosen(),{clear:Date.now()})) note.textContent="已清除。若助手仍在跟随，请同时停止跟随。";
  };
  q("[data-arrived]").onclick=e=>{
    const button=e.target.closest("[data-jump]");
    if (button) {select.value=button.dataset.jump;change();}
  };
  select.onchange=change;
  search.oninput=paint;
  change();
  const off=onBalance(kind=>{ if (kind==="monitor" || kind==="all") paint(); });
  const timer=setInterval(()=>{if (!document.hidden) paint();},30000);
  return sheet({title:"站点监控",cls:"pa-monitor-sheet",place:"center",body,actions:[]}).finally(()=>{cancelRefresh();off();clearInterval(timer);});
}
