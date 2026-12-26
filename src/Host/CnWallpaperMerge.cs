using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class CnWallpaperMerge(string root)
{
    internal sealed record Package(string Kind, string Asset, string SourceReceipt, string? TargetReceipt)
    {
        public bool Duplicate => TargetReceipt is not null;
    }

    private sealed record Journal(Package[] Packages, Dictionary<string, string> Ids, bool Committed = false);
    internal sealed record Result(int Moved, int Removed, bool Remaining);
    private static readonly string[] Kinds = ["live2d", "picture", "spine"];
    private string Downloads => Path.Combine(root, "data", "downloads");
    private string Cn => Path.Combine(Downloads, "CN");
    private string Work => Path.Combine(root, "network", "cn-wallpaper-merge");
    private string JournalFile => Path.Combine(Work, "plan.json");
    private string Source(Package package) => Path.Combine(Cn, package.Kind, package.Asset);
    private string Destination(Package package) => Path.Combine(Downloads, "International", package.Kind, package.Asset);
    private string Trash(Package package) => Path.Combine(Work, "duplicates", package.Kind, package.Asset);

    internal Package[] Scan(CancellationToken token)
    {
        if (!Directory.Exists(Cn) || !ManagedResourceMerge.HasPlainPath(Cn)) return [];
        var packages = new List<Package>();
        foreach (var kind in Kinds)
        {
            var folder = Path.Combine(Cn, kind);
            if (!Directory.Exists(folder) || !ManagedResourceMerge.HasPlainPath(folder)) continue;
            foreach (var source in Directory.EnumerateDirectories(folder))
            {
                token.ThrowIfCancellationRequested();
                var asset = Path.GetFileName(source);
                if (!SafeAsset(asset) || Receipt(source, kind, asset) is not {} sourceReceipt || !PlainTree(source)) continue;
                var package = new Package(kind, asset, sourceReceipt, null);
                var target = Destination(package);
                if (!ManagedResourceMerge.HasPlainAncestors(target)) continue;
                if (Directory.Exists(target) || File.Exists(target))
                {
                    var entry = Path.Combine(target, kind == "live2d" ? "model3.json" : "data.json");
                    if (Receipt(target, kind, asset) is not {} targetReceipt || !PlainTree(target) ||
                        !WallpaperLibrary.IsResourceComplete(kind, target, entry)) continue;
                    package = package with { TargetReceipt = targetReceipt };
                }
                packages.Add(package);
            }
        }
        return packages.ToArray();
    }

    internal bool HasCnDirectory => Directory.Exists(Cn);
    internal bool HasPendingMigration => File.Exists(JournalFile);

    private static bool SafeAsset(string asset) =>
        asset.Length is > 0 and <= 180 && !asset.Contains("..") && asset.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;

    private static string? Receipt(string folder, string kind, string asset)
    {
        var receipt = Path.Combine(folder, "download-manifest.json");
        if (!File.Exists(receipt) || !ManagedResourceMerge.HasPlainPath(receipt) ||
            OnlineService.ReadObject(receipt) is not {} document || !ManagedResourceMerge.IsManagedReceipt(document) ||
            document["key"]?.ToString() != $"{kind}:{asset}") return null;
        return AudioMaintenance.Hash(receipt);
    }

    private static bool PlainTree(string directory)
    {
        if (!ManagedResourceMerge.HasPlainPath(directory)) return false;
        foreach (var entry in Directory.EnumerateFileSystemEntries(directory))
        {
            var attributes = File.GetAttributes(entry);
            if ((attributes & FileAttributes.ReparsePoint) != 0) return false;
            if ((attributes & FileAttributes.Directory) != 0)
            {
                if (!PlainTree(entry)) return false;
            }
            else if ((attributes & FileAttributes.ReadOnly) != 0) return false;
        }
        return true;
    }

    internal Result Apply(Package[] requested, WallpaperLibrary library, OnlineService online)
    {
        if (HasPendingMigration) throw new IOException("上次壁纸合并尚未完成，请重启后继续");
        var current = Scan(CancellationToken.None);
        if (!requested.ToHashSet().SetEquals(current))
            throw new IOException("下载目录已改变，请重新扫描合并清单");
        if (current.Length == 0)
        {
            RemoveEmptyCn();
            return new(0, 0, HasCnDirectory);
        }
        if (!ManagedResourceMerge.HasPlainAncestors(Work)) throw new IOException("合并目录包含链接");
        var index = library.IndexSnapshot();
        var ids = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var package in current.Where(package => package.Duplicate))
        {
            var source = index.Items.FirstOrDefault(item => SamePath(item.ResourceDirectory, Source(package)));
            var target = index.Items.FirstOrDefault(item => SamePath(item.ResourceDirectory, Destination(package)));
            if (source is not null && target is not null && source.Id != target.Id) ids[source.Id] = target.Id;
        }
        var journal = new Journal(current, ids);
        OnlineService.Write(JournalFile, journal);
        Complete(journal, library, online);
        return new(current.Count(package => !package.Duplicate), current.Count(package => package.Duplicate), HasCnDirectory);
    }

    internal void Recover(WallpaperLibrary library)
    {
        if (!HasPendingMigration) return;
        if (!ManagedResourceMerge.HasPlainPath(JournalFile)) throw new IOException("合并日志包含链接");
        var leasePath = Path.Combine(root, "network", "transfer.lock");
        if (!ManagedResourceMerge.HasPlainAncestors(leasePath)) throw new IOException("下载锁不在程序管理的目录内");
        using var lease = new FileStream(leasePath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        var journal = JsonSerializer.Deserialize<Journal>(File.ReadAllText(JournalFile), WallpaperLibrary.Json) ??
            throw new InvalidDataException("合并日志无效");
        Complete(journal, library, null);
    }

    private void Complete(Journal journal, WallpaperLibrary library, OnlineService? online)
    {
        if (!journal.Committed)
        {
            foreach (var package in journal.Packages)
            {
                if (!Kinds.Contains(package.Kind) || !SafeAsset(package.Asset)) throw new InvalidDataException("合并日志包含无效路径");
                var source = Source(package);
                var destination = Destination(package);
                var output = package.Duplicate ? Trash(package) : destination;
                if (!ManagedResourceMerge.HasPlainAncestors(output)) throw new IOException("合并目录包含链接");
                if (package.Duplicate && Receipt(destination, package.Kind, package.Asset) != package.TargetReceipt)
                    throw new IOException("International 壁纸已改变：" + package.Asset);
                if (Directory.Exists(source))
                {
                    if (Receipt(source, package.Kind, package.Asset) != package.SourceReceipt || !PlainTree(source))
                        throw new IOException("CN 壁纸已改变：" + package.Asset);
                    Directory.CreateDirectory(Path.GetDirectoryName(output)!);
                    Directory.Move(source, output);
                }
                else if (Receipt(output, package.Kind, package.Asset) != package.SourceReceipt)
                    throw new IOException("无法找到已移动的壁纸：" + package.Asset);
            }

            var paths = journal.Packages.Select(package => (Old: Source(package), New: Destination(package), package.Duplicate)).ToArray();
            library.ConsolidateDownloads(paths, Cn, Path.Combine(Downloads, "International"));
            if (online is not null) online.RelocateDownloadJobs(paths, journal.Ids);
            else RewriteDocument(Path.Combine(root, "network", "jobs.json"), paths, journal.Ids);
            var relocated = paths.Where(path => !path.Duplicate).ToArray();
            RewriteDocument(Path.Combine(root, "metadata", "local-resources.json"), relocated, []);
            var sr = Path.Combine(root, "data", "super-resolution");
            if (Directory.Exists(sr) && ManagedResourceMerge.HasPlainPath(sr))
                foreach (var file in Directory.EnumerateFiles(sr, "version.json", new EnumerationOptions
                {
                    RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint
                }))
                    RewriteDocument(file, relocated, []);
            OnlineService.Write(JournalFile, journal with { Committed = true });
        }

        foreach (var package in journal.Packages.Where(package => package.Duplicate))
        {
            if (!Kinds.Contains(package.Kind) || !SafeAsset(package.Asset)) throw new InvalidDataException("合并日志包含无效路径");
            var trash = Trash(package);
            if (!Directory.Exists(trash)) continue;
            if (!ManagedResourceMerge.IsInside(Work, trash) || !PlainTree(trash))
                throw new IOException("无法清理合并暂存目录");
            Directory.Delete(trash, recursive: true);
        }
        RemoveEmptyCn();
        File.Delete(JournalFile);
    }

    private void RemoveEmptyCn()
    {
        if (!Directory.Exists(Cn) || !ManagedResourceMerge.HasPlainPath(Cn)) return;
        foreach (var kind in Kinds) RemoveEmpty(Path.Combine(Cn, kind));
        RemoveEmpty(Cn);
    }

    private static void RemoveEmpty(string directory)
    {
        if (Directory.Exists(directory) && ManagedResourceMerge.HasPlainPath(directory) &&
            !Directory.EnumerateFileSystemEntries(directory).Any()) Directory.Delete(directory);
    }

    private static void RewriteDocument(string path, (string Old, string New, bool Duplicate)[] paths, Dictionary<string, string> ids)
    {
        if (!File.Exists(path) || !ManagedResourceMerge.HasPlainPath(path)) return;
        var data = JsonNode.Parse(File.ReadAllText(path));
        if (data is null) return;
        var before = data.DeepClone();
        Rewrite(data, paths, ids);
        if (!JsonNode.DeepEquals(data, before)) OnlineService.Write(path, data);
    }

    internal static void Rewrite(JsonNode data, (string Old, string New, bool Duplicate)[] paths, Dictionary<string, string> ids)
    {
        foreach (var (old, next, _) in paths) AppRuntime.RewritePaths(data, old, next);
        if (data is not JsonObject document || document["jobs"] is not JsonArray jobs) return;
        foreach (var job in jobs.OfType<JsonObject>())
        {
            if (job["libraryId"]?.ToString() is {} libraryId && ids.TryGetValue(libraryId, out var retained)) job["libraryId"] = retained;
            if (job["plan"] is JsonObject plan && plan["replaceItemId"]?.ToString() is {} replaceId && ids.TryGetValue(replaceId, out retained))
                plan["replaceItemId"] = retained;
        }
    }

    internal static bool SamePath(string first, string second) => first.Equals(second, StringComparison.OrdinalIgnoreCase);
}
