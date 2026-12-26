import {visitUvPixels} from './layer-analysis.js';

export const quadIndices = [0,1,2,2,3,0];
export const fullTexture = [0,0,1,0,1,1,0,1];
const pause = () => new Promise(resolve => setTimeout(resolve, 0));

function rectangularMesh(vertices, indices) {
 const points=[];
 for (const index of new Set(indices)) points.push([vertices[index*2],vertices[index*2+1]]);
 if(points.length<4||points.some(p=>!p.every(Number.isFinite)))return false;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const half=list=>{
  const chain=[];
  for(const point of list){
   while(chain.length>=2&&cross(chain.at(-2),chain.at(-1),point)<=0)chain.pop();
   chain.push(point);
  }
  return chain.slice(0,-1);
 };
 const hull=[...half(points),...half([...points].reverse())];
 let area=0;
 const point=i=>[vertices[i*2],vertices[i*2+1]];
 for(let i=0;i<indices.length;i+=3)area+=Math.abs(cross(point(indices[i]),point(indices[i+1]),point(indices[i+2])))/2;
 for(let i=0;i<hull.length;i++){
  const [x,y]=hull[i],[nx,ny]=hull[(i+1)%hull.length];
  const length=Math.hypot(nx-x,ny-y);
  if(!length)continue;
  const cos=(nx-x)/length,sin=(ny-y)/length;
  const along=hull.map(([px,py])=>px*cos+py*sin),across=hull.map(([px,py])=>py*cos-px*sin);
  const box=(Math.max(...along)-Math.min(...along))*(Math.max(...across)-Math.min(...across));
  if(box>0&&area/box>=.985&&area/box<=1.005)return true;
 }
 return false;
}

export async function isBlackTexture(row, image) {
 if(row.vertices&&!rectangularMesh(row.vertices,row.indices))return false;
 let visible=0,nonDark=0,sampled=0,minX=image.width,minY=image.height,maxX=-1,maxY=-1;
 const rows=new Uint32Array(image.height),columns=new Uint32Array(image.width);
 const maxNonDark=image.width*image.height*.002;
 const complete=await visitUvPixels(row, image, (bytes, offset) => {
  const alpha=bytes[offset+3];
  if(alpha<24)return true;
  const r=bytes[offset],g=bytes[offset+1],b=bytes[offset+2];
  // Some authored overlays are slightly tinted. Check perceived brightness
  // and the strongest channel so colored layers are not counted as masks.
  sampled++;
  if((.2126*r+.7152*g+.0722*b>34||Math.max(r,g,b)>52)&&++nonDark>maxNonDark)return false;
  if(alpha<128)return true;
  const pixel=offset/4,x=pixel%image.width,y=Math.floor(pixel/image.width);
  rows[y]++;columns[x]++;
  visible++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  return true;
 });
 const width=maxX-minX+1,height=maxY-minY+1;
 if(!complete||width<2||height<2||nonDark>sampled*.002)return false;
 if(visible>=width*height*.97)return true;
 // Some overlays leave a window for the character. The outer edges still
 // form a rectangle, independently of the shape of that transparent cutout.
 return visible>=width*height*.4&&Math.min(rows[minY],rows[maxY])>=width*.94
  &&Math.min(columns[minX],columns[maxX])>=height*.94;
}

