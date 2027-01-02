using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class WallpaperClear(string root, WallpaperLibrary library)
{
    private static readonly StringComparer Paths = StringComparer.OrdinalIgnoreCase;
    private static readonly string[] Categories = ["downloads", "repairs", "supplements"];
    private static readonly string[] GeneratedBody = ["model3.json", "skin.json", "data.json", "painting.json",
        "source-model.json", "source-skin.json", "hits.json", "wallpaper.json"];
    private static readonly string[] TextFields = ["texts", "text", "textLanguage", "subtitle", "dialogue"];
    private sealed record VoiceDocument(string Path, JsonObject Data, bool ForCharacter, bool ForWallpaper);
    private sealed record VoiceTrack(JsonObject Line, string Path);
    internal sealed record Plan(string? DownloadKey, HashSet<string> Body, HashSet<string> Thumbnails,
        HashSet<string> Metadata, HashSet<string> Exploration, string Palette, HashSet<string> VoiceIds,
        Dictionary<string, bool> Available);

    private string Data => Path.Combine(root, "data");
    private string MetadataIndex => Path.Combine(root, "metadata", "local-resources.json");
    private bool SafeFile(string path) => ManagedResourceMerge.IsInside(root, path) && File.Exists(path) &&
        ManagedResourceMerge.HasPlainPath(path);

    private JsonObject? Receipt(string folder, bool body = false)
    {
        var allowed = body ? Categories.Take(2) : Categories;
        if (!allowed.Any(category => ManagedResourceMerge.IsInside(Path.Combine(Data, category), folder))) return null;
        var receipt = Path.Combine(folder, "download-manifest.json");
        return SafeFile(receipt) && OnlineService.ReadObject(receipt) is {} doc && ManagedResourceMerge.IsManagedReceipt(doc) ? doc : null;
    }

    private string? PackageFile(string folder, string name)
    {
        try
        {
            var full = OnlineService.SafePath(folder, name);
            return SafeFile(full) ? full : null;
        }
        catch (Exception error) when (error is InvalidDataException or ArgumentException) { return null; }
    }

    private IEnumerable<string> Documents(LibraryItem item)
    {
        foreach (var path in AudioMaintenance.ManifestPaths(item, root))
        {
            if (!SafeFile(path)) continue;
            if (Paths.Equals(path, OnlineService.InstalledVoiceManifest(root, item.Id)) || Paths.Equals(path, SharedDownloadAudio.CharacterManifest(root,item)) ||
                Paths.Equals(path, SharedDownloadAudio.CharacterManifest(root,item,SharedDownloadAudio.PreviousFolder)) ||
                Receipt(Path.GetDirectoryName(path)!) is not null) yield return path;
        }
    }

    private IEnumerable<string> Dialogue(LibraryItem item) =>
        new[] { item.ResourceDirectory, item.SupplementDirectory }.OfType<string>()
            .Where(folder => Receipt(folder) is not null).Select(folder => Path.Combine(folder, "dialogue.json")).Where(SafeFile);

    private IEnumerable<string> VoiceFolders(LibraryItem item) => new[] { item.ResourceDirectory, item.SupplementDirectory }
        .OfType<string>().Where(folder => Receipt(folder) is not null).Distinct(Paths);

    private IEnumerable<string> InstalledVoiceFiles(string folder)
    {
        if (Receipt(folder)?["files"] is not JsonObject files) yield break;
        foreach (var (relative, value) in files)
        {
            if (!relative.StartsWith("audio/", StringComparison.OrdinalIgnoreCase)) continue;
            var shared = value?["sharedFile"]?.ToString();
            if (shared is not null && SharedDownloadAudio.Resolve(root, shared) is {} path && SafeFile(path)) yield return path;
            else if (PackageFile(folder, relative) is {} local) yield return local;
        }
    }

    private static string? Character(LibraryItem item) => item.Metadata is {} info &&
        info.TryGetProperty("identityStatus", out var identity) && identity.ValueEquals("confirmed") &&
        info.TryGetProperty("groupId", out var group) ? group.ToString() : null;

    private static string? IndexPath(JsonNode? node) => node is JsonObject record &&
        record["resourceDirectory"] is JsonValue value && value.TryGetValue<string>(out var path) ? path : null;

    internal Plan Review(LibraryItem item, LibraryItem[] all)
    {
        var receipt = Receipt(item.ResourceDirectory, body: true);
        var downloadKey = receipt?["key"]?.ToString();
        var body = new HashSet<string>(Paths);
        if (downloadKey?.StartsWith(item.Kind + ":", StringComparison.Ordinal) == true && item.ClearedDownloadKey is null)
        {
            var downloaded = receipt?["files"] as JsonObject;
            var names = GeneratedBody.Append(item.Name + ".animator.json")
                .Concat(downloaded?.Select(entry => entry.Key) ?? [])
                .Append(Path.GetRelativePath(item.ResourceDirectory, item.EntryFile).Replace('\\', '/'));
            foreach (var name in names)
                if (!name.StartsWith("audio/", StringComparison.OrdinalIgnoreCase) &&
                    !AudioMaintenance.Extensions.Contains(Path.GetExtension(name), Paths) &&
                    name is not ("audio.json" or "dialogue.json" or "resource-metadata.json" or "download-manifest.json" or "receipts.json") &&
                    PackageFile(item.ResourceDirectory, name) is {} path) body.Add(path);
        }

        var thumbnails = new[] { library.PreviewImages.ActualPath(item.Id, "png"), library.PreviewImages.ActualPath(item.Id, "webp"),
            Path.Combine(root, item.IndexPath, "thumbnail.png"), Path.Combine(root, item.IndexPath, "thumbnail.webp") }.Where(SafeFile).ToHashSet(Paths);
        var metadata = new[] { item.ResourceDirectory, item.SupplementDirectory }.OfType<string>()
            .Where(folder => Receipt(folder) is not null).Select(folder => Path.Combine(folder, "resource-metadata.json")).Where(SafeFile).ToHashSet(Paths);
        var localMetadata = SafeFile(MetadataIndex) && OnlineService.ReadObject(MetadataIndex)?["resources"] is JsonArray records &&
            records.Any(record => Paths.Equals(IndexPath(record), item.ResourceDirectory));
        var exploration = new HashSet<string>(Paths);
        if (item.Kind == "live2d")
        {
            var file = Path.Combine(Data, "exploration", item.Id + ".json");
            if (SafeFile(file)) exploration.Add(file);
            var images = Path.Combine(root, "cache", "flow", item.Id);
            if (ManagedResourceMerge.IsInside(Path.Combine(root, "cache", "flow"), images) &&
                Directory.Exists(images) && ManagedResourceMerge.HasPlainPath(images))
                exploration.UnionWith(AudioMaintenance.SafeFiles(images).Where(SafeFile));
        }
        var group = Character(item);
        var voiceIds = all.Where(other => other.Id == item.Id || group is not null && Character(other) == group)
            .Where(other => Documents(other).Any(path => OnlineService.ReadObject(path) is {} doc && Tracks(path, doc).Any()) ||
                VoiceFolders(other).Any(folder => InstalledVoiceFiles(folder).Any()))
            .Select(other => other.Id).ToHashSet(StringComparer.Ordinal);
        var subtitles = Dialogue(item).Any() || Documents(item).Any(path => OnlineService.ReadObject(path) is {} doc && HasText(doc));
        var palette = library.ClearPalettePath(item.Id);
        var available = new Dictionary<string, bool>
        {
            ["body"] = body.Count > 0, ["voice"] = voiceIds.Count > 0, ["subtitles"] = subtitles,
            ["thumbnail"] = thumbnails.Count > 0, ["metadata"] = metadata.Count > 0 || localMetadata,
            ["animation"] = exploration.Count > 0, ["duration"] = item.UsageSeconds > 0,
            ["lastUsed"] = item.LastAccess is not null || item.LastViewedAt is not null,
            ["palette"] = SafeFile(palette) || item.Palette is not null
        };
        return new(downloadKey, body, thumbnails, metadata, exploration, palette, voiceIds, available);
    }

    private IEnumerable<VoiceTrack> Tracks(string manifest, JsonObject document)
    {
        var folder = Path.GetDirectoryName(manifest)!;
        var ownFiles = Receipt(folder) is not null;
        foreach (var (line, _) in AudioMaintenance.Lines(document))
        {
            var relative = line["file"]!.ToString();
            var shared = SharedDownloadAudio.Resolve(root, relative);
            if (shared is not null && SafeFile(shared)) yield return new(line, shared);
            else if (ownFiles && AudioMaintenance.Resolve(manifest, relative) is {} local && SafeFile(local))
                yield return new(line, local);
        }
    }

    private static bool HasText(JsonNode? doc) => doc switch
    {
        JsonObject obj => obj.Any(pair => TextFields.Contains(pair.Key) || HasText(pair.Value)),
        JsonArray array => array.Any(HasText),
        _ => false
    };

    private static void StripText(JsonNode doc)
    {
        if (doc is JsonObject obj)
        {
            foreach (var key in TextFields) obj.Remove(key);
            foreach (var child in obj.Select(pair => pair.Value).OfType<JsonNode>()) StripText(child);
        }
        else if (doc is JsonArray array)
            foreach (var child in array.OfType<JsonNode>()) StripText(child);
    }

    private IEnumerable<string> AudioManifests(LibraryItem[] all)
    {
        var managed = Categories.Select(category => Path.Combine(Data, category))
            .Concat(SharedDownloadAudio.StorageFolders.Select(folder=>Path.Combine(root,folder)))
            .Where(folder => Directory.Exists(folder) && ManagedResourceMerge.HasPlainPath(folder))
            .SelectMany(folder => Directory.EnumerateFiles(folder, "audio.json", new EnumerationOptions
            { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint }));
        return managed.Concat(all.SelectMany(item => AudioMaintenance.ManifestPaths(item, root))).Distinct(Paths);
    }

    internal void Apply(LibraryItem item, LibraryItem[] all, Plan plan, HashSet<string> actions)
    {
        var files = new HashSet<string>(Paths);
        var edits = new Dictionary<string, JsonObject>(Paths);
        if (actions.Contains("body")) files.UnionWith(plan.Body);
        if (actions.Contains("thumbnail")) files.UnionWith(plan.Thumbnails);
        if (actions.Contains("animation")) files.UnionWith(plan.Exploration);
        if (actions.Contains("palette") && SafeFile(plan.Palette)) files.Add(plan.Palette);
        if (actions.Contains("metadata"))
        {
            files.UnionWith(plan.Metadata);
            if (SafeFile(MetadataIndex) && OnlineService.ReadObject(MetadataIndex) is {} metadata && metadata["resources"] is JsonArray records)
            {
                var count = records.Count;
                for (var index = count - 1; index >= 0; index--)
                    if (Paths.Equals(IndexPath(records[index]), item.ResourceDirectory)) records.RemoveAt(index);
                if (records.Count != count) edits[MetadataIndex] = metadata;
            }
        }

        var clearVoice = actions.Contains("voice");
        var clearText = actions.Contains("subtitles");
        if (clearVoice || clearText)
        {
            var wallpaper = clearText ? Documents(item).ToHashSet(Paths) : new(Paths);
            var voice = clearVoice ? all.Where(other => plan.VoiceIds.Contains(other.Id)).SelectMany(Documents).ToHashSet(Paths) : new(Paths);
            var folders = clearVoice ? all.Where(other => plan.VoiceIds.Contains(other.Id)).SelectMany(VoiceFolders).ToHashSet(Paths) : new(Paths);
            var documents = wallpaper.Union(voice).Select(path =>
                new VoiceDocument(path, OnlineService.ReadObject(path) ?? throw new IOException("无法读取语音清单"), voice.Contains(path), wallpaper.Contains(path))).ToArray();
            var removable = new HashSet<string>(Paths);
            removable.UnionWith(folders.SelectMany(InstalledVoiceFiles));
            foreach (var doc in documents)
            {
                if (doc.ForCharacter)
                {
                    foreach (var track in Tracks(doc.Path, doc.Data).ToArray())
                    {
                        track.Line.Remove("file");
                        removable.Add(track.Path);
                    }
                }
                if (doc.ForWallpaper) StripText(doc.Data);
                edits[doc.Path] = doc.Data;
            }
            if (removable.Count > 0)
            {
                foreach (var path in AudioManifests(all).Where(path => !voice.Contains(path)))
                {
                    var doc = OnlineService.ReadObject(path);
                    if (doc is null) continue;
                    foreach (var (line, _) in AudioMaintenance.Lines(doc))
                    {
                        var reference = line["file"]!.ToString();
                        var file = SharedDownloadAudio.Resolve(root, reference) ?? AudioMaintenance.Resolve(path, reference);
                        if (file is not null) removable.Remove(file);
                    }
                }
                foreach (var folder in all.Where(other => !plan.VoiceIds.Contains(other.Id)).SelectMany(VoiceFolders).Distinct(Paths))
                    if (!folders.Contains(folder)) removable.ExceptWith(InstalledVoiceFiles(folder));
                files.UnionWith(removable);
                foreach (var path in removable.Where(path => SharedDownloadAudio.IsStoragePath(root,path)))
                    if (SafeFile(path + ".json")) files.Add(path + ".json");
                foreach (var folder in folders)
                {
                    if (Receipt(folder) is not {} receipt || receipt["files"] is not JsonObject entries) continue;
                    var references = entries.Where(pair => pair.Key.StartsWith("audio/", StringComparison.OrdinalIgnoreCase)).Select(pair => pair.Key).ToArray();
                    foreach (var reference in references) entries.Remove(reference);
                    edits[Path.Combine(folder, "download-manifest.json")] = receipt;
                    if (SafeFile(Path.Combine(folder, "receipts.json"))) edits[Path.Combine(folder, "receipts.json")] = entries;
                }
            }
            if (clearText) files.UnionWith(Dialogue(item));
        }

        var staging = Path.Combine(root, "cache", "wallpaper-clear", Guid.NewGuid().ToString("N"));
        if (!ManagedResourceMerge.HasPlainAncestors(staging) || files.Concat(edits.Keys).Any(path => !SafeFile(path)))
            throw new IOException("清除范围已改变或包含外部路径");
        var originals = new List<(string Source, string Backup)>();
        var safeToRemoveStaging = false;
        try
        {
            Directory.CreateDirectory(staging);
            foreach (var path in files.Concat(edits.Keys).Distinct(Paths))
            {
                var backup = Path.Combine(staging, originals.Count.ToString());
                File.Move(path, backup);
                originals.Add((path, backup));
                if (edits.TryGetValue(path, out var doc)) OnlineService.Write(path, doc);
            }
            library.ApplyClear(item.Id, actions, plan.DownloadKey, plan.VoiceIds);
            safeToRemoveStaging = true;
        }
        catch
        {
            foreach (var (source, backup) in originals.AsEnumerable().Reverse()) File.Move(backup, source, overwrite: true);
            safeToRemoveStaging = true;
            throw;
        }
        finally
        {
            if (safeToRemoveStaging && Directory.Exists(staging) && ManagedResourceMerge.IsInside(Path.Combine(root, "cache", "wallpaper-clear"), staging) &&
                ManagedResourceMerge.HasPlainPath(staging))
                Directory.Delete(staging, recursive: true);
        }
    }
}

