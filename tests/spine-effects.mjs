import assert from 'node:assert/strict';
import {spineEffectFrame,spineEffectVertices} from '../src/Frontend/js/spine-effects.js';

assert.deepEqual(spineEffectFrame(.4,1,5,true),{intro:true,time:.4});
assert.deepEqual(spineEffectFrame(7,1,5,true),{intro:false,time:1});
assert.deepEqual(spineEffectFrame(9,0,2,false),{intro:false,time:1.999});
const camera={position:{x:0,y:0},viewportWidth:20,viewportHeight:10};
const rect={x:-10,y:-5,width:20,height:10,scale:1};
assert.deepEqual([...spineEffectVertices(rect,camera)],[-1,1,0,0,-1,-1,0,1,1,1,1,0,1,-1,1,1]);
assert.deepEqual([...spineEffectVertices(rect,camera,{x:10,y:0})],[0,1,0,0,0,-1,0,1,2,1,1,0,2,-1,1,1]);
console.log('Packed Spine video placement and intro/loop timing passed.');
