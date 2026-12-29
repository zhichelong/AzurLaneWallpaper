using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
namespace AzurLaneWallpaper;
public sealed class NamingOptions
{
 public Dictionary<string,string> Defaults{get;set;}=new(){["live2d"]="/{name}_/{skin}_/{online_time_all}_/{random:6}",["spine"]="/{name}_/{skin}_/{online_time_all}_/{random:6}",["picture"]="/{name}_/{skin}_/{online_time_all}_/{random:6}"};
 public Dictionary<string,string> Aliases{get;set;}=new();
 public Dictionary<string,string> Groups{get;set;}=new();
 public string CommandColor{get;set;}="#65d68d";public string LiteralColor{get;set;}="#ffffff";public string ErrorColor{get;set;}="#ff7373";
}
public sealed record NameSpan(string Text,string Kind);
public sealed record NamedOutput(string Name,string[] Folders,List<NameSpan> Spans,List<string> Errors){public bool Valid=>Errors.Count==0;public string Relative=>string.Join('/',Folders.Append(Name));}
public static class OutputNaming
{
 internal static readonly (string Token,string Field)[] LocalizedCharacterFields =
 [
  ("character_faction","faction"), ("character_rarity","rarityName"),
  ("character_hull_type","hullType"), ("character_classification","classifications")
 ];
 internal static readonly (string Suffix,string Language)[] NamingLanguages = [("_cn","zh-CN"),("_en","en"),("_jp","ja")];
 public static readonly string[] Tokens=["name","name_ui","name_cn","name_en","name_jp","skin","skin_ui","skin_id","skin_cn","skin_en","skin_jp","type_wallpaper","type_wallpaper_cn","type_wallpaper_en","type_wallpaper_jp","character_number","character_release_date",
  ..LocalizedCharacterFields.SelectMany(field=>NamingLanguages.Select(language=>field.Token+language.Suffix).Prepend(field.Token)),
  "wiki_time_all","wiki_time_y","wiki_time_m","wiki_time_d","online_time_all","YY","Y","MM","M","DD","D","hour","HOUR","min","MIN","sec","SEC","msec","MSEC","wp_w","wp_h","duration","codec","cq","crf","fps","format"];
 internal static string? WallpaperType(string kind,string language)=>kind switch
 {
  "picture"=>language switch{"en"=>"Image collection","ja"=>"画像集",_=>"图片集"},
  "spine" or "video"=>language switch{"en"=>"Animated wallpaper","ja"=>"動く壁紙",_=>"动态壁纸"},
  "live2d"=>"Live2D",
  _=>null
 };
 public static bool BaseToken(string key)=>Tokens.Contains(key)||Regex.IsMatch(key,@"^(random|rand):([1-9]|[1-5]\d|6[0-4])$");
 static bool CommandName(string key)=>key.Length is >0 and <=60&&!key.Any(c=>c is '/' or '\\' or '{' or '}' or ':'||char.IsControl(c));
 public static void Validate(NamingOptions n){
  if(n.Defaults is null||new[]{"live2d","spine","picture"}.Any(k=>!n.Defaults.ContainsKey(k)))throw new InvalidDataException("缺少类型默认名称");
  if(n.Aliases is null||n.Groups is null||n.Aliases.Count>100||n.Groups.Count>100)throw new InvalidDataException("命名别名或复合命令过多");
  foreach(var(a,t)in n.Aliases)if(!CommandName(a)||BaseToken(a)||n.Groups.ContainsKey(a)||!BaseToken(t))throw new InvalidDataException("别名重复、冲突或目标不是基础命令："+a);
  foreach(var(k,v)in n.Groups){if(!CommandName(k)||BaseToken(k)||n.Aliases.ContainsKey(k)||v.Length>1000)throw new InvalidDataException("复合命令名称冲突："+k);var r=Render(v,n,new(),DateTimeOffset.Now,"verify",null,null,null,true);if(!r.Valid)throw new InvalidDataException("复合命令 "+k+"："+string.Join("；",r.Errors));}
  foreach(var v in n.Defaults.Values){if(v.Length>2000)throw new InvalidDataException("名称模板过长");var r=Render(v,n,new(),DateTimeOffset.Now,"verify");if(!r.Valid)throw new InvalidDataException(string.Join("；",r.Errors));}
  foreach(var c in new[]{n.CommandColor,n.LiteralColor,n.ErrorColor})if(!Regex.IsMatch(c??"",@"^#[0-9a-fA-F]{6}$"))throw new InvalidDataException("命名显示颜色无效");
 }
 static string? Value(JsonNode? n,string key)=>n?[key]?.ToString();
 public static NamedOutput Render(string template,NamingOptions options,JsonObject values,DateTimeOffset created,string seed,int? width=null,int? height=null,double? duration=null,bool groupOnly=false){
  var spans=new List<NameSpan>();var errors=new List<string>();var folders=new List<string>();int random=0;
  string Resolve(string key,bool inGroup){
   var actual=key;if(options.Aliases.TryGetValue(key,out var alias)){if(inGroup){errors.Add("复合命令不能使用别名："+key);return "NULL";}actual=alias;}
   if(options.Groups.TryGetValue(actual,out var group)){if(inGroup){errors.Add("复合命令不能嵌套："+actual);return "NULL";}return Parse(group,true);}
   if(!BaseToken(actual)){errors.Add("未知命令："+key);return "NULL";}
   if(Regex.IsMatch(actual,@"^(random|rand):\d+$")){var count=int.Parse(actual.Split(':')[1]);var hash=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(seed+":"+random++))).ToLowerInvariant();return hash[..count];}
   string Num(int value,bool pad,int digits=2)=>pad?value.ToString("D"+digits):value.ToString(CultureInfo.InvariantCulture);
   return actual switch{
    "YY"=>created.Year.ToString(),"Y"=>Num(created.Year%100,true),"MM"=>Num(created.Month,true),"M"=>Num(created.Month,false),"DD"=>Num(created.Day,true),"D"=>Num(created.Day,false),
    "hour"=>Num(created.Hour,true),"HOUR"=>Num(created.Hour,false),"min"=>Num(created.Minute,true),"MIN"=>Num(created.Minute,false),"sec"=>Num(created.Second,true),"SEC"=>Num(created.Second,false),"msec"=>Num(created.Millisecond,true,3),"MSEC"=>Num(created.Millisecond,false),
    "online_time_all"=>created.ToString("yyyy-MM-ddHHmm"),"wp_w"=>width?.ToString()??Value(values,actual)??"NULL","wp_h"=>height?.ToString()??Value(values,actual)??"NULL","duration"=>duration?.ToString("0.###",CultureInfo.InvariantCulture)??Value(values,actual)??"NULL",_=>Value(values,actual)??"NULL"};
  }
  string Parse(string source,bool inGroup){var result=new StringBuilder();for(int i=0;i<source.Length;){
   if(source[i]=='"'){var end=source.IndexOf('"',i+1);if(end<0){errors.Add("字符串引号未闭合");spans.Add(new(source[i..],"error"));break;}var literal=source[(i+1)..end];result.Append(literal);spans.Add(new(source[i..(end+1)],"literal"));i=end+1;continue;}
   if(source.AsSpan(i).StartsWith("/{")){int end=source.IndexOf('}',i+2);if(end<0){errors.Add("命令未闭合");spans.Add(new(source[i..],"error"));break;}var token=source[(i+2)..end];var before=errors.Count;var spanStart=spans.Count;var value=Resolve(token,inGroup);if(spans.Count>spanStart)spans.RemoveRange(spanStart,spans.Count-spanStart);result.Append(Sanitize(value));spans.Add(new(source[i..(end+1)],errors.Count==before?"command":"error"));i=end+1;}
   else{int end=i+1;while(end<source.Length&&source[end]!='"'&&!source.AsSpan(end).StartsWith("/{"))end++;var literal=source[i..end];result.Append(literal);spans.Add(new(literal,"literal"));i=end;}
  }return result.ToString();}
  int index=0;
  while(!groupOnly&&template.AsSpan(index).StartsWith("/{folder:")){
   int depth=1,end=index+9;for(;end<template.Length&&depth>0;end++){if(template.AsSpan(end).StartsWith("/{")){depth++;end++;}else if(template[end]=='}')depth--;}
   if(depth!=0){errors.Add("文件夹命令未闭合");break;}var inner=template[(index+9)..(end-1)];var firstSpan=spans.Count;var firstError=errors.Count;var folder=Parse(inner,false);if(spans.Count>firstSpan)spans.RemoveRange(firstSpan,spans.Count-firstSpan);CheckPart(folder,errors);folders.Add(folder);spans.Add(new(template[index..end],errors.Count==firstError?"command":"error"));index=end;
  }
  var name=Parse(template[index..],groupOnly);CheckPart(name,errors);if(groupOnly&&folders.Count>0)errors.Add("复合命令不能包含文件夹");
  // Colour literal illegal characters explicitly, preserving command spans.
  for(int i=0;i<spans.Count;i++)if(spans[i].Kind=="literal"&&spans[i].Text.Any(c=>c is '<' or '>' or ':' or '|' or '?' or '*' or '/' or '\\'||char.IsControl(c)))spans[i]=spans[i]with{Kind="error"};
  return new(name,folders.ToArray(),spans,errors.Distinct().ToList());
 }
 public static string Sanitize(string s){var v=new string(s.Select(c=>Path.GetInvalidFileNameChars().Contains(c)||c=='/'?'_':c).ToArray()).TrimEnd('.',' ');return string.IsNullOrWhiteSpace(v)?"NULL":v;}
 static void CheckPart(string s,List<string> errors){if(string.IsNullOrWhiteSpace(s)||s.Length>180||s is "." or ".."||s.EndsWith('.')||s.EndsWith(' ')||s.Any(c=>Path.GetInvalidFileNameChars().Contains(c)||c=='/')||Regex.IsMatch(s,@"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)",RegexOptions.IgnoreCase))errors.Add("非法文件/文件夹名称："+s);}
}
public sealed partial class AppRuntime
{
 private readonly Dictionary<string,JsonObject?> _namingGameTerms = new();

