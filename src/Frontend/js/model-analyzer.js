import { fetchJson } from "./utils.js";

function curveValues(segments) {
  const values = [];
  if (!Array.isArray(segments) || segments.length === 0) return values;
  const type = segments[0];
  if (type === 1) {
    // Cubic Bezier points: type, t0,v0, c1t,c1v, c2t,c2v, t1,v1 ...
    for (let i = 1; i + 7 < segments.length; i += 8) {
      values.push(segments[i + 1], segments[i + 3], segments[i + 5], segments[i + 7]);
    }
  } else {
    // Linear / stepped points: type, t0,v0, t1,v1 ...
    for (let i = 1; i + 1 < segments.length; i += 2) {
      values.push(segments[i + 1]);
    }
  }
  return values;
}

function rangeOf(values) {
  if (!values.length) return { min: null, max: null, delta: 0 };
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: null, max: null, delta: 0 };
  return { min, max, delta: max - min };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export function coreInventory(core) {
  const parameterIds = Array.isArray(core?._parameterIds) ? core._parameterIds.slice() : [];
  const partIds = Array.isArray(core?._partIds) ? core._partIds.slice() : [];
  const drawableIds = typeof core?.getDrawableIds === "function" ? core.getDrawableIds() : [];
  const parameters = [];
  for (let i = 0; i < Math.min(parameterIds.length, core.getParameterCount?.() ?? 0); i++) {
    try {
      parameters.push({
        index: i,
        id: parameterIds[i],
        min: core.getParameterMinimumValue(i),
        max: core.getParameterMaximumValue(i),
        default: core.getParameterDefaultValue(i),
        value: core.getParameterValueByIndex(i)
      });
    } catch (_) {
      parameters.push({ index: i, id: parameterIds[i], error: true });
    }
  }
  const parts = partIds.map((id, index) => ({
    index,
    id,
    opacity: (() => { try { return core.getPartOpacityByIndex(index); } catch (_) { return null; } })()
  }));
  const drawables = [];
  for (let i = 0; i < Math.min(drawableIds.length, core.getDrawableCount?.() ?? 0); i++) {
    drawables.push({
      index: i,
      id: drawableIds[i],
      textureIndex: (() => { try { return core.getDrawableTextureIndices(i); } catch (_) { return null; } })(),
      vertexCount: (() => { try { return core.getDrawableVertexCount(i); } catch (_) { return null; } })()
    });
  }
  return {
    parameterCount: core.getParameterCount?.() ?? parameterIds.length,
    partCount: core.getPartCount?.() ?? partIds.length,
    drawableCount: core.getDrawableCount?.() ?? drawableIds.length,
    parameterIds,
    partIds,
    parameters,
    parts,
    drawables
  };
}

