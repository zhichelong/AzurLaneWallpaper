using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
namespace AzurLaneWallpaper;

public sealed class BackgroundJob
{
 public string Id{get;set;}=Guid.NewGuid().ToString("N");
 public string Kind{get;set;}="video";
 public string Title{get;set;}="";
 [JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)]
 public Dictionary<string,string>? LocalizedTitles{get;set;}
 public string? ItemId{get;set;}
 public string Status{get;set;}="queued";
 public string Progress{get;set;}="等待开始";
 public double? Fraction{get;set;}
 public string? Error{get;set;}
 public string? Output{get;set;}
 public List<string> Files{get;set;}=[];
 public DateTimeOffset CreatedAt{get;set;}=DateTimeOffset.Now;
 public DateTimeOffset? StartedAt{get;set;}
 public DateTimeOffset? FinishedAt{get;set;}
 public LibraryItem? Item{get;set;}
 public JsonObject Parameters{get;set;}=new();
 public JsonElement? Scene{get;set;}
 public JsonNode? Result{get;set;}
 [JsonIgnore]public CancellationTokenSource? Cancellation{get;set;}
 [JsonIgnore]public bool IsActive=>Status is "queued" or "running";
}
public sealed partial class AppRuntime
{
 private List<BackgroundJob>? _jobs;
 private bool _tasksStopping;
 private long _lastTaskPush;
 private string _lastTaskLifecycle="";
 private List<BackgroundJob> Jobs=>_jobs??=LoadTaskHistory();
 private List<BackgroundJob> LoadTaskHistory(){
  var file=Path.Combine(Paths.DataDirectory,"tasks","history.json");
  try{var jobs=File.Exists(file)?JsonSerializer.Deserialize<List<BackgroundJob>>(File.ReadAllText(file),WallpaperLibrary.Json)??[]:[];
   foreach(var j in jobs)if(j.Status is "running" or "queued"){j.Status="interrupted";j.Progress="上次退出时中断，可在任务详情中重新加入队列";j.FinishedAt=DateTimeOffset.Now;}return jobs;
  }catch(Exception e){LogHostError("task-history",e);return [];}
 }
 private void PersistTasks(){
  var ended=Jobs.Where(j=>!j.IsActive).OrderByDescending(j=>j.CreatedAt).Skip(Performance.TaskHistoryLimit).ToArray();foreach(var job in ended)Jobs.Remove(job);
  OnlineService.Write(Path.Combine(Paths.DataDirectory,"tasks","history.json"),Jobs);
 }
 private object JobSummary(BackgroundJob j)=>new{j.Id,j.Kind,j.Title,j.LocalizedTitles,j.ItemId,j.Status,j.Progress,j.Fraction,j.Error,j.Output,webPreview=CanPreviewWebWallpaper(j),j.CreatedAt,j.StartedAt,j.FinishedAt,fileCount=j.Files.Count,cancellable=(j.Kind is "video" or "image")&&j.Item is not null||j.Kind is "audio" or "analysis" or "palette" or "super-resolution"||j==_thumbnailRecord||j==_networkPreviewRecord,retryable=(j.Kind is "video" or "image")&&j.Item is not null};
 private IEnumerable<object> TaskSummaries()=>Jobs.Select(JobSummary).Concat(Online.Jobs.Select(j=>(object)new{id="download:"+j.Id,kind="download",title=j.Title,key=j.Plan.Key,libraryId=j.LibraryId,itemId=j.LibraryId,status=j.Status,progress=$"{j.CompletedFiles}/{j.TotalFiles} · {j.DownloadedBytes/1048576d:F1} MiB",error=j.Error,output=j.Status=="completed"?j.Plan.Destination:null,createdAt=j.CreatedAt,startedAt=(DateTimeOffset?)null,finishedAt=(DateTimeOffset?)null,fileCount=j.CompletedFiles}));
 private void SendTasks(bool force=false){var now=Environment.TickCount64;var lifecycle=string.Join('|',Jobs.Select(j=>j.Id+":"+j.Status).Concat(Online.Jobs.Select(j=>"download:"+j.Id+":"+j.Status)));if(!force&&lifecycle==_lastTaskLifecycle&&now-_lastTaskPush<300)return;_lastTaskLifecycle=lifecycle;_lastTaskPush=now;Settings?.PostMessage(new{type="tasks.state",items=TaskSummaries(),performance=Performance});}
 private BackgroundJob BeginRecordedTask(string kind,string title,JsonObject? parameters=null){var j=new BackgroundJob{Kind=kind,Title=title,Status="running",StartedAt=DateTimeOffset.Now,Parameters=parameters??new()};Jobs.Add(j);PersistTasks();SendTasks(true);return j;}
 private void ReportTask(BackgroundJob job,string text){job.Progress=text;SendTasks();}
 private void FinishRecordedTask(BackgroundJob job,string status="completed",string? error=null){job.Status=status;job.Error=error;job.FinishedAt=DateTimeOffset.Now;if(error is not null)job.Progress=error;PersistTasks();SendTasks(true);}
 private async Task QueueExport(JsonElement input,bool video){
  if(_audioMutationActive)throw new InvalidOperationException("请等音频转换或清理完成后再导出");
  var parameters=JsonNode.Parse(input.GetRawText())?.AsObject()??throw new InvalidDataException("导出参数为空");
  if(video){var framing=(string?)parameters["frameMode"]??"visible";if(!new[]{"visible","canvas","layer"}.Contains(framing))throw new InvalidDataException("导出画幅方式无效");if(framing=="layer"&&string.IsNullOrWhiteSpace((string?)parameters["frameLayer"]))throw new InvalidDataException("请输入用于画幅的贴图名称或编号");parameters["frameMode"]=framing;}
  var id=(string?)parameters["itemId"]??CurrentItem?.Id??throw new InvalidOperationException("尚未选择壁纸");
  var source=Library.Find(id)??throw new InvalidDataException("壁纸不存在");
  if(!source.Valid||!File.Exists(source.EntryFile))throw new InvalidDataException("资源失效，请重新扫描");
  if((string?)parameters["target"]=="lively"){RequireLively();if(video!=(source.Kind!="picture"))throw new InvalidDataException("Lively 图片对象须生成图片，动态对象须生成视频");parameters["allFaces"]=false;if(source.Kind=="live2d")parameters["keepEntrance"]??=false;}
  if(video?source.Kind is not ("live2d" or "spine"):source.Kind is not ("picture" or "spine" or "live2d"))throw new InvalidDataException("当前对象不支持此导出类型");
  if(video&&source.Kind=="live2d")parameters["applyCurrentState"]??=Defaults.VideoCurrentState;
  var item=source.Copy();
  if((bool?)parameters["outputUpscale"]==true){if(video)throw new InvalidDataException("成图放大仅适用于图片导出");if((bool?)parameters["superResolution"]==true)throw new InvalidDataException("请选择贴图超分或成图放大中的一种方式");var o=SuperResolutionEngine.Copy(SrEngine.Options);SrEngine.Validate(o);parameters["srOptions"]=JsonSerializer.SerializeToNode(o,WallpaperLibrary.Json);item.SrVersionId=null;}
  if((bool?)parameters["superResolution"]==true){SrEngine.Validate(SrEngine.Options);parameters["srOptions"]=JsonSerializer.SerializeToNode(SuperResolutionEngine.Copy(SrEngine.Options),WallpaperLibrary.Json);parameters["srRegenerate"]=!string.IsNullOrEmpty(item.SrVersionId);}
  if(item.SrVersionId is{} srVersion)parameters["srVersion"]=srVersion;
  using var srReservation=ReserveSrVersion(item.SrVersionId);
  var preferences=EffectivePreferences(item);
  if(source.Kind=="spine"){
   var effects=(bool?)parameters["applySpineEffects"]??(bool?)preferences["spineEffects"]??true;
   parameters["applySpineEffects"]=effects;
   preferences["spineEffects"]=effects;
  }
  item.Preferences=JsonSerializer.SerializeToElement(preferences,WallpaperLibrary.Json);
  var background=parameters["background"]?.Deserialize<ExportBackgroundOptions>(WallpaperLibrary.Json)??new();background.Validate();if(background.Colors.Length==0&&Library.CachedPalette(id)?["colors"]is JsonArray colors)background.Colors=colors.Select(c=>c!.ToString()).ToArray();parameters["background"]=JsonSerializer.SerializeToNode(background,WallpaperLibrary.Json);
  // Capture only the matching foreground object. Other objects use their saved preferences.
  JsonElement? scene=CurrentItem?.Id==id&&Live2D is not null?await Live2D.ExportStateAsync(id):null;
  if(!parameters.ContainsKey("resolution"))parameters["resolution"]=video?Defaults.VideoResolution:Defaults.ImageResolution;
  if(!parameters.ContainsKey("outputDirectory")||string.IsNullOrWhiteSpace((string?)parameters["outputDirectory"]))parameters["outputDirectory"]=ResolveExportDirectory(null,video);
  if(video){parameters["codec"]??=Defaults.VideoCodec;parameters["fps"]??=Defaults.VideoFps;parameters["quality"]??=Defaults.VideoQuality;parameters["rateMode"]??=Defaults.VideoRateMode;parameters["bitrateMbps"]??=Defaults.VideoBitrateMbps;parameters["preset"]??=Defaults.VideoPreset;
   parameters["encoderThreads"]=Performance.EncoderThreads;parameters["keepEntrance"]??=Defaults.VideoKeepEntrance;
  }else{parameters["format"]??="png";parameters["quality"]??=Defaults.PictureQuality;parameters["compression"]??=Defaults.PictureCompression;parameters["lossless"]??=Defaults.PictureLossless;}
  parameters["namingOptions"]=JsonSerializer.SerializeToNode(Defaults.Naming,WallpaperLibrary.Json);
  parameters["namingCreatedAt"]??=DateTimeOffset.Now.ToString("O");parameters["namingSeed"]??=Guid.NewGuid().ToString("N");parameters["namingLanguage"]??=InterfaceLanguage;
  ResolveOutputName(item,JsonSerializer.SerializeToElement(parameters)); // Validate before queueing.
  var job=new BackgroundJob{Kind=video?"video":"image",Title=source.Notes.GetValueOrDefault("title",source.Metadata is{} m&&m.TryGetProperty("displayName",out var title)?title.GetString()??source.Name:source.Name),ItemId=id,Item=item,Parameters=parameters,Scene=scene?.Clone()};
  if(parameters.ContainsKey("previewRequest"))job.Title="视频预览 · "+job.Title;
  if(Jobs.Count(j=>j.IsActive)>500)throw new InvalidDataException("等待任务过多，请先完成或取消部分任务");
  Jobs.Add(job);PersistTasks();Settings?.PostMessage(new{type="export.queued",job=JobSummary(job)});SendTasks(true);PumpExports();
 }
 private void PumpExports(){if(_tasksStopping)return;
  foreach(var kind in new[]{"video","image"}){
   var limit=kind=="video"?Performance.VideoConcurrency:Performance.ImageConcurrency;
   while(Jobs.Count(j=>j.Kind==kind&&j.Status=="running")<limit){var job=Jobs.FirstOrDefault(j=>j.Kind==kind&&j.Status=="queued");if(job is null)break;job.Status="running";job.StartedAt=DateTimeOffset.Now;job.FinishedAt=null;job.Progress="准备后台模型";job.Cancellation=new();PersistTasks();SendTasks(true);_ = RunExport(job);}
  }SendExportState();
 }
 private async Task RunExport(BackgroundJob job){
  try{
   if(job.Item is null)throw new InvalidDataException("任务没有对象快照");
   if(!File.Exists(job.Item.EntryFile))throw new FileNotFoundException("任务资源已移动或删除");
   await PrepareSrExport(job);
   var lively=(string?)job.Parameters["target"]=="lively";
   if(!lively||job.Output is null||!File.Exists(job.Output)){if(job.Kind=="video")await ExportVideoAsync(job);else await ExportPictureAsync(job);}
   if(lively)await SendExportToLively(job);
   FinishRecordedTask(job,"completed");
  }catch(OperationCanceledException){job.Progress="已取消，已完成文件保留";FinishRecordedTask(job,"cancelled");}
  catch(Exception e){FinishRecordedTask(job,"failed",e.Message);LogHostError("export-task",e);}
  finally{
   job.Cancellation?.Dispose();job.Cancellation=null;
   if(job.Kind=="video"){if(!job.Parameters.ContainsKey("previewRequest")){VideoError=job.Error;VideoPath=job.Status=="completed"?job.Output:null;}VideoProgress=job.Progress;
    if((string?)job.Parameters["previewRequest"]is{} request){var url=job.Status=="completed"&&job.Output is{} file?"https://index.local/"+string.Join('/',Path.GetRelativePath(Paths.DataDirectory,file).Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString)):null;Settings?.PostMessage(new{type="export.preview",request,itemId=job.ItemId,error=job.Error,url,result=job.Result});}
   }
   else Settings?.PostMessage(new{type="picture.export.status",taskId=job.Id,itemId=job.ItemId,busy=false,error=job.Error,path=job.Output,files=job.Files,progress=job.Progress});
   PersistTasks();SendTasks(true);SendExportState();PumpExports();
  }
 }
 private void CancelExportKind(string kind){foreach(var j in Jobs.Where(j=>j.Kind==kind&&j.IsActive).ToArray())CancelJob(j);}
 private void CancelJob(BackgroundJob job){if(job.Kind=="super-resolution"){job.Cancellation?.Cancel();return;}if(job.Status=="queued"){job.Progress="已取消";FinishRecordedTask(job,"cancelled");}else job.Cancellation?.Cancel();SendTasks(true);}
 private void StopTaskQueue(){_tasksStopping=true;foreach(var job in Jobs.Where(j=>j.IsActive)){job.Cancellation?.Cancel();job.Status="interrupted";job.Progress="退出时中断，可重新加入队列";job.FinishedAt=DateTimeOffset.Now;}PersistTasks();}
 private readonly HashSet<string> _exportReservations=new(StringComparer.OrdinalIgnoreCase);
 private string ReserveExport(string directory,string stem,string extension,bool folder=false){for(var i=0;;i++){var path=UniqueExport(directory,stem+(i==0?"":"_"+i),extension,folder);if(_exportReservations.Add(Path.GetFullPath(path)))return path;}}
 private void ReleaseExport(string file)=>_exportReservations.Remove(Path.GetFullPath(file));
 private bool HandleTaskCommand(string command,JsonElement value){
  if(!command.StartsWith("tasks.",StringComparison.Ordinal))return false;
  try{
   if(command=="tasks.state"){SendTasks(true);return true;}
   if(command=="tasks.clear"){Jobs.RemoveAll(j=>!j.IsActive);PersistTasks();SendTasks(true);return true;}
   var id=value.GetProperty("id").GetString()??"";
   if(id.StartsWith("download:")){var download=Online.Jobs.First(j=>j.Id==id[9..]);if(command=="tasks.detail")Settings?.PostMessage(new{type="tasks.detail",job=new{id,kind="download",title=download.Title,key=download.Plan.Key,libraryId=download.LibraryId,status=download.Status,progress=download.CurrentFile,error=download.Error,output=download.Plan.Destination,createdAt=download.CreatedAt,parameters=download.Plan,files=download.Plan.Files.Select(f=>f.Relative)}});else if(command=="tasks.cancel")Online.Control(download.Id,"cancel");else if(command=="tasks.retry")Online.Control(download.Id,"retry");SendTasks(true);return true;}
   var job=Jobs.First(j=>j.Id==id);
   if(command=="tasks.detail")Settings?.PostMessage(new{type="tasks.detail",job=new{job.Id,job.Kind,job.Title,job.LocalizedTitles,job.ItemId,job.Status,job.Progress,job.Error,job.Output,job.Files,job.CreatedAt,job.StartedAt,job.FinishedAt,parameters=job.Parameters,resource=job.Item?.ResourceDirectory,result=job.Result}});
   else if(command=="tasks.cancel"){if(job.Kind=="thumbnail"){_thumbnailStopped=true;_thumbnailQueue.Clear();_thumbnailPriority.Clear();_thumbnailCancellation?.Cancel();}else if(job.Kind=="network-preview"){_networkPreviewPaused=true;_networkPreviews.Clear();_networkPreviewCancellation?.Cancel();}else CancelJob(job);}
   else if(command=="tasks.retry"&&job.Item is not null&&(job.Kind is "video" or "image")&&!job.IsActive){job.Status="queued";job.Error=null;job.FinishedAt=null;if((string?)job.Parameters["target"]!="lively"||!File.Exists(job.Output)){job.Output=null;job.Files.Clear();}job.Progress="等待重试";PersistTasks();PumpExports();}
   else if(command=="tasks.previewWeb"&&CanPreviewWebWallpaper(job))PreviewWebWallpaper(job.Output!);
   else if(command=="tasks.openOutput"&&job.Output is{} path&&Directory.Exists(Path.GetDirectoryName(path))){var folder=Directory.Exists(path)?path:Path.GetDirectoryName(path)!;Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});}
  }catch(Exception e){Settings?.PostMessage(new{type="tasks.error",error=e.Message});}return true;
 }
}
