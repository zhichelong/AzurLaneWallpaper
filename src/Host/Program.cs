using System;
using System.Windows;

namespace AzurLaneWallpaper;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        if (args is ["--download-worker", ..])
            return OnlineService.RunDownloadWorker(args[1..]);

        var options = HostOptions.Parse(args);
        var runtime = new AppRuntime(options);
        var application = new Application
        {
            ShutdownMode = ShutdownMode.OnMainWindowClose
        };
        var window = new Live2DWindow(runtime);
        application.MainWindow = window;
        return application.Run(window);
    }
}
