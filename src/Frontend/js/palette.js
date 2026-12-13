export function paletteFromPixels(bytes){
 const bins=new Map();for(let i=0;i<bytes.length;i+=4){const a=bytes[i+3];if(a===0)continue;const key=(bytes[i]>>4)*256+(bytes[i+1]>>4)*16+(bytes[i+2]>>4),b=bins.get(key)||[0,0,0,0];b[0]+=a;b[1]+=bytes[i]*a;b[2]+=bytes[i+1]*a;b[3]+=bytes[i+2]*a;bins.set(key,b);}
 const colours=[...bins.values()].sort((a,b)=>b[0]-a[0]).map(b=>b.slice(1).map(v=>Math.round(v/b[0])));if(!colours.length)throw Error('当前画面没有可取色的非透明像素');
 const first=colours[0],second=colours.find(c=>c.reduce((s,v,i)=>s+(v-first[i])**2,0)>1800)||first.map(v=>Math.max(0,Math.round(v*.7)));
 const hex=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');return {color:hex(first),color2:hex(second)};
}
export async function capturePalette(data){const image=await createImageBitmap(await(await fetch(data)).blob()),canvas=document.createElement('canvas');try{canvas.width=Math.min(192,image.width);canvas.height=Math.max(1,Math.round(image.height*canvas.width/image.width));const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);return paletteFromPixels(ctx.getImageData(0,0,canvas.width,canvas.height).data);}finally{image.close();canvas.width=canvas.height=1;}}
