using System.IO;
using System.Text.Json;
using System.Buffers;
using System.Text.Json.Nodes;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace AzurLaneWallpaper;
public sealed class VideoExportWorker:IDisposable
{
    private readonly WebView2 _view=new();
    private readonly Window _window;
    private TaskCompletionSource<JsonElement>? _pending;
    private IDisposable? _srLease;
    private string? _request;
    public Action<JsonElement>? Progress {get;set;}
    private VideoExportWorker(){_window=new Window{Width=640,Height=360,Left=-32000,Top=-32000,WindowStyle=WindowStyle.None,ShowInTaskbar=false,ShowActivated=false,Content=_view};}
    public static async Task<VideoExportWorker> CreateAsync(AppRuntime runtime,LibraryItem item,CancellationToken token,bool applyLayerEffects=true,bool? applySpineEffects=null,bool? hideBlackMasks=null)
    {
        var worker=new VideoExportWorker();worker._srLease=runtime.ReserveSrVersion(item.SrVersionId);
        try {
            worker._window.Show();await worker._view.EnsureCoreWebView2Async(await runtime.GetExportEnvironmentAsync());
            var core=worker._view.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("index.local",runtime.Paths.DataDirectory,CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping("azurlane.local",runtime.Paths.FrontendDirectory,CoreWebView2HostResourceAccessKind.Allow);
            var resourceHost=WallpaperResourceHost.Name(item,"export");var cvHost=WallpaperResourceHost.Name(item,"export-cv");
            core.SetVirtualHostNameToFolderMapping(resourceHost,item.ResourceDirectory,CoreWebView2HostResourceAccessKind.Allow);
            var audioUrl=$"https://{resourceHost}/audio.json";
            if(item.CvDirectory is not null){core.SetVirtualHostNameToFolderMapping(cvHost,item.CvDirectory,CoreWebView2HostResourceAccessKind.Allow);if(File.Exists(Path.Combine(item.CvDirectory,"audio","audio.json")))audioUrl=$"https://{cvHost}/audio/audio.json";}
            string? dialogueUrl=null;
            if(item.SupplementDirectory is not null&&Directory.Exists(item.SupplementDirectory)){
                var supplementHost=WallpaperResourceHost.Name(item,"export-supplement");core.SetVirtualHostNameToFolderMapping(supplementHost,item.SupplementDirectory,CoreWebView2HostResourceAccessKind.Allow);
                dialogueUrl=$"https://{supplementHost}/dialogue.json";
                if(File.Exists(Path.Combine(item.SupplementDirectory,"audio.json")))audioUrl=$"https://{supplementHost}/audio.json";
            }
            var linked=WallpaperLibrary.AudioManifestPath(item,runtime.Paths.DataDirectory);
            if (File.Exists(linked) && SharedDownloadAudio.IsStoragePath(runtime.Paths.DataDirectory,linked))
                audioUrl="https://index.local/"+string.Join('/',Path.GetRelativePath(runtime.Paths.DataDirectory,linked).Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString))+"?v="+File.GetLastWriteTimeUtc(linked).Ticks;
            var preferences=runtime.EffectivePreferences(item);
            if(hideBlackMasks is bool hide)preferences["hideBlackMasks"]=hide;
            if(!applyLayerEffects&&preferences is JsonObject prefs){prefs.Remove("rawParts");prefs.Remove("rawMeshes");prefs.Remove("spineLayers");prefs["hideBlackMasks"]=false;}
            if(item.Kind=="spine"&&applySpineEffects is bool includeEffects)
                preferences["spineEffects"]=includeEffects;
            SpineEffectSource? spineEffectsSource=null;
            if(item.Kind=="spine"&&(bool?)preferences["spineEffects"]!=false)
            {
                using var effectsTimeout=CancellationTokenSource.CreateLinkedTokenSource(token);
                effectsTimeout.CancelAfter(TimeSpan.FromSeconds(30));
                try{
                    var variant=(string?)preferences["variant"]??item.DefaultVariant??item.Variants.FirstOrDefault()?.Id;
                    spineEffectsSource=await Task.Run(async()=>await runtime.Online.ReadSpineEffectsAsync(item,variant,effectsTimeout.Token),effectsTimeout.Token);
                }
                catch(Exception error)when(!token.IsCancellationRequested&&(error is IOException or System.Net.Http.HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)){
                    System.Diagnostics.Debug.WriteLine(error.Message);
                }
            }
            var resource=new {zoomRange=runtime.ZoomRange,superResolution=runtime.SuperResolutionDescriptor(item),customFonts=runtime.FontFaces(),id=item.Id,name=item.Name,type=item.Kind,rootUrl=$"https://{resourceHost}/",modelFile=Path.GetRelativePath(item.ResourceDirectory,item.EntryFile).Replace('\\','/'),audioUrl,dialogueUrl,framingCache=runtime.FramingCache(item),preferences,defaultPreferences=runtime.DefaultPreferences(item.Kind),variants=item.Variants,defaultVariant=item.DefaultVariant,hasThumbnail=true,spineEffectsSource};
            var host=JsonSerializer.Serialize(new {mode="standalone",wallpaperId=item.Name,test=true,preview=true,applyLayerEffects,resource},WallpaperLibrary.Json);
            await core.AddScriptToExecuteOnDocumentCreatedAsync("window.__HOST__="+host+";");
            core.WebMessageReceived+=(_,args)=>{
                using var document=JsonDocument.Parse(args.WebMessageAsJson);var message=document.RootElement;
                if(message.TryGetProperty("type",out var cacheType)&&cacheType.GetString()=="spine.framing.cache"){runtime.SaveFramingCache(message);return;}
                if(message.TryGetProperty("type",out var analysisType)&&analysisType.GetString()=="layer.analysis.progress"){runtime.LayerAnalysisProgress(message);return;}
                if(message.TryGetProperty("type",out var loopType)&&loopType.GetString()=="export.loop.progress"){worker.Progress?.Invoke(message);return;}
                if(!message.TryGetProperty("type",out var type)||type.GetString()!="export.result"||message.GetProperty("request").GetString()!=worker._request)return;
                if(message.TryGetProperty("error",out var error))worker._pending?.TrySetException(new IOException(error.GetString()));
                else worker._pending?.TrySetResult(message.TryGetProperty("value",out var result)?result.Clone():JsonSerializer.SerializeToElement<object?>(null));
            };
            core.Navigate(item.Kind=="picture"?"https://azurlane.local/picture.html":item.Kind=="spine"?"https://azurlane.local/dynamic.html":"https://azurlane.local/index.html");
            for(var attempt=0;attempt<300;attempt++) {
                token.ThrowIfCancellationRequested();
                if(await core.ExecuteScriptAsync(item.Kind=="picture"?"!!window.__ALW__?.composePicture":"!!window.__ALW__?.prepareExport")=="true") {
                    await worker.CallAsync("__ALW__.ready.then(async()=>{window.__ALW__.music?.dispose();if(__HOST__.resource.preferences.hideBlackMasks)await __ALW__.analyzeBlackMasks?.();return true;})",token);return worker;
                }
                await Task.Delay(100,token);
            }
            throw new TimeoutException("导出模型加载超时");
        } catch {worker.Dispose();throw;}
    }
    public async Task<JsonElement> CallAsync(string expression,CancellationToken token,int timeoutSeconds=60)
    {
        _request=Guid.NewGuid().ToString("N");_pending=new(TaskCreationOptions.RunContinuationsAsynchronously);
        var request=JsonSerializer.Serialize(_request);
        await _view.CoreWebView2.ExecuteScriptAsync("void(async()=>{try{const value=await("+expression+");chrome.webview.postMessage({type:'export.result',request:"+request+",value});}catch(e){chrome.webview.postMessage({type:'export.result',request:"+request+",error:String(e)});}})()");
        return await _pending.Task.WaitAsync(TimeSpan.FromSeconds(timeoutSeconds),token);
    }
    public Task StreamFramesAsync(Stream destination,int frames,int fps,string resolution,int width,int height,Action<int> progress,CancellationToken token,bool opaqueBlack=true)
    {
        return StreamPixelsAsync(frames,width,height,
            streamId=>"__ALW__.streamExport("+JsonSerializer.Serialize(new{streamId,frames,fps,resolution,opaqueBlack})+")",
            (pixels,_)=>destination.WriteAsync(pixels,token),progress,token);
    }

