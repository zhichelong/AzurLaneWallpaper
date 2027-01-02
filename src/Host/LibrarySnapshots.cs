using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class WallpaperLibrary
{
 private LibraryCatalog? _cachedCatalog;
 private (long Time,long Length) _catalogSignature;
 public long CatalogDiskReads{get;private set;}
 private static (long Time,long Length) Signature(string path){var f=new FileInfo(path);return f.Exists?(f.LastWriteTimeUtc.Ticks,f.Length):(0,0);}
 private LibraryCatalog ReadCatalog(){
  var signature=Signature(_catalogPath);
  if(_cachedCatalog is null||signature!=_catalogSignature){
   if(signature==(0,0))_cachedCatalog=new();
   else{
    using var file=File.OpenRead(_catalogPath);
    _cachedCatalog=JsonSerializer.Deserialize<LibraryCatalog>(file,Json)??new();
   }
   TranslateCatalogPaths(_cachedCatalog, ResolveStoredPath);
   _catalogSignature=signature;CatalogDiskReads++;
  }
  return _cachedCatalog;
 }
 private static LibraryCatalog CopyCatalog(LibraryCatalog source)=>new(){Version=source.Version,SelectedId=source.SelectedId,ScannedAt=source.ScannedAt,
  Items=source.Items.Select(i=>i.Copy()).ToList(),
  Sources=source.Sources.Select(s=>new LibrarySource{Path=s.Path,Available=s.Available,Error=s.Error}).ToList(),
  FavoriteFolders=source.FavoriteFolders.Select(f=>new FavoriteFolder{Id=f.Id,Name=f.Name}).ToList()};
 private void EnterLibrary(){try{_mutex.WaitOne();}catch(AbandonedMutexException){}}
 public int SourceCount{get{try{EnterLibrary();return ReadCatalog().Sources.Count;}finally{_mutex.ReleaseMutex();}}}
 public (bool Empty,string? Id) StartupSelection(string? id,bool useSelected,string fallback){
  try{
   EnterLibrary();var catalog=ReadCatalog();
   return (catalog.Items.Count==0,id??(useSelected?catalog.SelectedId:null)
       ??catalog.Items.Find(item=>item.ResourceDirectory.Equals(fallback,StringComparison.OrdinalIgnoreCase))?.Id);
  }finally{_mutex.ReleaseMutex();}
 }
 public LibraryCatalog IndexSnapshot(){try{EnterLibrary();var catalog=CopyCatalog(ReadCatalog());AttachPalettes(catalog.Items);return catalog;}finally{_mutex.ReleaseMutex();}}
 internal bool ReferencesBackgroundMusic(string url){
  static bool Matches(JsonElement? value,string url)=>value is {ValueKind:JsonValueKind.Object} prefs&&
   prefs.TryGetProperty("music",out var music)&&music.ValueKind==JsonValueKind.Object&&
   music.TryGetProperty("file",out var file)&&file.ValueKind==JsonValueKind.String&&file.ValueEquals(url);
  try{
   EnterLibrary();
   return ReadCatalog().Items.Any(item=>Matches(item.Preferences,url)||item.ResourcePreferenceHistory?.Any(entry=>
    entry.ValueKind==JsonValueKind.Object&&entry.TryGetProperty("preferences",out var saved)&&Matches(saved,url))==true);
  }finally{_mutex.ReleaseMutex();}
 }
 public LibraryItem? Find(string? id){
  if(string.IsNullOrEmpty(id))return null;
  try{
   EnterLibrary();var source=ReadCatalog().Items.FirstOrDefault(i=>i.Id==id);if(source is null)return null;var item=source.Copy();
   var selection=new LibraryCatalog{Items=[item]};AttachFavorites(selection);AttachPalette(item);item.HasThumbnail=HasThumbnailFile(item);
   var network=PreviewImages.FindNetwork(item);item.HasNetworkThumbnail=network is not null;item.NetworkThumbnailRelativePath=network is null?"":Path.GetRelativePath(_root,network).Replace('\\','/');item.NetworkThumbnailVersion=network is null?0:File.GetLastWriteTimeUtc(network).Ticks;
   _metadata.Attach([item]);return item;
  }finally{_mutex.ReleaseMutex();}
 }
}