export function createBlackMasks({resource, prefs, getRows, refresh, post, save}) {
 const tested = new Map();
 let enabled = prefs.hideBlackMasks === true;
 let scanning = null;
 let scanned = false;
 let error = null;
 let disposed = false;
 const manual = new Map(Object.entries(prefs.blackMasks || {}));
 const byId = new Map();
 const automatic = new Set();
 const hidden = (id, key = id) => enabled && (manual.has(id) || automatic.has(key));
 const snapshot = () => ({enabled, scanned, busy: Boolean(scanning),
  error, rows: [...byId.values()].filter(row => manual.has(row.id) || automatic.has(row.key)).map(({id,name,kind,key}) => ({id,name,kind,automatic:automatic.has(key),manual:manual.has(id)})),
  missing: [...manual].filter(([id]) => !byId.has(id)).map(([id,row]) => ({id,...row,manual:true}))});
 const report = extra => post({type:'blackMasks.state',itemId:resource.id,...snapshot(),...extra});
 async function detect() {
  if (scanning) return scanning;
  error=null;
  const run = (async () => {
   // Give the settings window time to show the loading state.
   await pause();
   const rows = await getRows();
   if (disposed) return;
   byId.clear();
   const images = new Map();
   for (const row of rows) {
    const key = row.key ?? row.id;
    byId.set(row.id,{id:row.id,name:row.name,kind:row.kind,key});
    const source = row.image;
    if (!source || !row.uv?.length || !row.indices?.length) continue;
    if(row.vertices&&!rectangularMesh(row.vertices,row.indices)){automatic.delete(key);tested.delete(key);continue;}
    if(tested.get(key)?.deref()===source)continue;
    const list = images.get(source) ?? [];
    list.push({...row,key});
    images.set(source,list);
   }
   for (const [source, entries] of images) {
    if (disposed) return;
    const canvas=document.createElement('canvas');
    canvas.width=source.naturalWidth||source.width;canvas.height=source.naturalHeight||source.height;
    if (!canvas.width || !canvas.height) continue;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    if (!context) continue;
    try {
     context.drawImage(source,0,0);
     for (const row of entries) {
      if (disposed) return;
      const xs=row.uv.filter((_,i)=>i%2===0), ys=row.uv.filter((_,i)=>i%2===1);
      const width=canvas.width,height=canvas.height;
      let left=width,top=height,right=0,bottom=0;
      for (const x of xs) { left=Math.min(left,Math.floor(x*width));right=Math.max(right,Math.ceil(x*width)); }
      for (const y of ys) { top=Math.min(top,Math.floor(y*height));bottom=Math.max(bottom,Math.ceil(y*height)); }
      left=Math.max(0,left);top=Math.max(0,top);right=Math.min(width,right);bottom=Math.min(height,bottom);
      if (!(right>left&&bottom>top)) continue;
      const sizeX=right-left,sizeY=bottom-top;
      const crop = {width:sizeX,height:sizeY,bytes:context.getImageData(left,top,sizeX,sizeY).data};
      const uv = row.uv.map((value,i)=>i%2?(value*height-top)/sizeY:(value*width-left)/sizeX);
      if (await isBlackTexture({...row,uv},crop)) automatic.add(row.key);
      else automatic.delete(row.key);
      tested.set(row.key,new WeakRef(source));
     }
    } finally {canvas.width=canvas.height=1;}
    await pause();
   }
   scanned=true;
  })();
  scanning=run;
  report();
  try {await run;if(!disposed)await refresh();}
  catch(failure){error=String(failure);}
  finally {scanning=null;if(!disposed)report();}
 }
 return {
  hidden, active:()=>enabled&&(manual.size>0||automatic.size>0),
  detect, snapshot, invalidate(){tested.clear();automatic.clear();scanned=false;},
  async command(command,value) {
   if(command==='blackMasks.scan'){await detect();return true;}
   if(command==='blackMasks.state'){report();return true;}
   if(command==='set.hideBlackMasks'){
    enabled=prefs.hideBlackMasks=value===true;
    save();
    if(enabled)await detect();else {await refresh();report();}
    return true;
   }
   if(command!=='blackMasks.mark')return false;
   if(value?.itemId!==resource.id||typeof value.id!=='string'||!value.id||value.id.length>700)return true;
   if(value.mark){
    const kind=value.kind;
    if(!['drawables','spineSlots','spineSkeletons','pictureLayers'].includes(kind))return true;
    const name=String(value.name||value.id).slice(0,500);
    manual.set(value.id,{kind,name});
   }else manual.delete(value.id);
   prefs.blackMasks=Object.fromEntries(manual);
   save();await refresh();report();return true;
  },
  dispose(){disposed=true;tested.clear();automatic.clear();byId.clear();}
 };
}
