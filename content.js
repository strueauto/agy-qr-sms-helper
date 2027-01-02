/**
 * agy-qr-sms-helper - Content Script v2.10.0
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT License, Copyright (c) 2026 havenicec)
 * v2.5.1: 新增「复制诊断日志」按钮，方便用户一键复制脱敏日志反馈给作者。
 * v2.6.0: 旧 RPC 被拒时改走「设备伪装直达」，并防止被弹回二维码后无限重试。
 * v2.7.0: 模拟手机打开 g.co 验证短链并在 iPhone 指纹下进入 Google 手机验证。
 * v2.8.0: 截获 Google 生成的 sms: URI，显示并一键复制接收号码与验证内容。
 * v2.9.0: 删除已停用的旧 RPC 与设备直达遗留代码。
 * v2.9.2: 修复剪贴板复制，并支持拖动、边界约束和记忆悬浮框位置。
 * v2.9.3: 手机扫码跳转改为独立无痕窗口。
 * v2.9.4: 扩展重新加载后自动恢复页面脚本，并明确提示失效上下文。
 * v2.9.5: 按参数名兼容新版 sms URI，并记录不含号码/正文的失败结构。
 * v2.9.6: 国际号码优先于内部 query 标识，并删除已停用的协议兜底。
 * v2.9.7: 英文区域伪装与真实点击提示，保留最小 sms 协议保护。
 * v2.9.8: 在 Location、window.open 与链接跳转边界强制改写 Google hl=en。
 * v2.9.9: 恢复已验证可跳转的 g.co/verify 入口路线。
 * v2.9.10: 删除全部程序化点击，只提示用户在 Google 原页面手动操作。
 * v2.9.11: 删除语言伪装与 URL 改写，Google 链接原样传递。
 * v2.9.12: 明确识别 Google error/et=5，停止显示等待短信。
 * v2.10.0: 删除短信读取、解析、复制与拦截，让 Google 原生跳转系统短信 App。
 */
