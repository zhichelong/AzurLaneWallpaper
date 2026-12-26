using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed class OnlineResource
{
    public string Key {get;set;}="";
    public string Kind {get;set;}="";
    public string Asset {get;set;}="";
    public string SkinId {get;set;}="";
    public string? GroupId {get;set;}
    public Dictionary<string,string> ShipNames {get;set;}=new();
    public Dictionary<string,string> SkinNames {get;set;}=new();
    public string[] Servers {get;set;}=[];
    public string[] Tags {get;set;}=[];
    public string? Fidelity {get;set;}
    public WikiSkinRecord? WikiInfo {get;set;}
    public WikiCharacterRecord? WikiCharacter {get;set;}
    public string? CatalogFirstSeenAt {get;set;}
    private static string? DisplayName(Dictionary<string,string> names)=>new[]{"CN","EN","JP"}.Select(k=>names.GetValueOrDefault(k)).FirstOrDefault(s=>!string.IsNullOrWhiteSpace(s)&&!s.Contains("{namecode:"));
    public string Title=>string.Join(" · ",new[]{DisplayName(ShipNames),DisplayName(SkinNames)}.Where(s=>!string.IsNullOrWhiteSpace(s)).Distinct());
    public string CoverUrl=>$"https://azlassets.nagami.moe/{(Servers.Contains("JP")?"JP":Servers.FirstOrDefault()??"EN")}/shipyardicon/{Uri.EscapeDataString(Asset)}.png";
}
public sealed class LocalResourceMatch
{
    public string? Id {get;set;}public string Path {get;set;}="";public bool Valid {get;set;}public string? Server {get;set;}
    public string Match {get;set;}="";public bool SameServer {get;set;}public string Variant {get;set;}="unknown";
    public bool Confirmed {get;set;}
}

