using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace AzurLaneWallpaper;

internal sealed record PortableRelease(string Version, string Notes, DateTimeOffset? PublishedAt,
    string FileName, long Size, string Url, string? Sha256, string? ChecksumUrl);

internal sealed class GitHubUpdateFeed
{
    internal const string Project = "zhichelong/AzurLaneWallpaper";
    private static readonly HttpClient Http = new() { Timeout = Timeout.InfiniteTimeSpan, MaxResponseContentBufferSize = 4 * 1024 * 1024 };
    internal static Uri Endpoint { get; } = new($"https://api.github.com/repos/{Project}/releases?per_page=30");
    private static readonly Uri Website = new("https://github.com/");

    static GitHubUpdateFeed() => Http.DefaultRequestHeaders.UserAgent.ParseAdd("AzurLaneWallpaper-Updater/1.0");

    internal static async Task<(PortableRelease? Release, string? Tag)> CheckAsync(Uri endpoint, Version current, string? tag,
        PortableRelease? saved, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
        request.Headers.Accept.ParseAdd("application/vnd.github+json");
        if (EntityTagHeaderValue.TryParse(tag, out var etag)) request.Headers.IfNoneMatch.Add(etag);
        using var response = await Http.SendAsync(request, token);
        if (response.StatusCode == HttpStatusCode.NotModified) return (saved, tag);
        if ((int)response.StatusCode == 429 || response.StatusCode == HttpStatusCode.Forbidden &&
            (response.Headers.RetryAfter is not null || response.Headers.Contains("X-RateLimit-Reset")))
        {
            var now = DateTimeOffset.UtcNow;
            var retry = response.Headers.RetryAfter?.Date ?? now + (response.Headers.RetryAfter?.Delta ?? TimeSpan.FromMinutes(1));
            if (response.Headers.TryGetValues("X-RateLimit-Remaining", out var remaining) && remaining.FirstOrDefault() == "0" &&
                response.Headers.TryGetValues("X-RateLimit-Reset", out var reset) && long.TryParse(reset.FirstOrDefault(), out var epoch) && epoch is > 0 and < 4102444800)
                retry = DateTimeOffset.FromUnixTimeSeconds(epoch);
            throw new UpdateRateLimit(retry > now ? retry : now.AddMinutes(1));
        }
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(token));
        var release = document.RootElement.EnumerateArray().Select(item => ParseRelease(endpoint, item))
            .OfType<PortableRelease>().Where(item => UpdatePackage.ParseVersion(item.Version) > current)
            .OrderByDescending(item => UpdatePackage.ParseVersion(item.Version)).ThenByDescending(item => item.PublishedAt).FirstOrDefault();
        return (release, response.Headers.ETag?.ToString());
    }

    internal static async Task<PortableRelease?> CheckWebsiteAsync(Uri api, Version current, CancellationToken token)
    {
        var website = Website;
#if UPDATE_TEST_FEED
        if (api.IsLoopback) website = new Uri(api, "/");
#endif
        var releases = new Uri(website, $"{Project}/releases/");
        using var latest = await Http.GetAsync(new Uri(releases, "latest"), HttpCompletionOption.ResponseHeadersRead, token);
        latest.EnsureSuccessStatusCode();
        var tagPrefix = new Uri(releases, "tag/").AbsoluteUri;
        var finalAddress = latest.RequestMessage?.RequestUri?.AbsoluteUri;
        if (finalAddress is null || !finalAddress.StartsWith(tagPrefix, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("GitHub did not return a release tag.");
        var tag = finalAddress[tagPrefix.Length..];
        var version = UpdatePackage.ParseVersion(tag) ?? throw new InvalidDataException("Invalid GitHub release tag.");
        if (version <= current) return null;

        var listing = await Http.GetStringAsync(new Uri(releases, "expanded_assets/" + tag), token);
        var assets = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (Match match in Regex.Matches(listing, """\bhref\s*=\s*["']([^"']+)["']""", RegexOptions.IgnoreCase, TimeSpan.FromSeconds(1)))
        {
            if (!Uri.TryCreate(website, WebUtility.HtmlDecode(match.Groups[1].Value), out var asset)) continue;
            var name = Path.GetFileName(asset.LocalPath);
            if (TrustedAsset(api, asset.AbsoluteUri, tag, name)) assets.TryAdd(name, asset.AbsoluteUri);
        }
        foreach (var (name, url) in assets)
        {
            if (UpdatePackage.ArchiveVersion(name) != version || !assets.TryGetValue(name + ".sha256", out var checksum)) continue;
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Range = new RangeHeaderValue(0, 0);
            using var range = await Http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
            range.EnsureSuccessStatusCode();
            var size = range.StatusCode == HttpStatusCode.PartialContent ? range.Content.Headers.ContentRange?.Length : range.Content.Headers.ContentLength;
            if (size is not (> 0 and <= UpdatePackage.MaxArchiveBytes)) throw new InvalidDataException("Invalid GitHub release asset size.");
            var (notes, published) = await ReadWebsiteNotes(releases, finalAddress, token);
            return new PortableRelease(version.ToString(), notes, published, name, size.Value, url, null, checksum);
        }
        throw new UpdatePackageUnavailable();
    }

    private static async Task<(string Notes, DateTimeOffset? Published)> ReadWebsiteNotes(Uri releases, string address, CancellationToken token)
    {
        try
        {
            var atom = await Http.GetStringAsync(new Uri(releases, "../releases.atom"), token);
            using var reader = XmlReader.Create(new StringReader(atom), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
            XNamespace ns = "http://www.w3.org/2005/Atom";
            var entry = XDocument.Load(reader).Root?.Elements(ns + "entry").FirstOrDefault(candidate =>
                candidate.Elements(ns + "link").Any(link => string.Equals((string?)link.Attribute("href"), address, StringComparison.OrdinalIgnoreCase)));
            if (entry is null) return ("", null);
            var html = (string?)entry.Element(ns + "content") ?? "";
            var lines = Regex.Replace(html, @"</(?:p|h[1-6]|li|pre|ul|ol)>|<br\s*/?>", "\n", RegexOptions.IgnoreCase, TimeSpan.FromSeconds(1));
            var notes = WebUtility.HtmlDecode(Regex.Replace(lines, "<[^>]*>", "", RegexOptions.None, TimeSpan.FromSeconds(1))).Trim();
            DateTimeOffset? published = DateTimeOffset.TryParse((string?)entry.Element(ns + "published") ?? (string?)entry.Element(ns + "updated"), out var time) ? time : null;
            return (notes[..Math.Min(notes.Length, 60000)], published);
        }
        catch (Exception error) when (error is HttpRequestException or XmlException or OperationCanceledException or RegexMatchTimeoutException)
        {
            return ("", null);
        }
    }

    private static PortableRelease? ParseRelease(Uri endpoint, JsonElement release)
    {
        if (release.GetProperty("draft").GetBoolean() || release.GetProperty("prerelease").GetBoolean()) return null;
        var tag = release.GetProperty("tag_name").GetString();
        var version = UpdatePackage.ParseVersion(tag);
        if (version is null) return null;
        var assets = release.GetProperty("assets").EnumerateArray().ToArray();
        foreach (var asset in assets)
        {
            var name = asset.GetProperty("name").GetString() ?? "";
            if (UpdatePackage.ArchiveVersion(name) != version || !asset.GetProperty("size").TryGetInt64(out var size) ||
                size is <= 0 or > UpdatePackage.MaxArchiveBytes) continue;
            var url = AssetUrl(endpoint, asset, tag!, name);
            if (url is null) continue;
            var digest = asset.TryGetProperty("digest", out var hash) ? hash.GetString() : null;
            var sha = digest?.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase) == true ? digest[7..] : null;
            if (!UpdatePackage.IsDigest(sha)) sha = null;
            var checksum = assets.FirstOrDefault(item => item.GetProperty("name").GetString() == name + ".sha256");
            var checksumUrl = checksum.ValueKind != JsonValueKind.Undefined ? AssetUrl(endpoint, checksum, tag!, name + ".sha256") : null;
            if (sha is null && checksumUrl is null) continue;
            var notes = release.TryGetProperty("body", out var body) ? body.GetString() ?? "" : "";
            DateTimeOffset? published = release.TryGetProperty("published_at", out var date) && date.ValueKind == JsonValueKind.String && date.TryGetDateTimeOffset(out var parsed) ? parsed : null;
            return new(version.ToString(), notes[..Math.Min(notes.Length, 60000)], published, name, size, url, sha, checksumUrl);
        }
        return null;
    }

    private static string? AssetUrl(Uri endpoint, JsonElement asset, string tag, string name)
    {
        var url = asset.GetProperty("browser_download_url").GetString();
        return TrustedAsset(endpoint, url, tag, name) ? url : null;
    }

    internal static bool TrustedAsset(Uri endpoint, string? address, string? tag, string name)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0) return false;
        var prefix = $"/{Project}/releases/download/";
        var path = Uri.UnescapeDataString(uri.AbsolutePath);
        var parts = path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) ? path[prefix.Length..].Split('/') : [];
        if (parts is not [var assetTag, var assetName] || assetName != name || tag is not null && assetTag != tag) return false;
        var version = UpdatePackage.ArchiveVersion(name.EndsWith(".sha256", StringComparison.Ordinal) ? name[..^7] : name);
        if (version is null || UpdatePackage.ParseVersion(assetTag) != version) return false;
