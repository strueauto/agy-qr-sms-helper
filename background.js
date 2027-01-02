/**
 * agy-qr-sms-helper - Background Service Worker v2.9.5
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 *
 * v2.9.0 removes the obsolete downgrade RPC flow.
 * Active flow: simulate an iPhone QR scan, enter Google's official mobile
 * verification page, then intercept the sms: URI in the page/Main world.
 * v2.9.4 re-injects the current scripts into tabs left open after an extension
 * reload, replacing their invalidated content-script context.
 */
const IPAD_MINI_UA = "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const CONSOLE_AUTO_URL = "https://console.cloud.google.com/?cloudshell=true&auto_qr_sms=1";
const CONTENT_URL_PATTERNS = [
  "https://accounts.google.com/*",
  "https://console.cloud.google.com/*"
];

// Local, in-memory diagnostic buffer. Nothing is uploaded.
const DIAG = [];
const lastSmsByTab = new Map();
function dlog(s) {
  const line = "[" + new Date().toISOString().slice(11, 19) + "][bg] " + s;
  DIAG.push(line);
  while (DIAG.length > 60) DIAG.shift();
}

const IPAD_HEADERS = [
  { header: "User-Agent", operation: "set", value: IPAD_MINI_UA },
  { header: "Sec-CH-UA", operation: "remove" },
  { header: "Sec-CH-UA-Mobile", operation: "remove" },
  { header: "Sec-CH-UA-Platform", operation: "remove" },
  { header: "Sec-CH-UA-Platform-Version", operation: "remove" },
  { header: "Sec-CH-UA-Model", operation: "remove" },
  { header: "Sec-CH-UA-Full-Version", operation: "remove" },
  { header: "Sec-CH-UA-Full-Version-List", operation: "remove" },
  { header: "Sec-CH-UA-Arch", operation: "remove" },
  { header: "Sec-CH-UA-Bitness", operation: "remove" },
  { header: "Sec-CH-UA-WoW64", operation: "remove" },
  { header: "Sec-CH-UA-Form-Factors", operation: "remove" }
];

const IPHONE_HEADERS = [
  { header: "User-Agent", operation: "set", value: IPHONE_UA },
  { header: "Sec-CH-UA", operation: "remove" },
  { header: "Sec-CH-UA-Mobile", operation: "remove" },
  { header: "Sec-CH-UA-Platform", operation: "remove" },
  { header: "Sec-CH-UA-Platform-Version", operation: "remove" },
  { header: "Sec-CH-UA-Model", operation: "remove" },
  { header: "Sec-CH-UA-Full-Version", operation: "remove" },
  { header: "Sec-CH-UA-Full-Version-List", operation: "remove" },
  { header: "Sec-CH-UA-Arch", operation: "remove" },
  { header: "Sec-CH-UA-Bitness", operation: "remove" },
  { header: "Sec-CH-UA-WoW64", operation: "remove" },
  { header: "Sec-CH-UA-Form-Factors", operation: "remove" }
];

const RES_TYPES = ["main_frame", "sub_frame", "xmlhttprequest", "other"];

function setupRules() {
  chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2, 3, 4, 5, 6, 7],
    addRules: [
      { id: 1, priority: 1, action: { type: "modifyHeaders", requestHeaders: IPAD_HEADERS }, condition: { urlFilter: "||accounts.google.com/challenge/*", resourceTypes: RES_TYPES } },
      { id: 3, priority: 1, action: { type: "modifyHeaders", requestHeaders: IPAD_HEADERS }, condition: { urlFilter: "||accounts.google.com/uplevelingstep/*", resourceTypes: RES_TYPES } },
      { id: 4, priority: 1, action: { type: "modifyHeaders", requestHeaders: IPAD_HEADERS }, condition: { urlFilter: "||accounts.google.com/_/IdvUplevelingUi/*", resourceTypes: RES_TYPES } },
      { id: 2, priority: 10, action: { type: "modifyHeaders", requestHeaders: IPHONE_HEADERS }, condition: { urlFilter: "||accounts.google.com/devicephoneverification/*", resourceTypes: RES_TYPES } },
      { id: 5, priority: 10, action: { type: "modifyHeaders", requestHeaders: IPHONE_HEADERS }, condition: { urlFilter: "||accounts.google.com/_/DevicePhoneVerificationUi/*", resourceTypes: RES_TYPES } },
      { id: 6, priority: 10, action: { type: "modifyHeaders", requestHeaders: IPHONE_HEADERS }, condition: { urlFilter: "||g.co/verify/*", resourceTypes: RES_TYPES } },
      { id: 7, priority: 10, action: { type: "modifyHeaders", requestHeaders: IPHONE_HEADERS }, condition: { urlFilter: "||accounts.google.com/shorturl*", resourceTypes: RES_TYPES } }
    ]
  });
}

