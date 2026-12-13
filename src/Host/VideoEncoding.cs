using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed class VideoEncoding
{
    public string Mode{get;set;}="quality";
    public int Quality{get;set;}=20;
    public double BitrateMbps{get;set;}=20;
    public string Preset{get;set;}="quality";
    public static VideoEncoding Read(JsonElement options,AppDefaults defaults){
        var value=new VideoEncoding{Mode=options.TryGetProperty("rateMode",out var mode)?mode.GetString()??"":defaults.VideoRateMode,Quality=options.TryGetProperty("quality",out var q)?q.GetInt32():defaults.VideoQuality,BitrateMbps=options.TryGetProperty("bitrateMbps",out var rate)?rate.GetDouble():defaults.VideoBitrateMbps,Preset=options.TryGetProperty("preset",out var preset)?preset.GetString()??"":defaults.VideoPreset};value.Validate();return value;
    }
    public void Validate(){if(!new[]{"quality","bitrate"}.Contains(Mode)||Quality<1||Quality>51||!double.IsFinite(BitrateMbps)||BitrateMbps<1||BitrateMbps>200||!new[]{"fast","balanced","quality"}.Contains(Preset))throw new InvalidDataException("视频质量须为1–51，码率须为1–200Mbps，编码预设无效");}
    public string[] Arguments(string codec){
        var nvenc=codec.EndsWith("_nvenc");var preset=nvenc?Preset=="quality"?"p7":Preset=="fast"?"p3":"p5":Preset=="quality"?"slow":Preset=="fast"?"fast":"medium";
        var args=new List<string>{"-preset",preset};
        if(nvenc)args.AddRange(new[]{"-tune","hq","-rc","vbr"});
        if(Mode=="quality")args.AddRange(nvenc?new[]{"-cq",Quality.ToString(),"-b:v","0"}:new[]{"-crf",Quality.ToString()});
        else{string Number(double n)=>n.ToString("0.###",System.Globalization.CultureInfo.InvariantCulture)+"M";args.AddRange(new[]{"-b:v",Number(BitrateMbps),"-maxrate",Number(BitrateMbps*2),"-bufsize",Number(BitrateMbps*2)});}
        return args.ToArray();
    }
}
