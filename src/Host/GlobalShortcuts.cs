using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace AzurLaneWallpaper;
public sealed class GlobalShortcuts:IDisposable
{
    [DllImport("user32.dll",SetLastError=true)]private static extern bool RegisterHotKey(IntPtr window,int id,uint modifiers,uint key);
    [DllImport("user32.dll")]private static extern bool UnregisterHotKey(IntPtr window,int id);
    private readonly HwndSource _source;
    private readonly Action<string> _invoke;
    private readonly Dictionary<int,string> _registered=new();
    public GlobalShortcuts(Action<string> invoke){_invoke=invoke;_source=new HwndSource(new HwndSourceParameters("ALW shortcuts"){WindowStyle=0,Width=0,Height=0,PositionX=-32000,PositionY=-32000});_source.AddHook(Message);}
    public List<string> Configure(bool enabled,IReadOnlyCollection<string> commands)
    {
        foreach(var id in _registered.Keys)UnregisterHotKey(_source.Handle,id);_registered.Clear();
        var errors=new List<string>();if(!enabled)return errors;
        var definitions=new[]{("pause",(uint)'P'),("screenshot",(uint)'S'),("settings",(uint)'O')};
        for(var index=0;index<definitions.Length;index++){
            var (name,key)=definitions[index];if(!commands.Contains(name))continue;
            var id=index+7000;
            if(RegisterHotKey(_source.Handle,id,0x4000|0x0001|0x0002,key))_registered[id]=name;
            else errors.Add($"Ctrl+Alt+{(char)key} 已被其他程序占用");
        }
        return errors;
    }
    private IntPtr Message(IntPtr window,int message,IntPtr wparam,IntPtr lparam,ref bool handled){if(message==0x0312&&_registered.TryGetValue(wparam.ToInt32(),out var name)){handled=true;_invoke(name);}return IntPtr.Zero;}
    public void Dispose(){foreach(var id in _registered.Keys)UnregisterHotKey(_source.Handle,id);_source.Dispose();}
}
