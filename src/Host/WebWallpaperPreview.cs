using System.IO;
using System.Net;
using System.Net.Sockets;

namespace AzurLaneWallpaper;

internal sealed class WebWallpaperPreview : IDisposable
{
    private readonly HttpListener _listener;
    private readonly string _directory;

    public WebWallpaperPreview(string directory)
    {
        _directory = Path.TrimEndingDirectorySeparator(Path.GetFullPath(directory));
        if (!File.Exists(Path.Combine(_directory, "index.html")) || !ManagedResourceMerge.HasPlainPath(_directory))
            throw new IOException("找不到可预览的 Web 壁纸项目。");

        using var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        Address = new Uri($"http://127.0.0.1:{port}/{Guid.NewGuid():N}/");
        _listener = new HttpListener();
        _listener.Prefixes.Add(Address.AbsoluteUri);
        try { _listener.Start(); }
        catch { _listener.Close(); throw; }
        _ = Task.Run(AcceptAsync);
    }

    public Uri Address { get; }

    private async Task AcceptAsync()
    {
        while (_listener.IsListening)
        {
            try { _ = ServeAsync(await _listener.GetContextAsync()); }
            catch (HttpListenerException) when (!_listener.IsListening) { break; }
            catch (ObjectDisposedException) { break; }
        }
    }

    private async Task ServeAsync(HttpListenerContext context)
    {
        var request = context.Request;
        using var response = context.Response;
        try
        {
            if (request.RemoteEndPoint is not { } peer || !IPAddress.IsLoopback(peer.Address) ||
                request.Url is not { } url || url.Authority != Address.Authority ||
                !url.AbsolutePath.StartsWith(Address.AbsolutePath, StringComparison.Ordinal))
            {
                response.StatusCode = 404;
                return;
            }

            var method = request.HttpMethod;
            if (method is not ("GET" or "HEAD"))
            {
                response.AddHeader("Allow", "GET, HEAD");
                response.StatusCode = 405;
                return;
            }

            var relative = Uri.UnescapeDataString(url.AbsolutePath[Address.AbsolutePath.Length..]);
            if (relative.Length == 0) relative = "index.html";
            var fullPath = OnlineService.SafePath(_directory, relative);
            if (!File.Exists(fullPath) || !ManagedResourceMerge.HasPlainPath(fullPath))
            {
                response.StatusCode = 404;
                return;
            }

            await using var file = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, useAsync: true);
            response.ContentLength64 = file.Length;
            response.ContentType = Path.GetExtension(fullPath).ToLowerInvariant() switch
            {
                ".html" => "text/html; charset=utf-8",
                ".js" or ".mjs" => "text/javascript; charset=utf-8",
                ".css" => "text/css; charset=utf-8",
                ".json" => "application/json",
                ".txt" or ".atlas" => "text/plain; charset=utf-8",
                ".png" => "image/png",
                ".jpg" or ".jpeg" => "image/jpeg",
                ".webp" => "image/webp",
                ".wav" => "audio/wav",
                ".ogg" => "audio/ogg",
                ".mp3" => "audio/mpeg",
                ".m4a" => "audio/mp4",
                ".flac" => "audio/flac",
                ".mp4" => "video/mp4",
                ".webm" => "video/webm",
                _ => "application/octet-stream",
            };
            response.AddHeader("X-Content-Type-Options", "nosniff");
            response.AddHeader("Cache-Control", "no-store");
            if (method == "GET") await file.CopyToAsync(response.OutputStream);
        }
        catch (Exception error) when (error is IOException or InvalidDataException or ArgumentException or UnauthorizedAccessException)
        {
            try { response.StatusCode = 404; }
            catch (InvalidOperationException) { }
        }
        catch (Exception error) when (error is HttpListenerException or ObjectDisposedException) { }
    }

    public void Dispose() => _listener.Close();
}
