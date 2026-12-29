using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

public sealed partial class AppRuntime
{
    private sealed record IconSettings(string Style, string[] Shortcuts);
    private IconSettings? _iconSettings;
    private string IconSettingsPath => Path.Combine(Paths.DataDirectory, "app-icon.json");
    private string LauncherPath => File.Exists(Path.Combine(Paths.BaseDirectory, "AzurLaneWallpaper.exe"))
        ? Path.Combine(Paths.BaseDirectory, "AzurLaneWallpaper.exe") : Path.Combine(Paths.ApplicationDirectory, "AzurLaneWallpaper.exe");
    private string IconAppId => "Picture12k.AzurLaneWallpaper.Portable." +
        OnlineService.Hash(Paths.BaseDirectory.ToUpperInvariant())[..16];
    private string IconFile => Path.Combine(Paths.FrontendDirectory, "brand", IconStyle == "classic" ? "classic.ico" : "app.ico");
    internal string IconStyle => AppIconSettings.Style;

    private IconSettings AppIconSettings
    {
        get
        {
            if (_iconSettings is not null) return _iconSettings;
            if (OnlineService.ReadObject(IconSettingsPath) is { } data)
            {
                try
                {
                    var saved = data.Deserialize<IconSettings>(WallpaperLibrary.Json);
                    if (saved is { Style: "wave" or "classic", Shortcuts: not null }) return _iconSettings = saved;
                }
                catch (JsonException error) { LogHostError("app-icon-load", error); }
            }
            return _iconSettings = new("wave", []);
        }
    }

    internal void ApplyAppIcon(Window window)
    {
        try { WindowsAppIcon.Apply(window, IconFile, LauncherPath, IconAppId); }
        catch (Exception error) when (error is COMException or IOException or UnauthorizedAccessException or InvalidOperationException)
        { LogHostError("app-icon-window", error); }
    }

    private void SaveAppIcon(IconSettings next)
    {
        if (!ManagedResourceMerge.HasPlainAncestors(IconSettingsPath)) throw new IOException("图标设置路径不可用。");
        OnlineService.Write(IconSettingsPath, next);
        _iconSettings = next;
    }

    private IEnumerable<string> CommonAppShortcuts()
    {
        if (Options.TestMode) yield break;
        var pins = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar");
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        var programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        foreach (var (directory, recursive) in new[] { (desktop, false), (programs, true), (pins, false) })
        {
            if (string.IsNullOrEmpty(directory) || !Directory.Exists(directory) || !ManagedResourceMerge.HasPlainPath(directory)) continue;
            var options = new EnumerationOptions { RecurseSubdirectories = recursive, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
            foreach (var shortcut in Directory.EnumerateFiles(directory, "*.lnk", options)) yield return shortcut;
        }
    }

    private bool WriteAppShortcut(string path, bool create = false) => WindowsAppIcon.WriteShortcut(path, LauncherPath,
        Path.Combine(Paths.ApplicationDirectory, "AzurLaneWallpaper.exe"), IconFile, IconAppId, create);

    private void RefreshAppShortcuts()
    {
        foreach (var path in AppIconSettings.Shortcuts.Concat(CommonAppShortcuts()).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try { WriteAppShortcut(path); }
            catch (Exception error) when (error is COMException or IOException or UnauthorizedAccessException or ArgumentException)
            { LogHostError("app-icon-shortcut", error); }
        }
    }

    private void SaveShortcutFromDialog(bool create)
    {
        if (Settings is not { } owner) return;
        FileDialog dialog = create ? new SaveFileDialog { FileName = "AzurLane Wallpaper.lnk", DefaultExt = ".lnk" } : new OpenFileDialog();
        dialog.Title = create ? NativeText("创建程序快捷方式", "Create app shortcut", "アプリのショートカットを作成")
            : NativeText("选择本程序的快捷方式", "Select an app shortcut", "アプリのショートカットを選択");
        dialog.Filter = "Windows shortcut (*.lnk)|*.lnk";
        dialog.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        dialog.DereferenceLinks = false;
        if (dialog.ShowDialog(owner) != true) return;
        var path = dialog.FileName;
        if (!WriteAppShortcut(path, create)) throw new InvalidOperationException("请选择指向当前安装的快捷方式。");
        var shortcuts = AppIconSettings.Shortcuts.Where(File.Exists).Append(path).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        SaveAppIcon(AppIconSettings with { Shortcuts = shortcuts });
        Settings?.PostMessage(new { type = "appIcon.shortcutSaved" });
    }

    private bool HandleAppIcon(string command, JsonElement value)
    {
        if (!command.StartsWith("appIcon.", StringComparison.Ordinal)) return false;
        try
        {
            switch (command)
            {
                case "appIcon.select":
                    var style = value.GetString();
                    if (style is not ("wave" or "classic")) throw new InvalidDataException("图标方案无效。");
                    SaveAppIcon(AppIconSettings with { Style = style });
                    if (Live2D is { } wallpaper) ApplyAppIcon(wallpaper);
                    if (Settings is { } window) ApplyAppIcon(window);
                    RefreshAppShortcuts();
                    Settings?.PostMessage(new { type = "appIcon.changed", style });
                    break;
                case "appIcon.createShortcut": SaveShortcutFromDialog(create: true); break;
                case "appIcon.updateShortcut": SaveShortcutFromDialog(create: false); break;
            }
        }
        catch (Exception error)
        {
            LogHostError("app-icon", error);
            Settings?.PostMessage(new { type = "appIcon.error", style = IconStyle, error = error.Message });
        }
        return true;
    }
}
