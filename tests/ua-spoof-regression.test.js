const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const spoofSource = fs.readFileSync(path.join(root, "ua_spoof.js"), "utf8");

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

test("只扫描 fetch 与 XHR 响应中的 sms URI，不再接管浏览器协议入口", async () => {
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
    TextDecoder,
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

  assert.equal(attributes.get("data-gqr-sms-hook"), "2.9.6");
  assert.equal(captured.length, 2);
  assert.equal(captured[0].type, "gqr-sms-captured");
  assert.match(captured[0].detail, /From Fetch/);
  assert.match(captured[1].detail, /From XHR/);
  assert.equal(posted.length, 2);
  assert.equal(posted[0].type, "GQR_SMS_CAPTURED");
  assert.equal(windowObject.HTMLElement, undefined);
  assert.equal(windowObject.open, undefined);
});
