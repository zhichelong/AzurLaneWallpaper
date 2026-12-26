using System.IO;
using System.Net;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal static class SharedDownloadAudio
{
    internal const string Folder = "data/shared-audio/";
    internal const string UrlPrefix = "https://index.local/" + Folder;

    internal static string? Resolve(string root, string reference)
    {
        if (!reference.StartsWith(UrlPrefix, StringComparison.Ordinal)) return null;
        var relative = reference[UrlPrefix.Length..];
        if (!System.Text.RegularExpressions.Regex.IsMatch(relative,
            @"\A[0-9]+/(?:CN|JP|EN)/[a-f0-9]{64}\.(?:ogg|wav|m4a|mp3)\z")) return null;
        return Path.Combine(root, Folder, relative);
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
        CancellationToken token,string? localFormat=null)
    {
        var format=localFormat??(AudioFfmpeg is null?"ogg":AudioStorageFormat());
        var relative=groupId+"/"+server+"/"+Hash(file.Url)+AudioMaintenance.Extension(format);
        var reference=SharedDownloadAudio.UrlPrefix+relative;
        var target=SharedDownloadAudio.Resolve(_root, reference);
        if(target is null)return null;
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        var lockPath=Path.Combine(_root,"network","shared-audio-locks",Hash(relative)+".lock");
        Directory.CreateDirectory(Path.GetDirectoryName(lockPath)!);
        await using var held=await VoiceLeaseAsync(lockPath,token);
        var metadata=target+".json";
        var old=ReadObject(metadata);
        if(File.Exists(target)&&(string?)old?["url"]==file.Url
            && await FileHash(target,token)==(string?)old?["sha256"])
        {
            job.ReusedBytes+=new FileInfo(target).Length;
            SharedDownloadAudio.ReplaceReference(audio,file.Relative,reference);
            return old!;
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
            receipt["bytes"]=new FileInfo(output).Length;
            receipt["sha256"]=await FileHash(output,token);
            receipt["sharedFile"]=reference;
            File.Move(output,target,true);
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
