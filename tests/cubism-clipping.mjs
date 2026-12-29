import assert from 'node:assert/strict';
import { fitClippingBounds, installCubismClipping } from '../src/Frontend/js/cubism-clipping.js';

const vertices = [
  [-83, -49, 87, 36], // A full-scene receiver
  [-13, -9, -10, -5], // A small mask, entirely at negative coordinates
  [-8, -8, -7, -7],   // A second mask in the same context
  [-11, -7, -9, -4],  // A receiver spanning only part of the mask
  [30, 30, 32, 32],   // A receiver that does not touch the mask
  [0, 0, 0, 0]       // Folded mesh
];
const model = {
  getDrawableVertices: index => vertices[index],
  getDrawableVertexCount: index => vertices[index].length / 2
};
const context = (receivers, masks) => ({
  _allClippedDrawRect: {}, _clippedDrawableIndexList: receivers,
  _clippingIdList: new Int32Array(masks), _clippingIdCount: masks.length
});
function fit(receivers, masks) {
  const clip = context(receivers, masks);
  fitClippingBounds(model, clip);
  assert.equal(clip._isUsing, true);
  return clip._allClippedDrawRect;
}
assert.deepEqual(fit([0], [1]), {x:-13, y:-9, width:3, height:4});
assert.deepEqual(fit([0], [1,2]), {x:-13, y:-9, width:6, height:4});
assert.deepEqual(fit([3], [1]), {x:-11, y:-7, width:1, height:2});
assert.deepEqual(fit([4], [1]), {x:-13, y:-9, width:3, height:4});
assert.deepEqual(fit([5], [5]), {x:0, y:0, width:1, height:1});

class Renderer {
  constructor(count, limit) {
    this.count = count;
    this.allocations = [];
    this.draws = 0;
    this.gl = {getParameter: () => limit};
    this.useManager(256);
  }
  useManager(size) {
    this._clippingManager = {
      _clippingContextListForMask: Array(this.count),
      getClippingMaskBufferSize: () => size,
      setGL: gl => assert.equal(gl, this.gl)
    };
  }
  setClippingMaskBufferSize(size) {
    this.allocations.push(size);
    this.useManager(size);
  }
  doDrawModel() { this.draws++; }
}
installCubismClipping({CubismRenderer_WebGL: Renderer});
for (const [count, limit, expected] of [[0,8192,[]],[4,8192,[512]],[16,8192,[1024]],[19,8192,[2048]],[60,1024,[1024]]]) {
  const renderer = new Renderer(count, limit);
  renderer.doDrawModel();
  renderer.doDrawModel();
  assert.deepEqual(renderer.allocations, expected);
  assert.equal(renderer.draws, 2);
  if (count) assert.equal(renderer._clippingManager.calcClippedDrawTotalBounds, fitClippingBounds);
}
console.log('Cubism clipping: tight regular and inverted mask bounds, packed mask resolution and reusable buffers verified.');