#if UPDATE_TEST_FEED
        if (endpoint.IsLoopback) return uri.GetLeftPart(UriPartial.Authority) == endpoint.GetLeftPart(UriPartial.Authority);
#endif
        return uri.Scheme == "https" && uri.Port == 443 && uri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase);
    }

    internal static async Task<string> DigestAsync(PortableRelease release, CancellationToken token)
    {
        if (release.Sha256 is { } sha && UpdatePackage.IsDigest(sha)) return sha;
        using var response = await Http.GetAsync(release.ChecksumUrl, HttpCompletionOption.ResponseHeadersRead, token);
        response.EnsureSuccessStatusCode();
        await response.Content.LoadIntoBufferAsync(4096, token);
        var checksum = (await response.Content.ReadAsStringAsync(token)).Trim().Split((char[]?)null, 2, StringSplitOptions.RemoveEmptyEntries);
        if (checksum is not [var digest, var name] || !UpdatePackage.IsDigest(digest) || name.TrimStart('*') != release.FileName)
            throw new InvalidDataException("SHA-256 文件无效。");
        return digest;
    }

    internal static async Task DownloadAsync(PortableRelease release, string path, string digest, Action<long> progress, CancellationToken token)
    {
        using var response = await Http.GetAsync(release.Url, HttpCompletionOption.ResponseHeadersRead, token);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength is long bytes && bytes != release.Size) throw new InvalidDataException("更新包大小与发行信息不符。");
        await using var source = await response.Content.ReadAsStreamAsync(token);
        await using var target = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 128 * 1024, FileOptions.Asynchronous);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[128 * 1024];
        var tick = Stopwatch.StartNew();
        long received = 0;
        while (await source.ReadAsync(buffer, token) is var count && count > 0)
        {
            received += count;
            if (received > release.Size) throw new InvalidDataException("更新包大小与发行信息不符。");
            hash.AppendData(buffer, 0, count);
            await target.WriteAsync(buffer.AsMemory(0, count), token);
            if (tick.ElapsedMilliseconds >= 150) { progress(received); tick.Restart(); }
        }
        if (received != release.Size || !Convert.ToHexString(hash.GetHashAndReset()).Equals(digest, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("更新包 SHA-256 校验失败。");
        await target.FlushAsync(token);
        progress(received);
    }

    internal sealed class UpdateRateLimit(DateTimeOffset until) : HttpRequestException("GitHub 请求已限流，请稍后重试。")
    {
        internal DateTimeOffset Until { get; } = until;
    }
    internal sealed class UpdatePackageUnavailable() : IOException("GitHub 上的新版本没有提供可校验的 Windows x64 便携包。");
}

