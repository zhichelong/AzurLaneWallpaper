export function triangleContains(x,y,vertices,indices){
 for(let n=0;n+2<indices.length;n+=3){const a=indices[n]*2,b=indices[n+1]*2,c=indices[n+2]*2,ax=vertices[a],ay=vertices[a+1],bx=vertices[b],by=vertices[b+1],cx=vertices[c],cy=vertices[c+1];
  const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(det)<1e-8)continue;
  const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/det;if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)return true;
 }return false;
}
export function installLayerPicking({canvas,resource,post,pick}){
 let active=false,down=false,suppressClick=false,request=null,continuous=false;
 const notify=()=>post({type:'layer.pick.state',wallpaperId:resource.id,request,active});
 const hint=document.createElement('div');hint.textContent='点击画面寻找贴图 · Esc取消';Object.assign(hint.style,{position:'fixed',top:'12px',left:'12px',padding:'8px 12px',background:'#202630e6',color:'#ffffff',borderRadius:'8px',zIndex:100,pointerEvents:'none',display:'none'});document.body.append(hint);
 const set=value=>{active=Boolean(value);canvas.style.cursor=active?'crosshair':'';hint.style.display=active?'block':'none';notify();};
 const hit=e=>canvas===e.target||canvas.contains(e.target);
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 const press=e=>{if(!active||!hit(e)||e.button!==0)return;down=true;stop(e);};
 const move=e=>{if(active&&down)stop(e);};
 const release=async e=>{if(!active||!down)return;stop(e);down=false;suppressClick=true;const token=request;if(!continuous)set(false);const rect=canvas.getBoundingClientRect(),point={x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height};try{const items=await pick(e.clientX,e.clientY);post({type:'layer.pick.result',wallpaperId:resource.id,request:token,items,point});}catch(error){post({type:'layer.pick.result',wallpaperId:resource.id,request:token,items:[],error:String(error),point});}};
 const click=e=>{if(suppressClick){suppressClick=false;stop(e);}};
 const key=e=>{if(active&&e.key==='Escape'){down=false;set(false);stop(e);}};
 window.addEventListener('pointerdown',press,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',release,true);window.addEventListener('click',click,true);window.addEventListener('keydown',key,true);
 return {get active(){return active;},command:value=>{request=value?.request;continuous=value?.continuous===true;down=false;set(value?.enabled!==false);},dispose:()=>{window.removeEventListener('pointerdown',press,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',release,true);window.removeEventListener('click',click,true);window.removeEventListener('keydown',key,true);hint.remove();canvas.style.cursor='';}};
}
