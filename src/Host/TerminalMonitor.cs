using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace AzurLaneWallpaper;

internal sealed class TerminalMonitor
{
    private readonly Dictionary<int, (long Started, double Cpu)> _previous = [];
    private long _lastSample;
    private (ulong Idle, ulong Kernel, ulong User)? _systemCpu;

    public object Sample()
    {
        var timestamp=Stopwatch.GetTimestamp();
        var seconds=_lastSample==0?0:Stopwatch.GetElapsedTime(_lastSample,timestamp).TotalSeconds;
        var readings=new List<object>();
        var observed=new HashSet<int>();
        foreach(var pid in ProcessTree(Environment.ProcessId))
        {
            try
            {
                using var process=Process.GetProcessById(pid);
                var started=process.StartTime.ToUniversalTime().Ticks;
                var time=process.TotalProcessorTime.TotalSeconds;
                var cpu=seconds>0&&_previous.TryGetValue(pid,out var past)&&past.Started==started
                    ? Math.Clamp((time-past.Cpu)*100/(seconds*Environment.ProcessorCount),0,100) : (double?)null;
                readings.Add(new { pid, name=process.ProcessName, cpu, memory=process.WorkingSet64, privateBytes=process.PrivateMemorySize64 });
                _previous[pid]=(started,time);
                observed.Add(pid);
            }
            catch(Exception error)when(error is InvalidOperationException or ArgumentException or System.ComponentModel.Win32Exception){}
        }
        foreach(var pid in _previous.Keys.Where(pid=>!observed.Contains(pid)).ToArray())_previous.Remove(pid);
        _lastSample=timestamp;

        double? systemCpu=null;
        if(GetSystemTimes(out var idle,out var kernel,out var user))
        {
            if(_systemCpu is {} previous&&kernel+user>previous.Kernel+previous.User)
                systemCpu=Math.Clamp(100d*(1-(double)(idle-previous.Idle)/(kernel+user-previous.Kernel-previous.User)),0,100);
            _systemCpu=(idle,kernel,user);
        }
        var memory=new MemoryStatus { Length=(uint)Marshal.SizeOf<MemoryStatus>() };
        var available=GlobalMemoryStatusEx(ref memory);
        return new { at=DateTimeOffset.Now, systemCpu, totalMemory=available?(ulong?)memory.Total:null,
            availableMemory=available?(ulong?)memory.Available:null,
            gpuDedicatedBytes=DedicatedGpuUsage(), processes=readings };
    }

    private static HashSet<int> ProcessTree(int root)
    {
        var result=new HashSet<int>{root};
        using var snapshot=CreateToolhelp32Snapshot(2,0);
        if(snapshot.IsInvalid)return result;
        var entry=new ProcessEntry { Size=(uint)Marshal.SizeOf<ProcessEntry>() };
        var children=new Dictionary<int,List<int>>();
        for(var more=Process32First(snapshot,ref entry);more;more=Process32Next(snapshot,ref entry))
        {
            if(!children.TryGetValue(entry.Parent,out var list))children[entry.Parent]=list=[];
            list.Add(entry.Id);
        }
        var pending=new Queue<int>();pending.Enqueue(root);
        while(pending.TryDequeue(out var pid))
            if(children.TryGetValue(pid,out var list))
                foreach(var child in list)if(result.Add(child))pending.Enqueue(child);
        return result;
    }

    // Windows WDDM counters report bytes in use on each adapter. Missing
    // counters are represented by null, including GPUs without WDDM telemetry.
    private static long? DedicatedGpuUsage()
    {
        if(PdhOpenQuery(null,IntPtr.Zero,out var query)!=0)return null;
        try
        {
            if(PdhAddEnglishCounter(query,@"\GPU Adapter Memory(*)\Dedicated Usage",IntPtr.Zero,out var counter)!=0||
                PdhCollectQueryData(query)!=0)return null;
            uint size=0,count=0;
            const uint moreData=0x800007d2, large=0x400;
            if(PdhGetFormattedCounterArray(counter,large,ref size,ref count,IntPtr.Zero)!=moreData||size==0||size>1024*1024)return null;
            var buffer=Marshal.AllocHGlobal((int)size);
            try
            {
                if(PdhGetFormattedCounterArray(counter,large,ref size,ref count,buffer)!=0)return null;
                long total=0;var valid=false;
                for(int index=0;index<count;index++)
                {
                    var item=Marshal.PtrToStructure<CounterItem>(IntPtr.Add(buffer,index*Marshal.SizeOf<CounterItem>()));
                    if(item.Status is 0 or 1)
                    {
                        total+=item.Value;valid=true;
                    }
                }
                return valid?total:null;
            }
            finally{Marshal.FreeHGlobal(buffer);}
        }
        finally{PdhCloseQuery(query);}
    }

    [StructLayout(LayoutKind.Sequential)] private struct MemoryStatus
    {
        public uint Length, Load;
        public ulong Total, Available, Page, AvailablePage, Virtual, AvailableVirtual, Extended;
    }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] private struct ProcessEntry
    {
        public uint Size, Usage;
        public int Id;
        public IntPtr Heap;
        public uint Module, Threads;
        public int Parent, Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string Name;
    }
    [StructLayout(LayoutKind.Sequential)] private struct CounterItem
    {
        public IntPtr Name;
        public uint Status;
        public long Value;
    }

    [DllImport("kernel32.dll")] private static extern bool GlobalMemoryStatusEx(ref MemoryStatus value);
    [DllImport("kernel32.dll")] private static extern bool GetSystemTimes(out ulong idle,out ulong kernel,out ulong user);
    [DllImport("kernel32.dll",SetLastError=true)] private static extern SafeFileHandle CreateToolhelp32Snapshot(uint flags,uint pid);
    [DllImport("kernel32.dll",EntryPoint="Process32FirstW")] private static extern bool Process32First(SafeFileHandle snapshot,ref ProcessEntry value);
    [DllImport("kernel32.dll",EntryPoint="Process32NextW")] private static extern bool Process32Next(SafeFileHandle snapshot,ref ProcessEntry value);
    [DllImport("pdh.dll",EntryPoint="PdhOpenQueryW",CharSet=CharSet.Unicode)] private static extern uint PdhOpenQuery(string? source,IntPtr user,out IntPtr query);
    [DllImport("pdh.dll",EntryPoint="PdhAddEnglishCounterW",CharSet=CharSet.Unicode)] private static extern uint PdhAddEnglishCounter(IntPtr query,string path,IntPtr user,out IntPtr counter);
    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll",EntryPoint="PdhGetFormattedCounterArrayW")] private static extern uint PdhGetFormattedCounterArray(IntPtr counter,uint format,ref uint size,ref uint count,IntPtr entries);
    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}

public sealed partial class AppRuntime
{
    private readonly TerminalMonitor _terminalMonitor=new();
    private bool _terminalSampling;

    private async Task ReadTerminalAsync()
    {
        if(_terminalSampling||Settings is not {} window)return;
        _terminalSampling=true;
        try
        {
            var snapshot=await Task.Run(_terminalMonitor.Sample);
            if(Settings==window)window.PostMessage(new{type="terminal.snapshot",snapshot});
        }
        catch(Exception error)
        {
            if(Settings==window)window.PostMessage(new{type="terminal.snapshot",error=error.Message});
        }
        finally{_terminalSampling=false;}
    }
}
