// Authored offstage effects remain rendered. Only automatic camera measurement
// excludes geometry wholly detached from the initial stage by several stage widths.
export function attachmentPoints(slot){
 if(slot.skeleton?._alw43){const a=slot.getAttachment();if(!a)return[];
  if(a.triangles){const v=new Float32Array(a.worldVerticesLength);a.computeWorldVertices(slot.skeleton,slot,0,a.worldVerticesLength,v,0,2);return Array.from(v);}
  if(a.getOffsets){const v=new Float32Array(8);a.computeWorldVertices(slot,a.getOffsets(slot.appliedPose),v,0,2);return Array.from(v);}return [];
 }
 const a=slot.getAttachment();if(a instanceof spine.RegionAttachment){const v=new Float32Array(8);a.computeWorldVertices(slot.bone,v,0,2);return Array.from(v);}
 if(a instanceof spine.MeshAttachment){const v=new Float32Array(a.worldVerticesLength);a.computeWorldVertices(slot,0,a.worldVerticesLength,v,0,2);return Array.from(v);}return [];
}
export const drawOrderOf=skeleton=>Array.isArray(skeleton.drawOrder)?skeleton.drawOrder:skeleton.drawOrder.appliedPose;
export const meshAttachment=a=>Boolean(a?.triangles&&a?.worldVerticesLength);
export function attachmentRegion(a,slot){return a?.sequence?a.sequence.regions[a.sequence.resolveIndex(slot.appliedPose)]:a?.region;}
export function attachmentUvs(a,slot){return a?.sequence?a.sequence.getUVs(a.sequence.resolveIndex(slot.appliedPose)):a?.uvs||[];}
export function vertexBounds(v){if(!v.length)return null;let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;for(let i=0;i<v.length;i+=2){x=Math.min(x,v[i]);y=Math.min(y,v[i+1]);r=Math.max(r,v[i]);t=Math.max(t,v[i+1]);}return [x,y,r,t].every(Number.isFinite)?{x,y,width:r-x,height:t-y}:null;}
export function detachedFromStage(rect,anchor){
 if(!rect||!anchor||!(anchor.width>0&&anchor.height>0))return false;
 const marginX=anchor.width*1.5,marginY=anchor.height*1.5;
 return rect.x>anchor.x+anchor.width+marginX||rect.x+rect.width<anchor.x-marginX||rect.y>anchor.y+anchor.height+marginY||rect.y+rect.height<anchor.y-marginY;
}
export function stageGeometryRows(rows,anchor){
 const detached=rows.filter(r=>detachedFromStage(r.rect,anchor));
 // A moving collection of body parts is an authored scene transition, not a
 // lone offstage effect. Keep it in the measured animation union.
 if(detached.length>Math.max(1,Math.floor(rows.length*.02)))return {included:rows,excluded:[]};
 const ids=new Set(detached);return {included:rows.filter(r=>!ids.has(r)),excluded:detached};
}