// Metadata is pinned to current.json versions. Binary files are never fetched
// by merely opening a local library page.
public sealed partial class OnlineService
{
    public Func<string> AudioStorageFormat {get;set;}=()=>"ogg";
    public Func<int> AudioConcurrency {get;set;}=()=>7;
    public string? AudioFfmpeg {get;set;}
    public Func<bool> AudioMutationBlocked {get;set;}=()=>false;
    private readonly string _root;
    private readonly WallpaperLibrary _library;
    private readonly HttpClient _http;
    private readonly Action _changed;
    private readonly bool _persistDownloadQueue;
    private JsonObject? _versions;
    private readonly object _matchGate=new();
    private JsonObject? _matchEnriched;private long _matchEnrichedStamp=-1;
    private LibraryCatalog? _matchLibrary;private (long Library,long Enriched,long Wiki) _matchStamp;
    private static long Stamp(string path){var info=new FileInfo(path);return info.Exists?info.LastWriteTimeUtc.Ticks^info.Length:0;}
    private (LibraryCatalog Library,JsonObject? Enriched) MatchSources()
    {
        lock(_matchGate)
        {
            var metadataPath=Path.Combine(_root,"metadata","local-resources.json");var enrichedStamp=Stamp(metadataPath);
            if(enrichedStamp!=_matchEnrichedStamp){_matchEnriched=ReadObject(metadataPath);_matchEnrichedStamp=enrichedStamp;}
            var stamp=(Stamp(Path.Combine(_root,"library.json")),enrichedStamp,Stamp(Path.Combine(_root,"metadata","skin-wiki.json")));
            if(_matchLibrary is null||stamp!=_matchStamp){_matchLibrary=_library.Snapshot();_matchStamp=stamp;}
            return (_matchLibrary,_matchEnriched);
        }
    }
    public List<OnlineResource> Items {get;private set;}=[];
    public string? CatalogError {get;private set;}
    public bool CatalogBusy {get;private set;}
    public string? CatalogFetchedAt {get;private set;}
    private static readonly JsonSerializerOptions Json=WallpaperLibrary.Json;
    public OnlineService(string root,WallpaperLibrary library,Action changed,HttpMessageHandler? handler=null,bool worker=false)
    {
        _root=root;_library=library;_changed=changed;_persistDownloadQueue=!worker;
        _http=new HttpClient(handler??new HttpClientHandler{AutomaticDecompression=DecompressionMethods.All,AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(90)};
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("AzurLaneWallpaper/0.7 (personal resource viewer)");
        _http.DefaultRequestHeaders.Referrer=new Uri("https://azurlane.nagami.moe/");
        if(worker)return;
        var snapshot=ReadObject(Path.Combine(root,"network","catalog.json"));
        if(snapshot is not null){Items=snapshot["items"]?.Deserialize<List<OnlineResource>>(Json)??[];CatalogFetchedAt=(string?)snapshot["fetchedAt"];_versions=snapshot["versions"]as JsonObject;}
        LoadCatalogHistory(snapshot);
        RestoreCatalogFirstSeen(snapshot);
        AttachWiki();
        LoadJobs();
    }
    internal static JsonObject? ReadObject(string path){try{return JsonNode.Parse(File.ReadAllText(path))as JsonObject;}catch(Exception e)when(e is IOException or JsonException){return null;}}
    internal static void Write(string path,object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);var temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllText(temp,JsonSerializer.Serialize(value,Json));File.Move(temp,path,true);
    }
    internal static string Hash(string value)=>Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
    internal static string SafeName(string value)
    {
        if(string.IsNullOrWhiteSpace(value)||value.Length>180||value.Contains('/')||value.Contains('\\')||value.Contains("..")||value.Any(c=>Path.GetInvalidFileNameChars().Contains(c)))throw new InvalidDataException("资源名称无效");
        return value;
    }
    internal static string SafePath(string folder,string relative)
    {
        if(string.IsNullOrWhiteSpace(relative)||relative.Contains(':')||relative.Contains('\\')||relative.Split('/').Any(s=>s is ".." or "." or ""))throw new InvalidDataException("文件引用路径无效："+relative);
        var full=Path.GetFullPath(Path.Combine(folder,relative));
        if(!full.StartsWith(Path.GetFullPath(folder)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("文件引用超出目录");
        return full;
    }
    internal static Uri Allowed(string url)
    {
        var uri=new Uri(url);
        var wiki=uri.Host=="wiki.biligame.com"&&uri.AbsolutePath=="/blhx/api.php";
        if(uri.Scheme!="https"||uri.Port!=443||(!new[]{"data.nagami.moe","azlassets.nagami.moe"}.Contains(uri.Host)&&!wiki)||uri.UserInfo!="")throw new InvalidDataException("资源来源不受支持");
        return uri;
    }
    internal async Task<JsonObject> FetchJson(string url,CancellationToken token=default,bool refresh=false)
    {
        var path=Path.Combine(_root,"network","metadata",Hash(url)+".json");
        if(!refresh&&ReadObject(path)is {} cached)return cached;
        using var response=await _http.GetAsync(Allowed(url),token);response.EnsureSuccessStatusCode();
        var bytes=await response.Content.ReadAsByteArrayAsync(token);
        if(bytes.Length>25_000_000)throw new InvalidDataException("元数据过大");
        var node=JsonNode.Parse(bytes)as JsonObject??throw new InvalidDataException("元数据格式错误");
        Write(path,node);Write(path+".source.json",new{url,fetchedAt=DateTimeOffset.UtcNow,sha256=Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant()});return node;
    }
    private static Dictionary<string,string> Names(JsonNode? n)=>n?.Deserialize<Dictionary<string,string>>()??new();
    private static string[] Strings(JsonNode? n)=>n?.Deserialize<string[]>()??[];
    public async Task RefreshCatalogAsync()
    {
        if(CatalogBusy)return;CatalogBusy=true;CatalogError=null;CatalogueNotice=new("正在请求在线目录…");_changed();
        try
        {
            var current=await FetchJson("https://data.nagami.moe/current.json",refresh:true);
            var versions=current["datasets"]as JsonObject??throw new InvalidDataException("目录版本缺失");
            string Url(string dataset){var d=versions[dataset]!;return $"{d["baseUrl"]}/index.json?v={d["rootVersion"]??d["version"]}";}
            var painting=await FetchJson(Url("paintingface"));var spine=await FetchJson(Url("spine"));var ships=await FetchJson(Url("ships"));
            var nextItems=await Task.Run(()=>ParseCatalog(painting,spine,ships));
            var record=CompareCatalogs(Items,nextItems,CatalogFetchedAt,Items.Count==0&&CatalogFetchedAt is null);
            CatalogHistory.Add(record);
            var fetchedAt=record.At.ToString("O");
            var firstSeen=new Dictionary<string,string>(_catalogFirstSeen,StringComparer.Ordinal);
            var previousKeys=Items.Select(i=>i.Key).ToHashSet(StringComparer.Ordinal);
            foreach(var item in nextItems)
            {
                if(!previousKeys.Contains(item.Key))firstSeen.TryAdd(item.Key,fetchedAt);
                item.CatalogFirstSeenAt=firstSeen.GetValueOrDefault(item.Key);
            }
            try { SaveCatalog(nextItems,versions,fetchedAt,firstSeen); }
            catch { CatalogHistory.Remove(record); throw; }
            Items=nextItems;_versions=versions;CatalogFetchedAt=fetchedAt;_catalogFirstSeen=firstSeen;
            CatalogueNotice=record.Baseline
                ? new("已建立首次目录基线，共 {total} 项", new Dictionary<string,object>{{"total",Items.Count}})
                : new("刷新完成，新增 {added} 项，资料变化 {changed} 项，移除 {removed} 项",
                    new Dictionary<string,object>{{"added",record.Added.Count},{"changed",record.Changed.Count},{"removed",record.Removed.Count}});
            AttachWiki();
        }
        catch(Exception e)
        {
            CatalogError=e.Message;CatalogueNotice=new("目录刷新失败：{error}",new Dictionary<string,object>{{"error",e.Message}});
            CatalogHistory.Add(new(){Status="failed",Error=e.Message,Total=Items.Count,BeforeFetchedAt=CatalogFetchedAt});
            try{SaveCatalog(Items,_versions,CatalogFetchedAt);}catch(IOException){}
        }
        finally{CatalogBusy=false;_changed();}
    }
    internal string DataUrl(string dataset,string server,string file)
    {
        var d=_versions?[dataset]??throw new InvalidOperationException("请先刷新在线目录");
        return $"{d["baseUrl"]}/{server}/{file}?v={d["servers"]?[server]??d["version"]}";
    }
    public OnlineResource Find(string key)=>Items.FirstOrDefault(i=>i.Key==key)??throw new KeyNotFoundException("在线资源不存在，请刷新目录");
    public async Task<(OnlineResource Resource,LibraryItem Local)> IdentifyAudioItemAsync(string id)
    {
        if(Items.Count==0)await RefreshCatalogAsync();
        var local=_library.Snapshot().Items.FirstOrDefault(i=>i.Id==id)??throw new InvalidOperationException("本地对象已不存在");
        if((local.ClearedDownloadKey??ManagedDownloadKey(local.ResourceDirectory)) is {} key)return(Find(key),local);
        var metadata=local.Metadata;
        var sid=metadata is {} m&&m.TryGetProperty("identityStatus",out var identity)&&identity.GetString()=="confirmed"&&m.TryGetProperty("skinId",out var skin)?skin.GetString():null;
        var candidates=Items.Where(r=>r.Kind==local.Kind&&r.SkinId==sid).ToArray();
        if(candidates.Length>1)candidates=candidates.Where(r=>r.Asset.Equals(local.Name,StringComparison.OrdinalIgnoreCase)).ToArray();
        if(candidates.Length==1)return(candidates[0],local);
        // A missing sidecar can be recovered only with exact name AND authored
        // Live2D ship-group identity. Filename resemblance alone is not enough.
        var names=Items.Where(r=>r.Kind==local.Kind&&r.Asset.Equals(local.Name,StringComparison.OrdinalIgnoreCase)).ToArray();
        if(names.Length==1&&local.Kind=="live2d"&&ReadObject(Path.Combine(local.ResourceDirectory,"skin.json"))?["shipGroup"]?.ToString()==names[0].GroupId)return(names[0],local);
        throw new InvalidOperationException("尚未精确确认当前皮肤身份，请先在壁纸中补充资料或核对资源");
    }
    public List<LocalResourceMatch> Matches(OnlineResource item,string server)
    {
        var result=new List<LocalResourceMatch>();
        var sources=MatchSources();
        foreach(var local in sources.Library.Items.Where(i=>i.Kind==item.Kind))
        {
            var m=local.Metadata;
            var confirmed=m is {} metadata&&metadata.TryGetProperty("identityStatus",out var status)&&status.GetString()=="confirmed";
            var knownId=m is {} n&&n.TryGetProperty("skinId",out var sid)?sid.GetString():null;
            var exact=local.ClearedDownloadKey==item.Key||confirmed&&knownId==item.SkinId;
            if(exact&&Items.Count(i=>i.Kind==item.Kind&&i.SkinId==item.SkinId)>1&&!local.Name.Equals(item.Asset,StringComparison.OrdinalIgnoreCase))exact=false;
            var name=local.Name.Equals(item.Asset,StringComparison.OrdinalIgnoreCase);
            if(!exact&&!name)continue;
            if(!exact&&name)exact=IsManagedDownload(item.Key,local.ResourceDirectory);
            var origin=m is {} node&&node.TryGetProperty("sourceClient",out var sc)&&sc.TryGetProperty("client",out var c)?c.GetString():null;
            var variant=m is {} mn&&mn.TryGetProperty("variant",out var v)?v.GetString():null;
            var conflict=confirmed&&knownId is not null&&knownId!=item.SkinId;
            result.Add(new(){Id=local.Id,Path=local.ResourceDirectory,Valid=local.ClearedDownloadKey is null&&!conflict&&WallpaperLibrary.IsResourceComplete(item.Kind,local.ResourceDirectory,local.EntryFile),Server=origin,Match=conflict?"identity_conflict":exact?"identity":"exact_resource_name",SameServer=exact&&origin==server,Variant=variant??"unknown",Confirmed=exact});
        }
        // A previous download may have committed its files without registering
        // the library entry, or the user may have removed its source from view.
        foreach(var folder in new[]{"Shared","International","CN","JP","EN"})
        {
            var path=Path.Combine(_root,"data","downloads",folder,item.Kind,item.Asset);
            if(result.Any(match=>SamePath(match.Path,path))||!IsManagedDownload(item.Key,path))continue;
            var receipt=ReadObject(Path.Combine(path,"download-manifest.json"));
            var origin=(string?)receipt?["server"];
            var entry=Path.Combine(path,item.Kind=="live2d"?"model3.json":"data.json");
            result.Add(new(){Path=path,Valid=WallpaperLibrary.IsResourceComplete(item.Kind,path,entry),Server=origin,Match="identity",SameServer=origin==server,Variant="base",Confirmed=true});
        }
        // Enriched image sets/extra packages may exist outside the user's
        // player catalog. Offer an explicit link, never silently add sources.
        var enriched=sources.Enriched;
        foreach(var record in enriched?["resources"]?.AsArray()??[])
        {
            if((string?)record?["kind"]!=item.Kind||(string?)record["skinId"]!=item.SkinId||(string?)record["identityStatus"]!="confirmed")continue;
            var path=(string?)record["resourceDirectory"];var entry=(string?)record["entryFile"];if(path is null||entry is null||result.Any(m=>m.Path.Equals(path,StringComparison.OrdinalIgnoreCase)))continue;
            if(!File.Exists(entry)||new FileInfo(entry).Length!=record["entryBytes"]?.GetValue<long>())continue;
            var modified=new DateTimeOffset(File.GetLastWriteTimeUtc(entry)).ToUnixTimeMilliseconds();
            if(record["entryModifiedMs"]is {} stamp&&Math.Abs(modified-stamp.GetValue<long>())>2)continue;
            var origin=(string?)record["sourceClient"]?["client"];
            result.Add(new(){Path=path,Valid=WallpaperLibrary.IsResourceComplete(item.Kind,path,entry),Server=origin,Match="enriched_identity",SameServer=origin==server,Variant=(string?)record["variant"]??"unknown",Confirmed=true});
        }
        return result;
    }
    public async Task<string> LinkAsync(string key,string server,string path)
    {
        var resource=Find(key);
        var match=await Task.Run(()=>Matches(resource,server).FirstOrDefault(m=>m.Path.Equals(path,StringComparison.OrdinalIgnoreCase)&&m.Valid))
            ??throw new InvalidOperationException("本地关联已失效，请重新核对");
        if(match.Id is not null)return match.Id;
        var installed=await Task.Run(()=>_library.RegisterSource(match.Path,resource.Kind));
        LibraryRevision++;
        return installed.Id;
    }
    public object State(bool includeCatalog=false,bool includePlan=true)=>new{busy=CatalogBusy,error=CatalogError,fetchedAt=CatalogFetchedAt,summary=CatalogSummary,catalogueNotice=CatalogueNotice,metadataKey=MetadataKey,batchBusy=BatchBusy,batchSummary=BatchSummary,batch=Batch is {} batch?new{batch.Id,batch.Status,batch.Cursor,batch.Added,batch.Skipped,total=batch.Keys.Length,errors=batch.Errors.TakeLast(5).ToArray()}:null,wikiBusy=WikiBusy,wikiNotices=WikiNotices,wikiResourceKey=WikiResourceKey,items=includeCatalog?Items:null,
        jobs=Jobs.Select(j=>new{j.Id,j.Title,j.Status,j.Error,j.CompletedFiles,j.DownloadedBytes,j.ReusedBytes,j.CurrentFile,j.LibraryId,j.CreatedAt,forceDownload=j.Plan.ForceDownload,replaceItemId=j.Plan.ReplaceItemId,warning=j.Plan.Warning,requestedServer=j.Plan.RequestedServer,sourceAttempts=j.Plan.SourceAttempts,key=j.Plan.Key,server=j.Plan.Server,totalFiles=j.TotalFiles,destination=j.Plan.Destination}).ToArray(),
        plan=includePlan&&CurrentPlan is {} p?new{p.Id,p.Mode,p.ForceDownload,p.ReplaceItemId,p.TargetPath,p.EstimateComplete,p.Key,p.Server,p.RequestedServer,p.AutoFallback,p.VoiceFollowsServer,p.SourceAttempts,p.Voice,p.VoiceServer,p.VoiceVariant,p.VoiceOptions,p.Languages,p.Destination,p.Warning,p.LocalMatches,files=p.Files.Select(f=>new{f.Relative,f.Bytes}),generatedFiles=p.Generated.Keys,p.InstalledPath}:null};
}
