import { fetchJson } from "./utils.js";
import { compileRuleEffect } from './authored-rule-support.js';
import { compilePersistentSwitches } from './persistent-switches.js';

export function collectHitAreas(model3, core, hits) {
  for (const hit of model3.HitAreas || []) {
    const index = core.getDrawableIndex(hit.Id);
    if (index >= 0) hits[hit.Name] = index;
  }
  for (const id of core._model.drawables.ids) {
    if (!/^Touch(?:Head|Body|Special|Idle\d+|Drag\d+)$/.test(id)) continue;
    const area = id.slice(5);
    if (hits[area] === undefined) hits[area] = core.getDrawableIndex(id);
  }
  return hits;
}

function groupExists(model3, group) {
  return Boolean(model3?.FileReferences?.Motions?.[group]?.length);
}

export function buildAutoConfig(model3, hits, core) {
  const groups = Object.keys(model3?.FileReferences?.Motions || {});
  const idleGroups = groups.filter((g) => /^idle/i.test(g));
  const defaultIdle = idleGroups.includes("idle") ? "idle" : (idleGroups[0] || groups[0]);
  const idlePoses = {};
  for (const group of idleGroups) idlePoses[group] = { motionGroup: group, label: group, loop: true };
  const interactions = [];
  const add = (hitArea, effect, priority = 50, label = hitArea) => {
    interactions.push({ id: `${hitArea}.${effect.type}`, hitArea, priority, label, effect });
  };
  if (hits.Head !== undefined && groupExists(model3, 'touch_head')) add("Head", { type: "transientMotion", motion: "touch_head", returnTo: "currentState" }, 80, "摸头");
  if (hits.Body !== undefined && groupExists(model3, 'touch_body')) add("Body", { type: "transientMotion", motion: "touch_body", returnTo: "currentState" }, 70, "摸身体");
  if (hits.Special !== undefined && groupExists(model3, 'touch_special')) add("Special", { type: "transientMotion", motion: "touch_special", returnTo: "currentState" }, 90, "特殊互动");
  for (const group of idleGroups) {
    const match = /^idle(\d+)$/i.exec(group);
    if (!match) continue;
    const hit = `Idle${match[1]}`;
    if (hits[hit] === undefined) continue;
    interactions.push({
      id: `${group}.switch`,
      hitArea: hit,
      priority: 40,
      label: `切换到 ${group}`,
      effect: { type: "switchIdlePose", target: group }
    });
  }
  for (const group of groups) {
    const match = /^touch_drag(\d+)$/i.exec(group);
    if (!match) continue;
    const hit = `Drag${match[1]}`;
    if (hits[hit] === undefined) continue;
    interactions.push({
      id: `${group}.transient`,
      hitArea: hit,
      priority: 30,
      label: `拖拽互动 ${match[1]}`,
      effect: { type: "transientMotion", motion: group, returnTo: "currentState" }
    });
  }
  return {
    version: 2,
    model: "auto",
    defaultState: { scene: "home", idlePose: defaultIdle },
    settings: { visibleBodyFallback: false, fadeInSeconds: 0.25, fadeOutSeconds: 0.2, mouseFollow: true },
    idlePoses,
    scenes: { home: { id: "home", label: "Main", idlePoses: idleGroups } },
    appearance: {},
    interactions,
    pendingManualMapping: [],
    notes: ["Auto-generated fallback config. Create interactions.json for explicit state behavior."]
  };
}

