using System;
using System.Windows;

namespace AzurLaneWallpaper;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        var options = HostOptions.Parse(args);
        var runtime = new AppRuntime(options);
        var application = new Application
        {
            ShutdownMode = ShutdownMode.OnMainWindowClose
        };
        var window = new Live2DWindow(runtime);
        application.MainWindow = window;
        application.Run(window);
    }
}