public sealed partial class WallpaperLibrary
{
    internal string ClearPalettePath(string id) => PalettePath(id);

    internal void ApplyClear(string id, HashSet<string> actions, string? downloadKey, HashSet<string> voiceIds)
    {
        Edit(state =>
        {
            var item = state.Items.First(entry => entry.Id == id);
            if (actions.Contains("body"))
            {
                item.ClearedDownloadKey = downloadKey ?? throw new InvalidDataException("未登记壁纸下载来源");
                Validate(item);
                item.ResourceRevision++;
                if (state.SelectedId == id) state.SelectedId = null;
            }
            if (actions.Contains("duration")) item.UsageSeconds = 0;
            if (actions.Contains("lastUsed")) item.LastViewedAt = item.LastAccess = null;
            if (actions.Contains("thumbnail"))
            {
                item.ActualThumbnailCleared = true;
                item.HasThumbnail = false;
                item.ThumbnailRelativePath = "";
                item.ThumbnailVersion++;
            }
            if (actions.Contains("palette"))
            {
                item.Palette = null;
                _paletteFiles.Remove(id);
                _paletteRecovered.Add(id);
            }
            if (actions.Contains("metadata")) item.Metadata = null;
            if (actions.Contains("subtitles")) item.SubtitlesCleared = true;
            if (actions.Contains("voice"))
                foreach (var other in state.Items.Where(entry => voiceIds.Contains(entry.Id)))
                {
                    other.VoiceCleared = true;
                    if (other.Id != id) SaveItem(other);
                }
            SaveItem(item);
            return true;
        });
    }

