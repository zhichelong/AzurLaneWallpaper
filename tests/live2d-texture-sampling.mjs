import assert from 'node:assert/strict';
import {installLive2DTextureSampling} from '../src/Frontend/js/live2d-texture-sampling.js';

const events=[],base={dirtyStyleId:3,_glTextures:{7:{dirtyStyleId:1}}};
const model={textures:[{valid:true,baseTexture:base}],_render(renderer){events.push(['draw',this,renderer]);assert.equal(base._glTextures[7].dirtyStyleId,base.dirtyStyleId);return 'rendered';}};
const renderer={CONTEXT_UID:7,texture:{bind(texture,unit){events.push(['bind',texture,unit]);texture._glTextures[7].dirtyStyleId=texture.dirtyStyleId;}}};
installLive2DTextureSampling(model);const wrapper=model._render;installLive2DTextureSampling(model);assert.equal(wrapper,model._render);
assert.equal(model._render(renderer),'rendered');assert.equal(events[0][0],'bind');assert.equal(events[1][0],'draw');assert.equal(events[1][1],model);
events.length=0;model._render(renderer);assert.equal(events.length,1,'unchanged textures need no extra bind');
for(const style of [4,5,6]){base.dirtyStyleId=style;events.length=0;model._render(renderer);assert.equal(events[0][0],'bind','toggles and preview restores update GPU before drawing');}
base._glTextures[7]={dirtyStyleId:1};events.length=0;model._render(renderer);assert.equal(events[0][0],'bind','new context storage synchronizes before draw');
model.textures.push({valid:false,baseTexture:{dirtyStyleId:5,_glTextures:{7:{dirtyStyleId:0}}}});model._render(renderer);
console.log('PASS: pending GPU styles synchronize before draw, without rebinding unchanged textures');
