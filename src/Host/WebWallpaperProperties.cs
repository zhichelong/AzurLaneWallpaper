using System.Globalization;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class WebWallpaperProperties(string language)
{
    internal JsonObject Controls { get; } = new();

    internal void Build(LibraryItem item, JsonObject prefs, (double Min, double Max) zoom, string target, ProductInformation product,
        bool hasVoice, string[] subtitleLanguages)
    {
        var live = item.Kind == "live2d";
        var subtitles = prefs["subtitles"] as JsonObject ?? new();
        var background = prefs["background"] as JsonObject ?? new();
        string T(string zh, string en, string ja) => language switch { "en" => en, "ja" => ja, _ => zh };
        int Number(JsonNode? node, double fallback, int min, int max, double factor = 1) =>
            (int)Math.Round(Math.Clamp(AppRuntime.PreferenceNumber(node, fallback) * factor, min, max));
        (string Value, string Label) Option(string id, string zh, string en, string ja) => (id, T(zh, en, ja));

        if (target == "wallpaperEngine")
        {
            Add("menulanguagehelp", "text", T(
                "**界面语言**跟随 Wallpaper Engine。支持 English、中文、日本語。",
                "**Interface language** follows Wallpaper Engine. Supports English, 中文, 日本語.",
                "**表示言語**は Wallpaper Engine に従います。English、中文、日本語に対応。"));
        }
        Add("basic", "title", T("基础", "Basics", "基本"));
        if (target == "wallpaperEngine")
        {
            Toggle("showsettings", T("显示设置按钮", "Show settings button", "設定ボタンを表示"), true);
            Slider("settingsx", T("设置按钮水平位置 (%)", "Settings button X (%)", "設定ボタンの水平位置 (%)"), 100, 0, 100);
            Slider("settingsy", T("设置按钮垂直位置 (%)", "Settings button Y (%)", "設定ボタンの垂直位置 (%)"), 0, 0, 100);
        }
        Toggle("paused", T("暂停", "Pause", "一時停止"), false);
        Toggle("guide", T("开启指导", "Interaction guide", "操作ガイド"), (bool?)prefs["guide"] == true);
        Toggle("interaction", T("互动", "Interaction", "操作"), (bool?)prefs["click"] != false);
        if (live) Toggle("follow", T("鼠标注视", "Follow pointer", "マウス追従"), (bool?)prefs["mouseFollow"] != false);
        Toggle("dragpan", T("画面拖动", "Drag to pan", "ドラッグで移動"), (bool?)prefs["dragPan"] == true);
        if (target != "wallpaperEngine") Toggle("wheelzoom", T("滚轮缩放", "Wheel zoom", "ホイールで拡大"), (bool?)prefs["wheelZoom"] == true);

        Add("view", "title", T("画面", "View", "表示"));
        var scaleMin = Math.Clamp((int)Math.Ceiling(zoom.Min * 100), 1, 100);
        var maxScale = Math.Clamp((int)Math.Floor(zoom.Max * 100), 100, 100000);
        var scale = Number(prefs["scale"], 1, scaleMin, maxScale, 100);
        Slider("scale", T("缩放 (%)", "Scale (%)", "拡大率 (%)"), scale, scaleMin, Math.Min(maxScale, Math.Max(300, scale)));
        foreach (var (axis, label) in new[] { ("x", T("水平位置 (%)", "Horizontal position (%)", "水平位置 (%)")), ("y", T("垂直位置 (%)", "Vertical position (%)", "垂直位置 (%)")) })
        {
            var position = Number(prefs["offsetPercent" + axis.ToUpperInvariant()], 0, -1000000, 1000000);
            var bound = Math.Max(1000, Math.Abs(position));
            Slider("offset" + axis, label, position, -bound, bound);
        }
        var fit = new List<(string, string)>
        {
            Option("contain", "适应窗口", "Contain", "全体を表示"),
            Option("cover", "铺满窗口", "Cover", "画面を覆う"),
            Option("width", "适应宽度", "Fit width", "幅に合わせる"),
            Option("height", "适应高度", "Fit height", "高さに合わせる"),
        };
        if (live) fit.Insert(0, Option("game", "游戏构图", "Game framing", "ゲームの構図"));
        Combo("fit", T("画面适配", "Fit mode", "表示モード"), (string?)prefs["fit"] ?? "", fit);
        if (!live)
            Combo("bounds", T("画面范围", "Framing bounds", "表示範囲"), (string?)prefs["spineBoundsMode"] ?? "",
                [Option("content", "内容范围", "Content", "内容"), Option("visible", "可见范围", "Visible", "可視範囲"),
                 Option("raw", "原始范围", "Raw", "元の範囲"), Option("transparent", "含透明区域", "Include transparency", "透明領域を含む")]);
        Toggle("interpolation", T("缩放插值", "Texture interpolation", "拡大時の補間"), (bool?)prefs["magnificationInterpolation"] != false);
        Toggle("blackmasks", T("隐藏黑色遮罩", "Hide black masks", "黒いマスクを非表示"), (bool?)prefs["hideBlackMasks"] == true);
        Combo("backgroundmode", T("背景模式", "Background mode", "背景モード"), (string?)background["mode"] ?? "",
            [Option("solid", "纯色", "Solid", "単色"), Option("gradient", "渐变", "Gradient", "グラデーション"),
             Option("wallpaper-palette", "壁纸色系", "Wallpaper palette", "壁紙の配色"),
             Option("palette", "自定义色系", "Custom palette", "カスタム配色"), Option("checker", "棋盘格", "Checkerboard", "市松模様")]);
        Color("backgroundcolor", T("背景颜色", "Background color", "背景色"), (string?)background["color"], "263449");
        Color("backgroundcolor2", T("第二背景颜色", "Secondary background color", "第2背景色"), (string?)background["color2"], "65758c");
        Slider("fps", T("帧率上限", "Frame rate limit", "最大フレームレート"), Number(prefs["fps"], 30, 10, 144), 10, 144);

        Add("motion", "title", T("动画", "Animation", "アニメーション"));
        var animations = item.AnimationIds.OrderBy(pair => pair.Value).Select(pair => (pair.Key, pair.Key)).ToArray();
        if (animations.Length > 0)
            Combo("animation", T("切换动画", "Select animation", "アニメーション切り替え"), "",
                [Option("", "默认", "Default", "既定"), ..animations]);
        Slider("speed", T("播放速度 (%)", "Playback speed (%)", "再生速度 (%)"), Number(prefs["playbackSpeed"], 1, 10, 300, 100), 10, 300);
        if (live && hasVoice)
        {
            Toggle("idlechatter", T("待机语音", "Idle chatter", "待機ボイス"), (bool?)prefs["idleChatter"] != false);
            Slider("idleinterval", T("待机语音间隔 (秒)", "Idle chatter interval (s)", "待機ボイス間隔 (秒)"), Number(prefs["idleInterval"], 30, 5, 600), 5, 600);
        }

        if (hasVoice)
        {
            Add("audio", "title", T("声音", "Audio", "音声"));
            Toggle("voice", T("角色语音", "Character voice", "キャラクターボイス"), (bool?)prefs["voiceEnabled"] != false);
            Toggle("muted", T("静音", "Mute", "消音"), false);
            Slider("volume", T("语音音量 (%)", "Voice volume (%)", "ボイス音量 (%)"), Number(prefs["voiceVolume"], .5, 0, 100, 100), 0, 100);
        }

        if (subtitleLanguages.Length > 0)
        {
            Add("captions", "title", T("字幕", "Subtitles", "字幕"));
            Toggle("subtitles", T("显示字幕", "Show subtitles", "字幕を表示"), (bool?)subtitles["enabled"] == true);
            Combo("subtitlelanguage", T("字幕语言", "Subtitle language", "字幕の言語"), (string?)subtitles["language"] ?? "",
                new[] { ("CN", "简体中文"), ("JP", "日本語"), ("EN", "English") }.Where(option => subtitleLanguages.Contains(option.Item1)));
            Slider("subtitlesize", T("字幕字号", "Subtitle size", "字幕サイズ"), Number(subtitles["size"], 22, 10, 72), 10, 72);
            Add("subtitlefont", "textinput", T("字幕字体", "Subtitle font", "字幕フォント"))["value"] = (string?)subtitles["font"] ?? "Microsoft YaHei UI";
            Slider("subtitlex", T("字幕水平位置 (%)", "Subtitle horizontal position (%)", "字幕の水平位置 (%)"), Number(subtitles["x"], 50, 0, 100), 0, 100);
            Slider("subtitley", T("字幕垂直位置 (%)", "Subtitle vertical position (%)", "字幕の垂直位置 (%)"), Number(subtitles["y"], 90, 0, 100), 0, 100);
            Color("subtitlecolor", T("字幕颜色", "Subtitle color", "字幕色"), (string?)subtitles["color"], "ffffff");
            Color("subtitlebackground", T("字幕背景", "Subtitle background", "字幕の背景色"), (string?)subtitles["background"], "000000");
            Slider("subtitleopacity", T("字幕不透明度 (%)", "Subtitle opacity (%)", "字幕の不透明度 (%)"), Number(subtitles["opacity"], 1, 0, 100, 100), 0, 100);
            Slider("subtitlebackgroundopacity", T("字幕背景不透明度 (%)", "Subtitle background opacity (%)", "字幕背景の不透明度 (%)"), Number(subtitles["backgroundOpacity"], .65, 0, 100, 100), 0, 100);
        }

        Add("about", "title", T("关于", "About", "情報"));
        Add("aboutlinks", "text", $"{product.ProductName} {product.Version}\n[GitHub]({product.GithubUrl}) · [Telegram]({product.UpdateUrl})");
    }

    internal JsonObject ForLively()
    {
        var result = new JsonObject();
        foreach (var (name, node) in Controls)
        {
            var type = (string?)node?["type"];
            if (type is not ("bool" or "slider")) continue;
            var control = (JsonObject)node!.DeepClone();
            control.Remove("order");
            if (type == "bool") control["type"] = "checkbox";
            else
            {
                control["tick"] = control["step"]!.DeepClone();
                control.Remove("step");
            }
            result[name] = control;
        }
        return result;
    }

    internal JsonObject UseTranslationTokens(JsonObject? translations = null)
    {
        var properties = (JsonObject)Controls.DeepClone();
        foreach (var (name, node) in properties)
        {
            var control = (JsonObject)node!;
            SetToken(control, "text", "user_alw_" + name);
            if (control["options"] is not JsonArray options) continue;
            for (var i = 0; i < options.Count; i++)
                SetToken(options[i]!.AsObject(), "label", $"user_alw_{name}_{i}");
        }
        return properties;

        void SetToken(JsonObject control, string field, string key)
        {
            if (translations is not null) translations[key] = control[field]!.DeepClone();
            control[field] = key;
        }
    }

    private JsonObject Add(string name, string type, string label)
    {
        var control = new JsonObject { ["type"] = type, ["text"] = label, ["order"] = Controls.Count + 10 };
        Controls.Add(name, control);
        return control;
    }

    private void Toggle(string name, string label, bool value) => Add(name, "bool", label)["value"] = value;

    private void Slider(string name, string label, int value, int min, int max)
    {
        var control = Add(name, "slider", label);
        control["value"] = value;
        control["min"] = min;
        control["max"] = Math.Max(min, max);
        control["step"] = 1;
    }

    private void Combo(string name, string label, string value, IEnumerable<(string Value, string Label)> options)
    {
        var choices = options.ToArray();
        var control = Add(name, "combo", label);
        control["value"] = choices.Any(option => option.Value == value) ? value : choices[0].Value;
        control["options"] = new JsonArray(choices.Select(option => (JsonNode)new JsonObject { ["value"] = option.Value, ["label"] = option.Label }).ToArray());
    }

    private void Color(string name, string label, string? value, string fallback)
    {
        var raw = value is { Length: 7 } && value[0] == '#' && value.AsSpan(1).ToString().All(Uri.IsHexDigit) ? value[1..] : fallback;
        Add(name, "color", label)["value"] = string.Join(' ', new[] { 0, 2, 4 }
            .Select(index => (Convert.ToInt32(raw.Substring(index, 2), 16) / 255d).ToString("0.######", CultureInfo.InvariantCulture)));
    }
}
