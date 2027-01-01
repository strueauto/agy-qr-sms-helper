# agy-qr-sms-helper — Google 验证助手

[![X](https://img.shields.io/badge/X-@StrueAuto-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/StrueAuto)
[![GitHub](https://img.shields.io/badge/GitHub-strueauto%2Fagy--qr--sms--helper-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/strueauto/agy-qr-sms-helper)

> 项目：`agy-qr-sms-helper`
> X：[https://x.com/StrueAuto](https://x.com/StrueAuto)（`@StrueAuto`）
> GitHub：[https://github.com/strueauto/agy-qr-sms-helper](https://github.com/strueauto/agy-qr-sms-helper)

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-1a73e8?style=flat-square&logo=googlechrome&logoColor=white" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Version-2.8.0-34a853?style=flat-square" alt="Version 2.8.0" />
  <img src="https://img.shields.io/badge/License-MIT-fbbc04?style=flat-square" alt="MIT License" />
  <img src="https://img.shields.io/badge/Platform-Chrome%20%7C%20Edge%20%7C%20Brave-ea4335?style=flat-square" alt="Platform" />
</p>

<p align="center">
  <b>自动触发 Cloud Shell Verify，并对 Google 的验证状态给出准确诊断。</b><br/>
  Google has closed the old client-side downgrade channels; use the official phone verification flow shown on the page.
</p>

---

> [!CAUTION]
> ## 📱 v2.8.0：模拟扫码后读取 Google 短信目标，由用户手机手动发送
>
> 当前流程：
>
> `二维码 → 模拟手机扫码 → Google 手机验证 → 拦截 sms: URI → 显示接收号码与验证内容 → 一键复制 → 用户手机手动发送`
>
> 插件只触发 Google 页面自身的「发送短信」按钮来生成 `sms:` 参数，并在 `Location API / window.open / 链接点击` 交给系统前截获，不会调用系统“信息”应用，也不会自动外发短信。号码和验证内容仅保存在本次 Chrome 本地存储 20 分钟。
>
> Issue #96 的「跳转 YouTube App 后确认」还依赖真实手机上的 YouTube App 以及另一个可正常登录的 Google 账号。浏览器扩展无法伪造 Google Play Services/YouTube App 的设备证明，也不能在共享 Cookie 的普通标签页里凭空创建第二个已登录身份；要复现该分支，仍需在真实 iPhone 的 YouTube App 中登录辅助账号并扫码。
>
> ## ⚠️ v2.6.0 实机结论：旧 RPC 与设备伪装直达均已被 Google 拦截
>
> 2026-12-31 在真实登录会话中复测：
>
> 1. 补齐 `f.sid` / `bl`、修正 `source-path` 后，`MypxBd` 仍返回 `HTTP 400 ["er",...,400,...,3]`；服务端并未恢复该 RPC。
> 2. 清洗 `continue`、补 `authuser=0&idv_xdevice=1` 并保持整条链路 iPad 请求指纹后，页面会先到 `/signin/continue?plt=...`，随后被 Google 重定向回一个全新的二维码挑战，无法进入 SMS 选择页。
>
> 因此这不是 UUID 正则、UA 漏项或参数缺失可以修复的问题。插件不再自动重试已被证明会弹回的路径；面板会直接说明服务端拒绝原因，并保留手动诊断入口。
>
> ### ✅ 当前可用的官方路径
> - **iPhone + 人脸解锁**：最多人确认可靠。⚠️ 人脸验证**连续失败 2 次可能锁定 30 天**，切勿反复硬刷。
> - **手机 / 平板打开验证链接做网页自拍（扫脸）**：在手机或平板浏览器打开验证页，直接在网页上完成自拍/人脸，通过后 Antigravity / Gemini CLI 即恢复正常（无需扫二维码）。

---

## 🙏 致谢与借鉴出处 (Credits & Acknowledgements)

本项目基于 **[havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper)** 二次开发与自动化升级，特此向原作者 **[@havenicec](https://github.com/havenicec)** 致谢！

- **原项目地址**：[https://github.com/havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper)
- **核心技术原理来源**：
  - 原项目提出的 **Google Cloud Console (`Cloud Shell -> Verify`) 纯净 `continue` 参数入口方案**；
  - 原项目逆向分析的 **`MypxBd` + `YDtwf ([null, uuid, dsh, 7, null, tl, false])` -> `[3, null, 4]` 非 Android 设备短信回退 RPC 注入机制**；
  - 原项目通过 `declarativeNetRequest` 与 `MAIN` world 脚本在全链路（含 `/_/IdvUplevelingUi/data/batchexecute`）保持 **`iPad Mini` (`Mobile/15E148`) 环境伪装**的方案。

### ✨ 本项目 (`agy-qr-sms-helper`) 的改进点

在原项目需要分步手动访问网页、手动点击悬浮窗按钮、手动选择短信单选框的基础上，本项目实现了**从点击插件图标到弹出短信手机号输入框的全流程无人值守自动化**：

1. **工具栏图标一键启动 (`chrome.action.onClicked`)**：只要浏览器已登录 Google 账号，点击右上角扩展图标，即刻自动跳转至 `https://console.cloud.google.com/?cloudshell=true&auto_qr_sms=1`。
2. **自动唤起 Cloud Shell Verify**：进入 Google Cloud Console 后自动轮询检测并点击右上角 Cloud Shell 终端按钮 `[>_]` 及底部弹出的 `Verify` / `验证` 按钮。
3. **二维码渲染即刻自动注入**：进入 `/v3/signin/challenge/iap/qrcode` 页面后无需人工点击，自动轮询等待二维码图片加载完成，调用浏览器原生 `BarcodeDetector` 提取链接并在后台完成 `[3,null,4]` 状态注入与 `idv_xdevice=1` 重定向。
4. **自动勾选短信并弹出手机号输入框**：跳转至 `/uplevelingstep/selection` 验证方式选择页后，自动识别并勾选 **「Text message (SMS) / 短信」** 单选框，自动点击 **「Next / 下一步」**，直接弹出并聚焦**短信手机号输入框**。

---

## 📦 一、安装教程 (Installation)

### 方式 0：直接下载发布包（推荐）

前往 [GitHub Releases](https://github.com/strueauto/agy-qr-sms-helper/releases/latest) 下载 `agy-qr-sms-helper-v2.8.0.zip`，解压后按下面的“加载本地文件夹”步骤安装。

### 方式 1：通过 Git 克隆安装
```bash
git clone https://github.com/strueauto/agy-qr-sms-helper.git
```

### 方式 2：加载本地文件夹
1. 下载或克隆本仓库到本地文件夹。
2. 打开 Chrome / Edge / Brave 浏览器，在地址栏输入 `chrome://extensions/`（Edge 输入 `edge://extensions/`）并回车。
3. 打开页面右上角的 **「开发者模式 (Developer mode)」** 开关。
4. 点击左上角的 **「加载已解压的扩展程序 (Load unpacked)」**，选中本项目文件夹即可完成安装。
5. 点击浏览器右上角扩展拼图图标，将 **「Google 一键自动降级短信助手」** 固定（Pin）到工具栏。

---

## 🚀 二、使用教程 (Usage Guide)

1. **登录账号**：在浏览器中登录你需要进行验证的 Google 账号。
2. **点击插件图标**：直接点击浏览器右上角工具栏上的 **「Google 一键自动降级短信助手」** 图标。
3. **全自动执行（无需人工干预）**：
   - 插件自动导航至 `https://console.cloud.google.com/?cloudshell=true&auto_qr_sms=1`；
   - 自动触发 Cloud Shell 并点击底部的 **`Verify`** 按钮；
   - 自动在二维码页面识别二维码并在后台注入 `[3,null,4]` 降级状态；
   - 自动跳转到 `/uplevelingstep/selection` 页面，自动勾选 **Text message (SMS) / 短信** 并点击 **Next / 下一步**；
   - 页面直接弹出并聚焦**短信手机号输入框**。
4. **输入手机号接码**：在手机号输入框中填入你的接码手机号，输入收到的 6 位 `G-xxxxxx` 验证码即可完成账号验证，全局解锁 Google Cloud Shell / Antigravity / Gemini CLI 权限。

> [!TIP]
> 页面右下角依然保留了可视化状态悬浮窗与手动兜底按钮，方便实时查看当前自动化进度或在网络卡顿时手动重试。

> [!NOTE]
> **手动触发 Cloud Shell**：如果进入 Console 页面加载完成后没有自动弹出 Verify 验证窗口，可以手动点击页面右上角的 Cloud Shell 终端按钮触发：
>
> ![Cloud Shell 按钮](images/cloud-shell-button.png)
>
> 点击后等待底部弹出 Verify 按钮，插件会自动检测并点击。

> [!IMPORTANT]
> **遇到报错？一键导出诊断日志反馈**：从 v2.5.1 起，面板上新增「📋 复制诊断日志（反馈用）」按钮。若降级失败，点一下即可把**脱敏后的**诊断日志复制到剪贴板，直接粘贴发给作者即可快速定位问题。
>
> - 日志记录了每一步的状态（g.co 解析、参数提取、MypxBd / consent / YDtwf 的 HTTP 状态与响应片段），精确到卡在哪一步。
> - **隐私安全**：日志在写入前自动抹掉邮箱（→ `<EMAIL>`）和长密钥/token（→ `<TOKEN>`），`SNlM0e` / `dsh` / `tl` 只记录是否取到和长度，**绝不记录真实值**。
> - 日志**仅存本地内存**，只有你主动点按钮才复制到剪贴板，**插件绝不会自动上传任何数据到服务器**。
>
> **注意**：更新插件后请务必在 `chrome://extensions/` 点插件卡片上的**刷新 ↻ 图标彻底重载**（仅刷新网页不会更新后台 service worker）。重载后导出的日志才会包含完整的后台记录。

---

## ✨ 三、全自动工作流架构 (Architecture & Workflow)

```mermaid
sequenceDiagram
    participant U as User (Logged into Google)
    participant A as Toolbar Action (background.js)
    participant C as Content Script (content.js)
    participant G as Google Cloud & Identity Backend

    U->>A: 1. 点击浏览器右上角插件图标
    A->>G: 2. 自动打开 console.cloud.google.com/?cloudshell=true&auto_qr_sms=1
    C->>G: 3. 自动检测并点击 Cloud Shell [>_] 与底部 "Verify" 按钮
    G-->>C: 4. 进入二维码页 (/v3/signin/challenge/iap/qrcode)
    C->>C: 5. 自动轮询并通过 BarcodeDetector 识别二维码 URL
    C->>A: 6. 发送二维码 URL 请求后台降级
    A->>G: 7. POST MypxBd -> GET consent (UUID) -> POST YDtwf [null,uuid,dsh,7,null,tl,false]
    G-->>A: 8. 返回 ["wrb.fr", "YDtwf", "[3, null, 4]"]
    C->>G: 9. 携带 iPad Mini 环境自动重定向至 uplevelingstep/selection?...&idv_xdevice=1
    C->>G: 10. 自动勾选 "Text message (SMS)" 并自动点击 "Next"
    G-->>U: 11. 直接弹出并聚焦短信手机号输入框
```

---

## 📁 四、目录结构 (Project Structure)

```text
agy-qr-sms-helper/
├── manifest.json   # Chrome Extension Manifest V3 配置（含 action 点击触发与 DNR 权限）
├── background.js   # 工具栏一键导航 + DNR 全路径 iPad Mini 伪装 + [3,null,4] RPC 注入
├── content.js      # Console 自动点 Verify + 二维码自动检测注入 + 自动选短信弹出输入框
├── ua_spoof.js     # Main-world navigator iPad Mini 属性对齐
├── .gitignore      # Git 忽略规则
├── LICENSE         # MIT 开源许可证（保留原作者 havenicec 版权声明）
└── README.md       # 项目文档与借鉴出处说明
```

---

## 📄 五、开源协议 (License)

本项目基于 [MIT License](./LICENSE) 开源，保留原项目 [havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper) 的 MIT 版权声明。

---

## 📋 六、更新日志 (Changelog)

### v2.8.0 — 拦截 sms: URI，显示并复制号码和验证内容

- **拦截手机短信参数**：在 MAIN world 的页面脚本运行前监听 `Location.href / assign / replace`、`window.open` 与链接点击
- **解析接收号码和正文**：支持 `sms:`、`SMSTO:`、`?body=`、`&body=`、URL 编码及 `+` 空格
- **不拉起系统应用**：捕获后吞掉 `sms:` 跳转，不再交给 macOS“信息”
- **一键复制**：面板显示接收号码和验证内容，提供“复制接收号码 / 复制验证内容 / 复制两项”
- **跨页面恢复**：参数只存扩展本地存储，20 分钟内可在验证页恢复
- **明确人工发送**：插件不会自动外发短信；用户复制后在自己的手机或 AgentPhone 中手动发送

### v2.7.0 — 增加手机扫码模拟入口

- **模拟手机打开二维码短链**：二维码页新增「模拟手机扫码并继续」，由后台在新标签页打开当前 `g.co/verify/...`
- **补齐手机链路指纹**：`g.co/verify/*`、`accounts.google.com/shorturl*`、`devicephoneverification/*` 与 `DevicePhoneVerificationUi/*` 统一使用 iPhone UA，并清理 Client Hints
- **Navigator 与请求头对齐**：手机扫码与设备验证页面在 MAIN world 使用 iPhone `navigator` 指纹，`uplevelingstep` 仍保持 iPad
- **自动点击安全确认项**：在 `shorturl` 自动点击 Continue；v2.8.0 起会安全触发 Google 的「发送短信」以截获参数，但不会交给系统或实际外发
- **实机结果**：成功到达 Google 官方「验证您的电话号码」页；未伪造成 YouTube App 分支，后者需要真实已登录的移动应用环境

### v2.6.0 — 修复误导报错并验证所有客户端降级通道均已失效

- **不再停在 consent/UUID 报错**：旧 `MypxBd` 返回 HTTP 4xx 后立即停止，不再请求无意义的 consent 页
- **设备伪装直达保留为实验入口**：实机确认会被 Google 弹回，因此不再自动尝试或循环刷新
- **直达 URL 规范化**：清理重复 `idv_xdevice`，空 `authuser` 修正为 `0`，追加 `idv_xdevice=1`，同时保留嵌套的 `continue`
- **补齐请求指纹**：移除遗漏的 `Sec-CH-UA-Full-Version`、`Sec-CH-UA-WoW64`、`Sec-CH-UA-Form-Factors`
- **RPC 诊断更准确**：补 `f.sid` / `bl` 与正确 `source-path`，并用真实会话记录服务端拒绝结果

### v2.5.2 (2026-12-10) — ⚠️ 状态公告：Google 封禁降级方法

- **经诊断日志实测确认**：降级 RPC `MypxBd` 被 Google 服务端返回 `HTTP 400` 拒绝（约 12/9 起）
- 参数提取全部正常，失败在服务端 —— **服务端封禁，纯客户端无法绕过**
- README 顶部加入状态公告 + 社区实测可用的替代方案（iPhone 人脸 / 网页自拍扫脸）
- 保留插件自动化与诊断日志部分

### v2.5.1 (2026-12-10) — 新增本地诊断日志收集

- **面板新增「📋 复制诊断日志」按钮** — 一键把脱敏诊断日志复制到剪贴板，方便用户反馈
- **全流程埋点** — 记录 g.co 解析、参数提取（SNlM0e/Qzxixc/TL 是否取到 + 长度）、MypxBd / consent / YDtwf 的 HTTP 状态与响应片段
- **脱敏** — 自动抹掉邮箱与长 token/密钥；敏感参数只记长度不记真实值
- **隐私优先** — 日志仅存本地内存，只有用户主动点按钮才复制，绝不自动上传

### v2.5.0 (2026-12-10) — 回归纯 service-worker 流程修复 consent UUID

- **RPC + consent 回归纯 service worker** — 对照原项目源码发现：之前把 RPC 塞进 MAIN world，页面真实桌面指纹与伪装的 iPhone UA 冲突，导致 MypxBd 初始化被拒 → consent 页无 UUID
- **保留必要修复** — TL 从 begin URL 的 `tl=` 参数提取 + g.co 多级解析兜底
- **失败时输出真实服务端响应** — 便于精确定位

### v2.4.1 (2024-12-10) — 修复 consent UUID 提取

- **从 MypxBd RPC 响应中提取 rid** — 不再仅依赖 consent 页面
- **隐藏标签页加载 consent 页** — 确保完整 cookies，可靠提取 UUID
- **更宽泛的 ID 匹配模式** — 除标准 UUID 外，还匹配 `requestId`、`rid`、32 位+ hex 字符串

### v2.4.0 (2024-12-10) — 修复 TL 提取: MAIN world + 隐藏标签页解析 g.co

- **MAIN world 解析 g.co 短链接** — 在页面上下文中 fetch，自动携带 Google session cookies
- **隐藏标签页兜底** — 如 MAIN world fetch 因 CORS 失败，自动开后台标签页跟随重定向，读取最终 URL 中的 `tl=` 参数后关闭
- **内容脚本预提取** — content.js 先从当前页面 HTML/URL 中提取 at、dsh、tl，连同 QR URL 一起发给 background
- **fetchInMainWorld 增强** — 同时返回 `r.url`（最终重定向 URL），方便从 URL params 提取 tl/dsh
- 全部文件版本号统一更新至 v2.4

### v2.3.0 (2024-12-10) — 修复 TL 参数提取

**🐛 Bug Fix：彻底解决 `未能提取: TL` 报错**

- **根因**：`g.co/verify/xxx` 短链重定向后的 URL 为 `devicephoneverification/begin?tl=xxx&dsh=yyy`，TL 就在 URL 查询参数中，但之前只从 HTML 正则提取，Google 页面格式已变导致正则全部失配。
- **修复**：**优先从重定向 URL 的 `?tl=` 参数直接提取**，不再依赖 HTML 页面格式。
- 同时从 QR 页面 URL 的 `continue` 参数中提取 `tl=` 作为备选
- 面板版本号更新为 v2.3

### v2.2.0 (2024-12-09) — 修复浏览器不安全 + TL 提取

**🐛 Bug Fix：解决安装插件后 Google 提示「此浏览器或应用可能不安全，无法登录」**

- **根因**：DNR Rule 1 使用 `||accounts.google.com/*` 全站匹配，连正常登录页 `/v3/signin/*` 的 UA 也被篡改为 iPad Mini，Google 检测到 UA 与真实浏览器不一致直接拒绝登录。
- **修复**：将 1 条全站规则拆分为 **5 条精准路径规则**：
  | 规则 | 路径 | UA |
  |------|------|-----|
  | Rule 1 | `/challenge/*` | iPad Mini |
  | Rule 3 | `/uplevelingstep/*` | iPad Mini |
  | Rule 4 | `/_/IdvUplevelingUi/*` | iPad Mini |
  | Rule 2 | `/devicephoneverification/*` | iPhone |
  | Rule 5 | `/_/DevicePhoneVerificationUi/*` | iPhone |
- 正常登录页 (`/v3/signin/*`、`/ServiceLogin` 等) **不再被 UA 伪装**，彻底解决「浏览器不安全」

**🐛 Bug Fix：解决 `未能提取: TL` 参数报错**

- `ua_spoof.js` 新增 `location.pathname` 检查，仅在验证路径生效
- 新增从当前页面 URL 的 `?tl=` 查询参数直接提取 TL
- 新增 `AF_initDataCallback` 和通用 `data:["..."]` 正则模式
- content.js 现在传入 `pageUrl` 供后台解析 URL 中的 `tl=` 和 `dsh=`

### v2.1.0 (2024-12-04) — 修复参数提取失败

**🐛 Bug Fix：解决 `未能从二维码页面提取出 SNlM0e / Qzxixc / TL 参数` 报错**

- **根因**：Chrome MV3 Service Worker 的 `fetch` 不携带页面的 `SameSite=Lax` session cookies，导致 Google 返回的 HTML 中不含所需参数。
- **修复**：新增三级降级提取策略：
  | 优先级 | 策略 | 说明 |
  |--------|------|------|
  | A | **MAIN world 注入** | 通过 `chrome.scripting.executeScript({world:"MAIN"})` 在标签页上下文中 fetch，自动携带完整 Google session cookies（最可靠） |
  | B | Service Worker fetch | 原始方式，作为兜底 |
  | C | 当前页面 HTML 提取 | 从 QR 页面自身的 HTML 中尝试提取参数 |
- `g.co` 短链接解析改用 `redirect: "manual"` 获取 Location header，更稳定
- `SNlM0e` / `Qzxixc` / `TL` 新增 `\\x22` 转义格式、`dsh=` URL 参数等多种备选正则
- RPC 调用 (`MypxBd` / `YDtwf`) 和 consent 页面获取也优先使用 MAIN world
- 即使 `ydResp` 未包含 `[3,null,4]` 标记也会尝试继续跳转（不再直接报错）

### v2.0.0 (2024-12-04) — 全自动化升级

**✨ 全流程无人值守自动化**

- 新增工具栏图标一键启动 (`chrome.action.onClicked`)，点击即自动导航至 Console
- 新增 Console 页面自动唤起 Cloud Shell + 自动点击 Verify 按钮
- 新增二维码页面自动轮询检测 + `BarcodeDetector` 自动识别 + 后台自动注入
- 新增验证方式选择页自动勾选 SMS 短信 + 自动点击下一步 + 自动聚焦手机号输入框
- 新增右下角全流程可视化状态悬浮窗面板

### v1.0.0 — 基于原项目 (havenicec/google-qr-sms-helper)

- 借鉴原项目 v1.1.0 的核心技术：Cloud Shell Verify 入口、`[3,null,4]` RPC 注入、iPad Mini 全链路 UA 伪装
- 原项目地址：[havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper)

---

## 📮 联系方式与问题反馈 (Contact & Links)

- 🐦 有问题联系 X：[https://x.com/StrueAuto](https://x.com/StrueAuto)（`@StrueAuto`）
- 🤝 友情链接：[LinuxDo 开源社区 (https://linux.do/)](https://linux.do/)
- 💻 GitHub：[https://github.com/strueauto/agy-qr-sms-helper](https://github.com/strueauto/agy-qr-sms-helper)
- ⭐ 如果本项目对你有帮助，欢迎点个 Star 支持！

<div align="center">

### 📢 有任何问题联系 X：[https://x.com/StrueAuto](https://x.com/StrueAuto)

[![X Follow](https://img.shields.io/badge/X-%40StrueAuto-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/StrueAuto)

</div>
