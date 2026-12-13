import assert from 'node:assert/strict';
import {repeatValue} from '../src/Frontend/js/parameter-repeat.js';
import {scanFrame} from '../src/Frontend/js/spine-pixel-bounds.js';
import {alphaBounds,denseBounds} from '../src/Frontend/js/spine-framing.js';
import '../src/Frontend/js/palette-similarity.js';

let checks=0;
const check=(condition,label)=>{assert.ok(condition,label);checks++;};
check(repeatValue(12,0,10)===2,'repeat above range');
check(repeatValue(-2,0,10)===8,'repeat below range');
check(repeatValue(10,0,10)===10,'repeat endpoint');
check(repeatValue(3,4,4)===3,'empty repeat range');
let seed=23;
for(const [width,height]of [[1,1],[19,11],[127,65]]){
 const pixels=new Uint8ClampedArray(width*height*4);
 for(let n=0;n<pixels.length;n++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels[n]=seed>>>24;}
 const result=scanFrame(pixels,width,height);
 assert.deepEqual(result.alpha,alphaBounds(pixels,width,height));checks++;
 assert.deepEqual(result.visible,alphaBounds(pixels,width,height,true));checks++;
 assert.deepEqual(result.dense,denseBounds(pixels,width,height));checks++;
}
check(AlwPaletteSimilarity.distance(['#336699'],['#336699'])===0,'identical palette');
check(AlwPaletteSimilarity.distance(['#336699'],['#f0b060'])>20,'different palette');
check(!Number.isFinite(AlwPaletteSimilarity.distance([],['#336699'])),'missing palette');
console.log(JSON.stringify({passed:true,checks}));
