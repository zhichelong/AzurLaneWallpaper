using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private bool _statisticsBusy;
 private async Task HandleWallpaperStatistics(){
  if(_statisticsBusy)return;_statisticsBusy=true;var task=BeginRecordedTask("statistics","生成壁纸统计快照");
  try{
   FlushUsage();var snapshot=Library.Snapshot();var root=Paths.DataDirectory;var package=Paths.BaseDirectory;var online=Online.Items.Count;
   var result=await Task.Run(()=>{
    bool Downloaded(LibraryItem i){var normalized=Path.GetFullPath(i.ResourceDirectory);return new[]{"downloads","repairs"}.Any(k=>normalized.StartsWith(Path.Combine(root,"data",k)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))||File.Exists(Path.Combine(i.ResourceDirectory,"download-manifest.json"));}
    string? Character(LibraryItem i)=>i.Metadata is{} m&&m.TryGetProperty("identityStatus",out var status)&&status.GetString()=="confirmed"&&m.TryGetProperty("groupId",out var id)?id.ToString():null;
    var known=snapshot.Items.Count(i=>Character(i)is not null);var errors=0;
    (long Bytes,int Files) Size(string dir,Func<string,bool>? include=null){long bytes=0;var files=0;if(!Directory.Exists(dir))return(0,0);var todo=new Stack<string>();todo.Push(dir);while(todo.Count>0){var next=todo.Pop();try{foreach(var entry in Directory.EnumerateFileSystemEntries(next)){try{if((File.GetAttributes(entry)&FileAttributes.ReparsePoint)!=0||include is not null&&!include(entry))continue;if(Directory.Exists(entry))todo.Push(entry);else{bytes+=new FileInfo(entry).Length;files++;}}catch{errors++;}}}catch{errors++;}}return(bytes,files);}
    bool IsInside(string value,string parent)=>Path.GetFullPath(value).Equals(Path.GetFullPath(parent),StringComparison.OrdinalIgnoreCase)||Path.GetFullPath(value).StartsWith(Path.GetFullPath(parent).TrimEnd('\\')+'\\',StringComparison.OrdinalIgnoreCase);
    var program=Size(package,p=>!IsInside(p,root));var cache=Size(Paths.CacheDirectory);var data=Size(root,p=>!IsInside(p,Paths.CacheDirectory));
    var roots=snapshot.Items.Select(i=>Path.GetFullPath(i.ResourceDirectory)).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(p=>p.Length).ToList();var counted=new List<string>();long resourceBytes=0;var resourceFiles=0;foreach(var dir in roots){if(counted.Any(p=>IsInside(dir,p)))continue;counted.Add(dir);var size=Size(dir);resourceBytes+=size.Bytes;resourceFiles+=size.Files;}
    return new{createdAt=DateTimeOffset.Now,total=snapshot.Items.Count,characters=snapshot.Items.Select(Character).Where(s=>s is not null).Distinct().Count(),knownObjects=known,unknownObjects=snapshot.Items.Count-known,seen=snapshot.Items.Count(i=>i.LastViewedAt is not null||i.LastAccess is not null),usageSeconds=snapshot.Items.Sum(i=>i.UsageSeconds),online,types=new[]{"live2d","spine","picture"}.Select(k=>new{kind=k,total=snapshot.Items.Count(i=>i.Kind==k),local=snapshot.Items.Count(i=>i.Kind==k&&!Downloaded(i)),downloaded=snapshot.Items.Count(i=>i.Kind==k&&Downloaded(i))}).ToArray(),storage=new[]{new{key="program",bytes=program.Bytes,files=program.Files},new{key="data",bytes=data.Bytes,files=data.Files},new{key="cache",bytes=cache.Bytes,files=cache.Files},new{key="resources",bytes=resourceBytes,files=resourceFiles}},scanErrors=errors};
   });task.Result=System.Text.Json.JsonSerializer.SerializeToNode(result);ReportTask(task,"统计完成");FinishRecordedTask(task);Settings?.PostMessage(new{type="wallpaper.stats",snapshot=result});
  }catch(Exception e){FinishRecordedTask(task,"failed",e.Message);Settings?.PostMessage(new{type="wallpaper.stats.error",error=e.Message});}finally{_statisticsBusy=false;}
 }
 private async Task ConvertNetworkPreviews(JsonElement options){
  var overwrite=options.GetProperty("overwrite").GetBoolean();var preserve=options.GetProperty("preserveTarget").GetBoolean();var converted=0;var skipped=0;var failed=0;var task=BeginRecordedTask("thumbnail","转换网络缩略图",new(){["format"]=WallpaperTools.ThumbnailFormat,["overwrite"]=overwrite,["preserveTarget"]=preserve});
  foreach(var item in Library.Snapshot().Items){var source=Library.PreviewImages.FindNetwork(item);var target=Library.PreviewImages.NetworkPath(item);if(source is null||!overwrite||preserve&&PreviewImages.Exists(target)){skipped++;continue;}
   try{var temp=Path.Combine(Paths.CacheDirectory,"preview-convert",Guid.NewGuid().ToString("N")+".png");Directory.CreateDirectory(Path.GetDirectoryName(temp)!);try{await RunVipsAsync(Path.Combine(Paths.RuntimeDirectory,"Vips","bin","vips.exe"),["copy",source,temp],CancellationToken.None);Library.PreviewImages.Write(await File.ReadAllBytesAsync(temp),target);PreviewImages.RemoveOtherFormats(target,new[]{Library.PreviewImages.NetworkPath(item,"png"),Library.PreviewImages.NetworkPath(item,"webp")});converted++;}finally{if(File.Exists(temp))File.Delete(temp);}}catch{failed++;}
  }task.Result=System.Text.Json.JsonSerializer.SerializeToNode(new{converted,skipped,failed});ReportTask(task,$"已转换 {converted} · 跳过 {skipped}");FinishRecordedTask(task,failed>0?"failed":"completed",failed>0?"部分转换失败，原图保留":null);SendLibraryState();Settings?.PostMessage(new{type="network.preview.converted",converted,skipped,error=failed>0?$"{failed} 项转换失败，原图保留":null});
 }
}
