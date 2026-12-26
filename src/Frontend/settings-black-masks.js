window.createBlackMaskPanel=({state,currentItem,send,esc,pageHead,group,row,toggle,render,showToast})=>{
 const reports=new Map();
 let selected=null,preview=null,previewItem=null,request=0,pending=null;
 const current=()=>reports.get(currentItem()?.id);
 const manual=()=>state.runtime?.settings?.blackMasks||currentItem()?.preferences?.blackMasks||{};
 const mark=value=>send('blackMasks.mark',{itemId:currentItem()?.id,...value});
 const flatten=()=>currentItem()?.kind==='picture'?(state.inventory?.pictureLayers||[]):currentItem()?.kind==='spine'?(state.inventory?.spineLayers||[]).flatMap(layer=>[layer,...layer.slots]):state.inventory?.drawables||[];
 function decorate(){
  for(const button of document.querySelectorAll('[data-layer-select],[data-spine-select],[data-picture-layer]')){
   const id=button.dataset.layerSelect||button.dataset.spineSelect||button.dataset.pictureLayer;
   const labelled=Object.hasOwn(manual(),id)||current()?.rows?.some(row=>row.id===id);
   let badge=button.querySelector('.black-mask-badge');
   if(labelled&&!badge){badge=document.createElement('span');badge.className='black-mask-badge';badge.textContent=AppI18n.translate('黑幕');button.querySelector('strong')?.append(badge);}
   if(!labelled)badge?.remove();
  }
 }
 function contextItem(menu,member){
  if(!['drawables','spineSlots','spineSkeletons','pictureLayers'].includes(member.kind))return;
  const entry=flatten().find(row=>row.id===member.id);
  const marked=Object.hasOwn(manual(),member.id);
  const button=document.createElement('button');button.className='subtle-button';button.setAttribute('role','menuitem');
  button.textContent=AppI18n.translate(marked?'取消手动黑幕标记':'标记为黑幕');
  button.onclick=()=>{menu.remove();mark({id:member.id,name:entry?.name||member.id,kind:member.kind,mark:!marked});};
  menu.append(button);
 }
 function page(){
  if(previewItem!==currentItem()?.id){previewItem=currentItem()?.id;selected=null;preview=null;pending=null;}
  const report=current(),auto=report?.rows?.filter(row=>row.automatic)||[],user=Object.entries(manual()).map(([id,row])=>({id,...row}));
  const entries=[...auto,...user];
  if(!entries.some(row=>row.id===selected))selected=entries[0]?.id;
  const chosen=entries.find(row=>row.id===selected);
  const list=(entries,automatic)=>entries.map(entry=>`<article class="black-mask-row"><button class="layer-item-select" data-black-select="${esc(entry.id)}"><span><strong data-i18n-ignore>${esc(entry.name||entry.id)}</strong><small data-i18n-ignore>${esc(entry.id)}</small></span></button><button class="subtle-button" data-black-preview="${esc(entry.id)}" data-black-kind="${esc(entry.kind)}">调整</button>${!automatic?`<button class="subtle-button" data-black-remove="${esc(entry.id)}">取消标记</button>`:''}</article>`).join('')||'<p class="setting-desc">暂无黑幕贴图</p>';
  return pageHead('黑幕','自动识别近黑且轮廓为矩形的贴图。也可在贴图上右键手动标记。')+
   group('显示',[row('隐藏黑幕','只影响画面与导出，手动标记和普通图层调整独立保存。',toggle('hideBlackMasks',state.runtime?.settings?.hideBlackMasks===true)),
    `<button id="scanBlackMasks" class="subtle-button" ${report?.busy?'disabled':''}>${report?.busy?'正在检测…':'重新检测当前贴图'}</button><p class="setting-desc" role="status">${report?.error?esc(report.error):report?.busy?'正在逐像素检测黑幕…':''}</p>`])+
   `<div class="layer-workspace"><div>${group('程序检测',list(auto,true))}${group('用户标记',list(user,false))}</div><aside class="layer-preview-pane"><h2 data-i18n-ignore>${esc(chosen?.name||'')}</h2><div class="layer-preview-canvas" id="blackMaskPreview">${preview?.id===selected&&preview?.image?`<img src="${preview.image}" alt="黑幕贴图预览">`:'选择黑幕贴图查看预览'}</div></aside></div>`;
 }
 function bind(){
  document.querySelector('#hideBlackMasks')?.addEventListener('change',event=>send('set.hideBlackMasks',event.target.checked));
  if(state.menuId==='texture'&&state.tabId==='blackMasks'){
   document.querySelector('#scanBlackMasks').onclick=()=>send('blackMasks.scan');
   document.querySelectorAll('[data-black-select]').forEach(button=>button.onclick=()=>{selected=button.dataset.blackSelect;preview=null;pending=null;render(true);});
   document.querySelectorAll('[data-black-remove]').forEach(button=>button.onclick=()=>mark({id:button.dataset.blackRemove,mark:false}));
   document.querySelectorAll('[data-black-preview]').forEach(button=>button.onclick=()=>{
    const id=button.dataset.blackPreview,kind=button.dataset.blackKind;state.tabId='adjust';
    if(currentItem()?.kind==='picture')state.picturePickSelection=id;
    else if(currentItem()?.kind==='spine')state.spineGroupInspect={id,kind};
    else {state.layerKind='drawables';state.layerQuery=id;state.layerPage=0;}
    render(true);
   });
   if(!current())send('blackMasks.scan');
   if(selected&&preview?.id!==selected&&pending!==selected){
    pending=selected;
    const id=++request;
    send(currentItem()?.kind==='picture'?'picture.preview':currentItem()?.kind==='spine'?'spine.preview':'layer.preview',
     {id:selected,kind:'drawables',requestId:id,reveal:true,rows:[]});
   }
  }
  decorate();
 }
 function receive(message){
  if(['layer.preview','picture.preview','spine.preview'].includes(message.type)&&state.menuId==='texture'&&state.tabId==='blackMasks'&&message.wallpaperId===currentItem()?.id&&message.id===selected){
   preview=message;pending=null;
   const box=document.querySelector('#blackMaskPreview');if(box&&message.image)box.innerHTML=`<img src="${message.image}" alt="黑幕贴图预览">`;
   return true;
  }
  if(message.type!=='blackMasks.state')return false;
  reports.set(message.itemId,message);
  if(message.itemId===currentItem()?.id){
   const own=Object.fromEntries([...(message.rows||[]),...(message.missing||[])].filter(row=>row.manual).map(row=>[row.id,{name:row.name,kind:row.kind}]));
   if(state.runtime?.settings){state.runtime.settings.blackMasks=own;state.runtime.settings.hideBlackMasks=message.enabled;}
   if(state.menuId==='texture'&&state.tabId==='blackMasks')render(true);else decorate();
  }
  return true;
 }
 return {render:page,bind,receive,contextItem,decorate};
};
