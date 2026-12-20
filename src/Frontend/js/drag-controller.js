// Viewer reference: Kt.stepDrag/stepRelations; game coordinates have height 1080.
const clamp = (value, spec) => {
  if ((value < 0 && spec.dragDirect === 1) || (value > 0 && spec.dragDirect === 2)) value = 0;
  if (spec.rangeAbs) value = Math.abs(value);
  return Math.max(spec.range?.[0] ?? 0, Math.min(spec.range?.[1] ?? 0, value));
};

export class DragController {
  constructor({ model, core }) {
    this.model = model;
    this.core = core;
    this.active = null;
    this.rules = new Map();
    this.triggers=[];
    this.progressRules=[];
    this.lastTime = model.elapsedTime;
    this.tickDebt = 0;
    this.firstTick = true;
    this.realNow = 0;
    this.applyFrame = () => this.apply();
    model.internalModel.on("beforeModelUpdate", this.applyFrame);
  }

  point(x, y) {
    const factor = 1080 / Math.max(1, window.innerHeight);
    return { x: x * factor, y: (window.innerHeight - y) * factor };
  }

  modelUnits(x,y) {
    const internal=this.model.internalModel,point=this.model.toModelPosition({x,y},{x:0,y:0});
    const ppu=internal.pixelsPerUnit||1;
    return {x:(point.x-internal.originalWidth/2)/ppu,y:-(point.y-internal.originalHeight/2)/ppu};
  }

  press(interaction, x, y) {
    if (interaction.effect.type !== "parameterDrag") return false;
    const specs=interaction.effect.rules||[interaction.effect.rule];
    const actives=[];
    for(const spec of specs){const active=this.pressRule(spec,x,y);if(active)actives.push(active);}
    this.active=actives[0]||null;this.actives=actives;return true;
  }
  ensureRule(spec){
    let rule = this.rules.get(spec.id);
    if (!rule) {
      const behavior = this.engine?.behavior;
      const shared = behavior?.rules.find(r => r.spec.id === spec.id);
      const linked = behavior?.linkedDrags?.has(spec);
      const start = shared?.value ?? spec.start ?? (linked ? this.core.getParameterValueById(spec.param) : 0);
      rule = { spec, x: start, y: start, writeParameter:Boolean(spec.param && spec.param!=='empty'), direct:spec.param && spec.param!=='empty' || spec.trigger?.type===1
        ? shared||{value:start,target:start,from:start,elapsed:0}:null,sharedBehavior:Boolean(shared),
        values: (spec.relations || []).map(r => ({ value: r.start ?? start, velocity: 0 })) };
      this.rules.set(spec.id, rule);
    }
    return rule;
  }
  restoreRule(spec,saved){
    const rule=this.ensureRule(spec);
    rule.x=saved.x;rule.y=saved.y;
    if(rule.direct&&saved.direct)for(const key of ['value','target','from','elapsed'])if(Number.isFinite(saved.direct[key]))rule.direct[key]=saved.direct[key];
    if(Array.isArray(saved.values)&&saved.values.length===rule.values.length)rule.values=saved.values.map(value=>({...value}));
    return rule;
  }
  pressRule(spec,x,y){
    if (spec.ignoreAction && this.runner?.active && !this.runner.active.loop) return null;
    const rule=this.ensureRule(spec);
    if(rule.sharedBehavior)rule.x=rule.y=rule.direct.target;
    const active = { rule, down: this.point(x, y), x: rule.x, y: rule.y, nextX: rule.x, nextY: rule.y,hold:0,fired:false,
      holdIndex:0,downTime:this.realNow,queued:false };
    if(spec.trigger?.type===3)this.engine?.ruleCursors?.set(spec.id,0);
    rule.revertRemaining = null;
    rule.reverting = false;
    return active;
  }

