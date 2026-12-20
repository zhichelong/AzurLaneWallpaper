namespace AzurLaneWallpaper;
public sealed class BackgroundStyle
{
 public string Mode{get;set;}="default";public string Method{get;set;}="palette";public int Blur{get;set;}=24;public double Brightness{get;set;}=.35;
}
public sealed class CardOutlineOptions
{
 public string Source{get;set;}="off";
 public string Style{get;set;}="gradient";
 public Dictionary<string,string[]> Colors{get;set;}=new();
}
public sealed class PersonalizationOptions
{
 public BackgroundStyle Background{get;set;}=new();public BackgroundStyle Cards{get;set;}=new(){Blur=12,Brightness=.35};
 public bool ThumbnailBackground{get;set;}
 public CardOutlineOptions CardOutline{get;set;}=new();
 public string ProgressMode{get;set;}="default";public string ProgressColor{get;set;}="#60cdff";public string ProgressColor2{get;set;}="#a67bff";
 public string WallpaperUseMode{get;set;}="default";
 public string WallpaperUseColor{get;set;}="#60cdff";
 public string WallpaperUseColor2{get;set;}="#a67bff";
 private static bool ValidColor(string? color)=>System.Text.RegularExpressions.Regex.IsMatch(color??"", @"^#[0-9a-fA-F]{6}$");
 public static void Validate(PersonalizationOptions p){foreach(var b in new[]{p.Background,p.Cards})if(b.Mode is not ("default" or "wallpaper")||b.Method is not ("palette" or "image" or "image-palette")||b.Blur<0||b.Blur>100||!double.IsFinite(b.Brightness)||b.Brightness<.05||b.Brightness>1.5)throw new System.IO.InvalidDataException("个性化背景参数无效");if(p.ProgressMode is not ("default" or "solid" or "gradient" or "animated")||!System.Text.RegularExpressions.Regex.IsMatch(p.ProgressColor,@"^#[0-9a-fA-F]{6}$")||!System.Text.RegularExpressions.Regex.IsMatch(p.ProgressColor2,@"^#[0-9a-fA-F]{6}$"))throw new System.IO.InvalidDataException("进度条颜色无效");
  if(p.WallpaperUseMode is not ("default" or "solid" or "gradient")||!ValidColor(p.WallpaperUseColor)||!ValidColor(p.WallpaperUseColor2))
   throw new System.IO.InvalidDataException("壁纸加载描边颜色无效");
  var outline=p.CardOutline;
  if(outline is null||outline.Source is not ("off" or "rarity" or "palette")||
     outline.Style is not ("solid" or "gradient" or "animated")||outline.Colors is null||
     outline.Colors.Any(entry=>entry.Key is not ("N" or "R" or "SR" or "SSR" or "UR" or "PR" or "DR" or "unknown" or "palette")||
        entry.Value is null||entry.Value.Length is <1 or >8||entry.Value.Any(color=>!ValidColor(color))))
   throw new System.IO.InvalidDataException("卡片描边设置无效");
 }
}
