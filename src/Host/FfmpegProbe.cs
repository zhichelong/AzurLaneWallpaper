using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;

namespace AzurLaneWallpaper;

public sealed record RuntimeProbeResult(
    string FfmpegPath,
    string FfprobePath,
    bool FfmpegExists,
    bool FfprobeExists,
    bool FfmpegOk,
    bool FfprobeOk,
    string FfmpegVersion,
    string FfprobeVersion);

public static class FfmpegProbe
{
    public static async Task<RuntimeProbeResult> ProbeAsync(PathManager paths)
    {
        var ffmpegOk = await ProbeExecutableAsync(paths.FfmpegExe).ConfigureAwait(false);
        var ffprobeOk = await ProbeExecutableAsync(paths.FfprobeExe).ConfigureAwait(false);
        return new RuntimeProbeResult(
            paths.FfmpegExe,
            paths.FfprobeExe,
            File.Exists(paths.FfmpegExe),
            File.Exists(paths.FfprobeExe),
            ffmpegOk.ok,
            ffprobeOk.ok,
            ffmpegOk.version,
            ffprobeOk.version);
    }

    private static async Task<(bool ok, string version)> ProbeExecutableAsync(string executable)
    {
        if (!File.Exists(executable)) return (false, "missing");
        try
        {
            var start = new ProcessStartInfo
            {
                FileName = executable,
                Arguments = "-version",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                WorkingDirectory = Path.GetDirectoryName(executable) ?? Environment.CurrentDirectory
            };
            using var process = Process.Start(start);
            if (process is null) return (false, "failed to start");
            var output = process.StandardOutput.ReadLineAsync();
            var error = process.StandardError.ReadToEndAsync();
            var exitTask = process.WaitForExitAsync();
            var completed = await Task.WhenAny(exitTask, Task.Delay(TimeSpan.FromSeconds(5))).ConfigureAwait(false);
            if (completed != exitTask)
            {
                try { process.Kill(true); } catch { }
                return (false, "timeout");
            }
            var line = (await output.ConfigureAwait(false)) ?? string.Empty;
            _ = await error.ConfigureAwait(false);
            return (process.ExitCode == 0, string.IsNullOrWhiteSpace(line) ? "unknown" : line.Trim());
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }
}