    internal async Task StreamPictureAsync(Stream destination,int width,int height,
        Dictionary<string,object> settings,ExportBackgroundOptions background,bool opaque,Action<int> progress,CancellationToken token)
    {
        const int tileWidth=2048,tileHeight=256;
        int columns=(width-1)/tileWidth+1,bands=(height-1)/tileHeight+1;
        int stride=checked(width*4),tileStride=tileWidth*4;
        var scanlines=ArrayPool<byte>.Shared.Rent(checked(stride*Math.Min(height,tileHeight)));
        try
        {
            string Start(string streamId)=>"__ALW__.streamPictureTiles("+JsonSerializer.Serialize(new
            {
                streamId,frames=checked(columns*bands),tile=new{width=tileWidth,height=tileHeight},
                image=new{width,height},settings,background,opaque
            },WallpaperLibrary.Json)+")";
            ValueTask WriteTile(ReadOnlyMemory<byte> pixels,int index)
            {
                int column=index%columns,band=index/columns,x=column*tileWidth,y=band*tileHeight;
                int bytes=4*Math.Min(tileWidth,width-x),rows=Math.Min(tileHeight,height-y);
                for(int row=0;row<rows;row++)
                    pixels.Span.Slice(row*tileStride,bytes).CopyTo(scanlines.AsSpan(row*stride+x*4,bytes));
                return column==columns-1?destination.WriteAsync(scanlines.AsMemory(0,rows*stride),token):ValueTask.CompletedTask;
            }
            await StreamPixelsAsync(checked(columns*bands),tileWidth,tileHeight,Start,WriteTile,
                count=>{if(count%columns==0)progress(Math.Min(height,count/columns*tileHeight));},token);
        }
        finally{ArrayPool<byte>.Shared.Return(scanlines);}
    }

