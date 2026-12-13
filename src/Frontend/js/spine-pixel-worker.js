import {scanFrame} from './spine-pixel-bounds.js';
onmessage=e=>{const {id,bytes,width,height}=e.data;postMessage({id,result:scanFrame(bytes,width,height)});};
postMessage({ready:true});
