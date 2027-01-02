import {srEntry,srImage,checkTextureLimit} from './super-resolution.js';
import {preserveSpineTextureSize} from './spine-texture-size.js';
import {installExportBackground} from './export-background.js';
import {loadCustomFonts} from './custom-fonts.js';
await loadCustomFonts(window.__HOST__?.resource?.customFonts||[]);
import {installLayerPicking} from './layer-picking.js';
import {createSharedFrameStream} from './shared-frame-stream.js';
import {applySceneBackground} from './scene-background.js';
import {installViewControls,clampViewScale,setViewScaleRange,viewScaleLimits,cameraState,setViewOffsetPercents} from './view-controls.js';
import {alphaBounds,measureSpineBounds,unionBounds,nativeSize} from './spine-framing.js';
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
import {correctSpinePremultipliedAlpha,spineAtlasAlpha} from './spine-alpha.js';
import {createSpineInteractionRules,spineActionCueTime} from './spine-interactions.js';
import {createBlackMasks} from './black-masks.js';
import {createSpineEffects} from './spine-effects.js';
import {webglRendererName} from './utils.js';
import {motionFraction,motionProgressReporter,seekMotionTime} from './motion-progress.js';
import {animationLabel} from './animation-catalog.js';
import {createWallpaperDetails} from './wallpaper-details.js';
const host=window.__HOST__, resource=host.resource, canvas=document.getElementById('stage'), video=document.getElementById('video');
const bridge=host.webExport?window.__ALW_WEB_BRIDGE__:window.chrome?.webview;
const post=value=>bridge?.postMessage(value);
const root=resource.rootUrl;
const url=file=>new URL(file,root).href;
let resolveReady,rejectReady;
const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject});
let disposed=false, paused=false, measuring=false,timer, frame, last=performance.now(), elapsed=0;
let sound,inspector,blackMasks,framingReport=null,exportFramingLocked=false,exportFrame=null,unrestrictedBounds=null;const framingCache=new Map();const spineLayers=[];const stageAnchors=new Map(),excludedGeometry=new Set();
let renderer,renderer43,managed,skeleton,state,data,animation,animationBindings,variants=resource.variants||[], textures={},bounds,originalWidth=1,originalHeight=1;
let expression='', clipCatalog;
let interaction,mainLayer,interactionIdle,startupIdle,sourceLanguage,interactionRun=null,interactionExpression='',pointer=null,guideHover=null;
let activeVariant,interactionSourceRequest,interactionSourceStatus='',voiceRequest,interactionSequence=0;
const wallpaperDetails=createWallpaperDetails({
 host,bridge,video:resource.type==='video'?video:null,
 state:()=>({sceneId:activeVariant?.id,motion:animation,paused}),
});
let effects,effectsSource,effectsRequest,effectsStatus='',effectsTime=0;
let cameraDirty=false,lastDraw=0,gpuRenderer=null;
let settingsObserved=host.settingsObserved!==false;
let layerPreview=null,previewFrame=0;
let nextInteractionAt=0,expressionUntil=0,lastActionName='',lastActionAt=0;
let motionToken=0;
const motionProgress=motionProgressReporter(resource.id,post,()=>{
 const track=state?.getCurrent(0);
 if(measuring||!track)return null;
 const progress=motionFraction(track.trackTime,track.animationEnd-track.animationStart,track.loop);
 return progress===null?null:{group:animation,token:motionToken,progress};
});
const voiceLines=new Map();
const guide=document.createElement('canvas');
guide.id='spine-interaction-guide';
Object.assign(guide.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'4'});
guide.hidden=true;document.body.append(guide);
const prefs={fit:'contain',scale:1,offsetX:0,offsetY:0,fps:60,...resource.preferences};
prefs.background=applySceneBackground(prefs.background);prefs.scale=clampViewScale(prefs.scale);
const loadStarted=performance.now(),loadTimings={cacheHits:0};
for(const [name,report]of Object.entries(resource.framingCache?.entries||{}))framingCache.set(name,report);
const api={ready,dispose,resource,settings:prefs,loadTimings};window.__ALW__=api;
const viewControls=installViewControls({canvas,enabled:()=>prefs,canPan:e=>!hitAt(e.clientX,e.clientY),get:()=>({scale:prefs.scale,offsetX:prefs.offsetX||0,offsetY:prefs.offsetY||0,centerX:innerWidth/2+(prefs.offsetX||0),centerY:innerHeight/2+(prefs.offsetY||0)}),set:next=>{Object.assign(prefs,next);prefs.offsetPercentX=100*prefs.offsetX/innerWidth;prefs.offsetPercentY=100*prefs.offsetY/innerHeight;cameraDirty=true;},changed:commit=>{
 if(!host.preview&&settingsObserved)post({type:'wallpaper.camera',itemId:resource.id,camera:cameraState(prefs)});
 if(commit&&!host.preview)save();
}});
const caption=id=>id==='normal'?'默认循环':id;
function expressions(){return [{id:'',label:'原始表情'},...[...(clipCatalog?.expressions||[])].map(id=>({id,label:'表情 '+id}))];}
function isImageClip(name){return Boolean(clipCatalog&&(clipCatalog.staticClips.has(name)||clipCatalog.expressions.has(name)));}
function animations(){return data?.animations.map(a=>({id:a.name,label:caption(a.name),category:'drag',imageExport:isImageClip(a.name)}))||[];}
function metrics(){return {durationSeconds:data?.findAnimation(animation)?.duration||0,originalWidth,originalHeight,spineFraming:framingReport?{...framingReport,mode:prefs.spineBoundsMode||'content',active:bounds,native:exportSize('native')}:null,textures:Object.keys(textures).length,spineVersions:[...new Set(spineLayers.map(l=>l.version).filter(Boolean))],externalSceneImages:spineLayers.filter(l=>l.isSceneImage).length,effectsLayers:effects?.groups.length||0,effectsStatus,viewport:{width:innerWidth,height:innerHeight},exportDefault:exportSize('native'),renderer:1,gpuRenderer,resolution:devicePixelRatio};}
function status(){return {mode:host.mode,wallpaperId:resource.name,title:resource.name,engine:{currentMotion:animation,idlePoseId:interactionIdle||animation,activeMotion:{group:animation,loop:!interactionRun}},settings:{...prefs,paused,audio:sound?.audio.snapshot(),music:sound?.music.snapshot(),subtitles:sound?.subtitles.options},model:metrics(),config:{capabilities:{spine:true,live2d:false,spineLayers:true,spineInteraction:!!interaction?.areas.length,spineCensored:!!data?.animations.some(a=>a.name.endsWith('_hx'))},animations:animations(),spineExpressions:clipCatalog?.expressions.size?expressions():[],activeSpineExpression:interactionExpression||expression,spineExpressionLocked:isImageClip(animation),spineInteractionSource:interactionSourceStatus,variants:variants.map(v=>({id:v.id,label:v.id})),activeVariant:prefs.variant||resource.defaultVariant||variants[0]?.id,activeHitAreas:activeAreas().map(area=>area.name),inactiveHitAreas:[],pendingHitAreas:[],viewerMappings:[],errors:[],warnings:[]}};}
function inventory(){return {spineLayers:inspector?.inventory()||[],parts:[],drawables:[],counts:{parts:0,drawables:0}};}
function send(includeInventory=false){if(host.preview||!settingsObserved)return;post({type:'live2d.status',status:status(),...(includeInventory?{inventory:inventory()}: {})});}
function save(){post({type:'library.preferences',itemId:resource.id,value:prefs});}
function exportSize(resolution='native',rect=exportFrame||bounds) {
  const textureEdge=Object.keys(textures).length?Math.max(...Object.values(textures).flatMap(t=>[t.width,t.height])):Math.max(originalWidth,originalHeight);
  if(resolution==='native'){const scale=resource.superResolution?.scale||1,size=nativeSize(rect,textureEdge);return {width:size.width*scale,height:size.height*scale,textureEdge:textureEdge*scale};}
  const edge=resolution==='canvas'?Math.max(originalWidth,originalHeight):Number(resolution);
  if(!Number.isFinite(edge)||edge<1||edge>32768)throw Error('不支持的导出分辨率');
  return {width:Math.max(1,Math.round(rect.width*edge/Math.max(rect.width,rect.height))),height:Math.max(1,Math.round(rect.height*edge/Math.max(rect.width,rect.height))),textureEdge};
}
function captureCanvas(resolution,options){
  const size=exportSize(resolution,options.frame),output=document.createElement('canvas');output.width=size.width;output.height=size.height;
  if(resource.type==='video')output.getContext('2d').drawImage(video,0,0,output.width,output.height);
  else {
    const w=canvas.width,h=canvas.height;
    try{
      canvas.width=size.width;canvas.height=size.height;draw(true,options);
      output.getContext('2d').drawImage(canvas,0,0);
    }finally{canvas.width=w;canvas.height=h;draw();}
  }
  return output;
}
function capture(resolution='native',options={}){
  return captureCanvas(resolution,options).toDataURL('image/png');
}
async function captureThumbnail(){
  await framingWork;
  if(prefs.hideBlackMasks&&!blackMasks.snapshot().scanned)await blackMasks.detect();
  const frame={...(exportFrame||bounds)};
  const output=captureCanvas('512',{frame});
  if(!blackMasks.active())return output.toDataURL('image/png');
  // The preview's final aspect ratio comes from the rendered pixels after
  // masking. The original animation framing is also used for exports.
  const ctx=output.getContext('2d'),{width,height}=output;
  const region=alphaBounds(ctx.getImageData(0,0,width,height).data,width,height);
  if(!region||region.width===width&&region.height===height)return output.toDataURL('image/png');
  const sx=frame.width/width,sy=frame.height/height;
  const left=Math.max(0,region.x-1),top=Math.max(0,region.y-1);
  const right=Math.min(width,region.x+region.width+1),bottom=Math.min(height,region.y+region.height+1);
  const tight={x:frame.x+left*sx,y:frame.y+(height-bottom)*sy,width:(right-left)*sx,height:(bottom-top)*sy};
  return captureCanvas('512',{frame:tight}).toDataURL('image/png');
}
async function thumbnail(){
  if(resource.hasThumbnail||disposed||host.preview)return;
  try{
    if(resource.type!=='video'){
      const dataUrl=await captureThumbnail();
      if(!disposed)post({type:'library.thumbnail',itemId:resource.id,dataUrl});
      return;
    }
    const t=document.createElement('canvas');t.width=480;t.height=270;t.getContext('2d').drawImage(video,0,0,480,270);
    post({type:'library.thumbnail',itemId:resource.id,dataUrl:t.toDataURL('image/png')});
  }catch(error){console.warn('Thumbnail capture failed',error);}
}
async function loadLayer(desc){
  const atlasUrl=url(desc.atlas),[response,responseSkel]=await Promise.all([fetch(atlasUrl),fetch(url(desc.skel))]);if(!response.ok)throw Error('无法读取 atlas');if(!responseSkel.ok)throw Error('无法读取骨骼');
  const bytes=new Uint8Array(await responseSkel.arrayBuffer()),selected=await runtimeFor(bytes),rt=selected.runtime,modern=rt!==spine;
  const sourceText=await response.text(),alpha=spineAtlasAlpha(sourceText),text=modern?sourceText:compatibleAtlas(sourceText);
  const modernAtlas=modern?new rt.TextureAtlas(text):null;
  const context=modern?new rt.ManagedWebGLRenderingContext(managed.gl):managed;
  if(modern&&!renderer43){renderer43=new rt.SceneRenderer(canvas,context);correctSpinePremultipliedAlpha(renderer43,rt.Shader);renderer43.skeletonRenderer.pmaAdditiveBatching=false;}
  const pages=text.split(/\r?\n/).filter(line=>line.trim()&&!/^\s/.test(line)&&/\.(png|jpe?g|webp)$/i.test(line.trim())).map(line=>line.trim()),pageTextures={};
  await Promise.all(pages.map(async name=>{
    const source=new URL(name,atlasUrl).href;
    if(!textures[source]){const img=await srImage(resource,source);checkTextureLimit(managed.gl,img);const entry=srEntry(resource,source);const gl=modern?new rt.GLTexture(context,img,modernAtlas.pages.find(p=>p.name===name)?.pma??false,true):alpha.get(name)===false?createSceneImageTexture(managed,img):new spine.webgl.GLTexture(managed,img,true);textures[source]={image:img,width:entry?.width||img.naturalWidth,height:entry?.height||img.naturalHeight,gl};}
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
  return {skeleton,state,data,animation,desc,modern,version:selected.version,skin:skinName,rt};
}
function advance(dt){for(const layer of spineLayers){layer.state.update(dt);if(layer.modern)layer.skeleton.update(dt);layer.state.apply(layer.skeleton);layer.skeleton.updateWorldTransform();}}
async function spineLoad(){
  const variant=activeVariant=variants.find(v=>v.id===(prefs.variant||resource.defaultVariant))||variants[0];if(!variant)throw Error('没有可用的动态壁纸变体');
  const read=file=>fetch(url(file)).then(r=>r.ok?r.json():null).catch(()=>null);
  const source=Promise.all([read('source-model.json'),read('source-skin.json'),read('download-manifest.json')]);
  managed=new spine.webgl.ManagedWebGLRenderingContext(canvas,{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true});renderer=new spine.webgl.SceneRenderer(canvas,managed);correctSpinePremultipliedAlpha(renderer,spine.webgl.Shader);
  gpuRenderer=webglRendererName(managed.gl);
  const descriptions=variant.layers?.length?variant.layers:[variant];
  for(const [index,desc]of descriptions.entries()){const layer=await loadLayer(desc);layer.id=(variant.id||'original')+':'+desc.skel+'@'+(desc.sortingOrder||0)+'#'+index;spineLayers.push(layer);}
  const main=mainLayer=spineLayers.find(l=>l.desc.skel===variant.skel)||spineLayers[0];({skeleton,state,data,animation}=main);
  const [model,descriptor,receipt]=await source;
  sourceLanguage=receipt?.server;
  clipCatalog=spineClipCatalog(data,descriptor);
  const exportedInteraction=resource.spineInteractionSource;
  interaction=createSpineInteractionRules(exportedInteraction?{...model,hitAreas:exportedInteraction.hitAreas}:model||variant,exportedInteraction?.descriptor||descriptor,hasAnimation);
  startupIdle=interactionIdle=hasAnimation(interaction.defaultIdle)?interaction.defaultIdle:animation;
  animation=visualClip(interactionIdle);
  expression=clipCatalog.expressions.has(prefs.spineExpression)?prefs.spineExpression:'';
  if(!host.preview&&!host.webExport&&!interaction.areas.length)interactionSourceStatus='loading';
  for(const [index,desc]of(variant.images||[]).entries()){
   const source=url(desc.file);if(!textures[source]){const image=await srImage(resource,source);checkTextureLimit(managed.gl,image);const entry=srEntry(resource,source);textures[source]={image,width:entry?.width||image.naturalWidth,height:entry?.height||image.naturalHeight,gl:createSceneImageTexture(managed,image)};}
   const layer=createSceneImageLayer(desc,textures[source]);layer.id=(variant.id||'original')+':image:'+desc.file+'#'+index;spineLayers.push(layer);
  }
  animationBindings=spineAnimationBindings(spineLayers,main);
  loadTimings.resourcesMs=performance.now()-loadStarted;setMagnificationInterpolation();
  spineLayers.sort((a,b)=>(a.desc.sortingOrder||0)-(b.desc.sortingOrder||0)||(a.desc.order||0)-(b.desc.order||0));
  let initialBounds=null;
  const offset=new spine.Vector2(),size=new spine.Vector2();
  for(const layer of spineLayers){
   layer.skeleton.getBounds(offset,size,[]);
   if(size.x<=0||size.y<=0)continue;
   const anchor={x:offset.x,y:offset.y,width:size.x,height:size.y};
   stageAnchors.set(layer.id,anchor);initialBounds=unionBounds(initialBounds,anchor);
  }
  inspector=createSpineInspector({layers:spineLayers,prefs,canvas,draw,post,resource,textures});
  blackMasks=createBlackMasks({resource,prefs,getRows:()=>inspector.blackMaskRows(),refresh:()=>{draw();send();},post,save:()=>{if(!host.preview)save();}});
  inspector.setBlackMasks(blackMasks);
  api.analyzeBlackMasks=()=>blackMasks.detect();
  installLayerAnalysis(api,()=>inspector.analysisRows(),post,()=>({...bounds}));
  if(!initialBounds)throw Error('骨骼没有可见绘制区域');bounds=initialBounds;
  if(resource.spineEffectsSource)installEffects(resource.spineEffectsSource);
  document.getElementById('loading').textContent='正在测量动态壁纸有效画面…';
  const measureStarted=performance.now();await measureCurrentFraming(animation);loadTimings.framingMs=performance.now()-measureStarted;
  if(framingReport.offstageExcluded?.length&&prefs.spineFramingVersion!==5){Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,spineFramingVersion:5});delete prefs.offsetPercentX;delete prefs.offsetPercentY;loadTimings.viewMigrated=true;if(!host.preview)save();}
  if(host.preview&&effects)await effects.seek(0);
  resize();frame=requestAnimationFrame(tick);
}
function requestEffects(){
 if(!activeVariant||host.preview||host.webExport||!bridge||prefs.spineEffects===false||effects||effectsRequest||effectsStatus==='unavailable')return;
 if(effectsSource){
  installEffects(effectsSource);
  return;
 }
 effectsStatus='loading';effectsRequest=crypto.randomUUID();
 post({type:'spine.effects.request',itemId:resource.id,request:effectsRequest,variant:activeVariant.id});
}
function installEffects(source){
 if(!source?.layers?.some(layer=>layer.groups?.length)){effectsStatus='unavailable';return;}
 effects?.dispose();
 effects=createSpineEffects(managed,spine.webgl.Shader,source,spineLayers,{offline:!!host.preview,render:()=>{if(!measuring)draw();}});
 effects.groups.sort((a,b)=>a.spec.order-b.spec.order);
 effectsStatus='ready';
 updateEffectPlayback();
}
function updateEffectPlayback(){
 effects?.setPlayback({enabled:prefs.spineEffects!==false,paused:paused||measuring||!!host.preview,speed:prefs.playbackSpeed||1,action:animation});
}
function resetTracks(name,loop=true){
 animation=name;
 motionToken++;
 updateEffectPlayback();
 for(const layer of spineLayers){layer.state.clearTracks();layer.skeleton.setToSetupPose();layer.skeleton.x=layer.isSceneImage?0:layer.desc.position?.[0]||0;layer.skeleton.y=layer.isSceneImage?0:layer.desc.position?.[1]||0;
  const use=animationBindings.animationFor(layer,name);
  if(use)layer.state.setAnimation(0,use,layer===mainLayer&&!loop?false:layer.desc.loop!==false);
  const overlay=animationBindings.expressionFor(layer,isImageClip(name)?'':interactionExpression||expression);
  if(overlay)layer.state.setAnimation(1,overlay,true);
  layer.state.apply(layer.skeleton);layer.skeleton.updateWorldTransform();}
}
function seekSpineMotion(progress){
 const main=state?.getCurrent(0);
 const time=main&&seekMotionTime(progress,main.animationEnd-main.animationStart);
 if(time==null)return;
 for(const layer of spineLayers){
  const track=layer.state.getCurrent(0);
  if(!track)continue;
  const duration=track.animationEnd-track.animationStart;
  if(duration<=0)continue;
  const trackTime=track===main?time:track.loop?time%duration:Math.min(time,duration);
  track.trackTime=track.trackLast=track.nextTrackLast=trackTime;
  track.animationLast=track.nextAnimationLast=track.getAnimationTime();
  layer.state.apply(layer.skeleton);
  layer.skeleton.updateWorldTransform();
 }
 sound?.audio.stop();
 if(interactionRun&&time>=spineActionCueTime(main.animation))interactionRun.voicePlayed=true;
 last=performance.now();
 draw();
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
 if(isImageClip(animation)||name===expression&&!interactionExpression)return;
 const tracks=trackTimes();
 interactionExpression='';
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
 const overlay=isImageClip(name)?'':interactionExpression||expression;
 const cacheName=overlay?JSON.stringify(['alpha-v3',name,overlay]):name;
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
 finally{canvas.width=wasWidth;canvas.height=wasHeight;resetTracks(name);measuring=false;updateEffectPlayback();last=performance.now();draw();frozen?.remove();}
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
  let activeRenderer=null,effectIndex=0;
  const groups=!options.original&&!options.only&&effects?.visible(options.effects)?effects.groups:[];
  function drawEffectsBefore(order){
   while(effectIndex<groups.length&&groups[effectIndex].spec.order<order){
    activeRenderer?.end();activeRenderer=null;
    effects.draw(groups[effectIndex++],cam,options.effects);
   }
  }
  for(const layer of spineLayers){
   drawEffectsBefore(layer.desc.sortingOrder||0);
   const target=layer.modern?renderer43:renderer;
   if(target!==activeRenderer){activeRenderer?.end();if(target!==renderer){const c=target.camera;c.viewportWidth=cam.viewportWidth;c.viewportHeight=cam.viewportHeight;c.position.x=cam.position.x;c.position.y=cam.position.y;c.zoom=1;c.update();}target.begin();activeRenderer=target;}
   const render=()=>layer.modern?target.drawSkeleton(layer.skeleton):target.drawSkeleton(layer.skeleton,true);
   inspector?inspector.renderLayer(layer,options,render):render();
  }
  drawEffectsBefore(Infinity);
  activeRenderer?.end();
  if(!exporting){inspector?.drawHighlight(cam);drawGuide(cam);}
}
function tick(now){
 if(disposed)return;
 if(!measuring&&now-lastDraw>=1000/prefs.fps-1){
  if(!paused){const dt=Math.min(.1,(now-last)/1000)*(prefs.playbackSpeed||1);elapsed+=dt;advance(dt);updateInteraction();}
  if(!paused||cameraDirty){lastDraw=now;cameraDirty=false;draw();if(!paused)wallpaperDetails?.frame();}
  motionProgress.update();
  last=now;
 }
 frame=requestAnimationFrame(tick);
}
function queueLayerPreview(value){
 layerPreview=value;
 if(previewFrame)return;
 const flush=()=>{
  if(disposed){previewFrame=0;return;}
  if(!layerPreview){previewFrame=0;return;}
  if(viewControls.dragging||measuring){previewFrame=requestAnimationFrame(flush);return;}
  previewFrame=0;
  const request=layerPreview;layerPreview=null;
  inspector.preview(request,bounds);
 };
 previewFrame=requestAnimationFrame(flush);
}
function hasAnimation(name){return typeof name==='string'&&Boolean(data?.findAnimation(name));}
function visualClip(name){
 const alternate=name+'_hx';
 return prefs.censored&&hasAnimation(alternate)?alternate:name;
}
function interactionContext(){
 return {idle:interactionIdle,skin:mainLayer?.skin,action:animation?.replace(/_hx$/,''),affinity:100};
}
function activeAreas(){
 if(host.preview||!interaction||measuring||interactionRun||isImageClip(animation))return [];
 const context=interactionContext();
 return interaction.areas.filter(area=>interaction.active(area,context));
}
function hitAt(x,y){
 if(prefs.click===false||paused||layerPicking.active||performance.now()<nextInteractionAt)return null;
 const cam=renderer?.camera,rect=canvas.getBoundingClientRect();
 if(!cam||!rect.width||!rect.height)return null;
 const px=cam.position.x+((x-rect.left)/rect.width-.5)*cam.viewportWidth;
 const py=cam.position.y+(.5-(y-rect.top)/rect.height)*cam.viewportHeight;
 return activeAreas().filter(({rect:r})=>px>=r.x&&px<=r.x+r.width&&py>=r.y&&py<=r.y+r.height)
  .sort((a,b)=>a.rect.width*a.rect.height-b.rect.width*b.rect.height)[0]||null;
}
function drawGuide(cam){
 const areas=prefs.guide?activeAreas():[];
 guide.hidden=!areas.length;
 if(guide.hidden)return;
 if(guide.width!==canvas.width||guide.height!==canvas.height){guide.width=canvas.width;guide.height=canvas.height;}
 const ctx=guide.getContext('2d'),sx=guide.width/cam.viewportWidth,sy=guide.height/cam.viewportHeight;
 const enabled=prefs.click!==false&&!paused,context=interactionContext();
 ctx.clearRect(0,0,guide.width,guide.height);ctx.lineWidth=Math.max(1,devicePixelRatio*1.5);
 ctx.setLineDash(enabled?[]:[6,4]);
 for(const area of areas){
  const r=area.rect,hover=area===guideHover&&enabled,canDrag=interaction.gestures(area,context).drag;
  ctx.strokeStyle=enabled?(hover||canDrag?'#72e5ff':'#ffd85e'):'#a9a9a9';
  ctx.fillStyle=enabled?(hover?'rgba(114,229,255,.25)':'rgba(255,216,94,.13)'):'rgba(169,169,169,.08)';
  const x=(r.x-cam.position.x+cam.viewportWidth/2)*sx,y=(cam.position.y+cam.viewportHeight/2-r.y-r.height)*sy;
  ctx.fillRect(x,y,r.width*sx,r.height*sy);ctx.strokeRect(x,y,r.width*sx,r.height*sy);
 }
}
function setInteractionSkin(name){
 for(const layer of spineLayers){
  const skin=layer.rt&&layer.data.findSkin(name);
  if(!skin)continue;
  const combined=new layer.rt.Skin('auto');
  const base=layer.data.findSkin('default');
  if(base&&base!==skin)combined.addSkin(base);
  combined.addSkin(skin);
  layer.skeleton.setSkin(combined);layer.skeleton.setSlotsToSetupPose();layer.skin=name;
 }
}
function playSpineVoice(event,clip){
 const selected=event&&interaction.expressionFor(event,interactionIdle);
 interactionExpression=clipCatalog.expressions.has(selected)?selected:'';
 const audio=sound?.audio;
 const mapped=clip&&audio?.manifest?.actions?.[clip.replace(/_hx$/,'')];
 const pack=audio?.voiceVariant,key=pack+'\n'+event;
 const line=audio?.manifest?.streams?.find(line=>line.event===event)||mapped||voiceLines.get(key);
 const dialogue=interaction.dialogueFor(event);
 const texts={...(sourceLanguage&&typeof dialogue==='string'?{[sourceLanguage]:dialogue}:{}),...line?.texts};
 for(const [language,events] of Object.entries(audio?.manifest?.dialogue||{})){
  const text=events?.[event]?.text;
  if(typeof text==='string'&&text)texts[language]=text;
 }
 sound?.subtitles.showText(texts);
 if(!audio?.enabled)return;
 if(line)audio.onAction(clip||event,{line,authoredTiming:true});
 else if(event&&!host.preview&&!host.webExport&&bridge&&/^[\w]+$/.test(event)){
  const request=crypto.randomUUID();
  audio.stop();audio.lastAction=clip||event;audio.triggerState='loading';
  voiceRequest={request,event,clip,pack,sequence:interactionSequence,key};
  post({type:'spine.interaction.voice',request,itemId:resource.id,event,pack});
 }
}
function applyInteractionExpression(){
 for(const layer of spineLayers){
  layer.state.clearTrack(1);
  const overlay=animationBindings.expressionFor(layer,interactionExpression||expression);
  if(overlay)layer.state.setAnimation(1,overlay,true);
 }
}
function interruptSpineInteraction(){
 interactionSequence++;voiceRequest=null;expressionUntil=0;
}
function startInteraction(action,fromPointer=false){
 if(!action)return;
 const now=performance.now(),name=action.clips[0]||action.event;
 if(fromPointer&&(now<nextInteractionAt||sound?.audio.busy||voiceRequest)||
    name&&name===lastActionName&&(interactionRun||now-lastActionAt<850))return;
 interruptSpineInteraction();
 if(fromPointer)nextInteractionAt=now+Math.max(850,Math.min(10000,(action.cooldown||0)*1000));
 lastActionName=name;lastActionAt=now;
 if(action.skin!=null&&mainLayer.data.findSkin(String(action.skin)))setInteractionSkin(String(action.skin));
 const nextIdle=hasAnimation(action.nextIdle)?action.nextIdle:interactionIdle;
 interactionExpression='';
 if(action.clips.length){
  interactionRun={remaining:action.clips.slice(1),nextIdle,event:action.event,voicePlayed:false};
  resetTracks(visualClip(action.clips[0]),false);
  updateInteraction();
 }else{
  const changed=interactionIdle!==nextIdle;
  interactionIdle=nextIdle;
  if(action.event)playSpineVoice(action.event);
  if(changed)resetTracks(visualClip(interactionIdle));
  else applyInteractionExpression();
  if(interactionExpression)expressionUntil=now+3000;
 }
 draw();send();
}
function updateInteraction(){
 if(!interactionRun){
  if(expressionUntil&&performance.now()>=expressionUntil&&!sound?.audio.busy&&!voiceRequest){
   const tracks=trackTimes();
   expressionUntil=0;interactionExpression='';resetTracks(animation);restoreTrackTimes(tracks.map(({id,times})=>({id,times:[times[0]]})));send(false);
  }
  return;
 }
 const track=state.getCurrent(0);
 if(!interactionRun.voicePlayed&&track&&track.trackTime+1e-5>=spineActionCueTime(track.animation)){
  interactionRun.voicePlayed=true;
  playSpineVoice(interactionRun.event,animation);
  applyInteractionExpression();
  send(false);
 }
 if(track&&track.trackTime+1e-5<track.animation.duration)return;
 const next=interactionRun.remaining.shift();
 if(next){resetTracks(visualClip(next),false);return;}
 interactionIdle=interactionRun.nextIdle;
 interactionRun=null;interactionExpression='';
 nextInteractionAt=Math.max(nextInteractionAt,performance.now()+300);
 resetTracks(visualClip(interactionIdle));send();
}
const layerPicking=installLayerPicking({canvas,resource,post,pick:(x,y)=>{const rect=canvas.getBoundingClientRect(),cam=renderer.camera;return inspector.pick(cam.position.x+((x-rect.left)/rect.width-.5)*cam.viewportWidth,cam.position.y+(.5-(y-rect.top)/rect.height)*cam.viewportHeight);}});
canvas.addEventListener('pointerdown',event=>{
 if(event.button!==0||!event.isPrimary||pointer)return;
 const area=hitAt(event.clientX,event.clientY);
 if(area){event.preventDefault();pointer={area,id:event.pointerId,x:event.clientX,y:event.clientY};canvas.setPointerCapture(event.pointerId);}
});
canvas.addEventListener('pointerup',event=>{
 if(pointer?.id!==event.pointerId)return;
 const {area,x,y}=pointer;pointer=null;
 const dragged=Math.hypot(event.clientX-x,event.clientY-y)>=8;
 if(activeAreas().includes(area)&&(dragged||hitAt(event.clientX,event.clientY)===area))startInteraction(interaction.resolve(area,interactionContext(),dragged),true);
});
canvas.addEventListener('pointermove',event=>{
 const area=hitAt(event.clientX,event.clientY);
 if(area===guideHover)return;
 guideHover=area;
 if(!viewControls.dragging&&!layerPicking.active)canvas.style.cursor=area?(interaction.gestures(area,interactionContext()).click?'pointer':'grab'):'';
 if(prefs.guide&&renderer)drawGuide(renderer.camera);
});
canvas.addEventListener('pointerleave',()=>{guideHover=null;if(!viewControls.dragging&&!layerPicking.active)canvas.style.cursor='';});
for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{if(pointer?.id===event.pointerId)pointer=null;});
async function command(message){
  if(message?.type!=='runtime.command')return;const value=message.value;
  if(await blackMasks?.command(message.command,value))return;
  if(await sound?.command(message.command,value)){if(message.command!=='set.defaultMusic')save();send();return;}
  switch(message.command){
    case 'spine.effects.result':
      if(value.request!==effectsRequest)return;
      effectsRequest=null;
      if(value.error)effectsStatus='failed';
      else{
       effectsSource=value.result;
       if(!effectsSource?.layers?.length)effectsStatus='unavailable';
       else if(prefs.spineEffects!==false){
        try{installEffects(effectsSource);}
        catch(error){effectsStatus='failed';console.warn('Spine effects could not load',error);}
       }else effectsStatus='';
      }
      draw();send(false);return;
    case 'set.spineEffects':
      prefs.spineEffects=Boolean(value);
      if(prefs.spineEffects)requestEffects();
      else if(effects){effects.dispose();effects=null;effectsStatus='';}
      draw();break;
    case 'spine.interaction.source.result': {
      if(value.request!==interactionSourceRequest)return;
      interactionSourceRequest=null;
      const source=value.result;
      if(source?.hitAreas?.length){
       interaction=createSpineInteractionRules(source,source.descriptor,hasAnimation);
       sourceLanguage=source.server;clipCatalog=spineClipCatalog(data,source.descriptor);
       if(hasAnimation(interaction.defaultIdle))startupIdle=interaction.defaultIdle;
       interactionSourceStatus='linked';
      }else interactionSourceStatus=value.error?'failed':'unavailable';
      draw();send(false);return;
    }
    case 'spine.interaction.voice.result': {
      const request=voiceRequest;
      if(!request||value.request!==request.request)return;
      voiceRequest=null;
      const audio=sound?.audio;
      if(!audio||!audio.enabled||request.sequence!==interactionSequence)return;
      const line=value.result;
      const returnedPack=line&&line.server+':'+line.variant;
      if(audio.voiceVariant!==request.pack&&audio.voiceVariant!==returnedPack)return;
      if(line?.file){
       voiceLines.set(request.key,line);
       audio.rememberLine(line,request.clip);
       audio.onAction(request.clip||request.event,{line,authoredTiming:true});
      }else{
       audio.triggerState=value.error?'error':'unmapped';
       audio.error=value.error||null;
      }
      send(false);return;
    }
    case 'set.fontFaces':await loadCustomFonts(value);return;
    case 'background.palette':prefs.background=applySceneBackground({...prefs.background,...await capturePalette(capture('512')),mode:'palette'});save();draw();send();return;
    case 'layer.pick':layerPicking.command(value);return;
    case 'set.background':prefs.background=applySceneBackground({...prefs.background,...value});draw();break;
    case 'set.spineBoundsMode':if(!['content','visible','raw','transparent'].includes(value))throw Error('画面范围无效');prefs.spineBoundsMode=value;applyFraming(framingReport);draw();break;
    case 'spine.remeasure':{const tracks=trackTimes();await measureCurrentFraming(animation,true);restoreTrackTimes(tracks);last=performance.now();draw();save();send();return;}
    case 'spine.export.plan':{const name=value.name;if(!data.findAnimation(name))return;const previous=animation,report=framingReport,rect={...bounds},tracks=trackTimes();
      try{const measured=await measureCurrentFraming(name),planned=frameMode(measured),edge=Math.max(...Object.values(textures).flatMap(t=>[t.width,t.height]));post({type:'spine.export.plan',wallpaperId:resource.id,name,mode:prefs.spineBoundsMode||'content',bounds:planned,native:{...nativeSize(planned,edge),textureEdge:edge}});}
      finally{resetTracks(previous);applyFraming(report,rect);restoreTrackTimes(tracks);last=performance.now();draw();}return;}
    case 'settings.observe':settingsObserved=Boolean(value);if(value)send();else motionProgress.observe(false);return;
    case 'motion.progress.observe':if(!host.preview)motionProgress.observe(value);return;
    case 'motion.seek':
      if(!host.preview&&value?.itemId===resource.id&&Number.isSafeInteger(value.reply)){
       if(value.token===motionToken&&!measuring)seekSpineMotion(value.progress);
       motionProgress.update(value.reply);
      }
      return;
    case 'request.status':send(false);return;
    case 'request.inventory':send(true);return;
    case 'spine.preview':queueLayerPreview(value);return;
    case 'spine.preview.cancel':layerPreview=null;return;
    case 'spine.batch':for(const m of value.members||[])inspector.edit({id:m.id,reset:value.opacity===null,opacity:value.opacity});draw();save();send(true);return;
    case 'spine.layer':inspector.edit(value);draw();save();send();return;
    case 'spine.layers.reset':inspector.reset();draw();save();send(true);return;
    case 'spine.inspect':inspector.inspect(value);draw();send();return;
    case 'toggle.paused':return command({type:'runtime.command',command:'set.paused',value:!paused});
    case 'set.paused':paused=Boolean(value);sound?.audio.setPaused(paused);sound?.music.setPaused(paused);if(resource.type==='video'){if(paused)video.pause();else await video.play();}else{updateEffectPlayback();draw();}break;
    case 'set.guide':prefs.guide=Boolean(value);draw();break;
    case 'set.click':prefs.click=Boolean(value);pointer=null;draw();break;
    case 'set.censored':prefs.censored=Boolean(value);if(data){interruptSpineInteraction();interactionRun=null;interactionExpression='';await measureCurrentFraming(visualClip(interactionIdle));draw();}break;
    case 'set.fit':prefs.fit=value;if(!host.webExport)prefs.scale=1;video.style.objectFit=value==='cover'?'cover':'contain';draw();break;
    case 'set.playbackSpeed':prefs.playbackSpeed=Math.max(.1,Math.min(3,Number(value)||1));updateEffectPlayback();break;
    case 'set.renderEdge':prefs.renderEdge=Number(value)||0;resize();break;
    case 'set.offsetPercent':setViewOffsetPercents(prefs,value);resize();break;
    case 'set.wheelZoom':case 'set.dragPan':prefs[message.command.slice(4)]=Boolean(value);if(!value)viewControls.cancel();break;
    case 'set.zoomRange':setViewScaleRange(value);prefs.scale=clampViewScale(prefs.scale);draw();break;
    case 'set.scale':prefs.scale=clampViewScale(value);draw();break;
    case 'set.magnificationInterpolation':prefs.magnificationInterpolation=Boolean(value);setMagnificationInterpolation();draw();break;
    case 'set.offset':delete prefs.offsetPercentX;delete prefs.offsetPercentY;prefs.offsetX=Number(value.x)||0;prefs.offsetY=Number(value.y)||0;draw();break;
    case 'set.fps':prefs.fps=Number(value)||60;break;
    case 'animation.play':if(hasAnimation(value)){
      await framingWork.catch(()=>{});
      const now=performance.now();
      if(!isImageClip(value)&&value.replace(/_hx$/,'')===lastActionName?.replace(/_hx$/,'')&&
         (interactionRun||now-lastActionAt<850))return;
      interruptSpineInteraction();
      interactionRun=null;interactionExpression='';sound?.audio.stop();sound?.subtitles.showText(null);
      const action=interaction.selectAnimation(value,interactionContext(),startupIdle);
      if(isImageClip(value)||action.idle){
       if(action.idle)interactionIdle=action.idle;
       await measureCurrentFraming(visualClip(value));last=performance.now();draw();
      }else{
       if(paused&&!host.webExport){paused=false;sound?.audio.setPaused(false);}
       startInteraction(action);
      }
    }break;
    case 'spine.expression':await selectExpression(value);if(prefs.hideBlackMasks)void blackMasks.detect();return;
    case 'reset.pose':if(state){interruptSpineInteraction();interactionRun=null;interactionExpression='';interactionIdle=startupIdle;sound?.audio.stop();sound?.subtitles.showText(null);await measureCurrentFraming(visualClip(interactionIdle));effects?.reset();draw();}if(resource.type==='video')video.currentTime=0;break;
    case 'center.view':delete prefs.offsetPercentX;delete prefs.offsetPercentY;Object.assign(prefs,{offsetX:0,offsetY:0});draw();break;
    case 'reset.view':delete prefs.offsetPercentX;delete prefs.offsetPercentY;Object.assign(prefs,{scale:resource.defaultPreferences?.scale??1,offsetX:0,offsetY:0,fit:resource.defaultPreferences?.fit||'contain'});draw();break;
    case 'export.screenshot':{
      let png;
      if(value?.applySpineEffects===true&&!effects){
        // An explicitly enabled effect may be absent from the foreground.
        // Let the export worker load it without changing playback preferences.
        post({type:'spine.capture.background',itemId:resource.id,options:value});return;
      }
      png=capture(value?.resolution,{effects:value?.applySpineEffects});
      post({type:'live2d.capture',dataUrl:await api.compositeBackground(png,value?.background),resourceName:resource.name,exportOptions:value});break;
    }
  }
  if(resource.type==='video')video.style.transform=`translate(${prefs.offsetX}px,${prefs.offsetY}px) scale(${prefs.scale})`;
  if(prefs.hideBlackMasks&&['animation.play'].includes(message.command))void blackMasks.detect();
  if(message.command.startsWith('set.')||['center.view','reset.view'].includes(message.command))save();send();
}
function dispose(){if(disposed)return;wallpaperDetails?.dispose();blackMasks?.dispose();layerPicking.dispose();frameStream.dispose();viewControls.dispose();inspector?.dispose();disposed=true;effects?.dispose();sound?.dispose();cancelAnimationFrame(frame);cancelAnimationFrame(previewFrame);clearInterval(timer);video.pause();Object.values(textures).forEach(t=>t.gl.dispose());renderer?.dispose();renderer43?.dispose();}
api.applySuperResolution=async descriptor=>{
 const replacements=[];for(const[file,t]of Object.entries(textures)){const image=await srImage(resource,file,descriptor);checkTextureLimit(managed.gl,image);replacements.push({t,image,old:t.image});}
 try{for(const{t,image}of replacements){t.gl._image=image;t.gl.update(t.gl.useMipMaps);if(managed.gl.getError()!==managed.gl.NO_ERROR)throw Error('无法加载超分纹理，显存可能不足');t.image=image;}}
 catch(e){for(const{t,old}of replacements){t.gl._image=old;t.gl.update(t.gl.useMipMaps);t.image=old;}setMagnificationInterpolation();throw e;}
 resource.superResolution=descriptor;blackMasks?.invalidate();if(prefs.hideBlackMasks)await blackMasks.detect();setMagnificationInterpolation();draw();send();return true;
};
api.setPaused=p=>command({type:'runtime.command',command:'set.paused',value:p});api.capture=options=>capture(typeof options==='string'?options:options?.resolution);api.getStatus=()=>({loaded:!disposed,elapsed,paused,measuring,animation,expression,durationSeconds:data?.findAnimation(animation)?.duration||0,error:api.error,bounds,framing:framingReport,layers:spineLayers.length,declared:{x:data?.x,y:data?.y,width:data?.width,height:data?.height}});
api.captureThumbnail=captureThumbnail;
api.getAnimations=animations;
if(host.webExport)api.getAnimationLabel=(id,language)=>id==='normal'
 ? ({en:'Default loop', ja:'既定のループ'})[language]||caption(id)
 : animationLabel(id,language);
