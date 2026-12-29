using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using AzurLaneWallpaper;

internal sealed class Installer(string root)
{
    private readonly string work = Path.Combine(root, UpdatePackage.WorkDirectory);
    private const string HostPath = "dependencies/app/AzurLaneWallpaper.exe";
    private const string HostDll = "dependencies/app/AzurLaneWallpaper.dll";
    private static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;
    private string Stage => Path.Combine(work, "stage");
    private string Backup => Path.Combine(work, "backup");
    private string Journal => Path.Combine(work, "transaction.json");
    private sealed record Entry(string Path, long Bytes, string Sha256);
    private sealed record Manifest(string Version, string Architecture, string Framework, Entry[] Files);
    private sealed record Change(string Path, bool HadOriginal, bool Install);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int MessageBoxW(IntPtr window, string text, string caption, uint type);

    private static int Main(string[] args)
    {
        if (args is not ["--install" or "--recover"]) return 2;
        var work = Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory);
        if (!Path.GetFileName(work).Equals(UpdatePackage.WorkDirectory, StringComparison.OrdinalIgnoreCase)) return 2;
        var app = new Installer(Path.GetDirectoryName(work)!);
        return app.Run(args[0] == "--recover");
    }

    private int Run(bool recover)
    {
        UpdateInstallRequest? request = null;
        var restart = false;
        Exception? failure = null;
        try
        {
            UpdatePackage.RequirePlainPath(work);
            using var gate = new FileStream(Path.Combine(work, "install.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            request = UpdatePackage.Read<UpdateInstallRequest>(Path.Combine(work, "request.json"));
            if (recover)
            {
                // The launcher that invoked recovery exits before restoring its own executable.
                WaitForInstalledProcesses();
                Rollback();
                restart = true;
            }
            else
            {
                if (File.Exists(Journal)) throw new IOException("An earlier update must be recovered first.");
                using var host = Process.GetProcessById(request.HostPid);
                if (!IgnoreCase.Equals(host.MainModule?.FileName, UpdatePackage.ProgramPath(root, HostPath)))
                    throw new InvalidOperationException("The update was started by a different program.");
                _ = host.Handle;
                File.WriteAllText(Path.Combine(work, "ready"), request.HostPid.ToString());
                if (!host.WaitForExit(45000)) throw new TimeoutException("The application did not close for installation.");
                WaitForInstalledProcesses();
                restart = true;
                try { Install(request); }
                catch (Exception error)
                {
                    failure = error;
                    try { Rollback(); }
                    catch (Exception rollbackError) { throw new AggregateException(error, rollbackError); }
                }
            }
            CleanScratch();
        }
        catch (Exception error) { failure = error; }

        if (failure is not null)
        {
            var title = request?.Language switch { "en" => "Update failed", "ja" => "更新に失敗しました", _ => "更新失败" };
            MessageBoxW(IntPtr.Zero, failure.Message, "AzurLane Wallpaper — " + title, 0x10);
        }
        if (restart && !File.Exists(Journal) && request is not null)
        {
            try
            {
                var spec = new ProcessStartInfo(UpdatePackage.ProgramPath(root, UpdatePackage.Launcher)) { WorkingDirectory = root, UseShellExecute = false };
                foreach (var arg in request.RestartArguments) spec.ArgumentList.Add(arg);
                using var launched = Process.Start(spec);
            }
            catch (Exception error) { MessageBoxW(IntPtr.Zero, error.Message, "AzurLane Wallpaper", 0x10); return 1; }
        }
        return failure is null ? 0 : 1;
    }

    private void WaitForInstalledProcesses()
    {
        var limit = Stopwatch.StartNew();
        var depend = Path.Combine(root, "dependencies");
        var launcher = UpdatePackage.ProgramPath(root, UpdatePackage.Launcher);
        while (limit.Elapsed < TimeSpan.FromSeconds(30))
        {
            var active = false;
            foreach (var process in Process.GetProcessesByName("AzurLaneWallpaper").Concat(Process.GetProcessesByName("msedgewebview2")))
            using (process)
            {
                try
                {
                    if (process.MainModule?.FileName is { } path && (IgnoreCase.Equals(path, launcher) || UpdatePackage.IsInside(depend, path)))
                        active = true;
                }
                catch (Exception error) when (error is Win32Exception or InvalidOperationException) { }
            }
            if (!active) return;
            Thread.Sleep(200);
        }
        throw new IOException("This installation still has open processes. Close them before installing the update.");
    }

    private void Install(UpdateInstallRequest request)
    {
        CleanScratch();
        UpdatePackage.RequirePlainPath(request.ArchivePath);
        if (!UpdatePackage.IsDigest(request.Sha256) || request.Bytes is <= 0 or > UpdatePackage.MaxArchiveBytes ||
            UpdatePackage.ArchiveVersion(Path.GetFileName(request.ArchivePath)) != UpdatePackage.ParseVersion(request.Version))
            throw new InvalidDataException("Invalid update archive information.");
        using var archive = File.OpenRead(request.ArchivePath);
        if (archive.Length != request.Bytes || !IgnoreCase.Equals(UpdatePackage.Hash(archive), request.Sha256))
            throw new InvalidDataException("The update archive failed SHA-256 verification.");

        var current = ReadManifest(root);
        var newVersion = UpdatePackage.ParseVersion(request.Version);
        if (newVersion is null || newVersion <= UpdatePackage.ParseVersion(current.Version))
            throw new InvalidDataException("The update must be newer than the installed release.");
        var listed = ValidateArchiveListing(SevenZip("l", "-slt", "-sccUTF-8", "--", request.ArchivePath));
        Directory.CreateDirectory(Stage);
        SevenZip("x", "-y", "-sccUTF-8", "-o" + Stage, "--", request.ArchivePath);
        var next = ReadManifest(Stage);
        if (UpdatePackage.ParseVersion(next.Version) != newVersion) throw new InvalidDataException("The release manifest version does not match the selected release.");
        var files = next.Files.ToDictionary(entry => Normalize(entry.Path), IgnoreCase);
        if (!listed.SetEquals(files.Keys.Append(UpdatePackage.Manifest))) throw new InvalidDataException("The archive and release manifest list different files.");
        var product = FileVersionInfo.GetVersionInfo(UpdatePackage.ProgramPath(Stage, HostDll)).ProductVersion?.Split('+')[0];
        var information = UpdatePackage.Read<JsonObject>(UpdatePackage.ProgramPath(Stage, "dependencies/app/HardCodedInformation.json"));
        if (UpdatePackage.ParseVersion(product) != newVersion || UpdatePackage.ParseVersion((string?)information["version"]) != newVersion)
            throw new InvalidDataException("The application version does not match the release.");

        var old = current.Files.ToDictionary(entry => Normalize(entry.Path), IgnoreCase);
        var changes = new List<Change>();
        foreach (var (path, entry) in files)
        {
            var staged = UpdatePackage.ProgramPath(Stage, path);
            UpdatePackage.RequirePlainPath(staged);
            if (new FileInfo(staged).Length != entry.Bytes || !IgnoreCase.Equals(UpdatePackage.HashFile(staged), entry.Sha256))
                throw new InvalidDataException("Invalid staged release file: " + path);
            var target = UpdatePackage.ProgramPath(root, path);
            UpdatePackage.RequirePlainPath(target);
            var exists = File.Exists(target);
            if (Directory.Exists(target) || exists && !old.ContainsKey(path)) throw new IOException("An untracked file or directory occupies: " + path);
            if (exists && new FileInfo(target).Length == entry.Bytes && IgnoreCase.Equals(UpdatePackage.HashFile(target), entry.Sha256)) continue;
            changes.Add(new(path, exists, true));
        }
        foreach (var path in old.Keys.Except(files.Keys, IgnoreCase))
        {
            var target = UpdatePackage.ProgramPath(root, path);
            UpdatePackage.RequirePlainPath(target);
            if (File.Exists(target)) changes.Add(new(path, true, false));
        }
        changes = changes.OrderBy(change => IgnoreCase.Equals(change.Path, UpdatePackage.Launcher)).ToList();
        changes.Add(new(UpdatePackage.Manifest, true, true));
        UpdatePackage.Write(Journal, changes);
        foreach (var change in changes) Apply(change);
        File.Delete(Journal);
    }

    private void Apply(Change change)
    {
        var target = UpdatePackage.ProgramPath(root, change.Path);
        var saved = UpdatePackage.ProgramPath(Backup, change.Path);
        UpdatePackage.RequirePlainPath(target);
        UpdatePackage.RequirePlainPath(saved);
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        if (change.HadOriginal) Directory.CreateDirectory(Path.GetDirectoryName(saved)!);
        if (!change.Install) File.Move(target, saved);
        else
        {
            var source = UpdatePackage.ProgramPath(Stage, change.Path);
            if (change.HadOriginal) File.Replace(source, target, saved, ignoreMetadataErrors: false);
            else File.Move(source, target);
        }
    }

    private void Rollback()
    {
        if (!File.Exists(Journal)) return;
        UpdatePackage.RequirePlainPath(Journal);
        foreach (var change in UpdatePackage.Read<Change[]>(Journal).Reverse())
        {
            var target = UpdatePackage.ProgramPath(root, change.Path);
            var saved = UpdatePackage.ProgramPath(Backup, change.Path);
            var staged = UpdatePackage.ProgramPath(Stage, change.Path);
            UpdatePackage.RequirePlainPath(target);
            UpdatePackage.RequirePlainPath(saved);
            UpdatePackage.RequirePlainPath(staged);
            if (File.Exists(saved)) File.Move(saved, target, true);
            else if (!change.HadOriginal && change.Install && !File.Exists(staged)) File.Delete(target);
        }
        File.Delete(Journal);
    }

    private void CleanScratch()
    {
        foreach (var directory in new[] { Stage, Backup })
        {
            UpdatePackage.RequirePlainPath(directory);
            if (Directory.Exists(directory)) Directory.Delete(directory, true);
        }
    }

    private static string Normalize(string path) => path.Replace('\\', '/');

    private static Manifest ReadManifest(string directory)
    {
        var path = UpdatePackage.ProgramPath(directory, UpdatePackage.Manifest);
        UpdatePackage.RequirePlainPath(path);
        if (new FileInfo(path).Length > 4 * 1024 * 1024) throw new InvalidDataException("The release manifest is too large.");
        var manifest = UpdatePackage.Read<Manifest>(path);
        if (UpdatePackage.ParseVersion(manifest.Version) is null || manifest.Architecture != "win-x64" || manifest.Framework != "net10.0-windows" ||
            manifest.Files is null || manifest.Files.Length > 20000) throw new InvalidDataException("Invalid portable release manifest.");
        var seen = new HashSet<string>(IgnoreCase);
        foreach (var entry in manifest.Files)
        {
            var name = Normalize(entry.Path);
            _ = UpdatePackage.ProgramPath(directory, name);
            if (IgnoreCase.Equals(name, UpdatePackage.Manifest) || !seen.Add(name) || entry.Bytes < 0 || !UpdatePackage.IsDigest(entry.Sha256))
                throw new InvalidDataException("Invalid manifest entry: " + name);
        }
        if (!new[] { UpdatePackage.Launcher, HostPath, HostDll, "dependencies/WebView2/msedgewebview2.exe", "dependencies/frontend/settings.html", "dependencies/app/HardCodedInformation.json" }.All(seen.Contains))
            throw new InvalidDataException("The release is not a complete portable package.");
        return manifest;
    }

    private HashSet<string> ValidateArchiveListing(string listing)
    {
        const string separator = "----------";
        var marker = listing.IndexOf(separator, StringComparison.Ordinal);
        if (marker < 0) throw new InvalidDataException("Unable to list the portable archive.");
        var files = new HashSet<string>(IgnoreCase);
        var paths = new HashSet<string>(IgnoreCase);
        long expanded = 0;
        foreach (var block in listing[(marker + separator.Length)..].Replace("\r\n", "\n").Trim().Split("\n\n", StringSplitOptions.RemoveEmptyEntries))
        {
            var fields = block.Split('\n').Select(line => line.Split(" = ", 2)).ToDictionary(parts => parts[0], parts => parts[1]);
            var path = Normalize(fields["Path"]);
            var attributes = fields.GetValueOrDefault("Attributes", "");
            var folder = attributes.StartsWith('D');
            _ = UpdatePackage.ProgramPath(Stage, path, folder);
            if (!paths.Add(path) || paths.Count > 22000 || fields.GetValueOrDefault("Encrypted") == "+" ||
                fields.Keys.Any(key => key.Contains("Link", StringComparison.OrdinalIgnoreCase)) ||
                attributes.Split(' ').Any(value => value.StartsWith('l')) || !long.TryParse(fields["Size"], out var size) || size < 0)
                throw new InvalidDataException("Invalid archive entry: " + path);
            expanded = checked(expanded + size);
            if (expanded > 12L * 1024 * 1024 * 1024) throw new InvalidDataException("The expanded package is too large.");
            if (!folder) files.Add(path);
        }
        if (new DriveInfo(Path.GetPathRoot(work)!).AvailableFreeSpace < expanded + 16 * 1024 * 1024)
            throw new IOException("There is not enough free disk space to install this update.");
        return files;
    }

    private string SevenZip(params string[] arguments)
    {
        var info = new ProcessStartInfo(Path.Combine(work, UpdatePackage.Extractor))
        {
            WorkingDirectory = work, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8
        };
        foreach (var arg in arguments) info.ArgumentList.Add(arg);
        using var process = Process.Start(info) ?? throw new IOException("Could not start the 7z extractor.");
        var output = process.StandardOutput.ReadToEndAsync();
        var errors = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(900000)) { process.Kill(true); throw new TimeoutException("The 7z extractor timed out."); }
        if (process.ExitCode != 0) throw new IOException("7z: " + errors.GetAwaiter().GetResult());
        return output.GetAwaiter().GetResult();
    }
}
