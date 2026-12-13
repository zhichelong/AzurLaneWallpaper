// One frame in flight: shared memory is not overwritten until the encoder acks.
export function createSharedFrameStream({bridge,size,start,frame,end}){
 let buffer=null,streamId=null,waiting=null,ack=null,disposed=false,active=false;
 const receive=event=>{buffer=event.getBuffer();streamId=event.additionalData.streamId;waiting?.resolve();waiting=null;};
 const message=event=>{if(event.data?.type==='export.frame.ack'&&event.data.streamId===streamId){ack?.resolve();ack=null;}};
 bridge?.addEventListener('sharedbufferreceived',receive);bridge?.addEventListener('message',message);
 const release=()=>{if(buffer){bridge.releaseBuffer(buffer);buffer=null;streamId=null;}};
 return {run:async options=>{
  if(active||disposed)throw Error('视频传输当前不可用');active=true;
  try{
   if(streamId!==options.streamId)await new Promise((resolve,reject)=>waiting={resolve,reject});
   const dimensions=size(options.resolution),pixels=new Uint8Array(buffer);
   if(pixels.length!==dimensions.width*dimensions.height*4)throw Error('视频像素缓冲尺寸无效');
   await start?.(options,dimensions);
   for(let index=0;index<options.frames;index++){
    if(disposed)throw Error('导出页面已关闭');
    await frame(pixels,1000/options.fps,options,dimensions);
    await new Promise((resolve,reject)=>{ack={resolve,reject};bridge.postMessage({type:'export.frame',streamId,index});});
   }
   return {frames:options.frames,...dimensions};
  }finally{try{end?.();}finally{release();active=false;}}
 },dispose:()=>{disposed=true;waiting?.reject(Error('导出页面已关闭'));ack?.reject(Error('导出页面已关闭'));bridge?.removeEventListener('sharedbufferreceived',receive);bridge?.removeEventListener('message',message);if(!active)release();}};
}
