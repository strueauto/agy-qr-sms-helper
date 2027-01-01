# 标题：Google 扫码验证不再卡住：我把二维码、短信接收号和验证码拆成了可复制流程

项目：`agy-qr-sms-helper` · X：`@StrueAuto`

最近处理 Antigravity 和 Google 账号验证时，最折磨人的不是点一次“验证”，而是验证链路不停变：

- 明明 Google 账号已经登录成功，Antigravity 仍提示账号需要验证；
- 二维码扫完以后，手机端没有出现预期确认页；
- 页面要求发送上行短信，却不直接把号码和短信正文显示出来；
- 旧教程里的 `MypxBd`、consent、UUID 自动降级方法已经失效；
- 多次刷新以后，验证会话直接过期，甚至触发更高的风控。

我把这段流程重新拆了一遍，做成 Chrome 扩展 **Google 验证助手 v2.8.0**。它现在不承诺“全自动过验证”，而是把后半段做成更透明、更可控的流程：

**模拟手机扫码 → 进入 Google 官方手机验证页 → 截获 `sms:` 参数 → 显示接收号码和验证内容 → 用户复制后手动发送。**

## 一、为什么账号登录成功，还会继续弹验证？

这是很多人误解的地方。

Google 账号登录成功，只代表身份认证完成。以 Antigravity 为例，它还会继续申请 Gemini Code Assist 或个人计划权益。Google 会在这个阶段再次判断账号可信度，界面通常会写：

> Account verification is required for your personal Antigravity plan.

也就是说：

1. 身份认证成功了；
2. 权益授权还没有成功；
3. Google 要求进一步证明账号、设备或手机号；
4. 二维码只是当前风控选择的一种证明方式。

它不一定是密码错了，也不一定是 Antigravity 没登录。账号较新、地区切换、短时间重复验证、异常浏览器环境，都可能让 Google 提高验证等级。

## 二、旧降级方法为什么失效？

旧插件依赖 `MypxBd -> consent -> UUID -> YDtwf` 一串内部 RPC，把桌面二维码验证降级成短信验证。

现在的实际情况是：

- 参数可以正常提取；
- `MypxBd` 仍被服务端拒绝；
- consent 页面不再提供旧逻辑需要的 UUID；
- 补 `f.sid`、`bl`、修正 `source-path` 也无法恢复；
- 直接拼接 `idv_xdevice=1` 的设备伪装路径，同样会被 Google 弹回新二维码。

所以继续修 UUID 正则已经没有意义。插件现在会尽早停止这条死路，不再反复制造新的挑战。

## 三、v2.8.0 的新思路

### 1. 用独立 iPhone 指纹打开二维码短链

同一个 `g.co/verify/...` 链接：

- 桌面 UA 下进入二维码页；
- iPhone UA 下进入 Google 的 `accounts.google.com/shorturl` 页面；
- 点击 Continue 后进入 `devicephoneverification` 手机验证链路。

插件把请求头和页面 Navigator 都统一成 iPhone 指纹，避免出现“请求头像手机、页面脚本却说自己是 iPad”的冲突。

### 2. 自动进入 Google 官方手机验证页

扩展会在新标签页打开扫码短链，自动点击 Continue 和安全的确认按钮。

这套流程不是伪造 Google App 的证明，也不能替代 YouTube App、Google Play Services 或真实手机账号。它只是把浏览器可以合法打开的官方手机验证页面走通。

### 3. 在系统“信息”接手前截获 `sms:`

Google 的“发送短信”按钮会生成类似这样的地址：

```text
sms:+1513xxxxxxx?body=G-xxxxxx
```

以前浏览器会把这个地址交给 macOS“信息”，但桌面端经常只剩一个空草稿或弹窗，真正的接收号码和短信正文反而不容易看到。

现在扩展在页面脚本运行前监听：

- `location.href`
- `location.assign()`
- `location.replace()`
- `window.open()`
- 短信链接点击

捕获到 `sms:` 后，插件会阻止它继续交给系统应用，并从 URL 中解析：

- 接收号码；
- 验证内容。

### 4. 一键复制，用户自己发送

右下角会显示：

```text
接收号码：+1...
验证内容：G-xxxxxx
```

并提供三个按钮：

- 复制接收号码；
- 复制验证内容；
- 复制两项。

最后一步由用户在自己的手机或 AgentPhone 中确认发送。插件不会自动外发短信，也不会把短信内容上传到第三方服务器。

## 四、完整使用流程

1. 在 Chrome 打开扩展管理页，加载解压后的插件目录。
2. 点击工具栏里的 Google 验证助手。
3. 进入 Google 二维码验证页面。
4. 点击“模拟手机扫码并继续”。
5. 新标签页进入 Google 官方手机验证。
6. 页面出现“发送短信”后，扩展读取 `sms:` 参数。
7. 点击“复制接收号码”和“复制验证内容”。
8. 在手机或 AgentPhone 中，把 Google 的接收号码填进收件人。
9. 把验证内容原样填进短信正文，由本人确认发送。
10. 回到 Google 验证页面等待状态更新。

注意：AgentPhone 号码是发送端，不能填进收件人。收件人必须是 Google 页面动态生成的号码。

## 五、隐私设计

- 号码和验证内容只存扩展本地存储，约 20 分钟失效；
- 新一次扫码会清除上一轮保存的数据；
- 不保存 Google 密码；
- 不上传 Cookie；
- 不上传短信正文；
- 诊断日志只保留路径、HTTP 状态、长度和脱敏后的短片段。

## 六、哪些问题它仍然解决不了？

- Google 不提供短信验证方式；
- 账号被要求自拍或人脸核验；
- 账号地区、年龄或资格不满足要求；
- Google 已把当前会话判定为高风险；
- 二维码已过期或被重复使用；
- 短信发送失败、运营商收费或号码被限制；
- Google 再次修改页面协议和 `sms:` 格式。

如果验证已经成功，Antigravity 没有自动刷新，点击界面里的“重试”或重新登录即可。

如果连续失败，先停止操作。反复刷新二维码不会提高成功率，只会增加会话失效和风控升级的概率。

## 七、下载与项目说明

项目：Google 验证助手 v2.8.0

作者：`agy-qr-sms-helper`

X：`@StrueAuto` · [https://x.com/StrueAuto](https://x.com/StrueAuto)

GitHub：[https://github.com/strueauto/agy-qr-sms-helper](https://github.com/strueauto/agy-qr-sms-helper)

项目基于 `havenicec/google-qr-sms-helper` 的 MIT 开源工作继续开发，保留原作者版权声明。

工具只适合处理自己控制的账号，不应用于批量注册、规避平台风控或任何未经授权的账号操作。Google 的验证规则随时可能变化，教程也会随之更新。

