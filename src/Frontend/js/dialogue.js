// Add actual source text to a local cue manifest without changing its audio
// paths or inventing a translation when a locale is absent.
export async function mergeDialogue(manifest,url){
 if(!manifest||!url)return manifest;
 try{
  const response=await fetch(url);if(!response.ok)return manifest;const languages=await response.json();
  const aliases={complete:'expedition',touch_head:'headtouch',touch_body:'touch',touch_special:'touch2',wedding:'propose'};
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
