(() => {
 const sources=new WeakMap(),attributes=new WeakMap();let language=window.__HOST__?.language||localStorage.getItem('alw.settings.lang')||'zh-CN',dictionary={};
 const translatedAttributes=['placeholder','title','aria-label','alt'];
 const attributeSelector=translatedAttributes.map(name=>`[${name}]`).join(',');
 language=language==='zh'?'zh-CN':language;
 const ignored=e=>e?.closest('[data-i18n-ignore],#versionText,.brand-copy strong,.resource-name,.resource-original,.resource-detail-original,#resourceDetailTitle,.library-path,.layer-item-select strong,.layer-item-select small,.layer-group-member span,code,pre,script,style');
 function translate(text){if(language==='zh-CN'||!text)return text;if(Object.hasOwn(dictionary,text)&&typeof dictionary[text]==='string')return dictionary[text];const trimmed=text.trim();if(Object.hasOwn(dictionary,trimmed)&&typeof dictionary[trimmed]==='string')return text.replace(trimmed,dictionary[trimmed]);if(!/[\u3400-\u9fff]/.test(text)||!phrasePattern)return text;return text.replace(phrasePattern,key=>dictionary[key]);}
 function format(template, values){
  const message=language==='zh-CN'?template:dictionary[template]??template;
  return message.replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(values,key)?String(values[key]):match);
 }
 function gameTerm(category,value){
  return language==='zh-CN'?value:dictionary['game.'+category+'.'+value]??value;
 }
 let phrasePattern=null;
 function translateNode(node){
  if(ignored(node.parentElement))return;
  const old=node.nodeValue,previous=sources.get(node);
  const source=previous?.translated===old?previous.source:old;
  const next=translate(source);
  if(previous||next!==old)sources.set(node,{source,translated:next});
  if(next!==old)node.nodeValue=next;
 }
 function translateAttributes(element){
  if(ignored(element))return;
  let records=attributes.get(element);
  for(const name of translatedAttributes){
   const old=element.getAttribute(name);
   if(old===null){if(records)delete records[name];continue;}
   const previous=records?.[name],source=previous?.translated===old?previous.source:old;
   const next=translate(source);
   if(previous||next!==old){records??={};records[name]={source,translated:next};}
   if(next!==old)element.setAttribute(name,next);
  }
  if(records)attributes.set(element,records);
 }
 function translateSubtree(root){
  if(root.nodeType===Node.TEXT_NODE){translateNode(root);return;}
  if(root.nodeType===Node.ELEMENT_NODE&&ignored(root))return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode())translateNode(walker.currentNode);
  if(root.nodeType===Node.ELEMENT_NODE&&root.matches(attributeSelector))translateAttributes(root);
  root.querySelectorAll?.(attributeSelector).forEach(translateAttributes);
 }
 function apply(root=document.body){
  if(!root)return;
  translateSubtree(root);
  document.documentElement.lang=language;
  const title='AzurLane Wallpaper — '+translate('设置');if(document.title!==title)document.title=title;
 }
 async function setLanguage(value){language=value==='zh'?'zh-CN':value;try{const r=await fetch('locales/'+language+'.json');if(!r.ok)throw Error(r.status);const pack=await r.json();dictionary=pack.messages||pack;}catch(e){dictionary={};}
  const keys=Object.entries(dictionary).filter(([a,b])=>typeof b==='string'&&!a.startsWith('game.')&&(a.length>1||['秒','项','条','共','张','帧'].includes(a))).map(([a])=>a).sort((a,b)=>b.length-a.length);phrasePattern=keys.length?new RegExp(keys.map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g'):null;localStorage.setItem('alw.settings.lang',language);apply();window.chrome?.webview?.postMessage({type:'settings.command',command:'host.language',value:language});return language;
 }
 new MutationObserver(records=>{
  const added=new Set(),changedText=new Set(),changedAttributes=new Set();
  for(const record of records){
   if(record.type==='childList')for(const node of record.addedNodes)added.add(node);
   if(record.type==='characterData')changedText.add(record.target);
   if(record.type==='attributes')changedAttributes.add(record.target);
  }
  for(const node of added)if(node.isConnected)translateSubtree(node);
  for(const node of changedText)if(node.isConnected&&!added.has(node))translateNode(node);
  for(const element of changedAttributes)if(element.isConnected&&!added.has(element))translateAttributes(element);
 }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:translatedAttributes});
 window.AppI18n={translate,format,gameTerm,apply,setLanguage,get language(){return language},get coverage(){return Object.keys(dictionary).length}};
 const nativeConfirm=window.confirm.bind(window),nativeAlert=window.alert.bind(window),nativePrompt=window.prompt.bind(window);
 window.confirm=text=>nativeConfirm(translate(text));window.alert=text=>nativeAlert(translate(text));window.prompt=(text,value)=>nativePrompt(translate(text),value);
 window.AppI18n.ready=setLanguage(language);
})();
