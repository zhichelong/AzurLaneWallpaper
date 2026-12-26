import {createBlackMasks,fullTexture,quadIndices} from './black-masks.js';
import {installMeshOverrides,live2dBlackMaskRows} from './layer-inspector.js';
import {normalizePicture,PictureCompositor,tileQuad} from './picture-compositor.js';
import { installCubismColors } from './cubism-colors.js';
import { installParameterRepeat } from './parameter-repeat.js';

installCubismColors(PIXI.live2d);
installMeshOverrides(PIXI.live2d);
PIXI.live2d.CubismConfig.setOpacityFromMotion = true;
const app = new PIXI.Application({ view: document.querySelector('canvas'), width:480, height:270,
  resolution:1, autoStart:false, sharedTicker:false, antialias:true, backgroundColor:0x05080e,backgroundAlpha:0,
  preserveDrawingBuffer:true, powerPreference:'low-power' });
app.stop();
let model=null;
window.renderThumbnail = async ({id,url,kind,preferences={}}) => {
  let blackMasks;
  try {
    if(model) { app.stage.removeChild(model);model.destroy({children:true,texture:true,baseTexture:true});model=null; }
    const response=await fetch(url);
    if(!response.ok)throw new Error(`模型入口读取失败 ${response.status}`);
    const settings=await response.json();
    if(kind==='picture'){
      const source=normalizePicture(settings,settings.painting?await fetch(new URL(settings.painting,url)).then(r=>{if(!r.ok)throw Error('图片几何读取失败');return r.json();}):null);
      const images=new Map();
      const load=file=>{if(!images.has(file))images.set(file,new Promise((resolve,reject)=>{const image=new Image();image.crossOrigin='anonymous';image.onload=()=>resolve(image);image.onerror=()=>reject(Error('缺少图片：'+file));image.src=new URL(file,url).href;}));return images.get(file);};
      const compositor=new PictureCompositor(source,load);
      blackMasks=createBlackMasks({resource:{id},prefs:preferences,post:()=>{},save:()=>{},refresh:()=>{},getRows:()=>Promise.all(compositor.layers(preferences).map(async layer=>{
       const image=await load(layer.file),uv=[],indices=[],vertices=[];
       for(const tile of layer.tiles||[]){const [x,y,w,h]=tile.slice(0,4).map(v=>v/16),base=uv.length/2;
        uv.push(x/image.width,y/image.height,(x+w)/image.width,y/image.height,(x+w)/image.width,(y+h)/image.height,x/image.width,(y+h)/image.height);
        vertices.push(...tileQuad(tile));indices.push(...quadIndices.map(i=>i+base));}
       return{id:layer.id,key:layer.id+'|'+layer.file,name:layer.name,kind:'pictureLayers',image,uv:uv.length?uv:fullTexture,
        indices:indices.length?indices:quadIndices,vertices:vertices.length?vertices:null};
      }))});
      compositor.blackMasks=blackMasks;
      if(preferences.hideBlackMasks)await blackMasks.detect();
      const composite=await compositor.compose(preferences,{edge:640});
      const output=document.createElement('canvas');output.width=480;output.height=270;const ctx=output.getContext('2d'),scale=Math.min(480/composite.width,270/composite.height);
      ctx.drawImage(composite,(480-composite.width*scale)/2,(270-composite.height*scale)/2,composite.width*scale,composite.height*scale);
      window.chrome.webview.postMessage({type:'thumbnail.result',id,data:output.toDataURL('image/png')});images.clear();return;
    }
    settings.url=url;
    const references=settings.FileReferences;
    const idle=Object.keys(references.Motions||{}).find(group=>group.toLowerCase()==='idle');
    references.Motions=idle?{[idle]:references.Motions[idle].slice(0,1).map(({Sound,...motion})=>motion)}:{};
    delete references.Expressions;
    delete references.Physics;
    model=await PIXI.live2d.Live2DModel.from(settings,{autoInteract:false,autoUpdate:false,motionPreload:'NONE'});
    model.interactive=false;model.anchor.set(.5,.5);
    installParameterRepeat(model.internalModel.coreModel);
    model.internalModel.motionManager.stopAllMotions();
    model.internalModel.breath=undefined;model.internalModel.eyeBlink=undefined;
    if(idle)await model.motion(idle,0,PIXI.live2d.MotionPriority.FORCE);
    // Evaluate a deterministic idle pose without running a realtime player.
    for(let frame=0;frame<16;frame++)model.update(1000/30);
    const skinUrl=new URL('skin.json',url);
    const skin=await fetch(skinUrl).then(r=>r.ok?r.json():null).catch(()=>null);
    if(skin) {
      const ratio=270/1080,mainScale=1.5*(skin.newMainScale??1);
      const [ox,oy]=skin.offset||[0,0],[mx,my]=skin.newMainOffset||[0,-10];
      model.scale.set((skin.scale??52)*mainScale/Math.max(1,model.internalModel.pixelsPerUnit)*ratio);
      model.position.set(240+(mx+mainScale*ox)*ratio,135-(my+mainScale*oy)*ratio);
    } else {
      model.scale.set(Math.min(480/model.internalModel.originalWidth,270/model.internalModel.originalHeight));
      model.position.set(240,135);
    }
    const core=model.internalModel.coreModel;
    blackMasks=createBlackMasks({resource:{id},prefs:preferences,getRows:()=>live2dBlackMaskRows(core,model.textures),post:()=>{},save:()=>{},refresh:()=>{}});
    core._model.alwLayerOptions={blackMasks};
    if(preferences.hideBlackMasks)await blackMasks.detect();
    app.stage.addChild(model);app.renderer.render(app.stage);
    const data=app.view.toDataURL('image/png');
    app.stage.removeChild(model);model.destroy({children:true,texture:true,baseTexture:true});model=null;
    window.chrome.webview.postMessage({type:'thumbnail.result',id,data});
  } catch(error) {
    window.chrome.webview.postMessage({type:'thumbnail.result',id,error:error.stack||String(error)});
  } finally {blackMasks?.dispose();}
};
window.chrome.webview.postMessage({type:'thumbnail.ready'});
