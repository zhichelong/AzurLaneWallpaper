using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;
public sealed class DownloadFile
{
    public string Relative {get;set;}="";public string Url {get;set;}="";public long? Bytes {get;set;}
    public bool Optional {get;set;}
    public string? LocalSource {get;set;}public string? Sha256 {get;set;}
}
public sealed class DownloadPlan
{
    public string? RequestedServer{get;set;}public bool AutoFallback{get;set;}public List<DownloadSourceAttempt> SourceAttempts{get;set;}=[];
    public bool VoiceFollowsServer{get;set;}=true;
    public string Id {get;set;}=Guid.NewGuid().ToString("N");public string Mode {get;set;}="download";public string? TargetPath {get;set;}public bool EstimateComplete {get;set;}
    public bool ForceDownload {get;set;}public string? ReplaceItemId {get;set;}
    public string? SceneSupplementMain {get;set;}public string? SceneSupplementHash {get;set;}
    public string? InstalledPath {get;set;}
    public string Key {get;set;}="";public string Server {get;set;}="JP";public bool Voice {get;set;}=true;public string[] Languages {get;set;}=["CN","JP","EN"];
    public string? VoiceServer {get;set;}public int VoiceVariant {get;set;}=1;public Dictionary<int,string> VoiceOptions {get;set;}=new();
    public List<DownloadFile> Files {get;set;}=[];public Dictionary<string,JsonNode> Generated {get;set;}=new();
    public List<LocalResourceMatch> LocalMatches {get;set;}=[];public string Destination {get;set;}="";public string? Warning {get;set;}
}
public sealed class DownloadJob
{
    public string Id {get;set;}=Guid.NewGuid().ToString("N");public DownloadPlan Plan {get;set;}=new();public string Title {get;set;}="";
    public string Status {get;set;}="queued";public string? Error {get;set;}public int CompletedFiles {get;set;}public long DownloadedBytes {get;set;}public long ReusedBytes {get;set;}
    [System.Text.Json.Serialization.JsonIgnore] internal int? TransferFileCount {get;set;}
    [System.Text.Json.Serialization.JsonIgnore] public int TotalFiles=>TransferFileCount??Plan.Files.Count;
    public string? CurrentFile {get;set;}public string? LibraryId {get;set;}public DateTimeOffset CreatedAt {get;set;}=DateTimeOffset.UtcNow;
}
public sealed class DownloadBatch
{
    public string Id {get;set;}=Guid.NewGuid().ToString("N");public string[] Keys {get;set;}=[];public int Cursor {get;set;}
    public string Server {get;set;}="JP";public bool? Voice {get;set;}public string Status {get;set;}="planning";
    public Dictionary<string,string> Sources {get;set;}=new(StringComparer.Ordinal);
    public int Added {get;set;}public int Skipped {get;set;}public List<string> Errors {get;set;}=[];
}
public sealed partial class OnlineService
{
    public DownloadPlan? CurrentPlan {get;private set;}
    public List<DownloadJob> Jobs {get;private set;}=[];
    private readonly Dictionary<string,(DownloadJob Job,CancellationTokenSource Cancellation)> _activeDownloads=new();
    private readonly object _downloadGate=new();
    private FileStream? _transferLease;
    private bool _downloadsStopped;
    public Func<int> DownloadParallelism {get;set;}=()=>1;
    public Func<bool> MixedDownloadServers {get;set;}=()=>false;
    private long _planRequest;
    public DownloadBatch? Batch {get;private set;}
    public bool BatchBusy {get;private set;}public string? BatchSummary {get;private set;}
    public async Task BatchAsync(string[] keys,string server,bool? voice=null,Dictionary<string,string>? sources=null)
    {
        if(BatchBusy||Batch is {Status:"planning" or "paused"})throw new InvalidOperationException("请先完成或取消当前批量规划");
        keys=keys.Distinct().ToArray();if(keys.Length==0||keys.Length>10000)throw new InvalidDataException("请选择1–10000项资源");
        if(!new[]{"JP","CN","EN"}.Contains(server))throw new InvalidDataException("下载服务器无效");
        if(sources is {Count:>0}&&(!MixedDownloadServers()||sources.Any(p=>!keys.Contains(p.Key)||!Find(p.Key).Servers.Contains(p.Value)||p.Value is not ("JP" or "EN" or "CN"))))
            throw new InvalidDataException("请启用多服务器下载，并为对象选择目录中可用的来源");
        Batch=new(){Keys=keys,Server=server,Voice=voice,Sources=sources??new()};SaveBatch();await ContinueBatchAsync();
    }
    private void SaveBatch(){if(Batch is not null)Write(Path.Combine(_root,"network","batch.json"),Batch);}
    public async Task ControlBatchAsync(string action)
    {
        if(Batch is null)return;
        if(action is "pause" or "cancel"){Batch.Status=action=="pause"?"paused":"cancelled";SaveBatch();_changed();}
        else if(action=="resume"&&Batch.Status=="paused"){Batch.Status="planning";SaveBatch();await ContinueBatchAsync();}
    }
    private async Task ContinueBatchAsync()
    {
        if(BatchBusy||Batch is null)return;var batch=Batch;BatchBusy=true;
        try{
            while(batch.Cursor<batch.Keys.Length&&batch.Status=="planning"){
                var key=batch.Keys[batch.Cursor];
                try{
                    // Batch operations never silently download a second copy.
                    var server=batch.Sources.GetValueOrDefault(key,batch.Server);
                    var matches=await Task.Run(()=>Matches(Find(key),server));
                    if(batch.Status!="planning")break;
                    if(matches.Any(m=>m.Valid&&m.Confirmed))batch.Skipped++;
                    else{
                        if(matches.Any(m=>m.Valid&&!m.Confirmed))throw new InvalidOperationException("存在同名本地候选，请在详情中核对后选择");
                        var content=DownloadSettings().Contents[Find(key).Kind];
                        var plan=await BuildPlanAsync(key,server,batch.Voice??content.Voice,content.Languages,DownloadSettings().VoiceServer=="auto"?null:DownloadSettings().VoiceServer,DownloadSettings().VoiceVariant);
                        if(batch.Status!="planning")break;
                        Enqueue(plan);batch.Added++;
                    }
                }catch(Exception e){batch.Errors.Add(key+": "+e.Message);}
                batch.Cursor++;SaveBatch();BatchSummary=$"已规划 {batch.Cursor}/{batch.Keys.Length} 项；加入 {batch.Added} 项，跳过本地已有 {batch.Skipped} 项";_changed();await Task.Yield();
            }
            if(batch.Cursor==batch.Keys.Length&&batch.Status=="planning")batch.Status="completed";
        }finally{BatchBusy=false;SaveBatch();BatchSummary=$"已规划 {batch.Cursor}/{batch.Keys.Length} 项；加入 {batch.Added} 项，跳过本地已有 {batch.Skipped} 项"+(batch.Errors.Count>0?"；失败 "+string.Join("；",batch.Errors.TakeLast(5)):"");_changed();}
    }
    public int LibraryRevision {get;private set;}
    private void LoadJobs()
    {
        Jobs=ReadObject(Path.Combine(_root,"network","jobs.json"))?["jobs"]?.Deserialize<List<DownloadJob>>(Json)??[];
        foreach(var job in Jobs.Where(j=>j.Status is "downloading" or "queued" or "validating"))job.Status="paused";
        Batch=ReadObject(Path.Combine(_root,"network","batch.json"))?.Deserialize<DownloadBatch>(Json);
        if(Batch?.Status=="planning")Batch.Status="paused";
    }
    private void PersistJobs(){lock(_downloadGate)Write(Path.Combine(_root,"network","jobs.json"),new{jobs=Jobs});}
    private static string AssetBase(OnlineResource item,string server)=>$"https://azlassets.nagami.moe/{server}/{(item.Kind=="spine"?"spinepainting":item.Kind=="picture"?"paintingface":"live2d")}/{Uri.EscapeDataString(item.Asset)}/";
    public async Task<DownloadPlan> PlanAsync(string key,string server,bool voice,string[] languages,string? voiceServer=null,int voiceVariant=1,bool? autoFallback=null)
    {
        var request=++_planRequest;
        var plan=await BuildPlanAsync(key,server,voice,languages,voiceServer,voiceVariant,autoFallback:autoFallback);
        if(request==_planRequest){CurrentPlan=plan;_changed();}return plan;
    }
    public async Task<DownloadPlan> RedownloadPlanAsync(string key,string server,string? replaceId,bool voice,string[] languages,string? voiceServer=null,int voiceVariant=1,bool? autoFallback=null)
    {
        var request=++_planRequest;var resource=Find(key);LibraryItem? target=null;
        if(replaceId is not null){
            target=await Task.Run(()=>_library.Find(replaceId))??throw new InvalidOperationException("本地对象已不存在");
            if(!await Task.Run(()=>Matches(resource,server).Any(m=>m.Id==replaceId&&m.Confirmed)))throw new InvalidOperationException("资源身份未精确确认，不能替换引用");
        }
        var plan=await BuildPlanAsync(key,server,voice,languages,voiceServer,voiceVariant,refresh:true,autoFallback:autoFallback);
        plan.Mode="redownload";plan.ForceDownload=true;plan.ReplaceItemId=replaceId;
        if(target is not null){
            plan.Destination=RepairDestination(key,target.ResourceDirectory,target.Id,resource);
            plan.TargetPath=target.ResourceDirectory;
        }
        // Preserve acquired components while replacing model/picture geometry.
        PreserveRepairComponents(plan);
        if(request==_planRequest){CurrentPlan=plan;_changed();}return plan;
    }
    private void PreserveRepairComponents(DownloadPlan plan){
        var previous=plan.TargetPath??plan.Destination;
        if(ReadObject(Path.Combine(previous,"audio.json"))is {} previousAudio){
            if(!plan.Generated.TryGetValue("audio.json",out var audio))plan.Generated["audio.json"]=previousAudio;
            else if(audio["variants"]is JsonObject variants&&previousAudio["variants"]is JsonObject previousVariants)
                foreach(var pack in previousVariants)if(!variants.ContainsKey(pack.Key))variants[pack.Key]=pack.Value?.DeepClone();
            if(ReadObject(Path.Combine(previous,"download-manifest.json"))?["files"]is JsonObject files)
                foreach(var file in files)if(file.Key.StartsWith("audio/",StringComparison.OrdinalIgnoreCase)&&file.Value?["url"]is {} url&&plan.Files.All(f=>f.Relative!=file.Key)){
                    SafePath(plan.Destination,file.Key);Allowed(url.ToString());plan.Files.Add(new(){Relative=file.Key,Url=url.ToString(),Optional=true});
                }
        }
        if(ReadObject(Path.Combine(previous,"dialogue.json"))is {} oldText){
            var fresh=plan.Generated.GetValueOrDefault("dialogue.json")as JsonObject??new JsonObject();
            foreach(var pair in oldText)if(!fresh.ContainsKey(pair.Key))fresh[pair.Key]=pair.Value?.DeepClone();
            plan.Generated["dialogue.json"]=fresh;
        }
    }
    private async Task<DownloadPlan> BuildServerPlanAsync(string key,string server,bool voice,string[] languages,string? voiceServer=null,int voiceVariant=1,bool refresh=false)
    {
        var item=Find(key);SafeName(item.Asset);
        if(!new[]{"JP","CN","EN"}.Contains(server)||!item.Servers.Contains(server))throw new InvalidDataException("该服务器尚无此资源");
        languages=languages.Where(x=>new[]{"CN","JP","EN"}.Contains(x)).Distinct().ToArray();
        var matches=await Task.Run(()=>Matches(item,server));
        var managed=ManagedDownloadMatches(key,matches).ToArray();
        var installed=managed.FirstOrDefault(match=>match.Valid);
        var destination=installed?.Path??managed.FirstOrDefault()?.Path??DownloadDestination(item);
        var plan=new DownloadPlan{Key=key,Server=server,Voice=voice,Languages=languages,Destination=destination,LocalMatches=matches,InstalledPath=installed?.Path};
        plan.VoiceServer=voiceServer??server;plan.VoiceVariant=voiceVariant;
        plan.VoiceFollowsServer=voiceServer is null;
        var baseUrl=AssetBase(item,server);
        var dataset=item.Kind=="picture"?"paintingface":item.Kind;
        var sourceVersion=_versions?[dataset]?["servers"]?[server]??_versions?[dataset]?["version"];
        void Add(string relative,string? url=null){SafePath(plan.Destination,relative);if(plan.Files.All(f=>!f.Relative.Equals(relative,StringComparison.OrdinalIgnoreCase)))plan.Files.Add(new(){Relative=relative,Url=url??new Uri(new Uri(baseUrl),relative).AbsoluteUri+"?v="+sourceVersion});}
        if(item.Kind=="live2d")
        {
            var model=await FetchJson(baseUrl+item.Asset+".model3.json?v="+sourceVersion,refresh:refresh);plan.Generated["model3.json"]=model;
            var refs=model["FileReferences"]!;Add((string)refs["Moc"]!);
            foreach(var t in refs["Textures"]!.AsArray())Add((string)t!);
            foreach(var field in new[]{"Physics","Pose","DisplayInfo"})if(refs[field]is JsonValue v&&v.TryGetValue<string>(out var f)&&!string.IsNullOrEmpty(f))Add(f);
            if(refs["Expressions"]is JsonArray expressions)foreach(var e in expressions)Add((string)e!["File"]!);
            if(refs["Motions"]is JsonObject groups)foreach(var group in groups)foreach(var motion in group.Value!.AsArray())Add((string)motion!["File"]!);
            plan.Generated["skin.json"]=await FetchJson(DataUrl("live2d",server,$"skins/{Uri.EscapeDataString(item.Asset)}.json"),refresh:refresh);
            try{plan.Generated[item.Asset+".animator.json"]=await FetchJson(baseUrl+item.Asset+".animator.json?v="+sourceVersion,refresh:refresh);}catch(HttpRequestException e)when(e.StatusCode==HttpStatusCode.NotFound){plan.Warning="来源没有Animator，使用播放器默认时序。";}
        }
        else if(item.Kind=="spine")
        {
            var descriptor=await FetchJson(DataUrl("spine",server,$"skins/{item.SkinId}.json"),refresh:refresh);
            var model=await FetchJson(DataUrl("spine",server,$"models/{Uri.EscapeDataString(item.Asset)}.json"),refresh:refresh);
            plan.Generated["source-model.json"]=model;plan.Generated["source-skin.json"]=descriptor;
            if(model["spineVersions"]is JsonArray versions&&versions.Any(v=>!((string?)v??"").StartsWith("3.8")&&!((string?)v??"").StartsWith("4.3")))throw new InvalidDataException("该骨骼版本尚不受播放器支持");
            foreach(var file in model["files"]!.AsArray())Add((string)file!);
            var layers=model["layers"]!.AsArray();if(layers.Count==0)throw new InvalidDataException("没有骨骼层");
            var main=layers[model["mainLayer"]?.GetValue<int>()??0]!;
            var variant=new JsonObject{["id"]="original",["skel"]=main["skel"]!.DeepClone(),["atlas"]=main["atlas"]!.DeepClone(),["layers"]=layers.DeepClone(),["images"]=model["images"]?.DeepClone()??new JsonArray()};
            plan.Generated["data.json"]=new JsonObject{["name"]=item.Asset,["variants"]=new JsonArray(variant),["default_variant"]="original",["source"]=new JsonObject{["provider"]="nagami",["asset"]=item.Asset}};
            if((string?)model["fidelity"]?["status"]=="partial")plan.Warning="来源标记为部分效果：粒子或特殊材质可能尚未还原。";
            if(model["images"]is JsonArray sceneImages)foreach(var node in sceneImages){var image=node!.Deserialize<SpineSceneImage>(WallpaperLibrary.Json)??throw new InvalidDataException("外部场景图片数据为空");image.Validate();Add(image.File);}
            ApplySceneSupplement(plan,item.Asset);
            await PrepareAtlasDependencies(plan,refresh);
            var provided=plan.Generated["source-model.json"]["files"]!.AsArray().Select(f=>Path.GetFileName((string)f!)).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var omitted=(model["containers"]as JsonArray??[]).Select(f=>Path.GetFileName(((string?)f??"").Replace('\\','/'))).Where(f=>f.EndsWith(".skel.bytes",StringComparison.OrdinalIgnoreCase)).Select(f=>f[..^6]).Where(f=>!provided.Contains(f)).Distinct().ToArray();
            if(omitted.Length>0)plan.Warning=(plan.Warning+" 来源未导出以下骨骼层，画面可能缺失："+string.Join("、",omitted)).Trim();
        }
        else
        {
            var model=await FetchJson(DataUrl("paintingface",server,$"skins/{Uri.EscapeDataString(item.Asset)}.json"),refresh:refresh);
            plan.Generated["painting.json"]=model;
            foreach(var section in new[]{"layers","faces"})foreach(var layer in model[section]?.AsArray()??[]){foreach(var field in new[]{"file","subFile"})if(layer?[field]is JsonValue file&&file.TryGetValue<string>(out var rel))Add(rel);}
            foreach(var layout in model["layouts"]?.AsArray()??[])if(layout?["shadow"]?["file"]is JsonValue shadow&&shadow.TryGetValue<string>(out var rel))Add(rel);
            plan.Generated["data.json"]=new JsonObject{["name"]=item.Asset,["kind"]="picture",["painting"]= "painting.json"};
        }
        if(voice||languages.Length>0)await AddVoiceFiles(item,plan,Add);
        plan.Generated["resource-metadata.json"]=JsonSerializer.SerializeToNode(new{identityStatus="confirmed",resourceName=item.Asset,displayName=item.Title,skinId=item.SkinId,groupId=item.GroupId,shipNames=item.ShipNames,skinNames=item.SkinNames,availableServers=item.Servers,sourceClient=new{client=server,status="download_manifest"},variant="base",logicalKey=$"azurlane/skin/{item.SkinId}/{item.Kind}",releaseDates=new{},provider="nagami",sourceUrl=baseUrl})!;
        return plan;
    }
    public async Task<DownloadPlan> SupplementPlanAsync(string key,string server,string path,bool voice,string[] languages,string? voiceServer=null,int voiceVariant=1)
    {
        var request=++_planRequest;var item=Find(key);
        if(!new[]{"JP","CN","EN"}.Contains(server)||!item.Servers.Contains(server))throw new InvalidDataException("该服务器尚无此资源");
        var match=await Task.Run(()=>Matches(item,server).FirstOrDefault(m=>m.Valid&&m.Path.Equals(path,StringComparison.OrdinalIgnoreCase)))
            ??throw new InvalidOperationException("没有可补充的完整本地对象");
        var plan=new DownloadPlan{Mode="supplement",TargetPath=match.Path,Key=key,Server=server,Voice=voice,Languages=languages.Where(x=>new[]{"CN","JP","EN"}.Contains(x)).Distinct().ToArray(),Destination=Path.Combine(_root,"data","supplements",Hash(match.Path.ToUpperInvariant())[..16],server),LocalMatches=[match]};
        plan.VoiceServer=voiceServer??server;plan.VoiceVariant=voiceVariant;
        void Add(string relative,string? url){SafePath(plan.Destination,relative);if(url is null)throw new InvalidDataException("补充来源缺失");if(plan.Files.All(f=>f.Relative!=relative))plan.Files.Add(new(){Relative=relative,Url=url});}
        await AddVoiceFiles(item,plan,Add);
        // Text-only supplementation preserves an earlier managed voice pack.
        // Turning off a download option does not delete already owned audio.
        if(!voice&&ReadObject(Path.Combine(plan.Destination,"audio.json"))is {} previousAudio&&ReadObject(Path.Combine(plan.Destination,"download-manifest.json"))?["files"]is JsonObject previousFiles){
            plan.Generated["audio.json"]=previousAudio;
            foreach(var(file,receipt)in previousFiles){SafePath(plan.Destination,file);if(file.StartsWith("audio/",StringComparison.Ordinal)&&receipt?["url"]is {} previousUrl)Add(file,(string)previousUrl!);}
        }
        plan.Generated["resource-metadata.json"]=JsonSerializer.SerializeToNode(new{identityStatus="confirmed",resourceName=item.Asset,displayName=item.Title,skinId=item.SkinId,groupId=item.GroupId,shipNames=item.ShipNames,skinNames=item.SkinNames,availableServers=item.Servers,releaseDates=new{},provider="nagami",sourceClient=new{client=(string?)null,status="component_supplement_only"}})!;
        if(request==_planRequest){CurrentPlan=plan;_changed();}return plan;
    }
    public async Task EstimateAsync()
    {
        var plan=CurrentPlan??throw new InvalidOperationException("请先生成下载清单");
        using var limit=new SemaphoreSlim(4);
        await Task.WhenAll(plan.Files.Select(async file=>{
            if(file.LocalSource is not null)return;
            await limit.WaitAsync();try{
                using var request=new HttpRequestMessage(HttpMethod.Head,Allowed(file.Url));using var response=await _http.SendAsync(request);
                if(response.IsSuccessStatusCode)file.Bytes=response.Content.Headers.ContentLength;
            }catch(HttpRequestException){}finally{limit.Release();}
        }));plan.EstimateComplete=true;_changed();
    }
    private async Task AddVoiceFiles(OnlineResource item,DownloadPlan plan,Action<string,string?> add,CancellationToken token=default)
    {
        var voiceServer=plan.VoiceServer??plan.Server;
        if(!new[]{"CN","JP","EN"}.Contains(voiceServer))throw new InvalidDataException("语音来源无效");
        var texts=new Dictionary<string,JsonObject>();
        // Keep already acquired text locales while adding another language.
        if(ReadObject(Path.Combine(plan.Destination,"dialogue.json"))is {} previousText)foreach(var pair in previousText)if(pair.Value is JsonObject text)texts[pair.Key]=(JsonObject)text.DeepClone();
        foreach(var lang in plan.Languages.Append(voiceServer).Distinct()){
            try{texts[lang]=await FetchJson(DataUrl("voices",lang,item.SkinId+".json"),token);}
            catch(HttpRequestException e)when(e.StatusCode==HttpStatusCode.NotFound){}
        }
        if(!texts.TryGetValue(voiceServer,out var voices)){plan.Warning=(plan.Warning+" 未找到该来源台词清单。").Trim();return;}
        var labels=voices["_cv"]?["labels"]as JsonArray;
        plan.VoiceOptions=labels is {Count:2}?new(){{1,(string)labels[0]!},{2,(string)labels[1]!}}:new(){{1,"来源默认配音"}};
        if(!plan.VoiceOptions.ContainsKey(plan.VoiceVariant))throw new InvalidDataException("该来源没有所选配音，请选择清单实际提供的语言");
        var aliases=new Dictionary<string,string>{{"expedition","complete"},{"headtouch","touch_head"},{"touch","touch_body"},{"touch2","touch_special"},{"propose","wedding"}};
        JsonObject? model=plan.Generated.GetValueOrDefault("model3.json")as JsonObject;
        if(item.Kind=="live2d"&&plan.TargetPath is not null){var local=_library.Snapshot().Items.FirstOrDefault(i=>i.ResourceDirectory.Equals(plan.TargetPath,StringComparison.OrdinalIgnoreCase));var entry=local?.EntryFile??Directory.GetFiles(plan.TargetPath,"*model3.json").OrderBy(f=>Path.GetFileName(f)=="model3.json"?0:1).FirstOrDefault();if(entry is not null)model=ReadObject(entry);}
        var motionNames=(model?["FileReferences"]?["Motions"]as JsonObject)?.Select(pair=>pair.Key).ToHashSet(StringComparer.Ordinal);
        var actions=new JsonObject();var streams=new JsonArray();var seen=new HashSet<string>();
        foreach(var(eventName,value)in voices){
            if(eventName=="_cv"||value is not JsonObject lineData)continue;
            // Exactly match the reference's cue2 behavior: explicit null means
            // unavailable in this language, not permission to substitute cue1.
            var cue=(string?)(plan.VoiceVariant==2&&lineData.ContainsKey("cue2")?lineData["cue2"]:lineData["cue"]);
            if(string.IsNullOrEmpty(cue))continue;SafePath(plan.Destination,cue);
            var file="audio/"+voiceServer+"/"+cue+".ogg";
            var localized=new JsonObject();foreach(var(lang,data)in texts)if(data[eventName]?["text"]is {} text)localized[lang]=text.DeepClone();
            var line=new JsonObject{["file"]=file,["cue"]=cue,["event"]=eventName,["texts"]=localized,["onMotionEvent"]=lineData["l2dOnEvent"]?.DeepClone()??JsonValue.Create(false),["delay"]=lineData["l2dDelay"]?.DeepClone()??JsonValue.Create(0)};
            var action=aliases.GetValueOrDefault(eventName,eventName);
            if(item.Kind=="live2d"&&motionNames?.Contains(action)==true||item.Kind=="spine"&&
                (action is "touch_body" or "touch_head" or "touch_special" or "login"))actions[action]=line;
            if(seen.Add(cue)){streams.Add(line.DeepClone());if(plan.Voice){add(file,$"https://azlassets.nagami.moe/{voiceServer}/voicelines/{cue}.ogg?v="+_versions?["voices"]?["servers"]?[voiceServer]);plan.Files.First(f=>f.Relative==file).Optional=true;}}
        }
        plan.Generated["dialogue.json"]=JsonSerializer.SerializeToNode(texts)!;
        if(plan.Voice){
            var key=voiceServer+":"+plan.VoiceVariant;
            var previous=ReadObject(Path.Combine(plan.Destination,"audio.json"));
            var variants=previous?["skinId"]?.ToString()==item.SkinId?previous?["variants"]?.DeepClone()as JsonObject??new JsonObject():new JsonObject();
            variants[key]=new JsonObject{["label"]=plan.VoiceOptions[plan.VoiceVariant]+"（"+voiceServer+" 来源）",["server"]=voiceServer,["variant"]=plan.VoiceVariant,["actions"]=actions.DeepClone(),["streams"]=streams.DeepClone()};
            var oldFiles=ReadObject(Path.Combine(plan.Destination,"download-manifest.json"))?["files"]as JsonObject;
            foreach(var pack in variants.Where(p=>p.Key!=key))foreach(var stream in pack.Value?["streams"]?.AsArray()??[]){
                var relative=(string?)stream?["file"];if(relative is not null&&oldFiles?[relative]?["url"]is {} oldUrl)add(relative,(string)oldUrl!);
            }
            plan.Generated["audio.json"]=new JsonObject{["skinId"]=item.SkinId,["actions"]=actions,["streams"]=streams,["variants"]=variants,["voiceVariant"]=key,["mappingMode"]=item.Kind=="picture"?"dialogue":"animation",["mappingSource"]=DataUrl("voices",voiceServer,item.SkinId+".json")};
        }
    }
    public DownloadJob Enqueue(DownloadPlan plan)
    {
        DownloadJob job;
        lock(_downloadGate)
        {
            var duplicate=Jobs.FirstOrDefault(j=>(SameDownloadTarget(j.Plan,plan)||plan.Mode=="download"&&j.Plan.Mode=="download"&&j.Plan.Key==plan.Key)&&j.Status is "queued" or "downloading" or "validating");
            if(duplicate is not null)
            {
                if(plan.ForceDownload)throw new InvalidOperationException("该目录已有进行中的任务，请完成或取消后重新下载");
                return duplicate;
            }
            job=new DownloadJob{Plan=plan,Title=Find(plan.Key).Title};
            Jobs.Add(job);
            PersistJobs();
        }
        _changed();
        ScheduleDownloads();
        return job;
    }
    private static bool SamePath(string? a,string? b)=>a is not null&&b is not null&&a.Equals(b,StringComparison.OrdinalIgnoreCase);
    private static bool SameDownloadTarget(DownloadPlan a,DownloadPlan b)=>SamePath(a.Destination,b.Destination)||
        a.ReplaceItemId is not null&&a.ReplaceItemId==b.ReplaceItemId||SamePath(a.TargetPath,b.TargetPath);
    // Reserve the logical object too: a transfer may fall back to another
    // server and start using that server's staging path.
    private static bool Conflicts(DownloadPlan a,DownloadPlan b)=>a.Key==b.Key||SameDownloadTarget(a,b);
    public void Control(string id,string action)
    {
        lock(_downloadGate)
        {
            var job=Jobs.First(j=>j.Id==id);
            if((action is "pause" or "cancel") && (job.Status is "queued" or "downloading" or "validating" or "paused"))
            {
                job.Status=action=="pause"?"paused":"cancelled";
                if(_activeDownloads.TryGetValue(id,out var active))active.Cancellation.Cancel();
            }
            else if(action=="retry"&&job.Status is "paused" or "failed" or "cancelled")
            {
                job.Status="queued";
                job.Error=null;
            }
            PersistJobs();
        }
        _changed();
        ScheduleDownloads();
    }
    public void ControlAll(string action)
    {
        var resumeBatch=false;
        lock(_downloadGate)
        {
            if(action is "pause" or "cancel")
            {
                foreach(var job in Jobs.Where(j=>j.Status is "queued" or "downloading" or "validating" or "paused"))
                    job.Status=action=="pause"?"paused":"cancelled";
                foreach(var active in _activeDownloads.Values)active.Cancellation.Cancel();
                if(Batch is {Status:"planning" or "paused"})
                {
                    Batch.Status=action=="pause"?"paused":"cancelled";
                    SaveBatch();
                }
            }
            else if(action=="resume")
            {
                foreach(var job in Jobs.Where(j=>j.Status=="paused"))
                {
                    job.Status="queued";
                    job.Error=null;
                }
                if(Batch is {Status:"paused"})
                {
                    Batch.Status="planning";
                    SaveBatch();
                    resumeBatch=true;
                }
            }
            else throw new InvalidOperationException("未知队列操作");
            PersistJobs();
        }
        if(resumeBatch)_ = ContinueBatchAsync();
        _changed();
        ScheduleDownloads();
    }
    public void Stop()
    {
        lock(_downloadGate)
        {
            _downloadsStopped=true;
            foreach(var active in _activeDownloads.Values)active.Cancellation.Cancel();
            if(Batch is {Status:"planning"})
            {
                Batch.Status="paused";
                SaveBatch();
            }
        }
    }
    public void ScheduleDownloads()
    {
        lock(_downloadGate)
        {
            if(_downloadsStopped||AudioMutationBlocked())return;
            var limit=Math.Clamp(DownloadParallelism(),1,8);
            while(_activeDownloads.Count<limit)
            {
                var mixed=MixedDownloadServers();
                var job=Jobs.FirstOrDefault(j=>j.Status=="queued"&&!_activeDownloads.ContainsKey(j.Id)&&
                    _activeDownloads.Values.All(a=>!Conflicts(a.Job.Plan,j.Plan)&&(mixed||a.Job.Plan.Server==j.Plan.Server)));
                if(job is null)break;
                if(_transferLease is null)
                {
                    var ownership=Path.Combine(_root,"network","transfer.lock");
                    try
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(ownership)!);
                        _transferLease=new FileStream(ownership,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
                    }
                    catch(IOException)
                    {
                        job.Status="failed";
                        job.Error="另一程序实例正在使用下载目录，请结束后重试";
                        PersistJobs();
                        _changed();
                        break;
                    }
                }
                var cancellation=new CancellationTokenSource();
                _activeDownloads.Add(job.Id,(job,cancellation));
                job.Status="downloading";
                job.TransferFileCount=null;
                job.CurrentFile=null;
                job.CompletedFiles=0;
                job.DownloadedBytes=0;
                job.ReusedBytes=0;
                _changed();
                _=RunDownloadAsync(job,cancellation);
            }
            if(_activeDownloads.Count==0)
            {
                _transferLease?.Dispose();
                _transferLease=null;
            }
        }
    }
    private async Task RunDownloadAsync(DownloadJob job,CancellationTokenSource cancellation)
    {
        await Task.Yield();
        try
        {
            cancellation.Token.ThrowIfCancellationRequested();
            if(UseDownloadWorker)await RunDownloadWorkerAsync(job,cancellation.Token);
            else await InstallWithFallbackAsync(job,cancellation.Token);
        }
        catch(OperationCanceledException) when(cancellation.IsCancellationRequested)
        {
            if(job.Status is not("paused" or "cancelled" or "queued")||_downloadsStopped)job.Status="paused";
        }
        catch(Exception error)
        {
            job.Status="failed";
            job.Error=error.Message;
            Write(Path.Combine(_root,"network","last-download-error.json"),new{job.Id,job.CurrentFile,error=error.ToString()});
        }
        finally
        {
            lock(_downloadGate)
            {
                _activeDownloads.Remove(job.Id);
                if(_activeDownloads.Count==0){_transferLease?.Dispose();_transferLease=null;}
                cancellation.Dispose();
                PersistJobs();
            }
            _changed();
            ScheduleDownloads();
        }
    }
    private async Task InstallAsync(DownloadJob job,CancellationToken token)
    {
        while(AudioMutationBlocked())await Task.Delay(200,token);
        token.ThrowIfCancellationRequested();
        var plan=job.Plan;var item=Find(plan.Key);job.Status="downloading";job.CompletedFiles=0;job.DownloadedBytes=0;job.ReusedBytes=0;_changed();
        if(plan.Mode=="download"&&!plan.ForceDownload)
        {
            var matches=ManagedDownloadMatches(plan.Key,Matches(item,plan.Server)).ToArray();
            if(matches.FirstOrDefault(match=>match.Valid) is {} installed)
            {
                plan.Destination=installed.Path;
                job.LibraryId=installed.Id??_library.RegisterSource(installed.Path,item.Kind).Id;
                job.CompletedFiles=job.TotalFiles;job.Status="completed";LibraryRevision++;return;
            }
            // Old queued plans can still point at separate server folders.
            plan.Destination=matches.FirstOrDefault()?.Path??DownloadDestination(item);
            if(matches.FirstOrDefault()?.Id is {} existingId&&_library.Find(existingId)?.ClearedDownloadKey==plan.Key)
            {
                plan.ReplaceItemId=existingId;
                plan.TargetPath=plan.Destination;
                plan.Mode="redownload";
                PreserveRepairComponents(plan);
            }
        }
        else if(plan.Mode=="redownload")
        {
            var target=plan.ReplaceItemId is {} id
                ? RepairDestination(plan.Key,_library.Find(id)?.ResourceDirectory??plan.TargetPath,id,item)
                : ManagedDownloadMatches(plan.Key,Matches(item,plan.Server)).FirstOrDefault()?.Path??DownloadDestination(item);
            if(!SamePath(plan.Destination,target))
            {
                plan.Destination=target;
                PreserveRepairComponents(plan);
            }
        }
        var stage=Path.Combine(_root,"network","staging",plan.ForceDownload?Hash(plan.Destination+"|"+plan.Server)+"-"+job.Id:Hash(plan.Destination+"|"+plan.Server));Directory.CreateDirectory(stage);
        var receipts=ReadObject(Path.Combine(stage,"receipts.json"))??new JsonObject();
        var installedReceipts=plan.ForceDownload?null:ReadObject(Path.Combine(plan.Destination,"download-manifest.json"))?["files"];
        var sharedAudio=plan.Generated.GetValueOrDefault("audio.json") as JsonObject;
        var group=item.GroupId;
        var legacyVoices=new Lazy<Dictionary<string,(string Directory,string Relative,JsonNode Receipt)>>(
            ()=>IndexLegacyVoiceFiles(group!,plan.Destination));
        void RemoveMissingVoice(DownloadFile file)
        {
            plan.Warning=(plan.Warning+" 来源缺少音频："+file.Relative).Trim();
            void RemoveMissing(JsonNode node){if(node is JsonObject obj){foreach(var key in obj.Select(pair=>pair.Key).ToArray()){if(obj[key]is JsonObject child&&(string?)child["file"]==file.Relative)obj.Remove(key);else if(obj[key]is {} value)RemoveMissing(value);}}else if(node is JsonArray array){for(var i=array.Count-1;i>=0;i--){if(array[i]is JsonObject line&&(string?)line["file"]==file.Relative)array.RemoveAt(i);else if(array[i]is {} value)RemoveMissing(value);}}}
            if(sharedAudio is not null)RemoveMissing(sharedAudio);
        }
        for(var fileIndex=0;fileIndex<plan.Files.Count;fileIndex++)
        {
            var file=plan.Files[fileIndex];
            token.ThrowIfCancellationRequested();job.CurrentFile=file.Relative;
            if(sharedAudio is not null&&!string.IsNullOrEmpty(group)&&SharedDownloadAudio.IsVoiceSource(file,out var voiceServer))
            {
                try
                {
                    if(await InstallSharedVoiceAsync(group,voiceServer,file,job,sharedAudio,legacyVoices,token) is {} shared)
                    {
                        receipts[file.Relative]=shared;
                        job.CompletedFiles++;_changed();continue;
                    }
                }
                catch(HttpRequestException e)when(file.Optional&&e.StatusCode==HttpStatusCode.NotFound)
                {
                    receipts.Remove(file.Relative);
                    RemoveMissingVoice(file);
                    job.CompletedFiles++;_changed();continue;
                }
            }
            var target=SafePath(stage,file.Relative);Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            if(file.LocalSource is {} local){
                var approved=Path.GetFullPath(Path.Combine(_root,"network","scene-supplements"))+Path.DirectorySeparatorChar;
                if(!Path.GetFullPath(local).StartsWith(approved,StringComparison.OrdinalIgnoreCase)||!File.Exists(local)||await FileHash(local,token)!=file.Sha256)throw new InvalidDataException("本地场景补全文件校验失败："+file.Relative);
                File.Copy(local,target,true);job.ReusedBytes+=new FileInfo(target).Length;receipts[file.Relative]=JsonSerializer.SerializeToNode(new{url=file.Url,sha256=file.Sha256,bytes=new FileInfo(target).Length,validation="verified_official_scene_supplement"});
            }
            else if(File.Exists(target)&&receipts[file.Relative]is {} receipt&&(string?)receipt["url"]==file.Url&&await FileHash(target,token)==(string?)receipt["sha256"]&&new FileInfo(target).Length==receipt["bytes"]!.GetValue<long>())job.ReusedBytes+=new FileInfo(target).Length;
            else
            {
                // Reuse a previous verified managed download; never overwrite
                // arbitrary external resources while supplementing components.
                var installed=SafePath(plan.Destination,file.Relative);var old=installedReceipts?[file.Relative];
                var verified=!plan.ForceDownload&&File.Exists(installed)&&old is not null&&await FileHash(installed,token)==(string?)old["sha256"];
                if(verified&&(string?)old!["url"]==file.Url){File.Copy(installed,target,true);job.ReusedBytes+=new FileInfo(target).Length;receipts[file.Relative]=old.DeepClone();}
                else{
                    try{receipts[file.Relative]=await TransferAsync(file,target,job,token,verified?installed:null,verified?old:null);}
                    catch(HttpRequestException e)when(file.Optional&&e.StatusCode==HttpStatusCode.NotFound){
                        RemoveMissingVoice(file);
                        job.CompletedFiles++;_changed();continue;
                    }
                }
                Write(Path.Combine(stage,"receipts.json"),receipts);
            }
            if(plan.Key.StartsWith("spine:")&&Path.GetExtension(file.Relative).Equals(".atlas",StringComparison.OrdinalIgnoreCase))AddAtlasDependencies(plan,file,await File.ReadAllTextAsync(target,token));
            job.CompletedFiles++;_changed();
        }
        job.Status="validating";job.CurrentFile=null;_changed();
        // A paused plan may be replaced by one with fewer components. Commit
        // exactly the current plan; do not keep stale generated audio/configs.
        var expectedFiles=plan.Files.Where(f=>receipts[f.Relative]?["sharedFile"] is null).Select(f=>f.Relative).Concat(plan.Generated.Keys).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach(var stagedFile in Directory.EnumerateFiles(stage,"*",SearchOption.AllDirectories)){
            var relative=Path.GetRelativePath(stage,stagedFile).Replace('\\','/');
            if(relative!="receipts.json"&&!expectedFiles.Contains(relative))File.Delete(SafePath(stage,relative));
        }
        foreach(var stale in receipts.Select(pair=>pair.Key).Where(key=>plan.Files.All(f=>!f.Relative.Equals(key,StringComparison.OrdinalIgnoreCase))).ToArray())receipts.Remove(stale);
        foreach(var(relative,node)in plan.Generated)Write(SafePath(stage,relative),node);
        await ValidateStageAsync(stage,plan,receipts,token);
        if(plan.SceneSupplementMain is {} main&&await FileHash(SafePath(stage,main),token)!=plan.SceneSupplementHash)throw new InvalidDataException("本地场景补全与新模型版本不匹配，请更新完整组件");
        await ConvertDownloadedAudioAsync(stage,receipts,job,token);
        Write(Path.Combine(stage,"download-manifest.json"),new{schemaVersion=1,provider="nagami-exported",key=plan.Key,server=plan.Server,voice=plan.Voice,languages=plan.Languages,createdAt=DateTimeOffset.UtcNow,forceDownload=plan.ForceDownload,files=receipts,warning=plan.Warning,integrity="local SHA256 and HTTP length; source publishes no binary checksum manifest"});
        token.ThrowIfCancellationRequested();
        // Commit managed files after full transfer. Existing complete directory
        // is preserved as a revision; failed tasks never replace it.
        Directory.CreateDirectory(Path.GetDirectoryName(plan.Destination)!);
        string? backup=null;
        if(Directory.Exists(plan.Destination)){backup=Path.Combine(_root,"network","revisions",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(Path.GetDirectoryName(backup)!);Directory.Move(plan.Destination,backup);}
        try{Directory.Move(stage,plan.Destination);}catch{if(backup is not null)Directory.Move(backup,plan.Destination);throw;}
        if(plan.Mode=="supplement"){
            var id=await LinkAsync(plan.Key,plan.Server,plan.TargetPath!);_library.Supplement(id,plan.Destination);
            _library.RestoreDownloadedComponents(id,plan.Voice,plan.Languages.Length>0);
            job.LibraryId=id;job.Status="completed";LibraryRevision++;return;
        }
        if(plan.ReplaceItemId is not null){
            try{_library.RebindDownloaded(plan.ReplaceItemId,plan.Destination,item.Kind);}
            catch{
                var rejected=Path.Combine(_root,"network","revisions","rejected-"+Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(Path.GetDirectoryName(rejected)!);Directory.Move(plan.Destination,rejected);
                if(backup is not null)Directory.Move(backup,plan.Destination);throw;
            }
            _library.RestoreDownloadedComponents(plan.ReplaceItemId,plan.Voice,plan.Languages.Length>0);
            job.LibraryId=plan.ReplaceItemId;job.Status="completed";LibraryRevision++;return;
        }
        var installedItem=_library.RegisterSource(plan.Destination,item.Kind);
        job.LibraryId=installedItem.Id;
        job.Status="completed";
        LibraryRevision++;
    }
    private string DownloadDestination(OnlineResource item) => Path.Combine(_root,"data","downloads","International",item.Kind,item.Asset);

    private IEnumerable<LocalResourceMatch> ManagedDownloadMatches(string key,IEnumerable<LocalResourceMatch> matches)
    {
        var international = Path.Combine(_root, "data", "downloads", "International");
        return matches.Where(match => match.Confirmed && IsManagedDownload(key, match.Path))
            .OrderByDescending(match => ManagedResourceMerge.IsInside(international, match.Path))
            .ThenByDescending(match => match.SameServer);
    }

    internal void RelocateDownloadJobs((string Old, string New, bool Duplicate)[] paths, Dictionary<string, string> ids)
    {
        lock (_downloadGate)
        {
            var data = JsonSerializer.SerializeToNode(new { jobs = Jobs }, Json)!;
            CnWallpaperMerge.Rewrite(data, paths, ids);
            Jobs = data["jobs"]!.Deserialize<List<DownloadJob>>(Json)!;
            CurrentPlan = null;
            PersistJobs();
        }
        LibraryRevision++;
    }

    private bool IsManagedDownload(string key,string path) => ManagedDownloadKey(path)==key;

    private string? ManagedDownloadKey(string path)
    {
        var data=Path.Combine(_root,"data");
        if(!ManagedResourceMerge.IsInside(Path.Combine(data,"downloads"),path)&&
            !ManagedResourceMerge.IsInside(Path.Combine(data,"repairs"),path))return null;
        var receipt=Path.Combine(path,"download-manifest.json");
        return File.Exists(receipt)&&ManagedResourceMerge.HasPlainPath(receipt)&&ReadObject(receipt) is {} manifest&&
            ManagedResourceMerge.IsManagedReceipt(manifest)?(string?)manifest["key"]:null;
    }

    private string RepairDestination(string key,string? targetPath,string id,OnlineResource resource)
    {
        if(targetPath is not null&&IsManagedDownload(key,targetPath))return targetPath;
        return Path.Combine(_root,"data","repairs",id,"Shared",resource.Kind,resource.Asset);
    }

    private static async Task<string> FileHash(string path,CancellationToken token){await using var stream=File.OpenRead(path);return Convert.ToHexString(await SHA256.HashDataAsync(stream,token)).ToLowerInvariant();}
    private async Task<JsonObject> TransferAsync(DownloadFile file,string target,DownloadJob job,CancellationToken token,string? previousFile=null,JsonNode? previousReceipt=null,
        Uri? configuredSource=null,Action<long,long?>? progress=null,long maximumBytes=1_500_000_000)
    {
        var partial=target+".partial";
        for(var attempt=0;;attempt++)
        {
            try
            {
                var offset=File.Exists(partial)?new FileInfo(partial).Length:0;
                using var request=new HttpRequestMessage(HttpMethod.Get,configuredSource??Allowed(file.Url));
                request.Headers.AcceptEncoding.ParseAdd("identity");
                var previous=ReadObject(partial+".http.json");
                if(offset>0&&previous is not null&&(string?)previous["url"]==file.Url&&(string?)previous["etag"]is {} etag&&!etag.StartsWith("W/")){request.Headers.Range=new System.Net.Http.Headers.RangeHeaderValue(offset,null);request.Headers.TryAddWithoutValidation("If-Range",etag);}
                else offset=0;
                var sameAsset=previousFile is not null&&(string?)previousReceipt?["url"]is {} oldUrl&&Allowed(oldUrl).GetLeftPart(UriPartial.Path)==Allowed(file.Url).GetLeftPart(UriPartial.Path);
                if(offset==0&&sameAsset&&(string?)previousReceipt?["etag"]is {} previousEtag)request.Headers.TryAddWithoutValidation("If-None-Match",previousEtag);
                using var response=await _http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token);
                if(response.StatusCode==HttpStatusCode.NotModified){
                    if(!sameAsset||!request.Headers.Contains("If-None-Match"))throw new IOException("收到未请求的304响应");
                    // Hash again after waiting for the server; a concurrent edit
                    // must not be copied as the previously verified revision.
                    if(await FileHash(previousFile!,token)!=(string?)previousReceipt!["sha256"])throw new IOException("更新核对期间本地文件发生变化");
                    File.Copy(previousFile!,target,true);job.ReusedBytes+=new FileInfo(target).Length;
                    var reused=previousReceipt!.DeepClone().AsObject();reused["url"]=file.Url;reused["validatedAt"]=DateTimeOffset.UtcNow.ToString("O");reused["validation"]="http_304_and_local_sha256";return reused;
                }
                if(response.StatusCode==HttpStatusCode.RequestedRangeNotSatisfiable){File.Delete(partial);if(attempt<2)continue;}
                response.EnsureSuccessStatusCode();
                var append=response.StatusCode==HttpStatusCode.PartialContent&&response.Content.Headers.ContentRange?.From==offset;
                if(response.StatusCode==HttpStatusCode.PartialContent&&!append)throw new IOException("服务器返回的续传起点不匹配");
                if(!append)offset=0;
                var expected=response.Content.Headers.ContentLength;long received=0;
                var total=response.Content.Headers.ContentRange?.Length??expected??(progress is null?null:file.Bytes);
                if(progress is not null&&append&&response.Content.Headers.ContentRange?.Length is null)
                    throw new IOException("服务器未提供完整文件长度");
                if(total>maximumBytes)throw new InvalidDataException("单文件过大");
                progress?.Invoke(offset,total);
                Write(partial+".http.json",new{url=file.Url,etag=response.Headers.ETag?.ToString()});
                await using(var input=await response.Content.ReadAsStreamAsync(token))
                await using(var output=new FileStream(partial,append?FileMode.Append:FileMode.Create,FileAccess.Write,FileShare.None,128*1024,true))
                {
                    var buffer=new byte[128*1024];int length;long last=0;
                    while((length=await input.ReadAsync(buffer,token))>0)
                    {
                        received+=length;
                        if(received+offset>maximumBytes)throw new InvalidDataException("单文件过大");
                        await output.WriteAsync(buffer.AsMemory(0,length),token);
                        job.DownloadedBytes+=length;
                        if(Environment.TickCount64-last<=500)continue;
                        last=Environment.TickCount64;
                        if(progress is null)_changed();else progress(received+offset,total);
                    }
                }
                if(expected is not null&&received!=expected)throw new IOException("下载长度不一致："+file.Relative);
                if(progress is not null&&total is not null&&received+offset!=total)throw new IOException("下载长度不一致："+file.Relative);
                if(new FileInfo(partial).Length==0)throw new IOException("空资源文件");
                File.Move(partial,target,true);File.Delete(partial+".http.json");
                progress?.Invoke(received+offset,total);
                return new JsonObject{["url"]=file.Url,["sha256"]=await FileHash(target,token),["bytes"]=new FileInfo(target).Length,["etag"]=response.Headers.ETag?.ToString(),["lastModified"]=response.Content.Headers.LastModified?.ToString("R"),["validation"]="download_and_local_sha256"};
            }
            catch(Exception e)when((e is IOException or HttpRequestException)&&attempt<2&&!token.IsCancellationRequested&&
                (configuredSource is null||e is not HttpRequestException {StatusCode:HttpStatusCode.NotFound or HttpStatusCode.Gone or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden}))
            {
                await Task.Delay(500*(attempt+1),token);
            }
        }
    }
}
