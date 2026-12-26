using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed class PerformanceOptions
{
 public bool PreferHighPerformanceGpu{get;set;}
 public int DownloadConcurrency{get;set;}=1;
 public bool MixedDownloadServers{get;set;}
 public int VideoConcurrency{get;set;}=2;
 public int AudioConcurrency{get;set;}=7;
 public int PaletteConcurrency{get;set;}=10;
 public int ImageConcurrency{get;set;}=1;
 public int SuperResolutionConcurrency{get;set;}=1;
 public int EncoderThreads{get;set;}=0;
 public int ThumbnailConcurrency{get;set;}=2;
 public int TaskHistoryLimit{get;set;}=300;
}
public sealed partial class AppRuntime
{
 private PerformanceOptions? _performance;
 public PerformanceOptions Performance=>_performance??=LoadPerformance();
 private PerformanceOptions LoadPerformance(){try{var p=JsonSerializer.Deserialize<PerformanceOptions>(File.ReadAllText(Path.Combine(Paths.DataDirectory,"performance.json")),WallpaperLibrary.Json)??new();ValidatePerformance(p);return p;}catch{return new();}}
 private static void ValidatePerformance(PerformanceOptions p){if(p.DownloadConcurrency is <1 or >8||p.SuperResolutionConcurrency<1||p.SuperResolutionConcurrency>4||p.PaletteConcurrency<1||p.PaletteConcurrency>32||p.AudioConcurrency<1||p.AudioConcurrency>32||p.VideoConcurrency<1||p.VideoConcurrency>4||p.ImageConcurrency<1||p.ImageConcurrency>4||p.EncoderThreads<0||p.EncoderThreads>64||p.ThumbnailConcurrency<1||p.ThumbnailConcurrency>4||p.TaskHistoryLimit<50||p.TaskHistoryLimit>2000)throw new InvalidDataException("性能参数超出允许范围");}
 private bool HandlePerformance(string command,JsonElement value){if(command!="performance.save")return false;try{var next=value.Deserialize<PerformanceOptions>(WallpaperLibrary.Json)??throw new InvalidDataException("性能配置为空");ValidatePerformance(next);OnlineService.Write(Path.Combine(Paths.DataDirectory,"performance.json"),next);_performance=next;Settings?.PostMessage(new{type="performance.saved",options=next});PersistTasks();PumpExports();Online.ScheduleDownloads();SendTasks(true);}catch(Exception e){Settings?.PostMessage(new{type="performance.error",error=e.Message});}return true;}
}
