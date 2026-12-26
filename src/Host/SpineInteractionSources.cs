using System.IO;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed partial class OnlineService
{
    private static bool MatchesSpineMainLayer(JsonObject? model,string asset,string skeleton)
    {
        if(model?["asset"] is not JsonValue assetValue||!assetValue.TryGetValue<string>(out var declaredAsset)||
            !string.Equals(declaredAsset,asset,StringComparison.OrdinalIgnoreCase)||model["layers"] is not JsonArray layers)
            return false;
        var main=0;
        if(model["mainLayer"] is {} index&&(index is not JsonValue number||!number.TryGetValue<int>(out main)))
            return false;
        return main>=0&&main<layers.Count&&layers[main] is JsonObject layer&&
            layer["skel"] is JsonValue skel&&skel.TryGetValue<string>(out var declaredSkeleton)&&
            string.Equals(Path.GetFileNameWithoutExtension(declaredSkeleton),Path.GetFileNameWithoutExtension(skeleton),StringComparison.OrdinalIgnoreCase);
    }

    private (OnlineResource Resource,string Server)? SpineIdentity(LibraryItem item)
    {
        var metadata=item.Metadata is {} value?JsonNode.Parse(value.GetRawText()):null;
        if((string?)metadata?["identityStatus"]!="confirmed")
            metadata=ReadObject(Path.Combine(item.ResourceDirectory,"resource-metadata.json"))??
                (item.SupplementDirectory is {} supplement?ReadObject(Path.Combine(supplement,"resource-metadata.json")):null);
        if(item.Kind!="spine"||(string?)metadata?["identityStatus"]!="confirmed")return null;
        var skin=metadata?["skinId"]?.ToString();
        var match=Items.FirstOrDefault(row=>row.Kind=="spine"&&row.SkinId==skin&&
            row.Asset.Equals(item.Name,StringComparison.OrdinalIgnoreCase));
        if(match is null||string.IsNullOrEmpty(match.GroupId)||match.Servers.Length==0)return null;
        var preferred=(string?)metadata?["sourceClient"]?["client"];
        var server=preferred is not null&&match.Servers.Contains(preferred)?preferred:
            new[]{"JP","EN","CN"}.FirstOrDefault(match.Servers.Contains);
        return server is not null?(match,server):null;
    }

    internal async Task<object?> ReadSpineInteractionSourceAsync(LibraryItem item,string? variantId,CancellationToken token)
    {
        if(SpineIdentity(item) is not {} identity||_versions?["spine"] is null)return null;
        var (resource,preferred)=identity;
        var variant=item.Variants.Find(v=>v.Id==variantId);
        if(variant is null)return null;
        foreach(var server in new[]{preferred,"JP","EN","CN"}.Where(resource.Servers.Contains).Distinct())
        {
            var modelRequest=FetchJson(DataUrl("spine",server,$"models/{Uri.EscapeDataString(resource.Asset)}.json"),token);
            var skinRequest=FetchJson(DataUrl("spine",server,$"skins/{resource.SkinId}.json"),token);
            try
            {
                await Task.WhenAll(modelRequest,skinRequest);
                var model=await modelRequest;var skin=await skinRequest;
                if(model["hitAreas"] is not JsonArray {Count:>0} areas||skin["id"]?.ToString()!=resource.SkinId||
                   !MatchesSpineMainLayer(model,resource.Asset,variant.Skel))continue;
                return new { server,hitAreas=areas,descriptor=skin };
            }
            catch(HttpRequestException error)when(error.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden){}
        }
        return null;
    }

    internal async Task<JsonObject?> ResolveSpineVoiceAsync(LibraryItem item,string eventName,string? packId,CancellationToken token)
    {
        if(SpineIdentity(item) is not {} identity||_versions?["voices"] is null||
           eventName.Length is <1 or >100||!eventName.All(ch=>char.IsAsciiLetterOrDigit(ch)||ch=='_'))return null;
        var (resource,sourceServer)=identity;
        var pack=packId?.Split(':');
        var server=pack is {Length:2}&&VoiceLanguages.Contains(pack[0])?pack[0]:sourceServer;
        var variant=pack is {Length:2}&&pack[1]=="2"?2:1;
        var directory=item.SupplementDirectory;
        var documents=new[]{directory is not null?ReadObject(Path.Combine(directory,"dialogue.json")):null,
            ReadObject(Path.Combine(item.ResourceDirectory,"dialogue.json"))};
        async Task<JsonObject?> Dialogue(string language,bool fetch)
        {
            var local=documents.Select(doc=>doc?[language] as JsonObject).FirstOrDefault(doc=>doc is not null);
            if(local is not null&&local.ContainsKey(eventName))return local;
            var url=DataUrl("voices",language,resource.SkinId+".json");
            return fetch?await FetchJson(url,token):ReadObject(Path.Combine(_root,"network","metadata",Hash(url)+".json"));
        }
        var voice=await Dialogue(server,true);
        if(voice?[eventName] is not JsonObject line)return null;
        var cue=(string?)(variant==2&&line.ContainsKey("cue2")?line["cue2"]:line["cue"]);
        if(string.IsNullOrWhiteSpace(cue))return null;
        var relative="audio/"+server+"/"+cue+".ogg";
        SafePath(item.ResourceDirectory,relative);
        var version=_versions?["voices"]?["servers"]?[server]??_versions?["voices"]?["version"];
        var encoded=string.Join('/',cue.Split('/').Select(Uri.EscapeDataString));
        var file=new DownloadFile{Relative=relative,Url=$"https://azlassets.nagami.moe/{server}/voicelines/{encoded}.ogg?v={version}",Optional=true};
        var legacy=new Lazy<Dictionary<string,(string Directory,string Relative,JsonNode Receipt)>>(
            ()=>IndexLegacyVoiceFiles(resource.GroupId!,item.ResourceDirectory));
        JsonObject? receipt;
        try{receipt=await InstallSharedVoiceAsync(resource.GroupId!,server,file,new DownloadJob(),new JsonObject(),legacy,token);}
        catch(HttpRequestException error)when(error.StatusCode==HttpStatusCode.NotFound){return null;}
        if((string?)receipt?["sharedFile"] is not {} reference)return null;
        var texts=new JsonObject();
        foreach(var language in VoiceLanguages)
            if((await Dialogue(language,false))?[eventName]?["text"] is {} text)texts[language]=text.DeepClone();
        return new JsonObject{["file"]=reference,["cue"]=cue,["event"]=eventName,["texts"]=texts,
            ["server"]=server,["variant"]=variant};
    }
}

