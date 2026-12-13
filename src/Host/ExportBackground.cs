using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed class ExportBackgroundOptions
{
 public bool Enabled{get;set;}public string Mode{get;set;}="palette";public int Blur{get;set;}=32;public double Brightness{get;set;}=.7;public string[] Colors{get;set;}=[];
 public void Validate(){if(Mode is not("palette" or "image")||Blur<0||Blur>100||!double.IsFinite(Brightness)||Brightness<.05||Brightness>1)throw new InvalidDataException("导出背景参数无效");if(Colors is null||Colors.Length>5||Colors.Any(c=>!System.Text.RegularExpressions.Regex.IsMatch(c,@"^#[0-9a-fA-F]{6}$")))throw new InvalidDataException("导出背景色系无效");}
}
public sealed partial class AppRuntime
{
 private ExportBackgroundOptions ExportBackground(JsonElement options)=>options.TryGetProperty("background",out var bg)?bg.Deserialize<ExportBackgroundOptions>(WallpaperLibrary.Json)??new():new();
 private async Task ReadBackgroundPreview(JsonElement input){var request=input.GetProperty("request").GetString();try{var item=Library.Find(input.GetProperty("itemId").GetString())??throw new InvalidDataException("壁纸不存在");var bg=ExportBackground(input);bg.Validate();if(bg.Colors.Length==0&&Library.CachedPalette(item.Id)?["colors"]is JsonArray colors)bg.Colors=colors.Select(c=>c!.ToString()).ToArray();item.Preferences=JsonSerializer.SerializeToElement(EffectivePreferences(item),WallpaperLibrary.Json);using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(120));using var worker=await VideoExportWorker.CreateAsync(this,item,timeout.Token);if(CurrentItem?.Id==item.Id&&Live2D is not null&&await Live2D.ExportStateAsync(item.Id)is{} scene&&scene.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState?.("+scene.GetRawText()+",true,true)",timeout.Token);var raw=item.Kind=="picture"?"__ALW__.composePicture({resolution:'512'})":"__ALW__.capture({resolution:'512'})";var data=await worker.CallAsync("Promise.resolve("+raw+").then(data=>__ALW__.compositeBackground(data,"+JsonSerializer.Serialize(bg,WallpaperLibrary.Json)+"))",timeout.Token);Settings?.PostMessage(new{type="export.background.preview",request,data=data.GetString()});}catch(Exception e){Settings?.PostMessage(new{type="export.background.preview",request,error=e.Message});}}
}
