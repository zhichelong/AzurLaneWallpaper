// Viewer Kt.stepParameterClick: exact ±.05, range [min,max).
export function ruleConditionMatches(spec, readParameter) {
  const trigger = spec?.trigger || {};
  if (![9, 11].includes(trigger.type)) return true;
  if (!trigger.parameter) return false;
  const value = readParameter(trigger.parameter);
  if (!Number.isFinite(value)) return false;
  if (trigger.type === 9) return Number.isFinite(trigger.num) && Math.abs(value - trigger.num) <= .05;
  return Array.isArray(trigger.num) && value >= trigger.num[0] && value < trigger.num[1];
}

export function compileRuleEffect(rule, { resourceRules, model3, parameterIds }) {
  const type = rule.trigger?.type;
  if ([2,6,9,11].includes(type) && resourceRules) return {type:'resourceRule',rule};
  if (type === 2 && rule.trigger.action && model3.FileReferences.Motions[rule.trigger.action]) {
    return {type:'transientMotion',motion:rule.trigger.action,returnTo:'currentState',priority:rule.trigger.focus?'force':'normal'};
  }
  // Threshold and hold rules can have no real parameter or pointer offset.
  // Their timer/virtual scalar still participates in the authored trigger.
  if (resourceRules && [1,3,4,8].includes(type)) return {type:'parameterDrag',rule};
  if (rule.offsetCircle && rule.param && parameterIds.includes(rule.param)) return {type:'parameterDrag',rule};
  if ((rule.offsetX || rule.offsetY) && (rule.param && rule.param !== 'empty' && parameterIds.includes(rule.param)
    || rule.relations?.length && rule.relations.every(r=>[101,102].includes(r.type) && parameterIds.includes(r.name)))) {
    return {type:'parameterDrag',rule};
  }
  return null;
}