  move(x, y) {
    if (!this.active) return;
    for(const a of this.actives||[this.active]){const p = this.point(x, y), s = a.rule.spec;
    if (s.offsetX) {const value=a.x+(p.x-a.down.x)/s.offsetX;a.nextX=a.rule.direct?value:clamp(value,s);}
    if (s.offsetY) {const value=a.y+(p.y-a.down.y)/s.offsetY;a.nextY=a.rule.direct?value:clamp(value,s);}
    if(s.offsetCircle)a.mouseWorld=this.modelUnits(x,y);
    }
  }

  release({cancelled=false}={}) {
    for(const active of this.actives|| (this.active?[this.active]:[])){
    const rule = active.rule;
    const trigger=rule?.spec.trigger;
    if(!cancelled && trigger?.type===3 && trigger.last && active.holdIndex>0 && trigger.actionList?.length){
      this.triggers.push({spec:rule.spec,stepIndex:trigger.actionList.length-1,active,release:true});
    }
    if(rule?.direct){rule.x=clamp(rule.x,rule.spec);rule.y=clamp(rule.y,rule.spec);}
    if(rule?.direct&&rule.spec.snap?.length&&[undefined,1,2,3].includes(rule.spec.snapMode)){
      const state=rule.direct,mode=rule.spec.snapMode;
      const target=clamp(rule.spec.offsetCircle||rule.spec.trigger?.type===8?state.target:rule.spec.offsetY?rule.y:rule.x,rule.spec);
      const candidates=rule.spec.snap.filter(value=>mode===2?value<=target:mode===3?value>=target:true);
      if(candidates.length){const snap=candidates.reduce((best,value)=>Math.abs(value-target)<Math.abs(best-target)?value:best);
        rule.x=rule.y=snap;state.from=state.target;state.target=snap;state.elapsed=0;}
    }
    if (rule?.spec.revert > 0) rule.revertRemaining = rule.spec.revert;
    }
    this.active = null;this.actives=[];
  }
  reset() {
    this.release({cancelled:true}); this.rules.clear();this.triggers=[];this.progressRules.forEach(r=>Object.assign(r,{value:0,from:0,target:0,elapsed:0,sample:null,ticks:0,fired:false})); this.tickDebt=0; this.firstTick=true;
    this.lastTime=this.model.elapsedTime;
    this.realNow=0;
  }

  idleChanged(index) {
    for (const rule of this.rules.values()) {
      const revert = rule.spec.revertIdle;
      if (revert === true || Array.isArray(revert) && revert.includes(index)) {
        rule.x = rule.y = rule.spec.start ?? 0;
        rule.revertRemaining = null;
        if(rule.direct){rule.direct.from=rule.direct.target;rule.direct.target=rule.spec.start??0;rule.direct.elapsed=0;}
        if (this.active?.rule === rule) this.active = null;
      }
    }
    this.actives=(this.actives||[]).filter(a=>!(a.rule.spec.revertIdle===true||Array.isArray(a.rule.spec.revertIdle)&&a.rule.spec.revertIdle.includes(index)));
    this.active=this.actives[0]||null;
    for(const state of this.progressRules)if(state.spec.revertIdle===true||state.spec.revertIdle?.includes?.(index))Object.assign(state,{value:0,from:0,target:0,elapsed:0,sample:null,ticks:0,fired:false});
  }

  dispose() {
    this.reset();
    this.model.internalModel.off('beforeModelUpdate', this.applyFrame);
  }

