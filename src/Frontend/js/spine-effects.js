const vertex=`
attribute vec2 aPosition;
attribute vec2 aUv;
varying vec2 uv;
void main(){uv=aUv;gl_Position=vec4(aPosition,0.,1.);}
`;
// Provider videos pack the effect color above its grayscale opacity.
const fragment=`
precision mediump float;
uniform sampler2D frame;
uniform float inset;
varying vec2 uv;
void main(){
 float y=mix(inset,.5-inset,uv.y);
 vec3 rgb=texture2D(frame,vec2(uv.x,y)).rgb;
 float alpha=texture2D(frame,vec2(uv.x,.5+y)).r;
 gl_FragColor=vec4(rgb,alpha);
}
`;

function makeVideo(url,preload='auto'){
 const video=document.createElement('video');
 video.muted=true;video.playsInline=true;video.crossOrigin='anonymous';video.preload=preload;
 video.src=url;
 return video;
}

function releaseVideo(video){
 video.pause();
 video.removeAttribute('src');
 video.load();
}

function waitFor(video,event,check){
 if(check())return Promise.resolve(true);
 return new Promise(resolve=>{
  const finish=ok=>{clearTimeout(timer);video.removeEventListener(event,ready);video.removeEventListener('error',failed);resolve(ok);};
  const ready=()=>finish(true),failed=()=>finish(false),timer=setTimeout(failed,4000);
  video.addEventListener(event,ready,{once:true});video.addEventListener('error',failed,{once:true});
 });
}

export function spineEffectFrame(time,intro,loop,repeat){
 if(time<intro)return {intro:true,time};
 const elapsed=Math.max(0,time-intro);
 return {intro:false,time:repeat&&loop>0?elapsed%loop:Math.min(elapsed,Math.max(0,loop-.001))};
}

export function spineEffectVertices(rect,camera,follow){
 const {x,y,width,height,scale}=rect;
 const theta=(follow?.rotation||0)*Math.PI/180,cos=Math.cos(theta),sin=Math.sin(theta);
 const result=[];
 for(const [u,v] of [[0,0],[0,1],[1,0],[1,1]]){
  const lx=(x+width*u-(follow?.pivotX||0))*scale,ly=(y+height*(1-v)-(follow?.pivotY||0))*scale;
  const wx=lx*cos-ly*sin+(follow?.x||0),wy=lx*sin+ly*cos+(follow?.y||0);
  result.push((wx-camera.position.x)*2/camera.viewportWidth,(wy-camera.position.y)*2/camera.viewportHeight,u,v);
 }
 return new Float32Array(result);
}

