import {installMotionRepeat} from './motion-repeat.js';
import {motionFraction, seekMotionTime} from './motion-progress.js';
const PRIORITY = (typeof PIXI !== "undefined" && PIXI.live2d && PIXI.live2d.MotionPriority) || {
  NONE: 0, IDLE: 1, NORMAL: 2, FORCE: 3
};

function fadeDuration(motion) {
  return (motion._motionData?.curves || []).reduce(
    (longest, curve) => Math.max(longest, curve.fadeInTime || 0), Math.max(0, motion.getFadeInTime()));
}

export class MotionRunner {
  constructor(model, logger) {
    this.model = model;
    this.logger = logger;
    this.manager = model.internalModel.motionManager;
    this.active = null;
    this.ownedParameters = new Set();
    this.onPlayed = null;
    this.token = 0;
    this.requestId = 0;
    this.censored = false;
    this.disableAutoIdle();
    // The game's clips author blink/breath; SDK defaults add extra movement.
    model.internalModel.breath = undefined;
    model.internalModel.eyeBlink = undefined;
  }

  disableAutoIdle() {
    // pixi-live2d-display otherwise starts a random idle motion whenever its
    // queue becomes empty. That is exactly the "unconditional default idle"
    // behavior V0.2 must avoid.
    try { this.manager.groups.idle = null; } catch (_) {}
    try { this.manager.state.shouldRequestIdleMotion = () => false; } catch (_) {}
  }

  async load(group, index = 0) {
    if (!group) throw new Error("Motion group is empty");
    const motion = await this.manager.loadMotion(group, index);
    if (!motion) throw new Error(`Motion group '${group}' [${index}] failed to load`);
    // Cubism evaluates consecutive Model, Parameter and PartOpacity runs.
    // Some exported clips interleave Model curves with Parameter curves;
    // keep each curve's segment offsets while restoring the SDK's run order.
    const data = motion._motionData;
    const curves = data?.curves;
    // This SDK parser appends references to the parsed curves a second time.
    // The evaluator consumes only curveCount entries; normalize that span.
    if (curves && Number.isInteger(data.curveCount) && curves.length > data.curveCount) {
      curves.length = data.curveCount;
    }
    if (curves?.some((curve, i) => i > 0 && curve.type < curves[i - 1].type)) {
      curves.sort((a, b) => a.type - b.type);
    }
    return installMotionRepeat(motion,this.model.internalModel.coreModel);
  }

  async play(group, options) {
    const request = ++this.requestId;
    this.startingRequest = request;
    try {
      this.onStarting?.();
      return await this.#startMotion(request, group, options);
    } finally {
      if (this.startingRequest === request) this.startingRequest = null;
    }
  }

