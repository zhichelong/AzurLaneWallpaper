using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

public sealed partial class AppRuntime
{
    private Task? _webWallpaperExport;
    private Task? _wallpaperEnginePreview;
    private string? _lastWebWallpaper;
    private string? _lastWebTarget;
    private WebWallpaperPreview? _webWallpaperPreview;

    private bool HandleWebWallpaper(string command, JsonElement value)
    {
        if (!command.StartsWith("webWallpaper.", StringComparison.Ordinal)) return false;
        try
        {
            switch (command)
            {
                case "webWallpaper.media":
                    var mediaItem = Library.Find(value.GetProperty("itemId").GetString()) ?? throw new InvalidDataException("找不到所选壁纸。");
                    _ = SendWebWallpaperMediaAsync(mediaItem);
                    break;
                case "webWallpaper.export":
                    if (_audioMutationActive) throw new InvalidOperationException("请等音频转换或清理完成后再导出");
                    if (_webWallpaperExport is { IsCompleted: false }) throw new InvalidOperationException("正在导出 Web 壁纸，请等待当前任务完成。");
                    var item = Library.Find(value.GetProperty("itemId").GetString()) ?? throw new InvalidDataException("找不到所选壁纸。");
                    if (!item.Valid || item.Kind is not ("live2d" or "spine")) throw new InvalidDataException("仅支持 Live2D 和动态壁纸。");
                    var target = value.GetProperty("target").GetString();
                    if (target is not ("web" or "lively" or "wallpaperEngine")) throw new InvalidDataException("不支持此 Web 壁纸类型。");
                    var directory = value.TryGetProperty("directory", out var chosen) ? chosen.GetString()?.Trim() : null;
                    var output = string.IsNullOrWhiteSpace(directory) ? Path.Combine(Paths.DataDirectory, "WebWallpapers") : Path.GetFullPath(directory, Paths.BaseDirectory);
                    if (!ManagedResourceMerge.HasPlainAncestors(output)) throw new IOException("输出目录不能是文件夹链接。");
                    if (Path.GetFullPath(item.ResourceDirectory).Equals(output, StringComparison.OrdinalIgnoreCase) ||
                        ManagedResourceMerge.IsInside(item.ResourceDirectory, output)) throw new IOException("请选择壁纸资源目录以外的位置。");
                    var voice = !value.TryGetProperty("voice", out var includeVoice) || includeVoice.GetBoolean();
                    var subtitles = !value.TryGetProperty("subtitles", out var includeSubtitles) || includeSubtitles.GetBoolean();
                    var subtitleLanguage = value.TryGetProperty("subtitleLanguage", out var locale) ? locale.GetString() : null;
                    var selectedSubtitles = value.TryGetProperty("subtitleLanguages", out var languages)
                        ? languages.EnumerateArray().Select(entry => entry.GetString() ?? "").Distinct().ToArray()
                        : subtitles ? null : Array.Empty<string>();
                    if (subtitleLanguage is not null && !WebWallpaperMedia.Languages.Contains(subtitleLanguage) ||
                        selectedSubtitles?.Any(language => !WebWallpaperMedia.Languages.Contains(language)) == true)
                        throw new InvalidDataException("字幕语言无效。");
                    _webWallpaperExport = ExportWebWallpaper(item, output, target, voice, selectedSubtitles, subtitleLanguage,
                        value.TryGetProperty("fetchMissing", out var fetchMissing) && fetchMissing.GetBoolean());
                    break;
                case "webWallpaper.browse":
                    var dialog = new OpenFolderDialog { Title = NativeText("选择 Web 壁纸输出目录", "Choose a Web wallpaper folder", "Web 壁紙の出力先を選択") };
                    if (dialog.ShowDialog(Settings) == true) Settings?.PostMessage(new { type = "webWallpaper.directory", path = dialog.FolderName });
                    break;
                case "webWallpaper.folder":
                    if (_lastWebWallpaper is not { } result) break;
                    var isFile = File.Exists(result);
                    var start = new ProcessStartInfo("explorer.exe") { UseShellExecute = true };
                    if (isFile) start.ArgumentList.Add("/select," + result);
                    else start.ArgumentList.Add(result);
                    Process.Start(start);
                    break;
                case "webWallpaper.preview":
                    if (_lastWebTarget == "web" && _lastWebWallpaper is { } webProject) PreviewWebWallpaper(webProject);
                    break;
                case "webWallpaper.openHost":
                    if (_lastWebTarget == "lively") LivelyIntegration.Launch(Lively.OpenStartInfo());
                    else if (_lastWebTarget == "wallpaperEngine" && _lastWebWallpaper is { } project &&
                             _wallpaperEnginePreview is not { IsCompleted: false })
                        _wallpaperEnginePreview = OpenWallpaperEngine(project);
                    break;
            }
        }
        catch (Exception error)
        {
            Settings?.PostMessage(new { type = command == "webWallpaper.preview" ? "webWallpaper.preview.error" : "webWallpaper.error",
                error = error.Message, busy = _webWallpaperExport is { IsCompleted: false } });
        }
        return true;
    }

