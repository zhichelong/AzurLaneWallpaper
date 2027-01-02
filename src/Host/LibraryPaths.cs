using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed partial class WallpaperLibrary
{
    private static bool InTree(string root, string path) =>
        Path.IsPathFullyQualified(path) &&
        (Canonical(path).Equals(root,StringComparison.OrdinalIgnoreCase) || ManagedResourceMerge.IsInside(root,path));

    private bool IsInternalSource(string path) => _packageRoot is not null &&
        (InTree(_packageRoot,path) || InTree(_root,path));

    private IEnumerable<string> ManagedScanRoots()
    {
        foreach (var path in new[]{Path.Combine(_root,"data","imports"),Path.Combine(_root,"data","downloads"),_bundledWallpapers})
            if (path is not null && Directory.Exists(path) && ManagedResourceMerge.HasPlainPath(path)) yield return path;
    }

    // Existing repair packages are kept by their registered wallpaper ID. Scanning
    // the repairs tree wholesale would resurrect superseded packages.
    private string StorePath(string path)
    {
        if (InTree(_root,path)) return "./"+Path.GetRelativePath(_root,path).Replace('\\','/');
        if (_packageRoot is not null && InTree(_packageRoot,path))
            return "@package/"+Path.GetRelativePath(_packageRoot,path).Replace('\\','/');
        return path;
    }

    private string ResolveStoredPath(string path)
    {
        var root=path.StartsWith("./",StringComparison.Ordinal) ? _root :
            path.StartsWith("@package/",StringComparison.Ordinal) ? _packageRoot : null;
        if (root is null) return path;
        var relative=path[(path.IndexOf('/')+1)..];
        return relative=="." ? root : OnlineService.SafePath(root,relative);
    }

    private static void TranslateItemPaths(LibraryItem item, Func<string,string> translate)
    {
        item.ResourceDirectory=translate(item.ResourceDirectory);
        item.EntryFile=translate(item.EntryFile);
        if (item.CvDirectory is not null) item.CvDirectory=translate(item.CvDirectory);
        if (item.SupplementDirectory is not null) item.SupplementDirectory=translate(item.SupplementDirectory);
        item.ResourceOrigins=item.ResourceOrigins.Select(translate).ToList();
        for (var i=0;i<item.ResourcePreferenceHistory.Count;i++)
        {
            if (item.ResourcePreferenceHistory[i] is not { ValueKind:JsonValueKind.Object } history ||
                !history.TryGetProperty("entryFile",out var entry) || entry.GetString() is not {} path) continue;
            var next=translate(path);
            if (next==path) continue;
            var node=JsonNode.Parse(history.GetRawText())!.AsObject();
            node["entryFile"]=next;
            item.ResourcePreferenceHistory[i]=JsonSerializer.SerializeToElement(node);
        }
    }

    private static void TranslateCatalogPaths(LibraryCatalog catalog, Func<string,string> translate)
    {
        foreach (var item in catalog.Items) TranslateItemPaths(item,translate);
        foreach (var source in catalog.Sources) source.Path=translate(source.Path);
    }

    private void SaveCatalog(LibraryCatalog state)
    {
        var stored=CopyCatalog(state);
        TranslateCatalogPaths(stored,StorePath);
        Save(_catalogPath,stored);
    }

    internal void UpgradePathIndex() => Edit(state=>
    {
        var removed=state.Sources.RemoveAll(source=>IsInternalSource(source.Path));
        if (state.Version>=2 && removed==0) return false;
        if (state.Version<2 && File.Exists(_catalogPath))
        {
            var backup=Path.Combine(_root,"catalog","library-before-relative-paths.json");
            if (!ManagedResourceMerge.HasPlainAncestors(backup)) throw new IOException("壁纸索引备份路径无效");
            Directory.CreateDirectory(Path.GetDirectoryName(backup)!);
            if (!File.Exists(backup)) File.Copy(_catalogPath,backup);
        }
        state.Version=2;
        foreach (var item in state.Items) SaveItem(item);
        return true;
    });
}
