// Add actual source text to a local cue manifest without changing its audio
// paths or inventing a translation when a locale is absent.
const aliases={complete:'expedition',touch_head:'headtouch',touch_body:'touch',touch_special:'touch2',wedding:'propose'};
export async function mergeDialogue(manifest,url,{embedded=false}={}){
 if(!manifest||(!url&&!embedded&&!manifest.dialogue))return manifest;
 try{
  const response=url?await fetch(url):null;
  const languages={...(manifest.dialogue||{})};
  if(response?.ok){
   for(const [language,events] of Object.entries(await response.json()))
    languages[language]={...languages[language],...events};
  }
  const entries=[...Object.entries(manifest.actions||{}),...(manifest.streams||[]).map(line=>[line.event,line]),...Object.values(manifest.variants||{}).flatMap(pack=>[...Object.entries(pack.actions||{}),...(pack.streams||[]).map(line=>[line.event,line])])];
  for(const [action,line] of entries){
   line.texts={...line.texts};
   for(const [language,events] of Object.entries(languages)){
    const text=(events[line.event||action]||events[aliases[action]]||Object.values(events).find(value=>line.cue&&(value?.cue===line.cue||value?.cue2===line.cue)))?.text;
    if(typeof text==='string'&&text)line.texts[language]=text;
   }
  }
 }catch(error){console.warn('Supplement dialogue unavailable',String(error));}
 return manifest;
}

// Web wallpapers can include the authored dialogue without any audio files.
export function actionDialogue(audio, group) {
 const id=group.replace(/_hx$/,'');
 const event=aliases[id]||id;
 const manifest=audio.manifest;
 const line=manifest?.actions?.[group]??manifest?.actions?.[id];
 const texts={...line?.texts};
 if(line?.textLanguage&&line.text)texts[line.textLanguage]??=line.text;
 for(const [language, events] of Object.entries(manifest?.dialogue||{})){
  const text=events?.[line?.event]?.text??events?.[event]?.text??events?.[id]?.text;
  if(typeof text==='string'&&text)texts[language]??=text;
 }
 return {line,texts};
}
