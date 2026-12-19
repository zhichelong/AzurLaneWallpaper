using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;

public sealed partial class WallpaperLibrary
{
    public void EnrichFromOnline(string id,OnlineResource resource)
    {
        var item=Snapshot().Items.First(i=>i.Id==id);
        if(!File.Exists(item.EntryFile))throw new FileNotFoundException("资源入口不存在");
        var path=Path.Combine(_root,"metadata","local-resources.json");
        var document=OnlineService.ReadObject(path)??new JsonObject{["schemaVersion"]=1,["resources"]=new JsonArray()};
        var records=document["resources"]?.AsArray()??throw new InvalidDataException("资料文件格式无效");
        var old=records.OfType<JsonObject>().FirstOrDefault(r=>string.Equals((string?)r["resourceDirectory"],item.ResourceDirectory,StringComparison.OrdinalIgnoreCase));
        var record=old?.DeepClone().AsObject()??(item.Metadata is{} metadata?JsonNode.Parse(metadata.GetRawText())!.AsObject():new());
        foreach(var property in JsonSerializer.SerializeToNode(new{identityStatus="confirmed",resourceName=resource.Asset,displayName=resource.Title,skinId=resource.SkinId,groupId=resource.GroupId,shipNames=resource.ShipNames,skinNames=resource.SkinNames,availableServers=resource.Servers,tags=resource.Tags,matchMethod="online_exact"},Json)!.AsObject())
            record[property.Key]=property.Value?.DeepClone();
        var entry=new FileInfo(item.EntryFile);
        record["resourceDirectory"]=item.ResourceDirectory;record["entryFile"]=item.EntryFile;
        record["entryBytes"]=entry.Length;record["entryModifiedMs"]=new DateTimeOffset(entry.LastWriteTimeUtc).ToUnixTimeMilliseconds();
        if(old is not null)records.Remove(old);
        records.Add(record);OnlineService.Write(path,document);
    }
}
public sealed partial class OnlineService
{
    public string? MetadataKey { get; private set; }
    public async Task RefreshItemMetadataAsync(string? id,string? key)
    {
        if(WikiBusy||MetadataKey is not null)throw new InvalidOperationException("已有资料补充任务正在进行");
        LibraryItem? local=null;OnlineResource resource;
        if(id is not null)
        {
            local=_library.Find(id)??throw new InvalidDataException("本地对象不存在");
            var candidates=Items.Where(i=>i.Kind==local.Kind&&i.Asset.Equals(local.Name,StringComparison.OrdinalIgnoreCase)).ToArray();
            if(candidates.Length!=1&&local.Metadata is{} known&&known.TryGetProperty("identityStatus",out var identity)&&identity.GetString()=="confirmed"&&known.TryGetProperty("skinId",out var knownSkin))
                candidates=Items.Where(i=>i.Kind==local.Kind&&i.SkinId==knownSkin.ToString()).ToArray();
            if(candidates.Length!=1)throw new InvalidDataException("资源名称无法唯一匹配，请刷新在线目录后再试");
            resource=candidates[0];
            if(local.Metadata is{} m&&m.TryGetProperty("identityStatus",out var status)&&status.GetString()=="confirmed"&&m.TryGetProperty("skinId",out var skin)&&skin.ToString()!=resource.SkinId)
                throw new InvalidDataException("已有皮肤ID与在线目录冲突，请先核对对象");
        }
        else resource=Find(key??throw new InvalidDataException("请选择对象"));
        MetadataKey=resource.Key;WikiSummary="正在补充 "+resource.Title;_changed();
        try
        {
            if(local is not null){_library.EnrichFromOnline(local.Id,resource);LibraryRevision++;}
            await RefreshWikiAsync(resource.SkinId);
            WikiSummary=resource.Title+" · "+WikiSummary;
        }
        finally{MetadataKey=null;_changed();}
    }
}
