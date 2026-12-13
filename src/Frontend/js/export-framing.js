// Shared export rectangle validation and exact layer selection.
export function validFrame(rect){return rect&&[rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)&&rect.width>0&&rect.height>0;}
export function selectFrameLayer(input,rows){
 const key=String(input||'').trim();if(!key)throw Error('请输入用于画幅的贴图名称或编号');
 const matches=/^\d+$/.test(key)?rows.filter(r=>r.index===Number(key)):rows.filter(r=>[r.id,r.name,...(r.aliases||[])].some(v=>v===key));
 if(!matches.length)throw Error('找不到画幅贴图：'+key);
 if(matches.length>1)throw Error('贴图名称有多个匹配，请输入完整ID：'+matches.slice(0,5).map(r=>r.id).join('、'));
 return matches[0];
}
export function frameOptions(value={}){
 const mode=value.frameMode||'visible';if(!['visible','canvas','layer'].includes(mode))throw Error('导出画幅方式无效');
 const layer=String(value.frameLayer||'').trim();if(layer.length>256)throw Error('贴图名称过长');return {mode,layer};
}
export function paddedAlphaFrame(rect,width,height,frame){
 if(!rect)return null;const x=Math.max(0,rect.x-1),y=Math.max(0,rect.y-1),right=Math.min(width,rect.x+rect.width+1),bottom=Math.min(height,rect.y+rect.height+1);
 return {x:frame.x+x*frame.width/width,y:frame.y+y*frame.height/height,width:(right-x)*frame.width/width,height:(bottom-y)*frame.height/height};
}
