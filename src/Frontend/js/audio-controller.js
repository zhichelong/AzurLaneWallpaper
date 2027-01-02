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
    this.inventory=null;
    if(!variants||!Object.keys(variants).length){this.voiceVariant='local';return;}
    const selected=id&&variants[id]?id:this.manifest.voiceVariant&&variants[this.manifest.voiceVariant]?this.manifest.voiceVariant:Object.keys(variants)[0];
    if(stop)this.stop();this.voiceVariant=selected;this.manifest.actions=variants[selected].actions||{};this.manifest.streams=variants[selected].streams||[];
  }
  async reload({audioUrl,dialogueUrl,preservePlayback=false}){
    const response=await fetch(audioUrl,{cache:'no-store'});if(!response.ok)throw Error('无法更新语音清单：HTTP '+response.status);
    const manifest=await response.json();await mergeDialogue(manifest,dialogueUrl);
    const selected=this.voiceVariant;if(!preservePlayback)this.stop();this.manifest=manifest;this.baseUrl=audioUrl;this.selectVariant(selected,false);
  }
  rememberLine(line,action){
    this.inventory=null;
    const manifest=this.manifest??={};
    const streams=manifest.streams??=[];
    if(!streams.some(entry=>entry.event===line.event&&entry.file===line.file))streams.push(line);
    if(action)(manifest.actions??={})[action.replace(/_hx$/,'')]=line;
    const variant=manifest.variants?.[this.voiceVariant];
    if(variant){variant.streams=streams;variant.actions=manifest.actions;}
  }

  onAction(group, {line: selectedLine, authoredTiming=false} = {}) {
    if (/^idle\d*$/.test(group)) return;
    this.stop();
    if(!this.enabled)return;
    // HX changes the visual clip; the assistant dialog/cue stays the same.
    // EX may use distinct affinity dialog and must not silently use base audio.
    const dialogGroup = group.endsWith('_hx') ? group.slice(0,-3) : group;
    const line = selectedLine ?? this.manifest?.actions?.[group] ?? this.manifest?.actions?.[dialogGroup];
    this.lastAction=group;
    if (!line?.file) {
      this.triggerState='unmapped';
      this.logger.warn('No voice mapped for animation', {action:group,source:this.manifest?.mappingSource||null});
      return;
    }
    this.triggerState='scheduled';
    let delay = authoredTiming?0:Math.max(0, Number(line.delay) || 0);
    if (!authoredTiming&&line.onMotionEvent) {
      const clip = this.runner.active?.clip || group;
      const event = this.runner.animator?.events?.[clip]?.find(e => e.name === 'OnAnimEvent');
      delay += event?.time || 0;
    }
    this.pending = { group, line, source:new URL(line.file,this.baseUrl).href, at: this.runner.model.elapsedTime + delay * 1000 };
    this.update();
  }

  update() {
    if (!this.pending || this.paused || this.runner.model.elapsedTime < this.pending.at) return;
    const {group,line,source} = this.pending;
    this.pending = null;
    this.current = group;
    this.currentLine=line;
    this.triggerState='playing';
    this.error = null;
    this.voice.src = source;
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
    if(!file)throw new Error('音频条目不存在');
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
  lines(){
    const actions=Object.entries(this.manifest?.actions||{}).filter(([,line])=>line?.file);
    const streams=(this.manifest?.streams||[]).filter(line=>line?.file);
    if(!streams.length)return actions.map(([action,line])=>({...line,name:line.cue||action,actions:[action]}));
    const byFile=new Map();
    for(const [action,line] of actions){
      let linked=byFile.get(line.file);
      if(!linked){linked={actions:[],texts:{}};byFile.set(line.file,linked);}
      linked.actions.push(action);Object.assign(linked.texts,line.texts);
    }
    return streams.map(stream=>{
      const linked=byFile.get(stream.file);
      return {...stream,name:stream.cue||stream.event||stream.file,actions:linked?.actions||[],texts:{...linked?.texts,...stream.texts}};
    });
  }
  snapshot() {
    if(!this.inventory){
      const entries=this.lines();
      this.inventory={entries,mappingMode:this.manifest?.mappingMode,voiceVariant:this.voiceVariant,
        voiceVariants:Object.entries(this.manifest?.variants||{}).map(([id,pack])=>({id,label:pack.label,server:pack.server,variant:pack.variant})),
        subtitleLanguages:[...new Set([...Object.keys(this.manifest?.dialogue||{}),...entries.flatMap(line=>Object.keys(line.texts||{}))])],
        available:entries.length>0,fileCount:entries.length,sharedCount:entries.filter(line=>/^https:\/\/index\.local\/(?:data\/shared-audio|(?:data\/)?audio\/character)\//.test(line.file||'')).length,
        actionCount:Object.values(this.manifest?.actions||{}).filter(line=>line?.file).length};
    }
    return {...this.inventory,enabled:this.enabled,lastAction:this.lastAction,triggerState:this.triggerState,
      voiceVolume:this.voice.volume,current:this.current,playing:!this.voice.paused,muted:this.voice.volume===0,error:this.error};
  }
  dispose() { this.stop(); }
}
