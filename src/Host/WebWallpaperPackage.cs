using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class WebWallpaperPackage(string frontend, CancellationToken token)
{
    private static readonly string[] Live2DVendors = ["pixi.min.js", "live2dcubismcore.min.js", "cubism4.min.js"];
    private static readonly string[] SpineVendors = ["spine-webgl-3.8.js", "spine-webgl-4.3.mjs", "spine-4.3-LICENSE.txt"];
    private static readonly HashSet<string> Images = new([".png", ".jpg", ".jpeg", ".webp"], StringComparer.OrdinalIgnoreCase);
    private readonly List<string> _warnings = [];
    internal sealed record Result(string Output, string[] Warnings);

    internal Result Build(LibraryItem item, string directory, string name, string target, string title, string language,
        JsonObject preferences, JsonObject defaults, JsonElement? scene, object? interaction, string? thumbnail,
        (double Min, double Max) zoom, ProductInformation product, WebWallpaperMedia media,
        bool includeVoice, string[] requestedSubtitles, string preferredLanguage)
    {
        if (target is not ("web" or "lively" or "wallpaperEngine") || item.Kind is not ("live2d" or "spine"))
            throw new InvalidDataException("不支持此 Web 壁纸类型。");
        Directory.CreateDirectory(directory);
        var extension = target == "lively" ? ".zip" : "";
        var output = Path.Combine(directory, name + extension);
        for (var n = 2; File.Exists(output) || Directory.Exists(output); n++)
            output = Path.Combine(directory, $"{name}-{n}{extension}");
        var temporary = Path.Combine(directory, $".alw-web-{Guid.NewGuid():N}");
        var zip = temporary + ".zip";
        Directory.CreateDirectory(temporary);
        try
        {
            var modelRoot = Path.Combine(temporary, "art");
            CopyRuntime(temporary, item.Kind);
            var modelFile = Path.GetRelativePath(item.ResourceDirectory, item.EntryFile).Replace('\\', '/');
            SpineVariant? variant = null;
            if (item.Kind == "live2d") CopyLive2D(item.ResourceDirectory, modelRoot, modelFile);
            else
            {
                variant = item.Variants.Find(v => v.Id == (string?)preferences["variant"]) ??
                    item.Variants.Find(v => v.Id == item.DefaultVariant) ?? item.Variants.FirstOrDefault()
                    ?? throw new InvalidDataException("此动态壁纸没有可导出的骨骼变体。");
                CopySpine(item.ResourceDirectory, modelRoot, variant);
                if (interaction is not null)
                {
                    var exported = JsonSerializer.SerializeToNode(interaction, WallpaperLibrary.Json)!.AsObject();
                    KeepSpineDialogueEvents(exported["descriptor"] as JsonObject);
                    interaction = exported;
                }
                if ((bool?)preferences["spineEffects"] != false) _warnings.Add("外部视频特效未包含在 Web 项目中。");
                if (interaction is null && OnlineService.ReadObject(Path.Combine(item.ResourceDirectory, "source-model.json"))?["hitAreas"] is not JsonArray { Count: > 0 })
                    _warnings.Add("此动态壁纸没有可用的鼠标命中规则，仍可播放动画和使用角落菜单。");
            }

            if (item.SrVersionId is not null) _warnings.Add("Web 项目使用原始贴图，未包含超分版本。");
            preferences.Remove("music");
            if (preferences["background"] is JsonObject background && (string?)background["mode"] == "wallpaper-image")
            {
                background.Remove("image");
                background["mode"] = "wallpaper-palette";
                _warnings.Add("缩略图背景已改用壁纸色系。");
            }
            if (target == "wallpaperEngine") preferences["wheelZoom"] = false;
            preferences["fps"] = Math.Clamp(AppRuntime.PreferenceNumber(preferences["fps"], 30), 10, 144);
            var initialPose = scene is { ValueKind: JsonValueKind.Object } snapshot && snapshot.TryGetProperty("idle", out var pose) ? pose.GetString() : null;
            var subtitleLanguages = media.SubtitleLanguages;
            var hasAudio = WriteMedia(media, temporary, includeVoice, subtitleLanguages.Length > 0);
            if (includeVoice && !hasAudio) _warnings.Add(WebWallpaperMedia.MissingVoice);
            var unavailable = requestedSubtitles.Except(subtitleLanguages).ToArray();
            if (unavailable.Length > 0) _warnings.Add(WebWallpaperMedia.MissingSubtitles + " (" + string.Join(" · ", unavailable) + ")");
            preferences["voiceEnabled"] = hasAudio && (bool?)preferences["voiceEnabled"] != false;
            if (!hasAudio) preferences["idleChatter"] = false;
            if (preferences["subtitles"] is JsonObject subtitlePrefs)
            {
                subtitlePrefs["enabled"] = subtitleLanguages.Length > 0;
                subtitlePrefs["language"] = subtitleLanguages.Contains(preferredLanguage) ? preferredLanguage : subtitleLanguages.FirstOrDefault() ?? preferredLanguage;
            }
            var resource = new
            {
                item.Id, Name = title, Type = item.Kind, RootUrl = "art/", modelFile,
                Preferences = preferences, DefaultPreferences = defaults, HasThumbnail = true,
                AudioUrl = hasAudio || subtitleLanguages.Length > 0 ? "voice/audio.json" : null,
                Variants = variant is null ? Array.Empty<SpineVariant>() : new[] { variant },
                DefaultVariant = variant?.Id, initialPose, spineInteractionSource = interaction,
                ZoomRange = new { zoom.Min, zoom.Max },
            };
            var about = new { product.ProductName, product.Version, product.GithubUrl, TelegramUrl = product.UpdateUrl };
            var properties = new WebWallpaperProperties(language);
            properties.Build(item, preferences, zoom, target, product, hasAudio, subtitleLanguages);
            JsonObject? localization = null;
            if (target == "wallpaperEngine")
            {
                localization = new JsonObject();
                foreach (var (code, locale) in new[] { ("zh-chs", "zh-CN"), ("en-us", "en"), ("ja-jp", "ja") })
                {
                    var localized = new WebWallpaperProperties(locale);
                    localized.Build(item, preferences, zoom, target, product, hasAudio, subtitleLanguages);
                    var translations = new JsonObject();
                    localized.UseTranslationTokens(translations);
                    localization[code] = translations;
                }
                localization["zh-cht"] = localization["zh-chs"]!.DeepClone();
            }
            var controls = localization is null ? properties.Controls : properties.UseTranslationTokens();
            var init = JsonSerializer.Serialize(new { resource, language, target, about, controls, localization }, WallpaperLibrary.Json);
            File.WriteAllText(Path.Combine(temporary, "wallpaper-config.js"), "window.__ALW_WEB_CONFIG__ = " + init + ";\n");
            var program = item.Kind == "live2d" ? "index.html" : "dynamic.html";
            var html = File.ReadAllText(OnlineService.SafePath(frontend, program));
            html = html.Replace("<title>AzurLane Wallpaper</title>", $"<title>{WebUtility.HtmlEncode(title)}</title>")
                .Replace("<title>动态壁纸</title>", $"<title>{WebUtility.HtmlEncode(title)}</title>");
            html = html.Replace("<script src=\"js/app-cursor.js\"></script>", "");
            html = html.Replace("<script type=\"module\"", """
                <button id="wallpaper-menu-button" type="button" aria-controls="wallpaper-menu" aria-expanded="false" disabled>⋯</button>
                <div id="wallpaper-menu" hidden></div>
                <link rel="stylesheet" href="web-wallpaper.css">
                <script src="wallpaper-config.js"></script><script src="js/web-wallpaper.js"></script>
                <script type="module"
                """);
            File.WriteAllText(Path.Combine(temporary, "index.html"), html);

            string? cover = null;
            if (thumbnail is not null && File.Exists(thumbnail) && ManagedResourceMerge.HasPlainPath(thumbnail))
            {
                cover = "preview" + Path.GetExtension(thumbnail);
                File.Copy(thumbnail, Path.Combine(temporary, cover));
            }
            WriteHostConfiguration(temporary, target, title, cover, properties, controls, localization, language);
            token.ThrowIfCancellationRequested();
            if (target == "lively")
            {
                using (var archive = ZipFile.Open(zip, ZipArchiveMode.Create))
                    foreach (var file in Directory.EnumerateFiles(temporary, "*", SearchOption.AllDirectories))
                    {
                        token.ThrowIfCancellationRequested();
                        archive.CreateEntryFromFile(file, Path.GetRelativePath(temporary, file).Replace('\\', '/'), CompressionLevel.Fastest);
                    }
                token.ThrowIfCancellationRequested();
                File.Move(zip, output);
            }
            else MoveExportDirectory(temporary, output);
            return new(output, _warnings.ToArray());
        }
        finally
        {
            File.Delete(zip);
            if (Directory.Exists(temporary)) Directory.Delete(temporary, true);
        }
    }

    private void MoveExportDirectory(string temporary, string output)
    {
        // A transient Windows file lock can delay renaming the finished project.
        for (var attempt = 0; ; attempt++)
        {
            token.ThrowIfCancellationRequested();
            try
            {
                Directory.Move(temporary, output);
                return;
            }
            catch (Exception error) when (attempt < 5 && error is (IOException or UnauthorizedAccessException) &&
                (error.HResult & 0xffff) is (5 or 32 or 33) &&
                Directory.Exists(temporary) && !File.Exists(output) && !Directory.Exists(output))
            {
                token.WaitHandle.WaitOne(100 * (attempt + 1));
            }
        }
    }

    private static void WriteHostConfiguration(string folder, string target, string title, string? preview, WebWallpaperProperties properties,
        JsonObject controls, JsonObject? localization, string language)
    {
        if (target == "lively")
        {
            WriteJson(folder, "LivelyInfo.json", new { Title = title, Thumbnail = preview, Type = 1, FileName = "index.html",
                IsAbsolutePath = false, Arguments = "--pause-event true", Desc = "Interactive Web wallpaper · AzurLane Wallpaper" });
            WriteJson(folder, "LivelyProperties.json", properties.ForLively());
        }
        else if (target == "wallpaperEngine")
            WriteJson(folder, "project.json", new { title, type = "web", file = "index.html", preview, general = new { properties = controls, localization } });
        else
        {
            foreach (var name in new[] { "run.bat", "serve-web.ps1" })
            {
                using var template = typeof(WebWallpaperPackage).Assembly.GetManifestResourceStream("WebPreview." + name)
                    ?? throw new InvalidDataException("Web preview launcher is missing.");
                using var file = File.Create(Path.Combine(folder, name));
                template.CopyTo(file);
            }
            var instructions = language switch
            {
                "en" => "Extract the entire folder and double-click run.bat. Windows opens your default browser. Keep the launcher window open during playback. Close it to stop.\nTo host the wallpaper as a website, serve this folder and open index.html. Click the upper-right button to open the wallpaper menu.\n",
                "ja" => "フォルダー全体を展開し、run.bat をダブルクリックすると、既定のブラウザーが開きます。再生中は起動用ウィンドウを開いたままにし、停止するときは閉じてください。\nWeb サイトとして公開する場合は、このフォルダーを配信して index.html を開きます。壁紙メニューは右上のボタンで開きます。\n",
                _ => "解压整个目录，双击 run.bat 即可用默认浏览器打开。播放期间保留启动窗口，关闭它即可停止。\n部署到网站时，提供整个目录并访问 index.html。点击右上角打开壁纸菜单。\n",
            };
            File.WriteAllText(Path.Combine(folder, "README.txt"), instructions);
            return;
        }
        var instruction = target switch
        {
            "lively" => "将完整 ZIP 拖入 Lively Wallpaper。Web 播放器建议选 WebView2，壁纸输入需允许鼠标。",
            "wallpaperEngine" => "使用 Wallpaper Engine 打开 project.json，或在编辑器中新建壁纸并选择 index.html。壁纸在桌面上通过鼠标移动和左键互动。",
            _ => throw new ArgumentOutOfRangeException(nameof(target)),
        };
        File.WriteAllText(Path.Combine(folder, "README.txt"), instruction + "\n点击右上角打开壁纸菜单。此项目为本地导出，请在有权使用的范围内保存和分享。\n");
    }

    internal static string StageEnginePreview(string source, string cache)
    {
        if (!File.Exists(Path.Combine(source, "project.json")) || !ManagedResourceMerge.HasPlainPath(source))
            throw new IOException("找不到导出的 Wallpaper Engine 项目。");
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(source))).ToLowerInvariant()[..24];
        var folder = Path.Combine(cache, "AzurLaneWallpaper-web-preview");
        var output = Path.Combine(folder, key);
        var project = Path.Combine(output, "project.json");
        if (!ManagedResourceMerge.HasPlainAncestors(project)) throw new IOException("预览缓存目录不能是文件夹链接。");
        if (File.Exists(project)) return project;
        Directory.CreateDirectory(folder);
        var temporary = Path.Combine(folder, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temporary);
        try
        {
            foreach (var file in AudioMaintenance.SafeFiles(source))
            {
                var relative = Path.GetRelativePath(source, file).Replace('\\', '/');
                var destination = OnlineService.SafePath(temporary, relative);
                Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
                File.Copy(file, destination);
            }
            if (!File.Exists(Path.Combine(temporary, "project.json"))) throw new IOException("预览项目不完整。");
            try { Directory.Move(temporary, output); }
            catch (IOException) when (File.Exists(project) && ManagedResourceMerge.HasPlainPath(project)) { }
            return project;
        }
        finally { if (Directory.Exists(temporary)) Directory.Delete(temporary, true); }
    }

    private void CopyRuntime(string folder, string kind)
    {
        foreach (var js in Directory.EnumerateFiles(Path.Combine(frontend, "js"), "*.js"))
            Copy(frontend, folder, "js/" + Path.GetFileName(js));
        foreach (var name in kind == "live2d" ? Live2DVendors : SpineVendors)
            Copy(frontend, folder, "vendor/" + name);
        Copy(frontend, folder, "style.css");
        Copy(frontend, folder, "web-wallpaper.css");
        if (kind == "live2d") Copy(frontend, folder, "interaction-profiles.json");
    }

    private void CopyLive2D(string source, string output, string modelFile)
    {
        var file = Copy(source, output, modelFile);
        var model = OnlineService.ReadObject(file) ?? throw new InvalidDataException("Live2D 模型清单无法读取。");
        var references = model["FileReferences"] as JsonObject ?? throw new InvalidDataException("Live2D 模型缺少文件引用。");
        var prefix = Path.GetDirectoryName(modelFile)?.Replace('\\', '/');
        string Relative(string name) => string.IsNullOrEmpty(prefix) ? name : prefix + "/" + name;
        if ((string?)references["Moc"] is not { Length: > 0 } moc) throw new InvalidDataException("Live2D 模型缺少 moc3 文件。");
        foreach (var key in new[] { "Moc", "Physics", "Pose", "DisplayInfo", "UserData" })
            if ((string?)references[key] is { Length: > 0 } path) Copy(source, output, Relative(path));
        foreach (var path in references["Textures"] as JsonArray ?? [])
            Copy(source, output, Relative(path!.GetValue<string>()));
        var expressions = (references["Expressions"] as JsonArray ?? []).OfType<JsonObject>();
        var motions = (references["Motions"] as JsonObject ?? []).SelectMany(p => p.Value is JsonArray list ? list.OfType<JsonObject>() : []);
        foreach (var reference in expressions.Concat(motions))
        {
            if ((string?)reference["File"] is { Length: > 0 } path) Copy(source, output, Relative(path));
            // Playback uses the app's voice manifest rather than SDK audio paths.
            reference.Remove("Sound");
        }
        WriteJson(output, modelFile, model);
        foreach (var name in new[]{ "skin.json", "wallpaper.json", "hits.json", "interactions.json", Path.ChangeExtension(moc, ".animator.json") })
            Copy(source, output, Relative(name), required: false);
    }

    private void CopySpine(string source, string output, SpineVariant variant)
    {
        var layers = variant.Layers.Count == 0 ? new[] { new SpineLayer { Skel = variant.Skel, Atlas = variant.Atlas } } : variant.Layers.ToArray();
        foreach (var layer in layers)
        {
            Copy(source, output, layer.Skel);
            var atlas = Copy(source, output, layer.Atlas);
            var prefix = Path.GetDirectoryName(layer.Atlas)?.Replace('\\', '/');
            var pages = File.ReadLines(atlas).Where(line => line.Length > 0 && !char.IsWhiteSpace(line[0]) && Images.Contains(Path.GetExtension(line.Trim())));
            foreach (var page in pages) Copy(source, output, string.IsNullOrEmpty(prefix) ? page.Trim() : prefix + "/" + page.Trim());
        }
        foreach (var image in variant.Images) Copy(source, output, image.File);
        Copy(source, output, "source-model.json", required: false);
        var descriptor = Path.Combine(source, "source-skin.json");
        if (File.Exists(descriptor) && ManagedResourceMerge.HasPlainPath(descriptor) &&
            OnlineService.ReadObject(descriptor) is { } skin)
        {
            KeepSpineDialogueEvents(skin);
            WriteJson(output, "source-skin.json", skin);
        }
    }

    private static void KeepSpineDialogueEvents(JsonObject? skin)
    {
        if (skin?["dialogue"] is not JsonObject lines) return;
        // Spine uses these keys to discover touch events. Subtitle text comes from the selected media languages.
        foreach (var name in lines.Where(entry => entry.Value is JsonValue text &&
            text.TryGetValue<string>(out var value) && value.Length > 0).Select(entry => entry.Key).ToArray())
            lines[name] = true;
    }

    private bool WriteMedia(WebWallpaperMedia media, string output, bool includeVoice, bool hasSubtitles)
    {
        var voices = media.Voices;
        var found = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in WebWallpaperMedia.Cues(voices))
        {
            var filePath = includeVoice ? media.Resolve(line) : null;
            line.Remove("file");
            if (filePath is null) continue;
            if (!found.TryGetValue(filePath, out var name))
            {
                name = "clip-" + (found.Count + 1) + Path.GetExtension(filePath).ToLowerInvariant();
                Copy(Path.GetDirectoryName(filePath)!, Path.Combine(output, "voice"), Path.GetFileName(filePath), targetName: name);
                found.Add(filePath, name);
            }
            line["file"] = name;
        }
        if (hasSubtitles) voices["dialogue"] = media.Dialogue.DeepClone();
        if (found.Count > 0 || hasSubtitles) WriteJson(output, "voice/audio.json", voices);
        return found.Count > 0;
    }

    private string Copy(string source, string output, string relative, bool required = true, string? targetName = null)
    {
        token.ThrowIfCancellationRequested();
        var path = OnlineService.SafePath(source, relative);
        if (!File.Exists(path))
        {
            if (!required) return path;
            throw new FileNotFoundException("Web 壁纸依赖缺失：" + relative);
        }
        if (!ManagedResourceMerge.HasPlainPath(path)) throw new IOException("Web 壁纸依赖不能是文件链接：" + relative);
        var destination = OnlineService.SafePath(output, targetName ?? relative);
        Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
        if (!File.Exists(destination)) File.Copy(path, destination);
        return path;
    }

    private static void WriteJson(string folder, string file, object value)
    {
        var destination = OnlineService.SafePath(folder, file);
        Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
        File.WriteAllText(destination, JsonSerializer.Serialize(value, new JsonSerializerOptions { WriteIndented = true }));
    }
}
