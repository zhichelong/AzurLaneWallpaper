import { ruleConditionMatches } from './authored-rule-support.js';

const PRIORITY = (typeof PIXI !== "undefined" && PIXI.live2d && PIXI.live2d.MotionPriority) || {
  NONE: 0, IDLE: 1, NORMAL: 2, FORCE: 3
};

function normalizePriority(value) {
  if (value === PRIORITY.FORCE || value === "force") return PRIORITY.FORCE;
  if (value === PRIORITY.IDLE || value === "idle") return PRIORITY.IDLE;
  if (value === PRIORITY.NORMAL || value === "normal" || value == null) return PRIORITY.NORMAL;
  return PRIORITY.NORMAL;
}

export class InteractionEngine {
  constructor({ model, core, config, runner, appearance, logger, onChange }) {
    this.model = model;
    this.core = core;
    this.config = config;
    this.runner = runner;
    this.appearance = appearance;
    this.logger = logger;
    this.onChange = onChange || (() => {});
    this.sessionController = null;
    this.pending = null;
    this.sequence = 0;
    this.state = {
      sceneId: config.defaultState.scene,
      idlePoseId: config.defaultState.idlePose,
      interactionMode: config.defaultState.interactionMode || config.interactionMode || "default",
      session: config.session || { state: "Inactive" },
      currentMotion: null,
      lastHit: null,
      lastResult: null,
      updatedAt: new Date().toISOString()
    };
  }

  pose(id = this.state.idlePoseId) {
    return this.config.idlePoses?.[id] || null;
  }

  scene(id = this.state.sceneId) {
    return this.config.scenes?.[id] || null;
  }

  context() {
    return {
      sceneId: this.state.sceneId,
      idlePoseId: this.state.idlePoseId,
      mode: this.state.interactionMode,
      session: this.sessionController?.snapshot() || this.state.session
    };
  }

  attachSession(sessionController) {
    this.sessionController = sessionController;
    this.state.session = sessionController.snapshot();
  }

  setInteractionMode(mode) {
    this.state.interactionMode = mode || "default";
    this.logger.info(`INTERACTION MODE -> ${this.state.interactionMode}`);
    this.emit();
  }

  init() {
    try {
      // Do not reset here: AppearanceController loads the persisted user state
      // at construction time. init() only commits it to the first frame.
      this.appearance.apply();
      this.logger.info("APPEARANCE initial state", this.appearance.snapshot());
    } catch (error) { this.logger.warn("APPEARANCE init failed", String(error)); }
    return this.startIdle(this.state.idlePoseId, { fadeIn: 0.6, reason: "init" });
  }

  async startIdle(poseId, { fadeIn = 0.3, immediate = false, reason = "idle" } = {}) {
    const pose = this.pose(poseId);
    if (!pose) throw new Error(`Unknown idle pose '${poseId}'`);
    const revision = ++this.sequence;
    this.state.idlePoseId = poseId;
    if (this.behavior?.idleIndex !== Number(/^idle(\d+)$/.exec(poseId)?.[1] || 0)) this.drags?.idleChanged(Number(/^idle(\d+)$/.exec(poseId)?.[1] || 0));
    this.behavior?.idleChanged(Number(/^idle(\d+)$/.exec(poseId)?.[1] || 0));
    this.state.currentMotion = pose.motionGroup;
    this.pending = null;
    this.state.transition = null;
    this.state.transient = null;
    const started = await this.runner.play(pose.motionGroup, {
      loop: pose.loop !== false,
      priority: PRIORITY.IDLE,
      fadeIn,
      immediate,
      fadeOut: 0.2,
      speed: pose.speed || 1
    });
    if (!started || revision !== this.sequence) return null;
    this.logger.info(`IDLE ${poseId} (${pose.motionGroup})`, { reason });
    this.emit();
  }

