import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const frontend = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]) + '/')
  : new URL('../src/Frontend/', import.meta.url);
const { BehaviorState } = await import(new URL('js/behavior-state.js', frontend));
const { compilePersistentSwitches } = await import(new URL('js/persistent-switches.js', frontend));

const switchA = { id: 11, param: 'optionA', range: [0, 1], trigger: { type: 2, circle: true, target: 1 } };
const switchB = { id: 12, param: 'optionB', range: [0, 1], trigger: { type: 2, circle: true, target: 1 } };
const linkedDrag = { id: 13, param: 'adjustmentA', range: [0, 1], offsetY: 10, revert: -1 };
const skin = { drags: [
  switchA, switchB, linkedDrag,
  { id: 14, idle: 2, trigger: { action: 'SceneChange' } },
] };
const ref = spec => ({ id: spec.id, parameter: spec.param });
const profileA = { switchRule: ref(switchA), linkedDrags: [ref(linkedDrag)] };
const profileB = { switchRule: ref(switchB) };
const allParameters = skin.drags.slice(0, 3).map(spec => spec.param);
const warnings = [];
const compiled = compilePersistentSwitches([profileA], [profileB], skin, allParameters, warnings);
assert.equal(compiled.length, 2);
assert.equal(warnings.length, 0);
assert.equal(compilePersistentSwitches([profileA], undefined, skin, allParameters.slice(0, 2), []).length, 0);
assert.equal(compilePersistentSwitches([profileA], [{ switchRule: ref(switchA) }], skin, allParameters, [])[0].linked.length, 0);
assert.equal(compilePersistentSwitches([], [{ switchRule: ref(switchA), linkedDrags: [ref(switchA)] }], skin, allParameters, warnings).length, 0);
assert.equal(warnings.length, 1);

const model = { internalModel: { on() {}, off() {} } };
const core = {
  getParameterIndex: id => allParameters.indexOf(id),
  getParameterDefaultValue: () => 1,
};
const motion = {
  _motionData: {
    curves: allParameters.map((id, i) => ({ id, type: 1, segmentCount: 1, baseSegmentIndex: i })),
    segments: [0, 2, 4].map(basePointIndex => ({ segmentType: 0, basePointIndex })),
    points: [0, 1, 0, 1, 1, 0].map(value => ({ value })),
  },
};
const runner = {
  active: { group: 'SceneChange', loop: false, motion },
  ownedParameters: new Set(allParameters),
  pollFinished: () => true,
};
const state = new BehaviorState({ skin, persistentSwitches: compiled, core, model, runner });
assert.ok(state.motionControlsParameter(switchA));
assert.ok(state.motionControlsParameter(linkedDrag));
state.adoptFinishedAction();
const target = spec => state.rules.find(rule => rule.spec === spec).target;
assert.equal(target(switchA), 1);
assert.equal(target(switchB), 1);
state.setTarget(switchA, 1);
assert.equal(target(switchA), 0);
assert.equal(state.motionControlsParameter(switchA), false);
assert.equal(state.motionControlsParameter(linkedDrag), false);
assert.equal(state.motionControlsParameter(switchB), true, 'the other group still follows its authored motion');
state.adoptFinishedAction();
assert.equal(target(switchA), 0);
state.reset();
assert.equal(state.motionControlsParameter(switchA), true);
assert.ok(state.rules.every(rule => rule.manualOverride === false));
console.log('Resource profile validation, independent groups, authored transitions and manual ownership passed');
