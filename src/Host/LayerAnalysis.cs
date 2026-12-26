using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private BackgroundJob? _layerAnalysisJob;
 private string LayerAnalysisFile(LibraryItem item,string method)=>Path.Combine(Paths.CacheDirectory,"layer-analysis",item.Id,method+".json");
 private string LayerAnalysisSignature(LibraryItem item){
  var files=Directory.EnumerateFiles(item.ResourceDirectory,"*",SearchOption.AllDirectories).Where(p=>new[]{".png",".webp",".moc3",".skel",".atlas",".json"}.Contains(Path.GetExtension(p).ToLowerInvariant())&&!p.Contains(Path.DirectorySeparatorChar+"audio"+Path.DirectorySeparatorChar)).OrderBy(p=>p);
  var variant=item.Preferences is{} prefs&&prefs.TryGetProperty("variant",out var v)?v.ToString():item.DefaultVariant;
  var text="analysis-v1|"+item.ResourceRevision+"|"+variant+"|"+string.Join('|',files.Select(p=>{var f=new FileInfo(p);return p+":"+f.Length+":"+f.LastWriteTimeUtc.Ticks;}));
  // User camera/hiding changes do not invalidate intrinsic geometry/UV scores.
  return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
 }
 public void LayerAnalysisProgress(JsonElement message){
  if(_layerAnalysisJob is not{} job||message.GetProperty("request").GetString()!=job.Id)return;
  var done=message.GetProperty("done").GetInt32();var total=message.GetProperty("total").GetInt32();job.Parameters["done"]=done;job.Parameters["total"]=total;job.Progress=$"分析贴图 {done}/{total}";SendTasks();Settings?.PostMessage(new{type="layer.analysis.progress",itemId=job.ItemId,method=job.Parameters["method"]?.ToString(),done,total});
 }
 private async Task HandleLayerAnalysis(string command,JsonElement value){
  try{
   if(command=="layer.analysis.cancel"){_layerAnalysisJob?.Cancellation?.Cancel();return;}
   var id=value.TryGetProperty("id",out var v)?v.GetString():CurrentItem?.Id;var source=Library.Find(id)??throw new InvalidDataException("找不到对象");
   if(source.Kind is not("live2d"or"spine"))throw new InvalidDataException("当前类型不支持背景识别");
   var signature=await Task.Run(()=>LayerAnalysisSignature(source));
   var records=new JsonObject();foreach(var m in new[]{"overlap","pixels","points","manual"}){var record=OnlineService.ReadObject(LayerAnalysisFile(source,m));if((string?)record?["signature"]==signature)records[m]=record;}
   if(command=="layer.analysis.manual"){
    var rows=value.GetProperty("rows");var points=value.GetProperty("points");if(rows.GetArrayLength()>10000||points.GetArrayLength()>100)throw new InvalidDataException("手动取点数量无效");
    var record=new JsonObject{["method"]="manual",["rows"]=JsonNode.Parse(rows.GetRawText()),["points"]=JsonNode.Parse(points.GetRawText()),["createdAt"]=DateTimeOffset.Now,["signature"]=signature,["selected"]=rows.GetArrayLength()>0?rows[0].GetProperty("id").GetString():null};OnlineService.Write(LayerAnalysisFile(source,"manual"),record);records["manual"]=record;Settings?.PostMessage(new{type="layer.analysis.state",itemId=id,records});return;
   }
   if(command=="layer.analysis.state"){Settings?.PostMessage(new{type="layer.analysis.state",itemId=id,records,busy=_layerAnalysisJob is{IsActive:true} active&&active.ItemId==id?new{done=(int?)active.Parameters["done"]??0,total=(int?)active.Parameters["total"]??0}:null});return;}
   var method=value.GetProperty("method").GetString()!;if(!new[]{"overlap","pixels","points","manual"}.Contains(method))throw new InvalidDataException("分析方式无效");
   if(command=="layer.analysis.select"){
    var record=records[method]as JsonObject??throw new InvalidDataException("请先计算贴图数据");var selected=value.GetProperty("selected").GetString();
    if(record["rows"]is not JsonArray rows||!rows.Any(r=>(string?)r?["id"]==selected))throw new InvalidDataException("识别候选已改变");record["selected"]=selected;OnlineService.Write(LayerAnalysisFile(source,method),record);Settings?.PostMessage(new{type="layer.analysis.state",itemId=id,records});return;
   }
   if(_layerAnalysisJob?.IsActive==true)throw new InvalidOperationException("已有贴图分析正在运行");
   var item=source.Copy();item.Preferences=JsonSerializer.SerializeToElement(EffectivePreferences(item));var scene=CurrentItem?.Id==id&&Live2D is not null?await Live2D.ExportStateAsync(id):null;
   var count=value.TryGetProperty("pointCount",out var pc)?pc.GetInt32():5;if(count<1||count>100)throw new InvalidDataException("取点数量须为1–100");
   var job=BeginRecordedTask("analysis",method=="overlap"?"背景识别 · 重合分数":method=="points"?"背景识别 · 随机取点":"背景识别 · 可见像素",new(){["method"]=method,["pointCount"]=count});job.ItemId=id;job.Cancellation=new();_layerAnalysisJob=job;
   _=RunLayerAnalysis(item,job,signature,scene);
  }catch(Exception e){Settings?.PostMessage(new{type="layer.analysis.error",error=e.Message});}
 }
 private async Task RunLayerAnalysis(LibraryItem item,BackgroundJob job,string signature,JsonElement? scene){
  try{
   using var worker=await VideoExportWorker.CreateAsync(this,item,job.Cancellation!.Token,applySpineEffects:false);
   if(scene is{} saved&&saved.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState("+saved.GetRawText()+",true)",job.Cancellation.Token);
   await worker.CallAsync(item.Kind=="live2d"?"__ALW__.prepareExport(__ALW__.engine.state.idlePoseId,{keepEntrance:false}).then(()=>__ALW__.renderOnce())":"__ALW__.prepareExport(__ALW__.getStatus().animation)",job.Cancellation.Token);
   if(item.Kind=="live2d"&&scene is{} interactive&&interactive.ValueKind==JsonValueKind.Object){var values=JsonNode.Parse(interactive.GetRawText())!.AsObject();values.Remove("idle");await worker.CallAsync("__ALW__.restoreExportState("+values.ToJsonString()+",true).then(()=>__ALW__.renderOnce())",job.Cancellation.Token);}
   var method=(string)job.Parameters["method"]!;var data=await worker.CallAsync("__ALW__.analyzeLayers("+JsonSerializer.Serialize(method)+","+JsonSerializer.Serialize(job.Id)+","+job.Parameters.ToJsonString()+")",job.Cancellation.Token,1800);
   var record=JsonNode.Parse(data.GetRawText())!.AsObject();record["signature"]=signature;record["selected"]=(record["rows"]as JsonArray)?.FirstOrDefault()?["id"]?.DeepClone();record["scene"]=scene is{} s?JsonNode.Parse(s.GetRawText()):null;
   OnlineService.Write(LayerAnalysisFile(item,method),record);job.Output=LayerAnalysisFile(item,method);FinishRecordedTask(job);Settings?.PostMessage(new{type="layer.analysis.result",itemId=item.Id,method,record});
  }catch(OperationCanceledException){FinishRecordedTask(job,"cancelled");Settings?.PostMessage(new{type="layer.analysis.error",error="贴图分析已取消"});}
  catch(Exception e){FinishRecordedTask(job,"failed",e.Message);Settings?.PostMessage(new{type="layer.analysis.error",error=e.Message});}
  finally{job.Cancellation?.Dispose();job.Cancellation=null;}
 }
}
