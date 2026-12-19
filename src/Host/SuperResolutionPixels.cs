using System.IO;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace AzurLaneWallpaper;
// Preserve the representation expected by Spine's premultiplied-alpha uploads.
internal static class SuperResolutionPixels {
 public static void ConvertPma(string input,string output,bool premultiply){
  using var stream=File.OpenRead(input);var decoder=BitmapDecoder.Create(stream,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad);var frame=decoder.Frames[0];
  if((long)frame.PixelWidth*frame.PixelHeight>150_000_000)throw new InvalidDataException("贴图过大，无法进行透明度转换");
  var source=new FormatConvertedBitmap(frame,PixelFormats.Bgra32,null,0);var stride=checked(source.PixelWidth*4);var data=new byte[checked(stride*source.PixelHeight)];source.CopyPixels(data,stride,0);
  for(var i=0;i<data.Length;i+=4){var a=data[i+3];for(var c=0;c<3;c++)data[i+c]=premultiply?(byte)((data[i+c]*a+127)/255):a==0?(byte)0:(byte)Math.Min(255,(data[i+c]*255+a/2)/a);}
  var bitmap=BitmapSource.Create(source.PixelWidth,source.PixelHeight,96,96,PixelFormats.Bgra32,null,data,stride);var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(bitmap));Directory.CreateDirectory(Path.GetDirectoryName(output)!);using var file=File.Create(output);encoder.Save(file);
 }
}
