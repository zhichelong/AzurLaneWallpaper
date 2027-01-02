function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  if (Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) <= 1e-8) return false;
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

export class HitTester {
  constructor({ model, core, hits, config, canvas, cdi3 }) {
    this.model = model;
    this.core = core;
    this.hits = hits || {};
    this.config = config;
    this.canvas = canvas;
    this._bounds = new Map();
    this._indexCache = new Map();
    this.resolver = null;
    this.dynamicRegions = config?.config?.dynamicRegions || {};
    this.partNames = new Map((cdi3?.Parts || []).map((p) => [p.Id, p.Name || p.Id]));
    this.partIds = Array.isArray(core?._partIds) ? core._partIds.slice() : [];
    this.partParents = Array.from(core?._model?.parts?.parentIndices || []);
    this.drawableParents = Array.from(core?._model?.drawables?.parentPartIndices || []);
    this._dynamicBounds = new Map();
    this.eyeDrawables = [/^(右眼|right[ _-]?eye)$/i, /^(左眼|left[ _-]?eye)$/i].map(pattern => {
      const parts = Array.from(this.partNames, ([id, name]) => pattern.test(name.trim()) ? id : null).filter(Boolean);
      return parts.length ? Array.from(this.drawableParents.keys()).filter(index =>
        parts.some(part => this.isUnderPart(index, part))) : [];
    });
  }

  isUnderPart(drawableIndex, partId) {
    let partIndex = this.drawableParents[drawableIndex];
    let guard = 0;
    while (partIndex !== undefined && partIndex >= 0 && guard++ < 24) {
      if (this.partIds[partIndex] === partId) return true;
      partIndex = this.partParents[partIndex];
    }
    return false;
  }

  partBounds(partIds) {
    const parts = new Set(partIds);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let count = 0;
    for (let i = 0; i < this.core.getDrawableCount(); i++) {
      if (!partIds.some((partId) => this.isUnderPart(i, partId))) continue;
      try {
        if (this.core.getDrawableOpacity(i) <= 0.02) continue;
      } catch (_) {}
      const verts = this.vertices(i);
      if (!verts || verts.length < 6) continue;
      for (let j = 0; j < verts.length; j += 2) {
        const x = verts[j];
        const y = verts[j + 1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      count += 1;
    }
    if (!count || !Number.isFinite(minX)) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, count, parts };
  }

  dynamicBounds(name) {
    const region = this.dynamicRegions[name];
    if (!region) return null;
    let bounds = null;
    if (Array.isArray(region.parts) && region.parts.length) {
      bounds = this.partBounds(region.parts);
    } else if (Array.isArray(region.baseParts) && region.baseParts.length && Array.isArray(region.rect)) {
      const base = this.partBounds(region.baseParts);
      if (base) {
        const [rx, ry, rw, rh] = region.rect;
        bounds = {
          x: base.x + base.width * rx,
          y: base.y + base.height * ry,
          width: base.width * rw,
          height: base.height * rh,
          count: base.count,
          parts: base.parts
        };
      }
    }
    if (bounds && region.padding) {
      const padX = bounds.width * region.padding;
      const padY = bounds.height * region.padding;
      bounds = {
        ...bounds,
        x: bounds.x - padX,
        y: bounds.y - padY,
        width: bounds.width + padX * 2,
        height: bounds.height + padY * 2
      };
    }
    return bounds;
  }

  toModelPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const point = new PIXI.Point(clientX - rect.left, clientY - rect.top);
    this.model.toModelPosition(point, point);
    return point;
  }

  drawableIndex(interaction) {
    if (Number.isInteger(interaction?.drawableIndex)) return interaction.drawableIndex;
    if (interaction?.drawable) return this.core.getDrawableIndex(interaction.drawable);
    if (interaction?.hitArea && this.hits[interaction.hitArea] !== undefined) {
      return this.hits[interaction.hitArea];
    }
    return -1;
  }

  vertices(index) {
    const key = `${index}`;
    if (!this._indexCache.has(key)) {
      try {
        this._indexCache.set(key, this.core.getDrawableVertexIndices(index));
      } catch (_) {
        this._indexCache.set(key, null);
      }
    }
    try {
      return this.model.internalModel.getDrawableVertices(index);
    } catch (_) {
      return null;
    }
  }

