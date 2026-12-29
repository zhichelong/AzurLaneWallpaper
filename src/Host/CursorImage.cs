using System.Buffers.Binary;
using System.IO;
using System.Windows.Media.Imaging;

namespace AzurLaneWallpaper;

internal static class CursorImage
{
    private const int MaxFrames = 128;
    internal sealed record Frame(int X, int Y);
    internal sealed record Animation(Frame[] Frames, int[] Sequence, int[] Delays);

    internal static Animation Decode(byte[] bytes, Func<byte[], Frame> writeFrame)
    {
        if (bytes.Length < 6) throw Invalid();
        if (!bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8))
            return new([writeFrame(bytes)], [0], [100]);
        if (bytes.Length < 12 || !bytes.AsSpan(8, 4).SequenceEqual("ACON"u8)) throw Invalid();
        var end = CheckedEnd(8, U32(bytes, 4), bytes.Length);
        uint frames = 0, steps = 0, rate = 0;
        uint[]? rates = null, sequence = null;
        List<byte[]> icons = [];
        foreach (var (start, size) in Chunks(bytes, 12, end))
        {
            var name = bytes.AsSpan(start - 8, 4);
            if (name.SequenceEqual("anih"u8))
            {
                if (size < 36 || (U32(bytes, start + 32) & 1) == 0) throw Invalid();
                frames = U32(bytes, start + 4);
                steps = U32(bytes, start + 8);
                rate = U32(bytes, start + 28);
            }
            else if (name.SequenceEqual("seq "u8)) sequence = Words(bytes, start, size);
            else if (name.SequenceEqual("rate"u8)) rates = Words(bytes, start, size);
            else if (name.SequenceEqual("LIST"u8) && size >= 4 && bytes.AsSpan(start, 4).SequenceEqual("fram"u8))
            {
                foreach (var (icon, length) in Chunks(bytes, start + 4, start + size))
                {
                    if (!bytes.AsSpan(icon - 8, 4).SequenceEqual("icon"u8)) continue;
                    if (icons.Count >= MaxFrames) throw Invalid();
                    icons.Add(bytes.AsSpan(icon, length).ToArray());
                }
            }
        }
        if (frames == 0 || frames != icons.Count || steps == 0 || steps > 512 ||
            sequence is not null && (sequence.Length < steps || sequence.Any(index => index >= frames)) ||
            sequence is null && steps > frames) throw Invalid();
        var indices = Enumerable.Range(0, (int)steps).Select(i => sequence is null ? i : (int)sequence[i]).ToArray();
        var delays = Enumerable.Range(0, (int)steps)
            .Select(i => (int)Math.Clamp((rates is not null && i < rates.Length && rates[i] != 0 ? rates[i] : rate) * (1000d / 60), 16, 60000))
            .ToArray();
        return new(icons.Select(writeFrame).ToArray(), indices, delays);
    }

    internal static Frame SavePng(byte[] bytes, string destination)
    {
        if (bytes.Length < 22 || U16(bytes, 0) != 0 || U16(bytes, 2) is not (1 or 2)) throw Invalid();
        var count = U16(bytes, 4);
        if (count is < 1 or > 64 || 6 + count * 16 > bytes.Length) throw Invalid();
        var cursor = U16(bytes, 2) == 2;
        var entry = Enumerable.Range(0, count).Select(i => 6 + i * 16)
            .Where(i => Dimension(bytes[i]) <= 128 && Dimension(bytes[i + 1]) <= 128)
            .OrderByDescending(i => Dimension(bytes[i]) * Dimension(bytes[i + 1])).FirstOrDefault();
        if (entry == 0) throw Invalid();
        var length = U32(bytes, entry + 8);
        var offset = U32(bytes, entry + 12);
        if (offset < 6 + count * 16 || offset > bytes.Length || length < 8) throw Invalid();
        _ = CheckedEnd((int)offset, length, bytes.Length);
        ValidatePayload(bytes.AsSpan((int)offset, (int)length), Dimension(bytes[entry]), Dimension(bytes[entry + 1]));

        var icon = new byte[22 + length];
        icon[2] = icon[4] = 1;
        bytes.AsSpan(entry, 16).CopyTo(icon.AsSpan(6));
        if (cursor)
        {
            icon[10] = 1;
            icon[11] = icon[13] = 0;
            icon[12] = 32;
        }
        BinaryPrimitives.WriteUInt32LittleEndian(icon.AsSpan(18), 22);
        bytes.AsSpan((int)offset, (int)length).CopyTo(icon.AsSpan(22));
        using var stream = new MemoryStream(icon);
        var bitmap = new IconBitmapDecoder(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad).Frames[0];
        if (bitmap.PixelWidth != Dimension(bytes[entry]) || bitmap.PixelHeight != Dimension(bytes[entry + 1])) throw Invalid();
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var output = File.Create(destination);
        encoder.Save(output);
        return new(cursor ? Math.Min(U16(bytes, entry + 4), bitmap.PixelWidth - 1) : 0,
            cursor ? Math.Min(U16(bytes, entry + 6), bitmap.PixelHeight - 1) : 0);
    }

    private static void ValidatePayload(ReadOnlySpan<byte> payload, int width, int height)
    {
        if (payload.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }))
        {
            if (payload.Length < 24 || !payload[12..16].SequenceEqual("IHDR"u8) ||
                BinaryPrimitives.ReadUInt32BigEndian(payload[16..]) != width ||
                BinaryPrimitives.ReadUInt32BigEndian(payload[20..]) != height) throw Invalid();
            return;
        }
        var header = BinaryPrimitives.ReadUInt32LittleEndian(payload);
        if (header == 12)
        {
            if (payload.Length < 12 || BinaryPrimitives.ReadUInt16LittleEndian(payload[4..]) != width ||
                BinaryPrimitives.ReadUInt16LittleEndian(payload[6..]) != height * 2) throw Invalid();
        }
        else if (header < 40 || header > payload.Length || BinaryPrimitives.ReadInt32LittleEndian(payload[4..]) != width ||
            BinaryPrimitives.ReadInt32LittleEndian(payload[8..]) is var storedHeight && storedHeight != height * 2 && storedHeight != -height * 2)
            throw Invalid();
    }

    private static IEnumerable<(int Start, int Size)> Chunks(byte[] bytes, int first, int end)
    {
        for (var offset = first; offset < end;)
        {
            if (end - offset < 8) throw Invalid();
            var size = U32(bytes, offset + 4);
            var start = offset + 8;
            var next = CheckedEnd(start, size + (size & 1UL), end);
            yield return (start, (int)size);
            offset = next;
        }
    }

    private static uint[] Words(byte[] bytes, int start, int size)
    {
        if (size % 4 != 0 || size > 512 * 4) throw Invalid();
        return Enumerable.Range(0, size / 4).Select(index => U32(bytes, start + index * 4)).ToArray();
    }

    private static int CheckedEnd(int start, ulong size, int limit)
    {
        if (start > limit || size > (ulong)(limit - start)) throw Invalid();
        return start + (int)size;
    }

    private static ushort U16(byte[] bytes, int start) => BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(start));
    private static uint U32(byte[] bytes, int start) => BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(start));
    private static int Dimension(byte value) => value == 0 ? 256 : value;
    private static InvalidDataException Invalid() => new("无法解析光标文件或光标规格超出支持范围。");
}
