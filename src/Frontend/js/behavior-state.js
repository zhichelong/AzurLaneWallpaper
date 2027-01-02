import { authoredPersistentSwitches, parameterTrack } from './persistent-switches.js';

// Resource-driven state, independent of hit areas and motion queue lifetime.
// Semantics checked against the local Viewer reference: listener types 1/2/3
// are action/part/idle; change mode 1 adds to the target, mode 2 assigns it.
function isConstantRule(spec) {
  return !spec.part && spec.param && spec.param !== 'empty' && !spec.trigger
    && !spec.listener && !spec.offsetX && !spec.offsetY && !spec.offsetCircle
    && !spec.reactX && !spec.reactY && !spec.gyro && !spec.relations?.length;
}

export class BehaviorState {
  constructor({ skin, persistentSwitches = [], core, model, runner }) {
    this.core = core;
    this.runner = runner;
    this.specs = skin?.drags || [];
    this.rules = this.specs.filter(s => isConstantRule(s) || s.listener || s.trigger?.type===5
      || s.relations?.some(r=>[103,104].includes(r.type))|| (s.trigger?.type === 2 && s.trigger.target !== undefined && s.param && s.param !== "empty")).map(spec => ({ spec }));
    this.switchGroups = new Map();
    this.linkedDrags = new Map();
    this.motionTracks = new WeakMap();
    this.poseTransitions = new Set();
    for (const { master, linked, threshold, manualOnly } of persistentSwitches) {
      const group = {
        rule: this.rules.find(rule => rule.spec === master),
        linked, manualOnly,
        threshold
      };
      this.switchGroups.set(master, group);
      for (const spec of linked) {
        const defaultValue = core.getParameterDefaultValue(core.getParameterIndex(spec.param));
        this.linkedDrags.set(spec, { group, defaultValue });
      }
    }
    this.authoredSwitches = new Map();
    for (const spec of authoredPersistentSwitches(this.specs)) {
      if (this.switchGroups.has(spec) || this.linkedDrags.has(spec) || core.getParameterIndex(spec.param) < 0) continue;
      this.authoredSwitches.set(spec, this.rules.find(rule => rule.spec === spec));
    }
    if (this.switchGroups.size) {
      for (const spec of this.specs) {
        if (spec.idle == null || spec.trigger?.type === 12) continue;
        const action = spec.trigger?.action;
        for (const motion of [action].flat()) if (typeof motion === 'string') this.poseTransitions.add(motion);
      }
    }
    this.reset();
    this.applyFrame = () => this.apply();
    model.internalModel.on("beforeModelUpdate", this.applyFrame);
    this.unbind = () => model.internalModel.off("beforeModelUpdate", this.applyFrame);
  }

  reset() {
    for (const r of this.rules) {
      r.value = r.target = r.from = r.spec.start ?? 0;
      r.elapsed = 0;
      r.cycle=0;
      r.relationClock=0;r.relationActive=false;r.relationDueAt=null;r.firstRelationTick=true;r.removed=false;
      for(const key of Object.keys(r))if(key.startsWith('cycle:'))delete r[key];
    }
    this.clearManualOverrides();
    this.gate = { enable: [], ignore: [] };
    this.idleIndex = 0;
    this.lastTime = undefined;
    this.tickDebt = 0;
    this.firstTick = true;
    this.relation104Values=new Map();
    for(const spec of this.specs)for(const relation of spec.relations||[])if(relation.type===104&&!this.relation104Values.has(relation.name)){
      this.relation104Values.set(relation.name,{value:relation.start??spec.start??0,mode:relation.mode??spec.mode??1});
    }
  }

  clearManualOverrides() {
    for (const { rule } of this.switchGroups.values()) rule.manualOverride = false;
    for (const rule of this.authoredSwitches.values()) rule.manualOverride = false;
  }

  clamp(value, spec) {
    if ((value < 0 && spec.dragDirect === 1) || (value > 0 && spec.dragDirect === 2)) value = 0;
    if (spec.rangeAbs) value = Math.abs(value);
    return Math.max(spec.range?.[0] ?? 0, Math.min(spec.range?.[1] ?? 0, value));
  }

