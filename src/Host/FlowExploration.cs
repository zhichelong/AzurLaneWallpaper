using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Security.Cryptography;
using System.Text;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
 private string FlowFile(string id)=>Path.Combine(Paths.DataDirectory,"data","exploration",id+".json");
 internal JsonObject FlowHistory(LibraryItem item)
 {
  if(item.Kind!="live2d")return new();
  var history=OnlineService.ReadObject(FlowFile(item.Id))??new();
  if(history["visits"]is JsonObject visits)foreach(var row in visits.Select(pair=>pair.Value).OfType<JsonObject>()){
   var image=(string?)row["image"];
   var prefix="https://index.local/cache/flow/"+item.Id+"/";
   if(image is not null&&image.StartsWith(prefix,StringComparison.Ordinal)){
    var filename=image[prefix.Length..];
    if(filename!=Path.GetFileName(filename)||!File.Exists(Path.Combine(Paths.DataDirectory,"cache","flow",item.Id,filename)))row.Remove("image");
   }
  }
  return history;
 }
 private void SaveFlowVisit(JsonElement value)
 {
  if(CurrentItem is not {Kind:"live2d"} item||value.GetProperty("itemId").GetString()!=item.Id)return;
  var node=value.GetProperty("node").GetString();
  if(string.IsNullOrEmpty(node)||node.Length>500)return;
  var history=FlowHistory(item);
  var visits=history["visits"] as JsonObject??new();history["visits"]=null;history["visits"]=visits;
  var visit=visits[node]as JsonObject??new(){["at"]=DateTimeOffset.UtcNow.ToString("O")};
  if(visits[node]is null)visits[node]=visit;
  if(value.TryGetProperty("image",out var image)&&image.GetString()is{} data&&data.StartsWith("data:image/png;base64,")&&data.Length<1_000_000)
  {
   var pixels=Convert.FromBase64String(data[22..]);
   if(pixels.Length>=24&&pixels.AsSpan(0,8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10})&&
      System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(pixels.AsSpan(16,4))==320&&
      System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(pixels.AsSpan(20,4))==180)
   {
    var name=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(node)))[..24]+".png";
    var relative="cache/flow/"+item.Id+"/"+name;
    var path=Path.Combine(Paths.DataDirectory,relative);Directory.CreateDirectory(Path.GetDirectoryName(path)!);File.WriteAllBytes(path,pixels);
    visit["image"]="https://index.local/"+relative;
    SendLive2D(new{type="runtime.command",command="flow.image",value=new{itemId=item.Id,node,image="https://index.local/"+relative}});
   }
  }
  OnlineService.Write(FlowFile(item.Id),history);
 }
 private void SaveFlowEdges(JsonElement value)
 {
  if(CurrentItem is not{Kind:"live2d"}item||value.GetProperty("itemId").GetString()!=item.Id||!value.TryGetProperty("edges",out var edges)||edges.GetArrayLength()>20000)return;
  var history=FlowHistory(item);
  var next=JsonNode.Parse(edges.GetRawText());
  if(JsonNode.DeepEquals(history["edges"],next))return;
  history["edges"]=next;OnlineService.Write(FlowFile(item.Id),history);
 }
}
