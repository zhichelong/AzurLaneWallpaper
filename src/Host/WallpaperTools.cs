using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed class WallpaperRule {public string Type{get;set;}="name";public string Value{get;set;}="";}
public sealed class CardField {public string Key{get;set;}="name";public string Color{get;set;}="#d7dee8";}
public sealed class WallpaperToolOptions
{
 public string ThumbnailFormat{get;set;}="png";
 public bool ShowPalette{get;set;}=true;
 public bool ThumbnailIgnoreBlackMasks{get;set;}
 public bool MixedReleaseDate{get;set;}
 public Dictionary<string,string> DateColors{get;set;}=new();
 public List<WallpaperRule> Blacklist{get;set;}=[];
 public List<CardField> CardFields{get;set;}=[new(){Key="name"},new(){Key="size"},new(){Key="variants"},new(){Key="poses"},new(){Key="type"}];
}
public sealed partial class AppRuntime
{
 private WallpaperToolOptions? _wallpaperTools;
 public WallpaperToolOptions WallpaperTools=>_wallpaperTools??=LoadWallpaperTools();
 private WallpaperToolOptions LoadWallpaperTools(){try{var value=JsonSerializer.Deserialize<WallpaperToolOptions>(File.ReadAllText(Path.Combine(Paths.DataDirectory,"wallpaper-tools.json")),WallpaperLibrary.Json)??new();if(value.ThumbnailFormat is not ("png" or "webp")||value.Blacklist is null||value.CardFields is null)return new();return value;}catch{return new();}}
 private async Task ReadCardMetrics(JsonElement value){
  var ids=value.EnumerateArray().Take(120).Select(v=>v.GetString()!).ToHashSet();var items=Library.Snapshot().Items.Where(i=>ids.Contains(i.Id)&&i.Kind=="picture"&&i.PictureVariantCount==0).ToArray();
  var counts=await Task.Run(()=>{var result=new Dictionary<string,int>();foreach(var item in items)try{var entry=JsonNode.Parse(File.ReadAllText(item.EntryFile));if(entry?["painting"]is{} p){var file=Path.GetFullPath(p.GetValue<string>(),item.ResourceDirectory);if(file.StartsWith(item.ResourceDirectory.TrimEnd('\\')+'\\',StringComparison.OrdinalIgnoreCase))entry=JsonNode.Parse(File.ReadAllText(file));}result[item.Id]=Math.Max(1,entry?["variants"]as JsonArray is{} variants?variants.Count:1);}catch{}return result;});
  if(counts.Count>0){Library.PictureCounts(counts);Settings?.PostMessage(new{type="library.cardMetrics",items=counts.Select(p=>new{id=p.Key,pictureVariantCount=p.Value})});}
 }
 private bool HandleWallpaperTools(string command,JsonElement value){
  if(command!="wallpaper.tools.save")return false;
  try{
   var next=value.Deserialize<WallpaperToolOptions>(WallpaperLibrary.Json)??throw new InvalidDataException("配置为空");
   if(next.ThumbnailFormat is not ("png" or "webp"))throw new InvalidDataException("缩略图格式无效");
   if(next.Blacklist.Count>200||next.Blacklist.Any(r=>r.Type is not ("name" or "characterId" or "skinId")||string.IsNullOrWhiteSpace(r.Value)||r.Value.Length>150||r.Type!="name"&&!System.Text.RegularExpressions.Regex.IsMatch(r.Value,@"^\d+$")))throw new InvalidDataException("关键字或数字ID无效");
   var keys=new[]{"name","size","variants","duration","poses","booleanInteractions","release","used","type","characterId","skinId","characterNumber","faction","rarity","hullType","classification","characterRelease","retrofitRelease","catalogFirstSeen"};
   if(next.CardFields.Count>8||next.CardFields.Select(f=>f.Key).Distinct().Count()!=next.CardFields.Count||next.CardFields.Any(f=>!keys.Contains(f.Key)||!System.Text.RegularExpressions.Regex.IsMatch(f.Color??"",@"^#[a-fA-F0-9]{6}$")))throw new InvalidDataException("最多选择8项信息，颜色须为有效HEX值");
   if(next.DateColors is null||next.DateColors.Any(pair=>pair.Key is not ("release" or "characterRelease" or "retrofitRelease" or "catalogFirstSeen")
      ||!System.Text.RegularExpressions.Regex.IsMatch(pair.Value??"", @"^#[a-fA-F0-9]{6}$")))throw new InvalidDataException("日期颜色须为有效HEX值");
   OnlineService.Write(Path.Combine(Paths.DataDirectory,"wallpaper-tools.json"),next);_wallpaperTools=next;Settings?.PostMessage(new{type="wallpaper.tools.saved",options=next});
  }catch(Exception e){Settings?.PostMessage(new{type="wallpaper.tools.error",error=e.Message});}return true;
 }
}