  apply() {
    const now = this.model.elapsedTime, elapsed = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.realNow += elapsed;
    this.tickDebt += elapsed;
    let ticks = this.firstTick ? 1 : 0;
    this.firstTick = false;
    for (let i=0; this.tickDebt>=1/30 && i<6; i++) { this.tickDebt-=1/30; ticks++; }
    const dt = 1/30;
    for (const rule of this.rules.values()) {
      const active=(this.actives||[this.active]).find(a=>a?.rule===rule);
      for (let tick=0; tick<ticks; tick++) {
        const trigger=rule.spec.trigger;
        const playing=Boolean(this.runner?.active&&!this.runner.active.loop);
        if(active && !active.fired && !active.queued){
          if(trigger?.type===3){
            const step=trigger.actionList?.[active.holdIndex];
            const delay=trigger.time??step?.time??0;
            if(!playing && this.realNow>= (rule.holdCooldown||0) && this.realNow-active.downTime>=delay){
              active.queued=true;this.triggers.push({spec:rule.spec,stepIndex:active.holdIndex,active});
            }
          } else if(trigger?.type===4 && Array.isArray(trigger.num)){
            const [x=0,y=0]=trigger.num;
            if(Math.abs(clamp(rule.x,rule.spec)-x)<=Math.abs(x)*.25 && Math.abs(clamp(rule.y,rule.spec)-y)<=Math.abs(y)*.25){
              active.hold+=dt;
              if(active.hold>(trigger.time||0)&&!playing){active.fired=true;this.triggers.push(rule.spec);}
            }
          }
        }
        if(active){rule.x=active.nextX;rule.y=active.nextY;}
        if(rule.direct) {
          const direct=rule.direct;
          if(active&&!active.fired&&trigger?.type===1&&Math.abs(direct.value-trigger.num)<Math.abs(trigger.num)*.25){active.hold+=dt;if(active.hold>(trigger.time||0)&&(!this.runner?.active||this.runner.active.loop)){active.fired=true;this.triggers.push(rule.spec);}}
          if(active){
            let target;
            if(trigger?.type===8&&trigger.delta)target=clamp(direct.target+dt/trigger.delta,rule.spec);
            else if(rule.spec.offsetCircle){
              if(active.mouseWorld){const circle=rule.spec.offsetCircle,[x,y]=circle.pos;
                const degrees=((Math.atan2(active.mouseWorld.x-x,active.mouseWorld.y-y)*180/Math.PI+360-(circle.start??0))%360+360)%360;
                target=(rule.spec.range?.[1]??0)*degrees/360;
              }
            }else target=clamp(rule.spec.offsetY?rule.y:rule.x,rule.spec);
            if(target!==undefined){direct.from=direct.target;direct.target=target;direct.elapsed=0;}
          }
          const smooth=rule.reverting?rule.spec.revertSmooth??rule.spec.smooth??0:rule.spec.smooth??0;
          if(!smooth||Math.abs(direct.value-direct.target)<.05)direct.value=direct.target;
          else {
            let target=direct.target;
            if(rule.spec.offsetCircle){const span=(rule.spec.range?.[1]??0)-(rule.spec.range?.[0]??0);
              if(Math.abs(target-direct.value)>=span/2)target+=direct.value<target?-span:span;
            }
            direct.elapsed=Math.min(direct.elapsed+.01,smooth);direct.value=direct.from+(target-direct.from)*direct.elapsed/smooth;
          }
        }
        (rule.spec.relations||[]).forEach((relation, index) => {
          const target = clamp(relation.type === 101 ? rule.x : rule.y, { ...rule.spec, ...relation });
          const state = rule.values[index], smooth = rule.reverting
            ? relation.revertSmooth ?? rule.spec.revertSmooth ?? rule.spec.smooth ?? 0
            : relation.smooth ?? rule.spec.smooth ?? 0;
          if (smooth <= 0 || Math.abs(target - state.value) <= 0.01) {
            state.value = target; state.velocity = 0;
          } else {
            const omega = 2 / smooth, t = omega * dt;
            const decay = 1 / (1 + t + 0.48 * t * t + 0.235 * t * t * t);
            const delta = state.value - target, step = (state.velocity + omega * delta) * dt;
            state.velocity = (state.velocity - omega * step) * decay;
            state.value = target + (delta + step) * decay;
          }
        });
        // The authored timer expires after this tick's parameter update;
        // smoothing toward the start value begins on the next rule tick.
        if (rule.revertRemaining != null) {
          rule.revertRemaining -= dt;
          if (!(rule.revertRemaining > 0)) {
            rule.revertRemaining=null;
            rule.x=rule.y=rule.spec.start??0;
            if(rule.direct){rule.direct.from=rule.direct.target;rule.direct.target=rule.spec.start??0;rule.direct.elapsed=0;}
            rule.reverting=true;
          }
        }
      }
      // Retained scene controls remain an overlay during transition clips.
      // Temporary drags still yield to explicitly authored motion channels.
      const ownsCircle=rule.spec.offsetCircle&&(active||rule.direct?.value!==rule.direct?.target);
      const behavior = this.engine?.behavior;
      if(rule.direct && rule.writeParameter && !rule.sharedBehavior && !behavior?.motionControlsParameter?.(rule.spec)
        && (behavior?.linkedDrags?.has(rule.spec) || rule.spec.trigger?.type===8 || ownsCircle
        || !rule.spec.offsetCircle&&(rule.spec.revert??0)<0 || !this.runner?.ownedParameters?.has(rule.spec.param))) {
        const mode=rule.spec.mode??1,value=rule.direct.value;
        if(mode===2)this.core.addParameterValueById(rule.spec.param,value);
        else if(mode===3)this.core.multiplyParameterValueById(rule.spec.param,value);
        else this.core.setParameterValueById(rule.spec.param,value);
      }
      (rule.spec.relations||[]).forEach((relation,index) => {
        const state=rule.values[index];
        const mode = relation.mode ?? rule.spec.mode ?? 1;
        if (mode === 2) this.core.addParameterValueById(relation.name, state.value);
        else if (mode === 3) this.core.multiplyParameterValueById(relation.name, state.value);
        else this.core.setParameterValueById(relation.name, state.value);
      });
    }
    this.updateProgress(ticks);
  }
  readParameter(id){for(const rule of this.rules.values())if(rule.spec.param===id&&rule.direct)return rule.direct.value;return this.core.getParameterValueById(id);}
  listenerChanged(id,target){
    const rule=this.rules.get(id);if(!rule?.sharedBehavior)return;
    rule.x=rule.y=target;
    this.actives=(this.actives||[]).filter(a=>a.rule!==rule);this.active=this.actives[0]||null;
  }
  configureProgress(specs){this.progressRules=specs.filter(s=>s.trigger?.type===13).map(spec=>({spec,value:0,from:0,target:0,elapsed:0,sample:null,ticks:0,fired:false}));}
  updateProgress(ticks){
    if(this.runner?.active&&!this.runner.active.loop)return;
    for(const state of this.progressRules){
      const s=state.spec,t=s.trigger;
      for(let n=0;n<ticks;n++){
        if(!state.fired&&Math.abs(state.value-t.num)<=Math.abs(t.num)*.1){state.fired=true;this.triggers.push(s);break;}
        if(++state.ticks>=10){state.ticks=0;const value=this.readParameter(t.parameter);
          if(state.sample!==null){state.from=state.target;state.target=clamp(state.target+Math.abs(value-state.sample)*(t.rate||0),s);state.elapsed=0;}
          state.sample=value;
        }
        if(Math.abs(state.value-state.target)<.05)state.value=state.target;
        else{state.elapsed+=.01;state.value=state.from+(state.target-state.from)*Math.min(1,state.elapsed/(s.smooth||.01));}
      }
      this.core.setParameterValueById(s.param,state.value);
    }
  }
  consumeTriggers(){return this.triggers.splice(0);}
  triggerFinished(event,result){
    const active=event.active;
    if(!active)return;
    active.queued=false;
    if(result?.result!=='SUCCESS')return;
    const rule=active.rule,list=rule.spec.trigger?.actionList;
    active.downTime=this.realNow;
    const step=list?.[event.stepIndex||0]||rule.spec.trigger;
    // Viewer notifyActionPlayed clamps every rule's cooldown to .2 seconds.
    rule.holdCooldown=this.realNow+(event.release?0:(step?.action?Math.min(rule.spec.limitTime??4,.2):rule.spec.limitTime??4));
    if(event.release || !list?.length || event.stepIndex>=list.length-1){
      active.holdIndex=0;active.fired=true;
      // Completion stops this rule, preserving independent rules sharing a part.
      this.actives=(this.actives||[]).filter(a=>a!==active);this.active=this.actives[0]||null;
      if(rule.spec.revert>0)rule.revertRemaining=rule.spec.revert;
    }else active.holdIndex=event.stepIndex+1;
  }
}
