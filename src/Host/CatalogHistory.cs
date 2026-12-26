using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed class CatalogRefreshRecord
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow;
    public string? BeforeFetchedAt { get; set; }
    public string Status { get; set; } = "completed";
    public string? Error { get; set; }
    public bool Recovered { get; set; }
    public bool Baseline { get; set; }
    public int Total { get; set; }
    public List<OnlineResource> Added { get; set; } = [];
    public List<OnlineResource> Changed { get; set; } = [];
    public List<OnlineResource> Removed { get; set; } = [];
}

public sealed partial class OnlineService
{
    public List<CatalogRefreshRecord> CatalogHistory { get; private set; } = [];
    public MetadataNotice? CatalogueNotice { get; private set; }
    public string? CatalogSummary => CatalogueNotice?.ToString();

    private static List<OnlineResource> ParseCatalog(JsonObject painting, JsonObject spine, JsonObject ships)
    {
        var next=new Dictionary<string,OnlineResource>();
        foreach(var r in painting["entries"]!.AsArray())
        {
            var item=new OnlineResource{Kind="picture",Asset=(string)r!["painting"]!,SkinId=(string)r["skinId"]!,GroupId=(string?)r["groupId"],ShipNames=Names(r["shipName"]),SkinNames=Names(r["skinName"]),Servers=Strings(r["servers"]),Tags=Strings(r["tags"])};
            item.Key=$"picture:{item.Asset}";next[item.Key]=item;
            if(r["links"]?["live2d"]is {} l2d)
            {
                var live=new OnlineResource{Key="live2d:"+(string)l2d!,Kind="live2d",Asset=(string)l2d!,SkinId=item.SkinId,GroupId=item.GroupId,ShipNames=item.ShipNames,SkinNames=item.SkinNames,Servers=item.Servers,Tags=item.Tags};next[live.Key]=live;
            }
        }
        foreach(var r in spine["skins"]!.AsArray())
        {
            if(r?["available"]?.GetValue<bool>()!=true||r["live2dBacked"]?.GetValue<bool>()==true)continue;
            var item=new OnlineResource{Kind="spine",Asset=(string)r["asset"]!,SkinId=(string)r["id"]!,ShipNames=Names(r["shipName"]),SkinNames=Names(r["skinName"]),Servers=Strings(r["servers"]),Tags=Strings(r["tags"]),Fidelity=(string?)r["fidelity"]?["status"]};
            item.GroupId=next.Values.FirstOrDefault(x=>x.SkinId==item.SkinId)?.GroupId;item.Key="spine:"+item.Asset;next[item.Key]=item;
        }
        var shipNames=ships["ships"]!.AsArray().Where(s=>s?["groupId"]is not null).ToDictionary(s=>s!["groupId"]!.ToString(),s=>Names(s!["names"]));
        foreach(var resource in next.Values)if(resource.GroupId is not null&&shipNames.TryGetValue(resource.GroupId,out var names)){
            foreach(var(lang,name)in names)if(!resource.ShipNames.TryGetValue(lang,out var existing)||existing.Contains("{namecode:"))resource.ShipNames[lang]=name;
        }
        return next.Values.OrderBy(x=>x.Title).ToList();
    }

    private static string CatalogSignature(OnlineResource item) => JsonSerializer.Serialize(new
    {
        item.Kind,item.Asset,item.SkinId,item.GroupId,
        shipNames=item.ShipNames.OrderBy(p=>p.Key),skinNames=item.SkinNames.OrderBy(p=>p.Key),
        servers=item.Servers.Order(),tags=item.Tags.Order(),item.Fidelity
    });

    public static CatalogRefreshRecord CompareCatalogs(IReadOnlyList<OnlineResource> before,
        IReadOnlyList<OnlineResource> after, string? beforeFetchedAt, bool baseline=false)
    {
        var old=before.ToDictionary(i=>i.Key);
        var next=after.ToDictionary(i=>i.Key);
        return new CatalogRefreshRecord
        {
            BeforeFetchedAt=beforeFetchedAt,Total=after.Count,Baseline=baseline,
            Added=baseline?[]:after.Where(i=>!old.ContainsKey(i.Key)).ToList(),
            Changed=after.Where(i=>old.TryGetValue(i.Key,out var previous)&&CatalogSignature(i)!=CatalogSignature(previous)).ToList(),
            Removed=before.Where(i=>!next.ContainsKey(i.Key)).ToList()
        };
    }

    private void SaveCatalog(List<OnlineResource> items,JsonObject? versions,string? fetchedAt,
        Dictionary<string,string>? firstSeen=null,List<CatalogRefreshRecord>? history=null)
    {
        Write(Path.Combine(_root,"network","catalog.json"),new{items,versions,fetchedAt,firstSeen=firstSeen??_catalogFirstSeen,history=history??CatalogHistory});
    }

    public int ClearCatalogHistoryWithoutAdditions()
    {
        if(CatalogBusy)throw new InvalidOperationException("请等待在线目录刷新完成");
        var remaining=CatalogHistory.Where(record=>record.Baseline||record.Status!="completed"||record.Added.Count>0).ToList();
        int removed=CatalogHistory.Count-remaining.Count;
        if(removed==0)return 0;
        SaveCatalog(Items,_versions,CatalogFetchedAt,history:remaining);
        CatalogHistory=remaining;
        return removed;
    }

    private Dictionary<string,string> _catalogFirstSeen = new(StringComparer.Ordinal);