  notify(type, key) {
    const idleChanges = [];
    for (const r of this.rules) {
      const listener = r.spec.listener;
      if (!listener) continue;
      if (listener.type !== type) continue;
      let changed = false;
      for (const change of listener.change || []) {
        if (!change.keys?.includes(key)) continue;
        r.from = r.target;
        r.target = this.clamp(change.mode === 1 ? r.target + change.value : change.value, r.spec);
        r.elapsed = 0;
        changed = true;
      }
      if (changed && listener.apply?.type === 1) {
        for (const [min, max, idle] of listener.apply.bands || []) {
          if (r.target >= min && r.target < max && idle !== this.idleIndex) idleChanges.push(idle);
        }
      }
      if(changed)this.drags?.listenerChanged(r.spec.id,r.target);
    }
    for (const idle of idleChanges) this.onIdleTarget?.(idle);
    return idleChanges;
  }

  idleChanged(index) {
    if (index === this.idleIndex) return;
    this.idleIndex = index;
    for(const rule of this.rules){
      const revert=rule.spec.revertIdle;
      if(revert===true||Array.isArray(revert)&&revert.includes(index)){
        rule.from=rule.target;rule.target=rule.spec.start??0;rule.elapsed=0;rule.cycle=0;
      }
    }
    this.notify(3, index);
  }

  setTarget(spec, target, { preserveSwitches = false, switchValue } = {}) {
    const r = this.rules.find(r => r.spec.id === spec.id);
    if (!r || target === undefined) return;
    const group = this.switchGroups.get(r.spec);
    if (preserveSwitches && (group || this.authoredSwitches.has(r.spec))) return;
    const initial = spec.start ?? 0;
    r.from = r.target;
    let next = switchValue ?? (spec.trigger?.circle && target === r.target ? initial : target);
    if (this.authoredSwitches.has(r.spec)) {
      r.from = r.value;
      r.manualOverride = true;
    }
    if (group) {
      r.from = r.value;
      r.manualOverride = true;
      if (group.linked.length) {
        const anyActive = group.linked.some(link =>
          (this.drags?.rules.get(link.id)?.direct?.target ?? this.linkedDrags.get(link).defaultValue) > group.threshold);
        if (switchValue === undefined) next = r.target === initial && anyActive ? target : initial;
        // Restoring the initial switch state also restores its linked defaults.
        if (next === initial) for (const link of group.linked) this.drags?.rules.delete(link.id);
      }
    }
    r.target = this.clamp(next, spec);
    r.elapsed = 0;
  }
  setCycle(spec,cycle){const r=this.rules.find(r=>r.spec.id===spec.id);if(r)r.cycle=cycle;}
  overridesMotion(spec) {
    return this.switchGroups.has(spec) || this.authoredSwitches.get(spec)?.manualOverride === true
      || [5,7].includes(spec.trigger?.type) || isConstantRule(spec);
  }

  trackFor(active, spec) {
    if (!this.motionTracks.has(active.motion)) this.motionTracks.set(active.motion, new Map());
    const tracks = this.motionTracks.get(active.motion);
    if (!tracks.has(spec.param)) tracks.set(spec.param, parameterTrack(active.motion, spec.param));
    return tracks.get(spec.param);
  }

  keepsSwitchBaseline(spec) {
    const active = this.runner.active;
    if (!active?.keepPose || !active.motion || spec.mode === 2 || !this.authoredSwitches.has(spec)) return false;
    const track = this.trackFor(active, spec);
    return Boolean(track && !track.changes);
  }

  motionControlsParameter(spec) {
    const master = this.switchGroups.get(spec);
    const group = master ?? this.linkedDrags.get(spec)?.group;
    // These latched controls are independent of both the entrance and its destination idle.
    if (group?.manualOnly) return false;
    const active = this.runner.active;
    // Pose selection uses the entrance for movement while keeping persistent switch state.
    if (active?.preserveSwitches && (group || this.authoredSwitches.get(spec)?.manualOverride)) return false;
    if (this.authoredSwitches.get(spec)?.manualOverride && active?.motion && !active.loop) {
      const track = this.trackFor(active, spec);
      // Real changes can play as authored while the caller retains its choice.
      // In additive mode a nonzero constant is part of the authored base pose.
      return Boolean(track && (track.changes || spec.mode === 2 && Math.abs(track.start) > 0.001));
    }
    if (!group || group.rule.manualOverride || !active?.motion || active.loop) return false;
    const track = this.trackFor(active, spec);
    if (!track) return false;
    // A constant transition curve describes the pose baseline. An authored
    // change can drive the switch until the first manual selection.
    return track.changes || !this.poseTransitions.has(active.group)
      && (!master || Math.abs(track.start - (spec.start ?? 0)) > 0.001);
  }

