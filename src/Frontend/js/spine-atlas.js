// Recent source exports may use compact atlas metadata with3.8 skeletons.
// Expand layout fields without renaming pages, regions or changing their UVs.
export function compatibleAtlas(text){
 text=text.replace(/^\ufeff/,'').replace(/^\s*pma:[^\r\n]*\r?\n/gm,'');
 if(!/^\s*bounds:/m.test(text))return text;
 const blocks=[];let current;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();if(!line)continue;
  const split=line.indexOf(':');if(split<0){current={name:line,props:{}};blocks.push(current);}else if(current)current.props[line.slice(0,split).trim()]=line.slice(split+1).trim();
 }
 const result=[];
 for(const {name,props:p}of blocks){
  if(p.bounds===undefined&&p.xy===undefined){
   result.push('',name,'size: '+p.size,'format: '+(p.format||'RGBA8888'),'filter: '+(p.filter||'Linear,Linear'),'repeat: '+(p.repeat||'none'));continue;
  }
  const b=(p.bounds||[p.xy,p.size].join(',')).split(',').map(Number),o=p.offsets?.split(',').map(Number)||[0,0,b[2],b[3]];
  if(b.length!==4||b.some(n=>!Number.isFinite(n))||o.length!==4||o.some(n=>!Number.isFinite(n)))throw Error('图集区域布局无效：'+name);
  result.push(name,'  rotate: '+(p.rotate||'false'),'  xy: '+b[0]+', '+b[1],'  size: '+b[2]+', '+b[3]);
  if(p.split)result.push('  split: '+p.split);if(p.pad)result.push('  pad: '+p.pad);
  result.push('  orig: '+o[2]+', '+o[3],'  offset: '+o[0]+', '+o[1],'  index: '+(p.index??'-1'));
 }
 return result.join('\n');
}
