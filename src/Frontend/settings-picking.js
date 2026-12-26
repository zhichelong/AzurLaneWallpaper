window.createPickingPanel=({state,send,esc,currentItem,render})=>{
 let request=null,active=false,result=null,source=null,selected=-1,scrollTop=0;
 let compact=localStorage.getItem('alw.layerPickCompact')==='true';
 const sync=()=>{const id=currentItem()?.id;if(source!==id){source=id;request=null;active=false;result=null;selected=-1;scrollTop=0;}};
 function html(){
  sync();
  const rows=result?.items.map((item,n)=>`<button class="subtle-button" data-pick-result="${n}" aria-pressed="${n===selected}"><span data-i18n-ignore>${esc(item.name||item.id)}</span>${compact?'':`<small data-i18n-ignore>${esc(item.id)}${item.parent?' · '+esc(item.parent):''}</small>`}</button>`).join('');
  return `<section class="layer-picker"><div><button id="startLayerPick" class="${active?'primary-button':'subtle-button'}" ${!currentItem()?.valid?'disabled':''}>${active?'取消寻找':'点击寻找贴图'}</button><label><input id="layerPickCompact" type="checkbox" ${compact?'checked':''}> 简略</label><span>在主要画面点击一个点，列出重叠贴图。</span></div>${result?`<div class="layer-pick-results" id="layerPickResults" ${compact?'data-compact':''}><strong data-i18n-ignore>${esc(AppI18n.format('找到 {count} 个重叠对象',{count:result.items.length}))}</strong>${result.error?`<p>${esc(result.error)}</p>`:''}${rows||'<p>该点没有可见贴图，请换一个位置。</p>'}</div>`:''}</section>`;
 }
 function bind(){
  const list=document.querySelector('#layerPickResults');
  if(list){list.scrollTop=scrollTop;list.onscroll=()=>{scrollTop=list.scrollTop;};}
  document.querySelector('#layerPickCompact')?.addEventListener('change',event=>{
   compact=event.target.checked;localStorage.setItem('alw.layerPickCompact',String(compact));render(true);
  });
  document.querySelector('#startLayerPick')?.addEventListener('click',()=>{request=crypto.randomUUID();active=!active;send('layer.pick',{request,enabled:active});render(true);});
  list?.querySelectorAll('[data-pick-result]').forEach(button=>button.onclick=()=>{
   selected=Number(button.dataset.pickResult);
   scrollTop=list.scrollTop;
   const item=result.items[selected];
   if(item.kind==='drawables'){state.layerPickSelection=item;state.layerKind='drawables';state.layerQuery=item.id;state.layerOnlyEdited=false;state.layerOnScreen=false;state.layerParent=null;state.layerPage=0;}
   else if(item.kind==='pictureLayers')state.picturePickSelection=item.id;
   else state.spineGroupInspect={kind:'spineSlots',id:item.id};
   render(true);
   document.querySelector(`[data-pick-result="${selected}"]`)?.focus({preventScroll:true});
  });
 }
 function receive(m){if(!m.type?.startsWith('layer.pick.'))return false;sync();if(m.wallpaperId!==source||m.request!==request)return true;if(m.type==='layer.pick.state')active=m.active;if(m.type==='layer.pick.result'){active=false;result=m;selected=-1;scrollTop=0;}if(state.menuId==='texture'&&state.tabId==='adjust')render(true);return true;}
 function cancel(){if(active){active=false;send('layer.pick',{enabled:false,request});}}
 return {html,bind,receive,cancel};
};
