using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

public sealed record OfficialMusicEndpoint(string GateHost,int GatePort,string[] Cdns);

public sealed partial class OnlineService
{
    private const string OfficialMusicResource="cue/bgm-main.b";
    // cs_10800 { state: 21, platform: "0" }: 7-byte command header + 5-byte protobuf.
    private static readonly byte[] OfficialAzlVersionRequest=[0x00,0x0a,0x00,0x2a,0x30,0x00,0x00,0x08,0x15,0x12,0x01,0x30];
    private static readonly Regex OfficialAzlVersionPattern=new(@"\$azhash(?:\$[0-9A-Za-z.]+)+",RegexOptions.Compiled|RegexOptions.CultureInvariant);
    private static readonly Regex OfficialMd5Pattern=new(@"\A[0-9a-fA-F]{32}\z",RegexOptions.Compiled|RegexOptions.CultureInvariant);

    public Dictionary<string,OfficialMusicEndpoint> OfficialMusicEndpoints {get;set;}=CreateOfficialMusicEndpoints();
    public static Dictionary<string,OfficialMusicEndpoint> CreateOfficialMusicEndpoints()=>new()
    {
        ["JP"]=new("blhxjploginapi.azurlane.jp",80,["https://blhxstatic.yo-star.com"]),
        ["EN"]=new("blhxusgate.yo-star.com",80,["https://blhxusstatic.yo-star.com"]),
        ["CN"]=new("line1-login-bili-blhx.bilibiligame.net",80,["https://line3-patch-blhx.bilibiligame.net","https://line1-patch-blhx.bilibiligame.net","https://line4-patch-blhx.biligame.net"])
    };

    private async Task<IReadOnlyList<MusicSource>> ResolveOfficialMusicSourcesAsync(string server,CancellationToken token)
    {
        if(!OfficialMusicEndpoints.TryGetValue(server,out var endpoint)||endpoint.Cdns.Length==0)
            throw new InvalidDataException("没有该服务器的官方音乐来源配置。");
        if(string.IsNullOrWhiteSpace(endpoint.GateHost)||endpoint.GatePort is <=0 or >65535)
            throw new InvalidDataException("官方音乐版本服务器配置无效。");
        var cdns=endpoint.Cdns.Select(ValidateOfficialMusicCdn).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if(cdns.Length==0)throw new InvalidDataException("官方音乐 CDN 配置无效。");
        var version=await QueryOfficialAzlVersionAsync(endpoint,token);
        var failures=new List<string>();
        for(var index=0;index<cdns.Length;index++)
        {
            token.ThrowIfCancellationRequested();
            var cdn=cdns[index];
            var manifest=cdn+"/android/hash/"+version;
            try
            {
                var row=await FetchOfficialMusicRowAsync(manifest,token);
                // Prefer the CDN that served the manifest, keeping the other
                // configured CDN hosts as transport alternates for the same row.
                return Enumerable.Range(0,cdns.Length).Select(offset=>cdns[(index+offset)%cdns.Length])
                    .Select(host=>new MusicSource(new Uri(host+"/android/resource/"+row.Md5,UriKind.Absolute),".b",row.Bytes,null,row.Md5,manifest,version)).ToArray();
            }
            catch(Exception error) when(!token.IsCancellationRequested&&(SourceFailure(error)||error is IOException or InvalidDataException))
            {
                failures.Add(cdn+" "+SourceError(error));
            }
        }
        throw new IOException("无法获取官方资源清单："+string.Join("；",failures));
    }

    private static string ValidateOfficialMusicCdn(string text)
    {
        if(!Uri.TryCreate(text,UriKind.Absolute,out var uri)||uri.Scheme!=Uri.UriSchemeHttps||uri.Port!=443||
            string.IsNullOrEmpty(uri.Host)||uri.UserInfo!=""||uri.Query!=""||uri.Fragment!="")
            throw new InvalidDataException("官方音乐 CDN 地址无效。");
        return text.TrimEnd('/');
    }

    private static async Task<string> QueryOfficialAzlVersionAsync(OfficialMusicEndpoint endpoint,CancellationToken token)
    {
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        try
        {
            using var client=new TcpClient();
            await client.ConnectAsync(endpoint.GateHost,endpoint.GatePort,timeout.Token);
            await using var stream=client.GetStream();
            await stream.WriteAsync(OfficialAzlVersionRequest,timeout.Token);
            var data=new MemoryStream();var buffer=new byte[4096];
            while(data.Length<256*1024)
            {
                var read=await stream.ReadAsync(buffer,timeout.Token);
                if(read==0)break;
                data.Write(buffer,0,read);
                if(data.Length>=7)
                {
                    var bytes=data.GetBuffer();
                    var payloadLength=((bytes[0]<<8)|bytes[1])-5;
                    if(payloadLength>=0&&data.Length>=7+payloadLength)break;
                }
            }
            if(data.Length==0)throw new IOException("版本服务器没有返回数据。");
            var match=OfficialAzlVersionPattern.Match(Encoding.Latin1.GetString(data.GetBuffer(),0,(int)data.Length));
            if(!match.Success)throw new IOException("版本服务器响应中没有 AZL 资源清单版本。");
            return match.Value;
        }
        catch(OperationCanceledException) when(!token.IsCancellationRequested){throw new IOException("版本服务器请求超时。");}
        catch(SocketException error){throw new IOException("版本服务器连接失败："+error.Message);}
    }

    private async Task<(long Bytes,string Md5)> FetchOfficialMusicRowAsync(string manifestUrl,CancellationToken token)
    {
        for(var attempt=0;;attempt++)
        {
            try
            {
                using var request=new HttpRequestMessage(HttpMethod.Get,new Uri(manifestUrl,UriKind.Absolute));
                using var response=await _http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token);
                response.EnsureSuccessStatusCode();
                await using var stream=await response.Content.ReadAsStreamAsync(token);
                using var reader=new StreamReader(stream,Encoding.UTF8,true,64*1024);
                long total=0;
                while(await reader.ReadLineAsync(token) is {} line)
                {
                    total+=line.Length+1;
                    if(total>16*1024*1024)throw new InvalidDataException("官方资源清单过大。");
                    if(!line.StartsWith(OfficialMusicResource+",",StringComparison.Ordinal))continue;
                    var columns=line.Split(',');
                    if(columns.Length!=3||columns[0]!=OfficialMusicResource||
                        !long.TryParse(columns[1],NumberStyles.None,CultureInfo.InvariantCulture,out var bytes)||bytes is <=0 or >MaxMusicBytes||
                        !OfficialMd5Pattern.IsMatch(columns[2]))
                        throw new InvalidDataException("官方资源清单中的音乐条目格式无效。");
                    return (bytes,columns[2].ToLowerInvariant());
                }
                throw new InvalidDataException("官方资源清单中没有 "+OfficialMusicResource+"。");
            }
            catch(Exception error) when(!token.IsCancellationRequested&&attempt<2&&(SourceFailure(error)||error is IOException)&&
                error is not HttpRequestException {StatusCode:HttpStatusCode.NotFound or HttpStatusCode.Gone or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden})
            {
                await Task.Delay(500*(attempt+1),token);
            }
        }
    }
}
