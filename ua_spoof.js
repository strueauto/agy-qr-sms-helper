/**
 * agy-qr-sms-helper - Main-world Navigator Spoof v2.10.0
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 *
 * v2.10.0:
 * 1. iPhone/iPad Navigator fingerprint only; language is left untouched.
 * 2. No fetch/XHR scanning and no sms: navigation interception.
 * 3. Google's own sms: navigation is handed directly to the system SMS app.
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
  if (window.__GQR_UA_SPOOF_V2100__) return;
  if (window.__GQR_UA_SPOOF_V2912__) {
    try {
      document.documentElement.setAttribute("data-gqr-spoof-version", "legacy-v2.9.12");
    } catch (e) {}
    return;
  }
  window.__GQR_UA_SPOOF_V2100__ = true;
  try {
    document.documentElement.setAttribute("data-gqr-spoof-version", "2.10.0");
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
})();
