using System;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using System.IO;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Interop;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace AzurLaneWallpaper;

/// <summary>
/// The Live2D display window. It owns only the renderer surface and its host
/// bridge; the Settings window is a separate top-level window managed by
/// AppRuntime.
/// </summary>
public sealed class Live2DWindow : Window
{
    private readonly AppRuntime _runtime;
    private WebView2? _webView;
    private string? _hostScript;
    private string _baseHostJson="{}";
    private bool _wallpaperWindowReady;
    private string? _resourceHost;
    private string? _cvHost;
    private string? _supplementHost;
    private string? _audioReloadHost;
    private string? _currentAudioUrl;
    private CancellationTokenSource? _srSwitchCancellation;
    private CancellationTokenSource? _voiceLinkCancellation;
    public async Task ReloadAudioAsync(LibraryItem item,bool linkInstalled=false)
    {
        var core=_webView?.CoreWebView2;if(core is null)return;
        var manifest=WallpaperLibrary.AudioManifestPath(item,_runtime.Paths.DataDirectory);
        _voiceLinkCancellation?.Cancel();
        using var request=new CancellationTokenSource(TimeSpan.FromSeconds(20));
        _voiceLinkCancellation=request;
        try{
            manifest=await Task.Run(()=>_runtime.Online.LinkInstalledVoiceAsync(item,request.Token,linkInstalled),request.Token)??manifest;
        }catch(OperationCanceledException)when(request.IsCancellationRequested){return;}
        catch(Exception error)when(error is IOException or InvalidOperationException or System.Text.Json.JsonException or System.Net.Http.HttpRequestException){
            System.Diagnostics.Debug.WriteLine(error.Message);
        }finally{
            if(_voiceLinkCancellation==request)_voiceLinkCancellation=null;
        }
        if(request.IsCancellationRequested||_runtime.CurrentItem?.Id!=item.Id||!File.Exists(manifest))return;
        var dataRoot=Path.GetFullPath(_runtime.Paths.DataDirectory)+Path.DirectorySeparatorChar;
        string IndexUrl(string file)=>"https://index.local/"+string.Join('/',Path.GetRelativePath(_runtime.Paths.DataDirectory,file).Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString));
        var audioUrl=Path.GetFullPath(manifest).StartsWith(dataRoot,StringComparison.OrdinalIgnoreCase)?IndexUrl(manifest):
            item.VoiceCleared&&item.CvDirectory is {} cv&&_cvHost is not null&&AudioMaintenance.Inside(manifest,cv)
                ? ResourceFileUrl(manifest,cv,_cvHost)
                : item.VoiceCleared&&_resourceHost is not null&&AudioMaintenance.Inside(manifest,item.ResourceDirectory)
                    ? ResourceFileUrl(manifest,item.ResourceDirectory,_resourceHost)
                    : _currentAudioUrl;
        if(audioUrl is null||linkInstalled&&audioUrl==_currentAudioUrl)return;
        string? dialogueUrl=null;
        if(item.SupplementDirectory is not null&&File.Exists(Path.Combine(item.SupplementDirectory,"dialogue.json"))){
            dialogueUrl=IndexUrl(Path.Combine(item.SupplementDirectory,"dialogue.json"))+"?v="+DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        }
        PostMessage(new{type="runtime.command",command="audio.reload",value=new{audioUrl=audioUrl.Split('?')[0]+"?v="+DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),dialogueUrl,preservePlayback=linkInstalled}});
    }
    private static string ResourceFileUrl(string file,string folder,string host) =>
        "https://"+host+"/"+string.Join('/',Path.GetRelativePath(folder,file).Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString));
    public void Reveal(){if(!IsVisible)Show();if(WindowState==System.Windows.WindowState.Minimized)WindowState=System.Windows.WindowState.Normal;Activate();var was=Topmost;Topmost=true;Topmost=was;Focus();}
    private string? _wallpaperUseRequest;
    private CancellationTokenSource? _wallpaperUseTimeout;
    private ulong? _wallpaperUseNavigation;

    internal void FinishWallpaperUse(string? request,string? error=null)
    {
        if(request is null||request!=_wallpaperUseRequest)return;
        _wallpaperUseRequest=null;
        _wallpaperUseNavigation=null;
        _wallpaperUseTimeout?.Cancel();
        _wallpaperUseTimeout=null;
        _runtime.Settings?.PostMessage(new{type="library.use.finished",request,error});
    }

    private async Task WatchWallpaperUseAsync(string request,CancellationTokenSource timeout)
    {
        using(timeout)
        {
            try
            {
                await Task.Delay(TimeSpan.FromMinutes(2),timeout.Token);
                FinishWallpaperUse(request,"壁纸加载超时，请重试");
            }
            catch(OperationCanceledException) when(timeout.IsCancellationRequested) { }
        }
    }

    public async Task NavigateItemAsync(LibraryItem? item,bool preview=false,string? useRequest=null)
    {
        FinishWallpaperUse(_wallpaperUseRequest);
        _srSwitchCancellation?.Cancel();
        _voiceLinkCancellation?.Cancel();
        var core=_webView!.CoreWebView2;
        try { await core.ExecuteScriptAsync("window.__ALW__?.dispose?.()"); } catch { }
        if(_resourceHost is not null)core.ClearVirtualHostNameToFolderMapping(_resourceHost);
        if(_cvHost is not null)core.ClearVirtualHostNameToFolderMapping(_cvHost);
        if(_supplementHost is not null){core.ClearVirtualHostNameToFolderMapping(_supplementHost);_supplementHost=null;}
        if(_audioReloadHost is not null){core.ClearVirtualHostNameToFolderMapping(_audioReloadHost);_audioReloadHost=null;}
        var info=JsonNode.Parse(_baseHostJson)!.AsObject();
        if(!preview)
        {
            info["cursor"]=JsonSerializer.SerializeToNode(_runtime.ActiveCursor,WallpaperLibrary.Json);
            info["cursorSize"]=JsonSerializer.SerializeToNode(CursorDisplaySize.Read(this));
            if(item is not null)
            {
                var detailItem = await Task.Run(() => _runtime.Library.Find(item.Id)) ?? item;
                item.Metadata=detailItem.Metadata;
                info["wallpaperDetails"]=JsonSerializer.SerializeToNode(_runtime.WallpaperDetailState(detailItem),WallpaperLibrary.Json);
            }
        }
        if(item is null&&!preview)info["defaultMusic"]=_runtime.DefaultMusic();
        info["settingsObserved"]=_runtime.Settings is not null||!_wallpaperWindowReady&&_runtime.ShouldOpenSettings;
        if(preview){info["test"]=true;info["preview"]=true;}
        if(useRequest is not null)info["useRequest"]=useRequest;
        if(item is not null)
        {
            if(item.SrVersionId is not null&&_runtime.SuperResolutionDescriptor(item)is null){item.SrVersionId=null;_runtime.Library.SetSuperResolution(item.Id,null);_runtime.Settings?.PostMessage(new{type="sr.error",error="所选超分版本已失效，本次使用原始贴图；请在工具 / 超分重新生成。"});}
            _resourceHost=WallpaperResourceHost.Name(item,"resource");
            _cvHost=WallpaperResourceHost.Name(item,"cv");
            var resourceUrl=$"https://{_resourceHost}/";
            core.SetVirtualHostNameToFolderMapping(_resourceHost,item.ResourceDirectory,CoreWebView2HostResourceAccessKind.Allow);
            var audioUrl=resourceUrl+"audio.json";
            if(item.CvDirectory is not null)
            {
                core.SetVirtualHostNameToFolderMapping(_cvHost,item.CvDirectory,CoreWebView2HostResourceAccessKind.Allow);
                if(File.Exists(Path.Combine(item.CvDirectory,"audio","audio.json")))audioUrl=$"https://{_cvHost}/audio/audio.json";
                else if(!File.Exists(Path.Combine(item.ResourceDirectory,"audio.json")) && File.Exists(Path.Combine(item.CvDirectory,"audio.json")))audioUrl=$"https://{_cvHost}/audio.json";
            }
            string? dialogueUrl=null;
            if(item.SupplementDirectory is not null&&Directory.Exists(item.SupplementDirectory)){
                var supplementHost=_supplementHost=WallpaperResourceHost.Name(item,"supplement");
                core.SetVirtualHostNameToFolderMapping(supplementHost,item.SupplementDirectory,CoreWebView2HostResourceAccessKind.Allow);
                dialogueUrl=$"https://{supplementHost}/dialogue.json";
                if(File.Exists(Path.Combine(item.SupplementDirectory,"audio.json")))audioUrl=$"https://{supplementHost}/audio.json";
            }
            if(item.VoiceCleared)
            {
                var manifest=WallpaperLibrary.AudioManifestPath(item);
                if(AudioMaintenance.Inside(manifest,item.ResourceDirectory))audioUrl=ResourceFileUrl(manifest,item.ResourceDirectory,_resourceHost);
                else if(item.CvDirectory is {} cv&&AudioMaintenance.Inside(manifest,cv))audioUrl=ResourceFileUrl(manifest,cv,_cvHost);
            }
            var localAudio=WallpaperLibrary.AudioManifestPath(item,_runtime.Paths.DataDirectory);
            if (File.Exists(localAudio) && SharedDownloadAudio.IsStoragePath(_runtime.Paths.DataDirectory,localAudio))
                audioUrl=ResourceFileUrl(localAudio,_runtime.Paths.DataDirectory,"index.local")+"?v="+File.GetLastWriteTimeUtc(localAudio).Ticks;
            _currentAudioUrl=audioUrl;info["wallpaperId"]=item.Name;
            info["animationIds"]=JsonSerializer.SerializeToNode(item.AnimationIds);
            info["resource"]=JsonSerializer.SerializeToNode(new { zoomRange=_runtime.ZoomRange,superResolution=_runtime.SuperResolutionDescriptor(item),customFonts=_runtime.FontFaces(),defaultMusic=_runtime.DefaultMusic(),id=item.Id,name=item.Name,type=item.Kind,rootUrl=resourceUrl,modelFile=Path.GetRelativePath(item.ResourceDirectory,item.EntryFile).Replace('\\','/'),audioUrl,dialogueUrl,variants=item.Variants,defaultVariant=item.DefaultVariant,framingCache=_runtime.FramingCache(item),preferences=_runtime.EffectivePreferences(item),flow=_runtime.FlowHistory(item),defaultPreferences=_runtime.DefaultPreferences(item.Kind),hasThumbnail=item.HasThumbnail },WallpaperLibrary.Json);
        }
        if(_hostScript is not null)core.RemoveScriptToExecuteOnDocumentCreated(_hostScript);
        _hostScript=await core.AddScriptToExecuteOnDocumentCreatedAsync("window.__HOST__ = "+info.ToJsonString()+";");
        var url=item is null?"https://azurlane.local/empty.html":item.Kind=="picture"?"https://azurlane.local/picture.html":item.Kind is "spine" or "video"?"https://azurlane.local/dynamic.html":"https://azurlane.local/index.html";
        if(useRequest is not null)
        {
            _wallpaperUseRequest=useRequest;
            _wallpaperUseTimeout=new CancellationTokenSource();
            _=WatchWallpaperUseAsync(useRequest,_wallpaperUseTimeout);
            url+="?use="+Uri.EscapeDataString(useRequest);
        }
        try{core.Navigate(url);}
        catch(Exception error){FinishWallpaperUse(useRequest,error.Message);throw;}
    }
    public Live2DWindow(AppRuntime runtime)
    {
        _runtime = runtime;
        var options = runtime.Options;

        Title = "AzurLane Wallpaper";
        Background = new SolidColorBrush(Color.FromRgb(5, 8, 14));
        Width = options.InitialWidth;
        Height = options.InitialHeight;
        MinWidth = 320;
        MinHeight = 240;

        if (options.Mode == HostMode.Lively)
        {
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.CanResize;
            ShowInTaskbar = false;
            Topmost = false;
            WindowState = WindowState.Normal;
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = 0;
            Top = 0;
        }
        else
        {
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            ShowInTaskbar = true;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
        }

        Loaded += OnLoaded;
        _runtime.AttachLive2D(this);
    }

    public void PostMessage(object payload)
    {
        try
        {
            _webView?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(payload,WallpaperLibrary.Json));
        }
        catch
        {
            // The browser may be closing; the runtime remains valid.
        }
    }
    public async Task ApplySuperResolutionAsync(object? descriptor)
    {
        var core=_webView?.CoreWebView2??throw new InvalidOperationException("壁纸尚未就绪");
        using var cancellation=new CancellationTokenSource();_srSwitchCancellation=cancellation;
        var request=Guid.NewGuid().ToString("N");var pending=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        EventHandler<CoreWebView2WebMessageReceivedEventArgs> handler=(_,args)=>{using var d=JsonDocument.Parse(args.WebMessageAsJson);var v=d.RootElement;if(!v.TryGetProperty("type",out var t)||t.GetString()!="sr.applied"||v.GetProperty("request").GetString()!=request)return;if(v.TryGetProperty("error",out var error))pending.TrySetException(new IOException(error.GetString()));else pending.TrySetResult(true);};
        core.WebMessageReceived+=handler;
        try{await core.ExecuteScriptAsync("void(async()=>{try{await window.__ALW__.applySuperResolution("+JsonSerializer.Serialize(descriptor,WallpaperLibrary.Json)+");chrome.webview.postMessage({type:'sr.applied',request:"+JsonSerializer.Serialize(request)+"});}catch(e){chrome.webview.postMessage({type:'sr.applied',request:"+JsonSerializer.Serialize(request)+",error:String(e)});}})()");await pending.Task.WaitAsync(TimeSpan.FromSeconds(180),cancellation.Token);}
        finally{core.WebMessageReceived-=handler;if(_srSwitchCancellation==cancellation)_srSwitchCancellation=null;}
    }
    public async Task<JsonElement?> ExportStateAsync(string? expectedId=null)
    {
        if(_webView?.CoreWebView2 is null)return null;
        var json=await _webView.CoreWebView2.ExecuteScriptAsync("("+(expectedId is null?"true":"window.__HOST__?.resource?.id==="+JsonSerializer.Serialize(expectedId))+")?(window.__ALW__?.snapshotExportState?.()||null):null");
        return JsonSerializer.Deserialize<JsonElement>(json);
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        _runtime.ApplyAppIcon(this);
        if (_runtime.Options.Mode != HostMode.Lively) WindowAppearance.ApplyDarkTitleBar(this);
        else HwndSource.FromHwnd(new WindowInteropHelper(this).Handle)?.AddHook(DesktopInput);
        CursorDisplaySize.Observe(this, PostMessage);
    }
    private IntPtr DesktopInput(IntPtr hwnd,int message,IntPtr wparam,IntPtr lparam,ref bool handled)
    {
        if(message==0x205 || message==0x100 && wparam.ToInt64()==0x79) { _runtime.OpenSettings();handled=true;return IntPtr.Zero; }
        if(message is not (0x200 or 0x201 or 0x202 or 0x207 or 0x208 or 0x20a or 0x20e))return IntPtr.Zero;
        if(_webView?.CoreWebView2 is not {} core)return IntPtr.Zero;
        var x=(short)(lparam.ToInt64()&0xffff);var y=(short)((lparam.ToInt64()>>16)&0xffff);
        var transform=PresentationSource.FromVisual(this)?.CompositionTarget?.TransformFromDevice??Matrix.Identity;
        var wheel=message is 0x20a or 0x20e;var point=wheel?PointFromScreen(new Point(x,y)):new Point(x*transform.M11,y*transform.M22);
        var middle=message is 0x207 or 0x208;var flags=wparam.ToInt64();
        var input=new Dictionary<string,object>{["type"]=wheel?"mouseWheel":message is 0x201 or 0x207?"mousePressed":message is 0x202 or 0x208?"mouseReleased":"mouseMoved",["x"]=point.X,["y"]=point.Y,["button"]=middle?"middle":message is 0x201 or 0x202?"left":"none",["buttons"]=((flags&1)!=0?1:0)|((flags&16)!=0?4:0),["clickCount"]=wheel||message==0x200?0:1};
        if(wheel){var delta=(short)((flags>>16)&0xffff);input["deltaX"]=message==0x20e?delta:0;input["deltaY"]=message==0x20a?-delta:0;}
        var json=JsonSerializer.Serialize(input);
        _=core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json).ContinueWith(_=>{},TaskScheduler.Default);
        handled=true;return IntPtr.Zero;
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            if (!_runtime.Paths.HasFrontend)
            {
                MessageBox.Show(
                    this,
                    "Frontend not found.\n\nExpected:\n" + _runtime.Paths.FrontendDirectory,
                    "AzurLane Wallpaper",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
                Close();
                return;
            }

            var environmentTask = _runtime.GetEnvironmentAsync();
            var itemTask = _runtime.InitializeLibraryAsync();
            var environment = await environmentTask;

            var webView = new WebView2
            {
                HorizontalAlignment = HorizontalAlignment.Stretch,
                VerticalAlignment = VerticalAlignment.Stretch,
                DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 5, 8, 14)
            };
            Content = webView;
            _webView = webView;
            await webView.EnsureCoreWebView2Async(environment);

            var core = webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = _runtime.Options.Debug;
            core.Settings.AreDevToolsEnabled = _runtime.Options.Debug;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = _runtime.Options.Debug;
            core.SetVirtualHostNameToFolderMapping(
                "azurlane.local",
                _runtime.Paths.FrontendDirectory,
                CoreWebView2HostResourceAccessKind.Allow);
            core.WebMessageReceived += (_, args) =>
                _runtime.HandleMessage("live2d", args.WebMessageAsJson);
            core.SetVirtualHostNameToFolderMapping("index.local",_runtime.Paths.DataDirectory,CoreWebView2HostResourceAccessKind.Allow);

            var hostInfo = new
            {
                surface = "live2d",
                mode = _runtime.Options.Mode == HostMode.Lively ? "lively" : "standalone",
                wallpaperId = _runtime.Options.WallpaperId,
                version = _runtime.Product.Version,
                language = _runtime.InterfaceLanguage,
                cacheDirectory = _runtime.Paths.CacheDirectory,
                frontendDirectory = _runtime.Paths.FrontendDirectory,
                assetsDirectory = _runtime.Paths.AssetsDirectory,
                wallpapersDirectory = _runtime.Paths.WallpapersDirectory,
                settingsUrl = "https://azurlane.local/settings.html",
                debug = _runtime.Options.Debug,
                cdp = _runtime.Options.Cdp,
                test = _runtime.Options.TestMode
            };
            _baseHostJson=JsonSerializer.Serialize(hostInfo);

            core.NavigationStarting += (_,args) =>
            {
                if(_wallpaperUseRequest is {} request&&args.Uri.EndsWith("?use="+Uri.EscapeDataString(request),StringComparison.Ordinal))
                    _wallpaperUseNavigation=args.NavigationId;
            };
            core.NavigationCompleted += (_, args) =>
            {
                if(args.IsSuccess)return;
                if(args.NavigationId==_wallpaperUseNavigation)
                {
                    FinishWallpaperUse(_wallpaperUseRequest,"壁纸加载失败："+args.WebErrorStatus);
                    return;
                }
                if(args.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled)return;
                Dispatcher.Invoke(() =>
                {
                    MessageBox.Show(
                        this,
                        "WebView2 navigation failed: " + args.WebErrorStatus,
                        "AzurLane Wallpaper",
                        MessageBoxButton.OK,
                        MessageBoxImage.Error);
                });
            };

            await NavigateItemAsync(await itemTask);
            _wallpaperWindowReady=true;
            _runtime.StartUpdateCheck();
            if (_runtime.Options.Debug) core.OpenDevToolsWindow();

            if (_runtime.ShouldOpenSettings)
            {
                _ = Dispatcher.BeginInvoke(new Action(() => _runtime.OpenSettings()));
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                this,
                "Host initialization failed.\n\n" + ex.Message,
                "AzurLane Wallpaper",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Close();
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        _voiceLinkCancellation?.Cancel();
        FinishWallpaperUse(_wallpaperUseRequest);
        _runtime.FlushUsage();
        try { _webView?.Dispose(); } catch { }
        _webView = null;
        _runtime.DetachLive2D(this);
        base.OnClosed(e);
    }
}