  pointInDrawable(index, mx, my) {
    if (!Number.isInteger(index) || index < 0) return false;
    const verts = this.vertices(index);
    const indices = this._indexCache.get(`${index}`);
    if (!verts || !indices || verts.length < 6 || indices.length < 3) return false;
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const a = indices[i] * 2;
      const b = indices[i + 1] * 2;
      const c = indices[i + 2] * 2;
      if (a + 1 >= verts.length || b + 1 >= verts.length || c + 1 >= verts.length) continue;
      if (pointInTriangle(mx, my, verts[a], verts[a + 1], verts[b], verts[b + 1], verts[c], verts[c + 1])) {
        return true;
      }
    }
    return false;
  }

  pointInShape(shape, mx, my) {
    if (!shape) return false;
    if (shape.type === "rect") {
      return mx >= shape.x && mx <= shape.x + shape.width && my >= shape.y && my <= shape.y + shape.height;
    }
    if (shape.type === "circle") {
      const dx = mx - shape.x;
      const dy = my - shape.y;
      return dx * dx + dy * dy <= shape.radius * shape.radius;
    }
    return false;
  }

  setResolver(resolver) {
    this.resolver = resolver;
  }

  activeInteractions(context) {
    return this.resolver ? this.resolver.listActive(context) : this.config.listScene(context);
  }

  hitTest(clientX, clientY, context) {
    return this.hitAtModelPoint(this.toModelPoint(clientX, clientY), this.activeInteractions(context));
  }

  hitAtModelPoint(point, interactions) {
    for (const interaction of interactions) {
      if (this.canReceivePointer?.(interaction) === false) continue;
      if (interaction.dynamic) {
        const dynamic = this.dynamicBounds(interaction.dynamic);
        if (dynamic && point.x >= dynamic.x && point.x <= dynamic.x + dynamic.width
          && point.y >= dynamic.y && point.y <= dynamic.y + dynamic.height) {
          return { interaction, hitArea: interaction.hitArea, dynamic: interaction.dynamic, modelPoint: point };
        }
      }
      if (interaction.shape) {
        if (this.pointInShape(interaction.shape, point.x, point.y)) {
          return { interaction, hitArea: interaction.hitArea, modelPoint: point };
        }
        continue;
      }
      const index = this.drawableIndex(interaction);
      if (index < 0) continue;
      if (this.pointInDrawable(index, point.x, point.y)) {
        return { interaction, hitArea: interaction.hitArea, drawableIndex: index, modelPoint: point };
      }
    }
    return null;
  }

  drawableBounds(index) {
    const verts = this.vertices(index);
    if (!verts || verts.length < 2) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < verts.length; i += 2) {
      const x = verts[i];
      const y = verts[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  boundsFor(interaction) {
    if (interaction.dynamic) {
      const dynamic = this.dynamicBounds(interaction.dynamic);
      if (dynamic) return dynamic;
    }
    if (interaction.shape) return { ...interaction.shape };
    const index = this.drawableIndex(interaction);
    return this.drawableBounds(index);
  }

  modelToScreen(x, y) {
    const point = this.model.toGlobal(new PIXI.Point(x, y));
    return { x: point.x, y: point.y };
  }

  eyeFrame() {
    if (!this.eyeDrawables.every(indices => indices.length)) return null;
    const centers = this.eyeDrawables.map(indices => {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const index of indices) {
        if (this.core.getDrawableOpacity(index) <= .02) continue;
        const bounds = this.drawableBounds(index);
        if (!bounds || bounds.width <= 0 || bounds.height <= 0) continue;
        left = Math.min(left, bounds.x);
        right = Math.max(right, bounds.x + bounds.width);
        top = Math.min(top, bounds.y);
        bottom = Math.max(bottom, bounds.y + bounds.height);
      }
      return Number.isFinite(left) ? this.modelToScreen((left + right) / 2, (top + bottom) / 2) : null;
    });
    const [rightEye, leftEye] = centers;
    if (!rightEye || !leftEye) return null;
    const dx = leftEye.x - rightEye.x, dy = leftEye.y - rightEye.y;
    const length = Math.hypot(dx, dy);
    if (length < 3) return null;
    return {
      x: (rightEye.x + leftEye.x) / 2,
      y: (rightEye.y + leftEye.y) / 2,
      rightX: dx / length,
      rightY: dy / length
    };
  }

  screenBoundsFor(interaction) {
    const bounds = this.boundsFor(interaction);
    if (!bounds) return null;
    const corners = [
      this.modelToScreen(bounds.x, bounds.y),
      this.modelToScreen(bounds.x + bounds.width, bounds.y),
      this.modelToScreen(bounds.x, bounds.y + bounds.height),
      this.modelToScreen(bounds.x + bounds.width, bounds.y + bounds.height)
    ];
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys)
    };
  }

  safePointFor(interaction, context, active = this.activeInteractions(context)) {
    const bounds = this.boundsFor(interaction);
    if (!bounds) return null;
    const rect = this.canvas.getBoundingClientRect();
    const drawable = this.drawableIndex(interaction);
    const cols = 17;
    const rows = 17;
    for (let row = 1; row < rows; row++) {
      for (let col = 1; col < cols; col++) {
        const mx = bounds.x + (bounds.width * col) / cols;
        const my = bounds.y + (bounds.height * row) / rows;
        if (!interaction.dynamic && !(interaction.shape
          ? this.pointInShape(interaction.shape, mx, my) : this.pointInDrawable(drawable, mx, my))) continue;
        const screen = this.modelToScreen(mx, my);
        const clientX = rect.left + screen.x;
        const clientY = rect.top + screen.y;
        if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) continue;
        const hit = this.hitAtModelPoint({x:mx,y:my}, active);
        if (hit?.hitArea === interaction.hitArea) {
          return { clientX, clientY, modelX: mx, modelY: my };
        }
      }
    }
    return null;
  }

  allBounds(context) {
    return this.activeInteractions(context).map((interaction) => ({
      interaction,
      hitArea: interaction.hitArea,
      bounds: this.screenBoundsFor(interaction)
    })).filter((item) => item.bounds);
  }

  inactiveBounds() {
    return (this.config.diagnostics || []).map((item) => {
      const bounds = this.drawableBounds(item.drawableIndex);
      if (!bounds) return null;
      return {
        interaction: null,
        hitArea: item.hitArea,
        reason: item.reason || "pendingManualMapping",
        bounds: (() => {
          const corners = [
            this.modelToScreen(bounds.x, bounds.y),
            this.modelToScreen(bounds.x + bounds.width, bounds.y),
            this.modelToScreen(bounds.x, bounds.y + bounds.height),
            this.modelToScreen(bounds.x + bounds.width, bounds.y + bounds.height)
          ];
          const xs = corners.map((p) => p.x);
          const ys = corners.map((p) => p.y);
          return {
            x: Math.min(...xs), y: Math.min(...ys),
            width: Math.max(...xs) - Math.min(...xs),
            height: Math.max(...ys) - Math.min(...ys)
          };
        })()
      };
    }).filter(Boolean);
  }
}
