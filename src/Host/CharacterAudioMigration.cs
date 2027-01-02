using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AzurLaneWallpaper;

internal sealed class CharacterAudioMigration(string root, string? ffmpeg)
{
    private static readonly StringComparer Paths = StringComparer.OrdinalIgnoreCase;
    private readonly Dictionary<string,string> _tracks = new(Paths);
    private readonly HashSet<string> _protected = new(Paths);
    private readonly Dictionary<(string Character,string Hash,string Extension),string> _byContent = new();
    private readonly HashSet<string> _superseded = new(Paths);
    private readonly Dictionary<string,(string Original,string Retained)> _equivalent = new(Paths);
    private sealed record StoredTrack(string Path,string Extension,string Hash,string Fingerprint);
    private int _manifests;

    private bool Owned(string path) => ManagedResourceMerge.IsInside(root,path) && File.Exists(path) &&
        ManagedResourceMerge.HasPlainPath(path);
    private bool OwnedDirectory(string path) => ManagedResourceMerge.IsInside(root,path) &&
        Directory.Exists(path) && ManagedResourceMerge.HasPlainPath(path);

    internal (int Tracks,int Manifests,int Moved) Run(LibraryItem[] items,CancellationToken token)
    {
        var documents=items.SelectMany(item=>AudioMaintenance.ManifestPaths(item,root)).Distinct(Paths).ToArray();
        foreach (var path in documents.Where(path=>!Owned(path)))
            foreach (var (line,_) in AudioMaintenance.Lines(OnlineService.ReadObject(path)))
                if (TrackPath(path,line["file"]!.ToString()) is {} source) _protected.Add(source);

        var characters=Path.GetFullPath(Path.Combine(root,SharedDownloadAudio.Folder));
        foreach (var file in AudioMaintenance.SafeFiles(characters))
        {
            token.ThrowIfCancellationRequested();
            var relative=Path.GetRelativePath(characters,file).Replace('\\','/');
            if (SharedDownloadAudio.IsTrack(relative) && Owned(file))
                _byContent.TryAdd((relative.Split('/')[0],AudioMaintenance.Hash(file),Path.GetExtension(file)),SharedDownloadAudio.UrlPrefix+relative);
        }

        var previous=Path.GetFullPath(Path.Combine(root,SharedDownloadAudio.PreviousFolder));
        var legacy=Path.GetFullPath(Path.Combine(root,SharedDownloadAudio.LegacyFolder));
        var previousFiles=OwnedDirectory(previous) ? AudioMaintenance.SafeFiles(previous).ToArray() : [];
        var previousManifests=previousFiles
            .Where(path=>SharedDownloadAudio.IsCharacterManifest(RelativePath(previous,path))).ToArray();
        CopyFormerTracks(previous,previousFiles,token);
        if (OwnedDirectory(legacy)) CopyFormerTracks(legacy,AudioMaintenance.SafeFiles(legacy),token);
        MergeStoredTracks(characters,token);
        foreach (var (file,reference) in _tracks.ToArray())
            if (SharedDownloadAudio.Resolve(root,reference) is {} intermediate &&
                !Paths.Equals(intermediate,file) && _tracks.TryGetValue(intermediate,out var retained) && reference!=retained)
            {
                _tracks[file]=retained;
                if (_equivalent.TryGetValue(intermediate,out var exact))
                    _equivalent[file]=(AudioMaintenance.Hash(file),exact.Retained);
            }

        var relocated=new Dictionary<string,JsonObject>(Paths);
        foreach (var source in previousManifests)
        {
            token.ThrowIfCancellationRequested();
            if (!Owned(source) || OnlineService.ReadObject(source) is not {} doc)
                throw new IOException("无法读取旧语音清单："+source);
            RewriteTracks(source, doc);
            if (AudioMaintenance.Lines(doc).Any(entry=>!Uri.TryCreate(entry.Line["file"]!.ToString(),UriKind.Absolute,out _)))
                throw new IOException("旧语音清单含有无法迁移的相对引用："+source);
            var target=Path.Combine(characters,RelativePath(previous,source));
            if (File.Exists(target))
            {
                if (!Owned(target) || OnlineService.ReadObject(target) is not {} existing)
                    throw new IOException("无法读取目标语音清单："+target);
                RewriteTracks(target, existing);
                if (!JsonNode.DeepEquals(doc,existing))
                    throw new IOException("目标语音清单与原清单不同，已保留原清单："+source);
            }
            relocated[source]=doc;
        }

        var manifests=new Dictionary<string,JsonObject>(Paths);
        foreach (var item in items.Where(item=>OwnedDirectory(item.ResourceDirectory)))
        {
            token.ThrowIfCancellationRequested();
            if (item.VoiceCleared || item.SubtitlesCleared || SharedDownloadAudio.CharacterManifest(root,item) is not {} target) continue;
            var former=SharedDownloadAudio.CharacterManifest(root,item,SharedDownloadAudio.PreviousFolder);
            if (former is not null && relocated.ContainsKey(former)) continue;
            var old=WallpaperLibrary.AudioManifestPath(item,root);
            var audio=Owned(old) ? OnlineService.ReadObject(old) : null;
            var previousAudio=old.Equals(target,StringComparison.OrdinalIgnoreCase) || !Owned(target)
                ? null : OnlineService.ReadObject(target);
            var dialogue=previousAudio?["dialogue"]?.DeepClone().AsObject()??new JsonObject();
            if (audio?["dialogue"] is JsonObject currentDialogue)
                MergeDialogue(dialogue,currentDialogue);
            foreach (var folder in new[]{item.ResourceDirectory,item.SupplementDirectory}.OfType<string>())
            {
                var file=Path.Combine(folder,"dialogue.json");
                if (!Owned(file) || OnlineService.ReadObject(file) is not {} pack) continue;
                MergeDialogue(dialogue,pack);
            }
            if (audio is null && dialogue.Count==0) continue;
            var character=SharedDownloadAudio.CharacterGroup(item)!;
            audio??=new JsonObject();
            var movable=true;
            foreach (var (line,_) in AudioMaintenance.Lines(audio))
            {
                var raw=line["file"]!.ToString();
                var source=TrackPath(old,raw);
                if(source is null || !Owned(source))
                {
                    if (!Uri.TryCreate(raw,UriKind.Absolute,out _)) movable=false;
                    continue;
                }
                if (!_tracks.TryGetValue(source,out var reference))
                {
                    if (raw.StartsWith(SharedDownloadAudio.UrlPrefix,StringComparison.Ordinal)) continue;
                    var hash=AudioMaintenance.Hash(source);
                    var extension=Path.GetExtension(source).ToLowerInvariant();
                    var key=(character,hash,extension);
                    if (_byContent.TryGetValue(key,out reference))
                        _tracks[source]=reference;
                    else
                    {
                        reference=CopyTrack(source,character+"/local/"+hash+extension,hash);
                        _byContent[key]=reference;
                    }
                }
                line["file"]=reference;
            }
            if (!movable) continue; // Retain the original mapping if any relative reference cannot move.
            if (previousAudio?["variants"] is JsonObject previousVariants &&
                AudioMaintenance.Lines(previousVariants).All(entry=>Uri.TryCreate(entry.Line["file"]!.ToString(),UriKind.Absolute,out _)))
            {
                RewriteTracks(target,previousAudio);
                if (audio["variants"] is not JsonObject variants) audio["variants"]=variants=new JsonObject();
                foreach (var (key,value) in previousVariants)
                    if (!variants.ContainsKey(key)) variants[key]=value?.DeepClone();
            }
            if (item.Preferences is { ValueKind:JsonValueKind.Object } prefs &&
                prefs.TryGetProperty("voiceVariant",out var preference) && preference.ValueKind==JsonValueKind.String &&
                audio["variants"]?[preference.GetString()!] is JsonObject selected)
            {
                audio["voiceVariant"]=preference.GetString();
                audio["streams"]=selected["streams"]?.DeepClone();
                audio["actions"]=selected["actions"]?.DeepClone();
            }
            if (dialogue.Count>0) audio["dialogue"]=dialogue;
            manifests[target]=audio;
        }

        // Update every known program-owned manifest and download receipt before
        // retiring any original. An interrupted migration can be run again.
        var managedRoots=new[]{"downloads","repairs","supplements","imports"}.Select(folder=>Path.Combine(root,"data",folder));
        var managedDocs=managedRoots.Where(OwnedDirectory).SelectMany(AudioMaintenance.SafeFiles)
            .Where(path=>Path.GetFileName(path) is "audio.json" or "receipts.json" or "download-manifest.json");
        var linkedRoot=Path.Combine(legacy,"links");
        var linkedDocs=OwnedDirectory(linkedRoot) ? AudioMaintenance.SafeFiles(linkedRoot).Where(path=>Path.GetFileName(path)=="audio.json") : [];
        var characterDocs=OwnedDirectory(characters) ? AudioMaintenance.SafeFiles(characters)
            .Where(path=>SharedDownloadAudio.IsCharacterManifest(RelativePath(characters,path)) ||
                path.EndsWith(".json",StringComparison.OrdinalIgnoreCase) &&
                SharedDownloadAudio.IsTrack(RelativePath(characters,path)[..^5])) : [];
        var pendingDownloads=new[]{"staging","revisions"}.Select(folder=>Path.Combine(root,"network",folder))
            .Where(OwnedDirectory).SelectMany(AudioMaintenance.SafeFiles)
            .Where(path=>Path.GetFileName(path) is "audio.json" or "receipts.json" or "download-manifest.json");
        foreach(var path in documents.Concat(managedDocs).Concat(linkedDocs).Concat(characterDocs).Concat(pendingDownloads)
            .Distinct(Paths)
            .Where(path=>Owned(path) && !relocated.ContainsKey(path)))
        {
            token.ThrowIfCancellationRequested();
            if (OnlineService.ReadObject(path) is not {} document)
            {
                // Do not retire a track named by a document we cannot parse.
                var text=File.ReadAllText(path);
                foreach (var source in _tracks.Keys)
                    if (text.Contains(Path.GetFileName(source),StringComparison.OrdinalIgnoreCase)) _protected.Add(source);
                continue;
            }
            var dirty=RewriteTracks(path,document);
            dirty|=RewriteReceipt(path,document);
            if (Path.GetFileName(path) is "download-manifest.json" or "receipts.json")
            {
                var entries=Path.GetFileName(path)=="download-manifest.json" ? document["files"] as JsonObject : document;
                if (entries is not null) foreach(var (name,entry) in entries)
                {
                    if (entry is not JsonObject receipt || !name.StartsWith("audio/",StringComparison.OrdinalIgnoreCase)) continue;
                    dirty|=RewriteReceipt(path,receipt,name);
                }
            }
            if (dirty) Write(path,document);
        }
        foreach (var (source,doc) in relocated)
            manifests[Path.Combine(characters,RelativePath(previous,source))]=doc;
        foreach (var (path,audio) in manifests)
        {
            token.ThrowIfCancellationRequested();
            if (!File.Exists(path) || !JsonNode.DeepEquals(OnlineService.ReadObject(path),audio))
            {
                Write(path,audio);
                _manifests++;
            }
        }
        token.ThrowIfCancellationRequested();

        var moved=0;
        foreach (var (source,reference) in _tracks)
        {
            var target=SharedDownloadAudio.Resolve(root,reference)!;
            if (_protected.Contains(source) || Paths.Equals(source,target) || !Owned(source) || !Owned(target)) continue;
            var sourceHash=AudioMaintenance.Hash(source);
            var targetHash=AudioMaintenance.Hash(target);
            if (sourceHash!=targetHash && _equivalent.GetValueOrDefault(source)!=(sourceHash,targetHash)) continue;
            File.Delete(source);
            if (_superseded.Contains(source+".json") && Owned(source+".json")) File.Delete(source+".json");
            moved++;
        }
        foreach (var (source,doc) in relocated)
        {
            var target=Path.Combine(characters,RelativePath(previous,source));
            if (Owned(source) && Owned(target) && JsonNode.DeepEquals(OnlineService.ReadObject(target),doc))
                File.Delete(source);
        }
        RemoveEmptyPreviousDirectories(previous);
        return (_tracks.Count,_manifests,moved);
    }

