const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(root, "background.js"), "utf8");

test("扩展重载后向仍打开的验证页面重新注入新脚本", async () => {
  const installedListeners = [];
  const startupListeners = [];
  const tabUpdatedListeners = [];
  const injections = [];
  const tabMessages = [];
  const chrome = {
    action: {
      onClicked: { addListener() {} }
    },
    declarativeNetRequest: {
      async updateDynamicRules() {}
    },
    extension: {
      isAllowedIncognitoAccess(callback) {
        callback(true);
      }
    },
    runtime: {
      onInstalled: {
        addListener(listener) {
          installedListeners.push(listener);
        }
      },
      onMessage: { addListener() {} },
      onStartup: {
        addListener(listener) {
          startupListeners.push(listener);
        }
      }
    },
    scripting: {
      async executeScript(options) {
        injections.push(options);
      }
    },
    storage: {
      local: {
        async set() {}
      }
    },
    tabs: {
      onUpdated: {
        addListener(listener) {
          tabUpdatedListeners.push(listener);
        }
      },
      async query() {
        return [
          { id: 42, url: "https://accounts.google.com/devicephoneverification/verify" },
          { id: 77, url: "about:blank" }
        ];
      },
      async create() {},
      async update() {},
      async sendMessage(tabId, message) {
        tabMessages.push({ tabId, message });
      }
    },
    windows: {
      async create() {
        return { id: 1, tabs: [{ id: 2 }] };
      }
    }
  };

  vm.runInNewContext(backgroundSource, {
    chrome,
    console,
    Date,
    Promise,
    setInterval,
    setTimeout
  }, { filename: "background.js" });

  assert.equal(installedListeners.length, 1);
  installedListeners[0]();
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(
    injections.map(item => ({
      tabId: item.target.tabId,
      file: item.files[0],
      world: item.world || "ISOLATED"
    })),
    [
      { tabId: 42, file: "ua_spoof.js", world: "MAIN" },
      { tabId: 42, file: "content.js", world: "ISOLATED" }
    ]
  );

  assert.equal(tabUpdatedListeners.length, 1);
  const smsUri = "sms:+15551234567?body=TEST";
  tabUpdatedListeners[0](42, { url: smsUri }, { id: 42 });
  tabUpdatedListeners[0](42, { url: smsUri }, { id: 42 });
  assert.deepEqual(tabMessages.map(item => ({
    tabId: item.tabId,
    action: item.message.action,
    uri: item.message.uri
  })), [{
    tabId: 42,
    action: "smsNavigationCaptured",
    uri: smsUri
  }]);
});