public sealed partial class AppRuntime
{
    private sealed record UpdateCache(string Current, PortableRelease? Release, string? ETag, DateTimeOffset? LastChecked, DateTimeOffset? RetryAfter);
    private UpdateCache? _updateCache;
    private bool _updateStarted;
    private string _updatePhase = "idle";
    private string? _updateError;
    private long _updateReceived;
    private string? _readyDigest;
    private CancellationTokenSource? _updateDownload;
    private string UpdateDirectory => Path.Combine(Paths.DataDirectory, "update-packages");
    private string UpdateCachePath => Path.Combine(UpdateDirectory, "releases.json");
    private string UpdateWork => Path.Combine(Paths.BaseDirectory, UpdatePackage.WorkDirectory);
    private string UpdateTools => Path.Combine(Paths.BaseDirectory, UpdatePackage.Tools.Replace('/', Path.DirectorySeparatorChar));
    private bool UpdateSupported => File.Exists(Path.Combine(Paths.BaseDirectory, UpdatePackage.Manifest)) && File.Exists(Path.Combine(UpdateTools, UpdatePackage.Worker)) && File.Exists(Path.Combine(UpdateTools, UpdatePackage.Extractor));
    private bool UpdateBusy => _updatePhase is "checking" or "downloading" or "verifying" or "installing";
    private Uri UpdateEndpoint
    {
        get
        {
#if UPDATE_TEST_FEED
            if (Options.TestMode && Uri.TryCreate(Environment.GetEnvironmentVariable("ALW_TEST_UPDATE_FEED"), UriKind.Absolute, out var url) && url.IsLoopback) return url;
#endif
            return GitHubUpdateFeed.Endpoint;
        }
    }

