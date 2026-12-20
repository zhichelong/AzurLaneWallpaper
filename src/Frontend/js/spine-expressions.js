function expressionReferences(source) {
  const names = new Set();
  function collect(value) {
    if (typeof value === 'string' || typeof value === 'number') names.add(String(value));
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) if (key !== 'painting') collect(entry);
    }
  }
  collect(source?.expressions);
  return names;
}

export function spineClipCatalog(data, source) {
  const declared = expressionReferences(source);
  const clips = new Map(data.animations.map(clip => [clip.name, clip]));
  const expressions = new Set();
  const staticClips = new Set();
  const numeric = /^\d+$/;
  const attachmentSlots = clip => new Set(clip.timelines
    .filter(timeline => Array.isArray(timeline.attachmentNames) && Number.isInteger(timeline.slotIndex))
    .map(timeline => timeline.slotIndex));
  for (const clip of clips.values()) {
    if (clip.duration === 0) staticClips.add(clip.name);
    if (declared.has(clip.name) || clip.duration === 0 && numeric.test(clip.name) && attachmentSlots(clip).size) {
      expressions.add(clip.name);
    }
  }
  // Locally imported skeletons can lack the skin descriptor. Match numbered
  // variants with effects to the facial slots shared by their static siblings.
  const staticFaces = [...expressions].map(name => clips.get(name))
    .filter(clip => clip.duration === 0).map(attachmentSlots);
  for (const clip of clips.values()) {
    if (expressions.has(clip.name) || !numeric.test(clip.name)) continue;
    const slots = attachmentSlots(clip);
    if (staticFaces.some(face => face.size >= 2
      && [...face].filter(slot => slots.has(slot)).length >= Math.max(face.size, slots.size) * 0.75)) {
      expressions.add(clip.name);
    }
  }
  return { expressions, staticClips };
}
