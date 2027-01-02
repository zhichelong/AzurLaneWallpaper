/**
 * Context → active/inactive/pending interaction sets.
 *
 * A: active   — configured AND valid for current context AND currently
 *               visible on screen (or explicitly alwaysActive).
 * B: inactive — configured for this scene but not valid in the current
 *               state/motion, or currently off-screen. Debug-only.
 * C: pending  — resource HitAreas with no confirmed mapping. Never clickable.
 */
export class InteractionResolver {
  constructor({ config, hitTester, logger, viewportMargin = 0.25, isEnabled = () => true, viewport }) {
    this.config = config;
    this.hitTester = hitTester;
    this.logger = logger;
    this.viewportMargin = viewportMargin;
    this.isEnabled = isEnabled;
    this.viewport = viewport;
  }

  isVisible(interaction) {
    if (interaction.alwaysActive) return true;
    const bounds = this.hitTester.screenBoundsFor(interaction);
    if (!bounds || bounds.width < 4 || bounds.height < 4) return false;
    const viewport = this.viewport || { width: window.innerWidth, height: window.innerHeight };
    const marginX = viewport.width * this.viewportMargin;
    const marginY = viewport.height * this.viewportMargin;
    return bounds.x < viewport.width+marginX && bounds.x+bounds.width > -marginX
      && bounds.y < viewport.height+marginY && bounds.y+bounds.height > -marginY;
  }

  resolve(context) {
    const active = [];
    const inactive = [];
    const activeContext = this.config.listScene(context);
    const activeSet = new Set(activeContext.map((i) => i.hitArea));
    for (const interaction of activeContext) {
      if (!this.isEnabled(interaction)) inactive.push({interaction,hitArea:interaction.hitArea,reason:'CONDITION_UNMET'});
      else if (this.isVisible(interaction)) active.push(interaction);
      else inactive.push({ interaction, hitArea: interaction.hitArea, reason: "OFFSCREEN" });
    }

    for (const interaction of this.config.listAll(context.sceneId)) {
      if (activeSet.has(interaction.hitArea)) continue;
      inactive.push({
        interaction,
        hitArea: interaction.hitArea,
        reason: "STATE_OR_MODE_MISMATCH"
      });
    }

    const pending = (this.config.diagnostics || []).map((item) => ({
      ...item,
      hitArea: item.hitArea,
      reason: item.reason || "PENDING"
    }));

    return { active, inactive, pending };
  }

  listActive(context) {
    return this.resolve(context).active;
  }

  boundsFor(interaction) {
    return this.hitTester.screenBoundsFor(interaction);
  }

  inactiveBounds(context) {
    const { inactive } = this.resolve(context);
    return inactive.map((item) => {
      const bounds = item.interaction ? this.boundsFor(item.interaction) : null;
      return bounds ? { ...item, bounds } : null;
    }).filter(Boolean);
  }

  pendingBounds() {
    const { pending } = this.resolve({ sceneId: null, idlePoseId: null, mode: null });
    return pending.map((item) => {
      const bounds = this.hitTester.screenBoundsFor({
        hitArea: item.hitArea,
        drawableIndex: item.drawableIndex
      });
      return bounds ? { ...item, bounds } : null;
    }).filter(Boolean);
  }
}