  writesParameter(rule) {
    return !rule.removed && !this.motionControlsParameter(rule.spec);
  }

  forEachLinkedDefault(write) {
    for (const [spec, { defaultValue }] of this.linkedDrags) {
      if (!this.motionControlsParameter(spec) && !this.drags?.rules.has(spec.id)) write(spec.param, defaultValue);
    }
  }

  adoptFinishedAction() {
    const active = this.runner.active;
    if (!active || active.loop) return;
    const authored = this.specs.some(s => {
      const actions = s.trigger?.action;
      return Array.isArray(actions) ? actions.includes(active.group) : actions === active.group;
    });
    if (!authored) return;
    if (!active.preserveSwitches && active.motion && this.poseTransitions.has(active.group) && this.runner.pollFinished()) {
      for (const { rule, manualOnly } of this.switchGroups.values()) {
        if (manualOnly || rule.manualOverride) continue;
        const track = this.trackFor(active, rule.spec);
        if (track?.changes && Number.isFinite(track.end)) {
          rule.value = rule.target = rule.from = this.clamp(track.end, rule.spec);
          rule.elapsed = 0;
        }
      }
    }
    for (const r of this.rules) {
      // Motion samples describe the pose, not a new click on a latched switch.
      if (active.preserveSwitches && this.authoredSwitches.has(r.spec)) continue;
      if (this.overridesMotion(r.spec) || this.keepsSwitchBaseline(r.spec) ||
          !this.runner.ownedParameters.has(r.spec.param) || !Number.isFinite(r.shown)) continue;
      r.value = r.target = r.from = r.shown;
      r.elapsed = 0;
    }
  }

  activate(spec) {
    if (!spec) return;
    const index = this.idleIndex;
    const enable = spec.enable ?? spec.idleEnable?.find(([idle]) => idle === index)?.[1];
    const ignore = spec.ignore ?? spec.idleIgnore?.find(([idle]) => idle === index)?.[1];
    if (enable) this.gate.enable = enable;
    if (ignore) this.gate.ignore = ignore;
  }

  allows(action) {
    if (action === "idle") return true;
    if (["change_in", "change_out"].includes(action) && this.idleIndex !== 0) return false;
    // Parameter-conditioned action restrictions are rules without hit areas.
    for (const spec of this.specs) {
      const t = spec.trigger;
      if (t?.type !== 12 || !Array.isArray(t.num)) continue;
      const state = this.rules.find(r => r.spec.param === t.parameter);
      const value = state ? state.value : this.core.getParameterValueById(t.parameter);
      if (value > t.num[0] && value <= t.num[1]) {
        if (spec.ignore?.includes(action)) return false;
        if (spec.enable?.includes(action)) return true;
      }
    }
    return (!this.gate.enable.length || this.gate.enable.includes(action)) && !this.gate.ignore.includes(action);
  }

  get ignoreReact() {
    return this.rules.some(r => r.spec.ignoreReact && r.value !== r.target)
      || this.specs.some(s => s.reactCondition?.idleOn?.length && !s.reactCondition.idleOn.includes(this.idleIndex)
        || s.reactCondition?.idleOff?.includes(this.idleIndex));
  }

