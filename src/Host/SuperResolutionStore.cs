using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows.Media.Imaging;

namespace AzurLaneWallpaper;

public sealed class SrImage {
 public string File{get;set;}="";public string Output{get;set;}="";public string Hash{get;set;}="";
 public int Width{get;set;}public int Height{get;set;}public long Bytes{get;set;}public long SourceBytes{get;set;}public long SourceWriteTicks{get;set;}
}
public sealed class SrVersion {
 public string Id{get;set;}=Guid.NewGuid().ToString("N");public string ItemId{get;set;}="";public string Name{get;set;}="";public string Kind{get;set;}="";
 public string SourceDirectory{get;set;}="";public string Engine{get;set;}="";public string Model{get;set;}="";public string ModelHash{get;set;}="";
 public int Scale{get;set;}=2;public int Tile{get;set;}=256;public string Alpha{get;set;}="bicubic";public DateTimeOffset CreatedAt{get;set;}=DateTimeOffset.Now;
 public List<SrImage> Images{get;set;}=[];public long Bytes=>Images.Sum(i=>i.Bytes);
}
public sealed class SuperResolutionStore {
 readonly string root;readonly object sync=new();List<SrVersion>? versions;
 public string DirectoryPath{get;}
 public SuperResolutionStore(string data){root=data;DirectoryPath=Path.Combine(data,"data","super-resolution");}
 public static string Safe(string directory,string relative){
  if(string.IsNullOrWhiteSpace(relative)||Path.IsPathRooted(relative)||relative.Contains(':'))throw new InvalidDataException("超分资源路径无效");
  var boundary=Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
  var full=Path.GetFullPath(Path.Combine(boundary,relative));if(!full.StartsWith(boundary,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("超分资源引用超出目录");
  // Never follow a junction/symlink into unrelated data during generation or deletion.
  for(var p=Path.GetDirectoryName(full);p is not null&&p.Length>=boundary.Length-1;p=Path.GetDirectoryName(p))if(Directory.Exists(p)&&(File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("超分目录不支持符号链接");
  if((File.Exists(full)||Directory.Exists(full))&&(File.GetAttributes(full)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("超分文件不支持符号链接");return full;
 }
 public static (int Width,int Height) Size(string file){using var stream=File.OpenRead(file);Span<byte> header=stackalloc byte[24];if(stream.Read(header)==24&&header[0]==137&&header[1]==80&&header[2]==78&&header[3]==71){var w=System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(header[16..20]);var h=System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(header[20..24]);if(w<=0||h<=0)throw new InvalidDataException("图片尺寸无效");return(w,h);}if(header[..4].SequenceEqual("RIFF"u8)&&header[8..12].SequenceEqual("WEBP"u8)){
   stream.Position=12;Span<byte> chunk=stackalloc byte[8];Span<byte> payload=stackalloc byte[10];
   while(stream.Position+8<=stream.Length){stream.ReadExactly(chunk);var bytes=System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(chunk[4..]);var start=stream.Position;if(bytes>stream.Length-start)throw new InvalidDataException("WebP文件不完整");
    if(chunk[..4].SequenceEqual("VP8X"u8)&&bytes>=10){stream.ReadExactly(payload);if((payload[0]&2)!=0)throw new InvalidDataException("超分仅支持静态WebP，动画请先提取帧");return(1+payload[4]+(payload[5]<<8)+(payload[6]<<16),1+payload[7]+(payload[8]<<8)+(payload[9]<<16));}
    if(chunk[..4].SequenceEqual("VP8L"u8)&&bytes>=5){stream.ReadExactly(payload[..5]);if(payload[0]!=47)throw new InvalidDataException("WebP头部无效");var bits=System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(payload[1..5]);return(1+(int)(bits&16383),1+(int)((bits>>14)&16383));}
    if(chunk[..4].SequenceEqual("VP8 "u8)&&bytes>=10){stream.ReadExactly(payload);return(System.Buffers.Binary.BinaryPrimitives.ReadUInt16LittleEndian(payload[6..8])&16383,System.Buffers.Binary.BinaryPrimitives.ReadUInt16LittleEndian(payload[8..10])&16383);}
    stream.Position=start+bytes+(bytes&1);
   }throw new InvalidDataException("WebP图片尺寸无效");
  }stream.Position=0;using var memory=new MemoryStream();stream.CopyTo(memory);memory.Position=0;var d=BitmapDecoder.Create(memory,BitmapCreateOptions.DelayCreation,BitmapCacheOption.OnLoad);return(d.Frames[0].PixelWidth,d.Frames[0].PixelHeight);}
 public static async Task<string> Hash(string file,CancellationToken ct){using var s=File.OpenRead(file);return Convert.ToHexString(await SHA256.HashDataAsync(s,ct)).ToLowerInvariant();}
 static bool Image(string file)=>new[]{".png",".jpg",".jpeg",".webp"}.Contains(Path.GetExtension(file).ToLowerInvariant());
 public static string[] Discover(LibraryItem item){
  var files=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  void Add(string relative){var full=Safe(item.ResourceDirectory,relative);if(!File.Exists(full))throw new FileNotFoundException("缺少超分源图片："+relative);files.Add(Path.GetRelativePath(item.ResourceDirectory,full).Replace('\\','/'));}
  if(item.Kind=="live2d"){
   var model=JsonNode.Parse(File.ReadAllText(item.EntryFile))!;foreach(var t in model["FileReferences"]!["Textures"]!.AsArray())Add(Path.GetRelativePath(item.ResourceDirectory,Safe(Path.GetDirectoryName(item.EntryFile)!,t!.ToString())));
  }else if(item.Kind=="picture"){
   foreach(var file in PictureInputs(item))Add(file);
  }
  else if(item.Kind=="spine"){
   foreach(var variant in item.Variants){foreach(var image in variant.Images)Add(image.File);
    foreach(var atlas in new[]{variant.Atlas}.Concat(variant.Layers.Select(l=>l.Atlas)).Where(p=>!string.IsNullOrWhiteSpace(p)).Distinct()){
     var path=Safe(item.ResourceDirectory,atlas);foreach(var line in File.ReadLines(path)){var name=line.Trim();if(Image(name)&&!name.Contains(':'))Add(Path.GetRelativePath(item.ResourceDirectory,Safe(Path.GetDirectoryName(path)!,name)));}
    }
   }
  }else throw new InvalidDataException("此类型不支持超分");
  if(files.Count==0)throw new InvalidDataException("没有找到可处理的贴图");return files.Order(StringComparer.OrdinalIgnoreCase).ToArray();
 }
 static IEnumerable<string> PictureInputs(LibraryItem item){
  static JsonObject Read(string path)=>JsonNode.Parse(File.ReadAllText(path)) as JsonObject
   ??throw new InvalidDataException("图片清单格式无效："+Path.GetFileName(path));
  static string? PathValue(JsonNode? node)=>node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text)?text:null;

  var entry=Safe(item.ResourceDirectory,Path.GetRelativePath(item.ResourceDirectory,item.EntryFile));
  var manifest=Read(entry);
  if(PathValue(manifest["painting"]) is {} painting){
   var source=Read(Safe(item.ResourceDirectory,painting));
   // PictureCompositor consumes layer and expression textures. Preview and
   // thumbnail references can be present even when those files were never downloaded.
   foreach(var node in source["layers"] as JsonArray??[])
    if(PathValue(node?["file"]) is {} file)yield return file;
   foreach(var node in source["faces"] as JsonArray??[]){
    if(PathValue(node?["file"]) is {} file)yield return file;
    if(PathValue(node?["subFile"]) is {} subFile)yield return subFile;
   }
   yield break;
  }

  if(PathValue(manifest["base"]) is {} background)yield return background;
  foreach(var node in manifest["layers"] as JsonArray??[])
   if(PathValue(node?["file"]) is {} file)yield return file;
  foreach(var node in manifest["faces"] as JsonArray??[])
   if(PathValue(node) is {} face)yield return face;
 }

 public static HashSet<string> Premultiplied(LibraryItem item){
  var result=new HashSet<string>(StringComparer.OrdinalIgnoreCase);if(item.Kind!="spine")return result;
  foreach(var variant in item.Variants)foreach(var layer in new[]{new SpineLayer{Skel=variant.Skel,Atlas=variant.Atlas}}.Concat(variant.Layers).DistinctBy(l=>l.Atlas)){
   var atlas=Safe(item.ResourceDirectory,layer.Atlas);var skel=Safe(item.ResourceDirectory,layer.Skel);using var stream=File.OpenRead(skel);var bytes=new byte[128];var length=stream.Read(bytes);var header=System.Text.Encoding.UTF8.GetString(bytes,0,length);var modern=header.Contains("4.3.");
   if(header.TrimStart().StartsWith('{'))try{modern=JsonNode.Parse(File.ReadAllText(skel))?["skeleton"]?["spine"]?.ToString().StartsWith("4.3.")==true;}catch{}
   string? page=null;var pma=!modern;
   void Finish(){if(page is not null&&pma)result.Add(Path.GetRelativePath(item.ResourceDirectory,Safe(Path.GetDirectoryName(atlas)!,page)).Replace('\\','/'));}
   foreach(var line in File.ReadLines(atlas)){var text=line.Trim();if(Image(text)&&!text.Contains(':')){Finish();page=text;pma=!modern;}else if(text.StartsWith("pma:")&&modern)pma=text[4..].Trim()=="true";}Finish();
  }
  return result;
 }
 public List<SrVersion> List(){lock(sync){if(versions is null){versions=[];if(Directory.Exists(DirectoryPath))foreach(var f in Directory.EnumerateFiles(DirectoryPath,"version.json",new EnumerationOptions{RecurseSubdirectories=true,AttributesToSkip=FileAttributes.ReparsePoint}))try{var v=JsonSerializer.Deserialize<SrVersion>(File.ReadAllText(f),WallpaperLibrary.Json);if(v is not null&&Regex.IsMatch(v.Id,"^[a-f0-9]{32}$")&&Regex.IsMatch(v.ItemId,"^w[a-f0-9]+$")&&Path.GetFullPath(f).Equals(Path.Combine(Folder(v),"version.json"),StringComparison.OrdinalIgnoreCase))versions.Add(v);}catch{}}return[..versions];}}
 public string Folder(SrVersion v)=>Safe(DirectoryPath,v.ItemId+"/"+v.Id);
 public SrVersion? Find(string itemId,string? id)=>List().FirstOrDefault(v=>v.ItemId==itemId&&v.Id==id);
 public bool Valid(SrVersion v,LibraryItem item)=>v.SourceDirectory.Equals(item.ResourceDirectory,StringComparison.OrdinalIgnoreCase)&&v.Images.All(i=>{
  try{var f=new FileInfo(Safe(item.ResourceDirectory,i.File));return f.Exists&&f.Length==i.SourceBytes&&f.LastWriteTimeUtc.Ticks==i.SourceWriteTicks&&File.Exists(Safe(Folder(v),i.Output));}catch{return false;}
 });
 public bool ReferencesMatch(SrVersion v,LibraryItem item){try{return Discover(item).ToHashSet(StringComparer.OrdinalIgnoreCase).SetEquals(v.Images.Select(i=>i.File));}catch{return false;}}
 public object? Descriptor(LibraryItem item){var v=Find(item.Id,item.SrVersionId);if(v is null||!Valid(v,item))return null;
  return new{id=v.Id,scale=v.Scale,model=v.Model,files=v.Images.ToDictionary(i=>i.File,i=>(object)new{url="https://index.local/"+string.Join('/',Path.GetRelativePath(root,Safe(Folder(v),i.Output)).Replace('\\','/').Split('/').Select(Uri.EscapeDataString)),width=i.Width,height=i.Height,scale=v.Scale},StringComparer.OrdinalIgnoreCase)};
 }
 public void Commit(SrVersion v,string stage){
  List();var folder=Folder(v);if(Directory.Exists(folder))throw new IOException("超分版本目录已存在");Directory.CreateDirectory(folder);
  // The manifest is the commit marker. Copy complete images first and publish
  // that small file last; no directory rename is needed on Windows or across
  // drives, and partial folders are never listed as usable versions.
  try{foreach(var image in v.Images){var source=Safe(stage,image.Output);var target=Safe(folder,image.Output);Directory.CreateDirectory(Path.GetDirectoryName(target)!);File.Copy(source,target);}
   var manifest=Path.Combine(folder,"version.json");File.WriteAllText(manifest+".tmp",JsonSerializer.Serialize(v,WallpaperLibrary.Json));File.Move(manifest+".tmp",manifest);
  }catch{try{Directory.Delete(folder,true);}catch{}throw;}
  lock(sync){versions!.Add(v);}
 }
 public void Delete(SrVersion v){var path=Folder(v);if(Directory.Exists(path)){foreach(var entry in Directory.EnumerateFileSystemEntries(path,"*",new EnumerationOptions{RecurseSubdirectories=true,AttributesToSkip=0}))if((File.GetAttributes(entry)&FileAttributes.ReparsePoint)!=0)throw new IOException("增强目录包含链接，请手动检查后再删除");Directory.Delete(path,true);}lock(sync){List();versions!.RemoveAll(i=>i.Id==v.Id);}}
 public void Decorate(IEnumerable<LibraryItem> items){var all=List();foreach(var item in items)item.SrScales=all.Where(v=>v.ItemId==item.Id).Select(v=>v.Scale).Distinct().Order().ToArray();}
}
