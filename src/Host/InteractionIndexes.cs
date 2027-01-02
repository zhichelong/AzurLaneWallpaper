using System.Collections.Concurrent;
using System.IO;
using System.Text.Json;

namespace AzurLaneWallpaper;

public sealed partial class AppRuntime
{
    private const int InteractionIndexVersion = 5;
    private sealed record InteractionIndexEntry(int Version, string Resource, string Motions, InteractionIndex Index);
    private sealed record InteractionScanResult(InteractionIndex? Index, bool Skipped = false);
    private sealed class InteractionScan(LibraryItem item, bool force, bool priority)
    {
        public LibraryItem Item { get; } = item;
        public bool Force { get; } = force;
        public bool Priority { get; set; } = priority;
        public TaskCompletionSource<InteractionScanResult> Completion { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private readonly ConcurrentDictionary<string, InteractionIndexEntry?> _interactionIndexes = new();
    private readonly Dictionary<string, InteractionScan> _interactionScans = new();
    private readonly CancellationTokenSource _interactionScanCancellation = new();
    private InteractionScan? _activeInteractionScan;
    private bool _interactionDrainRunning;
    private object? _interactionBatchProgress;
    private bool _interactionBatchRunning;

    private static bool CanScanInteractions(LibraryItem item) => item is { Kind: "live2d", Valid: true };

    private string InteractionIndexPath(LibraryItem item) =>
        Path.Combine(Paths.DataDirectory, "data", "interaction-index", OnlineService.Hash(item.Id) + ".json");

    private static string InteractionFileStamp(string path)
    {
        var file = new FileInfo(path);
        return file.Exists ? $"{file.FullName}|{file.Length}|{file.LastWriteTimeUtc.Ticks}" : file.FullName;
    }

    private string InteractionResourceStamp(LibraryItem item) => OnlineService.Hash(string.Join('\n',
        item.ResourceRevision.ToString(System.Globalization.CultureInfo.InvariantCulture),
        InteractionFileStamp(item.EntryFile),
        InteractionFileStamp(Path.Combine(item.ResourceDirectory, "interactions.json")),
        InteractionFileStamp(Path.Combine(item.ResourceDirectory, "skin.json")),
        InteractionFileStamp(Path.Combine(item.ResourceDirectory, "hits.json")),
        InteractionFileStamp(Path.Combine(Paths.FrontendDirectory, "interaction-profiles.json"))));

    private static string InteractionMotionStamp(LibraryItem item)
    {
        var stamp = new List<string>();
        using var doc = JsonDocument.Parse(File.ReadAllText(item.EntryFile));
        var refs = doc.RootElement.GetProperty("FileReferences");
        var folder = Path.GetDirectoryName(item.EntryFile)!;
        void Add(JsonElement value) => stamp.Add(InteractionFileStamp(Path.GetFullPath(value.GetString()!, folder)));
        Add(refs.GetProperty("Moc"));
        if (refs.TryGetProperty("Motions", out var motions) && motions.ValueKind == JsonValueKind.Object)
            foreach (var group in motions.EnumerateObject())
                if (group.Value.GetArrayLength() > 0) Add(group.Value[0].GetProperty("File"));
        return OnlineService.Hash(string.Join('\n', stamp));
    }

    private InteractionIndexEntry? ReadInteractionIndex(LibraryItem item)
    {
        var path = InteractionIndexPath(item);
        return _interactionIndexes.GetOrAdd(path, static file =>
        {
            try
            {
                var entry = JsonSerializer.Deserialize<InteractionIndexEntry>(File.ReadAllBytes(file), WallpaperLibrary.Json);
                return entry?.Index?.Poses is not null ? entry : null;
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException) { return null; }
        });
    }

    private static int InteractionCount(InteractionIndex index, LibraryItem item) =>
        index.CountFor(item.Preferences is { ValueKind: JsonValueKind.Object } preferences &&
            preferences.TryGetProperty("censored", out var censored) && censored.ValueKind == JsonValueKind.True);

    private void DecorateInteractionCounts(IEnumerable<LibraryItem> items)
    {
        foreach (var item in items.Where(CanScanInteractions))
            if (ReadInteractionIndex(item) is { Version: InteractionIndexVersion } cached &&
                cached.Resource == InteractionResourceStamp(item))
                item.BooleanInteractionCount = InteractionCount(cached.Index, item);
    }

    private Task<InteractionScanResult> RequestInteractionIndex(LibraryItem item, bool force = false, bool priority = false)
    {
        if (!CanScanInteractions(item) || _interactionScanCancellation.IsCancellationRequested)
            return Task.FromResult(new InteractionScanResult(null));
        if (_activeInteractionScan is { } active && active.Item.Id == item.Id &&
            active.Item.ResourceRevision == item.ResourceRevision && active.Item.EntryFile == item.EntryFile &&
            (!force || active.Force))
            return active.Completion.Task;

        if (_interactionScans.TryGetValue(item.Id, out var queued))
        {
            queued.Priority |= priority;
            if ((!force || queued.Force) && queued.Item.ResourceRevision == item.ResourceRevision &&
                queued.Item.EntryFile == item.EntryFile)
                return queued.Completion.Task;
        }

        var scan = new InteractionScan(item, force, priority || queued?.Priority == true);
        if (queued is not null) _ = scan.Completion.Task.ContinueWith(
            task => queued.Completion.TrySetResult(task.Result), TaskScheduler.Default);
        _interactionScans[item.Id] = scan;
        if (!_interactionDrainRunning) _ = DrainInteractionScansAsync();
        return scan.Completion.Task;
    }

    private async Task DrainInteractionScansAsync()
    {
        _interactionDrainRunning = true;
        var token = _interactionScanCancellation.Token;
        InteractionIndexWorker? worker = null;
        try
        {
            while (_interactionScans.Count > 0 && !token.IsCancellationRequested)
            {
                var scan = _interactionScans.Values.FirstOrDefault(entry => entry.Priority) ?? _interactionScans.Values.First();
                var item = scan.Item;
                _activeInteractionScan = scan;
                _interactionScans.Remove(item.Id);
                var result = new InteractionScanResult(null);
                try
                {
                    var (cached, resource, motions) = await Task.Run(() =>
                        (ReadInteractionIndex(item), InteractionResourceStamp(item), InteractionMotionStamp(item)), token);
                    if (!scan.Force && cached is { Version: InteractionIndexVersion } &&
                        cached.Resource == resource && cached.Motions == motions)
                    {
                        result = new(cached.Index, Skipped: true);
                    }
                    else
                    {
                        worker ??= await InteractionIndexWorker.CreateAsync(this, token);
                        var index = await worker.ScanAsync(item, _interactionScans.Values.Select(entry => entry.Item), token);
                        var path = InteractionIndexPath(item);
                        await Task.Run(() =>
                        {
                            token.ThrowIfCancellationRequested();
                            if (resource != InteractionResourceStamp(item) || motions != InteractionMotionStamp(item))
                                throw new IOException("Live2D resources changed while indexing.");
                            var entry = new InteractionIndexEntry(InteractionIndexVersion, resource, motions, index);
                            OnlineService.Write(path, entry);
                            _interactionIndexes[path] = entry;
                        }, token);
                        result = new(index);
                        Settings?.PostMessage(new { type = "variable.index.updated", id = item.Id, count = InteractionCount(index, item) });
                    }
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { }
                catch (Exception error)
                {
                    LogHostError("interaction-index/" + item.Name, error);
                    worker?.Dispose();
                    worker = null;
                }
                finally
                {
                    _activeInteractionScan = null;
                    scan.Completion.TrySetResult(result);
                }
            }
        }
        finally
        {
            worker?.Dispose();
            _interactionDrainRunning = false;
        }
    }

    private void StopInteractionScans()
    {
        _interactionScanCancellation.Cancel();
        foreach (var scan in _interactionScans.Values) scan.Completion.TrySetResult(new(null));
        _interactionScans.Clear();
    }

    private void SendInteractionBatchProgress()
    {
        if (_interactionBatchProgress is { } progress) Settings?.PostMessage(progress);
    }

    private async Task ScanInteractionLibraryAsync(bool skipCompleted)
    {
        if (_interactionBatchRunning) { SendInteractionBatchProgress(); return; }
        _interactionBatchRunning = true;
        var total = 0;
        var done = 0;
        var skipped = 0;
        var failed = 0;
        void Report(bool busy)
        {
            _interactionBatchProgress = new { type = "variable.index.progress", busy, total, done, skipped, failed };
            SendInteractionBatchProgress();
        }

        try
        {
            Report(true);
            var items = await Task.Run(() => Library.Snapshot().Items.Where(CanScanInteractions).ToArray());
            total = items.Length;
            Report(true);
            await Task.WhenAll(items.Select(async item =>
            {
                var result = await RequestInteractionIndex(item, force: !skipCompleted);
                if (result.Index is not null)
                    SendCurrentInteractionIndex(item, result.Index);
                if (result.Skipped) skipped++;
                else if (result.Index is null) failed++;
                done++;
                Report(true);
            }));
        }
        catch (Exception error)
        {
            failed++;
            LogHostError("interaction-index/library", error);
        }
        finally
        {
            _interactionBatchRunning = false;
            Report(false);
        }
    }

    private async Task LoadCurrentInteractionIndexAsync(LibraryItem item)
    {
        var result = await RequestInteractionIndex(item, priority: true);
        SendCurrentInteractionIndex(item, result.Index);
    }

    private void SendCurrentInteractionIndex(LibraryItem item, InteractionIndex? index)
    {
        if (CurrentItem?.Id != item.Id || CurrentItem.ResourceRevision != item.ResourceRevision ||
            CurrentItem.EntryFile != item.EntryFile) return;
        SendLive2D(new { type = "runtime.command", command = "variable.index",
            value = new { itemId = item.Id, index } });
    }
}
