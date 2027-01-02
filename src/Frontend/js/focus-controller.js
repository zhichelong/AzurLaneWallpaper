const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function damp(value, target, velocity, seconds, dt) {
  if (seconds <= 0) return { value: target, velocity: 0 };
  const omega = 2 / seconds, t = omega * dt;
  const decay = 1 / (1 + t + .48*t*t + .235*t*t*t);
  const delta = value - target, step = (velocity + omega*delta)*dt;
  return { value: target + (delta+step)*decay, velocity: (velocity-omega*step)*decay };
}

// Match Viewer: follow is relative to the moving head, normalized by viewport
// height, uses authored drag-rate multipliers, and returns to neutral on leave.
export class FocusController {
  constructor({ model, skin, eyeFrame, headBounds, enabled }) {
    this.model = model;
    this.skin = skin || {};
    this.headBounds = headBounds;
    this.eyeFrame = eyeFrame;
    this.enabled = enabled;
    this.pointer = null;
    this.x = this.y = this.vx = this.vy = 0;
    const internal = model.internalModel;
    this.originalFocus = internal.updateFocus;
    if (skin?.paraRange && Object.keys(skin.paraRange).length) {
      internal.updateFocus = () => {
        const {x,y} = internal.focusController;
        for (const [id,value] of [['ParamEyeBallX',x],['ParamEyeBallY',y],['ParamAngleX',x*30],['ParamAngleY',y*30],['ParamAngleZ',x*y*-30],['ParamBodyAngleX',x*10]]) {
          const range = skin.paraRange[id];
          internal.coreModel.addParameterValueById(id, range ? clamp(value,range[0],range[1]) : value);
        }
      };
    }
  }

  setPointer(x,y) { this.pointer = {x,y}; }
  clearPointer() { this.pointer = null; }
  reset() {
    this.x = this.y = this.vx = this.vy = 0;
    this.model.internalModel.focusController.focus(0,0,true);
  }

  update(milliseconds) {
    let tx=0, ty=0;
    const rate = this.skin.dragRate;
    if (this.pointer && this.enabled() && !this.skin.ignoreDrag) {
      const frame = this.eyeFrame?.();
      const bounds = frame ? null : this.headBounds();
      if (frame || bounds) {
        const denominator = Math.max(1, innerHeight/2);
        const dx = this.pointer.x - (frame?.x ?? bounds.x + bounds.width / 2);
        const dy = this.pointer.y - (frame?.y ?? bounds.y + bounds.height / 2);
        const rightX = frame?.rightX ?? 1;
        const rightY = frame?.rightY ?? 0;
        tx = clamp((dx * rightX + dy * rightY)/denominator*(rate?.[0]??1),-1,1);
        ty = clamp((dx * rightY - dy * rightX)/denominator*(rate?.[1]??1)*.6,-1,1);
      }
    }
    const dt = Math.min(100, milliseconds)/1000;
    const seconds = rate ? rate[2]*.3 : .3;
    const x = damp(this.x,tx,this.vx,seconds,dt), y = damp(this.y,ty,this.vy,seconds,dt);
    this.x=x.value; this.vx=x.velocity; this.y=y.value; this.vy=y.velocity;
    this.model.internalModel.focusController.focus(this.x,this.y,true);
  }

  dispose() {
    this.model.internalModel.updateFocus = this.originalFocus;
    this.clearPointer();
  }
}
