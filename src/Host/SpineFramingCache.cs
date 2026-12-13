using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private readonly HashSet<string> _framingKeys=new();
    public object? FramingCache(LibraryItem item){
        if(item.Kind!="spine")return null;
        var jsonSkeletons=item.Variants.SelectMany(v=>v.Layers.Select(l=>l.Skel).Append(v.Skel)).Where(p=>p.EndsWith(".json",StringComparison.OrdinalIgnoreCase)).Select(p=>Path.GetFullPath(Path.Combine(item.ResourceDirectory,p))).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var files=Directory.EnumerateFiles(item.ResourceDirectory,"*",new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=true,AttributesToSkip=FileAttributes.ReparsePoint}).Where(p=>new[]{".skel",".atlas",".png",".webp",".jpg",".jpeg"}.Contains(Path.GetExtension(p).ToLowerInvariant())||jsonSkeletons.Contains(Path.GetFullPath(p))).OrderBy(p=>p,StringComparer.OrdinalIgnoreCase).ToArray();
        var text="scene-images-v9-formats-20261213|"+item.ResourceDirectory+"|"+item.ResourceRevision+"|"+Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(item.EntryFile)));
        foreach(var file in files){var info=new FileInfo(file);text+="|"+Path.GetRelativePath(item.ResourceDirectory,file)+":"+info.Length+":"+info.LastWriteTimeUtc.Ticks;}
        var key=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();_framingKeys.Add(key);
        var saved=OnlineService.ReadObject(Path.Combine(Paths.CacheDirectory,"spine-framing",key+".json"));return new{key,entries=saved?["entries"]as JsonObject??new JsonObject()};
    }
    public void SaveFramingCache(JsonElement message){
        var key=message.GetProperty("key").GetString()!;if(!_framingKeys.Contains(key))return;
        var name=message.GetProperty("name").GetString()!;if(name.Length>200)return;var report=message.GetProperty("report");
        foreach(var field in new[]{"raw","transparent","content","visible"}){var box=report.GetProperty(field);foreach(var n in new[]{"x","y","width","height"})if(!box.TryGetProperty(n,out var v)||!v.TryGetDouble(out var value)||!double.IsFinite(value)||Math.Abs(value)>1e8)return;if(box.GetProperty("width").GetDouble()<=0||box.GetProperty("height").GetDouble()<=0)return;}
        var path=Path.Combine(Paths.CacheDirectory,"spine-framing",key+".json");var root=OnlineService.ReadObject(path)??new JsonObject();var entries=root["entries"]as JsonObject??new JsonObject();if(entries.Count>=200&&!entries.ContainsKey(name))return;entries[name]=JsonNode.Parse(report.GetRawText());root["entries"]=entries.Parent is null?entries:entries.DeepClone();root["updatedAt"]=DateTimeOffset.UtcNow;OnlineService.Write(path,root);
    }
}
