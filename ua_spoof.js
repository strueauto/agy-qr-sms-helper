/**
 * Google QR SMS Auto - Main-world Navigator Spoofing v2.8
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 * v2.4: Only spoof on verification paths, skip sign-in pages to avoid "browser unsafe"
 * v2.7: Use iPhone fingerprint for the mobile QR-scan handoff, iPad for upleveling.
 * v2.8: Intercept the Google-generated sms: URI before macOS opens Messages.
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

  const IPAD_MINI_UA = "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
  const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const ua = isMobileScan ? IPHONE_UA : IPAD_MINI_UA;
  const appVersion = ua.replace(/^Mozilla\//, "");
  Object.defineProperty(navigator, 'userAgent', { get: () => ua, configurable: true });
  Object.defineProperty(navigator, 'appVersion', { get: () => appVersion, configurable: true });
  Object.defineProperty(navigator, 'platform', { get: () => isMobileScan ? 'iPhone' : 'iPad', configurable: true });
  Object.defineProperty(navigator, 'vendor', { get: () => 'Apple Computer, Inc.', configurable: true });
  Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
  Object.defineProperty(navigator, 'userAgentData', { get: () => undefined, configurable: true });

  if (isMobileScan) {
    const isSmsUri = value => /^(?:sms|smsto):/i.test(String(value || "").trim());
    let lastCaptured = "";
    const emit = value => {
      const uri = String(value || "").trim();
      if (!isSmsUri(uri)) return false;
      if (uri !== lastCaptured) {
        lastCaptured = uri;
        window.dispatchEvent(new CustomEvent("gqr-sms-captured", { detail: uri }));
        window.postMessage({ type: "GQR_SMS_CAPTURED", uri }, "*");
      }
      return true;
    };

    // Google 通常把生成的 sms: URI 交给 Location API 或临时链接。
    // 在页面脚本运行前截获它，避免 macOS「信息」抢走草稿。
    try {
      const desc = Object.getOwnPropertyDescriptor(Location.prototype, "href");
      if (desc && desc.get && desc.set) {
        Object.defineProperty(Location.prototype, "href", {
          configurable: desc.configurable,
          enumerable: desc.enumerable,
          get: desc.get,
          set(value) {
            if (emit(value)) return;
            return desc.set.call(this, value);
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
            return original.call(this, value);
          }
        });
      } catch (e) {}
    }

    try {
      const originalOpen = window.open;
      window.open = function(url, ...args) {
        if (emit(url)) return null;
        return originalOpen.call(this, url, ...args);
      };
    } catch (e) {}

    document.addEventListener("click", event => {
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      const anchor = target && target.closest ? target.closest("a[href]") : null;
      if (anchor && emit(anchor.href)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const control = target && target.closest ? target.closest("button, [role='button'], a") : target;
      if (!control || !control.attributes) return;
      for (const attr of Array.from(control.attributes)) {
        if (emit(attr.value)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
      }
    }, true);
  }
})();
