# Changelog / 更新记录

## 1.3.2 — 2027-01-02

- 修复 Live2D 变量跳转遇到互相遮挡的互动菜单时无法显示目标指导框的问题。索引记录经过验证的关闭步骤，跳转时可先收起挡住入口的菜单。
  Fixed Live2D variable jumps that could not reveal the target guide when another interaction menu was open. The index records verified steps for closing the blocking menu before opening the target.
- Live2D 变量页按索引显示有可点击指导框的 0 / 1 开关。索引也记录由场景内开关展开的菜单，右键跳转可打开目标指导框所在的菜单。变量页、卡片详情和排序使用同一份索引。
  The Live2D Variables page uses the interaction index to list 0/1 switches with a clickable guide. The index includes menus opened by in-scene switches, and jumping to a guide can open its menu. The variable list, card details, and sorting use the same index.
- Live2D 与 Spine 动态壁纸支持「导出为web...」。可生成普通 Web 目录、Lively ZIP 或 Wallpaper Engine 项目，壁纸右上角提供播放与互动控制。
  Live2D and Spine wallpapers can be exported to a Standard Web folder, Lively ZIP, or Wallpaper Engine project. A corner menu controls playback and interaction.
- 工具／特殊新增详情浮层。按 Tab 显示或隐藏。项目目录默认排在左上角，信息自动折行，可拖动排序并单独设置换行、显示状态、文字颜色和字号。
  Tools → Special adds a details overlay. Press Tab to toggle it. Fields wrap from the top left, starting with the project folder. Drag to reorder and adjust each field’s line break, visibility, color and size.
- 那不勒斯「误入纯白迷途」的衣装、白丝和猫耳开关不再被姿态过渡动画覆盖，猫耳默认关闭。
  Napoli’s pose transitions preserve the outfit, stocking and cat ear switches. Cat ears start off.
- 工具／变量可查看与指导框关联的 0 / 1 开关，支持直接切换。通过右键菜单可编辑备注或跳转到能操作该指导框的姿态。
  Tools → Variables lists guide-linked 0/1 switches. Right-click a row to edit its note or jump to a pose where its interaction is available.
- Web 导出可独立勾选中文、日文、英文字幕与角色语音，缺少所选资源时先尝试下载。Wallpaper Engine 可隐藏或移动设置按钮。
  Web export lets you select Chinese, Japanese, and English subtitles and character voice independently. Missing assets are downloaded when available. Wallpaper Engine can hide or move the settings button.
- Wallpaper Engine 项目的自定义面板和壁纸内菜单跟随宿主语言，支持中英日文，包含姿态与动作名称。
  Wallpaper Engine properties and the wallpaper menu follow the host language, including pose and action labels in Chinese, English, and Japanese.
- Web 导出可读取整数帧率，项目目录和 Lively ZIP 按命名模板生成。扩展右上角菜单及 Wallpaper Engine 的画面、动画、语音、字幕和关于设置。
  Web export accepts integer frame rates and uses naming templates for project folders and Lively ZIPs. The corner menu and Wallpaper Engine properties include more controls.
- Live2D 姿态切换时暂停绘制指导框，过渡完成后按目标姿态恢复显示。
  Live2D interaction guides hide during pose transitions and return once the new pose is ready.
- 修复 Live2D 侧倾姿态的鼠标注视方向，以及普通触摸被动作中的固定参数意外切换衣装的问题。修复连续切换下载与修复清单时的卡住，下载开始时重置计数，并仅在实际复用文件时显示复用量。
  Corrected mouse tracking in tilted Live2D poses and kept outfit switches stable during ordinary touch animations. Fixed switching between download and repair plans, reset the counters at download start, and show reuse only when files are reused.
- 修复直接选择 Live2D 姿态时，入场动画覆盖全局服饰开关的问题。保留已有开关状态及关联拖动，实际换装交互继续按资源规则执行。
  Selecting a Live2D pose now preserves persistent outfit switches and linked drags during the entrance animation. Authored outfit interactions still follow the resource rules.
