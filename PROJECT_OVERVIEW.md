# Project overview / 项目概览

Current release: **1.2.2** (2026-12-19). This document describes the public source layout and implemented boundaries. It is not the private development log or a permission to redistribute game content.

## Purpose

AzurLane Wallpaper is a Windows x64 browser and export application for image sets, Spine animations and interactive Live2D resources associated with Azur Lane. It can run independently; external Lively Wallpaper integration receives generated pictures or MP4 files.

The application does not implement game account login, purchases or the entire game. A reference viewer, an animation name or a parameter in a model does not by itself prove that a game interaction has been reproduced.

## Implementation map

| Area | Implementation |
| --- | --- |
| Host | `src/Host/Program.cs`, `AppRuntime.cs`, `Live2DWindow.cs`, `SettingsWindow.cs` |
| Portable paths | `src/Host/PathManager.cs`, `ProductInformation.cs` |
| Library and metadata | `WallpaperLibrary.cs`, `LibrarySnapshots.cs`, `ResourceMetadataStore.cs`, `WikiSkinInfo.cs` |
| Online catalogue and transfers | `OnlineCatalog.cs`, `OnlineDownloads.cs`, `DownloadWorker.cs`, `DownloadFallback.cs`, `OnlineValidation.cs`, `SpineAtlasDependencies.cs` |
| Image composition | `src/Frontend/js/picture.js`, `picture-compositor.js` |
| Live2D | `app.js`, `live2d-renderer.js`, `motion-runner.js`, `interaction-engine.js`, `interaction-config.js`, `interaction-resolver.js`, `drag-controller.js`, `behavior-state.js` |
| Spine | `dynamic.js`, `spine-runtime.js`, `spine-atlas.js`, `spine-animation-bindings.js`, `spine-scene-images.js`, `spine-inspector.js` |
| Framing and pixels | `spine-framing.js`, `spine-pixel-bounds.js`, `spine-pixel-worker.js`, `live2d-export-framing.js` |
| Layers | `layer-inspector.js`, `layer-analysis.js`, `layer-picking.js`; host `LayerGroups.cs`, `LayerAnalysis.cs` |
| Audio and subtitles | `audio-controller.js`, `resource-audio.js`, `subtitles.js`; host `AudioTools.cs`, `AudioMaintenance.cs` |
| Export and jobs | `BackgroundTasks.cs`, `VideoExportWorker.cs`, `VideoExport.cs`, `PictureExport.cs`, `ExportPreview.cs`, `OutputNaming.cs` |
| Experimental super-resolution | `SuperResolution.cs`, `SuperResolutionEngine.cs`, `SuperResolutionPixels.cs`, `SuperResolutionStore.cs` |
| Lively | `ExternalPrograms.cs`, `LivelyIntegration.cs`, `LivelyMedia.cs` |

Paths without a full prefix in the table belong to the indicated Host or Frontend/js directory.

## Resources and downloads

The executable's online workflow obtains already exported data from the community services `data.nagami.moe` and `azlassets.nagami.moe`, using the provider's CN/JP/EN partitions. Optional Wiki metadata is fetched from Azur Lane BWiki. It does not contain a general official-client Unity bundle extraction pipeline.

Users may instead scan or import compatible local resource folders. Downloads produce a reviewable plan, match local identity, inspect dependencies and transfer into staging. Actual atlas page names control Spine texture references. File headers, JSON, path boundaries, references and actual skeleton versions are checked before committing the managed directory. Receipts record local hashes and actual sources. These checks establish local integrity, not official authorization.

Configurable fallback retries a complete package from another available region after HTTP/network errors. It does not substitute arbitrary foreign-region files into the previous model. Existing objects are only rebound after successful validation. Downloads can be paused/retried; exports interrupted by application exit must be queued again.

There is no binary automatic updater or scheduled automatic replacement of all owned models. The update action opens the configured permanent update page. Users can refresh the catalogue or request repairs.

## Personal storage

