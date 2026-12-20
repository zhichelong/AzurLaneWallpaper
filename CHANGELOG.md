# Changelog / 更新记录

## 1.2.3 — 2026-12-19

- 恢复早期版本的更新日志，设置/更新日志支持选择单个版本或查看全部版本。
  Restored earlier release notes and added individual-version and all-version views in Settings / Update History.
- 修复诺曼底姿态 50 的丝袜开关与左右穿袜状态冲突，以及直接选择默认姿势误播脱袜转场的问题。普通姿态切换保留手动选择。
  Fixed Normandie’s stocking switch in pose 50 and an incorrect undressing transition when selecting the default pose. Normal pose changes retain the manual selection.
- 修复图片集超分把表情预览图和缩略图当作必需源文件的问题；按原始图层和表情贴图生成增强版本。
  Fixed image-set super-resolution treating expression previews and thumbnails as required files. Enhanced versions use the original layer and expression textures.
- 屏幕页新增「定位到画面中心」，保留当前缩放和适配方式。
  Added a display centering button that preserves the current zoom and fit.
- 图片集放大时直接绘制当前可见区域的原始或超分贴图，修复放大后细节模糊。超大「原始」尺寸改用分块导出，保留完整宽高。
  Image-set zoom now samples source or enhanced textures directly into the visible area. Oversized native exports use tiles to preserve full dimensions.
- 壁纸新增混合收录时间分组，日期可按多日、多月或多年合并成区间，列表和页码栏显示总组数和组序号。
  Added combined release-date grouping, with configurable day, month and year ranges, group totals and numbered headings.
- 混合收录时间优先显示改造皮肤的改造实装日期。卡片支持混合日期与改造实装日期，并可按来源设置日期颜色。
  Combined release date prefers the retrofit date for retrofit skins. Cards support combined and retrofit dates with source-specific colors.
- Wiki 角色筛选改为侧边浮层，按内容自适应高度。
  Wiki character filters now open in a side panel sized to their content.
- 点击使用壁纸时可立即显示流动描边，等待加载成功或失败后结束。设置 / 辅助可关闭，设置 / 个性化可调整描边颜色。
  The Use button shows an animated outline until wallpaper loading completes. Toggle it in Assistance and customize colors in Personalization.
- 在线目录刷新记录取消数量上限，可清理新增 0 项的成功记录。
  Online refresh history has no entry limit. Successful refreshes with zero additions can be cleared.
- 设置 / 个性化新增壁纸卡片描边，可按舰船稀有度或壁纸色系取色，支持纯色、渐变、流动和多颜色自定义。
  Added wallpaper card outlines in Personalization, with rarity or wallpaper palette colors, solid, gradient and flowing styles, and custom color stops.
- 稀有度分组和卡片稀有度字段按改造皮肤的改造后稀有度显示。
  Retrofit skins use the upgraded rarity in wallpaper groups and card fields.
- 壁纸分组列表支持上一组、下一组及按组序号跨页跳转。
  Grouped wallpaper lists support jumping to the previous, next or numbered group across pages.
- 修复卡片流动描边角度没有应用到实际边框的问题，增强移动高光的可见度。
  Flowing card outlines now display the rotating gradient and a more visible highlight.
- 修复诺曼底的丝袜状态被姿态 1 和姿态 48 的固定动画参数覆盖的问题。姿态过渡 35 保留换装动作，并在结束后同步实际丝袜状态。
  Fixed Normandie’s idle poses 1 and 48 overriding stocking settings. Pose transition 35 preserves its outfit animation and applies the resulting state on completion.
- 修复诺曼底在姿态 50 用 Drag1 关闭丝袜后，经 Idle51 返回姿态 1 再打开设置时被固定动画参数覆盖的问题，保留真实换装过渡。
  Fixed Normandie’s Drag1 setting being overwritten when leaving pose 50 through Idle51 and reopening the panel. Authored outfit-change transitions still play.
- 诺曼底使用 Drag1 后，所有姿态和过渡保留手动丝袜状态，修复过渡 8 闪现、过渡 35 改写设置以及返回设置面板后状态不一致的问题。
  Once Normandie’s Drag1 switch is used, poses and transitions preserve the manual stocking setting. Fixed flashing in transition 8 and transition 35 overwriting the selection.
- Live2D 手动开关改用可复用的交互配置，统一处理动作过渡、关联拖动、物理和导出状态。诺曼底的丝袜开关通过配置接入。
  Live2D manual switches use reusable interaction profiles across transitions, linked drags, physics and export state. Normandie’s stocking switch now uses a profile.
