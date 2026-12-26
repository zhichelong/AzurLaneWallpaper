using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

public sealed class WikiSkinRecord
{
    public string SkinId {get;set;}="";public string ShipName {get;set;}="";public string SkinName {get;set;}="";
    public string Date {get;set;}="";public string Status {get;set;}="reported_by_wiki";public string ServerScope {get;set;}="unspecified";
    public string SourceUrl {get;set;}="";public string SourceRevision {get;set;}="";public string RetrievedAt {get;set;}="";
}
public sealed record MetadataNotice(string Template, IReadOnlyDictionary<string, object>? Values = null)
{
    public override string ToString()
    {
        var text = Template;
        if (Values is not null)
            foreach (var (key, value) in Values) text = text.Replace("{" + key + "}", value.ToString());
        return text;
    }
}
public sealed partial class OnlineService
{
    public bool WikiBusy {get;private set;}
    public IReadOnlyList<MetadataNotice> WikiNotices {get;private set;}=[];
    public string? WikiResourceKey {get;private set;}
    public string? WikiSummary => WikiNotices.Count==0?null:string.Join("；",WikiNotices);
    private void AttachWiki()
    {
        var saved = ReadObject(Path.Combine(_root,"metadata","skin-wiki.json"));
        var skins = saved?["skins"]?.Deserialize<Dictionary<string,WikiSkinRecord>>(Json) ?? new();
        var characters = saved?["characters"]?.Deserialize<Dictionary<string,WikiCharacterRecord>>(Json) ?? new();
        foreach (var item in Items)
        {
            item.WikiInfo = skins.GetValueOrDefault(item.SkinId);
            item.WikiCharacter = item.GroupId is null ? null : characters.GetValueOrDefault(item.GroupId);
        }
    }
    private static string WikiName(string? value)=>Regex.Replace((value??"").Normalize(System.Text.NormalizationForm.FormKC),@"\s+","");
    public async Task RefreshWikiAsync(string? skinId=null)
    {
        if(WikiBusy)throw new InvalidOperationException("已有资料补充任务正在进行");
        if(Items.Count==0)throw new InvalidOperationException("请先获取在线目录，以核对皮肤身份");
        WikiBusy=true;WikiResourceKey=MetadataKey;WikiNotices=[new("正在读取Wiki资料…")];_changed();
        try
        {
            var path=Path.Combine(_root,"metadata","skin-wiki.json");
            var saved=ReadObject(path)??new JsonObject();
            var skins=saved["skins"]?.Deserialize<Dictionary<string,WikiSkinRecord>>(Json)??new();
            var characters=saved["characters"]?.Deserialize<Dictionary<string,WikiCharacterRecord>>(Json)??new();
            var errors=new List<MetadataNotice>();
            var skinCount=0;var characterCount=0;
            JsonObject? clothResponse=null;
            try
            {
                const string page="Module:ClothList/json";
                var url="https://wiki.biligame.com/blhx/api.php?action=query&prop=revisions&titles="+
                    Uri.EscapeDataString(page)+"&rvprop=content%7Cids%7Ctimestamp&rvslots=main&format=json";
                var response=await FetchJson(url,refresh:true);
                var node=(response["query"]?["pages"]as JsonObject)?.FirstOrDefault().Value??throw new InvalidDataException("Wiki换装页未返回");
                var revision=node["revisions"]?.AsArray().FirstOrDefault()??throw new InvalidDataException("Wiki修订缺失");
                var rows=JsonNode.Parse((string)revision["slots"]!["main"]!["*"]!)as JsonArray??throw new InvalidDataException("Wiki换装表格式错误");
                var matched=ParseWikiSkins(rows,Items,revision["revid"]!.ToString(),DateTimeOffset.UtcNow.ToString("O"));
                foreach(var pair in matched.Where(p=>skinId is null||p.Key==skinId)){skins[pair.Key]=pair.Value;skinCount++;}
                clothResponse=response;
            }
            catch(Exception error){errors.Add(new("换装资料获取失败：{error}",new Dictionary<string,object>{{"error",error.Message}}));}
            try
            {
                var matched=await FetchWikiCharactersAsync(skinId);
                foreach(var pair in matched){characters[pair.Key]=pair.Value;characterCount++;}
            }
            catch(Exception error){errors.Add(new("角色资料获取失败：{error}",new Dictionary<string,object>{{"error",error.Message}}));}
            if(clothResponse is null&&characterCount==0)
            {
                WikiNotices=[new("资料更新失败，保留已有记录"),..errors];
                return;
            }
            // Merge exact matches so a temporarily incomplete Wiki export does
            // not erase previously sourced dates or unrelated single-item data.
            saved["schemaVersion"]=2;
            saved["skins"]=JsonSerializer.SerializeToNode(skins,Json);
            saved["characters"]=JsonSerializer.SerializeToNode(characters,Json);
            saved["retrievedAt"]=DateTimeOffset.UtcNow.ToString("O");
            saved["characterSource"]="https://wiki.biligame.com/blhx/舰船图鉴";
            if(clothResponse is not null)
            {
                var page=(clothResponse["query"]!["pages"]as JsonObject)!.First().Value!;
                saved["sourceRevision"]=page["revisions"]![0]!["revid"]!.ToString();
            }
            Write(path,saved);AttachWiki();LibraryRevision++;
            var notices=new List<MetadataNotice>
            {
                new("已补充 {characters} 个角色资料、{outfits} 条换装日期",new Dictionary<string,object>{{"characters",characterCount},{"outfits",skinCount}})
            };
            if(skinId is not null&&!skins.ContainsKey(skinId))notices.Add(new("此换装日期待确认，角色实装日期已单独显示"));
            WikiNotices=[..notices,..errors];
        }
        catch(Exception error){WikiNotices=[new("资料更新失败，保留已有记录：{error}",new Dictionary<string,object>{{"error",error.Message}})];}
        finally{WikiBusy=false;_changed();}
    }

    public static Dictionary<string,WikiSkinRecord> ParseWikiSkins(JsonArray rows,IEnumerable<OnlineResource> items,string revision,string now)
    {
        var names=items.Where(i=>i.ShipNames.ContainsKey("CN")&&i.SkinNames.ContainsKey("CN"))
            .GroupBy(i=>(WikiName(i.ShipNames["CN"]),WikiName(i.SkinNames["CN"])))
            .ToDictionary(g=>g.Key,g=>g.Select(i=>i.SkinId).Distinct().ToArray());
        var result=new Dictionary<string,WikiSkinRecord>();
        var conflicts=new HashSet<string>();
        foreach(var row in rows)
        {
            var ship=(string?)row?["船名"];var skin=(string?)row?["换装名称"];
            var date=WikiCharacterParser.Date((string?)row?["实装时间"]);
            if(date is null||!names.TryGetValue((WikiName(ship),WikiName(skin)),out var ids)||ids.Length!=1||conflicts.Contains(ids[0]))continue;
            var record=new WikiSkinRecord{SkinId=ids[0],ShipName=ship!,SkinName=skin!,Date=date,
                SourceUrl="https://wiki.biligame.com/blhx/Module:ClothList/json?oldid="+Uri.EscapeDataString(revision),
                SourceRevision=revision,RetrievedAt=now};
            if(result.TryGetValue(record.SkinId,out var previous)&&previous.Date!=record.Date)
            {
                result.Remove(record.SkinId);conflicts.Add(record.SkinId);continue;
            }
            result[record.SkinId]=record;
        }
        return result;
    }
}
