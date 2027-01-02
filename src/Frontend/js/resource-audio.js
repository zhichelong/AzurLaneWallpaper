import {AudioController} from './audio-controller.js';
import {Subtitles} from './subtitles.js';
import {mergeDialogue} from './dialogue.js';
import {BackgroundAudio} from './background-audio.js';

// Non-Live2D viewers expose the same verified voice inventory and subtitle
// controls. No animation/face interaction is inferred from filenames.
export async function resourceAudio(resource,prefs){
 let manifest=null;
 try{if(resource.audioUrl){const response=await fetch(resource.audioUrl);if(response.ok)manifest=await response.json();}}catch{}
 await mergeDialogue(manifest,resource.dialogueUrl,{embedded:window.__HOST__?.webExport});
 const runner={model:{elapsedTime:0}},audio=new AudioController({manifest,baseUrl:resource.audioUrl,runner,logger:console,volume:prefs.voiceVolume??.5,variant:prefs.voiceVariant});
 audio.enabled=prefs.voiceEnabled!==false;
 const music=new BackgroundAudio(prefs.music,resource.defaultMusic);
 const subtitles=new Subtitles(audio,prefs.subtitles);let interval=setInterval(()=>{runner.model.elapsedTime=performance.now();audio.update();subtitles.update();},100);
 return {audio,subtitles,music,async command(command,value){
  if(command==='audio.play')await audio.preview(String(value));
  else if(command==='audio.reload'){await audio.reload(value);resource.audioUrl=value.audioUrl;resource.dialogueUrl=value.dialogueUrl;}
  else if(command==='set.voiceVariant'){if(!audio.manifest?.variants?.[value])throw Error('请先下载这套配音');audio.selectVariant(value);prefs.voiceVariant=value;}
  else if(command==='audio.stop')audio.stop();
  else if(command==='set.voiceVolume'){prefs.voiceVolume=Math.max(0,Math.min(1,Number(value)/100));audio.setVolume(prefs.voiceVolume);}
  else if(command==='set.voiceEnabled'){prefs.voiceEnabled=Boolean(value);audio.enabled=prefs.voiceEnabled;if(!audio.enabled)audio.stop();}
  else if(command==='set.subtitles'){subtitles.configure(value);prefs.subtitles={...subtitles.options};}
  else if(command==='set.music'){await music.configure(value);prefs.music={...music.options};}
  else if(command==='set.defaultMusic')await music.setDefault(value.file,value.reload);
  else return false;
  return true;
 },dispose(){clearInterval(interval);audio.dispose();subtitles.dispose();music.dispose();}};
}