(() => {
  const isCloudConsole = location.hostname === "console.cloud.google.com";
  const isQrPage = location.pathname.includes("/challenge/iap/qrcode");
  const isShortUrlPage = location.hostname === "accounts.google.com" && location.pathname === "/shorturl";
  const isMobileVerifyPage = location.hostname === "accounts.google.com" &&
    (location.pathname.includes("/devicephoneverification/") || location.pathname.includes("/DevicePhoneVerificationUi/"));
  const isMobileErrorPage = location.hostname === "accounts.google.com" &&
    location.pathname.includes("/devicephoneverification/error");
  const PANEL_POS_KEY = "panelPositionV1";
  const LEGACY_SMS_CAPTURE_KEY = "capturedSmsV1";

  if (!isCloudConsole && !isQrPage && !isShortUrlPage && !isMobileVerifyPage) return;
  chrome.storage.local.remove(LEGACY_SMS_CAPTURE_KEY).catch(() => {});
  const hasLegacySmsHook = String(
    document.documentElement.getAttribute("data-gqr-spoof-version") || ""
  ).startsWith("legacy-");

  // 重新注入时替换旧面板；旧上下文即使还保留定时器，也不再遮挡新面板。
  const oldPanel = document.getElementById("gqr-panel");
  if (oldPanel) oldPanel.remove();

  const panel = document.createElement("div");
  panel.id = "gqr-panel";
  panel.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;background:linear-gradient(135deg,#1a73e8,#1557b0);color:#fff;padding:14px 16px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,0.3);font-family:system-ui,-apple-system,sans-serif;font-size:13px;display:flex;flex-direction:column;gap:8px;min-width:260px;max-width:340px;";

  const title = document.createElement("div");
  title.style.cssText = "font-weight:700;font-size:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;cursor:move;user-select:none;touch-action:none;";
  title.title = "拖动移动悬浮框，双击恢复右下角";
  title.setAttribute("aria-label", "拖动移动悬浮框，双击恢复右下角");
  const titleText = document.createElement("span");
  titleText.textContent = "\u26A1 agy-qr-sms-helper v2.10.0";
  const dragHint = document.createElement("span");
  dragHint.textContent = "\u283f \u62D6\u52A8";
  dragHint.style.cssText = "font-size:10px;font-weight:500;opacity:0.7;white-space:nowrap;";
  title.append(titleText, dragHint);
  panel.appendChild(title);

  const statusEl = document.createElement("div");
  statusEl.style.cssText = "font-size:12px;color:#e8f0fe;word-break:break-word;line-height:1.45;";
  panel.appendChild(statusEl);

  const btn = document.createElement("button");
  btn.style.cssText = "background:#fff;color:#1a73e8;border:none;padding:8px 12px;border-radius:6px;font-weight:600;cursor:pointer;font-size:13px;transition:opacity 0.2s;";
  panel.appendChild(btn);

  document.body.appendChild(panel);

  // ---- 诊断日志（本地，脱敏）----
  const cLogs = [];
  let lastError = "";
  function clog(s) {
    cLogs.push("[" + new Date().toISOString().slice(11, 19) + "][ct] " + s);
    if (cLogs.length > 40) cLogs.shift();
  }

  function extensionAlive() {
    try {
      return Boolean(chrome && chrome.runtime && chrome.runtime.id);
    } catch (e) {
      return false;
    }
  }

  function markExtensionInvalidated() {
    lastError = "扩展已更新或重新加载，本页面上下文已失效";
    clog("ERROR: " + lastError);
    statusEl.textContent = "❌ 扩展已更新，当前页面脚本已失效。请关闭本页，从 Antigravity 重新打开验证入口；不要继续点击旧面板。";
    statusEl.dataset.extensionState = "invalidated";
    btn.disabled = true;
    btn.textContent = "请重新打开验证入口";
  }

  const extensionWatchdog = setInterval(() => {
    if (extensionAlive()) return;
    clearInterval(extensionWatchdog);
    markExtensionInvalidated();
  }, 500);

  const logBtn = document.createElement("button");
  logBtn.style.cssText = "background:rgba(255,255,255,0.15);color:#fff;border:1px solid rgba(255,255,255,0.45);padding:6px 10px;border-radius:6px;font-weight:500;cursor:pointer;font-size:12px;";
  logBtn.textContent = "📋 复制诊断日志（反馈用）";
  panel.appendChild(logBtn);

  function clampPanelPosition(left, top) {
    const margin = 8;
    const rect = panel.getBoundingClientRect();
    return {
      left: Math.max(margin, Math.min(left, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(top, window.innerHeight - rect.height - margin))
    };
  }

  function setPanelPosition(left, top) {
    const pos = clampPanelPosition(left, top);
    panel.style.left = pos.left + "px";
    panel.style.top = pos.top + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function resetPanelPosition() {
    panel.style.left = "";
    panel.style.top = "";
    panel.style.right = "20px";
    panel.style.bottom = "20px";
    chrome.storage.local.remove(PANEL_POS_KEY).catch(() => {});
  }

  chrome.storage.local.get(PANEL_POS_KEY).then(saved => {
    const pos = saved && saved[PANEL_POS_KEY];
    if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
      requestAnimationFrame(() => setPanelPosition(pos.left, pos.top));
    }
  }).catch(() => {});

  let dragState = null;
  title.addEventListener("pointerdown", event => {
    if (event.button !== 0 || (event.target && event.target.closest && event.target.closest("button"))) return;
    const rect = panel.getBoundingClientRect();
    dragState = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    try { title.setPointerCapture(event.pointerId); } catch (e) {}
    event.preventDefault();
  });
  title.addEventListener("pointermove", event => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    setPanelPosition(event.clientX - dragState.offsetX, event.clientY - dragState.offsetY);
  });
  function finishPanelDrag(event) {
    if (!dragState || (event && event.pointerId !== dragState.pointerId)) return;
    dragState = null;
    const rect = panel.getBoundingClientRect();
    chrome.storage.local.set({
      [PANEL_POS_KEY]: { left: Math.round(rect.left), top: Math.round(rect.top) }
    }).catch(() => {});
  }
  title.addEventListener("pointerup", finishPanelDrag);
  title.addEventListener("pointercancel", finishPanelDrag);
  title.addEventListener("dblclick", resetPanelPosition);
  window.addEventListener("resize", () => {
    if (panel.style.left && panel.style.top) {
      setPanelPosition(parseFloat(panel.style.left), parseFloat(panel.style.top));
    }
  });

  async function copyDiag() {
    let bgLogs = "";
    try {
      const r = await chrome.runtime.sendMessage({ action: "getLogs" });
      if (r && r.logs) bgLogs = r.logs;
    } catch (e) { bgLogs = "(获取后台日志失败: " + e.message + ")"; }

    const report = [
      "=== agy-qr-sms-helper 诊断日志 ===",
      "版本: v2.10.0",
      "时间: " + new Date().toISOString(),
      "页面: " + location.pathname,
      "域名: " + location.hostname,
      "UA: " + navigator.userAgent,
      "最近错误: " + (lastError || "(无)"),
      "指纹伪装: " + (document.documentElement.getAttribute("data-gqr-spoof-version") || "未检测到"),
      "--- 内容脚本日志 ---",
      cLogs.join("\n") || "(无)",
      "--- 后台日志 ---",
      bgLogs || "(无)",
      "=== 日志结束（已脱敏 token/邮箱）==="
    ].join("\n");

    try {
      await navigator.clipboard.writeText(report);
      statusEl.textContent = "📋 诊断日志已复制到剪贴板，粘贴发给作者即可";
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = report;
      ta.style.cssText = "position:fixed;z-index:2147483647;left:10px;bottom:10px;width:420px;height:220px;font-size:11px;";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      statusEl.textContent = "📋 已弹出日志框，请 Ctrl+C 复制后关闭";
      setTimeout(() => { ta.remove(); }, 15000);
    }
  }
  logBtn.onclick = copyDiag;

  if (isCloudConsole) {
    statusEl.textContent = "🖱 插件不会自动点击。请手动打开 Cloud Shell，点击 Verify，再按 Google 提示继续。";
    btn.style.display = "none";
    clog("Cloud Console：等待用户手动操作");
  }

  else if (isQrPage) {
    statusEl.textContent = "\uD83D\uDD76 \u70B9\u51FB\u540E\u5C06\u5728\u72EC\u7ACB\u65E0\u75D5\u7A97\u53E3\u6253\u5F00 Google \u5B98\u65B9\u624B\u673A\u9A8C\u8BC1\u9875\u3002";
    btn.textContent = "\uD83D\uDD76 \u65E0\u75D5\u6A21\u62DF\u624B\u673A\u626B\u7801";
    btn.onclick = () => openMobileVerification();
  }

  else if (isShortUrlPage) {
    btn.style.display = "none";
    if (hasLegacySmsHook) {
      lastError = "当前页仍运行旧版短信拦截脚本，需关闭后重新打开";
      statusEl.textContent = "⚠️ 当前页仍保留旧版 v2.9.12 的短信拦截，扩展无法热移除它。请关闭本页，从 Antigravity 重新生成全新二维码。";
      clog("ERROR: " + lastError);
    } else {
      statusEl.textContent = "🖱 已打开手机验证短链。请手动点击 Google 页面上的 Continue；插件不会自动点击。";
      clog("已到达 accounts.google.com/shorturl");
    }
  }

  else if (isMobileVerifyPage) {
    if (isMobileErrorPage) {
      const errorCode = (location.search.match(/[?&]et=([^&]+)/) || [])[1] || "";
      lastError = "Google 拒绝了当前手机验证会话" + (errorCode ? " (et=" + errorCode + ")" : "");
      statusEl.textContent = errorCode === "5"
        ? "❌ Google 拒绝了当前验证会话 (et=5)。这是 Google 在验证前段拒绝了会话；请不要重试或刷新旧短码，等待冷却后从 Antigravity 重新生成全新二维码。"
        : "❌ Google 手机验证页报错" + (errorCode ? " (et=" + errorCode + ")" : "") + "。请不要复用旧短码，等待冷却后重新生成全新二维码。";
      btn.style.display = "none";
      clog("ERROR: " + lastError);
    } else if (hasLegacySmsHook) {
      lastError = "当前页仍运行旧版短信拦截脚本，需关闭后重新打开";
      statusEl.textContent = "⚠️ 当前页仍保留旧版 v2.9.12 的短信拦截，扩展无法热移除它。请关闭本页，从 Antigravity 重新生成全新二维码。";
      btn.style.display = "none";
      clog("ERROR: " + lastError);
    } else {
      statusEl.textContent = "🖱 请按 Google 页面提示手动操作；点击 Google 的发送短信按钮后，浏览器会直接打开系统短信 App，插件不读取或拦截短信。";
      btn.style.display = "none";
      let smsPromptShown = false;
      clog("已到达手机验证页: " + location.pathname);
      const mobileTimer = setInterval(() => {
        if (smsPromptShown) {
          clearInterval(mobileTimer);
          return;
        }
        const sendButton = findGoogleSmsButton();
        if (sendButton) {
          smsPromptShown = true;
          const label = (sendButton.innerText || sendButton.textContent || sendButton.value || "")
            .replace(/\s+/g, " ").trim() || "发送短信";
          statusEl.textContent = "🖱 请手动点击 Google 页面上的「" + label + "」。插件不会自动点击；点击后由浏览器直接打开系统短信 App。";
          clog("检测到短信按钮，等待用户手动点击并由浏览器打开系统短信 App");
          clearInterval(mobileTimer);
        }
      }, 1200);
    }
  }

  async function openMobileVerification() {
    const text = (document.body.innerText || "") + "\n" + document.documentElement.innerHTML;
    const m = text.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (!m) {
      lastError = "当前页面没有识别到 g.co 手机验证短链";
      clog("ERROR: " + lastError);
      statusEl.textContent = "\u274C " + lastError;
      return;
    }
    const url = "https://" + m[0];
    btn.disabled = true;
    statusEl.textContent = "\uD83D\uDD76 \u6B63\u5728\u521B\u5EFA\u72EC\u7ACB\u65E0\u75D5\u7A97\u53E3\u5E76\u6253\u5F00\u9A8C\u8BC1\u94FE\u63A5...";
    if (!extensionAlive()) {
      markExtensionInvalidated();
      return;
    }
    let res;
    try {
      res = await chrome.runtime.sendMessage({ action: "openMobileVerify", url });
    } catch (e) {
      markExtensionInvalidated();
      return;
    }
    if (!res || !res.ok) {
      lastError = "无法打开手机验证页: " + (res && res.error ? res.error : "后台无响应");
      clog("ERROR: " + lastError);
      statusEl.textContent = "\u274C " + lastError;
      btn.disabled = false;
      return;
    }
    clog("已打开手机扫码验证短链");
    statusEl.textContent = "\u2705 \u5DF2\u5728\u72EC\u7ACB\u65E0\u75D5\u7A97\u53E3\u6A21\u62DF\u624B\u673A\u626B\u7801\uFF0C\u8BF7\u5728\u8BE5\u7A97\u53E3\u7EE7\u7EED\u3002";
  }

  function findGoogleSmsButton() {
    // Google 会跟随账号语言本地化按钮；SMS 缩写和中文“短信/简讯”在各语言中较稳定。
    const smsLabelPattern = /sms|发送短信|发送简讯|傳送簡訊|發送簡訊|發送短信|傳送短信/;
    const candidates = Array.from(document.querySelectorAll("button, a, [role='button'], input[type='submit']"));
    return candidates.find(el => {
      if (el.closest("#gqr-panel") || el.disabled || el.getAttribute("aria-disabled") === "true") return false;
      const label = (el.innerText || el.textContent || el.value || el.getAttribute("aria-label") || "")
        .replace(/\s+/g, " ").trim().toLowerCase();
      return label.length > 0 && label.length <= 80 && smsLabelPattern.test(label);
    }) || null;
  }

})();
