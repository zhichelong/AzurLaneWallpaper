using System.Diagnostics;
using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private bool _pictureExportBusy=>Jobs.Any(j=>j.Kind=="image"&&j.Status=="running");
    private async Task ExportPictureAsync(BackgroundJob job)
    {
        var options=JsonSerializer.SerializeToElement(job.Parameters);var item=job.Item!;var token=job.Cancellation!.Token;
        void Progress(string text){ReportTask(job,text);Settings?.PostMessage(new{type="picture.export.status",taskId=job.Id,itemId=job.ItemId,busy=true,progress=text});}
        var format=options.GetProperty("format").GetString()??"png";
        if(!new[]{"png","webp","jpg"}.Contains(format))throw new InvalidDataException("格式无效");
        var quality=options.TryGetProperty("quality",out var q)?q.GetInt32():90;
        var compression=options.TryGetProperty("compression",out var c)?c.GetInt32():6;
        if(quality<1||quality>100||compression<0||compression>9)throw new InvalidDataException("质量或压缩等级无效");
        var lossless=options.TryGetProperty("lossless",out var l)&&l.GetBoolean();
        var resolution=options.TryGetProperty("resolution",out var r)?r.GetString()??"native":"native";
        if(!new[]{"native","canvas","4096","3840","3072","2560","2048","1920","1024","768","512"}.Contains(resolution))throw new InvalidDataException("分辨率无效");
        var all=item.Kind=="picture"&&options.TryGetProperty("allFaces",out var a)&&a.GetBoolean();
        var baseDirectory=ResolveExportDirectory(options.TryGetProperty("outputDirectory",out var od)?od.GetString():null,false);
        var vips=Path.Combine(Paths.RuntimeDirectory,"Vips","bin","vips.exe");
        if(!File.Exists(vips))throw new FileNotFoundException("libvips转换器缺失");
        var temp=Path.Combine(Paths.CacheDirectory,"picture-export",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(temp);
        var reserved=new List<string>();
        try{
            Progress("准备图片合成…");
            using var worker=await VideoExportWorker.CreateAsync(this,item,token);
            if(item.Kind!="picture"&&job.Scene is{} scene&&scene.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState("+scene.GetRawText()+",true)",token);
            var faces=item.Kind=="picture"?await worker.CallAsync("__ALW__.pictureFaces()",token):JsonSerializer.SerializeToElement(Array.Empty<object>());
            var ids=all?faces.EnumerateArray().Select(f=>f.GetProperty("id").GetString()!).ToArray():new[]{""};if(ids.Length==0)ids=[""];
            var stamp=DateTime.Now.ToString("yyyy-MM-ddHHmmss")+"_"+Guid.NewGuid().ToString("N")[..6];
            var name=OnlineService.SafeName(Path.GetFileName(item.ResourceDirectory));
            var dimensions=await worker.CallAsync("__ALW__.exportSize("+JsonSerializer.Serialize(resolution)+")",token);
            var postUpscale=options.TryGetProperty("outputUpscale",out var upscale)&&upscale.GetBoolean();var outputScale=postUpscale?2:1;
            var named=ResolveOutputName(item,options,dimensions.GetProperty("width").GetInt32()*outputScale,dimensions.GetProperty("height").GetInt32()*outputScale);baseDirectory=NameDirectory(baseDirectory,named);var stem=named.Name;
            var directory=all?ReserveExport(baseDirectory,stem,"",true):baseDirectory;if(all)reserved.Add(directory);Directory.CreateDirectory(directory);
            var files=new List<string>();job.Files=files;
            for(var n=0;n<ids.Length;n++){
                token.ThrowIfCancellationRequested();Progress($"合成并转换 {n+1}/{ids.Length}");
                var settings=new Dictionary<string,object>{{"resolution",resolution}};if(all)settings["pictureFace"]=ids[n];else if(options.TryGetProperty("pictureFace",out var face)&&face.ValueKind==JsonValueKind.String)settings["pictureFace"]=face.GetString()!;
                var expression=item.Kind=="picture"?"__ALW__.composePicture("+JsonSerializer.Serialize(settings)+")":"__ALW__.capture({resolution:"+JsonSerializer.Serialize(resolution)+"})";
                var background=ExportBackground(options);if(background.Enabled)expression="Promise.resolve("+expression+").then(data=>__ALW__.compositeBackground(data,"+JsonSerializer.Serialize(background,WallpaperLibrary.Json)+"))";
                var result=await worker.CallAsync(expression,token);
                var data=result.GetString()??throw new IOException("图片合成失败");
                const string prefix="data:image/png;base64,";
                if(!data.StartsWith(prefix)||data.Length>400_000_000)throw new InvalidDataException("图片帧无效");
                var input=Path.Combine(temp,"frame.png");await File.WriteAllBytesAsync(input,Convert.FromBase64String(data[prefix.Length..]),token);
                if(postUpscale){Progress($"成图超分 {n+1}/{ids.Length}");var enhanced=Path.Combine(temp,"enhanced.png");await AcquireSr(token);try{var srOptions=job.Parameters["srOptions"]!.Deserialize<SrOptions>(WallpaperLibrary.Json)!;await SrEngine.Process(srOptions,[(input,enhanced,false)],temp,s=>SrProgress(job,s),token);if(srOptions.Scale!=2){var resized=Path.Combine(temp,"enhanced-2x.png");await RunVipsAsync(vips,["resize",enhanced,resized,(2d/srOptions.Scale).ToString(System.Globalization.CultureInfo.InvariantCulture)],token);File.Move(resized,enhanced,true);}}finally{ReleaseSr();}var originalSize=SuperResolutionStore.Size(input);var enhancedSize=SuperResolutionStore.Size(enhanced);if(enhancedSize.Width!=originalSize.Width*2||enhancedSize.Height!=originalSize.Height*2)throw new IOException("成图超分输出尺寸不正确");input=enhanced;}
                var output=all?Path.Combine(directory,$"{n+1:000}_{Path.GetFileNameWithoutExtension(ids[n])}.{format}"):ReserveExport(directory,stem,"."+format);
                if(!all)reserved.Add(output);
                var conversionInput=input;
                if(format=="jpg"){
                    conversionInput=Path.Combine(temp,"opaque.v");
                    await RunVipsAsync(vips,["flatten",input,conversionInput,"--background","255 255 255"],token);
                }
                var args=new List<string>{format=="png"?"pngsave":format=="webp"?"webpsave":"jpegsave",conversionInput,output};
                if(format=="png")args.AddRange(["--compression",compression.ToString()]);
                else{args.AddRange(["--Q",quality.ToString()]);if(format=="webp"&&lossless)args.Add("--lossless");}
                try{await RunVipsAsync(vips,args,token);}catch{if(File.Exists(output))File.Delete(output);throw;}
                files.Add(output);job.Output=all?directory:output;
            }
            if(all)await File.WriteAllTextAsync(Path.Combine(directory,"export.json"),JsonSerializer.Serialize(new{resource=item.Name,item.Id,superResolution=SuperResolutionDescriptor(item),outputUpscale=postUpscale,format,quality,lossless,resolution,background=ExportBackground(options),files,createdAt=DateTimeOffset.Now},WallpaperLibrary.Json),token);
            job.Output=all?directory:files[0];job.Files=files;Progress($"已导出 {files.Count} 张");
        }finally{foreach(var path in reserved)ReleaseExport(path);if(Directory.Exists(temp)){foreach(var file in Directory.GetFiles(temp))File.Delete(file);Directory.Delete(temp);}}
    }
    private static async Task RunVipsAsync(string exe,IEnumerable<string> args,CancellationToken token)
    {
        var start=new ProcessStartInfo(exe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true};
        foreach(var arg in args)start.ArgumentList.Add(arg);
        using var process=Process.Start(start)??throw new IOException("无法启动libvips");
        var error=process.StandardError.ReadToEndAsync();var output=process.StandardOutput.ReadToEndAsync();
        try{await process.WaitForExitAsync(token);}catch{if(!process.HasExited)process.Kill(true);throw;}
        if(process.ExitCode!=0)throw new IOException("libvips转换失败："+await error);await output;
    }
}
