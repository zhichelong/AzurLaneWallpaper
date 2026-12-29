using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace AzurLaneWallpaper;

// Dedicated offscreen WebView: never attaches to AppRuntime's wallpaper bridge.
public sealed class ThumbnailWorker : IDisposable
{
    private readonly Window _window;
    private readonly WebView2 _view;
    private TaskCompletionSource _ready=new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly HashSet<string> _mapped=new();
    private TaskCompletionSource<string>? _pending;
    private string? _requestId;
    private readonly AppRuntime _runtime;
    private ThumbnailWorker(AppRuntime runtime)
    {
        _runtime=runtime;_view=new WebView2();
        _window=new Window { Width=480,Height=270,Left=-32000,Top=-32000,
            WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,
            ShowInTaskbar=false,ShowActivated=false,Focusable=false,Content=_view };
    }
    public static async Task<ThumbnailWorker> CreateAsync(AppRuntime runtime,IReadOnlyList<LibraryItem> items,CancellationToken token)
    {
        var worker=new ThumbnailWorker(runtime);
        try {
            worker._window.Show();
            await worker._view.EnsureCoreWebView2Async(await runtime.GetEnvironmentAsync());
            var core=worker._view.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.SetVirtualHostNameToFolderMapping("azurlane.local",runtime.Paths.FrontendDirectory,CoreWebView2HostResourceAccessKind.Allow);

            foreach(var item in items){var resourceHost=WallpaperResourceHost.Name(item,"thumbnail");core.SetVirtualHostNameToFolderMapping(resourceHost,item.ResourceDirectory,CoreWebView2HostResourceAccessKind.Allow);worker._mapped.Add(resourceHost);}
            core.WebMessageReceived+=(_,args)=>worker.Receive(args.WebMessageAsJson);
            core.Navigate("https://azurlane.local/thumbnail.html");
            await worker._ready.Task.WaitAsync(TimeSpan.FromSeconds(20),token);
            return worker;
        } catch {worker.Dispose();throw;}
    }
    private void Receive(string json)
    {
        using var document=JsonDocument.Parse(json);var message=document.RootElement;
        if(message.GetProperty("type").GetString()=="thumbnail.ready"){_ready.TrySetResult();return;}
        if(message.GetProperty("id").GetString()!=_requestId)return;
        if(message.TryGetProperty("error",out var error))_pending?.TrySetException(new IOException(error.GetString()));
        else _pending?.TrySetResult(message.GetProperty("data").GetString()!);
    }
    public async Task<string> CaptureAsync(LibraryItem item,CancellationToken token)
    {
        var core=_view.CoreWebView2;
        var resourceHost=WallpaperResourceHost.Name(item,"thumbnail");
        if(_mapped.Add(resourceHost)){core.SetVirtualHostNameToFolderMapping(resourceHost,item.ResourceDirectory,CoreWebView2HostResourceAccessKind.Allow);_ready=new(TaskCreationOptions.RunContinuationsAsynchronously);core.Reload();await _ready.Task.WaitAsync(TimeSpan.FromSeconds(20),token);}
        _requestId=Guid.NewGuid().ToString("N");
        _pending=new(TaskCreationOptions.RunContinuationsAsynchronously);
        var relative=string.Join('/',Path.GetRelativePath(item.ResourceDirectory,item.EntryFile).Split(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar).Select(Uri.EscapeDataString));
        var preferences=_runtime.EffectivePreferences(item);
        preferences["hideBlackMasks"]=_runtime.WallpaperTools.ThumbnailIgnoreBlackMasks;
        var request=JsonSerializer.Serialize(new {id=_requestId,url=$"https://{resourceHost}/{relative}",kind=item.Kind,preferences});
        await core.ExecuteScriptAsync("void window.renderThumbnail("+request+")");
        return await _pending.Task.WaitAsync(TimeSpan.FromSeconds(45),token);
    }
    public void Dispose(){_pending?.TrySetCanceled();_view.Dispose();_window.Close();}
}
