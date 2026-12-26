using System.IO;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

public sealed record MusicDownloadProgress(string Status,string? Server=null,long Received=0,long? Total=null);
public sealed record MusicDownloadResult(string Path,string Server,long Bytes,bool Reused);

public sealed partial class OnlineService
{
    private const string MusicId="bgm-main";
    internal const string MusicTitle="港区";
    private const long MaxMusicBytes=128*1024*1024;
    private sealed record MusicSource(Uri Uri,string Extension,long? Bytes,string? Sha256,string? Md5=null,string? Manifest=null,string? Version=null)
    {
        internal bool IsCri=>AudioMaintenance.IsCriAudio(Extension);
        internal string InstalledExtension=>IsCri?".wav":Extension;
    }
    private static readonly Dictionary<string,string> MusicFormats=new(StringComparer.OrdinalIgnoreCase)
    {
        [".ogg"]="ogg",[".wav"]="wav",[".mp3"]="mp3",[".m4a"]="mov",[".flac"]="flac"
    };

    private string MusicDirectory=>Path.Combine(_root,"data","audio");
    public string? MusicSourceCatalogFile {get;set;}
    public string? AudioVgmstream {get;set;}
    public Func<string?,string,string,string,CancellationToken,Task>? MusicCriDecoder {get;set;}
    private string MusicReceipt(string server)=>Path.Combine(MusicDirectory,$"{MusicId}-{server}.json");

    private Dictionary<string,MusicSource> ReadMusicSources()
    {
        var configured=new Dictionary<string,MusicSource>();
        static JsonObject? ReadCatalog(string? path)
        {
            if(path is null)return null;
            try{return ReadObject(path)?[MusicId] as JsonObject;}
            catch(UnauthorizedAccessException){return null;}
        }
        var overrides=ReadCatalog(Path.Combine(_root,"network","music-sources.json"));
        var catalog=ReadCatalog(MusicSourceCatalogFile);
        foreach(var server in DownloadDefaults.Servers)
        {
            var remote=ParseMusicSource(overrides?[server] as JsonObject)??ParseMusicSource(catalog?[server] as JsonObject);
            if(remote is not null)
            {
                configured.Add(server,remote);
                continue;
            }
            // Look up only the preset in the application's own audio library.
            var directory=Path.Combine(MusicDirectory,"sources",server);
            foreach(var extension in MusicFormats.Keys.Concat(AudioMaintenance.CriExtensions))
            {
                var local=Path.Combine(directory,MusicId+extension);
                if(!File.Exists(local))continue;
                configured.Add(server,new(new Uri(local),extension,null,null));
                break;
            }
        }
        return configured;
    }

    private static MusicSource? ParseMusicSource(JsonObject? row)
    {
        if(row?["url"] is not JsonValue rawUrl||!rawUrl.TryGetValue<string>(out var url)||
            !Uri.TryCreate(url,UriKind.Absolute,out var uri)||uri.Scheme!=Uri.UriSchemeHttps||
            uri.Port!=443||string.IsNullOrEmpty(uri.Host)||uri.UserInfo!=""||uri.Fragment!="")return null;
        var extension=row["format"] is JsonValue format&&format.TryGetValue<string>(out var type)
            ? "."+type?.TrimStart('.') : Path.GetExtension(uri.AbsolutePath);
        if(!MusicFormats.ContainsKey(extension))return null;
        long? bytes=null;
        if(row["bytes"] is JsonNode length)
        {
            if(length is not JsonValue size||!size.TryGetValue<long>(out var count)||count is <=0 or >MaxMusicBytes)return null;
            bytes=count;
        }
        string? sha256=null;
        if(row["sha256"] is JsonNode hash)
        {
            if(hash is not JsonValue value||!value.TryGetValue<string>(out sha256)||
                sha256 is null||!Regex.IsMatch(sha256,@"\A[0-9a-fA-F]{64}\z"))return null;
            sha256=sha256.ToLowerInvariant();
        }
        return new(uri,extension.ToLowerInvariant(),bytes,sha256);
    }

    internal object MusicDownloadOptions()
    {
        return new
        {
            servers=DownloadDefaults.Servers,
            installed=DownloadDefaults.Servers.Where(server=>File.Exists(MusicReceipt(server))).ToArray(),
            preferred=DownloadSettings().Server
        };
    }

    internal IEnumerable<(string Server,string Path)> InstalledMusicCopies()
    {
        foreach(var server in DownloadDefaults.Servers)
        {
            var receipt=ReadObject(MusicReceipt(server));
            if(ReceiptHash(receipt) is not {} hash)continue;
            foreach(var extension in ReceiptExtensions(receipt!))
            {
                var path=Path.Combine(MusicDirectory,hash+extension);
                if(File.Exists(path))yield return (server,path);
            }
        }
    }

    internal void RemoveMusicCopy(string path)
    {
        var servers=InstalledMusicCopies().Where(copy=>copy.Path==path).Select(copy=>copy.Server).ToArray();
        File.Delete(path);
        File.Delete(path+".name");
        foreach(var server in servers)File.Delete(MusicReceipt(server));
    }

