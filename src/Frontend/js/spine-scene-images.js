// Authored scene images become plain Spine region layers. They then share the
// exact camera, alpha, inspection, picking and export paths with skeletons.
export function createSceneImageTexture(context,image){
 // Atlas pages are already premultiplied by the asset provider. Standalone PNGs
 // are straight alpha, including RGB dilation in fully transparent texels.
 // Premultiply only these uploads to match drawSkeleton(..., true). Scope the
 // pixel-store flag so subsequent atlas loads retain their original encoding.
 // Keep this behavior on update/restore too, not just the first upload.
 class SceneImageTexture extends spine.webgl.GLTexture{
  update(useMipMaps){
   const gl=this.context.gl,previous=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
   try{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);super.update(useMipMaps);}
   finally{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,previous);}
  }
 }
 return new SceneImageTexture(context,image,true);
}
export function createSceneImageLayer(desc,texture){
 const {size,position=[0,0],pivot=[.5,.5],scale=[1,1],color=[1,1,1,1]}=desc;
 if(!size||size.length!==2||size.some(v=>!Number.isFinite(v)||v<=0)||[position,pivot,scale].some(v=>v.length!==2||v.some(n=>!Number.isFinite(n)))||color.length!==4||color.some(v=>!Number.isFinite(v)||v<0||v>1))throw Error('外部场景图片布局无效：'+desc.name);
 const data=new spine.SkeletonData(),bone=new spine.BoneData(0,'root',null);bone.x=position[0];bone.y=position[1];bone.scaleX=scale[0];bone.scaleY=scale[1];bone.rotation=desc.rotation||0;data.bones.push(bone);
 const slot=new spine.SlotData(0,desc.name,bone);slot.attachmentName=desc.file;data.slots.push(slot);
 const region=new spine.TextureAtlasRegion();Object.assign(region,{texture:texture.gl,page:{texture:texture.gl},u:0,v:0,u2:1,v2:1,width:texture.width,height:texture.height,originalWidth:texture.width,originalHeight:texture.height,offsetX:0,offsetY:0,rotate:false});
 region.renderObject=region;
 const attachment=new spine.RegionAttachment(desc.file);attachment.setRegion(region);attachment.width=size[0];attachment.height=size[1];attachment.x=(.5-pivot[0])*size[0];attachment.y=(.5-pivot[1])*size[1];attachment.color.set(...color);attachment.updateOffset();
 const skin=new spine.Skin('default');skin.setAttachment(0,desc.file,attachment);data.skins.push(skin);data.defaultSkin=skin;
 const skeleton=new spine.Skeleton(data);skeleton.setSkin(skin);skeleton.setSlotsToSetupPose();skeleton.updateWorldTransform();const state=new spine.AnimationState(new spine.AnimationStateData(data));
 return {skeleton,state,data,animation:null,isSceneImage:true,desc:{...desc,skel:desc.file,startingAnimation:'',loop:false,position:[...position],scale:[...scale]}};
}
