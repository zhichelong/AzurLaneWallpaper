using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private bool _importingMusic;
    private bool _downloadingMusic;
    private long _defaultMusicRevision;
    private MusicDownloadProgress? _musicProgress;
    private string? _musicDownloadError;
    private string? _musicRequestedServer;
    private bool _musicForce;
    private bool _musicApplied;
    private bool _musicReused;
    private async Task ImportBackgroundAudioAsync(string? path,bool useAsDefault)
    {
        if(_importingMusic)return;
        _importingMusic=true;
        try{
        if(string.IsNullOrWhiteSpace(path)){
            var dialog=new Microsoft.Win32.OpenFileDialog{Title=NativeText("选择本地背景音乐","Choose background music","BGM を選択"),Filter=NativeText("音频","Audio","音声")+"|*.mp3;*.wav;*.ogg;*.m4a;*.aac;*.flac;*.opus;*.acb;*.b;*.hca"};
            if(dialog.ShowDialog(Settings)!=true)return;path=dialog.FileName;
        }
        var extension=Path.GetExtension(path).ToLowerInvariant();
        var cri=AudioMaintenance.IsCriAudio(extension);
        if(!cri&&!AudioMaintenance.Extensions.Contains(extension))throw new InvalidDataException("音频类型不支持");
        path=Path.GetFullPath(path,Paths.BaseDirectory);
        var directory=Path.Combine(Paths.DataDirectory,"data","audio");Directory.CreateDirectory(directory);
        var hash=await Task.Run(()=>{using var stream=File.OpenRead(path);return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();});
        var format=Defaults.AudioStorageFormat;
        var output=Path.Combine(directory,hash+AudioMaintenance.Extension(format));
        if(!File.Exists(output)){
            var staging=Path.Combine(directory,Guid.NewGuid().ToString("N")+".partial"+Path.GetExtension(output));
            var decoded=staging+".wav";
            try{
                if(cri){
                    using var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(3));
                    await AudioMaintenance.DecodeLocalCriAudioAsync(Paths.VgmstreamExe,Paths.FfmpegExe,path,format=="wav"?staging:decoded,timeout.Token);
                    if(format!="wav")await AudioMaintenance.Transcode(Paths.FfmpegExe,decoded,staging,format,timeout.Token);
                }
                else if(extension==Path.GetExtension(output))await Task.Run(()=>File.Copy(path,staging));
                else await AudioMaintenance.Transcode(Paths.FfmpegExe,path,staging,format,CancellationToken.None);
                File.Move(staging,output);
            }finally{if(cri)File.Delete(decoded);File.Delete(staging);}
        }
        await File.WriteAllTextAsync(output+".name",Path.GetFileName(path));
        if(useAsDefault)SetDefaultMusic(MusicUrl(output));
        SendLibraryState();
        Settings?.PostMessage(new{type="audio.music.saved",useAsDefault});
        }finally{_importingMusic=false;Settings?.PostMessage(new{type="audio.music.ready"});}
    }
    private static string MusicUrl(string file)=>"https://index.local/data/audio/"+Uri.EscapeDataString(Path.GetFileName(file));
    internal string DefaultMusic()=>MusicFiles().Select(MusicUrl).FirstOrDefault(file=>file==Defaults.BackgroundMusic)??"";
    private void SetDefaultMusic(string file,bool reload=false)
    {
        if(!string.IsNullOrEmpty(file)&&!MusicFiles().Any(path=>MusicUrl(path)==file))throw new InvalidDataException("背景音乐文件不存在");
        var previous=Defaults.BackgroundMusic;
        Defaults.BackgroundMusic=file;
        try{OnlineService.Write(DefaultsFile,Defaults);}
        catch{Defaults.BackgroundMusic=previous;throw;}
        _defaultMusicRevision++;
        SendDefaultMusic(file,reload);
    }

    private void SendDefaultMusic(string file,bool reload=false)=>
        SendLive2D(new{type="runtime.command",command="set.defaultMusic",value=new{file,reload}});

    private void SendMusicDownloadOptions()=>Settings?.PostMessage(new{type="audio.music.download.options",options=Online.MusicDownloadOptions()});

    private void SendMusicDownloadProgress()=>Settings?.PostMessage(new
    {
        type="audio.music.download.progress",progress=_musicProgress,error=_musicDownloadError,
        requested=_musicRequestedServer,force=_musicForce,applied=_musicApplied,reused=_musicReused
    });

    private async Task DownloadBackgroundMusicAsync(JsonElement value)
    {
        if(_downloadingMusic)return;
        _downloadingMusic=true;
        _musicProgress=null;
        _musicDownloadError=null;
        _musicApplied=false;
        _musicReused=false;
        var previousRevision=_defaultMusicRevision;
        var previousDefault=Defaults.BackgroundMusic;
        try
        {
            if(value.ValueKind!=JsonValueKind.Object)throw new InvalidDataException("下载服务器无效");
            _musicRequestedServer=value.GetProperty("server").GetString()??"";
            _musicForce=value.TryGetProperty("force",out var refresh)&&refresh.ValueKind==JsonValueKind.True;
            var previousCopies=_musicForce?Online.InstalledMusicCopies()
                .Where(copy=>copy.Server==_musicRequestedServer||MusicUrl(copy.Path)==previousDefault)
                .Select(copy=>copy.Path).Distinct().ToArray():[];
            using var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(3));
            var result=await Online.DownloadMusicAsync(_musicRequestedServer,_musicForce,progress=>
            {
                _musicProgress=progress;
                SendMusicDownloadProgress();
            },timeout.Token);
            if(_defaultMusicRevision==previousRevision&&Defaults.BackgroundMusic==previousDefault)
            {
                SetDefaultMusic(MusicUrl(result.Path),reload:!result.Reused);
                _musicApplied=true;
                foreach(var oldPath in previousCopies.Where(path=>path!=result.Path))
                {
                    if(!await RemoveReplacedMusicAsync(oldPath))
                        _musicDownloadError="新音乐已应用，旧音乐文件暂时无法删除。";
                }
            }
            _musicReused=result.Reused;
            _musicProgress=new("completed",result.Server,result.Bytes,result.Bytes);
            SendLibraryState();
        }
        catch(Exception error)
        {
            _musicDownloadError=error is OperationCanceledException?"音乐下载超时，请重试。":error.Message;
            _musicProgress=new("failed",_musicProgress?.Server??_musicRequestedServer);
        }
        finally
        {
            _downloadingMusic=false;
            SendMusicDownloadOptions();
            SendMusicDownloadProgress();
        }
    }

    private async Task<bool> RemoveReplacedMusicAsync(string path)
    {
        var url=MusicUrl(path);
        for(var attempt=0;;attempt++)
        {
            try
            {
                if(Defaults.BackgroundMusic==url||Library.ReferencesBackgroundMusic(url))return true;
                if(File.Exists(path+".name")&&File.ReadAllText(path+".name")!=OnlineService.MusicTitle)return true;
                Online.RemoveMusicCopy(path);
                return true;
            }
            catch(Exception error)when(error is IOException or UnauthorizedAccessException)
            {
                if(attempt==4){LogHostError("music-cleanup",error);return false;}
                await Task.Delay(250);
            }
        }
    }

    private IEnumerable<string> MusicFiles()
    {
        var directory=Path.Combine(Paths.DataDirectory,"data","audio");
        return Directory.Exists(directory)?Directory.EnumerateFiles(directory).Where(file=>
            System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(file),@"^[a-f0-9]{64}\.(ogg|wav|mp3|m4a|flac)$")):[];
    }
    private object[] LocalMusic()
    {
        var downloads=Online.InstalledMusicCopies().Select(copy=>copy.Path).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return MusicFiles().Select(file=>(object)new{
            file=MusicUrl(file),
            name=File.Exists(file+".name")?File.ReadAllText(file+".name"):Path.GetFileName(file),
            downloaded=downloads.Contains(file)
        }).ToArray();
    }
}
