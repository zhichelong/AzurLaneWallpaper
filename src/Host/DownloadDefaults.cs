using System.IO;
namespace AzurLaneWallpaper;
public sealed class DownloadContentDefaults
{
    public bool Voice{get;set;}
    public string[] Languages{get;set;}=[];
}
public sealed class DownloadDefaults
{
    internal static readonly string[] Servers=["JP","EN","CN"];
    public string Server{get;set;}="JP";
    public bool AutoFallback{get;set;}=true;
    public bool PreferOriginalServer{get;set;}
    public string VoiceServer{get;set;}="auto";
    public int VoiceVariant{get;set;}=1;
    public Dictionary<string,DownloadContentDefaults> Contents{get;set;}=new(){["live2d"]=new(){Voice=true,Languages=["CN","JP","EN"]},["spine"]=new(),["picture"]=new()};
    public static void Validate(DownloadDefaults d){
        var servers=Servers;
        if(d is null||!servers.Contains(d.Server)||d.VoiceServer!="auto"&&!servers.Contains(d.VoiceServer)||d.VoiceVariant<1||d.VoiceVariant>100||d.Contents is null||new[]{"live2d","spine","picture"}.Any(k=>!d.Contents.ContainsKey(k)||d.Contents[k]is null||d.Contents[k].Languages is null||d.Contents[k].Languages.Length>3||d.Contents[k].Languages.Any(l=>!servers.Contains(l))||d.Contents[k].Languages.Distinct().Count()!=d.Contents[k].Languages.Length))throw new InvalidDataException("下载默认参数无效");
    }
}
