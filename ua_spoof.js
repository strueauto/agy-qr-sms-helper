/**
 * agy-qr-sms-helper - Main-world Navigator and SMS Capture v2.9.6
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 *
 * v2.9.6 keeps only the two paths that proved necessary in real runs:
 * 1. iPhone/iPad Navigator fingerprint on Google verification pages.
 * 2. Read-only scanning of fetch/XHR response bodies for Google's sms: URI.
 */
(() => {
  const path = location.pathname;
  const isMobileScan =
    path === "/shorturl" ||
    path.includes("/devicephoneverification/") ||
    path.includes("/DevicePhoneVerificationUi/");
  const needsSpoof = isMobileScan ||
    path.includes("/challenge/") ||
    path.includes("/uplevelingstep/") ||
    path.includes("/IdvUplevelingUi/");

  if (!needsSpoof) return;
  if (window.__GQR_UA_SPOOF_V296__) return;
  window.__GQR_UA_SPOOF_V296__ = true;
  try {
    document.documentElement.setAttribute("data-gqr-sms-hook", "2.9.6");
  } catch (e) {}

  const IPAD_MINI_UA = "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
  const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const ua = isMobileScan ? IPHONE_UA : IPAD_MINI_UA;
  const appVersion = ua.replace(/^Mozilla\//, "");
  Object.defineProperty(navigator, "userAgent", { get: () => ua, configurable: true });
  Object.defineProperty(navigator, "appVersion", { get: () => appVersion, configurable: true });
  Object.defineProperty(navigator, "platform", { get: () => isMobileScan ? "iPhone" : "iPad", configurable: true });
  Object.defineProperty(navigator, "vendor", { get: () => "Apple Computer, Inc.", configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5, configurable: true });
  Object.defineProperty(navigator, "userAgentData", { get: () => undefined, configurable: true });

  if (!isMobileScan) return;

  let lastCaptured = "";
  const emit = value => {
    const uri = String(value || "").trim();
    if (!/^(?:sms|smsto):/i.test(uri) || uri === lastCaptured) return false;
    lastCaptured = uri;
    window.dispatchEvent(new CustomEvent("gqr-sms-captured", { detail: uri }));
    window.postMessage({ type: "GQR_SMS_CAPTURED", uri }, "*");
    return true;
  };

  const scanText = value => {
    if (typeof value !== "string" || value.length < 6) return false;
    const normalized = value
      .replace(/\\u0026/gi, "&")
      .replace(/\\u003d/gi, "=")
      .replace(/\\u003f/gi, "?")
      .replace(/\\x26/gi, "&")
      .replace(/\\x3d/gi, "=")
      .replace(/&amp;/gi, "&")
      .replace(/\\"/g, '"');
    let found = normalized.match(/(?:sms|smsto):[^\s"'<>\\}\]]+/gi) || [];
    if (found.length === 0 && /(?:sms|smsto)%3a/i.test(normalized)) {
      found = normalized
        .replace(/(sms|smsto)%3a/gi, "$1:")
        .match(/(?:sms|smsto):[^\s"'<>\\}\]]+/gi) || [];
    }
    for (let candidate of found) {
      candidate = candidate.replace(/[,;:]+$/, "");
      try { candidate = decodeURIComponent(candidate); } catch (e) {}
      if (emit(candidate)) return true;
    }
    return false;
  };

  try {
    const originalFetch = window.fetch;
    window.fetch = function(...args) {
      const pending = originalFetch.apply(this, args);
      pending.then(response => {
        try {
          response.clone().text().then(scanText).catch(() => {});
        } catch (e) {}
      }).catch(() => {});
      return pending;
    };
  } catch (e) {}

  try {
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(...args) {
      this.addEventListener("load", () => {
        try {
          if (this.responseType === "" || this.responseType === "text") {
            scanText(this.responseText);
          } else if (this.responseType === "arraybuffer" && this.response) {
            scanText(new TextDecoder().decode(this.response));
          } else if (this.responseType === "json" && this.response) {
            scanText(JSON.stringify(this.response));
          } else if (this.responseType === "blob" && this.response) {
            this.response.text().then(scanText).catch(() => {});
          }
        } catch (e) {}
      });
      return originalSend.apply(this, args);
    };
  } catch (e) {}
})();
