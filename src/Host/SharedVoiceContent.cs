using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal static class SharedVoiceContent
{
    internal static string TrackReference(string character, string fingerprint, string extension) =>
        SharedDownloadAudio.UrlPrefix + character + "/tracks/" + fingerprint + extension;

    // The WAV stream includes sample rate and channel layout as well as PCM.
    // Strip container metadata so server tags and Ogg stream IDs do not affect it.
    internal static async Task<string> FingerprintAsync(string path, string bytesHash, string? ffmpeg, CancellationToken token)
    {
        if (ffmpeg is null || !File.Exists(ffmpeg)) return bytesHash;
        var start = new ProcessStartInfo(ffmpeg)
        {
            UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true
        };
        foreach (var arg in new[] { "-hide_banner","-v","error","-xerror","-nostdin","-protocol_whitelist","file",
            "-i",path,"-map","0:a:0","-map_metadata","-1","-c:a","pcm_s32le","-fflags","+bitexact","-f","wav","pipe:1" })
            start.ArgumentList.Add(arg);
        using var process=Process.Start(start) ?? throw new IOException("无法启动音频校验器。");
        var errors=process.StandardError.ReadToEndAsync(token);
        try
        {
            var hash=await SHA256.HashDataAsync(process.StandardOutput.BaseStream,token);
            await process.WaitForExitAsync(token);
            var diagnostic=await errors;
            return process.ExitCode==0 && diagnostic.Length==0 ? Convert.ToHexString(hash).ToLowerInvariant() : bytesHash;
        }
        catch
        {
            if (!process.HasExited) process.Kill();
            throw;
        }
    }

    internal static void PointReceiptTo(JsonObject receipt, string reference, string path, string hash)
    {
        if ((string?)receipt["sha256"] is {} previous && previous!=hash && receipt["originalStoredSha256"] is null)
            receipt["originalStoredSha256"]=previous;
        receipt["sha256"]=hash;
        receipt["bytes"]=new FileInfo(path).Length;
        receipt["sharedFile"]=reference;
    }
}
