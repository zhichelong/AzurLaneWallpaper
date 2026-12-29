using System;
using System.Text.Json;
using System.Diagnostics;
using System.Windows;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace AzurLaneWallpaper;

/// <summary>
/// Independent Settings window. Closing this window never stops the Live2D
/// runtime or its window. The window may be reopened at any time.
/// </summary>
public sealed class SettingsWindow : Window
{
    internal static readonly JsonSerializerOptions BridgeJson=new(WallpaperLibrary.Json){WriteIndented=false};
    private readonly AppRuntime _runtime;
    private WebView2? _webView;

    public SettingsWindow(AppRuntime runtime)
    {
        _runtime = runtime;

        Title = runtime.Product.ProductName+" — "+runtime.NativeText("设置","Settings","設定");
        Background = new SolidColorBrush(Color.FromRgb(32, 32, 32));
        Width = 1200;
        Height = 800;
        MinWidth = 640;
        MinHeight = 480;
        AllowDrop=true;
        PreviewDragOver+=(_,e)=> {if(e.Data.GetDataPresent(DataFormats.FileDrop)){e.Effects=DragDropEffects.Copy;e.Handled=true;}};
        PreviewDrop+=(_,e)=> {if(e.Data.GetData(DataFormats.FileDrop) is string[] paths){e.Handled=true;_runtime.RouteSettingsDrop(paths);}};
        WindowStyle = WindowStyle.SingleBorderWindow;
        ResizeMode = ResizeMode.CanResize;
        ShowInTaskbar = true;
        Topmost = false;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;

        Loaded += OnLoaded;
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        WindowAppearance.ApplyDarkTitleBar(this);
        _runtime.ApplyAppIcon(this);
        CursorDisplaySize.Observe(this, PostMessage);
    }

    public void PostMessage(object payload)
    {
        try
        {
            PostSerialized(JsonSerializer.Serialize(payload,BridgeJson));
        }
        catch
        {
            // The window may be closing; the runtime remains valid.
        }
    }
    public void PostSerialized(string json){try{_webView?.CoreWebView2?.PostWebMessageAsJson(json);}catch{}}

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            var environment = await _runtime.GetEnvironmentAsync();
            var webView = new WebView2
            {
                HorizontalAlignment = HorizontalAlignment.Stretch,
                VerticalAlignment = VerticalAlignment.Stretch,
                DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 32, 32, 32)
            };
            Content = webView;
            _webView = webView;
            await webView.EnsureCoreWebView2Async(environment);

            var core = webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = _runtime.Options.Debug;
            core.Settings.AreDevToolsEnabled = _runtime.Options.Debug;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = _runtime.Options.Debug;
            core.NewWindowRequested+=(_,args)=>{
                args.Handled=true;
                if(args.IsUserInitiated&&Uri.TryCreate(args.Uri,UriKind.Absolute,out var uri)&&uri.Scheme=="https"&&uri.Host=="wiki.biligame.com")Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
            };
            core.SetVirtualHostNameToFolderMapping(
                "azurlane.local",
                _runtime.Paths.FrontendDirectory,
                CoreWebView2HostResourceAccessKind.Allow);
            core.WebMessageReceived += (_, args) => {
                using var message=JsonDocument.Parse(args.WebMessageAsJson);
                if(message.RootElement.TryGetProperty("type",out var type)&&type.GetString() is "library.drop" or "sr.drop" or "cursor.drop") {
                    var paths=args.AdditionalObjects.OfType<CoreWebView2File>().Select(file=>file.Path).ToArray();
                    if(paths.Length>0)_runtime.RouteSettingsDrop(paths,type.GetString());
                } else _runtime.HandleMessage("settings", args.WebMessageAsJson);
            };
            core.SetVirtualHostNameToFolderMapping("index.local",_runtime.Paths.DataDirectory,CoreWebView2HostResourceAccessKind.Allow);

            var hostInfo = new
            {
                surface = "settings",
                mode = _runtime.Options.Mode == HostMode.Lively ? "lively" : "standalone",
                wallpaperId = _runtime.Options.WallpaperId,
                version = _runtime.Product.Version,
                language = _runtime.InterfaceLanguage,
                cacheDirectory = _runtime.Paths.CacheDirectory,
                frontendDirectory = _runtime.Paths.FrontendDirectory,
                settingsUrl = "https://azurlane.local/settings.html",
                customFonts=_runtime.FontFaces(),
                cursor=JsonSerializer.SerializeToNode(_runtime.ActiveCursor,BridgeJson),
                cursorSize=CursorDisplaySize.Read(this),
                iconStyle=_runtime.IconStyle,
                fonts=Fonts.SystemFontFamilies.Select(font=>font.Source).OrderBy(name=>name).ToArray(),
                debug = _runtime.Options.Debug,
                test = _runtime.Options.TestMode
            };
            var json = JsonSerializer.Serialize(hostInfo);
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "window.__HOST__ = " + json + ";");

            core.Navigate("https://azurlane.local/settings.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                this,
                "Settings initialization failed.\n\n" + ex.Message,
                "AzurLane Wallpaper Settings",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Close();
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        try { _webView?.Dispose(); } catch { }
        _webView = null;
        base.OnClosed(e);
    }
}
