# Changelog / 更新记录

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
