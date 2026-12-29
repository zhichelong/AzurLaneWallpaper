using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

internal static class UpdatePackage
{
    internal const string Launcher = "AzurLaneWallpaper.exe";
    internal const string Manifest = "release-manifest.json";
    internal const string WorkDirectory = ".alw-update";
    internal const string Worker = "AzurLaneUpdater.exe";
    internal const string Extractor = "7zr.exe";
    internal const string Tools = "dependencies/tools/Updater";
    internal const long MaxArchiveBytes = 4L * 1024 * 1024 * 1024;
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly Regex ArchivePattern = new(@"^AzurLaneWallpaper_(\d+\.\d+\.\d+)_win-x64_\d{8}-\d{6}_[0-9a-f]{6}\.7z$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    private static readonly Regex DigestPattern = new(@"\A[0-9a-fA-F]{64}\z", RegexOptions.CultureInvariant);

    internal static Version? ParseVersion(string? text) =>
        Version.TryParse(text?.TrimStart('v', 'V'), out var version) && version.Build >= 0 && version.Revision == -1 ? version : null;

    internal static Version? ArchiveVersion(string name) => ArchivePattern.Match(name) is { Success: true } match
        ? ParseVersion(match.Groups[1].Value) : null;

    internal static bool IsDigest(string? value) => value is not null && DigestPattern.IsMatch(value);
    internal static string Hash(Stream stream) => Convert.ToHexString(SHA256.HashData(stream));
    internal static string HashFile(string path) { using var stream = File.OpenRead(path); return Hash(stream); }
    internal static bool IsInside(string root, string path) => path.StartsWith(Path.TrimEndingDirectorySeparator(root) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

    internal static string ProgramPath(string root, string relative, bool directory = false)
    {
        var name = relative.Replace('\\', '/');
        var parts = name.Split('/');
        var inDependencies = parts[0].Equals("dependencies", StringComparison.OrdinalIgnoreCase) && (parts.Length > 1 || directory);
        var rootFile = !directory && parts.Length == 1 && name is Launcher or Manifest or "使用说明.txt" or "更新说明.txt" or "更新日志.txt" or "THIRD-PARTY-NOTICES.txt";
        if ((!inDependencies && !rootFile) || parts.Any(part =>
            part.Length == 0 || part.EndsWith('.') || part.EndsWith(' ') || part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            Regex.IsMatch(part, @"^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(\.|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) ||
            name.Equals("dependencies/frontend/assets/Wallpapers", StringComparison.OrdinalIgnoreCase) ||
            name.StartsWith("dependencies/frontend/assets/Wallpapers/", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Unsafe release path: " + relative);
        var target = Path.GetFullPath(Path.Combine(root, name));
        if (!IsInside(root, target)) throw new InvalidDataException("Unsafe release path: " + relative);
        return target;
    }

    internal static void RequirePlainPath(string path)
    {
        for (var current = path; !string.IsNullOrEmpty(current); current = Path.GetDirectoryName(current))
        {
            try
            {
                if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("Linked update path: " + current);
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }
    }

    internal static T Read<T>(string path) => JsonSerializer.Deserialize<T>(File.ReadAllText(path), Json)
        ?? throw new InvalidDataException("Invalid update file: " + Path.GetFileName(path));

    internal static void Write<T>(string path, T value)
    {
        var temporary = path + ".tmp";
        using (var stream = new FileStream(temporary, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(stream, value, Json);
            stream.Flush(true);
        }
        File.Move(temporary, path, true);
    }
}

internal sealed record UpdateInstallRequest(int HostPid, string Version, string ArchivePath, long Bytes, string Sha256, string Language, string[] RestartArguments);