 private JsonObject? NamingGameTerms(string language)
 {
  if(language is not ("en" or "ja"))return null;
  if(!_namingGameTerms.TryGetValue(language,out var terms))
   _namingGameTerms[language]=terms=OnlineService.ReadObject(Path.Combine(Paths.FrontendDirectory,"locales",language+".json"))?["messages"] as JsonObject;
  return terms;
 }

 private void AddCharacterNamingValues(JsonObject values,JsonObject character,string language)
 {
  values["character_number"]=character["number"]?.ToString();
  values["character_release_date"]=WikiCharacterParser.Date(character["releaseDate"]?.ToString());
  string? ResolveField(string field,string locale)
  {
   var terms=NamingGameTerms(locale);
   string Translate(string raw)=>terms?[$"game.{field}.{raw}"]?.ToString()??raw;
   if(character[field] is JsonArray entries)
    return string.Join(" + ",entries.OfType<JsonValue>().Select(entry=>entry.ToString()).Where(raw=>!string.IsNullOrWhiteSpace(raw)).Select(Translate));
   var raw=character[field]?.ToString();
   if(string.IsNullOrWhiteSpace(raw))return field=="rarityName"?character["rarity"]?.ToString():null;
   return Translate(raw);
  }
  foreach(var (token,field) in OutputNaming.LocalizedCharacterFields)
  {
   values[token]=ResolveField(field,language);
   foreach(var (suffix,locale) in OutputNaming.NamingLanguages)values[token+suffix]=ResolveField(field,locale);
  }
 }