  async switchIdlePose(target, { transition = null, reason = "switchIdlePose", preserveSwitches = true } = {}) {
    const pose = this.pose(target);
    if (!pose) throw new Error(`Unknown idle pose '${target}'`);
    const previous = this.state.idlePoseId;
    if (!transition) {
      const index = Number(/^idle(\d+)$/.exec(target)?.[1] || 0);
      const candidates = (this.config.skin?.drags || []).filter(s => s.trigger?.type !== 12 &&
        (Array.isArray(s.idle) ? s.idle.includes(index) : s.idle === index));
      const actions = s => Array.isArray(s.trigger?.action) ? s.trigger.action : [s.trigger?.action];
      // Direct selection of default idle cannot infer which authored return hotspot was used.
      const entry = index === 0
        ? candidates.find(s => actions(s).includes("touch_idle") || actions(s).includes("touch_idle0"))
        : candidates.find(s => actions(s).includes(`touch_idle${index}`))
          || candidates.find(s => actions(s).some(a => /^touch_idle\d*$/.test(a || ""))) || candidates[0];
      if (entry) return this.executeResourceRule(entry, { targetIdle: index, bypassGate: true, preserveSwitches });
      if(index===0&&target===this.config.defaultState.idlePose) this.behavior?.activate({enable:[],ignore:[]});
    }
    // The target state is committed immediately. A transition must never
    // return to the previous pose when it finishes.
    this.state.idlePoseId = target;
    this.state.transition = null;
    this.state.transient = null;
    this.pending = null;
    this.sequence += 1;
    if (transition) {
      await this.playOneShot(transition, {
        kind: "transition",
        targetPoseId: target,
        reason,
        preserveSwitches,
        fadeIn: 0.2,
        fadeOut: 0.2
      });
    } else {
      await this.startIdle(target, { fadeIn: 0.25, reason });
    }
    this.logger.ok(`STATE_CHANGED idle ${previous} -> ${target}`, {
      transition: transition || null,
      returnTo: "none"
    });
    this.emit();
    return { result: "STATE_CHANGED", previous, target };
  }

  async playTransient(motion, {
    returnTo = "currentState",
    priority = "normal",
    targetIdle = null,
    reason = "transientMotion",
    bypassGate = false,
    preserveSwitches = false
  } = {}) {
    if (!bypassGate && this.behavior && !this.behavior.allows(motion)) return { result: "REJECTED_STATE", motion };
    if (this.pending) {
      const wanted = normalizePriority(priority);
      const current = this.pending.priority ?? PRIORITY.NORMAL;
      if (!bypassGate && wanted !== PRIORITY.FORCE && wanted <= current) {
        this.logger.warn(`MOTION REJECTED ${motion}: busy with ${this.pending.group}`, {
          wantedPriority: wanted,
          currentPriority: current
        });
        return { result: "REJECTED_BUSY", pending: this.pending.group };
      }
      this.runner.stop();
      this.pending = null;
    }
    const revision = ++this.sequence;
    if (targetIdle !== null && targetIdle !== undefined) {
      const target = Number(targetIdle) === 0
        ? this.config.defaultState.idlePose
        : `idle${Number(targetIdle)}`;
      if (!this.pose(target)) {
        this.logger.warn(`TARGET IDLE UNKNOWN: ${targetIdle}`, { target });
        return { result: "UNKNOWN_TARGET_IDLE", targetIdle, target };
      }
      this.state.idlePoseId = target;
      if (this.behavior?.idleIndex !== Number(targetIdle)) this.drags?.idleChanged(Number(targetIdle));
      this.behavior?.idleChanged(Number(targetIdle));
      this.logger.info(`TARGET IDLE -> ${target}`, {
        source: "CONFIRMED_BY_VIEWER / GAME_EQUIVALENCE_NEEDS_VERIFICATION"
      });
    }
    const started = await this.playOneShot(motion, {
      kind: "transient",
      returnTo,
      targetPoseId: targetIdle == null ? null : this.state.idlePoseId,
      priority,
      reason,
      preserveSwitches,
      keepPose: targetIdle == null && returnTo === "currentState",
      fadeIn: 0.25,
      fadeOut: 0.2
    });
    if (!started || revision !== this.sequence) return { result: "CANCELLED", motion };
    this.logger.ok(`TRANSIENT ${motion}`, {
      currentPose: this.state.idlePoseId,
      targetIdle,
      returnTo
    });
    this.emit();
    return { result: "SUCCESS", motion, returnTo, targetIdle };
  }