- Web 壁纸导出标记为「测试」。普通 Web 项目自带 Windows 启动脚本，解压后可独立在浏览器中运行。
  Web wallpaper export is marked Test. Standalone Web projects include a Windows browser launcher.
- 壁纸主索引存储便携相对路径。壁纸／添加仅列出用户手动引用的外部目录，可通过「修复索引」清理旧登记。
  The wallpaper index uses portable paths. Wallpaper / Add lists user-referenced folders and can repair legacy index entries.
- 工具／音频可迁移程序管理的角色语音。相同录音共用一份文件，保留不同来源、配音选项及字幕映射。
  Tools / Audio can migrate managed character voices. Identical recordings share a file while keeping source, voice variant and subtitle mappings.
- 修复设置、筛选和详情中的自定义光标、滚动条与数字步进按钮，并补齐英文和日文词条。
  Fixed custom cursors, scrollbars and numeric controls in settings, filters and details, and expanded English and Japanese localization.

## 1.3.1 — 2026-12-29

- 启动后自动检查 GitHub 发行版，支持后台下载、安装并重启。设置 / 关于可手动检查，设置 / 资源可删除旧安装包。点击安装后才会解压。
  Checks GitHub releases at startup and supports downloading, installing and restarting. Check manually in Settings / About and delete old packages in Settings / Resources. Packages are extracted during installation.
- 设置 / 个性化新增鼠标方案。可拖入包含 .cur 或 .ani 的 ZIP 或文件夹自动安装，并切换、重命名和删除已安装方案。默认使用系统光标。
  Settings / Personalization now supports cursor schemes. Drop a ZIP or folder containing .cur or .ani files to install it, then switch, rename or delete installed schemes. The system cursor is the default.
- 程序默认使用海浪 A 图标。设置 / 个性化可切换回旧版双波浪，并创建或更新程序快捷方式。
  The Wave A icon is now the default. Settings / Personalization can switch back to the classic double wave and create or update app shortcuts.
- 修复重新下载或修复壁纸后，旧版贴图可能与新版骨骼、图集混用，导致空想等动态壁纸画面错位的问题。
  Fixed mismatched textures after redownloading or repairing a wallpaper, which could scramble Spine wallpapers such as Le Fantasque.
- 修复滚轮缩放后壁纸位置超过 ±1000% 时，拖动画面会跳到边界的问题。位置滑条可显示并调整实际偏移。
  Fixed wallpaper panning jumping to the old boundary when the wheel zoom pushed offsets beyond ±1000%. Position sliders now show and adjust the actual offsets.
- 修复设置 / 字体保存字幕字体后切换壁纸恢复默认的问题。当前壁纸的详细资料支持独立滚动。
  Fixed the saved subtitle font reverting when switching wallpapers. Current wallpaper details now scroll independently.
- 修复没有新版本时顶栏仍显示更新按钮的问题。GitHub API 限流时使用公开发行页继续检查。
  Fixed the update button appearing with no newer release. Update checks use the public releases page when the GitHub API is rate-limited.
- 命名新增角色编号、阵营、稀有度、舰种、角色分类和角色首次实装日期，可用于预览、导出文件名和文件夹名。
  Added naming tokens for character number, faction, rarity, hull type, classification, and first release date. They work in previews and in exported filenames and folders.
- 设置 / 命名的基础命令按用途分组，可独立滚动查看。新增 /{type_wallpaper}，按界面语言输出壁纸类型，也可用 _cn、_en、_jp 固定语言。
  Base naming tokens are grouped in a scrollable list. /{type_wallpaper} uses the interface language for the wallpaper type. Append _cn, _en, or _jp to specify a language.
- 修复自定义光标在拖动壁纸、操作下拉选项和拖动设置页右侧滚动条时停止跟随或切回系统光标的问题。
  Fixed custom cursors freezing or reverting to the system cursor while panning wallpaper, using drop-down options, or dragging the main Settings scrollbar.