  apply() {
    // Use model time, so pausing also pauses interpolation and resume cannot jump.
    const now = this.runner.model.elapsedTime;
    const dt = this.lastTime === undefined ? 0 : Math.max(0, Math.min(0.1, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.tickDebt += dt;
    let ticks = this.firstTick ? 1 : 0;
    this.firstTick = false;
    for (let i=0; this.tickDebt >= 1/30 && i<6; i++) {
      this.tickDebt -= 1/30;
      ticks++;
    }
    const owned = this.runner.ownedParameters;
    for (const r of this.rules) {
      // Viewer runs rules at 30 Hz; authored linear smoothing advances .01
      // per rule tick, independently of display refresh rate.
      for (let i=0; i<ticks; i++) {
        const active=this.runner.active,playing=Boolean(active&&!active.loop),trigger=r.spec.trigger;
        if(trigger?.type===5){
          const removed=playing&&Boolean(trigger.removeComList?.includes(active.group));
          if(!playing)for(const fit of trigger.constFit||[])if(fit.idle===this.idleIndex){r.from=r.target;r.target=fit.target;r.elapsed=0;}
          r.removed=removed;
        }
        r.relationClock+=1/30;
        if(playing){if(typeof trigger?.action==='string'&&active.group===trigger.action)r.relationActive=true;}
        else{r.relationActive=false;r.relationDueAt=null;}
        for(const relation of r.spec.relations||[])if(relation.type===104){
          let enabled=r.firstRelationTick&&this.idleIndex===relation.idle;
          if(!enabled&&r.relationActive&&this.idleIndex===relation.idle){
            r.relationDueAt??=r.relationClock+(relation.time??0);enabled=r.relationClock>=r.relationDueAt;
          }
          if(enabled&&relation.target!==undefined)this.relation104Values.get(relation.name).value=relation.target;
        }
        r.firstRelationTick=false;
        if(r.removed||this.drags?.rules.get(r.spec.id)?.direct===r)continue;
        if (r.value === r.target) continue;
        if (Math.abs(r.value-r.target)<.05) r.value=r.target;
        else {
          r.elapsed += .01;
          const smooth = r.spec.smooth ?? 0;
          r.value = smooth > 0 ? r.from + (r.target-r.from)*Math.min(1,r.elapsed/smooth) : r.target;
        }
      }
      const id = r.spec.param;
      r.shown = id ? this.core.getParameterValueById(id) : undefined;
      const active = this.runner.active;
      if (active?.loop && active.motion && this.authoredSwitches.has(r.spec) && !r.manualOverride &&
          r.spec.mode !== 2 && this.trackFor(active, r.spec) && Number.isFinite(r.shown)) {
        // The idle clip defines the outfit for this pose until the user changes the switch.
        r.value = r.target = r.from = this.clamp(r.shown, r.spec);
        continue;
      }
      if (id && id !== 'empty' && this.writesParameter(r) && this.core.getParameterIndex(id)>=0
        && (this.overridesMotion(r.spec)||!owned?.has(id)||this.keepsSwitchBaseline(r.spec))){
        if (r.spec.mode === 2) this.core.addParameterValueById(id, r.value);
        else if (r.spec.mode === 3) this.core.multiplyParameterValueById(id, r.value);
        else this.core.setParameterValueById(id, r.value);
      }
      for(const relation of r.spec.relations||[]){
        if(relation.type!==103)continue;
        const key='cycle:'+relation.name,state=r[key]??={value:relation.start??r.spec.start??0,velocity:0};
        const target=this.clamp(relation.values?.[r.cycle]??0,{...r.spec,...relation});
        for(let tick=0;tick<ticks;tick++){
          const smooth=relation.smooth??r.spec.smooth??0;
          if(smooth<=0||Math.abs(target-state.value)<=.01){state.value=target;state.velocity=0;}
          else{const omega=2/smooth,t=omega/30,decay=1/(1+t+.48*t*t+.235*t*t*t),delta=state.value-target,step=(state.velocity+omega*delta)/30;state.velocity=(state.velocity-omega*step)*decay;state.value=target+(delta+step)*decay;}
        }
        const mode=relation.mode??r.spec.mode??1;
        if(mode===2)this.core.addParameterValueById(relation.name,state.value);else if(mode===3)this.core.multiplyParameterValueById(relation.name,state.value);else this.core.setParameterValueById(relation.name,state.value);
      }
    }
    for(const [id,{value,mode}] of this.relation104Values){
      if(this.core.getParameterIndex(id)<0)continue;
      if(mode===2)this.core.addParameterValueById(id,value);else if(mode===3)this.core.multiplyParameterValueById(id,value);else this.core.setParameterValueById(id,value);
    }
    this.forEachLinkedDefault((id, value) => this.core.setParameterValueById(id, value));
    // Same presentation switches as the Viewer; motion clips can author hx=1
    // even when the user has selected the original costume version.
    for (const [id, value] of [['l2d_hx', this.runner.censored ? 1 : 0], ['Paramring', 0]]) {
      const index = this.core.getParameterIndex(id);
      if (index >= 0 && index < this.core.getParameterCount()) this.core.setParameterValueByIndex(index, value);
    }
  }

  snapshot() {
    return this.rules.map(r => ({ id: r.spec.id, parameter: r.spec.param, value: r.value, target: r.target }));
  }
}
