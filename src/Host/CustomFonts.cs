using System.IO;
using System.Text.Json;
using System.Security.Cryptography;
using Microsoft.Win32;
namespace AzurLaneWallpaper;
public sealed record CustomFont(string Family,string Name,string Relative,string? OriginalRelative=null,string? CompatibilityRepair=null);
public sealed partial class AppRuntime
{
 public List<CustomFont> CustomFonts(){var path=Path.Combine(Paths.DataDirectory,"fonts","fonts.json");try{
  var fonts=File.Exists(path)?JsonSerializer.Deserialize<List<CustomFont>>(File.ReadAllText(path),WallpaperLibrary.Json)??[]:[];bool changed=false;
  for(int i=0;i<fonts.Count;i++)if(fonts[i].CompatibilityRepair is null){var f=fonts[i];var original=Path.GetFullPath(f.Relative,Paths.DataDirectory);if(!original.StartsWith(Path.Combine(Paths.DataDirectory,"fonts")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!File.Exists(original))continue;var repaired=WebFontRepair.FixMissingLocaSentinel(File.ReadAllBytes(original));if(repaired is null)continue;var relative=Path.ChangeExtension(f.Relative,null)+".web.ttf";File.WriteAllBytes(Path.Combine(Paths.DataDirectory,relative),repaired);fonts[i]=f with{Relative=relative,OriginalRelative=f.Relative,CompatibilityRepair="missing-loca-sentinel"};changed=true;}
  if(changed)OnlineService.Write(path,fonts);return fonts;
 }catch(JsonException){return [];}}
 public object[] FontFaces()=>CustomFonts().Select(f=>(object)new{family=f.Family,name=f.Name,url="https://index.local/"+f.Relative,compatibilityRepair=f.CompatibilityRepair}).ToArray();
 private void ApplySavedSubtitleFont()
 {
  if(CurrentItem is not { } item||!Defaults.QuickViewDefaults.Contains(item.Kind+".subtitleFont")||
     !Defaults.Views.TryGetValue(item.Kind,out var view))return;
  SendLive2D(new{type="runtime.command",command="set.subtitles",value=new{font=view.SubtitleFont}});
 }
 private async Task<bool> HandleFonts(string command,JsonElement value){if(!command.StartsWith("fonts."))return false;try{
  if(command=="fonts.save"){
   var family=value.GetProperty("family").GetString()??"";
   var percent=value.GetProperty("percent").GetInt32();
   if(family.Length>100||family.Any(char.IsControl)||percent is <100 or >500)throw new InvalidDataException("字体配置无效");
   var next=JsonSerializer.Deserialize<AppDefaults>(JsonSerializer.Serialize(Defaults,WallpaperLibrary.Json),WallpaperLibrary.Json)!;
   next.UiFontFamily=family;next.UiFontPercent=percent;
   string? subtitleFont=null;
   if(value.TryGetProperty("subtitleFont",out var subtitle)){
    subtitleFont=subtitle.GetString();
    if(string.IsNullOrWhiteSpace(subtitleFont)||subtitleFont.Length>100||subtitleFont.Any(char.IsControl))throw new InvalidDataException("字体配置无效");
    foreach(var (kind,view) in next.Views){
     view.SubtitleFont=subtitleFont;
     next.QuickViewDefaults.Add(kind+".subtitleFont");
    }
   }
   OnlineService.Write(DefaultsFile,next);Defaults=next;
   if(subtitleFont is not null)ApplySavedSubtitleFont();
   Settings?.PostMessage(new{type="fonts.saved",family,percent,subtitleFont,views=Defaults.Views});
   return true;
  }
  if(command=="fonts.import"){
   var path=value.ValueKind==JsonValueKind.String?value.GetString():null;
   if(string.IsNullOrWhiteSpace(path)){var dialog=new OpenFileDialog{Title="选择自定义字体",Filter="字体|*.ttf;*.otf;*.woff;*.woff2"};if(dialog.ShowDialog(Settings)!=true)return true;path=dialog.FileName;}
   path=Path.GetFullPath(path,Paths.BaseDirectory);if(!File.Exists(path)||!new[]{".ttf",".otf",".woff",".woff2"}.Contains(Path.GetExtension(path).ToLowerInvariant())||new FileInfo(path).Length>50_000_000)throw new InvalidDataException("字体文件不存在、格式不支持或超过50MB");
   var bytes=await File.ReadAllBytesAsync(path);var head=Convert.ToHexString(bytes.Take(4).ToArray());if(head is not ("00010000" or "4F54544F" or "774F4646" or "774F4632" or "74727565"))throw new InvalidDataException("字体文件头无效");
   var id=Convert.ToHexString(SHA256.HashData(bytes))[..16].ToLowerInvariant();var relative="fonts/"+id+Path.GetExtension(path).ToLowerInvariant();var destination=Path.Combine(Paths.DataDirectory,relative);Directory.CreateDirectory(Path.GetDirectoryName(destination)!);await File.WriteAllBytesAsync(destination,bytes);var fonts=CustomFonts();if(fonts.All(f=>f.Family!="ALWCustom_"+id))fonts.Add(new("ALWCustom_"+id,Path.GetFileNameWithoutExtension(path),relative));OnlineService.Write(Path.Combine(Paths.DataDirectory,"fonts/fonts.json"),fonts);_ = CustomFonts();
  }
  Settings?.PostMessage(new{type="fonts.state",fonts=FontFaces()});Live2D?.PostMessage(new{type="runtime.command",command="set.fontFaces",value=FontFaces()});
 }catch(Exception e){Settings?.PostMessage(new{type="fonts.error",error=e.Message});}return true;}
}
