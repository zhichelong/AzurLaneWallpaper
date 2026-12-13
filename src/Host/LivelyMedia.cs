using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace AzurLaneWallpaper;

public sealed partial class LivelyIntegration
{
    // Lively's published WallpaperType enum: video=7, picture=11.
    public async Task<ProcessStartInfo> MediaStartInfoAsync(string mediaFile,string itemId,string title,string description,string version,string author,string thumbnail,object source,CancellationToken token=default)
    {
        var start=OpenStartInfo();
        if(Status.Code!="ready")throw new InvalidOperationException("请先启动 Lively 完成初始化，并在设置中刷新检测");
        var extension=Path.GetExtension(mediaFile).ToLowerInvariant();
        var type=extension==".mp4"?7:new[]{".png",".jpg",".jpeg",".webp"}.Contains(extension)?11:throw new InvalidDataException("Lively 只接收生成的图片或 MP4 视频");
        if(!File.Exists(mediaFile)||new FileInfo(mediaFile).Length==0)throw new FileNotFoundException("生成的壁纸文件不存在",mediaFile);
        if(string.IsNullOrWhiteSpace(itemId)||itemId!=Path.GetFileName(itemId)||itemId.IndexOfAny(Path.GetInvalidFileNameChars())>=0)throw new InvalidDataException("壁纸编号无效");
        var library=ReadLibrary(Status.SettingsFile!);
        var key="alw_media_"+itemId+"_"+Guid.NewGuid().ToString("N")[..10];
        var parent=Path.Combine(library,"wallpapers");Directory.CreateDirectory(parent);
        var temporary=Path.Combine(parent,"."+key);var registration=Path.Combine(parent,key);Directory.CreateDirectory(temporary);
        try
        {
            async Task Copy(string from,string name){await using var input=new FileStream(from,FileMode.Open,FileAccess.Read,FileShare.Read,131072,true);await using var output=new FileStream(Path.Combine(temporary,name),FileMode.CreateNew,FileAccess.Write,FileShare.None,131072,true);await input.CopyToAsync(output,token);}
            var file="wallpaper"+extension;await Copy(mediaFile,file);
            await Copy(thumbnail,"thumbnail.png");
            if(File.Exists(Path.ChangeExtension(mediaFile,"json")))await Copy(Path.ChangeExtension(mediaFile,"json"),"Export.json");
            var metadata=new{AppVersion=version,Title=title,Thumbnail="thumbnail.png",Preview=(string?)null,Desc=description,Author=author,License="Game artwork belongs to its respective rights holders.",Contact=(string?)null,Type=type,FileName=file,Arguments=(string?)null,IsAbsolutePath=false,Tags=new[]{"Azur Lane",type==7?"Video":"Picture"},Version=1};
            var options=new JsonSerializerOptions{WriteIndented=true};
            await File.WriteAllTextAsync(Path.Combine(temporary,"Source.json"),JsonSerializer.Serialize(source,options),token);
            await File.WriteAllTextAsync(Path.Combine(temporary,"LivelyInfo.json"),JsonSerializer.Serialize(metadata,options),token);
            token.ThrowIfCancellationRequested();Directory.Move(temporary,registration);
            var receipt=Path.Combine(_dataDirectory,"lively",itemId,key+".json");Directory.CreateDirectory(Path.GetDirectoryName(receipt)!);
            await File.WriteAllTextAsync(receipt,JsonSerializer.Serialize(new{registration,mediaFile,createdAt=DateTimeOffset.Now},options),CancellationToken.None);
            start.ArgumentList.Add("setwp");start.ArgumentList.Add("--file");start.ArgumentList.Add(registration);return start;
        }
        catch{if(Directory.Exists(temporary))Directory.Delete(temporary,true);throw;}
    }

    // The portable launcher owns its rendering workers. Lively must outlive that job.
    public static void Launch(ProcessStartInfo start)
    {
        static string Quote(string text){var b=new StringBuilder("\"");var slash=0;foreach(var c in text){if(c=='\\'){slash++;continue;}if(c=='\"'){b.Append('\\',slash*2+1);b.Append(c);}else{b.Append('\\',slash);b.Append(c);}slash=0;}b.Append('\\',slash*2);return b.Append('"').ToString();}
        var command=new StringBuilder(Quote(start.FileName)+" "+string.Join(" ",start.ArgumentList.Select(Quote)));
        var startup=new StartupInfo{cb=Marshal.SizeOf<StartupInfo>(),dwFlags=1,wShowWindow=0};
        if(!CreateProcess(start.FileName,command,IntPtr.Zero,IntPtr.Zero,false,0x01000000|0x08000000,IntPtr.Zero,start.WorkingDirectory,ref startup,out var process))throw new Win32Exception(Marshal.GetLastWin32Error(),"无法独立启动 Lively；请先打开 Lively 后重试");
        CloseHandle(process.hThread);CloseHandle(process.hProcess);
    }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]struct StartupInfo{public int cb;public string? lpReserved,lpDesktop,lpTitle;public int dwX,dwY,dwXSize,dwYSize,dwXCountChars,dwYCountChars,dwFillAttribute,dwFlags;public short wShowWindow,cbReserved2;public IntPtr lpReserved2,hStdInput,hStdOutput,hStdError;}
    [StructLayout(LayoutKind.Sequential)]struct ProcessInfo{public IntPtr hProcess,hThread;public int processId,threadId;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CreateProcess(string application,StringBuilder command,IntPtr processAttributes,IntPtr threadAttributes,bool inheritHandles,int flags,IntPtr environment,string directory,ref StartupInfo startup,out ProcessInfo process);
    [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
}
