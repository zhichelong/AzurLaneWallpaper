using System.IO;

namespace AzurLaneWallpaper;

public sealed partial class WallpaperLibrary
{
    internal void DecorateVoiceDirectories(IEnumerable<LibraryItem> items)
    {
        var shared=new Dictionary<string,string?>();
        foreach(var item in items)
        {
            item.VoiceDirectory=ResolveVoiceDirectory(item);
            item.SharedVoiceDirectoryOnly=false;
            if (item.VoiceDirectory is not null || item.VoiceCleared || SharedDownloadAudio.CharacterGroup(item) is not {} character) continue;
            if (!shared.TryGetValue(character,out var directory))
            {
                directory=SharedDownloadAudio.StorageFolders.Select(folder=>Path.Combine(_root,folder,character))
                    .FirstOrDefault(folder=>Directory.Exists(folder) && ManagedResourceMerge.HasPlainPath(folder) &&
                        AudioMaintenance.SafeFiles(folder).Any(file=>AudioMaintenance.Extensions.Contains(Path.GetExtension(file),StringComparer.OrdinalIgnoreCase)));
                shared[character]=directory;
            }
            item.VoiceDirectory=directory;
            item.SharedVoiceDirectoryOnly=directory is not null;
        }
    }

    private string? ResolveVoiceDirectory(LibraryItem item)
    {
        var path=AudioManifestPath(item,_root);
        if (!File.Exists(path)) return item.CvDirectory;
        var document=OnlineService.ReadObject(path);
        var root=AudioMaintenance.Lines(document)
            .Select(entry=>entry.Line["file"]!.ToString())
            .Select(reference=>SharedDownloadAudio.Resolve(_root,reference)??AudioMaintenance.Resolve(path,reference))
            .OfType<string>().FirstOrDefault(File.Exists);
        return root is null ? item.CvDirectory : Path.GetDirectoryName(root);
    }
}
