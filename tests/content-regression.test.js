const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const contentSource = fs.readFileSync(path.join(root, "content.js"), "utf8");

class FakeElement {
  constructor(tagName, document) {
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = document;
    this.children = [];
    this.parentNode = null;
    this.attributes = [];
    this.listeners = new Map();
    this.style = { cssText: "" };
    this.dataset = {};
    this.textContent = "";
    this.id = "";
    this.disabled = false;
    this.offsetParent = null;
  }

  append(...nodes) {
    for (const node of nodes) this.appendChild(node);
  }

  appendChild(node) {
    if (node.parentNode) node.remove();
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    const index = siblings.indexOf(this);
    if (index >= 0) siblings.splice(index, 1);
    this.parentNode = null;
  }

  setAttribute(name, value) {
    const existing = this.attributes.find(item => item.name === name);
    if (existing) existing.value = String(value);
    else this.attributes.push({ name, value: String(value) });
  }

  getAttribute(name) {
    const item = this.attributes.find(entry => entry.name === name);
    return item ? item.value : null;
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  dispatch(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) listener(event);
  }

  closest() {
    return null;
  }

  querySelectorAll() {
    return [];
  }

  querySelector() {
    return null;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 320, height: 280 };
  }

  focus() {}

  select() {}

  setSelectionRange() {}

  setPointerCapture() {}

  click() {
    this.clicked = true;
  }
}

class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement("html", this);
    this.body = new FakeElement("body", this);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  createElement(tagName) {
    return new FakeElement(tagName, this);
  }

  getElementById(id) {
    const walk = node => {
      if (node.id === id) return node;
      for (const child of node.children) {
        const match = walk(child);
        if (match) return match;
      }
      return null;
    };
    return walk(this.documentElement);
  }

  querySelectorAll() {
    return [];
  }

  querySelector() {
    return null;
  }

  addEventListener() {}

  execCommand() {
    return true;
  }
}

function waitForMicrotasks() {
  return new Promise(resolve => setImmediate(resolve));
}

function loadContentScript({
  pathName = "/shorturl",
  search = "",
  buttonLabels = []
} = {}) {
  const document = new FakeDocument();
  const buttons = buttonLabels.map(label => {
    const button = document.createElement("button");
    button.innerText = label;
    button.textContent = label;
    return button;
  });
  document.querySelectorAll = selector => {
    if (/button/.test(selector)) return buttons;
    return [];
  };
  const windowListeners = new Map();
  const intervals = [];
  const timeouts = [];
  const storage = new Map();
  const runtime = {
    id: "test-extension",
    onMessage: {
      addListener() {}
    },
    async sendMessage(message) {
      if (message.action === "getLogs") return { logs: "" };
      return { ok: true };
    }
  };
  const chrome = {
    runtime,
    storage: {
      local: {
        async get(key) {
          return { [key]: storage.get(key) };
        },
        async set(values) {
          for (const [key, value] of Object.entries(values)) storage.set(key, value);
        },
        async remove(key) {
          storage.delete(key);
        }
      }
    }
  };
  const windowObject = {
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(listener);
    },
    dispatch(type, event) {
      for (const listener of windowListeners.get(type) || []) listener(event);
    }
  };
  const context = {
    chrome,
    console,
    Date,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    document,
    location: {
      hostname: "accounts.google.com",
      pathname: pathName,
      search
    },
    navigator: {
      userAgent: "test-agent",
      clipboard: {
        async writeText() {}
      }
    },
    requestAnimationFrame(callback) {
      callback();
    },
    setInterval(callback, delay) {
      const handle = { callback, delay, cleared: false };
      intervals.push(handle);
      return handle;
    },
    clearInterval(handle) {
      if (handle) handle.cleared = true;
    },
    setTimeout(callback, delay) {
      const handle = { callback, delay, cleared: false };
      timeouts.push(handle);
      return handle;
    },
    clearTimeout(handle) {
      if (handle) handle.cleared = true;
    },
    window: windowObject
  };
  context.globalThis = context;
  vm.runInNewContext(contentSource, context, { filename: "content.js" });
  return { document, windowObject, runtime, intervals, timeouts, chrome, buttons };
}

function descendants(node) {
  const result = [];
  for (const child of node.children) {
    result.push(child, ...descendants(child));
  }
  return result;
}

test("旧面板在扩展上下文失效后明确提示刷新，而不是静默无响应", async () => {
  const loaded = loadContentScript();
  const panel = loaded.document.getElementById("gqr-panel");
  assert.ok(panel, "content script should render its panel");

  loaded.runtime.id = undefined;
  for (const interval of loaded.intervals) {
    if (!interval.cleared) interval.callback();
  }
  await waitForMicrotasks();

  const statusText = descendants(panel).map(node => node.textContent).join("\n");
  assert.match(statusText, /扩展已更新|上下文已失效/);
  assert.match(statusText, /重新打开验证入口|关闭本页/);
});

