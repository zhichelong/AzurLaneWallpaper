window.createSpinePanel=({state,esc,send,render,groupContext})=>{
 let current=null,selected=null,preview=null,requestId=0,query='',kind='slots',page=0,wireframe=false,solo=false,locate=false,sort='index',direction='asc',pagesCount=1;const thumbs=new Map();const undo=[],redo=[];let pending=false,previewTimer;
 const $=s=>document.querySelector(s),layers=()=>state.inventory?.spineLayers||[];
 function sync(){const id=state.library?.currentId;if(id!==current){current=id;pending=false;clearTimeout(previewTimer);selected=null;preview=null;solo=false;locate=false;query='';page=0;thumbs.clear();undo.length=redo.length=0;}}
 const nameOrder=new Intl.Collator('zh',{numeric:true});
 function rows(){
  const list=kind==='layers'?layers().map(layer=>({...layer,triangleCount:layer.slots.reduce((count,slot)=>count+slot.triangleCount,0)})):
    layers().flatMap(layer=>layer.slots.filter(slot=>slot.drawable).map(slot=>({...slot,parentName:layer.name})));
  const search=query.toLowerCase();
  const matches=search?list.filter(row=>[row.id,row.name,row.attachment,row.parentName].join(' ').toLowerCase().includes(search)):list;
  if(sort==='index')return direction==='desc'?matches.reverse():matches;
  const analysis=sort==='score'?state.layerAnalysis?.overlap?.rows:sort==='pixels'?state.layerAnalysis?.pixels?.rows:null;
  const scores=new Map(analysis?.map(row=>[row.id,sort==='score'?row.score:row.pixels]));
  const order=direction==='desc'?-1:1;
  const compare=(a,b)=>sort==='name'?nameOrder.compare(a.name,b.name):sort==='triangles'?a.triangleCount-b.triangleCount:
    (scores.get(a.id)??-1)-(scores.get(b.id)??-1);
  return matches.sort((a,b)=>order*compare(a,b)||a.id.localeCompare(b.id));
 }
 function request(force=false){
  if(!selected||!$('#spinePreview')||pending&&!force)return;
  const missing=rows().slice(page*30,(page+1)*30).filter(e=>!thumbs.has(e.id)).slice(0,3).map(e=>e.id);
  if(!force&&preview?.id===selected&&!missing.length)return;
  pending=true;clearTimeout(previewTimer);
  const sequence=++requestId;
  send('spine.preview',{id:selected,requestId:sequence,wireframe,reveal:true,rows:missing,thumbnailOnly:!force&&preview?.id===selected});
  previewTimer=setTimeout(()=>{if(requestId===sequence)pending=false;},5000);
 }
 function edit(id,opacity,remember=true){const entry=layers().flatMap(l=>[l,...l.slots]).find(e=>e.id===id);if(!entry)return;if(remember){undo.push({id,before:entry.opacity,after:opacity});redo.length=0;}entry.opacity=opacity;send('spine.layer',{id,opacity});}
 function changeSelection(id){selected=id;preview=null;pending=false;if(solo||locate)send('spine.inspect',{id,solo,locate});render(true);}
 function html(){sync();if(state.spineGroupInspect){const m=state.spineGroupInspect;kind=m.kind==='spineSkeletons'?'layers':'slots';query=m.id;selected=m.id;page=0;preview=null;state.spineGroupInspect=null;}const list=rows(),pages=Math.max(1,Math.ceil(list.length/30));pagesCount=pages;page=Math.min(page,pages-1);if(!list.some(e=>e.id===selected))selected=list[0]?.id;const e=list.find(entry=>entry.id===selected);return `<header class="page-head"><h1>动态壁纸图层</h1><p>查看骨骼层及实际绘制槽位，调整显示与透明度。更改保存到当前壁纸。</p></header><div class="layer-browser-toolbar spine-layer-toolbar"><select id="spineLayerKind" class="select-control"><option value="slots" ${kind==='slots'?'selected':''}>绘制槽位 / 网格</option><option value="layers" ${kind==='layers'?'selected':''}>骨骼层 / 场景图片</option></select><input id="spineLayerSearch" class="text-control" placeholder="搜索图层、槽位或附件" value="${esc(query)}"><select id="spineLayerSort" class="select-control">${[['index','默认排序'],['name','名称'],['triangles','三角形数量'],...(state.layerAnalysis?.overlap?[['score','重合分数']]:[]),...(state.layerAnalysis?.pixels?[['pixels','可见像素数量']]:[])].map(([id,label])=>`<option value="${id}" ${sort===id?'selected':''}>${label}</option>`).join('')}</select><button id="spineLayerDirection" class="resource-icon" title="切换正序/倒序" aria-label="切换图层排序方向">${direction==='asc'?'↑':'↓'}</button><button id="openLayerAnalysis" class="subtle-button">背景识别 / 计算排序</button><button id="spineUndo" class="subtle-button" ${undo.length?'':'disabled'}>撤销</button><button id="spineRedo" class="subtle-button" ${redo.length?'':'disabled'}>重做</button><button id="spineResetAll" class="subtle-button">恢复所有图层</button></div><div class="layer-workspace"><div class="layer-list-column">${list.slice(page*30,(page+1)*30).map(e=>`<article class="layer-browser-row ${e.id===selected?'selected':''}"><button class="layer-item-select" data-spine-select="${esc(e.id)}"><span class="layer-thumb" data-spine-thumb="${esc(e.id)}">${thumbs.has(e.id)?`<img src="${thumbs.get(e.id)}" alt="槽位缩略图">`:'预览'}</span><span><strong>${kind==='slots'?'#'+e.exportIndex+' · ':''}${esc(e.name)}</strong><small>${kind==='layers'?(e.kind==='image'?'<span>外部场景图片</span> · <span data-i18n-ignore>'+esc(e.file)+'</span>':'<span data-i18n-ignore>'+esc(AppI18n.format('{count} 个槽位',{count:e.slotCount}))+'</span>'):'<span data-i18n-ignore>'+esc(e.attachment)+'</span> · <span data-i18n-ignore>'+esc(AppI18n.format('{count} 个三角形',{count:e.triangleCount}))+'</span>'}</small></span></button><label><input type="checkbox" data-spine-visible="${esc(e.id)}" ${e.opacity>0?'checked':''}> 显示</label></article>`).join('')}${LibraryUi.pager('spine',page,pages,list.length)}</div><aside class="layer-preview-pane"><h2>${esc(e?.name||'选择图层')}</h2><div class="layer-preview-canvas" id="spinePreview">${preview?.image?`<img src="${preview.image}" alt="动态壁纸独立图层预览">`:'正在生成预览…'}</div>${e?`<p class="setting-desc">${kind==='layers'?(e.kind==='image'?'外部场景图片':'骨骼层'):esc(e.parentName)+' · '+e.vertexCount+' 顶点 / '+e.triangleCount+' 三角形'}</p><label class="layer-control-label">透明度 <output for="spineOpacity" id="spineOpacityValue">${Math.round(e.opacity*100)}%</output><input id="spineOpacity" data-range-unit="%" data-range-scale="100" data-range-decimals="0" type="range" min="0" max="1" step=".01" value="${e.opacity}"></label><div class="layer-preview-controls"><button id="spineReset" class="subtle-button">恢复此项</button><button id="spineSolo" class="subtle-button" aria-pressed="${solo}">${solo?'退出单独查看':'单独查看'}</button><button id="spineLocate" class="subtle-button" aria-pressed="${locate}">${locate?'取消定位':'在角色画面定位'}</button><button id="spineRefresh" class="subtle-button">刷新预览</button></div><label><input type="checkbox" id="spineWireframe" ${wireframe?'checked':''}> 预览三角网格</label><h3>整图位置</h3><div id="spineContext" class="layer-context-canvas">${preview?.context?`<img src="${preview.context}" alt="整图位置">`:''}</div>`:''}</aside></div>`;}
 function bind(){
  $('#spineLayerKind')?.addEventListener('change',e=>{kind=e.target.value;selected=null;preview=null;page=0;render(true);});$('#spineLayerSearch')?.addEventListener('change',e=>{query=e.target.value;page=0;render(true);});
  document.querySelectorAll('[data-spine-select]').forEach(b=>{b.onclick=()=>changeSelection(b.dataset.spineSelect);b.oncontextmenu=e=>groupContext(e,{kind:kind==='layers'?'spineSkeletons':'spineSlots',id:b.dataset.spineSelect});});document.querySelectorAll('[data-spine-visible]').forEach(b=>b.onchange=()=>{edit(b.dataset.spineVisible,b.checked?1:0);render(true);});
$('#spineOpacity')?.addEventListener('change',e=>{edit(selected,Number(e.target.value));render(true);});
  $('#spineReset')?.addEventListener('click',()=>{edit(selected,1);render(true);});$('#spineResetAll')?.addEventListener('click',()=>{undo.length=redo.length=0;solo=false;locate=false;send('spine.layers.reset');render(true);});
  $('#spineSolo')?.addEventListener('click',()=>{solo=!solo;send('spine.inspect',{id:selected,solo,locate});render(true);});$('#spineLocate')?.addEventListener('click',()=>{locate=!locate;send('spine.inspect',{id:selected,solo,locate});render(true);});$('#spineRefresh')?.addEventListener('click',()=>request(true));$('#spineWireframe')?.addEventListener('change',e=>{wireframe=e.target.checked;request(true);});
  LibraryUi.bindPager('spine',page,pagesCount,n=>{page=n;render(true);});
  $('#spineLayerSort')?.addEventListener('change',e=>{sort=e.target.value;page=0;render(true);});$('#spineLayerDirection')?.addEventListener('click',()=>{direction=direction==='asc'?'desc':'asc';page=0;render(true);});
  $('#spineUndo')?.addEventListener('click',()=>{const e=undo.pop();if(e){redo.push(e);edit(e.id,e.before,false);render(true);}});$('#spineRedo')?.addEventListener('click',()=>{const e=redo.pop();if(e){undo.push(e);edit(e.id,e.after,false);render(true);}});request();
 }
 function receive(message){
  if(message.wallpaperId!==current||message.id!==selected||message.requestId!==requestId)return;
  pending=false;clearTimeout(previewTimer);
  if(message.image)preview=message;
  const images=message.thumbs||{};
  for(const [id,image]of Object.entries(images)){
   thumbs.set(id,image);
   if(thumbs.size>90)thumbs.delete(thumbs.keys().next().value);
  }
  document.querySelectorAll('[data-spine-thumb]').forEach(element=>{
   const image=images[element.dataset.spineThumb];
   if(image)element.innerHTML=`<img src="${image}" alt="槽位缩略图">`;
  });
  for(const [selector,key]of [['#spinePreview','image'],['#spineContext','context']]){
   const element=$(selector);
   if(element&&message[key])element.innerHTML=`<img src="${message[key]}" alt="动态壁纸图层预览">`;
  }
  if($('#spinePreview')&&rows().slice(page*30,(page+1)*30).some(row=>!thumbs.has(row.id)))setTimeout(()=>request(),120);
 }
 function leave(){pending=false;requestId++;clearTimeout(previewTimer);send('spine.preview.cancel');if(solo||locate){solo=false;locate=false;send('spine.inspect',{});}}
 return {render:html,bind,receive,leave};
};