export function validateConfig(config, { model3, hits, core, analysis }) {
  const errors = [];
  const warnings = [];
  const groups = model3?.FileReferences?.Motions || {};
  const idlePoses = config?.idlePoses || {};
  const scenes = config?.scenes || {};
  const appearance = config?.appearance || {};
  const parameterIds = new Set(analysis?.inventory?.parameterIds || []);
  const partIds = new Set(analysis?.inventory?.partIds || []);

  const checkHit = (interaction, where) => {
    if (!interaction?.hitArea) {
      errors.push(`${where}: missing hitArea`);
      return;
    }
    if (interaction.shape) return;
    if (interaction.drawable) {
      if (!core?.getDrawableIndex || core.getDrawableIndex(interaction.drawable) < 0) {
        errors.push(`${where}: drawable '${interaction.drawable}' not found in core model`);
      }
      return;
    }
    if (!hits || hits[interaction.hitArea] === undefined) {
      errors.push(`${where}: HitArea '${interaction.hitArea}' not present in hits.json/model3.json`);
    }
  };

  const checkDynamic = (interaction, where) => {
    if (!interaction.dynamic) return;
    const region = config?.dynamicRegions?.[interaction.dynamic];
    if (!region) {
      errors.push(`${where}: dynamic region '${interaction.dynamic}' missing from dynamicRegions`);
      return;
    }
    for (const part of [...(region.parts || []), ...(region.baseParts || [])]) {
      if (!partIds.has(part)) errors.push(`${where}: dynamic part '${part}' missing from moc3`);
    }
    if (region.rect && (!Array.isArray(region.rect) || region.rect.length !== 4)) {
      errors.push(`${where}: dynamic rect must be [x,y,w,h]`);
    }
  };

  const checkEffect = (interaction, where) => {
    const effect = interaction?.effect;
    if (!effect?.type) {
      errors.push(`${where}: missing effect.type`);
      return;
    }
    if (effect.type === "transientMotion" || effect.type === "switchIdlePose") {
      const motion = effect.motion || effect.transition;
      if (motion && !groupExists(model3, motion)) errors.push(`${where}: motion group '${motion}' missing`);
    }
    if (effect.type === "switchIdlePose") {
      if (!idlePoses[effect.target]) errors.push(`${where}: target idle pose '${effect.target}' missing`);
      if (effect.transition && !groupExists(model3, effect.transition)) errors.push(`${where}: transition '${effect.transition}' missing`);
    }
    if (effect.type === "transientMotion") {
      if (!groupExists(model3, effect.motion)) errors.push(`${where}: motion '${effect.motion}' missing`);
    }
    if (effect.type === "appearanceToggle") {
      if (!appearance[effect.key]) errors.push(`${where}: appearance key '${effect.key}' missing`);
    }
    if (effect.type === "enterScene") {
      if (!scenes[effect.scene]) errors.push(`${where}: scene '${effect.scene}' missing`);
      if (effect.idlePose && !idlePoses[effect.idlePose]) errors.push(`${where}: enterScene idlePose '${effect.idlePose}' missing`);
      if (effect.transition && !groupExists(model3, effect.transition)) errors.push(`${where}: transition '${effect.transition}' missing`);
    }
  };

  const global = [];
  for (const interaction of config?.interactions || []) {
    const where = `interaction '${interaction.id || interaction.hitArea}'`;
    checkHit(interaction, where);
    checkDynamic(interaction, where);
    checkEffect(interaction, where);
    global.push(interaction);
  }

  const sceneOverrides = {};
  for (const [sceneId, scene] of Object.entries(scenes)) {
    if (!Array.isArray(scene.idlePoses) || !scene.idlePoses.length) {
      warnings.push(`scene '${sceneId}' has no idlePoses`);
    }
    sceneOverrides[sceneId] = {};
    for (const [hitArea, interaction] of Object.entries(scene.overrides || {})) {
      const where = `scene '${sceneId}' override '${hitArea}'`;
      checkHit(interaction, where);
      checkDynamic(interaction, where);
      checkEffect(interaction, where);
      sceneOverrides[sceneId][hitArea] = interaction;
    }
  }

  for (const [key, def] of Object.entries(appearance)) {
    if (def.type === "parameter") {
      if (!parameterIds.has(def.parameter)) errors.push(`appearance '${key}': parameter '${def.parameter}' missing`);
    } else if (def.type === "partOpacity") {
      for (const part of def.parts || []) {
        if (!partIds.has(part)) errors.push(`appearance '${key}': part '${part}' missing`);
      }
    } else {
      errors.push(`appearance '${key}': unsupported type '${def.type}'`);
    }
    if (!def.states || !Object.keys(def.states).length) errors.push(`appearance '${key}': no states`);
    if (!def.default || !(def.default in (def.states || {}))) errors.push(`appearance '${key}': invalid default state`);
  }

  const defaultScene = config?.defaultState?.scene;
  const defaultPose = config?.defaultState?.idlePose;
  if (!scenes[defaultScene]) errors.push(`defaultState.scene '${defaultScene}' missing`);
  if (!idlePoses[defaultPose]) errors.push(`defaultState.idlePose '${defaultPose}' missing`);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    globalInteractions: global,
    sceneOverrides,
    config
  };
}

function normalizeContext(value) {
  if (typeof value === "string") return { sceneId: value, idlePoseId: null, mode: null };
  return value || { sceneId: null, idlePoseId: null, mode: null };
}

function matchesContext(interaction, context) {
  if (!interaction || interaction.enabled === false) return false;
  if (interaction.scene && interaction.scene !== context.sceneId) return false;
  if (interaction.mode && interaction.mode !== context.mode) return false;
  if (Array.isArray(interaction.enabledStates)
      && !interaction.enabledStates.includes(context.idlePoseId)) return false;
  if (Array.isArray(interaction.enabledScenes)
      && !interaction.enabledScenes.includes(context.sceneId)) return false;
  return true;
}

