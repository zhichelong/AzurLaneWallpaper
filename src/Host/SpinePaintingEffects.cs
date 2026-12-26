using System.IO;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed record SpineEffectVideo(int Order, string? Intro, string Clip, bool Loop,
    string? FollowBone, string? FollowLayer, bool FollowRotate, double FollowX, double FollowY, double FollowRotation);
internal sealed record SpineEffectLayer(double X, double Y, double Width, double Height,
    double Scale, SpineEffectVideo[] Groups);
internal sealed record SpineEffectSource(SpineEffectLayer[] Layers,string[] HiddenActions);

public sealed partial class OnlineService
{
    private const string EffectIndex = "https://data.nagami.moe/storyeffect/painting";
    private const string EffectMedia = "https://azlassets.nagami.moe/storyeffect/painting";
    private readonly SemaphoreSlim _effectLoadGate = new(1);

    internal async Task<SpineEffectSource?> ReadSpineEffectsAsync(LibraryItem item,string? variantId,CancellationToken token)
    {
        if(SpineIdentity(item) is not {} identity)return null;
        var (resource,server)=identity;
        var selected=item.Variants.Find(v=>v.Id==variantId);
        if(selected is null)return null;
        if(!Path.GetFileNameWithoutExtension(selected.Skel).Equals(resource.Asset,StringComparison.OrdinalIgnoreCase))
        {
            // Layered paintings can declare a different, authoritative skeleton.
            var model=ReadObject(Path.Combine(item.ResourceDirectory,"source-model.json"));
            if(model is null&&_versions?["spine"] is not null)
            {
                try{model=await FetchJson(DataUrl("spine",server,$"models/{Uri.EscapeDataString(resource.Asset)}.json"),token);}
                catch(HttpRequestException error)when(error.StatusCode==HttpStatusCode.NotFound){return null;}
            }
            if(!MatchesSpineMainLayer(model,resource.Asset,selected.Skel))return null;
        }
        await _effectLoadGate.WaitAsync(token);
        try
        {
            var currentUrl=EffectIndex+"/current.json";
            var receipt=Path.Combine(_root,"network","metadata",Hash(currentUrl)+".json");
            var refresh=File.GetLastWriteTimeUtc(receipt)<DateTime.UtcNow.AddHours(-6);
            var current=await FetchJson(currentUrl,token,refresh:refresh);
            if(current["datasets"]?["paintingeffect"]?["version"] is not JsonValue versionValue||!versionValue.TryGetValue<long>(out var version)||version<=0)
                return null;
            var suffix="?v="+version.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var index=await FetchJson(EffectIndex+"/index.json"+suffix,token);
            var skin=ReadObject(Path.Combine(item.ResourceDirectory,"source-skin.json"));
            if(skin is null&&_versions?["spine"] is not null)
                skin=await FetchJson(DataUrl("spine",server,$"skins/{resource.SkinId}.json"),token);
            if(skin?["id"]?.ToString()!=resource.SkinId)skin=null;
            var archived=(string?)skin?["effects"];
            var layers=new List<SpineEffectLayer>();
            if(await ReadEffectLayer(resource.Asset,1,0,0) is {} main)layers.Add(main);
            if(!string.IsNullOrWhiteSpace(archived))
            {
                var special=Path.GetFileNameWithoutExtension(archived.Replace('\\','/'));
                if(!string.Equals(special,resource.Asset,StringComparison.OrdinalIgnoreCase)&&
                    skin?["framing"]?["inGame"] is JsonArray framing&&framing.Count>=4)
                {
                    var scale=framing[3]?.GetValue<double>()??1;
                    if(double.IsFinite(scale)&&scale>0&&await ReadEffectLayer(special,1/scale,
                        -(framing[0]?.GetValue<double>()??0)/scale,-(framing[1]?.GetValue<double>()??0)/scale) is {} addition)
                        layers.Add(addition);
                }
            }
            if(layers.Count==0)return null;
            var muted=(skin?["effectActions"] as JsonArray??[]).Select(row=>row?.ToString()).OfType<string>().ToArray();
            return new(layers.ToArray(),muted);

            async Task<SpineEffectLayer?> ReadEffectLayer(string asset,double scale,double offsetX,double offsetY)
            {
                if(!System.Text.RegularExpressions.Regex.IsMatch(asset,@"\A[A-Za-z0-9_-]{1,100}\z"))return null;
                var prefix=(string?)index["skins"]?[asset]?[server];
                if(prefix is not ("" or "JP/" or "EN/" or "CN/"))return null;
                var source=EffectMedia+"/"+prefix+Uri.EscapeDataString(asset)+"/";
                var metadata=await FetchJson(source+"meta.json"+suffix,token);
                if(metadata["groups"] is not JsonArray groups||groups.Count is <1 or >32)return null;
                var width=metadata["frameWidth"]?.GetValue<double>()??0;
                var height=metadata["frameHeight"]?.GetValue<double>()??0;
                var x=metadata["frameOffsetX"]?.GetValue<double>()??0;
                var y=metadata["frameOffsetY"]?.GetValue<double>()??0;
                if(!new[]{width,height,x,y,scale,offsetX,offsetY}.All(n=>double.IsFinite(n)&&Math.Abs(n)<1e7)||width<=0||height<=0)
                    return null;
                var directory="cache/spine-effects/"+Hash(source+suffix)[..24]+"/";
                var looping=(string?)metadata["kind"]=="loop";
                var videos=new List<SpineEffectVideo>();
                foreach(var g in groups.OfType<JsonObject>())
                {
                    var intro=looping?(string?)g["intro"]:null;
                    var clip=looping?(string?)g["loop"]:(string?)g["clip"]??(string?)g["loop"];
                    if(string.IsNullOrWhiteSpace(clip))continue;
                    var body=await CacheEffectClip(source,clip,suffix,directory,token);
                    if(body is null)continue;
                    var startup=string.IsNullOrWhiteSpace(intro)?null:await CacheEffectClip(source,intro,suffix,directory,token);
                    videos.Add(new(g["order"]?.GetValue<int>()??0,startup,body,looping,(string?)g["followBone"],(string?)g["followLayer"],
                        (bool?)g["followRotate"]==true,(double?)g["followX"]??0,(double?)g["followY"]??0,(double?)g["followRotation"]??0));
                }
                return videos.Count>0?new(x-width/2+offsetX/scale,y-height/2+offsetY/scale,width,height,scale,videos.ToArray()):null;
            }
        }
        finally{_effectLoadGate.Release();}
    }

