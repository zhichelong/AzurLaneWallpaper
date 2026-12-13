using System.IO;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class OnlineService
{
    // The atlas owns page filenames. Source model lists can lag behind a
    // repacked atlas; never infer that foo_2.png equals foo2.png.
    internal static string[] AtlasPages(string text)=>text.Split('\n').Select(l=>l.TrimEnd('\r')).Where(l=>l.Length>0&&!char.IsWhiteSpace(l[0])&&new[]{".png",".jpg",".jpeg",".webp"}.Contains(Path.GetExtension(l).ToLowerInvariant())).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    private void AddAtlasDependencies(DownloadPlan plan,DownloadFile atlas,string text){
        var baseFolder=Path.GetDirectoryName(atlas.Relative)?.Replace('\\','/')??"";
        var pages=AtlasPages(text).Select(page=>baseFolder.Length>0?baseFolder+"/"+page:page).ToArray();
        foreach(var page in pages){
            SafePath(plan.Destination,page);
            if(plan.Files.Any(f=>f.Relative.Equals(page,StringComparison.OrdinalIgnoreCase)))continue;
            var source=new UriBuilder(new Uri(new Uri(atlas.Url),string.Join('/',Path.GetRelativePath(baseFolder.Length>0?baseFolder:".",page).Split('\\','/').Select(Uri.EscapeDataString)))){Query=new Uri(atlas.Url).Query.TrimStart('?')};
            plan.Files.Add(new(){Relative=page,Url=source.Uri.AbsoluteUri});
        }
        if(plan.Generated.GetValueOrDefault("source-model.json")is JsonObject model){
            foreach(var layer in model["layers"]?.AsArray()??[])if((string?)layer?["atlas"]==atlas.Relative)layer!["textures"]=new JsonArray(pages.Select(p=>(JsonNode?)JsonValue.Create(p)).ToArray());
            foreach(var layer in plan.Generated["data.json"]["variants"]![0]!["layers"]!.AsArray())if((string?)layer?["atlas"]==atlas.Relative)layer!["textures"]=new JsonArray(pages.Select(p=>(JsonNode?)JsonValue.Create(p)).ToArray());
            model["files"]=new JsonArray(plan.Files.Select(f=>(JsonNode?)JsonValue.Create(f.Relative)).ToArray());
        }
    }
    private async Task PrepareAtlasDependencies(DownloadPlan plan,bool refresh){
        var layers=plan.Generated["source-model.json"]["layers"]!.AsArray();
        var declared=layers.SelectMany(l=>l?["textures"]?.AsArray()??[]).Select(p=>p!.ToString()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach(var atlas in plan.Files.Where(f=>Path.GetExtension(f.Relative).Equals(".atlas",StringComparison.OrdinalIgnoreCase)).ToArray()){
            var cached=await FetchAtlasText(atlas.Url,refresh);AddAtlasDependencies(plan,atlas,cached);
        }
        var used=layers.SelectMany(l=>l?["textures"]?.AsArray()??[]).Select(p=>p!.ToString()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach(var image in plan.Generated["source-model.json"]["images"]?.AsArray()??[])if((string?)image?["file"]is{} name)used.Add(name);
        plan.Files.RemoveAll(f=>declared.Contains(f.Relative)&&!used.Contains(f.Relative));
        plan.Generated["source-model.json"]["files"]=new JsonArray(plan.Files.Select(f=>(JsonNode?)JsonValue.Create(f.Relative)).ToArray());
    }
    private async Task<string> FetchAtlasText(string url,bool refresh){
        var path=Path.Combine(_root,"network","metadata",Hash(url)+".atlas.json");
        if(!refresh&&ReadObject(path)?["text"]is{} text)return text.ToString();
        using var response=await _http.GetAsync(Allowed(url));response.EnsureSuccessStatusCode();var bytes=await response.Content.ReadAsByteArrayAsync();if(bytes.Length>8_000_000)throw new InvalidDataException("图集描述过大");
        var value=System.Text.Encoding.UTF8.GetString(bytes).TrimStart('\ufeff');if(value.TrimStart().StartsWith('<')||AtlasPages(value).Length==0)throw new InvalidDataException("图集描述无效");Write(path,new{text=value});return value;
    }
}
