import {srEntry,srImage,checkTextureLimit} from './super-resolution.js';
import {preserveSpineTextureSize} from './spine-texture-size.js';
import {installExportBackground} from './export-background.js';
import {loadCustomFonts} from './custom-fonts.js';
await loadCustomFonts(window.__HOST__?.resource?.customFonts||[]);
import {installLayerPicking} from './layer-picking.js';
import {createSharedFrameStream} from './shared-frame-stream.js';
import {applySceneBackground} from './scene-background.js';
import {installViewControls,clampViewScale,setViewScaleRange,viewScaleLimits} from './view-controls.js';
import {measureSpineBounds,unionBounds,nativeSize} from './spine-framing.js';
import {createSpineInspector} from './spine-inspector.js';
import {resourceAudio} from './resource-audio.js';
import {frameOptions,selectFrameLayer,validFrame} from './export-framing.js';
import {installLayerAnalysis} from './layer-analysis.js';
import {capturePalette} from './palette.js';
import {attachmentPoints,vertexBounds,stageGeometryRows,drawOrderOf} from './spine-geometry.js';
import {createSceneImageLayer,createSceneImageTexture} from './spine-scene-images.js';
import {spineAnimationBindings} from './spine-animation-bindings.js';
import {spineClipCatalog} from './spine-expressions.js';
import {compatibleAtlas} from './spine-atlas.js';
import {runtimeFor,adaptSkeleton43,adaptSpine38AnimationState} from './spine-runtime.js';
const host=window.__HOST__, resource=host.resource, canvas=document.getElementById('stage'), video=document.getElementById('video');
const bridge=window.chrome?.webview;
const post=value=>bridge?.postMessage(value);
const root=resource.rootUrl;
const url=file=>new URL(file,root).href;
let resolveReady,rejectReady;
const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject});
let disposed=false, paused=false, measuring=false,timer, frame, last=performance.now(), elapsed=0;
let sound,inspector,framingReport=null,exportFramingLocked=false,exportFrame=null,unrestrictedBounds=null;const framingCache=new Map();const spineLayers=[];const stageAnchors=new Map(),excludedGeometry=new Set();
let renderer,renderer43,managed,skeleton,state,data,animation,animationBindings,variants=resource.variants||[], textures={},bounds,originalWidth=1,originalHeight=1;
let expression='', clipCatalog;
const prefs={fit:'contain',scale:1,offsetX:0,offsetY:0,fps:60,...resource.preferences};
prefs.background=applySceneBackground(prefs.background);prefs.scale=clampViewScale(prefs.scale);
const loadStarted=performance.now(),loadTimings={cacheHits:0};
for(const [name,report]of Object.entries(resource.framingCache?.entries||{}))framingCache.set(name,report);
const api={ready,dispose,resource,settings:prefs,loadTimings};window.__ALW__=api;
const viewControls=installViewControls({canvas,enabled:()=>prefs,get:()=>({scale:prefs.scale,offsetX:prefs.offsetX||0,offsetY:prefs.offsetY||0,centerX:innerWidth/2+(prefs.offsetX||0),centerY:innerHeight/2+(prefs.offsetY||0)}),set:next=>{Object.assign(prefs,next);prefs.offsetPercentX=100*prefs.offsetX/innerWidth;prefs.offsetPercentY=100*prefs.offsetY/innerHeight;draw();},changed:commit=>{send(false);if(commit&&!host.preview)save();}});
const caption=id=>id==='normal'?'默认循环':id;
function expressions(){return [{id:'',label:'原始表情'},...[...(clipCatalog?.expressions||[])].map(id=>({id,label:'表情 '+id}))];}
function isImageClip(name){return Boolean(clipCatalog&&(clipCatalog.staticClips.has(name)||clipCatalog.expressions.has(name)));}
function animations(){return data?.animations.map(a=>({id:a.name,label:caption(a.name),category:'drag',imageExport:isImageClip(a.name)}))||[];}
function metrics(){return {durationSeconds:data?.findAnimation(animation)?.duration||0,originalWidth,originalHeight,spineFraming:framingReport?{...framingReport,mode:prefs.spineBoundsMode||'content',active:bounds,native:exportSize('native')}:null,textures:Object.keys(textures).length,spineVersions:[...new Set(spineLayers.map(l=>l.version).filter(Boolean))],externalSceneImages:spineLayers.filter(l=>l.isSceneImage).length,viewport:{width:innerWidth,height:innerHeight},exportDefault:exportSize('native'),renderer:1,resolution:devicePixelRatio};}
function status(){return {mode:host.mode,wallpaperId:resource.name,title:resource.name,engine:{currentMotion:animation,idlePoseId:animation,activeMotion:{group:animation,loop:true}},settings:{...prefs,paused,audio:sound?.audio.snapshot(),subtitles:sound?.subtitles.options},model:metrics(),config:{capabilities:{spine:true,live2d:false,spineLayers:true},animations:animations(),spineExpressions:clipCatalog?.expressions.size?expressions():[],activeSpineExpression:expression,spineExpressionLocked:isImageClip(animation),variants:variants.map(v=>({id:v.id,label:v.id})),activeVariant:prefs.variant||resource.defaultVariant||variants[0]?.id,activeHitAreas:[],inactiveHitAreas:[],pendingHitAreas:[],viewerMappings:[],errors:[],warnings:[]}};}
function inventory(){return {spineLayers:inspector?.inventory()||[],parts:[],drawables:[],counts:{parts:0,drawables:0}};}
function send(includeInventory=true){if(host.preview)return;post({type:'live2d.status',status:status(),...(includeInventory?{inventory:inventory()}: {})});}
function save(){post({type:'library.preferences',itemId:resource.id,value:prefs});}
function exportSize(resolution='native') {
  const textureEdge=Object.keys(textures).length?Math.max(...Object.values(textures).flatMap(t=>[t.width,t.height])):Math.max(originalWidth,originalHeight);
  const rect=exportFrame||bounds;
  if(resolution==='native'){const scale=resource.superResolution?.scale||1,size=nativeSize(rect,textureEdge);return {width:size.width*scale,height:size.height*scale,textureEdge:textureEdge*scale};}
  const edge=resolution==='canvas'?Math.max(originalWidth,originalHeight):Number(resolution);
  if(!Number.isFinite(edge)||edge<1||edge>32768)throw Error('不支持的导出分辨率');
  return {width:Math.max(1,Math.round(rect.width*edge/Math.max(rect.width,rect.height))),height:Math.max(1,Math.round(rect.height*edge/Math.max(rect.width,rect.height))),textureEdge};
}
function capture(resolution='native'){
  const size=exportSize(resolution),output=document.createElement('canvas');output.width=size.width;output.height=size.height;
  if(resource.type==='video')output.getContext('2d').drawImage(video,0,0,output.width,output.height);
  else {
    const w=canvas.width,h=canvas.height;canvas.width=size.width;canvas.height=size.height;draw(true);output.getContext('2d').drawImage(canvas,0,0);canvas.width=w;canvas.height=h;draw();
  }
  return output.toDataURL('image/png');
}
function thumbnail(){
  if(resource.hasThumbnail||disposed)return;
  const t=document.createElement('canvas');t.width=480;t.height=270;t.getContext('2d').drawImage(resource.type==='video'?video:canvas,0,0,480,270);
  post({type:'library.thumbnail',itemId:resource.id,dataUrl:t.toDataURL('image/png')});
}
async function loadLayer(desc){
  const atlasUrl=url(desc.atlas),[response,responseSkel]=await Promise.all([fetch(atlasUrl),fetch(url(desc.skel))]);if(!response.ok)throw Error('无法读取 atlas');if(!responseSkel.ok)throw Error('无法读取骨骼');
  const bytes=new Uint8Array(await responseSkel.arrayBuffer()),selected=await runtimeFor(bytes),rt=selected.runtime,modern=rt!==spine;
  const sourceText=await response.text(),text=modern?sourceText:compatibleAtlas(sourceText);
  const modernAtlas=modern?new rt.TextureAtlas(text):null;
  const context=modern?new rt.ManagedWebGLRenderingContext(managed.gl):managed;
  if(modern&&!renderer43){renderer43=new rt.SceneRenderer(canvas,context);renderer43.skeletonRenderer.pmaAdditiveBatching=false;}
  const pages=text.split(/\r?\n/).filter(line=>line.trim()&&!/^\s/.test(line)&&/\.(png|jpe?g|webp)$/i.test(line.trim())).map(line=>line.trim()),pageTextures={};
  await Promise.all(pages.map(async name=>{
    const source=new URL(name,atlasUrl).href;
    if(!textures[source]){const img=await srImage(resource,source);checkTextureLimit(managed.gl,img);const entry=srEntry(resource,source);textures[source]={image:img,width:entry?.width||img.naturalWidth,height:entry?.height||img.naturalHeight,gl:modern?new rt.GLTexture(context,img,modernAtlas.pages.find(p=>p.name===name)?.pma??false,true):new spine.webgl.GLTexture(managed,img,true)};}
    pageTextures[name]=textures[source];
  }));
  const lines=text.split(/\r?\n/).map(line=>line.replace(/[ \t]+$/,''));
  for(let n=0;n<lines.length;n++){
    const img=pageTextures[lines[n].trim()],match=lines[n+1]?.match(/^size:\s*([\d.]+),\s*([\d.]+)/);if(!img||!match)continue;
    const fx=img.width/Number(match[1]),fy=img.height/Number(match[2]);if(Math.abs(fx-1)<1e-6&&Math.abs(fy-1)<1e-6)continue;
    lines[n+1]=`size: ${img.width},${img.height}`;
    for(let k=n+2;k<lines.length&&!pageTextures[lines[k].trim()];k++)lines[k]=lines[k].replace(/^(\s*)(xy|size|orig|offset):\s*(-?[\d.]+),\s*(-?[\d.]+)(.*)$/,(_,space,key,x,y,end)=>`${space}${key}: ${Number(x)*fx},${Number(y)*fy}${end}`);
  }
  if(!modern)for(const t of Object.values(pageTextures))preserveSpineTextureSize(t.gl,t.width,t.height);
  const atlas=modernAtlas||new spine.TextureAtlas(lines.join('\n'),name=>pageTextures[name]?.gl||null);
  if(modern)for(const page of atlas.pages)page.setTexture(pageTextures[page.name].gl);
  const loader=new rt.AtlasAttachmentLoader(atlas),reader=selected.json?new rt.SkeletonJson(loader):new rt.SkeletonBinary(loader),data=reader.readSkeletonData(selected.json||bytes),skeleton=modern?adaptSkeleton43(new rt.Skeleton(data),rt):new rt.Skeleton(data);
  const skinName=desc.initialSkin||'1';
  if(data.findSkin(skinName)){const combined=new rt.Skin('auto');combined.addSkin(data.findSkin(skinName));if(skinName!=='default'&&data.findSkin('default'))combined.addSkin(data.findSkin('default'));skeleton.setSkin(combined);skeleton.setSlotsToSetupPose();}
  skeleton.x=desc.position?.[0]||0;skeleton.y=desc.position?.[1]||0;skeleton.scaleX=desc.scale?.[0]??1;skeleton.scaleY=desc.scale?.[1]??1;
  const state=new rt.AnimationState(new rt.AnimationStateData(data)),animation=data.findAnimation(desc.startingAnimation||'normal')?.name||data.animations[0]?.name;
  if(modern)state.getCurrent=index=>state.getTrack(index);
  else adaptSpine38AnimationState(state);
  if(animation)state.setAnimation(0,animation,desc.loop!==false);state.timeScale=desc.timeScale??1;state.apply(skeleton);skeleton.updateWorldTransform();
  return {skeleton,state,data,animation,desc,modern,version:selected.version};
}
function advance(dt){for(const layer of spineLayers){layer.state.update(dt);if(layer.modern)layer.skeleton.update(dt);layer.state.apply(layer.skeleton);layer.skeleton.updateWorldTransform();}}
async function spineLoad(){
  const variant=variants.find(v=>v.id===(prefs.variant||resource.defaultVariant))||variants[0];if(!variant)throw Error('没有可用的动态壁纸变体');
  const descriptor=fetch(url('source-skin.json')).then(r=>r.ok?r.json():null).catch(()=>null);
  managed=new spine.webgl.ManagedWebGLRenderingContext(canvas,{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true});renderer=new spine.webgl.SceneRenderer(canvas,managed);
  const descriptions=variant.layers?.length?variant.layers:[variant];
  for(const [index,desc]of descriptions.entries()){const layer=await loadLayer(desc);layer.id=(variant.id||'original')+':'+desc.skel+'@'+(desc.sortingOrder||0)+'#'+index;spineLayers.push(layer);}
  const main=spineLayers.find(l=>l.desc.skel===variant.skel)||spineLayers[0];({skeleton,state,data,animation}=main);
  clipCatalog=spineClipCatalog(data,await descriptor);
  expression=clipCatalog.expressions.has(prefs.spineExpression)?prefs.spineExpression:'';
  for(const [index,desc]of(variant.images||[]).entries()){
   const source=url(desc.file);if(!textures[source]){const image=await srImage(resource,source);checkTextureLimit(managed.gl,image);const entry=srEntry(resource,source);textures[source]={image,width:entry?.width||image.naturalWidth,height:entry?.height||image.naturalHeight,gl:createSceneImageTexture(managed,image)};}
   const layer=createSceneImageLayer(desc,textures[source]);layer.id=(variant.id||'original')+':image:'+desc.file+'#'+index;spineLayers.push(layer);
  }
  animationBindings=spineAnimationBindings(spineLayers,main);
  loadTimings.resourcesMs=performance.now()-loadStarted;setMagnificationInterpolation();
  spineLayers.sort((a,b)=>(a.desc.sortingOrder||0)-(b.desc.sortingOrder||0)||(a.desc.order||0)-(b.desc.order||0));
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const layer of spineLayers){const offset=new spine.Vector2(),size=new spine.Vector2();layer.skeleton.getBounds(offset,size,[]);if(size.x>0&&size.y>0){minX=Math.min(minX,offset.x);minY=Math.min(minY,offset.y);maxX=Math.max(maxX,offset.x+size.x);maxY=Math.max(maxY,offset.y+size.y);}}
  for(const layer of spineLayers){const offset=new spine.Vector2(),size=new spine.Vector2();layer.skeleton.getBounds(offset,size,[]);if(size.x>0&&size.y>0)stageAnchors.set(layer.id,{x:offset.x,y:offset.y,width:size.x,height:size.y});}
  inspector=createSpineInspector({layers:spineLayers,prefs,canvas,draw,post,resource,textures});
  installLayerAnalysis(api,()=>inspector.analysisRows(),post,()=>({...bounds}));
  if(!Number.isFinite(minX))throw Error('骨骼没有可见绘制区域');bounds={x:minX,y:minY,width:maxX-minX,height:maxY-minY};
  document.getElementById('loading').textContent='正在测量动态壁纸有效画面…';
  const measureStarted=performance.now();await measureCurrentFraming(animation);loadTimings.framingMs=performance.now()-measureStarted;
  if(framingReport.offstageExcluded?.length&&prefs.spineFramingVersion!==5){Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,spineFramingVersion:5});delete prefs.offsetPercentX;delete prefs.offsetPercentY;loadTimings.viewMigrated=true;if(!host.preview)save();}
  resize();frame=requestAnimationFrame(tick);
}
function resetTracks(name){
 animation=name;
 for(const layer of spineLayers){layer.state.clearTracks();layer.skeleton.setToSetupPose();layer.skeleton.x=layer.isSceneImage?0:layer.desc.position?.[0]||0;layer.skeleton.y=layer.isSceneImage?0:layer.desc.position?.[1]||0;
  const use=animationBindings.animationFor(layer,name);
  if(use)layer.state.setAnimation(0,use,layer.desc.loop!==false);
  const overlay=animationBindings.expressionFor(layer,isImageClip(name)?'':expression);
  if(overlay)layer.state.setAnimation(1,overlay,true);
  layer.state.apply(layer.skeleton);layer.skeleton.updateWorldTransform();}
}
function trackTimes(){return spineLayers.map(layer=>({id:layer.id,times:[0,1].map(index=>layer.state.getCurrent(index)?.trackTime??null)}));}
function restoreTrackTimes(tracks){
 for(const layer of spineLayers){
  const saved=tracks?.find(track=>track.id===layer.id);
  const times=saved?.times??[saved?.time];
  times.forEach((time,index)=>{const track=layer.state.getCurrent(index);if(track&&Number.isFinite(time))track.trackTime=time;});
  layer.state.apply(layer.skeleton);layer.skeleton.updateWorldTransform();
 }
}
async function selectExpression(name){
 if(!clipCatalog||(name!==''&&!clipCatalog.expressions.has(name)))return;
 await framingWork.catch(()=>{});
 if(isImageClip(animation)||name===expression)return;
 const tracks=trackTimes();
 expression=prefs.spineExpression=name;
 resetTracks(animation);restoreTrackTimes(tracks.map(({id,times})=>({id,times:[times[0]]})));
 draw();save();send(false);
}
function geometryBounds(){let result=null;for(const layer of spineLayers){const rows=drawOrderOf(layer.skeleton).map(slot=>({slot,rect:vertexBounds(attachmentPoints(slot))})).filter(r=>r.rect?.width>0&&r.rect?.height>0),filtered=stageGeometryRows(rows,stageAnchors.get(layer.id));for(const r of rows)unrestrictedBounds=unionBounds(unrestrictedBounds,r.rect);for(const r of filtered.excluded)excludedGeometry.add(layer.id+'/slot/'+r.slot.data.name);for(const r of filtered.included)result=unionBounds(result,r.rect);}return result;}
function frameMode(report){return prefs.spineBoundsMode==='raw'?report.raw:prefs.spineBoundsMode==='visible'?report.visible:prefs.spineBoundsMode==='transparent'?report.transparent:report.content;}
function applyFraming(report,override){framingReport=report;bounds={...(override||frameMode(report))};originalWidth=bounds.width;originalHeight=bounds.height;}
let framingWork=Promise.resolve();
function measureCurrentFraming(name,force=false){const work=framingWork.catch(()=>{}).then(()=>measureFraming(name,force));framingWork=work;return work;}
async function measureFraming(name,force=false){
 const overlay=isImageClip(name)?'':expression;
 const cacheName=overlay?JSON.stringify(['deform-v2',name,overlay]):name;
 if(!force&&framingCache.has(cacheName)){loadTimings.cacheHits++;const report=framingCache.get(cacheName);applyFraming(report);resetTracks(name);return report;}
 measuring=true;
 const frozen=api.thumbnailReady&&!host.preview?document.createElement('canvas'):null;
 if(frozen){frozen.width=canvas.width;frozen.height=canvas.height;frozen.getContext('2d').drawImage(canvas,0,0);Object.assign(frozen.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:12});document.body.append(frozen);}
 const wasWidth=canvas.width,wasHeight=canvas.height;resetTracks(name);excludedGeometry.clear();unrestrictedBounds=null;
 const duration=Math.max(0,...spineLayers.flatMap(l=>[0,1].map(index=>l.state.getCurrent(index)?.animation?.duration/Math.max(.001,Math.abs(l.state.timeScale||1))||0)));
 const copy=document.createElement('canvas'),ctx=copy.getContext('2d',{willReadFrequently:true});
 let report;
 try{report=await measureSpineBounds({duration,reset:()=>resetTracks(name),advance,geometry:geometryBounds,render:(raw,width,height)=>{
  bounds=raw;if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}if(copy.width!==width||copy.height!==height){copy.width=width;copy.height=height;}
  draw(true,{original:true});ctx.clearRect(0,0,width,height);ctx.drawImage(canvas,0,0);return ctx.getImageData(0,0,width,height).data;
 }});report.measuredRaw=report.raw;report.raw=unrestrictedBounds||report.raw;report.offstageExcluded=Array.from(excludedGeometry);framingCache.set(cacheName,report);if(resource.framingCache?.key)post({type:'spine.framing.cache',key:resource.framingCache.key,name:cacheName,report});applyFraming(report);}
 finally{canvas.width=wasWidth;canvas.height=wasHeight;resetTracks(name);measuring=false;last=performance.now();draw();frozen?.remove();}
 return report;
}
function setMagnificationInterpolation(){canvas.style.imageRendering=prefs.magnificationInterpolation===false?'pixelated':'auto';for(const t of Object.values(textures)){const gl=t.gl.context.gl;t.gl.bind();gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,prefs.magnificationInterpolation===false?gl.NEAREST:gl.LINEAR);}}
function resize(){if(!renderer)return;const ratio=prefs.renderEdge?prefs.renderEdge/Math.max(innerWidth,innerHeight):Math.min(2,devicePixelRatio);canvas.width=Math.max(1,Math.round(innerWidth*ratio));canvas.height=Math.max(1,Math.round(innerHeight*ratio));if(Number.isFinite(prefs.offsetPercentX))prefs.offsetX=innerWidth*prefs.offsetPercentX/100;if(Number.isFinite(prefs.offsetPercentY))prefs.offsetY=innerHeight*prefs.offsetPercentY/100;draw();}
function draw(exporting=false,options=exporting?{}:inspector?.options()||{}){
  if(disposed||!renderer||!bounds)return;
  const gl=managed.gl;gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  const cam=renderer.camera,ratio=canvas.width/canvas.height,rect=options.frame||((exporting&&exportFrame)?exportFrame:bounds);
  const base=exporting?1:(prefs.fit==='width'?bounds.width/canvas.width:prefs.fit==='height'?bounds.height/canvas.height:prefs.fit==='cover'?Math.min(bounds.width/canvas.width,bounds.height/canvas.height):Math.max(bounds.width/canvas.width,bounds.height/canvas.height));
  cam.viewportWidth=exporting?rect.width:canvas.width*base/(prefs.scale||1);cam.viewportHeight=exporting?rect.height:canvas.height*base/(prefs.scale||1);
  cam.position.x=rect.x+rect.width/2-(exporting?0:prefs.offsetX*(canvas.width/innerWidth)*base/(prefs.scale||1));cam.position.y=rect.y+rect.height/2+(exporting?0:prefs.offsetY*(canvas.height/innerHeight)*base/(prefs.scale||1));cam.zoom=1;cam.update();
  let activeRenderer=null;for(const layer of spineLayers){const target=layer.modern?renderer43:renderer;if(target!==activeRenderer){activeRenderer?.end();if(target!==renderer){const c=target.camera;c.viewportWidth=cam.viewportWidth;c.viewportHeight=cam.viewportHeight;c.position.x=cam.position.x;c.position.y=cam.position.y;c.zoom=1;c.update();}target.begin();activeRenderer=target;}const render=()=>layer.modern?target.drawSkeleton(layer.skeleton):target.drawSkeleton(layer.skeleton,true);inspector?inspector.renderLayer(layer,options,render):render();}activeRenderer?.end();
  if(!exporting)inspector?.drawHighlight(cam);
}
function tick(now){if(disposed)return;const dt=Math.min(.1,(now-last)/1000)*(prefs.playbackSpeed||1);if(now-last>=1000/prefs.fps){last=now;if(!paused&&!measuring){elapsed+=dt;advance(dt);draw();}}frame=requestAnimationFrame(tick);}
const layerPicking=installLayerPicking({canvas,resource,post,pick:(x,y)=>{const rect=canvas.getBoundingClientRect(),cam=renderer.camera;return inspector.pick(cam.position.x+((x-rect.left)/rect.width-.5)*cam.viewportWidth,cam.position.y+(.5-(y-rect.top)/rect.height)*cam.viewportHeight);}});
async function command(message){
  if(message?.type!=='runtime.command')return;const value=message.value;
  if(await sound?.command(message.command,value)){save();send();return;}
  switch(message.command){
    case 'set.fontFaces':await loadCustomFonts(value);return;
    case 'background.palette':prefs.background=applySceneBackground({...prefs.background,...await capturePalette(capture('512')),mode:'palette'});save();draw();send();return;
    case 'layer.pick':layerPicking.command(value);return;
    case 'set.background':prefs.background=applySceneBackground({...prefs.background,...value});draw();break;
    case 'set.spineBoundsMode':if(!['content','visible','raw','transparent'].includes(value))throw Error('画面范围无效');prefs.spineBoundsMode=value;applyFraming(framingReport);draw();break;
    case 'spine.remeasure':{const tracks=trackTimes();await measureCurrentFraming(animation,true);restoreTrackTimes(tracks);last=performance.now();draw();save();send();return;}
    case 'spine.export.plan':{const name=value.name;if(!data.findAnimation(name))return;const previous=animation,report=framingReport,rect={...bounds},tracks=trackTimes();
      try{const measured=await measureCurrentFraming(name),planned=frameMode(measured),edge=Math.max(...Object.values(textures).flatMap(t=>[t.width,t.height]));post({type:'spine.export.plan',wallpaperId:resource.id,name,mode:prefs.spineBoundsMode||'content',bounds:planned,native:{...nativeSize(planned,edge),textureEdge:edge}});}
      finally{resetTracks(previous);applyFraming(report,rect);restoreTrackTimes(tracks);last=performance.now();draw();}return;}
    case 'request.inventory':send(true);return;
    case 'spine.preview':inspector.preview(value,bounds);return;
    case 'spine.batch':for(const m of value.members||[])inspector.edit({id:m.id,reset:value.opacity===null,opacity:value.opacity});draw();save();send();return;
    case 'spine.layer':inspector.edit(value);draw();save();send();return;
    case 'spine.layers.reset':inspector.reset();draw();save();send();return;
    case 'spine.inspect':inspector.inspect(value);draw();send();return;
    case 'toggle.paused':return command({type:'runtime.command',command:'set.paused',value:!paused});
    case 'set.paused':paused=Boolean(value);sound?.audio.setPaused(paused);if(resource.type==='video'){if(paused)video.pause();else await video.play();}break;
    case 'set.fit':prefs.fit=value;prefs.scale=1;video.style.objectFit=value==='cover'?'cover':'contain';draw();break;
    case 'set.playbackSpeed':prefs.playbackSpeed=Math.max(.1,Math.min(3,Number(value)||1));break;
    case 'set.renderEdge':prefs.renderEdge=Number(value)||0;resize();break;
    case 'set.offsetPercent':prefs.offsetPercentX=Number(value.x)||0;prefs.offsetPercentY=Number(value.y)||0;resize();break;
    case 'set.wheelZoom':case 'set.dragPan':prefs[message.command.slice(4)]=Boolean(value);if(!value)viewControls.cancel();break;
    case 'set.zoomRange':setViewScaleRange(value);prefs.scale=clampViewScale(prefs.scale);draw();break;
    case 'set.scale':prefs.scale=clampViewScale(value);draw();break;
    case 'set.magnificationInterpolation':prefs.magnificationInterpolation=Boolean(value);setMagnificationInterpolation();draw();break;
    case 'set.offset':delete prefs.offsetPercentX;delete prefs.offsetPercentY;prefs.offsetX=Number(value.x)||0;prefs.offsetY=Number(value.y)||0;draw();break;
    case 'set.fps':prefs.fps=Number(value)||60;break;
    case 'animation.play':if(data?.findAnimation(value)){await measureCurrentFraming(value);last=performance.now();draw();}break;
    case 'spine.expression':await selectExpression(value);return;
    case 'reset.pose':if(state){resetTracks(animation);draw();}if(resource.type==='video')video.currentTime=0;break;
    case 'center.view':delete prefs.offsetPercentX;delete prefs.offsetPercentY;Object.assign(prefs,{offsetX:0,offsetY:0});draw();break;
    case 'reset.view':delete prefs.offsetPercentX;delete prefs.offsetPercentY;Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,fit:resource.defaultPreferences?.fit||'contain'});draw();break;
    case 'export.screenshot':post({type:'live2d.capture',dataUrl:await api.compositeBackground(capture(value?.resolution),value?.background),resourceName:resource.name,exportOptions:value});break;
  }
  if(resource.type==='video')video.style.transform=`translate(${prefs.offsetX}px,${prefs.offsetY}px) scale(${prefs.scale})`;
  if(message.command.startsWith('set.')||['center.view','reset.view'].includes(message.command))save();send();
}
function dispose(){if(disposed)return;layerPicking.dispose();frameStream.dispose();viewControls.dispose();inspector?.dispose();disposed=true;sound?.dispose();cancelAnimationFrame(frame);clearInterval(timer);video.pause();Object.values(textures).forEach(t=>t.gl.dispose());renderer?.dispose();renderer43?.dispose();}
api.applySuperResolution=async descriptor=>{
 const replacements=[];for(const[file,t]of Object.entries(textures)){const image=await srImage(resource,file,descriptor);checkTextureLimit(managed.gl,image);replacements.push({t,image,old:t.image});}
 try{for(const{t,image}of replacements){t.gl._image=image;t.gl.update(t.gl.useMipMaps);if(managed.gl.getError()!==managed.gl.NO_ERROR)throw Error('无法加载超分纹理，显存可能不足');t.image=image;}}
 catch(e){for(const{t,old}of replacements){t.gl._image=old;t.gl.update(t.gl.useMipMaps);t.image=old;}setMagnificationInterpolation();throw e;}
 resource.superResolution=descriptor;setMagnificationInterpolation();draw();send();return true;
};
api.setPaused=p=>command({type:'runtime.command',command:'set.paused',value:p});api.capture=options=>capture(typeof options==='string'?options:options?.resolution);api.getStatus=()=>({loaded:!disposed,elapsed,paused,measuring,animation,expression,durationSeconds:data?.findAnimation(animation)?.duration||0,error:api.error,bounds,framing:framingReport,layers:spineLayers.length,declared:{x:data?.x,y:data?.y,width:data?.width,height:data?.height}});
api.snapshotExportState=()=>({kind:'spine',animation,expression,variant:prefs.variant||resource.defaultVariant,spineBoundsMode:prefs.spineBoundsMode||'content',framingBounds:{...bounds},spineLayers:structuredClone(prefs.spineLayers||{}),tracks:trackTimes()});
api.restoreExportState=(value,apply=true,applyCurrentState=true)=>{
 if(host.preview)cancelAnimationFrame(frame);
 if(value?.spineBoundsMode)prefs.spineBoundsMode=value.spineBoundsMode;
 if(framingReport)applyFraming(framingReport);
 if(value?.framingBounds)bounds={...value.framingBounds};
 if(apply&&value?.spineLayers)prefs.spineLayers=structuredClone(value.spineLayers);else if(!apply)delete prefs.spineLayers;
 if(applyCurrentState&&typeof value?.expression==='string')expression=clipCatalog.expressions.has(value.expression)?value.expression:'';
 if(!applyCurrentState)expression='';
 resetTracks(data.findAnimation(value?.animation)?.name||animation);
 if(applyCurrentState)restoreTrackTimes(value?.tracks);
 return true;
};
api.prepareSpinePicture=async name=>{
 cancelAnimationFrame(frame);
 const clip=data.findAnimation(name);
 if(!clip||!isImageClip(name))throw Error('所选动作没有可单独导出的静态画面或表情');
 await measureCurrentFraming(name);
 // For expressions with animated accents, use the middle of the authored
 // clip so the export includes effects that start after the first frame.
 let time=clip.duration/(2*Math.max(.001,Math.abs(state.timeScale||1)));
 while(time>1e-6){const step=Math.min(time,1/30);advance(step);time-=step;}
};
api.configureExportFraming=async(names,options={})=>{
 cancelAnimationFrame(frame);clearInterval(timer);exportFramingLocked=false;exportFrame=null;
 const {mode,layer}=frameOptions(options),rows=inspector.inventory().flatMap(l=>[{id:l.id,name:l.name,aliases:l.kind==='image'?[l.file]:[],layer:l},...l.slots.map(s=>({id:s.id,name:l.kind==='image'?s.id:s.name,aliases:l.kind==='image'?[]:[s.attachment],slot:s,index:s.exportIndex}))]);
 const selected=mode==='layer'?selectFrameLayer(layer,rows):null;let combined=null;
 for(const name of names){
  const report=await measureCurrentFraming(name);
  if(mode==='canvas'){combined=unionBounds(combined,report.raw);continue;}
  if(selected){
   resetTracks(name);const duration=options.duration>0?options.duration:data.findAnimation(name)?.duration||0,count=24;let time=0;
   for(let n=0;n<count;n++){const target=duration*n/(count-1);while(target-time>1e-6){const dt=Math.min(1/30,target-time);advance(dt);time+=dt;}
    const now=inspector.inventory(),l=now.find(l=>l.id===selected.id),s=now.flatMap(l=>l.slots).find(s=>s.id===selected.id);
    let rect=s?.rect;if(l)for(const slot of l.slots)rect=unionBounds(rect,slot.rect);if(validFrame(rect))combined=unionBounds(combined,rect);
   }
  }else if(Object.keys(prefs.spineLayers||{}).length){
   const w=canvas.width,h=canvas.height,copy=document.createElement('canvas'),ctx=copy.getContext('2d',{willReadFrequently:true});
   try{const measured=await measureSpineBounds({duration:options.duration>0?options.duration:report.duration,reset:()=>resetTracks(name),advance,geometry:geometryBounds,render:(raw,width,height)=>{bounds=raw;canvas.width=copy.width=width;canvas.height=copy.height=height;draw(true,{});ctx.clearRect(0,0,width,height);ctx.drawImage(canvas,0,0);return ctx.getImageData(0,0,width,height).data;}});if(!measured.empty)combined=unionBounds(combined,measured.content);}
   finally{canvas.width=w;canvas.height=h;}
  }else combined=unionBounds(combined,frameMode(report));
 }
 if(!validFrame(combined))throw Error('所选动画中没有可导出的画面范围');
 applyFraming(framingReport);exportFrame={...combined};exportFramingLocked=true;resetTracks(names[0]);
 return {mode,layer:selected?{id:selected.id,index:selected.index}:null,bounds:exportFrame,native:exportSize('native'),samples:'animation-union'};
};
api.prepareExport=async name=>{cancelAnimationFrame(frame);clearInterval(timer);const clip=data.findAnimation(name);if(!clip)throw Error('动画不存在');if(!exportFramingLocked)await measureCurrentFraming(name);resetTracks(name);return {duration:clip.duration||3};};
api.exportSize=exportSize;api.exportAnimations=animations;installExportBackground(api);
api.exportFrame=async(dt,resolution)=>{advance(dt/1000);return capture(resolution);};
let streamCopy=null,streamContext=null;
const frameStream=createSharedFrameStream({bridge,size:exportSize,
 start:(options,size)=>{cancelAnimationFrame(frame);clearInterval(timer);canvas.width=size.width;canvas.height=size.height;streamCopy=document.createElement('canvas');streamCopy.width=size.width;streamCopy.height=size.height;streamContext=streamCopy.getContext('2d',{willReadFrequently:true});},
 frame:(pixels,dt,options,size)=>{advance(dt/1000);draw(true);if(options.opaqueBlack){streamContext.fillStyle='#000000';streamContext.fillRect(0,0,size.width,size.height);}else streamContext.clearRect(0,0,size.width,size.height);streamContext.drawImage(canvas,0,0);pixels.set(streamContext.getImageData(0,0,size.width,size.height).data);},
 end:()=>{if(streamCopy)streamCopy.width=streamCopy.height=1;streamCopy=streamContext=null;}});
