import {repeatValue} from './parameter-repeat.js';

const ease=t=>t<=0?0:t>=1?1:.5-.5*Math.cos(t*Math.PI);
function curveWeight(motion,curve,time,fadeWeight,entry){
 if(curve.fadeInTime<0&&curve.fadeOutTime<0)return fadeWeight;
 const inside=seconds=>seconds<=0?1:ease((time-entry.getFadeInStartTime())/seconds);
 const outside=seconds=>seconds<=0||entry.getEndTime()<0?1:ease((entry.getEndTime()-time)/seconds);
 return (motion._weight??1)*inside(curve.fadeInTime<0?motion.getFadeInTime():curve.fadeInTime)*outside(curve.fadeOutTime<0?motion.getFadeOutTime():curve.fadeOutTime);
}
export function sampleCurve(data,curve,time){
 let endpoint=0;
 for(let n=curve.baseSegmentIndex,end=n+curve.segmentCount;n<end;n++){
  const segment=data.segments[n];endpoint=segment.basePointIndex+(segment.segmentType===1?3:1);
  if(data.points[endpoint].time>time)return segment.evaluate(data.points.slice(segment.basePointIndex,endpoint+1),time);
 }
 return data.points[endpoint].value;
}

// Old Framework blends the unbounded sample, then the model setter wraps it.
// Current Framework wraps the authored sample BEFORE fade blending as well.
// Keep the installed evaluator (Bezier/loop/events) and correct only its writes.
export function installMotionRepeat(motion,core){
 if(motion.alwRepeatSamples||!core.alwParameterRepeat)return motion;
 const parameters=core._model?.parameters,curves=motion._motionData?.curves;
 if(!parameters?.repeats||!curves||!motion._motionData.segments||!motion._motionData.points)return motion;
 const indexed=new Map();
 for(const curve of curves){
  if(curve.type!==1)continue;
  const index=core.getParameterIndex(curve.id);
  if(index<0||index>=parameters.count||!parameters.repeats[index])continue;
  if(!indexed.has(index))indexed.set(index,[]);indexed.get(index).push(curve);
 }
 if(!indexed.size)return motion;
 const original=motion.doUpdateParameters;
 motion.doUpdateParameters=function(model,time,fadeWeight,entry){
  const setter=model.setParameterValueByIndex,used=new Map(),data=motion._motionData;
  let localTime=Math.max(0,time-entry.getStartTime());
  if(motion._isLoop&&data.duration>0&&localTime>data.duration)localTime=(localTime%data.duration)||data.duration;
  model.setParameterValueByIndex=function(index,value,weight=1){
   const list=indexed.get(index),position=used.get(index)||0,curve=list?.[position];
   if(curve){
    used.set(index,position+1);const fade=curveWeight(motion,curve,time,fadeWeight,entry);
    if(Number.isFinite(fade)&&fade>0){
     const source=model.getParameterValueByIndex(index);let sample=sampleCurve(data,curve,localTime);
     if(motion._eyeBlinkParameterIds?.slice(0,64).includes(curve.id)){const effect=curves.findLast(c=>c.type===0&&c.id==='EyeBlink');if(effect)sample*=sampleCurve(data,effect,localTime);}
     if(motion._lipSyncParameterIds?.slice(0,64).includes(curve.id)){const effect=curves.findLast(c=>c.type===0&&c.id==='LipSync');if(effect)sample+=sampleCurve(data,effect,localTime);}
     value=source+(repeatValue(sample,parameters.minimumValues[index],parameters.maximumValues[index])-source)*fade;
    }
   }
   return setter.call(this,index,value,weight);
  };
  try{return original.call(this,model,time,fadeWeight,entry);}
  finally{model.setParameterValueByIndex=setter;}
 };
 motion.alwRepeatSamples=true;return motion;
}
