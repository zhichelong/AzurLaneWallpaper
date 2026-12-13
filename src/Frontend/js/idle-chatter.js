// Viewer uses a one-shot 30-second idle clock, rearmed after a spoken line.
export class IdleChatter {
  constructor({ model, engine, audio, enabled = true, interval=30, random = Math.random }) {
    this.model=model; this.engine=engine; this.audio=audio; this.enabled=enabled; this.random=random;
    this.armedAt=null;
    this.busy=false;
    this.setInterval(interval);
    this.arm();
  }
  arm() { this.armedAt=this.model.elapsedTime; }
  disarm() { this.armedAt=null; }
  setEnabled(enabled) { this.enabled=Boolean(enabled); if(enabled)this.arm();else this.disarm(); }
  setInterval(seconds){this.interval=Math.max(10,Math.min(600,Number(seconds)||30));this.arm();}
  onAction(group) {
    if (!/^idle\d*$/.test(group)) this.disarm();
    else if (!this.audio.busy) this.arm();
  }
  async update() {
    if (this.audio.enabled===false || !this.enabled || this.busy || this.armedAt===null || this.model.elapsedTime-this.armedAt<this.interval*1000) return;
    if (this.blocked?.()) return;
    if (this.audio.pending || !this.audio.voice.paused || this.engine.pending) return;
    const candidates=Object.keys(this.audio.manifest?.actions || {}).filter(id=>/^main_\d+$/.test(id)
      && this.engine.runner.manager.definitions[id]?.length && this.engine.behavior.allows(id));
    if (!candidates.length) return;
    this.disarm();
    this.busy=true;
    try { await this.engine.playTransient(candidates[Math.floor(this.random()*candidates.length)],{reason:'idle chatter'}); }
    finally { this.busy=false;if(!this.audio.busy&&!this.engine.pending)this.arm(); }
  }
}
