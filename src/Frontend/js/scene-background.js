import './palette-background.js';
export function applySceneBackground(options={}){
 const o={mode:'solid',color:'#263449',color2:'#65758c',...options},safe=c=>/^#[0-9a-f]{6}$/i.test(c)?c:'#263449';
 const a=safe(o.color),b=safe(o.color2);const colors=(o.colors||[a,b]).filter(c=>/^#[0-9a-f]{6}$/i.test(c));let layer=document.getElementById('scene-background');if(!layer){layer=document.createElement('div');layer.id='scene-background';Object.assign(layer.style,{position:'fixed',inset:'0',pointerEvents:'none',zIndex:'0'});document.body.prepend(layer);}const canvas=document.getElementById('stage');if(canvas)canvas.style.zIndex='1';
 layer.style.filter=o.mode==='wallpaper-image'?`blur(${Math.max(0,Math.min(100,Number(o.blur)||0))}px) brightness(${Math.max(.05,Math.min(1.5,Number(o.brightness)||.35))})`:'none';
 if(o.mode==='wallpaper-image'&&/^https:\/\/(index|resource-[a-z0-9-]+)\.local\//.test(o.image||''))Object.assign(layer.style,{backgroundImage:`url("${o.image.replaceAll('"','%22')}")`,backgroundSize:'cover',backgroundPosition:'center'});
 else if(o.mode==='checker')Object.assign(layer.style,{backgroundColor:a,backgroundImage:`linear-gradient(45deg,${b} 25%,transparent 25%),linear-gradient(-45deg,${b} 25%,transparent 25%),linear-gradient(45deg,transparent 75%,${b} 75%),linear-gradient(-45deg,transparent 75%,${b} 75%)`,backgroundSize:'32px 32px',backgroundPosition:'0 0,0 16px,16px -16px,-16px 0'});
 else Object.assign(layer.style,{backgroundColor:a,backgroundImage:['palette','wallpaper-palette'].includes(o.mode)?AlwPaletteBackground(colors):o.mode==='gradient'?`linear-gradient(135deg,${a},${b})`:'none',backgroundSize:'auto',backgroundPosition:'0 0'});
 return o;
}
