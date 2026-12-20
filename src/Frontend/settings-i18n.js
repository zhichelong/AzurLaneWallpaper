(() => {
 const sources=new WeakMap(),attributes=new WeakMap();let language=window.__HOST__?.language||localStorage.getItem('alw.settings.lang')||'zh-CN',dictionary={},scheduled=false;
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
 function apply(root=document.body){if(!root)return;const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){
   if(ignored(node.parentElement))continue;let record=sources.get(node);if(!record||node.nodeValue!==record.translated)record={source:node.nodeValue};const next=translate(record.source);record.translated=next;sources.set(node,record);if(node.nodeValue!==next)node.nodeValue=next;
  }
  const all=root.nodeType===1?[root,...root.querySelectorAll('*')]:[];
  for(const e of all){if(ignored(e))continue;let map=attributes.get(e)||{};for(const key of ['placeholder','title','aria-label','alt'])if(e.hasAttribute(key)){const old=e.getAttribute(key);let r=map[key];if(!r||r.translated!==old)r={source:old};const value=translate(r.source);r.translated=value;map[key]=r;if(value!==old)e.setAttribute(key,value);}attributes.set(e,map);}
  document.documentElement.lang=language;
  const title='AzurLane Wallpaper — '+translate('设置');if(document.title!==title)document.title=title;
 }
 async function setLanguage(value){language=value==='zh'?'zh-CN':value;try{const r=await fetch('locales/'+language+'.json');if(!r.ok)throw Error(r.status);const pack=await r.json();dictionary=pack.messages||pack;}catch(e){dictionary={};}
  const keys=Object.entries(dictionary).filter(([a,b])=>typeof b==='string'&&!a.startsWith('game.')&&(a.length>1||['秒','项','条','共','张','帧'].includes(a))).map(([a])=>a).sort((a,b)=>b.length-a.length);phrasePattern=keys.length?new RegExp(keys.map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g'):null;localStorage.setItem('alw.settings.lang',language);apply();window.chrome?.webview?.postMessage({type:'settings.command',command:'host.language',value:language});return language;
 }
 new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;apply();});}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label','alt']});
 window.AppI18n={translate,format,gameTerm,apply,setLanguage,get language(){return language},get coverage(){return Object.keys(dictionary).length}};
 const nativeConfirm=window.confirm.bind(window),nativeAlert=window.alert.bind(window),nativePrompt=window.prompt.bind(window);
 window.confirm=text=>nativeConfirm(translate(text));window.alert=text=>nativeAlert(translate(text));window.prompt=(text,value)=>nativePrompt(translate(text),value);
 window.AppI18n.ready=setLanguage(language);
})();