async function reinjectOpenTabs() {
  if (!chrome.scripting || typeof chrome.scripting.executeScript !== "function") return;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: CONTENT_URL_PATTERNS });
  } catch (e) {
    return;
  }
  let updated = 0;
  for (const tab of tabs) {
    if (!tab || !tab.id || tab.discarded) continue;
    if (!/^https:\/\/(?:accounts\.google\.com|console\.cloud\.google\.com)\//.test(String(tab.url || ""))) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["ua_spoof.js"],
        world: "MAIN"
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      });
      updated++;
    } catch (e) {}
  }
  if (updated > 0) dlog("已刷新 " + updated + " 个仍打开的验证页面");
}

chrome.runtime.onInstalled.addListener(() => {
  setupRules();
  reinjectOpenTabs();
});
chrome.runtime.onStartup.addListener(() => {
  setupRules();
  reinjectOpenTabs();
});
setupRules();

// 兜底：若 Chrome 在页面脚本之外把标签的待跳转 URL 暴露为 sms:，后台也转给面板。
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const candidates = [
    changeInfo && changeInfo.url,
    changeInfo && changeInfo.pendingUrl,
    tab && tab.pendingUrl,
    tab && tab.url
  ];
  const uri = candidates.find(value => /^(?:sms|smsto):/i.test(String(value || "")));
  if (!uri || lastSmsByTab.get(tabId) === uri) return;
  lastSmsByTab.set(tabId, uri);
  chrome.tabs.sendMessage(tabId, { action: "smsNavigationCaptured", uri }).catch(() => {});
});

function isAllowedInIncognito() {
  return new Promise(resolve => {
    try {
      if (!chrome.extension || typeof chrome.extension.isAllowedIncognitoAccess !== "function") {
        resolve(false);
        return;
      }
      const maybePromise = chrome.extension.isAllowedIncognitoAccess(allowed => resolve(Boolean(allowed)));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(allowed => resolve(Boolean(allowed))).catch(() => resolve(false));
      }
    } catch (e) {
      resolve(false);
    }
  });
}

chrome.action.onClicked.addListener(async tab => {
  await chrome.storage.local.set({ autoRunEnabled: true, autoRunStartedAt: Date.now() });
  if (tab && tab.id && tab.url && !tab.url.startsWith("chrome://") && !tab.url.startsWith("edge://")) {
    await chrome.tabs.update(tab.id, { url: CONSOLE_AUTO_URL });
  } else {
    await chrome.tabs.create({ url: CONSOLE_AUTO_URL });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "openMobileVerify") {
    const url = String(msg.url || "");
    if (!/^https:\/\/g\.co\/verify\/[A-Za-z0-9_-]+$/.test(url)) {
      sendResponse({ ok: false, error: "无效的手机验证短链" });
      return true;
    }
    isAllowedInIncognito().then(allowed => {
      if (!allowed) {
        sendResponse({
          ok: false,
          code: "INCOGNITO_NOT_ALLOWED",
          error: "请先在 chrome://extensions/ → 本扩展“详情”→ 开启“在无痕模式下启用”，然后重新加载扩展"
        });
        return;
      }
      dlog("在无痕窗口打开手机验证短链");
      chrome.windows.create({
        url,
        incognito: true,
        focused: true,
        type: "normal"
      }).then(win => {
        sendResponse({ ok: true, windowId: win.id, tabId: win.tabs && win.tabs[0] ? win.tabs[0].id : null });
      }).catch(err => {
        sendResponse({
          ok: false,
          code: "INCOGNITO_WINDOW_FAILED",
          error: "无法创建无痕窗口: " + String(err && err.message ? err.message : err)
        });
      });
    });
    return true;
  }

  if (msg.action === "getLogs") {
    sendResponse({ logs: DIAG.join("\n") });
    return true;
  }

  if (msg.action === "clearLogs") {
    DIAG.length = 0;
    sendResponse({ ok: true });
    return true;
  }

  if (msg.action === "startAutoFlow") {
    chrome.storage.local.set({ autoRunEnabled: true, autoRunStartedAt: Date.now() }).then(() => {
      if (sender.tab && sender.tab.id) chrome.tabs.update(sender.tab.id, { url: CONSOLE_AUTO_URL });
      else chrome.tabs.create({ url: CONSOLE_AUTO_URL });
      sendResponse({ ok: true });
    });
    return true;
  }
});
