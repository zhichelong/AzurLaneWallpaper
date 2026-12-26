using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;
public sealed class SrOptions {
 public string Engine{get;set;}="vulkan";public string Executable{get;set;}="";public string ModelDirectory{get;set;}="";
 public string Model{get;set;}="realesr-animevideov3-x2";public int Scale{get;set;}=2;public int Tile{get;set;}=256;
 public bool Half{get;set;}=true;public string Device{get;set;}="auto";public int Gpu{get;set;}=-1;public string Alpha{get;set;}="bicubic";
}
public sealed record SrModel(string Id,string Label,string Engine,int NativeScale,string[] Files,string? Url){public string RunnerName=>Id.StartsWith("realesr-animevideov3-x",StringComparison.Ordinal)?"realesr-animevideov3":Id;}
public sealed class SuperResolutionEngine {
 readonly string root,frontend,config;public string DirectoryPath{get;}public SrOptions Options{get;private set;}
 public static readonly SrModel[] Models=[
  new("RealESRGAN_x2plus","Real-ESRGAN 通用 · 原生 2×","python",2,["RealESRGAN_x2plus.pth"],"https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.1/RealESRGAN_x2plus.pth"),
  new("RealESRGAN_x4plus_anime_6B","Real-ESRGAN 动漫插画 · 原生 4×","python",4,["RealESRGAN_x4plus_anime_6B.pth"],"https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth"),
  new("RealESRGAN_x4plus","Real-ESRGAN 通用 · 原生 4×","python",4,["RealESRGAN_x4plus.pth"],"https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth"),
  new("realesr-animevideov3-x2","动漫 · 原生 2×","vulkan",2,["realesr-animevideov3-x2.param","realesr-animevideov3-x2.bin"],null),
  new("realesr-animevideov3-x3","动漫 · 原生 3×","vulkan",3,["realesr-animevideov3-x3.param","realesr-animevideov3-x3.bin"],null),
  new("realesr-animevideov3-x4","动漫 · 原生 4×","vulkan",4,["realesr-animevideov3-x4.param","realesr-animevideov3-x4.bin"],null),
  new("realesrgan-x4plus-anime","动漫插画 · 原生 4×","vulkan",4,["realesrgan-x4plus-anime.param","realesrgan-x4plus-anime.bin"],null),
  new("realesrgan-x4plus","通用 · 原生 4×","vulkan",4,["realesrgan-x4plus.param","realesrgan-x4plus.bin"],null)
 ];
 public SuperResolutionEngine(string data,string frontendDirectory){root=data;frontend=frontendDirectory;config=Path.Combine(data,"super-resolution.json");DirectoryPath=Path.Combine(data,"extensions","RealESRGAN");try{Options=JsonSerializer.Deserialize<SrOptions>(File.ReadAllText(config),WallpaperLibrary.Json)??new();}catch{Options=new();}Normalize(Options);}
 public string Resolve(string path)=>string.IsNullOrWhiteSpace(path)?"":Path.GetFullPath(path,root);
 public string Executable(SrOptions o)=>string.IsNullOrWhiteSpace(o.Executable)?o.Engine=="vulkan"?Path.Combine(DirectoryPath,"vulkan","realesrgan-ncnn-vulkan.exe"):Path.Combine(DirectoryPath,"python","Scripts","python.exe"):Resolve(o.Executable);
 public string ModelDirectory(SrOptions o)=>string.IsNullOrWhiteSpace(o.ModelDirectory)?Path.Combine(DirectoryPath,o.Engine=="vulkan"?"vulkan/models":"models"):Resolve(o.ModelDirectory);
 public SrModel Model(SrOptions o)=>Models.FirstOrDefault(m=>m.Id==o.Model&&m.Engine==o.Engine)??throw new InvalidDataException("请选择与引擎兼容的模型");
 public string ModelPath(SrOptions o)=>Path.Combine(ModelDirectory(o),Model(o).Files[0]);
 public static void Normalize(SrOptions o){if(o.Engine=="vulkan"&&o.Model=="realesr-animevideov3")o.Model+="-x"+(o.Scale is 2 or 3 or 4?o.Scale:2);var m=Models.FirstOrDefault(m=>m.Id==o.Model&&m.Engine==o.Engine);if(m is not null)o.Scale=m.NativeScale;}
 public void Save(SrOptions o){Normalize(o);Validate(o,false);foreach(var key in new[]{"exe","model"}){var value=key=="exe"?o.Executable:o.ModelDirectory;if(string.IsNullOrWhiteSpace(value))continue;var full=Resolve(value);if(full.StartsWith(Path.GetFullPath(root)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)){if(key=="exe")o.Executable=Path.GetRelativePath(root,full);else o.ModelDirectory=Path.GetRelativePath(root,full);}}Options=o;OnlineService.Write(config,o);}
 public static SrOptions Copy(SrOptions o)=>JsonSerializer.Deserialize<SrOptions>(JsonSerializer.Serialize(o))!;
 public void Validate(SrOptions o,bool ready=true){
  if(o.Engine is not ("python" or "vulkan")||o.Scale is not (2 or 3 or 4)||o.Tile is <32 or >2048||o.Gpu is <-1 or >15||o.Device is not ("auto" or "cpu")||o.Alpha is not ("bicubic" or "realesrgan"))throw new InvalidDataException("超分配置无效");
  var model=Model(o);if(o.Scale!=model.NativeScale)throw new InvalidDataException("超分倍率由所选模型固定，请重新选择模型");
  if(!ready)return;if(!File.Exists(Executable(o)))throw new FileNotFoundException("超分引擎尚未就绪，请在设置 / 外部程序中配置");
  foreach(var f in model.Files)if(!File.Exists(Path.Combine(ModelDirectory(o),f)))throw new FileNotFoundException("缺少超分模型："+f);
 }
 public object Status()=>new{options=Options,executable=Executable(Options),modelDirectory=ModelDirectory(Options),installed=File.Exists(Executable(Options)),models=Models.Select(m=>new{m.Id,m.Label,m.Engine,m.NativeScale,downloadable=m.Url is not null,installed=m.Files.All(f=>File.Exists(Path.Combine(ModelDirectory(Options),f)))})};
 public async Task<string> ModelHash(SrOptions o,CancellationToken ct){var hashes=new List<string>();foreach(var file in Model(o).Files)hashes.Add(await SuperResolutionStore.Hash(Path.Combine(ModelDirectory(o),file),ct));return string.Join(':',hashes);}
 public async Task Run(string exe,IEnumerable<string> args,Action<string> progress,CancellationToken ct,string? working=null,bool helpExit=false){
  var start=new ProcessStartInfo(exe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,WorkingDirectory=working??Path.GetDirectoryName(exe)!};foreach(var a in args)start.ArgumentList.Add(a);
  start.Environment["PYTHONUNBUFFERED"]="1";start.Environment["PYTHONUTF8"]="1";
  using var process=System.Diagnostics.Process.Start(start)??throw new IOException("无法启动超分引擎");using var cancel=ct.Register(()=>{try{if(!process.HasExited)process.Kill(true);}catch{}});var errors=new Queue<string>();
  async Task Read(StreamReader reader){while(await reader.ReadLineAsync(ct)is{} line){lock(errors){errors.Enqueue(line);while(errors.Count>12)errors.Dequeue();}progress(line);}}
  try{await Task.WhenAll(Read(process.StandardOutput),Read(process.StandardError),process.WaitForExitAsync(ct));}
  catch{try{if(!process.HasExited)process.Kill(true);await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(20));}catch{}throw;}
  ct.ThrowIfCancellationRequested();if(process.ExitCode!=0&&!(helpExit&&(process.ExitCode is 1 or -1)&&errors.Any(l=>l.Contains("input-path"))))throw new IOException("超分进程失败："+string.Join('\n',errors));
 }
 public async Task Probe(SrOptions o,Action<string> progress,CancellationToken ct){
  if(!File.Exists(Executable(o)))throw new FileNotFoundException("请选择超分程序或安装扩展");
  if(o.Engine=="python"){await Run(Executable(o),[Path.Combine(frontend,"extensions","realesrgan-worker.py"),"--probe"],progress,ct);return;}
  await Run(Executable(o),["-h"],progress,ct,helpExit:true);
  if(!Model(o).Files.All(f=>File.Exists(Path.Combine(ModelDirectory(o),f)))){progress("Vulkan 程序可启动，请安装当前模型后再次检测");return;}
  var work=Path.Combine(DirectoryPath,"probe-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(work);
  try{var file=Path.Combine(work,"input.png");var data=Enumerable.Repeat((byte)128,32*32*4).ToArray();var bitmap=System.Windows.Media.Imaging.BitmapSource.Create(32,32,96,96,System.Windows.Media.PixelFormats.Bgra32,null,data,128);var png=new System.Windows.Media.Imaging.PngBitmapEncoder();png.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bitmap));using(var stream=File.Create(file))png.Save(stream);
   var output=Path.Combine(work,"output.png");await Process(o,[(file,output,false)],work,progress,ct);var size=SuperResolutionStore.Size(output);if(size.Width!=32*o.Scale||size.Height!=32*o.Scale)throw new IOException("Vulkan 测试输出尺寸不正确");progress("Vulkan 环境就绪，测试图片推理成功");
  }finally{if(Directory.Exists(work))Directory.Delete(work,true);}
 }
 public async Task Process(SrOptions o,IEnumerable<(string Input,string Output,bool Pma)> files,string work,Action<string> progress,CancellationToken ct){
  Validate(o);Directory.CreateDirectory(work);var rows=files.ToArray();
  if(o.Engine=="python"){
   var request=Path.Combine(work,"request-"+Guid.NewGuid().ToString("N")+".json");OnlineService.Write(request,new{model=o.Model,modelPath=ModelPath(o),scale=o.Scale,tile=o.Tile,half=o.Half,device=o.Device,gpu=Math.Max(0,o.Gpu),alpha=o.Alpha,files=rows.Select(f=>new{input=f.Input,output=f.Output,pma=f.Pma})});
   try{await Run(Executable(o),[Path.Combine(frontend,"extensions","realesrgan-worker.py"),"--request",request],progress,ct);}finally{if(File.Exists(request))File.Delete(request);}
  }else{
   // A child process per image keeps third-party CLI filename/format behavior
   // isolated. Alpha is processed explicitly by our adapter for both engines.
   var i=0;foreach(var f in rows){ct.ThrowIfCancellationRequested();Directory.CreateDirectory(Path.GetDirectoryName(f.Output)!);progress($"处理 {++i}/{rows.Length} · {Path.GetFileName(f.Input)}");
    var input=f.Input;var result=f.Output;var straight=Path.Combine(work,"straight-"+Guid.NewGuid().ToString("N")+".png");var restored=Path.Combine(work,"restored-"+Guid.NewGuid().ToString("N")+".png");
    try{if(f.Pma){await Task.Run(()=>SuperResolutionPixels.ConvertPma(f.Input,straight,false),ct);input=straight;result=restored;}
     var args=new List<string>{"-i",input,"-o",result,"-m",ModelDirectory(o),"-n",Model(o).RunnerName,"-s",o.Scale.ToString(),"-t",o.Tile.ToString(),"-f","png","-v"};if(o.Gpu>=0)args.AddRange(["-g",o.Gpu.ToString()]);await Run(Executable(o),args,progress,ct);
     if(f.Pma)await Task.Run(()=>SuperResolutionPixels.ConvertPma(restored,f.Output,true),ct);
    }finally{if(File.Exists(straight))File.Delete(straight);if(File.Exists(restored))File.Delete(restored);}
   }
  }
 }
 static HttpClient Client(){var c=new HttpClient{Timeout=TimeSpan.FromMinutes(30)};c.DefaultRequestHeaders.UserAgent.ParseAdd("AzurLaneWallpaper/"+ProductInformation.CurrentVersion);return c;}
 async Task Download(string url,string target,Action<string> progress,CancellationToken ct){
  var uri=new Uri(url);if(uri.Scheme!="https"||uri.Host!="github.com")throw new InvalidDataException("扩展来源无效");
  Directory.CreateDirectory(Path.GetDirectoryName(target)!);var partial=target+".partial";
  try{using var c=Client();using var response=await c.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,ct);response.EnsureSuccessStatusCode();await using var input=await response.Content.ReadAsStreamAsync(ct);await using(var output=File.Create(partial)){var buffer=new byte[262144];long done=0;int n;while((n=await input.ReadAsync(buffer,ct))>0){await output.WriteAsync(buffer.AsMemory(0,n),ct);done+=n;progress($"下载 {done/1048576d:F1} / {(response.Content.Headers.ContentLength is{} length?(length/1048576d).ToString("F1"):"?")} MiB");}if(response.Content.Headers.ContentLength is{} expected&&done!=expected)throw new IOException("下载长度不完整");}File.Move(partial,target,true);}finally{if(File.Exists(partial))File.Delete(partial);}
 }
 public async Task DownloadModel(SrOptions o,string id,Action<string> progress,CancellationToken ct){
  var model=Models.FirstOrDefault(m=>m.Id==id&&m.Engine==o.Engine)??throw new InvalidDataException("模型无效");if(model.Url is null)throw new InvalidOperationException("此模型随 Vulkan 扩展安装，请下载或重新安装扩展");
  var target=Path.Combine(ModelDirectory(o),model.Files[0]);await Download(model.Url,target,progress,ct);progress("模型 SHA256 · "+await SuperResolutionStore.Hash(target,ct));
 }
 public async Task InstallVulkan(Action<string> progress,CancellationToken ct){
  using var c=Client();var text=await c.GetStringAsync("https://api.github.com/repos/xinntao/Real-ESRGAN/releases",ct);var releases=JsonNode.Parse(text)!.AsArray();
  var asset=releases.SelectMany(r=>r?["assets"]?.AsArray()??[]).FirstOrDefault(a=>a?["name"]?.ToString().Contains("ncnn-vulkan",StringComparison.OrdinalIgnoreCase)==true&&a["name"]!.ToString().Contains("windows",StringComparison.OrdinalIgnoreCase)&&a["name"]!.ToString().EndsWith(".zip"))??throw new IOException("官方发布中未找到 Windows Vulkan 扩展");
  var stage=Path.Combine(DirectoryPath,"install-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(stage);
  try{var zip=Path.Combine(stage,"engine.zip");await Download(asset["browser_download_url"]!.ToString(),zip,progress,ct);progress("校验并解压扩展…");
   using(var archive=ZipFile.OpenRead(zip))foreach(var entry in archive.Entries){ct.ThrowIfCancellationRequested();if(entry.FullName.EndsWith('/'))continue;var extension=Path.GetExtension(entry.FullName).ToLowerInvariant();if(!new[]{".exe",".dll",".param",".bin",".md",".txt"}.Contains(extension)&&!Path.GetFileName(entry.FullName).StartsWith("LICENSE",StringComparison.OrdinalIgnoreCase))continue;if(entry.Length>1_000_000_000)throw new IOException("扩展文件过大");var target=SuperResolutionStore.Safe(Path.Combine(stage,"unpacked"),entry.FullName);Directory.CreateDirectory(Path.GetDirectoryName(target)!);entry.ExtractToFile(target);}
   var executable=Directory.GetFiles(Path.Combine(stage,"unpacked"),"realesrgan-ncnn-vulkan.exe",SearchOption.AllDirectories).Single();var source=Path.GetDirectoryName(executable)!;var notices=Path.Combine(frontend,"extensions","licenses");if(Directory.Exists(notices))foreach(var notice in Directory.GetFiles(notices))File.Copy(notice,Path.Combine(source,Path.GetFileName(notice)),true);var targetDir=Path.Combine(DirectoryPath,"vulkan");var old=targetDir+"-old-"+Guid.NewGuid().ToString("N");if(Directory.Exists(targetDir))Directory.Move(targetDir,old);try{Directory.Move(source,targetDir);}catch{if(Directory.Exists(old))Directory.Move(old,targetDir);throw;}if(Directory.Exists(old))Directory.Delete(old,true);
  }finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
 }
 public async Task InstallPython(string python,bool cpu,Action<string> progress,CancellationToken ct){
  if(!File.Exists(python))throw new FileNotFoundException("请选择已安装的 Python 3.10–3.12 程序");
  await Run(python,["-c","import sys;assert (3,10)<=sys.version_info[:2]<=(3,12), 'Python 3.10-3.12 required'"],progress,ct);
  var env=SuperResolutionStore.Safe(DirectoryPath,"python");if(Directory.Exists(env))throw new InvalidOperationException("独立环境目录已存在，可直接检测或先在管理中移除");
  Directory.CreateDirectory(DirectoryPath);try{await Run(python,["-m","venv",env],progress,ct);var exe=Path.Combine(env,"Scripts","python.exe");
   await Run(exe,["-m","pip","install","--upgrade","pip"],progress,ct);
   await Run(exe,["-m","pip","install","torch","torchvision","--index-url",cpu?"https://download.pytorch.org/whl/cpu":"https://download.pytorch.org/whl/cu128"],progress,ct);
   // Reuse the selected CPU/CUDA torch build while building BasicSR. PEP517
   // isolation otherwise downloads another torch into a temporary environment.
   await Run(exe,["-m","pip","install","setuptools<81","wheel","numpy<2"],progress,ct);
   await Run(exe,["-m","pip","install","--no-build-isolation","basicsr==1.4.2","realesrgan==0.3.0","opencv-python<4.12"],progress,ct);
   await Probe(new SrOptions{Engine="python",Model="RealESRGAN_x2plus",Executable=exe},progress,ct);
   var next=Copy(Options);next.Engine="python";next.Executable="";if(!Models.Any(m=>m.Id==next.Model&&m.Engine=="python"))next.Model="RealESRGAN_x2plus";Save(next);
  }catch{if(Directory.Exists(env))Directory.Delete(env,true);throw;}
 }
}
