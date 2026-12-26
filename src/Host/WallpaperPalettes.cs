using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows.Media;
using System.Windows.Media.Imaging;
namespace AzurLaneWallpaper;
public sealed partial class WallpaperLibrary
{
 private readonly Dictionary<string,(long Stamp,long Length,JsonObject? Value)> _paletteFiles=new();
 private readonly HashSet<string> _paletteRecovered=[];
 private string PalettePath(string id)=>Path.Combine(_root,"metadata","palettes",Hash(id)+".json");
 private static bool ValidPalette(JsonObject? p)=>p?["colors"]is JsonArray colors&&colors.Count is >0 and <=5&&colors.All(c=>System.Text.RegularExpressions.Regex.IsMatch(c?.ToString()??"",@"^#[0-9a-fA-F]{6}$"));
 private void AttachPalette(LibraryItem item){
  var path=PalettePath(item.Id);var info=new FileInfo(path);
  if(info.Exists){var signature=(info.LastWriteTimeUtc.Ticks,info.Length);if(!_paletteFiles.TryGetValue(item.Id,out var cached)||cached.Stamp!=signature.Item1||cached.Length!=signature.Item2){var stored=OnlineService.ReadObject(path);_paletteFiles[item.Id]=(signature.Item1,signature.Item2,ValidPalette(stored)?stored:null);}if(_paletteFiles[item.Id].Value is{} value){item.Palette=value.DeepClone().AsObject();return;}}
  if(!ValidPalette(item.Palette)&&_paletteRecovered.Add(item.Id)){var previous=OnlineService.ReadObject(Path.Combine(_root,item.IndexPath,"object.json"))?["palette"]as JsonObject;if(ValidPalette(previous))item.Palette=previous!.DeepClone().AsObject();}
  if(ValidPalette(item.Palette)){OnlineService.Write(path,item.Palette!);info.Refresh();_paletteFiles[item.Id]=(info.LastWriteTimeUtc.Ticks,info.Length,item.Palette!.DeepClone().AsObject());}
 }
 private void AttachPalettes(IEnumerable<LibraryItem> items){foreach(var item in items)AttachPalette(item);}
 public JsonObject? CachedPalette(string id){try{EnterLibrary();var item=ReadCatalog().Items.FirstOrDefault(i=>i.Id==id);if(item is null)return null;AttachPalette(item);return ValidPalette(item.Palette)?item.Palette!.DeepClone().AsObject():null;}finally{_mutex.ReleaseMutex();}}
 public void SetPalette(string id,JsonObject palette){try{EnterLibrary();var item=ReadCatalog().Items.First(i=>i.Id==id);if(!ValidPalette(palette))throw new InvalidDataException("色系数据无效");OnlineService.Write(PalettePath(id),palette);item.Palette=palette.DeepClone().AsObject();_paletteRecovered.Add(id);}finally{_mutex.ReleaseMutex();}}
}
public sealed partial class AppRuntime
{
 private bool _paletteBusy;private readonly HashSet<string> _palettePending=[];private bool _palettePendingAll,_palettePendingForce;
 private async Task ComputePalettes(JsonElement value){
  if(_paletteBusy){if(value.TryGetProperty("ids",out var queued))foreach(var id in queued.EnumerateArray())_palettePending.Add(id.GetString()!);else _palettePendingAll=true;_palettePendingForce|=value.TryGetProperty("force",out var queuedForce)&&queuedForce.GetBoolean();return;}_paletteBusy=true;
  var force=value.TryGetProperty("force",out var f)&&f.GetBoolean();var ids=value.TryGetProperty("ids",out var a)?a.EnumerateArray().Select(v=>v.GetString()).ToHashSet():null;
  int done=0,skipped=0,failed=0,active=0,peak=0;
  BackgroundJob? job=null;
  try{
   var items=await Task.Run(()=>Library.Snapshot().Items.Where(i=>i.Valid&&(ids is null||ids.Contains(i.Id))).ToArray());
   var work=new Queue<LibraryItem>();
   foreach(var item in items){
    if(!force&&item.Palette is{} cached){skipped++;if(ids is not null)Settings?.PostMessage(new{type="palette.updated",id=item.Id,palette=cached,cached=true});}
    else work.Enqueue(item);
   }
   if(work.Count>0){var concurrency=Performance.PaletteConcurrency;job=BeginRecordedTask("palette","获取壁纸色系",new(){["count"]=items.Length,["force"]=force,["concurrency"]=concurrency});job.Cancellation=new();var token=job.Cancellation.Token;using var generateLimit=new SemaphoreSlim(Performance.ThumbnailConcurrency);
   async Task Run(){while(work.TryDequeue(out var item)){token.ThrowIfCancellationRequested();string? temporary=null;try{
    var existing=!force?await Task.Run(()=>Library.CachedPalette(item.Id),token):null;if(existing is not null){skipped++;Settings?.PostMessage(new{type="palette.updated",id=item.Id,palette=existing,cached=true});continue;}
    var thumbnail=Library.PreviewImages.FindActual(item);
    if(thumbnail is null){await generateLimit.WaitAsync(token);try{thumbnail=Library.PreviewImages.FindActual(item);if(thumbnail is null){string data;if(item.Kind=="spine"){using var w=await VideoExportWorker.CreateAsync(this,item,token,hideBlackMasks:WallpaperTools.ThumbnailIgnoreBlackMasks);data=(await w.CallAsync("__ALW__.captureThumbnail()",token)).GetString()!;}else{using var w=await ThumbnailWorker.CreateAsync(this,[item],token);data=await w.CaptureAsync(item,token);}Library.Thumbnails([(item.Id,FitThumbnail(data))]);thumbnail=Library.PreviewImages.FindActual(item)??throw new IOException("实际缩略图生成失败");}}finally{generateLimit.Release();}}
    active++;peak=Math.Max(peak,active);try{
     var decoded=thumbnail;if(Path.GetExtension(thumbnail).Equals(".webp",StringComparison.OrdinalIgnoreCase)){temporary=Path.Combine(Paths.CacheDirectory,"palette",Guid.NewGuid().ToString("N")+".png");Directory.CreateDirectory(Path.GetDirectoryName(temporary)!);await RunVipsAsync(Path.Combine(Paths.RuntimeDirectory,"Vips/bin/vips.exe"),["thumbnail",thumbnail,temporary,"160","--height","160"],token);decoded=temporary;}
     var colors=await Task.Run(()=>ExtractPalette(decoded,token),token);var result=new JsonObject{["colors"]=colors,["createdAt"]=DateTimeOffset.UtcNow.ToString("O"),["thumbnail"]=Path.GetRelativePath(Paths.DataDirectory,thumbnail).Replace('\\','/'),["source"]="actual-thumbnail"};await Task.Run(()=>Library.SetPalette(item.Id,result),token);Settings?.PostMessage(new{type="palette.updated",id=item.Id,palette=result,cached=false});done++;
    }finally{active--;}
   }catch(OperationCanceledException){throw;}catch(Exception e){failed++;LogHostError("palette",e);}finally{if(temporary is not null&&File.Exists(temporary))File.Delete(temporary);}
   ReportTask(job,$"获取色系 {done+failed+skipped}/{items.Length} · 并行 {active}/{concurrency}");await Task.Yield();}}
   await Task.WhenAll(Enumerable.Range(0,Math.Min(concurrency,work.Count)).Select(_=>Run()));job.Result=JsonSerializer.SerializeToNode(new{completed=done,skipped,failed,concurrency,peakConcurrent=peak});job.Progress=$"色系完成 · {done} · 跳过 {skipped} · 失败 {failed}";FinishRecordedTask(job,failed>0?"failed":"completed");}
  }catch(OperationCanceledException){if(job is not null)FinishRecordedTask(job,"cancelled");_palettePending.Clear();_palettePendingAll=false;_palettePendingForce=false;}
  finally{_paletteBusy=false;if(job is not null){job.Cancellation?.Dispose();job.Cancellation=null;}Settings?.PostMessage(new{type="palette.completed",done,skipped,failed});SendLibraryState();if(_palettePendingAll||_palettePending.Count>0){var next=JsonSerializer.SerializeToElement(new{ids=_palettePendingAll?null:_palettePending.ToArray(),force=_palettePendingForce});_palettePendingAll=false;_palettePendingForce=false;_palettePending.Clear();if(next.GetProperty("ids").ValueKind==JsonValueKind.Null)next=JsonSerializer.SerializeToElement(new{force=next.GetProperty("force").GetBoolean()});_ = ComputePalettes(next);}}
 }
 private static JsonArray ExtractPalette(string path,CancellationToken token){
  token.ThrowIfCancellationRequested();var image=new BitmapImage();image.BeginInit();image.CacheOption=BitmapCacheOption.OnLoad;image.DecodePixelWidth=160;image.UriSource=new Uri(path);image.EndInit();var bitmap=new FormatConvertedBitmap(image,PixelFormats.Bgra32,null,0);var bytes=new byte[bitmap.PixelWidth*bitmap.PixelHeight*4];bitmap.CopyPixels(bytes,bitmap.PixelWidth*4,0);
  var bins=new Dictionary<int,(long Weight,long R,long G,long B)>();for(int n=0;n<bytes.Length;n+=4){int alpha=bytes[n+3];if(alpha<16)continue;int r=bytes[n+2],g=bytes[n+1],b=bytes[n],key=(r>>4)*256+(g>>4)*16+(b>>4);var old=bins.GetValueOrDefault(key);bins[key]=(old.Weight+alpha,old.R+r*alpha,old.G+g*alpha,old.B+b*alpha);}
  var selected=new List<(int R,int G,int B)>();foreach(var bin in bins.Values.OrderByDescending(b=>b.Weight)){var c=((int)(bin.R/bin.Weight),(int)(bin.G/bin.Weight),(int)(bin.B/bin.Weight));if(selected.All(s=>Math.Pow(s.R-c.Item1,2)+Math.Pow(s.G-c.Item2,2)+Math.Pow(s.B-c.Item3,2)>1800))selected.Add(c);if(selected.Count==5)break;}
  if(selected.Count==0)throw new IOException("缩略图没有非透明像素");token.ThrowIfCancellationRequested();return new JsonArray(selected.Select(c=>(JsonNode?)JsonValue.Create($"#{c.R:x2}{c.G:x2}{c.B:x2}")).ToArray());
 }
}
