// A switch profile is applicable only when every referenced rule and parameter exists.
export function compilePersistentSwitches(bundled, resource, skin, parameterIds, warnings) {
  if (resource !== undefined && !Array.isArray(resource)) {
    warnings.push('persistentSwitches must be an array');
    resource = [];
  }
  const parameters = new Set(parameterIds);
  const specs = new Map((skin?.drags || []).map(spec => [spec.id, spec]));
  const claimed = new Set();
  const groups = [];
  function resolve(ref) {
    const spec = specs.get(ref?.id);
    return spec?.param && spec.param === ref.parameter && parameters.has(spec.param) ? spec : null;
  }
  function add(profile, isLocal) {
    const master = resolve(profile?.switchRule);
    const refs = profile?.linkedDrags ?? [];
    const linked = Array.isArray(refs) ? refs.map(resolve) : null;
    const threshold = profile?.linkedActiveAbove ?? 0.05;
    if (master?.trigger?.type !== 2 || !master.trigger.circle || !Number.isFinite(master.trigger.target)
        || !linked || linked.some(spec => !spec) || !Number.isFinite(threshold)) {
      if (isLocal) warnings.push('Ignoring an invalid persistentSwitches entry');
      return;
    }
    const names = [master, ...linked].map(spec => spec.param);
    if (new Set(names).size !== names.length || names.some(name => claimed.has(name))) {
      if (isLocal) warnings.push('Ignoring an overlapping persistentSwitches entry');
      return;
    }
    names.forEach(name => claimed.add(name));
    groups.push({ master, linked, threshold, manualOnly: profile.manualOnly === true });
  }
  // A resource can supply its own binding. Shipped profiles are fallbacks.
  for (const profile of resource || []) add(profile, true);
  if (Array.isArray(bundled)) for (const profile of bundled) add(profile, false);
  return groups;
}

// A standalone, latched binary click changes a control until the next click.
// Authored reset, listener, drag and linked rules have their own lifetimes.
export function authoredPersistentSwitches(specs) {
  const writers = new Map();
  for (const spec of specs) {
    for (const id of new Set([spec.param, ...(spec.relations || []).map(relation => relation.name)])) {
      if (id) writers.set(id, (writers.get(id) || 0) + 1);
    }
  }
  return specs.filter(spec => {
    const trigger = spec.trigger;
    const start = spec.start ?? 0;
    const target = trigger?.target;
    return trigger?.type === 2 && trigger.circle === true && spec.revert === -1
      && spec.part && spec.param && spec.param !== 'empty' && writers.get(spec.param) === 1
      && spec.range?.length === 2 && spec.range[0] === 0 && spec.range[1] === 1
      && (start === 0 && target === 1 || start === 1 && target === 0)
      && [undefined, 1, 2].includes(spec.mode)
      && spec.idle == null && !trigger.action && !trigger.actionList?.length && !trigger.resetIndexAction?.length
      && !spec.revertActionIndex && !spec.revertIdle && !spec.listener && !spec.relations?.length
      && !spec.offsetX && !spec.offsetY && !spec.offsetCircle && !spec.reactX && !spec.reactY && !spec.gyro;
  });
}

export function parameterTrack(motion, id) {
  const data = motion._motionData;
  const curve = data?.curves?.find(curve => curve.type === 1 && curve.id === id);
  if (!curve?.segmentCount) return null;
  const first = data.segments[curve.baseSegmentIndex];
  const start = data.points[first.basePointIndex].value;
  let end = start;
  let changes = false;
  for (let i = curve.baseSegmentIndex; i < curve.baseSegmentIndex + curve.segmentCount; i++) {
    const segment = data.segments[i];
    const count = segment.segmentType === 1 ? 4 : 2;
    for (let point = segment.basePointIndex; point < segment.basePointIndex + count; point++) {
      end = data.points[point].value;
      if (Math.abs(end - start) > 0.001) changes = true;
    }
  }
  return { start, end, changes };
}