  async playOneShot(group, {
    kind,
    returnTo = "currentState",
    targetPoseId = null,
    priority = "normal",
    reason = "oneShot",
    preserveSwitches = false,
    keepPose = false,
    fadeIn = 0.25,
    fadeOut = 0.2
  }) {
    const revision = this.sequence;
    const active = await this.runner.play(group, {
      loop: false,
      priority: normalizePriority(priority),
      preserveSwitches,
      keepPose,
      fadeIn,
      fadeOut
    });
    if (!active || revision !== this.sequence) return null;
    this.pending = {
      token: active.token,
      group,
      kind,
      returnTo,
      targetPoseId,
      priority: normalizePriority(priority),
      startedAt: active.startedAt,
      durationMs: active.durationMs,
      reason
    };
    if (kind === "transient") {
      this.state.transient = { group, returnTo };
    } else {
      this.state.transition = { group, targetPoseId };
    }
    this.state.currentMotion = group;
    this.emit();
    return active;
  }

  async enterScene(sceneId, { idlePose = null, transition = null, fadeIn = 0.25, reason = "enterScene" } = {}) {
    const scene = this.scene(sceneId);
    if (!scene) throw new Error(`Unknown scene '${sceneId}'`);
    const targetPose = idlePose || scene.idlePoses?.[0] || this.state.idlePoseId;
    if (!this.pose(targetPose)) throw new Error(`Scene '${sceneId}' has unknown idle pose '${targetPose}'`);
    const previousScene = this.state.sceneId;
    const previousPose = this.state.idlePoseId;
    this.state.sceneId = sceneId;
    this.state.idlePoseId = targetPose;
    this.state.transition = null;
    this.state.transient = null;
    this.pending = null;
    this.sequence += 1;
    if (transition) {
      await this.playOneShot(transition, {
        kind: "transition",
        targetPoseId: targetPose,
        reason,
        fadeIn: 0.25,
        fadeOut: 0.2
      });
    } else {
      await this.startIdle(targetPose, { fadeIn, immediate:fadeIn === 0, reason });
    }
    this.logger.ok(`SCENE_CHANGED ${previousScene} -> ${sceneId}`, {
      idlePose: `${previousPose} -> ${targetPose}`,
      transition: transition || null
    });
    this.emit();
    return { result: "SCENE_CHANGED", previousScene, sceneId, targetPose };
  }

  toggleAppearance(key) {
    if (!this.config.settings?.allowAppearanceToggle) {
      this.logger.warn("APPEARANCE toggle rejected: no verified native evidence", { key });
      return { result: "UNVERIFIED_APPEARANCE", key, reason: "no verified native appearance interaction" };
    }
    const next = this.appearance.toggle(key);
    this.state.lastResult = { type: "appearanceToggle", key, state: next };
    this.emit();
    return { result: "APPEARANCE_CHANGED", key, state: next };
  }

  resetAppearance(key = null) {
    this.appearance.reset(key);
    this.state.lastResult = { type: "appearanceReset", key };
    this.emit();
  }

  async resume(returnTo) {
    if (returnTo === "none") {
      this.runner.stop();
      this.state.currentMotion = null;
      this.state.transient = null;
      this.state.transition = null;
      this.logger.warn("TRANSIENT finished with returnTo=none; playback intentionally stopped");
      this.emit();
      return;
    }
    if (returnTo === "defaultState") {
      const scene = this.config.defaultState.scene;
      const pose = this.config.defaultState.idlePose;
      this.state.sceneId = scene;
      this.state.idlePoseId = pose;
      await this.startIdle(pose, { fadeIn: 0.3, reason: "returnTo=defaultState" });
      return;
    }
    // currentState is the default and must preserve the *current* idle pose.
    await this.startIdle(this.state.idlePoseId, { fadeIn: 0.3, reason: "returnTo=currentState" });
  }

