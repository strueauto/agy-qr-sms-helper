/**
 * agy-qr-sms-helper - Main-world Navigator and SMS Capture v2.9.10
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 *
 * v2.9.8:
 * 1. iPhone/iPad fingerprint and English locale on Google verification pages.
 * 2. Read-only fetch/XHR response scanning.
 * 3. Rewrite Google verification targets to hl=en at the navigation boundary.
 * 4. Minimal sms: guard for Location, window.open and anchor clicks.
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
  if (window.__GQR_UA_SPOOF_V2910__) return;
  window.__GQR_UA_SPOOF_V2910__ = true;
  try {
    document.documentElement.setAttribute("data-gqr-sms-hook", "2.9.10");
    document.documentElement.lang = "en";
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
  Object.defineProperty(navigator, "language", { get: () => "en-US", configurable: true });
  Object.defineProperty(navigator, "languages", { get: () => ["en-US", "en"], configurable: true });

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

  const forceEnglishUrl = value => {
    const raw = String(value || "").trim();
    if (!raw) return value;
    try {
      const url = new URL(raw, location.href || "https://accounts.google.com/");
      if (/(^|\.)google\.com$/i.test(url.hostname) && url.searchParams.has("hl") &&
          url.searchParams.get("hl").toLowerCase() !== "en") {
        url.searchParams.set("hl", "en");
        return url.toString();
      }
    } catch (e) {}
    return value;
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

  try {
    const desc = Object.getOwnPropertyDescriptor(Location.prototype, "href");
    if (desc && desc.get && desc.set) {
      Object.defineProperty(Location.prototype, "href", {
        configurable: desc.configurable,
        enumerable: desc.enumerable,
        get: desc.get,
        set(value) {
          if (emit(value)) return;
          return desc.set.call(this, forceEnglishUrl(value));
        }
      });
    }
  } catch (e) {}

  for (const method of ["assign", "replace"]) {
    try {
      const original = Location.prototype[method];
      Object.defineProperty(Location.prototype, method, {
        configurable: true,
        writable: true,
        value(value) {
          if (emit(value)) return;
          return original.call(this, forceEnglishUrl(value));
        }
      });
    } catch (e) {}
  }

  try {
    const originalOpen = window.open;
    window.open = function(url, ...args) {
      if (emit(url)) return null;
      return originalOpen.call(this, forceEnglishUrl(url), ...args);
    };
  } catch (e) {}

  try {
    const originalClick = HTMLElement.prototype.click;
    Object.defineProperty(HTMLElement.prototype, "click", {
      configurable: true,
      writable: true,
      value: function(...args) {
        if (String(this && this.tagName || "").toUpperCase() === "A") {
          const target = this.href || (this.getAttribute && this.getAttribute("href")) || "";
          if (emit(target)) return;
          const englishTarget = forceEnglishUrl(target);
          if (englishTarget !== target) {
            try { this.href = englishTarget; } catch (e) {}
          }
        }
        return originalClick.apply(this, args);
      }
    });
  } catch (e) {}

  document.addEventListener("click", event => {
    const target = event.target && event.target.nodeType === 1 ? event.target : null;
    const anchor = target && target.closest ? target.closest("a[href]") : null;
    if (anchor && emit(anchor.href)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (anchor) {
      const englishTarget = forceEnglishUrl(anchor.href);
      if (englishTarget !== anchor.href) {
        try { anchor.href = englishTarget; } catch (e) {}
      }
    }
  }, true);
})();