    private static void MergeDialogue(JsonObject dialogue,JsonObject pack)
    {
        foreach (var (language,lines) in pack)
            if (lines is JsonObject entries)
            {
                if (dialogue[language] is not JsonObject lane) dialogue[language]=lane=new JsonObject();
                foreach (var (eventName,line) in entries) lane[eventName]=line?.DeepClone();
            }
    }

    private void MergeStoredTracks(string characters,CancellationToken token)
    {
        if (!OwnedDirectory(characters)) return;
        var tracks=AudioMaintenance.SafeFiles(characters)
            .Select(path=>(Path:path,Relative:RelativePath(characters,path)))
            .Where(entry=>SharedDownloadAudio.IsTrack(entry.Relative) && Owned(entry.Path))
            .GroupBy(entry=>entry.Relative.Split('/')[0]);
        var fingerprints=new Dictionary<string,string>(StringComparer.Ordinal);
        foreach (var group in tracks)
        {
            var entries=new List<StoredTrack>();
            foreach (var file in group.OrderBy(entry=>entry.Relative,StringComparer.Ordinal))
            {
                token.ThrowIfCancellationRequested();
                var hash=AudioMaintenance.Hash(file.Path);
                if (!fingerprints.TryGetValue(hash,out var fingerprint))
                {
                    fingerprint=SharedVoiceContent.FingerprintAsync(file.Path,hash,ffmpeg,token).GetAwaiter().GetResult();
                    fingerprints[hash]=fingerprint;
                }
                entries.Add(new(file.Path,Path.GetExtension(file.Path),hash,fingerprint));
            }
            foreach (var copies in entries.GroupBy(track=>(track.Fingerprint,track.Extension)).Where(set=>set.Count()>1))
            {
                var reference=SharedVoiceContent.TrackReference(group.Key,copies.Key.Fingerprint,copies.Key.Extension);
                var destination=SharedDownloadAudio.Resolve(root,reference)!;
                var retained=copies.FirstOrDefault(track=>Paths.Equals(track.Path,destination));
                if (retained is null)
                {
                    if (File.Exists(destination)) throw new IOException("共享音频文件名冲突："+destination);
                    retained=copies.First();
                    CopyTrack(retained.Path,RelativePath(characters,destination),retained.Hash);
                }
                foreach (var copy in copies)
                {
                    if (!Paths.Equals(copy.Path,destination))
                    {
                        _tracks[copy.Path]=reference;
                        _equivalent[copy.Path]=(copy.Hash,retained.Hash);
                        _superseded.Remove(copy.Path+".json");
                    }
                    _byContent[(group.Key,copy.Hash,copy.Extension)]=reference;
                }
            }
        }
    }

