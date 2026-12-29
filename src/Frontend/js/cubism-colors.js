import {installCubismClipping} from './cubism-clipping.js';

// Cubism 4.2+ authored multiply/screen colors are exposed by Core 5, but the
// bundled older pixi-live2d renderer does not pass them to its fragment shaders.
// Formula: docs.live2d.com/en/cubism-sdk-manual/multiply-color-screen-color-web/
export function installCubismColors(live2d) {
  const Shader = live2d.CubismShader_WebGL;
  if (!Shader || Shader.prototype.alwColors) return;
  const proto = Shader.prototype;
  proto.alwColors = true;
  installCubismClipping(live2d);
  const compile = proto.loadShaderProgram;
  proto.loadShaderProgram = function(vertex, fragment) {
    const maskSample = /texture2D\(s_texture1,\s*v_clipPos\.xy\s*\/\s*v_clipPos\.w\)/;
    if (maskSample.test(fragment)) {
      fragment = fragment.replace('precision mediump float;', `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
      `)
      .replace(maskSample, 'alwMaskSample(v_clipPos.xy / v_clipPos.w)')
      .replace('void main()', `
        uniform vec4 alwMaskRect;
        uniform float alwMaskHalfTexel;
        vec4 alwMaskSample(vec2 uv) {
          if (any(lessThan(uv, alwMaskRect.xy)) || any(greaterThan(uv, alwMaskRect.zw))) {
            return vec4(1.0);
          }
          return texture2D(s_texture1, clamp(uv,
            alwMaskRect.xy + alwMaskHalfTexel, alwMaskRect.zw - alwMaskHalfTexel));
        }
        void main()`);
    }
    const sample = /texture2D\(\s*s_texture0\s*,\s*v_texCoord\s*\)\s*\*\s*u_baseColor/;
    if (sample.test(fragment)) {
      fragment = fragment.replace('void main()', `
        uniform vec3 alwMultiply;
        uniform vec3 alwScreen;
        vec4 alwTint(vec4 texel) {
          texel.rgb *= alwMultiply;
          texel.rgb = texel.rgb + alwScreen * texel.a - texel.rgb * alwScreen;
          return texel;
        }
        void main()`)
        .replace(sample, 'alwTint(texture2D(s_texture0, v_texCoord)) * u_baseColor');
    }
    return compile.call(this, vertex, fragment);
  };
  const generate = proto.generateShaders;
  proto.generateShaders = function() {
    generate.call(this);
    for (const set of this._shaderSets) {
      set.alwMultiply = this.gl.getUniformLocation(set.shaderProgram, 'alwMultiply');
      set.alwScreen = this.gl.getUniformLocation(set.shaderProgram, 'alwScreen');
      set.alwMaskRect = this.gl.getUniformLocation(set.shaderProgram, 'alwMaskRect');
      set.alwMaskHalfTexel = this.gl.getUniformLocation(set.shaderProgram, 'alwMaskHalfTexel');
    }
  };
  const indices = new WeakMap();
  const setup = proto.setupShaderProgram;
  proto.setupShaderProgram = function(...args) {
    setup.apply(this, args);
    const renderer = args[0];
    // PIXI RenderTexture reverses the projection's vertical direction. Cubism
    // resets frontFace(CCW) in drawMesh; match the offscreen projection before
    // drawing, including mask passes. Keep authored single-sided culling.
    if(renderer.getModel().getModel().alwOffscreenCapture)this.gl.frontFace(this.gl.CW);
    if (renderer.getClippingContextBufferForMask() != null) return;
    const model = renderer.getModel();
    const core = model.getModel();
    const drawables = core.drawables;
    let map = indices.get(core);
    if (!map) {
      map = new Map();
      for (let i = 0; i < drawables.count; i++) map.set(drawables.vertexPositions[i], i);
      indices.set(core, map);
    }
    const index = map.get(args[3]);
    const clip = renderer.getClippingContextBufferForDraw();
    const set = this._shaderSets[1 + (clip ? args[12] ? 2 : 1 : 0)];
    if (clip) {
      const rect = clip._layoutBounds;
      this.gl.uniform4f(set.alwMaskRect, rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
      this.gl.uniform1f(set.alwMaskHalfTexel, .5 / clip.getClippingManager().getClippingMaskBufferSize());
    }
    const offset = index * 4;
    const multiply = drawables.multiplyColors, screen = drawables.screenColors;
    const valid = index !== undefined && multiply && screen;
    if(core.alwHeatmap && index!==undefined){
      const values=drawables.vertexPositions[index];let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      for(let i=0;i<values.length;i+=2){minX=Math.min(minX,values[i]);maxX=Math.max(maxX,values[i]);minY=Math.min(minY,values[i+1]);maxY=Math.max(maxY,values[i+1]);}
      const value=Math.max(0,Math.min(1,Math.log10(1+(maxX-minX)*(maxY-minY))/8));
      this.gl.uniform3f(set.alwMultiply,0,0,0);this.gl.uniform3f(set.alwScreen,value,1-Math.abs(value*2-1),1-value);return;
    }
    this.gl.uniform3f(set.alwMultiply, valid ? multiply[offset] : 1, valid ? multiply[offset+1] : 1, valid ? multiply[offset+2] : 1);
    this.gl.uniform3f(set.alwScreen, valid ? screen[offset] : 0, valid ? screen[offset+1] : 0, valid ? screen[offset+2] : 0);
  };
}