    internal void StartUpdateCheck()
    {
        if (_updateStarted || !UpdateSupported || Options.TestMode && !UpdateEndpoint.IsLoopback) return;
        _updateStarted = true;
        _ = CheckUpdate(false);
    }

    private UpdateCache ReadUpdateCache()
    {
        if (_updateCache is not null) return _updateCache;
        UpdatePackage.RequirePlainPath(UpdateCachePath);
        UpdateCache? saved = null;
        if (File.Exists(UpdateCachePath))
        {
            try { saved = UpdatePackage.Read<UpdateCache>(UpdateCachePath); }
            catch (Exception error) when (error is IOException or JsonException) { }
        }
        if (saved?.Current != Product.Version || saved.Release is { } release && !ValidRelease(release)) saved = new(Product.Version, null, null, null, null);
        return _updateCache = saved;
    }

    private bool ValidRelease(PortableRelease release) =>
        UpdatePackage.ArchiveVersion(release.FileName) is { } version && version == UpdatePackage.ParseVersion(release.Version) &&
        version > UpdatePackage.ParseVersion(Product.Version) && release.Size is > 0 and <= UpdatePackage.MaxArchiveBytes &&
        GitHubUpdateFeed.TrustedAsset(UpdateEndpoint, release.Url, null, release.FileName) &&
        (UpdatePackage.IsDigest(release.Sha256) || GitHubUpdateFeed.TrustedAsset(UpdateEndpoint, release.ChecksumUrl, null, release.FileName + ".sha256"));