    private bool RewriteReceipt(string manifest,JsonObject receipt,string? localReference=null)
    {
        var raw=(string?)receipt["sharedFile"]??localReference;
        if (raw is null || MigratedReference(manifest,raw) is not {} reference) return false;
        var target=SharedDownloadAudio.Resolve(root,reference);
        if (target is null || !Owned(target)) return false;
        SharedVoiceContent.PointReceiptTo(receipt,reference,target,AudioMaintenance.Hash(target));
        return true;
    }

    private static string RelativePath(string folder,string path) => Path.GetRelativePath(folder,path).Replace('\\','/');

    private void CopyFormerTracks(string folder,IEnumerable<string> files,CancellationToken token)
    {
        foreach (var file in files)
        {
            token.ThrowIfCancellationRequested();
            var relative=RelativePath(folder,file);
            if (!SharedDownloadAudio.IsTrack(relative) || !Owned(file)) continue;
            var hash=AudioMaintenance.Hash(file);
            var reference=CopyTrack(file,relative,hash);
            _byContent.TryAdd((relative.Split('/')[0],hash,Path.GetExtension(file)),reference);
            if (!Owned(file+".json") || OnlineService.ReadObject(file+".json") is not {} receipt ||
                (string?)receipt["sha256"]!=hash) continue;
            receipt["sharedFile"]=reference;
            var target=SharedDownloadAudio.Resolve(root,reference)!+".json";
            if (!File.Exists(target)) Write(target,receipt);
            if (Owned(target) && JsonNode.DeepEquals(OnlineService.ReadObject(target),receipt)) _superseded.Add(file+".json");
        }
    }

