/**
 * agy-qr-sms-helper - Main-world Navigator and SMS Capture v2.9.5
 * Based on: https://github.com/havenicec/google-qr-sms-helper (MIT, havenicec)
 * v2.4: Only spoof on verification paths, skip sign-in pages to avoid "browser unsafe"
 * v2.7: Use iPhone fingerprint for the mobile QR-scan handoff, iPad for upleveling.
 * v2.8: Intercept the Google-generated sms: URI before macOS opens Messages.
 * v2.9.1: Also scan fetch/XHR responses before Google hands the URI to macOS.
 * v2.9.4: Avoid stacked hooks; intercept hidden/detached link clicks used by Google.
 */
(() => {
  if (window.__GQR_UA_SPOOF_V295_FINAL__) return;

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
  window.__GQR_UA_SPOOF_V295_FINAL__ = true;
  try {
    document.documentElement.setAttribute("data-gqr-sms-hook", "2.9.5");
    document.documentElement.removeAttribute("data-gqr-last-external");
  } catch (e) {}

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
    const recordExternal = (source, value) => {
      try {
        const scheme = (String(value || "").trim().match(/^([a-z][a-z0-9+.-]*):/i) || [])[1];
        const force = source !== "emit";
        if (scheme && !/^(?:https?|about|javascript|data|blob)$/i.test(scheme) &&
            (force || !document.documentElement.getAttribute("data-gqr-last-external"))) {
          document.documentElement.setAttribute("data-gqr-last-external", source + ":" + scheme.toLowerCase());
        }
      } catch (e) {}
    };
    const emit = value => {
      const uri = String(value || "").trim();
      if (!isSmsUri(uri)) return false;
      recordExternal("emit", uri);
      if (uri !== lastCaptured) {
        lastCaptured = uri;
        window.dispatchEvent(new CustomEvent("gqr-sms-captured", { detail: uri }));
        window.postMessage({ type: "GQR_SMS_CAPTURED", uri }, "*");
      }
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

    // 新流程中 Google 先通过 RPC 返回短信参数，再由页面脚本交给系统。
    // 在网络层保存一份响应副本并扫描 sms:，不阻塞页面自身逻辑。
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
            recordExternal("location.href", value);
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
            recordExternal("location." + method, value);
            if (emit(value)) return;
            return original.call(this, value);
          }
        });
      } catch (e) {}
    }

    try {
      const originalOpen = window.open;
      window.open = function(url, ...args) {
        recordExternal("window.open", url);
        if (emit(url)) return null;
        return originalOpen.call(this, url, ...args);
      };
    } catch (e) {}

    // Google 可能创建一个不在 DOM 中的 <a href="sms:..."> 后直接调用 click()。
    // 这种点击不会冒泡到 document，因此必须在原生 click 入口拦截。
    try {
      const originalClick = HTMLElement.prototype.click;
      if (typeof originalClick === "function") {
        Object.defineProperty(HTMLElement.prototype, "click", {
          configurable: true,
          writable: true,
          value: function(...args) {
            const tagName = String(this && this.tagName || "").toUpperCase();
            let target = "";
            if (tagName === "A") {
              target = this.href || (this.getAttribute && this.getAttribute("href")) || "";
            } else if (tagName === "FORM") {
              target = this.action || (this.getAttribute && this.getAttribute("action")) || "";
            }
            recordExternal("click", target);
            if (emit(target)) return;
            return originalClick.apply(this, args);
          }
        });
      }
    } catch (e) {}

    const hookUrlProperty = (constructorName, property, source) => {
      try {
        const Constructor = globalThis[constructorName];
        if (typeof Constructor !== "function" || !Constructor.prototype) return;
        const desc = Object.getOwnPropertyDescriptor(Constructor.prototype, property);
        if (!desc || typeof desc.set !== "function") return;
        Object.defineProperty(Constructor.prototype, property, {
          configurable: desc.configurable,
          enumerable: desc.enumerable,
          get: desc.get,
          set(value) {
            recordExternal(source, value);
            if (emit(value)) return;
            return desc.set.call(this, value);
          }
        });
      } catch (e) {}
    };

    // 覆盖 Google 可能使用的隐藏 iframe、链接和表单目标赋值。
    hookUrlProperty("HTMLAnchorElement", "href", "anchor.href");
    hookUrlProperty("HTMLAreaElement", "href", "area.href");
    hookUrlProperty("HTMLIFrameElement", "src", "iframe.src");
    hookUrlProperty("HTMLFormElement", "action", "form.action");

    const hookedWindows = new WeakSet();
    const hookLocationOnWindow = childWindow => {
      try {
        if (!childWindow || typeof childWindow !== "object" || hookedWindows.has(childWindow)) return;
        const childLocation = childWindow.location;
        const childLocationProto = Object.getPrototypeOf(childLocation);
        const hrefDesc = Object.getOwnPropertyDescriptor(childLocationProto, "href");
        if (hrefDesc && hrefDesc.get && hrefDesc.set) {
          Object.defineProperty(childLocationProto, "href", {
            configurable: hrefDesc.configurable,
            enumerable: hrefDesc.enumerable,
            get: hrefDesc.get,
            set(value) {
              recordExternal("iframe.location.href", value);
              if (emit(value)) return;
              return hrefDesc.set.call(this, value);
            }
          });
        }
        for (const method of ["assign", "replace"]) {
          const original = childLocationProto[method];
          if (typeof original !== "function") continue;
          Object.defineProperty(childLocationProto, method, {
            configurable: true,
            writable: true,
            value(value) {
              recordExternal("iframe.location." + method, value);
              if (emit(value)) return;
              return original.call(this, value);
            }
          });
        }
        hookedWindows.add(childWindow);
      } catch (e) {}
    };

    try {
      const contentWindowDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
      if (contentWindowDesc && typeof contentWindowDesc.get === "function") {
        Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
          configurable: contentWindowDesc.configurable,
          enumerable: contentWindowDesc.enumerable,
          get() {
            const childWindow = contentWindowDesc.get.call(this);
            hookLocationOnWindow(childWindow);
            return childWindow;
          }
        });
      }
    } catch (e) {}

    try {
      const originalSetAttribute = Element.prototype.setAttribute;
      if (typeof originalSetAttribute === "function") {
        Object.defineProperty(Element.prototype, "setAttribute", {
          configurable: true,
          writable: true,
          value: function(name, value) {
            const key = String(name || "").toLowerCase();
            if (key === "href" || key === "src" || key === "action" || key === "formaction") {
              recordExternal("setAttribute." + key, value);
              if (emit(value)) return;
            }
            return originalSetAttribute.call(this, name, value);
          }
        });
      }
    } catch (e) {}

    try {
      const originalDispatchEvent = EventTarget.prototype.dispatchEvent;
      if (typeof originalDispatchEvent === "function") {
        Object.defineProperty(EventTarget.prototype, "dispatchEvent", {
          configurable: true,
          writable: true,
          value: function(event) {
            if (event && event.type === "click") {
              const target = this.href || this.action || "";
              recordExternal("dispatchEvent.click", target);
              if (emit(target)) return false;
            }
            return originalDispatchEvent.call(this, event);
          }
        });
      }
    } catch (e) {}

    for (const method of ["submit", "requestSubmit"]) {
      try {
        const original = HTMLFormElement.prototype[method];
        if (typeof original !== "function") continue;
        Object.defineProperty(HTMLFormElement.prototype, method, {
          configurable: true,
          writable: true,
          value: function(...args) {
            const target = this.action || (this.getAttribute && this.getAttribute("action")) || "";
            recordExternal("form." + method, target);
            if (emit(target)) return;
            return original.apply(this, args);
          }
        });
      } catch (e) {}
    }

    document.addEventListener("click", event => {
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      const anchor = target && target.closest ? target.closest("a[href]") : null;
      if (anchor) recordExternal("delegate", anchor.href);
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