public sealed partial class AppRuntime
{
    private async Task ReplySpineInteractionAsync(string type,JsonElement input)
    {
        if(CurrentItem is not {Kind:"spine"} item||
           !input.TryGetProperty("itemId",out var id)||id.GetString()!=item.Id||
           !input.TryGetProperty("request",out var key)||!Guid.TryParse(key.GetString(),out _))return;
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(25));
        object? result=null;
        string? error=null;
        try
        {
            await Task.Run(async ()=>{
                var resource=Library.Find(item.Id)??item;
                result=type=="spine.interaction.source"
                    ?await Online.ReadSpineInteractionSourceAsync(resource,input.GetProperty("variant").GetString(),timeout.Token)
                    :await Online.ResolveSpineVoiceAsync(resource,input.GetProperty("event").GetString()??"",
                        input.TryGetProperty("pack",out var pack)?pack.GetString():null,timeout.Token);
            },timeout.Token);
        }
        catch(Exception exception)when(exception is OperationCanceledException or IOException or HttpRequestException or JsonException or InvalidOperationException or KeyNotFoundException)
        {
            error=exception is OperationCanceledException?"请求超时":exception.Message;
            LogHostError(type,exception);
        }
        if(CurrentItem?.Id!=item.Id)return;
        SendLive2D(new{type="runtime.command",command=type+".result",value=new{request=key.GetString(),result,error}});
    }
}
