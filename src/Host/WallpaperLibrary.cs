using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

public sealed class LibrarySource
{
    public string Path { get; set; } = "";
    public bool Available { get; set; }
    public string? Error { get; set; }
}
public sealed class SpineVariant
{
    public string Id { get; set; } = "";
    public string Skel { get; set; } = "";
    public string Atlas { get; set; } = "";
    public List<SpineLayer> Layers {get;set;}=[];
    public List<SpineSceneImage> Images {get;set;}=[];
}
public sealed class SpineSceneImage
{
    public string Name{get;set;}="";public string File{get;set;}="";
    public double[] Position{get;set;}=[0,0];public double[] Size{get;set;}=[0,0];public double[] Pivot{get;set;}=[.5,.5];public double[] Scale{get;set;}=[1,1];public double[] Color{get;set;}=[1,1,1,1];
    public int Order{get;set;}public int SortingOrder{get;set;}public double Rotation{get;set;}
    public SpineSceneImage Copy()=>new(){Name=Name,File=File,Position=[..Position],Size=[..Size],Pivot=[..Pivot],Scale=[..Scale],Color=[..Color],Order=Order,SortingOrder=SortingOrder,Rotation=Rotation};
    public void Validate(){if(string.IsNullOrWhiteSpace(Name)||string.IsNullOrWhiteSpace(File)||new[]{Position,Size,Pivot,Scale}.Any(a=>a is null||a.Length!=2||a.Any(v=>!double.IsFinite(v)||Math.Abs(v)>1e8))||Color is null||Color.Length!=4||Color.Any(v=>!double.IsFinite(v)||v<0||v>1)||Size.Any(v=>v<=0)||!double.IsFinite(Rotation))throw new InvalidDataException("外部场景图片布局无效："+Name);}
}
public sealed class SpineLayer
{
    public string Name {get;set;}="";public string Skel {get;set;}="";public string Atlas {get;set;}="";
    public string StartingAnimation {get;set;}="normal";public string? InitialSkin {get;set;}public bool Loop {get;set;}=true;
    public double TimeScale {get;set;}=1;public double[] Position {get;set;}=[0,0];public double[] Scale {get;set;}=[1,1];public int SortingOrder {get;set;}public int Order{get;set;}
}
public sealed class LibraryItem
{
    public string? CatalogFirstSeenAt{get;set;}
    public string? SrVersionId{get;set;}
    public int[] SrScales{get;set;}=[];
    public JsonObject? Palette{get;set;}
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "live2d";
    public string ResourceDirectory { get; set; } = "";
    public string EntryFile { get; set; } = "";
    public List<string> ResourceOrigins {get;set;}=new();
    public long ResourceRevision {get;set;}
    public List<JsonElement> ResourcePreferenceHistory {get;set;}=new();
    public string? CvDirectory { get; set; }
    [JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)]
    public string? VoiceDirectory { get; set; }
    [JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingDefault)]
    public bool SharedVoiceDirectoryOnly { get; set; }
    public string? SupplementDirectory {get;set;}
    public List<SpineVariant> Variants { get; set; } = new();
    public string? DefaultVariant { get; set; }
    public bool Valid { get; set; }
    public string? InvalidReason { get; set; }
    public DateTimeOffset? LastAccess { get; set; }
    public DateTimeOffset? LastViewedAt {get;set;}
    public int PoseCount {get;set;}
    public int DragActionCount {get;set;}
    [JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)]
    public int? BooleanInteractionCount {get;set;}
    public Dictionary<string,string> Notes { get; set; } = new();
    public List<string> FavoriteFolderIds {get;set;}=new();
    public DateTimeOffset? FavoriteAt {get;set;}
    public string? ClearedDownloadKey {get;set;}
    public bool VoiceCleared {get;set;}
    public bool SubtitlesCleared {get;set;}
    public bool ActualThumbnailCleared {get;set;}
    public List<LayerGroup> LayerGroups{get;set;}=new();
    public Dictionary<string,int> AnimationIds { get; set; } = new();
    public JsonElement? Preferences { get; set; }
    public string IndexPath { get; set; } = "";
    public bool HasThumbnail { get; set; }
    public string ThumbnailRelativePath{get;set;}="";
    public string ThumbnailUrl => $"https://index.local/{string.Join('/',(string.IsNullOrEmpty(ThumbnailRelativePath)?IndexPath+"/thumbnail.png":ThumbnailRelativePath).Replace('\\','/').Split('/').Select(Uri.EscapeDataString))}?v={ThumbnailVersion}";
    public bool HasNetworkThumbnail {get;set;}
    public long NetworkThumbnailVersion {get;set;}
    public string NetworkThumbnailRelativePath{get;set;}="";
    public string NetworkThumbnailUrl=>$"https://index.local/{string.Join('/',(string.IsNullOrEmpty(NetworkThumbnailRelativePath)?IndexPath+"/network-thumbnail.png":NetworkThumbnailRelativePath).Replace('\\','/').Split('/').Select(Uri.EscapeDataString))}?v={NetworkThumbnailVersion}";
    public long ThumbnailVersion { get; set; }
    public long ResourceBytes {get;set;}
    public DateTimeOffset? ResourceModifiedAt {get;set;}
    public double DurationSeconds{get;set;}
    public int PictureVariantCount{get;set;}
    public double UsageSeconds {get;set;}
    [JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)]
    public JsonElement? Metadata {get;set;}
    internal LibraryItem Copy(){
        var item=(LibraryItem)MemberwiseClone();
        item.ResourceOrigins=[..ResourceOrigins];item.ResourcePreferenceHistory=[..ResourcePreferenceHistory];
        item.Palette=Palette?.DeepClone().AsObject();item.Notes=new(Notes);item.FavoriteFolderIds=[..FavoriteFolderIds];item.AnimationIds=new(AnimationIds);
        item.LayerGroups=LayerGroups.Select(g=>new LayerGroup{Id=g.Id,Name=g.Name,Members=g.Members.Select(m=>new LayerGroupMember{Kind=m.Kind,Id=m.Id}).ToList()}).ToList();
        item.Variants=Variants.Select(v=>new SpineVariant{Id=v.Id,Skel=v.Skel,Atlas=v.Atlas,Images=v.Images.Select(i=>i.Copy()).ToList(),Layers=v.Layers.Select(l=>new SpineLayer{Name=l.Name,Skel=l.Skel,Atlas=l.Atlas,StartingAnimation=l.StartingAnimation,InitialSkin=l.InitialSkin,Loop=l.Loop,TimeScale=l.TimeScale,Position=[..l.Position],Scale=[..l.Scale],SortingOrder=l.SortingOrder,Order=l.Order}).ToList()}).ToList();
        return item;
    }
}
public sealed class FavoriteStore {public List<FavoriteFolder> Folders {get;set;}=new();public Dictionary<string,List<string>> Memberships {get;set;}=new();}
public sealed class FavoriteFolder {public string Id {get;set;}="";public string Name {get;set;}="";}
public sealed class LibraryCatalog
{
    public List<FavoriteFolder> FavoriteFolders {get;set;}=new(){new(){Id="default",Name="默认收藏夹"}};
    public int Version { get; set; } = 1;
    public List<LibrarySource> Sources { get; set; } = new();
    public List<LibraryItem> Items { get; set; } = new();
    public string? SelectedId { get; set; }
    public DateTimeOffset? ScannedAt { get; set; }
}

