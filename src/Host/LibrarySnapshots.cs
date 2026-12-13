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
   _cachedCatalog=signature==(0,0)?new():JsonSerializer.Deserialize<LibraryCatalog>(File.ReadAllText(_catalogPath),Json)??new();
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
 public LibraryCatalog IndexSnapshot(){try{EnterLibrary();var catalog=CopyCatalog(ReadCatalog());AttachPalettes(catalog.Items);return catalog;}finally{_mutex.ReleaseMutex();}}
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
