import {preserveSpineTextureSize} from '../src/Frontend/js/spine-texture-size.js';
import {clampViewScale,setViewScaleRange} from '../src/Frontend/js/view-controls.js';
import assert from 'node:assert/strict';
import {srEntry,srUrl,checkTextureLimit} from '../src/Frontend/js/super-resolution.js';
import {pictureOutputSize,drawTiles} from '../src/Frontend/js/picture-compositor.js';
const resource={rootUrl:'https://example.resource.local/',superResolution:{scale:2,files:{'atlas/页.png':{url:'https://index.local/enhanced.png',width:100,height:200,scale:2}}}};
assert.equal(srEntry(resource,'https://example.resource.local/atlas/%E9%A1%B5.png').width,100);
assert.equal(srUrl(resource,'atlas/页.png'),'https://index.local/enhanced.png');
assert.equal(srUrl(resource,'other.png'),'https://example.resource.local/other.png');
assert.throws(()=>checkTextureLimit({MAX_TEXTURE_SIZE:1,getParameter:()=>8192},{naturalWidth:16384,naturalHeight:8192}),/8192/);
const calls=[],ctx={drawImage:(...a)=>calls.push(a)};
const image={alwTextureScale:2};drawTiles(ctx,image,[[16,32,48,64,0,0,48,64]],[100,200]);
assert.deepEqual(calls[0].slice(1),[2,4,6,8,100,200,3,4]);
// A higher-resolution source affects pixel sampling, never authored positions.
image.alwTextureScale=1;drawTiles(ctx,image,[[16,32,48,64,0,0,48,64]],[100,200]);
assert.deepEqual(calls[1].slice(5),calls[0].slice(5));
console.log('PASS: URL mapping, texture limits, original geometry and 2x tile sampling');

const texture={_image:{width:8192,height:8192},getImage(){return this._image}};
preserveSpineTextureSize(texture,4096,4096);
assert.equal(texture._image.width,8192);assert.equal(texture.getImage().width,4096);
texture._image={width:4096,height:4096};assert.equal(texture.getImage().width,4096);
globalThis.window={__HOST__:{resource:{}}};assert.equal(clampViewScale(150),100);
setViewScaleRange({min:.05,max:250});assert.equal(clampViewScale(150),150);assert.equal(clampViewScale(300),250);assert.equal(clampViewScale(.01),.05);
console.log('PASS: persistent logical texture size and configurable zoom range');

const normandie={width:8108,height:4784};
assert.deepEqual(pictureOutputSize(normandie,1,'native'),{width:8108,height:4784,tiled:false});
assert.deepEqual(pictureOutputSize(normandie,4,'4096'),{width:4096,height:2417,tiled:false});
assert.deepEqual(pictureOutputSize(normandie,4,'native'),{width:32432,height:19136,tiled:true});
assert.deepEqual(pictureOutputSize({width:2048,height:1024},2,'native'),{width:4096,height:2048,tiled:false});
assert.equal(pictureOutputSize({width:48000,height:100},1,'native').width,48000);
assert.equal(pictureOutputSize({width:10000,height:10000},1,'native').tiled,true);
console.log('PASS: preserve original output dimensions and split only oversized frames');
