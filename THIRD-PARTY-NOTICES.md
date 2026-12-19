# Third-party components / 第三方组件

The source publication baseline is **1.2.1**. Third-party runtime binaries are **not included** in this repository. The local import/build helpers do not grant permission to redistribute them. Original game resources are not included either.

No project-wide LICENSE has been selected. The license texts below apply to the named third-party components only; they must not be read as a license for all application code. Authorization for an unrestricted complete binary release has not been established by this file.

| Component | Baseline | Source | Terms / local text |
| --- | --- | --- | --- |
| .NET / WPF | .NET 10; SDK 10.0.404 | [dotnet](https://github.com/dotnet/dotnet) | [NET-LICENSE.txt](third-party/licenses/NET-LICENSE.txt); retain component-specific notices in any runtime distribution |
| WebView2 SDK | 1.0.2903.40 | [NuGet package](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) | Microsoft SDK license; verify the actual package terms |
| WebView2 Fixed Runtime | 158.0.4370.61 | [Microsoft distribution guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) | Microsoft runtime redistribution terms; not represented as MIT |
| PixiJS | 6.5.10 | [pixijs](https://github.com/pixijs/pixijs) | MIT; [notice](third-party/licenses/PixiJS-LICENSE.txt) |
| pixi-live2d-display | 0.4.0 | [guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display) | MIT for the adapter; [notice](third-party/licenses/pixi-live2d-display-LICENSE.txt). Embedded Cubism code has separate terms |
| Live2D Cubism Core / Framework | Core exact version not confirmed | [Cubism SDK](https://www.live2d.com/en/sdk/about/), [publication terms](https://www.live2d.com/en/sdk/license/) | [Core notice](third-party/licenses/Live2D-Core-NOTICE.txt); proprietary SDK and publication/expandable-application requirements need confirmation |
| Spine 3.8 runtime | 3.8 | [spine-runtimes](https://github.com/EsotericSoftware/spine-runtimes) | [2019 runtime agreement](third-party/licenses/Spine-3.8-LICENSE.txt); not MIT |
| Spine WebGL 4.3 | package 4.3.13 | [npm package](https://www.npmjs.com/package/@esotericsoftware/spine-webgl) | [bundled 2025 agreement](third-party/licenses/spine-4.3-LICENSE.txt); integration/publication eligibility needs confirmation |
| FFmpeg / ffprobe | 8.1.2 full shared build | [Gyan builds](https://www.gyan.dev/ffmpeg/builds/), [FFmpeg](https://ffmpeg.org/) | The development baseline is **GPL v3**, not an LGPL-only build; [GPL text](third-party/licenses/FFmpeg-GPL-3.0.txt). Verify corresponding source, build and external-library obligations |
| libvips | 8.18.3 | [libvips](https://github.com/libvips/libvips), [Windows recipes](https://github.com/libvips/build-win64-mxe) | LGPL-2.1-or-later; [text](third-party/licenses/libvips-LGPL-2.1.txt). Dependencies have their own terms |
| vgmstream | r2168 | [vgmstream](https://github.com/vgmstream/vgmstream), [r2168 release](https://github.com/vgmstream/vgmstream/releases/tag/r2168) | [COPYING](third-party/licenses/vgmstream-COPYING.txt); accompanying codec DLLs require their own review |
| Standalone 7zr | exact baseline version not confirmed | [7-Zip](https://www.7-zip.org/) | Standalone 7zr has public-domain distribution; verify the exact artifact and accompanying notices before shipping |
| Lively Wallpaper | optional external application | [Lively](https://github.com/rocksdanister/lively) | Not bundled or implemented by this repository; used for media handoff |

Dependency hashes in [third-party/dependencies.json](third-party/dependencies.json) identify the existing baseline files. They establish identity, **not** a license or official approval. This repository does not automatically download restricted SDKs or game assets during CI.

## Artwork, data and services

- Azur Lane game models, textures, illustrations, voices, dialogue and other game content belong to their respective rights holders. This project is not affiliated with or endorsed by them.
- Community downloads use `data.nagami.moe` and `azlassets.nagami.moe`. Optional metadata uses Azur Lane BWiki. Service access does not establish permission to redistribute content; API/data reuse terms remain to be confirmed with the relevant maintainers/rights holders.
- `media/` contains original geometric SVG artwork and application screenshots generated with that original content. It does not contain game screenshots or extracted models. The geometric application icon was created for this source directory.
- Fonts, music and resource files supplied by users are not included and retain their own terms.

## 中文说明

仓库不包含上述运行库二进制、游戏素材或个人资源目录。第三方许可文本只适用于对应组件，不为整个程序提供统一授权；没有擅自创建项目 MIT、GPL 或其他 LICENSE。

公开完整便携包前，仍需核对 Live2D Core/Framework 的实际版本和发布/可扩展应用许可、Spine 集成及编辑器授权、FFmpeg GPL 构建与相应源码要求、libvips/vgmstream 所带 DLL、WebView2 的分发条件，以及游戏资源和社区数据的使用范围。保留 NOTICE 并不自动完成这些义务。

## Optional Real-ESRGAN extension

Super-resolution engines and weights are downloaded or supplied separately, not included in this source repository. Real-ESRGAN uses BSD-3-Clause; its ncnn Vulkan implementation uses MIT (including the upstream realsr notice); downloaded packages must retain their notices. Python installations additionally obtain PyTorch, torchvision, BasicSR, OpenCV, NumPy and their dependencies under their own terms. Model files and backend formats are listed in `src/Host/SuperResolutionEngine.cs`. Sources: https://github.com/xinntao/Real-ESRGAN and https://github.com/xinntao/Real-ESRGAN-ncnn-vulkan.
