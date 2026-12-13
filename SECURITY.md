# Security / 安全反馈

Do not post credentials, cookies, private resource catalogues, WebView2 user profiles or personal exports in issues or pull requests.

If the repository's private vulnerability reporting feature is available, use it for security-sensitive reports. Otherwise contact the maintainer privately before sharing exploit details. Do not assume that this feature or a dedicated security email is already configured. Current public maintainer contact: **TG @Picture12k**. There is no published response-time guarantee.

The application parses external model, atlas, image and JSON data. Use trusted resources and keep the application and bundled dependencies updated. The development switches `--debug` and `--cdp` expose debugging interfaces; do not enable or expose them on untrusted machines/networks.

The application does not need a GitHub token for normal use. Never put tokens in source, screenshots, logs or build configuration.

请勿在 Issue、PR 或截图中提交密钥、Cookie、个人资源索引、浏览器用户资料或私人导出内容。安全问题优先使用仓库已启用的私密漏洞反馈；未启用时先私下联系维护者，再提供敏感细节。当前公开联系入口为 **TG @Picture12k**，没有承诺固定响应时限。

普通使用不需要 GitHub 密钥。调试参数 `--debug`、`--cdp` 只适用于受控开发环境。
