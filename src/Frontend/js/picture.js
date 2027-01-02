import {srEntry,srImage} from './super-resolution.js';
import {backgroundCanvas,installExportBackground} from './export-background.js';
import {createSharedFrameStream} from './shared-frame-stream.js';
import {loadCustomFonts} from './custom-fonts.js';
await loadCustomFonts(window.__HOST__?.resource?.customFonts||[]);
import {installLayerPicking,triangleContains} from './layer-picking.js';
// Paintingface geometry is expressed in sixteenths of a pixel.
import {createBlackMasks,quadIndices,fullTexture} from './black-masks.js';
import {applySceneBackground} from './scene-background.js';
import {capturePalette} from './palette.js';
import {installViewControls,clampViewScale,setViewScaleRange,viewScaleLimits,cameraState,setViewOffsetPercents} from './view-controls.js';
import {resourceAudio} from './resource-audio.js';
import {tileQuad,normalizePicture,PictureCompositor,pictureOutputSize} from './picture-compositor.js';
import {createWallpaperDetails} from './wallpaper-details.js';
const host=window.__HOST__,resource=host.resource,bridge=window.chrome?.webview;
const post=value=>bridge?.postMessage(value),url=file=>new URL(file,resource.rootUrl).href;
const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d');
const prefs={fit:'contain',scale:1,offsetX:0,offsetY:0,fps:30,...resource.preferences};
const wallpaperDetails=createWallpaperDetails({host,bridge,staticPicture:true,
 state:()=>({sceneId:prefs.pictureVariant})});
prefs.background=applySceneBackground(prefs.background);prefs.scale=clampViewScale(prefs.scale);
const images=new Map();
const inactiveBudget=64*1024*1024;
let manifest,source,scene,sound,statusTimer,requestId=0,drawFrame=0,disposed=false;
let resolveReady,rejectReady;const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j});
const exportSize=(resolution='native',view=prefs)=>pictureOutputSize(compositor.selection(view).layout.canvas,compositor.textureScale,resolution);
const api={ready,capture,exportSize,settings:prefs,dispose,getPictureInventory:()=>inventory(),composePicture,
 pictureFaces:()=>source.faces.map(f=>({id:f.id,label:f.label||f.id}))};window.__ALW__=api;
function trimImages(){
 const active=new Set(scene?.layers.map(entry=>entry.layer.file));
 let inactiveBytes=0;
 // Iterate newest first so repeated expression changes retain only the
 // most recent inactive images within the decoded-pixel budget.
 for(const [file,entry] of [...images].reverse()){
  if(active.has(file)||!entry.bytes)continue;
  if(inactiveBytes+entry.bytes<=inactiveBudget)inactiveBytes+=entry.bytes;
  else images.delete(file);
 }
}
async function image(file){
 let entry=images.get(file);
 if(entry){images.delete(file);images.set(file,entry);return entry.image;}
 const descriptor=resource.superResolution??null;
 entry={bytes:0};
 entry.image=srImage(resource,file,descriptor).then(img=>{
  img.alwTextureScale=srEntry(resource,file,descriptor)?.scale||1;
  entry.bytes=img.naturalWidth*img.naturalHeight*4;
  trimImages();
  return img;
 },error=>{if(images.get(file)===entry)images.delete(file);throw error;});
 images.set(file,entry);
 return entry.image;
}
let compositor,solo=null,locate=null;
const blackMasks=createBlackMasks({resource,prefs,post,save:()=>{if(!host.preview)post({type:'library.preferences',itemId:resource.id,value:prefs});},
 getRows:()=>Promise.all(compositor.layers(prefs).map(async layer=>{
  const source=await image(layer.file),width=source.naturalWidth||source.width,height=source.naturalHeight||source.height;
  const uv=[],indices=[],vertices=[];
  for(const tile of layer.tiles||[]){
   const factor=(source.alwTextureScale||1)/16;
   const [x,y,w,h]=tile.slice(0,4).map(n=>n*factor),start=uv.length/2;
   uv.push(x/width,y/height,(x+w)/width,y/height,(x+w)/width,(y+h)/height,x/width,(y+h)/height);
   vertices.push(...tileQuad(tile));
   indices.push(...quadIndices.map(i=>start+i));
  }
  return {id:layer.id,key:layer.id+'|'+layer.file,kind:'pictureLayers',name:layer.name,image:source,
   uv:uv.length?uv:fullTexture,indices:indices.length?indices:quadIndices,vertices:vertices.length?vertices:null};
 })),refresh:()=>{draw();send();}});
