using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private bool ResetSettings(string command,JsonElement value){if(command!="settings.reset")return false;try{
  var scope=value.GetString();var source=new AppDefaults();
  switch(scope){
   case "defaults":source.UiFontPercent=Defaults.UiFontPercent;source.Naming=Defaults.Naming;source.Personalization=Defaults.Personalization;source.TaskNotifications=Defaults.TaskNotifications;source.WallpaperUseIndicator=Defaults.WallpaperUseIndicator;source.TaskNotificationMode=Defaults.TaskNotificationMode;source.TabOrders=Defaults.TabOrders;Defaults=source;break;
   case "assistance":Defaults.TaskNotifications=true;Defaults.WallpaperUseIndicator=true;Defaults.TaskNotificationMode="active";break;
   case "naming":Defaults.Naming=source.Naming;break;
   case "personalization":Defaults.Personalization=source.Personalization;break;
   default:throw new System.IO.InvalidDataException("此设置页不支持恢复默认");
  }
  ValidateDefaults(Defaults);PublishZoomRange();OnlineService.Write(DefaultsFile,Defaults);Settings?.PostMessage(new{type="defaults.saved",defaults=Defaults});
 }catch(Exception e){Settings?.PostMessage(new{type="defaults.error",error=e.Message});}return true;}
}
