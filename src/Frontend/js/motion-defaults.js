// Release channels absent from the current clip back to their model defaults.
// Otherwise the previous action can leave background pieces/expressions behind.
export class MotionDefaults {
  constructor({ model, runner, analysis, partDefaults }) {
    this.model = model;
    this.runner = runner;
    this.core = model.internalModel.coreModel;
    this.channels = [];
    const parameters = new Set(), parts = new Set();
    for (const group of Object.values(analysis.groups || {})) {
      for (const motion of group.motions) {
        for (const id of motion.writtenParamIds) parameters.add(id);
        for (const id of motion.writtenPartIds) parts.add(id);
      }
    }
    for (const id of parameters) {
      const index = this.core.getParameterIndex(id);
      if (index >= 0 && index < this.core.getParameterCount()) this.channels.push({ id, index, type: 1, default: this.core.getParameterDefaultValue(index) });
    }
    for (const id of parts) {
      const index = this.core.getPartIndex(id);
      if (index >= 0 && index < this.core.getPartCount()) this.channels.push({ id, index, type: 2, default: partDefaults?.get(id) ?? this.core.getPartOpacityByIndex(index) });
    }
    this.update = () => this.apply();
    model.internalModel.on('beforeMotionUpdate', this.update);
  }

  apply() {
    const now = this.model.elapsedTime / 1000;
    const curves = [...(this.runner.active?.motion?._motionData?.curves || []),
      ...(this.runner.effectMotion?._motionData?.curves || [])];
    const active = new Set(curves.map(c => `${c.type}:${c.id}`));
    for (const c of this.channels) {
      if (active.has(`${c.type}:${c.id}`)) { c.release = null; continue; }
      c.release ??= { at: now, value: c.type === 1 ? this.core.getParameterValueByIndex(c.index) : this.core.getPartOpacityByIndex(c.index) };
      const seconds = this.runner.animator?.layers?.[0]?.anyState?.find(t => t.to === (this.runner.active?.clip ?? this.runner.active?.group))?.duration ?? .2;
      const progress = seconds > 0 ? Math.min(1, Math.max(0, (now - c.release.at) / seconds)) : 1;
      const weight = .5 - .5 * Math.cos(Math.PI * progress);
      const value = c.release.value + (c.default - c.release.value) * weight;
      if (c.type === 1) this.core.setParameterValueByIndex(c.index, value);
      else this.core.setPartOpacityByIndex(c.index, value);
    }
  }

  dispose() { this.model.internalModel.off('beforeMotionUpdate', this.update); }
}