api.analyzeBlackMasks=()=>blackMasks.detect();
api.applySuperResolution=async descriptor=>{const old=resource.superResolution,previous=new Map(images);try{resource.superResolution=descriptor;images.clear();compositor.textureScale=descriptor?.scale||1;await compose();blackMasks.invalidate();if(prefs.hideBlackMasks)await blackMasks.detect();}catch(e){resource.superResolution=old;images.clear();for(const[k,v]of previous)images.set(k,v);compositor.textureScale=old?.scale||1;await compose();blackMasks.invalidate();if(prefs.hideBlackMasks)await blackMasks.detect();throw e;}return true;};
const viewControls=installViewControls({canvas,enabled:()=>prefs,get:()=>({scale:prefs.scale,offsetX:prefs.offsetX||0,offsetY:prefs.offsetY||0,centerX:innerWidth/2+(prefs.offsetX||0),centerY:innerHeight/2+(prefs.offsetY||0)}),set:next=>{Object.assign(prefs,next);prefs.offsetPercentX=100*prefs.offsetX/innerWidth;prefs.offsetPercentY=100*prefs.offsetY/innerHeight;scheduleDraw();},changed:commit=>{if(settingsObserved&&!host.preview)post({type:'wallpaper.camera',itemId:resource.id,camera:cameraState(prefs)});if(commit&&!host.preview)post({type:'library.preferences',itemId:resource.id,value:prefs});}});
async function compose(){
 const request=++requestId;
 const selection=compositor.selection(prefs),only=solo,highlight=locate;
 const layers=await compositor.prepare(prefs,{only});
 if(request!==requestId||disposed)return;
 scene={...selection,layers,highlight};
 for(const row of layers){const file=row.layer.file;if(!images.has(file))images.set(file,{image:Promise.resolve(row.image),bytes:row.image.naturalWidth*row.image.naturalHeight*4});}
 trimImages();draw();send();
}
function inventory(){return {pictureLayers:compositor.inventory(prefs),parts:[],drawables:[],counts:{parts:0,drawables:0}};}
function thumb(input,width=480,height=270,trim=false){
 const out=document.createElement('canvas');out.width=width;out.height=height;let x=0,y=0,w=input.width,h=input.height;
 if(trim){const data=input.getContext('2d').getImageData(0,0,w,h).data;let left=w,top=h,right=-1,bottom=-1;for(let py=0;py<h;py++)for(let px=0;px<w;px++)if(data[(py*w+px)*4+3]>0){left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);}if(right>=left){x=Math.max(0,left-4);y=Math.max(0,top-4);w=Math.min(input.width,right+5)-x;h=Math.min(input.height,bottom+5)-y;}}
 const scale=Math.min(width/w,height/h);const target=out.getContext('2d');target.imageSmoothingEnabled=false;target.drawImage(input,x,y,w,h,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);return out.toDataURL('image/png');
}
async function previewLayer(value){const canvas=await compositor.compose(prefs,{edge:640,smoothing:false,only:value.id,reveal:true,cropLayer:true,wireframe:value.wireframe}),context=await compositor.compose(prefs,{edge:640,smoothing:false,locate:value.id});post({type:'picture.preview',wallpaperId:resource.id,id:value.id,image:thumb(canvas,420,300,true),context:thumb(context,420,300)});}
function viewTransform(layout){
 const ratio=prefs.renderEdge?prefs.renderEdge/Math.max(innerWidth,innerHeight):Math.min(devicePixelRatio,2);
 const width=Math.max(1,Math.round(innerWidth*ratio)),height=Math.max(1,Math.round(innerHeight*ratio));
 const xRatio=width/innerWidth,yRatio=height/innerHeight;
 const original=layout.canvas,[originX,originY]=layout.origin||[0,0];
 const sx=width/original.width,sy=height/original.height;
 const fit=prefs.fit==='width'?sx:prefs.fit==='height'?sy:prefs.fit==='cover'?Math.max(sx,sy):Math.min(sx,sy);
 const scale=fit*prefs.scale;
 if(Number.isFinite(prefs.offsetPercentX))prefs.offsetX=innerWidth*prefs.offsetPercentX/100;
 if(Number.isFinite(prefs.offsetPercentY))prefs.offsetY=innerHeight*prefs.offsetPercentY/100;
 const x=(width-original.width*scale)/2+(prefs.offsetX||0)*xRatio;
 const y=(height-original.height*scale)/2+(prefs.offsetY||0)*yRatio;
 return {width,height,x,y,originX,originY,scale};
}
function draw(){
 if(!scene||disposed)return;
 const {layout,layers,highlight}=scene;
 const {width,height,x,y,originX,originY,scale}=viewTransform(layout);
 if(canvas.width!==width)canvas.width=width;
 if(canvas.height!==height)canvas.height=height;
 ctx.clearRect(0,0,width,height);
 ctx.imageSmoothingEnabled=prefs.magnificationInterpolation!==false;
 canvas.style.imageRendering=prefs.magnificationInterpolation===false?'pixelated':'auto';
 ctx.save();
 try{
  // Draw the selected source textures straight into the window's visible
  // pixels at the current zoom. Avoid resampling a reduced, full-scene image.
  ctx.setTransform(scale,0,0,scale,x-originX*scale,y-originY*scale);
  ctx.beginPath();ctx.rect(originX,originY,layout.canvas.width,layout.canvas.height);ctx.clip();
  compositor.paint(ctx,layers,{locate:highlight,only:solo});
 }finally{ctx.restore();}
}
function scheduleDraw(){
 if(drawFrame||disposed)return;
 drawFrame=requestAnimationFrame(()=>{drawFrame=0;draw();});
}
async function composePicture(options={},inspection={}){
 const view={...prefs,...options};
 const size=exportSize(options.resolution??'native',view);
 const canvas=await compositor.compose(view,{...inspection,size});
 const data=canvas.toDataURL('image/png');
 if(!data.startsWith('data:image/png;base64,'))throw Error('无法编码图片，请选择较小的分辨率');
 return data;
}
// The renderer allocates only a fixed-size tile. The host assembles scanlines
// from tiles in left-to-right order, then hands the RGBA spool to the encoder.
let pictureTiles=null;
const pictureStream=createSharedFrameStream({
 bridge,
 size:tile=>tile,
 start:async options=>{
  const {width,height}=options.image;
  const view={...prefs,...options.settings};
  const actual=exportSize(view.resolution,view);
  if(actual.width!==width||actual.height!==height)throw Error('图片导出画幅已变化');
  const {layout}=compositor.selection(view),layers=await compositor.prepare(view);
  const tile=document.createElement('canvas');
  tile.width=options.tile.width;tile.height=options.tile.height;
  const context=tile.getContext('2d',{willReadFrequently:true});
  if(!context)throw Error('无法创建分块画布');
  let background=null;
  if(options.background?.enabled){
   const size=exportSize(1024,view);
   const needsArtwork=options.background.mode==='image'||!options.background.colors?.length;
   const artwork=needsArtwork?await composePicture({...view,resolution:'512'}):null;
   background=await backgroundCanvas(artwork,options.background,size.width,size.height);
  }
  pictureTiles={layout,layers,tile,context,background,next:0,columns:Math.ceil(width/tile.width)};
 },
 frame:(pixels,dt,options)=>{
  const {layout,layers,tile,context:ctx,background,columns}=pictureTiles;
  const index=pictureTiles.next++;
  const x=(index%columns)*tile.width,y=Math.floor(index/columns)*tile.height;
  const {width,height}=options.image;
  const scaleX=width/layout.canvas.width,scaleY=height/layout.canvas.height,[originX,originY]=layout.origin||[0,0];
  ctx.clearRect(0,0,tile.width,tile.height);
  if(options.opaque){ctx.fillStyle='#fff';ctx.fillRect(0,0,tile.width,tile.height);}
  if(background){
   ctx.imageSmoothingEnabled=true;
   ctx.drawImage(background,-x,-y,width,height);
  }
  ctx.imageSmoothingEnabled=prefs.magnificationInterpolation!==false;
  ctx.save();
  try{
   ctx.setTransform(scaleX,0,0,scaleY,-x-originX*scaleX,-y-originY*scaleY);
   compositor.paint(ctx,layers);
  }finally{ctx.restore();}
  pixels.set(ctx.getImageData(0,0,tile.width,tile.height).data);
 },
 end:()=>{pictureTiles=null;}
});
api.streamPictureTiles=options=>pictureStream.run({...options,resolution:options.tile,fps:1});