    private void RestoreCatalogFirstSeen(JsonObject? snapshot)
    {
        _catalogFirstSeen = snapshot?["firstSeen"]?.Deserialize<Dictionary<string,string>>(Json) ?? new(StringComparer.Ordinal);
        foreach (var item in Items)
            if (item.CatalogFirstSeenAt is {} at && DateTimeOffset.TryParse(at, out _))
                _catalogFirstSeen.TryAdd(item.Key, at);
        foreach (var record in CatalogHistory.Where(r => r.Status == "completed").OrderBy(r => r.At))
            foreach (var item in record.Added)
                _catalogFirstSeen.TryAdd(item.Key, record.At.ToString("O"));
        foreach (var item in Items) item.CatalogFirstSeenAt = _catalogFirstSeen.GetValueOrDefault(item.Key);
    }

    public void DecorateCatalogInfo(IEnumerable<LibraryItem> locals)
    {
        var resources = Items.ToArray();
        var keys = resources.ToDictionary(r => r.Key, StringComparer.OrdinalIgnoreCase);
        var identities = resources.GroupBy(r => r.Kind + ":" + r.SkinId).ToDictionary(g => g.Key, g => g.ToArray());
        foreach (var item in locals)
        {
            var resourceName = item.Name;
            if (item.Metadata is {} metadata && metadata.TryGetProperty("resourceName", out var knownName))
                resourceName = knownName.GetString() ?? resourceName;
            if (!keys.TryGetValue(item.Kind + ":" + resourceName, out var resource) && item.Metadata is {} m &&
                m.TryGetProperty("identityStatus", out var status) && status.GetString() == "confirmed" &&
                m.TryGetProperty("skinId", out var skin) && identities.TryGetValue(item.Kind + ":" + skin.ToString(), out var candidates) && candidates.Length == 1)
                resource = candidates[0];
            item.CatalogFirstSeenAt = resource?.CatalogFirstSeenAt;
            if (item.Metadata is not {} confirmed || resource is null ||
                !confirmed.TryGetProperty("identityStatus", out var identityStatus) || !identityStatus.ValueEquals("confirmed") ||
                !confirmed.TryGetProperty("skinId", out var localSkin) || localSkin.ToString() != resource.SkinId)
                continue;
            var updated = JsonNode.Parse(confirmed.GetRawText())!.AsObject();
            if (FillMissingNames(updated,"shipNames",resource.ShipNames) |
                FillMissingNames(updated,"skinNames",resource.SkinNames))
                item.Metadata = JsonSerializer.SerializeToElement(updated,Json);
        }
    }

    private static bool FillMissingNames(JsonObject metadata,string field,Dictionary<string,string> available)
    {
        var stored=metadata[field] as JsonObject;
        var changed=false;
        foreach(var (language,name) in available)
        {
            if(string.IsNullOrWhiteSpace(name)||name.Contains("{namecode:",StringComparison.Ordinal)||
                stored?[language] is JsonValue value&&value.TryGetValue<string>(out var existing)&&
                !string.IsNullOrWhiteSpace(existing)&&!existing.Contains("{namecode:",StringComparison.Ordinal))continue;
            stored??=new();
            stored[language]=name;
            changed=true;
        }
        if(changed&&metadata[field] is not JsonObject)metadata[field]=stored;
        return changed;
    }

    private void LoadCatalogHistory(JsonObject? snapshot)
    {
        CatalogHistory=snapshot?["history"]?.Deserialize<List<CatalogRefreshRecord>>(Json)??[];
        if(snapshot?["history"] is JsonArray||Items.Count==0||!DateTimeOffset.TryParse(CatalogFetchedAt,out var latest))return;
        // Older releases retained versioned index responses. Recover one real
        // comparison when all three preceding datasets are still available.
        var directory=Path.Combine(_root,"network","metadata");
        if(!Directory.Exists(directory))return;
        var previous=new Dictionary<string,(DateTimeOffset At,JsonObject Data)>();
        foreach(var source in Directory.EnumerateFiles(directory,"*.source.json"))
        {
            var info=ReadObject(source);
            if(!Uri.TryCreate((string?)info?["url"],UriKind.Absolute,out var url)||url.Host!="data.nagami.moe"||
                !url.AbsolutePath.EndsWith("/index.json")||!DateTimeOffset.TryParse((string?)info?["fetchedAt"],out var at)||at>=latest.AddSeconds(-5))continue;
            var dataset=url.AbsolutePath.Split('/')[1];
            if(dataset is not("paintingface" or "spine" or "ships")||previous.TryGetValue(dataset,out var old)&&old.At>=at)continue;
            // The current response can have been fetched during an earlier
            // no-change refresh. Only an earlier dataset version is a baseline.
            var current=_versions?[dataset];
            var version=(current?["rootVersion"]??current?["version"])?.ToString();
            if(version is not null&&url.Query=="?v="+version)continue;
            if(ReadObject(source[..^".source.json".Length])is{} data)previous[dataset]=(at,data);
        }
        if(previous.Count!=3)return;
        try
        {
            var before=ParseCatalog(previous["paintingface"].Data,previous["spine"].Data,previous["ships"].Data);
            var record=CompareCatalogs(before,Items,previous.Values.Max(p=>p.At).ToString("O"));
            record.At=latest;record.Recovered=true;CatalogHistory.Add(record);
            SaveCatalog(Items,_versions,CatalogFetchedAt);
        }
        catch(Exception error) when(error is IOException or JsonException or InvalidOperationException or ArgumentException)
        {
            CatalogHistory.Clear();
        }
    }
}
