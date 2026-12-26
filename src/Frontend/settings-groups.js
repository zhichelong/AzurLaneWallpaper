window.createLayerGroups=({state,esc,send,currentItem,render})=>{
 let selected=null;
 const $=s=>document.querySelector(s);
 const groups=()=>currentItem()?.layerGroups||[];
 function save(list){const item=currentItem();if(!item)return;item.layerGroups=list;send('library.layerGroups',{id:item.id,groups:list});render(true);}
 function dialog(title,value,done){
  const box=document.createElement('dialog');box.className='note-dialog';box.innerHTML=`<form method="dialog"><h3>${esc(title)}</h3><input id="groupName" class="text-control" maxlength="120" value="${esc(value)}" required aria-label="组名称"><div class="library-toolbar"><button value="cancel" class="subtle-button" formnovalidate>取消</button><button value="save" class="primary-button">保存</button></div></form>`;
  document.body.append(box);box.addEventListener('close',()=>{if(box.returnValue==='save'){const name=box.querySelector('input').value.trim();if(name)done(name);}box.remove();});box.showModal();box.querySelector('input').focus();
 }
 function create(member){dialog('创建新组','',name=>{const id=crypto.randomUUID();selected=id;save([...groups(),{id,name,members:member?[member]:[]}]);});}
 function add(groupId,member){const list=structuredClone(groups()),group=list.find(g=>g.id===groupId);if(!group)return;if(!group.members.some(m=>m.kind===member.kind&&m.id===member.id))group.members.push(member);save(list);}
 function context(event,member){
  event.preventDefault();document.querySelector('.layer-group-menu')?.remove();
  const menu=document.createElement('div');menu.className='animation-context-menu layer-group-menu';menu.setAttribute('role','menu');
  const item=(label,run,name=null)=>{const b=document.createElement('button');b.className='subtle-button';b.textContent=label;if(name!==null){const span=document.createElement('span');span.dataset.i18nIgnore='';span.textContent=name;b.append(span);}b.setAttribute('role','menuitem');b.onclick=()=>{menu.remove();run();};menu.append(b);};
  window.__ALW_BLACK_MASK_CONTEXT__?.(menu,member);
  if(currentItem()?.kind!=='picture'){
   item('创建新组并添加',()=>create(member));
   for(const group of groups())item('添加进组：',()=>add(group.id,member),group.name);
  }
  document.body.append(menu);menu.style.left=Math.max(4,Math.min(event.clientX,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(4,Math.min(event.clientY,innerHeight-menu.offsetHeight-8))+'px';
  menu.addEventListener('keydown',e=>{if(e.key==='Escape')menu.remove();});menu.querySelector('button').focus();
  const dismiss=e=>{if(!menu.contains(e.target)){menu.remove();document.removeEventListener('pointerdown',dismiss);}};document.addEventListener('pointerdown',dismiss);
 }
 function entries(kind){return kind==='spineSkeletons'?state.inventory?.spineLayers||[]:kind==='spineSlots'?(state.inventory?.spineLayers||[]).flatMap(l=>l.slots):state.inventory?.[kind]||[];}
 const label=kind=>({parts:'部件',drawables:'网格',spineSlots:'绘制槽位',spineSkeletons:'骨骼层'})[kind]||kind;
 function validMembers(group){return group.members.filter(m=>entries(m.kind).some(e=>e.id===m.id));}
 function groupValue(group){const values=validMembers(group).map(m=>{const e=entries(m.kind).find(e=>e.id===m.id);return m.kind==='spineSlots'||m.kind==='spineSkeletons'?e.opacity??1:e.override??1;});return values.length?values.reduce((a,b)=>a+b,0)/values.length:1;}
 function groupEdit(group,opacity){send(currentItem()?.kind==='spine'?'spine.batch':'layer.batch',{members:validMembers(group),opacity});}
 function page(){
  if(!groups().some(g=>g.id===selected))selected=groups()[0]?.id||null;
  const group=groups().find(g=>g.id===selected);
  return `<header class="page-head"><h1>组</h1><p>按当前壁纸自建分类，可混合放入当前对象的图层和网格。组只保存分类与成员引用，不修改原始资源。</p></header><div class="library-toolbar"><button id="newLayerGroup" class="primary-button">创建组</button></div>
   <div class="layer-groups-workspace"><nav class="layer-group-list">${groups().map(g=>`<button data-group-select="${esc(g.id)}" class="subtle-button" aria-pressed="${g.id===selected}">📁 <span data-i18n-ignore>${esc(g.name)}</span> <small>${g.members.length} 项</small></button>`).join('')||'<p>还没有组。在“调整”页右键网格或部件即可创建并添加。</p>'}</nav>
   <section class="settings-group layer-group-detail">${group?`<div class="group-head"><h2 data-i18n-ignore>${esc(group.name)}</h2><p>${group.members.length} 个成员 · ${validMembers(group).length} 个仍存在</p></div><div class="library-toolbar"><button id="renameLayerGroup" class="subtle-button">重命名</button><button id="deleteLayerGroup" class="subtle-button">删除组</button><button id="showLayerGroup" class="subtle-button">显示整组</button><button id="hideLayerGroup" class="subtle-button">隐藏整组</button><button id="resetLayerGroup" class="subtle-button">恢复整组</button></div><label class="layer-control-label">整组透明度 <output for="groupOpacity" id="groupOpacityValue">${Math.round(groupValue(group)*100)}%</output><input id="groupOpacity" data-range-unit="%" data-range-scale="100" data-range-decimals="0" type="range" min="0" max="1" step=".05" value="${groupValue(group)}"></label>
    <div class="scroll-list">${group.members.map((m,index)=>{const entry=entries(m.kind).find(e=>e.id===m.id);return `<div class="layer-group-member"><span>${label(m.kind)} · ${esc(entry?.name||m.id)}<small>${esc(m.id)}${entry?'':' · 资源已不存在'}</small></span><button data-group-inspect="${index}" class="subtle-button" ${entry?'':'disabled'}>预览 / 调整</button><button data-group-remove="${index}" class="subtle-button">移出组</button></div>`;}).join('')||'<p>在“调整”页右键对象，选择添加进本组。</p>'}</div>`:'<div class="group-head"><h2>自定义图层分类</h2><p>例如创建“场景”“角色”“装饰”，再右键添加对象。</p></div>'}</section></div>`;
 }
 function bind(){
  $('#newLayerGroup')?.addEventListener('click',()=>create());
  document.querySelectorAll('[data-group-select]').forEach(b=>b.onclick=()=>{selected=b.dataset.groupSelect;render(true);});
  const group=groups().find(g=>g.id===selected);if(!group)return;
  $('#renameLayerGroup')?.addEventListener('click',()=>dialog('重命名组',group.name,name=>save(groups().map(g=>g.id===selected?{...g,name}:g))));
  $('#deleteLayerGroup')?.addEventListener('click',()=>{if(confirm('删除此组的分类和成员引用？原始模型、对象和透明度设置都会保留。'))save(groups().filter(g=>g.id!==selected));});
  $('#showLayerGroup')?.addEventListener('click',()=>groupEdit(group,1));$('#hideLayerGroup')?.addEventListener('click',()=>groupEdit(group,0));$('#resetLayerGroup')?.addEventListener('click',()=>groupEdit(group,null));
  $('#groupOpacity')?.addEventListener('change',e=>groupEdit(group,Number(e.target.value)));
  document.querySelectorAll('[data-group-remove]').forEach(b=>b.onclick=()=>save(groups().map(g=>g.id===selected?{...g,members:g.members.filter((_,i)=>i!==Number(b.dataset.groupRemove))}:g)));
  document.querySelectorAll('[data-group-inspect]').forEach(b=>b.onclick=()=>{const member=group.members[Number(b.dataset.groupInspect)];state.tabId='adjust';if(currentItem()?.kind==='spine'){state.spineGroupInspect=member;render(true);return;}state.layerKind=member.kind;state.layerQuery=member.id;state.layerPage=0;state.layerOnScreen=false;state.layerOnlyEdited=false;render(true);});
 }
 return {render:page,bind,context};
};
