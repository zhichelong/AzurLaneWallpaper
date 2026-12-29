export function motionFraction(time, duration, loop) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return null;
  if (time <= 0) return 0;
  return loop ? time % duration / duration : Math.min(1, time / duration);
}

export function seekMotionTime(fraction, duration) {
  if (!Number.isFinite(fraction) || !Number.isFinite(duration) || duration <= 0) return null;
  // Sample immediately before the end so scrubbing to 100% never completes
  // a one-shot or wraps a loop while the model is paused.
  return Math.max(0, Math.min(duration * fraction, duration - Math.min(.0001, duration * .001)));
}

export function motionProgressReporter(itemId, post, snapshot) {
  let observing = false;
  let previous = '';
  let lastSent = -Infinity;
  function update(reply) {
    if (!itemId || (!observing && reply === undefined)) return;
    const now = performance.now();
    if (reply === undefined && now - lastSent < 80) return;
    const motion = snapshot();
    const key = JSON.stringify(motion);
    if (key === previous && reply === undefined) return;
    previous = key;
    lastSent = now;
    post({type:'motion.progress',itemId,motion,reply});
  }
  return {
    observe(value) { observing = Boolean(value); previous = ''; lastSent = -Infinity; update(); },
    update
  };
}
