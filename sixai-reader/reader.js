(() => {
  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;right:14px;bottom:88px;z-index:2147483646;font:13px/1.6 system-ui;color:#f7fafc;background:#20364c;padding:8px 12px;border-radius:12px;box-shadow:0 3px 16px #0002";
  const status = document.createElement("div");
  const choice = document.createElement("label");
  const auto = document.createElement("input");
  auto.type = "checkbox";
  choice.append(auto, " 每 5 分钟刷新状态表");
  const hide = document.createElement("button");
  hide.textContent = "收起";
  hide.style.cssText = "margin-left:10px;color:inherit;font:inherit;border:0;background:none;cursor:pointer";
  hide.onclick = () => {
    choice.hidden = status.hidden = !status.hidden;
    hide.textContent = status.hidden ? "SixAI 状态" : "收起";
  };
  panel.append(status, choice, hide);
  document.body.append(panel);
  let signature = "", next = 0;
  auto.onchange = () => { next = Date.now() + 300000; };
  function read() {
    if (!chrome.runtime?.id) { clearInterval(timer); panel.remove(); return; }
    panel.hidden = !/^\/pricing\/?$/.test(location.pathname);
    if (panel.hidden) return;
    // 只检查模型运行状态所在的最小容器。找不到表格时不采集。
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let label;
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.trim() === "模型运行状态" && walker.currentNode.parentElement.getClientRects().length) {
        label = walker.currentNode.parentElement;
        break;
      }
    }
    let table = label;
    while (table && table !== document.body && !/最后调用/.test(table.innerText || "")) table = table.parentElement;
    const valid = table && table !== document.body && !table.contains(panel);
    const data = valid && sixParse(table.innerText);
    if (!data?.group) {
      status.textContent = "未识别近 60 分钟状态表，可复制到麦当劳";
      return;
    }
    const sig = JSON.stringify(data);
    if (sig !== signature) {
      signature = sig;
      chrome.storage.local.set({ snapshot: data }).catch(() => { signature = ""; });
    }
    status.textContent = `已读取 ${data.group} · ${data.rows.length} 条`;
    if (auto.checked && Date.now() >= next) {
      next = Date.now() + 300000;
      const buttons = [...table.querySelectorAll("button")].filter(b => b.innerText.trim() === "刷新" && b.getClientRects().length);
      if (buttons.length === 1 && !buttons[0].disabled) buttons[0].click();
      else { auto.checked = false; status.textContent = "未找到唯一刷新按钮，自动刷新已暂停"; }
    }
  }
  const timer = setInterval(read, 4000);
  read();
})();