    private string? MigratedReference(string manifest,string raw)
    {
        var source=TrackPath(manifest,raw);
        if (source is null) return null;
        if (_tracks.TryGetValue(source,out var reference)) return reference;
        var folder=Path.Combine(root,SharedDownloadAudio.Folder);
        if (raw.StartsWith("https://index.local/",StringComparison.Ordinal) && Owned(source) &&
            ManagedResourceMerge.IsInside(folder,source) && !raw.StartsWith(SharedDownloadAudio.UrlPrefix,StringComparison.Ordinal))
            return SharedDownloadAudio.UrlPrefix+RelativePath(folder,source);
        return null;
    }

    private bool RewriteTracks(string path,JsonObject doc)
    {
        var dirty=false;
        foreach (var (line,_) in AudioMaintenance.Lines(doc))
            if (MigratedReference(path,line["file"]!.ToString()) is {} reference)
            {
                line["file"]=reference;
                dirty=true;
            }
        return dirty;
    }

    private void RemoveEmptyPreviousDirectories(string previous)
    {
        if (!OwnedDirectory(previous)) return;
        var folders=Directory.EnumerateDirectories(previous,"*",new EnumerationOptions
            {RecurseSubdirectories=true,AttributesToSkip=FileAttributes.ReparsePoint})
            .Append(previous).OrderByDescending(path=>path.Length).ToArray();
        foreach (var path in folders)
            if (OwnedDirectory(path) && !Directory.EnumerateFileSystemEntries(path).Any()) Directory.Delete(path);
    }

