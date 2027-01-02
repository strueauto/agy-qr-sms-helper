const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const spoofSource = fs.readFileSync(path.join(root, "ua_spoof.js"), "utf8");

class Location {
  constructor() {
    this._href = "";
  }

  get href() {
    return this._href;
  }

  set href(value) {
    this._href = value;
  }
}

class HTMLElement {
  click() {
    this.nativeClicked = true;
  }
}

class HTMLAnchorElement extends HTMLElement {}

class XMLHttpRequest {
  constructor() {
    this.listeners = [];
    this.responseType = "";
    this.responseText = "";
  }

  addEventListener(type, listener) {
    if (type === "load") this.listeners.push(listener);
  }

  send(value) {
    this.sent = value;
    this.responseText = '["sms:+15550001111?body=SHOULD-NOT-BE-READ"]';
    for (const listener of this.listeners) listener();
  }
}

test("只伪装手机指纹，sms: 导航原样交给浏览器和系统短信 App", async () => {
  const attributes = new Map();
  const events = [];
  let fetchCalls = 0;
  let clonedResponses = 0;
  const originalOpen = function open(url) {
    this.openedUrl = url;
    return "native-open-result";
  };
  const originalAnchorClick = HTMLElement.prototype.click;
  const windowObject = {
    async fetch(url) {
      fetchCalls++;
      return {
        url,
        clone() {
          clonedResponses++;
          return {
            async text() {
              return '["sms:+15550001111?body=SHOULD-NOT-BE-READ"]';
            }
          };
        }
      };
    },
    open: originalOpen,
    dispatchEvent(event) {
      events.push(event);
    },
    postMessage(value) {
      events.push(value);
    }
  };
  let clickListeners = 0;
  const context = {
    HTMLAnchorElement,
    HTMLElement,
    Location,
    XMLHttpRequest,
    document: {
      addEventListener(type) {
        if (type === "click") clickListeners++;
      },
      documentElement: {
        setAttribute(name, value) {
          attributes.set(name, value);
        }
      }
    },
    location: {
      pathname: "/devicephoneverification/consent"
    },
    navigator: {},
    window: windowObject
  };
  context.globalThis = context;
  vm.runInNewContext(spoofSource, context, { filename: "ua_spoof.js" });

  assert.equal(attributes.get("data-gqr-spoof-version"), "2.10.0");
  assert.match(context.navigator.userAgent, /iPhone/);
  assert.equal(context.navigator.language, undefined);
  assert.equal(context.navigator.languages, undefined);

  await windowObject.fetch("/rpc");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetchCalls, 1);
  assert.equal(clonedResponses, 0);

  const xhr = new XMLHttpRequest();
  xhr.send("request");
  assert.equal(xhr.sent, "request");
  assert.equal(xhr.listeners.length, 0);

  const smsUri = "sms:+15551234567?body=TEST-CODE&number=000594001";
  const nextLocation = new Location();
  nextLocation.href = smsUri;
  assert.equal(nextLocation.href, smsUri);

  assert.equal(windowObject.open, originalOpen);
  assert.equal(windowObject.open.call(windowObject, smsUri), "native-open-result");
  assert.equal(windowObject.openedUrl, smsUri);

  assert.equal(HTMLElement.prototype.click, originalAnchorClick);
  const anchor = new HTMLAnchorElement();
  anchor.href = smsUri;
  anchor.click();
  assert.equal(anchor.nativeClicked, true);

  assert.equal(clickListeners, 0);
  assert.equal(events.length, 0);
  assert.doesNotMatch(
    spoofSource,
    /window\.fetch\s*=|XMLHttpRequest\.prototype|Location\.prototype|window\.open\s*=|HTMLElement\.prototype|preventDefault|stopImmediatePropagation|GQR_SMS_CAPTURED|gqr-sms-captured/
  );
});

test("检测到旧页面仍运行 v2.9.12 包装器时标记为 legacy，避免误报新版本已生效", () => {
  const attributes = new Map();
  const windowObject = { __GQR_UA_SPOOF_V2912__: true };
  const context = {
    document: {
      documentElement: {
        setAttribute(name, value) {
          attributes.set(name, value);
        }
      }
    },
    location: {
      pathname: "/devicephoneverification/verify"
    },
    navigator: {},
    window: windowObject
  };
  context.globalThis = context;
  vm.runInNewContext(spoofSource, context, { filename: "ua_spoof.js" });

  assert.equal(attributes.get("data-gqr-spoof-version"), "legacy-v2.9.12");
  assert.equal(windowObject.__GQR_UA_SPOOF_V2100__, undefined);
  assert.equal(context.navigator.userAgent, undefined);
});
