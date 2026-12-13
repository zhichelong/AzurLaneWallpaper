using System.Diagnostics;
using System.IO;
using System.Text.Json;
using Microsoft.Win32;

namespace AzurLaneWallpaper;

public sealed record LivelyStatus(string ConfiguredPath,string? ExecutablePath,string? SettingsFile,string Code);
public sealed partial class LivelyIntegration
{
    private static readonly string[] Names=["Lively.exe","Livelywpf.exe","livelycu.exe"];
    private readonly string _baseDirectory,_dataDirectory,_file;
    private readonly Func<IEnumerable<string>> _discover,_settings;
    public string ConfiguredPath{get;private set;}="";
    public LivelyStatus Status{get;private set;}=new("",null,null,"unchecked");
    public LivelyIntegration(string baseDirectory,string dataDirectory,Func<IEnumerable<string>>? discover=null,Func<IEnumerable<string>>? settings=null)
    {
        _baseDirectory=baseDirectory;_dataDirectory=dataDirectory;_file=Path.Combine(dataDirectory,"external-programs.json");_discover=discover??Discover;_settings=settings??SettingsFiles;
        try{if(File.Exists(_file)){using var doc=JsonDocument.Parse(File.ReadAllText(_file));ConfiguredPath=doc.RootElement.TryGetProperty("livelyPath",out var p)?p.GetString()??"":"";}}catch(Exception e)when(e is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException){}
        Status=new(ConfiguredPath,null,null,"unchecked");
    }
    private string? Executable(string value)
    {
        if(string.IsNullOrWhiteSpace(value))return null;
        try{
            var path=Path.GetFullPath(Environment.ExpandEnvironmentVariables(value.Trim().Trim('"')),_baseDirectory);
            if(Directory.Exists(path))return Names.Select(n=>Path.Combine(path,n)).FirstOrDefault(File.Exists);
            return Names.Contains(Path.GetFileName(path),StringComparer.OrdinalIgnoreCase)&&File.Exists(path)?path:null;
        }catch(Exception e)when(e is ArgumentException or NotSupportedException or IOException or UnauthorizedAccessException){return null;}
    }
    public LivelyStatus Inspect()
    {
        var exe=string.IsNullOrWhiteSpace(ConfiguredPath)?_discover().Select(Executable).FirstOrDefault(p=>p is not null):Executable(ConfiguredPath);
        if(exe is null)return Status=new(ConfiguredPath,null,null,string.IsNullOrWhiteSpace(ConfiguredPath)?"notFound":"invalidPath");
        var candidates=_settings().ToList();
        var store=exe.Contains("WindowsApps",StringComparison.OrdinalIgnoreCase);
        var config=candidates.OrderBy(p=>p.Contains("Packages",StringComparison.OrdinalIgnoreCase)==store?0:1).FirstOrDefault(File.Exists);
        if(config is null)return Status=new(ConfiguredPath,exe,null,"notInitialized");
        try{ReadLibrary(config);return Status=new(ConfiguredPath,exe,config,"ready");}
        catch(Exception e)when(e is IOException or InvalidDataException or JsonException or ArgumentException or InvalidOperationException or UnauthorizedAccessException){return Status=new(ConfiguredPath,exe,config,"invalidSettings");}
    }
    public void Save(string value)
    {
        value=value.Trim().Trim('"');
        if(value.Length>32700||value.Contains('\0'))throw new InvalidDataException("Lively 程序位置无效");
        if(value.Length>0){var exe=Executable(value)??throw new FileNotFoundException("请选择存在的 Lively.exe、Livelywpf.exe 或 livelycu.exe");var boundary=Path.GetFullPath(_baseDirectory).TrimEnd('\\')+'\\';value=exe.StartsWith(boundary,StringComparison.OrdinalIgnoreCase)?Path.GetRelativePath(_baseDirectory,exe):exe;}
        Directory.CreateDirectory(_dataDirectory);var temp=_file+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllText(temp,JsonSerializer.Serialize(new{livelyPath=value}));File.Move(temp,_file,true);ConfiguredPath=value;Inspect();
    }
    private static string ReadLibrary(string file)
    {
        using var config=JsonDocument.Parse(File.ReadAllText(file));
        var path=config.RootElement.TryGetProperty("WallpaperDir",out var root)?root.GetString():null;
        if(string.IsNullOrWhiteSpace(path))throw new InvalidDataException("Lively 壁纸库配置无效");
        return Path.GetFullPath(Environment.ExpandEnvironmentVariables(path),Path.GetDirectoryName(file)!);
    }
    public ProcessStartInfo OpenStartInfo()
    {
        var state=Inspect();if(state.ExecutablePath is null)throw new FileNotFoundException("未找到 Lively，请在设置中指定程序位置或前往官网安装");
        return new(state.ExecutablePath){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Path.GetDirectoryName(state.ExecutablePath)!};
    }
    private IEnumerable<string> Discover()
    {
        var paths=new List<string>();
        foreach(var name in new[]{"Lively","Livelywpf"})foreach(var process in Process.GetProcessesByName(name))using(process)try{if(process.MainModule?.FileName is{} file)paths.Add(file);}catch{}
        foreach(var hive in new[]{RegistryHive.CurrentUser,RegistryHive.LocalMachine})foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})try{
            using var root=RegistryKey.OpenBaseKey(hive,view);
            using(var app=root.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\Lively.exe"))if(app?.GetValue("")is string file)paths.Add(file);
            using var uninstall=root.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall");
            foreach(var key in uninstall?.GetSubKeyNames()??[])using(var entry=uninstall!.OpenSubKey(key)){
                if(entry?.GetValue("DisplayName")is not string label||!label.Contains("Lively Wallpaper",StringComparison.OrdinalIgnoreCase))continue;
                if(entry.GetValue("InstallLocation")is string dir)paths.Add(dir);
                if(entry.GetValue("DisplayIcon")is string icon){var trimmed=icon.Trim();paths.Add(trimmed.StartsWith('"')?trimmed.Split('"')[1]:trimmed.Split(',')[0]);}
            }
        }catch{}
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach(var dir in new[]{Path.Combine(local,"Programs","Lively Wallpaper"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Lively Wallpaper"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Lively Wallpaper"),Path.Combine(local,"Microsoft","WindowsApps"),Path.Combine(_baseDirectory,"Lively Wallpaper")})foreach(var name in Names)paths.Add(Path.Combine(dir,name));
        return paths.Distinct(StringComparer.OrdinalIgnoreCase);
    }
    private static IEnumerable<string> SettingsFiles()
    {
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        yield return Path.Combine(local,"Lively Wallpaper","Settings.json");
        yield return Path.Combine(local,"Packages","12030rocksdanister.LivelyWallpaper_97hta09mmv6hy","LocalCache","Local","Lively Wallpaper","Settings.json");
    }
}
