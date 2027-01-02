using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

public sealed class ViewDefaults
{
    public string Fit {get;set;}="contain";
    public double Scale {get;set;}=1;
    public bool WheelZoom{get;set;}
    public bool DragPan{get;set;}
    public bool MagnificationInterpolation{get;set;}=true;
    public bool SpineEffects {get;set;}=true;
    public bool HideBlackMasks {get;set;}
    public int Fps {get;set;}=60;
    public bool Subtitles {get;set;}=false;
    public string SubtitleLanguage {get;set;}="CN";
    public int SubtitleSize {get;set;}=22;
    public string SubtitleFont {get;set;}="Microsoft YaHei UI";
    public System.Text.Json.Nodes.JsonObject Background{get;set;}=new(){["mode"]="solid",["color"]="#263449",["color2"]="#65758c",["blur"]=24,["brightness"]=.35};
    public bool MouseFollow {get;set;}=true;
    public bool Click {get;set;}=true;
    public bool IdleChatter {get;set;}=true;
    public bool VoiceEnabled {get;set;}=true;
    public double VoiceVolume {get;set;}=.5;
    public bool OptimizeGuide {get;set;}=true;
    public bool Guide {get;set;}
    public double PlaybackSpeed {get;set;}=1;
    public double IdleInterval {get;set;}=30;
}
public sealed class AppDefaults
{
    public double ZoomMinimum{get;set;}=.1;
    public double ZoomMaximum{get;set;}=100;
    public DownloadDefaults Downloads{get;set;}=new();
    public int UiFontPercent{get;set;}=100;
    public string? UiFontFamily{get;set;}
    public string PreviewSource {get;set;}="network";
    public string LibrarySort {get;set;}="name";
    public string FavoriteSort {get;set;}="inherit";
    public string SortDirection {get;set;}="asc";
    public string LibraryGroup {get;set;}="ownership";
    public string LibraryEdition {get;set;}="all";
    public string LibraryOwnership {get;set;}="all";
    public bool LibrarySortGroups {get;set;}=true;
    public bool LibrarySortItems {get;set;}=true;
    public int LibraryPopoverHeight {get;set;}=360;
    public int PageSize {get;set;}=24;
    public int CardWidth {get;set;}=220;
    public string ImageDirectory {get;set;}="";
    public string VideoDirectory {get;set;}="";
    public string SpineBoundsMode {get;set;}="content";
    public string PictureExpression {get;set;}="source";
    public string PictureFormat {get;set;}="png";
    public int PictureQuality {get;set;}=90;
    public int PictureCompression {get;set;}=6;
    public bool PictureLossless {get;set;}=true;
    public string ImageResolution {get;set;}="native";
    public string VideoResolution {get;set;}="1920";
    public int VideoFps {get;set;}=30;
    public string VideoCodec {get;set;}="hevc_nvenc";
    public string VideoRateMode{get;set;}="quality";
    public int VideoQuality{get;set;}=20;
    public double VideoBitrateMbps{get;set;}=20;
    public string VideoPreset{get;set;}="quality";
    public bool VideoAudio {get;set;}=true;
    public bool VideoLayerEffects {get;set;}=true;
    public bool VideoCurrentState {get;set;}=true;
    public bool VideoKeepEntrance {get;set;}=true;
    public NamingOptions Naming{get;set;}=new();
    public PersonalizationOptions Personalization{get;set;}=new();
    public bool TaskNotifications {get;set;}=true;
    public bool WallpaperUseIndicator {get;set;}=true;
    public string TaskNotificationMode {get;set;}="active";
    public string AudioStorageFormat {get;set;}="ogg";
    public string BackgroundMusic {get;set;}="";
    public HashSet<string> QuickViewDefaults {get;set;}=[];
    public Dictionary<string,ViewDefaults> Views {get;set;}=new(){["live2d"]=new(){Fit="game"},["spine"]=new(),["picture"]=new(){Fps=30}};
    public Dictionary<string,string[]> TabOrders {get;set;}=new();
}
public sealed partial class AppRuntime
{
    public AppDefaults Defaults {get;private set;}=new();
    private string DefaultsFile=>Path.Combine(Paths.DataDirectory,"app-settings.json");
    private void LoadDefaults(){
        var seed=JsonSerializer.SerializeToNode(new AppDefaults(),WallpaperLibrary.Json)!.AsObject();
        static void Merge(JsonObject destination,JsonObject source){foreach(var pair in source){if(pair.Value is JsonObject obj&&destination[pair.Key]is JsonObject existing)Merge(existing,obj);else destination[pair.Key]=pair.Value?.DeepClone();}}
        Merge(seed,Product.DefaultConfiguration);Defaults=seed.Deserialize<AppDefaults>(WallpaperLibrary.Json)!;ValidateDefaults(Defaults);
        if(File.Exists(DefaultsFile))try{var merged=(JsonObject)seed.DeepClone();Merge(merged,JsonNode.Parse(File.ReadAllText(DefaultsFile))!.AsObject());var value=merged.Deserialize<AppDefaults>(WallpaperLibrary.Json)!;ValidateDefaults(value);ResolvePaths(value);Defaults=value;}catch(Exception e){LogHostError("defaults-load",e);}
    }
    private static void ValidateDefaults(AppDefaults d){
        DownloadDefaults.Validate(d.Downloads);
        OutputNaming.Validate(d.Naming);PersonalizationOptions.Validate(d.Personalization);
        if(!double.IsFinite(d.ZoomMinimum)||!double.IsFinite(d.ZoomMaximum)||d.ZoomMinimum<.01||d.ZoomMinimum>1||d.ZoomMaximum<1||d.ZoomMaximum>1000||d.ZoomMinimum>=d.ZoomMaximum)throw new InvalidDataException("缩放范围须满足0.01≤最小值≤1≤最大值≤1000，最小值必须小于最大值");
        if(d.UiFontPercent<100||d.UiFontPercent>500)throw new InvalidDataException("界面字体大小须为100%–500%");
        foreach(var v in d.Views.Values){var background=v.Background;var mode=(string?)background?["mode"];if(background is null||mode is not("solid" or "gradient" or "checker" or "palette" or "wallpaper-palette" or "wallpaper-image"))throw new InvalidDataException("背景默认值无效");foreach(var key in new[]{"color","color2"})if(!System.Text.RegularExpressions.Regex.IsMatch((string?)background[key]??"",@"^#[0-9a-fA-F]{6}$"))throw new InvalidDataException("背景默认颜色无效");if((double?)background["blur"]is{} blur&&(!double.IsFinite(blur)||blur<0||blur>100)||(double?)background["brightness"]is{} brightness&&(!double.IsFinite(brightness)||brightness<.05||brightness>1.5))throw new InvalidDataException("背景默认参数无效");}
        var librarySorts=new[]{"name","random","visited","poses","drags","booleanInteractions","used","size","modified","characterId","id","release","catalogFirstSeen","characterNumber","characterRelease","mixedRelease"};
        if(!librarySorts.Contains(d.LibrarySort)||d.FavoriteSort is not("inherit" or "favorite")&&!librarySorts.Contains(d.FavoriteSort)
            ||d.SortDirection is not("asc" or "desc"))throw new InvalidDataException("默认排序无效");
        if(d.LibraryPopoverHeight is <160 or >1000)throw new InvalidDataException("选项菜单高度须为160–1000 px");
        if(d.LibraryGroup is not ("ownership" or "character" or "characterNumber" or "rarity" or "faction" or
            "date" or "mixedRelease" or "catalogFirstSeen" or "addedDate" or "viewedDate" or "type" or "none")||
            d.LibraryEdition is not ("all" or "International" or "CN" or "unknown")||
            d.LibraryOwnership is not ("all" or "owned" or "unowned"))throw new InvalidDataException("壁纸列表默认筛选无效");
        if(!new[]{"network","actual"}.Contains(d.PreviewSource))throw new InvalidDataException("预览来源无效");
        if(!new[]{"content","visible","raw","transparent"}.Contains(d.SpineBoundsMode))throw new InvalidDataException("动态壁纸画面范围无效");
        if(d.PageSize<6||d.PageSize>120||d.CardWidth<150||d.CardWidth>400)throw new InvalidDataException("每页数量须为6–120，卡片宽度须为150–400");
        if(!new[]{"source","original"}.Contains(d.PictureExpression)||!new[]{"png","webp","jpg"}.Contains(d.PictureFormat)||d.PictureQuality<1||d.PictureQuality>100||d.PictureCompression<0||d.PictureCompression>9)throw new InvalidDataException("图片默认参数无效");
        var resolutions=new[]{"native","4096","3840","3072","2560","2048","1920","1024","768","512"};
        if(!resolutions.Contains(d.ImageResolution)||!resolutions.Contains(d.VideoResolution)||d.VideoFps<10||d.VideoFps>90||!new[]{"libx264","libx265","h264_nvenc","hevc_nvenc","av1_nvenc"}.Contains(d.VideoCodec))throw new InvalidDataException("导出默认参数无效");
        if(d.Views is null||new[]{"live2d","spine","picture"}.Any(k=>!d.Views.ContainsKey(k)||d.Views[k] is null))throw new InvalidDataException("缺少类型默认值");
        foreach(var v in d.Views.Values)if(!double.IsFinite(v.PlaybackSpeed)||v.PlaybackSpeed<.1||v.PlaybackSpeed>3||!double.IsFinite(v.IdleInterval)||v.IdleInterval<5||v.IdleInterval>600||!new[]{"game","contain","cover","width","height"}.Contains(v.Fit)||!double.IsFinite(v.Scale)||v.Scale<.01||v.Scale>1000||v.Fps<10||v.Fps>144||v.SubtitleSize<10||v.SubtitleSize>72||string.IsNullOrWhiteSpace(v.SubtitleFont)||v.SubtitleFont.Length>100||!double.IsFinite(v.VoiceVolume)||v.VoiceVolume<0||v.VoiceVolume>1||!new[]{"CN","JP","EN"}.Contains(v.SubtitleLanguage))throw new InvalidDataException("显示或音频默认值无效");
        if(d.TaskNotificationMode is not ("active" or "unread"))throw new InvalidDataException("任务通知数量模式无效");
        new VideoEncoding{Mode=d.VideoRateMode,Quality=d.VideoQuality,BitrateMbps=d.VideoBitrateMbps,Preset=d.VideoPreset}.Validate();
        if(!new[]{"wav","ogg","aac","mp3"}.Contains(d.AudioStorageFormat))throw new InvalidDataException("音频存储格式无效");
        d.QuickViewDefaults??=[];
        if(d.QuickViewDefaults.Any(p=>!System.Text.RegularExpressions.Regex.IsMatch(p,@"^(live2d|spine|picture)\.[a-zA-Z]+$")))throw new InvalidDataException("快捷默认项无效");
        d.TabOrders??=new();if(d.TabOrders.Count>20||d.TabOrders.Any(p=>p.Value is null||p.Value.Length>30||p.Value.Any(s=>s is null||s.Length>50)))throw new InvalidDataException("菜单顺序无效");
    }
    public JsonObject DefaultPreferences(string kind){
        var v=Defaults.Views.GetValueOrDefault(kind)??new();
        var result=new JsonObject{["fit"]=v.Fit,["cameraVersion"]=2,["scale"]=v.Scale,["wheelZoom"]=v.WheelZoom,["dragPan"]=v.DragPan,["fps"]=v.Fps,["voiceEnabled"]=v.VoiceEnabled,["voiceVolume"]=v.VoiceVolume,["subtitles"]=new JsonObject{["enabled"]=v.Subtitles,["language"]=v.SubtitleLanguage,["size"]=v.SubtitleSize,["font"]=v.SubtitleFont}};
        result["hideBlackMasks"]=v.HideBlackMasks;
        result["playbackSpeed"]=v.PlaybackSpeed;result["magnificationInterpolation"]=v.MagnificationInterpolation;result["background"]=v.Background.DeepClone();
        if(kind=="live2d"){result["guide"]=v.Guide;result["mouseFollow"]=v.MouseFollow;result["click"]=v.Click;result["idleChatter"]=v.IdleChatter;result["optimizeGuide"]=v.OptimizeGuide;result["idleInterval"]=v.IdleInterval;}
        if(kind=="spine"){result["spineBoundsMode"]=Defaults.SpineBoundsMode;result["guide"]=v.Guide;result["click"]=v.Click;result["spineEffects"]=v.SpineEffects;}
        if(kind=="picture"&&Defaults.PictureExpression=="original")result["pictureFace"]="";
        result["scale"]=Math.Clamp(v.Scale,Defaults.ZoomMinimum,Defaults.ZoomMaximum);return result;
    }
    public JsonObject EffectivePreferences(LibraryItem item){
        var result=DefaultPreferences(item.Kind);
        if(item.Preferences is {} original&&JsonNode.Parse(original.GetRawText())is JsonObject prefs)foreach(var p in prefs){
            if(p.Key=="subtitles"&&p.Value is JsonObject sub){foreach(var s in sub)((JsonObject)result["subtitles"]!)[s.Key]=s.Value?.DeepClone();}
            else result[p.Key]=p.Value?.DeepClone();
        }
        // Quick defaults explicitly control subsequent opens, including objects
        // whose old full preference snapshots captured an inherited value.
        var saved=DefaultPreferences(item.Kind);
        foreach(var path in Defaults.QuickViewDefaults.Where(p=>p.StartsWith(item.Kind+".",StringComparison.Ordinal))){
            var key=path[(item.Kind.Length+1)..];
            if(key is "subtitles" or "subtitleLanguage" or "subtitleSize" or "subtitleFont"){
                var subKey=key=="subtitles"?"enabled":key[8..].ToLowerInvariant();((JsonObject)result["subtitles"]!)[subKey]=saved["subtitles"]?[subKey]?.DeepClone();
            }else if(saved.ContainsKey(key))result[key]=saved[key]?.DeepClone();
        }
        if(result["background"]is JsonObject background){var mode=(string?)background["mode"];
            if(mode=="wallpaper-palette"){var palette=Library.CachedPalette(item.Id);if(palette?["colors"]is JsonArray colors)background["colors"]=colors.DeepClone();}
            if(mode=="wallpaper-image"&&Library.PreviewImages.FindActual(item)is {} thumbnail)background["image"]="https://index.local/"+string.Join('/',Path.GetRelativePath(Paths.DataDirectory,thumbnail).Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString));
        }
        result["scale"]=Math.Clamp(PreferenceNumber(result["scale"],1),Defaults.ZoomMinimum,Defaults.ZoomMaximum);return result;
    }
    internal static double PreferenceNumber(JsonNode? node, double fallback)
    {
        if (node is not JsonValue value || value.GetValueKind() != JsonValueKind.Number) return fallback;
        var number = JsonSerializer.SerializeToElement(value).GetDouble();
        return double.IsFinite(number) ? number : fallback;
    }
    private string ResolveExportDirectory(string? requested,bool video){
        var value=string.IsNullOrWhiteSpace(requested)?(video?Defaults.VideoDirectory:Defaults.ImageDirectory):requested;
        var path=string.IsNullOrWhiteSpace(value)?Path.Combine(Paths.DataDirectory,video?"Video":"Screenshots"):Path.GetFullPath(value,Paths.BaseDirectory);
        return path;
    }
    private static string ExportName(JsonElement options,string fallback){
        var name=options.TryGetProperty("outputName",out var n)?n.GetString()?.Trim():null;
        if(string.IsNullOrWhiteSpace(name))return fallback;
        if(name.Length>120||name is "." or ".."||name.IndexOfAny(Path.GetInvalidFileNameChars())>=0||name.EndsWith('.')||name.EndsWith(' ')||System.Text.RegularExpressions.Regex.IsMatch(name,@"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)",System.Text.RegularExpressions.RegexOptions.IgnoreCase))throw new InvalidDataException("名称不能包含路径、Windows保留名称或非法字符（最多120字）");
        return name;
    }
    private static string UniqueExport(string directory,string stem,string extension,bool folder=false){
        for(var i=0;;i++){var path=Path.Combine(directory,stem+(i==0?"":"_"+i)+extension);if(File.Exists(path)||Directory.Exists(path))continue;if(extension==".mp4"&&(File.Exists(Path.ChangeExtension(path,"json"))||File.Exists(Path.ChangeExtension(path,null)+".partial.mp4")||File.Exists(Path.ChangeExtension(path,null)+".mixed.mp4")))continue;return path;}
    }
    public object ZoomRange=>new{min=Defaults.ZoomMinimum,max=Defaults.ZoomMaximum};
    private void PublishZoomRange()=>SendLive2D(new{type="runtime.command",command="set.zoomRange",value=ZoomRange});
    private bool _resourcesBusy;
    private async Task<bool> HandleConfigurationAsync(string command,JsonElement value){
        if(command=="defaults.quick"){
            try{
                var path=value.GetProperty("path").EnumerateArray().Select(p=>p.GetString()!).ToArray();
                var draft=JsonSerializer.SerializeToNode(Defaults,WallpaperLibrary.Json)!.AsObject();JsonObject target=draft;
                for(var i=0;i<path.Length-1;i++)target=target[path[i]]as JsonObject??throw new InvalidDataException("默认项路径不存在");
                if(path.Length is <1 or >3||!target.ContainsKey(path[^1]))throw new InvalidDataException("默认项路径不存在");
                target[path[^1]]=JsonNode.Parse(value.GetProperty("value").GetRawText());
                var next=draft.Deserialize<AppDefaults>(WallpaperLibrary.Json)!;if(path.Length==3&&path[0]=="views")next.QuickViewDefaults.Add(path[1]+"."+path[2]);
                ValidateDefaults(next);ResolvePaths(next);OnlineService.Write(DefaultsFile,next);Defaults=next;PublishZoomRange();Settings?.PostMessage(new{type="defaults.saved",defaults=Defaults});
            }catch(Exception e){Settings?.PostMessage(new{type="defaults.error",error=e.Message});}return true;
        }
        if(command=="defaults.save"){
            try{var next=JsonSerializer.Deserialize<AppDefaults>(value.GetRawText(),WallpaperLibrary.Json)??throw new InvalidDataException("配置为空");ValidateDefaults(next);ResolvePaths(next);var temp=DefaultsFile+".tmp";File.WriteAllText(temp,JsonSerializer.Serialize(next,WallpaperLibrary.Json));File.Move(temp,DefaultsFile,true);Defaults=next;PublishZoomRange();Settings?.PostMessage(new{type="defaults.saved",defaults=Defaults});}
            catch(Exception e){Settings?.PostMessage(new{type="defaults.error",error=e.Message});}return true;
        }
        if(command=="resources.stats"||command=="resources.clean"){
            if(_resourcesBusy)return true;_resourcesBusy=true;
            try{var clean=command=="resources.clean";var busy=_pictureExportBusy||VideoBusy||_srRunning>0;
                var catalog=await Task.Run(Library.Snapshot);var library=new{total=catalog.Items.Count,live2d=catalog.Items.Count(i=>i.Kind=="live2d"),spine=catalog.Items.Count(i=>i.Kind=="spine"),picture=catalog.Items.Count(i=>i.Kind=="picture"),sources=catalog.Sources.Count};
                var protectedRoots=catalog.Items.SelectMany(i=>new[]{i.ResourceDirectory,i.CvDirectory,i.SupplementDirectory}).Concat(catalog.Sources.Select(s=>s.Path)).Append(ResolveExportDirectory(null,false)).Append(ResolveExportDirectory(null,true)).Where(p=>!string.IsNullOrWhiteSpace(p)).Select(p=>Path.GetFullPath(p!).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar).ToArray();
                var snapshot=await Task.Run(()=>ResourceSnapshot(clean,busy,protectedRoots));Settings?.PostMessage(new{type="resources.state",snapshot,library});
            }catch(Exception e){Settings?.PostMessage(new{type="resources.error",error=e.Message});}
            finally{_resourcesBusy=false;}return true;
        }
        if(command=="export.browse"){
            var dialog=new OpenFolderDialog{Title=NativeText("选择输出目录","Choose output folder","出力フォルダーを選択")};if(dialog.ShowDialog(Settings)==true)Settings?.PostMessage(new{type="export.directory",target=value.GetString(),path=dialog.FolderName});return true;
        }
        return false;
    }
    private void ResolvePaths(AppDefaults next){foreach(var path in new[]{next.ImageDirectory,next.VideoDirectory})if(!string.IsNullOrWhiteSpace(path)){if(path.Length>240)throw new InvalidDataException("输出目录最长240字");Path.GetFullPath(path,Paths.BaseDirectory);}}
    private object ResourceSnapshot(bool clean,bool busy,string[] protectedRoots){
        long removed=0;var deleted=0;var errors=new List<string>();
        IEnumerable<string> Files(string root){
            if(!Directory.Exists(root))yield break;
            var stack=new Stack<string>();stack.Push(root);
            while(stack.Count>0){var dir=stack.Pop();string[] entries;try{if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)continue;entries=Directory.GetFileSystemEntries(dir);}catch(Exception e){errors.Add(e.Message);continue;}
                foreach(var entry in entries){FileAttributes a;try{a=File.GetAttributes(entry);}catch{continue;}if((a&FileAttributes.ReparsePoint)!=0)continue;if((a&FileAttributes.Directory)!=0)stack.Push(entry);else yield return entry;}}
        }
        var categories=new[]{("logs","日志",LogDirectory,7),("picture-export","图片导出临时文件",Path.Combine(Paths.CacheDirectory,"picture-export"),1),("video-audio","视频音频临时文件",Path.Combine(Paths.CacheDirectory,"video-audio"),1),("super-resolution","超分临时文件",Path.Combine(Paths.CacheDirectory,"super-resolution"),1)};
        foreach(var c in categories)if(clean&&(!busy||c.Item1=="logs"))foreach(var f in Files(c.Item3))try{var full=Path.GetFullPath(f);var boundary=Path.GetFullPath(c.Item3).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;if(!full.StartsWith(boundary,StringComparison.OrdinalIgnoreCase)||protectedRoots.Any(p=>full.StartsWith(p,StringComparison.OrdinalIgnoreCase)))continue;var info=new FileInfo(full);if(info.LastWriteTimeUtc<DateTime.UtcNow.AddDays(-c.Item4)&&!(c.Item1=="logs"&&f==LogFilePath)){var bytes=info.Length;File.Delete(f);removed+=bytes;deleted++;}}catch(Exception e){errors.Add(e.Message);}
        var rows=new List<object>();
        foreach(var c in new[]{("cache","缓存",Paths.CacheDirectory),("managed","下载、导入及修复（含超分版本）",Path.Combine(Paths.DataDirectory,"data")),("super-resolution","超分版本",SrStore.DirectoryPath),("sr-engines","超分扩展与模型",SrEngine.DirectoryPath),("sr-models","当前模型目录（扩展目录内的为子项）",SrEngine.ModelDirectory(SrEngine.Options)),("images","默认图片输出",ResolveExportDirectory(null,false)),("videos","默认视频输出",ResolveExportDirectory(null,true))}){
            long bytes=0;var count=0;foreach(var f in Files(c.Item3))try{bytes+=new FileInfo(f).Length;count++;}catch{}rows.Add(new{id=c.Item1,label=c.Item2,path=c.Item3,bytes,count});}
        return new{rows,removed,deleted,errors=errors.Take(10),skippedBusy=clean&&busy,updatedAt=DateTimeOffset.Now};
    }
}
