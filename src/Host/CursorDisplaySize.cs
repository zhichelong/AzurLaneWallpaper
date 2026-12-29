using System.Runtime.InteropServices;
using System.Text.Json.Serialization;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

internal static class CursorDisplaySize
{
    private const int CursorWidthMetric = 13;
    private const int CursorHeightMetric = 14;
    private const int SettingChangeMessage = 0x001A;
    private const uint DefaultDpi = 96;

    internal readonly record struct PixelSize(
        [property: JsonPropertyName("width")] int Width,
        [property: JsonPropertyName("height")] int Height);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int metric, uint dpi);

    internal static PixelSize Read(Window window)
    {
        var dpi = GetDpiForWindow(new WindowInteropHelper(window).Handle);
        if (dpi == 0) dpi = DefaultDpi;
        var width = GetSystemMetricsForDpi(CursorWidthMetric, dpi);
        var height = GetSystemMetricsForDpi(CursorHeightMetric, dpi);
        var nominalWidth = GetSystemMetricsForDpi(CursorWidthMetric, DefaultDpi);

        // Windows versions that report only nominal metrics expose the accessibility size at 96 DPI here.
        using var cursors = Registry.CurrentUser.OpenSubKey(@"Control Panel\Cursors");
        if (nominalWidth > 0 && cursors?.GetValue("CursorBaseSize") is int size and > 0 and <= 256)
        {
            width = (int)Math.Round(width * (double)size / nominalWidth);
            height = (int)Math.Round(height * (double)size / nominalWidth);
        }
        return new(Math.Max(1, width), Math.Max(1, height));
    }

    internal static void Observe(Window window, Action<object> post)
    {
        void Notify() => post(new { type = "cursor.size", size = Read(window) });

        IntPtr OnWindowMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (message == SettingChangeMessage) _ = window.Dispatcher.InvokeAsync(Notify);
            return IntPtr.Zero;
        }

        HwndSource.FromHwnd(new WindowInteropHelper(window).Handle)?.AddHook(OnWindowMessage);
        window.DpiChanged += (_, _) => _ = window.Dispatcher.InvokeAsync(Notify);
        window.Activated += (_, _) => Notify();
    }
}
