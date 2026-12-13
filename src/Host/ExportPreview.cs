using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private async Task QueueVideoPreview(JsonElement input){
  var request=input.TryGetProperty("request",out var r)?r.GetString():null;
  try{
   if(string.IsNullOrWhiteSpace(request))throw new InvalidDataException("预览请求无效");
   var value=JsonNode.Parse(input.GetRawText())!.AsObject();value.Remove("request");value["previewRequest"]=request;
   value["previewResolution"]=value["resolution"]?.DeepClone()??JsonValue.Create(Defaults.VideoResolution);
   value["target"]="file";value["codec"]="libx264";value["preset"]="fast";value["quality"]=20;value["rateMode"]="quality";value["audio"]=false;value["resolution"]="768";value["fps"]=15;
   // Keep the requested duration for framing measurement. Render only a short
   // sample afterwards; the final export still unions the complete timeline.
   value["outputDirectory"]=Path.Combine(Paths.CacheDirectory,"export-previews");value["outputName"]="preview-"+Guid.NewGuid().ToString("N");
   await QueueExport(JsonSerializer.SerializeToElement(value),true);
  }catch(Exception e){Settings?.PostMessage(new{type="export.preview",request,error=e.Message});}
 }
}
