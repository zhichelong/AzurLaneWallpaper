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
public sealed partial class OnlineService
{
    public bool WikiBusy {get;private set;}public string? WikiSummary {get;private set;}
    private void AttachWiki()
    {
        var records=ReadObject(Path.Combine(_root,"metadata","skin-wiki.json"))?["skins"]?.Deserialize<Dictionary<string,WikiSkinRecord>>(Json)??new();
        foreach(var item in Items)item.WikiInfo=records.GetValueOrDefault(item.SkinId);
    }
    private static string WikiName(string? value)=>Regex.Replace((value??"").Normalize(System.Text.NormalizationForm.FormKC),@"\s+","");
    public async Task RefreshWikiAsync()
    {
        if(WikiBusy)return;if(Items.Count==0)throw new InvalidOperationException("请先获取在线目录，以核对皮肤身份");
        WikiBusy=true;WikiSummary="正在核对换装图鉴…";_changed();
        try{
            const string page="Module:ClothList/json";
            var url="https://wiki.biligame.com/blhx/api.php?action=query&prop=revisions&titles="+Uri.EscapeDataString(page)+"&rvprop=content%7Cids%7Ctimestamp&rvslots=main&format=json";
            var response=await FetchJson(url,refresh:true);
            var node=(response["query"]?["pages"]as JsonObject)?.FirstOrDefault().Value??throw new InvalidDataException("Wiki数据页未返回");
            var revision=node["revisions"]?.AsArray().FirstOrDefault()??throw new InvalidDataException("Wiki修订缺失");
            var records=JsonNode.Parse((string)revision["slots"]!["main"]!["*"]!)as JsonArray??throw new InvalidDataException("Wiki换装表不是JSON数组");
            var names=Items.Where(i=>i.ShipNames.ContainsKey("CN")&&i.SkinNames.ContainsKey("CN")).GroupBy(i=>(WikiName(i.ShipNames["CN"]),WikiName(i.SkinNames["CN"]))).ToDictionary(g=>g.Key,g=>g.Select(i=>i.SkinId).Distinct().ToArray());
            var next=new Dictionary<string,WikiSkinRecord>();var now=DateTimeOffset.UtcNow.ToString("O");var unmatched=0;
            foreach(var row in records){
                var ship=(string?)row?["船名"];var skin=(string?)row?["换装名称"];var date=(string?)row?["实装时间"];
                var match=Regex.Match(date??"",@"^(\d{4})年(\d{1,2})月(\d{1,2})日$");
                if(!match.Success||!DateOnly.TryParseExact($"{match.Groups[1].Value}-{int.Parse(match.Groups[2].Value):00}-{int.Parse(match.Groups[3].Value):00}","yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var day))continue;
                if(!names.TryGetValue((WikiName(ship),WikiName(skin)),out var ids)||ids.Length!=1){unmatched++;continue;}
                var record=new WikiSkinRecord{SkinId=ids[0],ShipName=ship!,SkinName=skin!,Date=day.ToString("yyyy-MM-dd"),SourceUrl="https://wiki.biligame.com/blhx/"+Uri.EscapeDataString(page)+"?oldid="+revision["revid"]!.ToString(),SourceRevision=revision["revid"]!.ToString(),RetrievedAt=now};
                // Ambiguous/conflicting table entries stay unresolved.
                if(next.TryGetValue(record.SkinId,out var previous)&&previous.Date!=record.Date){next.Remove(record.SkinId);unmatched++;continue;}
                next[record.SkinId]=record;
            }
            if(next.Count==0)throw new InvalidDataException("没有可精确核对的换装记录，保留原资料");
            Write(Path.Combine(_root,"metadata","skin-wiki.json"),new{schemaVersion=1,skins=next,sourceUrl=url,sourceRevision=revision["revid"]!.ToString(),retrievedAt=now,unmatched});
            AttachWiki();LibraryRevision++;WikiSummary=$"已核对 {next.Count} 款皮肤的Wiki实装记录；{unmatched} 条未精确对应，保持未知。服务器范围未标注。";
        }catch(Exception e){WikiSummary="资料更新失败，保留已有记录："+e.Message;}
        finally{WikiBusy=false;_changed();}
    }
}
