// Some premultiplied atlas texels retain RGB outside the alpha coverage.
// Bound the sampled RGB before slot tint and blending. Valid PMA samples pass through.
export function correctSpinePremultipliedAlpha(renderer, Shader) {
 const original=renderer.batcherShader;
 const fragment=original.getFragmentSource?.()??original.fragmentShader;
 const vertex=original.getVertexShaderSource?.()??original.vertexShader;
 const lookup='vec4 texColor = texture2D(u_texture, v_texCoords);';
 if(!fragment?.includes(lookup))throw Error('Unsupported Spine texture shader');
 const shader=new Shader(renderer.context,vertex,fragment.replace(lookup,lookup+'\ntexColor.rgb = min(texColor.rgb, vec3(texColor.a));'));
 original.dispose();
 renderer.batcherShader=shader;
}

export function spineAtlasAlpha(text) {
 const pages=new Map();
 const compact=/^\s*bounds:/m.test(text);
 let page=null, expectingPage=true;
 for(const raw of text.replace(/^\ufeff/,'').split(/\r?\n/)){
  const line=raw.trim();
  if(!line){expectingPage=true;continue;}
  if(expectingPage){expectingPage=false;page=line;if(compact)pages.set(page,false);continue;}
  if(/^pma\s*:/.test(line))pages.set(page,line.split(':')[1].trim()==='true');
 }
 return pages;
}
