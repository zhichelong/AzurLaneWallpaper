// Keep small masks sharp even when their receivers cover the whole model.
function drawableBounds(model, indices, length) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < length; i++) {
    const index = indices[i];
    const vertices = model.getDrawableVertices(index);
    const end = model.getDrawableVertexCount(index) * 2;
    for (let j = 0; j < end; j += 2) {
      const x = vertices[j], y = vertices[j + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return right > left && bottom > top ? {left, top, right, bottom} : null;
}

export function fitClippingBounds(model, context) {
  const source = drawableBounds(model, context._clippingIdList, context._clippingIdCount);
  const receivers = context._clippedDrawableIndexList;
  const target = drawableBounds(model, receivers, receivers.length);
  let bounds = source ?? target;
  if (source && target) {
    const overlap = {
      left: Math.max(source.left, target.left),
      top: Math.max(source.top, target.top),
      right: Math.min(source.right, target.right),
      bottom: Math.min(source.bottom, target.bottom)
    };
    if (overlap.right > overlap.left && overlap.bottom > overlap.top) bounds = overlap;
  }
  bounds ??= {left: 0, top: 0, right: 1, bottom: 1};
  // The bundled atlas lays out the full context list. Give empty meshes a
  // finite slot too, so collapsing a mesh does not shift another mask's slot.
  const rect = context._allClippedDrawRect;
  rect.x = bounds.left;
  rect.y = bounds.top;
  rect.width = bounds.right - bounds.left;
  rect.height = bounds.bottom - bounds.top;
  context._isUsing = true;
}

export function installCubismClipping(live2d) {
  const proto = live2d.CubismRenderer_WebGL.prototype;
  const prepared = new WeakSet();
  const draw = proto.doDrawModel;
  proto.doDrawModel = function() {
    let manager = this._clippingManager;
    if (manager && !prepared.has(manager)) {
      const count = manager._clippingContextListForMask.length;
      if (count) {
        const gl = this.gl;
        // Keep at least 512 texels per packed cell on supported hardware,
        // while keeping a single atlas (at most 16 MiB of RGBA8 storage).
        const size = Math.min(count <= 4 ? 512 : count <= 16 ? 1024 : 2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
        if (size !== manager.getClippingMaskBufferSize()) {
          this.setClippingMaskBufferSize(size);
          manager = this._clippingManager;
          manager.setGL(gl);
        }
        manager.calcClippedDrawTotalBounds = fitClippingBounds;
      }
      prepared.add(manager);
    }
    return draw.call(this);
  };
}
