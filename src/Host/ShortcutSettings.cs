using System.IO;
using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed partial class AppRuntime
{
    private GlobalShortcuts? _shortcuts;
    public bool ShortcutsEnabled{get;private set;}
    public string[] ShortcutCommands{get;private set;}={"pause","screenshot","settings"};
    public List<string> ShortcutErrors{get;private set;}=new();
    private void InitializeShortcuts(){
        try{var file=Path.Combine(Paths.DataDirectory,"shortcuts.json");if(File.Exists(file)){using var doc=JsonDocument.Parse(File.ReadAllText(file));ShortcutsEnabled=doc.RootElement.GetProperty("enabled").GetBoolean();ShortcutCommands=doc.RootElement.GetProperty("commands").EnumerateArray().Select(x=>x.GetString()!).ToArray();}}catch(Exception e)when(e is JsonException or IOException or InvalidOperationException or KeyNotFoundException){ShortcutsEnabled=false;}
        _shortcuts=new GlobalShortcuts(async command=>{
            if(command=="settings")OpenSettings();
            else if(command=="pause")SendLive2D(new{type="runtime.command",command="toggle.paused"});
            else if(command=="screenshot")
            {
                if(CurrentItem?.Kind=="picture")
                {
                    try{await QueueExport(JsonSerializer.SerializeToElement(new{resolution="native",format="png"}),false);}
                    catch(Exception error){LogHostError("picture-screenshot",error);Settings?.PostMessage(new{type="export.error",error=error.Message});}
                }
                else SendLive2D(new{type="runtime.command",command="export.screenshot",value=new{resolution="native"}});
            }
        });ShortcutErrors=_shortcuts.Configure(ShortcutsEnabled,ShortcutCommands);
    }
}