    private async Task StreamPixelsAsync(int frames,int width,int height,Func<string,string> start,
        Func<ReadOnlyMemory<byte>,int,ValueTask> write,Action<int> progress,CancellationToken token)
    {
        var core=_view.CoreWebView2;
        var length=checked(width*height*4);
        using var shared=core.Environment.CreateSharedBuffer((ulong)length);
        var pixelBytes=ArrayPool<byte>.Shared.Rent(length);
        var received=0;
        var frameId=Guid.NewGuid().ToString("N");
        var writing=false;
        Task? pendingWrite=null;
        EventHandler<CoreWebView2WebMessageReceivedEventArgs> handler=async(_,args)=>{
            using var doc=JsonDocument.Parse(args.WebMessageAsJson);var msg=doc.RootElement;
            if(!msg.TryGetProperty("type",out var type)||type.GetString()!="export.frame"||msg.GetProperty("streamId").GetString()!=frameId)return;
            try{
                token.ThrowIfCancellationRequested();
                if(writing||msg.GetProperty("index").GetInt32()!=received)throw new IOException("导出像素块顺序无效");
                writing=true;
                System.Runtime.InteropServices.Marshal.Copy(shared.Buffer,pixelBytes,0,length);
                pendingWrite=write(pixelBytes.AsMemory(0,length),received).AsTask();
                await pendingWrite;
                received++;progress(received);writing=false;
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new{type="export.frame.ack",streamId=frameId,index=received-1}));
            }catch(Exception e){writing=false;_pending?.TrySetException(e);}
        };
        core.WebMessageReceived+=handler;
        try{
            core.PostSharedBufferToScript(shared,CoreWebView2SharedBufferAccess.ReadWrite,JsonSerializer.Serialize(new{streamId=frameId}));
            await CallAsync(start(frameId),token,3600);
            if(received!=frames)throw new IOException("导出像素块数量不匹配");
        }finally{core.WebMessageReceived-=handler;if(pendingWrite is not null)try{await pendingWrite;}catch{}ArrayPool<byte>.Shared.Return(pixelBytes);}
    }

    public void Dispose(){_srLease?.Dispose();_srLease=null;_pending?.TrySetCanceled();_view.Dispose();_window.Close();}
}
