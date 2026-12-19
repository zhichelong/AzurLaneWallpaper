// Texture pixels may change; model-space geometry and authored UVs do not.
export function srEntry(resource,file,descriptor=resource.superResolution){
 const relative=decodeURIComponent(new URL(file,resource.rootUrl).pathname.slice(new URL(resource.rootUrl).pathname.length));
 return descriptor?.files?.[relative]||Object.entries(descriptor?.files||{}).find(([key])=>key.toLowerCase()===relative.toLowerCase())?.[1];
}
export function srUrl(resource,file,descriptor=resource.superResolution){return srEntry(resource,file,descriptor)?.url||new URL(file,resource.rootUrl).href;}
export async function srImage(resource,file,descriptor=resource.superResolution){
 const image=await new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>reject(Error('无法加载贴图：'+file));img.src=srUrl(resource,file,descriptor);});
 const entry=srEntry(resource,file,descriptor);if(entry&&(image.naturalWidth!==entry.width*entry.scale||image.naturalHeight!==entry.height*entry.scale))throw Error('超分贴图尺寸不正确：'+file);
 return image;
}
export function checkTextureLimit(gl,image){const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);if(image.naturalWidth>limit||image.naturalHeight>limit)throw Error(`超分贴图 ${image.naturalWidth}×${image.naturalHeight} 超过当前显卡纹理上限 ${limit}，请选择原始版本`);}
