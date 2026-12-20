// Settings-side layer browser. Previews are transient, overrides are object preferences.
window.createLayerBrowser=({state,esc,send,currentItem,render,groupContext})=>{
  let selected=null,preview=null,requestId=0,timer=null,solo=false,locate=false;
  const thumbs=new Map(),undo=[],redo=[];
  let wallpaper=null;
  const $=selector=>document.querySelector(selector);
  function sync(){const id=state.library?.currentId;if(id!==wallpaper){wallpaper=id;selected=null;preview=null;solo=false;locate=false;thumbs.clear();undo.length=redo.length=0;requestId++;}}
  function kind(){return state.layerKind||'drawables';}
  function entries(){return state.inventory?.[kind()]||[];}
  function chosen(){return entries().find(e=>e.id===selected);}
  function filtered(){
    const query=(state.layerQuery||'').toLowerCase();
    let rows=entries().filter(e=>(e.id+' '+(e.name||'')+' '+(currentItem()?.notes?.['layer:'+kind()+':'+e.id]||'')).toLowerCase().includes(query));
    if(state.layerOnScreen&&kind()==='drawables')rows=rows.filter(e=>e.onScreen);
    if(state.layerOnlyEdited)rows=rows.filter(e=>e.override!==undefined);
    if(state.layerParent&&kind()==='drawables')rows=rows.filter(e=>e.ancestorParts?.includes(state.layerParent)||e.parentPart===state.layerParent);
    const scores=new Map((state.layerAnalysis?.overlap?.rows||[]).map(r=>[r.id,r.score])),pixels=new Map((state.layerAnalysis?.pixels?.rows||[]).map(r=>[r.id,r.pixels]));
    rows.sort((a,b)=>state.layerSort==='score'?(scores.get(b.id)??-1)-(scores.get(a.id)??-1)||a.index-b.index:state.layerSort==='pixels'?(pixels.get(b.id)??-1)-(pixels.get(a.id)??-1)||a.index-b.index:state.layerSort==='name'?a.id.localeCompare(b.id,'en',{numeric:true}):state.layerSort==='area'?(b.area||0)-(a.area||0):a.index-b.index);
    return rows;
  }
  function value(e){return e.override??(kind()==='parts'?e.opacity:1)??1;}
  function setOverride(type,id,opacity,remember=true){
    const entry=(state.inventory?.[type]||[]).find(e=>e.id===id);if(!entry)return;
    if(remember){undo.push({kind:type,id,before:entry.override??null,after:opacity});redo.length=0;}
    entry.override=opacity===null?undefined:opacity;
    send('layer.edit',{kind:type,id,opacity});schedule();
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(request,180);}
  function request(){
    if(state.menuId!=='texture'||!selected)return;
    const rows=Array.from(document.querySelectorAll('[data-layer-select]')).map(b=>b.dataset.layerSelect);
    send('layer.preview',{kind:kind(),id:selected,requestId:++requestId,reveal:state.layerReveal!==false,wireframe:Boolean(state.layerWireframe),rows});
  }
  function previewHtml(){
    const entry=chosen();
    if(!entry)return '<p class="setting-desc">选择左侧部件或网格，查看独立预览及整图位置。</p>';
    return `<div class="layer-preview-title"><h2>${esc(entry.name||entry.id)}</h2><span>#${entry.index}</span></div><p class="library-path">${esc(entry.id)}</p>
      <div class="layer-preview-canvas">${preview?.image?`<img id="selectedLayerPreview" src="${preview.image}" alt="所选图层独立预览">`:preview?'<span>此项当前没有可展开的网格</span>':'<span>正在生成预览…</span>'}</div>
      <p class="setting-desc">${state.layerReveal!==false?'辨认模式：临时忽略所选网格透明度，保留模型裁剪。':'实际效果：包含当前动画和透明度。'} 折叠网格可能为空白。</p>
      <div class="layer-preview-controls"><label><input id="layerReveal" type="checkbox" ${state.layerReveal!==false?'checked':''}> 辨认隐藏项</label><label><input id="layerWireframe" type="checkbox" ${state.layerWireframe?'checked':''}> 三角网格</label><button id="previewRefresh" class="subtle-button">刷新预览</button></div>
      <label class="layer-control-label">${kind()==='parts'?'部件透明度':'网格透明度倍率'} <output for="selectedOpacity" id="selectedOpacityValue">${Math.round(value(entry)*100)}%</output><input id="selectedOpacity" data-range-unit="%" data-range-scale="100" data-range-decimals="0" type="range" min="0" max="1" step=".01" value="${value(entry)}"></label>
      <div class="layer-preview-controls"><button id="selectedVisibility" class="subtle-button">${value(entry)>0?'隐藏此项':'显示此项'}</button><button id="selectedReset" class="subtle-button">恢复此项</button></div>
      <div class="layer-preview-controls"><button id="layerSolo" class="subtle-button" aria-pressed="${solo}" ${kind()==='parts'&&!entry.meshCount?'disabled':''}>${solo?'退出单独查看':'单独查看'}</button><button id="layerLocate" class="subtle-button" aria-pressed="${locate}" ${kind()==='parts'&&!entry.meshCount?'disabled':''}>${locate?'取消定位':'在角色画面定位'}</button></div>
      <div class="layer-metadata">${kind()==='drawables'?`贴图 #${entry.textureIndex} · ${entry.vertexCount} 顶点 · ${entry.triangleCount} 三角形<br>父部件：${esc(entry.parentPart||'无')}<br>屏幕内：<span data-i18n-ignore>${esc(AppI18n.gameTerm('boolean',entry.onScreen?'是':'否'))}</span> · 动画透明度 ${Number(entry.opacity??1).toFixed(2)}`:`包含 ${entry.meshCount} 个网格 · 父部件 ${esc(entry.parentPart||'无')}<br><button id="partMeshes" class="subtle-button">查看此部件的网格</button>`}</div>
      <label class="layer-control-label">备注<input id="selectedLayerNote" class="text-control" value="${esc(currentItem()?.notes?.['layer:'+kind()+':'+entry.id]||'')}" placeholder="备注名称"></label>
      <h3>整图定位</h3><div class="layer-context-canvas">${preview?.context?`<img src="${preview.context}" alt="整图位置，金色框为所选项">`:'<span>等待预览</span>'}</div>`;
  }
  function page(){
    sync();if(state.layerPickSelection){selected=state.layerPickSelection.id;preview=null;state.layerPickSelection=null;}const type=kind(),rows=filtered(),pageSize=Number(state.layerPageSize)||25,pages=Math.max(1,Math.ceil(rows.length/pageSize));state.layerPage=Math.min(state.layerPage||0,pages-1);
    if(!rows.some(entry=>entry.id===selected)){selected=rows.find(entry=>type==='drawables'||entry.meshCount>0)?.id||rows[0]?.id||null;preview=null;}
    const visible=rows.slice(state.layerPage*pageSize,(state.layerPage+1)*pageSize);
    const option=(id,choices,current)=>`<select id="${id}" class="select-control">${choices.map(([v,label])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
    return `<header class="page-head"><h1>图层与网格</h1><p>查看当前姿态中的部件和网格；修改按壁纸保存，可单项恢复或全部恢复。</p></header>
      <div class="layer-browser-toolbar">${option('layerKind',[['drawables','Drawable 网格'],['parts','Part 部件']],type)}<input id="layerSearch" class="text-control" value="${esc(state.layerQuery||'')}" placeholder="搜索名称、ID 或备注" aria-label="搜索图层">
      ${option('layerSort',[['index','原始编号'],['name','名称'],['area','屏幕面积'],...(type==='drawables'&&state.layerAnalysis?.overlap?[['score','重合分数']]:[]),...(type==='drawables'&&state.layerAnalysis?.pixels?[['pixels','可见像素数量']]:[])],state.layerSort||'index')}${option('layerPageSize',[['25','每页 25'],['50','每页 50']],String(pageSize))}
      <button id="openLayerAnalysis" class="subtle-button">背景识别 / 计算排序</button><button id="refreshLayers" class="subtle-button">刷新信息</button></div>
      <div class="layer-browser-filters"><label><input id="layerOnScreen" type="checkbox" ${state.layerOnScreen?'checked':''}> 仅屏幕内网格</label><label><input id="layerOnlyEdited" type="checkbox" ${state.layerOnlyEdited?'checked':''}> 仅已调整</label><label><input id="layerHeatmap" type="checkbox" ${state.runtime?.settings?.heatmap?'checked':''}> 面积热图</label>
      <button id="layerUndo" class="subtle-button" ${undo.length?'':'disabled'}>撤销</button><button id="layerRedo" class="subtle-button" ${redo.length?'':'disabled'}>重做</button><button id="resetLayers" class="subtle-button">恢复所有调整</button></div>
      <p class="layer-diagnostic-note">原始图层编辑。网格透明度是动画透明度的倍率，不会修改资源文件；单独查看与定位只临时生效。${state.layerParent?` 当前部件：${esc(state.layerParent)} <button id="clearLayerParent" class="subtle-button">显示全部网格</button>`:''}</p>
      <div class="layer-workspace"><div class="layer-list-column"><div class="layer-items">${visible.map(e=>`<article class="layer-browser-row ${selected===e.id?'selected':''}"><button class="layer-item-select" data-layer-select="${esc(e.id)}" aria-pressed="${selected===e.id}"><span class="layer-thumb">${thumbs.has(type+':'+e.id)?`<img src="${thumbs.get(type+':'+e.id)}" alt="贴图区域缩略图">`:'预览'}</span><span><strong>#${e.index} ${esc(e.name||e.id)}</strong><small>${esc(e.id)}</small><small>${esc(currentItem()?.notes?.['layer:'+type+':'+e.id]||'')}${e.override!==undefined?' · 已调整':''}</small></span></button><div class="layer-row-actions"><label title="显示此项"><input type="checkbox" data-layer-visible="${esc(e.id)}" ${value(e)>0?'checked':''}> 显示</label><span>${Math.round(value(e)*100)}%</span></div></article>`).join('')||'<p class="setting-desc">没有匹配的图层</p>'}</div>
      ${LibraryUi.pager('layer',state.layerPage,pages,rows.length)}</div>
      <aside class="layer-preview-pane" id="layerPreviewPane">${previewHtml()}</aside></div>`;
  }
  function bindPreview(){
    $('#previewRefresh')?.addEventListener('click',request);
    $('#layerReveal')?.addEventListener('change',e=>{state.layerReveal=e.target.checked;request();});
    $('#layerWireframe')?.addEventListener('change',e=>{state.layerWireframe=e.target.checked;request();});
    $('#partMeshes')?.addEventListener('click',()=>{state.layerParent=selected;state.layerKind='drawables';state.layerQuery='';state.layerPage=0;preview=null;render(true);});
    $('#selectedOpacity')?.addEventListener('change',e=>{setOverride(kind(),selected,Number(e.target.value));render(true);});
    $('#selectedVisibility')?.addEventListener('click',()=>{setOverride(kind(),selected,value(chosen())>0?0:1);render(true);});
    $('#selectedReset')?.addEventListener('click',()=>{setOverride(kind(),selected,null);render(true);});
    $('#layerSolo')?.addEventListener('click',()=>{solo=!solo;send('layer.select',{kind:kind(),id:selected,solo,locate});render(true);});
    $('#layerLocate')?.addEventListener('click',()=>{locate=!locate;send('layer.select',{kind:kind(),id:selected,solo,locate});render(true);});
    $('#selectedLayerNote')?.addEventListener('change',e=>send('library.note',{id:currentItem().id,key:'layer:'+kind()+':'+selected,text:e.target.value}));
  }
  function bind(){
    LibraryUi.bindPager('layer',state.layerPage||0,Number($('#layerJump')?.max)||1,n=>{state.layerPage=n;render(true);});
    for(const id of ['layerKind','layerSort','layerPageSize'])$('#'+id)?.addEventListener('change',e=>{if(id==='layerKind'){state.layerQuery='';state.layerParent=null;solo=locate=false;send('layer.select',{kind:kind(),id:selected,solo:false,locate:false});}state[id]=e.target.value;state.layerPage=0;preview=null;render(true);});
    $('#clearLayerParent')?.addEventListener('click',()=>{state.layerParent=null;render(true);});
    $('#layerSearch')?.addEventListener('change',e=>{state.layerQuery=e.target.value;state.layerPage=0;render(true);});
    for(const id of ['layerOnScreen','layerOnlyEdited'])$('#'+id)?.addEventListener('change',e=>{state[id]=e.target.checked;state.layerPage=0;render(true);});
    $('#layerHeatmap')?.addEventListener('change',e=>send('layer.heatmap',e.target.checked));
    $('#refreshLayers')?.addEventListener('click',()=>{thumbs.clear();send('request.inventory');schedule();});

    $('[id=resetLayers]')?.addEventListener('click',()=>{send('layer.reset');for(const type of ['parts','drawables'])for(const entry of state.inventory?.[type]||[])delete entry.override;undo.length=redo.length=0;solo=locate=false;render(true);});
    const history=(from,to,before)=>{const edit=from.pop();if(!edit)return;setOverride(edit.kind,edit.id,edit[before?'before':'after'],false);to.push(edit);render(true);};
    $('#layerUndo')?.addEventListener('click',()=>history(undo,redo,true));$('#layerRedo')?.addEventListener('click',()=>history(redo,undo,false));
    document.querySelectorAll('[data-layer-select]').forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.layerSelect;preview=null;send('layer.select',{kind:kind(),id:selected,solo,locate});render(true);}));
    document.querySelectorAll('[data-layer-select]').forEach(button=>button.addEventListener('contextmenu',event=>groupContext(event,{kind:kind(),id:button.dataset.layerSelect})));
    document.querySelectorAll('[data-layer-visible]').forEach(input=>input.addEventListener('change',()=>{setOverride(kind(),input.dataset.layerVisible,input.checked?1:0);render(true);}));
    bindPreview();schedule();
  }
  function receive(message){
    sync();if(state.menuId!=='texture'||message.wallpaperId!==wallpaper||message.requestId!==requestId)return;
    preview=message;
    for(const item of message.thumbnails||[])thumbs.set(message.kind+':'+item.id,item.src);
    const pane=$('#layerPreviewPane');if(!pane)return;
    if(message.error){pane.innerHTML=`<p class="library-invalid">${esc(message.error)}</p>`;return;}
    if(!['selectedOpacity','selectedLayerNote'].includes(document.activeElement?.id)){pane.innerHTML=previewHtml();bindPreview();}
    document.querySelectorAll('[data-layer-select]').forEach(button=>{const src=thumbs.get(kind()+':'+button.dataset.layerSelect);if(src)button.querySelector('.layer-thumb').innerHTML=`<img src="${src}" alt="贴图区域缩略图">`;});
  }
  function leave(){clearTimeout(timer);if(solo||locate){solo=locate=false;send('layer.select',{kind:kind(),id:selected,solo:false,locate:false});}}
  return {render:page,bind,receive,leave};
};
