/**
 * V0.2.1 interaction-session shell.
 *
 * Optional external judgement session. Resource-authored persistent state,
 * rhythm counters and exits run independently in BehaviorState/InteractionEngine.
 * Lack of this adapter does not mean resource interactions are unavailable.
 */
export class InteractionSessionController {
  constructor({ config, logger }) {
    this.config = config || {};
    this.logger = logger;
    this.definition = this.config.session || {};
    this.available = Boolean(this.definition.available);
    this.state = this.definition.state || (this.available ? "Inactive" : "Unavailable");
    this.reason = this.available ? null : "External judgement session not configured; resource interactions remain active";
  }

  snapshot() {
    return {
      state: this.state,
      available: this.available,
      reason: this.reason,
      source: "Resource state, counters and exits run in BehaviorState; this adapter handles optional external judgement only"
    };
  }

  begin() {
    if (!this.available) {
      this.logger?.warn("External judgement session not configured", this.reason);
      return { result: "UNAVAILABLE", reason: this.reason };
    }
    this.state = "Running";
    this.logger?.info("SESSION enter");
    return { result: "ENTER" };
  }

  update(event = null) {
    if (!this.available) return { result: "UNAVAILABLE", reason: this.reason };
    // No default success/failure judgement is implemented. A future game
    // adapter must supply explicit events.
    if (event?.type === "success") this.state = "Success";
    else if (event?.type === "failure") this.state = "Failure";
    else if (event?.type === "cancel") this.state = "Exit";
    return { result: this.state, event };
  }

  exit() {
    if (!this.available) return { result: "UNAVAILABLE", reason: this.reason };
    this.state = "RestorePreviousState";
    this.logger?.info("SESSION exit -> restore previous state");
    return { result: "RESTORE" };
  }
}