- 自定义光标跟随 Windows 指针大小和显示缩放，点击热点随图像等比缩放。
  Custom cursors now follow the Windows pointer size and display scaling, with hotspots scaled to match.
- 修复壁纸 / 收藏无法把「收藏时间」保存为默认排序的问题，收藏页可单独设置默认排序。
  Fixed saving favorite time as the default sort on Wallpaper / Favorites, which now has its own sort default.
- 动画 / 姿态新增当前播放进度条，实时显示百分比并支持拖动定位。暂停时拖动保持暂停。
  Animation / Poses now shows live playback progress with a draggable percentage slider. Seeking while paused keeps playback paused.
- 修复 Live2D 小型头像框因遮罩分辨率过低而出现的漏底、白边和锯齿。播放、缩略图和导出使用同一套修正。
  Fixed bleed-through, halos and jagged edges on small Live2D portrait frames caused by low-resolution clipping masks. The fix applies to playback, thumbnails and exports.
- 修复 Live2D 独立服饰开关被姿态切换重置的问题。马克斯·殷麦曼在姿态 36 切换 Drag30、Drag31、Drag32 后，经 Idle45 返回待机仍保留各自的手动选择。
  Fixed Live2D pose transitions resetting independent outfit toggles. Max Immelmann retains each manual Drag30, Drag31 and Drag32 setting when returning from pose 36 through Idle45.

## 1.3.0 — 2026-12-26

- 更新日志支持关键词搜索。选择单个版本时搜索该版本的条目，选择全部版本时搜索全部条目。
  Update history supports keyword search. Search the selected version or choose All versions to search the entire history.
- 将 Live2D 动画 / 流程与探索地图标记为实验性功能。
  Marked Live2D Flow and the exploration map as experimental.
- 补全个性化预览、壁纸色系说明、任务标题、补充资料、刷新历史和收藏时间的英文与日文。已有壁纸在刷新目录后可显示同一换装新补齐的多语言名称。
  Complete localization for personalization previews, wallpaper palettes, task titles, metadata updates, catalogue history and favorite dates. Existing wallpapers can display newly available outfit names after a catalogue refresh.
- 已有程序下载的背景音乐时，音频 / 基本隐藏「下载背景音乐」入口。
  Audio / Basic hides the background music download shortcut when downloaded background music is already installed.
- 壁纸右键菜单新增「清除...」，可分别移除程序管理的音频、字幕、实际画面缩略图、角色资料、使用记录、壁纸本体及色系。删除本体后保留卡片，支持重新下载。
  The wallpaper context menu can clear app-managed voices, subtitles, rendered previews, metadata, usage history, resource files and palettes separately. Removing the resource files keeps the card and its download action.
- 壁纸收藏记录新增收藏时间，收藏页可按时间排序。原有未记录时间的收藏显示为未知。
  Wallpaper favorites record when an item was added and can be sorted by favorite time. Older favorites with no recorded time are shown as unknown.
- 新增合并工具。工具 / 壁纸将 CN 独有壁纸迁到 International，遇到同名壁纸保留 International 并移除 CN 对象；工具 / 音频可合并同一角色的重复配音。
  Wallpaper Tools moves CN-only wallpapers to International and removes CN copies when International already has the same wallpaper. Audio Tools merges identical downloaded voices for the same character.
- 壁纸下载统一使用 International，取消同时保存中国服务器副本的选项，并保留 JP / EN / CN 来源选择及失败回退。
  Wallpapers download to International regardless of source. JP, EN and CN remain selectable, with fallback on failure.
- 修复旧版本保存的壁纸音乐选择为空时，设置全局默认背景音乐后仍无声的问题；旧版空值改为跟随默认，壁纸显式选择“关闭”继续保留。
  Fix wallpapers whose music selection was saved as empty by older builds staying silent after a global default track was set; legacy empty values now follow the default while explicit Off is preserved.
- 新增《港区》官方资源在线下载：按 JP / EN / CN 各服主清单定位 cue/bgm-main.b，从对应 CDN 下载并校验后使用 vgmstream 解码为可播放音乐。
  Add online download for the official 港区 (bgm-main) resource: read each server's JP / EN / CN master manifest, fetch cue/bgm-main.b from its own CDN, verify it and decode with vgmstream into playable music.
