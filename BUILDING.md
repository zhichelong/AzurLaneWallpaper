# Build and run / 构建与运行

The repository contains application source, not a complete runtime bundle. It deliberately excludes game resources, personal data and vendor/runtime binaries. Read the dependency terms before obtaining, integrating or redistributing them. Compilation alone does not establish redistribution permission.

## Source checks

Windows x64 and **.NET SDK 10.0.404** (see `global.json`) are used for the current baseline. Node.js 22 or later runs the resource-free JavaScript tests. PowerShell is used for packaging; GCC and windres are needed only for the small native launcher.

```powershell
dotnet build src/Host/AzurLaneWallpaper.csproj -c Release
dotnet build create/ReleaseBuilder/ReleaseBuilder.csproj -c Release
dotnet run --project tests/Naming/Naming.csproj -c Release
node tests/frontend.mjs
```

The host and test projects can compile without model files or vendor bundles. Playback and media export require the dependencies below. The CI workflow only compiles and runs resource-free checks; it does not download game assets, build a distributable archive or publish releases.

## Local runtime dependencies

Provide these files locally, under their applicable terms:

```text
vendor/
  pixi.min.js
  cubism4.min.js
  live2dcubismcore.min.js
  spine-webgl-3.8.js
  spine-webgl-4.3.mjs
  spine-4.3-LICENSE.txt
Runtime/
  FFmpeg/bin/ffmpeg.exe
  FFmpeg/bin/ffprobe.exe
  Vips/bin/vips.exe
  Vgmstream/vgmstream-cli.exe
  ...their required DLLs and license files
```

Exact baseline versions, component links and known licensing questions are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and [third-party/dependencies.json](third-party/dependencies.json). Original game assets are not dependencies that should be committed to this repository.

If you already have a complete portable application and are entitled to use its dependencies, the following explicit local import copies only selected vendor files and tool directories. It does not copy `root`, game resources, fonts, settings or browser user data:

```powershell
.\create\import-dependencies.ps1 -SourcePortable 'C:\Tools\AzurLaneWallpaper'
```

`vendor/` and `Runtime/` remain Git-ignored. WebView2 is supplied separately at build time. The import helper does not download dependencies and does not grant permission to redistribute them.

## Portable layout

Obtain an extracted **x64 WebView2 Fixed Version Runtime** and a MinGW compiler, then build into a new directory:

```powershell
.\create\build-portable.ps1 `
  -WebView2 'C:\Tools\WebView2Fixed' `
  -Gcc 'C:\Tools\mingw64\bin\gcc.exe' `
  -Output '.\dist\portable'
```

Before the portable build, obtain the standalone `7zr.exe` and place it in `create/tools/`. The build bundles it with the separate updater for unpacking verified updates.

The output includes the host's self-contained .NET runtime, the frontend, media tools, the supplied WebView2 runtime and license notices. No game models or user `root` are added. Keep `dependencies/` beside `AzurLaneWallpaper.exe`; copying only the EXE is insufficient.

For a 7z archive, obtain the appropriate standalone `7zr.exe` under its applicable terms and put it in `create/tools/`. The built `create/ReleaseBuilder.exe` uses `create/HardCodedInformation.json` and checks the host version. Use its UI or:

```powershell
.\create\ReleaseBuilder.exe --source .\dist\portable --output .\dist\archives --level 5
```

The builder tests the archive and writes a SHA256 file. Review the package contents and redistribution obligations before publishing it. No preapproved full binary release is included in this source repository.

## 中文说明

仓库以 **1.2.1** 为起点，不含游戏素材、个人数据、依赖二进制或私人开发记录。C# 工程可以独立编译；实际模型播放、图片转换和视频导出还需按对应条款取得第三方依赖。源码可编译不等于完整程序已获得公开分发授权。

开发检查需要 Windows、.NET SDK 10.0.404 和 Node.js；构建便携目录另需固定版 WebView2、MinGW GCC/windres，以及上面列出的运行依赖。可使用本地依赖导入脚本从有权使用的完整程序目录导入；脚本仅复制明确列出的依赖，不复制 `root`、模型、字体、配置或浏览器资料。

`build-portable.ps1` 要求新的输出目录，避免覆盖现有程序。用户运行完整便携包时无需另装 .NET SDK，不需要 Chrome；桌面交接功能另外需要 Lively。当前没有安装器。

完整包的授权核对与打包内容检查必须在公开 Releases 前完成。项目自身许可证尚未确定，本仓库不擅自提供 MIT/GPL 等项目授权。
