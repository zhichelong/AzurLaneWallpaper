using System.IO;
using System.Net.Http;
using System.Net;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed partial class OnlineService
{
    private static readonly string[] VoiceLanguages = ["JP", "CN", "EN"];
    private static readonly Dictionary<string,string> VoiceActionNames = new()
    {
        ["expedition"]="complete", ["headtouch"]="touch_head", ["touch"]="touch_body",
        ["touch2"]="touch_special", ["propose"]="wedding"
    };

    internal static string InstalledVoiceManifest(string root, string id) =>
        Path.Combine(root, SharedDownloadAudio.LegacyFolder, "links", id, "audio.json");

    private static string? VoiceCue(string sourceUrl, out string server)
    {
        server="";
        if(!Uri.TryCreate(sourceUrl,UriKind.Absolute,out var uri)||uri.Host!="azlassets.nagami.moe"||uri.Scheme!="https")
            return null;
        var parts=uri.AbsolutePath.Split('/',StringSplitOptions.RemoveEmptyEntries);
        if(parts.Length<3||!VoiceLanguages.Contains(parts[0])||parts[1]!="voicelines"||!parts[^1].EndsWith(".ogg"))
            return null;
        server=parts[0];
        return Uri.UnescapeDataString(string.Join('/',parts.Skip(2)))[..^4];
    }

    internal async Task<string?> LinkInstalledVoiceAsync(LibraryItem item, CancellationToken token, bool fetchMetadata,
        IReadOnlySet<string>? installEvents=null)
    {
        if(item.VoiceCleared||item.SubtitlesCleared)return null;
        var metadata=item.Metadata is {} stored?JsonNode.Parse(stored.GetRawText()) as JsonObject:null;
        metadata??=ReadObject(Path.Combine(item.ResourceDirectory,"resource-metadata.json"));
        if((string?)metadata?["identityStatus"]!="confirmed")return null;
        var group=metadata?["groupId"]?.ToString();
        var skin=metadata?["skinId"]?.ToString();
        if(group is null||skin is null||!group.All(char.IsAsciiDigit)||!skin.All(char.IsAsciiDigit)||group.Length==0||skin.Length==0)
            return null;
        if(!System.Text.RegularExpressions.Regex.IsMatch(item.Id,"^w[a-f0-9]+$"))return null;
        if(!Items.Any(other=>other.GroupId==group&&other.SkinId==skin))return null;

        var ownPath=WallpaperLibrary.AudioManifestPath(item);
        var own=ReadObject(ownPath);
        var identity=SharedDownloadAudio.CharacterManifest(_root,item)??InstalledVoiceManifest(_root,item.Id);
        var linkedManifest=WallpaperLibrary.AudioManifestPath(item,_root);
        if (installEvents is null && File.Exists(linkedManifest) &&
            SharedDownloadAudio.IsStoragePath(_root,linkedManifest)) return linkedManifest;
        var embedded=new JsonObject();
        foreach(var path in new[]{Path.Combine(item.ResourceDirectory,"dialogue.json"),
            item.SupplementDirectory is {} supplement ? Path.Combine(supplement,"dialogue.json"):null})
            if(path is not null&&ReadObject(path)is {} pack)
                foreach(var (language,data) in pack)embedded[language]=data?.DeepClone();

        var legacy=new Lazy<Dictionary<string,(string Directory,string Relative,JsonNode Receipt)>>(
            ()=>IndexLegacyVoiceFiles(group,item.ResourceDirectory));
        var available=new Dictionary<(string Server,string Cue),List<(string Url,string Format)>>();
        void AddCandidate(string url,string format)
        {
            if(VoiceCue(url,out var server)is not {} cue)return;
            if(!available.TryGetValue((server,cue),out var candidates))available[(server,cue)]=candidates=[];
            if(!candidates.Contains((url,format)))candidates.Add((url,format));
        }
        foreach (var sharedDirectory in SharedDownloadAudio.StorageFolders.Select(folder=>Path.Combine(_root,folder,group)))
            foreach(var path in AudioMaintenance.SafeFiles(sharedDirectory).Where(path=>path.EndsWith(".json",StringComparison.OrdinalIgnoreCase)))
                if(ReadObject(path) is {} receipt&&(string?)receipt["url"] is {} url)
                    AddCandidate(url,(string?)receipt["convertedFormat"]??"ogg");
        foreach(var (url,source) in legacy.Value)
            AddCandidate(url,(string?)source.Receipt["convertedFormat"]??"ogg");
        if(available.Count==0&&installEvents is null)return null;

        async Task<string?> LinkCue(string server,string cue)
        {
            if(!available.TryGetValue((server,cue),out var candidates))return null;
            foreach(var (url,format) in candidates)
            {
                if(format is not ("ogg" or "aac" or "mp3" or "wav"))continue;
                var file=new DownloadFile{Relative="audio/"+server+"/"+cue+".ogg",Url=url};
                var receipt=await InstallSharedVoiceAsync(group,server,file,new DownloadJob(),new JsonObject(),legacy,token,format);
                if((string?)receipt?["sharedFile"] is {} reference)return reference;
            }
            return null;
        }

        if(own is not null)
        {
            var substitutions=new Dictionary<string,string>();
            foreach(var (line,_) in AudioMaintenance.Lines(own))
            {
                if((string?)line["file"] is not {} previous||SharedDownloadAudio.Resolve(_root,previous) is not null)continue;
                if(!substitutions.TryGetValue(previous,out var reference))
                {
                    var server=(string?)line["server"]??previous.Split('/').ElementAtOrDefault(1);
                    var cue=(string?)line["cue"];
                    if(server is null||cue is null||await LinkCue(server,cue) is not {} linked)return null;
                    var source=AudioMaintenance.Resolve(ownPath,previous);
                    var shared=SharedDownloadAudio.Resolve(_root,linked)!;
                    if(source is null||!File.Exists(source))return null;
                    var originalHash=await FileHash(source,token);
                    var sharedHash=await FileHash(shared,token);
                    if (originalHash!=sharedHash &&
                        await SharedVoiceContent.FingerprintAsync(source,originalHash,AudioFfmpeg,token)!=
                        await SharedVoiceContent.FingerprintAsync(shared,sharedHash,AudioFfmpeg,token))return null;
                    substitutions[previous]=reference=linked;
                }
                line["file"]=reference;
            }
            if(substitutions.Count==0)return null;
            if(embedded.Count>0)own["dialogue"]=embedded;
            Write(identity,own);
            return identity;
        }

        foreach(var language in VoiceLanguages)
        {
            token.ThrowIfCancellationRequested();
            if(embedded[language] is JsonObject existing && existing.ContainsKey("_cv"))continue;
            if(_versions?["voices"] is null)continue;
            var url=DataUrl("voices",language,skin+".json");
            var cached=ReadObject(Path.Combine(_root,"network","metadata",Hash(url)+".json"));
            if(cached is not null){embedded[language]=cached;continue;}
            if(!fetchMetadata)continue;
            try{embedded[language]=await FetchJson(url,token);}
            catch(HttpRequestException){}
        }
        var variants=new JsonObject();
        var sourceServer=(string?)metadata?["sourceClient"]?["client"];
        var preferred=sourceServer+":1";
        var motionNames=item.Kind=="live2d"?(ReadObject(item.EntryFile)?["FileReferences"]?["Motions"] as JsonObject)
            ?.Select(motion=>motion.Key).ToHashSet(StringComparer.Ordinal):null;
        foreach(var server in VoiceLanguages)
        {
            var install=server==sourceServer&&installEvents is not null&&_versions?["voices"] is not null;
            if(embedded[server] is not JsonObject events||!install&&!available.Keys.Any(key=>key.Server==server))continue;
            var labels=events["_cv"]?["labels"] as JsonArray;
            for(var variant=1;variant<=(labels?.Count==2?2:1);variant++)
            {
                var actions=new JsonObject();
                var streams=new JsonArray();
                foreach(var (eventName,value) in events)
                {
                    if(eventName=="_cv"||value is not JsonObject cueData)continue;
                    var cue=(string?)(variant==2&&cueData.ContainsKey("cue2")?cueData["cue2"]:cueData["cue"]);
                    if(string.IsNullOrEmpty(cue))continue;
                    var file=await LinkCue(server,cue);
                    if(file is null&&install&&variant==1&&installEvents!.Contains(eventName))
                    {
                        var relative="audio/"+server+"/"+cue+".ogg";
                        SafePath(item.ResourceDirectory,relative);
                        var version=_versions?["voices"]?["servers"]?[server]??_versions?["voices"]?["version"];
                        var encodedCue=string.Join('/',cue.Split('/').Select(Uri.EscapeDataString));
                        var remote=new DownloadFile{Relative=relative,Url=$"https://azlassets.nagami.moe/{server}/voicelines/{encodedCue}.ogg?v={version}",Optional=true};
                        try
                        {
                            var receipt=await InstallSharedVoiceAsync(group,server,remote,new DownloadJob(),new JsonObject(),legacy,token);
                            file=(string?)receipt?["sharedFile"];
                        }
                        catch(HttpRequestException e)when(e.StatusCode==HttpStatusCode.NotFound){}
                    }
                    if(file is null)continue;
                    var texts=new JsonObject();
                    foreach(var (lang,lines) in embedded)
                        if(lines?[eventName]?["text"] is {} text)texts[lang]=text.DeepClone();
                    var line=new JsonObject{["file"]=file,["cue"]=cue,["event"]=eventName,["texts"]=texts,
                        ["delay"]=cueData["l2dDelay"]?.DeepClone()??JsonValue.Create(0),
                        ["onMotionEvent"]=cueData["l2dOnEvent"]?.DeepClone()??JsonValue.Create(false)};
                    var action=VoiceActionNames.GetValueOrDefault(eventName,eventName);
                    if(motionNames?.Contains(action)==true||item.Kind=="spine"&&
                       (action is "touch_head" or "touch_body" or "touch_special" or "login")&&item.AnimationIds.ContainsKey(action))
                        actions[action]=line.DeepClone();
                    streams.Add(line);
                }
                if(streams.Count>0)
                    variants[server+":"+variant]=new JsonObject{["label"]=labels?[variant-1]?.ToString()??server,
                        ["server"]=server,["variant"]=variant,["streams"]=streams,["actions"]=actions};
            }
        }
        if(variants.Count==0&&embedded.Count==0)return null;
        var selected=variants.ContainsKey(preferred)?preferred:variants.FirstOrDefault().Key;
        var result=new JsonObject{["skinId"]=skin,["mappingMode"]=item.Kind=="picture"?"dialogue":"animation",
            ["voiceVariant"]=selected,["variants"]=variants,["dialogue"]=embedded,
            ["streams"]=selected is null?new JsonArray():variants[selected]!["streams"]?.DeepClone(),
            ["actions"]=selected is null?new JsonObject():variants[selected]!["actions"]?.DeepClone()};
        Write(identity,result);
        return identity;
    }
}
