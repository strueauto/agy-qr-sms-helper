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
  enumerable: true,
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

class HTMLIFrameElement extends HTMLElement {}

Object.defineProperty(HTMLIFrameElement.prototype, "src", {
  configurable: true,
  get() {
    return this._src;
  },
  set(value) {
    this._src = value;
  }
});

class XMLHttpRequest {
  addEventListener() {}

  send() {}
}

test("拦截 Google 通过隐藏或脱离 DOM 的链接触发的 sms 协议", () => {
  const captured = [];
  const posted = [];
  const documentAttributes = new Map();
  const windowObject = {
    fetch: async () => ({
      clone() {
        return { async text() { return ""; } };
      }
    }),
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
    HTMLIFrameElement,
    HTMLElement,
    Location,
    TextDecoder,
    XMLHttpRequest,
    document: {
      addEventListener() {},
      documentElement: {
        setAttribute(name, value) {
          documentAttributes.set(name, value);
        },
        removeAttribute(name) {
          documentAttributes.delete(name);
        },
        getAttribute(name) {
          return documentAttributes.get(name) || null;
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

  const anchor = new HTMLAnchorElement();
  anchor.tagName = "A";
  Object.defineProperty(anchor, "href", {
    configurable: true,
    writable: true,
    value: "sms:+15551234567?body=Stuur%20(TEST-CODE)"
  });
  anchor.getAttribute = name => name.toLowerCase() === "href" ? anchor.href : null;
  anchor.click();

  assert.equal(anchor.nativeClicked, undefined);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].type, "gqr-sms-captured");
  assert.equal(captured[0].detail, anchor.href);
  assert.equal(documentAttributes.get("data-gqr-sms-hook"), "2.9.5");
  assert.equal(documentAttributes.get("data-gqr-last-external"), "click:sms");
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, "GQR_SMS_CAPTURED");
  assert.equal(posted[0].uri, anchor.href);

  const iframe = new HTMLIFrameElement();
  iframe.src = "sms:+15557654321?body=iframe%20(TEST-IFRAME)";
  assert.equal(iframe._src, undefined);
  assert.equal(captured.length, 2);
  assert.equal(captured[1].detail, "sms:+15557654321?body=iframe%20(TEST-IFRAME)");
  assert.equal(posted.length, 2);
});
