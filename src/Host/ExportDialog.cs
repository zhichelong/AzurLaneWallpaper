using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private readonly SemaphoreSlim _dialogReadGate=new(1);
 private async Task ReadExportDialog(JsonElement input){
  var request=input.GetProperty("request").GetString();
  try{
   var id=input.GetProperty("id").GetString();var selected=Library.Find(id)??throw new InvalidDataException("找不到对象");
   if(!selected.Valid)throw new IOException("资源失效，请重新扫描");
   var item=JsonSerializer.Deserialize<LibraryItem>(JsonSerializer.Serialize(selected,WallpaperLibrary.Json),WallpaperLibrary.Json)!;item.Preferences=JsonSerializer.SerializeToElement(EffectivePreferences(item));
   using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(90));await _dialogReadGate.WaitAsync(timeout.Token);
   try{
    using var worker=await VideoExportWorker.CreateAsync(this,item,timeout.Token,applySpineEffects:false);
    if(item.Kind=="live2d"&&CurrentItem?.Id==id&&Live2D is not null){var scene=await Live2D.ExportStateAsync(id!);if(scene is{} snapshot&&snapshot.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState("+snapshot.GetRawText()+",true)",timeout.Token);}
    if(item.Kind=="spine"&&input.TryGetProperty("spineImageAnimation",out var motion)&&motion.ValueKind==JsonValueKind.String)
        await worker.CallAsync("__ALW__.prepareSpinePicture("+motion.GetRawText()+")",timeout.Token);
    var info=await worker.CallAsync(item.Kind=="picture"?"({faces:__ALW__.pictureFaces()})":item.Kind=="live2d"?"({animations:__ALW__.exportPoses(),current:__ALW__.engine.state.idlePoseId,timing:__ALW__.exportTimingInfo()})":"({animations:__ALW__.exportAnimations(),current:__ALW__.getStatus().animation,dimensions:__ALW__.exportSize('native')})",timeout.Token);
    Settings?.PostMessage(new{type="export.dialog.info",request,id,info,currentStateAvailable=CurrentItem?.Id==id});
   }finally{_dialogReadGate.Release();}
  }catch(Exception e){Settings?.PostMessage(new{type="export.dialog.info",request,error=e.Message});}
 }
}