function capture(options={}){return composePicture(options,{only:solo,locate});}
let settingsObserved=host.settingsObserved!==false;
function send(includeInventory=true){if(!scene||disposed||host.preview||!settingsObserved)return;post({type:'live2d.status',...(includeInventory?{inventory:inventory()}:{}),status:{title:resource.name,engine:{idlePoseId:scene.variant?.id||'base',currentMotion:scene.face?.id||'原始表情',activeMotion:{loop:true}},settings:{...prefs,audio:sound?.audio.snapshot(),music:sound?.music.snapshot(),subtitles:sound?.subtitles.options},model:{originalWidth:scene.layout.canvas.width,originalHeight:scene.layout.canvas.height,textures:images.size,viewport:{width:innerWidth,height:innerHeight},exportDefault:exportSize()},config:{capabilities:{picture:true,video:false,live2d:false,pictureLayers:true},animations:[],activePictureFace:scene.face?.id||'',pictureVariants:(source?.variants||[]).map(v=>({id:v.id,label:v.label})),pictureFaces:source?[{id:'',label:'原始表情'},...source.faces.map(f=>({id:f.id,label:f.label||'表情 '+f.id}))]:[{id:'',label:'原始表情'},...(manifest.faces||[]).map((f,i)=>({id:f,label:'表情 '+(i+1)}))],activeHitAreas:[]}}});}
const layerPicking=installLayerPicking({canvas,resource,post,pick:(clientX,clientY)=>{
 if(!scene)return [];
 const rect=canvas.getBoundingClientRect(),{layout,layers}=scene;
 const transform=viewTransform(layout);
 const x=((clientX-rect.left)*transform.width/rect.width-transform.x)/transform.scale+transform.originX;
 const y=((clientY-rect.top)*transform.height/rect.height-transform.y)/transform.scale+transform.originY;
 if(x<transform.originX||x>transform.originX+layout.canvas.width||y<transform.originY||y>transform.originY+layout.canvas.height)return [];
 return layers.filter(({layer,position})=>{
  if(blackMasks.hidden(layer.id,layer.id+'|'+layer.file))return false;
  const lx=x-position[0],ly=y-position[1];
  return layer.tiles?.length?layer.tiles.some(t=>triangleContains(lx,ly,tileQuad(t),[0,1,2,2,3,0])):lx>=0&&ly>=0&&lx<=layer.size[0]&&ly<=layer.size[1];
 }).reverse().map(({layer})=>({kind:'pictureLayers',id:layer.id,name:layer.name,parent:layer.kind}));
}});
async function command(message){
 const {command,value}=message;if(disposed||message.type!=='runtime.command')return;
 let recompose=false;
 if(command==='set.fontFaces'){await loadCustomFonts(value);return;}
 if(command==='layer.pick'){layerPicking.command(value);return;}
 if(await blackMasks.command(command,value))return;
 else if(command==='set.paused'){sound?.audio.setPaused(Boolean(value));sound?.music.setPaused(Boolean(value));return;}
 else if(await sound?.command(command,value)){if(command==='set.defaultMusic'){send();return;}}
 else if(command==='background.palette'){prefs.background=applySceneBackground({...prefs.background,...await capturePalette(await capture({resolution:'512'})),mode:'palette'});}
 else if(command==='set.background'){prefs.background=applySceneBackground({...prefs.background,...value});}
 else if(command==='picture.preview'){await previewLayer(value);return;}
 else if(command==='picture.layer'){prefs.pictureLayers??={};if(value.reset)delete prefs.pictureLayers[value.id];else prefs.pictureLayers[value.id]={...prefs.pictureLayers[value.id],...value.edit};recompose=true;}
 else if(command==='picture.layers.reset'){prefs.pictureLayers={};recompose=true;}
 else if(command==='picture.inspect'){solo=value.solo?value.id:null;locate=value.locate?value.id:null;recompose=true;}
 else if(command==='picture.variant'){prefs.pictureVariant=value;recompose=true;}
 else if(command==='picture.face'){prefs.pictureFace=value;recompose=true;}
 else if(command==='set.fit'){prefs.fit=value;prefs.scale=1;}
 else if(command==='set.wheelZoom'||command==='set.dragPan'){prefs[command.slice(4)]=Boolean(value);if(!value)viewControls.cancel();}
 else if(command==='set.zoomRange'){setViewScaleRange(value);prefs.scale=clampViewScale(prefs.scale);}
 else if(command==='set.scale')prefs.scale=clampViewScale(value);
 else if(command==='set.magnificationInterpolation')prefs.magnificationInterpolation=Boolean(value);
 else if(command==='set.renderEdge')prefs.renderEdge=Number(value)||0;
 else if(command==='set.offset'){Object.assign(prefs,{offsetX:Number(value.x)||0,offsetY:Number(value.y)||0});delete prefs.offsetPercentX;delete prefs.offsetPercentY;}
 else if(command==='set.offsetPercent')setViewOffsetPercents(prefs,value);
 else if(command==='center.view'){Object.assign(prefs,{offsetX:0,offsetY:0});delete prefs.offsetPercentX;delete prefs.offsetPercentY;}
 else if(command==='reset.view'){Object.assign(prefs,{fit:resource.defaultPreferences?.fit||'contain',scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0});delete prefs.offsetPercentX;delete prefs.offsetPercentY;}
 else if(command==='export.screenshot'){post({type:'live2d.capture',resourceName:resource.name,dataUrl:await api.compositeBackground(await capture(value),value?.background),exportOptions:value});return;}
 else if(command==='settings.observe'){settingsObserved=Boolean(value);if(value)send();return;}
 else if(command==='request.status'||command==='request.inventory'){send();return;}
 else return;
 if(recompose){await compose();if(prefs.hideBlackMasks&&['picture.variant','picture.face'].includes(command))void blackMasks.detect();}else{draw();send();}post({type:'library.preferences',itemId:resource.id,value:prefs});
}
function dispose(){wallpaperDetails?.dispose();blackMasks.dispose();pictureStream.dispose();layerPicking.dispose();viewControls.dispose();disposed=true;cancelAnimationFrame(drawFrame);clearInterval(statusTimer);sound?.dispose();images.clear();scene=null;}
bridge?.addEventListener('message',e=>command(e.data).catch(fail));window.addEventListener('resize',scheduleDraw);window.addEventListener('beforeunload',dispose);window.addEventListener('contextmenu',e=>{e.preventDefault();post({type:'host.openSettings'});});
function fail(error){if(disposed)return;api.error=String(error);document.querySelector('#loading').hidden=true;const e=document.querySelector('#error');e.hidden=false;e.textContent=String(error);rejectReady(error);}
(async()=>{
 const audioLoading=host.preview?Promise.resolve(null):resourceAudio(resource,prefs);
 manifest=await fetch(url(resource.modelFile)).then(r=>r.json());if(manifest.painting)source=await fetch(url(manifest.painting)).then(r=>r.json());source=normalizePicture(manifest,source);compositor=new PictureCompositor(source,image);compositor.blackMasks=blackMasks;compositor.textureScale=resource.superResolution?.scale||1;
 sound=await audioLoading;api.audio=sound?.audio;api.subtitles=sound?.subtitles;if(source.layouts.some(l=>l.originalCanvas&&(l.canvas.width>l.originalCanvas.width*1.01||l.canvas.height>l.originalCanvas.height*1.01))&&prefs.pictureFramingVersion!==2){api.layoutRepaired=true;Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,pictureFramingVersion:2});delete prefs.offsetPercentX;delete prefs.offsetPercentY;if(!host.preview)post({type:'library.preferences',itemId:resource.id,value:prefs});}await compose();if(disposed)return;document.querySelector('#loading').hidden=true;installExportBackground(api);api.thumbnailReady=true;api.getStatus=()=>({loaded:true,error:api.error});post({type:'live2d.ready', useRequest:host.useRequest,inventory:inventory(),animations:[]});
 wallpaperDetails?.ready();
 if(!host.preview&&(!resource.hasThumbnail||api.layoutRepaired)){
  if(prefs.hideBlackMasks)await blackMasks.detect();
  const preview=await compositor.compose(prefs,{edge:480});
  if(!disposed)post({type:'library.thumbnail',itemId:resource.id,dataUrl:thumb(preview)});
 }
 if(!host.preview&&resource.hasThumbnail&&prefs.hideBlackMasks)void blackMasks.detect();
 if(!host.preview)statusTimer=setInterval(()=>{if(!viewControls.dragging)send(false);},1000);resolveReady(true);
})().catch(error=>{
 if(host.useRequest)post({type:'live2d.loadError',useRequest:host.useRequest,error:String(error)});
 fail(error);
});
