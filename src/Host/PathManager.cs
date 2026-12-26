using System.IO;
namespace AzurLaneWallpaper;
public sealed class PathManager
{
 public string ApplicationDirectory{get;}=AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
 public string BaseDirectory{get;}
 public string FrontendDirectory{get;}
 public string AssetsDirectory{get;}
 public string WallpapersDirectory{get;}
 public string RuntimeDirectory{get;}
 public string FfmpegDirectory{get;}
 public string FfmpegExe{get;}
 public string FfprobeExe{get;}
 public string VgmstreamExe{get;}
 public string CacheDirectory{get;}
 public string WebView2DataDirectory{get;}
 public string DataDirectory{get;}
 public string? BrowserDirectory{get;}
 public string InformationFile=>Path.Combine(ApplicationDirectory,"HardCodedInformation.json");
 public PathManager(HostOptions options){
  var app=new DirectoryInfo(ApplicationDirectory);var portable=app.Name.Equals("app",StringComparison.OrdinalIgnoreCase)&&app.Parent?.Name.Equals("dependencies",StringComparison.OrdinalIgnoreCase)==true;
  BaseDirectory=portable?app.Parent!.Parent!.FullName:ApplicationDirectory;
  var dependencies=Path.Combine(BaseDirectory,"dependencies");
  FrontendDirectory=portable?Path.Combine(dependencies,"frontend"):Path.Combine(BaseDirectory,"Frontend");
  AssetsDirectory=Path.Combine(FrontendDirectory,"assets");WallpapersDirectory=Path.Combine(AssetsDirectory,"Wallpapers");
  RuntimeDirectory=portable?Path.Combine(dependencies,"tools"):Path.Combine(BaseDirectory,"Runtime");
  FfmpegDirectory=Path.Combine(RuntimeDirectory,"FFmpeg","bin");FfmpegExe=Path.Combine(FfmpegDirectory,"ffmpeg.exe");FfprobeExe=Path.Combine(FfmpegDirectory,"ffprobe.exe");VgmstreamExe=Path.Combine(RuntimeDirectory,"Vgmstream","vgmstream-cli.exe");
  DataDirectory=Path.GetFullPath(options.DataDirectory??Path.Combine(BaseDirectory,"root"),BaseDirectory);Directory.CreateDirectory(DataDirectory);
  CacheDirectory=Path.GetFullPath(options.CacheDirectory??Path.Combine(DataDirectory,"cache"),BaseDirectory);Directory.CreateDirectory(CacheDirectory);
  foreach(var directory in new[]{"Screenshots","Video","data/imports","data/downloads"})Directory.CreateDirectory(Path.Combine(DataDirectory,directory));
  WebView2DataDirectory=Path.Combine(CacheDirectory,"webview2",options.Mode.ToString().ToLowerInvariant()+(options.Cdp?"-"+options.CdpPort:""));Directory.CreateDirectory(WebView2DataDirectory);
  var browser=Path.Combine(dependencies,"WebView2");BrowserDirectory=File.Exists(Path.Combine(browser,"msedgewebview2.exe"))?browser:null;
 }
 public bool HasFrontend=>File.Exists(Path.Combine(FrontendDirectory,"index.html"));
}
