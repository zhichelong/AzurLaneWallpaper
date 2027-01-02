using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32.SafeHandles;

namespace AzurLaneWallpaper;

internal sealed class ManagedResourceMerge(string dataRoot)
{
    internal sealed record FilePair(string Keep, string Replace, long Bytes, string Sha256);
    internal sealed record Result(int Count, long Bytes, int Skipped);
    private sealed record Candidate(string Path, string Group, bool Shared, long Bytes);
    private sealed record Verified(Candidate File, FileIdentity Identity, string Sha256);
    private readonly record struct FileIdentity(uint Volume, ulong Index);
    private static readonly EnumerationOptions ManagedFiles = new()
    {
        RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint
    };
    private static readonly HashSet<string> VoiceExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".ogg", ".wav", ".m4a", ".aac", ".mp3", ".flac", ".opus"
    };

    internal static bool IsInside(string folder, string path) =>
        Path.GetFullPath(path).StartsWith(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)) +
            Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

    internal static bool IsManagedReceipt(JsonObject receipt) => StringValue(receipt["provider"]) is
        "nagami-exported" or "nagami-exported-with-official-scene-supplement";

    // GetFullPath is lexical. Check every ancestor before traversing or replacing anything.
    internal static bool HasPlainPath(string path)
    {
        for (var current = Path.GetFullPath(path); current is not null; current = Path.GetDirectoryName(current))
        {
            if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0) return false;
        }
        return true;
    }

    internal static bool HasPlainAncestors(string path)
    {
        for (var current = Path.GetFullPath(path); current is not null; current = Path.GetDirectoryName(current))
        {
            try
            {
                if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0) return false;
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }
        return true;
    }

    private IEnumerable<Candidate> Candidates(CancellationToken token)
    {
        var data = Path.Combine(dataRoot, "data");
        foreach (var category in new[] { "downloads", "repairs", "supplements" })
        {
            var folder = Path.Combine(data, category);
            if (!Directory.Exists(folder) || !HasPlainPath(folder)) continue;
            foreach (var path in Directory.EnumerateFiles(folder, "download-manifest.json", ManagedFiles))
            {
                token.ThrowIfCancellationRequested();
                if (OnlineService.ReadObject(path) is not { } receipt ||
                    !IsManagedReceipt(receipt) ||
                    receipt["files"] is not JsonObject files) continue;
                var package = Path.GetDirectoryName(path)!;
                var metadataPath = Path.Combine(package, "resource-metadata.json");
                if (!File.Exists(metadataPath) || !HasPlainPath(metadataPath)) continue;
                var metadata = OnlineService.ReadObject(metadataPath);
                if (StringValue(metadata?["identityStatus"]) != "confirmed") continue;
                var group = CharacterId(metadata?["groupId"]);

                if (group is null) continue;

                var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var (relative, node) in files)
                {
                    var isAudio = relative.StartsWith("audio/", StringComparison.OrdinalIgnoreCase);
                    if (!isAudio || node is not JsonObject entry || entry["sharedFile"] is not null) continue;
                    if (GetCandidate(package, relative, group, shared: false) is { } file && names.Add(file.Path))
                        yield return file;
                }
                // Previously converted local voice files can be newer than their original receipt.
                var audioPath = Path.Combine(package, "audio.json");
                if (!File.Exists(audioPath) || !HasPlainPath(audioPath) || OnlineService.ReadObject(audioPath) is not { } audio) continue;
                foreach (var (line, _) in AudioMaintenance.Lines(audio))
                {
                    if (StringValue(line["file"]) is { } relative && relative.StartsWith("audio/", StringComparison.OrdinalIgnoreCase) &&
                        GetCandidate(package, relative, group, shared: false) is { } file && names.Add(file.Path))
                        yield return file;
                }
            }
        }

        foreach(var folder in SharedDownloadAudio.StorageFolders)
        {
            var shared = Path.TrimEndingDirectorySeparator(Path.Combine(dataRoot,folder));
            if (!Directory.Exists(shared) || !HasPlainPath(shared)) continue;
            foreach (var path in Directory.EnumerateFiles(shared, "*", ManagedFiles))
            {
                token.ThrowIfCancellationRequested();
                var relative = Path.GetRelativePath(shared, path).Replace('\\', '/');
                if (!SharedDownloadAudio.IsTrack(relative)) continue;
                if (GetCandidate(shared, relative, relative.Split('/')[0], shared: true) is { } file)
                    yield return file;
            }
        }
    }

    private static string? StringValue(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static string? CharacterId(JsonNode? node) =>
        node?.ToString() is { Length: > 0 } id && id.All(char.IsAsciiDigit) ? id : null;

    private static Candidate? GetCandidate(string package, string relative, string group, bool shared)
    {
        try
        {
            if (!VoiceExtensions.Contains(Path.GetExtension(relative))) return null;
            var path = OnlineService.SafePath(package, relative);
            var file = new FileInfo(path);
            if (!file.Exists || file.Length == 0 || !HasPlainPath(path) || file.IsReadOnly) return null;
            return new(path, group, shared, file.Length);
        }
        catch (Exception error) when (error is IOException or InvalidDataException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    internal FilePair[] Scan(CancellationToken token)
    {
        var result = new List<FilePair>();
        var candidates = Candidates(token).GroupBy(file => (file.Group, file.Bytes));
        foreach (var group in candidates)
        {
            if (group.Count() < 2) continue;
            var verified = group.Select(file => Verify(file, token)).OfType<Verified>();
            foreach (var matches in verified.GroupBy(file => (file.Sha256, file.Identity.Volume)))
            {
                var files = matches.OrderBy(file => !file.File.Shared)
                    .ThenBy(file => file.File.Path, StringComparer.OrdinalIgnoreCase).ToArray();
                if (files.Length < 2) continue;
                var keep = files[0];
                foreach (var duplicate in files.Skip(1).DistinctBy(file => file.File.Path, StringComparer.OrdinalIgnoreCase))
                {
                    if (duplicate.Identity != keep.Identity)
                        result.Add(new(keep.File.Path, duplicate.File.Path, duplicate.File.Bytes, keep.Sha256));
                }
            }
        }
        return result.ToArray();
    }

    private static Verified? Verify(Candidate file, CancellationToken token)
    {
        try
        {
            using var stream = Open(file.Path);
            var hash = Hash(stream, token);
            return stream.Length == file.Bytes
                ? new(file, GetIdentity(stream).Identity, hash) : null;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception)
        {
            return null;
        }
    }

    internal Result Apply(IReadOnlyList<FilePair> pairs, CancellationToken token)
    {
        var count = 0;
        var skipped = 0;
        long bytes = 0;
        // Recheck each pair immediately before its atomic replacement. A failed or
        // interrupted run can leave completed links, but never a missing file.
        foreach (var pair in pairs)
        {
            if (token.IsCancellationRequested) break;
            try
            {
                var reclaimed = Link(pair, token);
                if (reclaimed is null) { skipped++; continue; }
                count++;
                bytes += reclaimed.Value;
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception)
            {
                skipped++;
            }
        }
        return new(count, bytes, skipped);
    }

    private long? Link(FilePair pair, CancellationToken token)
    {
        var data = Path.Combine(dataRoot, "data");
        if (!IsInside(data, pair.Keep) || !IsInside(data, pair.Replace) ||
            !HasPlainPath(pair.Keep) || !HasPlainPath(pair.Replace)) return null;
        using var source = Open(pair.Keep, allowReplace: true);
        using var target = Open(pair.Replace, allowReplace: true);
        var sourceIdentity = GetIdentity(source).Identity;
        var targetFile = GetIdentity(target);
        if (sourceIdentity == targetFile.Identity || sourceIdentity.Volume != targetFile.Identity.Volume ||
            source.Length != pair.Bytes || target.Length != pair.Bytes ||
            Hash(source, token) != pair.Sha256 || Hash(target, token) != pair.Sha256) return null;

        var temporary = Path.Combine(Path.GetDirectoryName(pair.Replace)!, ".alw-merge-" + Guid.NewGuid().ToString("N"));
        if (!CreateHardLink(temporary, pair.Keep, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            token.ThrowIfCancellationRequested();
            using var current = Open(pair.Replace, allowReplace: true);
            if (GetIdentity(current).Identity != targetFile.Identity) return null;
            ReplaceOpenFile(temporary, pair.Replace, sourceIdentity);
            return targetFile.Links == 1 ? pair.Bytes : 0;
        }
        finally { File.Delete(temporary); }
    }

    private static FileStream Open(string path, bool allowReplace = false) =>
        new(path, FileMode.Open, FileAccess.Read, allowReplace ? FileShare.Read | FileShare.Delete : FileShare.Read, 65536, FileOptions.SequentialScan);

    private static string Hash(Stream stream, CancellationToken token) =>
        Convert.ToHexString(SHA256.HashDataAsync(stream, token).AsTask().GetAwaiter().GetResult());

    private static (FileIdentity Identity, uint Links) GetIdentity(FileStream file)
        => GetIdentity(file.SafeFileHandle);

    private static (FileIdentity Identity, uint Links) GetIdentity(SafeFileHandle handle)
    {
        if (!GetFileInformationByHandle(handle, out var information)) throw new Win32Exception(Marshal.GetLastWin32Error());
        return (new(information.VolumeSerial, ((ulong)information.IndexHigh << 32) | information.IndexLow), information.NumberOfLinks);
    }

    private static void ReplaceOpenFile(string temporary, string target, FileIdentity expectedSource)
    {
        const uint deleteAccess = 0x10000;
        const uint openExisting = 3;
        const int fileRenameInfoEx = 22;
        const int replaceExisting = 1, posixSemantics = 2;
        using var handle = CreateFile(temporary, deleteAccess, FileShare.Read | FileShare.Write | FileShare.Delete,
            IntPtr.Zero, openExisting, 0, IntPtr.Zero);
        if (handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
        if (GetIdentity(handle).Identity != expectedSource) throw new IOException("待合并文件已改变");

        // FileRenameInfoEx can replace a directory entry while the old file is
        // still open for verification. Its existing readers retain that file.
        var nameOffset = Marshal.OffsetOf<RenameInformation>(nameof(RenameInformation.FileName)).ToInt32();
        var name = target.ToCharArray();
        var nameBytes = name.Length * sizeof(char);
        var bufferSize = nameOffset + nameBytes + sizeof(char);
        var buffer = Marshal.AllocHGlobal(bufferSize);
        try
        {
            Marshal.WriteInt32(buffer, replaceExisting | posixSemantics);
            Marshal.WriteIntPtr(buffer, Marshal.OffsetOf<RenameInformation>(nameof(RenameInformation.RootDirectory)).ToInt32(), IntPtr.Zero);
            Marshal.WriteInt32(buffer, Marshal.OffsetOf<RenameInformation>(nameof(RenameInformation.FileNameLength)).ToInt32(), nameBytes);
            Marshal.Copy(name, 0, buffer + nameOffset, name.Length);
            Marshal.WriteInt16(buffer, nameOffset + nameBytes, 0);
            if (!SetFileInformationByHandle(handle, fileRenameInfoEx, buffer, (uint)bufferSize))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct RenameInformation
    {
        public uint Flags;
        public IntPtr RootDirectory;
        public uint FileNameLength;
        public char FileName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FileInformation
    {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME CreationTime, AccessTime, WriteTime;
        public uint VolumeSerial, SizeHigh, SizeLow, NumberOfLinks, IndexHigh, IndexLow;
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateHardLinkW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateHardLink(string newPath, string existingPath, IntPtr securityAttributes);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInformation information);

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string path, uint access, FileShare share, IntPtr security,
        uint mode, uint flags, IntPtr template);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetFileInformationByHandle(SafeFileHandle handle, int informationClass, IntPtr information, uint size);
}

public sealed partial class AppRuntime
{
    private sealed record MergePreview(string Id, ManagedResourceMerge.FilePair[] Pairs, CnWallpaperMerge.Package[] Packages);
    private readonly Dictionary<string, MergePreview> _mergePreviews = new();
    private CancellationTokenSource? _mergeCancellation;

    private async Task HandleManagedMerge(string command, JsonElement value)
    {
        var kind = value.ValueKind == JsonValueKind.Object && value.TryGetProperty("kind", out var selected)
            ? selected.GetString() : null;
        if (kind is not ("wallpaper" or "voice")) return;
        if (command == "managed.merge.cancel")
        {
            _mergeCancellation?.Cancel();
            return;
        }
        var root = Paths.DataDirectory;
        try
        {
            if (_mergeCancellation is not null) throw new InvalidOperationException("资源合并正在运行");
            if (!ManagedResourceMerge.IsInside(Paths.BaseDirectory, root) || !ManagedResourceMerge.HasPlainPath(root))
                throw new InvalidOperationException("资源合并需要程序目录内的普通数据目录");

            var merger = new ManagedResourceMerge(root);
            var wallpapers = new CnWallpaperMerge(root);
            using var cancellation = new CancellationTokenSource();
            _mergeCancellation = cancellation;
            try
            {
                if (command == "managed.merge.scan")
                {
                    _mergePreviews.Remove(kind);
                    var packages = kind == "wallpaper" ? await Task.Run(() => wallpapers.Scan(cancellation.Token)) : [];
                    var pairs = kind == "voice" ? await Task.Run(() => merger.Scan(cancellation.Token)) : [];
                    var preview = new MergePreview(Guid.NewGuid().ToString("N"), pairs, packages);
                    _mergePreviews[kind] = preview;
                    Settings?.PostMessage(new
                    {
                        type = "managed.merge.preview", kind, preview.Id, count = pairs.Length, bytes = pairs.Sum(pair => pair.Bytes),
                        moved = packages.Count(package => !package.Duplicate), removed = packages.Count(package => package.Duplicate),
                        cnDirectory = kind == "wallpaper" && wallpapers.HasCnDirectory,
                        packages = packages.Take(100).Select(package => new { package.Kind, package.Asset, package.Duplicate }),
                        files = pairs.Take(100).Select(pair => new
                        {
                            keep = Path.GetRelativePath(root, pair.Keep), replace = Path.GetRelativePath(root, pair.Replace)
                        }).ToArray()
                    });
                }
                else if (command == "managed.merge.apply")
                {
                    if (!_mergePreviews.TryGetValue(kind, out var preview) ||
                        !value.TryGetProperty("id", out var id) || id.GetString() != preview.Id)
                        throw new InvalidOperationException("请重新扫描合并清单");
                    if (_audioMutationActive || _audioToolJob?.IsActive == true || VideoBusy || _pictureExportBusy ||
                        kind == "wallpaper" && (LibraryBusy || Jobs.Any(job => job.IsActive && job.Kind == "super-resolution")) ||
                        Online.Jobs.Any(job => job.Status is "downloading" or "validating"))
                        throw new InvalidOperationException("请等下载、导出和音频操作完成后再合并");

                    var network = Path.Combine(root, "network");
                    var lockPath = Path.Combine(network, "transfer.lock");
                    if (!ManagedResourceMerge.HasPlainAncestors(lockPath))
                        throw new IOException("下载锁不在程序管理的目录内");
                    Directory.CreateDirectory(network);
                    _audioMutationActive = true;
                    try
                    {
                        using (var lease = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
                        {
                            _mergePreviews.Remove(kind);
                            if (kind == "wallpaper")
                            {
                                FlushUsage();
                                var result = wallpapers.Apply(preview.Packages, Library, Online);
                                _srStore = null;
                                _audioToolPlan = null;
                                _mergePreviews.Remove("voice");
                                if (CurrentItem is {} current)
                                {
                                    CurrentItem = Library.Find(Library.IndexSnapshot().SelectedId ?? current.Id);
                                    if (CurrentItem is {} refreshed &&
                                        (current.Id != refreshed.Id || current.ResourceDirectory != refreshed.ResourceDirectory))
                                    {
                                        _live2dStatus = null;
                                        _inventory = null;
                                        if (Live2D is not null) await Live2D.NavigateItemAsync(refreshed);
                                    }
                                }
                                _onlineRevision = Online.LibraryRevision;
                                LibraryRevision++;
                                SendOnlineState();
                                SendLibraryState();
                                Settings?.PostMessage(new { type = "managed.merge.done", kind, result.Moved, result.Removed, result.Remaining });
                            }
                            else
                            {
                                var result = await Task.Run(() => merger.Apply(preview.Pairs, cancellation.Token));
                                Settings?.PostMessage(new { type = "managed.merge.done", kind, result.Count, result.Bytes, result.Skipped, cancelled = cancellation.IsCancellationRequested });
                            }
                        }
                    }
                    finally
                    {
                        _audioMutationActive = false;
                        Online.ScheduleDownloads();
                    }
                }
            }
            finally { _mergeCancellation = null; }
        }
        catch (OperationCanceledException) { Settings?.PostMessage(new { type = "managed.merge.cancelled", kind }); }
        catch (Exception error) { Settings?.PostMessage(new { type = "managed.merge.error", kind, error = error.Message }); }
    }
}