api.snapshotExportState=()=>({kind:'spine',animation,expression:interactionExpression||expression,skin:mainLayer?.skin,variant:prefs.variant||resource.defaultVariant,spineBoundsMode:prefs.spineBoundsMode||'content',framingBounds:{...bounds},spineLayers:structuredClone(prefs.spineLayers||{}),tracks:trackTimes(),effectsTime:effects?.elapsed()||0});
api.restoreExportState=async(value,apply=true,applyCurrentState=true)=>{
 if(host.preview)cancelAnimationFrame(frame);
 if(value?.spineBoundsMode)prefs.spineBoundsMode=value.spineBoundsMode;
 if(framingReport)applyFraming(framingReport);
 if(value?.framingBounds)bounds={...value.framingBounds};
 if(apply&&value?.spineLayers)prefs.spineLayers=structuredClone(value.spineLayers);else if(!apply)delete prefs.spineLayers;
 if(applyCurrentState&&typeof value?.expression==='string')expression=clipCatalog.expressions.has(value.expression)?value.expression:'';
 if(applyCurrentState&&value?.skin&&mainLayer?.skin!==value.skin)setInteractionSkin(value.skin);
 if(!applyCurrentState)expression='';
 resetTracks(data.findAnimation(value?.animation)?.name||animation);
 if(applyCurrentState)restoreTrackTimes(value?.tracks);
 if(host.preview&&effects)await effects.seek(applyCurrentState?value?.effectsTime||0:0);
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
api.prepareExport=async name=>{cancelAnimationFrame(frame);clearInterval(timer);const clip=data.findAnimation(name);if(!clip)throw Error('动画不存在');if(!exportFramingLocked)await measureCurrentFraming(name);resetTracks(name);effectsTime=0;if(effects)await effects.seek(0);return {duration:clip.duration||3,voiceEvent:spineActionCueTime(clip)/Math.max(.001,Math.abs(state.timeScale||1))};};
api.exportSize=exportSize;api.exportAnimations=animations;installExportBackground(api);
async function advanceExport(dt){
 advance(dt/1000);
 effectsTime+=dt/1000;
 if(effects)await effects.seek(effectsTime);
}
api.exportFrame=async(dt,resolution)=>{await advanceExport(dt);return capture(resolution);};
let streamCopy=null,streamContext=null;
const frameStream=createSharedFrameStream({bridge,size:exportSize,
 start:(options,size)=>{cancelAnimationFrame(frame);clearInterval(timer);canvas.width=size.width;canvas.height=size.height;streamCopy=document.createElement('canvas');streamCopy.width=size.width;streamCopy.height=size.height;streamContext=streamCopy.getContext('2d',{willReadFrequently:true});},
 frame:async(pixels,dt,options,size)=>{await advanceExport(dt);draw(true);if(options.opaqueBlack){streamContext.fillStyle='#000000';streamContext.fillRect(0,0,size.width,size.height);}else streamContext.clearRect(0,0,size.width,size.height);streamContext.drawImage(canvas,0,0);pixels.set(streamContext.getImageData(0,0,size.width,size.height).data);},
 end:()=>{if(streamCopy)streamCopy.width=streamCopy.height=1;streamCopy=streamContext=null;}});
api.streamExport=options=>frameStream.run(options);
bridge?.addEventListener('message',e=>command(e.data).catch(fail));
window.addEventListener('resize',resize);window.addEventListener('beforeunload',dispose);
window.addEventListener('contextmenu',e=>{e.preventDefault();post({type:'host.openSettings'});});
window.addEventListener('keydown',e=>{if(e.key==='F10')post({type:'host.openSettings'});if(e.code==='Space'&&!host.webExport){e.preventDefault();api.setPaused(!paused);}});
function fail(error){api.error=String(error);document.getElementById('loading').hidden=true;const box=document.getElementById('error');box.hidden=false;box.textContent=String(error);rejectReady(error);}
(async()=>{
  const audioLoading=host.preview?Promise.resolve(null):resourceAudio(resource,prefs);
  if(resource.type==='video') {
    canvas.style.display='none';video.style.display='block';video.style.objectFit=prefs.fit==='cover'?'cover':'contain';video.style.transform=`translate(${prefs.offsetX}px,${prefs.offsetY}px) scale(${prefs.scale})`;video.src=url(resource.modelFile);await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('无法播放视频'));});originalWidth=video.videoWidth;originalHeight=video.videoHeight;await video.play();
  } else await spineLoad();
  sound=await audioLoading;api.audio=sound?.audio;api.subtitles=sound?.subtitles;
  wallpaperDetails?.ready();
  loadTimings.readyMs=performance.now()-loadStarted;document.getElementById('loading').hidden=true;api.thumbnailReady=true;if(prefs.hideBlackMasks&&!host.preview)void blackMasks.detect();requestEffects();send();post({type:'live2d.ready', useRequest:host.useRequest,animations:animations().map(a=>a.id)});timer=host.preview?null:setInterval(()=>{if(!viewControls.dragging)send(false);},1000);setTimeout(thumbnail,700);resolveReady(true);
  if(interactionSourceStatus==='loading'&&bridge){
   interactionSourceRequest=crypto.randomUUID();
   post({type:'spine.interaction.source',request:interactionSourceRequest,itemId:resource.id,variant:activeVariant.id});
  }
})().catch(error=>{
 if(host.useRequest)post({type:'live2d.loadError',useRequest:host.useRequest,error:String(error)});
 fail(error);
});
