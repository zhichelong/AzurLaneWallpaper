using System.IO;
using System.Text.Json.Nodes;
using System.Text.Json;

namespace AzurLaneWallpaper;

public sealed partial class OnlineService
{
    // Validate bytes before the managed directory is committed. A successful
    // HTTP response containing an HTML error page must never become a model.
    private async Task ValidateStageAsync(string stage,DownloadPlan plan,JsonObject receipts,CancellationToken token)
    {
        foreach(var file in plan.Files)
        {
            token.ThrowIfCancellationRequested();var path=SafePath(stage,file.Relative);
            if((string?)receipts[file.Relative]?["sharedFile"] is {} reference)
            {
                var shared=SharedDownloadAudio.Resolve(_root,reference);
                if(shared is null||!File.Exists(shared))throw new InvalidDataException("共享音频缺失："+file.Relative);
                continue;
            }
            if(file.Optional&&!File.Exists(path))continue;
            await using var stream=File.OpenRead(path);var header=new byte[32];var count=await stream.ReadAsync(header,token);
            if(count==0)throw new InvalidDataException("资源为空："+file.Relative);
            bool Prefix(params byte[] bytes)=>count>=bytes.Length&&header.AsSpan(0,bytes.Length).SequenceEqual(bytes);
            var extension=Path.GetExtension(file.Relative).ToLowerInvariant();
            if(extension==".png"&&!Prefix(137,80,78,71,13,10,26,10))throw new InvalidDataException("PNG文件头无效："+file.Relative);
            if(extension==".ogg"&&!Prefix(79,103,103,83))throw new InvalidDataException("音频文件头无效："+file.Relative);
            if(extension==".moc3"&&!Prefix(77,79,67,51))throw new InvalidDataException("MOC文件头无效："+file.Relative);
            if(extension==".json"){
                try{JsonNode.Parse(await File.ReadAllTextAsync(path,token));}catch(System.Text.Json.JsonException){throw new InvalidDataException("JSON资源损坏："+file.Relative);}
            }
            if(extension is ".skel" or ".atlas"){
                var beginning=System.Text.Encoding.UTF8.GetString(header,0,count).TrimStart();
                if(beginning.StartsWith('<'))throw new InvalidDataException("资源返回了错误网页："+file.Relative);
            }
        }
        if(plan.Mode=="supplement")return;
        var entry=plan.Key.StartsWith("live2d:")?"model3.json":"data.json";
        if(ReadObject(SafePath(stage,entry))is null)throw new InvalidDataException("资源入口无效");
        if(plan.Key.StartsWith("spine:")){
            var actualVersions=new HashSet<string>();
            foreach(var node in plan.Generated["source-model.json"]["images"]as JsonArray??[]){var image=node!.Deserialize<SpineSceneImage>(WallpaperLibrary.Json)??throw new InvalidDataException("外部场景图片为空");image.Validate();if(!File.Exists(SafePath(stage,image.File)))throw new InvalidDataException("缺少外部场景图片："+image.File);}

            foreach(var layer in plan.Generated["source-model.json"]["layers"]!.AsArray()){
                var skel=SafePath(stage,(string)layer!["skel"]!);var bytes=new byte[96];using(var input=File.OpenRead(skel)){var length=input.Read(bytes);var header=System.Text.Encoding.UTF8.GetString(bytes,0,length).TrimStart('\ufeff',' ','\r','\n','\t');var version=header.StartsWith('{')?(string?)ReadObject(skel)?["skeleton"]?["spine"]:System.Text.RegularExpressions.Regex.Match(header,@"(?:3\.[0-9]|4\.[0-9])\.[0-9]+").Value;if(version is null||!(version.StartsWith("3.8")||version.StartsWith("4.3")))throw new InvalidDataException("骨骼实际版本尚不支持："+version);actualVersions.Add(version);}
                var atlas=SafePath(stage,(string)layer!["atlas"]!);
                foreach(var line in File.ReadLines(atlas)){
                    var name=line.Trim();
                    if(name.Length==0||char.IsWhiteSpace(line[0])||!new[]{".png",".jpg",".jpeg",".webp"}.Contains(Path.GetExtension(name).ToLowerInvariant()))continue;
                    if(!File.Exists(SafePath(Path.GetDirectoryName(atlas)!,name)))throw new InvalidDataException("图集缺少贴图："+name);
                }
            }
            var model=plan.Generated["source-model.json"];model["declaredSpineVersions"]=model["spineVersions"]?.DeepClone();model["spineVersions"]=new JsonArray(actualVersions.Select(v=>(JsonNode?)JsonValue.Create(v)).ToArray());Write(SafePath(stage,"source-model.json"),model);
        }
    }
}
