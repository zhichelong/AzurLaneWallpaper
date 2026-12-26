using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed class ProductInformation
{
 public string ProductName{get;set;}="AzurLane Wallpaper";
 public const string CurrentVersion="1.3.0";
 public string Version{get;set;}=CurrentVersion;
 public string Author{get;set;}="TG@Picture12k";
 // Permanent update page: keep this URL unchanged in future releases.
 public string UpdateUrl{get;set;}="https://t.me/s/Picture12Ks/267";
 public string GithubUrl{get;set;}="https://github.com/zhichelong/AzurLaneWallpaper";
 public string GithubReleasesUrl=>GithubUrl.TrimEnd('/')+"/releases";
 public Dictionary<string,Dictionary<string,string>> About{get;set;}=new();
 public JsonObject DefaultConfiguration{get;set;}=new();
 public static ProductInformation Load(string path){var value=File.Exists(path)?JsonSerializer.Deserialize<ProductInformation>(File.ReadAllText(path),WallpaperLibrary.Json)??new():new();if(!Uri.TryCreate(value.UpdateUrl,UriKind.Absolute,out var uri)||uri.Scheme!="https"||uri.Host!="t.me")throw new InvalidDataException("HardCodedInformation updateUrl must be an HTTPS Telegram URL");if(!Uri.TryCreate(value.GithubUrl,UriKind.Absolute,out var github)||github.Scheme!="https"||github.Host!="github.com"||!string.IsNullOrEmpty(github.UserInfo))throw new InvalidDataException("GitHub project URL must be an HTTPS github.com URL");return value;}
}
public sealed partial class AppRuntime
{
 public ProductInformation Product{get;private set;}=new();
 public string InterfaceLanguage{get;private set;}="zh-CN";
 private void LoadInterfaceLanguage(){var file=Path.Combine(Paths.DataDirectory,"ui-language.json");if(File.Exists(file))try{var value=JsonSerializer.Deserialize<string>(File.ReadAllText(file));if(value is "zh-CN" or "en" or "ja")InterfaceLanguage=value;}catch(JsonException){}}
 private void SetInterfaceLanguage(string language){if(language is not ("zh-CN" or "en" or "ja"))return;InterfaceLanguage=language;File.WriteAllText(Path.Combine(Paths.DataDirectory,"ui-language.json"),JsonSerializer.Serialize(language));if(Settings is not null)Settings.Title=Product.ProductName+" — "+NativeText("设置","Settings","設定");}
 public string NativeText(string chinese,string english,string japanese)=>InterfaceLanguage=="en"?english:InterfaceLanguage=="ja"?japanese:chinese;
 private void RelocatePortableData(){
  var marker=Path.Combine(Paths.DataDirectory,"portable-location.json");var previous=OnlineService.ReadObject(marker);var old=(string?)previous?["dataDirectory"];
  if(old is not null&&!old.Equals(Paths.DataDirectory,StringComparison.OrdinalIgnoreCase)){
   Library.RelocateData(old,Paths.DataDirectory);
   var sr=Path.Combine(Paths.DataDirectory,"data","super-resolution");
   var srFiles=Directory.Exists(sr)?Directory.EnumerateFiles(sr,"version.json",SearchOption.AllDirectories).Select(f=>Path.GetRelativePath(Paths.DataDirectory,f)):[];
   foreach(var relative in new[]{"app-settings.json","super-resolution.json","tasks/history.json","network/jobs.json","network/batch.json","metadata/local-resources.json"}.Concat(srFiles)){
    var file=Path.Combine(Paths.DataDirectory,relative);if(!File.Exists(file))continue;var node=JsonNode.Parse(File.ReadAllText(file));if(node is not null){RewritePaths(node,old,Paths.DataDirectory);OnlineService.Write(file,node);}
   }
  }
  OnlineService.Write(marker,new{dataDirectory=Paths.DataDirectory,packageDirectory=Paths.BaseDirectory});
 }
 internal static void RewritePaths(JsonNode node,string oldRoot,string newRoot){
  string? Replace(JsonNode? value){if(value is not JsonValue v||!v.TryGetValue<string>(out var text))return null;var normalized=text.Replace('/','\\');var prefix=oldRoot.Replace('/','\\').TrimEnd('\\')+'\\';return normalized.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)?Path.Combine(newRoot,normalized[prefix.Length..]):normalized.Equals(prefix.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase)?newRoot:null;}
  if(node is JsonObject obj)foreach(var key in obj.Select(p=>p.Key).ToArray()){if(key is "notes" or "layerGroups" or "animationIds")continue;if(Replace(obj[key])is{} text)obj[key]=text;else if(obj[key]is{} child)RewritePaths(child,oldRoot,newRoot);}
  if(node is JsonArray arr)for(var i=0;i<arr.Count;i++){if(Replace(arr[i])is{} text)arr[i]=text;else if(arr[i]is{} child)RewritePaths(child,oldRoot,newRoot);}
 }
}
