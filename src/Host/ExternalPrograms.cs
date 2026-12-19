using System.Diagnostics;
using System.IO;
using System.Text.Json;
using Microsoft.Win32;

namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private LivelyIntegration? _livelyIntegration;
    private LivelyIntegration Lively=>_livelyIntegration??=new(Paths.BaseDirectory,Paths.DataDirectory,settings:Options.TestMode&&Environment.GetEnvironmentVariable("ALW_TEST_LIVELY_SETTINGS")is{} file?()=>[file]:null);
    private object ExternalProgramsState()=>new{lively=Lively.Status,superResolution=SrEngine.Status()};
    private void SendExternalPrograms()=>Settings?.PostMessage(new{type="external.state",state=ExternalProgramsState()});
    private bool HandleExternalPrograms(string command,JsonElement value)
    {
        if(!command.StartsWith("lively.",StringComparison.Ordinal)&&command!="library.lively")return false;
        try{
            switch(command){
                case "lively.status":Lively.Inspect();break;
                case "lively.save":Lively.Save(value.GetString()??"");Settings?.PostMessage(new{type="lively.saved"});break;
                case "lively.browse":
                    var dialog=new OpenFileDialog{Title=NativeText("选择 Lively 程序","Choose the Lively program","Lively プログラムを選択"),Filter="Lively|Lively.exe;Livelywpf.exe;livelycu.exe",CheckFileExists=true};
                    if(dialog.ShowDialog(Settings)==true)Settings?.PostMessage(new{type="lively.browsed",path=dialog.FileName});break;
                case "lively.launch":LivelyIntegration.Launch(Lively.OpenStartInfo());break;
                case "lively.download":Process.Start(new ProcessStartInfo("https://www.rocksdanister.com/lively/"){UseShellExecute=true});break;
                case "library.lively":
                    var item=Library.Find(value.GetString()!)??throw new InvalidDataException("找不到所选壁纸");
                    if(!item.Valid)throw new InvalidDataException("资源失效，请重新扫描后再使用");
                    RequireLively();
                    Settings?.PostMessage(new{type="lively.configure",itemId=item.Id});break;
            }
        }catch(Exception e){Lively.Inspect();Settings?.PostMessage(new{type="lively.error",error=e.Message});LogHostError("lively",e);}
        SendExternalPrograms();return true;
    }
    private void RequireLively(){var status=Lively.Inspect();if(status.Code!="ready")throw new InvalidOperationException(status.ExecutablePath is null?"请先在设置 / 外部程序中指定 Lively 程序位置":"请先启动 Lively 完成初始化，并在设置中刷新检测");}
    private async Task SendExportToLively(BackgroundJob job){
        var token=job.Cancellation!.Token;var item=job.Item!;var file=job.Output??throw new IOException("没有可发送的导出文件");
        RequireLively();ReportTask(job,"生成 Lively 缩略图与资料…");
        var temp=Path.Combine(Paths.CacheDirectory,"lively-export",job.Id);Directory.CreateDirectory(temp);var thumbnail=Path.Combine(temp,"thumbnail.png");
        try{
            await RunVipsOrFfmpegThumbnail(file,thumbnail,token);
            var display=item.Metadata is{} m&&m.TryGetProperty("displayName",out var name)?name.GetString()??item.Name:item.Name;
            var title=item.Notes.GetValueOrDefault("title",display);
            var description=$"碧蓝航线 · {display}\n资源：{item.Name}\n类型：{item.Kind}\n"+(job.Parameters["sequence"]is{} sequence?$"姿态 / 动画：{sequence}\n":"")+$"由 {Product.ProductName} {Product.Version} 生成。";
            ReportTask(job,"复制壁纸到 Lively 壁纸库…");
            var start=await Lively.MediaStartInfoAsync(file,item.Id,title,description,Product.Version,Product.Author,thumbnail,new{application=Product.ProductName,version=Product.Version,item.Id,item.Name,item.Kind,item.Metadata,parameters=job.Parameters},token);
            token.ThrowIfCancellationRequested();LivelyIntegration.Launch(start);
            job.Result=JsonSerializer.SerializeToNode(new{livelyProject=start.ArgumentList[2],media=file});job.Progress="已生成并发送到 Lively";
            Settings?.PostMessage(new{type="lively.sent"});
        }finally{if(Directory.Exists(temp))Directory.Delete(temp,true);}
    }
    private async Task RunVipsOrFfmpegThumbnail(string input,string output,CancellationToken token){
        var start=new ProcessStartInfo(Paths.FfmpegExe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};foreach(var a in new[]{"-v","error","-y","-i",input,"-frames:v","1","-vf","scale=512:512:force_original_aspect_ratio=decrease",output})start.ArgumentList.Add(a);
        using var process=Process.Start(start)??throw new IOException("无法生成缩略图");using var cancellation=token.Register(()=>{try{if(!process.HasExited)process.Kill(true);}catch{}});var error=process.StandardError.ReadToEndAsync();await process.WaitForExitAsync(token);if(process.ExitCode!=0)throw new IOException(await error);
    }
}