// Sources are read-only. All generated data is kept beneath the executable's
// root directory. Item identity is a normalized source path, not its display name.
public sealed partial class WallpaperLibrary
{
    public static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy=JsonNamingPolicy.CamelCase, WriteIndented=true };
    private readonly string _root;
    private readonly string _catalogPath;
    private readonly string? _packageRoot;
    private readonly string? _bundledWallpapers;
    private readonly Mutex _mutex;
    private readonly ResourceMetadataStore _metadata;
    public PreviewImages PreviewImages{get;}
    public WallpaperLibrary(string root,Func<string>? thumbnailFormat=null,string? vips=null,string? packageRoot=null,string? bundledWallpapers=null)
    {
        _root=Canonical(root);PreviewImages=new(_root,thumbnailFormat??(()=>"png"),vips);
        _catalogPath=Path.Combine(_root,"library.json");
        _packageRoot=packageRoot is null ? null : Canonical(packageRoot);
        _bundledWallpapers=bundledWallpapers;
        _metadata=new ResourceMetadataStore(_root);
        _mutex=new Mutex(false,"Local\\ALWLibrary-"+Hash(_root));
        Directory.CreateDirectory(Path.Combine(_root,"data"));
        Edit(s=> {
            var changed=false;
            if(!s.FavoriteFolders.Any(f=>f.Id=="default")){s.FavoriteFolders.Insert(0,new(){Id="default",Name="默认收藏夹"});changed=true;}
            foreach(var i in s.Items)if(i.Notes.GetValueOrDefault("favorite")=="true"&&i.FavoriteFolderIds.Count==0){i.FavoriteFolderIds.Add("default");changed=true;}
            foreach(var item in s.Items.Where(i=>i.IndexPath.StartsWith("wallpapers/",StringComparison.OrdinalIgnoreCase))) {
                var old=Path.Combine(_root,item.IndexPath,"thumbnail.png");
                item.IndexPath="catalog/"+item.IndexPath[11..];
                var target=Path.Combine(_root,item.IndexPath,"thumbnail.png");
                Directory.CreateDirectory(Path.GetDirectoryName(target)!);
                if(File.Exists(old)&&!File.Exists(target))File.Copy(old,target);
                SaveItem(item);
                changed=true;
            }
            var legacy=Path.Combine(_root,"wallpapers");
            var backup=Path.Combine(_root,"legacy-wallpaper-index");
            if(Directory.Exists(legacy)&&!Directory.Exists(backup)){Directory.Move(legacy,backup);changed=true;}
            return changed;
        });
    }
    private static string Hash(string path) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(path.ToUpperInvariant())))[..16].ToLowerInvariant();
    private static string Canonical(string path) => Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
    private T Edit<T>(Func<LibraryCatalog,T> action)
    {
        try { _mutex.WaitOne(); } catch(AbandonedMutexException) { }
        try
        {
            var state=CopyCatalog(ReadCatalog());
            AttachFavorites(state);
            var result=action(state);
            if(result is bool changed&&!changed)return result;
            SaveFavorites(state);
            SaveCatalog(state);
            _cachedCatalog=state;_catalogSignature=Signature(_catalogPath);
            if(result is LibraryItem selected)return (T)(object)selected.Copy();
            if(result is LibraryCatalog catalog)return (T)(object)CopyCatalog(catalog);
            if(result is List<LibraryItem> items)return (T)(object)items.Select(i=>i.Copy()).ToList();
            return result;
        }
        finally { _mutex.ReleaseMutex(); }
    }
    private void AttachFavorites(LibraryCatalog state){
        var path=Path.Combine(_root,"favorites.json");if(!File.Exists(path))return;
        var store=JsonSerializer.Deserialize<FavoriteStore>(File.ReadAllText(path),Json);if(store is null)return;
        state.FavoriteFolders=store.Folders;if(!state.FavoriteFolders.Any(f=>f.Id=="default"))state.FavoriteFolders.Insert(0,new(){Id="default",Name="默认收藏夹"});
        foreach(var item in state.Items){item.FavoriteFolderIds=store.Memberships.GetValueOrDefault(item.Id)?.Where(id=>state.FavoriteFolders.Any(f=>f.Id==id)).ToList()??new();item.Notes["favorite"]=item.FavoriteFolderIds.Count>0?"true":"false";}
    }
    private void SaveFavorites(LibraryCatalog state){
        var path=Path.Combine(_root,"favorites.json");var value=new FavoriteStore{Folders=state.FavoriteFolders,Memberships=state.Items.Where(i=>i.FavoriteFolderIds.Count>0).ToDictionary(i=>i.Id,i=>i.FavoriteFolderIds)};
        var text=JsonSerializer.Serialize(value,Json);if(!File.Exists(path)||File.ReadAllText(path)!=text)Save(path,value);
    }
    private static void Save(string path,object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        using(var file=File.Create(temp))JsonSerializer.Serialize(file,value,Json);
        File.Move(temp,path,true);
    }
    private void SaveItem(LibraryItem item)
    {
        var folder=Path.GetFullPath(item.IndexPath,_root);
        if (!ManagedResourceMerge.IsInside(Path.Combine(_root,"catalog"),folder) ||
            !ManagedResourceMerge.HasPlainAncestors(folder)) throw new InvalidDataException("壁纸索引路径无效");
        var stored=item.Copy();
        TranslateItemPaths(stored, StorePath);
        Save(Path.Combine(folder,"object.json"),stored);
    }
    public LibraryCatalog Snapshot()
    {
        try{_mutex.WaitOne();}catch(AbandonedMutexException){}
        try{
            var state=CopyCatalog(ReadCatalog());
            AttachFavorites(state);AttachPalettes(state.Items);
            foreach(var item in state.Items){item.HasThumbnail=HasThumbnailFile(item);var network=PreviewImages.FindNetwork(item);item.HasNetworkThumbnail=network is not null;item.NetworkThumbnailRelativePath=network is null?"":Path.GetRelativePath(_root,network).Replace('\\','/');item.NetworkThumbnailVersion=network is null?0:File.GetLastWriteTimeUtc(network).Ticks;}
            state.Sources.RemoveAll(source=>IsInternalSource(source.Path));
            _metadata.Attach(state.Items);
            return state;
        }
        finally{_mutex.ReleaseMutex();}
    }
    public void RelocateData(string oldRoot,string newRoot)=>Edit(state=>{
        var node=JsonSerializer.SerializeToNode(state,Json)!;AppRuntime.RewritePaths(node,oldRoot,newRoot);var changed=node.Deserialize<LibraryCatalog>(Json)!;
        state.Items=changed.Items;state.Sources=changed.Sources;foreach(var item in state.Items)SaveItem(item);return true;
    });
    internal void ConsolidateDownloads((string Old, string New, bool Duplicate)[] moves, string cn, string international)
    {
        Edit(state =>
        {
            foreach (var (old, next, duplicate) in moves)
            {
                var source = state.Items.FirstOrDefault(item => CnWallpaperMerge.SamePath(item.ResourceDirectory, old));
                if (source is null) continue;
                var retained = state.Items.FirstOrDefault(item => CnWallpaperMerge.SamePath(item.ResourceDirectory, next));
                if (retained is null)
                {
                    if (duplicate)
                    {
                        retained = ReadResourceDirectory(next) ?? throw new IOException("无法读取 International 壁纸：" + next);
                        ReadResourceSize(retained);
                        Validate(retained);
                        retained.Id = source.Id;
                        retained.IndexPath = source.IndexPath;
                        retained.LastAccess = source.LastAccess;
                        retained.LastViewedAt = source.LastViewedAt;
                        retained.ResourceRevision = source.ResourceRevision + 1;
                        retained.SupplementDirectory = source.SupplementDirectory;
                    }
                    else
                    {
                        var node = JsonSerializer.SerializeToNode(source, Json)!;
                        AppRuntime.RewritePaths(node, old, next);
                        retained = node.Deserialize<LibraryItem>(Json)!;
                    }
                    state.Items.Add(retained);
                }
                if (retained.Id != source.Id || duplicate)
                {
                    if (retained.FavoriteFolderIds.Count == 0) retained.FavoriteAt = source.FavoriteAt;
                    retained.FavoriteFolderIds = retained.FavoriteFolderIds.Union(source.FavoriteFolderIds).ToList();
                    foreach (var note in source.Notes) retained.Notes.TryAdd(note.Key, note.Value);
                    if (retained.FavoriteFolderIds.Count > 0) retained.Notes["favorite"] = "true";
                    retained.UsageSeconds += source.UsageSeconds;
                }
                if (state.SelectedId == source.Id) state.SelectedId = retained.Id;
                state.Items.Remove(source);
                SaveItem(retained);
            }
            // Replace explicit sources for packages and their CN parent folders.
            var remaining = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var source in state.Sources)
            {
                var move = moves.FirstOrDefault(move => CnWallpaperMerge.SamePath(source.Path, move.Old) ||
                    ManagedResourceMerge.IsInside(move.Old, source.Path));
                if (move.Old is not null) source.Path = move.New;
                else if (CnWallpaperMerge.SamePath(source.Path, cn)) source.Path = international;
                else if (ManagedResourceMerge.IsInside(cn, source.Path) &&
                         moves.Any(entry => CnWallpaperMerge.SamePath(Path.GetDirectoryName(entry.Old)!, source.Path)))
                    source.Path = Path.Combine(international, Path.GetFileName(source.Path));
            }
            state.Sources.RemoveAll(source => !remaining.Add(source.Path));
            return true;
        });
    }
    public void AddSource(string path) => Edit(s=> { AddSource(s,path);return true; });
    private void AddSource(LibraryCatalog catalog,string path)
    {
        path=Canonical(path);
        if (IsInternalSource(path)) throw new InvalidOperationException("程序管理的目录会自动扫描，无需添加外部引用。");
        // Index/cache/output directories must never become source libraries.
        if((path.Equals(Canonical(_root),StringComparison.OrdinalIgnoreCase)||path.StartsWith(Canonical(_root)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) && !path.StartsWith(Path.Combine(_root,"data")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase) && !path.Equals(Path.Combine(_root,"data"),StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("索引目录不能作为资源扫描目录。");
        if(!catalog.Sources.Any(r=>r.Path.Equals(path,StringComparison.OrdinalIgnoreCase)))catalog.Sources.Add(new(){Path=path});
    }
    public void RemoveSource(string path) => Edit(s=> {
        s.Sources.RemoveAll(r=>r.Path.Equals(Canonical(path),StringComparison.OrdinalIgnoreCase));return true;
    });
    public async Task ImportAsync(string path)
    {
        path=Canonical(path);
        if(File.Exists(path)) {
            path=Path.GetDirectoryName(path)!;
            for(var parent=new DirectoryInfo(path);parent is not null;parent=parent.Parent) {
                if(Directory.GetFiles(parent.FullName,"*model3.json").Length>0||File.Exists(Path.Combine(parent.FullName,"data.json"))){path=parent.FullName;break;}
            }
        }
        if(!Directory.Exists(path))throw new DirectoryNotFoundException("找不到导入目录");
        var scanner=new WallpaperLibrary(Path.Combine(_root,"cache","import-scan-"+Guid.NewGuid().ToString("N")));
        scanner.AddSource(path);var scan=await scanner.ScanAsync();
        var items=scan.Items.Where(i=>i.Valid&&i.Kind!="video").ToList();
        if(items.Count==0)throw new InvalidDataException("没有找到完整的 Live2D 或 Spine 资源包");
        foreach(var item in items) {
            var destination=Path.Combine(_root,"data","imports",item.Name+"_"+Guid.NewGuid().ToString("N")[..8]);
            await Task.Run(()=> { CopyTree(item.ResourceDirectory,destination);if(item.CvDirectory is not null)CopyTree(item.CvDirectory,destination+"_cv"); });
            RegisterSource(destination,item.Kind);
        }
        await ScanAsync();
    }
    private static void CopyTree(string source,string destination)
    {
        Directory.CreateDirectory(destination);
        foreach(var file in Directory.GetFiles(source))File.Copy(file,Path.Combine(destination,Path.GetFileName(file)),false);
        foreach(var folder in Directory.GetDirectories(source))if(!File.GetAttributes(folder).HasFlag(FileAttributes.ReparsePoint))CopyTree(folder,Path.Combine(destination,Path.GetFileName(folder)));
    }
    private static JsonElement Read(string file) { using var doc=JsonDocument.Parse(File.ReadAllText(file));return doc.RootElement.Clone(); }
    private static string? Text(JsonElement e,string key) => e.TryGetProperty(key,out var v)&&v.ValueKind==JsonValueKind.String ? v.GetString() : null;
    private static string SafeFile(string directory,string relative)
    {
        var path=Path.GetFullPath(Path.Combine(directory,relative));
        if(!path.StartsWith(Canonical(directory)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("资源引用超出资源目录："+relative);
        return path;
    }
    private static string? FindCv(string directory)
    {
        var sibling=directory.TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar)+"_cv";
        if(Directory.Exists(sibling))return sibling;
        var parent=Directory.GetParent(directory)?.FullName;
        var top=parent is null?null:Directory.GetParent(parent)?.FullName;
        foreach(var p in new[]{parent,top}.Where(p=>p is not null))
        foreach(var folder in new[]{"cv","CV","voices"})
        {
            var root=Path.Combine(p!,folder);
            var specific=Path.Combine(root,Path.GetFileName(directory));
            if(Directory.Exists(specific))return specific;
            if(Directory.Exists(root))return root;
        }
        return null;
    }
    private LibraryItem Build(string directory,string entry,string kind)
    {
        directory=Canonical(directory);entry=Canonical(entry);
        var name=Path.GetFileName(directory);
        var id="w"+Hash(entry);
        var safeName=new string(name.Select(c=>Path.GetInvalidFileNameChars().Contains(c)?'_':c).ToArray());
        return new(){Id=id,Name=name,Kind=kind,ResourceDirectory=directory,EntryFile=entry,CvDirectory=FindCv(directory),IndexPath=$"catalog/{(kind=="live2d"?"live2d":"liveWallpapers")}/{safeName}_{id}"};
    }
    private static void Validate(LibraryItem item)
    {
        if(item.ClearedDownloadKey is not null){item.Valid=false;item.InvalidReason="壁纸文件缺失，请重新下载";return;}
        try
        {
            if(!Path.IsPathFullyQualified(item.ResourceDirectory) || !Path.IsPathFullyQualified(item.EntryFile))
                throw new InvalidDataException("壁纸资源路径无效");
            if(!Directory.Exists(item.ResourceDirectory))throw new FileNotFoundException("资源目录不存在");
            if(!File.Exists(item.EntryFile))throw new FileNotFoundException("数据入口不存在");
            if(item.Kind=="live2d")
            {
                var refs=Read(item.EntryFile).GetProperty("FileReferences");
                if(refs.TryGetProperty("Motions",out var groups)){
                    var names=groups.EnumerateObject().Select(group=>group.Name).ToArray();
                    item.PoseCount=names.Count(name=>System.Text.RegularExpressions.Regex.IsMatch(name,@"^idle\d*$"));
                    item.DragActionCount=names.Count(name=>System.Text.RegularExpressions.Regex.IsMatch(name,@"^touch_drag\d+$"));
                }
                var paths=new List<string>{refs.GetProperty("Moc").GetString()!};
                paths.AddRange(refs.GetProperty("Textures").EnumerateArray().Select(t=>t.GetString()!));
                if(Text(refs,"Physics") is {} physics)paths.Add(physics);
                if(refs.TryGetProperty("Motions",out var motions))foreach(var group in motions.EnumerateObject())foreach(var m in group.Value.EnumerateArray())paths.Add(m.GetProperty("File").GetString()!);
                foreach(var file in paths)if(!File.Exists(SafeFile(Path.GetDirectoryName(item.EntryFile)!,file)))throw new FileNotFoundException("缺少资源文件："+file);
            }
            else if(item.Kind=="picture")
            {
                var data=Read(item.EntryFile);var file=Text(data,"painting")??Text(data,"base")??throw new InvalidDataException("图片入口缺失");
                if(!File.Exists(SafeFile(item.ResourceDirectory,file)))throw new FileNotFoundException("图片数据缺失");
                if(Text(data,"painting")is not null){var painting=Read(SafeFile(item.ResourceDirectory,file));foreach(var field in new[]{"layers","faces"})foreach(var layer in painting.GetProperty(field).EnumerateArray())if(Text(layer,"file")is {} image&&!File.Exists(SafeFile(item.ResourceDirectory,image)))throw new FileNotFoundException("缺少图片："+image);}
            }
            else if(item.Kind=="spine")
            {
                // Re-read the entry on selection: repairs may add authored layers
                // after the catalogue snapshot was written.
                var entry=Read(item.EntryFile);var variants=entry.GetProperty("variants").Deserialize<List<SpineVariant>>(Json)??[];
                var declared=entry.GetProperty("variants").EnumerateArray().ToArray();
                if(variants.Count==1&&!declared[0].TryGetProperty("images",out _)&&OnlineService.ReadObject(Path.Combine(item.ResourceDirectory,"source-model.json"))is{} sourceModel&&(string?)sourceModel["asset"]==item.Name&&sourceModel["images"]is JsonArray sourceImages)variants[0].Images=sourceImages.Deserialize<List<SpineSceneImage>>(Json)??[];
                if(JsonSerializer.Serialize(item.Variants,Json)!=JsonSerializer.Serialize(variants,Json)){
                    item.ResourceRevision++;item.HasThumbnail=false;item.ThumbnailRelativePath="";item.DurationSeconds=0;
                    item.ResourceBytes=Directory.EnumerateFiles(item.ResourceDirectory,"*",SearchOption.AllDirectories).Sum(p=>new FileInfo(p).Length);
                }
                item.Variants=variants;item.DefaultVariant=Text(entry,"default_variant");
                if(item.Variants.Count==0)throw new InvalidDataException("未找到动态壁纸变体");
                foreach(var v in item.Variants)
                {
                    foreach(var image in v.Images){image.Validate();if(!File.Exists(SafeFile(item.ResourceDirectory,image.File)))throw new FileNotFoundException("缺少外部场景图片："+image.File);}
                    foreach(var file in new[]{v.Skel,v.Atlas}.Concat(v.Layers.SelectMany(l=>new[]{l.Skel,l.Atlas})).Distinct())if(!File.Exists(SafeFile(item.ResourceDirectory,file)))throw new FileNotFoundException("缺少资源文件："+file);
                    // Atlas page images are declared by unindented image-name lines.
                    foreach(var atlasFile in new[]{v.Atlas}.Concat(v.Layers.Select(l=>l.Atlas)).Distinct()){
                    var atlas=SafeFile(item.ResourceDirectory,atlasFile);
                    foreach(var line in File.ReadLines(atlas))
                    {
                        var t=line.Trim();
                        if(t.Length==0||char.IsWhiteSpace(line[0])||!new[]{".png",".jpg",".jpeg",".webp"}.Contains(Path.GetExtension(t).ToLowerInvariant()))continue;
                        if(!File.Exists(SafeFile(item.ResourceDirectory,Path.GetRelativePath(item.ResourceDirectory,Path.Combine(Path.GetDirectoryName(atlas)!,t)))))throw new FileNotFoundException("缺少图集贴图："+t);
                    }
                    }
                }
            }
            item.Valid=true;item.InvalidReason=null;
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or KeyNotFoundException)
        { item.Valid=false;item.InvalidReason=e.Message; }
    }
    internal static bool IsResourceComplete(string kind,string directory,string entry)
    {
        try{
            var item=new LibraryItem{Kind=kind,ResourceDirectory=directory,EntryFile=entry};
            if(kind=="spine"){
                if(Path.GetExtension(entry).Equals(".skel",StringComparison.OrdinalIgnoreCase))item.Variants.Add(new(){Skel=Path.GetFileName(entry),Atlas=Path.GetFileNameWithoutExtension(entry)+".atlas"});
                else foreach(var v in Read(entry).GetProperty("variants").EnumerateArray())item.Variants.Add(new(){Skel=v.GetProperty("skel").GetString()!,Atlas=v.GetProperty("atlas").GetString()!});
            }
            Validate(item);return item.Valid;
        }catch(Exception e)when(e is IOException or JsonException or InvalidOperationException or KeyNotFoundException){return false;}
    }
    private LibraryItem? ReadResourceDirectory(string dir,Func<bool>? insideIndexedSpine=null)
    {
        var files=Directory.GetFiles(dir);
        var model=files.FirstOrDefault(f=>Path.GetFileName(f).Equals("model3.json",StringComparison.OrdinalIgnoreCase))??files.FirstOrDefault(f=>f.EndsWith(".model3.json",StringComparison.OrdinalIgnoreCase));
        LibraryItem? item=null;
        if(model is not null)item=Build(dir,model,"live2d");
        else if(files.FirstOrDefault(f=>Path.GetFileName(f).Equals("data.json",StringComparison.OrdinalIgnoreCase)) is {} dataFile)
        {
            var data=Read(dataFile);
            if(Text(data,"kind")=="picture"||Text(data,"base")is not null)item=Build(dir,dataFile,"picture");
            if(data.TryGetProperty("variants",out var variants)&&variants.ValueKind==JsonValueKind.Array)
            {
                item=Build(dir,dataFile,"spine");item.Name=Text(data,"name")??item.Name;item.DefaultVariant=Text(data,"default_variant");
                foreach(var v in variants.EnumerateArray())if(Text(v,"skel") is {} skel&&Text(v,"atlas") is {} atlas)item.Variants.Add(new(){Id=Text(v,"id")??Path.GetFileNameWithoutExtension(skel),Skel=skel,Atlas=atlas,Layers=v.TryGetProperty("layers",out var layers)?layers.Deserialize<List<SpineLayer>>(Json)??[]:[]});
            }
        }
        if(item is null && files.FirstOrDefault(f=>f.EndsWith(".skel",StringComparison.OrdinalIgnoreCase)) is {} skeleton)
        {
            // Do not index variant subfolders as separate wallpapers.
            if(insideIndexedSpine?.Invoke()==true)return null;
            var atlas=Path.ChangeExtension(skeleton,".atlas");
            if(File.Exists(atlas)) { item=Build(dir,skeleton,"spine");item.Variants.Add(new(){Id=item.Name,Skel=Path.GetFileName(skeleton),Atlas=Path.GetFileName(atlas)}); }
        }
        return item;
    }

    private static void ReadResourceSize(LibraryItem item)
    {
        try
        {
            item.ResourceBytes=Directory.EnumerateFiles(item.ResourceDirectory,"*",new EnumerationOptions
            {
                RecurseSubdirectories=true, IgnoreInaccessible=true, AttributesToSkip=FileAttributes.ReparsePoint
            }).Sum(file=>new FileInfo(file).Length);
            item.ResourceModifiedAt=File.GetLastWriteTimeUtc(item.EntryFile);
        }
        catch(IOException) { }
    }

    private LibraryItem? MergeScannedResource(LibraryCatalog catalog, LibraryItem item, bool prepared=false)
    {
        if(catalog.Items.Any(i=>i.ResourceOrigins.Any(entry=>entry.Equals(item.EntryFile,StringComparison.OrdinalIgnoreCase))
            &&!i.EntryFile.Equals(item.EntryFile,StringComparison.OrdinalIgnoreCase)))return null;
        var retained=catalog.Items.FirstOrDefault(i=>i.EntryFile.Equals(item.EntryFile,StringComparison.OrdinalIgnoreCase));
        if(retained is not null)
        {
            item.Id=retained.Id;item.IndexPath=retained.IndexPath;item.ResourceOrigins=retained.ResourceOrigins;
            item.ResourceRevision=retained.ResourceRevision;item.ResourcePreferenceHistory=retained.ResourcePreferenceHistory;
        }
        var old=catalog.Items.FirstOrDefault(i=>i.Id==item.Id);
        if(old is not null)
        {
            item.SrVersionId=old.SrVersionId;item.Palette=old.Palette?.DeepClone().AsObject();item.SupplementDirectory=old.SupplementDirectory;
            item.LastAccess=old.LastAccess;item.LastViewedAt=old.LastViewedAt??old.LastAccess;item.Notes=old.Notes;
            item.FavoriteFolderIds=old.FavoriteFolderIds;item.LayerGroups=old.LayerGroups;item.AnimationIds=old.AnimationIds;
            item.FavoriteAt=old.FavoriteAt;item.VoiceCleared=old.VoiceCleared;
            item.SubtitlesCleared=old.SubtitlesCleared;item.ActualThumbnailCleared=old.ActualThumbnailCleared;
            item.Preferences=old.Preferences;item.HasThumbnail=old.HasThumbnail;item.ThumbnailVersion=old.ThumbnailVersion;
            item.UsageSeconds=old.UsageSeconds;catalog.Items.Remove(old);
        }
        if(!prepared){ReadResourceSize(item);Validate(item);}
        catalog.Items.Add(item);
        item.HasThumbnail=HasThumbnailFile(item);AttachPalette(item);SaveItem(item);
        return item;
    }

    internal LibraryItem RegisterSource(string directory,string kind)
    {
        directory=Canonical(directory);
        var item=ReadResourceDirectory(directory);
        if(item is null||item.Kind!=kind)throw new IOException("文件已下载，但资源尚未被播放器识别");
        ReadResourceSize(item);
        Validate(item);
        if(!item.Valid)throw new IOException(item.InvalidReason);
        return Edit(catalog=>
        {
            var indexed=MergeScannedResource(catalog,item,prepared:true)??throw new IOException("旧资源位置已由其他版本替代");
            catalog.Items.Sort((first,second)=>StringComparer.OrdinalIgnoreCase.Compare(first.Name,second.Name));
            return indexed;
        });
    }

    public Task<LibraryCatalog> ScanAsync(bool repair=false) => Task.Run(()=>Edit(s=> {
        if (repair) s.Sources.RemoveAll(source=>IsInternalSource(source.Path));
        var found=new Dictionary<string,LibraryItem>();
        var visited=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var cleared=s.Items.Where(item=>item.ClearedDownloadKey is not null).Select(item=>item.ResourceDirectory).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var managed=ManagedScanRoots().ToHashSet(StringComparer.OrdinalIgnoreCase);
        var scanSources=s.Sources.Where(source=>!IsInternalSource(source.Path))
            .Concat(managed.Select(path=>new LibrarySource{Path=path}));
        foreach(var root in scanSources.OrderBy(r=>r.Path.Length))
        {
            root.Available=Directory.Exists(root.Path);root.Error=root.Available?null:"扫描目录不存在或无法访问";
            var stack=new Stack<string>();
            if(root.Available)
            {
                var scanRoot=root.Path;
                // Even a root pointing directly at variants/foo resolves its
                // enclosing data.json package instead of registering foo twice.
                for(var parent=Directory.GetParent(scanRoot);parent is not null;parent=parent.Parent)
                {
                    var manifest=Path.Combine(parent.FullName,"data.json");
                    if(File.Exists(manifest)) { try {if(Read(manifest).TryGetProperty("variants",out _))scanRoot=parent.FullName;}catch(JsonException){} break; }
                }
                stack.Push(scanRoot);
            }
            while(stack.TryPop(out var dir))
            {
                if((!managed.Contains(root.Path) && IsInternalSource(dir)) || !visited.Add(dir)||((dir.Equals(_root,StringComparison.OrdinalIgnoreCase)||dir.StartsWith(_root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))&&!ManagedResourceMerge.IsInside(Path.Combine(_root,"data"),dir) && !dir.Equals(Path.Combine(_root,"data"),StringComparison.OrdinalIgnoreCase)))continue;
                try
                {
                    if(cleared.Contains(dir))continue;
                    var item=ReadResourceDirectory(dir,()=>
                    {
                        var ancestor=Directory.GetParent(dir);
                        while(ancestor is not null&&!File.Exists(Path.Combine(ancestor.FullName,"data.json")))ancestor=ancestor.Parent;
                        return ancestor is not null&&found.Values.Any(i=>i.ResourceDirectory.Equals(ancestor.FullName,StringComparison.OrdinalIgnoreCase));
                    });
                    if(item is not null){found[item.Id]=item;continue;} // package descendants are not separate wallpapers
                    foreach(var sub in Directory.GetDirectories(dir))if(!Path.GetFileName(sub).EndsWith("_cv",StringComparison.OrdinalIgnoreCase)&&!File.GetAttributes(sub).HasFlag(FileAttributes.ReparsePoint))stack.Push(sub);
                }
                catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or KeyNotFoundException)
                { root.Error=$"{dir}: {e.Message}"; }
            }
        }
        s.Items.RemoveAll(i=>i.Kind=="video");
        foreach(var item in found.Values)
        {
            MergeScannedResource(s,item);
        }
        foreach(var item in s.Items.Where(i=>!found.ContainsKey(i.Id))){Validate(item);SaveItem(item);}
        s.Items=s.Items.OrderBy(i=>i.Name,StringComparer.OrdinalIgnoreCase).ToList();s.ScannedAt=DateTimeOffset.UtcNow;return s;
    }));
    public void RebindDownloaded(string id,string directory,string kind)=>Edit(s=>{
        var target=s.Items.First(i=>i.Id==id);directory=Canonical(directory);
        if(!directory.StartsWith(Path.Combine(_root,"data")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("修复资源必须位于托管目录");
        var entry=kind=="live2d"?Path.Combine(directory,"model3.json"):Path.Combine(directory,"data.json");
        var replacement=Build(directory,entry,kind);if(kind=="spine"){var data=Read(entry);foreach(var v in data.GetProperty("variants").EnumerateArray())replacement.Variants.Add(new(){Id=Text(v,"id")??"original",Skel=Text(v,"skel")!,Atlas=Text(v,"atlas")!,Layers=v.TryGetProperty("layers",out var layers)?layers.Deserialize<List<SpineLayer>>(Json)??[]:[]});replacement.DefaultVariant=Text(data,"default_variant");}Validate(replacement);if(!replacement.Valid)throw new InvalidDataException(replacement.InvalidReason);
        if(!target.EntryFile.Equals(entry,StringComparison.OrdinalIgnoreCase)&&!target.ResourceOrigins.Contains(target.EntryFile,StringComparer.OrdinalIgnoreCase))target.ResourceOrigins.Add(target.EntryFile);
        if(kind=="picture"&&target.Preferences is {} prefs&&OnlineService.ReadObject(target.EntryFile)is {} oldPainting&&oldPainting["base"]is not null){
            target.ResourcePreferenceHistory.Add(JsonSerializer.SerializeToElement(new{entryFile=target.EntryFile,preferences=prefs}));
            var edit=JsonNode.Parse(prefs.GetRawText())!.AsObject();
            var newPainting=OnlineService.ReadObject(Path.Combine(directory,"painting.json"));
            if(newPainting is not null){
                if(edit["pictureFace"]is JsonValue selected&&selected.TryGetValue<string>(out var value)&&int.TryParse(Path.GetFileNameWithoutExtension(value),out var face))edit["pictureFace"]=face.ToString();
                if(edit["pictureLayers"]is JsonObject oldLayers){
                    var original=newPainting["variants"]!.AsArray().FirstOrDefault(v=>(string?)v?["id"]=="original")??newPainting["variants"]![0];
                    var active=original!["layers"]!.AsArray().Select(v=>v!.ToString()).ToHashSet();
                    var layers=newPainting["layers"]!.AsArray().Where(l=>active.Contains(l!["id"]!.ToString())).ToArray();
                    var mapped=new JsonObject();
                    foreach(var pair in oldLayers){
                        string? name=null,id=null;
                        if(pair.Key=="base")id=layers.FirstOrDefault(l=>(string?)l?["kind"]=="background")?["id"]?.ToString();
                        else if(pair.Key.StartsWith("layer-")&&int.TryParse(pair.Key[6..],out var n)&&oldPainting["layers"]is JsonArray source&&n>=0&&n<source.Count)name=(string?)source[n]?["node"];
                        else if(pair.Key is "expression" or "sub-expression")id=pair.Key;
                        id??=name is null?null:layers.FirstOrDefault(l=>(string?)l?["name"]==name)?["id"]?.ToString();
                        if(id is not null)mapped[id]=pair.Value?.DeepClone();
                    }edit["pictureLayers"]=mapped;
                }
                target.Preferences=JsonSerializer.SerializeToElement(edit);
            }
        }
        // Preserve object identity, notes, preferences, usage and associated CV.
        var restoring=target.ClearedDownloadKey is not null;
        target.ResourceDirectory=directory;target.EntryFile=entry;target.ResourceRevision++;target.Valid=true;target.InvalidReason=null;target.ClearedDownloadKey=null;
        target.ResourceBytes=Directory.EnumerateFiles(directory,"*",new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=true,AttributesToSkip=FileAttributes.ReparsePoint}).Sum(p=>new FileInfo(p).Length);target.ResourceModifiedAt=File.GetLastWriteTimeUtc(entry);
        if(kind=="spine"){
            var data=Read(entry);target.Variants=replacement.Variants;target.DefaultVariant=Text(data,"default_variant");
        }
        if(!restoring){
            var thumbnail=Path.Combine(_root,target.IndexPath,"thumbnail.png");if(File.Exists(thumbnail))File.Move(thumbnail,Path.Combine(_root,target.IndexPath,"thumbnail-before-repair-"+Guid.NewGuid().ToString("N")+".png"));
            foreach(var cached in new[]{PreviewImages.ActualPath(target.Id,"png"),PreviewImages.ActualPath(target.Id,"webp"),Path.Combine(_root,target.IndexPath,"thumbnail.webp")})if(File.Exists(cached))File.Move(cached,cached+".before-repair-"+Guid.NewGuid().ToString("N"));target.ThumbnailRelativePath="";target.PictureVariantCount=0;target.DurationSeconds=0;
            target.HasThumbnail=false;target.ThumbnailVersion=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        }
        SaveItem(target);return true;
    });
    public LibraryItem Select(string id) => Edit(s=> {
        var item=s.Items.FirstOrDefault(i=>i.Id==id)??throw new KeyNotFoundException("壁纸索引不存在");
        Validate(item);
        if(!item.Valid){SaveItem(item);SaveCatalog(s);throw new IOException(item.InvalidReason);}
        item.LastAccess=item.LastViewedAt=DateTimeOffset.UtcNow;s.SelectedId=id;SaveItem(item);return item;
    });
    public void Duration(string id,double seconds)=>Edit(s=>{var item=s.Items.FirstOrDefault(i=>i.Id==id);if(item is not null){item.DurationSeconds=seconds;SaveItem(item);}return true;});
    public void PictureCount(string id,int count)=>Edit(s=>{var item=s.Items.FirstOrDefault(i=>i.Id==id);if(item is not null){item.PictureVariantCount=count;SaveItem(item);}return true;});
    public void PictureCounts(Dictionary<string,int> values)=>Edit(s=>{foreach(var item in s.Items.Where(i=>values.ContainsKey(i.Id))){item.PictureVariantCount=values[item.Id];SaveItem(item);}return true;});
    public void AddUsage(string id,double seconds) => Edit(s=>{var item=s.Items.FirstOrDefault(i=>i.Id==id);if(item is not null){item.UsageSeconds+=Math.Max(0,seconds);SaveItem(item);}return true;});
    public void Viewed(string id)=>Edit(s=>{var item=s.Items.First(i=>i.Id==id);item.LastViewedAt=DateTimeOffset.UtcNow;SaveItem(item);return true;});
    public void SaveLayerGroups(string id,List<LayerGroup> groups)=>Edit(s=>{
        if(groups.Count>200)throw new InvalidDataException("分组最多 200 个");
        foreach(var group in groups){
            if(string.IsNullOrWhiteSpace(group.Id)||group.Id.Length>80||string.IsNullOrWhiteSpace(group.Name)||group.Name.Length>120||group.Members.Count>10000)throw new InvalidDataException("分组信息无效");
            if(group.Members.Any(member=>!new[]{"parts","drawables","spineSlots","spineSkeletons"}.Contains(member.Kind)||string.IsNullOrWhiteSpace(member.Id)||member.Id.Length>700))throw new InvalidDataException("组成员无效");
            group.Members=group.Members.DistinctBy(member=>(member.Kind,member.Id)).ToList();
        }
        if(groups.DistinctBy(group=>group.Id).Count()!=groups.Count)throw new InvalidDataException("分组 ID 重复");
        var item=s.Items.First(i=>i.Id==id);item.LayerGroups=groups;SaveItem(item);return true;
    });
    private LibraryItem UpdateNote(string id,string key,string value)=>Edit(catalog=>
    {
        var item=catalog.Items.First(i=>i.Id==id);
        item.Notes[key]=value;
        if(key=="favorite")
        {
            if(value=="true"&&item.FavoriteFolderIds.Count==0){item.FavoriteFolderIds.Add("default");item.FavoriteAt=DateTimeOffset.UtcNow;}
            if(value!="true"){item.FavoriteFolderIds.Clear();item.FavoriteAt=null;}
        }
        SaveItem(item);
        return item;
    });
    public void Note(string id,string key,string value)=>UpdateNote(id,key,value);
    internal LibraryItem SetFavorite(string id,bool favorite)=>UpdateNote(id,"favorite",favorite?"true":"false");
    public void FavoriteAssign(string id,IEnumerable<string> folders)=>Edit(s=>{
        var item=s.Items.First(i=>i.Id==id);
        var next=folders.Distinct().Where(f=>s.FavoriteFolders.Any(g=>g.Id==f)).ToList();
        if(next.Count==0)item.FavoriteAt=null;
        else if(item.FavoriteFolderIds.Count==0)item.FavoriteAt=DateTimeOffset.UtcNow;
        item.FavoriteFolderIds=next;item.Notes["favorite"]=next.Count>0?"true":"false";SaveItem(item);return true;
    });
    public void FavoriteFolderEdit(string action,string? id,string? name)=>Edit(s=>{
        name=name?.Trim();if(action is "create" or "rename"&&(string.IsNullOrWhiteSpace(name)||name.Length>60))throw new InvalidDataException("收藏夹名称须为1–60个字符");
        if(action=="create"){if(s.FavoriteFolders.Any(f=>f.Name==name))throw new InvalidDataException("收藏夹名称已存在");s.FavoriteFolders.Add(new(){Id=Guid.NewGuid().ToString("N"),Name=name!});}
        else if(action=="rename"){var folder=s.FavoriteFolders.First(f=>f.Id==id);if(s.FavoriteFolders.Any(f=>f.Id!=id&&f.Name==name))throw new InvalidDataException("收藏夹名称已存在");folder.Name=name!;}
        else if(action=="delete"){if(id=="default")throw new InvalidOperationException("默认收藏夹不能删除");s.FavoriteFolders.RemoveAll(f=>f.Id==id);foreach(var item in s.Items.Where(i=>i.FavoriteFolderIds.Contains(id!))){item.FavoriteFolderIds.Remove(id!);if(item.FavoriteFolderIds.Count==0)item.FavoriteFolderIds.Add("default");SaveItem(item);}}
        return true;
    });
    public void Supplement(string id,string directory)=>Edit(s=>{var item=s.Items.First(i=>i.Id==id);item.SupplementDirectory=Canonical(directory);SaveItem(item);return true;});
    public static string AudioManifestPath(LibraryItem item,string? root=null)
    {
        var original = Path.Combine(item.ResourceDirectory,"audio.json");
        var paths = new[]{
            item.SupplementDirectory is not null?Path.Combine(item.SupplementDirectory,"audio.json"):null,
            item.CvDirectory is not null?Path.Combine(item.CvDirectory,"audio","audio.json"):null,
            original,
            item.CvDirectory is not null?Path.Combine(item.CvDirectory,"audio.json"):null
        }.OfType<string>().Where(File.Exists).ToArray();
        if (item.VoiceCleared)
        {
            var native = paths.FirstOrDefault(path => AudioMaintenance.Lines(OnlineService.ReadObject(path)).Any());
            if (native is not null) return native;
        }
        var nativePath=paths.FirstOrDefault();
        if (root is not null && !item.VoiceCleared && !item.SubtitlesCleared &&
            System.Text.RegularExpressions.Regex.IsMatch(item.Id,@"^w[a-f0-9]+$"))
        {
            foreach (var linked in new[]{SharedDownloadAudio.CharacterManifest(root,item),SharedDownloadAudio.CharacterManifest(root,item,SharedDownloadAudio.PreviousFolder),OnlineService.InstalledVoiceManifest(root,item.Id)})
                if (linked is not null && File.Exists(linked) && ManagedResourceMerge.HasPlainPath(linked) &&
                    (nativePath is null || File.GetLastWriteTimeUtc(linked)>=File.GetLastWriteTimeUtc(nativePath))) return linked;
        }
        return nativePath??original;
    }
    public void Preferences(string id,JsonElement preferences) => Edit(s=>{var item=s.Items.FirstOrDefault(i=>i.Id==id);if(item is null||item.Preferences is{} before&&JsonElement.DeepEquals(before,preferences))return false;item.Preferences=preferences.Clone();SaveItem(item);return true;});
    public void Inventory(string id,IEnumerable<string> actions) => Edit(s=>{var item=s.Items.First(i=>i.Id==id);var changed=false;var next=item.AnimationIds.Count==0?0:item.AnimationIds.Values.Max()+1;foreach(var name in actions)if(!item.AnimationIds.ContainsKey(name)){item.AnimationIds[name]=next++;changed=true;}if(changed)SaveItem(item);return changed;});
    public void Thumbnail(string id,string data)=>Thumbnails(new[]{(id,data)});
    public List<LibraryItem> Thumbnails(IEnumerable<(string Id,string Data)> images)=>Edit(s=>{
        var updated=new List<LibraryItem>();
        foreach(var (id,data) in images){
            var item=s.Items.FirstOrDefault(i=>i.Id==id);if(item is null)continue;
            if(!data.StartsWith("data:image/png;base64,")||data.Length>4_000_000)throw new InvalidDataException("Invalid thumbnail");
            var bytes=Convert.FromBase64String(data[22..]);if(bytes.Length<24||bytes[0]!=137||bytes[1]!=80)throw new InvalidDataException("Invalid PNG");
            var path=CachedThumbnailPath(item);Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            PreviewImages.Write(bytes,path);PreviewImages.RemoveOtherFormats(path,new[]{PreviewImages.ActualPath(item.Id,"png"),PreviewImages.ActualPath(item.Id,"webp"),Path.Combine(_root,item.IndexPath,"thumbnail.png"),Path.Combine(_root,item.IndexPath,"thumbnail.webp")});
            item.ThumbnailRelativePath=Path.GetRelativePath(_root,path).Replace('\\','/');item.HasThumbnail=true;item.ActualThumbnailCleared=false;item.ThumbnailVersion=Math.Max(item.ThumbnailVersion+1,DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());SaveItem(item);updated.Add(item);
        }return updated;
    });
    private string CachedThumbnailPath(LibraryItem item)=>PreviewImages.ActualPath(item.Id);
    public bool HasThumbnailFile(LibraryItem item,string? format=null){var path=PreviewImages.FindActual(item,format);if(path is null)return false;item.ThumbnailRelativePath=Path.GetRelativePath(_root,path).Replace('\\','/');item.ThumbnailVersion=Math.Max(item.ThumbnailVersion,File.GetLastWriteTimeUtc(path).Ticks);return true;}
}
