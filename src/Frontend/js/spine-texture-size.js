// Spine 3.8 uses getImage().width/height again when constructing mesh UVs
// (including linked meshes and skin changes). Keep the source dimensions for
// the lifetime of the texture; GL uploads continue to use the actual _image.
export function preserveSpineTextureSize(texture,width,height){
 const logical=Object.freeze({width,height});texture.getImage=()=>logical;
 return texture;
}