 private JsonObject NamingValues(LibraryItem item,JsonElement parameters,string? language=null){
  var m=item.Metadata is{} metadata?JsonNode.Parse(metadata.GetRawText()):null;var v=new JsonObject();var lang=language??InterfaceLanguage;var key=lang=="en"?"EN":lang=="ja"?"JP":"CN";
  foreach(var (token,field)in new[]{("name","shipNames"),("skin","skinNames")}){v[token]=m?[field]?[key]?.ToString();foreach(var l in new[]{"CN","EN","JP"})v[token+"_"+l.ToLowerInvariant()]=m?[field]?[l]?.ToString();}
  v["type_wallpaper"]=OutputNaming.WallpaperType(item.Kind,lang);
  v["type_wallpaper_cn"]=OutputNaming.WallpaperType(item.Kind,"zh-CN");
  v["type_wallpaper_en"]=OutputNaming.WallpaperType(item.Kind,"en");
  v["type_wallpaper_jp"]=OutputNaming.WallpaperType(item.Kind,"ja");
  if(m?["wikiCharacter"] is JsonObject character)AddCharacterNamingValues(v,character,lang);
  v["name_ui"]=m?["groupId"]?.ToString();v["skin_ui"]=m?["skinId"]?.ToString();v["skin_id"]=m?["skinId"]?.ToString();var date=m?["wikiInfo"]?["date"]?.ToString();if(DateTime.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var wiki)){v["wiki_time_all"]=wiki.ToString("yyyy-MM-dd");v["wiki_time_y"]=wiki.ToString("yyyy");v["wiki_time_m"]=wiki.ToString("MM");v["wiki_time_d"]=wiki.ToString("dd");}
  foreach(var k in new[]{"codec","fps","format","duration"})if(parameters.TryGetProperty(k,out var value)&&!(item.Kind=="picture"&&k is "codec" or "fps" or "duration"))v[k]=value.ToString();
  if(item.Kind!="picture"&&parameters.TryGetProperty("quality",out var q)){v["cq"]=q.ToString();v["crf"]=q.ToString();}
  foreach(var k in new[]{"wp_w","wp_h"})if(parameters.TryGetProperty(k,out var n))v[k]=n.ToString();return v;
 }
 private NamedOutput ResolveOutputName(LibraryItem item,JsonElement parameters,int? width=null,int? height=null,double? duration=null,bool validate=true){
  var naming=parameters.TryGetProperty("namingOptions",out var saved)?saved.Deserialize<NamingOptions>(WallpaperLibrary.Json)??Defaults.Naming:Defaults.Naming;
  var template=parameters.TryGetProperty("outputName",out var name)?name.GetString():null;template=string.IsNullOrWhiteSpace(template)?naming.Defaults.GetValueOrDefault(item.Kind)??naming.Defaults["live2d"]:template;
  if(parameters.TryGetProperty("previewRequest",out _))template="preview_/{random:12}";
  var created=parameters.TryGetProperty("namingCreatedAt",out var t)&&DateTimeOffset.TryParse(t.GetString(),out var d)?d.ToLocalTime():DateTimeOffset.Now;var seed=parameters.TryGetProperty("namingSeed",out var s)?s.GetString()??"preview":"preview";var language=parameters.TryGetProperty("namingLanguage",out var l)?l.GetString():null;
  var result=OutputNaming.Render(template!,naming,NamingValues(item,parameters,language),created,seed,width,height,duration);if(validate&&!result.Valid)throw new InvalidDataException(string.Join("；",result.Errors));return result;
 }
 private string NameDirectory(string baseDirectory,NamedOutput result){var directory=baseDirectory;foreach(var folder in result.Folders)directory=Path.Combine(directory,folder);if(Path.GetFullPath(directory).Length>240)throw new InvalidDataException("输出目录过长");Directory.CreateDirectory(directory);return directory;}
 private readonly SemaphoreSlim _namingMeasureGate=new(1);
 private readonly Dictionary<string,Task<(int Width,int Height,double? Duration)>> _namingMeasures=new();
 private async Task PreviewOutputName(JsonElement input){var request=input.GetProperty("request").GetString();try{
  var id=input.TryGetProperty("itemId",out var i)?i.GetString():CurrentItem?.Id;var item=Library.Find(id)??throw new InvalidDataException("请选择壁纸");var parameters=input.GetProperty("parameters");var result=ResolveOutputName(item,parameters,validate:false);
  var template=parameters.TryGetProperty("outputName",out var name)&&!string.IsNullOrWhiteSpace(name.GetString())?name.GetString()!:Defaults.Naming.Defaults.GetValueOrDefault(item.Kind)??"";
  var tokens=Regex.Matches(template,@"/\{([^{}]+)\}").Select(m=>m.Groups[1].Value).ToHashSet();
  foreach(var key in tokens.ToArray())if(Defaults.Naming.Aliases.TryGetValue(key,out var alias))tokens.Add(alias);else if(Defaults.Naming.Groups.TryGetValue(key,out var group))foreach(Match match in Regex.Matches(group,@"/\{([^{}]+)\}"))tokens.Add(match.Groups[1].Value);
  if(result.Valid&&parameters.TryGetProperty("namingMode",out var namingMode)&&tokens.Overlaps(new[]{"wp_w","wp_h","duration"})){
   var values=JsonNode.Parse(parameters.GetRawText())!.AsObject();var video=namingMode.GetString()=="video";item.Preferences=JsonSerializer.SerializeToElement(EffectivePreferences(item),WallpaperLibrary.Json);
   JsonElement? scene=CurrentItem?.Id==id&&Live2D is not null?await Live2D.ExportStateAsync(id!):null;
   var measureOptions=new JsonObject();foreach(var field in new[]{"sequence","resolution","frameMode","frameLayer","keepEntrance","loopRounding","posePeriod","effectPeriod","duration","fps","applyLayerEffects","applyCurrentState","spineImageAnimation","applySpineEffects"})if(values[field]is {} fieldValue)measureOptions[field]=fieldValue.DeepClone();measureOptions["video"]=video;
   var signature=item.Id+":"+item.ResourceRevision+":"+JsonSerializer.Serialize(item.Preferences)+":"+measureOptions.ToJsonString();
   if(scene is{} snapshot&&snapshot.ValueKind==JsonValueKind.Object){var stable=JsonNode.Parse(snapshot.GetRawText())!.AsObject();stable.Remove("elapsed");stable.Remove("tracks");signature+=stable.ToJsonString();}
   var key=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(signature)));
   if(!_namingMeasures.TryGetValue(key,out var measuring)){if(_namingMeasures.Count>24)_namingMeasures.Clear();_namingMeasures[key]=measuring=MeasureName(item,measureOptions,scene);}
   (int Width,int Height,double? Duration) measured;try{measured=await measuring;}catch{_namingMeasures.Remove(key);throw;}result=ResolveOutputName(item,parameters,measured.Width,measured.Height,measured.Duration,validate:false);
  }
  Settings?.PostMessage(new{type="naming.preview",request,result});
 }catch(Exception e){Settings?.PostMessage(new{type="naming.preview",request,error=e.Message});}}
 private async Task<(int Width,int Height,double? Duration)> MeasureName(LibraryItem item,JsonObject options,JsonElement? scene){
  using var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(10));var token=timeout.Token;await _namingMeasureGate.WaitAsync(token);
  try{
   var video=(bool?)options["video"]==true;var apply=(bool?)options["applyLayerEffects"]!=false;using var worker=await VideoExportWorker.CreateAsync(this,item,token,apply,applySpineEffects:false);
   if(scene is{} snapshot&&snapshot.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState?.("+snapshot.GetRawText()+","+(apply?"true":"false")+","+((bool?)options["applyCurrentState"]!=false?"true":"false")+")",token);
   var sequence=options["sequence"]as JsonArray;
   if(video){if(sequence is null||sequence.Count==0){var status=await worker.CallAsync("__ALW__.getStatus()",token);sequence=new JsonArray(item.Kind=="spine"&&status.TryGetProperty("animation",out var animation)?animation.GetString():"idle");}await worker.CallAsync("__ALW__.configureExportFraming("+sequence.ToJsonString()+","+options.ToJsonString()+")",token,600);}
   else if(item.Kind=="spine"&&options["spineImageAnimation"]is{} imageMotion)
      await worker.CallAsync("__ALW__.prepareSpinePicture("+imageMotion.ToJsonString()+")",token);
   var resolution=(string?)options["resolution"]??"native";var size=await worker.CallAsync("__ALW__.exportSize("+JsonSerializer.Serialize(resolution)+")",token);var width=size.GetProperty("width").GetInt32();var height=size.GetProperty("height").GetInt32();double? duration=null;
   if(video){duration=0;var fps=(int?)options["fps"]??30;foreach(var motion in sequence!){var info=await worker.CallAsync("__ALW__.prepareExport("+JsonSerializer.Serialize(motion!.ToString())+","+options.ToJsonString()+")",token,600);duration+=Math.Ceiling(((double?)options["duration"]??info.GetProperty("duration").GetDouble())*fps)/fps;}width=(width+1)/2*2;height=(height+1)/2*2;}
   return(width,height,duration);
  }finally{_namingMeasureGate.Release();}
 }
}