- 下载成功后自动登记为全局默认背景音乐并播放；保留现有音量、各壁纸独立选曲与关闭背景音乐设置，并支持校验离线复用和损坏修复。
  After download, register the track as the global default background music and start playback while preserving volume, per-wallpaper music choices and mute settings, with verified offline reuse and repair.
- 新增本地单轨 CRI 音频导入和解码，复用背景音乐设置与本地修复流程。
  Decode local single-stream CRI audio using the existing background music and local repair features.
- 移除音乐来源配置按钮。音频下载来源由发布方统一提供，清理已安装的音频后仍可重新获取。
  Remove the music source setup button. A source supplied with the release remains available after the installed audio is cleared.
- 统一背景音乐和角色语音的音量滑条长度。重新下载使用所选服务器，应用成功后清理未被引用的旧音乐副本。
  Align background music and voice volume sliders. Redownload from the selected server and remove superseded copies that are no longer in use.
- 工具 / 音频的《港区》入口可检查已登记的音频，缺少来源时提供按服务器配置的入口。可直接复用已校验的本地副本。
  The Port preset in Tools / Audio checks registered music and lets you configure a missing source for the selected server. Verified local copies can be reused.
- Live2D 动画 / 流程新增探索地图，记录实际浏览过的姿态和动作并缓存预览。点击贝塞尔路线可查看触发条件，支持拖动、缩放、定位、折叠和适配全图。
  Live2D Flow tracks visited poses and actions and caches their previews. Select a Bézier route for its triggers. The map supports panning, zooming, locating the current scene, collapsing branches and fitting the view.
- 三类壁纸新增隐藏黑幕，按贴图 UV 内所有非透明像素是否纯黑检测，支持贴图右键手动标记及贴图 / 黑幕分类预览。
  All wallpaper types can hide black masks detected from every nontransparent pixel inside a texture UV region, with manual context-menu marking and a dedicated texture preview page.
- 工具 / 壁纸新增缩略图忽略黑幕选项，重新生成实际缩略图时应用。
  Tools / Wallpaper can ignore black masks when generating rendered thumbnails.
- Live2D 探索地图改用八方向放射布局，默认显示当前模型的全部已登记节点。可拖动卡片调整位置或恢复自动布局，资源中可确定的路线提前显示。移除迷雾和个性化中的迷雾设置。
  The Live2D map now spreads branches in eight directions and shows all registered nodes on opening. Drag cards to reposition them or reset the automatic layout. Routes defined by the resource appear up front. Fog and its personalization controls have been removed.
- 修复探索地图把只通过热区范围判断的旧记录画成路线的问题。旧记录保留，实际命中核验后再计入连线。详情显示去重后的入线、出线节点数，短分支向相邻节点收拢。
  Correct Live2D route detection by checking hit targets after poses settle. Old entries remain available for verification. The inspector counts distinct incoming and outgoing nodes, and short branches are placed closer to their neighbors.
- 修复姿态过渡卡片缺少入线的问题。有过渡动画的路线按来源姿态、过渡动画和目标姿态连接，并兼容已保存的探索记录。
  Restore incoming links to Live2D transition cards. Routes connect the source pose, transition animation and destination pose, including routes recovered from saved exploration history.
- 修复黑幕误识别为眉毛等不规则贴图。识别时验证矩形轮廓和近黑像素，支持中心镂空的黑幕。
  Check rectangular outlines and near-black pixels when identifying black masks. Rectangular masks with a transparent center are supported, and irregular layers such as eyebrows are excluded.
- 修复动态壁纸缩略图隐藏黑幕后仍沿用原画幅的问题。实际画面缩略图按剩余可见内容重新取景并保持长宽比。
  Reframe rendered Spine thumbnails using the visible content after black masks are hidden, while preserving the aspect ratio.
