using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

internal sealed class CursorSchemes(string dataRoot)
{
    private static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;
    private const int MaxEntrySize = 8 * 1024 * 1024;
    private const int MaxPackSize = 64 * 1024 * 1024;
    private static readonly (string Role, string Names, string Inf)[] Roles =
    [
        ("default", "normal arrow default pointer", "pointer arrow normal"),
        ("help", "help", "help"),
        ("progress", "working appstarting progress", "working appstarting"),
        ("wait", "busy wait", "busy wait"),
        ("crosshair", "precision crosshair cross", "precision crosshair"),
        ("text", "text ibeam", "text ibeam"),
        ("pen", "handwriting pen nwpen", "hand pen handwriting"),
        ("not-allowed", "unavailable forbidden no", "unavailable no"),
        ("ns-resize", "vertical sizens nsresize", "vert vertical sizens"),
        ("ew-resize", "horizontal sizewe ewresize", "horz horizontal sizewe"),
        ("nwse-resize", "diagonal1 sizenwse nwseresize", "dgn1 diagonal1 sizenwse"),
        ("nesw-resize", "diagonal2 sizenesw neswresize", "dgn2 diagonal2 sizenesw"),
        ("move", "move sizeall grab", "move sizeall"),
        ("alternate", "alternate uparrow", "alternate"),
        ("pointer", "link hand select", "link"),
        ("person", "person", "person"),
        ("pin", "pin", "pin")
    ];

    internal sealed record Scheme(string Id, string Name, Dictionary<string, CursorImage.Animation> Roles);
    private sealed record Catalogue(string? Selected, List<Scheme> Schemes);
    private sealed record Source(string Path, long Length, Func<Stream> Open);

    private string Root => Path.Combine(dataRoot, "data", "cursor-schemes");
    private string CataloguePath => Path.Combine(Root, "schemes.json");
    private Catalogue catalogue = new(null, []);
    internal Scheme? Current => catalogue.Schemes.Find(scheme => scheme.Id == catalogue.Selected);
    internal object Summary => new { catalogue.Selected, schemes = catalogue.Schemes.Select(scheme => new { scheme.Id, scheme.Name }) };

    internal void Load()
    {
        if (!File.Exists(CataloguePath)) return;
        RequireSafeStorage(CataloguePath);
        var stored = JsonSerializer.Deserialize<Catalogue>(File.ReadAllText(CataloguePath), WallpaperLibrary.Json);
        if (stored?.Schemes is null) throw new InvalidDataException("鼠标方案列表无效。");
        var schemes = stored.Schemes.Where(scheme => Guid.TryParseExact(scheme.Id, "N", out _) &&
            ManagedResourceMerge.HasPlainAncestors(Path.Combine(Root, scheme.Id)) &&
            Directory.Exists(Path.Combine(Root, scheme.Id))).ToList();
        catalogue = new(schemes.Any(scheme => scheme.Id == stored.Selected) ? stored.Selected : null, schemes);
    }

    private void Save(Catalogue next)
    {
        RequireSafeStorage(CataloguePath);
        OnlineService.Write(CataloguePath, next);
        catalogue = next;
    }

    internal void Select(string? id)
    {
        if (id is not null) _ = Find(id);
        if (catalogue.Selected != id) Save(catalogue with { Selected = id });
    }

    internal void Rename(string id, string name)
    {
        var scheme = Find(id);
        var next = name.Trim();
        if (next.Length is < 1 or > 80 || next.Any(char.IsControl)) throw new InvalidDataException("鼠标方案名称须为 1–80 个字符。");
        if (catalogue.Schemes.Any(other => other.Id != id && IgnoreCase.Equals(other.Name, next)))
            throw new InvalidOperationException("已存在同名鼠标方案。");
        Save(catalogue with { Schemes = catalogue.Schemes.Select(other => other == scheme ? scheme with { Name = next } : other).ToList() });
    }

    internal void Delete(string id)
    {
        var scheme = Find(id);
        var folder = Path.Combine(Root, scheme.Id);
        var discarded = Path.Combine(Root, ".removed-" + Guid.NewGuid().ToString("N"));
        RequireSafeStorage(folder);
        if (Directory.Exists(folder)) Directory.Move(folder, discarded);
        try
        {
            Save(new(catalogue.Selected == id ? null : catalogue.Selected, catalogue.Schemes.Where(other => other != scheme).ToList()));
        }
        catch
        {
            if (Directory.Exists(discarded)) Directory.Move(discarded, folder);
            throw;
        }
        RemoveTree(discarded);
    }

    private Scheme Find(string id) => catalogue.Schemes.Find(scheme => scheme.Id == id)
        ?? throw new InvalidOperationException("找不到这个鼠标方案。");

