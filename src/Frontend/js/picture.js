import {srImage} from './super-resolution.js';
import {installExportBackground} from './export-background.js';
import {loadCustomFonts} from './custom-fonts.js';
await loadCustomFonts(window.__HOST__?.resource?.customFonts||[]);
import {installLayerPicking,triangleContains} from './layer-picking.js';
// Paintingface geometry is expressed in sixteenths of a pixel.
import {applySceneBackground} from './scene-background.js';
import {capturePalette} from './palette.js';
import {installViewControls,clampViewScale,setViewScaleRange,viewScaleLimits} from './view-controls.js';
import {resourceAudio} from './resource-audio.js';
import {tileQuad,normalizePicture,PictureCompositor} from './picture-compositor.js';
const host=window.__HOST__,resource=host.resource,bridge=window.chrome?.webview;
const post=value=>bridge?.postMessage(value),url=file=>new URL(file,resource.rootUrl).href;
const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d');
const prefs={fit:'contain',scale:1,offsetX:0,offsetY:0,fps:30,...resource.preferences};
prefs.background=applySceneBackground(prefs.background);prefs.scale=clampViewScale(prefs.scale);
const images=new Map();let manifest,source,variant,face='',composite,sound,statusTimer,requestId=0,disposed=false;
let resolveReady,rejectReady;const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j});
const api={ready,capture,exportSize:(resolution='native')=>{const edge=['native','canvas'].includes(resolution)?Math.max(composite.width,composite.height):Number(resolution),s=edge/Math.max(composite.width,composite.height);return {width:Math.max(1,Math.round(composite.width*s)),height:Math.max(1,Math.round(composite.height*s))};},settings:prefs,dispose,getPictureInventory:()=>inventory(),composePicture:async(options={})=>{const merged={...prefs,...options},out=await compositor.compose(merged);return captureCanvas(out,options);},pictureFaces:()=>source.faces.map(f=>({id:f.id,label:f.label||f.id}))};window.__ALW__=api;
async function image(file){if(!images.has(file))images.set(file,srImage(resource,file).then(img=>{img.alwTextureScale=resource.superResolution?.scale||1;return img;}));return images.get(file);}
let compositor,solo=null,locate=null;
api.applySuperResolution=async descriptor=>{const old=resource.superResolution,previous=new Map(images);try{resource.superResolution=descriptor;images.clear();compositor.textureScale=descriptor?.scale||1;await compose();}catch(e){resource.superResolution=old;images.clear();for(const[k,v]of previous)images.set(k,v);compositor.textureScale=old?.scale||1;await compose();throw e;}return true;};
const viewControls=installViewControls({canvas,enabled:()=>prefs,get:()=>({scale:prefs.scale,offsetX:prefs.offsetX||0,offsetY:prefs.offsetY||0,centerX:innerWidth/2+(prefs.offsetX||0),centerY:innerHeight/2+(prefs.offsetY||0)}),set:next=>{Object.assign(prefs,next);prefs.offsetPercentX=100*prefs.offsetX/innerWidth;prefs.offsetPercentY=100*prefs.offsetY/innerHeight;draw();},changed:commit=>{send();if(commit&&!host.preview)post({type:'library.preferences',itemId:resource.id,value:prefs});}});
async function compose(){const request=++requestId;const result=await compositor.compose(prefs,{only:solo,locate});if(request!==requestId||disposed)return;composite=result;const selection=compositor.selection(prefs);variant=selection.variant;face=selection.face?.id||'';draw();send();}
function inventory(){return {pictureLayers:compositor.inventory(prefs),parts:[],drawables:[],counts:{parts:0,drawables:0}};}
function thumb(input,width=480,height=270,trim=false){
 const out=document.createElement('canvas');out.width=width;out.height=height;let x=0,y=0,w=input.width,h=input.height;
 if(trim){const data=input.getContext('2d').getImageData(0,0,w,h).data;let left=w,top=h,right=-1,bottom=-1;for(let py=0;py<h;py++)for(let px=0;px<w;px++)if(data[(py*w+px)*4+3]>0){left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);}if(right>=left){x=Math.max(0,left-4);y=Math.max(0,top-4);w=Math.min(input.width,right+5)-x;h=Math.min(input.height,bottom+5)-y;}}
 const scale=Math.min(width/w,height/h);const target=out.getContext('2d');target.imageSmoothingEnabled=false;target.drawImage(input,x,y,w,h,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);return out.toDataURL('image/png');
}
async function previewLayer(value){const canvas=await compositor.compose(prefs,{edge:640,smoothing:false,only:value.id,reveal:true,wireframe:value.wireframe}),context=await compositor.compose(prefs,{edge:640,smoothing:false,locate:value.id});post({type:'picture.preview',wallpaperId:resource.id,id:value.id,image:thumb(canvas,420,300,true),context:thumb(context,420,300)});}
function draw(){
 if(!composite||disposed)return;
 const dpr=prefs.renderEdge?prefs.renderEdge/Math.max(innerWidth,innerHeight):Math.min(devicePixelRatio,2);
 canvas.width=Math.max(1,Math.round(innerWidth*dpr));canvas.height=Math.max(1,Math.round(innerHeight*dpr));
 if(Number.isFinite(prefs.offsetPercentX))prefs.offsetX=innerWidth*prefs.offsetPercentX/100;if(Number.isFinite(prefs.offsetPercentY))prefs.offsetY=innerHeight*prefs.offsetPercentY/100;
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=prefs.magnificationInterpolation!==false;canvas.style.imageRendering=prefs.magnificationInterpolation===false?'pixelated':'auto';
 const sx=canvas.width/composite.width,sy=canvas.height/composite.height,fit=prefs.fit==='width'?sx:prefs.fit==='height'?sy:prefs.fit==='cover'?Math.max(sx,sy):Math.min(sx,sy),scale=fit*prefs.scale;
 ctx.drawImage(composite,canvas.width/2-composite.width*scale/2+(prefs.offsetX||0)*dpr,canvas.height/2-composite.height*scale/2+(prefs.offsetY||0)*dpr,composite.width*scale,composite.height*scale);
}
function captureCanvas(input,options={}){const resolution=options.resolution||'native',edge=['native','canvas'].includes(resolution)?Math.max(input.width,input.height):Number(resolution);if(!(edge>0&&edge<=16384))throw Error('分辨率无效');const out=document.createElement('canvas'),s=edge/Math.max(input.width,input.height);out.width=Math.max(1,Math.round(input.width*s));out.height=Math.max(1,Math.round(input.height*s));const context=out.getContext('2d');context.imageSmoothingEnabled=prefs.magnificationInterpolation!==false;context.drawImage(input,0,0,out.width,out.height);return out.toDataURL('image/png');}
function capture(options={}){return captureCanvas(composite,options);}
function send(){if(!composite||disposed)return;post({type:'live2d.status',inventory:inventory(),status:{title:resource.name,engine:{idlePoseId:variant?.id||'base',currentMotion:face||'原始表情',activeMotion:{loop:true}},settings:{...prefs,audio:sound?.audio.snapshot(),subtitles:sound?.subtitles.options},model:{originalWidth:composite.width,originalHeight:composite.height,textures:images.size,viewport:{width:innerWidth,height:innerHeight},exportDefault:{textureEdge:Math.max(composite.width,composite.height)}},config:{capabilities:{picture:true,video:false,live2d:false,pictureLayers:true},animations:[],activePictureFace:face,pictureVariants:(source?.variants||[]).map(v=>({id:v.id,label:v.label})),pictureFaces:source?[{id:'',label:'原始表情'},...source.faces.map(f=>({id:f.id,label:f.label||'表情 '+f.id}))]:[{id:'',label:'原始表情'},...(manifest.faces||[]).map((f,i)=>({id:f,label:'表情 '+(i+1)}))],activeHitAreas:[]}}});}
const layerPicking=installLayerPicking({canvas,resource,post,pick:(clientX,clientY)=>{
 const rect=canvas.getBoundingClientRect(),dpr=canvas.width/rect.width,sx=canvas.width/composite.width,sy=canvas.height/composite.height,fit=prefs.fit==='width'?sx:prefs.fit==='height'?sy:prefs.fit==='cover'?Math.max(sx,sy):Math.min(sx,sy),scale=fit*prefs.scale;
 const px=((clientX-rect.left)*dpr-(canvas.width-composite.width*scale)/2-(prefs.offsetX||0)*dpr)/scale,py=((clientY-rect.top)*dpr-(canvas.height-composite.height*scale)/2-(prefs.offsetY||0)*dpr)/scale;
 const {layout}=compositor.selection(prefs),x=px*layout.canvas.width/composite.width+(layout.origin?.[0]||0),y=py*layout.canvas.height/composite.height+(layout.origin?.[1]||0);
 return compositor.layers(prefs).filter(layer=>{const edit=prefs.pictureLayers?.[layer.id]||{};if((edit.opacity??1)<=0)return false;const lx=x-layer.position[0]-(edit.x||0),ly=y-layer.position[1]-(edit.y||0);return layer.tiles?.length?layer.tiles.some(t=>triangleContains(lx,ly,tileQuad(t),[0,1,2,2,3,0])):lx>=0&&ly>=0&&lx<=layer.size[0]&&ly<=layer.size[1];}).reverse().map(l=>({kind:'pictureLayers',id:l.id,name:l.name,parent:l.kind}));
}});
async function command(message){
 const {command,value}=message;if(disposed||message.type!=='runtime.command')return;
 let recompose=false;
 if(command==='set.fontFaces'){await loadCustomFonts(value);return;}
 if(command==='layer.pick'){layerPicking.command(value);return;}
 else if(await sound?.command(command,value)){}
 else if(command==='background.palette'){prefs.background=applySceneBackground({...prefs.background,...await capturePalette(capture({resolution:'512'})),mode:'palette'});}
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
 else if(command==='set.magnificationInterpolation'){prefs.magnificationInterpolation=Boolean(value);recompose=true;}
 else if(command==='set.renderEdge')prefs.renderEdge=Number(value)||0;
 else if(command==='set.offset'){Object.assign(prefs,{offsetX:Number(value.x)||0,offsetY:Number(value.y)||0});delete prefs.offsetPercentX;delete prefs.offsetPercentY;}
 else if(command==='set.offsetPercent')Object.assign(prefs,{offsetPercentX:Number(value.x)||0,offsetPercentY:Number(value.y)||0});
 else if(command==='reset.view'){Object.assign(prefs,{fit:resource.defaultPreferences?.fit||'contain',scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0});delete prefs.offsetPercentX;delete prefs.offsetPercentY;}
 else if(command==='export.screenshot'){post({type:'live2d.capture',resourceName:resource.name,dataUrl:await api.compositeBackground(capture(value),value?.background),exportOptions:value});return;}
 else if(command==='request.status'){send();return;}
 else return;
 if(recompose)await compose();else{draw();send();}post({type:'library.preferences',itemId:resource.id,value:prefs});
}
function dispose(){layerPicking.dispose();viewControls.dispose();disposed=true;clearInterval(statusTimer);sound?.dispose();}
bridge?.addEventListener('message',e=>command(e.data).catch(fail));window.addEventListener('resize',draw);window.addEventListener('beforeunload',dispose);window.addEventListener('contextmenu',e=>{e.preventDefault();post({type:'host.openSettings'});});
function fail(error){if(disposed)return;api.error=String(error);document.querySelector('#loading').hidden=true;const e=document.querySelector('#error');e.hidden=false;e.textContent=String(error);rejectReady(error);}
(async()=>{
 const audioLoading=host.preview?Promise.resolve(null):resourceAudio(resource,prefs);
 manifest=await fetch(url(resource.modelFile)).then(r=>r.json());if(manifest.painting)source=await fetch(url(manifest.painting)).then(r=>r.json());source=normalizePicture(manifest,source);compositor=new PictureCompositor(source,image);compositor.textureScale=resource.superResolution?.scale||1;
 sound=await audioLoading;api.audio=sound?.audio;api.subtitles=sound?.subtitles;if(source.layouts.some(l=>l.originalCanvas&&(l.canvas.width>l.originalCanvas.width*1.01||l.canvas.height>l.originalCanvas.height*1.01))&&prefs.pictureFramingVersion!==2){api.layoutRepaired=true;Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,pictureFramingVersion:2});delete prefs.offsetPercentX;delete prefs.offsetPercentY;if(!host.preview)post({type:'library.preferences',itemId:resource.id,value:prefs});}await compose();if(disposed)return;document.querySelector('#loading').hidden=true;installExportBackground(api);api.thumbnailReady=true;api.getStatus=()=>({loaded:true,error:api.error});post({type:'live2d.ready',inventory:inventory(),animations:[]});
 if(!host.preview&&(!resource.hasThumbnail||api.layoutRepaired)){const thumb=document.createElement('canvas');thumb.width=480;thumb.height=270;const c=thumb.getContext('2d'),s=Math.min(480/composite.width,270/composite.height);c.drawImage(composite,(480-composite.width*s)/2,(270-composite.height*s)/2,composite.width*s,composite.height*s);post({type:'library.thumbnail',itemId:resource.id,dataUrl:thumb.toDataURL('image/png')});}statusTimer=setInterval(send,1000);resolveReady(true);
})().catch(fail);