    private static bool CanPreviewWebWallpaper(BackgroundJob job) =>
        job.Kind == "web" && job.Status == "completed" && job.Output is { } output &&
        File.Exists(Path.Combine(output, "index.html")) && File.Exists(Path.Combine(output, "wallpaper-config.js")) &&
        !File.Exists(Path.Combine(output, "project.json"));

    private void PreviewWebWallpaper(string directory)
    {
        var preview = new WebWallpaperPreview(directory);
        try
        {
            if (!Options.TestMode)
                Process.Start(new ProcessStartInfo(preview.Address.AbsoluteUri) { UseShellExecute = true });
        }
        catch { preview.Dispose(); throw; }
        _webWallpaperPreview?.Dispose();
        _webWallpaperPreview = preview;
        if (Options.TestMode)
            Settings?.PostMessage(new { type = "webWallpaper.preview.ready", url = preview.Address.AbsoluteUri });
    }

    private async Task SendWebWallpaperMediaAsync(LibraryItem item)
    {
        try
        {
            var media = await Task.Run(() => WebWallpaperMedia.Read(item, Paths.DataDirectory));
            Settings?.PostMessage(new { type = "webWallpaper.media", itemId = item.Id, voice = media.HasVoice,
                languages = media.SubtitleLanguages });
        }
        catch (Exception error)
        {
            Settings?.PostMessage(new { type = "webWallpaper.media", itemId = item.Id, error = error.Message });
        }
    }

    private async Task ExportWebWallpaper(LibraryItem item, string directory, string target,
        bool includeVoice, string[]? selectedSubtitles, string? subtitleLanguage, bool fetchMissing)
    {
        var language = InterfaceLanguage;
        Online.DecorateCatalogInfo([item]);
        var titles = new[] { "zh-CN", "en", "ja" }.ToDictionary(locale => locale, locale => LocalizedWallpaperTitle(item, locale));
        var title = titles.GetValueOrDefault(language, titles["zh-CN"]);
        BackgroundJob? job = null;
        using var cancellation = new CancellationTokenSource();
        try
        {
            job = BeginRecordedTask("web", title);
            job.ItemId = item.Id;
            job.LocalizedTitles = titles;
            job.Cancellation = cancellation;
            Settings?.PostMessage(new { type = "webWallpaper.started" });
            var prefs = EffectivePreferences(item);
            var defaults = DefaultPreferences(item.Kind);
            var named = ResolveOutputName(item, JsonSerializer.SerializeToElement(new
            {
                format = target == "lively" ? "zip" : "web",
                fps = Math.Clamp(PreferenceNumber(prefs["fps"], 30), 10, 144),
                namingSeed = Guid.NewGuid().ToString("N"),
            }));
            foreach (var folder in named.Folders) directory = Path.Combine(directory, folder);
            if (!ManagedResourceMerge.HasPlainAncestors(directory) ||
                Path.GetFullPath(item.ResourceDirectory).Equals(directory, StringComparison.OrdinalIgnoreCase) ||
                ManagedResourceMerge.IsInside(item.ResourceDirectory, directory))
                throw new IOException("请选择壁纸资源目录以外的位置。");
            var zoom = (Min: Defaults.ZoomMinimum, Max: Defaults.ZoomMaximum);
            var product = Product;
            var thumbnail = Library.PreviewImages.FindActual(item);
            var scene = item.Kind == "live2d" && CurrentItem?.Id == item.Id && Live2D is { } live ? await live.ExportStateAsync(item.Id) : null;
            var media = await Task.Run(() => WebWallpaperMedia.Read(item, Paths.DataDirectory), cancellation.Token);
            var preferredLanguage = subtitleLanguage ?? (string?)prefs["subtitles"]?["language"] ?? "CN";
            var requestedSubtitles = selectedSubtitles ?? [preferredLanguage];
            var missingLanguages = requestedSubtitles.Except(media.SubtitleLanguages).ToArray();
            var missingVoice = includeVoice && !media.HasVoice;
            if (fetchMissing && (missingVoice || missingLanguages.Length > 0))
            {
                const string progress = "正在下载导出所需的字幕或语音…";
                ReportTask(job, progress);
                Settings?.PostMessage(new { type = "webWallpaper.progress", progress });
                using var lookup = CancellationTokenSource.CreateLinkedTokenSource(cancellation.Token);
                lookup.CancelAfter(TimeSpan.FromMinutes(2));
                try { await Online.DownloadWebWallpaperMediaAsync(item, media, missingVoice, missingLanguages,
                    Defaults.Downloads.VoiceServer, Defaults.Downloads.VoiceVariant, lookup.Token); }
                catch (Exception error) when (!cancellation.IsCancellationRequested && error is IOException or HttpRequestException or
                    OperationCanceledException or JsonException or InvalidOperationException or KeyNotFoundException)
                { LogHostError("web-wallpaper-media", error); }
                Settings?.PostMessage(new { type = "webWallpaper.progress", progress = "正在导出 Web 壁纸…" });
            }
            cancellation.Token.ThrowIfCancellationRequested();
            if (selectedSubtitles is not null) media.RetainSubtitles(selectedSubtitles);
            var outcome = await Task.Run(async () =>
            {
                object? interaction = null;
                if (item.Kind == "spine")
                {
                    var variant = (string?)prefs["variant"] ?? item.DefaultVariant ?? item.Variants.FirstOrDefault()?.Id;
                    var model = OnlineService.ReadObject(Path.Combine(item.ResourceDirectory, "source-model.json"));
                    if (model?["hitAreas"] is not JsonArray { Count: > 0 })
                    {
                        using var lookup = CancellationTokenSource.CreateLinkedTokenSource(cancellation.Token);
                        lookup.CancelAfter(TimeSpan.FromSeconds(12));
                        try { interaction = await Online.ReadSpineInteractionSourceAsync(item, variant, lookup.Token); }
                        catch (Exception error) when (!cancellation.IsCancellationRequested && error is IOException or HttpRequestException or JsonException or OperationCanceledException)
                        { System.Diagnostics.Debug.WriteLine(error.Message); }
                    }
                }
                return new WebWallpaperPackage(Paths.FrontendDirectory, cancellation.Token)
                    .Build(item, directory, named.Name, target, title, language, prefs, defaults, scene, interaction, thumbnail, zoom, product,
                        media, includeVoice, requestedSubtitles, preferredLanguage);
            }, cancellation.Token);
            _lastWebWallpaper = job.Output = outcome.Output;
            _lastWebTarget = target;
            ReportTask(job, "Web 壁纸已导出");
            FinishRecordedTask(job);
            Settings?.PostMessage(new { type = "webWallpaper.finished", path = outcome.Output, target, warnings = outcome.Warnings });
        }
        catch (OperationCanceledException)
        {
            if (job is not null) FinishRecordedTask(job, "cancelled");
            Settings?.PostMessage(new { type = "webWallpaper.error", error = "Web 壁纸导出已取消。" });
        }
        catch (Exception error)
        {
            if (job is not null) FinishRecordedTask(job, "failed", error.Message);
            Settings?.PostMessage(new { type = "webWallpaper.error", error = error.Message });
            LogHostError("web-wallpaper", error);
        }
        finally { if (job is not null) job.Cancellation = null; }
    }

