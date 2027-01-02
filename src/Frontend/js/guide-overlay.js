const ACTIVE_STROKE = "rgba(96, 205, 255, 0.9)";
const ACTIVE_FILL = "rgba(96, 205, 255, 0.08)";
const ACTIVE_HOVER_STROKE = "rgba(255, 255, 255, 0.95)";
const ACTIVE_HOVER_FILL = "rgba(96, 205, 255, 0.16)";
const INACTIVE_STROKE = "rgba(210, 214, 220, 0.72)";
const PENDING_STROKE = "rgba(255, 190, 92, 0.88)";

export class GuideOverlay {
  constructor({ canvas, hitTester, engine, config, logger, resolver }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.hitTester = hitTester;
    this.engine = engine;
    this.config = config;
    this.resolver = resolver;
    this.logger = logger;
    this.visible = false;
    this.showInactive = false;
    this.optimize = true;
    this.lastDraw = 0;
    this.suppressed = false;
    this.hoverHit = null;
    this.resize();
    this._resizeHandler = () => this.resize();
    window.addEventListener("resize", this._resizeHandler);
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    document.body.classList.toggle("guide", this.visible);
    if (!this.visible) this.clear();
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  clear() {
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  setHover(hit) {
    this.hoverHit = hit?.hitArea || null;
  }

  draw(now = performance.now()) {
    if (!this.visible) return;
    const {pending, runner} = this.engine;
    if (runner.isTransitioning || pending?.kind === "transition" || pending?.targetPoseId != null ||
        (this.optimize && (pending || (runner.active && !runner.active.loop)))) {
      if (!this.suppressed) {
        this.clear();
        this.hoverHit = null;
        this.suppressed = true;
      }
      return;
    }
    if (this.suppressed) {
      this.suppressed = false;
      this.lastDraw = -Infinity;
    }
    if (now - this.lastDraw < 110) return;
    this.lastDraw = now;
    this.clear();
    const context = this.engine.context();
    const items = this.displayItems(context);
    const ctx = this.ctx;
    ctx.save();
    ctx.font = "12px 'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', sans-serif";
    ctx.textBaseline = "middle";
    for (const item of items) {
      const {hitArea}=item;
      const bounds=this.clipped(item.bounds);
      if(!bounds)continue;
      const hovered = hitArea === this.hoverHit;
      this.outline(bounds, hovered ? ACTIVE_HOVER_STROKE : ACTIVE_STROKE, hovered ? ACTIVE_HOVER_FILL : ACTIVE_FILL, false);
      this.label(bounds, hitArea, hovered ? "active-strong" : "active");
    }
    if (!this.optimize && this.showInactive && this.resolver) {
      // Diagnostic outlines only: many inactive/pending regions share the
      // same top edge, so per-region labels would overlap into an unreadable
      // debug strip. The dashed pattern and color carry the distinction.
      for (const item of this.resolver.inactiveBounds(context)) {
        if (this.onScreen(item.bounds)) this.outline(item.bounds, INACTIVE_STROKE, "transparent", true);
      }
      for (const item of this.resolver.pendingBounds()) {
        if (this.onScreen(item.bounds)) this.outline(item.bounds, PENDING_STROKE, "transparent", "dot");
      }
      this.legend();
    }
    ctx.restore();
  }

  displayItems(context = this.engine.context()) {
    if (this.optimize && this.clickEnabled?.() === false) return [];
    const items = this.hitTester.allBounds(context);
    if (!this.optimize) return items;
    // Display filtering only: authored dragging remains available with its
    // original hit areas, even when the user requests click-only guidance.
    return items.filter(item => this.engine.canShowClickGuide(item.interaction));
  }

  onScreen(bounds) {
    return bounds.width > 0 && bounds.height > 0
      && bounds.x < window.innerWidth && bounds.y < window.innerHeight
      && bounds.x + bounds.width > 0 && bounds.y + bounds.height > 0;
  }
  clipped(bounds){
    const x=Math.max(1,bounds.x),y=Math.max(1,bounds.y);
    const right=Math.min(window.innerWidth-1,bounds.x+bounds.width),bottom=Math.min(window.innerHeight-1,bounds.y+bounds.height);
    return right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:null;
  }

  legend() {
    const ctx = this.ctx;
    const items = [
      ["有效 / 可点击", "rgba(96, 205, 255, 0.95)"],
      ["不可用", "rgba(210, 214, 220, 0.8)"],
      ["待验证", "rgba(255, 190, 92, 0.95)"]
    ];
    ctx.save();
    ctx.font = "11px 'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', sans-serif";
    const width = items.reduce((sum, item) => sum + ctx.measureText(item[0]).width + 26, 0) + 20;
    const height = 30;
    const x = 14;
    const y = window.innerHeight - height - 14;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, width, height, 6);
    else ctx.rect(x, y, width, height);
    ctx.fillStyle = "rgba(28, 28, 28, 0.9)";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.stroke();
    let cursor = x + 12;
    ctx.textBaseline = "middle";
    for (const [label, color] of items) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(label === "不可用" ? [4, 3] : label === "待验证" ? [2, 3] : []);
      ctx.beginPath();
      ctx.moveTo(cursor, y + height / 2 - 4);
      ctx.lineTo(cursor + 12, y + height / 2 - 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#c7c7c7";
      ctx.fillText(label, cursor + 17, y + height / 2 + 0.5);
      cursor += ctx.measureText(label).width + 46;
    }
    ctx.restore();
  }

  outline(bounds, stroke, fill, dash) {
    const ctx = this.ctx;
    const radius = 5;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(bounds.x, bounds.y, bounds.width, bounds.height, radius);
    else ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
    if (fill !== "transparent") {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = stroke;
    if (dash === true) ctx.setLineDash([4, 4]);
    else if (dash === "dot") ctx.setLineDash([2, 4]);
    else ctx.setLineDash([]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  label(bounds, hitArea, kind) {
    const ctx = this.ctx;
    const text = kind === "inactive" ? `${hitArea} · 不可用`
      : kind === "pending" ? `${hitArea} · 待验证`
      : this.describe?.(hitArea)||hitArea;
    const paddingX = 7;
    const height = 22;
    const width = Math.min(260, ctx.measureText(text).width + paddingX * 2);
    const x = Math.min(window.innerWidth - width - 6, Math.max(6, bounds.x));
    const y = Math.max(6, bounds.y - height - 4);
    const palette = kind === "inactive"
      ? { bg: "rgba(32, 32, 32, 0.9)", border: "rgba(185, 190, 198, 0.32)", text: "#c6c6c6" }
      : kind === "pending"
        ? { bg: "rgba(40, 34, 22, 0.92)", border: "rgba(240, 196, 116, 0.4)", text: "#f0c474" }
        : kind === "active-strong"
          ? { bg: "rgba(13, 34, 44, 0.95)", border: "rgba(255, 255, 255, 0.55)", text: "#ffffff" }
          : { bg: "rgba(13, 30, 40, 0.92)", border: "rgba(96, 205, 255, 0.4)", text: "#bfeaff" };
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, width, height, 5);
    else ctx.rect(x, y, width, height);
    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.border;
    ctx.stroke();
    ctx.fillStyle = palette.text;
    ctx.fillText(text, x + paddingX, y + height / 2 + 0.5);
  }

  dispose() {
    window.removeEventListener("resize", this._resizeHandler);
    this.clear();
  }
}
