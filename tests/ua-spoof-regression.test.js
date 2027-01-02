const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const spoofSource = fs.readFileSync(path.join(root, "ua_spoof.js"), "utf8");

class Location {}

Object.defineProperty(Location.prototype, "href", {
  configurable: true,
  get() {
    return this._href || "";
  },
  set(value) {
    this._href = value;
  }
});

Location.prototype.assign = function assign(value) {
  this._href = value;
};

Location.prototype.replace = function replace(value) {
  this._href = value;
};

class HTMLElement {
  click() {
    this.nativeClicked = true;
  }
}

class HTMLAnchorElement extends HTMLElement {}

class XMLHttpRequest {
  constructor() {
    this.listeners = new Map();
    this.responseType = "";
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  send() {
    this.responseText = ')]}\' [["rpc","sms:+393202041645?body=From%20XHR%20(TEST-XHR)&number=000594001"]]';
    for (const listener of this.listeners.get("load") || []) listener();
  }
}

test("只伪装手机指纹和读取 SMS，不修改语言与 Google URL", async () => {
  const captured = [];
  const posted = [];
  const attributes = new Map();
  const windowObject = {
    async fetch() {
      return {
        clone() {
          return {
            async text() {
              return ')]}\' [["rpc","sms:+393202041645?body=From%20Fetch%20(TEST-FETCH)&number=000594001"]]';
            }
          };
        }
      };
    },
    open() {},
    dispatchEvent(event) {
      captured.push(event);
    },
    postMessage(message) {
      posted.push(message);
    }
  };
  const context = {
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    HTMLAnchorElement,
    HTMLElement,
    Location,
    TextDecoder,
    URL,
    XMLHttpRequest,
    document: {
      addEventListener() {},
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

  await windowObject.fetch("/rpc");
  await new Promise(resolve => setImmediate(resolve));
  const xhr = new XMLHttpRequest();
  xhr.send();

  assert.equal(attributes.get("data-gqr-sms-hook"), "2.9.11");
  assert.equal(context.navigator.language, undefined);
  assert.equal(context.navigator.languages, undefined);
  assert.equal(captured.length, 2);
  assert.equal(captured[0].type, "gqr-sms-captured");
  assert.match(captured[0].detail, /From Fetch/);
  assert.match(captured[1].detail, /From XHR/);
  assert.equal(posted.length, 2);
  assert.equal(posted[0].type, "GQR_SMS_CAPTURED");

  const anchor = new HTMLAnchorElement();
  anchor.tagName = "A";
  Object.defineProperty(anchor, "href", {
    configurable: true,
    value: "sms:+393202041645?body=From%20Anchor%20(TEST-ANCHOR)&number=000594001"
  });
  anchor.click();
  assert.equal(anchor.nativeClicked, undefined);
  assert.equal(captured.length, 3);
  assert.match(captured[2].detail, /From%20Anchor/);

  const nextLocation = new Location();
  nextLocation.href = "https://accounts.google.com/devicephoneverification/initiate?flow=browser&hl=zh-CN&x=1";
  assert.equal(
    nextLocation.href,
    "https://accounts.google.com/devicephoneverification/initiate?flow=browser&hl=zh-CN&x=1"
  );

  const nextAnchor = new HTMLAnchorElement();
  nextAnchor.tagName = "A";
  nextAnchor.href = "https://accounts.google.com/devicephoneverification/initiate?flow=browser&hl=af&x=1";
  nextAnchor.click();
  assert.equal(
    nextAnchor.href,
    "https://accounts.google.com/devicephoneverification/initiate?flow=browser&hl=af&x=1"
  );
  assert.doesNotMatch(spoofSource, /forceEnglish|searchParams\.set|hl=/);
});
