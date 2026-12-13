using System.IO;
using System.Security.Cryptography;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private async Task ImportBackgroundAudioAsync(string? path)
    {
        if(string.IsNullOrWhiteSpace(path)){
            var dialog=new Microsoft.Win32.OpenFileDialog{Title=NativeText("选择本地背景音乐","Choose background music","BGM を選択"),Filter=NativeText("音频","Audio","音声")+"|*.mp3;*.wav;*.ogg;*.m4a;*.aac;*.flac;*.opus"};
            if(dialog.ShowDialog(Settings)!=true)return;path=dialog.FileName;
        }
        var extension=Path.GetExtension(path).ToLowerInvariant();
        if(!AudioMaintenance.Extensions.Contains(extension))throw new InvalidDataException("音频类型不支持");
        var directory=Path.Combine(Paths.DataDirectory,"data","audio");Directory.CreateDirectory(directory);
        var hash=await Task.Run(()=>{using var stream=File.OpenRead(path);return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();});
        var output=Path.Combine(directory,hash+AudioMaintenance.Extension(Defaults.AudioStorageFormat));
        if(!File.Exists(output)){
            if(extension==AudioMaintenance.Extension(Defaults.AudioStorageFormat))await Task.Run(()=>File.Copy(path,output));
            else try{await AudioMaintenance.Transcode(Paths.FfmpegExe,path,output,Defaults.AudioStorageFormat,CancellationToken.None);}catch{if(File.Exists(output))File.Delete(output);throw;}
        }
        await File.WriteAllTextAsync(output+".name",Path.GetFileName(path));
        SendLibraryState();
    }
    private object[] LocalMusic()
    {
        var directory=Path.Combine(Paths.DataDirectory,"data","audio");
        if(!Directory.Exists(directory))return Array.Empty<object>();
        return Directory.GetFiles(directory).Where(file=>!file.EndsWith(".name")).Select(file=>(object)new{file="https://index.local/data/audio/"+Uri.EscapeDataString(Path.GetFileName(file)),name=File.Exists(file+".name")?File.ReadAllText(file+".name"):Path.GetFileName(file)}).ToArray();
    }
}
