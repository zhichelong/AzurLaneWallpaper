using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using System.Windows.Media.Imaging;
namespace AzurLaneWallpaper;

public sealed partial class OnlineService
{
    private List<OnlineResource>? _previewIndexItems;
    private Dictionary<string,OnlineResource[]> _previewBySkin=new(),_previewByAsset=new();
    public OnlineResource? PreviewResource(LibraryItem local){
        if(!ReferenceEquals(_previewIndexItems,Items)){_previewIndexItems=Items;_previewBySkin=Items.GroupBy(i=>i.Kind+":"+i.SkinId).ToDictionary(g=>g.Key,g=>g.ToArray());_previewByAsset=Items.GroupBy(i=>i.Kind+":"+i.Asset.ToLowerInvariant()).ToDictionary(g=>g.Key,g=>g.ToArray());}
        var name=local.Name;
        var sid=local.Metadata is {} m&&m.TryGetProperty("identityStatus",out var identity)&&identity.GetString()=="confirmed"&&m.TryGetProperty("skinId",out var skin)?skin.ToString():null;
        var candidates=_previewBySkin.GetValueOrDefault(local.Kind+":"+sid)??[];
        if(candidates.Length==1)return candidates[0];
        var declared=local.Kind=="picture"?ReadObject(local.EntryFile)?["name"]?.ToString():null;
        var exact=_previewByAsset.GetValueOrDefault(local.Kind+":"+(declared??name).ToLowerInvariant())??[];
        return exact.Length==1?exact[0]:null;
    }
    public async Task<byte[]> FetchPreviewAsync(string url,bool refresh,CancellationToken token){
        var uri=Allowed(url);if(uri.Host!="azlassets.nagami.moe"||!uri.AbsolutePath.Contains("/shipyardicon/"))throw new InvalidDataException("缩略图来源无效");
        using var request=new HttpRequestMessage(HttpMethod.Get,refresh?new Uri(url+"?alw_refresh="+Guid.NewGuid().ToString("N")):uri);
        if(refresh)request.Headers.CacheControl=new CacheControlHeaderValue{NoCache=true,NoStore=true};
        using var response=await _http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token);response.EnsureSuccessStatusCode();
        if(response.Content.Headers.ContentLength>8_000_000)throw new IOException("网络缩略图过大");
        using var stream=await response.Content.ReadAsStreamAsync(token);using var output=new MemoryStream();var buffer=new byte[32768];int length;
        while((length=await stream.ReadAsync(buffer,token))>0){if(output.Length+length>8_000_000)throw new IOException("网络缩略图过大");output.Write(buffer,0,length);}
        return output.ToArray();
    }
}
public sealed partial class AppRuntime
{
    private readonly Dictionary<string,(LibraryItem Item,string Url,bool Force)> _networkPreviews=new();
    private readonly HashSet<string> _networkPreviewActive=new();
    private CancellationTokenSource? _networkPreviewCancellation;
    private bool _networkPreviewBusy;
    private bool _networkPreviewPaused;
    private BackgroundJob? _networkPreviewRecord;
    private void NetworkPreviewState(string progress,int completed=0,int failed=0,int unmatched=0){if(_networkPreviewRecord is not null)ReportTask(_networkPreviewRecord,progress);Settings?.PostMessage(new{type="network.preview.progress",busy=_networkPreviewBusy,progress,completed,failed,unmatched,pending=_networkPreviews.Count});}
    private async Task QueueNetworkPreviewsAsync(JsonElement options){
        var automatic=options.TryGetProperty("automatic",out var a)&&a.GetBoolean();if(automatic&&_networkPreviewPaused)return;if(!automatic)_networkPreviewPaused=false;
        var force=options.TryGetProperty("force",out var f)&&f.GetBoolean();
        var ids=options.TryGetProperty("ids",out var values)?values.EnumerateArray().Take(120).Select(v=>v.GetString()!).ToHashSet():null;
        force=force&&ids is not null; // A whole-library request always fills missing files only.
        var catalog=Library.Snapshot();var pending=catalog.Items.Where(i=>(ids is null||ids.Contains(i.Id))&&(force||!i.HasNetworkThumbnail)).ToArray();
        if(pending.Length==0){if(!_networkPreviewBusy)NetworkPreviewState("网络缩略图已缓存");return;}
        if(Online.Items.Count==0){try{await Online.RefreshCatalogAsync();}catch(Exception e){NetworkPreviewState(e.Message,failed:1);return;}}
        if(automatic&&_networkPreviewPaused)return;var unmatched=0;
        foreach(var item in pending){
            if(!force&&item.HasNetworkThumbnail)continue;var resource=Online.PreviewResource(item);if(resource is null){unmatched++;if(ids is not null)Settings?.PostMessage(new{type="network.preview.failed",id=item.Id,error="未精确匹配到网络缩略图，请先补充资料或刷新在线目录"});continue;}
            if(_networkPreviewActive.Contains(item.Id))continue;
            _networkPreviews[item.Id]=(item,resource.CoverUrl,force);
        }
        if(!_networkPreviewBusy&&_networkPreviews.Count>0)_=DrainNetworkPreviewsAsync(unmatched);
        else if(!_networkPreviewBusy)NetworkPreviewState(unmatched>0?$"{unmatched} 项没有精确网络匹配，未修改原预览":"网络缩略图已缓存",unmatched:unmatched);
    }
    private async Task DrainNetworkPreviewsAsync(int unmatched){
        _networkPreviewRecord=BeginRecordedTask("network-preview","获取网络缩略图",new(){["count"]=_networkPreviews.Count});
        _networkPreviewBusy=true;using var cancellation=new CancellationTokenSource();_networkPreviewCancellation=cancellation;var token=cancellation.Token;var completed=0;var failed=0;
        NetworkPreviewState($"正在获取网络缩略图 · {_networkPreviews.Count} 项",unmatched:unmatched);
        async Task Work(){while(_networkPreviews.Count>0&&!token.IsCancellationRequested){
            var first=_networkPreviews.First().Value;var group=_networkPreviews.Values.Where(v=>v.Url==first.Url).ToArray();foreach(var entry in group){_networkPreviews.Remove(entry.Item.Id);_networkPreviewActive.Add(entry.Item.Id);}
            try{
                var bytes=await Online.FetchPreviewAsync(first.Url,group.Any(g=>g.Force),token);token.ThrowIfCancellationRequested();
                using var input=new MemoryStream(bytes);var frame=BitmapFrame.Create(input,BitmapCreateOptions.None,BitmapCacheOption.OnLoad);
                if(frame.PixelWidth>4096||frame.PixelHeight>4096||frame.PixelWidth<8||frame.PixelHeight<8)throw new InvalidDataException("网络缩略图尺寸无效");
                var encoder=new PngBitmapEncoder();encoder.Frames.Add(frame);using var image=new MemoryStream();encoder.Save(image);
                foreach(var entry in group){
                    var path=Library.PreviewImages.NetworkPath(entry.Item);
                    Library.PreviewImages.Write(image.ToArray(),path);OnlineService.Write(path+".source.json",new{url=entry.Url,fetchedAt=DateTimeOffset.UtcNow});PreviewImages.RemoveOtherFormats(path,new[]{Library.PreviewImages.NetworkPath(entry.Item,"png"),Library.PreviewImages.NetworkPath(entry.Item,"webp")});entry.Item.NetworkThumbnailRelativePath=Path.GetRelativePath(Paths.DataDirectory,path).Replace('\\','/');
                    entry.Item.HasNetworkThumbnail=true;entry.Item.NetworkThumbnailVersion=new FileInfo(path).LastWriteTimeUtc.Ticks;completed++;
                }
                Settings?.PostMessage(new{type="network.preview.updated",items=group.Select(e=>new{id=e.Item.Id,hasNetworkThumbnail=true,networkThumbnailVersion=e.Item.NetworkThumbnailVersion,networkThumbnailUrl=e.Item.NetworkThumbnailUrl})});
            }catch(OperationCanceledException){break;}
            catch(Exception e){failed+=group.Length;foreach(var entry in group)Settings?.PostMessage(new{type="network.preview.failed",id=entry.Item.Id,error=e.Message});}
            finally{foreach(var entry in group)_networkPreviewActive.Remove(entry.Item.Id);}
            NetworkPreviewState($"网络预览：成功 {completed} · 失败 {failed} · 未匹配 {unmatched} · 等待 {_networkPreviews.Count}",completed,failed,unmatched);
        }}
        try{await Task.WhenAll(Enumerable.Range(0,4).Select(_=>Work()));}
        finally{_networkPreviewBusy=false;_networkPreviewCancellation=null;NetworkPreviewState($"{(token.IsCancellationRequested?"已停止":"网络预览完成")} · 成功 {completed} · 失败 {failed} · 未匹配 {unmatched}",completed,failed,unmatched);}
        if(_networkPreviewRecord is{} record){record.Result=System.Text.Json.JsonSerializer.SerializeToNode(new{completed,failed,unmatched});FinishRecordedTask(record,token.IsCancellationRequested?"cancelled":failed>0?"failed":"completed",failed>0?"部分网络预览失败":null);_networkPreviewRecord=null;}
        if(_networkPreviews.Count>0&&!_networkPreviewPaused)_=DrainNetworkPreviewsAsync(0);
    }
}