    private async Task OpenWallpaperEngine(string directory)
    {
        try
        {
            var exe = FindWallpaperEngine();
            var project = Path.Combine(directory, "project.json");
            // Wallpaper Engine's CLI can corrupt a Unicode argument before the web player opens it.
            if (!project.All(char.IsAscii))
            {
                var cache = new[] { Paths.CacheDirectory, Path.GetTempPath() }.FirstOrDefault(path => path.All(char.IsAscii))
                    ?? throw new IOException(NativeText("请从 Wallpaper Engine 编辑器导入项目。", "Import the project from the Wallpaper Engine editor.", "Wallpaper Engine エディターからプロジェクトを読み込んでください。"));
                project = await Task.Run(() => WebWallpaperPackage.StageEnginePreview(directory, cache));
            }
            var start = new ProcessStartInfo(exe) { WorkingDirectory = Path.GetDirectoryName(exe)!, UseShellExecute = false };
            foreach (var argument in new[] { "-control", "openWallpaper", "-file", project, "-playInWindow", "AzurLane Wallpaper Web", "-width", "1000", "-height", "700", "-activate" })
                start.ArgumentList.Add(argument);
            LivelyIntegration.Launch(start);
        }
        catch (Exception error) { Settings?.PostMessage(new { type = "webWallpaper.error", error = error.Message }); }
    }

    private static string FindWallpaperEngine()
    {
        const string exeName = "wallpaper64.exe";
        string? exe = null;
        foreach (var process in Process.GetProcessesByName("wallpaper64"))
        using (process)
        {
            try { exe ??= process.MainModule?.FileName; }
            catch (Exception error) when (error is System.ComponentModel.Win32Exception or InvalidOperationException) { }
        }
        if (exe is null && Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) is string steam)
        {
            var libraries = new List<string> { steam };
            var index = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (File.Exists(index))
                foreach (Match match in Regex.Matches(File.ReadAllText(index), "\"path\"\\s+\"([^\"]+)\""))
                    libraries.Add(match.Groups[1].Value.Replace("\\\\", "\\"));
            exe = libraries.Select(root => Path.Combine(root, "steamapps", "common", "wallpaper_engine", exeName)).FirstOrDefault(File.Exists);
        }
        return exe ?? throw new IOException("未找到 Wallpaper Engine。请在壁纸编辑器中导入导出的 index.html。");
    }
}