    private async Task<string?> CacheEffectClip(string source,string file,string suffix,string directory,CancellationToken token)
    {
        if(!System.Text.RegularExpressions.Regex.IsMatch(file,@"\A[A-Za-z0-9._-]{1,160}\.mp4\z"))return null;
        var relative=directory+file;
        var target=SafePath(_root,relative);
        static bool Valid(string path)
        {
            if(!File.Exists(path))return false;
            using var stream=File.OpenRead(path);
            Span<byte> header=stackalloc byte[12];
            return stream.Read(header)==header.Length&&header[4..8].SequenceEqual("ftyp"u8);
        }
        if(Valid(target))return "https://index.local/"+relative;
        const int limit=64*1024*1024;
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        var partial=target+"."+Guid.NewGuid().ToString("N")+".tmp";
        try
        {
            using var response=await _http.GetAsync(Allowed(source+Uri.EscapeDataString(file)+suffix),HttpCompletionOption.ResponseHeadersRead,token);
            if(response.StatusCode==HttpStatusCode.NotFound)return null;
            response.EnsureSuccessStatusCode();
            if(response.StatusCode!=HttpStatusCode.OK||response.Content.Headers.ContentLength is >limit)return null;
            await using var input=await response.Content.ReadAsStreamAsync(token);
            await using(var output=File.Create(partial))
            {
                var buffer=new byte[64*1024];
                int size;long total=0;
                while((size=await input.ReadAsync(buffer,token))!=0)
                {
                    total+=size;if(total>limit)return null;
                    await output.WriteAsync(buffer.AsMemory(0,size),token);
                }
                if(response.Content.Headers.ContentLength is {} length&&total!=length)return null;
            }
            if(!Valid(partial))return null;
            File.Move(partial,target,true);
            return "https://index.local/"+relative;
        }
        finally{File.Delete(partial);}
    }
}

public sealed partial class AppRuntime
{
    private async Task ReplySpineEffectsAsync(JsonElement input)
    {
        if(CurrentItem is not {Kind:"spine"} item||
            !input.TryGetProperty("itemId",out var id)||id.GetString()!=item.Id||
            !input.TryGetProperty("request",out var request)||!Guid.TryParse(request.GetString(),out _))return;
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(35));
        SpineEffectSource? result=null;
        try
        {
            result=await Task.Run(async()=>await Online.ReadSpineEffectsAsync(Library.Find(item.Id)??item,
                input.GetProperty("variant").GetString(),timeout.Token),timeout.Token);
        }
        catch(Exception error)when(error is IOException or HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            LogHostError("spine.effects",error);
            if(CurrentItem?.Id==item.Id)SendLive2D(new{type="runtime.command",command="spine.effects.result",value=new{request=request.GetString(),error=true}});
            return;
        }
        if(CurrentItem?.Id==item.Id)SendLive2D(new{type="runtime.command",command="spine.effects.result",value=new{request=request.GetString(),result}});
    }
}
