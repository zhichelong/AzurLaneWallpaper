export function skeletonVersion(bytes){
 const header=new TextDecoder().decode(bytes.subarray(0,96));
 if(/^\s*\{/.test(header))return JSON.parse(new TextDecoder().decode(bytes)).skeleton?.spine||'3.8';
 return header.match(/(?:3\.[0-9]|4\.[0-9])\.[0-9]+/)?.[0]||'unknown';
}
export async function runtimeFor(bytes){
 const header=new TextDecoder().decode(bytes.subarray(0,96)),json=/^\s*\{/.test(header)?JSON.parse(new TextDecoder().decode(bytes)):null,version=json?.skeleton?.spine||skeletonVersion(bytes);
 if(version.startsWith('3.8'))return {runtime:spine,version,json};
 if(version.startsWith('4.3'))return {runtime:await import('../vendor/spine-webgl-4.3.mjs'),version,json};
 throw Error('骨骼实际版本尚不支持：'+version);
}
export function adaptSpine38AnimationState(state) {
 const setAttachment = state.setAttachment;
 state.setAttachment = function (skeleton, slot, name, keyed) {
  const previous = slot.getAttachment();
  setAttachment.call(this, skeleton, slot, name, keyed);
  // Spine 3.8 bypasses Slot.setAttachment when applying an animation.
  // Keep deformations only when both attachments share the same deform mesh.
  if (slot.deform.length && previous?.deformAttachment !== slot.getAttachment()?.deformAttachment) {
   slot.deform.length = 0;
  }
 };
 return state;
}
export function adaptSkeleton43(skeleton,runtime){
 skeleton._alw43=true;
 skeleton.setToSetupPose=()=>{skeleton.time=0;skeleton.setupPose();skeleton.updateWorldTransform(runtime.Physics.reset);};
 skeleton.setSlotsToSetupPose=()=>skeleton.setupPoseSlots();
 const world=skeleton.updateWorldTransform.bind(skeleton);skeleton.updateWorldTransform=(physics=runtime.Physics.update)=>world(physics);
 for(const slot of skeleton.slots){slot.getAttachment=()=>slot.appliedPose.attachment;Object.defineProperty(slot,'color',{get:()=>slot.appliedPose.color});}
 return skeleton;
}
