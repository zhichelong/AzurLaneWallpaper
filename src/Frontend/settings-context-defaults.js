window.createDefaultContext=({state,currentItem,send,showToast,onlineLibrary,render})=>{
 const view={hideBlackMasks:'hideBlackMasks',chkGuide:'guide',scale:'scale',fit:'fit',fps:'fps',wheelZoom:'wheelZoom',dragPan:'dragPan',magnificationInterpolation:'magnificationInterpolation',spineEffects:'spineEffects',chkFollow:'mouseFollow',chkClick:'click',chkAuto:'idleChatter',chkOptimizeGuide:'optimizeGuide',playbackSpeed:'playbackSpeed',idleInterval:'idleInterval',voiceEnabled:'voiceEnabled',voiceVolume:'voiceVolume',chkSubtitle:'subtitles',subtitleLanguage:'subtitleLanguage',subtitleSize:'subtitleSize',subtitleFont:'subtitleFont'};
 const global={videoKeepEntrance:'videoKeepEntrance',librarySort:'librarySort',onlineSort:'librarySort',onlineGroup:'libraryGroup',onlineEdition:'libraryEdition',onlineServer:'downloads.server',videoFps:'videoFps',videoCodec:'videoCodec',videoResolution:'videoResolution',videoQuality:'videoQuality',videoBitrateMbps:'videoBitrateMbps',videoRateMode:'videoRateMode',videoPreset:'videoPreset',videoAudio:'videoAudio',videoLayerEffects:'videoLayerEffects',videoApplyCurrentState:'videoCurrentState',exportResolution:'imageResolution',pictureExportResolution:'imageResolution',pictureExportFormat:'pictureFormat',pictureExportQuality:'pictureQuality',pictureExportCompression:'pictureCompression',pictureExportLossless:'pictureLossless',imageOutputDirectory:'imageDirectory',videoOutputDirectory:'videoDirectory',spineBoundsMode:'spineBoundsMode'};
 let close=null;
 function binding(input){
  const kind=currentItem()?.kind;
  const background={backgroundMode:'mode',backgroundColor:'color',backgroundColor2:'color2',sceneBlur:'blur',sceneBrightness:'brightness'};
  if(background[input.id]&&kind)return {path:['views',kind,'background'],field:background[input.id],scale:1};
  if(view[input.id]&&kind)return {path:['views',kind,view[input.id]],scale:input.id==='voiceVolume'?100:1};
  if(input.id==='librarySort'&&state.menuId==='wallpaper'&&state.tabId==='favorites')return {path:['favoriteSort'],scale:1};
  if(global[input.id])return {path:global[input.id].split('.'),scale:1};
  const video=!!document.querySelector('#objectExportAnimation'),dialogFields={objectExportKeepEntrance:'videoKeepEntrance',objectExportCodec:'videoCodec',objectExportFps:'videoFps',objectExportQuality:'videoQuality',objectExportPreset:'videoPreset',objectExportEffects:'videoLayerEffects',objectExportCurrentState:'videoCurrentState',objectExportAudio:'videoAudio',objectExportImageQuality:'pictureQuality',objectExportLossless:'pictureLossless',objectExportFormat:'pictureFormat',objectExportResolution:video?'videoResolution':'imageResolution',objectExportDirectory:video?'videoDirectory':'imageDirectory'};
  return dialogFields[input.id]?{path:[dialogFields[input.id]],scale:1}:null;
 }
 function sortHelp(option){
  const dialog=document.createElement('dialog');
  dialog.className='download-dialog sort-help-dialog';
  dialog.innerHTML='<header><h2>排序帮助</h2><button type="button" class="resource-icon" aria-label="关闭">×</button></header><div class="download-content"><h3></h3><p></p></div>';
  dialog.querySelector('h3').textContent=option.textContent;
  dialog.querySelector('p').textContent=WallpaperPolicy.sortHelp[option.value];
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
 }
 document.addEventListener('contextmenu',event=>{
  const target=event.target, row=target.closest('.setting-row,.object-export-fields label');
  const choice=target.closest('[data-library-choice]')?.querySelector('input');
  const menuControl=target.closest('.library-filter-menu')?.querySelector('select[hidden],input[data-online-ownership]');
  const direction=target.closest('#onlineDirection,#librarySortDirection');
  const input=target.closest('input,select')||target.closest('label')?.querySelector('input,select')||row?.querySelector('input,select')||menuControl;
  if((!input&&!direction)||input?.disabled||!state.defaults)return;
  const control=choice?document.getElementById(choice.name):input;
  const sort=control?.id==='onlineSort'||control?.id==='librarySort';
  const ownership=input?.matches('[data-online-ownership]');
  const scope=input?.dataset.onlineRandom||input?.dataset.libraryRandom;
  const map=direction?{path:['sortDirection'],scale:1}:ownership?{path:['libraryOwnership'],scale:1}:scope?{path:[scope==='groups'?'librarySortGroups':'librarySortItems'],scale:1}:binding(control);
  if(!map)return;
  const label=control?.tagName==='SELECT'?Array.from(control.options).find(option=>option.value===(choice?.value||control.value)):null;
  const selected=()=>direction?(direction.id==='onlineDirection'?onlineLibrary.direction:state.sortDirection):
   ownership?(target.closest('label')?input.value:onlineLibrary.ownership):choice?choice.value:
   input.type==='checkbox'?input.checked:input.type==='range'||input.type==='number'?Number(input.value)/map.scale:input.value;
  const canSave=!(sort&&['count','palette'].includes(selected()));
  if(!canSave&&!label)return;
  event.preventDefault();event.stopPropagation();close?.();
  const menu=document.createElement('div');menu.className='resource-context-menu default-context-menu';menu.setAttribute('role','menu');
  const add=(text,action)=>{const b=document.createElement('button');b.textContent=text;b.setAttribute('role','menuitem');b.onclick=()=>{close();action()};menu.append(b);};
  const saved=()=>{const v=map.path.reduce((o,k)=>o?.[k],state.defaults);return map.field?v?.[map.field]:v;};
  const display=v=>{
   if(map.path[0]==='favoriteSort'&&v==='inherit')return '跟随壁纸列表排序';
   if(typeof v==='boolean')return window.AppI18n?.translate(v?'开':'关')||(v?'开':'关');
   if(v==null)return '未设置';
   if(direction)return v==='desc'?'倒序':'正序';
   if(ownership)return {all:'全部',owned:'已拥有',unowned:'未拥有'}[v]||v;
   if(control?.tagName==='SELECT')return Array.from(control.options).find(o=>o.value===String(v))?.textContent||String(v);
   return String(typeof v==='number'?v*map.scale:v);
  };
  if(sort&&label&&WallpaperPolicy.sortHelp[label.value])add('帮助',()=>sortHelp(label));
  if(canSave)add('保存为默认：当前默认（'+display(saved())+'）',()=>{
   const value=control?.id==='onlineServer'&&selected()==='default'?saved():selected();
   send('defaults.quick',{path:map.path,value:map.field?{...(map.path.reduce((o,k)=>o?.[k],state.defaults)||{}),...(state.runtime?.settings?.background||{}),[map.field]:value,image:undefined}:value});
   showToast('正在保存默认值');
  });
  add('从默认中加载',()=>{
   const v=saved();if(v===undefined)return;
   if(map.path[0]==='favoriteSort'&&v==='inherit'){
    state.favoriteSort=null;localStorage.removeItem('alw.favorites.sort');state.libraryPage=0;render(true);return;
   }
   if(direction){
    if(direction.id==='onlineDirection')onlineLibrary.direction=v;else state.sortDirection=v;
    render(true);return;
   }
   if(ownership){onlineLibrary.ownership=v;onlineLibrary.page=0;render(true);return;}
   if(control?.id==='onlineServer'){onlineLibrary.serverOverride=null;render(true);return;}
   if(control.type==='checkbox')control.checked=Boolean(v);else control.value=typeof v==='number'?v*map.scale:v;
   control.dispatchEvent(new Event('input',{bubbles:true}));control.dispatchEvent(new Event('change',{bubbles:true}));
  });
  add('复制当前值',()=>navigator.clipboard.writeText(String(selected())).then(()=>showToast('已复制')).catch(error=>showToast(String(error))));
  (target.closest('dialog')||document.body).append(menu);
  window.AppI18n?.apply();
  const r=menu.getBoundingClientRect(),origin=(input||direction).getBoundingClientRect(),x=Number.isFinite(event.clientX)?event.clientX:origin.left,y=Number.isFinite(event.clientY)?event.clientY:origin.bottom;
  menu.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+'px';menu.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+'px';
  const outside=e=>{if(!menu.contains(e.target))close();};
  const keys=e=>{if(e.key==='Escape')close();};
  close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);close=null;};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);menu.querySelector('button').focus({preventScroll:true});
 });
 return {decorate:()=>{document.querySelectorAll('#content input,#content select').forEach(input=>{if(!input.disabled&&binding(input)){const row=input.closest('.setting-row');if(row)row.title='右键设置默认值';}});}};
};
