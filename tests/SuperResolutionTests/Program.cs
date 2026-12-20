using System.IO;
using System.Text.Json;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using AzurLaneWallpaper;

var root=Path.Combine(Path.GetTempPath(),"alw-sr-test-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);var checks=0;
void Check(bool yes,string label){if(!yes)throw new Exception(label);checks++;Console.WriteLine("PASS "+label);}
void Reject(Action f,string label){try{f();}catch(InvalidDataException){Check(true,label);return;}throw new Exception(label);}
try{
 Reject(()=>SuperResolutionStore.Safe(root,"../outside.png"),"reject traversal");
 Reject(()=>SuperResolutionStore.Safe(root,"C:/outside.png"),"reject rooted references");
 var source=Path.Combine(root,"source");Directory.CreateDirectory(source);
 var image=Path.Combine(source,"base.png");var data=new byte[]{40,30,20,128,0,0,0,0};
 var bitmap=BitmapSource.Create(2,1,96,96,PixelFormats.Bgra32,null,data,8);var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(bitmap));using(var output=File.Create(image))encoder.Save(output);
 File.Copy(image,Path.Combine(source,"face.png"));File.WriteAllText(Path.Combine(source,"data.json"),"""{"canvas":[2,1],"base":"base.png","faces":["face.png"],"source":{"bundle":"ignore"}}""");
 var item=new LibraryItem{Id="w123abc",Name="fixture",Kind="picture",ResourceDirectory=source,EntryFile=Path.Combine(source,"data.json")};
 Check(SuperResolutionStore.Discover(item).SequenceEqual(new[]{"base.png","face.png"}),"discover base and expressions");
 File.WriteAllText(item.EntryFile,"""{"canvas":[2,1],"base":"base.png","layers":[{"file":"legacy-coat.png","previewFile":"missing-preview.png"}],"faces":["face.png"],"source":{"bundle":"ignored.json"}}""");
 File.Copy(image,Path.Combine(source,"legacy-coat.png"));
 Check(SuperResolutionStore.Discover(item).SequenceEqual(new[]{"base.png","face.png","legacy-coat.png"}),"legacy picture uses source files only");
 File.WriteAllText(item.EntryFile,"""{"kind":"picture","painting":"painting.json"}""");
 var painting=Path.Combine(source,"painting.json");
 File.Copy(image,Path.Combine(source,"coat.png"));
 File.Copy(image,Path.Combine(source,"sub-face.png"));
 File.Copy(image,Path.Combine(source,"thumbnail.png"));
 File.WriteAllText(painting,"""
 {"layers":[{"id":"base","file":"./base.png"},{"id":"coat","file":"coat.png"},{"id":"alternate","file":"base.png"}],
  "faces":[{"id":"1","file":"face.png","subFile":"sub-face.png","previewFile":"faces/previews/missing.png","thumbFile":"thumbnail.png"}],
  "variants":[{"id":"original","layers":["base"]},{"id":"coat","layers":["base","coat"]}],
  "layouts":[{"shadow":{"file":"metadata-only-shadow.png"}}]}
 """);
 Check(SuperResolutionStore.Discover(item).SequenceEqual(new[]{"base.png","coat.png","face.png","sub-face.png"}),
     "downloaded painting processes all layer and face textures, ignoring previews, thumbnails and metadata");
 File.Delete(Path.Combine(source,"sub-face.png"));
 try{SuperResolutionStore.Discover(item);throw new Exception("missing sub-expression accepted");}
 catch(FileNotFoundException error){Check(error.Message.EndsWith("sub-face.png"),"missing compositing texture still reports its exact path");}
 File.Delete(painting);
 File.WriteAllText(item.EntryFile,"""{"canvas":[2,1],"base":"base.png","faces":["face.png"]}""");

 var straight=Path.Combine(root,"straight.png");var premult=Path.Combine(root,"pma.png");
 SuperResolutionPixelsTest(image,straight,premult);
 var info=new FileInfo(image);var version=new SrVersion{ItemId=item.Id,SourceDirectory=source,Images=[new(){File="base.png",Output="images/base.png",Width=2,Height=1,SourceBytes=info.Length,SourceWriteTicks=info.LastWriteTimeUtc.Ticks,Hash=await SuperResolutionStore.Hash(image,default)}]};
 var store=new SuperResolutionStore(root);var stage=Path.Combine(root,"stage");Directory.CreateDirectory(Path.Combine(stage,"images"));File.Copy(image,Path.Combine(stage,"images","base.png"));store.Commit(version,stage);
 Check(store.List().Count==1,"commit publishes one version even before first list");Check(store.Valid(version,item),"validate untouched source");
 item.SrVersionId=version.Id;Check(store.Descriptor(item)is not null,"resolve managed texture map");store.Decorate([item]);Check(item.SrScales.SequenceEqual(new[]{2}),"decorate multiplier");
 var reloaded=new SuperResolutionStore(root);Check(reloaded.List().Count==1,"reload manifest after restart");
 File.SetLastWriteTimeUtc(image,DateTime.UtcNow.AddMinutes(1));Check(!store.Valid(version,item),"detect source changes");
 store.Delete(version);Check(store.List().Count==0&&File.Exists(image),"delete enhanced version preserves originals");
 File.WriteAllText(Path.Combine(source,"skeleton.json"),"""{"skeleton":{"spine":"4.3.1"}}""");
 File.WriteAllText(Path.Combine(source,"scene.atlas"),"base.png\nsize: 2,1\npma: false\nregion\n  bounds: 0,0,2,1\n");
 var spine=new LibraryItem{Kind="spine",ResourceDirectory=source,Variants=[new(){Skel="skeleton.json",Atlas="scene.atlas"}]};
 Check(SuperResolutionStore.Premultiplied(spine).Count==0,"modern straight-alpha atlas remains straight");
 File.WriteAllText(Path.Combine(source,"skeleton.json"),"""{"skeleton":{"spine":"3.8.99"}}""");
 Check(SuperResolutionStore.Premultiplied(spine).Contains("base.png"),"legacy atlas follows existing premultiplied upload");
 var webp=Path.Combine(root,"fixture.webp");File.WriteAllBytes(webp,Convert.FromBase64String("UklGRh4AAABXRUJQVlA4TBEAAAAvEAADEAdQy5IVuYCBiOh/AAA="));Check(SuperResolutionStore.Size(webp)==(17,13),"WebP dimensions without an installed system codec");
 var engine=new SuperResolutionEngine(root,root);Check(engine.Options.Engine=="vulkan","portable engine is the default");
 Reject(()=>engine.Validate(new SrOptions{Scale=8},false),"reject invalid scale");Reject(()=>engine.Validate(new SrOptions{Engine="vulkan",Model="RealESRGAN_x2plus"},false),"reject incompatible model format");
 var options=new SrOptions{Engine="python",Model="RealESRGAN_x4plus_anime_6B",Scale=2};engine.Save(options);Check(engine.Options.Scale==4,"model selection fixes the native scale");
 options=new SrOptions{Engine="vulkan",Model="realesr-animevideov3",Scale=3};engine.Save(options);Check(engine.Options.Model=="realesr-animevideov3-x3"&&engine.Options.Scale==3,"legacy multi-scale model migrates to a fixed model variant");
 Check(SuperResolutionEngine.Models.Where(m=>m.Id.StartsWith("realesr-animevideov3-x")).Select(m=>m.NativeScale).SequenceEqual(new[]{2,3,4}),"Vulkan variants have independent fixed scales");
 Reject(()=>engine.Validate(new SrOptions{Engine="python",Model="RealESRGAN_x2plus",Scale=4},false),"reject mismatched native model scale");
 var validate=typeof(AppRuntime).GetMethod("ValidateDefaults",System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static)!;
 var defaults=new AppDefaults();Check(defaults.ZoomMaximum==100,"default zoom maximum is 100x");
 defaults.ZoomMinimum=.05;defaults.ZoomMaximum=250;defaults.Views["live2d"].Scale=150;defaults=JsonSerializer.Deserialize<AppDefaults>(JsonSerializer.Serialize(defaults))!;validate.Invoke(null,[defaults]);Check(true,"custom zoom range accepts a default beyond 100x");
 defaults.ZoomMinimum=2;try{validate.Invoke(null,[defaults]);throw new Exception("invalid range accepted");}catch(System.Reflection.TargetInvocationException e)when(e.InnerException is InvalidDataException){Check(true,"invalid zoom range rejected");}
 Console.WriteLine($"{checks} checks passed");
}finally{Directory.Delete(root,true);}

void SuperResolutionPixelsTest(string original,string straight,string pma){
 // Exercise the actual helper without expanding its production API.
 var type=typeof(SuperResolutionStore).Assembly.GetType("AzurLaneWallpaper.SuperResolutionPixels")!;var method=type.GetMethod("ConvertPma")!;
 method.Invoke(null,[original,straight,false]);method.Invoke(null,[straight,pma,true]);
 using var stream=File.OpenRead(pma);var restored=BitmapDecoder.Create(stream,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad).Frames[0];var bytes=new byte[8];restored.CopyPixels(bytes,8,0);
 Check(bytes[3]==128&&bytes[7]==0&&Math.Abs(bytes[0]-40)<=1,"premultiplied alpha roundtrip");
}
