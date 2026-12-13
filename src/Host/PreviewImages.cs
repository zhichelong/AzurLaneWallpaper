using System.IO;
using System.Diagnostics;
namespace AzurLaneWallpaper;
public sealed class PreviewImages(string root,Func<string> format,string? vips)
{
 public string Format=>format() is "webp"?"webp":"png";
 private readonly System.Collections.Concurrent.ConcurrentDictionary<string,string> _stems=new(StringComparer.OrdinalIgnoreCase);
 public string ActualPath(string id,string? extension=null)=>_stems.GetOrAdd(id,key=>Path.Combine(root,"cache","previews","actual",Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(key.ToUpperInvariant())))[..16].ToLowerInvariant()))+"."+(extension??Format);
 public string NetworkPath(LibraryItem i,string? extension=null)=>Path.Combine(root,i.IndexPath,"network-thumbnail."+(extension??Format));
 public static bool Exists(string file){var info=new FileInfo(file);return info.Exists&&info.Length>=24;}
 public string? FindActual(LibraryItem i,string? exact=null)=> (exact is null?new[]{ActualPath(i.Id),ActualPath(i.Id,Format=="png"?"webp":"png"),Path.Combine(root,i.IndexPath,"thumbnail.png"),Path.Combine(root,i.IndexPath,"thumbnail.webp")}:new[]{ActualPath(i.Id,exact),Path.Combine(root,i.IndexPath,"thumbnail."+exact)}).FirstOrDefault(Exists);
 public string? FindNetwork(LibraryItem i,string? exact=null)=>(exact is null?new[]{NetworkPath(i),NetworkPath(i,Format=="png"?"webp":"png")}:new[]{NetworkPath(i,exact)}).FirstOrDefault(Exists);
 public void Write(byte[] png,string destination){
  Directory.CreateDirectory(Path.GetDirectoryName(destination)!);var temp=destination+"."+Guid.NewGuid().ToString("N");
  try{
   if(destination.EndsWith(".webp",StringComparison.OrdinalIgnoreCase)){
    if(vips is null||!File.Exists(vips))throw new FileNotFoundException("libvips转换器缺失");
    var input=temp+".png";try{File.WriteAllBytes(input,png);var info=new ProcessStartInfo(vips){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};foreach(var a in new[]{"webpsave",input,temp,"--Q","82","--strip"})info.ArgumentList.Add(a);using var process=Process.Start(info)!;var error=process.StandardError.ReadToEndAsync();if(!process.WaitForExit(30000)){process.Kill(true);throw new IOException("缩略图转换超时");}if(process.ExitCode!=0)throw new IOException(error.GetAwaiter().GetResult());}finally{if(File.Exists(input))File.Delete(input);}
   }else File.WriteAllBytes(temp,png);
   File.Move(temp,destination,true);
  }finally{if(File.Exists(temp))File.Delete(temp);}
 }
 public static void RemoveOtherFormats(string target,IEnumerable<string> paths){foreach(var path in paths.Distinct(StringComparer.OrdinalIgnoreCase))if(!path.Equals(target,StringComparison.OrdinalIgnoreCase)&&File.Exists(path))File.Delete(path);}
}
