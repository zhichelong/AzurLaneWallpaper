using System.Buffers.Binary;
using System.IO;
using System.Text;
namespace AzurLaneWallpaper;

public static class WebFontRepair
{
 // Older desktop fonts sometimes omit the final loca sentinel. Desktop font
 // engines tolerate it; Chromium's OpenType sanitizer correctly rejects it.
 // Only repair this narrowly identified omission, preserving original glyphs.
 public static byte[]? FixMissingLocaSentinel(byte[] source)
 {
  if(source.Length<12||BinaryPrimitives.ReadUInt32BigEndian(source)!=0x00010000)return null;
  int count=BinaryPrimitives.ReadUInt16BigEndian(source.AsSpan(4));if(count<1||count>512||12+count*16>source.Length)return null;
  var tables=new List<(string Tag,byte[] Data)>();
  for(int i=0;i<count;i++){
   var row=source.AsSpan(12+i*16,16);var offset=BinaryPrimitives.ReadUInt32BigEndian(row[8..]);var length=BinaryPrimitives.ReadUInt32BigEndian(row[12..]);
   if((long)offset+length>source.Length)return null;
   tables.Add((Encoding.ASCII.GetString(row[..4]),source.AsSpan((int)offset,(int)length).ToArray()));
  }
  var head=tables.Find(t=>t.Tag=="head").Data;var maxp=tables.Find(t=>t.Tag=="maxp").Data;var loca=tables.Find(t=>t.Tag=="loca").Data;var glyf=tables.Find(t=>t.Tag=="glyf").Data;
  if(head is null||head.Length<54||maxp is null||maxp.Length<6||loca is null||glyf is null)return null;
  int glyphs=BinaryPrimitives.ReadUInt16BigEndian(maxp.AsSpan(4)),format=BinaryPrimitives.ReadInt16BigEndian(head.AsSpan(50));if(format is not(0 or 1))return null;int stride=format==0?2:4;
  if(glyphs<1||loca.Length!=glyphs*stride||format==0&&(glyf.Length%2!=0||glyf.Length/2>ushort.MaxValue))return null;
  uint previous=0;for(int i=0;i<glyphs;i++){uint offset=format==0?(uint)BinaryPrimitives.ReadUInt16BigEndian(loca.AsSpan(i*2))*2:BinaryPrimitives.ReadUInt32BigEndian(loca.AsSpan(i*4));if(offset<previous||offset>glyf.Length)return null;previous=offset;}
  var fixedLoca=new byte[loca.Length+stride];loca.CopyTo(fixedLoca,0);if(format==0)BinaryPrimitives.WriteUInt16BigEndian(fixedLoca.AsSpan(loca.Length),(ushort)(glyf.Length/2));else BinaryPrimitives.WriteUInt32BigEndian(fixedLoca.AsSpan(loca.Length),(uint)glyf.Length);
  tables[tables.FindIndex(t=>t.Tag=="loca")]=("loca",fixedLoca);Array.Clear(head,8,4);
  int size=12+count*16;foreach(var t in tables)size=checked(size+((t.Data.Length+3)&~3));var result=new byte[size];source.AsSpan(0,12).CopyTo(result);
  int at=12+count*16,headOffset=0;
  for(int i=0;i<count;i++){var t=tables[i];var row=result.AsSpan(12+i*16,16);Encoding.ASCII.GetBytes(t.Tag,row);BinaryPrimitives.WriteUInt32BigEndian(row[4..],Checksum(t.Data));BinaryPrimitives.WriteUInt32BigEndian(row[8..],(uint)at);BinaryPrimitives.WriteUInt32BigEndian(row[12..],(uint)t.Data.Length);t.Data.CopyTo(result,at);if(t.Tag=="head")headOffset=at;at+=(t.Data.Length+3)&~3;}
  BinaryPrimitives.WriteUInt32BigEndian(result.AsSpan(headOffset+8),unchecked(0xB1B0AFBA-Checksum(result)));return result;
 }
 static uint Checksum(byte[] bytes){uint sum=0;for(int i=0;i<bytes.Length;i+=4){uint word=0;for(int n=0;n<4;n++)word=(word<<8)|(i+n<bytes.Length?bytes[i+n]:0u);sum=unchecked(sum+word);}return sum;}
}
