# Contributing / 参与贡献

Read [BUILDING.md](BUILDING.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) first. Project-wide licensing has not been selected yet; please resolve contribution and redistribution terms with the maintainer before submitting substantial code. Publicly accessible source is not, by itself, an unrestricted reuse license.

For bug reports, include the application version, resource type, public character/skin identifier, reproduction steps and relevant error text. Remove local account names, personal paths, tokens and browsing history. Do not attach extracted game models, voices or client bundles. Prefer a minimal, original synthetic example when possible.

Keep pull requests focused. Describe the behavior before/after and relevant validation. Never describe a resource name or a reference viewer's behavior as confirmed game behavior without evidence. Do not silently modify source game files. UI controls should reflect the current resource type.

Basic checks (Windows and .NET 10 SDK):

```powershell
dotnet build src/Host/AzurLaneWallpaper.csproj -c Release
dotnet build create/ReleaseBuilder/ReleaseBuilder.csproj -c Release
dotnet run --project tests/Naming/Naming.csproj -c Release
node tests/frontend.mjs
```

请先阅读构建说明和第三方声明。项目自身的开源许可证尚未确定，大规模提交代码前请与维护者明确贡献和授权条款。

反馈问题时提供版本、资源类型、公开角色/皮肤 ID、复现步骤及错误文本；删除私人路径、账号、密钥和历史记录，不上传解包模型、语音或游戏客户端资源包。尽量使用自己制作的最小示例。

每个修改保持范围清楚，说明前后行为与验证结果。不要把资源命名或参考 Viewer 的表现直接称为官方行为，不擅自改写原始游戏资源，并按对象类型展示功能。
