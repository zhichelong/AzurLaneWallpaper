using System;
using System.Collections.Generic;
using System.Globalization;

namespace AzurLaneWallpaper;

public enum HostMode
{
    Standalone,
    Lively
}

public sealed class HostOptions
{
    public HostMode Mode { get; private init; } = HostMode.Standalone;
    public string WallpaperId { get; private init; } = "default";
    public string? CacheDirectory { get; private init; }
    public string? DataDirectory { get; private init; }
    public string? LibraryItemId { get; private init; }
    public bool Debug { get; private init; }
    public bool Cdp { get; private init; }
    public int CdpPort { get; private init; } = 9333;
    public bool TestMode { get; private init; }
    public bool OpenSettings { get; private init; }
    public bool NoSettings { get; private init; }
    public int InitialWidth { get; private init; } = 1280;
    public int InitialHeight { get; private init; } = 720;

    public static HostOptions Parse(string[] args)
    {
        var values = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < args.Length; i++)
        {
            var arg = args[i];
            if (!arg.StartsWith("--", StringComparison.Ordinal)) continue;
            var body = arg[2..];
            var split = body.IndexOf('=');
            if (split >= 0)
            {
                values[body[..split]] = body[(split + 1)..];
            }
            else if (i + 1 < args.Length && !args[i + 1].StartsWith("--", StringComparison.Ordinal))
            {
                values[body] = args[++i];
            }
            else
            {
                values[body] = null;
            }
        }

        var mode = HostMode.Standalone;
        if (values.TryGetValue("mode", out var modeValue)
            && string.Equals(modeValue, "lively", StringComparison.OrdinalIgnoreCase))
        {
            mode = HostMode.Lively;
        }

        var width = ParseDimension(values, "width", 1280);
        var height = ParseDimension(values, "height", 720);

        return new HostOptions
        {
            Mode = mode,
            WallpaperId = Get(values, "wallpaper-id") ?? Get(values, "wallpaper") ?? "default",
            CacheDirectory = Get(values, "cache"),
            DataDirectory = Get(values, "data-root"),
            LibraryItemId = Get(values, "library-item"),
            Debug = values.ContainsKey("debug"),
            Cdp = values.ContainsKey("cdp") || values.ContainsKey("debug"),
            CdpPort = ParsePort(values, 9333),
            TestMode = values.ContainsKey("test"),
            OpenSettings = values.ContainsKey("settings"),
            NoSettings = values.ContainsKey("no-settings"),
            InitialWidth = width,
            InitialHeight = height
        };
    }

    private static string? Get(Dictionary<string, string?> values, string key)
    {
        return values.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value)
            ? value.Trim()
            : null;
    }

    private static int ParseDimension(Dictionary<string, string?> values, string key, int fallback)
    {
        var raw = Get(values, key);
        return int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)
            && value >= 320 && value <= 16384
            ? value
            : fallback;
    }

    private static int ParsePort(Dictionary<string, string?> values, int fallback)
    {
        var raw = Get(values, "cdp-port");
        return int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)
            && value is >= 1024 and <= 65535 ? value : fallback;
    }
}
