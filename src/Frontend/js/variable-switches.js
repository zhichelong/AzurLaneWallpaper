export function isLatchedGuideSwitch(spec) {
  const trigger = spec?.trigger;
  const start = spec?.start ?? 0;
  const range = spec?.range;
  return trigger?.type === 2 && trigger.circle === true && spec.revert === -1 &&
    spec.param && spec.param !== 'empty' && range?.length === 2 &&
    Number.isFinite(trigger.target) && start !== trigger.target &&
    start >= range[0] && start <= range[1] && trigger.target >= range[0] && trigger.target <= range[1] &&
    spec.idle == null && !trigger.action && !trigger.actionList?.length && !trigger.resetIndexAction?.length &&
    !spec.offsetX && !spec.offsetY && !spec.offsetCircle;
}

function binaryRule(spec) {
  const start = spec?.start ?? 0;
  return isLatchedGuideSwitch(spec) && spec.range[0] === 0 && spec.range[1] === 1 &&
    [0, 1].includes(start) && spec.trigger.target === 1 - start;
}

export function guideClickRules({effect}) {
  return effect.type === 'resourceRule' ? effect.rules ?? [effect.rule] : effect.clickRules ?? [];
}

export function binaryGuideBindings(interactions, parameterRanges, rules) {
  const controls = new Map(rules.map(rule => [rule.spec.id, rule]));
  const bindings = new Map();
  for (const interaction of interactions) {
    const specs = guideClickRules(interaction);
    const eligible = specs.filter(spec => {
      const range = parameterRanges[spec?.param];
      return range?.min === 0 && range.max === 1 && binaryRule(spec) && controls.has(spec.id);
    }).map(spec => controls.get(spec.id));
    if (eligible.length) bindings.set(interaction, eligible);
  }
  return bindings;
}

export function variableGuideCatalog(config, parameterRanges, rules) {
  const defaultMode = config.config.defaultState.interactionMode || config.config.interactionMode || 'default';
  const scenes = Object.entries(config.config.scenes);
  const modes = new Set([defaultMode]);
  for (const [sceneId] of scenes) {
    for (const hit of config.listAll(sceneId)) if (hit.mode) modes.add(hit.mode);
  }

  const byScene = new Map();
  for (const [sceneId, scene] of scenes) {
    const configured = new Set();
    for (const idlePoseId of scene.idlePoses ?? []) {
      for (const mode of modes) {
        for (const hit of config.listScene({sceneId, idlePoseId, mode})) configured.add(hit);
      }
    }
    const bindings = binaryGuideBindings([...configured], parameterRanges, rules);
    byScene.set(sceneId, bindings);
  }
  return {byScene, modes, defaultMode};
}

export function variableSwitches({config, engine, parameterRanges, poseLabel}) {
  const {byScene, modes, defaultMode} = variableGuideCatalog(config, parameterRanges, engine.behavior.rules);
  let index, cache;

  function indexedRows() {
    const currentMode = engine.context().mode;
    const mode = modes.has(currentMode) ? currentMode : defaultMode;
    const censored = Boolean(index?.alternateVersion && engine.runner.censored);
    if (cache?.mode === mode && cache.censored === censored) return cache.rows;

    const rows = new Map();
    for (const pose of index?.poses ?? []) {
      if (pose.mode !== mode || pose.censored !== censored) continue;
      const bindings = byScene.get(pose.sceneId);
      const matched = new Map();
      for (const guide of pose.guides) {
        const hit = config.find({sceneId:pose.sceneId,idlePoseId:pose.poseId,mode}, guide.area);
        const rule = bindings?.get(hit)?.find(rule => rule.spec.param === guide.variable);
        if (!rule) continue;
        if (!rows.has(guide.variable)) rows.set(guide.variable, {rule, areas:new Set(), targets:[]});
        rows.get(guide.variable).areas.add(guide.area);
        const previous = matched.get(guide.variable);
        if (!previous || (previous.opener && !guide.opener)) matched.set(guide.variable, guide);
      }
      for (const [name, guide] of matched) rows.get(name).targets.push({pose, guide});
    }
    cache = {mode, censored, rows};
    return rows;
  }

  return {
    setIndex(value) {
      index = value;
      cache = null;
    },
    locations(name) {
      return (indexedRows().get(name)?.targets ?? []).map(({pose, guide}) => ({
        sceneId:pose.sceneId, poseId:pose.poseId, label:poseLabel(pose.poseId), sceneLabel:pose.sceneLabel,
        area:guide.area, opener:guide.opener,
        blockers:pose.blockers?.filter(blocker=>blocker.blockedArea===guide.opener?.area) ?? [],
      }));
    },
    snapshot() {
      if (!index) return {rows:null, indexFailed:index === null};
      return {
        rows:Array.from(indexedRows(), ([name, {areas, rule}]) => ({
          name, areas:[...areas], enabled:rule.target >= .5,
        })),
        indexFailed:false,
      };
    },
    toggle(name, enabled) {
      const rule = indexedRows().get(name)?.rule;
      if (!rule) return false;
      engine.behavior.setTarget(rule.spec, rule.spec.trigger.target, {switchValue:Number(enabled)});
      rule.value = rule.from = rule.target;
      return true;
    },
  };
}
