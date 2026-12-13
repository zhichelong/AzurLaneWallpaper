import {alphaBounds,unionBounds} from './spine-framing.js';
import {frameOptions,selectFrameLayer,paddedAlphaFrame,validFrame} from './export-framing.js';
import {advanceExportSimulation} from './export-loop.js';

export function installLive2DExportFraming(a){
 a.configureExportFraming=async(sequence,options={})=>{
  const {mode,layer}=frameOptions(options),r=a.renderer,c=a.core,internal=a.model.internalModel;
  const canvas={x:0,y:0,width:internal.originalWidth,height:internal.originalHeight};
  const snapshot=a.snapshotExportState(),retainedInteraction=a.exportInteractionState;r.exportFrame=null;
  let selected=null,frame=null,capture=null,previewOnly=false,loopDuration=null;
  if(mode==='layer')selected=selectFrameLayer(layer,Array.from({length:c.getDrawableCount()},(_,index)=>({index,id:c.getDrawableId(index),name:window.__ALW_CDI3__?.[c.getDrawableId(index)]})));
  try{
   if(mode==='canvas')frame=canvas;
   else{
    if(mode==='visible')capture=r.createPixelCapture('512');
    const pixels=capture?new Uint8Array(capture.width*capture.height*4):null;
    for(const group of sequence){
     const info=await a.prepareExport(group,options);let duration=options.duration>0?options.duration:info.duration;
     loopDuration=Math.max(loopDuration||0,info.loopPlan?.duration||0);
     if(options.previewRequest&&duration>600){duration=3;previewOnly=true;}
     if(duration>600)throw Error(`完整共同循环为 ${duration} 秒，超过600秒；请设置1–600秒的导出时长。指定时长可能截断循环。`);
     if(!(duration>0&&duration<=600))throw Error('单段时长必须在 0–600 秒之间');
     const count=Math.max(8,Math.min(24,Math.ceil(duration*4)+1));let time=0;
     for(let n=0;n<count;n++){
      const target=duration*n/(count-1);
      let steps=0;while(target-time>1e-5){const dt=Math.min(1000/30,(target-time)*1000);await advanceExportSimulation(a,dt,target-time-dt/1000<=1e-5);time+=dt/1000;if(++steps%60===0)await new Promise(resolve=>setTimeout(resolve,0));}
      // Commit setup values for the first sample, also when the ticker is stopped.
      if(n===0){a.model.update(1);r.app.renderer.render(r.app.stage);}
      let rect;
      if(selected)rect=a.layers.bounds([selected.index]);
      else{capture.read(pixels);rect=paddedAlphaFrame(alphaBounds(pixels,capture.width,capture.height),capture.width,capture.height,canvas);}
      if(validFrame(rect))frame=unionBounds(frame,rect);
     }
    }
   }
   if(!validFrame(frame))throw Error(mode==='layer'?'指定贴图在所选动画中没有有效范围':'当前贴图效果下没有可导出的可见画面');
  }finally{
   capture?.dispose();await a.restoreExportState(snapshot,window.__HOST__?.applyLayerEffects!==false,options.applyCurrentState!==false);a.exportInteractionState=retainedInteraction;
  }
  r.exportFrame={...frame};return {mode,layer:selected?{id:selected.id,index:selected.index}:null,bounds:frame,native:a.exportSize('native'),samples:'animation-union',...(previewOnly?{previewOnly:true,measuredDuration:3,loopDuration}:{})};
 };
}