    internal Scheme PrepareImport(string path)
    {
        var fullPath = Path.GetFullPath(path);
        if (!ManagedResourceMerge.HasPlainPath(fullPath)) throw new InvalidDataException("请直接选择光标包或文件夹。");
        var id = Guid.NewGuid().ToString("N");
        var staging = Staging(id);
        RequireSafeStorage(staging);
        Directory.CreateDirectory(staging);
        try
        {
            Dictionary<string, CursorImage.Animation> roles;
            if (Directory.Exists(fullPath))
            {
                var search = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint };
                var files = Directory.EnumerateFiles(fullPath, "*", search)
                    .Where(IsCandidate).Take(513).Select(file => new Source(Path.GetRelativePath(fullPath, file),
                        new FileInfo(file).Length, () => File.OpenRead(file))).ToArray();
                roles = ImportSources(files, staging);
            }
            else if (Path.GetExtension(fullPath).Equals(".zip", StringComparison.OrdinalIgnoreCase))
            {
                using var archive = ZipFile.OpenRead(fullPath);
                var files = archive.Entries.Where(entry => !string.IsNullOrEmpty(entry.Name) && IsCandidate(entry.FullName))
                    .Take(513).Select(entry => new Source(entry.FullName, entry.Length, entry.Open)).ToArray();
                roles = ImportSources(files, staging);
            }
            else throw new InvalidDataException("请选择 ZIP 光标包或文件夹。");

            var name = Path.GetFileName(Path.TrimEndingDirectorySeparator(fullPath));
            if (!Directory.Exists(fullPath)) name = Path.GetFileNameWithoutExtension(name);
            if (string.IsNullOrWhiteSpace(name)) name = "鼠标方案";
            return new(id, name[..Math.Min(name.Length, 75)], roles);
        }
        catch { RemoveTree(staging); throw; }
    }

    internal void CommitImport(Scheme scheme)
    {
        var stage = Staging(scheme.Id);
        var target = Path.Combine(Root, scheme.Id);
        RequireSafeStorage(stage);
        RequireSafeStorage(target);
        var name = scheme.Name;
        for (var number = 2; catalogue.Schemes.Any(other => IgnoreCase.Equals(other.Name, name)); number++)
            name = $"{scheme.Name} ({number})";
        Directory.Move(stage, target);
        try { Save(new(scheme.Id, [..catalogue.Schemes, scheme with { Name = name }])); }
        catch { RemoveTree(target); throw; }
    }

    private static Dictionary<string, CursorImage.Animation> ImportSources(Source[] sources, string staging)
    {
        if (sources.Length > 512 || sources.Any(source => source.Length > MaxEntrySize) || sources.Sum(source => source.Length) > MaxPackSize)
            throw new InvalidDataException("光标包文件过多或体积过大。");
        var cursors = sources.Where(source => IsCursor(source.Path)).OrderBy(source => source.Path.Length).ToArray();
        if (cursors.Length == 0) throw new InvalidDataException("光标包内没有 .cur 或 .ani 文件。");
        var byName = cursors.ToLookup(source => Leaf(source.Path), IgnoreCase);
        var strings = InfStrings(sources);
        var choices = new Dictionary<string, Source>();
        foreach (var (role, aliases, keys) in Roles)
        {
            var source = keys.Split(' ').Select(key => strings.GetValueOrDefault(key))
                .Where(value => value is not null).Select(value => byName[Leaf(value!)].FirstOrDefault()).OfType<Source>().FirstOrDefault()
                ?? aliases.Split(' ').SelectMany(alias => cursors.Where(file => IgnoreCase.Equals(
                    Path.GetFileNameWithoutExtension(Leaf(file.Path)), alias))).FirstOrDefault();
            if (source is not null) choices[role] = source;
        }
        if (!choices.ContainsKey("default"))
            choices["default"] = choices.Count == 0 ? cursors[0] : choices.Values.First();
        var decoded = new Dictionary<string, CursorImage.Animation>();
        foreach (var (role, source) in choices)
        {
            var bytes = Read(source);
            var folder = Path.Combine(staging, role);
            Directory.CreateDirectory(folder);
            var frame = 0;
            decoded[role] = CursorImage.Decode(bytes, data => CursorImage.SavePng(data, Path.Combine(folder, $"{frame++}.png")));
        }
        return decoded;
    }

    private static Dictionary<string, string> InfStrings(Source[] sources)
    {
        var values = new Dictionary<string, string>(IgnoreCase);
        var inf = sources.Where(file => file.Path.EndsWith(".inf", StringComparison.OrdinalIgnoreCase) && file.Length < 128 * 1024)
            .OrderBy(file => file.Path.Length).FirstOrDefault();
        if (inf is null) return values;
        // Read only filename aliases from [Strings]. Never run INF commands.
        using var reader = new StreamReader(new MemoryStream(Read(inf)), Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var strings = false;
        while (reader.ReadLine() is { } line)
        {
            line = line.Trim();
            if (line.StartsWith('[')) strings = line.Equals("[Strings]", StringComparison.OrdinalIgnoreCase);
            else if (strings && !line.StartsWith(';') && line.IndexOf('=') is var separator && separator > 0)
            {
                var value = line[(separator + 1)..].Trim().Trim('"');
                if (IsCursor(value)) values[line[..separator].Trim()] = value;
            }
        }
        return values;
    }

    private static byte[] Read(Source source)
    {
        using var stream = source.Open();
        var bytes = new byte[(int)source.Length];
        stream.ReadExactly(bytes);
        if (stream.ReadByte() != -1) throw new InvalidDataException("导入期间光标文件已改变。");
        return bytes;
    }

    private string Staging(string id) => Path.Combine(Root, ".import-" + id);
    private void RequireSafeStorage(string path)
    {
        if (!ManagedResourceMerge.IsInside(dataRoot, path) || !ManagedResourceMerge.HasPlainAncestors(path))
            throw new IOException("鼠标方案数据目录不可用。");
    }
    private void RemoveTree(string path)
    {
        if (!Directory.Exists(path)) return;
        RequireSafeStorage(path);
        try { Directory.Delete(path, recursive: true); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
    private static string Leaf(string path) => path.Replace('\\', '/').Split('/')[^1];
    private static bool IsCursor(string path) => Path.GetExtension(Leaf(path)).ToLowerInvariant() is ".cur" or ".ani";
    private static bool IsCandidate(string path) => IsCursor(path) || path.EndsWith(".inf", StringComparison.OrdinalIgnoreCase);
}

public sealed partial class AppRuntime
{
    private CursorSchemes? _cursorSchemes;
    private bool _cursorImporting;
    internal bool CursorDropTarget { get; private set; }
    private CursorSchemes CursorPacks
    {
        get
        {
            if (_cursorSchemes is not null) return _cursorSchemes;
            _cursorSchemes = new(Paths.DataDirectory);
            try { _cursorSchemes.Load(); }
            catch (Exception error) { LogHostError("cursor-schemes", error); }
            return _cursorSchemes;
        }
    }
    internal object? ActiveCursor => CursorPacks.Current;
    internal void RouteSettingsDrop(string[] paths, string? kind = null)
    {
        if (kind == "cursor.drop" || CursorDropTarget) _ = ImportCursorSchemes(paths);
        else if (kind == "sr.drop" || SrDropTarget) AddSrExternal(paths);
        else ImportPaths(paths);
    }

    private void SendCursorState()
    {
        var active = CursorPacks.Current;
        Settings?.PostMessage(new { type = "cursor.state", state = CursorPacks.Summary, active, importing = _cursorImporting });
        SendLive2D(new { type = "cursor.active", active });
    }

    private async Task ImportCursorSchemes(string[] paths)
    {
        if (_cursorImporting) return;
        var packs = CursorPacks;
        _cursorImporting = true;
        SendCursorState();
        try
        {
            foreach (var path in paths)
            {
                try
                {
                    var scheme = await Task.Run(() => packs.PrepareImport(path));
                    packs.CommitImport(scheme);
                }
                catch (Exception error) { Settings?.PostMessage(new { type = "cursor.error", error = error.Message }); }
            }
        }
        finally { _cursorImporting = false; SendCursorState(); }
    }

    private async Task<bool> HandleCursorCommand(string command, JsonElement value)
    {
        if (!command.StartsWith("cursor.", StringComparison.Ordinal)) return false;
        try
        {
            if (command == "cursor.route") CursorDropTarget = value.GetBoolean();
            else if (command == "cursor.state") SendCursorState();
            else if (!_cursorImporting)
            {
                switch (command)
                {
                    case "cursor.importZip":
                        var zip = new OpenFileDialog { Filter = "ZIP (*.zip)|*.zip", Multiselect = true };
                        if (zip.ShowDialog(Settings) == true) await ImportCursorSchemes(zip.FileNames);
                        break;
                    case "cursor.importFolder":
                        var folder = new OpenFolderDialog();
                        if (folder.ShowDialog(Settings) == true) await ImportCursorSchemes([folder.FolderName]);
                        break;
                    case "cursor.select": CursorPacks.Select(value.GetString()); SendCursorState(); break;
                    case "cursor.rename": CursorPacks.Rename(value.GetProperty("id").GetString()!, value.GetProperty("name").GetString()!); SendCursorState(); break;
                    case "cursor.delete": CursorPacks.Delete(value.GetString()!); SendCursorState(); break;
                }
            }
        }
        catch (Exception error) { Settings?.PostMessage(new { type = "cursor.error", error = error.Message }); }
        return true;
    }
}
