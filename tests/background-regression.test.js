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
  const messageListeners = [];
  const injections = [];
  const ruleUpdates = [];
  const windowOptions = [];
  const chrome = {
    action: {
      onClicked: { addListener() {} }
    },
    declarativeNetRequest: {
      async updateDynamicRules(options) {
        ruleUpdates.push(options);
      }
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
      onMessage: {
        addListener(listener) {
          messageListeners.push(listener);
        }
      },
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
      async query() {
        return [
          { id: 42, url: "https://accounts.google.com/devicephoneverification/verify" },
          { id: 77, url: "about:blank" }
        ];
      },
      async create() {},
      async update() {}
    },
    windows: {
      async create(options) {
        windowOptions.push(options);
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
    setTimeout,
    URL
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

  const rules = ruleUpdates.at(-1).addRules;
  assert.equal(rules.some(rule => rule.condition.urlFilter.includes("g.co/verify")), false);
  const mobileHeaders = rules.find(rule => rule.id === 2).action.requestHeaders;
  assert.equal(
    mobileHeaders.find(header => header.header === "Accept-Language").value,
    "en-US,en;q=0.9"
  );
  assert.equal(messageListeners.length, 1);

  const response = await new Promise(resolve => {
    const keepAlive = messageListeners[0](
      { action: "openMobileVerify", url: "https://g.co/verify/AbC_123" },
      {},
      resolve
    );
    assert.equal(keepAlive, true);
  });
  assert.equal(response.ok, true);
  assert.equal(windowOptions.length, 1);
  assert.equal(windowOptions[0].incognito, true);
  assert.equal(
    windowOptions[0].url,
    "https://accounts.google.com/shorturl?ns=1&sc=AbC_123&hl=en"
  );
});
