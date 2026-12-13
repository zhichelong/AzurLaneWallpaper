export class AppearanceController {
  constructor({ core, config, logger, storageKey = null }) {
    this.core = core;
    this.config = config?.appearance || {};
    this.logger = logger;
    this.storageKey = storageKey;
    this.state = {};
    this.errors = [];
    this._applyCount = 0;
    for (const [key, definition] of Object.entries(this.config)) {
      this.state[key] = definition.default;
    }
    this.load();
  }

  load() {
    if (!this.storageKey) return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      for (const [key, definition] of Object.entries(this.config)) {
        const stateName = saved?.[key];
        if (stateName && definition.states && stateName in definition.states) {
          this.state[key] = stateName;
        }
      }
      this.logger?.info("APPEARANCE restored from localStorage", this.state);
    } catch (error) {
      this.logger?.warn("APPEARANCE load failed", String(error));
    }
  }

  save() {
    if (!this.storageKey) return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (error) {
      this.logger?.warn("APPEARANCE save failed", String(error));
    }
  }

  bind(model) {
    try {
      model.internalModel.on("beforeModelUpdate", () => this.apply());
      this.logger?.info("APPEARANCE hooked at beforeModelUpdate (after pose/physics, before coreModel.update)");
    } catch (error) {
      this.errors.push(String(error));
      this.logger?.error("APPEARANCE hook failed", String(error));
    }
  }

  valueFor(key, stateName = this.state[key]) {
    const definition = this.config[key];
    if (!definition) return undefined;
    return definition.states?.[stateName];
  }

  apply() {
    for (const [key, definition] of Object.entries(this.config)) {
      const stateName = this.state[key] ?? definition.default;
      const value = definition.states?.[stateName];
      if (value === undefined) continue;
      if (definition.type === "parameter") {
        try { this.core.setParameterValueById(definition.parameter, value); } catch (_) {}
      } else if (definition.type === "partOpacity") {
        for (const part of definition.parts || []) {
          try { this.core.setPartOpacityById(part, value); } catch (_) {}
        }
      }
    }
    this._applyCount += 1;
  }

  setState(key, stateName) {
    const definition = this.config[key];
    if (!definition) throw new Error(`Unknown appearance key '${key}'`);
    if (!(stateName in (definition.states || {}))) throw new Error(`Unknown appearance state '${stateName}' for '${key}'`);
    this.state[key] = stateName;
    this.apply();
    this.save();
    this.logger?.ok(`APPEARANCE ${key} -> ${stateName}`, { value: this.valueFor(key) });
    return this.state[key];
  }

  toggle(key) {
    const definition = this.config[key];
    if (!definition) throw new Error(`Unknown appearance key '${key}'`);
    const states = Object.keys(definition.states || {});
    const current = this.state[key] ?? definition.default;
    const index = Math.max(0, states.indexOf(current));
    const next = states[(index + 1) % states.length];
    return this.setState(key, next);
  }

  reset(key = null) {
    if (key) {
      this.state[key] = this.config[key]?.default;
    } else {
      for (const [name, definition] of Object.entries(this.config)) this.state[name] = definition.default;
    }
    this.apply();
    this.save();
    this.logger?.ok("APPEARANCE reset", this.snapshot());
  }

  snapshot() {
    const out = {};
    for (const [key, stateName] of Object.entries(this.state)) {
      out[key] = {
        state: stateName,
        value: this.valueFor(key, stateName),
        type: this.config[key]?.type,
        parts: this.config[key]?.parts || null,
        parameter: this.config[key]?.parameter || null
      };
    }
    return out;
  }
}
