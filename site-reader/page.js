// 隔离世界中的站点端。只读取可见文本，不调用站点接口。
(() => {
  if (globalThis.mcdPage?.sixFull) return;
  globalThis.mcdPage?.stop();
  const path = () => location.origin + location.pathname;
  const visible = e => e && !e.closest('input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"],script,style') &&
    e.getClientRects().length && getComputedStyle(e).visibility === "visible";
  const text = e => visible(e) ? (e.innerText || "").trim() : "";
  const tables = 'table,[role="table"],[role="grid"]';
  // 普通 div 排列的表格可能将表头、行列表分别包在几个容器里。
  function gridHeader(label) {
    let row=label;
    for (let depth=0; row && row!==document.body && depth<5; depth++,row=row.parentElement) {
      if (row.children.length<2 || row.children.length>40) continue;
      const [name,rate]=monitorColumns([...row.children].map(text));
      if (name>=0 && rate>=0 && name!==rate) return row;
    }
    return null;
  }
  function gridRows(header, container, mapping) {
    const columns=[...header.children].map(text);
    const width=columns.length;
    const rows=[columns];
    const rate=(mapping || monitorColumns(columns))[1];
    const visit=(node,depth)=>{
      if (rows.length>500 || !depth || !visible(node) || node===header) return;
      if (node.children.length===width && !node.contains(header)) {
        const cells=[...node.children].map(text);
        if (/^[0-9.]+\s*[%％]$/.test(cells[rate])) {
          rows.push(cells);
          return;
        }
      }
      for (const child of node.children) if (child.childElementCount) visit(child,depth-1);
    };
    visit(container,6);
    return monitorTable(rows,mapping);
  }
  function findGrids(scope, mapping) {
    const found=[];
    const seen=new Set();
    for (const label of scope.querySelectorAll('div,span,th,b,strong,p,li,[role="columnheader"]')) {
      if (label.closest("table") || label.textContent.length>45 || monitorColumns([label.textContent])[1]<0 || !visible(label)) continue;
      const header=gridHeader(label);
      if (!header || seen.has(header)) continue;
      seen.add(header);
      let el=header.parentElement;
      for (let level=0; el && el!==document.body && level<3 && scope.contains(el); level++,el=el.parentElement) {
        if (el.querySelector("table")) break;
        const table=gridRows(header,el,mapping);
        if (table) { found.push({el,table}); break; }
      }
      if (found.length>1) break;
    }
    return found;
  }
  function readTable(el, mapping) {
    if (!visible(el)) return null;
    const rows = Array.from(el.querySelectorAll('tr,[role="row"]')).filter(visible);
    const grid = rows.length ? rows.slice(0,510).map(row => Array.from(row.children).map(text))
      : Array.from(el.children).slice(0,510).filter(visible).map(row => Array.from(row.children).map(text));
    const data = monitorTable(grid, mapping);
    if (data) return data;
    if (!el.matches("table")) {
      const grids=findGrids(el,mapping);
      if (grids.length===1) return grids[0].table;
    }
    return !mapping ? monitorPaste(text(el)) : null;
  }
  function statusBlock(el) {
    for (let parent=el; parent && parent!==document.body; parent=parent.parentElement) {
      if (/模型运行状态/.test(parent.innerText) && /(?:最后|最近)调用/.test(parent.innerText) && parent.querySelectorAll(tables).length<=1) return parent;
    }
    return el;
  }
  function refreshButton(table) {
    for (let e=table, i=0; e && e!==document.body && i<4; e=e.parentElement,i++) {
      if (e.querySelectorAll(tables).length>1) break;
      const list = [...e.querySelectorAll('button,[role="button"]')].filter(b=>!b.disabled &&
        /^(刷新|重新加载|refresh|reload)/i.test(text(b) || b.getAttribute("aria-label") || b.title || ""));
      if (list.length) return list.length===1 ? list[0] : null;
    }
    return null;
  }
  const expanded=new WeakSet();
  function findTable(rules) {
    const candidates = (rules.table ? [document.querySelector(rules.table)] : [...document.querySelectorAll(tables)].slice(0,25)).map(el=>({el}));
    if (!rules.table) {
      const grids=findGrids(document,rules.map);
      for (const grid of grids) if (!grid.el.closest(tables)) candidates.push(grid);
      // 标题中常有状态图标或分段文字，按可见标题及其所在区块定位。
      for (const title of document.querySelectorAll("h1,h2,h3,h4,h5,b,strong,span,div,p")) {
        if (title.textContent.length>40 || !/模型运行状态/.test(title.textContent) || !visible(title)) continue;
        const block=statusBlock(title);
        if (block.querySelector(tables) || candidates.some(c=>block.contains(c.el))) continue;
        if (/(?:最后|最近)调用/.test(text(block))) candidates.push({el:block});
      }
    }
    const found=[];
    for (const candidate of candidates) {
      const {el}=candidate;
      if (!visible(el)) continue;
      const block=statusBlock(el);
      let table=candidate.table || readTable(el,rules.map);
      if (!rules.map && /模型运行状态/.test(text(block))) {
        const special=sixParse(text(block),Date.now(),table?.rows);
        if (special?.group) table=special;
      }
      if (table) {
        const rows=table.rows.map(monitorRow).filter(Boolean);
        table=rows.length ? {t:table.t,group:monitorName(table.group).slice(0,50),rows} : null;
      }
      if (table) found.push({ table, button:refreshButton(el) });
      if (found.length>1) return { multiple:true };
    }
    // SixAI renders the status panel inside an open shadow root.
    if (!found.length && location.hostname==="api.sixai.cc" && location.pathname==="/pricing") {
      for (const host of document.querySelectorAll("div")) {
        const root=host.shadowRoot;
        if(!root || !root.textContent.includes("模型运行状态")) continue;
        for(const el of root.children) {
          const raw=text(el).split("指标说明")[0];
          if(!raw.includes("模型运行状态") || !raw.includes("成功率")) continue;
          const all=[...el.querySelectorAll("button,[role=button],a,span,div")].find(b=>/^查看全部\s*\d+\s*个模型$/.test(text(b)));
          if(all && !expanded.has(all)) { expanded.add(all); all.click(); return {}; }
          const result=sixParse(raw);
          if(!result) continue;
          const rows=result.rows.map(monitorRow).filter(Boolean);
          if(rows.length) return {table:{...result,rows},button:refreshButton(el),total:Number(raw.match(/(\d+)\s*个模型/)?.[1])||0};
        }
      }
    }
    return found[0] || {};
  }
  function wallet(rules) {
    if(location.hostname==="api.sixai.cc" && location.pathname==="/wallet") {
      const match=/总可用额度\s*(?:隐藏\s*)?([¥￥$]\s*[\d,]+(?:\.\d+)?)\s*充值余额/.exec(document.body.innerText);
      if(match) return monitorMoney(match[1]);
    }
    if (rules.amount) return monitorMoney(text(document.querySelector(rules.amount)),rules.unit);
    const hits=[];
    for (const label of document.querySelectorAll("span,b,strong,p,dt,div,h2,h3,h4,h5,small")) {
      if (label.childElementCount || !visible(label)) continue;
      const match=/^(?:账户余额|剩余金额|当前余额|钱包余额|可用余额|余额|account balance|balance|available balance)\s*[:：]?\s*(.*)$/i.exec(text(label));
      if (!match) continue;
      const next = label.nextElementSibling || label.parentElement?.nextElementSibling;
      const result = monitorMoney(match[1] || text(next),rules.unit);
      if (result) hits.push(result);
    }
    return hits.length===1 ? hits[0] : null;
  }
  function selector(el) {
    const parts=[];
    for (;el && el!==document.body;el=el.parentElement) {
      const parent=el.parentElement;
      if (!parent || parts.length>40) return "";
      parts.unshift(el.localName+":nth-child("+([...parent.children].indexOf(el)+1)+")");
    }
    return "body > "+parts.join(" > ");
  }
  let cancelPick=null, timer=0, listener=null;
  function stop() { clearInterval(timer); timer=0; if (listener) chrome.storage.onChanged.removeListener(listener); listener=null; }
  function pick(field, key, rules) {
    cancelPick?.();
    stop();
    const banner=document.createElement("div");
    banner.style.cssText="position:fixed;z-index:2147483647;top:12px;left:50%;transform:translateX(-50%);color:white;background:#155e48;padding:10px 16px;border-radius:9px;font:14px system-ui;pointer-events:none";
    banner.textContent=field==="amount" ? "点击余额数字 · Esc 取消" : "点击表格内的文字 · Esc 取消";
    document.body.append(banner);
    const escape=e=>{if(e.key==="Escape") cancelPick?.();};
    cancelPick=()=>{banner.remove();document.removeEventListener("keydown",escape,true);document.removeEventListener("click",click,true);cancelPick=null;};
    async function click(e) {
      if (!e.isTrusted) return;
      e.preventDefault();e.stopImmediatePropagation();
      let target=e.target;
      if (!visible(target)) return;
      if (field==="table") {
        const native=target.closest(tables);
        if (native) target=native;
        else while (target && target!==document.body && !readTable(target,rules.map)) target=target.parentElement;
      } else {
        while (target && target!==document.body && !monitorMoney(text(target),rules.unit)) target=target.parentElement;
      }
      if (!target || target===document.body || !selector(target)) {
        banner.textContent="未识别，请核对列号或余额位置再点选 · Esc 取消"; return;
      }
      const sel=selector(target);
      cancelPick();
      await chrome.storage.local.set({[key]:{...rules,[field]:sel}});
      banner.textContent="已记录位置，重新点助手确认数据";
      document.body.append(banner);
      setTimeout(()=>banner.remove(),2500);
    }
    document.addEventListener("keydown",escape,true);
    document.addEventListener("click",click,true);
  }
  function scan(rules) {
    const {table,button,multiple,total}=findTable(rules);
    const loading=!table && (document.body.innerText.includes("正在同步模型状态") || (location.hostname==="api.sixai.cc" && location.pathname==="/pricing"));
    return {total,table:table||null,balance:wallet(rules),loading,canRefresh:!!button,multiple:!!multiple};
  }
  async function start(config) {
    cancelPick?.();
    stop();
    const {rules,source,key,id,models,money,watch,refresh,hash}=config;
    const startPath=source;
    const leftRoute=()=>path()!==startPath || (hash && location.hash!==hash);
    let tableSig="", moneySig="", due=Date.now()+300000, busy=false;
    async function update(first) {
      if (leftRoute() || !chrome.runtime?.id) {stop();return false;}
      if (busy) return false;
      const {table,button}=models?findTable(rules):{};
      const balance=money?wallet(rules):null;
      const nextTable=table && JSON.stringify([table.rows,table.group,table.group?table.t:null]);
      const nextMoney=balance && JSON.stringify(balance);
      const sendTable=table && tableSig!==nextTable;
      const sendMoney=balance && moneySig!==nextMoney;
      busy=true;
      try {
        const base={key,id,source};
        if (refresh && watch && button && Date.now()>=due) {
          due=Date.now()+300000;
          if (!await chrome.runtime.sendMessage({...base,type:"mcd-alive"})) {stop();return false;}
          if (!timer || leftRoute() || !button.isConnected || button!==findTable(rules).button) return false;
          button.click();
          return true;
        }
        if (!sendTable && !sendMoney) return !first;
        const ok=await chrome.runtime.sendMessage({...base,type:"mcd-report",table:sendTable?table:null,
          balance:sendMoney?{...balance,t:Date.now()}:null});
        if (!ok) {stop();return false;}
        if (sendTable) tableSig=nextTable;
        if (sendMoney) moneySig=nextMoney;
        return true;
      } catch {stop();return false;} finally {busy=false;}
    }
    if (!await update(true)) return false;
    if (watch) {
      listener=(changes,area)=>{if (area==="session" && changes.receiver) stop();};
      chrome.storage.onChanged.addListener(listener);
      timer=setInterval(()=>update(false),10000);
    }
    return true;
  }
  globalThis.mcdPage={sixFull:true,scan,start,stop,pick};
})();
