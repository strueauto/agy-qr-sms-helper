# Google 验证助手 v2.10.0 安装与使用教程

项目：`agy-qr-sms-helper` · X：`@StrueAuto`

> 适用范围：在 Chrome / Edge / Brave 桌面浏览器中，把 Google 验证页的二维码短链转到独立无痕窗口，并用 iPhone 指纹进入 Google 官方手机验证页。插件不会自动点击，也不会读取或拦截短信；用户手动点击 Google 的发送短信按钮后，由浏览器直接打开系统短信 App。

## 1. 功能边界

插件只负责：

- 打开 Google Cloud Console，由用户手动操作 Cloud Shell 和 Verify。
- 识别二维码页面中的 `g.co/verify/...` 原始短链。
- 在独立无痕窗口使用 iPhone 请求指纹和 Navigator 指纹打开该短链。
- 不修改 Google 链接、query、`hl` 参数或语言。
- 在面板中提示用户手动操作，并允许拖动和记忆悬浮框位置。
- 生成本地脱敏诊断日志。

插件不会：

- 程序化点击 Google 页面按钮。
- 扫描 `fetch` / `XMLHttpRequest` 响应。
- 拦截 `Location`、`window.open`、链接点击或 `sms:` 协议。
- 读取、解析、保存或复制短信收件人和正文。
- 自动发送短信或提交验证码。

## 2. 安装

1. 解压 `agy-qr-sms-helper-v2.10.0.zip`。
2. 在浏览器地址栏打开 `chrome://extensions/`。
3. 打开右上角的“开发者模式”。
4. 点击“加载已解压的扩展程序”。
5. 选择能直接看到 `manifest.json` 的解压目录。
6. 固定“agy-qr-sms-helper — Google 验证助手”。

从源码目录加载时，选择：

```text
/Users/jackie/Documents/ChatGPT/agy-qr-sms-helper
```

### 开启无痕权限

进入扩展“详情”，开启“在无痕模式下启用”，回到扩展管理页重新加载，并完全退出、重新打开 Chrome。未开启时，插件会明确提示权限不足，不会退回普通窗口。

扩展更新后，在 `chrome://extensions/` 点击卡片上的“重新加载”。v2.10.0 会尝试替换已打开 Google 页面中的旧脚本；如果面板提示上下文已失效，请关闭该页并重新生成验证入口。

## 3. 使用流程

### 第一步：生成二维码

点击工具栏中的扩展图标打开 Google Cloud Console。Cloud Shell 和 Verify 均由用户手动点击。

也可以直接进入已经由 Antigravity 或其他 Google 服务触发的二维码验证页。

### 第二步：模拟手机扫码

二维码出现后，点击面板中的：

```text
🕶 无痕模拟手机扫码
```

插件会读取页面中的 `g.co/verify/...`，在独立无痕窗口原样打开，不追加 `hl=en`，不改写任何参数。无痕窗口不共享普通窗口的 Cookie；如果 Google 要求登录，请由用户手动登录用于验证的辅助账号。

常见页面顺序：

1. `accounts.google.com/shorturl`
2. 用户手动点击 Google 页面的 Continue
3. `devicephoneverification/initiate`
4. Google 官方手机验证页

### 第三步：手动触发短信

在 Google 官方手机验证页按提示手动操作。页面出现“发送短信”按钮后，由用户手动点击。

点击后：

1. Google 原生生成 `sms:` 地址。
2. Chrome 按浏览器默认规则处理外部协议。
3. 系统默认短信 App 被打开，并接收 Google 提供的收件人和正文。
4. 用户在系统短信 App 中核对并手动发送。

插件在这一步不读取地址、不解析号码或正文、不阻止跳转，也不再显示复制按钮。

如果电脑没有默认短信处理程序，Chrome 可能弹出“打开外部应用”的确认框；这是浏览器与操作系统的原生流程。

### 第四步：手动发送并返回

在系统短信 App 中确认收件人和正文后手动发送，再返回 Google 验证页面等待状态更新。不要在多个设备同时重复提交同一轮验证。

## 4. 数据与隐私

- v2.10.0 不读取、不保存短信接收号码和正文。
- 页面加载时会清除旧版本留下的 `capturedSmsV1` 本地缓存。
- 扩展本地存储只保留悬浮框位置。
- 不读取或保存 Google 密码。
- 不向第三方服务器上传 Cookie、号码、短信正文或聊天内容。
- 只有用户点击“复制诊断日志”时，脱敏日志才会写入剪贴板。

## 5. 常见问题

### 面板没有号码、正文或“复制两项”

这是 v2.10.0 的预期行为。短信改由系统短信 App 原生接收，插件不再读取或展示内容。

### 点击“发送短信”后没有打开短信 App

1. 确认系统已安装并配置默认短信处理程序。
2. 检查 Chrome 地址栏下方是否出现外部协议确认提示。
3. 确认面板标题为 v2.10.0；旧版本仍可能拦截 `sms:`。
4. 重新加载扩展，关闭旧验证页，并重新生成二维码。

### `/initiate` 直接跳到 `/error?...&et=5`

Google 在验证前段拒绝了当前会话。可能是旧短码已被消费、重复尝试次数过多，或账号与出口风控。停止刷新旧页面，等待冷却后重新生成全新的 `g.co/verify/...` 短码。

### 点击 Continue 后出现不同语言

插件不再修改语言参数或浏览器语言。页面语言由 Google、账号设置和浏览器共同决定。

### 面板被按钮遮住

按住面板标题栏拖动即可；位置会自动保存。双击标题栏恢复右下角。

## 6. 限制

- 不能保证每个账号都出现短信验证。
- 不能替代真实 YouTube App、Google Play Services、自拍或人脸验证。
- 不能解决年龄、地区、计划资格或账号级风控。
- 电脑端跳转到系统短信 App 不等于真实手机一定能发送国际短信。
- 国际短信可能产生费用，发送前请核对收件人和正文。

## 7. 开发校验

```bash
node --check background.js
node --check content.js
node --check ua_spoof.js
jq empty manifest.json
node --test tests/*.test.js
```

## 8. 开源与致谢

本项目基于 `havenicec/google-qr-sms-helper` 的 MIT 开源工作继续修改，保留原作者版权声明。本项目按 MIT License 发布。
