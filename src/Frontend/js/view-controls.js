// Shared camera input. Character interactions retain left-button priority.
export function viewScaleLimits(range=globalThis.window?.__HOST__?.resource?.zoomRange){
 const min=Number(range?.min),max=Number(range?.max);
 return {min:Number.isFinite(min)&&min>=.01&&min<=1?min:.1,max:Number.isFinite(max)&&max>=1&&max<=1000?max:100};
}
export const clampViewScale=value=>{const {min,max}=viewScaleLimits();return Math.max(min,Math.min(max,Number.isFinite(Number(value))?Number(value):1));};
export function setViewScaleRange(range){const value=viewScaleLimits(range);if(globalThis.window?.__HOST__?.resource)window.__HOST__.resource.zoomRange=value;return value;}
export function cameraState(view){
 return {scale:view.scale??1,offsetPercentX:view.offsetPercentX??0,offsetPercentY:view.offsetPercentY??0};
}
export function setViewOffsetPercents(view, {x, y}) {
 if (Number.isFinite(x)) {
  view.offsetPercentX = x;
  view.offsetX = innerWidth * x / 100;
 }
 if (Number.isFinite(y)) {
  view.offsetPercentY = y;
  view.offsetY = innerHeight * y / 100;
 }
}
export function installViewControls({canvas,get,set,enabled,canPan=()=>true,changed=()=>{}}){
 let drag=null,saveTimer=null,disposed=false,lastUpdate=0;
 const notify=commit=>{const now=performance.now();if(commit||now-lastUpdate>=80){lastUpdate=now;changed(commit);}};
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 const finish=()=>{if(!drag)return;const id=drag.id;drag=null;canvas.style.cursor='';if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);notify(true);};
 const wheel=e=>{if(disposed||!enabled().wheelZoom)return;stop(e);if(drag)return;const v=get(),scale=clampViewScale(v.scale),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1),next=clampViewScale(scale*Math.exp(-Math.max(-200,Math.min(200,delta))*.0015)),factor=next/scale;
  set({scale:next,offsetX:v.offsetX+(e.clientX-v.centerX)*(1-factor),offsetY:v.offsetY+(e.clientY-v.centerY)*(1-factor)});notify(false);clearTimeout(saveTimer);saveTimer=setTimeout(()=>notify(true),180);
 };
 const down=e=>{if(disposed||!enabled().dragPan||drag||![0,1].includes(e.button)||(e.button===0&&!canPan(e)))return;stop(e);const v=get();drag={id:e.pointerId,x:e.clientX,y:e.clientY,offsetX:v.offsetX,offsetY:v.offsetY};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';};
 const move=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  stop(e);
  if(!enabled().dragPan){finish();return;}
  set({offsetX:drag.offsetX+e.clientX-drag.x,offsetY:drag.offsetY+e.clientY-drag.y});
  notify(false);
 };
 const up=e=>{if(!drag||drag.id!==e.pointerId)return;stop(e);finish();};
 canvas.addEventListener('wheel',wheel,{passive:false,capture:true});canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('pointermove',move,true);canvas.addEventListener('pointerup',up,true);canvas.addEventListener('pointercancel',up,true);canvas.addEventListener('lostpointercapture',finish);window.addEventListener('blur',finish);
 return {get dragging(){return !!drag},cancel:finish,dispose(){finish();disposed=true;clearTimeout(saveTimer);canvas.removeEventListener('wheel',wheel,true);canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerup',up,true);canvas.removeEventListener('pointercancel',up,true);canvas.removeEventListener('lostpointercapture',finish);window.removeEventListener('blur',finish);}};
}