- 点击寻找贴图可切换简略模式，保留结果列表的滚动位置并高亮当前选择。
  Layer picking now offers a compact mode, preserves the results scroll position and highlights the selected layer.
- 工具 / 音频可导入本地文件并设置默认背景音乐，音频 / 基本移除尚未接入的音效选项。设置 / 字体新增保存当前配置。
  Import local files and set default background music under Tools / Audio. Remove the inactive sound effects control and add a save button under Settings / Fonts.

## 1.2.4 — 2026-12-20

- 修复动态壁纸图集透明边缘的杂色。Spine 播放、贴图预览和导出使用相同的透明度处理。
  Correct discolored atlas edges in Spine playback, layer previews and exports.
- 动态壁纸支持按资源定义点击或拖动交互区域、播放动作与表情，以及显示交互指导框。
  Animated wallpapers support authored click and drag interactions, triggered actions and expressions, and hit-area guides.
- 下载语音可按角色与实际音频来源共用一份文件，保留各换装自己的台词、动作映射与语言。
  Share downloaded voice files by character and source cue while retaining outfit-specific dialogue, action mapping and languages.
- 修复关闭点击互动时交互指导也被隐藏的问题。已下载的同角色对象可按实际语音条目引用本地配音，并读取对应换装的字幕。
  Fix missing Spine guides when pointer interaction is off. Previously downloaded wallpapers can reuse matching local voice clips and load subtitles for the correct outfit.
- 修复动态壁纸动作页的触摸动画一直循环、热区失效和对应语音未播放。动作列表与画面热区统一播放，按骨骼动作事件触发配音与字幕，并在动作结束后返回待机。
  Fix Spine action buttons looping touch animations, blocking hotspots and omitting dialogue. The action list and hotspots now share playback, trigger voice and subtitles at authored animation events, and return to idle.
- 动态壁纸按当前换装清单补齐缺失的单条交互配音。设置同步显示当前表情，防止连点重启动作，并为身份已确认的旧资源补充官方热区和拖动配置。
  Spine interactions fetch missing voice clips from the selected outfit, keep the expression control in sync, prevent rapid retriggers and recover authored hotspots for identified legacy imports.
- 动态壁纸支持来源提供的独立粒子与光效层。屏幕中的「显示特效」默认开启，图片和视频导出沿用该设置。
  Spine wallpapers support separate particle and lighting layers from the source. Show effects is enabled by default under Display and applies to image and video exports.
- 动态壁纸导出新增「应用动态特效」，视频、预览和图片可单独选择是否包含粒子与光效。
  Spine exports can include or omit particle and lighting effects independently for video, preview and images.
- 修复打开壁纸列表和贴图调整页时拖动画面引发的重复重绘。
  Avoid repeated settings page redraws while panning the wallpaper with the library or layer inspector open.
- 优化启动、壁纸索引读写和图层预览，限制图片集缓存中未使用贴图的占用。
  Streamline startup, library index I/O and layer previews, and bound inactive image textures in the cache.
- 工具 / 终端新增系统 CPU、内存、专用显存与程序进程监测。
  Tools / Terminal displays system CPU, RAM, dedicated GPU memory and application processes.
- 动态壁纸只在特效视频有新画面时更新贴图，入场特效播完后释放解码器，关闭特效后释放视频和 GPU 贴图。
  Upload Spine effect textures on new video frames, release the intro decoder after playback, and release effect videos and GPU textures when effects are disabled.
- 设置 / 性能新增「优先使用高性能 GPU」，重启后应用于壁纸播放、预览和导出的 WebView2 进程，并显示当前壁纸的实际 WebGL 显卡。
  Settings / Performance can prefer the high-performance GPU for WebView2 playback, previews, and exports after restart, and shows the GPU rendering the current wallpaper.
- 修复七省 · 秽翼天使等多骨骼动态壁纸因主骨骼文件名与皮肤资源名不同而缺少特效。播放和导出按来源清单匹配主骨骼。
  Restore effects for layered Spine wallpapers such as Archangel of Wings Impure by matching the main skeleton declared by the source for playback and export.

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
