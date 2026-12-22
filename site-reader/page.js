// 隔离世界中的站点端。只读取可见文本，不调用站点接口。
(() => {
  if (globalThis.mcdPage?.sixFull) return;
  globalThis.mcdPage?.stop();
  const path = () => location.origin + location.pathname;
  const route = () => path() + (location.hash.startsWith("#/")?location.hash.split("?")[0]:"");
  const pricing=()=>location.hostname==="api.sixai.cc" && /^\/pricing\/?$/.test(location.pathname);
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
    if (mapping) {
      const width=Math.max(...mapping)+1;
      for (const row of scope.querySelectorAll("div,li,[role=row]")) {
        const parent=row.parentElement;
        if (!parent || row.closest(tables) || seen.has(parent) || row.childElementCount<width ||
            !/^[0-9.]+\s*[%％]$/.test(text(row.children[mapping[1]]))) continue;
        seen.add(parent);
        const lines=[...parent.children].filter(x=>visible(x) && x.childElementCount>=width)
          .slice(0,510).map(x=>[...x.children].map(text));
        const table=monitorTable(lines,mapping);
        if (table) found.push({table,el:parent});
        if (found.length>1) break;
      }
      return found;
    }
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
    if (!mapping && el.matches("table") && grid.length && monitorColumns(grid[0])[1]<0) {
      const all=[...document.querySelectorAll("table")], before=all[all.indexOf(el)-1];
      if (before && visible(before) && before.rows.length===1 && before.rows[0].cells.length===grid[0].length) {
        const header=[...before.rows[0].cells].map(text);
        if (monitorColumns(header)[1]>=0) grid.unshift(header);
      }
    }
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
    for (let e=table, i=0; e && e!==document.body && i<4; e=e.parentElement || (e.parentNode instanceof ShadowRoot?e.parentNode:null),i++) {
      if (e.querySelectorAll(tables).length>1) break;
      const list = [...e.querySelectorAll('button,[role="button"]')].filter(b=>!b.disabled &&
        /^(刷新|重新加载|refresh|reload)/i.test(text(b) || b.getAttribute("aria-label") || b.title || ""));
      if (list.length) return list.length===1 ? list[0] : null;
    }
    return null;
  }
  const cardSelector='.fc-model-card,[class*="model-card"],[class*="modelCard"]';
  const healthSelector='[class*="health"],[class*="status"],[class*="rate"],[class*="uptime"]';
  const windowLabel=/近\s*\d+\s*(?:分钟|小时|天)|Last\s+\d+\s+(?:minutes?|hours?|days?)/i;
  const percentage=/(\d{1,3}(?:\.\d+)?)\s*[%％]/;
  const bareRate=new RegExp("(?:^|[^\\d.])"+percentage.source);
  const labeledRate=new RegExp("(?:"+windowLabel.source+"|成功率|可用率|uptime|availability)\\s*[:：]?\\s*"+percentage.source,"i");
  function cardName(card) {
    const title=[...card.querySelectorAll('h2,h3,h4,[class*="title"],[class*="name"]')].find(visible);
    if (!title) return monitorName(text(card).split("\n")[0]);
    const copy=title.cloneNode(true);
    const originals=title.querySelectorAll("*");
    copy.querySelectorAll("*").forEach((el,i)=>{
      if (el.matches("button,svg") || !visible(originals[i])) el.remove();
    });
    return monitorName(copy.textContent);
  }
  function readCard(card) {
    if (!visible(card) || card.matches("button,svg") || card.closest("table")) return null;
    const name=cardName(card);
    if (!/[a-z0-9]/i.test(name) || /^[¥￥$%％]|^\d+(?:\.\d+)?(?:\s*[%％]|$)/.test(name) ||
        windowLabel.test(name) || labeledRate.test(name) || /^(?:成功率|可用率|uptime|availability|no requests|normal|down)(?:[\s:：]|$)/i.test(name)) return null;
    const raw=text(card);
    const health=[...card.querySelectorAll(healthSelector)].find(visible);
    const status=health?text(health):raw;
    // 只有独立的健康状态区允许裸百分比，整卡上的折扣、额度等百分比不能作为成功率。
    const rate=labeledRate.exec(status) || (health && bareRate.exec(status));
    if (!rate || Number(rate[1])>100) {
      return health || /无请求|no requests|暂无|正常|异常|故障|normal|down/i.test(raw)?{name}:null;
    }
    // 相邻的行内容器在 innerText 里可能会连成一行，分开提取价格和延迟。
    const isPrice=s=>/[¥￥$]|\/\s*(?:次|1[mK])|per\s+(?:call|1M)/i.test(s);
    const lines=[];
    let price="";
    const walker=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);
    for (let node;node=walker.nextNode();) {
      if (!node.data.trim() || !visible(node.parentElement) || node.parentElement.closest("button,svg")) continue;
      for (const line of node.data.trim().split(/\n+/)) {
        if (!isPrice(line)) {lines.push(line);continue;}
        if (price) continue;
        // 货币符号、数字和计费单位有时分别放在相邻的 span 中。
        let value=line;
        for (let e=node.parentElement;e && e!==card && !/\d/.test(value);e=e.parentElement) {
          if (text(e).length>45) break;
          value=text(e);
        }
        price=value.replace(/\s+/g," ").slice(0,45);
      }
    }
    const duration=/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)\s*(ms|毫秒|s|秒)(?![a-z])/i.exec(lines.join(" "));
    const seconds=duration?Number(duration[1])/(/ms|毫秒/i.test(duration[2])?1000:1):null;
    let last=windowLabel.exec(status)?.[0] || "";
    const bars=card.querySelectorAll('[class*="bar"] [title],[title*="%"],[title*="％"]');
    for (let i=bars.length-1;i>=0;i--) {
      const tip=bars[i].getAttribute("title");
      const time=/(?:^|\D)((?:[01]?\d|2[0-3]):[0-5]\d)(?!\d)/.exec(tip);
      if (time && /[%％]/.test(tip)) { last=time[1];break; }
    }
    return monitorRow({name,rate:Number(rate[1]),seconds,price,last});
  }
  function mainClass(el) {
    return [...el.classList].find(c=>!/^(?:is-)?(?:active|selected|hover|focus|disabled|loading)$/i.test(c)) || "";
  }
  function cardCandidates(scope,allowSingle) {
    const known=[...scope.querySelectorAll(cardSelector)].filter(visible);
    if (known.length) return known;
    const candidates=[];
    for (const parent of scope.querySelectorAll("body,main,section,article,div,ul,ol,[role=list]")) {
      if (parent.childElementCount<(allowSingle?1:2) || parent.closest(tables) || !visible(parent)) continue;
      const groups=new Map();
      for (const el of parent.children) {
        // 允许单卡后，单独的指标文本也会自成一组，不能将它当成卡片。
        if (!visible(el) || (!el.childElementCount && !text(el).includes("\n"))) continue;
        const key=el.localName+"."+mainClass(el);
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(el);
      }
      for (const group of groups.values()) if (allowSingle || group.length>=2) candidates.push(...group);
    }
    return candidates;
  }
  function hasPager(scope) {
    if ([...scope.querySelectorAll('nav[aria-label*="page" i],nav[aria-label*="页"]')].some(visible)) return true;
    return [...scope.querySelectorAll("nav,button,a,[role=button],span,div,p")].some(el=>
      el.textContent.length<40 && /^(?:上一页|下一页|prev|next|\d+\s*\/\s*\d+)$/i.test(text(el)));
  }
  function findCards(scope,cardSel,allowSingle=false) {
    const candidates=cardSel?[...scope.querySelectorAll(cardSel)].filter(visible):cardCandidates(scope,allowSingle);
    // 从内向外消除同一张卡片的包装层，厂商分区共用一份结果。
    const wrappers=new Set(), items=[];
    for (const el of candidates.reverse()) {
      if (wrappers.has(el)) continue;
      const row=readCard(el);
      if (!row) continue;
      items.push({el,row});
      for (let p=el.parentElement;p && !wrappers.has(p);p=p.parentElement) wrappers.add(p);
    }
    if (!items.length) return {};
    const rows=[],idleNames=[];
    for (const {row} of items.reverse()) {
      if (row.rate==null) idleNames.push(row.name);
      else if (rows.length<500) rows.push(row);
    }
    const table=rows.length?{t:Date.now(),group:"",rows}:null;
    let root=items[0].el.parentElement;
    for (const {el} of items) while (root && !root.contains(el)) root=root.parentElement;
    return {table,root,isCard:true,total:items.length,idleNames,hasPager:hasPager(scope),
      button:table?refreshButton(items[0].el.parentElement):null};
  }
  const expanded=new WeakMap();
  function findTable(rules,allowSingleCard=false) {
    if (rules.card) return findCards(document,rules.card,true);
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
    if (!found.length && pricing()) {
      for (const host of document.querySelectorAll("div")) {
        const root=host.shadowRoot;
        if(!root || !root.textContent.includes("模型运行状态")) continue;
        for(const el of root.children) {
          const raw=text(el).split("指标说明")[0];
          if(!raw.includes("模型运行状态") || !raw.includes("成功率")) continue;
          const isAll=b=>/^查看全部\s*\d+\s*个模型$/.test(text(b));
          const all=[...el.querySelectorAll("button,[role=button],a")].find(isAll) ||
            [...el.querySelectorAll("span,div")].find(b=>!b.childElementCount && isAll(b));
          if (all && Date.now()-(expanded.get(all)||0)>1200) {
            expanded.set(all,Date.now());all.click();return {expanding:true};
          }
          const result=sixParse(raw);
          if(!result) continue;
          const rows=result.rows.map(monitorRow).filter(Boolean);
          if(rows.length) return {table:{...result,rows},button:refreshButton(el),total:Number(raw.match(/(\d+)\s*个模型/)?.[1])||0};
        }
      }
    }
    if (found.length) return found[0];
    return findCards(document,"",allowSingleCard);
  }
  function wallet(rules) {
    const b=readWallet(rules);
    if (!b) return null;
    const ratio=monitorRatio(document.body.innerText.slice(0,200000));
    return ratio?{...b,ratio}:b;
  }
  function readWallet(rules) {
    if(location.hostname==="api.sixai.cc" && location.pathname==="/wallet") {
      const match=/总可用额度\s*(?:隐藏\s*)?([¥￥$]\s*[\d,]+(?:\.\d+)?)\s*充值余额/.exec(document.body.innerText);
      if(match) return monitorMoney(match[1]);
    }
    if (rules.amount) return monitorMoney(text(document.querySelector(rules.amount)));
    const hits=[];
    for (const label of document.querySelectorAll("span,b,strong,p,dt,div,h2,h3,h4,h5,small")) {
      if (label.textContent.length>30 || label.querySelector("table,ul,ol,br,section") || !visible(label)) continue;
      const match=/^(?:剩余额度|可用额度|总可用额度|当前额度|账户额度|remaining quota|quota|账户余额|剩余金额|当前余额|钱包余额|可用余额|余额|account balance|balance|available balance)\s*[:：]?\s*(.*)$/i.exec(text(label));
      if (!match) continue;
      const next = label.nextElementSibling || label.parentElement?.nextElementSibling;
      const result = monitorMoney(match[1] || text(next));
      if (result) hits.push(result);
    }
    return hits.length && hits.every(b=>b.amount===hits[0].amount && b.cur===hits[0].cur) ? hits[0] : null;
  }
  function selector(el) {
    const parts=[];
    for (;el && el!==document.body;el=el.parentElement) {
      if (el.id && /^[a-zA-Z][\w-]{0,63}$/.test(el.id) && !/\d{4}|^(:|el-|rc-|radix-)/.test(el.id))
        return ["#"+CSS.escape(el.id),...parts].join(" > ");
      const parent=el.parentElement;
      if (!parent || parts.length>40) return "";
      parts.unshift(el.localName+":nth-child("+([...parent.children].indexOf(el)+1)+")");
    }
    return "body > "+parts.join(" > ");
  }
  function cardRule(el) {
    const cls=mainClass(el);
    const simple=el.matches(".fc-model-card")?".fc-model-card":cls?el.localName+"."+CSS.escape(cls):"";
    if (simple && [...document.querySelectorAll(simple)].includes(el)) return simple;
    const parent=el.parentElement;
    const group=mainClass(parent);
    return (group?parent.localName+"."+CSS.escape(group):parent.localName)+" > "+el.localName;
  }
  let cancelPick=null, timer=0, listener=null;
  let state=null, notify=null, epoch=0, observer=null, pending=0;
  function stop() {
    epoch++;state=null;
    observer?.disconnect();observer=null;clearTimeout(pending);pending=0;
    if (notify) for (const type of ["hashchange","popstate"]) removeEventListener(type,notify);
    notify=null;clearInterval(timer);timer=0;
    if (listener) chrome.storage.onChanged.removeListener(listener);
    listener=null;
  }
  function pick(field, key, rules) {
    cancelPick?.();
    stop();
    const banner=document.createElement("div");
    banner.style.cssText="position:fixed;z-index:2147483647;top:12px;left:50%;transform:translateX(-50%);color:white;background:#155e48;padding:10px 16px;border-radius:9px;font:14px system-ui;pointer-events:none";
    banner.textContent=field==="amount" ? "点击余额数字 · Esc 取消" : "点击表格或模型卡片 · Esc 取消";
    document.body.append(banner);
    const escape=e=>{if(e.key==="Escape") cancelPick?.();};
    cancelPick=()=>{banner.remove();document.removeEventListener("keydown",escape,true);document.removeEventListener("click",click,true);cancelPick=null;};
    async function click(e) {
      if (!e.isTrusted) return;
      e.preventDefault();e.stopImmediatePropagation();
      let target=e.target;
      if (!visible(target)) return;
      const next={...rules};
      if (field==="table") {
        const native=target.closest(tables);
        if (native) target=native;
        else while (target && target!==document.body && !readTable(target,rules.map)) target=target.parentElement;
        if (target && target!==document.body) {
          next.table=selector(target);
          delete next.card;
        } else {
          target=e.target;
          while (target && target!==document.body && !readCard(target)) target=target.parentElement;
          if (target && target!==document.body) {
            next.card=cardRule(target);
            delete next.table;
            delete next.map;
          }
        }
      } else {
        while (target && target!==document.body && !monitorMoney(text(target))) target=target.parentElement;
      }
      if (field==="amount" && target) next.amount=selector(target);
      const selected=field==="table"?next.card || next.table:next.amount;
      if (!target || target===document.body || !selected) {
        banner.textContent="未识别，请核对列号或余额位置再点选 · Esc 取消"; return;
      }
      cancelPick();
      await chrome.storage.local.set({[key]:next});
      banner.textContent="已记录位置，重新点助手确认数据";
      document.body.append(banner);
      setTimeout(()=>banner.remove(),2500);
    }
    document.addEventListener("keydown",escape,true);
    document.addEventListener("click",click,true);
  }
  function scan(rules) {
    const {table,button,multiple,total,isCard,hasPager}=findTable(rules,!!observer);
    const loading=!table && (document.body.innerText.includes("正在同步模型状态") || (pricing()));
    return {total,isCard,hasPager,table:table||null,balance:wallet(rules),loading,canRefresh:!!button,multiple:!!multiple};
  }
  async function start(config) {
    cancelPick?.();
    stop();
    const {key,id,models,money,watch,refresh,locks={}}=config;
    const active=epoch;
    let rules=config.rules, lastPath=route();
    const allowed=lock=>{
      if (!lock) return true;
      const u=new URL(lock);
      return u.origin+u.pathname===path() && (!u.search || u.search===location.search) && (!u.hash || u.hash===location.hash);
    };
    const leftRoute=()=>active!==epoch || !(models && allowed(locks.status) || money && allowed(locks.wallet));
    let tableSig="", moneySig="", due=Date.now()+300000, busy=false;
    const cardCache=new Map();
    let cardMode=false,dirty=false,cardRoot=null;
    function observeCards(root) {
      cardRoot=root?.isConnected?root:document.body;
      if (!state) return;
      if (!observer) observer=new MutationObserver(()=>{
        if (active!==epoch || !cardMode) return;
        if (!cardRoot.isConnected) observeCards(document.body);
        schedule();
      });
      observer.disconnect();
      observer.observe(cardRoot,{subtree:true,childList:true});
      // 整个分区被换掉时也要收到通知，但不必扫描页面其他区域的内部变化。
      for (let p=cardRoot.parentElement;p && p!==document.documentElement;p=p.parentElement)
        observer.observe(p,{childList:true});
    }
    function mergeCards(result) {
      cardMode=true;
      if (cardRoot!==result.root) observeCards(result.root);
      const now=Date.now();
      for (const name of result.idleNames) cardCache.delete(sixKey(name));
      for (const row of result.table?.rows || []) cardCache.set(sixKey(row.name),{row,seenAt:now});
      for (const [key,entry] of cardCache) {
        if (now-entry.seenAt>=900000) cardCache.delete(key);
      }
      if (cardCache.size>500) {
        const newest=[...cardCache].sort((a,b)=>b[1].seenAt-a[1].seenAt);
        for (const [key] of newest.slice(500)) cardCache.delete(key);
      }
      const rows=Array.from(cardCache.values(),entry=>entry.row);
      return rows.length?{t:now,group:"",rows}:null;
    }
    function schedule() {
      if (active!==epoch) return;
      clearTimeout(pending);
      if (busy) {dirty=true;return;}
      pending=setTimeout(()=>update(false),350);
    }
    async function update(first) {
      if (active!==epoch) return false;
      if (leftRoute() || !chrome.runtime?.id) {stop();return false;}
      if (busy) return false;
      busy=true;
      try {
        const current=route();
        if (current!==lastPath) {
          const name="rule:"+current;
          const saved=await chrome.storage.local.get(name);
          if (leftRoute() || current!==route()) return false;
          rules=saved[name] || {};
          lastPath=current;
          cardCache.clear();cardMode=false;cardRoot=null;
          observer?.disconnect();observer=null;
          tableSig=moneySig="";
        }
        let result=models && allowed(locks.status)?findTable(rules,cardMode):{};
        if (result.expanding) {
          await new Promise(resolve=>setTimeout(resolve,400));
          if (leftRoute() || current!==route()) return false;
          result=findTable(rules,cardMode);
        }
        const {button}=result;
        const table=watch && result.isCard?mergeCards(result):result.table;
        if (result.isCard && !table) tableSig="";
        const balance=money && allowed(locks.wallet)?wallet(rules):null;
        const nextTable=table && JSON.stringify([table.rows,table.group,table.group?table.t:null]);
        const nextMoney=balance && JSON.stringify(balance);
        const sendTable=table && tableSig!==nextTable;
        const sendMoney=balance && moneySig!==nextMoney;
        const base={key,id,source:path()};
        if (refresh && watch && button && Date.now()>=due) {
          due=Date.now()+300000;
          const alive=await chrome.runtime.sendMessage({...base,type:"mcd-alive"});
          if (active!==epoch) return false;
          if (!alive) {stop();return false;}
          if (!timer || leftRoute() || !button.isConnected || button!==findTable(rules,cardMode).button) return false;
          button.click();
          return true;
        }
        if (!sendTable && !sendMoney) return !first;
        const ok=await chrome.runtime.sendMessage({...base,type:"mcd-report",table:sendTable?table:null,
          balance:sendMoney?{...balance,t:Date.now()}:null});
        if (active!==epoch) return false;
        if (!ok) {if (first && !config.resume) stop();return false;}
        if (sendTable) tableSig=nextTable;
        if (sendMoney) moneySig=nextMoney;
        return true;
      } catch {
        if (active===epoch) stop();
        return false;
      } finally {
        busy=false;
        if (dirty && active===epoch) {dirty=false;schedule();}
      }
    }
    const ok=await update(true);
    if (leftRoute() || (!ok && !config.resume)) return false;
    if (watch) {
      state={id,models,money,watch,refresh};
      listener=(changes,area)=>{if (area==="session" && changes.receiver && changes.receiver.newValue?.key!==key) stop();};
      notify=schedule;
      if (cardMode) observeCards(cardRoot);
      for (const type of ["hashchange","popstate"]) addEventListener(type,notify);
      chrome.storage.onChanged.addListener(listener);
      timer=setInterval(()=>update(false),10000);
    }
    return true;
  }
  globalThis.mcdPage={sixFull:true,status:()=>state,scan,start,stop,pick};
})();
