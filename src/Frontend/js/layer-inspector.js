// Raw renderer diagnostics requested by the user. Source assets stay unchanged.
export function installMeshOverrides(live2d){
  const proto=live2d.CubismRenderer_WebGL.prototype;
  if(proto.alwMeshOverrides)return;proto.alwMeshOverrides=true;
  const draw=proto.doDrawModel;
  proto.doDrawModel=function(){
    const model=this.getModel(),raw=model.getModel(),options=raw.alwLayerOptions;
    if(!options||(!options.preview&&!options.solo&&Object.keys(options.meshes||{}).length===0&&!options.blackMasks?.active()))return draw.call(this);
    const opacity=model.getDrawableOpacity,visible=model.getDrawableDynamicFlagIsVisible;
    model.getDrawableOpacity=index=>{
      // A hidden painted mesh may still be a clipping mask for other meshes.
      if(this.getClippingContextBufferForMask()!=null)return opacity.call(model,index);
      if(options.preview?.has(index)&&options.reveal)return 1;
      const id=model.getDrawableId(index);
      if(!options.preview&&options.blackMasks?.hidden(id))return 0;
      const value=options.meshes?.[id];
      return opacity.call(model,index)*(value===undefined?1:value);
    };
    model.getDrawableDynamicFlagIsVisible=index=>{
      if(options.preview)return options.preview.has(index)&&(options.reveal||visible.call(model,index));
      if(options.solo&&!options.solo.has(index))return false;
      return visible.call(model,index);
    };
    try{return draw.call(this);}finally{model.getDrawableOpacity=opacity;model.getDrawableDynamicFlagIsVisible=visible;}
  };
}

