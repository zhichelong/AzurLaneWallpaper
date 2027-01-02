using System.IO;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class WebWallpaperMedia(string root)
{
    internal static readonly string[] Languages = ["CN", "JP", "EN"];
    internal const string MissingVoice = "未取得可用语音。已导出壁纸，播放时没有角色声音。";
    internal const string MissingSubtitles = "未取得所选语言的字幕。已导出壁纸，并保留可用的字幕。";
    internal JsonObject Voices { get; private set; } = new();
    internal JsonObject Dialogue { get; } = new();
    private string? _manifestPath;

    internal bool HasVoice => AudioMaintenance.Lines(Voices).Any(entry => Resolve(entry.Line) is not null);
    internal string[] SubtitleLanguages => Languages.Where(language =>
        HasDialogue(Dialogue[language]) || Cues(Voices).Any(line =>
            HasText(line["texts"]?[language]) || (string?)line["textLanguage"] == language && HasText(line["text"]))).ToArray();

    internal static WebWallpaperMedia Read(LibraryItem item, string root)
    {
        var media = new WebWallpaperMedia(root);
        var linked = WallpaperLibrary.AudioManifestPath(item,root);
        foreach (var path in AudioMaintenance.ManifestPaths(item, root)
            .OrderByDescending(path => path.Equals(linked, StringComparison.OrdinalIgnoreCase)))
        {
            if (!ManagedResourceMerge.HasPlainPath(path) || OnlineService.ReadObject(path) is not { } voices) continue;
            if (!item.SubtitlesCleared) media.MergeDialogue(voices["dialogue"] as JsonObject);
            if (media.HasVoice) continue;
            media._manifestPath = path;
            media.Voices = voices;
        }
        if (item.VoiceCleared) foreach (var cue in Cues(media.Voices)) cue.Remove("file");
        if (item.SubtitlesCleared) media.RetainSubtitles([]);
        else
        {
            foreach (var directory in new[] { item.ResourceDirectory, item.SupplementDirectory }.OfType<string>())
            {
                var file = Path.Combine(directory, "dialogue.json");
                if (File.Exists(file) && ManagedResourceMerge.HasPlainPath(file)) media.MergeDialogue(OnlineService.ReadObject(file));
            }
        }
        return media;
    }

    internal void MergeDialogue(JsonObject? dialogue)
    {
        if (dialogue is null) return;
        foreach (var (language, lines) in dialogue)
            if (Languages.Contains(language) && lines is JsonObject entries && HasDialogue(entries))
            {
                if (Dialogue[language] is not JsonObject destination)
                    Dialogue[language] = destination = new JsonObject();
                foreach (var (eventName, line) in entries) destination[eventName] = line?.DeepClone();
            }
    }

    internal void SetDownloadedVoice(JsonObject voices)
    {
        Voices = voices;
        _manifestPath = null;
    }

    internal string? Resolve(JsonObject cue)
    {
        if (cue["file"] is not JsonValue value || !value.TryGetValue<string>(out var reference)) return null;
        var file = SharedDownloadAudio.Resolve(root, reference) ??
            (_manifestPath is null ? null : AudioMaintenance.Resolve(_manifestPath, reference));
        return file is not null && File.Exists(file) && ManagedResourceMerge.HasPlainPath(file) ? file : null;
    }

    internal void RetainSubtitles(string[] selected)
    {
        foreach (var locale in Dialogue.Select(entry => entry.Key).Except(selected).ToArray()) Dialogue.Remove(locale);
        Voices.Remove("dialogue");
        foreach (var line in Cues(Voices))
        {
            if (line["texts"] is JsonObject texts)
            {
                foreach (var locale in texts.Select(entry => entry.Key).Except(selected).ToArray()) texts.Remove(locale);
                if (texts.Count == 0) line.Remove("texts");
            }
            if (!selected.Contains((string?)line["textLanguage"]))
            {
                line.Remove("text");
                line.Remove("textLanguage");
            }
        }
    }

    internal static IEnumerable<JsonObject> Cues(JsonObject voices)
    {
        var packs = (voices["variants"] as JsonObject ?? new()).Select(pair => pair.Value).OfType<JsonObject>();
        foreach (var pack in packs.Prepend(voices))
        {
            if (pack["actions"] is JsonObject actions)
                foreach (var line in actions.Select(pair => pair.Value).OfType<JsonObject>()) yield return line;
            if (pack["streams"] is JsonArray streams)
                foreach (var line in streams.OfType<JsonObject>()) yield return line;
        }
    }

    private static bool HasDialogue(JsonNode? lines) =>
        lines is JsonObject events && events.Any(pair => pair.Value is JsonObject line && HasText(line["text"]));

    private static bool HasText(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text);
}

public sealed partial class OnlineService
{
    internal async Task DownloadWebWallpaperMediaAsync(LibraryItem item, WebWallpaperMedia media, bool voice, string[] subtitleLanguages,
        string voiceSetting, int variant, CancellationToken token)
    {
        var (resource, _) = await IdentifyAudioItemAsync(item.Id).WaitAsync(token);
        async Task<(string Language, JsonObject? Text)> FetchSubtitle(string language)
        {
            try
            {
                var text = await FetchJson(DataUrl("voices", language, resource.SkinId + ".json"), token);
                return (language, text);
            }
            catch (Exception error) when (error is System.Net.Http.HttpRequestException or IOException or System.Text.Json.JsonException or
                OperationCanceledException)
            {
                System.Diagnostics.Debug.WriteLine(error.Message);
                return (language, null);
            }
        }
        foreach (var (language, text) in await Task.WhenAll(subtitleLanguages.Select(FetchSubtitle)))
            if (text is not null) media.MergeDialogue(new JsonObject { [language] = text });
        token.ThrowIfCancellationRequested();
        if (!voice || resource.GroupId is not { Length: > 0 } group || !group.All(char.IsAsciiDigit)) return;

        var metadata = item.Metadata is { } stored ? JsonNode.Parse(stored.GetRawText()) as JsonObject : null;
        var originalServer = (string?)metadata?["sourceClient"]?["client"];
        var server = WebWallpaperMedia.Languages.Contains(originalServer) ? originalServer! : resource.Servers.FirstOrDefault() ?? "JP";
        var plan = new DownloadPlan
        {
            Key = resource.Key, Server = server, Voice = true, Languages = [],
            VoiceServer = voiceSetting == "auto" ? server : voiceSetting, VoiceVariant = variant,
            TargetPath = item.ResourceDirectory,
            Destination = Path.Combine(_root, "network", "web-voice-plans", Guid.NewGuid().ToString("N")),
        };
        await AddVoiceFiles(resource, plan, (relative, url) =>
        {
            plan.Files.Add(new() { Relative = relative, Url = url! });
        }, token);
        if (plan.Generated.GetValueOrDefault("audio.json") is not JsonObject voices) return;
        var legacy = new Lazy<Dictionary<string, (string Directory, string Relative, JsonNode Receipt)>>(
            () => IndexLegacyVoiceFiles(group, item.ResourceDirectory));
        var job = new DownloadJob();
        media.SetDownloadedVoice(voices);
        foreach (var file in plan.Files)
        {
            token.ThrowIfCancellationRequested();
            try { await InstallSharedVoiceAsync(group, plan.VoiceServer!, file, job, voices, legacy, token, forceOgg: true); }
            catch (System.Net.Http.HttpRequestException error) when (error.StatusCode == System.Net.HttpStatusCode.NotFound) { }
        }
    }
}

