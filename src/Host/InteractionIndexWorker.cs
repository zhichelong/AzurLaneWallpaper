using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace AzurLaneWallpaper;

internal sealed record InteractionGuideOpener(string Area, JsonElement RuleId, double Value);
internal sealed record InteractionGuideBlocker(string BlockedArea, string Area, JsonElement RuleId, double OpenValue, double Value);
internal sealed record IndexedInteractionGuide(string Variable, string Area, InteractionGuideOpener? Opener);
internal sealed record InteractionPose(string SceneId, string PoseId, string Mode, bool Censored,
    string Label, string SceneLabel, string[] Areas, string[] Variables, IndexedInteractionGuide[] Guides, InteractionGuideBlocker[]? Blockers);
internal sealed record InteractionIndex(InteractionPose[] Poses, bool AlternateVersion)
{
    internal int CountFor(bool alternateVersion)
    {
        // The scanner writes the default interaction mode first.
        var mode = Poses.FirstOrDefault()?.Mode;
        var censored = AlternateVersion && alternateVersion;
        return Poses.Where(pose => pose.Mode == mode && pose.Censored == censored)
            .SelectMany(pose => pose.Guides).Select(guide => guide.Variable).Distinct(StringComparer.Ordinal).Count();
    }
}

internal sealed class InteractionIndexWorker : IDisposable
{
    private readonly WebView2 _view = new();
    private readonly Window _window;
    private readonly HashSet<string> _mapped = new(StringComparer.Ordinal);
    private TaskCompletionSource? _ready;
    private TaskCompletionSource<InteractionIndex>? _pending;
    private string? _request;

    private InteractionIndexWorker()
    {
        _window = new Window
        {
            Width = 320, Height = 180, Left = -32000, Top = -32000, ShowActivated = false,
            ShowInTaskbar = false, WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize,
            Focusable = false, Content = _view
        };
    }

    public static async Task<InteractionIndexWorker> CreateAsync(AppRuntime runtime, CancellationToken token)
    {
        var worker = new InteractionIndexWorker();
        try
        {
            token.ThrowIfCancellationRequested();
            worker._window.Show();
            await worker._view.EnsureCoreWebView2Async(await runtime.GetEnvironmentAsync());
            var core = worker._view.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("azurlane.local", runtime.Paths.FrontendDirectory, CoreWebView2HostResourceAccessKind.Allow);
            core.WebMessageReceived += worker.Receive;
            return worker;
        }
        catch
        {
            worker.Dispose();
            throw;
        }
    }

    private static string ResourceHost(LibraryItem item) =>
        OnlineService.Hash(item.Id + "\n" + item.ResourceDirectory + "\n" + item.ResourceRevision)[..32] + ".interaction.local";

    private void MapResource(LibraryItem item, string host)
    {
        if (_mapped.Contains(host)) return;
        _view.CoreWebView2.SetVirtualHostNameToFolderMapping(host, item.ResourceDirectory, CoreWebView2HostResourceAccessKind.Allow);
        _mapped.Add(host);
    }

    public async Task<InteractionIndex> ScanAsync(LibraryItem item, IEnumerable<LibraryItem> queued, CancellationToken token)
    {
        var core = _view.CoreWebView2;
        var host = ResourceHost(item);
        if (!_mapped.Contains(host))
        {
            MapResource(item, host);
            // Load the Cubism runtime once for all currently queued models.
            // New virtual hosts become available after navigation.
            foreach (var upcoming in queued)
            {
                try { MapResource(upcoming, ResourceHost(upcoming)); }
                catch (Exception error) when (error is ArgumentException or System.Runtime.InteropServices.COMException)
                {
                    // An unavailable source will be reported when its scan runs.
                }
            }
            _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
            core.Navigate("https://azurlane.local/interaction-index.html");
            await _ready.Task.WaitAsync(TimeSpan.FromSeconds(20), token);
        }

        _request = Guid.NewGuid().ToString("N");
        _pending = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            var relative = Path.GetRelativePath(item.ResourceDirectory, item.EntryFile);
            var path = string.Join('/', relative.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar).Select(Uri.EscapeDataString));
            var request = JsonSerializer.Serialize(new { id = _request, modelUrl = $"https://{host}/{path}", rootUrl = $"https://{host}/" });
            await core.ExecuteScriptAsync("void window.scanInteractionIndex(" + request + ")");
            return await _pending.Task.WaitAsync(TimeSpan.FromSeconds(60), token);
        }
        finally
        {
            _request = null;
            _pending = null;
        }
    }

    private void Receive(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (args.Source != "https://azurlane.local/interaction-index.html") return;
        using var document = JsonDocument.Parse(args.WebMessageAsJson);
        var message = document.RootElement;
        if (message.TryGetProperty("ready", out _)) { _ready?.TrySetResult(); return; }
        if (!message.TryGetProperty("request", out var request) || request.GetString() != _request || _pending is null) return;
        try
        {
            if (message.TryGetProperty("error", out var error)) throw new IOException(error.GetString());
            var index = message.GetProperty("value").Deserialize<InteractionIndex>(WallpaperLibrary.Json);
            _pending.TrySetResult(index ?? throw new InvalidDataException("Interaction index is empty"));
        }
        catch (Exception error) { _pending.TrySetException(error); }
    }

    public void Dispose()
    {
        _view.Dispose();
        _window.Close();
    }
}
