using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;

internal sealed class AudioFileRecord
{
 public string Path{get;set;}="";public string Format{get;set;}="";public string Origin{get;set;}="local";public long Bytes{get;set;}public long Stamp{get;set;}
 public bool Associated{get;set;}public bool HasText{get;set;}public bool Referenced{get;set;}public bool KnownManifest{get;set;}public bool Shared{get;set;}public bool MappingApplicable{get;set;}
 public bool CanRemove(bool includeText=false,bool includeUnmapped=false)=>KnownManifest&&!Associated&&!Shared&&(!HasText||includeText)&&(MappingApplicable||includeUnmapped);
 public bool Removable=>CanRemove();
}
internal sealed class AudioDocument
{
 public string Path{get;set;}="";public JsonObject Data{get;set;}=new();public string Hash{get;set;}="";
}
internal sealed class AudioScan
{
 public List<AudioFileRecord> Files{get;set;}=[];public List<AudioDocument> Documents{get;set;}=[];public List<string> Warnings{get;set;}=[];
}
internal static class AudioMaintenance
{
 internal static readonly string[] Extensions=[".wav",".ogg",".aac",".m4a",".mp3",".flac",".opus"];
 internal static string Hash(string path){using var stream=File.OpenRead(path);return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();}
 internal static bool Inside(string path,string directory)=>Path.GetFullPath(path).StartsWith(Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase);
 internal static string? Resolve(string manifest,string relative){try{if(Uri.TryCreate(relative,UriKind.Absolute,out _))return null;var path=Path.GetFullPath(relative.Replace('/',Path.DirectorySeparatorChar),Path.GetDirectoryName(manifest)!);return Inside(path,Path.GetDirectoryName(manifest)!)?path:null;}catch{return null;}}
 internal static IEnumerable<string> ManifestPaths(LibraryItem i)=>new[]{Path.Combine(i.ResourceDirectory,"audio.json"),i.CvDirectory is{} cv?Path.Combine(cv,"audio","audio.json"):null,i.CvDirectory is{} cv2?Path.Combine(cv2,"audio.json"):null,i.SupplementDirectory is{} s?Path.Combine(s,"audio.json"):null}.OfType<string>().Where(File.Exists).Distinct(StringComparer.OrdinalIgnoreCase);
 internal static IEnumerable<string> SafeFiles(string root){
  if(!Directory.Exists(root))yield break;var stack=new Stack<string>();stack.Push(root);
  while(stack.TryPop(out var dir)){if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)continue;foreach(var p in Directory.EnumerateFileSystemEntries(dir)){var a=File.GetAttributes(p);if((a&FileAttributes.ReparsePoint)!=0)continue;if((a&FileAttributes.Directory)!=0)stack.Push(p);else yield return p;}}
 }
 private static bool Text(JsonNode? node)=>node is JsonValue v?v.TryGetValue<string>(out var s)&&!string.IsNullOrWhiteSpace(s):node is JsonObject o&&o.Any(p=>Text(p.Value));
 internal static IEnumerable<(JsonObject Line,bool Action)> Lines(JsonNode? node,bool action=false){
  if(node is JsonObject o){if(o["file"]is JsonValue file&&file.TryGetValue<string>(out var path)&&Extensions.Contains(Path.GetExtension(path).ToLowerInvariant()))yield return(o,action);foreach(var p in o)foreach(var line in Lines(p.Value,action||p.Key=="actions"))yield return line;}
  else if(node is JsonArray a)foreach(var child in a)foreach(var line in Lines(child,action))yield return line;
 }
 internal static AudioScan Scan(LibraryItem[] selected,LibraryItem[] all,string dataRoot,Action<int,int>? progress=null,CancellationToken token=default){
  var result=new AudioScan();var files=new Dictionary<string,AudioFileRecord>(StringComparer.OrdinalIgnoreCase);var selectedIds=selected.Select(i=>i.Id).ToHashSet();var selectedManifests=selected.SelectMany(ManifestPaths).ToHashSet(StringComparer.OrdinalIgnoreCase);
  var documents=all.SelectMany(i=>ManifestPaths(i).Select(p=>(Item:i,Path:p))).GroupBy(p=>p.Path,StringComparer.OrdinalIgnoreCase).ToArray();
  for(var n=0;n<selected.Length;n++){
   token.ThrowIfCancellationRequested();var item=selected[n];var manifests=ManifestPaths(item).ToArray();
   var roots=new[]{item.CvDirectory is{} cv?Path.Combine(cv,"audio"):null,Path.Combine(item.ResourceDirectory,"audio"),item.SupplementDirectory is{} s?Path.Combine(s,"audio"):null}.OfType<string>().Concat(manifests.Select(p=>Path.GetDirectoryName(p)!)).Distinct(StringComparer.OrdinalIgnoreCase);
   foreach(var root in roots)try{foreach(var path in SafeFiles(root).Where(p=>Extensions.Contains(Path.GetExtension(p).ToLowerInvariant()))){var f=new FileInfo(path);if(!files.ContainsKey(f.FullName))files[f.FullName]=new(){Path=f.FullName,Format=Path.GetExtension(path).TrimStart('.').ToLowerInvariant(),MappingApplicable=item.Kind=="live2d",Origin=Inside(path,Path.Combine(dataRoot,"data","downloads"))||Inside(path,Path.Combine(dataRoot,"data","supplements"))||File.Exists(Path.Combine(item.ResourceDirectory,"download-manifest.json"))?"downloaded":"local",Bytes=f.Length,Stamp=f.LastWriteTimeUtc.Ticks,KnownManifest=manifests.Any(p=>Inside(path,Path.GetDirectoryName(p)!))};}}catch(Exception e){result.Warnings.Add(root+": "+e.Message);}
   progress?.Invoke(n+1,selected.Length);
  }
  foreach(var group in documents){
   token.ThrowIfCancellationRequested();try{
    var path=group.Key;var doc=OnlineService.ReadObject(path)??throw new InvalidDataException("语音清单无法读取");var selectedDoc=selectedManifests.Contains(path);if(selectedDoc)result.Documents.Add(new(){Path=path,Data=doc,Hash=Hash(path)});
    foreach(var(line,action)in Lines(doc)){
     var relative=(string)line["file"]!;var full=Resolve(path,relative);var external=false;
     if(full is null&&!Uri.TryCreate(relative,UriKind.Absolute,out _))try{full=Path.GetFullPath(relative.Replace('/',Path.DirectorySeparatorChar),Path.GetDirectoryName(path)!);external=true;}catch{}
     if(full is null||!files.TryGetValue(full,out var row))continue;row.Referenced=true;row.Shared|=external;
     var applicable=group.Any(p=>p.Item.Kind=="live2d"||p.Item.Kind=="spine"&&(string?)doc["mappingMode"]=="animation");row.MappingApplicable|=applicable;row.Associated|=action&&applicable;row.HasText|=Text(line["texts"])||Text(line["text"])||Text(line["subtitle"]);row.Shared|=group.Any(p=>!selectedIds.Contains(p.Item.Id));
     if(!selectedDoc)row.Shared=true;
    }
   }catch(Exception e){result.Warnings.Add(group.Key+": "+e.Message);foreach(var row in files.Values.Where(f=>Inside(f.Path,Path.GetDirectoryName(group.Key)!)))row.KnownManifest=false;}
  }
  result.Files=files.Values.OrderBy(p=>p.Path).ToList();return result;
 }
 internal static object Summary(AudioScan scan,bool includeText=false,bool includeUnmapped=false)=>new{rows=scan.Files.GroupBy(f=>new{f.Origin,f.Format}).OrderBy(g=>g.Key.Origin).ThenBy(g=>g.Key.Format).Select(g=>new{origin=g.Key.Origin,format=g.Key.Format,count=g.Count(),bytes=g.Sum(f=>f.Bytes),associatedCount=g.Count(f=>f.Associated),associatedBytes=g.Where(f=>f.Associated).Sum(f=>f.Bytes),unassociatedCount=g.Count(f=>!f.Associated&&f.MappingApplicable),unassociatedBytes=g.Where(f=>!f.Associated&&f.MappingApplicable).Sum(f=>f.Bytes),unmappedCount=g.Count(f=>!f.MappingApplicable),unmappedBytes=g.Where(f=>!f.MappingApplicable).Sum(f=>f.Bytes),textOnlyCount=g.Count(f=>!f.Associated&&f.HasText),sharedCount=g.Count(f=>f.Shared),unknownCount=g.Count(f=>!f.KnownManifest),removableCount=g.Count(f=>f.CanRemove(includeText,includeUnmapped)),removableBytes=g.Where(f=>f.CanRemove(includeText,includeUnmapped)).Sum(f=>f.Bytes)}),totalCount=scan.Files.Count,totalBytes=scan.Files.Sum(f=>f.Bytes),removableCount=scan.Files.Count(f=>f.CanRemove(includeText,includeUnmapped)),removableBytes=scan.Files.Where(f=>f.CanRemove(includeText,includeUnmapped)).Sum(f=>f.Bytes),includeText,includeUnmapped,warnings=scan.Warnings,updatedAt=DateTimeOffset.Now};
 internal static string Extension(string format)=>format=="aac"?".m4a":"."+format;
 internal static async Task Transcode(string ffmpeg,string source,string target,string format,CancellationToken token){
  if(!new[]{"wav","ogg","aac","mp3"}.Contains(format))throw new InvalidDataException("目标音频格式无效");
  var codec=format switch{"wav"=>new[]{"-c:a","pcm_s16le"},"ogg"=>new[]{"-c:a","libvorbis","-q:a","6"},"aac"=>new[]{"-c:a","aac","-b:a","192k"},_=>new[]{"-c:a","libmp3lame","-q:a","2"}};
  async Task Run(string[] args){var start=new ProcessStartInfo(ffmpeg){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};foreach(var a in args)start.ArgumentList.Add(a);using var p=Process.Start(start)??throw new IOException("无法启动音频转换器");var errors=p.StandardError.ReadToEndAsync(token);try{await p.WaitForExitAsync(token);}catch{if(!p.HasExited)p.Kill(true);throw;}if(p.ExitCode!=0)throw new IOException("音频转换失败："+await errors);}
  await Run(new[]{"-hide_banner","-v","error","-nostdin","-n","-threads","1","-i",source,"-map","0:a:0","-vn"}.Concat(codec).Concat(new[]{"-threads","1",target}).ToArray());
  await Run(["-v","error","-nostdin","-i",target,"-map","0:a:0","-f","null","-"]);
  if(!File.Exists(target)||new FileInfo(target).Length==0)throw new IOException("音频转换结果为空");
 }
 internal static void ReplaceReferences(AudioDocument doc,Dictionary<string,string?> replacements){
  void Walk(JsonNode node){if(node is JsonObject o){foreach(var key in o.Select(p=>p.Key).ToArray()){if(o[key]is JsonObject line&&line["file"]is JsonValue value&&value.TryGetValue<string>(out var rel)&&Resolve(doc.Path,rel)is{} full&&replacements.TryGetValue(full,out var target)){if(target is null){o.Remove(key);continue;}line["file"]=Path.GetRelativePath(Path.GetDirectoryName(doc.Path)!,target).Replace('\\','/');line.Remove("sha256");}if(o[key]is{} child)Walk(child);}}else if(node is JsonArray array){for(var i=array.Count-1;i>=0;i--){if(array[i]is JsonObject line&&line["file"]is JsonValue value&&value.TryGetValue<string>(out var rel)&&Resolve(doc.Path,rel)is{} full&&replacements.TryGetValue(full,out var target)){if(target is null){array.RemoveAt(i);continue;}line["file"]=Path.GetRelativePath(Path.GetDirectoryName(doc.Path)!,target).Replace('\\','/');line.Remove("sha256");}if(array[i]is{} child)Walk(child);}}}
  Walk(doc.Data);doc.Data["storageFormat"]="mixed";
 }
}
