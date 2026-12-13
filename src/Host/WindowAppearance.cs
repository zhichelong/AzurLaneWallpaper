using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace AzurLaneWallpaper;

/// <summary>
/// Applies the Windows 11 dark title bar and rounded corners to standalone
/// windows. Unsupported systems ignore the attributes.
/// </summary>
internal static class WindowAppearance
{
    private const int DwmwaUseImmersiveDarkMode = 20;
    private const int DwmwaWindowCornerPreference = 33;
    private const int DwmwcpRound = 2;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public static void ApplyDarkTitleBar(Window window)
    {
        var handle = new WindowInteropHelper(window).Handle;
        if (handle == IntPtr.Zero) return;

        var dark = 1;
        var result = DwmSetWindowAttribute(handle, DwmwaUseImmersiveDarkMode, ref dark, sizeof(int));
        if (result != 0)
        {
            // Windows 10 1809–1909 used attribute 19.
            _ = DwmSetWindowAttribute(handle, 19, ref dark, sizeof(int));
        }

        var corner = DwmwcpRound;
        _ = DwmSetWindowAttribute(handle, DwmwaWindowCornerPreference, ref corner, sizeof(int));
    }
}
