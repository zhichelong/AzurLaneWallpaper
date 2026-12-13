using System.IO;
using System.Text.Json.Nodes;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private JsonNode? _updateHistory;
    private JsonNode UpdateHistory{
        get{
            if(_updateHistory is not null)return _updateHistory;
            var file=Path.Combine(Paths.ApplicationDirectory,"UpdateHistory.json");
            try{_updateHistory=File.Exists(file)?JsonNode.Parse(File.ReadAllText(file)):null;}catch(Exception e){LogHostError("update-history",e);}
            return _updateHistory??=new JsonObject{["entries"]=new JsonArray()};
        }
    }
}