test("收到完整 sms URI 后直接显示接收号码与验证内容", async () => {
  const loaded = loadContentScript({
    pathName: "/devicephoneverification/verify"
  });
  const panel = loaded.document.getElementById("gqr-panel");
  assert.ok(panel);

  loaded.windowObject.dispatch("message", {
    data: {
      type: "GQR_SMS_CAPTURED",
      uri: "sms:+15551234567?body=Stuur%20hierdie%20boodskap.%20(TEST-CODE)"
    }
  });
  await waitForMicrotasks();

  const nodes = descendants(panel);
  assert.ok(nodes.some(node => node.textContent === "接收号码：+15551234567"));
  assert.ok(nodes.some(node => node.textContent === "验证内容：Stuur hierdie boodskap. (TEST-CODE)"));
});

test("sms URI 先给正文、后用 number 参数给号码时也能解析", async () => {
  const loaded = loadContentScript({
    pathName: "/devicephoneverification/verify"
  });
  const panel = loaded.document.getElementById("gqr-panel");
  assert.ok(panel);

  loaded.windowObject.dispatch("message", {
    data: {
      type: "GQR_SMS_CAPTURED",
      uri: "sms:?body=Stuur%20hierdie%20boodskap.%20(TEST-CODE)&number=%2B15551234567"
    }
  });
  await waitForMicrotasks();

  const nodes = descendants(panel);
  assert.ok(nodes.some(node => node.textContent === "接收号码：+15551234567"));
  assert.ok(nodes.some(node => node.textContent === "验证内容：Stuur hierdie boodskap. (TEST-CODE)"));
});

test("sms 主体里的国际号码优先于 query 中的内部 number 标识", async () => {
  const loaded = loadContentScript({
    pathName: "/devicephoneverification/verify"
  });
  const panel = loaded.document.getElementById("gqr-panel");
  assert.ok(panel);

  loaded.windowObject.dispatch("message", {
    data: {
      type: "GQR_SMS_CAPTURED",
      uri: "sms:+393202041645?body=Stuur%20hierdie%20boodskap.%20(TEST-CODE)&number=000594001"
    }
  });
  await waitForMicrotasks();

  const nodes = descendants(panel);
  assert.ok(nodes.some(node => node.textContent === "接收号码：+393202041645"));
  assert.ok(nodes.some(node => node.textContent === "验证内容：Stuur hierdie boodskap. (TEST-CODE)"));
});

test("兼容常见参数别名、SMSTO、分号分隔和整体 URL 编码", async () => {
  const cases = [
    {
      uri: "sms:+1 (555) 123-4567&text=Hello+world",
      recipient: "+15551234567",
      body: "Hello world"
    },
    {
      uri: "sms://?message=Meet%20now&recipient=%2B15557654321",
      recipient: "+15557654321",
      body: "Meet now"
    },
    {
      uri: "SMSTO:+15550001111:Code%20ABC",
      recipient: "+15550001111",
      body: "Code ABC"
    },
    {
      uri: "sms:+15551234567;body=Semi%3Bcolon",
      recipient: "+15551234567",
      body: "Semi;colon"
    },
    {
      uri: "sms%3A%2B15551234567%3Fbody%3DEncoded%2520Body",
      recipient: "+15551234567",
      body: "Encoded Body"
    }
  ];

  for (const item of cases) {
    const loaded = loadContentScript({
      pathName: "/devicephoneverification/verify"
    });
    const panel = loaded.document.getElementById("gqr-panel");
    loaded.windowObject.dispatch("message", {
      data: {
        type: "GQR_SMS_CAPTURED",
        uri: item.uri
      }
    });
    await waitForMicrotasks();
    const nodes = descendants(panel);
    assert.ok(
      nodes.some(node => node.textContent === "接收号码：" + item.recipient),
      "recipient parse failed for " + item.uri
    );
    assert.ok(
      nodes.some(node => node.textContent === "验证内容：" + item.body),
      "body parse failed for " + item.uri
    );
  }
});

test("检测到 Stuur SMS 时只提示用户点击，插件不会程序化点击", async () => {
  const loaded = loadContentScript({
    pathName: "/devicephoneverification/consent",
    buttonLabels: ["Stuur SMS"]
  });
  const panel = loaded.document.getElementById("gqr-panel");
  const mobileTimer = loaded.intervals.find(interval => interval.delay === 1200);
  assert.ok(mobileTimer, "mobile verification page should start its polling loop");

  await mobileTimer.callback();
  await waitForMicrotasks();

  assert.equal(loaded.buttons[0].clicked, undefined);
  const statusText = descendants(panel).map(node => node.textContent).join("\n");
  assert.match(statusText, /请手动点击.*Stuur SMS/);
});

test("运行时代码不包含任何程序化 click() 调用", () => {
  assert.doesNotMatch(contentSource, /\b[a-zA-Z_$][\w$]*\.click\s*\(/);
});

test("Google error et=5 明确提示会话被拒绝且不再显示等待短信", () => {
  const loaded = loadContentScript({
    pathName: "/devicephoneverification/error",
    search: "?hl=zh-CN&et=5"
  });
  const panel = loaded.document.getElementById("gqr-panel");
  const statusText = descendants(panel).map(node => node.textContent).join("\n");
  assert.match(statusText, /et=5/);
  assert.match(statusText, /不要重试|不要刷新/);
  assert.match(statusText, /重新生成全新二维码/);
  assert.doesNotMatch(statusText, /等待 Google 生成/);
});
