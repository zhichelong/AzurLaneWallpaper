using System.IO;
using System.Net;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

internal static class SharedDownloadAudio
{
    internal const string Folder = "data/audio/character/";
    internal const string PreviousFolder = "audio/character/";
    internal const string LegacyFolder = "data/shared-audio/";
    private const string IndexOrigin = "https://index.local/";
    internal const string UrlPrefix = IndexOrigin + Folder;
    internal static readonly string[] PreviousFolders = [PreviousFolder, LegacyFolder];
    internal static readonly string[] StorageFolders = [Folder, ..PreviousFolders];

    internal static bool IsTrack(string relative) => Regex.IsMatch(relative,
        @"\A[0-9]+/(?:CN|JP|EN|local|tracks)/[a-f0-9]{64}\.(?:ogg|wav|m4a|aac|mp3|flac|opus)\z");

    internal static bool IsCharacterManifest(string relative) => Regex.IsMatch(relative,
        @"\A[0-9]+/wallpapers/w[a-f0-9]+/audio\.json\z");

    internal static bool IsStoragePath(string root, string path) =>
        StorageFolders.Any(folder=>ManagedResourceMerge.IsInside(Path.Combine(root,folder),path));

    internal static string? Resolve(string root, string reference)
    {
        if (!reference.StartsWith(IndexOrigin, StringComparison.Ordinal)) return null;
        var path=reference[IndexOrigin.Length..];
        foreach (var folder in StorageFolders)
        {
            if (!path.StartsWith(folder,StringComparison.Ordinal)) continue;
            var relative=path[folder.Length..];
            if (!IsTrack(relative)) return null;
            var stored=Path.GetFullPath(Path.Combine(root,folder,relative));
            if (folder==Folder || File.Exists(stored)) return stored;
            // During partial migrations an older reference can name an
            // asset that has already been moved to the newer store.
            return StorageFolders.Select(candidate=>Path.GetFullPath(Path.Combine(root,candidate,relative)))
                .FirstOrDefault(File.Exists) ?? Path.GetFullPath(Path.Combine(root,Folder,relative));
        }
        return null;
    }

    internal static string? CharacterGroup(LibraryItem item)
    {
        var metadata=item.Metadata is {} stored ? JsonNode.Parse(stored.GetRawText()) as JsonObject : null;
        metadata??=OnlineService.ReadObject(Path.Combine(item.ResourceDirectory,"resource-metadata.json"));
        var group=metadata?["groupId"]?.ToString();
        return (string?)metadata?["identityStatus"]=="confirmed" && group is {Length:>0 and <=20} &&
            group.All(char.IsAsciiDigit) ? group : null;
    }

    internal static string? CharacterManifest(string root, LibraryItem item, string folder = Folder)
    {
        var group=CharacterGroup(item);
        return group is not null && Regex.IsMatch(item.Id,@"^w[a-f0-9]+$")
            ? Path.Combine(root,folder,group,"wallpapers",item.Id,"audio.json") : null;
    }

    internal static bool IsVoiceSource(DownloadFile file, out string server)
    {
        server = "";
        if (!Uri.TryCreate(file.Url, UriKind.Absolute, out var uri) || uri.Scheme != "https"
            || uri.Host != "azlassets.nagami.moe") return false;
        var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 3 || parts[0] is not ("CN" or "JP" or "EN") ||
            parts[1] != "voicelines" || !uri.AbsolutePath.EndsWith(".ogg", StringComparison.OrdinalIgnoreCase)) return false;
        server = parts[0];
        return file.Relative.StartsWith("audio/"+server+"/", StringComparison.OrdinalIgnoreCase);
    }

    internal static void ReplaceReference(JsonObject manifest, string before, string after)
    {
        foreach (var (line, _) in AudioMaintenance.Lines(manifest))
            if ((string?)line["file"] == before) line["file"] = after;
    }
}

public sealed partial class OnlineService
{
    // Downloads can be handled by separate processes. The file lease covers
    // transfer, validation and committing one immutable voice file.
    private static async Task<FileStream> VoiceLeaseAsync(string path, CancellationToken token)
    {
        while (true)
        {
            token.ThrowIfCancellationRequested();
            try { return new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException e) when ((e.HResult & 0xffff) is 32 or 33) { await Task.Delay(100, token); }
        }
    }