api.streamExport=options=>frameStream.run(options);
bridge?.addEventListener('message',e=>command(e.data).catch(fail));
window.addEventListener('resize',resize);window.addEventListener('beforeunload',dispose);
window.addEventListener('contextmenu',e=>{e.preventDefault();post({type:'host.openSettings'});});
window.addEventListener('keydown',e=>{if(e.key==='F10')post({type:'host.openSettings'});if(e.code==='Space'){e.preventDefault();api.setPaused(!paused);}});
function fail(error){api.error=String(error);document.getElementById('loading').hidden=true;const box=document.getElementById('error');box.hidden=false;box.textContent=String(error);rejectReady(error);}
(async()=>{
  const audioLoading=host.preview?Promise.resolve(null):resourceAudio(resource,prefs);
  if(resource.type==='video') {
    canvas.style.display='none';video.style.display='block';video.style.objectFit=prefs.fit==='cover'?'cover':'contain';video.style.transform=`translate(${prefs.offsetX}px,${prefs.offsetY}px) scale(${prefs.scale})`;video.src=url(resource.modelFile);await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('无法播放视频'));});originalWidth=video.videoWidth;originalHeight=video.videoHeight;await video.play();
  } else await spineLoad();
  sound=await audioLoading;api.audio=sound?.audio;api.subtitles=sound?.subtitles;
  loadTimings.readyMs=performance.now()-loadStarted;document.getElementById('loading').hidden=true;api.thumbnailReady=true;send();post({type:'live2d.ready', useRequest:host.useRequest,inventory:inventory(),animations:animations().map(a=>a.id)});timer=host.preview?null:setInterval(()=>send(false),1000);setTimeout(thumbnail,700);resolveReady(true);
})().catch(error=>{
 if(host.useRequest)post({type:'live2d.loadError',useRequest:host.useRequest,error:String(error)});
 fail(error);
});