    internal void RestoreDownloadedComponents(string id, bool voice, bool subtitles) => Edit(state =>
    {
        var item = state.Items.First(entry => entry.Id == id);
        if ((!voice || !item.VoiceCleared) && (!subtitles || !item.SubtitlesCleared)) return false;
        if (voice) item.VoiceCleared = false;
        if (subtitles) item.SubtitlesCleared = false;
        SaveItem(item);
        return true;
    });
}

public sealed partial class AppRuntime
{
    private async Task HandleWallpaperClear(string command, JsonElement value)
    {
        var id = value.GetProperty("id").GetString()!;
        try
        {
            var clear = new WallpaperClear(Paths.DataDirectory, Library);
            if (command == "library.clear.review")
            {
                var review = await Task.Run(() =>
                {
                    var item = Library.Find(id) ?? throw new InvalidOperationException("壁纸索引不存在");
                    return clear.Review(item, Library.Snapshot().Items.ToArray());
                });
                Settings?.PostMessage(new { type = "library.clear.review", id, review.Available });
                return;
            }
            if (_audioMutationActive || _audioToolJob?.IsActive == true || LibraryBusy || VideoBusy || _pictureExportBusy ||
                _thumbnailActive.Contains(id) || _paletteBusy || Online.Jobs.Any(job => job.Status is "downloading" or "validating") ||
                Jobs.Any(job => job.IsActive && job.Kind == "super-resolution" && job.ItemId == id))
                throw new InvalidOperationException("请等当前资源处理任务完成后再清除");

            var actions = value.GetProperty("actions").EnumerateArray().Select(option => option.GetString()!).ToHashSet();
            if (actions.Count == 0) return;
            var lockPath = Path.Combine(Paths.DataDirectory, "network", "transfer.lock");
            if (!ManagedResourceMerge.HasPlainAncestors(lockPath)) throw new IOException("下载锁不在程序管理的目录内");
            Directory.CreateDirectory(Path.GetDirectoryName(lockPath)!);
            _audioMutationActive = true;
            LibraryBusy = true;
            try
            {
                using (var lease = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
                {
                    FlushUsage();
                    if (actions.Contains("body") || actions.Contains("thumbnail"))
                    {
                        _thumbnailQueue.Remove(id);
                        _thumbnailPriority.Remove(id);
                    }
                    var active = CurrentItem;
                    if ((actions.Contains("voice") || actions.Contains("subtitles")) && Live2D is not null)
                        SendLive2D(new { type = "runtime.command", command = "audio.stop" });
                    var updated = await Task.Run(() =>
                    {
                        var item = Library.Find(id) ?? throw new InvalidOperationException("壁纸索引不存在");
                        var all = Library.Snapshot().Items.ToArray();
                        var plan = clear.Review(item, all);
                        if (actions.Any(action => !plan.Available.GetValueOrDefault(action)))
                            throw new InvalidOperationException("可清除项目已改变，请重新打开清除窗口");
                        clear.Apply(item, all, plan, actions);
                        return active is not null ? Library.Find(active.Id) : null;
                    });
                    _audioToolPlan = null;
                    if (ReferenceEquals(CurrentItem, active) && updated is not null)
                    {
                        CurrentItem = updated.ClearedDownloadKey is not null ? null : updated;
                        if (Live2D is not null && (CurrentItem is null || active!.Id == id && actions.Contains("animation")))
                        {
                            _live2dStatus = null;
                            _inventory = null;
                            await Live2D.NavigateItemAsync(CurrentItem);
                        }
                        else if (Live2D is not null && (actions.Contains("voice") || actions.Contains("subtitles") && updated.Id == id))
                            await Live2D.ReloadAudioAsync(updated);
                    }
                }
            }
            finally
            {
                LibraryBusy = false;
                _audioMutationActive = false;
                Online.ScheduleDownloads();
                LibraryRevision++;
                SendLibraryState();
                SendSettingsState();
            }
            Settings?.PostMessage(new { type = "library.clear.done", id });
        }
        catch (Exception error) { Settings?.PostMessage(new { type = "library.clear.error", id, error = error.Message }); }
    }
}