  async update() {
    for(const event of this.drags?.consumeTriggers?.()||[]){
      const spec=event.spec||event;
      if([1,4].includes(spec.trigger?.type))this.drags.release();
      const result=await this.executeResourceRule(spec,{stepIndex:event.stepIndex});
      this.drags?.triggerFinished?.(event,result);
    }
    const active = this.runner.active;
    if (active) {
      for (const spec of this.config.skin?.drags || []) {
        const t = spec.trigger;
        if (t?.type !== 10 || !t.triggerName) continue;
        const name = t.triggerName === "idle" && t.triggerIndex > 0 ? `idle${t.triggerIndex}` : t.triggerName;
        if (active.group !== name || this.behavior?.idleIndex !== (t.triggerIndex ?? 0)) continue;
        const fired = this.animationRules ??= new Map();
        if (fired.get(spec.id) === active.token) continue;
        const elapsed = (this.model.elapsedTime - active.startedModelTime) / 1000;
        if (active.duration <= 0 || elapsed / active.duration < (t.triggerRate ?? 0)) continue;
        if (t.parameterRange) {
          const [id, [min, max]] = t.parameterRange;
          const value = this.core.getParameterValueById(id);
          if (value < min || value >= max) continue;
        }
        fired.set(spec.id, active.token);
        await this.executeResourceRule(spec);
        return;
      }
    }
    if (!this.pending) return;
    if (!this.runner.active || this.runner.active.token !== this.pending.token) {
      this.pending = null;
      this.state.transient = null;
      this.state.transition = null;
      this.emit();
      return;
    }
    if (!this.runner.pollFinished()) return;
    const done = this.pending;
    this.pending = null;
    this.state.transient = null;
    this.state.transition = null;
    this.logger.info(`MOTION END ${done.group}`, {
      kind: done.kind,
      returnTo: done.returnTo,
      targetPose: done.targetPoseId
    });
    const finishedRevision = this.sequence;
    if (done.kind === "transient") {
      await this.resume(done.returnTo);
    } else if (done.kind === "transition") {
      await this.startIdle(done.targetPoseId, { fadeIn: 0.3, reason: "transition finished" });
    }
    // Apply accepted toggles after the entrance has released its parameters.
    if (done.toggles && this.sequence === finishedRevision + 1
      && this.state.idlePoseId === done.targetPoseId && this.runner.active?.loop) {
      for (const spec of done.toggles) await this.executeResourceRule(spec);
    }
    this.emit();
  }

  readRuleParameter(id) {
    const relation=this.behavior?.relation104Values?.get(id);
    if(relation)return relation.value;
    const behavior=this.behavior?.rules.find(r=>r.spec.param===id);
    if(behavior)return behavior.value;
    return this.drags?.readParameter(id) ?? this.core.getParameterValueById(id);
  }

  matchesRuleCondition(spec) { return ruleConditionMatches(spec,id=>this.readRuleParameter(id)); }
  selectResourceRule(rules) {
    const eligible=rules.filter(rule=>this.matchesRuleCondition(rule));
    return eligible.find(rule=>{const actions=rule.trigger?.action;return !actions
      || (Array.isArray(actions)?actions:[actions]).some(action=>this.behavior?.allows(action)!==false);})||eligible[0];
  }
  hasMatchingCondition(interaction) {
    return interaction.effect?.type !== 'resourceRule'
      || (interaction.effect.rules||[interaction.effect.rule]).some(spec=>this.matchesRuleCondition(spec));
  }

