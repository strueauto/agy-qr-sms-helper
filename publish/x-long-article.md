# Google 扫码验证：把最后一段做成可复制流程

项目：`agy-qr-sms-helper`  
X：[@StrueAuto](https://x.com/StrueAuto)

Antigravity 最让人困惑的一种情况是：Google 登录明明成功，界面却继续要求账号验证。原因通常不是密码错误，而是“身份认证”与“计划权益授权”分开判断。Google 在授予 Antigravity 个人计划权限前，又要求证明账号或设备可信。

旧 Chrome 插件通过 `MypxBd -> consent -> UUID -> YDtwf` 把二维码降级成短信验证。这条链路已经失效：服务端拒绝旧 RPC，consent 不再提供旧 UUID，设备伪装直达也会被弹回新二维码。

我把 v2.8.0 改成更透明的人工确认流程：

1. 二维码出现后，用独立 iPhone 指纹打开 `g.co/verify/...`；
2. 自动进入 Google 官方手机验证页；
3. 在 Google 生成 `sms:` 时截获地址；
4. 阻止 macOS“信息”抢走草稿；
5. 从 `sms:` 中解析接收号码与短信正文；
6. 面板显示并支持一键复制；
7. 用户在自己的手机或 AgentPhone 中手动发送。

核心不是“自动绕过”，而是把最后一步变得可见、可核对、可控。

隐私边界：

- 不上传号码和短信正文；
- 数据只存在 Chrome 本地存储，约 20 分钟失效；
- 插件不会自动外发短信；
- 诊断日志不包含真实号码和验证正文。

它也有明确限制：不能替代真实 YouTube App/Google Play Services；不能解决人脸核验、年龄限制、地区限制或账号级风控；Google 修改页面协议后仍需要更新。

如果你也遇到“登录成功但继续弹二维码”，先确认是不是计划权益验证，不要连续刷新。连续失败可能让会话更快失效。

完整教程与下载：https://github.com/strueauto/agy-qr-sms-helper

项目基于 `havenicec/google-qr-sms-helper` 的 MIT 开源工作，保留原作者版权声明。仅用于自己控制的账号。
