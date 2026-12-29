using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media.Imaging;

namespace AzurLaneWallpaper;

internal static class WindowsAppIcon
{
    private static readonly Guid AppModelProperties = new("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
    private static readonly Guid ShellLinkClass = new("00021401-0000-0000-C000-000000000046");
    private static readonly Dictionary<string, BitmapFrame> Images = new(StringComparer.OrdinalIgnoreCase);

    internal static void Apply(Window window, string iconFile, string launcher, string appId)
    {
        if (!Images.TryGetValue(iconFile, out var image))
            Images[iconFile] = image = BitmapFrame.Create(new Uri(iconFile), BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        window.Icon = image;
        if (!window.ShowInTaskbar) return;
        var handle = new WindowInteropHelper(window).Handle;
        if (handle == IntPtr.Zero) return;
        var iid = typeof(IPropertyStore).GUID;
        Marshal.ThrowExceptionForHR(SHGetPropertyStoreForWindow(handle, ref iid, out var store));
        try
        {
            Set(store, 2, $"\"{launcher}\"");
            Set(store, 3, iconFile + ",0");
            Set(store, 4, "AzurLane Wallpaper");
            Set(store, 5, appId);
        }
        finally { Marshal.ReleaseComObject(store); }
    }

    internal static bool WriteShortcut(string shortcut, string launcher, string host, string iconFile, string appId, bool create)
    {
        if (!Path.GetExtension(shortcut).Equals(".lnk", StringComparison.OrdinalIgnoreCase) || !ManagedResourceMerge.HasPlainAncestors(shortcut))
            throw new IOException("快捷方式路径无效。");
        var link = Activator.CreateInstance(Type.GetTypeFromCLSID(ShellLinkClass, throwOnError: true)!)!;
        try
        {
            var shell = (IShellLink)link;
            var file = (IPersistFile)link;
            if (File.Exists(shortcut))
            {
                file.Load(shortcut, 2); // STGM_READWRITE allows IPropertyStore to update the shortcut.
                var target = new StringBuilder(32768);
                shell.GetPath(target, target.Capacity, IntPtr.Zero, 0);
                var targetPath = target.ToString();
                if (targetPath.Length == 0) return false;
                targetPath = Path.GetFullPath(targetPath);
                if (!targetPath.Equals(launcher, StringComparison.OrdinalIgnoreCase) && !targetPath.Equals(host, StringComparison.OrdinalIgnoreCase)) return false;
            }
            else
            {
                if (!create) return false;
                shell.SetPath(launcher);
                shell.SetWorkingDirectory(Path.GetDirectoryName(launcher)!);
                shell.SetDescription("AzurLane Wallpaper");
            }
            shell.SetIconLocation(iconFile, 0);
            var store = (IPropertyStore)link;
            Set(store, 5, appId);
            store.Commit();
            var staging = Path.Combine(Path.GetDirectoryName(shortcut)!, $".alw-{Guid.NewGuid():N}.lnk");
            try
            {
                file.Save(staging, false);
                File.Move(staging, shortcut, overwrite: true);
            }
            finally { File.Delete(staging); }
            SHChangeNotify(0x2000, 0x0005, shortcut, IntPtr.Zero); // SHCNE_UPDATEITEM, SHCNF_PATHW
            return true;
        }
        finally { Marshal.ReleaseComObject(link); }
    }

    private static void Set(IPropertyStore store, int id, string text)
    {
        var key = new PropertyKey { Format = AppModelProperties, Id = id };
        var value = new PropertyValue { Type = 31, Text = Marshal.StringToCoTaskMemUni(text) }; // VT_LPWSTR
        try { store.SetValue(ref key, ref value); }
        finally { Marshal.FreeCoTaskMem(value.Text); }
    }

    [DllImport("shell32.dll")]
    private static extern int SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern void SHChangeNotify(int eventId, uint flags, string item, IntPtr unused);

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PropertyKey { public Guid Format; public int Id; }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    private struct PropertyValue
    {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Text;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropertyValue value);
        void SetValue(ref PropertyKey key, ref PropertyValue value);
        void Commit();
    }

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLink
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int length, IntPtr data, uint flags);
        void GetIDList(out IntPtr pidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int length);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int length);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string path);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int length);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string text);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int length, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void Resolve(IntPtr hwnd, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
    }
}
