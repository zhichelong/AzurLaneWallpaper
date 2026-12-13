// Pixel-measured framing. Transparent geometry does not define wallpaper size.
// Canvas returns straight-alpha RGB. Measure its visible contribution after
// compositing; faint RGB in nearly transparent texels must not enlarge the frame.
const visiblePixel=(bytes,i)=>Math.max(bytes[i],bytes[i+1],bytes[i+2])*bytes[i+3]>=12*255;
import {scanFrame} from './spine-pixel-bounds.js';
let workerReady;
function pixelWorker(){
 if(typeof Worker==='undefined')return Promise.resolve(null);
 return workerReady??=new Promise(resolve=>{
  let worker;try{worker=new Worker(new URL('./spine-pixel-worker.js',import.meta.url),{type:'module'});}catch{resolve(null);return;}
  worker.onmessage=e=>{if(e.data.ready)resolve(worker);};worker.onerror=()=>{worker.terminate();resolve(null);};
  addEventListener('pagehide',()=>worker.terminate(),{once:true});
 });
}
async function frameMasks(bytes,width,height){
 const worker=await pixelWorker();if(!worker)return scanFrame(bytes,width,height);
 // Awaiting the worker yields the renderer event loop while masks are scanned.
 return new Promise((resolve,reject)=>{
  worker.onmessage=e=>resolve(e.data.result);worker.onerror=e=>reject(Error(e.message||'画幅像素分析失败'));
  worker.postMessage({bytes,width,height},[bytes.buffer]);
 });
}
export function alphaBounds(bytes,width,height,visible=false){let left=width,top=height,right=-1,bottom=-1;for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(bytes[i+3]>0&&(!visible||visiblePixel(bytes,i))){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}return right>=left?{x:left,y:top,width:right-left+1,height:bottom-top+1}:null;}
export function denseBounds(bytes,width,height){const columns=new Int32Array(width),rows=new Int32Array(height);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(visiblePixel(bytes,i)){columns[x]++;rows[y]++;}}const minColumn=Math.max(2,Math.round(height*.06)),minRow=Math.max(2,Math.round(width*.06));let l=0,r=width-1,t=0,b=height-1;while(l<width&&columns[l]<minColumn)l++;while(r>=l&&columns[r]<minColumn)r--;while(t<height&&rows[t]<minRow)t++;while(b>=t&&rows[b]<minRow)b--;return r>=l&&b>=t?{x:l,y:t,width:r-l+1,height:b-t+1}:null;}
export function unionBounds(a,b){if(!b)return a;if(!a)return {...b};const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};}
export function nativeSize(bounds,textureEdge){const scale=Math.min(1,textureEdge/Math.max(bounds.width,bounds.height));return {width:Math.max(1,Math.round(bounds.width*scale)),height:Math.max(1,Math.round(bounds.height*scale))};}
export async function measureSpineBounds({duration,reset,advance,geometry,render,samples=16}){
 const count=duration>0?Math.max(8,Math.min(24,samples)):1,times=Array.from({length:count},(_,i)=>duration*i/Math.max(1,count-1));
 async function step(from,to){let since=performance.now();while(to-from>1e-7){const dt=Math.min(1/30,to-from);advance(dt);from+=dt;if(performance.now()-since>12){await new Promise(resolve=>setTimeout(resolve,0));since=performance.now();}}return to;}
 let raw=null,time=0;reset();for(const target of times){time=await step(time,target);raw=unionBounds(raw,geometry());}
 if(!raw||!(raw.width>0&&raw.height>0)||!Object.values(raw).every(Number.isFinite))throw Error('动态壁纸没有可测量的画面');
 const edge=1024,scale=Math.min(1,edge/Math.max(raw.width,raw.height)),width=Math.max(2,Math.round(raw.width*scale)),height=Math.max(2,Math.round(raw.height*scale));
 let content=null,visible=null,dense=null,opaqueBlackFraction=1;time=0;reset();
 for(const target of times){time=await step(time,target);const masks=await frameMasks(render(raw,width,height),width,height);content=unionBounds(content,masks.alpha);visible=unionBounds(visible,masks.visible);dense=unionBounds(dense,masks.dense);opaqueBlackFraction=Math.min(opaqueBlackFraction,masks.opaqueBlackFraction);}
 function map(rect){if(!rect)return {...raw};const x=Math.max(0,rect.x-1),y=Math.max(0,rect.y-1),right=Math.min(width,rect.x+rect.width+1),bottom=Math.min(height,rect.y+rect.height+1);return {x:raw.x+x*raw.width/width,y:raw.y+(height-bottom)*raw.height/height,width:(right-x)*raw.width/width,height:(bottom-y)*raw.height/height};}
 const transparent=map(content),colour=map(dense||visible),ratio=colour.width*colour.height/(transparent.width*transparent.height);const blackBorderTrimmed=ratio<.88&&((colour.width>transparent.width*.45&&colour.height>transparent.height*.35)||(opaqueBlackFraction>.65&&colour.width>transparent.width*.08&&colour.height>transparent.height*.08));
 reset();return {raw,transparent,content:blackBorderTrimmed?colour:transparent,visible:colour,dense:map(dense),blackBorderTrimmed,opaqueBlackFraction,sampleCount:count,duration,probeSize:{width,height},empty:!content};
}