    private string? TrackPath(string manifest,string reference) =>
        SharedDownloadAudio.Resolve(root,reference)??AudioMaintenance.Resolve(manifest,reference);

    private string CopyTrack(string source,string relative,string? expected=null)
    {
        var reference=SharedDownloadAudio.UrlPrefix+relative;
        var target=SharedDownloadAudio.Resolve(root,reference)??throw new InvalidDataException("语音迁移目标无效。");
        if (!Owned(source) || !ManagedResourceMerge.HasPlainAncestors(target)) throw new IOException("语音迁移路径无效。");
        expected??=AudioMaintenance.Hash(source);
        if (!File.Exists(target))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            var temporary=target+"."+Guid.NewGuid().ToString("N")+".tmp";
            try
            {
                File.Copy(source,temporary);
                if (AudioMaintenance.Hash(temporary)!=expected) throw new IOException("语音迁移校验失败。");
                File.Move(temporary,target);
            }
            finally {File.Delete(temporary);}
        }
        if (AudioMaintenance.Hash(target)!=expected) throw new IOException("目标语音与原文件不同，已保留原文件。");
        _tracks[Path.GetFullPath(source)]=reference;
        return reference;
    }

    private void Write(string path,JsonObject data)
    {
        if (!ManagedResourceMerge.IsInside(root,path) || !ManagedResourceMerge.HasPlainAncestors(path))
            throw new IOException("语音清单路径无效。");
        OnlineService.Write(path,data);
    }
}

public sealed partial class AppRuntime
{
    private async Task MigrateCharacterAudioAsync()
    {
        var root=Paths.DataDirectory;
        if (!ManagedResourceMerge.IsInside(Paths.BaseDirectory,root) || !ManagedResourceMerge.HasPlainPath(root))
            throw new InvalidOperationException("音频迁移仅支持程序目录内的 root。");
        if (_audioMutationActive || LibraryBusy || VideoBusy || _pictureExportBusy ||
            _webWallpaperExport is { IsCompleted:false } || Online.HasActiveUpdateBlockingDownloads)
            throw new InvalidOperationException("请等下载、资源维护和导出完成后再迁移。");

        _audioMutationActive=true;
        using var cancellation=new CancellationTokenSource();
        BackgroundJob? job=null;
        try
        {
            var lockPath=Path.Combine(root,"network","transfer.lock");
            if (!ManagedResourceMerge.HasPlainAncestors(lockPath)) throw new IOException("下载锁路径无效。");
            Directory.CreateDirectory(Path.GetDirectoryName(lockPath)!);
            using var lease=new FileStream(lockPath,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
            job=BeginRecordedTask("audio","音频迁移");
            _audioToolJob=job;
            job.Cancellation=cancellation;
            _audioToolPlan=null;
            _mergePreviews.Remove("voice");
            SendLive2D(new{type="runtime.command",command="audio.stop"});
            var result=await Task.Run(()=>new CharacterAudioMigration(root,Paths.FfmpegExe).Run(Library.Snapshot().Items.ToArray(),cancellation.Token),cancellation.Token);
            ReportTask(job,"音频迁移完成");
            FinishRecordedTask(job);
            LibraryRevision++;
            SendLibraryState();
            if (CurrentItem is {} item && Live2D is {} live)
                await live.ReloadAudioAsync(Library.Find(item.Id)??item);
            Settings?.PostMessage(new{type="audio.tools.migrated",result.Moved,result.Manifests});
        }
        catch(Exception error)
        {
            if (job is not null) FinishRecordedTask(job,cancellation.IsCancellationRequested?"cancelled":"failed",error.Message);
            throw;
        }
        finally
        {
            if (job is not null) job.Cancellation=null;
            _audioMutationActive=false;
            Online.ScheduleDownloads();
        }
    }
}
