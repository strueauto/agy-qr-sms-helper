/**
 * agy-qr-sms-helper - Content Script v2.9.5
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT License, Copyright (c) 2026 havenicec)
 * v2.5.1: 新增「复制诊断日志」按钮，方便用户一键复制脱敏日志反馈给作者。
 * v2.6.0: 旧 RPC 被拒时改走「设备伪装直达」，并防止被弹回二维码后无限重试。
 * v2.7.0: 模拟手机打开 g.co 验证短链，在 iPhone 指纹下自动继续 Google 手机验证。
 * v2.8.0: 截获 Google 生成的 sms: URI，显示并一键复制接收号码与验证内容。
 * v2.9.0: 删除已停用的旧 RPC 与设备直达遗留代码。
 * v2.9.2: 修复剪贴板复制，并支持拖动、边界约束和记忆悬浮框位置。
 * v2.9.3: 手机扫码跳转改为独立无痕窗口。
 * v2.9.4: 扩展重新加载后自动恢复页面脚本，并明确提示失效上下文。
 * v2.9.5: 按参数名兼容新版 sms URI，并记录不含号码/正文的失败结构。
 */
(() => {
  const isCloudConsole = location.hostname === "console.cloud.google.com";
  const isQrPage = location.pathname.includes("/challenge/iap/qrcode");
  const isSelectionPage = location.pathname.includes("/uplevelingstep/selection") || location.pathname.includes("/challenge/iap");
  const isShortUrlPage = location.hostname === "accounts.google.com" && location.pathname === "/shorturl";
  const isMobileVerifyPage = location.hostname === "accounts.google.com" &&
    (location.pathname.includes("/devicephoneverification/") || location.pathname.includes("/DevicePhoneVerificationUi/"));
  const SMS_CAPTURE_KEY = "capturedSmsV1";
  const PANEL_POS_KEY = "panelPositionV1";

  if (!isCloudConsole && !isQrPage && !isSelectionPage && !isShortUrlPage && !isMobileVerifyPage) return;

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
  titleText.textContent = "\u26A1 agy-qr-sms-helper v2.9.5";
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

  const smsResult = document.createElement("div");
  smsResult.style.cssText = "display:none;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.3);border-radius:8px;padding:8px;line-height:1.5;";
  const smsPhoneEl = document.createElement("div");
  const smsBodyEl = document.createElement("div");
  smsPhoneEl.style.cssText = "user-select:text;word-break:break-all;font-weight:600;";
  smsBodyEl.style.cssText = "user-select:text;word-break:break-all;font-weight:600;margin-top:4px;";
  const smsCopyRow = document.createElement("div");
  smsCopyRow.style.cssText = "display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;";
  const smsPhoneBtn = document.createElement("button");
  const smsBodyBtn = document.createElement("button");
  const smsAllBtn = document.createElement("button");
  for (const b of [smsPhoneBtn, smsBodyBtn, smsAllBtn]) {
    b.style.cssText = "background:#fff;color:#1557b0;border:none;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:11px;font-weight:600;";
    smsCopyRow.appendChild(b);
  }
  smsPhoneBtn.textContent = "复制接收号码";
  smsBodyBtn.textContent = "复制验证内容";
  smsAllBtn.textContent = "复制两项";
  smsResult.append(smsPhoneEl, smsBodyEl, smsCopyRow);
  panel.appendChild(smsResult);

  document.body.appendChild(panel);

  // ---- 诊断日志（本地，脱敏）----
  const cLogs = [];
  let lastError = "";
  let capturedSms = null;
  let lastHandledSmsUri = "";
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
    smsResult.style.display = "none";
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
      "版本: v2.9.5",
      "时间: " + new Date().toISOString(),
      "页面: " + location.pathname,
      "域名: " + location.hostname,
      "UA: " + navigator.userAgent,
      "最近错误: " + (lastError || "(无)"),
      "SMS 钩子: " + (document.documentElement.getAttribute("data-gqr-sms-hook") || "未检测到"),
      "最近外部协议: " + (document.documentElement.getAttribute("data-gqr-last-external") || "(无)"),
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

  function decodeSmsPart(value, plusAsSpace) {
    let decoded = String(value || "");
    if (plusAsSpace) decoded = decoded.replace(/\+/g, " ");
    try { return decodeURIComponent(decoded); } catch (e) { return decoded; }
  }

  function normalizeSmsRecipient(value) {
    const decoded = decodeSmsPart(value, false)
      .replace(/^tel:/i, "")
      .replace(/[?#].*$/, "")
      .trim();
    const match = decoded.match(/\+?[0-9][0-9,\s().-]{4,}[0-9]/);
    if (!match) return "";
    const firstNumber = match[0].split(",")[0].replace(/[^\d+]/g, "");
    return /^\+?\d{5,15}$/.test(firstNumber) ? firstNumber : "";
  }

  function parseSmsQuery(query) {
    const params = new Map();
    for (const pair of String(query || "").split(/[&;]/)) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
      const rawValue = eq >= 0 ? pair.slice(eq + 1) : "";
      const key = decodeSmsPart(rawKey, true).trim().toLowerCase();
      if (key && /^[a-z0-9_.-]{1,32}$/.test(key) && !params.has(key)) {
        params.set(key, decodeSmsPart(rawValue, true).trim());
      }
    }
    return params;
  }

  function parseSmsUri(uri) {
    let raw = String(uri || "")
      .trim()
      .replace(/&amp;/gi, "&")
      .replace(/\\u0026/gi, "&")
      .replace(/\\u003d/gi, "=")
      .replace(/\\x26/gi, "&")
      .replace(/\\x3d/gi, "=");
    if (/^(?:sms|smsto)(?::|%3a)/i.test(raw) && !/[?&;]/.test(raw) && /%(?:26|3a|3b|3f)/i.test(raw)) {
      raw = decodeSmsPart(raw, false);
    }
    const m = raw.match(/^(?:sms|smsto):(.*)$/i);
    if (!m) return null;

    let rest = m[1].trim();
    const separator = rest.search(/[?&;]/);
    const base = (separator >= 0 ? rest.slice(0, separator) : rest).replace(/^\/+/, "").replace(/^tel:/i, "");
    const query = separator >= 0 ? rest.slice(separator + 1) : "";
    const params = parseSmsQuery(query);

    const bodyKeys = [
      "body", "text", "message", "msg", "content", "sms_body", "smsbody",
      "sms_text", "smstext", "messagebody", "message_body"
    ];
    const recipientKeys = [
      "number", "phone", "phone_number", "phonenumber", "recipient",
      "to", "address", "sms_to", "smsto", "destination", "destinationnumber",
      "smsnumber", "send_to", "sendto", "target", "mobile", "msisdn"
    ];
    let body = "";
    let recipient = "";

    for (const key of bodyKeys) {
      if (!body && params.has(key)) body = params.get(key);
    }
    for (const key of recipientKeys) {
      if (!recipient && params.has(key)) recipient = normalizeSmsRecipient(params.get(key));
    }

    // 兼容 SMSTO:+1513...:G-123456、sms:+1513...?body=... 等基础格式。
    let baseRecipient = base;
    let colonBody = "";
    const colon = base.indexOf(":", base.startsWith("+") ? 1 : 0);
    if (colon > 0) {
      baseRecipient = base.slice(0, colon);
      colonBody = decodeSmsPart(base.slice(colon + 1), true);
    }
    if (!recipient) recipient = normalizeSmsRecipient(baseRecipient);
    if (!body && colonBody) body = colonBody;

    // 少数客户端使用 ?Stuur%20... 这种没有 value 名称的裸正文。
    if (!body && query && !query.includes("=") &&
        !params.has("body") && !params.has("text") && !params.has("message")) {
      body = decodeSmsPart(query, true);
    }

    recipient = normalizeSmsRecipient(recipient);
    body = String(body || "").trim();
    if (!recipient || !body) return null;
    return { recipient, body };
  }

  function describeSmsUriShape(uri) {
    const raw = String(uri || "").trim();
    const scheme = (raw.match(/^([a-z][a-z0-9+.-]*):/i) || [])[1] || "unknown";
    const rest = raw.replace(/^[a-z][a-z0-9+.-]*:/i, "");
    const separator = rest.search(/[?&;]/);
    const query = separator >= 0 ? rest.slice(separator + 1) : "";
    const keys = Array.from(new Set(query.split(/[&;]/).map(pair => {
      const key = decodeSmsPart(pair.split("=")[0], true).trim().toLowerCase();
      return /^[a-z0-9_.-]{1,24}$/.test(key) ? key : "";
    }).filter(Boolean))).slice(0, 8);
    return [
      "scheme=" + scheme.toLowerCase(),
      "len=" + raw.length,
      "hasBase=" + (separator > 0 ? "yes" : "no"),
      "hasQuery=" + (separator >= 0 ? "yes" : "no"),
      "keys=" + (keys.join(",") || "(none)")
    ].join(";");
  }

  function legacyCopyText(value) {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
    (document.body || document.documentElement).appendChild(ta);
    const previousFocus = document.activeElement;
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, value.length);
      return document.execCommand("copy");
    } catch (e) {
      return false;
    } finally {
      ta.remove();
      if (previousFocus && typeof previousFocus.focus === "function") {
        try { previousFocus.focus({ preventScroll: true }); } catch (e) {}
      }
    }
  }

  function showManualCopy(value, label) {
    const old = document.getElementById("gqr-manual-copy");
    if (old) old.remove();
    const ta = document.createElement("textarea");
    ta.id = "gqr-manual-copy";
    ta.value = value;
    ta.style.cssText = "position:fixed;z-index:2147483647;left:8px;bottom:8px;width:min(460px,calc(100vw - 16px));height:180px;font-size:12px;background:#fff;color:#111;border:2px solid #1a73e8;border-radius:8px;padding:10px;";
    (document.body || document.documentElement).appendChild(ta);
    ta.focus();
    ta.select();
    statusEl.textContent = "⚠️ 自动复制失败，已选中「" + label + "」；请按 Ctrl+C / ⌘C 复制，文本框 30 秒后关闭。";
    setTimeout(() => ta.remove(), 30000);
  }

  async function copyText(value, label) {
    // execCommand 必须先在用户点击调用栈内同步执行，成功时不需要等待权限请求。
    let copied = legacyCopyText(value);
    if (!copied && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch (e) {}
    }
    if (copied) {
      statusEl.textContent = "📋 已复制：" + label + "，现在可以粘贴。";
      statusEl.dataset.copyState = "success";
    } else {
      statusEl.dataset.copyState = "manual";
      showManualCopy(value, label);
    }
  }

  function renderCapturedSms(data) {
    capturedSms = data;
    smsPhoneEl.textContent = "接收号码：" + data.recipient;
    smsBodyEl.textContent = "验证内容：" + data.body;
    smsResult.style.display = "block";
    for (const b of [smsPhoneBtn, smsBodyBtn, smsAllBtn]) b.disabled = false;
    smsPhoneBtn.onclick = () => copyText(data.recipient, "接收号码");
    smsBodyBtn.onclick = () => copyText(data.body, "验证内容");
    smsAllBtn.onclick = () => copyText("接收号码：" + data.recipient + "\n验证内容：" + data.body, "号码和验证内容");
  }

  function renderWaitingSms() {
    capturedSms = null;
    smsPhoneEl.textContent = "接收号码：等待 Google 生成…";
    smsBodyEl.textContent = "验证内容：等待 Google 生成…";
    smsResult.style.display = "block";
    for (const b of [smsPhoneBtn, smsBodyBtn, smsAllBtn]) b.disabled = true;
  }

  async function handleCapturedSms(uri) {
    if (!extensionAlive()) return false;
    const raw = String(uri || "").trim();
    if (!raw || raw === lastHandledSmsUri) return false;
    lastHandledSmsUri = raw;
    const parsed = parseSmsUri(raw);
    if (!parsed) {
      clog("ERROR: 已捕获短信 URI，但接收号码或正文格式无法解析 (" + describeSmsUriShape(raw) + ")");
      statusEl.textContent = "⚠️ 已捕获短信参数，但格式无法解析。请复制诊断日志反馈。";
      return false;
    }
    const data = { ...parsed, capturedAt: Date.now() };
    renderCapturedSms(data);
    await chrome.storage.local.set({ [SMS_CAPTURE_KEY]: data }).catch(() => {});
    clog("已捕获短信接收号码与验证内容（请手动发送，插件不会外发）");
    statusEl.textContent = "✅ 已读取短信目标，请复制后用你的手机手动发送；插件不会自动发送。";
    return true;
  }

  window.addEventListener("message", event => {
    if (event.data && event.data.type === "GQR_SMS_CAPTURED") handleCapturedSms(event.data.uri);
  });
  window.addEventListener("gqr-sms-captured", event => {
    try {
      const detail = event && event.detail;
      handleCapturedSms(typeof detail === "string" ? detail : detail && detail.uri);
    } catch (e) {}
  });
  chrome.runtime.onMessage.addListener(message => {
    if (message && message.action === "smsNavigationCaptured") {
      handleCapturedSms(message.uri);
    }
  });

  async function restoreCapturedSms() {
    try {
      const saved = await chrome.storage.local.get(SMS_CAPTURE_KEY);
      const data = saved && saved[SMS_CAPTURE_KEY];
      if (data && data.recipient && data.body && Date.now() - Number(data.capturedAt) < 20 * 60 * 1000) {
        renderCapturedSms(data);
        statusEl.textContent = "✅ 已恢复本次短信目标；请复制后手动发送，插件不会自动发送。";
      }
    } catch (e) {}
  }

  if (isMobileVerifyPage) restoreCapturedSms();

  if (isCloudConsole) {
    let shellClicked = false, verifyClicked = false;
    statusEl.textContent = "\uD83D\uDD04 \u6B63\u5728\u81EA\u52A8\u68C0\u6D4B Cloud Shell Verify \u5F39\u7A97...";
    btn.textContent = "\u624B\u52A8\u89E6\u53D1 Cloud Shell Verify";

    function findVerifyButton() {
      for (const el of document.querySelectorAll("button, a, [role='button']")) {
        const t = (el.textContent || "").trim();
        if (t === "Verify" || t === "\u9A8C\u8BC1" || t === "Verify account" || t === "\u9A8C\u8BC1\u8D26\u53F7") return el;
      }
      return null;
    }

    function findCloudShellButton() {
      return document.querySelector('button[aria-label*="Cloud Shell"], button[mattooltip*="Cloud Shell"], [id*="cloudshell-toggle"], [data-prober*="cloudshell"], button[aria-label*="\u6FC0\u6D3B Cloud Shell"], button[aria-label*="Activate Cloud Shell"]');
    }

    function tryTrigger(forceShell) {
      const vb = findVerifyButton();
      if (vb && !verifyClicked) { verifyClicked = true; statusEl.textContent = "\u2705 \u68C0\u6D4B\u5230 Verify\uFF0C\u81EA\u52A8\u70B9\u51FB..."; vb.click(); return true; }
      const sb = findCloudShellButton();
      if (sb && (!shellClicked || forceShell)) { shellClicked = true; sb.click(); statusEl.textContent = "\u2705 \u5DF2\u70B9 Cloud Shell\uFF0C\u7B49\u5F85 Verify..."; }
      return false;
    }

    btn.onclick = () => { verifyClicked = false; tryTrigger(true); };
    const t = setInterval(() => { if (tryTrigger(false)) clearInterval(t); }, 1000);
    setTimeout(() => { if (!verifyClicked) tryTrigger(true); }, 5000);
  }

  else if (isQrPage) {
    statusEl.textContent = "\uD83D\uDD76 \u70B9\u51FB\u540E\u5C06\u5728\u72EC\u7ACB\u65E0\u75D5\u7A97\u53E3\u6253\u5F00 Google \u5B98\u65B9\u624B\u673A\u9A8C\u8BC1\u9875\u3002";
    btn.textContent = "\uD83D\uDD76 \u65E0\u75D5\u6A21\u62DF\u624B\u673A\u626B\u7801";
    btn.onclick = () => openMobileVerification();
  }

  else if (isShortUrlPage) {
    statusEl.textContent = "\uD83D\uDCF1 \u5DF2\u7528 iPhone \u6307\u7EB9\u6253\u5F00\u626B\u7801\u94FE\u63A5\uFF0C\u6B63\u5728\u70B9\u51FB Continue...";
    btn.textContent = "\u7EE7\u7EED\u624B\u673A\u9A8C\u8BC1";
    btn.onclick = () => clickMobileAction(true);
    clog("已到达 accounts.google.com/shorturl");
    setTimeout(() => clickMobileAction(false), 700);
  }

  else if (isMobileVerifyPage) {
    statusEl.textContent = "\uD83D\uDCF1 \u5DF2\u8FDB\u5165\u624B\u673A\u9A8C\u8BC1\u9875\uFF0C\u6B63\u5728\u8BC6\u522B Google \u7684\u5B98\u65B9\u786E\u8BA4\u6309\u94AE...";
    btn.textContent = "\u7EE7\u7EED\u624B\u673A\u9A8C\u8BC1";
    if (!capturedSms) renderWaitingSms();
    let mobileClicks = 0;
    let smsRequested = false;
    btn.onclick = () => { mobileClicks = 0; clickMobileAction(true); };
    clog("已到达手机验证页: " + location.pathname);
    const mobileTimer = setInterval(async () => {
      if (!smsRequested && !capturedSms) {
        const sendButton = findGoogleSmsButton();
        if (sendButton) {
          smsRequested = true;
          statusEl.textContent = "🔎 已发现「发送短信」，正在拦截 sms: 参数（不会实际发送）...";
          sendButton.click();
          return;
        }
      }
      if (capturedSms) {
        clearInterval(mobileTimer);
        return;
      }
      if (await clickMobileAction(false)) mobileClicks++;
      if (mobileClicks > 8) clearInterval(mobileTimer);
    }, 1200);
  }

  else if (isSelectionPage) {
    let optionSelected = false;
    statusEl.textContent = "\uD83D\uDD04 \u81EA\u52A8\u9009\u62E9\u300C\u77ED\u4FE1 (SMS)\u300D...";
    btn.textContent = "\u81EA\u52A8\u52FE\u9009\u77ED\u4FE1\u5E76\u4E0B\u4E00\u6B65";

    function autoSelectSms() {
      const phoneInput = document.querySelector('input[type="tel"], input[autocomplete="tel"], input[name*="phone" i], input[id*="phone" i]');
      if (phoneInput && phoneInput.offsetParent !== null) {
        statusEl.textContent = "\uD83C\uDF89 \u5DF2\u5F39\u51FA\u77ED\u4FE1\u624B\u673A\u53F7\u8F93\u5165\u6846\uFF01";
        btn.style.display = "none";
        phoneInput.focus();
        return true;
      }
      if (optionSelected) return false;
      const radios = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"], [data-value]'));
      let smsTarget = null;
      for (const r of radios) {
        const ct = (r.closest("label, li, div")?.textContent || r.getAttribute("aria-label") || "").toLowerCase();
        if (ct.includes("text message") || ct.includes("sms") || ct.includes("\u77ED\u4FE1") || ct.includes("\u6587\u5B57\u8A0A\u606F")) { smsTarget = r; break; }
      }
      if (!smsTarget && radios.length > 0) smsTarget = radios[0];
      if (smsTarget) {
        optionSelected = true;
        smsTarget.click();
        const pl = smsTarget.closest("label, [role='radio']");
        if (pl && pl !== smsTarget) pl.click();
        statusEl.textContent = "\u2705 \u5DF2\u52FE\u9009 SMS\uFF0C\u6B63\u5728\u70B9\u4E0B\u4E00\u6B65...";
        setTimeout(() => {
          const nb = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"]')).find(b => {
            const t = (b.textContent || b.value || "").trim().toLowerCase();
            return t === "next" || t === "\u4E0B\u4E00\u6B65" || t === "\u7EE7\u7EED" || t === "continue" || t === "send" || t === "\u53D1\u9001";
          });
          if (nb) nb.click();
        }, 600);
      }
      return false;
    }

    btn.onclick = () => { optionSelected = false; autoSelectSms(); };
    const st = setInterval(() => { if (autoSelectSms()) clearInterval(st); }, 800);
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
    await chrome.storage.local.remove(SMS_CAPTURE_KEY).catch(() => {});
    capturedSms = null;
    lastHandledSmsUri = "";
    smsResult.style.display = "none";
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

  function clickMobileAction(manual) {
    const allowed = new Set([
      "continue", "next", "verify", "confirm", "allow", "ok", "yes", "yes, continue",
      "\u7EE7\u7EED", "\u4E0B\u4E00\u6B65", "\u9A8C\u8BC1", "\u786E\u8BA4", "\u5141\u8BB8", "\u597D\u7684",
      "\u662F\uFF0C\u7EE7\u7EED", "\u662F", "\u7EE7\u7EED\u64CD\u4F5C", "\u9A8C\u8BC1\u5E76\u7EE7\u7EED"
    ]);
    const candidates = Array.from(document.querySelectorAll("button, a, [role='button'], input[type='submit']"))
      .filter(el => !el.closest("#gqr-panel"));
    for (const el of candidates) {
      if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
      const label = (el.innerText || el.textContent || el.value || el.getAttribute("aria-label") || "")
        .replace(/\s+/g, " ").trim().toLowerCase();
      if (!allowed.has(label)) continue;
      el.click();
      clog("手机验证页已点击: " + label);
      statusEl.textContent = "\u2705 \u5DF2\u70B9\u51FB\u300C" + label + "\u300D\uFF0C\u7B49\u5F85 Google \u4E0B\u4E00\u6B65...";
      return true;
    }
    if (manual) statusEl.textContent = "未找到可安全点击的 Continue / Verify / 验证按钮，请查看当前页面提示。";
    return false;
  }

})();