  async executeResourceRule(spec, { targetIdle = undefined, bypassGate = false, stepIndex = undefined, preserveSwitches = false, switchValue } = {}) {
    const origin = !bypassGate && this.onFlowRoute ? this.context() : null;
    const trigger = spec.trigger || {};
    if(!bypassGate && !this.matchesRuleCondition(spec))return {result:'CONDITION_UNMET'};
    if (!bypassGate && spec.ignoreAction && this.pending && !trigger.focus) {
      const parameterToggle = trigger.type === 2 && trigger.circle && Number.isFinite(trigger.target)
        && !trigger.action && !trigger.actionList?.length && spec.idle === undefined
        && this.behavior?.rules.some(rule => rule.spec.id === spec.id);
      if (parameterToggle && this.pending.targetPoseId === this.state.idlePoseId) {
        (this.pending.toggles ??= []).push(spec);
        return { result: "QUEUED" };
      }
      return { result: "REJECTED_BUSY" };
    }
    const cursor = this.ruleCursors ??= new Map();
    const list = trigger.action === undefined ? trigger.actionList : null;
    const position = stepIndex ?? cursor.get(spec.id) ?? 0;
    const step = list?.[position] || trigger;
    const choices = step.action;
    const action = Array.isArray(choices) ? choices[Math.floor(Math.random() * choices.length)] : choices;
    let idle = targetIdle ?? spec.idle;
    if (Array.isArray(idle)) {
      const choices = idle.filter(i => i !== this.behavior?.idleIndex);
      idle = choices[Math.floor(Math.random() * choices.length)];
    }
    if (!bypassGate && !spec.repeatFlag && idle !== undefined && idle === this.behavior?.idleIndex) return { result: "NO_CHANGE" };
    let result;
    if (action === 'idle') {
      const target=idle===undefined?this.state.idlePoseId:idle===0?this.config.defaultState.idlePose:`idle${idle}`;
      if(!this.pose(target))return {result:'UNKNOWN_TARGET_IDLE',targetIdle:idle};
      await this.startIdle(target,{reason:'resource idle action'});
      result={result:'SUCCESS'};
    } else if (action) {
      result = await this.playTransient(action, { targetIdle: idle,
        priority: step.focus || trigger.focus ? "force" : "normal", bypassGate, preserveSwitches });
    } else if (idle !== undefined) {
      const target = idle === 0 ? this.config.defaultState.idlePose : `idle${idle}`;
      if (!this.pose(target)) return { result: "UNKNOWN_TARGET_IDLE", targetIdle: idle };
      await this.startIdle(target, { reason: "resource idle" });
      result = { result: "SUCCESS" };
    } else result = { result: "SUCCESS" };
    if (result.result === "SUCCESS") {
      if (action) {
        this.behavior?.notify(1, action);
        this.onResourceAction?.(action);
      }
      if (list?.length) cursor.set(spec.id, (position + 1) % list.length);
      if(trigger.type===6){this.behavior?.setCycle(spec,list?.length?(position+1)%list.length:0);}
      this.behavior?.setTarget(spec, trigger.target, { preserveSwitches, switchValue });
      this.behavior?.activate(spec);
      if (spec.part && ![4,6,10,13,16].includes(trigger.type)) this.behavior?.notify(2, spec.part);
      if (origin && spec.part) this.onFlowRoute(origin, {
        trigger: spec.part.replace(/^Touch/, ''), ruleId: spec.id, targetIdle: idle,
        gesture: [3,8].includes(trigger.type) ? 'hold' : [1,4].includes(trigger.type) ? 'drag' : 'click', action
      });
    }
    return result;
  }

  canShowClickGuide(interaction) {
    const effect = interaction.effect || {};
    if (effect.type === 'parameterDrag') {
      const holds=(effect.rules||[effect.rule]).filter(rule=>rule.trigger?.type===3);
      if(holds.some(rule=>this.canShowClickGuide({...interaction,effect:{type:'resourceRule',
        rule:{...rule,trigger:{...rule.trigger,type:2}}}})))return true;
      return effect.clickRules?.length
        ? this.canShowClickGuide({...interaction,effect:{type:'resourceRule',rule:effect.clickRules[0],rules:effect.clickRules}}) : false;
    }
    if (effect.type === 'transientMotion') {
      if (['Head','Body','Special'].includes(interaction.hitArea) && this.isSpeechBusy?.()) return false;
      return this.behavior?.allows(effect.motion) !== false;
    }
    if (effect.type === 'resourceRule') {
      return (effect.rules || [effect.rule]).some(spec => {
        const trigger = spec.trigger || {};
        if (![2,6,9,11].includes(trigger.type) || !this.matchesRuleCondition(spec)) return false;
        const idle = spec.idle;
        if (!spec.repeatFlag && idle !== undefined && !Array.isArray(idle) && idle === this.behavior?.idleIndex) return false;
        const list = trigger.action === undefined ? trigger.actionList : null;
        const step = list?.[this.ruleCursors?.get(spec.id) || 0] || trigger;
        const actions = Array.isArray(step.action) ? step.action : [step.action];
        return actions.some(action => !action || this.behavior?.allows(action) !== false);
      });
    }
    if (effect.type === 'switchIdlePose') return effect.target !== this.state.idlePoseId;
    return ['enterScene','appearanceToggle'].includes(effect.type);
  }