export function createSpineEffects(context,Shader,source,spineLayers,{offline=false,render=()=>{}}={}){
 const gl=context.gl;
 const shader=new Shader(context,vertex,fragment);
 const videoFrames=new Map();
 function watchFrames(video){
  if(offline||!video.requestVideoFrameCallback)return;
  const frame={number:0,callback:0};
  const next=()=>{
   frame.number++;
   frame.callback=video.requestVideoFrameCallback(next);
  };
  frame.callback=video.requestVideoFrameCallback(next);
  videoFrames.set(video,frame);
 }
 function unwatchFrames(video){
  const frame=videoFrames.get(video);
  if(!frame)return;
  video.cancelVideoFrameCallback(frame.callback);
  videoFrames.delete(video);
 }
 const groups=source.layers.flatMap(layer=>layer.groups.map(spec=>{
  const intro=spec.intro?makeVideo(spec.intro):null;
  const body=makeVideo(spec.clip,!offline&&intro?'metadata':'auto');
  const group={rect:layer,spec,intro,body,introDuration:0,video:intro||body,uploaded:null,time:-1,texture:null,width:0,height:0};
  for(const video of [intro,body].filter(Boolean)){
   video.addEventListener('loadeddata',()=>render());
   watchFrames(video);
  }
  if(!offline){
   body.loop=spec.loop;
   intro?.addEventListener('ended',()=>{
    if(group.video!==intro)return;
    group.introDuration=intro.duration||0;
    group.video=body;
    unwatchFrames(intro);
    releaseVideo(intro);
    applyPlayback(group);
   });
  }
  return group;
 }));
 const hiddenActions=new Set(source.hiddenActions||[]);
 let enabled=true,paused=offline,speed=1,action='',buffer=null,renderTime=0;
 function visible(override){return (override??enabled)&&!hiddenActions.has(action?.replace(/_hx$/,''));}
 function applyPlayback(group){
  if(offline)return;
  group.video.playbackRate=speed;
  if(!paused&&visible())group.video.play().catch(()=>{});
  else group.video.pause();
 }
 async function seek(time){
  if(!offline||!visible())return;
  renderTime=Math.max(0,time);
  await Promise.all(groups.map(async group=>{
   await Promise.all([group.intro,group.body].filter(Boolean).map(video=>waitFor(video,'loadedmetadata',()=>video.readyState>=1)));
   const selected=spineEffectFrame(renderTime,group.intro?.duration||0,group.body.duration||0,group.spec.loop);
   const video=selected.intro?group.intro:group.body;
   if(!video||!Number.isFinite(video.duration)||video.duration<=0)return;
   group.video=video;
   await waitFor(video,'loadeddata',()=>video.readyState>=2);
   if(Math.abs(video.currentTime-selected.time)>0.001){
    video.currentTime=selected.time;
    await waitFor(video,'seeked',()=>!video.seeking&&video.readyState>=2);
   }
  }));
 }
 function follow(spec){
  if(!spec.followBone)return null;
  const layer=spineLayers.find(row=>row.desc.name===spec.followLayer||row.desc.skel===spec.followLayer);
  const bone=layer?.skeleton.findBone(spec.followBone);
  if(!bone)return null;
  return {x:bone.worldX,y:bone.worldY,pivotX:spec.followX,pivotY:spec.followY,
   rotation:spec.followRotate?(bone.getWorldRotationX?.()||0)+spec.followRotation:0};
 }
 function draw(group,camera,override){
  const video=group.video;
  if(!visible(override)||gl.isContextLost())return;
  const ready=video.readyState>=2;
  const hasTexture=group.texture&&gl.isTexture(group.texture);
  if(!ready&&!hasTexture)return;
  if(!buffer||!gl.isBuffer(buffer))buffer=gl.createBuffer();
  if(!hasTexture){
   group.texture=gl.createTexture();group.uploaded=null;group.width=0;group.height=0;
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,group.texture);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,group.texture);
  // The playback clock advances even when the decoder repeats a frame.
  const frame=videoFrames.get(video)?.number??video.currentTime;
  if(ready&&(group.uploaded!==video||group.time!==frame)){
   const previous=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
   gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
   try{
    const width=video.videoWidth,height=video.videoHeight;
    if(group.width===width&&group.height===height){
     gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,video);
    }else{
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
     group.width=width;group.height=height;
    }
   }finally{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,previous);}
   group.uploaded=video;group.time=frame;
  }
  const program=shader.getProgram();
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,spineEffectVertices(group.rect,camera,follow(group.spec)),gl.DYNAMIC_DRAW);
  const position=gl.getAttribLocation(program,'aPosition'),uv=gl.getAttribLocation(program,'aUv');
  gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,16,0);
  gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,16,8);
  gl.uniform1i(gl.getUniformLocation(program,'frame'),0);
  gl.uniform1f(gl.getUniformLocation(program,'inset'),.5/group.height);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  gl.disableVertexAttribArray(position);gl.disableVertexAttribArray(uv);
 }
 function reset(){
  renderTime=0;
  for(const group of groups){
   group.body.pause();group.intro?.pause();
   if(group.body.readyState>=1)group.body.currentTime=0;
   if(group.intro&&!group.intro.hasAttribute('src')){
    group.intro.src=group.spec.intro;
    watchFrames(group.intro);
   }else if(group.intro?.readyState>=1)group.intro.currentTime=0;
   group.video=group.intro||group.body;applyPlayback(group);
  }
 }
 return {groups,visible,draw,reset,seek,
  elapsed(){const group=groups[0];return offline?renderTime:group?.video.currentTime+(group?.intro&&group.video!==group.intro?group.introDuration:0)||0;},
  setPlayback(state){
   const next=state.enabled!==false;
   if(next===enabled&&paused===state.paused&&speed===state.speed&&action===state.action)return;
   enabled=next;paused=state.paused;speed=state.speed;action=state.action;
   groups.forEach(applyPlayback);
  },
  dispose(){
   for(const group of groups){
    gl.deleteTexture(group.texture);
    for(const video of [group.intro,group.body].filter(Boolean)){
     unwatchFrames(video);
     releaseVideo(video);
    }
   }
   gl.deleteBuffer(buffer);shader.dispose();
  }
 };
}