  async #startMotion(request, group, {
    loop = false,
    priority = PRIORITY.NORMAL,
    fadeIn = 0.25,
    fadeOut = 0.2,
    speed = 1,
    preserveSwitches = false,
    keepPose = false,
    immediate = false
  } = {}) {
    const clip = this.censored && this.manager.definitions?.[`${group}_hx`]?.length ? `${group}_hx` : group;
    const motion = await this.load(clip, 0);
    if (request !== this.requestId) return null;
    if (loop) this.beforeIdle?.();
    fadeIn = immediate ? 0 : this.animator?.layers?.[0]?.anyState?.find(t => t.to === clip)?.duration ?? .2;
    fadeOut = 0;
    motion.setIsLoop(Boolean(loop));
    motion.setFadeInTime(fadeIn);
    motion.setFadeOutTime(fadeOut);
    if (typeof motion.setSpeed === "function") motion.setSpeed(speed);

    // One controlled queue: stop the previous motion so motionFinish/idle
    // fallbacks cannot fire behind our state machine's back.
    this.manager.stopAllMotions();
    const started = await this.manager.startMotion(clip, 0, priority);
    if (request !== this.requestId) return null;
    if (!started) throw new Error(`Motion '${group}' was rejected by the Cubism motion queue`);
    // Idle curves are the base pose; persistent interaction state overlays them.
    // Only a non-idle action temporarily owns its explicitly animated channels.
    this.ownedParameters = new Set(loop ? [] : (motion._motionData?.curves || []).filter(c => c.type === 1).map(c => c.id));
    const token = ++this.token;
    const loopDuration = Number(motion.getLoopDuration?.() || 0);
    const duration = loopDuration > 0 ? loopDuration : Number(motion.getDuration?.() || 0);
    this.active = {
      token,
      group,
      clip,
      index: 0,
      loop: Boolean(loop),
      preserveSwitches,
      keepPose,
      priority,
      startedAt: performance.now(),
      startedModelTime: this.model.elapsedTime,
      duration,
      durationMs: duration * 1000,
      fadeDuration: fadeDuration(motion),
      motion
    };
    this.onPlayed?.(group);
    this.logger?.info(`MOTION START ${group}${loop ? " (loop)" : ""}`, {
      duration, fadeIn, fadeOut, priority
    });
    return this.active;
  }

  stop() {
    this.requestId += 1;
    try { this.manager.stopAllMotions(); } catch (_) {}
    this.active = null;
    this.ownedParameters.clear();
    this.token += 1;
  }

  pollFinished() {
    if (!this.active || this.active.loop) return false;
    // Let Cubism evaluate the final frame and finish its queue entry before
    // starting idle. A duration estimate can truncate the last authored frame.
    if (typeof this.manager.queueManager?.isFinished === 'function') return this.manager.queueManager.isFinished();
    return this.active.durationMs > 0 && this.model.elapsedTime - this.active.startedModelTime >= this.active.durationMs;
  }

  progress() {
    if (!this.active) return 0;
    if (this.active.loop || this.active.durationMs <= 0) return null;
    return Math.max(0, Math.min(1, (this.model.elapsedTime - this.active.startedModelTime) / this.active.durationMs));
  }

  get current() {
    return this.active;
  }

  get isTransitioning() {
    if (this.startingRequest === this.requestId) return true;
    const active = this.active;
    if (!active || active.firstFadeFinished) return false;
    const entry = this.motionQueueEntry();
    if (!entry || entry.isFinished()) return false;
    if (!entry.isStarted()) return true;
    // Some looping clips restart the SDK fade clock. Only the initial fade changes poses.
    active.firstFadeStart ??= entry.getFadeInStartTime();
    active.firstFadeFinished = entry.getStateTime() >= active.firstFadeStart + active.fadeDuration;
    return !active.firstFadeFinished;
  }

  async startEffect() {
    if (!this.manager.definitions?.effect?.length) return;
    const motion = await this.load('effect');
    motion.setIsLoop(true);
    motion.setFadeInTime(0);
    motion.setFadeOutTime(0);
    this.effect = new this.manager.queueManager.constructor();
    this.effect.setEventCallback(() => {});
    this.effect.startMotion(motion, false, this.model.elapsedTime / 1000);
    this.effectMotion = motion;
    this.applyEffect = () => this.effect?.doUpdateMotion(this.model.internalModel.coreModel, this.model.elapsedTime / 1000);
    this.model.internalModel.on('afterMotionUpdate', this.applyEffect);
  }

  dispose() {
    this.stop();
    if (this.applyEffect) this.model.internalModel.off('afterMotionUpdate', this.applyEffect);
    this.effect?.release();
    this.effect = null;
  }

  timeline() {
    const active = this.active;
    if (!active || active.duration <= 0) return null;
    const entry = this.motionQueueEntry();
    if (!entry?.isStarted() || entry.isFinished()) return null;
    const time = Math.max(0, entry.getStateTime() - entry.getStartTime());
    const progress = motionFraction(time, active.duration, active.loop);
    return progress === null ? null : {group:active.group,token:active.token,progress};
  }

  motionQueueEntry() {
    const entries = this.manager.queueManager?._motions;
    return entries?.find(entry => entry?._motion === this.active?.motion && entry.isAvailable());
  }

  seek({token, progress}) {
    const active = this.active;
    if (!active || active.token !== token) return false;
    const entry = this.motionQueueEntry();
    const time = seekMotionTime(progress, active.duration);
    if (!entry || entry.isFinished() || time === null) return false;
    const now = this.model.elapsedTime / 1000;
    const start = now - time;
    active.fadeDuration ??= fadeDuration(active.motion);
    entry.setIsStarted(true);
    entry.setStartTime(start);
    entry.setEndTime(active.loop ? -1 : start + active.duration);
    entry.setFadeInStartTime(now - active.fadeDuration);
    entry.setLastCheckEventSeconds(now);
    active.startedModelTime = start * 1000;
    active.firstFadeFinished = true;
    return true;
  }
}
