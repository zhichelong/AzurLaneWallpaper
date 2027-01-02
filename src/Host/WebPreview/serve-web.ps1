& {
    $ErrorActionPreference = 'Stop'

    function Test-PlainPath([string]$Path) {
        while ($Path) {
            if ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint) { return $false }
            $Path = [IO.Path]::GetDirectoryName($Path)
        }
        return $true
    }

    function Serve-File($Context) {
        $request = $Context.Request
        $response = $Context.Response
        try {
            if (![Net.IPAddress]::IsLoopback($request.RemoteEndPoint.Address) -or
                $request.Url.Authority -ne $origin.Authority -or
                !$request.Url.AbsolutePath.StartsWith($origin.AbsolutePath, [StringComparison]::Ordinal)) {
                $response.StatusCode = 404
                return
            }
            if ($request.HttpMethod -notin @('GET', 'HEAD')) {
                $response.StatusCode = 405
                $response.AddHeader('Allow', 'GET, HEAD')
                return
            }

            $relative = [Uri]::UnescapeDataString($request.Url.AbsolutePath.Substring($origin.AbsolutePath.Length))
            if (!$relative) { $relative = 'index.html' }
            foreach ($part in $relative.Split('/')) {
                if (!$part -or $part.EndsWith('.') -or $part.EndsWith(' ') -or
                    $part.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0) {
                    $response.StatusCode = 404
                    return
                }
            }
            $filePath = [IO.Path]::GetFullPath([IO.Path]::Combine($project, $relative))
            if (!$filePath.StartsWith($projectPrefix, [StringComparison]::OrdinalIgnoreCase) -or
                ![IO.File]::Exists($filePath) -or !(Test-PlainPath $filePath)) {
                $response.StatusCode = 404
                return
            }

            $file = [IO.File]::OpenRead($filePath)
            try {
                $extension = [IO.Path]::GetExtension($filePath)
                $response.ContentType = if ($mime.ContainsKey($extension)) { $mime[$extension] } else { 'application/octet-stream' }
                $response.ContentLength64 = $file.Length
                $response.AddHeader('X-Content-Type-Options', 'nosniff')
                $response.AddHeader('Cache-Control', 'no-store')
                if ($request.HttpMethod -eq 'GET') { $file.CopyTo($response.OutputStream) }
            } finally { $file.Dispose() }
        } catch {
            # A file may have moved, or the browser may have cancelled this request.
            try { $response.StatusCode = 404 } catch {}
        } finally {
            try { $response.Close() } catch {}
        }
    }

    $mime = @{
        '.html' = 'text/html; charset=utf-8'
        '.js' = 'text/javascript; charset=utf-8'
        '.mjs' = 'text/javascript; charset=utf-8'
        '.css' = 'text/css; charset=utf-8'
        '.json' = 'application/json'
        '.txt' = 'text/plain; charset=utf-8'
        '.atlas' = 'text/plain; charset=utf-8'
        '.png' = 'image/png'
        '.jpg' = 'image/jpeg'
        '.jpeg' = 'image/jpeg'
        '.webp' = 'image/webp'
        '.wav' = 'audio/wav'
        '.ogg' = 'audio/ogg'
        '.mp3' = 'audio/mpeg'
        '.m4a' = 'audio/mp4'
        '.flac' = 'audio/flac'
        '.mp4' = 'video/mp4'
        '.webm' = 'video/webm'
    }
    $listener = $null
    try {
        $project = [IO.Path]::GetFullPath($env:ALW_WEB_PROJECT)
        $projectPrefix = $project.TrimEnd('\') + '\'
        if (![IO.File]::Exists([IO.Path]::Combine($project, 'index.html')) -or !(Test-PlainPath $project)) {
            throw 'Extract the full Web wallpaper folder before running run.bat.'
        }

        $address = [Net.IPAddress]::Loopback
        for ($attempt = 0; $attempt -lt 5; $attempt++) {
            $probe = [Net.Sockets.TcpListener]::new($address, 0)
            try {
                $probe.Start()
                $port = $probe.LocalEndpoint.Port
            } finally { $probe.Stop() }

            $token = [Guid]::NewGuid().ToString('N')
            $origin = [Uri]"http://127.0.0.1:${port}/$token/"
            $listener = [Net.HttpListener]::new()
            $listener.Prefixes.Add($origin.AbsoluteUri)
            try { $listener.Start(); break }
            catch {
                $listener.Close()
                $listener = $null
                if ($attempt -eq 4) { throw }
            }
        }

        [Console]::WriteLine($origin.AbsoluteUri)
        [Console]::WriteLine('Keep this window open while the wallpaper is running. Close it to stop.')
        try { Start-Process -FilePath $origin.AbsoluteUri }
        catch { [Console]::WriteLine('Open the address above in your browser.') }
        while ($listener.IsListening) { Serve-File ($listener.GetContext()) }
    } catch {
        [Console]::Error.WriteLine($_.Exception.Message)
        exit 1
    } finally {
        if ($listener) { $listener.Close() }
    }
    exit 0
}

