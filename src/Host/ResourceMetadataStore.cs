using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

// Derived data lives outside source folders and outside the mutable catalog.
// Older app instances can keep saving their catalog without erasing enrichment.
public sealed class ResourceMetadataStore
{
    private readonly string _path;
    private long _stamp = -1;
    private Dictionary<string,JsonElement> _byDirectory = new(StringComparer.OrdinalIgnoreCase);
    private long _wikiStamp=-1;private Dictionary<string,JsonElement> _wiki=new();
    private readonly Dictionary<string,JsonElement> _selected=new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string,JsonElement> _joined=new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string,(long Time,long Length,JsonElement Data)> _downloaded=new(StringComparer.OrdinalIgnoreCase);
    private static readonly string[] ProductFields=["identityStatus","matchMethod","resourceName","displayName","skinId","groupId","shipNames","skinNames","availableServers","tags","logicalKey","variant","sourceClient","releaseDates","voice","issues","candidateSkinIds"];
    private Dictionary<string,JsonElement> _wikiCharacters = new();
    private void ReadWiki()
    {
        var path=Path.Combine(Path.GetDirectoryName(_path)!,"skin-wiki.json");
        var file=new FileInfo(path);
        var stamp=file.Exists?file.LastWriteTimeUtc.Ticks ^ file.Length:0;
        if(stamp==_wikiStamp)return;
        try
        {
            var document=file.Exists?JsonNode.Parse(File.ReadAllText(path)):null;
            _wiki=document?["skins"]?.Deserialize<Dictionary<string,JsonElement>>()??new();
            _wikiCharacters=document?["characters"]?.Deserialize<Dictionary<string,JsonElement>>()??new();
            _wikiStamp=stamp;_joined.Clear();
        }
        catch(Exception error) when(error is IOException or JsonException){}
    }
    private JsonElement WithWiki(string key,JsonElement metadata)
    {
        if(_joined.TryGetValue(key,out var saved))return saved;
        if(metadata.TryGetProperty("identityStatus",out var identity)&&identity.GetString()=="confirmed")
        {
            var combined=JsonNode.Parse(metadata.GetRawText())!.AsObject();
            if(metadata.TryGetProperty("skinId",out var skin)&&_wiki.TryGetValue(skin.ToString(),out var wiki))
                combined["wikiInfo"]=JsonNode.Parse(wiki.GetRawText());
            if(metadata.TryGetProperty("groupId",out var group)&&_wikiCharacters.TryGetValue(group.ToString(),out var character))
                combined["wikiCharacter"]=JsonNode.Parse(character.GetRawText());
            metadata=JsonSerializer.SerializeToElement(combined);
        }
        _joined[key]=metadata;return metadata;
    }
    public ResourceMetadataStore(string root) => _path=Path.Combine(root,"metadata","local-resources.json");
    private static string Normalize(string value)=>Path.TrimEndingDirectorySeparator(Path.GetFullPath(value));
    public void Attach(IEnumerable<LibraryItem> items)
    {
        var file=new FileInfo(_path);
        var stamp=file.Exists?file.LastWriteTimeUtc.Ticks:0;
        if(stamp!=_stamp)
        {
            var next=new Dictionary<string,JsonElement>(StringComparer.OrdinalIgnoreCase);
            if(file.Exists)
            {
                try
                {
                    using var document=JsonDocument.Parse(File.ReadAllText(_path));
                    if(document.RootElement.GetProperty("schemaVersion").GetInt32()!=1)return;
                    foreach(var record in document.RootElement.GetProperty("resources").EnumerateArray())
                    {
                        var directory=record.GetProperty("resourceDirectory").GetString();
                        if(!string.IsNullOrWhiteSpace(directory))next[Normalize(directory)]=record.Clone();
                    }
                }
                catch(Exception e) when(e is IOException or JsonException or InvalidOperationException or KeyNotFoundException or ArgumentException)
                { return; } // A partial or unreadable update must not break the resource library.
            }
            _byDirectory=next;_stamp=stamp;_selected.Clear();_joined.Clear();
        }
        ReadWiki();
        foreach(var item in items)
        {
            item.Metadata=null;
            if(!_byDirectory.TryGetValue(Normalize(item.ResourceDirectory),out var record))
            {
                var downloaded=Path.Combine(item.ResourceDirectory,"resource-metadata.json");
                if(!File.Exists(downloaded)&&item.SupplementDirectory is not null)downloaded=Path.Combine(item.SupplementDirectory,"resource-metadata.json");
                try{var info=new FileInfo(downloaded);if(info.Exists){if(!_downloaded.TryGetValue(downloaded,out var cached)||cached.Time!=info.LastWriteTimeUtc.Ticks||cached.Length!=info.Length){cached=(info.LastWriteTimeUtc.Ticks,info.Length,JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(downloaded)));_downloaded[downloaded]=cached;_joined.Remove(downloaded);}item.Metadata=WithWiki(downloaded,cached.Data);}}catch(Exception e)when(e is IOException or JsonException){}
                continue;
            }
            // A replaced model at the same path must not inherit stale identity.
            try
            {
                if(!Normalize(record.GetProperty("entryFile").GetString()!).Equals(Normalize(item.EntryFile),StringComparison.OrdinalIgnoreCase))continue;
                var entry=new FileInfo(item.EntryFile);
                if(!entry.Exists||entry.Length!=record.GetProperty("entryBytes").GetInt64())continue;
                var milliseconds=new DateTimeOffset(entry.LastWriteTimeUtc).ToUnixTimeMilliseconds();
                if(Math.Abs(milliseconds-record.GetProperty("entryModifiedMs").GetInt64())>2)continue;
                // Only product-relevant fields are sent to the UI; the complete
                // provenance, hashes and package audit remain in the sidecar.
                var key=Normalize(item.ResourceDirectory);
                if(!_selected.TryGetValue(key,out var metadata)){var selected=new Dictionary<string,JsonElement>();foreach(var name in ProductFields)if(record.TryGetProperty(name,out var value))selected[name]=value;metadata=JsonSerializer.SerializeToElement(selected);_selected[key]=metadata;}
                item.Metadata=WithWiki(key,metadata);
            }
            catch(Exception e) when(e is IOException or JsonException or InvalidOperationException or KeyNotFoundException or ArgumentException) { }
        }
        if(_downloaded.Count>8192)_downloaded.Clear();
    }
}
