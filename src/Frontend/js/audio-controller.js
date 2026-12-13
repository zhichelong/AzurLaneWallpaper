// Local, verified cue manifest. No filename guessing in playback paths.
import {mergeDialogue} from './dialogue.js';
export class AudioController {
  constructor({ manifest, baseUrl, runner, logger, volume = .5,variant }) {
    this.manifest = manifest;
    this.baseUrl = baseUrl;
    this.runner = runner;
    this.logger = logger;
    this.voice = new Audio();
    this.voice.volume = Math.max(0, Math.min(1, volume));
    this.pending = null;
    this.current = null;
    this.currentLine = null;
    this.error = null;
    this.paused = false;
    this.generation = 0;
    this.lastAction = null;
    this.triggerState = 'idle';
    this.enabled=true;
    this.selectVariant(variant??manifest?.voiceVariant,false);
    this.voice.addEventListener('error', () => {
      this.error = this.voice.error?.message || 'Audio decode failed';
      logger.warn('Voice playback failed', this.error);
      this.current=null;
      this.triggerState='error';
      this.onEnded?.();
    });
    this.voice.addEventListener('ended', () => { this.current=null; this.triggerState='ended';this.onEnded?.(); });
  }

  selectVariant(id,stop=true){
    const variants=this.manifest?.variants;
    if(!variants||!Object.keys(variants).length){this.voiceVariant='local';return;}
    const selected=id&&variants[id]?id:this.manifest.voiceVariant&&variants[this.manifest.voiceVariant]?this.manifest.voiceVariant:Object.keys(variants)[0];
    if(stop)this.stop();this.voiceVariant=selected;this.manifest.actions=variants[selected].actions||{};this.manifest.streams=variants[selected].streams||[];
  }
  async reload({audioUrl,dialogueUrl}){
    const response=await fetch(audioUrl,{cache:'no-store'});if(!response.ok)throw Error('无法更新语音清单：HTTP '+response.status);
    const manifest=await response.json();await mergeDialogue(manifest,dialogueUrl);
    const selected=this.voiceVariant;this.stop();this.manifest=manifest;this.baseUrl=audioUrl;this.selectVariant(selected,false);
  }

  onAction(group) {
    if (/^idle\d*$/.test(group)) return;
    this.stop();
    if(!this.enabled)return;
    // HX changes the visual clip; the assistant dialog/cue stays the same.
    // EX may use distinct affinity dialog and must not silently use base audio.
    const dialogGroup = group.endsWith('_hx') ? group.slice(0,-3) : group;
    const line = this.manifest?.actions?.[group] ?? this.manifest?.actions?.[dialogGroup];
    this.lastAction=group;
    if (!line) {
      this.triggerState='unmapped';
      this.logger.warn('No voice mapped for animation', {action:group,source:this.manifest?.mappingSource||null});
      return;
    }
    this.triggerState='scheduled';
    let delay = Math.max(0, Number(line.delay) || 0);
    if (line.onMotionEvent) {
      const clip = this.runner.active?.clip || group;
      const event = this.runner.animator?.events?.[clip]?.find(e => e.name === 'OnAnimEvent');
      delay += event?.time || 0;
    }
    this.pending = { group, line, at: this.runner.model.elapsedTime + delay * 1000 };
    this.update();
  }

  update() {
    if (!this.pending || this.paused || this.runner.model.elapsedTime < this.pending.at) return;
    const {group,line} = this.pending;
    this.pending = null;
    this.current = group;
    this.currentLine=line;
    this.triggerState='playing';
    this.error = null;
    this.voice.src = new URL(line.file, this.baseUrl).href;
    const generation = this.generation;
    this.voice.play().catch(error => {
      if (generation !== this.generation) return;
      this.error = String(error);
      this.current=null;
      this.triggerState='error';
      this.onEnded?.();
      this.logger.warn('Voice playback failed', this.error);
    });
  }

  setVolume(volume) { this.voice.volume = Math.max(0,Math.min(1,Number(volume)||0)); }
  async preview(file) {
    const allowed=[...Object.values(this.manifest?.actions||{}),...(this.manifest?.streams||[])];
    if(!allowed.some(line=>line.file===file))throw new Error('音频条目不存在');
    this.stop();this.paused=false;this.current='preview';this.triggerState='preview';this.error=null;
    this.currentLine=allowed.find(line=>line.file===file);
    this.voice.src=new URL(file,this.baseUrl).href;
    try {await this.voice.play();}catch(error){this.error=String(error);this.current=null;throw error;}
  }
  get busy() { return Boolean(this.pending || this.current && !this.voice.ended && !this.error); }
  setPaused(paused) {
    this.paused = Boolean(paused);
    if (paused) this.voice.pause();
    else if (this.current && !this.voice.ended) this.voice.play().catch(error => { this.error=String(error); });
  }
  stop() { this.generation++; this.pending=null; this.current=null; this.triggerState='stopped';this.voice.pause(); this.voice.removeAttribute('src'); this.voice.load(); this.onStopped?.(); }
  lines(){const actions=Object.entries(this.manifest?.actions||{});return this.manifest?.streams?.length?this.manifest.streams.map(stream=>{const linked=actions.filter(([,line])=>line.file===stream.file);return {...stream,name:stream.cue||stream.event||stream.file,actions:linked.map(([action])=>action),texts:Object.assign({},...linked.map(([,line])=>line.texts||{}),stream.texts||{})};}):actions.map(([action,line])=>({...line,name:line.cue||action,actions:[action]}));}
  snapshot() { return { enabled:this.enabled,lastAction:this.lastAction,triggerState:this.triggerState,mappingMode:this.manifest?.mappingMode,voiceVariant:this.voiceVariant,voiceVariants:Object.entries(this.manifest?.variants||{}).map(([id,pack])=>({id,label:pack.label,server:pack.server,variant:pack.variant})),subtitleLanguages:[...new Set([...Object.values(this.manifest?.actions||{}),...(this.manifest?.streams||[])].flatMap(line=>Object.keys(line.texts||{})))],available:Object.keys(this.manifest?.actions||{}).length>0||(this.manifest?.streams?.length||0)>0, fileCount:this.manifest?.streams?.length??Object.keys(this.manifest?.actions||{}).length, actionCount:Object.keys(this.manifest?.actions||{}).length, voiceVolume:this.voice.volume, current:this.current, playing:!this.voice.paused, muted:this.voice.volume===0, error:this.error, entries:this.lines() }; }
  dispose() { this.stop(); }
}
