import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const frontend = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]) + '/')
  : new URL('../src/Frontend/', import.meta.url);
const { BehaviorState } = await import(new URL('js/behavior-state.js', frontend));
const { authoredPersistentSwitches, compilePersistentSwitches } = await import(new URL('js/persistent-switches.js', frontend));
const { interactionSnapshot, restoreInteractionControls } = await import(new URL('js/export-current-state.js', frontend));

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
const independent = compilePersistentSwitches([{...profileA, manualOnly:true}], [], skin, allParameters, []);
const outfit = new BehaviorState({ skin, persistentSwitches:independent, core, model, runner });
assert.equal(outfit.motionControlsParameter(switchA), false, 'a pose entrance cannot animate a manual-only switch');
outfit.adoptFinishedAction();
const control = outfit.rules.find(r => r.spec === switchA);
assert.equal(control.target, 0, 'the entrance cannot enable the switch on completion');
outfit.setTarget(switchA, 1);
assert.equal(control.target, 1, 'the original interaction can enable it');
outfit.setTarget(switchA, 1);
assert.equal(control.target, 0, 'the original interaction can disable it again');
assert.equal(outfit.motionControlsParameter(switchA), false, 're-entry cannot flash the switch on');
const state = new BehaviorState({ skin, persistentSwitches: compiled, core, model, runner });
assert.ok(state.motionControlsParameter(switchA));
assert.ok(state.motionControlsParameter(linkedDrag));
runner.active.preserveSwitches = true;
assert.equal(state.motionControlsParameter(switchA), false, 'pose selection preserves a linked switch before the first click');
assert.equal(state.motionControlsParameter(linkedDrag), false, 'the pose also preserves the linked drag values');
state.setTarget(switchA, 1, { preserveSwitches: true });
state.adoptFinishedAction();
assert.equal(state.rules.find(rule => rule.spec === switchA).target, 0, 'pose selection cannot adopt a different motion endpoint');
runner.active.preserveSwitches = false;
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

// Independent, latched switches require no model ID, rule ID or profile.
const additive = { ...switchA, part: 'PartA', revert: -1, mode: 2 };
const reversed = { ...switchB, part: 'PartB', revert: -1, start: 1, trigger: { ...switchB.trigger, target: 0 } };
const conditionalReset = { ...additive, id: 21, param: 'reset', revertIdle: [0] };
const listener = { ...additive, id: 22, param: 'listener', listener: { type: 3, change: [{ keys: [0], mode: 2, value: 0 }] } };
const animated = { ...additive, id: 23, param: 'animated', trigger: { ...additive.trigger, action: 'SwitchAction' } };
const momentary = { ...additive, id: 24, param: 'momentary', revert: 0.1 };
const linked = { ...additive, id: 25, param: 'linked' };
const duplicateWriter = { id: 26, param: 'other', relations: [{ type: 103, name: 'linked' }] };
const rules = [additive, reversed, conditionalReset, listener, animated, momentary, linked, duplicateWriter];
assert.deepEqual(authoredPersistentSwitches(rules), [additive, reversed]);
const scalar = new Map(rules.map(spec => [spec.param, 0]));
const localCore = {
  getParameterIndex: id => scalar.has(id) ? 0 : -1,
  getParameterValueById: id => scalar.get(id),
  addParameterValueById: (id, value) => scalar.set(id, Math.min(1, scalar.get(id) + value)),
  setParameterValueById: (id, value) => scalar.set(id, value)
};
const localRunner = { model: { elapsedTime: 0 }, ownedParameters: new Set(), pollFinished: () => true };
const transition = { id: 70, idle: 0, trigger: { action: 'Exit' } };
const behavior = new BehaviorState({ skin: { drags: [additive, reversed, conditionalReset, listener, transition] }, core: localCore, model, runner: localRunner });
const get = spec => behavior.rules.find(rule => rule.spec === spec);
function playClip(start, end, baseline) {
  const clip = {
    _motionData: {
      curves: [additive, reversed].map((spec, i) => ({ id: spec.param, type: 1, segmentCount: 1, baseSegmentIndex: i })),
      segments: [0, 2].map(basePointIndex => ({ segmentType: 0, basePointIndex })),
      points: [start, end, 1, 1].map(value => ({ value }))
    }
  };
  localRunner.active = { group: 'Exit', loop: false, motion: clip };
  localRunner.ownedParameters = new Set([additive.param, reversed.param]);
  scalar.set(additive.param, baseline);
  scalar.set(reversed.param, 1);
  localRunner.model.elapsedTime += 34;
  behavior.apply();
}
playClip(0, 0, 0);
assert.equal(scalar.get(reversed.param), 1, 'unselected switches keep the existing motion behavior');
localRunner.active.keepPose = true;
behavior.apply();
assert.equal(scalar.get(reversed.param), 1, 'ordinary actions keep the current switch baseline');
scalar.set(reversed.param, 0);
localRunner.active.motion._motionData.points[2].value = 0;
localRunner.active.motion._motionData.points[3].value = 0;
behavior.motionTracks.delete(localRunner.active.motion);
behavior.apply();
assert.equal(scalar.get(reversed.param), 1, 'a constant clip channel cannot switch the current outfit');
behavior.adoptFinishedAction();
assert.equal(get(reversed).target, 1, 'the action constant is not adopted after the clip');
localRunner.active.loop = true;
scalar.set(reversed.param, 0);
behavior.apply();
assert.equal(get(reversed).target, 0, 'a new pose can author its own outfit when no switch was changed');
behavior.reset();
behavior.setTarget(additive, 1);
behavior.setTarget(reversed, 0);
playClip(0, 0, 0);
assert.equal(scalar.get(additive.param), 1, 'neutral transition must not flash the additive outfit');
assert.equal(scalar.get(reversed.param), 0);
behavior.adoptFinishedAction();
assert.equal(get(additive).target, 1, 'neutral transition must not rewrite the saved toggle');
assert.equal(get(reversed).target, 0);
playClip(0, 1, .4);
assert.equal(scalar.get(additive.param), .4, 'intentional change is rendered during the clip');
behavior.adoptFinishedAction();
assert.equal(get(additive).target, 1);
playClip(1, 1, 1);
assert.equal(get(additive).target, 1, 'authored nonneutral additive base does not rewrite user intent');
behavior.adoptFinishedAction();
playClip(0, 0, 0);
assert.equal(scalar.get(additive.param), 1, 'the following neutral pose sees the retained choice');
behavior.setTarget(additive, 1);
playClip(0, 0, 0);
assert.equal(get(additive).target, 0, 'a second click is retained as well as the first');
assert.equal(get(reversed).target, 0, 'switches remain independent');
behavior.idleChanged(2);
behavior.setTarget(conditionalReset, 1);
behavior.setTarget(listener, 1);
behavior.idleChanged(0);
assert.equal(get(conditionalReset).target, 0);
assert.equal(get(listener).target, 0);

const exported = {
  behavior, engine: { state: { idlePoseId: 'idle' }, runner: localRunner }, model: localRunner.model,
  drags: { rules: new Map(), progressRules: [], reset() {} }, appearance: { config: {}, state: {} },
  config: { config: { skin: { drags: rules } } }
};
const saved = interactionSnapshot(exported);
behavior.reset();
assert.equal(get(additive).manualOverride, false);
restoreInteractionControls(exported, saved);
assert.equal(get(additive).manualOverride, true, 'the same retained controls survive the export worker round trip');
assert.equal(get(reversed).target, 0);
console.log('Resource profile validation, independent groups, authored transitions and manual ownership passed');