  canReceivePointer(interaction) {
    // A pose's disabled entry mesh can remain large and overlap its active
    // exit mesh. It must not win hit testing only because it was listed first.
    // Drag-only regions stay available independently of click-guide filtering.
    if (interaction.effect?.type === 'parameterDrag') return true;
    return this.canShowClickGuide(interaction);
  }

  async handleInteraction(interaction, hit = null, sceneId = this.state.sceneId) {
    if (!interaction) {
      this.logger.warn("HIT with no configured interaction", hit);
      return { result: "NO_ACTION" };
    }
    const effect = interaction.effect || {};
    const origin = this.onFlowRoute ? this.context() : null;
    // Native assistant touch events follow the site's speaking/waiting gate.
    // Authored skin rules and explicit animation previews have their own gates.
    if (['Head','Body','Special'].includes(interaction.hitArea) && effect.type === 'transientMotion' && this.isSpeechBusy?.()) {
      return { result: 'REJECTED_SPEAKING', motion: effect.motion };
    }
    const rule = this.config.skin?.drags?.find(s => s.part === `Touch${interaction.hitArea}` && s.trigger?.action === effect.motion);
    this.state.lastHit = {
      hitArea: interaction.hitArea,
      interactionId: interaction.id,
      effect: effect.type,
      targetIdle: effect.targetIdle ?? null,
      at: new Date().toISOString()
    };
    this.logger.info("HIT", {
      hitArea: interaction.hitArea,
      effect: effect.type,
      motion: effect.motion || effect.transition || effect.target || null,
      targetIdle: effect.targetIdle ?? null,
      currentPose: this.state.idlePoseId,
      scene: sceneId
    });

    let result;
    if (effect.type === "resourceRule") {
      const rules=effect.rules||[effect.rule];
      const rule=this.selectResourceRule(rules);
      result = rule ? await this.executeResourceRule(rule) : {result:'CONDITION_UNMET'};
    } else if (effect.type === "transientMotion") {
      result = await this.playTransient(effect.motion, {
        returnTo: effect.returnTo || "currentState",
        priority: effect.priority || "normal",
        targetIdle: effect.targetIdle ?? interaction.targetIdle ?? null
      });
    } else if (effect.type === "switchIdlePose") {
      result = await this.switchIdlePose(effect.target, { transition: effect.transition || null, preserveSwitches: false });
    } else if (effect.type === "appearanceToggle") {
      result = this.toggleAppearance(effect.key);
    } else if (effect.type === "enterScene") {
      result = await this.enterScene(effect.scene, {
        idlePose: effect.idlePose || null,
        transition: effect.transition || null
      });
    } else {
      result = { result: "UNKNOWN_EFFECT", effect: effect.type };
      this.logger.error("Unknown interaction effect", effect);
    }

    this.state.lastResult = { ...result, interactionId: interaction.id, at: new Date().toISOString() };
    if (effect.type !== "resourceRule" && ["SUCCESS", "STATE_CHANGED", "SCENE_CHANGED"].includes(result.result)) {
      this.behavior?.activate(rule);
      this.behavior?.notify(2, `Touch${interaction.hitArea}`);
      if (origin) this.onFlowRoute(origin, {trigger:interaction.hitArea, gesture:'click',action:result.motion??effect.transition});
    }
    this.logger.ok(`RESULT ${result.result}`, {
      hitArea: interaction.hitArea,
      effect: effect.type,
      currentPose: this.state.idlePoseId,
      returnTo: effect.returnTo || null
    });
    this.emit();
    return result;
  }

  status(now = performance.now()) {
    return {
      ...this.state,
      behavior: this.behavior?.snapshot() || [],
      session: this.sessionController?.snapshot() || this.state.session,
      appearance: this.appearance.snapshot(),
      pending: this.pending ? { ...this.pending, progress: this.runner.progress(now) } : null,
      activeMotion: this.runner.active ? {
        group: this.runner.active.group,
        loop: this.runner.active.loop,
        duration: this.runner.active.duration,
        progress: this.runner.progress(now)
      } : null,
      updatedAt: new Date().toISOString()
    };
  }

  emit() {
    this.state.updatedAt = new Date().toISOString();
    if(this.statusObserved?.()!==false)this.onChange(this.status());
  }
}
