/**
 * Google QR SMS Auto - Content Script v2.8.0
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT License, Copyright (c) 2026 havenicec)
 * v2.5.1: 新增「复制诊断日志」按钮，方便用户一键复制脱敏日志反馈给作者。
 * v2.6.0: 旧 RPC 被拒时改走「设备伪装直达」，并防止被弹回二维码后无限重试。
 * v2.7.0: 模拟手机打开 g.co 验证短链，在 iPhone 指纹下自动继续 Google 手机验证。
 * v2.8.0: 截获 Google 生成的 sms: URI，显示并一键复制接收号码与验证内容。
 */
(() => {
  const isCloudConsole = location.hostname === "console.cloud.google.com";
  const isQrPage = location.pathname.includes("/challenge/iap/qrcode");
  const isSelectionPage = location.pathname.includes("/uplevelingstep/selection") || location.pathname.includes("/challenge/iap");
  const isShortUrlPage = location.hostname === "accounts.google.com" && location.pathname === "/shorturl";
  const isMobileVerifyPage = location.hostname === "accounts.google.com" &&
    (location.pathname.includes("/devicephoneverification/") || location.pathname.includes("/DevicePhoneVerificationUi/"));
  const isSmsSelectionPage = location.pathname.includes("/uplevelingstep/selection");
  const DIRECT_PENDING_KEY = "deviceDirectPendingAt";
  const DIRECT_PENDING_TTL = 60 * 1000;
  const SMS_CAPTURE_KEY = "capturedSmsV1";

  if (!isCloudConsole && !isQrPage && !isSelectionPage && !isShortUrlPage && !isMobileVerifyPage) return;

  const panel = document.createElement("div");
  panel.id = "gqr-panel";
  panel.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;background:linear-gradient(135deg,#1a73e8,#1557b0);color:#fff;padding:14px 16px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,0.3);font-family:system-ui,-apple-system,sans-serif;font-size:13px;display:flex;flex-direction:column;gap:8px;min-width:260px;max-width:340px;";

  const title = document.createElement("div");
  title.style.cssText = "font-weight:700;font-size:14px;display:flex;justify-content:space-between;align-items:center;";
  title.textContent = "\u26A1 agy-qr-sms-helper v2.8.0";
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

  const logBtn = document.createElement("button");
  logBtn.style.cssText = "background:rgba(255,255,255,0.15);color:#fff;border:1px solid rgba(255,255,255,0.45);padding:6px 10px;border-radius:6px;font-weight:500;cursor:pointer;font-size:12px;";
  logBtn.textContent = "📋 复制诊断日志（反馈用）";
  panel.appendChild(logBtn);

  const rpcBtn = document.createElement("button");
  rpcBtn.style.cssText = "background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.3);padding:6px 10px;border-radius:6px;font-weight:500;cursor:pointer;font-size:12px;display:none;";
  rpcBtn.textContent = "旧 RPC（仅诊断）";
  panel.appendChild(rpcBtn);

  async function copyDiag() {
    let bgLogs = "";
    try {
      const r = await chrome.runtime.sendMessage({ action: "getLogs" });
      if (r && r.logs) bgLogs = r.logs;
    } catch (e) { bgLogs = "(获取后台日志失败: " + e.message + ")"; }

    const report = [
      "=== agy-qr-sms-helper 诊断日志 ===",
      "版本: v2.7.0",
      "时间: " + new Date().toISOString(),
      "页面: " + location.pathname,
      "域名: " + location.hostname,
      "UA: " + navigator.userAgent,
      "最近错误: " + (lastError || "(无)"),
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

  function parseSmsUri(uri) {
    const raw = String(uri || "").trim();
    const m = raw.match(/^(?:sms|smsto):(.+)$/i);
    if (!m) return null;
    let rest = m[1];
    let body = "";
    const bodyM = rest.match(/[?&](?:body|text)=([^&]*)/i);
    if (bodyM) {
      body = bodyM[1].replace(/\+/g, " ");
      try { body = decodeURIComponent(body); } catch (e) {}
      rest = rest.slice(0, bodyM.index);
    }
    rest = rest.split(/[?&]/)[0].replace(/^\/+/, "");

    // 兼容 SMSTO:+1513...:G-123456 形式。
    let recipient = rest;
    const colon = rest.indexOf(":", rest.startsWith("+") ? 1 : 0);
    if (colon > 0) {
      recipient = rest.slice(0, colon);
      if (!body) {
        body = rest.slice(colon + 1).replace(/\+/g, " ");
        try { body = decodeURIComponent(body); } catch (e) {}
      }
    }
    try { recipient = decodeURIComponent(recipient); } catch (e) {}
    recipient = recipient.trim().replace(/,$/, "");
    body = body.trim();
    if (!recipient || !body || !/^[+]?[0-9][0-9,\s().-]{3,}$/.test(recipient)) return null;
    return { recipient, body };
  }

  async function copyText(value, label) {
    try {
      await navigator.clipboard.writeText(value);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.cssText = "position:fixed;left:-9999px;top:0;";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      ta.remove();
    }
    statusEl.textContent = "📋 已复制：" + label;
  }

  function renderCapturedSms(data) {
    capturedSms = data;
    smsPhoneEl.textContent = "接收号码：" + data.recipient;
    smsBodyEl.textContent = "验证内容：" + data.body;
    smsResult.style.display = "block";
    smsPhoneBtn.onclick = () => copyText(data.recipient, "接收号码");
    smsBodyBtn.onclick = () => copyText(data.body, "验证内容");
    smsAllBtn.onclick = () => copyText("接收号码：" + data.recipient + "\n验证内容：" + data.body, "号码和验证内容");
  }

  async function handleCapturedSms(uri) {
    const raw = String(uri || "").trim();
    if (!raw || raw === lastHandledSmsUri) return false;
    lastHandledSmsUri = raw;
    const parsed = parseSmsUri(raw);
    if (!parsed) return false;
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

  // 进入真正的 SMS 选择页即视为直达成功，清掉防循环标记。
  if (isSmsSelectionPage) {
    chrome.storage.local.remove(DIRECT_PENDING_KEY).catch(() => {});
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
    let isRunning = false;
    statusEl.textContent = "\u274C Google \u5DF2\u62D2\u7EDD\u65E7 RPC\uFF1B\u8BBE\u5907\u4F2A\u88C5\u76F4\u8FBE\u4E5F\u4F1A\u88AB\u670D\u52A1\u7AEF\u5F39\u56DE\u3002\u8BF7\u76F4\u63A5\u7528\u624B\u673A\u626B\u63CF\u5F53\u524D\u4E8C\u7EF4\u7801\u5B8C\u6210 Google \u5B98\u65B9\u9A8C\u8BC1\u3002";
    btn.textContent = "\uD83D\uDCF1 \u6A21\u62DF\u624B\u673A\u626B\u7801\u5E76\u7EE7\u7EED";
    btn.onclick = () => openMobileVerification();
    rpcBtn.style.display = "block";
    rpcBtn.onclick = () => { isRunning = true; runDowngrade(true); };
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

  function extractPageParams() {
    const html = document.documentElement.innerHTML;
    let at = "", dsh = "", tl = "";

    const atM = html.match(/"SNlM0e"\s*:\s*"([^"]+)"/) || html.match(/SNlM0e\\x22:\\x22([^\\]+)/);
    if (atM) at = atM[1];

    const dshM = html.match(/"Qzxixc"\s*:\s*"([^"]+)"/) || html.match(/Qzxixc\\x22:\\x22([^\\]+)/) || html.match(/dsh=([A-Za-z0-9_.-]{10,})/);
    if (dshM) dsh = dshM[1];

    const tlM = html.match(/"tl"\s*:\s*"([^"]{5,})"/) || html.match(/tl\\x22:\\x22([^\\]{5,}?)\\x22/) || html.match(/ADG-[A-Za-z0-9_-]+/);
    if (tlM) tl = tlM[1] || tlM[0];

    if (!tl) { const m = html.match(/tl=([A-Za-z0-9_.-]{5,})/); if (m) tl = m[1]; }

    try {
      const u = new URL(location.href);
      if (!tl) { const t = u.searchParams.get("tl"); if (t) tl = t; }
      if (!dsh) { const d = u.searchParams.get("dsh"); if (d) dsh = d; }
      if (!tl) {
        const cont = u.searchParams.get("continue") || "";
        const cm = cont.match(/[?&]tl=([^&]+)/);
        if (cm) tl = decodeURIComponent(cm[1]);
      }
    } catch (e) {}

    return { at, dsh, tl };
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
    statusEl.textContent = "\uD83D\uDCF1 \u6B63\u5728\u65B0\u6807\u7B7E\u9875\u4EE5 iPhone \u8BBE\u5907\u6253\u5F00\u9A8C\u8BC1\u94FE\u63A5...";
    const res = await chrome.runtime.sendMessage({ action: "openMobileVerify", url });
    if (!res || !res.ok) {
      lastError = "无法打开手机验证页: " + (res && res.error ? res.error : "后台无响应");
      clog("ERROR: " + lastError);
      statusEl.textContent = "\u274C " + lastError;
      btn.disabled = false;
      return;
    }
    clog("已打开手机扫码验证短链");
    statusEl.textContent = "\u2705 \u5DF2\u6253\u5F00\u65B0\u6807\u7B7E\u9875\uFF0C\u6A21\u62DF\u624B\u673A\u626B\u7801\u3002\u8BF7\u5728\u65B0\u6807\u7B7E\u9875\u7EE7\u7EED\u3002";
  }

  function findGoogleSmsButton() {
    const labels = new Set(["发送短信", "send text message", "send sms", "send a text message"]);
    const candidates = Array.from(document.querySelectorAll("button, a, [role='button'], input[type='submit']"));
    return candidates.find(el => {
      if (el.closest("#gqr-panel") || el.disabled || el.getAttribute("aria-disabled") === "true") return false;
      const label = (el.innerText || el.textContent || el.value || el.getAttribute("aria-label") || "")
        .replace(/\s+/g, " ").trim().toLowerCase();
      return labels.has(label);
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

  function buildDirectTarget() {
    const here = new URL(location.href);
    const cont = here.searchParams.get("continue") || "";

    try {
      if (cont) {
        const next = new URL(cont);
        if (next.hostname === "accounts.google.com" && next.pathname.includes("/uplevelingstep/")) {
          next.searchParams.delete("idv_xdevice");
          if (!next.searchParams.has("authuser") || next.searchParams.get("authuser") === "") {
            next.searchParams.set("authuser", "0");
          }
          next.searchParams.set("idv_xdevice", "1");
          return next.toString();
        }
      }
    } catch (e) {}

    const fallback = new URL(location.href.replace("/challenge/iap/qrcode", "/challenge/iap"));
    fallback.searchParams.delete("idv_xdevice");
    if (!fallback.searchParams.has("authuser") || fallback.searchParams.get("authuser") === "") {
      fallback.searchParams.set("authuser", "0");
    }
    fallback.searchParams.set("idv_xdevice", "1");
    return fallback.toString();
  }

  async function navigateDeviceDirect(manual) {
    try {
      const saved = await chrome.storage.local.get(DIRECT_PENDING_KEY);
      const pendingAt = Number(saved && saved[DIRECT_PENDING_KEY]) || 0;
      if (!manual && pendingAt && Date.now() - pendingAt < DIRECT_PENDING_TTL) {
        await chrome.storage.local.remove(DIRECT_PENDING_KEY);
        lastError = "设备伪装直达已被 Google 弹回二维码页";
        clog("ERROR: " + lastError);
        statusEl.textContent = "\u274C " + lastError + "。旧 RPC 也已停用；请改用手机继续当前 Google 验证流程。";
        btn.disabled = false;
        btn.textContent = "\u26A1 \u518D\u8BD5\u4E00\u6B21\u76F4\u8FBE";
        return false;
      }

      const target = buildDirectTarget();
      await chrome.storage.local.set({ [DIRECT_PENDING_KEY]: Date.now() });
      clog("设备伪装直达: 已补 authuser=0 和 idv_xdevice=1");
      statusEl.textContent = "\u2705 \u6B63\u5728\u4F7F\u7528\u8BBE\u5907\u4F2A\u88C5\u76F4\u8FBE\u77ED\u4FE1\u9009\u62E9\u9875...";
      btn.disabled = true;
      location.replace(target);
      return true;
    } catch (e) {
      lastError = "无法构造设备伪装直达地址: " + e.message;
      clog("ERROR: " + lastError);
      statusEl.textContent = "\u274C " + lastError;
      btn.disabled = false;
      return false;
    }
  }

  async function extractQrUrlFromPage() {
    if ("BarcodeDetector" in window) {
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      for (const el of document.querySelectorAll("img, canvas")) {
        try {
          if (el.clientWidth > 80 && el.clientHeight > 80) {
            const c = document.createElement("canvas");
            c.width = el.naturalWidth || el.clientWidth || 300;
            c.height = el.naturalHeight || el.clientHeight || 300;
            const ctx = c.getContext("2d");
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(el, 0, 0, c.width, c.height);
            const codes = await detector.detect(c);
            if (codes && codes.length > 0 && codes[0].rawValue) return codes[0].rawValue;
          }
        } catch (e) {}
      }
    }
    const bodyText = document.body.innerText || "";
    const sm = bodyText.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (sm) return "https://" + sm[0];
    const html = document.documentElement.innerHTML;
    const hm = html.match(/https:\/\/accounts\.google\.com\/devicephoneverification\/begin\?[^"'\s<>]+/);
    if (hm) return hm[0].replace(/\\u003d/g, "=").replace(/\\u0026/g, "&");
    const qrEl = document.querySelector("[data-qr-url], [data-url]");
    if (qrEl) {
      const u = qrEl.getAttribute("data-qr-url") || qrEl.getAttribute("data-url");
      if (u && (u.includes("g.co") || u.includes("devicephoneverification"))) return u;
    }
    throw new Error("\u672A\u80FD\u8BC6\u522B\u4E8C\u7EF4\u7801");
  }

  async function runDowngrade(isManual, preExtractedUrl) {
    try {
      btn.disabled = true;
      btn.textContent = "\u6B63\u5728\u8BC6\u522B\u5E76\u6CE8\u5165...";
      const qrUrl = preExtractedUrl || (await extractQrUrlFromPage());
      clog("已识别二维码: " + (qrUrl.includes("g.co") ? "g.co短链" : "直链"));

      let fullUrl = "";
      const html = document.documentElement.innerHTML;
      const hm = html.match(/https:\/\/accounts\.google\.com\/devicephoneverification\/begin\?[^"'\s<>]+/);
      if (hm) fullUrl = hm[0].replace(/\\u003d/g, "=").replace(/\\u0026/g, "&");

      const pageParams = extractPageParams();
      statusEl.textContent = "\u2705 \u5DF2\u8BC6\u522B\u4E8C\u7EF4\u7801\uFF0C\u6B63\u5728\u540E\u53F0\u6CE8\u5165 [3,null,4]...";

      const res = await chrome.runtime.sendMessage({
        action: "downgradeQr",
        qrUrl,
        fullUrl,
        pageUrl: location.href,
        pageTl: pageParams.tl,
        pageDsh: pageParams.dsh,
        pageAt: pageParams.at
      });

      if (!res || !res.ok) {
        const why = res && res.error ? res.error : "后台请求失败";
        clog("旧 RPC 不可用: " + why);
        lastError = why;
        statusEl.textContent = "\u274C " + why + "\u3002\u8BF7\u7528\u624B\u673A\u626B\u63CF\u5F53\u524D\u4E8C\u7EF4\u7801\u7EE7\u7EED\u5B98\u65B9\u9A8C\u8BC1\u3002";
        btn.disabled = false;
        btn.textContent = "\u5B9E\u9A8C\uFF1A\u8BBE\u5907\u4F2A\u88C5\u76F4\u8FBE\uFF08\u53EF\u80FD\u88AB\u5F39\u56DE\uFF09";
        return;
      }

      const hasMarker = typeof res.ydResp === "string" && res.ydResp.includes("[3,null,4]");
      if (!hasMarker) {
        statusEl.textContent = "\u26A0\uFE0F \u670D\u52A1\u7AEF\u8FD4\u56DE\u672A\u5305\u542B [3,null,4]\uFF0C\u5C1D\u8BD5\u7EE7\u7EED\u8DF3\u8F6C...";
      } else {
        statusEl.textContent = "\u2705 [3,null,4] \u6CE8\u5165\u6210\u529F\uFF01\u6B63\u5728\u8DF3\u8F6C...";
      }

      location.replace(buildDirectTarget());
    } catch (e) {
      lastError = e.message;
      clog("ERROR: " + e.message);
      statusEl.textContent = "\u274C Error: " + e.message;
      btn.disabled = false;
      btn.textContent = "\u91CD\u8BD5\u4E00\u952E\u964D\u7EA7";
    }
  }
})();