    private IEnumerable<(string Directory, JsonObject Receipts)> LegacyVoiceReceipts(string groupId, string destination)
    {
        var directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { destination };
        foreach (var category in new[] { "downloads", "repairs", "supplements" })
        {
            var root = Path.Combine(_root, "data", category);
            if (!Directory.Exists(root)) continue;
            foreach (var metadata in Directory.EnumerateFiles(root, "resource-metadata.json",
                new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint }))
            {
                if (ReadObject(metadata)?["groupId"]?.ToString() == groupId) directories.Add(Path.GetDirectoryName(metadata)!);
            }
        }
        foreach (var directory in directories)
            if (ReadObject(Path.Combine(directory, "download-manifest.json"))?["files"] is JsonObject files)
                yield return (directory, files);
    }

    private async Task<JsonObject?> InstallSharedVoiceAsync(string groupId, string server, DownloadFile file,
        DownloadJob job, JsonObject audio, Lazy<Dictionary<string, (string Directory, string Relative, JsonNode Receipt)>> legacy,
        CancellationToken token,string? localFormat=null,bool forceOgg=false)
    {
        var format=localFormat??(forceOgg||AudioFfmpeg is null?"ogg":AudioStorageFormat());
        var relative=groupId+"/"+server+"/"+Hash(file.Url)+AudioMaintenance.Extension(format);
        var reference=SharedDownloadAudio.UrlPrefix+relative;
        var target=SharedDownloadAudio.Resolve(_root,reference);
        if(target is null)return null;
        if (!ManagedResourceMerge.HasPlainAncestors(target)) throw new IOException("共享音频路径无效");
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        var lockPath=Path.Combine(_root,"network","shared-audio-locks",Hash(relative)+".lock");
        Directory.CreateDirectory(Path.GetDirectoryName(lockPath)!);
        await using var held=await VoiceLeaseAsync(lockPath,token);
        var metadata=target+".json";
        foreach (var folder in SharedDownloadAudio.StorageFolders)
        {
            var stored=Path.Combine(_root,folder,relative);
            if (ReadObject(stored+".json") is not {} saved || (string?)saved["url"]!=file.Url) continue;
            var savedRef=(string?)saved["sharedFile"];
            var existing=savedRef is not null ? SharedDownloadAudio.Resolve(_root,savedRef) : stored;
            if (existing is null || !File.Exists(existing) || !ManagedResourceMerge.HasPlainPath(existing) ||
                await FileHash(existing,token)!=(string?)saved["sha256"]) continue;
            var actualReference="https://index.local/"+Path.GetRelativePath(_root,existing).Replace('\\','/');
            job.ReusedBytes+=new FileInfo(existing).Length;
            saved["sharedFile"]=actualReference;
            SharedDownloadAudio.ReplaceReference(audio,file.Relative,actualReference);
            return saved;
        }

        var work=target+".source";
        var output=format=="ogg"?work:target+".incoming"+AudioMaintenance.Extension(format);
        try
        {
            JsonObject receipt;
            if(legacy.Value.TryGetValue(file.Url,out var previous)
               && SafePath(previous.Directory,previous.Relative) is {} source && File.Exists(source)
               && (string?)previous.Receipt["sharedFile"] is null
               && await FileHash(source,token)==(string?)previous.Receipt["sha256"]
               && ((string?)previous.Receipt["convertedFormat"]??"ogg")==format)
            {
                File.Copy(source,output,true);
                job.ReusedBytes+=new FileInfo(output).Length;
                receipt=(JsonObject)previous.Receipt.DeepClone();
            }
            else
            {
                if(localFormat is not null)return null;
                receipt=await TransferAsync(file,work,job,token);
                await using(var input=File.OpenRead(work))
                {
                    var magic=new byte[4];
                    if(await input.ReadAsync(magic,token)!=4||!magic.AsSpan().SequenceEqual("OggS"u8))
                        throw new InvalidDataException("音频文件头无效："+file.Relative);
                }
                if(format!="ogg")
                {
                    File.Delete(output);
                    await AudioMaintenance.Transcode(AudioFfmpeg!,work,output,format,token);
                    receipt["sourceSha256"]=receipt["sha256"]?.DeepClone();
                    receipt["convertedFormat"]=format;
                }
            }
            var sourceHash=await FileHash(output,token);
            var fingerprint=await SharedVoiceContent.FingerprintAsync(output,sourceHash,AudioFfmpeg,token);
            reference=SharedVoiceContent.TrackReference(groupId,fingerprint,AudioMaintenance.Extension(format));
            var track=SharedDownloadAudio.Resolve(_root,reference)!;
            if (!ManagedResourceMerge.HasPlainAncestors(track)) throw new IOException("共享音频路径无效");
            Directory.CreateDirectory(Path.GetDirectoryName(track)!);
            try { File.Move(output,track); }
            catch (IOException) when (File.Exists(track)) { }
            var trackHash=await FileHash(track,token);
            if (trackHash!=sourceHash && await SharedVoiceContent.FingerprintAsync(track,trackHash,AudioFfmpeg,token)!=fingerprint)
                throw new IOException("共享音频内容校验失败");
            // A source URL still has a receipt even if its recording is shared.
            receipt["sha256"]=sourceHash;
            SharedVoiceContent.PointReceiptTo(receipt,reference,track,trackHash);
            Write(metadata,receipt);
            SharedDownloadAudio.ReplaceReference(audio,file.Relative,reference);
            return receipt;
        }
        finally
        {
            File.Delete(output);
            if(output!=work)File.Delete(work);
        }
    }

    private Dictionary<string,(string Directory,string Relative,JsonNode Receipt)> IndexLegacyVoiceFiles(string groupId,string destination)
    {
        var index=new Dictionary<string,(string,string,JsonNode)>(StringComparer.Ordinal);
        foreach(var (directory,files) in LegacyVoiceReceipts(groupId,destination))
            foreach(var (relative,receipt) in files)
                if(relative.StartsWith("audio/")&&receipt?["url"] is JsonValue value&&value.TryGetValue<string>(out var url)
                   && receipt["sharedFile"] is null)
                    index.TryAdd(url,(directory,relative,receipt));
        return index;
    }
}
