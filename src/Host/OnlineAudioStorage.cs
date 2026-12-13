using System.IO;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class OnlineService
{
 internal async Task ConvertDownloadedAudioAsync(string stage,JsonObject receipts,DownloadJob job,CancellationToken token){
  var format=AudioStorageFormat();if(AudioFfmpeg is null)return;
  var manifest=Path.Combine(stage,"audio.json");var doc=ReadObject(manifest);if(doc is null)return;
  var replacements=new Dictionary<string,string?>(StringComparer.OrdinalIgnoreCase);
  var files=AudioMaintenance.Lines(doc).Select(line=>AudioMaintenance.Resolve(manifest,(string)line.Line["file"]!)).OfType<string>().Where(File.Exists).Distinct(StringComparer.OrdinalIgnoreCase).Where(source=>{
   var from=Path.GetRelativePath(stage,source).Replace('\\','/');return Path.GetExtension(source)!=AudioMaintenance.Extension(format)||(format!="ogg"&&(string?)receipts[from]?["convertedFormat"]!=format);
  }).ToArray();var gate=new object();var completed=0;
  using var linked=CancellationTokenSource.CreateLinkedTokenSource(token);
  await Parallel.ForEachAsync(files,new ParallelOptions{MaxDegreeOfParallelism=Math.Clamp(AudioConcurrency(),1,32),CancellationToken=linked.Token},async(source,ct)=>{
   string? temporary=null;
   try{
    ct.ThrowIfCancellationRequested();var from=Path.GetRelativePath(stage,source).Replace('\\','/');var target=Path.ChangeExtension(source,AudioMaintenance.Extension(format));var same=target.Equals(source,StringComparison.OrdinalIgnoreCase);temporary=same?Path.Combine(Path.GetDirectoryName(target)!,"storage-"+Guid.NewGuid().ToString("N")+AudioMaintenance.Extension(format)):target;
    if(!same&&File.Exists(target))throw new IOException("下载音频转换目标已存在");
    await AudioMaintenance.Transcode(AudioFfmpeg,source,temporary,format,ct);if(same)File.Move(temporary,target,true);
    var hash=AudioMaintenance.Hash(target);var bytes=new FileInfo(target).Length;
    lock(gate){replacements[source]=target;var to=Path.GetRelativePath(stage,target).Replace('\\','/');var receipt=receipts[from]?.DeepClone()as JsonObject??new();receipt["sourceSha256"]=receipt["sha256"]?.DeepClone();receipt["sha256"]=hash;receipt["bytes"]=bytes;receipt["convertedFormat"]=format;receipts.Remove(from);receipts[to]=receipt;job.CurrentFile=$"转换音频 {++completed}/{files.Length}";}_changed();
   }catch{linked.Cancel();lock(gate){if(temporary is not null&&File.Exists(temporary)&&!replacements.ContainsKey(source))File.Delete(temporary);}throw;}
  });
  AudioMaintenance.ReplaceReferences(new(){Path=manifest,Data=doc},replacements);doc["storageFormat"]=format;Write(manifest,doc);foreach(var pair in replacements)if(!pair.Key.Equals(pair.Value,StringComparison.OrdinalIgnoreCase))File.Delete(pair.Key);
 }
}
