using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using System.Linq;
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;

namespace AzurLaneWallpaper;

/// <summary>
/// Runtime state and command bus shared by the Live2D window and the
/// independent Settings window. Neither window reaches into the other
/// window's UI controls; both exchange JSON through this object.
/// </summary>
public sealed partial class AppRuntime
{
    private const int MaxLogEntries = 300;
    private readonly object _logGate = new();
    private readonly List<JsonElement> _logs = new();
    private Task<CoreWebView2Environment>? _environmentTask;
    private readonly bool _preferHighPerformanceGpuAtStartup;
    private JsonElement? _live2dStatus;
    private JsonElement? _inventory;

    public AppRuntime(HostOptions options)
    {
        Options = options;
        Paths = new PathManager(options);
        Product=ProductInformation.Load(Paths.InformationFile);
        LoadInterfaceLanguage();
        Library = new WallpaperLibrary(Paths.DataDirectory,()=>WallpaperTools.ThumbnailFormat,Path.Combine(Paths.RuntimeDirectory,"Vips","bin","vips.exe"),Paths.BaseDirectory,Paths.WallpapersDirectory);
        RelocatePortableData();
        var cnMerge = new CnWallpaperMerge(Paths.DataDirectory);
        var localData = ManagedResourceMerge.IsInside(Paths.BaseDirectory, Paths.DataDirectory);
        try
        {
            if (localData) cnMerge.Recover(Library);
        }
        catch (Exception error) { LogHostError("cn-wallpaper-merge", error); }
        LoadDefaults();
        _preferHighPerformanceGpuAtStartup=Performance.PreferHighPerformanceGpu;
        Online=new OnlineService(Paths.DataDirectory,Library,QueueOnlineUpdate);
        Online.MusicSourceCatalogFile=Path.Combine(Paths.ApplicationDirectory,"MusicSources.json");
        Online.AudioVgmstream=Paths.VgmstreamExe;
        Online.UseDownloadWorker=true;
        Online.DownloadSettings=()=>Defaults.Downloads;
        Online.DownloadParallelism=()=>Performance.DownloadConcurrency;
        Online.MixedDownloadServers=()=>Performance.MixedDownloadServers;
        Online.AudioStorageFormat=()=>Defaults.AudioStorageFormat;Online.AudioConcurrency=()=>Performance.AudioConcurrency;Online.AudioFfmpeg=Paths.FfmpegExe;Online.AudioMutationBlocked=()=>_audioMutationActive||localData&&cnMerge.HasPendingMigration;
        Library.UpgradePathIndex();
        _usageTimer=new System.Windows.Threading.DispatcherTimer{Interval=TimeSpan.FromSeconds(30)};
        _usageTimer.Tick+=(_,_)=>FlushUsage();_usageTimer.Start();
    }