```text
root/
  app-settings.json       Defaults, naming, personalization and download policy
  library.json            Object index and resource references
  favorites.json          Favorite folders and membership
  performance.json        Bounded concurrency and history settings
  wallpaper-tools.json    Thumbnail format, visibility rules and card fields
  fonts/                  User fonts
  catalog/                Per-object records
  metadata/               Resource metadata, Wiki records and palettes
  data/imports/           Managed imports
  data/downloads/         CN and International downloads
  data/repairs/           Managed replacement resources
  data/supplements/       Supplemental voice/dialogue data
  network/                Catalogue, transfer jobs, staging and revisions
  tasks/                  Background task history
  cache/                  Previews, framing, analysis and WebView2 user data
  Screenshots/            Default image output
  Video/                  Default video output
```

This personal directory is never source repository content. External scans retain external references; managed imports copy resources. User-confirmed audio maintenance can modify selected audio files/manifests, so source files are not globally read-only under every feature.

## Rendering and export

- Images are composed in Canvas2D using declared layers, tiles and expression placement. PNG, WebP and JPG exports use libvips; all expression variants can be generated.
- Live2D uses separately supplied PixiJS, pixi-live2d-display and Cubism Core. Resource-based state, priority, hit areas, drags, thresholds, snapping and motion transitions drive supported interactions. The optional external judgement session is not a complete implementation of every mini-game.
- Spine selects a separately supplied 3.8 or 4.3 runtime using the actual file data. Multiple rigs and authored external images share view/layer/export logic. Versions4.0–4.2 are not currently supported.
- Video export renders in a separate worker and sends frames to FFmpeg. MP4 has no alpha channel; transparent content uses a matte or configured background. Live2D entrance/current-state/layer settings and cycle adjustments are separate options.
- Framing is sampled and cached. Special effects or incomplete source data may still need manual framing or verified supplements. Particles and special materials are not universally reproduced.

The WPF host moves full-catalogue inspection/serialization to background work. Spine pixel bounds use a transferred-buffer Web Worker. Concurrency is bounded; WebView2 and video encoding already use their own processes. This is not a guarantee of a fixed frame rate on all hardware.

## Source publication boundaries

- No game samples, private `root`, extracted bundles, fonts, historical chats or internal development documents are included.
- Vendor/runtime binaries are supplied locally under their respective terms. The component inventory and notices are public; the binaries are ignored.
- The source host and release tool compile independently of model fixtures. Runtime playback requires separately obtained dependencies.
- Tests in this repository use original synthetic data and naming/pixel logic; they are not a comprehensive game-resource compatibility suite.
- Portable packaging exists. An installer, cross-platform host and native ARM64 release are not implemented.
- Project-wide licensing, SDK publication eligibility, community data reuse terms and a full Windows/GPU support matrix remain to be confirmed. No license has been invented on the maintainer's behalf.

See [README.en.md](README.en.md), [BUILDING.md](BUILDING.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## 中文摘要

项目以.NET10 / WPF为Windows宿主，WebView2承载HTML/CSS/JavaScript。图片集使用Canvas2D，Live2D使用Pixi/Cubism，Spine按实际数据选择3.8或4.3运行时。资源库、图层、配音字幕、色系、预览、后台导出与Lively媒体交接均有实际实现。

在线下载取自社区已经导出的CN/JP/EN资源；并非EXE内置官方客户端通用解包。下载先核对本地对象及完整依赖，暂存、校验后提交；失败回退使用整套来源清单。用户也可提供本地兼容目录。

不保证所有角色交互和游戏效果完整一致；未支持Spine4.0–4.2，没有安装器、自动程序升级、通用视频文件库或透明视频输出。授权及最低硬件范围尚待确认。

此公开目录从1.2.1开始，保留源码、可公开配置、基础测试、构建说明与原创配图；不带原项目私人开发记录、游戏样本、个人运行目录或第三方运行库二进制。具体依赖和分发边界以第三方声明为准。
