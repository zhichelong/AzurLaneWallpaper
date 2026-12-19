using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32;

namespace AzurLaneWallpaper;
public sealed partial class WallpaperLibrary {
 public void SetSuperResolution(string id,string? version)=>Edit(s=>{var i=s.Items.First(x=>x.Id==id);i.SrVersionId=version;SaveItem(i);return true;});
}
public sealed partial class AppRuntime {
 SuperResolutionEngine? _srEngine;SuperResolutionStore? _srStore;
 internal SuperResolutionEngine SrEngine=>_srEngine??=new(Paths.DataDirectory,Paths.FrontendDirectory);
 internal SuperResolutionStore SrStore=>_srStore??=new(Paths.DataDirectory);
 readonly Dictionary<string,int> _srReservations=[];
 sealed class SrLease(Action release):IDisposable{Action? action=release;public void Dispose()=>Interlocked.Exchange(ref action,null)?.Invoke();}
 internal IDisposable ReserveSrVersion(string? id){if(string.IsNullOrEmpty(id))return new SrLease(()=>{});lock(_srReservations)_srReservations[id]=_srReservations.GetValueOrDefault(id)+1;return new SrLease(()=>{lock(_srReservations){if(_srReservations.GetValueOrDefault(id)<=1)_srReservations.Remove(id);else _srReservations[id]--;}});}
 bool SrReserved(string id){lock(_srReservations)return _srReservations.GetValueOrDefault(id)>0;}
 int _srRunning,_srExclusiveWaiting;bool _srExclusive;readonly SemaphoreSlim _srChanged=new(0);
 async Task AcquireSr(CancellationToken ct,bool exclusive=false){
  if(exclusive)_srExclusiveWaiting++;
  try{while(true){ct.ThrowIfCancellationRequested();if(!_srExclusive&&(exclusive?_srRunning==0:_srExclusiveWaiting==0&&_srRunning<Performance.SuperResolutionConcurrency)){_srRunning++;if(exclusive)_srExclusive=true;return;}await _srChanged.WaitAsync(TimeSpan.FromSeconds(1),ct);}}
  finally{if(exclusive)_srExclusiveWaiting--;}
 }
 void ReleaseSr(bool exclusive=false){_srRunning--;if(exclusive)_srExclusive=false;_srChanged.Release();}
 internal bool SrDropTarget{get;private set;}
 List<string> _srExternal=[];
 object SrState(){var versions=SrStore.List();return new{engine=SrEngine.Status(),currentId=CurrentItem?.Id,selectedVersion=CurrentItem?.SrVersionId,external=_srExternal,versions=versions.Select(v=>new{v.Id,v.ItemId,v.Name,v.Kind,v.Scale,v.Model,v.Engine,v.CreatedAt,v.Bytes,count=v.Images.Count,valid=Library.Find(v.ItemId)is{} i&&SrStore.Valid(v,i),active=Library.Find(v.ItemId)?.SrVersionId==v.Id,inUse=SrReserved(v.Id)||Jobs.Any(j=>j.IsActive&&(string?)j.Parameters["srVersion"]==v.Id),path=SrStore.Folder(v)})};}
 void SendSr(){Settings?.PostMessage(new{type="sr.state",state=SrState()});SendExternalPrograms();}
 internal object? SuperResolutionDescriptor(LibraryItem item)=>SrStore.Descriptor(item);
 internal void DecorateSuperResolution(IEnumerable<LibraryItem> items)=>SrStore.Decorate(items);
 void SrProgress(BackgroundJob job,string line){
  if(line.StartsWith('{'))try{var node=JsonNode.Parse(line);var type=(string?)node?["type"];
   if(type=="tile"&&node?["total"] is not null){var fraction=((double?)node["index"]+Math.Min(.99,(double?)node["done"]/(double?)node["total"]??0))/((double?)node["count"]??1);System.Windows.Application.Current.Dispatcher.BeginInvoke((Action)(()=>job.Fraction=fraction));}
   else if(type=="saved"){var fraction=(((double?)node!["index"]??0)+1)/((double?)node["total"]??1);System.Windows.Application.Current.Dispatcher.BeginInvoke((Action)(()=>job.Fraction=fraction));}
line=type switch{"image"=>$"处理 {((int?)node!["index"]??0)+1}/{node["total"]} · {Path.GetFileName((string?)node["file"])}","tile"=>$"AI 推理 · 已完成 {node!["done"]} 块","saved"=>$"已保存 {((int?)node!["index"]??0)+1}/{node["total"]}","error"=>"引擎："+node!["error"],"probe"=>"环境就绪 · "+node!["device"]+" · PyTorch "+node["torch"],_=>line};}catch{}
  var download=System.Text.RegularExpressions.Regex.Match(line,@"^下载 ([\d.]+) / ([\d.]+) MiB");
  if(download.Success&&double.TryParse(download.Groups[1].Value,System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out var done)&&double.TryParse(download.Groups[2].Value,System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out var total)&&total>0)System.Windows.Application.Current.Dispatcher.BeginInvoke((Action)(()=>job.Fraction=Math.Clamp(done/total,0,1)));
  var text=line.Length>1200?line[..1200]:line;System.Windows.Application.Current.Dispatcher.BeginInvoke((Action)(()=>ReportTask(job,text)));
 }
 async Task SrTask(string title,Func<BackgroundJob,CancellationToken,Task> run,JsonObject? parameters=null,bool exclusive=false){
  var job=BeginRecordedTask("super-resolution",title,parameters);job.Status="queued";job.StartedAt=null;job.Progress="等待超分处理器";job.Cancellation=new();PersistTasks();SendTasks(true);
  try{await AcquireSr(job.Cancellation.Token,exclusive);try{job.Status="running";job.StartedAt=DateTimeOffset.Now;SendTasks(true);await run(job,job.Cancellation.Token);FinishRecordedTask(job);}finally{ReleaseSr(exclusive);}}
  catch(OperationCanceledException){job.Progress="已取消，原始资源保持完整";FinishRecordedTask(job,"cancelled");}
  catch(Exception e){job.Result=JsonValue.Create(e.ToString());FinishRecordedTask(job,"failed",e.Message);LogHostError("super-resolution",e);Settings?.PostMessage(new{type="sr.error",error=e.Message});}
  finally{job.Cancellation.Dispose();job.Cancellation=null;SendSr();SendLibraryState();}
 }
 internal void AddSrExternal(IEnumerable<string> paths){try{
  foreach(var path in paths){var full=Path.GetFullPath(path);if(!File.Exists(full)&&!Directory.Exists(full))continue;if(!_srExternal.Contains(full,StringComparer.OrdinalIgnoreCase))_srExternal.Add(full);}
  Settings?.PostMessage(new{type="sr.external.show"});SendSr();
 }catch(Exception e){Settings?.PostMessage(new{type="sr.error",error=e.Message});}}
 async Task<bool> HandleSr(string command,JsonElement input){
  if(!command.StartsWith("sr.",StringComparison.Ordinal))return false;
  try{switch(command){
   case "sr.state":SendSr();break;
   case "sr.route":SrDropTarget=input.GetBoolean();break;
   case "sr.save":SrEngine.Save(input.Deserialize<SrOptions>(WallpaperLibrary.Json)??new());SendSr();break;
   case "sr.browse":{
    var target=input.GetString();var dialog=new OpenFileDialog{Title=target=="model"?"选择 Real-ESRGAN 模型":"选择 Python 或 Real-ESRGAN 程序",Filter=target=="model"?"模型|*.pth;*.param":"程序|*.exe"};if(dialog.ShowDialog(Settings)==true)Settings?.PostMessage(new{type="sr.browsed",target,path=dialog.FileName});break;
   }
   case "sr.modelFolder":{var d=new OpenFolderDialog{Title="选择模型目录"};if(d.ShowDialog(Settings)==true)Settings?.PostMessage(new{type="sr.browsed",target="modelDirectory",path=d.FolderName});break;}
   case "sr.probe":{var o=SuperResolutionEngine.Copy(SrEngine.Options);_ = SrTask("检测 Real-ESRGAN 环境",async(j,ct)=>{await SrEngine.Probe(o,s=>SrProgress(j,s),ct);j.Result=JsonValue.Create(j.Progress);Settings?.PostMessage(new{type="sr.probed",message=j.Progress});});break;}
   case "sr.downloadModel":{var id=input.GetString()!;var o=SuperResolutionEngine.Copy(SrEngine.Options);_ = SrTask("下载超分模型 · "+id,(j,ct)=>SrEngine.DownloadModel(o,id,s=>SrProgress(j,s),ct),exclusive:true);break;}
   case "sr.install":{var engine=input.GetProperty("engine").GetString();var python=input.TryGetProperty("python",out var p)?p.GetString():null;var cpu=input.TryGetProperty("cpu",out var c)&&c.GetBoolean();_ = SrTask("安装 Real-ESRGAN · "+engine,async(j,ct)=>{if(engine=="vulkan")await SrEngine.InstallVulkan(s=>SrProgress(j,s),ct);else await SrEngine.InstallPython(python??"",cpu,s=>SrProgress(j,s),ct);},exclusive:true);break;}
   case "sr.importModel":{var o=SrEngine.Options;var model=SrEngine.Model(o);var d=new OpenFileDialog{Title="导入模型",Filter="模型|*.pth;*.param"};if(d.ShowDialog(Settings)!=true)break;
    var dir=SrEngine.ModelDirectory(o);Directory.CreateDirectory(dir);foreach(var f in model.Files){var source=Path.Combine(Path.GetDirectoryName(d.FileName)!,Path.GetFileNameWithoutExtension(d.FileName)+Path.GetExtension(f));if(!File.Exists(source))throw new FileNotFoundException("缺少模型配套文件："+source);var target=Path.Combine(dir,f);if(!source.Equals(target,StringComparison.OrdinalIgnoreCase))File.Copy(source,target,false);}SendSr();break;
   }
   case "sr.generate":{var id=input.TryGetProperty("itemId",out var v)?v.GetString():CurrentItem?.Id;var item=Library.Find(id)??throw new InvalidDataException("请选择有效的壁纸");var o=SuperResolutionEngine.Copy(SrEngine.Options);SrEngine.Validate(o);var activate=!input.TryGetProperty("activate",out var a)||a.GetBoolean();
    _ = SrTask("生成超分版本 · "+item.Name,async(j,ct)=>{j.ItemId=item.Id;var version=await GenerateSr(item,o,j,ct,true);j.Output=SrStore.Folder(version);j.Result=JsonSerializer.SerializeToNode(new{version.Id,version.Scale,version.Model,count=version.Images.Count});if(activate)await SelectSr(item.Id,version.Id);},JsonSerializer.SerializeToNode(new{itemId=item.Id,options=o})!.AsObject());break;
   }
   case "sr.select":await SelectSr(input.GetProperty("itemId").GetString()!,input.TryGetProperty("version",out var versionValue)?versionValue.GetString():null);break;
   case "sr.delete":{
    var version=SrStore.List().First(v=>v.Id==input.GetString());if(SrReserved(version.Id)||Jobs.Any(j=>j.IsActive&&(string?)j.Parameters["srVersion"]==version.Id))throw new InvalidOperationException("此版本正在导出或切换，请完成或取消任务后再删除");
    if(Library.Find(version.ItemId)?.SrVersionId==version.Id)await SelectSr(version.ItemId,null);SrStore.Delete(version);SendSr();SendLibraryState();break;
   }
   case "sr.removeExtension":{if(Jobs.Any(j=>j.IsActive&&(j.Kind=="super-resolution"||((bool?)j.Parameters["superResolution"]==true||(bool?)j.Parameters["outputUpscale"]==true))))throw new InvalidOperationException("请先完成或取消超分任务");var key=input.GetString();var folder=key switch{"python"=>"python","vulkan"=>"vulkan","models"=>"models",_=>throw new InvalidDataException("扩展目录无效")};var path=SuperResolutionStore.Safe(SrEngine.DirectoryPath,folder);if(Directory.Exists(path))Directory.Delete(path,true);SendSr();break;}
   case "sr.deleteModel":{if(Jobs.Any(j=>j.IsActive&&(j.Kind=="super-resolution"||((bool?)j.Parameters["superResolution"]==true||(bool?)j.Parameters["outputUpscale"]==true))))throw new InvalidOperationException("超分处理中，请稍后再删除模型");var model=SuperResolutionEngine.Models.First(m=>m.Id==input.GetString()&&m.Engine==SrEngine.Options.Engine);var dir=SrEngine.ModelDirectory(SrEngine.Options);if(!Path.GetFullPath(dir).StartsWith(Path.GetFullPath(SrEngine.DirectoryPath)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("外部目录中的模型请手动管理；程序仅删除自己管理的模型");foreach(var f in model.Files){var path=SuperResolutionStore.Safe(dir,f);if(File.Exists(path))File.Delete(path);}SendSr();break;}
   case "sr.open":{var key=input.GetString();var path=key=="extension"?SrEngine.DirectoryPath:key=="versions"?SrStore.DirectoryPath:SrStore.Folder(SrStore.List().First(v=>v.Id==key));Directory.CreateDirectory(path);Process.Start(new ProcessStartInfo(path){UseShellExecute=true});break;}
   case "sr.external.add":{if(input.ValueKind==JsonValueKind.Array)AddSrExternal(input.EnumerateArray().Select(p=>p.GetString()!));else{var d=new OpenFileDialog{Title="选择需要超分的图片",Filter="图片|*.png;*.webp;*.jpg;*.jpeg;*.bmp;*.tif;*.tiff",Multiselect=true};if(d.ShowDialog(Settings)==true)AddSrExternal(d.FileNames);}break;}
   case "sr.external.folder":{var d=new OpenFolderDialog{Title="选择图片文件夹"};if(d.ShowDialog(Settings)==true)AddSrExternal([d.FolderName]);break;}
   case "sr.external.clear":_srExternal.Clear();SendSr();break;
   case "sr.external.run":{var paths=_srExternal.ToArray();var recursive=!input.TryGetProperty("recursive",out var r)||r.GetBoolean();var output=input.GetProperty("output").GetString()??"";var o=SuperResolutionEngine.Copy(SrEngine.Options);SrEngine.Validate(o);if(string.IsNullOrWhiteSpace(output))throw new InvalidDataException("请选择外部图片的输出目录");
    _ = SrTask("外部图片超分",(j,ct)=>ConvertSrExternal(paths,output,recursive,o,j,ct));break;
   }
  }}catch(Exception e){Settings?.PostMessage(new{type="sr.error",error=e.Message});}return true;
 }
 readonly SemaphoreSlim _srSwitchGate=new(1);
 async Task SelectSr(string id,string? version){
  await _srSwitchGate.WaitAsync();try{await SelectSrCore(id,version);}finally{_srSwitchGate.Release();}
 }
 async Task SelectSrCore(string id,string? version){
  var item=Library.Find(id)??throw new InvalidDataException("对象不存在");if(!string.IsNullOrEmpty(version)){var v=SrStore.Find(id,version)??throw new InvalidDataException("超分版本不存在");if(!SrStore.Valid(v,item))throw new InvalidOperationException("原始资源已改变或增强文件缺失，请重新生成此版本");}
  item.SrVersionId=string.IsNullOrEmpty(version)?null:version;
  using var reservation=ReserveSrVersion(item.SrVersionId);
  if(CurrentItem?.Id==id&&Live2D is not null){await Live2D.ApplySuperResolutionAsync(SuperResolutionDescriptor(item));if(CurrentItem?.Id==id)CurrentItem=item;}
  Library.SetSuperResolution(id,item.SrVersionId);SendSr();SendLibraryState();
 }
 async Task<SrVersion> GenerateSr(LibraryItem item,SrOptions o,BackgroundJob job,CancellationToken ct,bool force){
  SrEngine.Validate(o);ReportTask(job,"核对原始贴图和模型…");var modelHash=await SrEngine.ModelHash(o,ct);
  if(!force){var cached=SrStore.List().LastOrDefault(v=>v.ItemId==item.Id&&v.Engine==o.Engine&&v.Model==o.Model&&v.ModelHash==modelHash&&v.Scale==o.Scale&&v.Tile==o.Tile&&v.Alpha==o.Alpha&&SrStore.Valid(v,item)&&SrStore.ReferencesMatch(v,item));if(cached is not null)return cached;}
  var files=await Task.Run(()=>SuperResolutionStore.Discover(item),ct);var version=new SrVersion{ItemId=item.Id,Name=item.Name,Kind=item.Kind,SourceDirectory=item.ResourceDirectory,Model=o.Model,ModelHash=modelHash,Engine=o.Engine,Scale=o.Scale,Tile=o.Tile,Alpha=o.Alpha};
  var stage=Path.Combine(Paths.CacheDirectory,"super-resolution",version.Id);Directory.CreateDirectory(stage);
  try{
   foreach(var file in files){ct.ThrowIfCancellationRequested();var input=SuperResolutionStore.Safe(item.ResourceDirectory,file);var info=new FileInfo(input);var size=SuperResolutionStore.Size(input);version.Images.Add(new(){File=file,Output="images/"+file+".png",Hash=await SuperResolutionStore.Hash(input,ct),Width=size.Width,Height=size.Height,SourceBytes=info.Length,SourceWriteTicks=info.LastWriteTimeUtc.Ticks});}
   // Match the exact runtime upload convention, including modern pma:false pages.
   var pma=await Task.Run(()=>SuperResolutionStore.Premultiplied(item),ct);
   await SrEngine.Process(o,version.Images.Select(i=>(SuperResolutionStore.Safe(item.ResourceDirectory,i.File),SuperResolutionStore.Safe(stage,i.Output),pma.Contains(i.File))),stage,s=>SrProgress(job,s),ct);
   foreach(var image in version.Images){ct.ThrowIfCancellationRequested();var output=SuperResolutionStore.Safe(stage,image.Output);var size=SuperResolutionStore.Size(output);if(size.Width!=image.Width*o.Scale||size.Height!=image.Height*o.Scale)throw new IOException("增强图片尺寸不正确："+image.File);if(await SuperResolutionStore.Hash(SuperResolutionStore.Safe(item.ResourceDirectory,image.File),ct)!=image.Hash)throw new IOException("原始贴图在处理期间已改变，请重新生成");image.Bytes=new FileInfo(output).Length;}
   SrStore.Commit(version,stage);job.Files=version.Images.Select(i=>SuperResolutionStore.Safe(SrStore.Folder(version),i.Output)).ToList();job.Fraction=1;job.Progress=$"超分完成 · {version.Images.Count} 张 · {o.Scale}×";return version;
  }finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
 }
 async Task ConvertSrExternal(string[] paths,string output,bool recursive,SrOptions o,BackgroundJob job,CancellationToken ct){
  output=Path.GetFullPath(output,Paths.BaseDirectory);Directory.CreateDirectory(output);var rows=new List<(string Input,string Output,bool Pma)>();var targets=new HashSet<string>(StringComparer.OrdinalIgnoreCase);var ext=new[]{".png",".webp",".jpg",".jpeg",".bmp",".tif",".tiff"};
  foreach(var path in paths){var directory=Directory.Exists(path);var inputs=directory?Directory.EnumerateFiles(path,"*",new EnumerationOptions{RecurseSubdirectories=recursive,AttributesToSkip=FileAttributes.ReparsePoint}):new[]{path};
   foreach(var f in inputs.Where(f=>ext.Contains(Path.GetExtension(f).ToLowerInvariant()))){var relative=directory?Path.Combine(Path.GetFileName(path),Path.GetRelativePath(path,f)):Path.GetFileName(f);var target=SuperResolutionStore.Safe(output,Path.ChangeExtension(relative,null)+$"_{o.Scale}x.png");if(Path.GetFullPath(f).Equals(target,StringComparison.OrdinalIgnoreCase)||File.Exists(target)||!targets.Add(target))throw new IOException("输出文件已存在或发生重名，请选择空目录："+target);rows.Add((f,target,false));}
  }
  if(rows.Count==0)throw new InvalidDataException("没有找到图片");if(rows.Count>100000)throw new InvalidDataException("外部图片超过100000张，请分批处理");
  var stage=Path.Combine(Paths.CacheDirectory,"super-resolution",job.Id);Directory.CreateDirectory(stage);
  try{
   var staged=rows.Select((r,n)=>(r.Input,Output:Path.Combine(stage,n.ToString("D6")+".png"),Pma:false)).ToArray();
   ReportTask(job,$"处理 {rows.Count} 张外部图片…");await SrEngine.Process(o,staged,stage,line=>SrProgress(job,line),ct);
   for(var n=0;n<rows.Count;n++){
    ct.ThrowIfCancellationRequested();var row=rows[n];var sourceSize=SuperResolutionStore.Size(row.Input);var targetSize=SuperResolutionStore.Size(staged[n].Output);if(targetSize.Width!=sourceSize.Width*o.Scale||targetSize.Height!=sourceSize.Height*o.Scale)throw new IOException("超分输出尺寸不正确");
    Directory.CreateDirectory(Path.GetDirectoryName(row.Output)!);File.Move(staged[n].Output,row.Output);job.Files.Add(row.Output);
   }job.Output=output;job.Fraction=1;job.Progress=$"已完成 {rows.Count} 张图片";
  }finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
 }
 async Task PrepareSrExport(BackgroundJob job){
  if(job.Item is not{} item)return;var enabled=(bool?)job.Parameters["superResolution"]==true;
  if(enabled){var o=job.Parameters["srOptions"]?.Deserialize<SrOptions>(WallpaperLibrary.Json)??SuperResolutionEngine.Copy(SrEngine.Options);ReportTask(job,"等待超分贴图…");await AcquireSr(job.Cancellation!.Token);try{var v=await GenerateSr(item,o,job,job.Cancellation.Token,(bool?)job.Parameters["srRegenerate"]==true);item.SrVersionId=v.Id;job.Parameters["srVersion"]=v.Id;}finally{ReleaseSr();}}
  else if(item.SrVersionId is{} selected){var v=SrStore.Find(item.Id,selected);if(v is null||!SrStore.Valid(v,item))throw new IOException("导出所选超分版本失效，请重新生成或切换原始版本");job.Parameters["srVersion"]=selected;}
 }
}
