using System.IO;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

public sealed record WallpaperDetailField(bool Enabled = true, string Color = "#ffffff", int Size = 16, bool BreakBefore = false);

public sealed class WallpaperDetailsOptions
{
    public bool Visible { get; set; }
    public string[] Order { get; set; } = ["directory", "name", "skinId", "fps", "sceneId", "motion", "uptime"];
    public Dictionary<string, WallpaperDetailField> Fields { get; set; } = new()
    {
        ["name"] = new(Size: 20),
        ["skinId"] = new(),
        ["fps"] = new(),
        ["sceneId"] = new(),
        ["motion"] = new(),
        ["uptime"] = new(),
        ["directory"] = new(Size: 14),
    };
}

public sealed partial class AppRuntime
{
    private WallpaperDetailsOptions? _wallpaperDetails;
    internal WallpaperDetailsOptions WallpaperDetails => _wallpaperDetails ??= ReadWallpaperDetails();
    private string WallpaperDetailsFile => Path.Combine(Paths.DataDirectory, "wallpaper-details.json");

    private WallpaperDetailsOptions ReadWallpaperDetails()
    {
        var defaults = new WallpaperDetailsOptions();
        try
        {
            var saved = OnlineService.ReadObject(WallpaperDetailsFile)?.Deserialize<WallpaperDetailsOptions>(WallpaperLibrary.Json);
            if (saved?.Fields is null) return defaults;
            defaults.Visible = saved.Visible;
            if (saved.Order is not null && ValidDetailOrder(saved.Order, defaults)) defaults.Order = saved.Order;
            foreach (var (key, field) in saved.Fields)
                if (defaults.Fields.ContainsKey(key) && ValidDetailField(field)) defaults.Fields[key] = field;
        }
        catch (Exception error) when (error is IOException or JsonException)
        { LogHostError("wallpaper-details", error); }
        return defaults;
    }

    private static bool ValidDetailField(WallpaperDetailField? field) =>
        field is { Size: >= 10 and <= 72 } &&
        Regex.IsMatch(field.Color ?? "", @"^#[0-9a-fA-F]{6}$");

    private static bool ValidDetailOrder(string[] order, WallpaperDetailsOptions options) =>
        order.Length == options.Fields.Count && order.Distinct().Count() == order.Length &&
        order.All(key => key is not null && options.Fields.ContainsKey(key));

    internal object WallpaperDetailState(LibraryItem? item)
    {
        return new
        {
            options = WallpaperDetails,
            language = InterfaceLanguage,
            identity = item is null ? null : new
            {
                item.Id,
                name = LocalizedWallpaperTitle(item, InterfaceLanguage),
                skinId = WallpaperMetadata(item.Metadata, "skinId"),
                directory = item.ResourceDirectory,
            }
        };
    }

    private static string? WallpaperMetadata(JsonElement? metadata, string key, string? locale = null)
    {
        if (metadata is not { ValueKind: JsonValueKind.Object } data || !data.TryGetProperty(key, out var value)) return null;
        if (locale is not null && (value.ValueKind != JsonValueKind.Object || !value.TryGetProperty(locale, out value))) return null;
        return value.ValueKind switch
        {
            JsonValueKind.String when !string.IsNullOrWhiteSpace(value.GetString()) => value.GetString(),
            JsonValueKind.Number when key == "skinId" => value.GetRawText(),
            _ => null,
        };
    }

    private static string LocalizedWallpaperTitle(LibraryItem item, string language)
    {
        var locale = language switch { "en" => "EN", "ja" => "JP", _ => "CN" };
        string? Name(string key) => WallpaperMetadata(item.Metadata, key, locale) ??
            WallpaperMetadata(item.Metadata, key, "CN") ?? WallpaperMetadata(item.Metadata, key, "EN") ??
            WallpaperMetadata(item.Metadata, key, "JP");
        var name = string.Join(" · ", new[] { Name("shipNames"), Name("skinNames") }.OfType<string>().Distinct());
        return item.Notes.GetValueOrDefault("title") ?? (name.Length > 0 ? name : WallpaperMetadata(item.Metadata, "displayName") ?? item.Name);
    }

    private void SendWallpaperDetails()
    {
        var item = CurrentItem;
        SendLive2D(new { type = "wallpaper.details", value = WallpaperDetailState(Library.Find(item?.Id) ?? item) });
    }

    private bool HandleWallpaperDetails(string command, JsonElement value)
    {
        if (command is not ("wallpaper.details.show" or "wallpaper.details.toggle" or "wallpaper.details.field" or "wallpaper.details.order")) return false;
        try
        {
            var previous = WallpaperDetails;
            var next = new WallpaperDetailsOptions { Visible = previous.Visible, Fields = new(previous.Fields), Order = previous.Order };
            if (command == "wallpaper.details.order")
            {
                var order = value.Deserialize<string[]>(WallpaperLibrary.Json);
                if (order is null || !ValidDetailOrder(order, previous))
                    throw new InvalidDataException(NativeText("详情信息设置无效。", "Invalid wallpaper details settings.", "詳細情報の設定が無効です。"));
                next.Order = order;
            }
            else if (command == "wallpaper.details.field")
            {
                var key = value.GetProperty("key").GetString() ?? "";
                var field = value.GetProperty("field").Deserialize<WallpaperDetailField>(WallpaperLibrary.Json);
                if (!previous.Fields.ContainsKey(key) || !ValidDetailField(field))
                    throw new InvalidDataException(NativeText("详情信息设置无效。", "Invalid wallpaper details settings.", "詳細情報の設定が無効です。"));
                next.Fields[key] = field!;
            }
            else next.Visible = command == "wallpaper.details.toggle" ? !previous.Visible : value.GetBoolean();
            OnlineService.Write(WallpaperDetailsFile, next);
            _wallpaperDetails = next;
            SendWallpaperDetails();
        }
        catch (Exception error)
        { Settings?.PostMessage(new { type = "wallpaper.details.error", error = error.Message }); }
        Settings?.PostMessage(new { type = "wallpaper.details.options", options = WallpaperDetails });
        return true;
    }
}

