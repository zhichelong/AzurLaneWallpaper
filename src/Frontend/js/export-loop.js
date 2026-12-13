// Use the combined period of all concurrent motion layers, aligned to the
// output frame grid. A foreground clip alone is not the wallpaper period.
import './loop-period-values.js';
const gcd=(a,b)=>b?gcd(b,a%b):a;
const lcm=(a,b)=>a/gcd(a,b)*b;
function rational(seconds,fps){
 const sourceFps=Math.round(fps||0),frames=Math.round(seconds*sourceFps);
 let n,d;if(sourceFps>0&&frames>0&&Math.abs(frames/sourceFps-seconds)<.0011){n=BigInt(frames);d=BigInt(sourceFps);}else{n=BigInt(Math.round(seconds*1e6));d=1000000n;}
 const g=gcd(n,d);return[n/g,d/g];
}
export function combinedLoop(layers,fps=30){
 const periods=layers.filter(l=>l.duration>0&&Number.isFinite(l.duration)).map(l=>rational(l.duration,l.adjustment==='manual'?0:l.fps));
 if(!periods.length)return null;periods.push([1n,BigInt(Math.round(fps)||30)]);
 const n=periods.reduce((v,p)=>lcm(v,p[0]),1n),d=periods.reduce((v,p)=>gcd(v,p[1]),periods[0][1]);
 const duration=Number(n)/Number(d);return {duration,frames:Math.round(duration*fps),layers:layers.map(({name,duration,fps,sourceDuration,adjustment})=>({name,duration,fps,...(adjustment?{sourceDuration,adjustment}:{})}))};
}

export function adjustedLoopLayer(layer,options={}){
 return globalThis.AlwLoopPeriods.adjust(layer,options);
}
function exportClock(motion,origin,periodSeconds,manual=false){
 if(!motion.alwExportClock){
  const original=motion.doUpdateParameters;
  motion.doUpdateParameters=function(model,time,fade,entry){
   if(this.alwExportOrigin!=null&&this._isLoop&&this._motionData.duration>0){
    const duration=this.alwExportPeriod||this._motionData.duration,elapsed=time-this.alwExportOrigin;
    let phase=((elapsed%duration)+duration)%duration;if(phase<1e-7||duration-phase<1e-7)phase=0;
    // Map the authored clip to the chosen period without running beyond its
    // final sample. This also supports an explicit per-layer export duration.
    const sampleTime=phase*this._motionData.duration/duration;
    entry.setStartTime(time-sampleTime);
   }
   return original.call(this,model,time,fade,entry);
  };motion.alwExportClock=true;
 }
 const period=rational(periodSeconds,manual?0:motion._motionData.fps);
 motion.alwExportOrigin=origin;motion.alwExportPeriod=Number(period[0])/Number(period[1]);motion.setFadeInTime(0);motion.setFadeOutTime(0);motion.setIsLoopFadeIn?.(false);
 // Curve-specific fades also belong to entrances, not to a loop-only export.
 for(const c of motion._motionData.curves){c.fadeInTime=0;c.fadeOutTime=0;}
}
export function synchronizeExportLoops(a,options={}){
 const runner=a.engine.runner,origin=a.model.elapsedTime/1000;
 const sourceLayers=[{name:runner.active?.clip||'main',duration:runner.active?.duration,fps:runner.active?.motion?._motionData.fps},...(runner.effectMotion?[{name:'effect',duration:runner.effectMotion.getLoopDuration(),fps:runner.effectMotion._motionData.fps}]:[])];
 const layers=sourceLayers.map(layer=>adjustedLoopLayer(layer,options));let at=0;
 for(const [motion,queue]of [[runner.active?.motion,runner.manager.queueManager],[runner.effectMotion,runner.effect]]){
  if(!motion||!queue)continue;const layer=layers[at++];exportClock(motion,origin,layer.duration,layer.adjustment==='manual');
  for(const entry of queue._motions||[])if(entry._motion===motion){entry.setIsStarted(true);entry.setStartTime(origin);entry.setFadeInStartTime(origin);entry.setEndTime(-1);}
 }
 return combinedLoop(layers,a.exportFps||30);
}
export async function advanceExportSimulation(a,dt,render=false){
 a.renderer.beforeTick?.(dt);a.model.update(dt);
 if(render)a.renderer.app.renderer.render(a.renderer.app.stage);
 else{
  // PIXI normally consumes this delta in _render. Warm-up and interval
  // measurement need the same model/physics update, without a GPU draw.
  const delta=a.model.deltaTime;a.model.deltaTime=0;
  a.model.internalModel.update(delta,a.model.elapsedTime);
 }
 await a.engine.update();
}
export async function settleExportLoop(a,plan,options={}){
 const fps=options.fps||30,explicit=Number(options.duration)>0,previewLimited=Boolean(options.previewRequest)&&plan.duration>600,seconds=explicit||previewLimited?Math.min(2,plan.duration):plan.duration;
 const frames=Math.max(1,Math.round(seconds*fps)),dt=1000/fps;
 for(let i=0;i<frames;i++){
  await advanceExportSimulation(a,dt,i===frames-1);
  if(i%60===0){window.chrome?.webview?.postMessage({type:'export.loop.progress',done:i,total:frames});await new Promise(r=>setTimeout(r,0));}
 }
 window.chrome?.webview?.postMessage({type:'export.loop.progress',done:frames,total:frames});
 return {frames,seconds,fullCycle:!explicit&&!previewLimited,...(previewLimited?{previewLimited:true}:{})};
}