    public async Task<MusicDownloadResult> DownloadMusicAsync(string preferred,bool force,Action<MusicDownloadProgress> report,CancellationToken token)
    {
        if(!DownloadDefaults.Servers.Contains(preferred))throw new InvalidDataException("下载服务器无效");
        var configured=ReadMusicSources();
        var cached=force?[]:DownloadDefaults.Servers.Where(server=>File.Exists(MusicReceipt(server))).ToArray();
        var fallback=!force&&DownloadSettings().AutoFallback;
        var candidates=(cached.Contains(preferred)?new[]{preferred}:[])
            .Concat(SourceOrder(preferred,fallback,configured.Keys))
            .Concat(SourceOrder(preferred,fallback,DownloadDefaults.Servers.Where(server=>!configured.ContainsKey(server))))
            .Concat(SourceOrder(preferred,fallback,cached)).Distinct();
        var failures=new List<string>();
        foreach(var server in candidates)
        {
            token.ThrowIfCancellationRequested();
            var source=configured.GetValueOrDefault(server);
            var receiptPath=MusicReceipt(server);
            var sourceId=source is null?null:Hash(source.Uri.AbsoluteUri);
            report(new("checking",server));
            var installed=ReadObject(receiptPath);
            if(!force&&await FindVerifiedMusicAsync(server,installed,source,sourceId,token) is {} verified)return verified;
            IReadOnlyList<MusicSource> available;
            if(source is not null)available=[source];
            else
            {
                // No user or release configuration: locate cue/bgm-main.b in this
                // server's official master manifest and use its own CDN.
                try{available=await ResolveOfficialMusicSourcesAsync(server,token);}
                catch(Exception error) when(!token.IsCancellationRequested&&(SourceFailure(error)||error is IOException or InvalidDataException))
                {
                    failures.Add(server+" "+SourceError(error));
                    continue;
                }
            }
            foreach(var item in available)
            {
                token.ThrowIfCancellationRequested();
                var itemSourceId=Hash(item.Uri.AbsoluteUri);
                Directory.CreateDirectory(MusicDirectory);
                var temporary=Path.Combine(MusicDirectory,$".{MusicId}-{Guid.NewGuid():N}{item.Extension}");
                var playable=item.IsCri?temporary+".wav":temporary;
                try
                {
                    string sha256;
                    long length;
                    string? sourceSha256=null;
                    long? sourceBytes=null;
                    try
                    {
                        if(item.Uri.IsFile)
                        {
                            await using var input=File.OpenRead(item.Uri.LocalPath);
                            if(input.Length is <=0 or >MaxMusicBytes)throw new InvalidDataException("音乐文件大小与来源记录不符。");
                            report(new("copying",server,0,input.Length));
                            await using(var output=File.OpenWrite(temporary))await input.CopyToAsync(output,token);
                            length=new FileInfo(temporary).Length;
                            if(length!=input.Length)throw new InvalidDataException("音乐文件大小与来源记录不符。");
                            sha256=await FileHash(temporary,token);
                        }
                        else
                        {
                            var file=new DownloadFile{Relative=MusicId+item.Extension,Url=item.Uri.AbsoluteUri,Bytes=item.Bytes};
                            var transfer=await TransferAsync(file,temporary,new DownloadJob(),token,configuredSource:item.Uri,
                                progress:(received,total)=>report(new("downloading",server,received,total)),maximumBytes:MaxMusicBytes);
                            length=(long)transfer["bytes"]!;
                            sha256=(string)transfer["sha256"]!;
                            if(item.Bytes is long expected&&expected!=length)throw new InvalidDataException("音乐文件大小与来源记录不符。");
                            if(item.Sha256 is not null&&item.Sha256!=sha256)throw new InvalidDataException("音乐文件校验失败。");
                            if(item.Md5 is not null&&!string.Equals(await Md5Hash(temporary,token),item.Md5,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("音乐文件校验失败。");
                        }
                        report(new("validating",server,length,length));
                        if(AudioFfmpeg is null)throw new InvalidOperationException("找不到音频校验工具。");
                        if(item.IsCri)
                        {
                            sourceSha256=sha256;
                            sourceBytes=length;
                            await (MusicCriDecoder??AudioMaintenance.DecodeLocalCriAudioAsync)(AudioVgmstream,AudioFfmpeg,temporary,playable,token);
                            length=new FileInfo(playable).Length;
                            if(length>MaxMusicBytes)throw new InvalidDataException("单文件过大");
                            sha256=await FileHash(playable,token);
                        }
                        else await AudioMaintenance.ValidateMusicAsync(AudioFfmpeg,playable,MusicFormats[item.Extension],token);
                    }
                    catch(Exception error) when(!token.IsCancellationRequested&&(SourceFailure(error)||error is IOException or InvalidDataException))
                    {
                        failures.Add(server+" "+SourceError(error));
                        continue;
                    }

                    token.ThrowIfCancellationRequested();
                    var target=Path.Combine(MusicDirectory,sha256+item.InstalledExtension);
                    if(!File.Exists(target+".name"))File.WriteAllText(target+".name",MusicTitle);
                    if(!await MusicFileMatchesAsync(target,sha256,length,token))File.Move(playable,target,true);
                    var receipt=new JsonObject{["sourceId"]=itemSourceId,["sha256"]=sha256,["bytes"]=length,["server"]=server,["extension"]=item.InstalledExtension};
                    if(item.Md5 is not null)receipt["sourceMd5"]=item.Md5;
                    if(item.Version is not null)
                    {
                        receipt["sourceKind"]="official-azl";
                        receipt["versionToken"]=item.Version;
                        receipt["manifestUrl"]=item.Manifest;
                        receipt["sourceUrl"]=item.Uri.AbsoluteUri;
                    }
                    if(item.IsCri){receipt["sourceSha256"]=sourceSha256;receipt["sourceBytes"]=sourceBytes;}
                    Write(receiptPath,receipt);
                    return new(target,server,length,false);
                }
                finally
                {
                    if(playable!=temporary)File.Delete(playable);
                    foreach(var path in new[]{temporary,temporary+".partial",temporary+".partial.http.json"})File.Delete(path);
                }
            }
        }
        if(failures.Count==0)throw new IOException("所选服务器没有可用的《港区》来源。");
        throw new IOException("音乐下载失败："+string.Join("；",failures));
    }

    private async Task<MusicDownloadResult?> FindVerifiedMusicAsync(string server,JsonObject? receipt,MusicSource? source,string? sourceId,CancellationToken token)
    {
        if(receipt is null||ReceiptHash(receipt) is not {} hash||receipt["bytes"] is not JsonValue bytesNode||
            !bytesNode.TryGetValue<long>(out var bytes)||bytes is <=0 or >MaxMusicBytes)return null;
        if(source is not null)
        {
            if(source.IsCri)
            {
                if(source.Bytes is long expectedSourceBytes&&(receipt["sourceBytes"] is not JsonValue sourceSize||!sourceSize.TryGetValue<long>(out var recordedSourceBytes)||recordedSourceBytes!=expectedSourceBytes))return null;
                if(source.Md5 is not null&&(receipt["sourceMd5"] is not JsonValue md5Node||!md5Node.TryGetValue<string>(out var recordedMd5)||!string.Equals(recordedMd5,source.Md5,StringComparison.OrdinalIgnoreCase)))return null;
                if(source.Uri.IsFile)
                {
                    if(receipt["sourceSha256"] is not JsonValue sourceHash||!sourceHash.TryGetValue<string>(out var rawHash)||rawHash is null||
                        receipt["sourceBytes"] is not JsonValue localSourceSize||!localSourceSize.TryGetValue<long>(out var rawBytes)||
                        !await MusicFileMatchesAsync(source.Uri.LocalPath,rawHash,rawBytes,token))return null;
                }
                else if(source.Md5 is null&&(receipt["sourceId"] is not JsonValue criIdNode||!criIdNode.TryGetValue<string>(out var criId)||criId!=sourceId))return null;
            }
            else
            {
                if(source.Bytes is long expected&&expected!=bytes)return null;
                if(source.Sha256 is not null)
                {
                    if(source.Sha256!=hash)return null;
                }
                else if(source.Md5 is not null)
                {
                    if(receipt["sourceMd5"] is not JsonValue md5Node||!md5Node.TryGetValue<string>(out var recordedMd5)||!string.Equals(recordedMd5,source.Md5,StringComparison.OrdinalIgnoreCase))return null;
                }
                else if(receipt["sourceId"] is not JsonValue idNode||!idNode.TryGetValue<string>(out var id)||id!=sourceId)return null;
                if(source.Uri.IsFile&&!await MusicFileMatchesAsync(source.Uri.LocalPath,hash,bytes,token))return null;
            }
        }
        var extensions=source is not null?[source.InstalledExtension]:ReceiptExtensions(receipt);
        foreach(var extension in extensions)
        {
            var file=Path.Combine(MusicDirectory,hash+extension);
            if(await MusicFileMatchesAsync(file,hash,bytes,token))return new(file,server,bytes,true);
        }
        return null;
    }

    private static string? ReceiptHash(JsonObject? receipt)=>
        receipt?["sha256"] is JsonValue value&&value.TryGetValue<string>(out var hash)&&
        hash is not null&&Regex.IsMatch(hash,@"\A[0-9a-f]{64}\z")?hash:null;

    private static IEnumerable<string> ReceiptExtensions(JsonObject receipt)=>
        receipt["extension"] is JsonValue value&&value.TryGetValue<string>(out var extension)&&
        extension is not null&&MusicFormats.ContainsKey(extension)?[extension.ToLowerInvariant()]:MusicFormats.Keys;

    private static async Task<string> Md5Hash(string path,CancellationToken token){await using var stream=File.OpenRead(path);return Convert.ToHexString(await MD5.HashDataAsync(stream,token)).ToLowerInvariant();}

    private static async Task<bool> MusicFileMatchesAsync(string path,string hash,long bytes,CancellationToken token)
    {
        var file=new FileInfo(path);
        try{return file.Exists&&file.Length==bytes&&await FileHash(path,token)==hash;}
        catch(FileNotFoundException){return false;}
    }

}
