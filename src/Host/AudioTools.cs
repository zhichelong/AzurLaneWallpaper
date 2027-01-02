using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
internal sealed record AudioToolPlan(string Id,string Mode,string Scope,AudioScan Scan,AudioFileRecord[] Files,string Format,bool Backup,DateTimeOffset CreatedAt);
public sealed partial class AppRuntime
{
 private AudioToolPlan? _audioToolPlan;private BackgroundJob? _audioToolJob;private bool _audioMutationActive;
 private async Task HandleAudioTools(string command,JsonElement value){
  try{
   if(command=="audio.tools.migrate"){await MigrateCharacterAudioAsync();return;}
   if(command=="audio.tools.cancel"){_audioToolJob?.Cancellation?.Cancel();return;}
   if(command=="audio.tools.execute"){
    if(_audioMutationActive)throw new InvalidOperationException("请等资源合并或音频操作完成");
    var plan=_audioToolPlan;if(plan is null||plan.Id!=value.GetProperty("id").GetString()||DateTimeOffset.Now-plan.CreatedAt>TimeSpan.FromMinutes(30))throw new InvalidOperationException("音频计划已过期，请重新统计");
    if(_audioToolJob?.IsActive==true)throw new InvalidOperationException("音频工具正在运行");
    if(VideoBusy||_pictureExportBusy||Online.Jobs.Any(j=>j.Status is "downloading" or "validating"))throw new InvalidOperationException("请等导出或下载任务完成后再修改音频");
    var task=BeginRecordedTask("audio",plan.Mode=="clean"?"清理未关联音频":"转换音频格式",new(){["count"]=plan.Files.Length,["format"]=plan.Format,["backup"]=plan.Backup});task.Cancellation=new();_audioToolJob=task;_audioMutationActive=true;_audioToolPlan=null;SendLive2D(new{type="runtime.command",command="audio.stop"});_=RunAudioPlan(task,plan);return;
   }
   if(_audioToolJob?.IsActive==true)throw new InvalidOperationException("音频工具正在运行");
   var scope=value.TryGetProperty("scope",out var sc)?sc.GetString()??"current":"current";if(scope is not("current"or"all"))throw new InvalidDataException("统计范围无效");
   var all=Library.Snapshot().Items.ToArray();var selected=scope=="all"?all:all.Where(i=>i.Id==CurrentItem?.Id).ToArray();if(selected.Length==0)throw new InvalidOperationException("尚未选择壁纸");
   var job=BeginRecordedTask("audio","统计音频快照");job.Cancellation=new();_audioToolJob=job;
   try{
    var progress=new Progress<(int Done,int Total)>(p=>AudioToolProgress(job,p.Done,p.Total));var scan=await Task.Run(()=>AudioMaintenance.Scan(selected,all,Paths.DataDirectory,(d,t)=>((IProgress<(int,int)>)progress).Report((d,t)),job.Cancellation.Token));
    var includeText=value.TryGetProperty("includeText",out var it)&&it.GetBoolean();var includeUnmapped=value.TryGetProperty("includeUnmapped",out var iu)&&iu.GetBoolean();
    if(command=="audio.tools.scan"){Settings?.PostMessage(new{type="audio.tools.state",summary=AudioMaintenance.Summary(scan,includeText,includeUnmapped),defaultFormat=Defaults.AudioStorageFormat,scope});FinishRecordedTask(job);return;}
    var mode=value.GetProperty("mode").GetString()!;if(mode is not("clean"or"convert"))throw new InvalidDataException("音频操作无效");
    var format=value.TryGetProperty("format",out var f)?f.GetString()??Defaults.AudioStorageFormat:Defaults.AudioStorageFormat;if(!new[]{"wav","ogg","aac","mp3"}.Contains(format))throw new InvalidDataException("目标音频格式无效");
    var sourceFormat=value.TryGetProperty("sourceFormat",out var sf)?sf.GetString()??"all":"all";var origin=value.TryGetProperty("origin",out var og)?og.GetString()??"all":"all";var skip=value.TryGetProperty("skip",out var sk)?sk.EnumerateArray().Select(s=>s.GetString()!).ToHashSet():[];
    var files=scan.Files.Where(f=>(origin=="all"||f.Origin==origin)&&(sourceFormat=="all"||f.Format==sourceFormat)&&!skip.Contains(f.Format)&&(mode=="clean"?f.CanRemove(includeText,includeUnmapped):!f.Shared&&f.Format!=format&&!(format=="aac"&&f.Format=="m4a"))).ToArray();
    _audioToolPlan=new(Guid.NewGuid().ToString("N"),mode,scope,scan,files,format,!value.TryGetProperty("backup",out var bk)||bk.GetBoolean(),DateTimeOffset.Now);
    Settings?.PostMessage(new{type="audio.tools.plan",plan=new{id=_audioToolPlan.Id,mode,format,backup=_audioToolPlan.Backup,count=files.Length,bytes=files.Sum(f=>f.Bytes),files=files.Select(f=>new{f.Path,f.Format,f.Origin,f.Bytes,f.Associated,f.HasText,f.MappingApplicable}),protectedCount=scan.Files.Count(f=>!f.CanRemove(includeText,includeUnmapped)),summary=AudioMaintenance.Summary(scan,includeText,includeUnmapped)}});FinishRecordedTask(job);
   }catch(OperationCanceledException){FinishRecordedTask(job,"cancelled");throw;}catch(Exception e){FinishRecordedTask(job,"failed",e.Message);throw;}finally{job.Cancellation?.Dispose();job.Cancellation=null;}
  }catch(Exception e){Settings?.PostMessage(new{type="audio.tools.error",error=e is OperationCanceledException?"音频操作已取消":e.Message});}
 }
 private void AudioToolProgress(BackgroundJob job,int done,int total){job.Progress=$"音频处理 {done}/{total}";SendTasks();Settings?.PostMessage(new{type="audio.tools.progress",done,total});}
 private async Task RunAudioPlan(BackgroundJob job,AudioToolPlan plan){
  var token=job.Cancellation!.Token;var transaction=Path.Combine(Paths.DataDirectory,"data","audio-backups",job.Id);var replacements=new Dictionary<string,string?>(StringComparer.OrdinalIgnoreCase);var originals=new List<(string Source,string Backup)>();var manifests=new List<(string Source,string Backup)>();var outputs=new List<string>();var committed=false;
  try{
   await Task.Run(()=>{foreach(var f in plan.Files){token.ThrowIfCancellationRequested();var info=new FileInfo(f.Path);if(!info.Exists||info.Length!=f.Bytes||info.LastWriteTimeUtc.Ticks!=f.Stamp||(info.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("音频已改变，请重新生成计划："+f.Path);}foreach(var d in plan.Scan.Documents)if(AudioMaintenance.Hash(d.Path)!=d.Hash)throw new IOException("语音清单已改变，请重新生成计划");},token);
   Directory.CreateDirectory(transaction);
   var concurrency=plan.Mode=="convert"?Performance.AudioConcurrency:1;job.Parameters["concurrency"]=concurrency;
   var completed=0;var gate=new object();IProgress<int> progress=new Progress<int>(n=>AudioToolProgress(job,n,plan.Files.Length));
   using var parallelCancellation=CancellationTokenSource.CreateLinkedTokenSource(token);
   await Parallel.ForEachAsync(Enumerable.Range(0,plan.Files.Length),new ParallelOptions{MaxDegreeOfParallelism=concurrency,CancellationToken=parallelCancellation.Token},async(n,ct)=>{
    try{
    ct.ThrowIfCancellationRequested();var f=plan.Files[n];var backup=Path.Combine(transaction,"originals",n+Path.GetExtension(f.Path));Directory.CreateDirectory(Path.GetDirectoryName(backup)!);File.Copy(f.Path,backup);lock(gate)originals.Add((f.Path,backup));
    if(plan.Mode=="convert"){
     var output=Path.ChangeExtension(f.Path,AudioMaintenance.Extension(plan.Format));if(File.Exists(output))output=Path.Combine(Path.GetDirectoryName(f.Path)!,Path.GetFileNameWithoutExtension(f.Path)+".alw-"+job.Id[..6]+AudioMaintenance.Extension(plan.Format));
     lock(gate){if(File.Exists(output)||outputs.Contains(output,StringComparer.OrdinalIgnoreCase))output=Path.Combine(Path.GetDirectoryName(f.Path)!,Path.GetFileNameWithoutExtension(f.Path)+".alw-"+job.Id[..6]+"-"+n+AudioMaintenance.Extension(plan.Format));if(File.Exists(output))throw new IOException("目标音频已存在："+output);outputs.Add(output);}
     await AudioMaintenance.Transcode(Paths.FfmpegExe,f.Path,output,plan.Format,ct);lock(gate)replacements[f.Path]=output;
    }else lock(gate)replacements[f.Path]=null;
    progress.Report(Interlocked.Increment(ref completed));
    }catch{parallelCancellation.Cancel();throw;}
   });
   foreach(var doc in plan.Scan.Documents){token.ThrowIfCancellationRequested();var backup=Path.Combine(transaction,"manifests",manifests.Count+".json");Directory.CreateDirectory(Path.GetDirectoryName(backup)!);File.Copy(doc.Path,backup);manifests.Add((doc.Path,backup));AudioMaintenance.ReplaceReferences(doc,replacements);}
   // Commit rewritten references only after every selected output decoded.
   foreach(var doc in plan.Scan.Documents)OnlineService.Write(doc.Path,doc.Data);
   token.ThrowIfCancellationRequested();foreach(var f in plan.Files)File.Delete(f.Path);committed=true;
   OnlineService.Write(Path.Combine(transaction,"operation.json"),new{mode=plan.Mode,format=plan.Format,keepBackup=plan.Backup,createdAt=DateTimeOffset.Now,originals=originals.Select(p=>new{source=p.Source,backup=p.Backup}),manifests=manifests.Select(p=>new{source=p.Source,backup=p.Backup}),outputs});
   if(!plan.Backup){foreach(var p in originals.Concat(manifests))File.Delete(p.Backup);}
   job.Output=transaction;job.Result=JsonSerializer.SerializeToNode(new{count=plan.Files.Length,beforeBytes=plan.Files.Sum(f=>f.Bytes),afterBytes=outputs.Sum(p=>new FileInfo(p).Length),backup=plan.Backup,transaction});FinishRecordedTask(job);
   if(CurrentItem is{} current&&Live2D is not null)await Live2D.ReloadAudioAsync(current);
   Settings?.PostMessage(new{type="audio.tools.done",result=job.Result,scope=plan.Scope});
  }catch(Exception e){
   if(!committed){foreach(var pair in manifests)try{File.Copy(pair.Backup,pair.Source,true);}catch{}foreach(var pair in originals)try{if(!File.Exists(pair.Source))File.Copy(pair.Backup,pair.Source);}catch{}foreach(var p in outputs)try{if(File.Exists(p))File.Delete(p);}catch{}}
   FinishRecordedTask(job,e is OperationCanceledException?"cancelled":"failed",e.Message);Settings?.PostMessage(new{type="audio.tools.error",error=e is OperationCanceledException?"音频操作已取消，已回滚未完成更改。":e.Message});
  }finally{_audioMutationActive=false;Online.ScheduleDownloads();job.Cancellation?.Dispose();job.Cancellation=null;}
 }
}
