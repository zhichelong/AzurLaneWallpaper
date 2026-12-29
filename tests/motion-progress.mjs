import assert from 'node:assert/strict';
import { MotionRunner } from '../src/Frontend/js/motion-runner.js';
import { motionFraction, motionProgressReporter, seekMotionTime } from '../src/Frontend/js/motion-progress.js';

assert.equal(motionFraction(6, 4, true), .5);
assert.equal(motionFraction(6, 4, false), 1);
assert.equal(motionFraction(6, 0, true), null);
assert.equal(seekMotionTime(-1, 4), 0);
assert.equal(seekMotionTime(NaN, 4), null);
assert(seekMotionTime(1, 4) < 4);

const motion = { getFadeInTime: () => .2, _motionData: { curves: [{fadeInTime:.4}] } };
const queue = {
  _motion: motion,
  start: 5, state: 7,
  isAvailable: () => true,
  isFinished: () => false,
  isStarted: () => true,
  getStartTime() { return this.start; },
  getStateTime() { return this.state; },
  setStartTime(value) { this.start=value; },
  setEndTime(value) { this.end=value; },
  setIsStarted(value) { this.started=value; },
  setFadeInStartTime(value) { this.fadeStart=value; },
  setLastCheckEventSeconds(value) { this.eventCheck=value; }
};
const model = {elapsedTime:7000, internalModel:{motionManager:{queueManager:{_motions:[queue]}}}};
const runner = new MotionRunner(model);
runner.active = {token:3,group:'idle2',motion,duration:4,loop:true};
assert.deepEqual(runner.timeline(), {token:3,group:'idle2',progress:.5});
assert.equal(runner.seek({token:2,progress:.25}), false, 'a stale drag cannot seek the next motion');
assert.equal(queue.start, 5);
assert.equal(runner.seek({token:3,progress:.25}), true);
assert.equal(queue.start, 6);
assert.equal(queue.end, -1);
assert.equal(queue.eventCheck, 7, 'a seek must not replay all skipped motion events');
assert.equal(queue.fadeStart, 6.6);
assert.equal(model.elapsedTime, 7000);
assert.equal(runner.active.startedModelTime, 6000);
runner.active.loop = false;
assert.equal(runner.seek({token:3,progress:1}), true);
assert(queue.end > 7, 'the 100% sample remains before the end of a one-shot');
assert(runner.timeline().progress > .999);

const messages = [];
const reporter = motionProgressReporter('wallpaper', message=>messages.push(message), ()=>runner.timeline());
reporter.update();
assert.equal(messages.length, 0);
reporter.observe(true);
assert.equal(messages.length, 1);
reporter.update(42);
assert.equal(messages.at(-1).reply, 42);
reporter.observe(false);
reporter.update();
assert.equal(messages.length, 2);
console.log('Motion timeline, stale token, paused end frame and progress reporting passed.');