- 动态壁纸支持在动作上叠加切换表情，当前帧图片和视频导出沿用所选表情。静态动作与表情动作新增右键导出图片。
  Spine wallpapers support expression overlays during playback, with the selected expression carried into images and video. Static and expression clips support image export from their context menu.
- 修复 Spine 3.8 切换表情附件时继承不兼容的网格变形，导致诺曼底等壁纸的五官消失。播放静态姿态或独立表情动作时禁用表情叠加控件。
  Fix disappearing facial features when Spine 3.8 expression attachments inherit incompatible mesh deformation. Expression controls are disabled during standalone still poses and expression clips.
- 补全英文和日文的 1.0.1 更新日志、设置说明、导出与超分、图层和背景识别。角色资料与筛选使用游戏术语，下载列表按界面语言显示角色和换装名称。
  Complete English and Japanese localization for the 1.0.1 release notes, settings descriptions, export, super resolution, layers and background detection. Localize game terms in character details and filters, and use the interface language for download titles.

## 1.2.2 — 2026-12-19

**实验性功能 · 超分**

Real-ESRGAN 支持生成、切换增强贴图、批量处理外部图片及导出联动。引擎和模型按需安装，效果和显存占用因资源和设备而异。

**Experimental · Super-resolution**

Real-ESRGAN supports enhanced texture variants, external image batches and export integration. Engines and models are installed on demand. Results and VRAM use vary by resource and device.

- 点击下载后，文件获取、校验和安装由独立进程执行；支持并行、暂停、重试和多来源。
  Downloads, validation and installation run in separate processes, with parallel jobs, pause, retry and per-item servers.
- 壁纸目录新增刷新记录和新增对象列表，支持单项补资料、角色收藏、搜索清空和黑名单。
  Catalogue refresh history, newly discovered items, per-item metadata refresh, character favorites, search clearing and blacklist fixes.
- 壁纸新增角色编号、角色实装时间和混合收录时间排序，以及编号类别、稀有度与阵营分组。
  New sorting by character number, character debut and combined release date; grouping by number family, rarity and faction.
- 筛选、分组和排序菜单支持内部滚动，设置中可调最大高度；补齐资料对齐和未下载对象的详情。
  Scrollable wallpaper menus with configurable height, aligned character metadata and click-to-open details for undownloaded items.
- 收藏按钮立即反馈；修复诺曼底姿态 50 入场时丝袜开关点击被忽略的问题。
  Immediate favorite feedback and a fix for Normandie’s stocking toggle during the entrance to pose 50.
- 修复 Live2D 放大插值设置和 Spine 3.8 超分纹理重新进入时 UV 错位。
  Fixed Live2D magnification interpolation and Spine 3.8 UV alignment when reloading super-resolution textures.
- 设置/关于新增 GitHub 入口。
  Added GitHub links to Settings / About.

关闭程序，将更新包解压到现有 **1.2.1 Windows x64 便携版**目录，覆盖同名程序文件，保留完整的 `root/` 和 `dependencies/`。首次使用可先解压 [1.2.1 基础包](https://github.com/zhichelong/AzurLaneWallpaper/releases/tag/v1.2.1)，再覆盖更新包。

Close the app and extract this update into the existing **1.2.1 Windows x64 portable** folder. Replace matching app files and keep `root/` and `dependencies/`. For a fresh setup, extract the [1.2.1 base package](https://github.com/zhichelong/AzurLaneWallpaper/releases/tag/v1.2.1) first.

## 1.2.1 — 2026-12-13

First source publication baseline. Earlier private development history is not included.

- Browse and manage image sets, Spine animations and interactive Live2D models.
- Resource-aware layers, previews, palettes, audio, subtitles and exports.
- Background task queues, portable data storage and Lively media integration.
- Collapsible default/export settings and configurable download source fallback.
- JSON/binary skeleton detection, Spine 3.8/4.3 rendering and atlas dependencies.
- Background catalogue serialization and worker-based framing analysis.

首次源码公开准备基线，从 **1.2.1** 开始记录，不包含此前私人开发历史。

- 统一管理图片集、Spine 动态壁纸和交互 Live2D。
- 按资源类型提供图层、预览、色系、音频、字幕和导出功能。
- 后台任务队列、便携数据目录和 Lively 媒体交接。
- 默认设置与导出分类折叠、下载来源回退。
- 自动识别 JSON/二进制骨骼，支持 Spine 3.8/4.3 及实际图集依赖。
- 列表状态后台序列化及 Worker 画幅分析。
