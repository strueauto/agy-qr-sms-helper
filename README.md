# agy-qr-sms-helper — Google 验证助手

[![X](https://img.shields.io/badge/X-@StrueAuto-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/StrueAuto)
[![GitHub](https://img.shields.io/badge/GitHub-strueauto%2Fagy--qr--sms--helper-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/strueauto/agy-qr-sms-helper)

> 项目：`agy-qr-sms-helper`  
> 作者：映真 STRUE / `@StrueAuto`  
> 当前版本：**v2.9.12**

## 功能

插件把 Google 桌面验证二维码转成可核对的手机验证流程：

1. 从当前二维码页面识别 `g.co/verify/...` 短链。
2. 在独立无痕窗口使用 iPhone 指纹原样打开短链，不增加或修改任何参数。
3. 由用户在 Google 原页面点击 Continue，进入官方 `devicephoneverification` 手机验证页。
4. 在 Google 生成 `sms:` URI 时拦截它。
5. 解析并显示：
   - 接收号码
   - 验证内容
6. 提供一键复制：
   - 复制接收号码
   - 复制验证内容
   - 复制两项
7. 所有 Google 页面按钮均由用户手动点击。
8. 用户在自己的手机或 AgentPhone 中手动发送短信。

插件不会程序化点击任何 Google 页面按钮，不会自动外发短信，不会自动提交验证码，也不会上传接收号码或短信正文。

## v2.9.0 清理

已彻底移除：

- `MypxBd` / `YDtwf` RPC 调用
- consent 页面与 UUID 提取
- 旧 `[3,null,4]` 降级注入
- g.co 多级服务端解析
- 设备伪装直达旧代码
- 面板中的“旧 RPC”按钮

当前代码只保留模拟手机扫码、官方手机页面导航、`sms:` 参数截获和一键复制。

## 安装

### 下载发布包

[下载 agy-qr-sms-helper v2.9.12](https://github.com/strueauto/agy-qr-sms-helper/releases/latest)

1. 解压 ZIP。
2. 打开 `chrome://extensions/`。
3. 开启“开发者模式”。
4. 点击“加载已解压的扩展程序”。
5. 选择能直接看到 `manifest.json` 的根目录。
6. 固定扩展图标。

从源码目录加载时，选择：

```text
/Users/jackie/Documents/ChatGPT/agy-qr-sms-helper
```

更新代码后必须在扩展管理页点击卡片上的“重新加载”，再刷新 Google 页面。

## 使用

1. 点击工具栏中的 Google 验证助手。
2. 进入 Google 二维码验证页面。
3. 确认面板标题为 **agy-qr-sms-helper v2.9.12**。
4. 点击“🕶 无痕模拟手机扫码”。
5. 独立无痕窗口会进入 Google 官方手机验证。
6. 由你手动点击 Google 页面上的 Continue。
7. 页面出现“发送短信”时，由你手动点击该按钮；插件只读取响应中的参数。
8. 面板显示接收号码和验证内容。
9. 复制两项，在自己的手机或 AgentPhone 中手动发送。

悬浮框可按住标题栏拖动；位置会自动保存。双击标题栏可恢复右下角。

### 开启无痕权限

1. 打开 `chrome://extensions/`。
2. 找到 agy-qr-sms-helper，点击“详情”。
3. 开启“在无痕模式下启用”。
4. 返回扩展管理页点击“重新加载”。
5. **完全退出并重新打开 Chrome**；Chrome 会明确提示无痕权限更改需重启后生效。

未开启时，插件不会偷偷退回普通窗口，而是提示开启该权限。无痕窗口与正常 Chrome 的 Cookie 隔离；如果手机验证页要求登录，需要在该无痕窗口登录用于验证的辅助 Google 账号。

### 短信格式

插件支持以下常见 URI 格式：

```text
sms:+1513xxxxxxx?body=G-xxxxxx
sms:+1513xxxxxxx?&body=G%2Dxxxxxx
SMSTO:+1513xxxxxxx:G-xxxxxx
```

AgentPhone 或手机号码是发送端；Google 生成的接收号码必须填入短信收件人。

## 数据与隐私

- 接收号码和正文只保存在扩展本地存储，约 20 分钟失效。
- 新一次扫码会清除上一轮结果。
- 不读取或保存 Google 密码。
- 不上传 Cookie、号码或短信正文。
- 后台日志只记录打开手机验证短链与错误状态。
- 只有用户点击“复制诊断日志”时才会复制到剪贴板。

## 常见错误

### 诊断仍显示旧版本

说明当前标签页仍保留旧内容脚本。v2.9.12 在重新加载扩展后会自动替换仍打开页面中的脚本，并把版本更新为 v2.9.12；如果看到“扩展已更新，当前页面脚本已失效”，请关闭该页并从 Antigravity 重新打开验证入口。若仍显示更早版本，在 `chrome://extensions/` 移除旧卡片，重新加载当前项目根目录。

### `/initiate` 直接进入 `/error?...&et=5`

当前二维码会话已经失效或被重复扫描。关闭旧标签页，从 Antigravity 或 Cloud Shell 重新触发验证，确认生成新的 `g.co/verify/...` 短码后再试。

### 已经进入 `/verify`

`/verify` 表示 Google 正在等待上行短信。v2.9.0 应在进入 `/verify` 之前截获 `sms:`；如果直接跳到 `/verify` 且面板没有号码，说明当前页面仍运行旧版本，或 Google 改了页面协议。

### 面板没有出现复制按钮

1. 确认页面已经出现“发送短信”。
2. 确认面板标题为 v2.9.12；刚开启无痕权限时，先完全重启 Chrome。
3. 重新加载扩展和验证页。
4. 检查控制台或扩展错误。
5. 如果 Google 更换了短信 URI 格式，需要更新解析器。

## 限制

- 不能保证每个账号都出现短信验证。
- 不能替代真实 YouTube App、Google Play Services、自拍或人脸验证。
- 不能解决年龄、地区、计划资格或账号级风控。
- 国际短信可能产生费用。
- 验证失败时不要连续刷新，重复尝试可能提升风控。

## 开发校验

```bash
node --check background.js
node --check content.js
node --check ua_spoof.js
jq empty manifest.json
node --test tests/*.test.js
```

## 更新日志

### v2.9.12

- 识别 `/devicephoneverification/error?et=5`，面板不再错误显示“等待 Google 生成…”。
- 诊断日志的“最近错误”会记录 Google 拒绝当前验证会话及错误码。
- 明确提示不要重试或刷新旧短码，等待冷却后重新生成全新二维码。

### v2.9.11

- 删除所有 `hl=en` 注入与 URL 重写：`g.co/verify/...` 原样传入无痕窗口。
- 删除 `Accept-Language`、`navigator.language`、`navigator.languages` 和页面 `lang` 修改，不再伪装验证语言。
- 删除无用的 `clearLogs`、`startAutoFlow` 后台消息和未读取的自动运行存储字段。
- 只保留 iPhone/iPad 指纹、fetch/XHR 只读扫描、最小 `sms:` 保护和手动提示。

### v2.9.10

- 删除全部程序化点击：Cloud Console、shorturl Continue、手机验证页、发送短信按钮均不再由插件触发。
- 面板只显示手动操作提示；短信参数仍然只读，由用户真实点击 Google 按钮后捕获。
- 增加静态回归测试，确认运行时代码不存在任何 `.click()` 调用。

### v2.9.9

- 恢复昨天已验证可工作的 `g.co/verify/... → accounts.google.com/shorturl → initiate` 路线，不再直接打开 `accounts.shorturl`。
- 恢复 `g.co` 主机权限和 iPhone DNR 规则，但保留 `hl=en` 及导航边界强制改写。
- 修复排查过程中因跳转入口改变造成的“今天突然不能跳”回归。

### v2.9.8

- 修复“点击 Continue 后仍跳到 `hl=zh-CN`”：不再只改请求头和 Navigator 语言。
- 在 `Location.href/assign/replace`、`window.open`、锚点编程点击和真实点击捕获阶段，把目标 Google URL 的 `hl` 强制改写为 `en`。
- 增加 `zh-CN`、`af` 目标 URL 被改写为 `en` 的回归测试。

### v2.9.7

- 实跑发现 `shorturl?...&hl=en` 仍需配合 `Accept-Language`、`navigator.language/languages` 和页面 `lang`，现同时伪装为 `en-US`。
- 不再把程序化点击报告为成功：Google 仍停在当前页时，面板会明确提示直接点击页面 `Continue` 或按回车。
- 保留最小 `sms:` 保护，仅覆盖 Location、window.open 与普通链接点击；不恢复 iframe、表单、setAttribute、dispatchEvent 或后台 URL 钩子。

### v2.9.6

- 修复把 `number=000594001` 内部标识显示成接收号码的问题：`sms:` 主体里的国际号码现在优先于 query 参数，`000...` 标识会被拒绝。
- 插件直接打开 `accounts.google.com/shorturl?ns=1&sc=...&hl=en`，强制英文，不再沿用账号的 `hl=af`。
- 删除 `g.co` 权限和对应 DNR 规则，不再先经过一次短链跳转。
- 删除已失效的 `uplevelingstep/selection` 自动点选逻辑，避免在 QR/自拍选择页误报“已选择 SMS”。
- 删除 Location、window.open、隐藏链接、iframe、表单、setAttribute、dispatchEvent 等协议钩子，以及后台 tabs URL 兜底。
- 真实日志已证明短信来自 RPC 响应，因此 MAIN-world 只保留 iPhone/iPad 指纹和 fetch/XHR 响应只读扫描。

### v2.9.5

- 修复“已捕获短信 URI，但接收号码或正文格式无法解析”：不再假定必须是 `sms:+号码?body=...`。
- 支持正文参数先出现、号码参数后出现，以及 `number`、`phone`、`recipient`、`to`、`message`、`text` 等参数别名。
- 支持 `SMSTO:`、`sms://`、分号分隔和整体 URL 编码的 `sms:` URI。
- 号码统一提取为 `+` 加数字格式；解析失败时只记录 scheme、长度、是否有 query、参数名，不记录号码或正文。
- 新增新版参数顺序、参数别名、冒号、分号及整体 URL 编码的回归测试。

### v2.9.4

- 扩展重新加载后自动向仍打开的 Google 验证页和 Cloud Console 页重新注入当前脚本。
- 旧内容脚本上下文失效时，面板会明确提示关闭页面并从 Antigravity 重新打开，不再静默无响应。
- 手机验证页在号码生成前先显示两处“等待 Google 生成…”，收到 `sms:` 后原地替换为号码与正文。
- 不再只识别中文/英文短信按钮；会把 `Stuur SMS` 等含 SMS 的本地化按钮识别为发短信入口。
- 扩展 MAIN-world 拦截：覆盖隐藏/脱离 DOM 的链接点击、iframe `src`、iframe `contentWindow.location`、表单 `action/submit`、`setAttribute` 与 `dispatchEvent`。
- 后台监听标签页 `pendingUrl/url` 中的 `sms:` 作为兜底；诊断日志会显示钩子版本和最近识别到的外部协议来源（不记录短信正文）。
- 补上“无痕权限更改必须完全重启 Chrome 才生效”的说明。
- 增加内容脚本失效、短信展示和后台重新注入的回归测试。

### v2.9.3

- “模拟手机扫码”改为创建独立无痕窗口。
- 增加无痕权限检测；未授权时给出明确设置路径，不降级为普通标签页。
- 无痕窗口使用独立 Cookie，避免与待验证账号共享正常浏览器登录态。
- 插件采用 spanning 模式，已允许无痕时会继续加载内容脚本、DNR 请求规则和悬浮框。

### v2.9.2

- 修复“已读取但不能复制粘贴”：先在点击调用栈内同步执行 `execCommand("copy")`，再回退到 Clipboard API。
- 增加 `clipboardWrite` 权限。
- 自动复制仍失败时，显示已全选的文本框供 `Ctrl+C` / `⌘C` 手动复制。
- 悬浮框支持拖动、视口边界约束和跨刷新位置记忆。
- 双击标题栏恢复右下角。
- 号码和验证内容保持可手动选中。

### v2.9.1

- 修复 Google 通过 RPC 响应生成短信后直接交给系统、导致 Location 钩子抓不到的问题。
- 在 MAIN world 包装 `fetch` 和 `XMLHttpRequest`，克隆并扫描响应中的 `sms:` / `SMSTO:` URI。
- 支持文本、JSON、ArrayBuffer 与 Blob 响应。
- 截获点前移到 macOS“信息”接手之前。

### v2.9.0

- 删除旧 RPC、consent/UUID、设备直达和 `[3,null,4]` 遗留代码。
- 移除“旧 RPC”按钮与相关消息入口。
- 后台脚本从 315 行精简到 116 行，内容脚本从 564 行精简到 380 行。
- 诊断版本号修正为 v2.9.0。
- 保留模拟手机扫码、短信 URI 截获、解析、复制和本地恢复。

### v2.8.0

- 截获 `sms:` URI。
- 显示接收号码与验证内容。
- 增加一键复制。

### v2.7.0

- 增加模拟手机扫码和 iPhone 指纹链路。

## 开源许可

本项目基于 [havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper) 的 MIT 开源工作继续开发，保留原作者版权声明。
