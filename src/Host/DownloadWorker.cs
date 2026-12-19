using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed partial class OnlineService
{
    // The window owns the queue and its lease. Each worker owns only one install.
    public bool UseDownloadWorker { get; set; }

    private static readonly JsonSerializerOptions WorkerJson = new(WallpaperLibrary.Json) { WriteIndented = false };

    private sealed record WorkerRequest(DownloadJob Job, OnlineResource Resource, JsonObject? Versions,
        string AudioFormat, int AudioConcurrency);

    private sealed record WorkerUpdate(string Status, string? CurrentFile, int CompletedFiles,
        int TotalFiles, long DownloadedBytes, long ReusedBytes, DownloadPlan? Plan = null,
        string? LibraryId = null, string? Error = null, bool Done = false);

    private async Task RunDownloadWorkerAsync(DownloadJob job, CancellationToken token)
    {
        while (AudioMutationBlocked()) await Task.Delay(200, token);
        token.ThrowIfCancellationRequested();

        var executable = Environment.ProcessPath ?? throw new InvalidOperationException("找不到后台下载程序");
        var start = new ProcessStartInfo(executable)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = new UTF8Encoding(false)
        };
        if (Path.GetFileNameWithoutExtension(executable).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
            start.ArgumentList.Add(typeof(OnlineService).Assembly.Location);
        start.ArgumentList.Add("--download-worker");
        start.ArgumentList.Add("--data-root");
        start.ArgumentList.Add(_root);

        var request = new WorkerRequest(job, Find(job.Plan.Key), _versions, AudioStorageFormat(), AudioConcurrency());
        // Plans can contain sizeable generated manifests. Encode and parse off the dispatcher.
        var payload = await Task.Run(() => JsonSerializer.Serialize(request, WorkerJson), token);
        using var process = Process.Start(start) ?? throw new IOException("无法启动后台下载程序");
        try
        {
            try { process.PriorityClass = ProcessPriorityClass.BelowNormal; }
            catch (Exception error) when (error is InvalidOperationException or System.ComponentModel.Win32Exception) { }
            await process.StandardInput.WriteLineAsync(payload.AsMemory(), token);
            await process.StandardInput.FlushAsync(token);
            using var cancellation = token.Register(() =>
            {
                try { process.StandardInput.Close(); }
                catch (IOException) { }
            });

            WorkerUpdate? result = null;
            while (await ReadWorkerUpdateAsync(process.StandardOutput) is {} update)
            {
                if (update.Plan is not null) job.Plan = update.Plan;
                if (!token.IsCancellationRequested || update.Status == "completed") job.Status = update.Status;
                job.CurrentFile = update.CurrentFile;
                job.CompletedFiles = update.CompletedFiles;
                job.TransferFileCount = update.TotalFiles;
                job.DownloadedBytes = update.DownloadedBytes;
                job.ReusedBytes = update.ReusedBytes;
                job.LibraryId = update.LibraryId;
                if (update.Done) { result = update; break; }
                _changed();
            }
            if (result?.Status == "completed")
            {
                LibraryRevision++;
                return;
            }
            token.ThrowIfCancellationRequested();
            if (result?.Error is {} errorMessage) throw new IOException(errorMessage);
            throw new IOException("后台下载程序提前退出，可重试继续下载");
        }
        finally
        {
            // EOF also cancels if the window closes before a cancellation message can be sent.
            try { process.StandardInput.Close(); }
            catch (IOException) { }
            await process.WaitForExitAsync();
        }
    }

    private static async Task<WorkerUpdate?> ReadWorkerUpdateAsync(StreamReader reader)
    {
        var line = await reader.ReadLineAsync().ConfigureAwait(false);
        return line is null ? null : JsonSerializer.Deserialize<WorkerUpdate>(line, WorkerJson);
    }

    internal static int RunDownloadWorker(string[] args)
    {
        Console.InputEncoding = new UTF8Encoding(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            var paths = new PathManager(HostOptions.Parse(args));
            using var input = new StreamReader(Console.OpenStandardInput(), Console.InputEncoding);
            using var output = new StreamWriter(Console.OpenStandardOutput(), Console.OutputEncoding) { AutoFlush = true };
            return ExecuteWorkerAsync(paths, input, output).GetAwaiter().GetResult();
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            return 1;
        }
    }

    private static async Task<int> ExecuteWorkerAsync(PathManager paths, StreamReader input, StreamWriter output)
    {
        var line = await input.ReadLineAsync().ConfigureAwait(false);
        if (string.IsNullOrEmpty(line)) return 1;
        var request = JsonSerializer.Deserialize<WorkerRequest>(line, WorkerJson)
            ?? throw new InvalidDataException("后台下载清单缺失");
        using var cancellation = new CancellationTokenSource();
        // The parent keeps the pipe open for the job's lifetime.
        _ = Task.Run(async () =>
        {
            try { await input.ReadLineAsync().ConfigureAwait(false); }
            catch (Exception error) when (error is IOException or ObjectDisposedException) { }
            try { cancellation.Cancel(); }
            catch (ObjectDisposedException) { }
        });
        var job = request.Job;
        var gate = new object();
        long sentAt = 0;
        string? previousStatus = null;
        DownloadPlan? previousPlan = job.Plan;
        void Publish(bool done = false, string? error = null)
        {
            lock (gate)
            {
                var now = Environment.TickCount64;
                var planChanged = previousPlan != job.Plan;
                if (!done && !planChanged && previousStatus == job.Status && now - sentAt < 250) return;
                try
                {
                    var update = new WorkerUpdate(job.Status, job.CurrentFile, job.CompletedFiles,
                        job.Plan.Files.Count, job.DownloadedBytes, job.ReusedBytes, done || planChanged ? job.Plan : null,
                        job.LibraryId, error, done);
                    output.WriteLine(JsonSerializer.Serialize(update, WorkerJson));
                }
                catch (IOException) { cancellation.Cancel(); }
                previousPlan = job.Plan;
                previousStatus = job.Status;
                sentAt = now;
            }
        }

        try
        {
            var leases = Path.Combine(paths.DataDirectory, "network", "workers");
            Directory.CreateDirectory(leases);
            // Protect against an old worker finishing a commit after its parent has exited.
            using var lease = new FileStream(Path.Combine(leases, Hash(job.Plan.Key) + ".lock"),
                FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            var library = new WallpaperLibrary(paths.DataDirectory);
            var service = new OnlineService(paths.DataDirectory, library, () => Publish(), worker: true)
            {
                Items = [request.Resource],
                _versions = request.Versions,
                AudioStorageFormat = () => request.AudioFormat,
                AudioConcurrency = () => request.AudioConcurrency,
                AudioFfmpeg = paths.FfmpegExe
            };
            await service.InstallWithFallbackAsync(job, cancellation.Token);
            Publish(done: true);
            return 0;
        }
        catch (OperationCanceledException) when (cancellation.IsCancellationRequested)
        {
            job.Status = "paused";
            Publish(done: true);
            return 0;
        }
        catch (Exception error)
        {
            job.Status = "failed";
            Publish(done: true, error: error.Message);
            return 1;
        }
    }
}
