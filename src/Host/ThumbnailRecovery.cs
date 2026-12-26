using System.IO;
using System.Text.Json;
using System.Windows.Media.Imaging;
namespace AzurLaneWallpaper;

public sealed partial class AppRuntime
{
    private readonly Dictionary<string,(bool Force,bool Preserve)> _thumbnailQueue=new();
    private readonly HashSet<string> _thumbnailPriority=new();
    private readonly HashSet<string> _thumbnailActive=new();
    private bool _thumbnailStopped;
    private BackgroundJob? _thumbnailRecord;
    private void QueueThumbnails(IEnumerable<string>? ids=null,bool force=false,bool automatic=false,bool preserveTarget=false)
    {
        if(automatic&&_thumbnailStopped)return;
        if(!automatic)_thumbnailStopped=false;
        var catalog=Library.Snapshot();var requested=ids?.ToHashSet(StringComparer.Ordinal);
        foreach(var item in catalog.Items.Where(i=>i.Valid&&(i.Kind is "picture" or "live2d" or "spine")&&(requested is null||requested.Contains(i.Id)))){
            if(automatic&&item.ActualThumbnailCleared)continue;
            if((!force&&Library.HasThumbnailFile(item))||(preserveTarget&&Library.PreviewImages.FindActual(item,WallpaperTools.ThumbnailFormat)is not null))continue;
            if(_thumbnailActive.Contains(item.Id))continue;
            if(automatic&&_thumbnailQueue.Count>=256&&!_thumbnailQueue.ContainsKey(item.Id))break;
            _thumbnailQueue[item.Id]=(force||_thumbnailQueue.GetValueOrDefault(item.Id).Force,preserveTarget);
            if(requested is not null)_thumbnailPriority.Add(item.Id);
        }
        if(!ThumbnailBusy&&_thumbnailQueue.Count>0)_=DrainThumbnailsAsync();
        else if(!ThumbnailBusy&&!automatic){ThumbnailProgress="本地实际画面已缓存，无需重复生成";ThumbnailState();}
    }
    private static string FitThumbnail(string image){
        const string prefix="data:image/png;base64,";if(!image.StartsWith(prefix))throw new InvalidDataException("缩略图格式无效");
        using var input=new MemoryStream(Convert.FromBase64String(image[prefix.Length..]));var bitmap=BitmapFrame.Create(input,BitmapCreateOptions.None,BitmapCacheOption.OnLoad);
        var visual=new System.Windows.Media.DrawingVisual();var scale=Math.Min(480d/bitmap.PixelWidth,270d/bitmap.PixelHeight);
        using(var context=visual.RenderOpen())context.DrawImage(bitmap,new System.Windows.Rect((480-bitmap.PixelWidth*scale)/2,(270-bitmap.PixelHeight*scale)/2,bitmap.PixelWidth*scale,bitmap.PixelHeight*scale));
        var output=new RenderTargetBitmap(480,270,96,96,System.Windows.Media.PixelFormats.Pbgra32);output.Render(visual);var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(output));using var buffer=new MemoryStream();encoder.Save(buffer);return prefix+Convert.ToBase64String(buffer.ToArray());
    }
    private void ThumbnailState(){if(_thumbnailRecord is not null)ReportTask(_thumbnailRecord,ThumbnailProgress??"");Settings?.PostMessage(new{type="thumbnail.progress",busy=ThumbnailBusy,progress=ThumbnailProgress,pending=_thumbnailQueue.Count});}
    private async Task DrainThumbnailsAsync()
    {
        _thumbnailRecord=BeginRecordedTask("thumbnail","生成本地实际画面",new(){["count"]=_thumbnailQueue.Count,["format"]=WallpaperTools.ThumbnailFormat,["objects"]=System.Text.Json.JsonSerializer.SerializeToNode(Library.Snapshot().Items.Where(i=>_thumbnailQueue.ContainsKey(i.Id)).Select(i=>new{i.Id,i.Name,i.Kind}))});
        ThumbnailBusy=true;using var cancellation=new CancellationTokenSource();_thumbnailCancellation=cancellation;
        var token=cancellation.Token;var completed=0;var failed=0;var failures=new List<string>();
        var items=Library.Snapshot().Items.ToDictionary(i=>i.Id);var ready=new List<(string Id,string Data)>();
        void Flush(){if(ready.Count==0)return;var updated=Library.Thumbnails(ready);ready.Clear();Settings?.PostMessage(new{type="thumbnail.updated",items=updated.Select(i=>new{id=i.Id,hasThumbnail=i.HasThumbnail,thumbnailUrl=i.ThumbnailUrl,thumbnailVersion=i.ThumbnailVersion,durationSeconds=i.DurationSeconds,pictureVariantCount=i.PictureVariantCount})});}
        ThumbnailProgress=$"准备后台预览 · {_thumbnailQueue.Count} 项";ThumbnailState();
        async Task RunWorker(){
            ThumbnailWorker? worker=null;
            try{
                while(!token.IsCancellationRequested&&_thumbnailQueue.Count>0){
                    var id=_thumbnailPriority.FirstOrDefault(_thumbnailQueue.ContainsKey)??_thumbnailQueue.Keys.First();var request=_thumbnailQueue[id];_thumbnailQueue.Remove(id);_thumbnailPriority.Remove(id);_thumbnailActive.Add(id);
                    try{
                        if(!items.TryGetValue(id,out var item)){item=Library.Snapshot().Items.FirstOrDefault(i=>i.Id==id);if(item is null)continue;items[id]=item;}
                        if((!request.Force&&Library.HasThumbnailFile(item))||(request.Preserve&&Library.PreviewImages.FindActual(item,WallpaperTools.ThumbnailFormat)is not null))continue;
                        string image;if(item.Kind=="spine"){
                            using var dynamicWorker=await VideoExportWorker.CreateAsync(this,item,token,hideBlackMasks:WallpaperTools.ThumbnailIgnoreBlackMasks);
                            var result=await dynamicWorker.CallAsync("__ALW__.captureThumbnail()",token);image=result.GetString()??throw new IOException("动态预览为空");
                            var status=await dynamicWorker.CallAsync("__ALW__.getStatus()",token);if(status.TryGetProperty("durationSeconds",out var sec)&&sec.TryGetDouble(out var duration)&&duration>0){item.DurationSeconds=duration;Library.Duration(item.Id,duration);}
                        }else{
                            worker??=await ThumbnailWorker.CreateAsync(this,items.Values.Where(i=>_thumbnailQueue.ContainsKey(i.Id)||_thumbnailActive.Contains(i.Id)).ToArray(),token);
                            image=await worker.CaptureAsync(item,token);
                        }
                        token.ThrowIfCancellationRequested();image=FitThumbnail(image);ready.Add((id,image));completed++;
                        if(ready.Count>=4)Flush();
                    }catch(OperationCanceledException){break;}
                    catch(Exception e){failed++;failures.Add(id+": "+e.Message);Settings?.PostMessage(new{type="thumbnail.failed",id,error=e.Message});worker?.Dispose();worker=null;}
                    finally{_thumbnailActive.Remove(id);}
                    ThumbnailProgress=$"已生成 {completed} · 失败 {failed} · 等待 {_thumbnailQueue.Count}";ThumbnailState();await Task.Yield();
                }
            }finally{worker?.Dispose();}
        }
        try{await Task.WhenAll(Enumerable.Range(0,Performance.ThumbnailConcurrency).Select(_=>RunWorker()));Flush();}
        catch(Exception e){LogHostError("thumbnail-recovery",e);Settings?.PostMessage(new{type="thumbnail.failed",error=e.Message});}
        finally{
            _thumbnailCancellation=null;ThumbnailBusy=false;_thumbnailActive.Clear();
            ThumbnailProgress=token.IsCancellationRequested?$"已停止 · 已生成 {completed}":$"预览完成 · {completed} 张"+(failed>0?$" · {failed} 项失败，可右键重试":"");
            LibraryRevision++;ThumbnailState();if(_thumbnailRecord is{} record){record.Result=new System.Text.Json.Nodes.JsonObject{["completed"]=completed,["failed"]=failed,["errors"]=System.Text.Json.JsonSerializer.SerializeToNode(failures)};FinishRecordedTask(record,token.IsCancellationRequested?"cancelled":failed>0?"failed":"completed",failed>0?string.Join("; ",failures.Take(5)):null);_thumbnailRecord=null;}if(failures.Count>0)LogHostError("thumbnail-recovery",new IOException(string.Join("；",failures.Take(10))));
        }
        if(_thumbnailQueue.Count>0&&!_thumbnailStopped)_=DrainThumbnailsAsync();
    }
}
