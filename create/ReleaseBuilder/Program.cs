using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ReleaseBuilder;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length > 0)
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.InputEncoding = Encoding.UTF8;
            try
            {
                string Get(string name, string fallback = "") { var i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : fallback; }
                if (args.Contains("--translate"))
                    Translation.GenerateAsync(Get("--source"), Get("--output"), Get("--language", "en"), Get("--endpoint"), Get("--model"), Environment.GetEnvironmentVariable("ALW_TRANSLATION_API_KEY") ?? "", Console.WriteLine, CancellationToken.None).GetAwaiter().GetResult();
                else
                    Package.BuildAsync(Get("--source", Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../publish"))), Get("--output", Path.Combine(AppContext.BaseDirectory, "output")), int.Parse(Get("--level", "5")), Console.WriteLine, CancellationToken.None).GetAwaiter().GetResult();
                return 0;
            }
            catch (Exception e) { Console.Error.WriteLine(e.Message); File.WriteAllText(Path.Combine(AppContext.BaseDirectory, "last-error.txt"), e.ToString()); return 1; }
        }
        ApplicationConfiguration.Initialize(); Application.Run(new BuilderForm()); return 0;
    }
}

internal static class Package
{
    public static readonly JsonSerializerOptions Json = new() { WriteIndented = true };
    public static async Task<string> BuildAsync(string source, string output, int level, Action<string> log, CancellationToken ct)
    {
        source = Path.GetFullPath(source); output = Path.GetFullPath(output);
        if (!new[] { 0, 1, 3, 5, 7, 9 }.Contains(level)) throw new ArgumentException("压缩等级必须为 0、1、3、5、7 或 9。");
        if (output.Equals(source, StringComparison.OrdinalIgnoreCase) || output.StartsWith(source.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("输出目录须放在发布目录以外。");
        var compressor = Path.Combine(AppContext.BaseDirectory, "tools", "7zr.exe");
        var infoFile = Path.Combine(AppContext.BaseDirectory, "HardCodedInformation.json");
        if (!File.Exists(compressor) || !File.Exists(infoFile)) throw new FileNotFoundException("请保留 create/tools/7zr.exe 和 HardCodedInformation.json。");
        var info = JsonNode.Parse(await File.ReadAllTextAsync(infoFile, ct)) ?? throw new InvalidDataException("发布信息为空");
        var version = (string?)info["version"] ?? throw new InvalidDataException("缺少版本号");
        if (!System.Version.TryParse(version, out _) || version.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) throw new InvalidDataException("版本号无效");
        foreach (var required in new[] { "AzurLaneWallpaper.exe", "dependencies/app/AzurLaneWallpaper.exe", "dependencies/app/AzurLaneWallpaper.dll", "dependencies/app/System.Private.CoreLib.dll", "dependencies/frontend/settings.html", "dependencies/frontend/locales/zh-CN.json", "dependencies/frontend/locales/en.json", "dependencies/frontend/locales/ja.json", "dependencies/tools/FFmpeg/bin/ffmpeg.exe", "dependencies/tools/FFmpeg/bin/ffprobe.exe", "dependencies/tools/Vips/bin/vips.exe", "dependencies/tools/Vgmstream/vgmstream-cli.exe", "dependencies/WebView2/msedgewebview2.exe" })
            if (!File.Exists(Path.Combine(source, required))) throw new FileNotFoundException("发布目录不完整：" + required);
        var actual = FileVersionInfo.GetVersionInfo(Path.Combine(source, "dependencies/app/AzurLaneWallpaper.dll")).ProductVersion?.Split('+')[0];
        if (actual != version) throw new InvalidDataException($"固定信息版本 {version} 与程序版本 {actual} 不一致，请重新构建。");
        var runtime = JsonNode.Parse(File.ReadAllText(Path.Combine(source, "dependencies/app/AzurLaneWallpaper.runtimeconfig.json")));
        if ((string?)runtime?["runtimeOptions"]?["tfm"] != "net10.0") throw new InvalidDataException("必须使用 .NET 10 构建。");
        Directory.CreateDirectory(output);
        var stage = Path.Combine(output, ".stage-" + Guid.NewGuid().ToString("N"));
        var filename = $"AzurLaneWallpaper_{version}_win-x64_{DateTime.Now:yyyyMMdd-HHmmss}_{Guid.NewGuid().ToString("N")[..6]}.7z";
        var final = Path.Combine(output, filename); var partial = final + ".partial";
        try
        {
            Directory.CreateDirectory(stage); log("准备干净发布目录：不包含个人 root、缓存和壁纸资源。");
            await Task.Run(() =>
            {
                Copy(Path.Combine(source, "dependencies"), Path.Combine(stage, "dependencies"), ct);
                File.Copy(Path.Combine(source, "AzurLaneWallpaper.exe"), Path.Combine(stage, "AzurLaneWallpaper.exe"));
                foreach (var name in new[] { "使用说明.txt", "更新说明.txt", "更新日志.txt", "THIRD-PARTY-NOTICES.txt" }) if (File.Exists(Path.Combine(source, name))) File.Copy(Path.Combine(source, name), Path.Combine(stage, name));
            }, ct);
            await File.WriteAllTextAsync(Path.Combine(stage, "dependencies/app/HardCodedInformation.json"), info.ToJsonString(Json), ct);
            var files = new List<object>();
            foreach (var file in Directory.EnumerateFiles(stage, "*", SearchOption.AllDirectories))
            {
                ct.ThrowIfCancellationRequested(); using var stream = File.OpenRead(file);
                files.Add(new { path = Path.GetRelativePath(stage, file).Replace('\\', '/'), bytes = stream.Length, sha256 = Convert.ToHexString(await SHA256.HashDataAsync(stream, ct)).ToLowerInvariant() });
            }
            await File.WriteAllTextAsync(Path.Combine(stage, "release-manifest.json"), JsonSerializer.Serialize(new { version, framework = "net10.0-windows", architecture = "win-x64", compressionLevel = level, createdAt = DateTimeOffset.Now, files }, Json), ct);
            log($"开始压缩（等级 {level}，{files.Count} 个文件）…");
            await Run(compressor, new[] { "a", "-t7z", "-mx=" + level, "-mmt=4", "-bsp0", "-y", partial, ".\\*" }, stage, log, ct);
            log("校验压缩包…"); await Run(compressor, new[] { "t", "-bsp0", partial }, output, log, ct);
            string checksum;using(var stream=File.OpenRead(partial))checksum=Convert.ToHexString(await SHA256.HashDataAsync(stream,ct)).ToLowerInvariant()+"  "+filename+Environment.NewLine;
            ct.ThrowIfCancellationRequested();File.Move(partial,final);await File.WriteAllTextAsync(final+".sha256",checksum);
            log("完成：" + final); return final;
        }
        finally { if (Directory.Exists(stage)) Directory.Delete(stage, true); if (File.Exists(partial)) File.Delete(partial); }
    }
    private static void Copy(string from, string to, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested(); if ((File.GetAttributes(from) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException("发布目录不能包含链接：" + from);
        Directory.CreateDirectory(to);
        foreach (var file in Directory.EnumerateFiles(from))
        {
            ct.ThrowIfCancellationRequested(); var name = Path.GetFileName(file);
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException("发布目录不能包含链接：" + file);
            if (name.EndsWith(".loaded", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".pdb", StringComparison.OrdinalIgnoreCase)) continue;
            File.Copy(file, Path.Combine(to, name));
        }
        foreach (var dir in Directory.EnumerateDirectories(from))
        {
            var relative = Path.GetFileName(dir);
            if (relative.Equals("Wallpapers", StringComparison.OrdinalIgnoreCase) && Path.GetFileName(from).Equals("assets", StringComparison.OrdinalIgnoreCase)) continue;
            Copy(dir, Path.Combine(to, relative), ct);
        }
    }
    private static async Task Run(string exe, IEnumerable<string> args, string cwd, Action<string> log, CancellationToken ct)
    {
        var start = new ProcessStartInfo(exe) { WorkingDirectory = cwd, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        using var process = Process.Start(start) ?? throw new IOException("无法启动 7-Zip");
        using var registration = ct.Register(() => { try { process.Kill(true); } catch { } });
        async Task Read(StreamReader reader) { while (await reader.ReadLineAsync() is { } line) if (!string.IsNullOrWhiteSpace(line)) log(line); }
        await Task.WhenAll(Read(process.StandardOutput), Read(process.StandardError), process.WaitForExitAsync());
        ct.ThrowIfCancellationRequested(); if (process.ExitCode != 0) throw new IOException("7-Zip 退出码 " + process.ExitCode);
    }
}

internal sealed class BuilderForm : Form
{
    readonly TextBox source = new(), output = new(), log = new(); readonly ComboBox level = new(); readonly Button build = new(), cancel = new(); CancellationTokenSource? running;
    public BuilderForm()
    {
        Text = "AzurLane Wallpaper · 发布工具"; MinimumSize = new Size(760, 600); Size = new Size(920, 760); StartPosition = FormStartPosition.CenterScreen; Font = new Font("Microsoft YaHei UI", 10);
        var tabs = new TabControl { Dock = DockStyle.Fill }; Controls.Add(tabs);
        var package = new TabPage("生成发布包"); var translations = new TabPage("生成语言 JSON"); tabs.TabPages.AddRange(new[] { package, translations });
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(18), ColumnCount = 3, RowCount = 7 }; panel.ColumnStyles.Add(new(SizeType.Absolute, 100)); panel.ColumnStyles.Add(new(SizeType.Percent, 100)); panel.ColumnStyles.Add(new(SizeType.Absolute, 84)); package.Controls.Add(panel);
        source.Text = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../publish")); output.Text = Path.Combine(AppContext.BaseDirectory, "output");
        AddFolder(panel, 0, "发布目录", source); AddFolder(panel, 1, "输出目录", output);
        level.DropDownStyle = ComboBoxStyle.DropDownList; level.Items.AddRange(new object[] { "0 · 不压缩", "1 · 最快", "3 · 快速", "5 · 标准（推荐）", "7 · 较高", "9 · 最高（较慢）" }); level.SelectedIndex = 3; level.Dock = DockStyle.Fill;
        panel.Controls.Add(new Label { Text = "压缩等级", AutoSize = true }, 0, 2); panel.Controls.Add(level, 1, 2);
        var explanation = new Label { Text = "仅打包启动入口、依赖与说明；不会包含个人资源、收藏、缓存或导出。完成后自动校验 7z，并生成 SHA-256 文件。", Dock = DockStyle.Fill, AutoSize = true, Padding = new Padding(0, 12, 0, 12) }; panel.Controls.Add(explanation, 0, 3); panel.SetColumnSpan(explanation, 3);
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true }; build.Text = "生成 7z"; build.AutoSize = true; cancel.Text = "取消"; cancel.AutoSize = true; cancel.Enabled = false; buttons.Controls.AddRange(new Control[] { build, cancel }); panel.Controls.Add(buttons, 0, 4); panel.SetColumnSpan(buttons, 3);
        log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Both; log.Dock = DockStyle.Fill; panel.Controls.Add(log, 0, 5); panel.SetColumnSpan(log, 3); panel.RowStyles.Add(new(SizeType.Absolute, 42)); panel.RowStyles.Add(new(SizeType.Absolute, 42)); panel.RowStyles.Add(new(SizeType.Absolute, 42)); panel.RowStyles.Add(new(SizeType.AutoSize)); panel.RowStyles.Add(new(SizeType.Absolute, 48)); panel.RowStyles.Add(new(SizeType.Percent, 100));
        build.Click += async (_, _) => { running = new(); build.Enabled = false; cancel.Enabled = true; try { log.Clear(); await Package.BuildAsync(source.Text, output.Text, new[] { 0, 1, 3, 5, 7, 9 }[level.SelectedIndex], Log, running.Token); } catch (OperationCanceledException) { Log("已取消，未发布未完成的压缩包。"); } catch (Exception e) { Log("失败：" + e.Message); } finally { build.Enabled = true; cancel.Enabled = false; running.Dispose(); running = null; } };
        cancel.Click += (_, _) => running?.Cancel(); FormClosing += (_, e) => { if (running is not null) { running.Cancel(); e.Cancel = true; Log("正在取消，请等待任务结束后关闭。"); } };
        SetupTranslations(translations);
    }
    void Log(string message) { if (InvokeRequired) { BeginInvoke(() => Log(message)); return; } log.AppendText(message + Environment.NewLine); }
    static void AddFolder(TableLayoutPanel panel, int row, string label, TextBox box)
    {
        box.Dock = DockStyle.Fill; panel.Controls.Add(new Label { Text = label, AutoSize = true }, 0, row); panel.Controls.Add(box, 1, row);
        var browse = new Button { Text = "浏览…", Dock = DockStyle.Fill }; panel.Controls.Add(browse, 2, row); browse.Click += (_, _) => { using var dialog = new FolderBrowserDialog { InitialDirectory = Directory.Exists(box.Text) ? box.Text : AppContext.BaseDirectory }; if (dialog.ShowDialog() == DialogResult.OK) box.Text = dialog.SelectedPath; };
    }
    void SetupTranslations(TabPage page)
    {
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(18), ColumnCount = 2 }; panel.ColumnStyles.Add(new(SizeType.Absolute, 125)); panel.ColumnStyles.Add(new(SizeType.Percent, 100)); page.Controls.Add(panel);
        TextBox Field(string title, string value, bool secret = false) { var row = panel.RowCount++; var box = new TextBox { Text = value, Dock = DockStyle.Fill, UseSystemPasswordChar = secret }; panel.Controls.Add(new Label { Text = title, AutoSize = true, Padding = new Padding(0, 5, 0, 0) }, 0, row); panel.Controls.Add(box, 1, row); panel.RowStyles.Add(new(SizeType.Absolute, 42)); return box; }
        var source = Field("源语言 JSON", Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../publish/dependencies/frontend/locales/zh-CN.json")));
        var output = Field("输出 JSON", Path.Combine(AppContext.BaseDirectory, "translated.json")); var language = Field("目标语言", "en"); var endpoint = Field("翻译接口", "https://api.openai.com/v1/chat/completions"); var model = Field("模型名称", ""); var key = Field("API Key", "", true);
        var info = new Label { Text = "使用兼容 Chat Completions 的翻译接口。只发送源语言界面词条，分批翻译；密钥仅保存在本次窗口内。身份、版本和更新链接不参与翻译。", Dock = DockStyle.Fill, AutoSize = true }; var row = panel.RowCount++; panel.Controls.Add(info, 0, row); panel.SetColumnSpan(info, 2); panel.RowStyles.Add(new(SizeType.Absolute, 80));
        var button = new Button { Text = "翻译并生成", AutoSize = true }; panel.Controls.Add(button, 0, panel.RowCount++); var status = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Dock = DockStyle.Fill }; panel.Controls.Add(status, 0, panel.RowCount); panel.SetColumnSpan(status, 2); panel.RowStyles.Add(new(SizeType.Absolute, 45)); panel.RowStyles.Add(new(SizeType.Percent, 100));
        button.Click += async (_, _) => { button.Enabled = false; try { await Translation.GenerateAsync(source.Text, output.Text, language.Text, endpoint.Text, model.Text, key.Text, s => status.AppendText(s + Environment.NewLine), CancellationToken.None); } catch (Exception e) { status.AppendText("失败：" + e.Message + Environment.NewLine); } finally { button.Enabled = true; } };
    }
}