export async function loadInteractionConfig(url, { model3, hits, core, analysis }) {
  const skinUrl = new URL("skin.json", new URL(url, location.href));
  const [config, skin, profiles] = await Promise.all([
    fetchJson(url).catch(error => {
      console.warn("interactions.json unavailable, generating base mapping", error);
      return buildAutoConfig(model3, hits, core);
    }),
    fetchJson(skinUrl).catch(() => null),
    fetchJson(new URL("../interaction-profiles.json", import.meta.url)).catch(error => {
      console.warn("Unable to load bundled interaction profiles", error);
      return null;
    }),
  ]);
  // Compile authored pointer rules; retain non-pointer and automatic rules
  // in skin for the behavior engine.
  config.skin = skin;
  // Auto-generated numeric names are only a fallback. A skin's actual rules
  // define the motion and destination (TouchIdle4 need not lead to idle4).
  const resourceRules = config.useResourceRules || config.model === "auto";
  if (skin && resourceRules) {
    config.interactions = config.interactions.filter(i => ["Head", "Body", "Special"].includes(i.hitArea));
    for (const scene of Object.values(config.scenes || {})) scene.overrides = {};
    const special = config.interactions.find(i => i.hitArea === "Special");
    if (special && model3.FileReferences.Motions.touch_special) special.effect = { type: "transientMotion", motion: "touch_special", returnTo: "currentState" };
  }
  const implemented = new Set((config.interactions || []).map((i) => i.hitArea));
  for (const rule of skin?.drags || []) {
    const area = rule.part?.replace(/^Touch/, "");
    if (!area || hits?.[area] === undefined) continue;
    const effect = compileRuleEffect(rule, {resourceRules,model3,parameterIds:analysis.inventory.parameterIds});
    if (!effect) continue;
    if(implemented.has(area)) {
      const previous=config.interactions.find(i=>i.hitArea===area);
      if(previous?.effect.type===effect.type){(previous.effect.rules??=[previous.effect.rule]).push(rule);}
      else if(previous?.effect.type==='parameterDrag'&&effect.type==='resourceRule'){
        (previous.effect.clickRules??=[]).push(rule);previous.pointerPhase='up';
      }else if(previous?.effect.type==='resourceRule'&&effect.type==='parameterDrag'){
        effect.clickRules=previous.effect.rules||[previous.effect.rule];previous.effect=effect;previous.pointerPhase='up';
      }
      continue;
    }
    // Authored drag/pose parts take precedence over broad native body areas.
    config.interactions.push({ id: `viewer.drag.${rule.id}`, hitArea: area, priority: resourceRules ? 200 : 60,
      evidence: "CONFIRMED_BY_VIEWER", gameEquivalence: "NEEDS_VERIFICATION", effect,
      pointerPhase: rule.trigger?.down ? "down" : "up", cooldown: rule.limitTime ?? 0 });
    implemented.add(area);
  }
  config.pendingManualMapping = (config.pendingManualMapping || []).filter((i) => !implemented.has(i.hitArea));
  const validation = validateConfig(config, { model3, hits, core, analysis });
  const persistentSwitches = compilePersistentSwitches(
    profiles?.persistentSwitches, config.persistentSwitches, skin,
    analysis.inventory.parameterIds, validation.warnings
  );
  const byHitArea = new Map();
  for (const interaction of validation.globalInteractions) {
    const area = interaction.hitArea;
    if (!interaction.shape && !interaction.drawable && hits?.[area] === undefined) continue;
    const previous = byHitArea.get(area);
    if (!previous || (interaction.priority || 0) > (previous.priority || 0)) byHitArea.set(area, interaction);
  }
  for (const [sceneId, overrides] of Object.entries(validation.sceneOverrides)) {
    const map = new Map();
    for (const [area, interaction] of Object.entries(overrides)) {
      if (!interaction.shape && !interaction.drawable && hits?.[area] === undefined) continue;
      const previous = map.get(area);
      if (!previous || (interaction.priority || 0) > (previous.priority || 0)) map.set(area, interaction);
    }
    validation.sceneOverrides[sceneId] = map;
  }
  return {
    ...validation,
    persistentSwitches,
    byHitArea,
    diagnostics: (config.pendingManualMapping || []).map((item) => ({
      ...item,
      hitArea: item.hitArea,
      drawableIndex: item.drawableIndex ?? hits?.[item.hitArea] ?? null
    })),
    find(sceneOrContext, hitArea) {
      const context = normalizeContext(sceneOrContext);
      const scene = validation.sceneOverrides[context.sceneId];
      const interaction = scene?.get(hitArea) || byHitArea.get(hitArea) || null;
      return interaction && matchesContext(interaction, context) ? interaction : null;
    },
    listScene(sceneOrContext) {
      const context = normalizeContext(sceneOrContext);
      const map = new Map(byHitArea);
      const overrides = validation.sceneOverrides[context.sceneId];
      if (overrides) for (const [area, interaction] of overrides) map.set(area, interaction);
      return [...map.values()]
        .filter((interaction) => matchesContext(interaction, context))
        .sort((a, b) => (b.priority || 0) - (a.priority || 0));
    },
    listAll(sceneId) {
      const map = new Map(byHitArea);
      const overrides = validation.sceneOverrides[sceneId];
      if (overrides) for (const [area, interaction] of overrides) map.set(area, interaction);
      return [...map.values()].sort((a, b) => (b.priority || 0) - (a.priority || 0));
    },
    listDiagnostics() {
      return (config.pendingManualMapping || []).map((item) => ({
        ...item,
        hitArea: item.hitArea,
        drawableIndex: item.drawableIndex ?? hits?.[item.hitArea] ?? null
      }));
    }
  };
}
