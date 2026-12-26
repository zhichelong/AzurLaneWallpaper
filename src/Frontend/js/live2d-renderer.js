import {srImage,checkTextureLimit} from './super-resolution.js';
import {webglRendererName} from './utils.js';
import {installLive2DTextureSampling} from './live2d-texture-sampling.js';
﻿import { installCubismColors } from './cubism-colors.js';
import { installMeshOverrides } from './layer-inspector.js';

export class Live2DRenderer {
  constructor({ canvas, wallpaper, logger }) {
    this.canvas = canvas;
    this.wallpaper = wallpaper || {};
    this.logger = logger;
    this.app = null;
    this.model = null;
    this.onTick = null;
    this.paused = false;
    this.viewport = { width: 0, height: 0, dpr: 1 };
    this._resizePending = false;
    this._resizeHandler = () => this.scheduleResize();
    window.addEventListener("resize", this._resizeHandler);
    window.visualViewport?.addEventListener("resize", this._resizeHandler);
    this._resizeObserver = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => this.scheduleResize())
      : null;
    this._resizeObserver?.observe(document.documentElement);
  }

  async load(modelUrl) {
    if (!window.PIXI?.live2d?.Live2DModel) {
      throw new Error("PIXI.live2d.Live2DModel is unavailable; check vendor script order");
    }
    installCubismColors(PIXI.live2d);
    installMeshOverrides(PIXI.live2d);
    PIXI.live2d.CubismConfig.setOpacityFromMotion = true;
    this.app = new PIXI.Application({
      view: this.canvas,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      backgroundColor: 0x05080e,backgroundAlpha:0,
      powerPreference: "high-performance"
    });
    this.app.stage.sortableChildren = true;
    this.gpuRenderer = webglRendererName(this.app.renderer.gl);
    this.app.ticker.maxFPS = Number(this.wallpaper.fps) || 60;
    this.logger.info("PIXI application created", {
      renderer: this.app.renderer.type,
      resolution: this.app.renderer.resolution
    });

    const model = await PIXI.live2d.Live2DModel.from(modelUrl, {
      autoInteract: false,
      autoUpdate: false,
      motionPreload: "NONE"
    });
    this.model = model;
    installLive2DTextureSampling(model);
    const resource=window.__HOST__?.resource;
    this.textureFiles=(await fetch(modelUrl).then(r=>r.json())).FileReferences.Textures.map(f=>new URL(f,new URL(modelUrl,location.href)).href);
    if(resource?.superResolution)await this.applySuperResolution(resource.superResolution);
    this.setMagnificationInterpolation();
    if(window.__HOST__?.preview)this.app.ticker.stop();
    model.anchor.set(0.5, 0.5);
    model.interactive = false;
    model.eventMode = "none";
    model.zIndex = 10;
    this.app.stage.addChild(model);

    // Stop the library's default idle before the first ticker frame.
    try { model.internalModel.motionManager.stopAllMotions(); } catch (_) {}
    this.resize();
    this.app.ticker.add(() => {
      if (this.paused) return;
      const dt = (this.app.ticker.deltaMS || 16.6667)*(this.playbackSpeed||1);
      this.beforeTick?.(dt);
      model.update(dt);
      if (this.onTick) this.onTick(dt);
    });
    this.logger.ok("Live2D model loaded", {
      originalWidth: model.internalModel.originalWidth,
      originalHeight: model.internalModel.originalHeight,
      textures: model.textures?.length || 0
    });
    return model;
  }

  async applySuperResolution(descriptor){
    const resource=window.__HOST__.resource,next=[];
    try{for(const file of this.textureFiles){const image=await srImage(resource,file,descriptor);checkTextureLimit(this.app.renderer.gl,image);const texture=PIXI.Texture.from(image);next.push(texture);this.app.renderer.texture.bind(texture.baseTexture,0);if(this.app.renderer.gl.getError()!==this.app.renderer.gl.NO_ERROR)throw Error('无法加载超分纹理，显存可能不足');}}
    catch(e){for(const t of next)t.destroy(true);throw e;}
    const old=this.model.textures;this.model.textures=next;resource.superResolution=descriptor;this.setMagnificationInterpolation();for(const t of old)t.destroy(true);
    this.app.renderer.render(this.app.stage);return true;
  }
  setMagnificationInterpolation(){const enabled=this.wallpaper.magnificationInterpolation!==false;this.canvas.style.imageRendering=enabled?'auto':'pixelated';for(const t of this.model?.textures||[])t.baseTexture.setStyle(enabled?PIXI.SCALE_MODES.LINEAR:PIXI.SCALE_MODES.NEAREST);}

  scheduleResize() {
    if (this._resizePending) return;
    this._resizePending = true;
    requestAnimationFrame(() => {
      this._resizePending = false;
      this.resize();
    });
  }

  resize() {
    if (!this.app || !this.model) return;
    // Read the viewport, not the canvas rect: PIXI sets an inline canvas
    // width/height (800×600 by default), so using the rect here would lock
    // the renderer to that initial size instead of the WebView2 client area.
    const width = Math.max(1, Math.round(document.documentElement.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.round(document.documentElement.clientHeight || window.innerHeight));
    const target=Number(this.wallpaper.renderEdge)||0;
    const dpr=target?Math.max(.25,Math.min(8,target/Math.max(width,height))):Math.min(window.devicePixelRatio||1,2);
    try {
      if (Math.abs((this.app.renderer.resolution || 1) - dpr) > 0.001) {
        this.app.renderer.resolution = dpr;
      }
    } catch (_) {}
    this.app.renderer.resize(width, height);
    this.viewport = { width, height, dpr };
    this.layout(width, height);
  }

  layout(width = this.viewport.width || window.innerWidth, height = this.viewport.height || window.innerHeight) {
    if (!this.model) return;
    if(Number.isFinite(this.wallpaper.offsetPercentX))this.wallpaper.offsetX=width*this.wallpaper.offsetPercentX/100;
    if(Number.isFinite(this.wallpaper.offsetPercentY))this.wallpaper.offsetY=height*this.wallpaper.offsetPercentY/100;
    if (this.skin && this.wallpaper.fit === 'game') {
      const ratio = height / 1080;
      const [ox, oy] = this.skin.offset || [0, 0];
      const [mx, my] = this.skin.newMainOffset || [0, -10];
      const mainScale = 1.5 * (this.skin.newMainScale ?? 1);
      const scale = (this.skin.scale ?? 52) * mainScale / Math.max(1, this.model.internalModel.pixelsPerUnit) * ratio;
      this.model.scale.set(scale * (Number(this.wallpaper.scale) || 1));
      this.model.position.set(width / 2 + (mx + mainScale * ox) * ratio + (Number(this.wallpaper.offsetX) || 0),
        height / 2 - (my + mainScale * oy) * ratio + (Number(this.wallpaper.offsetY) || 0));
      this.model.updateTransform?.();
      return;
    }
    const iw = Math.max(1, this.model.internalModel.originalWidth || 1);
    const ih = Math.max(1, this.model.internalModel.originalHeight || 1);
    const fit = this.wallpaper.fit === "width"?width/iw:this.wallpaper.fit === "height"?height/ih:this.wallpaper.fit === "cover" ? Math.max(width / iw, height / ih) : Math.min(width / iw, height / ih);
    const scale = fit * (Number(this.wallpaper.scale) || 1);
    this.model.scale.set(scale);
    this.model.x = width / 2 + (Number(this.wallpaper.offsetX) || 0);
    this.model.y = height / 2 + (Number(this.wallpaper.offsetY) || 0);
    this.model.updateTransform?.();
  }

  focus(clientX, clientY) {
    if (!this.model) return;
    try { this.model.focus(clientX, clientY); } catch (_) {}
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  get pausedState() {
    return this.paused;
  }

  exportDimensions(resolution = 'native') {
    if (!this.model) return null;
    const iw = this.model.internalModel.originalWidth, ih = this.model.internalModel.originalHeight;
    const textureEdge = Math.max(1, ...(this.model.textures || []).flatMap(t => [
      t.baseTexture?.realWidth || t.orig?.width || t.width || 0,
      t.baseTexture?.realHeight || t.orig?.height || t.height || 0
    ]));
    const choices = [4096,3840,3072,2560,2048,1920,1024,768,512];
    if (resolution !== 'native' && resolution !== 'canvas' && !choices.includes(Number(resolution))) throw new Error('Unsupported export resolution');
    const edge = resolution === 'native' ? textureEdge : resolution === 'canvas' ? Math.max(iw,ih) : Number(resolution);
    const frame=this.exportFrame||{x:0,y:0,width:iw,height:ih};
    const factor = edge / Math.max(frame.width,frame.height);
    return { width: Math.max(1,Math.round(frame.width*factor)), height: Math.max(1,Math.round(frame.height*factor)), textureEdge, resolution };
  }

  captureDataUrl(type = "image/png", { resolution = 'native' } = {}) {
    if (!this.app || !this.model) return null;
    const renderer = this.app.renderer;
    const model = this.model;
    const position = model.position.clone();
    const scale = model.scale.clone();
    const raw=model.internalModel.coreModel._model,oldOffscreen=raw.alwOffscreenCapture;
    let tile = null;
    try {
      // Commit the current frame once. Subsequent tile renders do not advance time.
      renderer.render(this.app.stage);
      const { width, height } = this.exportDimensions(resolution);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cannot allocate original-size export canvas");
      // Keep GPU allocations bounded even when the model exceeds MAX_TEXTURE_SIZE.
      const gl = renderer.gl;
      const size = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
      tile = PIXI.RenderTexture.create({ width: size, height: size, resolution: 1 });
      const frame=this.exportFrame||{x:0,y:0,width:model.internalModel.originalWidth,height:model.internalModel.originalHeight},sx=width/frame.width,sy=height/frame.height;
      raw.alwOffscreenCapture=true;
      model.scale.set(sx,sy);
      for (let y = 0; y < height; y += size) {
        for (let x = 0; x < width; x += size) {
          model.position.set((model.internalModel.originalWidth/2-frame.x)*sx-x,(model.internalModel.originalHeight/2-frame.y)*sy-y);
          renderer.render(this.app.stage, { renderTexture: tile, clear: true });
          const image = renderer.extract.canvas(tile);
          const w = Math.min(size, width - x), h = Math.min(size, height - y);
          context.drawImage(image, 0, 0, w, h, x, y, w, h);
        }
      }
      const result = canvas.toDataURL(type);
      canvas.width = canvas.height = 1;
      return result;
    } catch (error) {
      this.logger.warn("capture failed", String(error));
      return null;
    } finally {
      model.position.copyFrom(position);
      model.scale.copyFrom(scale);
      raw.alwOffscreenCapture=oldOffscreen;
      tile?.destroy(true);
      renderer.render(this.app.stage);
    }
  }

  createPixelCapture(resolution='native',{opaqueBlack=false,tileEdge=4096}={}) {
    const renderer=this.app.renderer,model=this.model,gl=renderer.gl;
    const {width,height}=this.exportDimensions(resolution);
    const edge=Math.min(tileEdge,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const tw=Math.min(width,edge),th=Math.min(height,edge);
    const texture=PIXI.RenderTexture.create({width:tw,height:th,resolution:1});
    let scratch,closed=false;
    try{scratch=new Uint8Array(tw*th*4);}catch(error){texture.destroy(true);throw error;}
    return {width,height,read:target=>{
      if(closed||target.length!==width*height*4)throw Error('视频像素缓冲尺寸无效');
      const position=model.position.clone(),scale=model.scale.clone();
      const raw=model.internalModel.coreModel._model,oldOffscreen=raw.alwOffscreenCapture;
      try{
        raw.alwOffscreenCapture=true;
        const frame=this.exportFrame||{x:0,y:0,width:model.internalModel.originalWidth,height:model.internalModel.originalHeight},sx=width/frame.width,sy=height/frame.height;
        model.scale.set(sx,sy);
        for(let y=0;y<height;y+=th)for(let x=0;x<width;x+=tw){
          model.position.set((model.internalModel.originalWidth/2-frame.x)*sx-x,(model.internalModel.originalHeight/2-frame.y)*sy-y);renderer.render(this.app.stage,{renderTexture:texture,clear:true});
          renderer.renderTexture.bind(texture);gl.readPixels(0,0,tw,th,gl.RGBA,gl.UNSIGNED_BYTE,scratch);
          const w=Math.min(tw,width-x),h=Math.min(th,height-y);
          for(let row=0;row<h;row++){
            const from=row*tw*4,to=((y+row)*width+x)*4;target.set(scratch.subarray(from,from+w*4),to);
            for(let at=to,end=to+w*4;at<end;at+=4){
              const a=target[at+3];
              if(opaqueBlack)target[at+3]=255;
              else if(a>0&&a<255){target[at]=Math.round(Math.min(255*target[at]/a,255));target[at+1]=Math.round(Math.min(255*target[at+1]/a,255));target[at+2]=Math.round(Math.min(255*target[at+2]/a,255));}
            }
          }
        }
      }finally{raw.alwOffscreenCapture=oldOffscreen;model.position.copyFrom(position);model.scale.copyFrom(scale);renderer.renderTexture.bind(null);}
    },dispose:()=>{if(closed)return;closed=true;texture.destroy(true);scratch=null;}};
  }

  metrics() {
    if (!this.model) return null;
    const bounds = this.model.getBounds();
    const rect = this.canvas.getBoundingClientRect();
    return {
      originalWidth: this.model.internalModel.originalWidth,
      originalHeight: this.model.internalModel.originalHeight,
      exportDefault: this.exportDimensions(),
      scaleX: this.model.scale.x,
      scaleY: this.model.scale.y,
      x: this.model.x,
      y: this.model.y,
      width: this.model.width,
      height: this.model.height,
      bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      viewport: { ...this.viewport },
      canvas: { width: rect.width, height: rect.height },
      renderer: this.app?.renderer?.type,
      gpuRenderer: this.gpuRenderer,
      resolution: this.app?.renderer?.resolution || 1,
      textures: this.model.textures?.length || 0
    };
  }

  dispose() {
    window.removeEventListener("resize", this._resizeHandler);
    window.visualViewport?.removeEventListener("resize", this._resizeHandler);
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    try { this.app?.ticker?.stop(); } catch (_) {}
    try { this.model?.destroy({ children: true, texture: true, baseTexture: true }); } catch (_) {}
    try { this.app?.destroy(true); } catch (_) {}
    this.model = null;
    this.app = null;
  }
}
