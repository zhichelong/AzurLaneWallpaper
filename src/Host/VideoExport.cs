using System.Diagnostics;
using System.IO;
using System.Text.Json;

namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    public bool VideoBusy=>Jobs.Any(j=>j.Kind=="video"&&j.IsActive);
    public string? VideoProgress{get;private set;}
    public string? VideoError{get;private set;}
    public string? VideoPath{get;private set;}
    private void SendVideoProgress()=>Settings?.PostMessage(new{type="video.progress",busy=VideoBusy,progress=VideoProgress});
    private void SendExportState()=>Settings?.PostMessage(new{type="video.state",busy=VideoBusy,progress=VideoProgress,path=VideoPath,error=VideoError});
    private async Task ExportVideoAsync(BackgroundJob job)
    {
        var options=JsonSerializer.SerializeToElement(job.Parameters);var item=job.Item!;var sceneState=job.Scene;
        var token=job.Cancellation!.Token;
        void Progress(string text){job.Progress=text;VideoProgress=$"视频任务 {Jobs.Count(j=>j.Kind=="video"&&j.Status=="running")} 进行中 · {text}";ReportTask(job,text);SendVideoProgress();}
        var keepEntrance=!options.TryGetProperty("keepEntrance",out var entrance)||entrance.GetBoolean();
        bool? applySpineEffects=options.TryGetProperty("applySpineEffects",out var spineEffects)?spineEffects.GetBoolean():null;
        var applyLayerEffects=!options.TryGetProperty("applyLayerEffects",out var layerEffects)||layerEffects.GetBoolean();
        var applyCurrentState=!options.TryGetProperty("applyCurrentState",out var currentState)||currentState.GetBoolean();
        if(item.Kind is not ("live2d" or "spine"))throw new InvalidOperationException("此类型不能导出");
        var fps=options.TryGetProperty("fps",out var fpsValue)?fpsValue.GetInt32():30;
        if(fps<10||fps>90)throw new InvalidDataException("帧率必须为 10–90");
        var resolution=options.TryGetProperty("resolution",out var r)?r.GetString()??"native":"native";
        if(!new[]{"native","4096","3840","3072","2560","2048","1920","1024","768","512"}.Contains(resolution))throw new InvalidDataException("分辨率无效");
        if(options.TryGetProperty("duration",out var requestedDuration)&&(requestedDuration.ValueKind!=JsonValueKind.Number||!requestedDuration.TryGetDouble(out var seconds)||!double.IsFinite(seconds)||seconds<=0||seconds>600))throw new InvalidDataException("单段时长必须在 0–600 秒之间");
        foreach(var key in new[]{"posePeriod","effectPeriod"})if(options.TryGetProperty(key,out var period)&&(period.ValueKind!=JsonValueKind.Number||!period.TryGetDouble(out var value)||!double.IsFinite(value)||value<0||value>600||value>0&&value<.001))throw new InvalidDataException("微调周期必须为0或0.001–600秒");
        var codec=options.TryGetProperty("codec",out var c)?c.GetString()??"libx264":"libx264";
        if(!new[]{"libx264","libx265","h264_nvenc","hevc_nvenc","av1_nvenc"}.Contains(codec))throw new InvalidDataException("编码器无效");
        var encoding=VideoEncoding.Read(options,Defaults);var encodingArguments=encoding.Arguments(codec);var configuredThreads=options.TryGetProperty("encoderThreads",out var threads)?threads.GetInt32():0;var encoderThreads=configuredThreads==0?Math.Clamp(Environment.ProcessorCount/Math.Max(1,Performance.VideoConcurrency),1,8):Math.Clamp(configuredThreads,1,64);
        var sequence=options.TryGetProperty("sequence",out var seq)?seq.EnumerateArray().Select(value=>value.GetString()??"").ToArray():Array.Empty<string>();
        if(sequence.Length>500||sequence.Any(string.IsNullOrWhiteSpace))throw new InvalidDataException("请选择 1–500 个动画");
        var directory=ResolveExportDirectory(options.TryGetProperty("outputDirectory",out var od)?od.GetString():null,true);Directory.CreateDirectory(directory);
        var stem=new string(item.Name.Select(ch=>Path.GetInvalidFileNameChars().Contains(ch)?'_':ch).ToArray())+"_"+DateTime.Now.ToString("yyyy-MM-ddHHmmss")+"_"+Guid.NewGuid().ToString("N")[..6];
        var output=ReserveExport(directory,stem,".mp4");stem=Path.GetFileNameWithoutExtension(output);var partial=Path.Combine(directory,stem+".partial.mp4");
        var audioSnapshot=Path.Combine(Paths.CacheDirectory,"video-audio",Guid.NewGuid().ToString("N"));
        string? backgroundPath=null;var exportBackground=ExportBackground(options);
        Process? encoder=null;using var killOnCancel=token.Register(()=>{try{if(encoder is not null&&!encoder.HasExited)encoder.Kill(true);}catch{}});var success=false;var stopwatch=Stopwatch.StartNew();
        var rawFrames=(item.Kind is "spine" or "live2d")&&Environment.GetEnvironmentVariable(item.Kind=="spine"?"ALW_TEST_SPINE_PNG":"ALW_TEST_LIVE2D_PNG")!="1";
        try {
            Progress("正在后台准备模型…");SendExportState();
            using var worker=await VideoExportWorker.CreateAsync(this,item,token,applyLayerEffects,applySpineEffects);
            worker.Progress=message=>Progress($"正在预热循环与物理摆动 · {message.GetProperty("done").GetInt32()}/{message.GetProperty("total").GetInt32()} 帧");
            if(item.Kind=="live2d"&&(string?)job.Parameters["target"]=="lively"){
                var poses=await worker.CallAsync("__ALW__.exportPoses()",token);if(sequence.Length!=1||!poses.EnumerateArray().Any(p=>p.GetProperty("id").GetString()==sequence[0]))throw new InvalidDataException("请选择一个有效的 Live2D 姿态");
            }
            if(sceneState is {} scene && scene.ValueKind==JsonValueKind.Object)await worker.CallAsync("__ALW__.restoreExportState("+scene.GetRawText()+","+(applyLayerEffects?"true":"false")+","+(applyCurrentState?"true":"false")+")",token);
            if(sequence.Length==0){var info=await worker.CallAsync("__ALW__.getStatus?.()||{}",token);var animation=options.TryGetProperty("animation",out var named)?named.GetString():null;animation??=sceneState is{} s&&s.ValueKind==JsonValueKind.Object&&s.TryGetProperty("animation",out var saved)?saved.GetString():info.TryGetProperty("animation",out var current)?current.GetString():null;sequence=[animation??"idle"];job.Parameters["sequence"]=JsonSerializer.SerializeToNode(sequence);}
            var layerOverrides=await worker.CallAsync("({parts:Object.keys(__ALW__.rawParts||{}).length,meshes:Object.keys(__ALW__.rawMeshes||{}).length,spineLayers:Object.keys(__ALW__.settings?.spineLayers||{}).length})",token);
            Progress("正在测量导出画幅…");
            var framing=await worker.CallAsync("__ALW__.configureExportFraming("+JsonSerializer.Serialize(sequence)+","+options.GetRawText()+")",token,600);
            var finalResolution=options.TryGetProperty("previewResolution",out var requested)?requested.GetString()??resolution:resolution;
            var finalSize=await worker.CallAsync("__ALW__.exportSize("+JsonSerializer.Serialize(finalResolution)+")",token);
            var size=await worker.CallAsync("__ALW__.exportSize("+JsonSerializer.Serialize(resolution)+")",token);
            var width=size.GetProperty("width").GetInt32();var height=size.GetProperty("height").GetInt32();
            if(width<=0||height<=0||(long)width*height>80_000_000)throw new InvalidDataException("视频输出尺寸过大");
            if(exportBackground.Enabled){backgroundPath=Path.Combine(Paths.CacheDirectory,"video-background",Guid.NewGuid().ToString("N")+".png");Directory.CreateDirectory(Path.GetDirectoryName(backgroundPath)!);var backgroundImage=await worker.CallAsync("__ALW__.exportBackground("+JsonSerializer.Serialize(exportBackground,WallpaperLibrary.Json)+","+JsonSerializer.Serialize(resolution)+")",token);await File.WriteAllBytesAsync(backgroundPath,Convert.FromBase64String(backgroundImage.GetString()![22..]),token);}
            var start=new ProcessStartInfo(Paths.FfmpegExe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardError=true};
            var input=rawFrames?new[]{"-f","rawvideo","-pix_fmt","rgba","-s:v",$"{width}x{height}","-framerate",fps.ToString()}:new[]{"-f","image2pipe","-vcodec","png","-framerate",fps.ToString()};
            // MP4 has no alpha. Composite straight-alpha RGBA/PNG before dropping
            // the channel, otherwise invisible edge RGB becomes opaque noise.
            const string matte="[0:v]split[foreground][base];[base]lutrgb=r=0:g=0:b=0,format=rgb24[background];[background][foreground]overlay=shortest=1:format=rgb,pad=ceil(iw/2)*2:ceil(ih/2)*2[video]";
            var backgroundMatte="[1:v][0:v]overlay=shortest=1:format=rgb,pad=ceil(iw/2)*2:ceil(ih/2)*2"+((width%2!=0||height%2!=0)?$",fillborders=right={width%2}:bottom={height%2}:mode=smear":"")+"[video]";
            var filtering=exportBackground.Enabled?new[]{"-filter_complex",backgroundMatte,"-map","[video]"}:rawFrames?new[]{"-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2"}:new[]{"-filter_complex",matte,"-map","[video]"};
            foreach(var arg in new[]{"-hide_banner","-loglevel","error","-y","-filter_threads","1","-filter_complex_threads","1"}.Concat(input).Concat(new[]{"-i","pipe:0"}).Concat(backgroundPath is null?Array.Empty<string>():new[]{"-loop","1","-framerate",fps.ToString(),"-i",backgroundPath}).Concat(new[]{"-an"}).Concat(filtering).Concat(new[]{"-c:v",codec,"-threads",encoderThreads.ToString()}).Concat(encodingArguments).Concat(new[]{"-pix_fmt","yuv420p","-movflags","+faststart",partial}))start.ArgumentList.Add(arg);
            encoder=Process.Start(start)??throw new IOException("无法启动视频编码器");
            var errors=encoder.StandardError.ReadToEndAsync(token);
            var segments=new List<object>();var totalFrames=0;JsonElement? previewLoopPlan=null;
            var voiceSegments=new List<(string Path,double At,double Duration)>();
            var includeAudio=!options.TryGetProperty("audio",out var enabled)||enabled.GetBoolean();
            var manifestPath=includeAudio
                ?await Task.Run(()=>Online.LinkInstalledVoiceAsync(item,token,false),token)??WallpaperLibrary.AudioManifestPath(item,Paths.DataDirectory)
                :WallpaperLibrary.AudioManifestPath(item,Paths.DataDirectory);
            var manifestNode=OnlineService.ReadObject(manifestPath);
            var selectedVoice=item.Preferences is {} prefs&&prefs.TryGetProperty("voiceVariant",out var selectedVariant)?selectedVariant.GetString():null;
            selectedVoice??=(string?)manifestNode?["voiceVariant"];
            if(selectedVoice is not null&&manifestNode?["variants"]?[selectedVoice]?["actions"]is {} selectedActions)manifestNode["actions"]=selectedActions.DeepClone();
            using var manifest=manifestNode is not null?JsonDocument.Parse(manifestNode.ToJsonString()):null;
            for(var index=0;index<sequence.Length;index++) {
                if(options.TryGetProperty("previewRequest",out _)&&index>0)break;
                token.ThrowIfCancellationRequested();
                var group=sequence[index];
                Progress("正在准备循环动画…");
                var prepare=System.Text.Json.Nodes.JsonNode.Parse(options.GetRawText())!.AsObject();prepare["keepEntrance"]=keepEntrance;prepare["forVideo"]=true;
                var info=await worker.CallAsync("__ALW__.prepareExport("+JsonSerializer.Serialize(group)+","+prepare.ToJsonString()+")",token,600);
                var duration=info.GetProperty("duration").GetDouble();
                if(options.TryGetProperty("duration",out var overrideDuration)&&overrideDuration.ValueKind==JsonValueKind.Number)duration=overrideDuration.GetDouble();
                if(options.TryGetProperty("previewRequest",out _))duration=Math.Min(3,duration);
                if(!double.IsFinite(duration)||duration<=0||duration>600)throw new InvalidDataException("单段时长必须在 0–600 秒之间");
                if(info.TryGetProperty("loopPlan",out var plannedLoop)&&plannedLoop.ValueKind==JsonValueKind.Object)previewLoopPlan=plannedLoop.Clone();
                var frames=Math.Max(1,(int)Math.Ceiling(duration*fps));
                var skippedEntrance=info.TryGetProperty("skippedEntrance",out var skipped)&&skipped.GetBoolean();
                segments.Add(new{group,startFrame=totalFrames,frames,duration,skippedEntrance,clip=info.TryGetProperty("clip",out var clip)?clip.GetString():group,loopPlan=info.TryGetProperty("loopPlan",out var lp)?lp:(JsonElement?)null,warmup=info.TryGetProperty("warmup",out var wu)?wu:(JsonElement?)null,state=info.TryGetProperty("state",out var applied)?applied:(JsonElement?)null,customDuration=options.TryGetProperty("duration",out _)});
                var dialog=group.EndsWith("_hx")?group[..^3]:group;
                if(includeAudio&&!skippedEntrance&&manifest is not null&&manifest.RootElement.TryGetProperty("actions",out var actions)&&actions.TryGetProperty(dialog,out var voice)&&voice.TryGetProperty("file",out var file)) {
                    var reference=file.GetString()!;
                    var audioPath=SharedDownloadAudio.Resolve(Paths.DataDirectory,reference)??AudioMaintenance.Resolve(manifestPath,reference);
                    var delay=item.Kind=="spine"?0:voice.TryGetProperty("delay",out var delayValue)?Math.Max(0,delayValue.GetDouble()):0;
                    if((item.Kind=="spine"||voice.TryGetProperty("onMotionEvent",out var evt)&&evt.GetBoolean())&&info.TryGetProperty("voiceEvent",out var eventTime))delay+=eventTime.GetDouble();
                    if(audioPath is not null&&File.Exists(audioPath)&&delay<duration){
                        // Managed supplements can be replaced while video frames render.
                        // Retain this export's selected audio independently until muxing ends.
                        Directory.CreateDirectory(audioSnapshot);
                        var retained=Path.Combine(audioSnapshot,voiceSegments.Count+Path.GetExtension(audioPath));
                        File.Copy(audioPath,retained);
                        voiceSegments.Add((retained,totalFrames/(double)fps+delay,duration-delay));
                    }
                }
                if(rawFrames){
                    var startFrame=totalFrames;
                    await worker.StreamFramesAsync(encoder.StandardInput.BaseStream,frames,fps,resolution,width,height,n=>{
                        if(n%fps==0||n==frames){var rendered=startFrame+n;Progress($"动画 {index+1}/{sequence.Length} · {n}/{frames} 帧 · {rendered/Math.Max(.01,stopwatch.Elapsed.TotalSeconds):F1} 帧/秒");}
                    },token,opaqueBlack:!exportBackground.Enabled);
                    totalFrames+=frames;
                }else for(var frame=0;frame<frames;frame++) {
                    token.ThrowIfCancellationRequested();
                    if(encoder.HasExited)throw new IOException("编码器退出："+await errors);
                    var image=await worker.CallAsync($"__ALW__.exportFrame({(1000d/fps).ToString(System.Globalization.CultureInfo.InvariantCulture)},{JsonSerializer.Serialize(resolution)})",token);
                    var data=image.GetString()??throw new IOException("无视频帧");
                    if(!data.StartsWith("data:image/png;base64,"))throw new IOException("视频帧格式无效");
                    await encoder.StandardInput.BaseStream.WriteAsync(Convert.FromBase64String(data[22..]),token);
                    totalFrames++;
                    if(frame%fps==0){Progress($"动画 {index+1}/{sequence.Length} · {group} · {frame+1}/{frames} 帧");}
                }
            }
            encoder.StandardInput.Close();await encoder.WaitForExitAsync(token);
            var message=await errors;if(encoder.ExitCode!=0)throw new IOException("编码失败："+message);
            if(voiceSegments.Count>0) {
                Progress("正在合成动作语音…");SendExportState();
                var muxed=Path.Combine(directory,stem+".mixed.mp4");
                try {
                    var mux=new ProcessStartInfo(Paths.FfmpegExe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
                    var args=new List<string>{"-hide_banner","-loglevel","error","-y","-i",partial};
                    foreach(var voice in voiceSegments){args.Add("-i");args.Add(voice.Path);}
                    string Number(double value)=>value.ToString(System.Globalization.CultureInfo.InvariantCulture);
                    var filters=voiceSegments.Select((voice,index)=>$"[{index+1}:a]atrim=duration={Number(voice.Duration)},asetpts=PTS-STARTPTS,adelay={Math.Round(voice.At*1000)}:all=1[a{index}]").ToList();
                    filters.Add(string.Concat(Enumerable.Range(0,voiceSegments.Count).Select(index=>$"[a{index}]"))+$"amix=inputs={voiceSegments.Count}:normalize=0,apad,atrim=duration={Number(totalFrames/(double)fps)}[voice]");
                    args.AddRange(new[]{"-filter_complex",string.Join(';',filters),"-map","0:v:0","-map","[voice]","-c:v","copy","-c:a","aac","-b:a","192k","-movflags","+faststart",muxed});
                    foreach(var arg in args)mux.ArgumentList.Add(arg);
                    using var process=Process.Start(mux)??throw new IOException("无法启动音轨合成");
                    var muxErrors=process.StandardError.ReadToEndAsync(token);
                    try{await process.WaitForExitAsync(token);}catch{if(!process.HasExited)process.Kill(true);throw;}
                    if(process.ExitCode!=0)throw new IOException("音轨合成失败："+await muxErrors);
                    File.Move(muxed,partial,true);
                }finally{if(File.Exists(muxed))File.Delete(muxed);}
            }
            if(!options.TryGetProperty("previewRequest",out _)){var named=ResolveOutputName(item,options,(width+1)/2*2,(height+1)/2*2,(double)totalFrames/fps);var finalDirectory=NameDirectory(directory,named);ReleaseExport(output);output=ReserveExport(finalDirectory,named.Name,".mp4");}
            File.Move(partial,output);
            await File.WriteAllTextAsync(Path.ChangeExtension(output,"json"),JsonSerializer.Serialize(new{version=1,resource=item.Name,item.Id,superResolution=SuperResolutionDescriptor(item),fps,resolution,codec,encoding,encodingArguments,totalFrames,segments,sceneState,framing,outputSize=new{width=(width+1)/2*2,height=(height+1)/2*2},preview=options.TryGetProperty("previewRequest",out _),alphaComposite=exportBackground.Enabled?exportBackground.Mode:"black",background=exportBackground,applyLayerEffects,applySpineEffects,applyCurrentState,layerOverrides,keepEntrance,audio=voiceSegments.Count>0,voiceSegments=voiceSegments.Count,frameTransport=rawFrames?"rgba-shared-buffer":"png-bridge",elapsedSeconds=stopwatch.Elapsed.TotalSeconds,createdAt=DateTimeOffset.Now},WallpaperLibrary.Json),CancellationToken.None);
            success=true;job.Output=output;job.Result=JsonSerializer.SerializeToNode(new{framing,loopPlan=previewLoopPlan,customDuration=options.TryGetProperty("duration",out _),width=rawFrames?width:0,height=rawFrames?height:0,finalWidth=(finalSize.GetProperty("width").GetInt32()+1)/2*2,finalHeight=(finalSize.GetProperty("height").GetInt32()+1)/2*2});job.Files.Add(output);Progress($"已完成 · {totalFrames} 帧");
        } finally {
            if(encoder is not null){if(!encoder.HasExited)encoder.Kill(true);encoder.Dispose();}
            if(!success&&File.Exists(partial))File.Delete(partial);
            if(Directory.Exists(audioSnapshot))Directory.Delete(audioSnapshot,true);
            ReleaseExport(output);if(backgroundPath is not null&&File.Exists(backgroundPath))File.Delete(backgroundPath);
        }
    }
}