    public HostOptions Options { get; }
    public PathManager Paths { get; }
    public WallpaperLibrary Library { get; }
    public OnlineService Online {get;}
    private int _onlineRevision;
    private string? _audioSupplementSignature;
    private int _onlineUpdateQueued;
    private void QueueOnlineUpdate()
    {
        if(Interlocked.Exchange(ref _onlineUpdateQueued,1)!=0)return;
        var dispatcher=System.Windows.Application.Current.Dispatcher;
        dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Background,(Action)(async()=>
        {
            await Task.Delay(150);
            Interlocked.Exchange(ref _onlineUpdateQueued,0);
            SendOnlineState(includePlan:false);
        }));
    }
    private async Task SendInitialOnlineStateAsync()
    {
        if(Settings is not {} window)return;
        // Build and serialize the multi-thousand-entry data on a worker.
        // Background progress updates still use the small status response.
        try
        {
            var message=new{type="online.state",state=Online.State(includeCatalog:true)};
            var json=await Task.Run(()=>JsonSerializer.Serialize(message,SettingsWindow.BridgeJson));
            if(Settings==window)window.PostSerialized(json);
        }
        catch(Exception error){LogHostError("online-state",error);}
    }

    public void SendOnlineState(bool includeCatalog=false,bool includePlan=true)
    {
        Settings?.PostMessage(new{type="online.state",state=Online.State(includeCatalog,includePlan)});SendTasks();
        if(_onlineRevision==Online.LibraryRevision)return;
        _onlineRevision=Online.LibraryRevision;LibraryRevision++;
        _=RefreshDownloadedLibrary();
    }
    private async Task RefreshDownloadedLibrary()
    {
        var current=CurrentItem;
        if(current is not null)
        {
            try
            {
                var refreshed=await Task.Run(()=>Library.Find(current.Id));
                if(refreshed is not null&&ReferenceEquals(CurrentItem,current))
                    RefreshDownloadedItem(current,refreshed);
            }
            catch(Exception error){LogHostError("download-library-state",error);}
        }
        SendLibraryState();
    }
    private void RefreshDownloadedItem(LibraryItem current,LibraryItem refreshed)
    {
            var resourceChanged=current.ResourceDirectory!=refreshed.ResourceDirectory||current.ResourceRevision!=refreshed.ResourceRevision;
            CurrentItem=refreshed;
            if(resourceChanged)_ = Live2D?.NavigateItemAsync(refreshed);
            var signature=refreshed.Id+":"+refreshed.SupplementDirectory+":"+(refreshed.SupplementDirectory is not null?Directory.GetLastWriteTimeUtc(refreshed.SupplementDirectory).Ticks:0);
            if(signature!=_audioSupplementSignature&&refreshed.SupplementDirectory is not null){
                _audioSupplementSignature=signature;if(!resourceChanged)_ = Live2D?.ReloadAudioAsync(refreshed);
            }
    }
    public LibraryItem? CurrentItem { get; private set; }
    private readonly System.Windows.Threading.DispatcherTimer _usageTimer;
    private long _usageAt=Environment.TickCount64;
    public void FlushUsage(){var now=Environment.TickCount64;var seconds=(now-_usageAt)/1000d;_usageAt=now;if(CurrentItem is not null)Library.AddUsage(CurrentItem.Id,seconds);}
    public bool LibraryBusy { get; private set; }
    public string? LibraryError { get; private set; }
    public long LibraryRevision { get; private set; }
    public async Task<LibraryItem?> InitializeLibraryAsync()
    {
        var name=Options.WallpaperId=="default"?"sebao_2":Options.WallpaperId;
        var fallback=Path.Combine(Paths.WallpapersDirectory,name);
        var selection=await Task.Run(()=>Library.StartupSelection(Options.LibraryItemId,Options.WallpaperId=="default",fallback));
        if(selection.Empty)
        {
            await Library.ScanAsync();
            selection=await Task.Run(()=>Library.StartupSelection(Options.LibraryItemId,Options.WallpaperId=="default",fallback));
        }
        var id=selection.Id;
        if(id is not null)
        {
            try{CurrentItem=await Task.Run(()=>Library.Select(id));}
            catch(Exception e) when(e is IOException or KeyNotFoundException){LibraryError=e.Message;}
        }
        return CurrentItem;
    }
    public Live2DWindow? Live2D { get; private set; }
    public SettingsWindow? Settings { get; private set; }

    public string LogDirectory => Path.Combine(Paths.CacheDirectory, "logs");
    public string LogFilePath => Path.Combine(LogDirectory, $"live2d-{DateTime.Now:yyyyMMdd}.log");

    public bool ShouldOpenSettings =>
        Options.OpenSettings ||
        (Options.Mode == HostMode.Standalone && !Options.NoSettings && !Options.TestMode);

    public void AttachLive2D(Live2DWindow window)
    {
        Live2D = window;
        InitializeShortcuts();
    }

    public void DetachLive2D(Live2DWindow window)
    {
        if (ReferenceEquals(Live2D, window)) Live2D = null;
        _shortcuts?.Dispose();_shortcuts=null;
        _webWallpaperPreview?.Dispose();
        _webWallpaperPreview = null;
        StopInteractionScans();
        StopTaskQueue();_thumbnailStopped=true;_thumbnailQueue.Clear();_thumbnailPriority.Clear();_thumbnailCancellation?.Cancel();_usageTimer.Stop();
        _networkPreviewPaused=true;_networkPreviews.Clear();_networkPreviewCancellation?.Cancel();Online.Stop();
    }

    public Task<CoreWebView2Environment> GetEnvironmentAsync()
    {
        return _environmentTask ??= CreateEnvironmentAsync();
    }
    private Task<CoreWebView2Environment>? _exportEnvironment;
    private string WebViewBrowserArguments => _preferHighPerformanceGpuAtStartup
        ? "--autoplay-policy=no-user-gesture-required --force_high_performance_gpu"
        : "--autoplay-policy=no-user-gesture-required";
    public Task<CoreWebView2Environment> GetExportEnvironmentAsync()=>_exportEnvironment??=CoreWebView2Environment.CreateAsync(Paths.BrowserDirectory,
        Path.Combine(Paths.CacheDirectory,"export-browser",Options.Cdp?"test-"+Options.CdpPort:"default"),
        new CoreWebView2EnvironmentOptions{AdditionalBrowserArguments=WebViewBrowserArguments+" --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"});

    private Task<CoreWebView2Environment> CreateEnvironmentAsync()
    {
        var options = new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = WebViewBrowserArguments };
        if (Options.Cdp)
        {
            options.AdditionalBrowserArguments += $" --remote-debugging-port={Options.CdpPort}";
        }
        return CoreWebView2Environment.CreateAsync(
            browserExecutableFolder: Paths.BrowserDirectory,
            userDataFolder: Paths.WebView2DataDirectory,
            options: options);
    }

    public void OpenSettings()
    {
        if (Settings is { } existing)
        {
            // A window that is still loading must not be duplicated by a
            // second open request (double click, repeated hotkey).
            if (existing.IsLoaded) existing.Activate();
            return;
        }

        var window = new SettingsWindow(this);
        window.Closed += (_, _) =>
        {
            if (ReferenceEquals(Settings, window)) Settings = null;
            SendLive2D(new{type="runtime.command",command="settings.observe",value=false});
            SendLive2D(new{type="runtime.command",command="layer.pick",value=new{enabled=false}});
            SendLive2D(new{type="runtime.command",command="layer.select",value=new{solo=false,locate=false}});
            if(CurrentItem?.Kind=="picture")SendLive2D(new{type="runtime.command",command="picture.inspect",value=new{}});
            if(CurrentItem?.Kind=="spine")SendLive2D(new{type="runtime.command",command="spine.inspect",value=new{}});
        };
        Settings = window;
        window.Show();
        SendLive2D(new{type="runtime.command",command="settings.observe",value=true});
    }

    public void CloseSettings()
    {
        Settings?.Close();
    }

    public void HandleMessage(string surface, string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return;
            var type = root.TryGetProperty("type", out var typeElement)
                ? typeElement.GetString()
                : null;
            if (string.IsNullOrWhiteSpace(type)) return;

            switch (type)
            {
                case "spine.effects.request":
                    if(surface=="live2d")_ = ReplySpineEffectsAsync(root.Clone());
                    break;
                case "spine.interaction.source":
                case "spine.interaction.voice":
                    if(surface=="live2d")_ = ReplySpineInteractionAsync(type,root.Clone());
                    break;
                case "flow.visit":if(surface=="live2d")SaveFlowVisit(root);break;
                case "flow.routes":if(surface=="live2d")SaveFlowEdges(root);break;
                case "flow.state":
                case "variable.locations":
                case "variable.goto.result":
                    if(surface=="live2d"&&CurrentItem?.Id==root.GetProperty("itemId").GetString())Settings?.PostSerialized(json);
                    break;
                case "blackMasks.state":
                    if(surface=="live2d"&&CurrentItem?.Id==root.GetProperty("itemId").GetString())Settings?.PostSerialized(json);
                    break;
                case "spine.framing.cache":SaveFramingCache(root);break;
                case "layer.pick.state":
                case "layer.pick.result":
                case "layer.preview":
                    if(surface=="live2d" && CurrentItem?.Id==root.GetProperty("wallpaperId").GetString()&&json.Length<8_000_000)Settings?.PostMessage(root.Clone());
                    break;
                case "wallpaper.camera":
                    if(surface=="live2d"&&Settings is {} cameraPanel&&CurrentItem?.Id==root.GetProperty("itemId").GetString())
                        cameraPanel.PostSerialized(json);
                    break;
                case "live2d.loadError":
                    if(surface=="live2d"&&root.TryGetProperty("useRequest",out var failedUse))
                        Live2D?.FinishWallpaperUse(failedUse.GetString(),root.GetProperty("error").GetString());
                    break;
                case "live2d.ready":
                case "live2d.status":
                    if(surface=="live2d"&&type=="live2d.ready"&&root.TryGetProperty("useRequest",out var readyUse))
                        Live2D?.FinishWallpaperUse(readyUse.GetString());
                    StoreLive2DState(root);
                    if(type=="live2d.ready" && CurrentItem is not null && root.TryGetProperty("animations",out var actions))
                        Library.Inventory(CurrentItem.Id, actions.EnumerateArray().Select(x=>x.GetString()!).Where(x=>x is not null));
                    if(surface=="live2d"&&type=="live2d.ready")
                    {
                        ApplySavedSubtitleFont();
                        if(CurrentItem is {} readyItem)_=Live2D?.ReloadAudioAsync(readyItem,linkInstalled:true);
                        SendDefaultMusic(DefaultMusic());
                    }
                    if (type == "live2d.ready" && surface == "live2d" && CurrentItem is { Kind: "live2d" } liveItem &&
                        root.TryGetProperty("itemId", out var readyId) && readyId.ValueEquals(liveItem.Id))
                        _ = LoadCurrentInteractionIndexAsync(liveItem);
                    SendSettingsState(includeInventory:root.TryGetProperty("inventory",out _),inventoryReady:type=="live2d.ready");
                    break;
                case "live2d.log":
                    StoreLog(root);
                    break;
                case "motion.progress":
                    if(surface=="live2d"&&CurrentItem is {} playing&&root.TryGetProperty("itemId",out var progressOwner)&&progressOwner.ValueEquals(playing.Id))
                        Settings?.PostMessage(root);
                    break;
                case "picture.preview":
                case "spine.preview":
                case "spine.export.plan":Settings?.PostMessage(root);break;
                case "spine.capture.background":
                    if(surface=="live2d"&&CurrentItem is {Kind:"spine"} item&&root.GetProperty("itemId").GetString()==item.Id)
                    {
                        var export=System.Text.Json.Nodes.JsonNode.Parse(root.GetProperty("options").GetRawText())!.AsObject();
                        export["itemId"]=item.Id;export["format"]="png";
                        ForwardCommand(JsonSerializer.SerializeToElement(new{command="export.picture",value=export}));
                    }
                    break;
                case "live2d.capture":
                    try{SaveCapture(root);}catch(Exception e){Settings?.PostMessage(new{type="export.error",error=e.Message});}
                    break;
                case "settings.ready":
                case "host.requestState":
                    SendUpdateState();
                    SendLibraryState();SendTasks(true);
                    SendMusicDownloadOptions();SendMusicDownloadProgress();
                    SendSettingsState(includeLogs:true,includeInventory:true);
                    if (type == "host.requestState")
                    {
                        SendLive2D(new Dictionary<string, object?>
                        {
                            ["type"] = "runtime.command",
                            ["command"] = "request.status"
                        });
                    }
                    break;
                case "settings.command":
                    ForwardCommand(root);
                    break;
                case "library.thumbnail":
                    if(CurrentItem is {ActualThumbnailCleared:false} && root.GetProperty("itemId").GetString()==CurrentItem.Id)
                    {
                        if(WallpaperTools.ThumbnailIgnoreBlackMasks)QueueThumbnails([CurrentItem.Id],force:true,automatic:true);
                        else {Library.Thumbnail(CurrentItem.Id,root.GetProperty("dataUrl").GetString()!);SendLibraryState();}
                    }
                    break;
                case "library.preferences":
                    // A renderer's final save may arrive just after another
                    // object is selected. Persist it to its own ID, not CurrentItem.
                    var preferenceId=root.GetProperty("itemId").GetString();
                    if(preferenceId is not null)
                        Library.Preferences(preferenceId,root.GetProperty("value"));
                    break;
                case "settings.clearLogs":
                    ClearLogs();
                    break;
                case "host.openSettings":
                    OpenSettings();
                    break;
                case "host.closeSettings":
                    CloseSettings();
                    break;
                case "host.openLive2D":
                    Live2D?.Reveal();
                    break;
            }
        }
        catch (Exception ex)
        {
            // A malformed web message must never crash the host.
            LogHostError(surface, ex);
        }
    }

    private void StoreLive2DState(JsonElement root)
    {
        if(CurrentItem?.Kind=="picture"&&root.TryGetProperty("status",out var ps)&&ps.TryGetProperty("config",out var pc)&&pc.TryGetProperty("pictureVariants",out var pv)&&pv.GetArrayLength()>0&&CurrentItem.PictureVariantCount!=pv.GetArrayLength()){CurrentItem.PictureVariantCount=pv.GetArrayLength();Library.PictureCount(CurrentItem.Id,pv.GetArrayLength());SendLibraryState();}

        if(CurrentItem?.Kind=="spine"&&root.TryGetProperty("status",out var ds)&&ds.TryGetProperty("model",out var dm)&&dm.TryGetProperty("durationSeconds",out var dt)&&dt.TryGetDouble(out var duration)&&double.IsFinite(duration)&&duration>0&&Math.Abs(CurrentItem.DurationSeconds-duration)>.01){CurrentItem.DurationSeconds=duration;Library.Duration(CurrentItem.Id,duration);SendLibraryState();}

        if (root.TryGetProperty("status", out var status))
        {
            _live2dStatus = status.Clone();
        }
        if (root.TryGetProperty("inventory", out var inventory))
        {
            _inventory = inventory.Clone();
        }
    }

    private void SaveCapture(JsonElement root)
    {
        var captureOptions=root.TryGetProperty("exportOptions",out var capture)?capture:JsonSerializer.SerializeToElement(new{});
        var resourceName=root.TryGetProperty("resourceName",out var rn)?rn.GetString():Options.WallpaperId;
        var item=CurrentItem?.Name==resourceName?CurrentItem:Library.Snapshot().Items.FirstOrDefault(i=>i.Name==resourceName);
        var job=BeginRecordedTask("image",resourceName??"保存当前帧",System.Text.Json.Nodes.JsonNode.Parse(captureOptions.GetRawText())?.AsObject());
        job.ItemId=item?.Id;
        try
        {
        const string prefix = "data:image/png;base64,";
        var data = root.GetProperty("dataUrl").GetString();
        if (data is null || !data.StartsWith(prefix, StringComparison.Ordinal) || data.Length > 100_000_000)
            throw new InvalidDataException("Invalid screenshot payload");
        var bytes = Convert.FromBase64String(data[prefix.Length..]);
        if (bytes.Length < 8 || bytes[0] != 137 || bytes[1] != 80 || bytes[2] != 78 || bytes[3] != 71)
            throw new InvalidDataException("Invalid PNG screenshot");
        var directory = ResolveExportDirectory(captureOptions.TryGetProperty("outputDirectory",out var od)?od.GetString():null,false);
        Directory.CreateDirectory(directory);
        var resource = root.TryGetProperty("resourceName", out var resourceElement) ? resourceElement.GetString() : Options.WallpaperId;
        resource = Path.GetFileName(resource ?? "live2d");
        foreach (var invalid in Path.GetInvalidFileNameChars()) resource = resource.Replace(invalid, '_');
        if (string.IsNullOrWhiteSpace(resource)) resource = "live2d";
        // Character name is omitted until a subtitle language/name is available.
        var kind=item?.Kind=="picture"?"picture":item?.Kind is "spine" or "video"?"wallpages":"live2d";
        var stem = $"{resource}_{kind}_{DateTime.Now:yyyy-MM-ddHHmmss}";
        if(item is not null){var named=ResolveOutputName(item,captureOptions,System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(16,4)),System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(20,4)));directory=NameDirectory(directory,named);stem=named.Name;}
        var path = ReserveExport(directory,stem,".png");
        try { using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write); file.Write(bytes); }
        finally { ReleaseExport(path); }
        job.Output=path;job.Files.Add(path);job.Progress="已保存当前帧";FinishRecordedTask(job);
        Settings?.PostMessage(new { type = "export.completed", path });
        }
        catch(Exception e){FinishRecordedTask(job,"failed",e.Message);throw;}
    }

    private void StoreLog(JsonElement root)
    {
        if (!root.TryGetProperty("entry", out var entry) || entry.ValueKind != JsonValueKind.Object)
        {
            return;
        }

        var clone = entry.Clone();
        lock (_logGate)
        {
            _logs.Add(clone);
            if (_logs.Count > MaxLogEntries)
            {
                _logs.RemoveRange(0, _logs.Count - MaxLogEntries);
            }
            AppendLogFile(clone);
        }

        Settings?.PostMessage(new Dictionary<string, object?>
        {
            ["type"] = "settings.log",
            ["entry"] = clone
        });
    }

    private void AppendLogFile(JsonElement entry)
    {
        try
        {
            Directory.CreateDirectory(LogDirectory);
            var at = entry.TryGetProperty("at", out var atElement) ? atElement.GetString() : null;
            var level = entry.TryGetProperty("level", out var levelElement) ? levelElement.GetString() : "info";
            var message = entry.TryGetProperty("message", out var messageElement) ? messageElement.GetString() : "";
            var data = entry.TryGetProperty("data", out var dataElement) && dataElement.ValueKind != JsonValueKind.Null
                ? dataElement.GetRawText()
                : null;
            if (data is { Length: > 2000 }) data = data[..2000] + "…";
            var line = new StringBuilder()
                .Append(at ?? DateTimeOffset.Now.ToString("O"))
                .Append(" [").Append((level ?? "info").ToUpperInvariant()).Append("] ")
                .Append(message);
            if (!string.IsNullOrEmpty(data)) line.Append(" | ").Append(data);
            line.AppendLine();
            File.AppendAllText(LogFilePath, line.ToString(), new UTF8Encoding(false));
        }
        catch
        {
            // Logging must never take down the runtime.
        }
    }

    private List<JsonElement> SnapshotLogs()
    {
        lock (_logGate)
        {
            return new List<JsonElement>(_logs);
        }
    }

    private void ClearLogs()
    {
        lock (_logGate)
        {
            _logs.Clear();
            try
            {
                Directory.CreateDirectory(LogDirectory);
                File.WriteAllText(LogFilePath, string.Empty, new UTF8Encoding(false));
            }
            catch
            {
                // The in-memory view can still be cleared if the file is locked.
            }
        }
        Settings?.PostMessage(new Dictionary<string, object?>
        {
            ["type"] = "settings.logs",
            ["logs"] = Array.Empty<JsonElement>(),
            ["defaults"] = Defaults,
            ["productInformation"]=Product,
            ["logFile"] = LogFilePath
        });
    }

    private async void ForwardCommand(JsonElement root)
    {
        root=root.Clone(); // Commands outlive the incoming WebMessage JsonDocument.
        if (!root.TryGetProperty("command", out var commandElement)) return;
        var command = commandElement.GetString();
        if (string.IsNullOrWhiteSpace(command)) return;
        if (await HandleUpdateCommand(command, root.TryGetProperty("value", out var updateValue) ? updateValue : default)) return;
        if (_updatePhase == "installing") return;
        if(ResetSettings(command,root.TryGetProperty("value",out var resetValue)?resetValue:default))return;
        if(await HandleFonts(command,root.TryGetProperty("value",out var fontValue)?fontValue:default))return;
        if(command=="export.background.preview"){_ = ReadBackgroundPreview(root.GetProperty("value").Clone());return;}
        if(command=="palette.compute"){_ = ComputePalettes(root.GetProperty("value"));return;}
        if(command=="naming.preview"){_ = PreviewOutputName(root.GetProperty("value").Clone());return;}
        if(command=="host.language"){SetInterfaceLanguage(root.GetProperty("value").GetString()??"zh-CN");SendWallpaperDetails();return;}
        if(HandleWallpaperDetails(command,root.TryGetProperty("value",out var details)?details:default))return;
        if(await HandleConfigurationAsync(command,root.TryGetProperty("value",out var cv)?cv:default))return;
        if(await HandleCursorCommand(command,cv))return;
        if(HandleWebWallpaper(command,cv))return;
        if(HandleAppIcon(command,cv))return;
        if(HandleWallpaperTools(command,root.TryGetProperty("value",out var wt)?wt:default))return;
        if (command == "variable.index.state") { SendInteractionBatchProgress(); return; }
        if (command == "variable.index.scan")
        {
            var force = cv.ValueKind == JsonValueKind.Object && cv.TryGetProperty("skipCompleted", out var skip) &&
                skip.ValueKind == JsonValueKind.False;
            _ = ScanInteractionLibraryAsync(!force);
            return;
        }
        if(HandleExternalPrograms(command,root.TryGetProperty("value",out var externalValue)?externalValue:default))return;
        if(await HandleSr(command,root.TryGetProperty("value",out var srValue)?srValue:default))return;
        if(await HandleFavoriteAsync(command,root.TryGetProperty("value",out var favoriteValue)?favoriteValue:default))return;
        if(command.StartsWith("online."))
        {
            try
            {
                var v=root.TryGetProperty("value",out var ov)?ov:default;
                if(command is "online.history" or "online.history.clearEmpty")
                {
                    try
                    {
                        int? removed=command=="online.history.clearEmpty"?Online.ClearCatalogHistoryWithoutAdditions():null;
                        Settings?.PostMessage(new{type="online.history",records=Online.CatalogHistory,removed});
                    }
                    catch(Exception error){Settings?.PostMessage(new{type="online.history",error=error.Message});}
                    return;
                }
                if(command=="online.refresh")await Online.RefreshCatalogAsync();
                else if(command=="online.metadata.refresh")await Online.RefreshWikiAsync();
                else if(command=="online.metadata.item")await Online.RefreshItemMetadataAsync(v.TryGetProperty("id",out var metadataId)?metadataId.GetString():null,v.TryGetProperty("key",out var metadataKey)?metadataKey.GetString():null);
                else if(command=="online.state"){await SendInitialOnlineStateAsync();return;}
                else if(command=="online.audio.identify"){
                    var target=await Online.IdentifyAudioItemAsync(v.GetProperty("id").GetString()!);SendOnlineState(true);
                    Settings?.PostMessage(new{type="online.audio.target",key=target.Resource.Key,path=target.Local.ResourceDirectory,server=target.Resource.Servers.Contains("JP")?"JP":target.Resource.Servers[0],voice=v.GetProperty("voice").GetBoolean(),languages=v.GetProperty("languages").EnumerateArray().Select(x=>x.GetString()!).ToArray()});
                }
                else if(command=="online.redownload.identify"){
                    var target=await Online.IdentifyAudioItemAsync(v.GetProperty("id").GetString()!);SendOnlineState(true);
                    var preferred=target.Local.Metadata is {} meta&&meta.TryGetProperty("sourceClient",out var source)&&source.TryGetProperty("client",out var client)?client.GetString():null;
                    var server=Defaults.Downloads.PreferOriginalServer&&preferred is not null&&target.Resource.Servers.Contains(preferred)?preferred:Defaults.Downloads.Server;
                    Settings?.PostMessage(new{type="online.redownload.target",key=target.Resource.Key,replaceItemId=target.Local.Id,server});
                }
                else if(command=="online.redownload.plan")await Online.RedownloadPlanAsync(v.GetProperty("key").GetString()!,v.GetProperty("server").GetString()!,v.TryGetProperty("replaceItemId",out var rid)?rid.GetString():null,v.TryGetProperty("voice",out var rv)&&rv.GetBoolean(),v.GetProperty("languages").EnumerateArray().Select(x=>x.GetString()!).ToArray(),v.TryGetProperty("voiceServer",out var rvs)?rvs.GetString():null,v.TryGetProperty("voiceVariant",out var rvar)?rvar.GetInt32():1,v.TryGetProperty("autoFallback",out var rfb)?rfb.GetBoolean():null);
                else if(command=="online.estimate")await Online.EstimateAsync();
                else if(command=="online.plan")await Online.PlanAsync(v.GetProperty("key").GetString()!,v.GetProperty("server").GetString()!,v.TryGetProperty("voice",out var voice)?voice.GetBoolean():v.GetProperty("key").GetString()!.StartsWith("live2d:"),v.TryGetProperty("languages",out var langs)?langs.EnumerateArray().Select(x=>x.GetString()!).ToArray():v.GetProperty("key").GetString()!.StartsWith("live2d:")?["CN","JP","EN"]:[],v.TryGetProperty("voiceServer",out var vs)?vs.GetString():null,v.TryGetProperty("voiceVariant",out var variant)?variant.GetInt32():1,v.TryGetProperty("autoFallback",out var fb)?fb.GetBoolean():null);
                else if(command=="online.supplement.plan")await Online.SupplementPlanAsync(v.GetProperty("key").GetString()!,v.GetProperty("server").GetString()!,v.GetProperty("path").GetString()!,v.TryGetProperty("voice",out var sv)&&sv.GetBoolean(),v.GetProperty("languages").EnumerateArray().Select(x=>x.GetString()!).ToArray(),v.TryGetProperty("voiceServer",out var svs)?svs.GetString():null,v.TryGetProperty("voiceVariant",out var svar)?svar.GetInt32():1);
                else if(command=="online.enqueue"){
                    var plan=Online.CurrentPlan??throw new InvalidOperationException("请先生成下载清单");
                    if(v.ValueKind==JsonValueKind.String&&v.GetString()!=plan.Key)throw new InvalidOperationException("下载清单已改变，请重新确认");
                    if(v.ValueKind==JsonValueKind.Object&&v.GetProperty("id").GetString()!=plan.Id)throw new InvalidOperationException("下载选项已改变，请重新确认清单");
                    Online.Enqueue(plan);
                }
                else if(command=="online.batch"){
                    var keys=v.GetProperty("keys").EnumerateArray().Select(x=>x.GetString()!).Distinct().ToArray();
                    var sources=v.TryGetProperty("sources",out var sourceMap)?sourceMap.Deserialize<Dictionary<string,string>>():null;
                    await Online.BatchAsync(keys,v.GetProperty("server").GetString()!,v.TryGetProperty("voice",out var bv)&&bv.ValueKind!=JsonValueKind.Null?bv.GetBoolean():null,sources);
                }
                else if(command=="online.batch.control")await Online.ControlBatchAsync(v.GetString()!);
                else if(command=="online.link"){
                    var id=await Online.LinkAsync(v.GetProperty("key").GetString()!,v.GetProperty("server").GetString()!,v.GetProperty("path").GetString()!);
                    FlushUsage();CurrentItem=Library.Select(id);_live2dStatus=null;_inventory=null;await Live2D!.NavigateItemAsync(CurrentItem);
                }
                else if(command=="online.wiki"){
                    var resource=Online.Find(v.GetString()!);var title=resource.ShipNames.GetValueOrDefault("CN");
                    if(!string.IsNullOrEmpty(title))Process.Start(new ProcessStartInfo("https://wiki.biligame.com/blhx/"+Uri.EscapeDataString(title)){UseShellExecute=true});
                }
                else if(command=="online.control")Online.Control(v.GetProperty("id").GetString()!,v.GetProperty("action").GetString()!);
                else if(command=="online.controlAll")Online.ControlAll(v.GetString()!);
                SendOnlineState(command is "online.refresh" or "online.metadata.refresh" or "online.metadata.item");
                if(command is "online.refresh" or "online.metadata.refresh" or "online.metadata.item" or "online.link")SendLibraryState();
            }
            catch(Exception e){Settings?.PostMessage(new{type="online.error",error=e.Message});}
            return;
        }
        if(command=="host.openUpdates"){Process.Start(new ProcessStartInfo(Product.UpdateUrl){UseShellExecute=true});return;}
        if(command=="host.openGithub"){Process.Start(new ProcessStartInfo(Product.GithubUrl){UseShellExecute=true});return;}
        if(command=="host.openGithubReleases"){Process.Start(new ProcessStartInfo(Product.GithubReleasesUrl){UseShellExecute=true});return;}
        if(command=="host.openExports"){var directory=ResolveExportDirectory(null,true);Directory.CreateDirectory(directory);Process.Start(new ProcessStartInfo(directory){UseShellExecute=true});return;}
        if(command=="audio.music.download"){
            await DownloadBackgroundMusicAsync(root.TryGetProperty("value",out var musicDownload)?musicDownload:default);return;
        }
        if(command=="audio.music.options"){SendMusicDownloadOptions();return;}
        if(command is "audio.importMusic" or "audio.importDefaultMusic" or "audio.defaultMusic"){
            var file=root.TryGetProperty("value",out var musicPath)&&musicPath.ValueKind==JsonValueKind.String?musicPath.GetString():null;
            try{
                if(command=="audio.defaultMusic"){SetDefaultMusic(file??"");SendLibraryState();}
                else await ImportBackgroundAudioAsync(file,command=="audio.importDefaultMusic");
            }
            catch(Exception e){Settings?.PostMessage(new{type="audio.music.error",error=e.Message});}return;
        }
        if(command is "managed.merge.scan" or "managed.merge.apply" or "managed.merge.cancel"){await HandleManagedMerge(command,root.GetProperty("value"));return;}
        if(command is "library.clear.review" or "library.clear.apply"){await HandleWallpaperClear(command,root.GetProperty("value"));return;}
        if(command.StartsWith("audio.tools.",StringComparison.Ordinal)){await HandleAudioTools(command,root.TryGetProperty("value",out var at)?at:default);return;}
        if(command=="host.shortcuts"){
            var shortcutValue=root.GetProperty("value");ShortcutsEnabled=shortcutValue.GetProperty("enabled").GetBoolean();
            ShortcutCommands=shortcutValue.GetProperty("commands").EnumerateArray().Select(x=>x.GetString()!).Where(x=>new[]{"pause","screenshot","settings"}.Contains(x)).ToArray();
            ShortcutErrors=_shortcuts?.Configure(ShortcutsEnabled,ShortcutCommands)??new();
            File.WriteAllText(Path.Combine(Paths.DataDirectory,"shortcuts.json"),JsonSerializer.Serialize(new{enabled=ShortcutsEnabled,commands=ShortcutCommands}));SendLibraryState();return;
        }
        if(HandleTaskCommand(command,root.TryGetProperty("value",out var taskValue)?taskValue:default))return;
        if(HandlePerformance(command,root.TryGetProperty("value",out var perfValue)?perfValue:default))return;
        if(command=="export.picture.cancel"){CancelExportKind("image");return;}
        if(command=="export.video.cancel"){CancelExportKind("video");return;}
        if(command is "export.picture" or "export.video"){
            try{await QueueExport(root.GetProperty("value"),command=="export.video");}
            catch(Exception e){Settings?.PostMessage(new{type="export.error",error=e.Message});}return;
        }
        if(command=="terminal.snapshot"){await ReadTerminalAsync();return;}
        if(command=="export.dialog.info"){await ReadExportDialog(root.GetProperty("value"));return;}
        if(command=="export.preview"){await QueueVideoPreview(root.GetProperty("value"));return;}
        if(command.StartsWith("layer.analysis.",StringComparison.Ordinal)){await HandleLayerAnalysis(command,root.TryGetProperty("value",out var av)?av:default);return;}
        if(command=="library.cardMetrics"){await ReadCardMetrics(root.GetProperty("value"));return;}
        if(command=="wallpaper.stats"){await HandleWallpaperStatistics();return;}
        if(command=="network.preview.convert"){await ConvertNetworkPreviews(root.GetProperty("value"));return;}
        if(command=="network.preview.request"){await QueueNetworkPreviewsAsync(root.GetProperty("value"));return;}
        if(command=="network.preview.cancel"){_networkPreviewPaused=true;_networkPreviews.Clear();_networkPreviewCancellation?.Cancel();return;}
        if(command=="preview.mode"){
            var mode=root.GetProperty("value").GetString();if(mode is not ("network" or "actual"))return;
            Defaults.PreviewSource=mode;OnlineService.Write(Path.Combine(Paths.DataDirectory,"app-settings.json"),Defaults);Settings?.PostMessage(new{type="preview.mode",mode});return;
        }
        if(command=="library.thumbnails.cancel"){_thumbnailStopped=true;_thumbnailQueue.Clear();_thumbnailPriority.Clear();_thumbnailCancellation?.Cancel();return;}
        if(command=="library.thumbnail.request"){
            var thumbnailOptions=root.GetProperty("value");var ids=thumbnailOptions.GetProperty("ids").EnumerateArray().Take(120).Select(x=>x.GetString()!).ToArray();
            var force=thumbnailOptions.TryGetProperty("force",out var f)&&f.GetBoolean();var automatic=thumbnailOptions.TryGetProperty("automatic",out var auto)&&auto.GetBoolean();QueueThumbnails(ids,force,automatic);return;
        }
        if(command=="library.thumbnails"){QueueThumbnails();return;}
        if(command=="library.thumbnails.regenerate"){var opts=root.GetProperty("value");QueueThumbnails(force:opts.GetProperty("overwrite").GetBoolean(),preserveTarget:opts.GetProperty("preserveTarget").GetBoolean());return;}
        if(command=="library.use")
        {
            await UseWallpaperAsync(root.GetProperty("value"));
            return;
        }
        if(command.StartsWith("library.",StringComparison.Ordinal))
        {
            if(LibraryBusy)return;
            LibraryBusy=true;LibraryError=null;SendLibraryState();
            try
            {
                var v=root.TryGetProperty("value",out var x)?x:default;
                switch(command)
                {
                    case "library.import":
                        if(v.ValueKind==JsonValueKind.Array){foreach(var input in v.EnumerateArray())await Library.ImportAsync(input.GetString()!);}
                        else {
                            string? importPath=v.ValueKind==JsonValueKind.String?v.GetString():null;
                            if(string.IsNullOrWhiteSpace(importPath)){var picker=new Microsoft.Win32.OpenFolderDialog{Title=NativeText("导入壁纸到本地资源库","Import wallpaper into library","壁紙をライブラリにインポート")};if(picker.ShowDialog(Settings)==true)importPath=picker.FolderName;}
                            if(!string.IsNullOrWhiteSpace(importPath))await Library.ImportAsync(importPath);
                        }break;
                    case "library.add":
                        string? path=v.ValueKind==JsonValueKind.String?v.GetString():null;
                        if(string.IsNullOrWhiteSpace(path)) { var picker=new Microsoft.Win32.OpenFolderDialog{Title=NativeText("选择资源扫描目录","Choose resource folder to scan","スキャンするリソースフォルダーを選択"),Multiselect=false};if(picker.ShowDialog(Settings)==true)path=picker.FolderName; }
                        if(!string.IsNullOrWhiteSpace(path)){Library.AddSource(path);await Library.ScanAsync();}break;
                    case "library.remove": Library.RemoveSource(v.GetString()!);await Library.ScanAsync();break;
                    case "library.scan": await Library.ScanAsync();break;
                    case "library.repairIndex":
                        await Library.ScanAsync(repair:true);
                        Settings?.PostMessage(new {type="library.indexRepaired"});
                        break;
                    case "library.favorite.assign":Library.FavoriteAssign(v.GetProperty("id").GetString()!,v.GetProperty("folders").EnumerateArray().Select(x=>x.GetString()!));break;
                    case "library.favorite.folder":Library.FavoriteFolderEdit(v.GetProperty("action").GetString()!,v.TryGetProperty("id",out var fid)?fid.GetString():null,v.TryGetProperty("name",out var fn)?fn.GetString():null);break;
                    case "library.note": Library.Note(v.GetProperty("id").GetString()!,v.GetProperty("key").GetString()!,v.GetProperty("text").GetString()!);break;
                    case "library.view":Library.Viewed(v.GetString()!);break;
                    case "library.openFolder":
                        var folderItem=Library.Snapshot().Items.First(i=>i.Id==v.GetString());
                        if(!Directory.Exists(folderItem.ResourceDirectory))throw new DirectoryNotFoundException("资源目录不存在");
                        var explorer=new ProcessStartInfo("explorer.exe"){UseShellExecute=true};
                        explorer.ArgumentList.Add(folderItem.ResourceDirectory);Process.Start(explorer);break;
                    case "library.layerGroups":Library.SaveLayerGroups(v.GetProperty("id").GetString()!,JsonSerializer.Deserialize<List<LayerGroup>>(v.GetProperty("groups"),WallpaperLibrary.Json)??new());break;
                    case "library.variant":
                        if(CurrentItem is null)throw new InvalidOperationException("尚未加载壁纸");
                        CurrentItem=Library.Snapshot().Items.First(i=>i.Id==CurrentItem.Id);
                        var variant=v.GetString();
                        if(!CurrentItem.Variants.Any(x=>x.Id==variant))throw new InvalidOperationException("变体不存在");
                        var prefs=CurrentItem.Preferences is {} currentPrefs?JsonSerializer.Deserialize<Dictionary<string,object?>>(currentPrefs.GetRawText())??new():new Dictionary<string,object?>();
                        prefs["variant"]=variant;
                        Library.Preferences(CurrentItem.Id,JsonSerializer.SerializeToElement(prefs));
                        CurrentItem=Library.Select(CurrentItem.Id);await Live2D!.NavigateItemAsync(CurrentItem);break;
                }
            }
            catch(Exception e){LibraryError=e.Message;LogHostError("library",e);}
            finally{LibraryBusy=false;LibraryRevision++;SendLibraryState();SendSettingsState();}
            return;
        }

        var message = new Dictionary<string, object?>
        {
            ["type"] = "runtime.command",
            ["command"] = command
        };
        if (root.TryGetProperty("value", out var value))
        {
            message["value"] = value.Clone();
        }
        SendLive2D(message);
    }

    private void SendLive2D(object payload)
    {
        Live2D?.PostMessage(payload);
    }
    private async Task UseWallpaperAsync(JsonElement value)
    {
        var id=value.ValueKind==JsonValueKind.Object?value.GetProperty("id").GetString():value.GetString();
        var request=value.ValueKind==JsonValueKind.Object&&value.TryGetProperty("request",out var key)
            ?key.GetString():null;
        if(LibraryBusy)
        {
            if(request is not null)Settings?.PostMessage(new{type="library.use.finished",request,error="资源库正在处理另一项操作，请稍后重试"});
            return;
        }
        LibraryBusy=true;LibraryError=null;
        try
        {
            if(id is null)throw new InvalidDataException("壁纸索引不存在");
            var window=Live2D??throw new InvalidOperationException("壁纸窗口尚未就绪");
            FlushUsage();
            var item=await Task.Run(()=>Library.Select(id));
            _live2dStatus=null;_inventory=null;CurrentItem=item;
            await window.NavigateItemAsync(item,useRequest:request);
        }
        catch(Exception error)
        {
            LogHostError("library.use",error);
            if(request is null)LibraryError=error.Message;
            else Settings?.PostMessage(new{type="library.use.finished",request,error=error.Message});
        }
        finally{LibraryBusy=false;LibraryRevision++;SendLibraryState();SendSettingsState();}
    }

    public void ImportPaths(string[] paths) => ForwardCommand(JsonSerializer.SerializeToElement(new { command="library.import",value=paths }));
    public string? ThumbnailProgress {get;private set;}
    public bool ThumbnailBusy {get;private set;}
    private CancellationTokenSource? _thumbnailCancellation;
    private bool _libraryPushPending,_libraryPushRunning;
    public void SendLibraryState(){
        if(Settings is null)return;
        var dispatcher=System.Windows.Application.Current.Dispatcher;
        if(!dispatcher.CheckAccess()){dispatcher.BeginInvoke((Action)SendLibraryState);return;}
        _libraryPushPending=true;if(_libraryPushRunning)return;_libraryPushRunning=true;
        dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Background,(Action)(async()=>{
            try{while(_libraryPushPending){_libraryPushPending=false;await PushLibraryState();}}
            catch(Exception error){LogHostError("library-state",error);}
            finally{_libraryPushRunning=false;}
        }));
    }
    private async Task PushLibraryState(){
        var window=Settings;if(window is null)return;
        var characterFavorites=CharacterFavorites.ToArray();
        var currentId=CurrentItem?.Id;var busy=LibraryBusy;var error=LibraryError;var revision=LibraryRevision;var thumbnailProgress=ThumbnailProgress;var thumbnailBusy=ThumbnailBusy;var videoBusy=VideoBusy;var videoProgress=VideoProgress;var videoError=VideoError;var videoPath=VideoPath;var shortcuts=new{enabled=ShortcutsEnabled,commands=ShortcutCommands,errors=ShortcutErrors};
        var result=await Task.Run(()=>{
            var clock=Stopwatch.StartNew();var catalog=Library.Snapshot();DecorateSuperResolution(catalog.Items);DecorateInteractionCounts(catalog.Items);Online.DecorateCatalogInfo(catalog.Items);Library.DecorateVoiceDirectories(catalog.Items);var snapshotMs=clock.Elapsed.TotalMilliseconds;
            var json=JsonSerializer.Serialize(new{type="library.state",catalog,characterFavorites,currentId,busy,error,revision,dataDirectory=Paths.DataDirectory,thumbnailProgress,thumbnailBusy,videoBusy,videoProgress,videoError,videoPath,music=LocalMusic(),defaultMusic=DefaultMusic(),shortcuts},SettingsWindow.BridgeJson);
            return(json,snapshotMs,totalMs:clock.Elapsed.TotalMilliseconds,items:catalog.Items.Count);
        });
        if(Settings!=window)return;window.PostSerialized(result.json);
        if(Options.TestMode||Options.Debug)window.PostMessage(new{type="library.delivery",result.snapshotMs,result.totalMs,result.items,bytes=System.Text.Encoding.UTF8.GetByteCount(result.json),offUiThread=true});
    }
    private void SendSettingsState(bool includeLogs = false,bool includeInventory=false,bool inventoryReady=false)
    {
        if (Settings is null) return;
        var state = new Dictionary<string, object?>
        {
            ["type"] = "settings.state",
            ["mode"] = Options.Mode == HostMode.Lively ? "lively" : "standalone",
            ["wallpaperId"] = Options.WallpaperId,
            ["version"] = typeof(AppRuntime).Assembly.GetName().Version?.ToString() ?? "0.2.3",
            ["live2dStatus"] = _live2dStatus,
            ["inventory"] = includeInventory?_inventory:null,
            ["inventoryReady"] = inventoryReady,
            ["currentId"] = CurrentItem?.Id,
            ["logFile"] = LogFilePath
        };
        if (includeLogs)
        {
            state["logs"] = SnapshotLogs();
            state["defaults"]=Defaults;state["productInformation"]=Product;state["externalPrograms"]=ExternalProgramsState();
            state["updateHistory"]=UpdateHistory;state["wallpaperTools"]=WallpaperTools;state["wallpaperDetails"]=WallpaperDetails;state["performance"]=Performance;
            state["preferHighPerformanceGpuAtStartup"]=_preferHighPerformanceGpuAtStartup;
        }
        Settings.PostMessage(state);
    }

    private void LogHostError(string surface, Exception ex)
    {
        try
        {
            Directory.CreateDirectory(LogDirectory);
            File.AppendAllText(
                LogFilePath,
                $"{DateTimeOffset.Now:O} [ERROR] [{surface}] bad message: {ex.Message}{Environment.NewLine}",
                new UTF8Encoding(false));
        }
        catch
        {
            // Ignore logging failures.
        }
    }
}
