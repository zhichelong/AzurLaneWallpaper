// Both supported formats describe original layer geometry. Legacy extractor
// rects use root-centred coordinates; schema12 uses top-left canvas coordinates.
export function normalizePicture(manifest,source){
 if(source){
  const normalized=structuredClone(source);normalized.legacy=false;
  // Some split-background exports report only the first chunk as the canvas.
  // Preserve authored positions and include all layers/faces sharing a layout.
  for(const layout of normalized.layouts||[]){let left=0,top=0,right=layout.canvas.width,bottom=layout.canvas.height;const ids=new Set(normalized.variants.filter(v=>v.layout===layout.id).flatMap(v=>v.layers));
   for(const layer of normalized.layers.filter(l=>ids.has(l.id))){const quads=layer.tiles?.length?layer.tiles.map(tileQuad):[[0,0,layer.size[0],0,layer.size[0],layer.size[1],0,layer.size[1]]];for(const q of quads)for(let i=0;i<q.length;i+=2){left=Math.min(left,layer.position[0]+q[i]);top=Math.min(top,layer.position[1]+q[i+1]);right=Math.max(right,layer.position[0]+q[i]);bottom=Math.max(bottom,layer.position[1]+q[i+1]);}}
   left=Math.floor(left);top=Math.floor(top);right=Math.ceil(right);bottom=Math.ceil(bottom);
   if(left< -1||top< -1||right>layout.canvas.width+1||bottom>layout.canvas.height+1){layout.originalCanvas={...layout.canvas};layout.canvas={width:right-left,height:bottom-top};layout.origin=[left,top];}
  }return normalized;
 }
 const [width,height]=manifest.canvas||[0,0],centred=manifest.layout==='grouped'&&Boolean(manifest.source?.bundle);
 const layers=[{id:'base',name:manifest.name||'底图',kind:'background',file:manifest.base,position:[0,0],size:[width,height],zIndex:0}];
 for(const [index,layer]of(manifest.layers||[]).entries())if(layer.file){
  const [x,y,w,h]=layer.rect;
  layers.push({id:'layer-'+index,name:layer.node||layer.file,kind:layer.kind==='apparel'?'character':layer.kind,file:layer.file,position:[x+(centred?width/2:0),y-(centred?height/2:0)],size:[w,h],zIndex:index+1});
 }
 const faces=(manifest.faces||[]).map((file,index)=>({id:file,file,label:'表情 '+(index+1)}));
 return {legacy:true,defaultVariant:'original',defaultFace:faces[Number(manifest.default_face)-1]?.id||'',layers,faces,layouts:[{id:'layout',canvas:{width,height},faceSlot:manifest.face_rect?{position:manifest.face_rect.slice(0,2),size:manifest.face_rect.slice(2),zIndex:layers.length+1}:null}],variants:[{id:'original',label:'原始',layout:'layout',layers:layers.map(l=>l.id)}]};
}
export function triangle(ctx,img,s,d){
 const [x,y,x1,y1,x2,y2]=s,[u,v,u1,v1,u2,v2]=d,det=(x1-x)*(y2-y)-(x2-x)*(y1-y);if(!det)return;
 const a=((u1-u)*(y2-y)-(u2-u)*(y1-y))/det,b=((v1-v)*(y2-y)-(v2-v)*(y1-y))/det,c=((u2-u)*(x1-x)-(u1-u)*(x2-x))/det,e=((v2-v)*(x1-x)-(v1-v)*(x2-x))/det;
 ctx.save();ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u1,v1);ctx.lineTo(u2,v2);ctx.closePath();ctx.clip();ctx.transform(a,b,c,e,u-a*x-c*y,v-b*x-e*y);ctx.drawImage(img,0,0);ctx.restore();
}
export function tileQuad(tile){const v=tile.slice(4).map(x=>x/16);if(tile.length===12)return v;const [x,y,w,h]=v;return [x,y,x+w,y,x+w,y+h,x,y+h];}
export function drawTiles(ctx,img,list,position=[0,0],wireframe=false){
 for(const tile of list){
  const [sx,sy,sw,sh]=tile.slice(0,4).map(n=>n/16*(img.alwTextureScale||1)),d=tileQuad(tile).map((n,i)=>n+position[i%2]);
  if(tile.length===8)ctx.drawImage(img,sx,sy,sw,sh,d[0],d[1],d[2]-d[0],d[5]-d[1]);
  else if(tile.length===12){
   const s=[sx,sy,sx+sw,sy,sx+sw,sy+sh,sx,sy+sh],m=ctx.getTransform(),points=Array.from({length:4},(_,i)=>({x:m.a*d[i*2]+m.c*d[i*2+1]+m.e,y:m.b*d[i*2]+m.d*d[i*2+1]+m.f}));
   const left=Math.floor(Math.min(...points.map(p=>p.x))),top=Math.floor(Math.min(...points.map(p=>p.y))),tileCanvas=document.createElement('canvas');
   tileCanvas.width=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.x)))-left);tileCanvas.height=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.y)))-top);
   const tileCtx=tileCanvas.getContext('2d');tileCtx.imageSmoothingEnabled=ctx.imageSmoothingEnabled;tileCtx.setTransform(m.a,m.b,m.c,m.d,m.e-left,m.f-top);
   // Complementary triangle coverage must add along their shared edge.
   // Source-over would leave a translucent diagonal even for opaque artwork.
   tileCtx.globalCompositeOperation='lighter';
   for(const order of [[0,3,2],[0,2,1]])triangle(tileCtx,img,order.flatMap(i=>s.slice(i*2,i*2+2)),order.flatMap(i=>d.slice(i*2,i*2+2)));
   ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(tileCanvas,left,top);ctx.restore();
  }
  else throw Error('不支持的图片网格格式');
  if(wireframe){ctx.save();ctx.strokeStyle='#ffbd50';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(d[0],d[1]);for(let i=2;i<8;i+=2)ctx.lineTo(d[i],d[i+1]);ctx.closePath();ctx.moveTo(d[0],d[1]);ctx.lineTo(d[4],d[5]);ctx.stroke();ctx.restore();}
 }
}
export class PictureCompositor{
 constructor(source,load){this.source=source;this.load=load;}
 selection(prefs){const s=this.source,variant=s.variants.find(v=>v.id===prefs.pictureVariant)||s.variants.find(v=>v.id===s.defaultVariant)||s.variants[0],layout=s.layouts.find(l=>l.id===variant.layout);return {variant,layout,face:s.faces.find(f=>f.id===(prefs.pictureFace??s.defaultFace??''))};}
 layers(prefs){const {variant,layout,face}=this.selection(prefs);const rows=variant.layers.map(id=>this.source.layers.find(l=>l.id===id)).filter(Boolean);
  if(face&&layout.faceSlot)rows.push({id:'expression',name:face.label||'表情 '+face.id,kind:'expression',file:face.file,position:layout.faceSlot.position,size:layout.faceSlot.size,zIndex:layout.faceSlot.zIndex,tiles:layout.expressionTiles?.[face.id]?.tiles});
  if(face?.subFile&&layout.subFaceSlot)rows.push({id:'sub-expression',name:'附加表情',kind:'expression',file:face.subFile,position:layout.subFaceSlot.position,size:layout.subFaceSlot.size,zIndex:layout.subFaceSlot.zIndex,tiles:layout.expressionTiles?.[face.id]?.subTiles});
  return rows.sort((a,b)=>(a.zIndex||0)-(b.zIndex||0));
 }
 async compose(prefs,options={}){
  const {layout}=this.selection(prefs),original=layout.canvas,edge=options.edge||Math.max(original.width,original.height)*(this.textureScale||1),scale=Math.min(this.textureScale||1,edge/Math.max(original.width,original.height)),out=document.createElement('canvas');
  if(!(original.width>0&&original.height>0))throw Error('图片画布无效');out.width=Math.max(1,Math.round(original.width*scale));out.height=Math.max(1,Math.round(original.height*scale));const ctx=out.getContext('2d');if(options.smoothing===false||prefs.magnificationInterpolation===false)ctx.imageSmoothingEnabled=false;ctx.scale(scale,scale);if(layout.origin)ctx.translate(-layout.origin[0],-layout.origin[1]);
  for(const layer of this.layers(prefs)){
   if(options.only&&layer.id!==options.only)continue;
   const edit=prefs.pictureLayers?.[layer.id]||{},opacity=options.reveal&&options.only?1:edit.opacity??1;if(opacity<=0)continue;
   ctx.save();ctx.globalAlpha=opacity;const pos=[layer.position[0]+(edit.x||0),layer.position[1]+(edit.y||0)],img=await this.load(layer.file);
   if(layer.tiles?.length)drawTiles(ctx,img,layer.tiles,pos,Boolean(options.wireframe));
   else {ctx.drawImage(img,...pos,...layer.size);if(options.wireframe){ctx.strokeStyle='#ffbd50';ctx.lineWidth=1/scale;ctx.strokeRect(...pos,...layer.size);ctx.beginPath();ctx.moveTo(...pos);ctx.lineTo(pos[0]+layer.size[0],pos[1]+layer.size[1]);ctx.stroke();}}
   if(options.locate===layer.id){ctx.strokeStyle='#ffbd50';ctx.lineWidth=3/scale;ctx.strokeRect(...pos,...layer.size);}
   ctx.restore();
  }return out;
 }
 inventory(prefs){return this.layers(prefs).map((l,index)=>({id:l.id,index,name:l.name,kind:l.kind,position:l.position,size:l.size,opacity:prefs.pictureLayers?.[l.id]?.opacity??1,override:prefs.pictureLayers?.[l.id],tileCount:l.tiles?.length||1,triangleCount:(l.tiles?.length||1)*2}));}
}
