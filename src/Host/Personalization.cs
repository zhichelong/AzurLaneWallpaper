namespace AzurLaneWallpaper;
public sealed class BackgroundStyle
{
 public string Mode{get;set;}="default";public string Method{get;set;}="palette";public int Blur{get;set;}=24;public double Brightness{get;set;}=.35;
}
public sealed class PersonalizationOptions
{
 public BackgroundStyle Background{get;set;}=new();public BackgroundStyle Cards{get;set;}=new(){Blur=12,Brightness=.35};
 public bool ThumbnailBackground{get;set;}
 public string ProgressMode{get;set;}="default";public string ProgressColor{get;set;}="#60cdff";public string ProgressColor2{get;set;}="#a67bff";
 public static void Validate(PersonalizationOptions p){foreach(var b in new[]{p.Background,p.Cards})if(b.Mode is not ("default" or "wallpaper")||b.Method is not ("palette" or "image" or "image-palette")||b.Blur<0||b.Blur>100||!double.IsFinite(b.Brightness)||b.Brightness<.05||b.Brightness>1.5)throw new System.IO.InvalidDataException("个性化背景参数无效");if(p.ProgressMode is not ("default" or "solid" or "gradient" or "animated")||!System.Text.RegularExpressions.Regex.IsMatch(p.ProgressColor,@"^#[0-9a-fA-F]{6}$")||!System.Text.RegularExpressions.Regex.IsMatch(p.ProgressColor2,@"^#[0-9a-fA-F]{6}$"))throw new System.IO.InvalidDataException("进度条颜色无效");}
}