    private void SaveUpdateCache(UpdateCache cache)
    {
        _updateCache = cache;
        try
        {
            UpdatePackage.RequirePlainPath(UpdateCachePath);
            Directory.CreateDirectory(UpdateDirectory);
            UpdatePackage.Write(UpdateCachePath, cache);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { LogHostError("update-cache", error); }
    }

    private async Task CheckUpdate(bool manual)
    {
        if (!UpdateSupported || UpdateBusy) { SendUpdateState(); return; }
        _updateError = null;
        try
        {
            var cache = ReadUpdateCache();
            var now = DateTimeOffset.UtcNow;
            if (manual || cache.LastChecked is null || now - cache.LastChecked > TimeSpan.FromMinutes(10))
            {
                _updatePhase = "checking";
                SendUpdateState();
                cache = await FetchUpdate(cache, now);
            }
            await ReadDownloadedUpdate(cache.Release);
        }
        catch (Exception error)
        {
            LogHostError("update-check", error);
            _updateError = error is GitHubUpdateFeed.UpdatePackageUnavailable ? error.Message : "检查更新失败，请确认 GitHub 可访问后重试。";
            _updatePhase = "idle";
        }
        SendUpdateState();
    }

    private async Task<UpdateCache> FetchUpdate(UpdateCache cache, DateTimeOffset now)
    {
        var version = UpdatePackage.ParseVersion(Product.Version) ?? throw new InvalidDataException("当前版本号无效。");
        var retryAfter = cache.RetryAfter;
        if (retryAfter is null || retryAfter <= now)
        {
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
                var (release, etag) = await GitHubUpdateFeed.CheckAsync(UpdateEndpoint, version, cache.ETag, cache.Release, timeout.Token);
                var checkedCache = new UpdateCache(Product.Version, release, etag, now, null);
                SaveUpdateCache(checkedCache);
                return checkedCache;
            }
            catch (GitHubUpdateFeed.UpdateRateLimit error)
            {
                retryAfter = error.Until;
                SaveUpdateCache(cache with { RetryAfter = retryAfter });
            }
            catch (Exception error) { LogHostError("update-api", error); }
        }
        using var websiteTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var websiteRelease = await GitHubUpdateFeed.CheckWebsiteAsync(UpdateEndpoint, version, websiteTimeout.Token);
        var websiteCache = new UpdateCache(Product.Version, websiteRelease, null, now, retryAfter);
        SaveUpdateCache(websiteCache);
        return websiteCache;
    }

