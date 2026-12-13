using System.IO;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class OnlineService
{
    // Locally verified official scene components can supplement incomplete
    // provider exports. The original main skeleton hash must still match.
    private void ApplySceneSupplement(DownloadPlan plan,string asset)
    {
        var folder=Path.Combine(_root,"network","scene-supplements",plan.Server,asset);
        var manifest=ReadObject(Path.Combine(folder,"manifest.json"));
        if(manifest is null||(string?)manifest["asset"]!=asset||(string?)manifest["server"]!=plan.Server)return;
        var model=plan.Generated["source-model.json"].AsObject();
        if((string?)model["layers"]?[model["mainLayer"]?.GetValue<int>()??0]?["skel"]!=(string?)manifest["mainSkel"])return;
        foreach(var entry in manifest["files"]!.AsArray()){
            var relative=(string)entry!["relative"]!;var local=SafePath(folder,relative);
            if(!File.Exists(local))throw new InvalidDataException("本地场景补全缺少文件："+relative);
            plan.Files.RemoveAll(f=>f.Relative.Equals(relative,StringComparison.OrdinalIgnoreCase));
            plan.Files.Add(new(){Relative=relative,Url=$"https://azlassets.nagami.moe/{plan.Server}/spinepainting/{Uri.EscapeDataString(asset)}/{Uri.EscapeDataString(relative)}",LocalSource=local,Sha256=(string)entry["sha256"]!,Bytes=new FileInfo(local).Length});
        }
        var layers=manifest["layers"]!.AsArray().DeepClone();model["layers"]=layers;model["mainLayer"]=manifest["mainLayer"]!.DeepClone();model["files"]=new JsonArray(plan.Files.Select(f=>(JsonNode?)JsonValue.Create(f.Relative)).ToArray());
        var variant=plan.Generated["data.json"]["variants"]![0]!;variant["layers"]=layers.DeepClone();
        plan.SceneSupplementMain=(string)manifest["mainSkel"]!;plan.SceneSupplementHash=(string)manifest["mainSha256"]!;
        plan.Generated["scene-supplement.json"]=manifest.DeepClone();
    }
}
