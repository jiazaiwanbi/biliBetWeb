# 浏览器扩展安装包

当前版本 **1.0.1** 修复系统时间偏差影响五角星倒计时的问题。

- [ZIP 安装包（推荐）](biliBetWeb-extension-v1.0.1.zip)
- [CRX3 安装包](biliBetWeb-extension-v1.0.1.crx)
- [SHA256 校验值](SHA256SUMS.txt)
- [完整安装说明与权限说明](../extension/README.md)

Windows Chrome 对商店外 CRX 有安装限制。推荐下载 ZIP，解压到长期保留的文件夹，在 `chrome://extensions` 开启“开发者模式”并选择“加载已解压的扩展程序”。Edge 使用 `edge://extensions` 的相同功能。

安装前停用同类预言油猴脚本，安装后登录 B 站并刷新直播间。没有预言记录的直播间不显示入口。

两个包均由仓库里的 `npm run package:extension` 构建。签名私钥不在本仓库和安装包内；解压目录不包含 Cookie、Token 或其他账号凭据。
