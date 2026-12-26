using System.IO;
using System.Net;
using System.Net.Http;
namespace AzurLaneWallpaper;
public sealed class DownloadSourceAttempt
{
    public string Server{get;set;}="";public string Phase{get;set;}="";public string Error{get;set;}="";
}
public sealed partial class OnlineService
{
    public Func<DownloadDefaults> DownloadSettings{get;set;}=()=>new();
    private static bool SourceFailure(Exception e)=>e is HttpRequestException or TaskCanceledException;
    private IEnumerable<string> SourceOrder(string key,string preferred,bool fallback)=>SourceOrder(preferred,fallback,Find(key).Servers);
    private static IEnumerable<string> SourceOrder(string preferred,bool fallback,IEnumerable<string> available)=>
        new[]{preferred}.Concat(fallback?DownloadDefaults.Servers:[]).Distinct().Where(available.Contains);
    private static string SourceError(Exception e)=>e is HttpRequestException {StatusCode:{} status}?$"HTTP {(int)status}":e is TaskCanceledException?"请求超时":e.Message;
    private static void DescribeFallback(DownloadPlan plan){
        if(plan.SourceAttempts.Count>0)plan.Warning=(plan.Warning+" 自动切换来源："+string.Join(" → ",plan.SourceAttempts.Select(a=>$"{a.Server}（{a.Error}）").Append(plan.Server))+"。整套资源使用 "+plan.Server+" 清单，版本内容可能与原来源不同。").Trim();
    }
    private async Task<DownloadPlan> BuildPlanAsync(string key,string server,bool voice,string[] languages,string? voiceServer=null,int voiceVariant=1,bool refresh=false,bool? autoFallback=null)
    {
        if(!new[]{"JP","CN","EN"}.Contains(server))throw new InvalidDataException("下载服务器无效");
        var enabled=autoFallback??DownloadSettings().AutoFallback;var attempts=new List<DownloadSourceAttempt>();
        if(enabled&&!Find(key).Servers.Contains(server))attempts.Add(new(){Server=server,Phase="plan",Error="目录中无此服务器版本"});
        foreach(var candidate in SourceOrder(key,server,enabled)){
            try{
                var plan=await BuildServerPlanAsync(key,candidate,voice,languages,voiceServer,voiceVariant,refresh);plan.RequestedServer=server;plan.AutoFallback=enabled;plan.SourceAttempts=attempts;DescribeFallback(plan);return plan;
            }catch(Exception e)when(SourceFailure(e)){
                attempts.Add(new(){Server=candidate,Phase="plan",Error=SourceError(e)});
            }
        }
        throw new HttpRequestException("资源来源均不可用："+(attempts.Count>0?string.Join("；",attempts.Select(a=>a.Server+" "+a.Error)):"该资源没有所选服务器版本"));
    }
    private async Task InstallWithFallbackAsync(DownloadJob job,CancellationToken token)
    {
        while(true){
            try{await InstallAsync(job,token);return;}
            catch(Exception e)when(SourceFailure(e)&&!token.IsCancellationRequested&&job.Plan.AutoFallback&&job.Plan.Mode!="supplement"){
                var old=job.Plan;var attempts=old.SourceAttempts.ToList();attempts.Add(new(){Server=old.Server,Phase="download",Error=SourceError(e)});
                DownloadPlan? replacement=null;
                foreach(var server in SourceOrder(old.Key,old.RequestedServer??old.Server,true).Where(s=>attempts.All(a=>a.Server!=s))){
                    token.ThrowIfCancellationRequested();
                    try{replacement=await BuildServerPlanAsync(old.Key,server,old.Voice,old.Languages,old.VoiceFollowsServer?null:old.VoiceServer,old.VoiceVariant,refresh:old.ForceDownload);break;}
                    catch(Exception failure)when(SourceFailure(failure)){attempts.Add(new(){Server=server,Phase="plan",Error=SourceError(failure)});}
                }
                if(replacement is null)throw new HttpRequestException("资源来源均不可用："+string.Join("；",attempts.Select(a=>a.Server+" "+a.Error)),e);
                replacement.RequestedServer=old.RequestedServer??old.Server;replacement.AutoFallback=true;replacement.SourceAttempts=attempts;replacement.Mode=old.Mode;replacement.ForceDownload=old.ForceDownload;replacement.ReplaceItemId=old.ReplaceItemId;replacement.TargetPath=old.TargetPath;
                if(old.ReplaceItemId is {} id)replacement.Destination=RepairDestination(old.Key,old.TargetPath,id,Find(old.Key));
                if(replacement.Mode=="redownload")PreserveRepairComponents(replacement);
                DescribeFallback(replacement);job.Plan=replacement;job.CompletedFiles=0;job.CurrentFile=null;job.Error=null;if(_persistDownloadQueue)PersistJobs();_changed();
            }
        }
    }
}