export async function analyzeModel({ model3, model3Url, core, hits, interactions }) {
  const fileRefs = model3?.FileReferences || {};
  const motionGroups = fileRefs.Motions || {};
  const groupNames = Object.keys(motionGroups);
  const warnings = [];
  const jobs = [];
  for (const group of groupNames) {
    const entries = Array.isArray(motionGroups[group]) ? motionGroups[group] : [];
    entries.forEach((entry, index) => jobs.push({ group, index, entry }));
  }

  const summaries = await mapLimit(jobs, 6, async ({ group, index, entry }) => {
    const file = String(entry?.File || "");
    const sound = entry?.Sound || null;
    const url = new URL(file, new URL(model3Url, location.href)).href;
    const data = await fetchJson(url);
    const meta = data?.Meta || {};
    const curves = Array.isArray(data?.Curves) ? data.Curves : [];
    const parameters = [];
    const parts = [];
    const modelCurves = [];
    const writtenParams = new Set();
    const activeParams = new Set();
    const writtenParts = new Set();
    const writtenModelIds = new Set();
    for (const curve of curves) {
      const id = curve?.Id;
      if (!id) continue;
      const values = curveValues(curve.Segments);
      const range = rangeOf(values);
      const isPart = curve.Target === "PartOpacity";
      const isModel = curve.Target === "Model";
      const active = range.delta > 0.001;
      if (isPart) {
        writtenParts.add(id);
        parts.push({ id, min: range.min, max: range.max, delta: range.delta, active });
      } else if (isModel) {
        writtenModelIds.add(id);
        modelCurves.push({ id, min: range.min, max: range.max, delta: range.delta, active });
      } else {
        writtenParams.add(id);
        if (active) activeParams.add(id);
        parameters.push({ id, min: range.min, max: range.max, delta: range.delta, active });
      }
    }
    return {
      group,
      index,
      file,
      sound,
      url,
      duration: Number(meta.Duration) || 0,
      fps: Number(meta.Fps) || 0,
      loop: Boolean(meta.Loop),
      fadeIn: Number(meta.FadeInTime) || 0,
      fadeOut: Number(meta.FadeOutTime) || 0,
      curveCount: Number(meta.CurveCount) || curves.length,
      writtenParamIds: [...writtenParams],
      activeParamIds: [...activeParams],
      writtenPartIds: [...writtenParts],
      writtenModelIds: [...writtenModelIds],
      parameters: parameters.filter((p) => p.active),
      parts: parts.filter((p) => p.active),
      modelCurves,
      activeParameterCount: activeParams.size,
      activePartCount: writtenParts.size
    };
  });

  const groups = {};
  for (const group of groupNames) groups[group] = { count: 0, motions: [] };
  for (const summary of summaries) {
    groups[summary.group].count += 1;
    groups[summary.group].motions.push(summary);
  }

  const inventory = coreInventory(core);
  const knownParameters = new Set(inventory.parameterIds);
  const knownParts = new Set(inventory.partIds);
  const missingCurveParameters = new Set();
  const missingCurveParts = new Set();
  for (const summary of summaries) {
    for (const id of summary.writtenParamIds) if (!knownParameters.has(id)) missingCurveParameters.add(id);
    for (const id of summary.writtenPartIds) if (!knownParts.has(id)) missingCurveParts.add(id);
  }

  const idleGroupNames = groupNames.filter((name) => /^idle/i.test(name));
  const idleActiveParams = new Set();
  for (const name of idleGroupNames) {
    for (const motion of groups[name].motions) {
      for (const id of motion.activeParamIds) idleActiveParams.add(id);
    }
  }

  const appearanceConflicts = [];
  for (const [key, definition] of Object.entries(interactions?.appearance || {})) {
    if (definition.type === "parameter") {
      const param = definition.parameter;
      for (const name of idleGroupNames) {
        for (const motion of groups[name].motions) {
          const curve = motion.parameters.find((p) => p.id === param);
          if (curve?.active) {
            appearanceConflicts.push({
              appearance: key,
              parameter: param,
              motionGroup: name,
              kind: "parameter-modified-by-idle",
              detail: `idle motion animates ${param}; a persistent override would fight the idle curve`
            });
          }
        }
      }
    }
    if (definition.type === "partOpacity") {
      for (const part of definition.parts || []) {
        for (const name of groupNames) {
          for (const motion of groups[name].motions) {
            if (motion.writtenPartIds.includes(part)) {
              appearanceConflicts.push({
                appearance: key,
                part,
                motionGroup: name,
                kind: "part-opacity-modified-by-motion",
                detail: `motion ${name} writes PartOpacity for ${part}`
              });
            }
          }
        }
      }
    }
  }

  const hitAreas = (model3?.HitAreas || []).map((hit) => ({
    name: hit.Name,
    drawableIndex: hits?.[hit.Name] ?? null,
    known: hits?.[hit.Name] !== undefined
  }));

  if (missingCurveParameters.size) {
    warnings.push(`Motion curves reference ${missingCurveParameters.size} parameter IDs not present in the loaded moc3.`);
  }
  if (missingCurveParts.size) {
    warnings.push(`Motion curves reference ${missingCurveParts.size} part IDs not present in the loaded moc3.`);
  }
  for (const hit of hitAreas) {
    if (!hit.known) warnings.push(`HitArea ${hit.name} has no drawable index in hits.json.`);
  }

  return {
    analyzedAt: new Date().toISOString(),
    model: {
      moc: fileRefs.Moc || null,
      textures: fileRefs.Textures || [],
      physics: fileRefs.Physics || null,
      expressions: fileRefs.Expressions || [],
      motionGroupCount: groupNames.length,
      motionCount: summaries.length,
      hitAreaCount: hitAreas.length
    },
    inventory: {
      parameterCount: inventory.parameterCount,
      partCount: inventory.partCount,
      drawableCount: inventory.drawableCount,
      parameterIds: inventory.parameterIds,
      partIds: inventory.partIds,
      parameterRanges: Object.fromEntries(inventory.parameters.map((p) => [p.id, {
        min: p.min, max: p.max, default: p.default
      }])),
      partOpacities: Object.fromEntries(inventory.parts.map((p) => [p.id, p.opacity]))
    },
    hitAreas,
    groups,
    idleGroupNames,
    idleActiveParams: [...idleActiveParams],
    appearanceConflicts,
    missingCurveParameters: [...missingCurveParameters],
    missingCurveParts: [...missingCurveParts],
    warnings,
    heuristics: {
      idle: idleGroupNames,
      transient: groupNames.filter((name) => /^touch|^main|^home|^login|^mail|^mission|^complete|^wedding|^effect/i.test(name)),
      note: "Group names are hints only; interactions.json is the authoritative behavior map."
    }
  };
}
