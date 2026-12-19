// pixi-live2d skips TextureSystem.bind for already uploaded textures. PIXI's
// BaseTexture.setStyle only marks a pending update, so Cubism would otherwise
// keep sampling with the previous GPU filter. Synchronize before every draw,
// including offscreen layer previews and context/texture replacements.
export function installLive2DTextureSampling(model){
 if(model.alwTextureSamplingInstalled)return;
 const render=model._render;
 model.alwTextureSamplingInstalled=true;
 model._render=function(renderer){
  for(const texture of this.textures||[]){
   const base=texture.baseTexture,gpu=base?._glTextures?.[renderer.CONTEXT_UID];
   if(texture.valid&&gpu&&gpu.dirtyStyleId!==base.dirtyStyleId)renderer.texture.bind(base,0);
  }
  return render.call(this,renderer);
 };
}
