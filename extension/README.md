# biliBetWeb 浏览器扩展

独立的 Chrome / Edge Manifest V3 扩展，使用已有官方 H5 版相同的五角星、倒计时、拖动、历史和全屏显隐。无需油猴，无需填写 Cookie。没有预言记录时隐藏五角星，后台仍会自动检查。

## 安装（Windows 推荐）

1. 解压 `biliBetWeb-extension-v1.0.0.zip` 到一个长期保留的目录。该目录第一层应有 `manifest.json`。
2. Chrome 打开 `chrome://extensions`，Edge 打开 `edge://extensions`。
3. 开启“开发者模式”，点击“加载已解压的扩展程序”，选择上一步目录。
4. **停用原来的预言油猴脚本**，避免两份入口冲突。
5. 在同一个浏览器登录 B 站并刷新直播间，例如 https://live.bilibili.com/1774678 。有预言记录时，五角星会自动出现。

也可以直接加载交付文件夹中的 `biliBetWeb-extension` 目录。加载后请保留这个目录；升级时用新版文件覆盖并在扩展管理页点击“重新加载”，然后刷新直播间。

## CRX 与更新

同时提供使用本地专用开发者密钥签名的 CRX3 文件。**Windows / macOS 的正式版 Chrome 通常不能直接安装商店外的 CRX**，应使用上面的已解压方式。该限制不是扩展文件损坏。商店发布需另行提交审核；此版本没有冒充商店签名、修改浏览器策略或安装自动更新服务。

本地加载不会自动从 GitHub 更新。更新时重复覆盖文件、重新加载和刷新页面。Edge 也可使用“加载解压缩的扩展”方式。

## 使用

- 点击直播间五角星打开官方面板；正在进行的预言显示倒计时，未公布和已公布沿用官方状态。
- 主界面没有记录时隐藏入口；有记录后自动恢复。临时读取失败保留上次确认状态，不显示“连接异常”。
- 全屏与普通窗口分别记住图标位置；全屏闲置时跟随播放器工具栏隐藏。
- 点击浏览器工具栏的扩展图标，可以打开面板、重新加载面板或重置当前模式位置。
- 选项、确认、历史和结算仍由官方 H5 处理，扩展适配官方依赖 App 的弹窗与提示。

## 权限和数据

- `storage`：仅保存全屏与窗口图标位置，保存在本机。
- B 站直播页面：显示入口和官方 H5，在官方页面内适配确认框。
- `api.live.bilibili.com` / `api.bilibili.com`：后台仅允许四类 GET：房间识别、登录账号、时间校准、预言状态。通过浏览器现有登录会话读取，不导出 Cookie。
- 不申请浏览历史、任意网站、Cookie 读取、调试器或下载权限。没有第三方数据收集服务。

## 源码构建

使用 Node.js 22+，无需额外依赖：

```sh
npm run build:extension
npm run test:extension
npm run package:extension
```

默认开发目录为 `dist/biliBetWeb-extension`。打包密钥默认保存在用户目录 `.codex/local-signing/biliBetWeb-extension.pem`，不进入扩展、ZIP、CRX 或代码仓库；请自行备份，后续版本用同一个密钥维持相同扩展 ID。可通过环境变量 `BILIBETWEB_SIGNING_KEY` 指定已有扩展密钥。

构建从 `bilibili-live-prophecy-official.user.js` 提取官方桌面功能；API 读取使用扩展后台，弹窗适配作为打包的 MAIN world 脚本运行，没有 eval 或内联脚本注入。现有油猴脚本保持独立可用。

安装方式参考：https://developer.chrome.com/docs/extensions/how-to/distribute

## 验证范围

扩展相关单元检查与原有检查共 18 项通过，覆盖受限 GET 读取、消息来源验证、登录数据裁剪、窗口与全屏位置隔离、构建及 CRX3 签名和篡改检测。本地浏览器使用模拟 chrome API 和模拟官方接口，验证打包后的内容脚本与官方弹窗适配、取消不提交、确认仅提交一次、历史、网页全屏切换和空记录隐藏。模拟验证不等同于已安装扩展的实测；尚未在用户浏览器中加载，也没有提交真实预言。
