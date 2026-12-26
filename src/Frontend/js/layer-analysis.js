// CPU analysis runs in an isolated export renderer. Geometry and texture alpha
// are separate measurements; neither score claims semantic background identity.
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
import {triangleContains} from './layer-picking.js';
const bounds=v=>{let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(let i=0;i<v.length;i+=2){x=Math.min(x,v[i]);y=Math.min(y,v[i+1]);r=Math.max(r,v[i]);b=Math.max(b,v[i+1]);}return{x,y,r,b};};
const intersects=(a,b)=>a.x<b.r&&b.x<a.r&&a.y<b.b&&b.y<a.b;
function triangles(row){const out=[];for(let n=0;n<row.indices.length;n+=3){const v=[];for(let k=0;k<3;k++){const at=row.indices[n+k]*2;v.push(row.vertices[at],row.vertices[at+1]);}if(Math.abs((v[2]-v[0])*(v[5]-v[1])-(v[4]-v[0])*(v[3]-v[1]))>1e-8)out.push({v,b:bounds(v)});}return out;}
function triangleOverlap(a,b){
 for(const v of [a,b])for(let i=0;i<3;i++){const j=(i+1)%3,nx=v[i*2+1]-v[j*2+1],ny=v[j*2]-v[i*2];let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;for(let k=0;k<3;k++){const x=a[k*2]*nx+a[k*2+1]*ny,y=b[k*2]*nx+b[k*2+1]*ny;amin=Math.min(amin,x);amax=Math.max(amax,x);bmin=Math.min(bmin,y);bmax=Math.max(bmax,y);}if(amax<=bmin||bmax<=amin)return false;}
 return true;
}
export async function overlapScores(rows,progress=()=>{}){
 const data=rows.map(row=>({...row,box:bounds(row.vertices),tri:triangles(row),score:0}));let done=0;const total=data.length*(data.length-1)/2;
 for(let i=0;i<data.length;i++){
  const a=data[i];for(let j=i+1;j<data.length;j++){
   const b=data[j];let hit=false;
   if(intersects(a.box,b.box))for(const x of a.tri){if(hit)break;for(const y of b.tri)if(intersects(x.b,y.b)&&triangleOverlap(x.v,y.v)){hit=true;break;}}
   if(hit){a.score++;b.score++;}done++;
   if(done%1500===0){progress(done,total);await pause();}
  }
  progress(done,total);await pause();
 }
 return data.map(({id,index,name,score})=>({id,index,name,score})).sort((a,b)=>b.score-a.score||a.index-b.index);
}
// Count atlas texel centres covered by the UV triangles. Merge scanline spans
// to count shared triangle edges/overlapping UVs only once per drawable.
export async function visitUvPixels(row,image,visit){
 const {width,height,bytes}=image,spans=new Map();
 for(let n=0;n<row.indices.length;n+=3){const p=[];for(let k=0;k<3;k++){const at=row.indices[n+k]*2;p.push([row.uv[at]*width,row.uv[at+1]*height]);}
  const top=Math.max(0,Math.ceil(Math.min(...p.map(p=>p[1]))-.5)),bottom=Math.min(height-1,Math.floor(Math.max(...p.map(p=>p[1]))-.5));
  for(let y=top;y<=bottom;y++){const hits=[],py=y+.5;for(let k=0;k<3;k++){const a=p[k],b=p[(k+1)%3];if((a[1]<=py&&b[1]>py)||(b[1]<=py&&a[1]>py))hits.push(a[0]+(py-a[1])*(b[0]-a[0])/(b[1]-a[1]));}
   if(hits.length<2)continue;const l=Math.max(0,Math.ceil(Math.min(...hits)-.5)),r=Math.min(width-1,Math.floor(Math.max(...hits)-.5));if(r<l)continue;if(!spans.has(y))spans.set(y,[]);spans.get(y).push([l,r]);
  }
 }
 let done=0;
 for(const [y,list]of spans){
  list.sort((a,b)=>a[0]-b[0]);let left=list[0][0],right=list[0][1];
  const scan=()=>{for(let x=left;x<=right;x++)if(!visit(bytes,(y*width+x)*4))return false;return true;};
  for(const [l,r]of list.slice(1)){
   if(l<=right+1)right=Math.max(r,right);
   else{if(!scan())return false;left=l;right=r;}
  }
  if(!scan())return false;
  if(++done%128===0)await pause();
 }
 return true;
}
export async function countAlphaPixels(row,image){
 let count=0;
 await visitUvPixels(row,image,(bytes,offset)=>{if(bytes[offset+3])count++;return true;});
 return count;
}
export function pointIntersection(rows,points){return rows.filter(row=>points.every(p=>triangleContains(p.x,p.y,row.vertices,row.indices))).map(({id,index,name})=>({id,index,name})).sort((a,b)=>a.index-b.index);}
export function installLayerAnalysis(api,getRows,post,canvasBounds){
 api.analyzeLayers=async(method,request,options={})=>{
  if(!['overlap','pixels','points'].includes(method))throw Error('分析方式无效');
  const rows=getRows(),report=(done,total)=>post({type:'layer.analysis.progress',request,method,done,total});report(0,rows.length);
  if(method==='overlap')return {method,rows:await overlapScores(rows,report),basis:'当前姿态的三角网格几何相交；不依赖用户隐藏值',createdAt:new Date().toISOString()};
  if(method==='points'){
   const count=Math.max(1,Math.min(100,Math.round(options.pointCount||5))),frame=canvasBounds(),points=[];let candidates=rows.filter(r=>r.visible!==false);
   for(let n=0;n<count;n++){const point={x:frame.x+Math.random()*frame.width,y:frame.y+Math.random()*frame.height};points.push(point);candidates=candidates.filter(row=>triangleContains(point.x,point.y,row.vertices,row.indices));report(n+1,count);await pause();}
   return {method,pointCount:count,points,frame,rows:candidates.map(({id,index,name})=>({id,index,name})).sort((a,b)=>a.index-b.index),basis:'随机画布点三角网格命中集合的严格交集；透明像素未排除，空交集可重新取点',createdAt:new Date().toISOString()};
  }
  const images=new Map(),result=[];
  for(let n=0;n<rows.length;n++){
   const row=rows[n],source=row.image;
   if(!images.has(source)){const canvas=document.createElement('canvas');canvas.width=source.naturalWidth||source.width;canvas.height=source.naturalHeight||source.height;const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(source,0,0);images.set(source,{width:canvas.width,height:canvas.height,bytes:context.getImageData(0,0,canvas.width,canvas.height).data});canvas.width=canvas.height=1;}
   result.push({id:row.id,index:row.index,name:row.name,pixels:await countAlphaPixels(row,images.get(source))});report(n+1,rows.length);await pause();
  }
  return {method,rows:result.sort((a,b)=>b.pixels-a.pixels||a.index-b.index),basis:'原图集UV三角形内alpha>0的像素；同网格重合UV去重，不乘屏幕缩放或动画透明度',createdAt:new Date().toISOString()};
 };
}