export function live2dBlackMaskRows(core,textures){
  return Array.from({length:core.getDrawableCount()},(_,index)=>{
    const id=core.getDrawableId(index),texture=textures[core.getDrawableTextureIndices(index)];
    return {id,kind:'drawables',name:window.__ALW_CDI3__?.[id]||id,
      uv:Array.from(core.getDrawableVertexUvs(index),(value,i)=>i%2?1-value:value),
      indices:core.getDrawableVertexIndices(index),vertices:core.getDrawableVertices(index),
      image:texture?.baseTexture?.resource?.source};
  });
}
export class LayerInspector {
  constructor({renderer,core,host,post,parts={},meshes={}}){
    Object.assign(this,{renderer,core,host,post,parts,meshes});this.solo=null;this.highlight=null;this.partBaselines=new Map();
    this.initialParts=new Map(core._partIds.map((id,index)=>[id,core.getPartOpacityByIndex(index)]));
    this.options={meshes:this.meshes};this.core._model.alwLayerOptions=this.options;
    this.overlay=document.createElement('canvas');this.overlay.id='layer-highlight';
    Object.assign(this.overlay.style,{position:'fixed',inset:'0',pointerEvents:'none',width:'100%',height:'100%',zIndex:15});document.body.append(this.overlay);
  }
  blackMaskRows(){return live2dBlackMaskRows(this.core,this.renderer.model.textures);}
  indices(kind,id){
    if(kind==='drawables'){const i=this.core.getDrawableIndex(id);return i<0?[]:[i];}
    const target=this.core.getPartIndex(id),parents=this.core._model.parts.parentIndices,drawables=this.core._model.drawables.parentPartIndices;
    if(target<0)return [];
    return Array.from(drawables,(_,index)=>index).filter(index=>{let p=drawables[index];for(let n=0;p>=0&&n<=parents.length;n++,p=parents[p])if(p===target)return true;return false;});
  }
  edit(kind,id,value,render=true){
    if(!this.indices(kind,id).length&&!(kind==='parts'&&this.core.getPartIndex(id)>=0))throw Error('图层不存在');
    const map=kind==='parts'?this.parts:this.meshes;
    if(kind==='parts'&&!this.partBaselines.has(id))this.partBaselines.set(id,map[id]===undefined?this.core.getPartOpacityById(id):this.initialParts.get(id)??1);
    if(value===null)delete map[id];else{const opacity=Number(value);if(!Number.isFinite(opacity))throw Error('透明度无效');map[id]=Math.max(0,Math.min(1,opacity));}
    if(kind==='parts'){this.core.setPartOpacityById(id,value===null?this.partBaselines.get(id)??this.initialParts.get(id)??1:map[id]);if(value===null){this.partBaselines.delete(id);this.onPartsRestored?.([id]);}this.core.update();}
    if(render)this.renderer.app.renderer.render(this.renderer.app.stage);
  }
  reset(){
    // Restore Core values as well as override maps. Clearing a persisted Part
    // override alone leaves its last opacity in the model until a motion writes it.
    const changed=Object.keys(this.parts);
    for(const map of [this.parts,this.meshes])for(const key of Object.keys(map))delete map[key];
    for(const id of changed)if(this.core.getPartIndex(id)>=0)this.core.setPartOpacityById(id,this.partBaselines.get(id)??this.initialParts.get(id)??1);
    this.partBaselines.clear();this.onPartsRestored?.(changed);this.solo=null;delete this.options.solo;this.highlight=null;this.drawHighlight();
    this.core.update();this.renderer.app.renderer.render(this.renderer.app.stage);
  }
  bounds(indices){
    const internal=this.renderer.model.internalModel;let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
    for(const index of indices){const rect=internal.getDrawableBounds(index);if(![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite))continue;x=Math.min(x,rect.x);y=Math.min(y,rect.y);r=Math.max(r,rect.x+rect.width);b=Math.max(b,rect.y+rect.height);}
    return Number.isFinite(x)&&r>x&&b>y?{x,y,width:r-x,height:b-y}:null;
  }
  thumbnail(indices){
    // UV triangles identify even offscreen/invisible meshes without changing the model.
    const canvas=document.createElement('canvas');canvas.width=112;canvas.height=80;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;const textures=this.renderer.model.textures;
    for(const index of indices.slice(0,100)){
      const uv=this.core.getDrawableVertexUvs(index),texture=textures[this.core.getDrawableTextureIndices(index)];
      const image=texture?.baseTexture?.resource?.source;if(!image||!uv?.length)continue;
      let left=1,top=1,right=0,bottom=0;
      for(let n=0;n<uv.length;n+=2){left=Math.min(left,uv[n]);right=Math.max(right,uv[n]);top=Math.min(top,1-uv[n+1]);bottom=Math.max(bottom,1-uv[n+1]);}
      const width=(image.naturalWidth||image.width),height=(image.naturalHeight||image.height),sw=(right-left)*width,sh=(bottom-top)*height;
      if(sw<1||sh<1)continue;
      const scale=Math.min(104/sw,72/sh);ctx.drawImage(image,left*width,top*height,sw,sh,56-sw*scale/2,40-sh*scale/2,sw*scale,sh*scale);
    }
    return canvas.toDataURL('image/png');
  }
  capture(indices,reveal,context=false,wireframe=false){
    const app=this.renderer.app,model=this.renderer.model,position=model.position.clone(),scale=model.scale.clone();
    const oldPreview=this.options.preview,oldReveal=this.options.reveal,heat=this.core._model.alwHeatmap;
    const oldOffscreen=this.core._model.alwOffscreenCapture;
    const bounds=this.bounds(indices);if(!bounds)return null;
    const w=480,h=360,padding=20;
    let texture;const filtering=model.textures.map(t=>[t.baseTexture,t.baseTexture.scaleMode]);
    try{
      for(const [base]of filtering)base.setStyle(PIXI.SCALE_MODES.NEAREST);
      this.core._model.alwHeatmap=false;
      this.core._model.alwOffscreenCapture=true;
      const frame=context?{x:0,y:0,width:model.internalModel.originalWidth,height:model.internalModel.originalHeight}:bounds;
      const factor=Math.min((w-padding*2)/frame.width,(h-padding*2)/frame.height);
      model.scale.set(factor);model.position.set(w/2-(frame.x+frame.width/2-model.internalModel.originalWidth/2)*factor,h/2-(frame.y+frame.height/2-model.internalModel.originalHeight/2)*factor);
      this.options.preview=context?null:new Set(indices);this.options.reveal=reveal;
      texture=PIXI.RenderTexture.create({width:w,height:h,resolution:1,scaleMode:PIXI.SCALE_MODES.NEAREST});app.renderer.render(app.stage,{renderTexture:texture,clear:true});
      const canvas=app.renderer.extract.canvas(texture);
      if(wireframe&&!context){
        const ctx=canvas.getContext('2d');ctx.strokeStyle='#60cdff';ctx.lineWidth=.8;ctx.beginPath();
        for(const index of indices){const vertices=model.internalModel.getDrawableVertices(index),triangles=this.core.getDrawableVertexIndices(index);
          for(let n=0;n<triangles.length;n+=3){for(let k=0;k<3;k++){const at=triangles[n+k]*2,x=w/2+(vertices[at]-frame.x-frame.width/2)*factor,y=h/2+(vertices[at+1]-frame.y-frame.height/2)*factor;if(k===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();}}
        ctx.stroke();
      }
      if(context){const ctx=canvas.getContext('2d');ctx.strokeStyle='#ffbc48';ctx.lineWidth=2;ctx.strokeRect(w/2+(bounds.x-frame.width/2)*factor,h/2+(bounds.y-frame.height/2)*factor,bounds.width*factor,bounds.height*factor);}
      return canvas.toDataURL('image/png');
    }finally{
      for(const [base,mode]of filtering)base.setStyle(mode);
      this.options.preview=oldPreview;this.options.reveal=oldReveal;this.core._model.alwHeatmap=heat;
      this.core._model.alwOffscreenCapture=oldOffscreen;
      model.position.copyFrom(position);model.scale.copyFrom(scale);texture?.destroy(true);app.renderer.render(app.stage);
    }
  }
  request({kind='drawables',id,requestId,reveal=true,wireframe=false,rows=[]}){
    const indices=this.indices(kind,id);
    if(!indices.length&&!(kind==='parts'&&this.core.getPartIndex(id)>=0))throw Error('图层不存在');
    const thumbnails=rows.slice(0,50).map(row=>({id:row,src:this.thumbnail(this.indices(kind,row))}));
    this.post({type:'layer.preview',wallpaperId:this.host.resource.id,requestId,kind,id,image:this.capture(indices,reveal,false,wireframe),context:this.capture(indices,false,true),thumbnails,bounds:this.bounds(indices),meshCount:indices.length,reveal});
  }
  select({kind,id,solo=false,locate=false}){
    if(!solo&&!locate){this.options.solo=null;this.solo=this.highlight=null;this.drawHighlight();this.renderer.app.renderer.render(this.renderer.app.stage);return;}
    const indices=this.indices(kind,id);this.options.solo=solo?new Set(indices):null;this.solo=solo?{kind,id}:null;this.highlight=locate?{kind,id}:null;this.drawHighlight();this.renderer.app.renderer.render(this.renderer.app.stage);
  }
  drawHighlight(){
    this.overlay.width=Math.round(innerWidth*devicePixelRatio);this.overlay.height=Math.round(innerHeight*devicePixelRatio);const ctx=this.overlay.getContext('2d');
    if(!this.highlight)return;
    const rect=this.bounds(this.indices(this.highlight.kind,this.highlight.id));if(!rect)return;
    const model=this.renderer.model,p=model.toGlobal(new PIXI.Point(rect.x,rect.y)),q=model.toGlobal(new PIXI.Point(rect.x+rect.width,rect.y+rect.height));
    ctx.scale(devicePixelRatio,devicePixelRatio);ctx.strokeStyle='#ffbc48';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.strokeRect(p.x,p.y,q.x-p.x,q.y-p.y);
  }
  dispose(){delete this.core._model.alwLayerOptions;this.overlay.remove();}
}