    private async Task ReadDownloadedUpdate(PortableRelease? release)
    {
        _readyDigest = null;
        _updateReceived = 0;
        _updatePhase = release is null ? "idle" : "available";
        if (release is null) return;
        var path = Path.Combine(UpdateDirectory, release.FileName);
        if (!File.Exists(path)) return;
        UpdatePackage.RequirePlainPath(path);
        _updatePhase = "verifying";
        SendUpdateState();
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(2));
            var digest = await GitHubUpdateFeed.DigestAsync(release, timeout.Token);
            var correct = await Task.Run(() => new FileInfo(path).Length == release.Size && digest.Equals(UpdatePackage.HashFile(path), StringComparison.OrdinalIgnoreCase), timeout.Token);
            if (!correct) throw new InvalidDataException("更新包 SHA-256 校验失败。");
            _readyDigest = digest;
            _updatePhase = "ready";
            _updateReceived = release.Size;
        }
        catch (Exception error) { _updateError = error.Message; _updatePhase = "available"; }
    }

    private async Task DownloadUpdate()
    {
        if (!UpdateSupported || _updatePhase != "available" || ReadUpdateCache().Release is not { } release || !ValidRelease(release)) return;
        var target = Path.Combine(UpdateDirectory, release.FileName);
        var partial = target + "." + Guid.NewGuid().ToString("N") + ".partial";
        _updatePhase = "downloading";
        _updateError = null;
        _readyDigest = null;
        _updateReceived = 0;
        using var timeout = new CancellationTokenSource(TimeSpan.FromHours(2));
        _updateDownload = timeout;
        SendUpdateState();
        try
        {
            UpdatePackage.RequirePlainPath(target);
            Directory.CreateDirectory(UpdateDirectory);
            var digest = await GitHubUpdateFeed.DigestAsync(release, timeout.Token);
            await GitHubUpdateFeed.DownloadAsync(release, partial, digest, bytes => { _updateReceived = bytes; SendUpdateState(includePackages: false); }, timeout.Token);
            File.Move(partial, target, true);
            _readyDigest = digest;
            SaveUpdateCache(ReadUpdateCache() with { Release = release with { Sha256 = digest } });
            _updatePhase = "ready";
        }
        catch (OperationCanceledException) { _updatePhase = "available"; }
        catch (Exception error) { _updatePhase = "available"; _updateError = error.Message; }
        finally
        {
            _updateDownload = null;
            try { File.Delete(partial); }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException) { LogHostError("update-partial", error); }
            SendUpdateState();
        }
    }

    private bool IsOldUpdate(string name)
    {
        var version = UpdatePackage.ArchiveVersion(name);
        var latest = UpdatePackage.ParseVersion(_updateCache?.Release?.Version);
        return version is not null && (version <= UpdatePackage.ParseVersion(Product.Version) || version < latest);
    }

    private object[] SavedUpdatePackages()
    {
        if (!Directory.Exists(UpdateDirectory)) return [];
        try
        {
            UpdatePackage.RequirePlainPath(UpdateDirectory);
            return Directory.EnumerateFiles(UpdateDirectory, "*.7z").Select(path => new FileInfo(path))
                .Where(file => UpdatePackage.ArchiveVersion(file.Name) is not null && !file.Attributes.HasFlag(FileAttributes.ReparsePoint))
                .OrderByDescending(file => UpdatePackage.ArchiveVersion(file.Name))
                .Select(file => (object)new { name = file.Name, version = UpdatePackage.ArchiveVersion(file.Name)!.ToString(), size = file.Length, canDelete = IsOldUpdate(file.Name) }).ToArray();
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return []; }
    }

    private void SendUpdateState(bool includePackages = true)
    {
        if (Settings is null) return;
        var cache = _updateCache;
        Settings.PostMessage(new { type = "updates.state", supported = UpdateSupported, current = Product.Version, phase = _updatePhase,
            error = _updateError, lastChecked = cache?.LastChecked, retryAfter = cache?.RetryAfter, received = _updateReceived,
            release = _updatePhase is not ("idle" or "checking") && cache?.Release is { } r ? new { r.Version, r.Notes, r.PublishedAt, r.Size } : null,
            packages = includePackages ? SavedUpdatePackages() : null });
    }

    private async Task InstallUpdate(bool interrupt)
    {
        if (_updatePhase != "ready" || _readyDigest is not { } digest || ReadUpdateCache().Release is not { } release || !ValidRelease(release)) return;
        if (!UpdateSupported || Live2D is null) throw new InvalidOperationException("当前程序目录不支持自动安装。");
        if (Options.Mode == HostMode.Lively) throw new InvalidOperationException("请退出 Lively 中的壁纸后，从程序主入口安装更新。");
        if (LibraryBusy || _audioMutationActive || _resourcesBusy) throw new InvalidOperationException("资源维护尚未结束，请完成后再安装。");
        if (!interrupt && (Jobs.Any(job => job.IsActive) || Online.HasActiveUpdateBlockingDownloads))
        {
            Settings?.PostMessage(new { type = "updates.activeTasks" });
            return;
        }
        var dependencies = Path.Combine(Paths.BaseDirectory, "dependencies");
        foreach (var data in new[] { Paths.DataDirectory, Paths.CacheDirectory })
            if (UpdatePackage.IsInside(dependencies, data) || UpdatePackage.IsInside(UpdateWork, data) ||
                string.Equals(dependencies, data, StringComparison.OrdinalIgnoreCase) || string.Equals(UpdateWork, data, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("数据目录与更新文件目录重叠，无法自动安装。");
        _updatePhase = "installing";
        _updateError = null;
        SendUpdateState();
        var ready = Path.Combine(UpdateWork, "ready");
        var worker = Path.Combine(UpdateWork, UpdatePackage.Worker);
        var extractor = Path.Combine(UpdateWork, UpdatePackage.Extractor);
        var requestPath = Path.Combine(UpdateWork, "request.json");
        foreach (var path in new[] { ready, worker, extractor, requestPath, Path.Combine(UpdateWork, "install.lock") }) UpdatePackage.RequirePlainPath(path);
        Directory.CreateDirectory(UpdateWork);
        if (File.Exists(Path.Combine(UpdateWork, "transaction.json"))) throw new IOException("上次更新尚未恢复，请重新启动程序。");
        using (new FileStream(Path.Combine(UpdateWork, "install.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
        {
            File.Delete(ready);
            File.Copy(Path.Combine(UpdateTools, UpdatePackage.Worker), worker, true);
            File.Copy(Path.Combine(UpdateTools, UpdatePackage.Extractor), extractor, true);
            var request = new UpdateInstallRequest(Environment.ProcessId, release.Version, Path.Combine(UpdateDirectory, release.FileName), release.Size,
                digest, InterfaceLanguage, Environment.GetCommandLineArgs().Skip(1).ToArray());
            UpdatePackage.Write(requestPath, request);
        }
        using var process = DetachedUpdateWorker.Start(worker, UpdateWork);
        for (var attempt = 0; attempt < 100 && !process.HasExited; attempt++)
        {
            if (File.Exists(ready))
            {
                Live2D.Close();
                return;
            }
            await Task.Delay(100);
        }
        throw new IOException("更新进程未能接管安装。");
    }

    private async Task<bool> HandleUpdateCommand(string command, JsonElement value)
    {
        if (!command.StartsWith("updates.", StringComparison.Ordinal)) return false;
        try
        {
            switch (command)
            {
                case "updates.check": await CheckUpdate(true); break;
                case "updates.download": await DownloadUpdate(); break;
                case "updates.cancel": _updateDownload?.Cancel(); break;
                case "updates.install": await InstallUpdate(value.ValueKind == JsonValueKind.True); break;
                case "updates.remove":
                    var name = value.GetString();
                    if (name is null || !IsOldUpdate(name) || _updatePhase == "installing") break;
                    var path = Path.Combine(UpdateDirectory, name);
                    UpdatePackage.RequirePlainPath(path);
                    File.Delete(path);
                    SendUpdateState();
                    break;
            }
        }
        catch (Exception error)
        {
            if (_updatePhase == "installing") _updatePhase = "ready";
            _updateError = error.Message;
            SendUpdateState();
            Settings?.PostMessage(new { type = "updates.error", error = error.Message });
        }
        return true;
    }
}

public sealed partial class OnlineService
{
    internal bool HasActiveUpdateBlockingDownloads
    {
        get { lock (_downloadGate) return BatchBusy || Jobs.Any(job => job.Status is "queued" or "downloading" or "validating"); }
    }
}

internal static class DetachedUpdateWorker
{
    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfo
    {
        public int Size;
        public IntPtr Reserved, Desktop, Title;
        public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public short ShowWindow, ReservedSize;
        public IntPtr ReservedData, StandardInput, StandardOutput, StandardError;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo { public IntPtr Process, Thread; public int ProcessId, ThreadId; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CreateProcessW(string application, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes,
        bool inherit, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInfo process);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    internal static Process Start(string executable, string directory)
    {
        const uint BreakAwayFromJob = 0x01000000;
        const uint CreateNoWindow = 0x08000000;
        var info = new StartupInfo { Size = Marshal.SizeOf<StartupInfo>() };
        var command = new StringBuilder($"\"{executable}\" --install");
        if (!CreateProcessW(executable, command, IntPtr.Zero, IntPtr.Zero, false, BreakAwayFromJob | CreateNoWindow, IntPtr.Zero, directory, ref info, out var child))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        try { return Process.GetProcessById(child.ProcessId); }
        finally { CloseHandle(child.Thread); CloseHandle(child.Process); }
    }
}
