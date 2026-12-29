using System.Globalization;

namespace AzurLaneWallpaper;

internal static class WallpaperResourceHost
{
    // A managed repair can replace a whole folder while keeping its wallpaper ID
    // and basenames. WebView2 must not reuse cached files across those revisions.
    internal static string Name(LibraryItem item, string surface) =>
        $"{item.Id}.r{item.ResourceRevision.ToString(CultureInfo.InvariantCulture)}.{surface}.local";
}
