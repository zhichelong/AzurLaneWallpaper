// Local/online catalogue presentation; resource mutations stay in the host.
window.OnlineLibrary=class {
 constructor({send,render,esc,getLibrary=()=>null,getDefaults=()=>({}),getTools=()=>({}),previewToolbar=()=>'',previewProgress=()=>'',renderLocal,setCharacterFavorite,useWallpaper}){Object.assign(this,{send,render,esc,getLibrary,getDefaults,getTools,previewToolbar,previewProgress,renderLocal,setCharacterFavorite,useWallpaper});this.data={items:[],jobs:[]};this.query='';this.kind='all';this.filters={kinds:['live2d','spine','picture'],identity:'all',availability:'all',preview:'all'};this.serverOverride=null;this.edition='all';this.ownership='all';this.group='ownership';this.dateUnit='month';this.dateCount=1;this.page=0;this.direction='asc';this.sort='name';this.ranks=new Map();this.groupRanks=new Map();this.randomScope={groups:true,items:true};try{Object.assign(this.randomScope,JSON.parse(localStorage.getItem('alw.online.sortScope')||'{}'));}catch{}try{const saved=JSON.parse(localStorage.getItem('alw.online.dateGrouping'));if(saved){const {unit,count}=ResourceCatalogIndex.dateGroupOptions(saved.unit,saved.count);this.dateUnit=unit;this.dateCount=count;}}catch{}this.historyFilter=null;this.characterFavoritesView=false;this.selectedSources=new Map();this.selected=new Set();this.pendingPlan=null;this.expectedOptions=null;this.error=null;}
 get server(){return this.serverOverride||this.getDefaults().downloads?.server||'JP';}
 set server(value){this.serverOverride=value;}
 downloadDefaults(kind){const d=this.getDefaults().downloads||{},c=d.contents?.[kind]||{};return {voice:c.voice??kind==='live2d',languages:c.languages??(kind==='live2d'?['CN','JP','EN']:[]),voiceServer:d.voiceServer&&d.voiceServer!=='auto'?d.voiceServer:null,voiceVariant:d.voiceVariant||1,autoFallback:d.autoFallback!==false};}
 receive(value){const items=value.items||this.data.items;this.data={...this.data,...value,items};const p=value.plan,o=this.expectedOptions;if(this.pendingPlan&&p?.id!==this.previousPlanId&&p?.key===this.pendingPlan&&(!o||((p.requestedServer||p.server)===o.server&&p.mode===(o.mode||'download')&&(p.replaceItemId??null)===(o.replaceItemId||null)&&p.voice===o.voice&&(!o.voiceServer||p.voiceServer===o.voiceServer)&&(!o.voiceVariant||p.voiceVariant===o.voiceVariant)&&JSON.stringify(p.languages)===JSON.stringify(o.languages))))this.paintPlan(p);}
 type(kind){return ({live2d:'Live2D',spine:'动态壁纸',picture:'图片集'})[kind]||kind;}
 title(item){return WallpaperPolicy.title(item);}

 rows(){
  const lib=this.getLibrary()||{},favorites=new Set((lib.characterFavorites||[]).map(c=>String(c.groupId)));
  const locals=(lib.catalog?.items||[]).filter(i=>this.acceptsRules(i));
  const online=this.data.items.filter(i=>this.acceptsRules(i));
  return ResourceCatalogIndex.merge(online,locals,lib.currentId,this.edition).map(row=>({...row,characterFavorite:favorites.has(String(row.groupId))}));
 }
 acceptsRules(item){const hidden=WallpaperPolicy.hidden(item,this.getTools());return this.filters.hiddenOnly?hidden:this.filters.applyKeywords===false||!hidden;}

 groupOf(row){return ResourceCatalogIndex.group(row,this.group,this.edition,this.dateUnit,this.dateCount);}
 results(){if(this.sort==='palette'&&!this.filters.palette?.enabled)this.sort='name';const rows=this.rows().filter(row=>(!this.historyFilter||this.historyFilter.keys.includes(row.remote?.key))&&(!(this.characterFavoritesView||this.filters.favoriteCharacters)||row.characterFavorite));for(const row of rows){if(!this.ranks.has(row.key))this.ranks.set(row.key,Math.random());const key=this.groupOf(row).key;if(!this.groupRanks.has(key))this.groupRanks.set(key,Math.random());}return ResourceCatalogIndex.select(rows.filter(row=>this.filters.kinds.includes(row.kind)&&LibraryUi.matches(row.local,this.filters,row.remote)&&WallpaperPolicy.visible({...row.remote,...row.local,metadata:row.local?.metadata||row.remote},this.filters,this.getTools())),this);}
 shuffle(){this.groupRanks=new Map([...new Set(this.rows().map(r=>this.groupOf(r).key))].map(k=>[k,Math.random()]));const keys=this.rows().map(r=>r.key);for(let n=keys.length-1;n>0;n--){const j=Math.floor(Math.random()*(n+1));[keys[n],keys[j]]=[keys[j],keys[n]];}this.ranks=new Map(keys.map((key,n)=>[key,n]));}
 card(row){
  const e=this.esc,i=row.remote;
  if(row.local&&(!i||row.owned||row.local.clearedDownloadKey))return this.renderLocal(row.local,{onlineKey:i?.key,catalogKey:row.key,versionCount:row.locals.length,coverUrl:i?.coverUrl,catalogRow:row});
  return `<article class="resource-card online-card" data-catalog-key="${e(row.key)}" data-online-key="${e(i.key)}" data-card-rarity="${e(WallpaperPolicy.cardRarity(i,row))}" tabindex="0" aria-label="${e(row.title)} · 查看详情"><div class="resource-cover"><img src="${e(i.coverUrl)}" alt="角色头像" loading="lazy" onerror="this.style.display='none'">${this.getTools().cardFields?.some(f=>f.key==='type')?`<span class="resource-kind" style="color:${e(this.getTools().cardFields.find(f=>f.key==='type').color)}">${this.type(i.kind)}</span>`:''}<label class="online-check"><input type="checkbox" data-online-check="${e(i.key)}" ${this.selected.has(i.key)?'checked':''} aria-label="选择 ${e(row.title)}"></label></div><div class="resource-card-body">${this.getTools().cardFields?.some(f=>f.key==='name')?`<h3 data-i18n-ignore style="color:${e(this.getTools().cardFields.find(f=>f.key==='name').color)}">${e(row.title)}</h3>`:''}${this.getTools().cardFields?.some(f=>f.key==='name')?`<p class="resource-original">${e(i.asset)}</p>`:''}<p class="resource-card-meta">${WallpaperPolicy.cardMeta(i,this.getTools(),e,row)}<span>${row.hasLocal?'另有本地版本':'未拥有'}</span></p></div><div class="resource-card-actions"><button class="primary-button" data-online-plan="${e(i.key)}">${row.hasLocal?'查看版本 / 下载':'下载'}</button><button class="resource-icon" data-character-favorite="${e(i.groupId||'')}" data-character-enabled="${!row.characterFavorite}" title="${row.characterFavorite?'取消收藏角色':'收藏角色'}" ${i.groupId?'':'disabled'}>${row.characterFavorite?'♥':'♡'}</button><button class="resource-icon" data-online-metadata="${e(i.key)}" title="补充此对象资料">ⓘ</button><button class="resource-icon" data-online-wiki="${e(i.key)}" title="查看Wiki">↗</button></div></article>`;
 }
 characterButton(groupId,label='收藏角色'){
  if(!groupId)return '';
  const saved=(this.getLibrary()?.characterFavorites||[]).some(c=>String(c.groupId)===String(groupId));
  return `<button class="subtle-button" data-character-favorite="${this.esc(groupId)}" data-character-enabled="${!saved}">${saved?'♥ 已收藏角色':label}</button>`;
 }
 metadataStatus(){
  const messages=(this.data.wikiNotices||[]).map(({template,values})=>AppI18n.format(template,values||{}));
  if(!messages.length)return '';
  const resource=this.catalogResource(this.data.wikiResourceKey);
  return [resource&&this.title(resource),...messages].filter(Boolean).join(' · ');
 }
 catalogueStatus(){
  const notice=this.data.catalogueNotice;
  return notice?AppI18n.format(notice.template,notice.values||{}):AppI18n.translate(this.data.summary);
 }
 operationStatus(){return [this.catalogueStatus(),this.metadataStatus()].filter(Boolean).join(' · ');}
 updateStatus(){
  const refresh=document.querySelector('#onlineRefresh'),metadata=document.querySelector('#onlineMetadata'),status=document.querySelector('#onlineOperationStatus');
  if(refresh){refresh.disabled=Boolean(this.data.busy);refresh.textContent=this.data.busy?'正在刷新…':'刷新在线目录';}
  if(metadata){metadata.disabled=Boolean(this.data.wikiBusy||this.data.metadataKey);metadata.textContent=metadata.disabled?'正在补充资料…':'补充皮肤资料';}
  if(status)status.textContent=this.operationStatus();
 }
 showHistory(){
  document.querySelector('.catalog-history-dialog')?.close();
  const dialog=document.createElement('dialog');dialog.className='download-dialog catalog-history-dialog';
  dialog.innerHTML=`<header><h2>目录刷新记录</h2><button data-close class="resource-icon" aria-label="关闭">×</button></header>
   <div class="catalog-history-toolbar"><span data-history-count></span><button class="subtle-button" data-history-clear-empty disabled>清理新增 0 项记录</button></div>
   <div class="catalog-history-status" data-history-status role="status">正在读取刷新记录…</div>
   <div class="download-content" data-history-list></div>`;
  document.body.append(dialog);
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  const clear=dialog.querySelector('[data-history-clear-empty]');
  clear.onclick=()=>{
   if(!window.confirm('清理所有新增为 0 的成功刷新记录，包括仅有资料变化或移除的记录？'))return;
   clear.disabled=true;
   dialog.querySelector('[data-history-status]').textContent=AppI18n.translate('正在清理刷新记录…');
   this.send('online.history.clearEmpty');
  };
  dialog.showModal();
  this.send('online.history');
 }
 receiveHistory({records,removed,error}){
  const dialog=document.querySelector('.catalog-history-dialog[open]');
  if(records&&this.historyFilter&&!records.some(record=>record.id===this.historyFilter.id)){
   this.historyFilter=null;this.page=0;this.render();
  }
  if(!dialog)return;
  const status=dialog.querySelector('[data-history-status]');
  status.dataset.i18nIgnore='';
  status.textContent=error?AppI18n.translate(error):removed==null?'':AppI18n.format('已清理 {count} 条刷新记录',{count:removed});
  const clear=dialog.querySelector('[data-history-clear-empty]');
  if(error){clear.disabled=false;return;}
  const latest=[...records].reverse();
  const count=records.filter(record=>record.status==='completed'&&!record.baseline&&!record.added.length).length;
  clear.disabled=!count||this.data.busy;
  const total=dialog.querySelector('[data-history-count]');
  total.dataset.i18nIgnore='';
  total.textContent=AppI18n.format('共 {count} 条记录',{count:records.length});
  const list=dialog.querySelector('[data-history-list]');
  const scroll=list.scrollTop;
  list.innerHTML=latest.length?latest.map(record=>this.historyRecordHtml(record)).join(''):'<p>暂无刷新记录</p>';
  list.scrollTop=scroll;
  list.querySelectorAll('[data-history-record]').forEach(button=>button.onclick=()=>{
   const record=records.find(r=>r.id===button.dataset.historyRecord),kind=button.dataset.historyKind;
   this.historyFilter={id:record.id,kind,keys:record[kind].map(i=>i.key)};
   this.query='';this.kind='all';this.edition='all';this.ownership='all';this.page=0;this.characterFavoritesView=false;
   this.filters={kinds:['live2d','spine','picture'],identity:'all',availability:'all',preview:'all'};
   dialog.close();window.__SETTINGS__.state.menuId='wallpaper';window.__SETTINGS__.state.tabId='all';this.render();
  });
 }
 historyRecordHtml(record){
  const e=this.esc;
  let summary,actions='';
  if(record.status==='failed')summary=AppI18n.format('刷新失败 · {error}',{error:record.error});
  else if(record.baseline)summary=AppI18n.format('已建立首次目录基线，共 {total} 项',{total:record.total});
  else{
   summary=AppI18n.format('新增 {added} 项 · 资料变化 {changed} 项 · 移除 {removed} 项',
    {added:record.added.length,changed:record.changed.length,removed:record.removed.length});
   actions=`<div class="resource-actions">${[['added','查看新增',record.added],['changed','查看资料变化',record.changed]].map(([kind,label,rows])=>
    `<button class="subtle-button" data-history-record="${e(record.id)}" data-history-kind="${kind}" ${rows.length?'':'disabled'}>${label}</button>`).join('')}</div>`;
   if(record.removed.length)actions+=`<details><summary>查看已移除条目</summary><ul>${record.removed.map(i=>`<li data-i18n-ignore>${e(this.title(i))} · ${e(i.key)}</li>`).join('')}</ul></details>`;
  }
  return `<section class="catalog-record"><strong>${e(new Date(record.at).toLocaleString(AppI18n.language))}</strong><p data-i18n-ignore>${e(summary)}${record.recovered?' · '+e(AppI18n.translate('根据历史缓存恢复')):''}</p>${actions}</section>`;
 }

 submitBatch(keys,server,sources={}){
  if(!keys.length)return;
  this.send('online.batch',{keys:[...keys],server,sources});
  for(const key of keys){this.selected.delete(key);this.selectedSources.delete(key);}
  this.render();
 }
 html(jobs=false){
  if(jobs)return this.jobsHtml();if(this.group==='none'&&this.sort==='count')this.sort='name';const e=this.esc,all=this.results(),pageSize=this.getDefaults().pageSize||24,pages=Math.max(1,Math.ceil(all.length/pageSize));this.page=Math.min(this.page,pages-1);const visible=all.slice(this.page*pageSize,this.page*pageSize+pageSize);let previousGroup=null;
  const groups=new Map(),rowGroups=new Map(),grouped=this.group!=='none';
  if(grouped)all.forEach((row,first)=>{
   const group=this.groupOf(row);
   if(!groups.has(group.key))groups.set(group.key,{...group,count:0,index:groups.size+1,first});
   const entry=groups.get(group.key);
   entry.count++;
   rowGroups.set(row,entry);
  });
  const groupCount=grouped?groups.size:undefined;
  const active=this.activeGroup?.mode===this.group&&this.activeGroup?.page===this.page?groups.get(this.activeGroup.key):null;
  const activeOnPage=active&&active.first<this.page*pageSize+visible.length&&active.first+active.count>this.page*pageSize;
  this.groupNavigation={groups:[...groups.values()],pageSize,index:activeOnPage?active.index:rowGroups.get(visible[0])?.index||1,scrollTop:null};
  return `<section class="online-library"><header class="resource-heading"><div><h1>${this.characterFavoritesView?'收藏角色':'全部壁纸'}</h1><p><span data-i18n-ignore>${e(AppI18n.format('共 {total} 项',{total:all.length}))}${grouped?' · '+e(AppI18n.format('{count} 组',{count:groupCount})):''} · ${e(AppI18n.format('{total} 项已拥有',{total:all.filter(r=>r.owned).length}))}</span>${this.data.fetchedAt?' · 目录更新 '+new Date(this.data.fetchedAt).toLocaleString(AppI18n.language):''}</p></div><div class="online-header-actions"><button id="onlineHistory" class="subtle-button">刷新记录</button><button id="onlineMetadata" class="subtle-button" ${this.data.wikiBusy?'disabled':''}>${this.data.wikiBusy?'正在补充资料…':'补充皮肤资料'}</button><button id="onlineRefresh" class="subtle-button" ${this.data.busy?'disabled':''}>${this.data.busy?'正在刷新…':'刷新在线目录'}</button></div></header>
   <p id="onlineOperationStatus" class="online-offline" role="status" aria-live="polite" data-i18n-ignore>${e(this.operationStatus())}</p>
   ${this.historyFilter?`<div class="resource-actions"><span data-i18n-ignore>${e(AppI18n.format(this.historyFilter.kind==='added'?'正在查看本次新增 · {count} 项':'正在查看本次资料变化 · {count} 项',{count:this.historyFilter.keys.length}))}</span><button id="onlineHistoryClear" class="subtle-button">返回全部</button></div>`:''}
   ${this.previewToolbar()}${this.previewProgress()}${this.getLibrary()?.thumbnailProgress?`<div class="resource-progress"><span>${this.esc(this.getLibrary().thumbnailProgress)}</span><button id="cancelThumbnails" class="subtle-button" ${this.getLibrary().thumbnailBusy?'':'hidden'}>停止生成</button></div>`:''}${this.error||this.data.error?`<p class="online-error">${e(this.error||this.data.error)} · 已有本地资源仍可使用。</p>`:''}${this.data.batchSummary?`<p class="online-error">${e(this.data.batchSummary)}。已有对象可在下载详情中直接使用或补充组件。</p>`:''}
   <div class="resource-toolbar online-toolbar"><label class="resource-search"><span class="sr-only">搜索全部壁纸</span><input id="onlineQuery" class="text-control" placeholder="搜索角色、皮肤、备注、资源名或 ID" value="${e(this.query)}"></label>
   ${LibraryUi.filterHtml('online',this.filters,e,[...this.data.items,...(this.getLibrary()?.catalog?.items||[])])}
   ${WallpaperPolicy.sortHtml('online',this.sort,e,this.randomScope,this.group!=='none',this.filters.palette)}
   ${WallpaperPolicy.displayHtml('online',this.filters)}
   <button id="onlineDirection" class="resource-icon" title="切换排序方向" aria-label="切换排序方向">${this.direction==='asc'?'↑':'↓'}</button><button id="onlineShuffle" class="resource-icon" title="重新随机排序" aria-label="重新随机排序" ${this.sort!=='random'?'disabled':''}>↻</button><button id="onlineQueue" class="resource-icon" title="查看下载任务" aria-label="查看下载任务">☷</button></div>
   <div class="online-filters"><details class="library-filter-menu ownership-menu"><summary>拥有状态 · ${{all:'全部',owned:'已拥有',unowned:'未拥有'}[this.ownership]}</summary><div class="library-filter-popover" role="group" aria-label="拥有状态">${[['all','全部'],['owned','已拥有'],['unowned','未拥有']].map(([id,label])=>`<label><input type="radio" name="onlineOwnership" data-online-ownership="${id}" value="${id}" ${id===this.ownership?'checked':''}> ${label}</label>`).join('')}</div></details>${LibraryUi.menuHtml('onlineEdition','内容版本',[['all','全部'],['International','海外'],['CN','中国'],['unknown','本地来源未确认']],this.edition)}${LibraryUi.menuHtml('onlineGroup','分组',WallpaperPolicy.groups,this.group,this.dateGroupingHtml())}${LibraryUi.menuHtml('onlineServer','本次下载来源',[['default','使用默认 · '+(this.getDefaults().downloads?.server||'JP')],['JP','日本 JP'],['EN','国际 EN'],['CN','中国 CN']],this.serverOverride||'default')}</div>
   <div class="online-selection"><span>保留本地副本与设置；下载前会核对版本。未知大小和上线日期排在后面。</span><div class="online-batch-actions"><button id="onlineClearSelection" class="subtle-button" ${this.selected.size?'':'disabled'}>取消勾选</button><button id="onlineBatchSources" class="subtle-button" ${!this.selected.size||!window.__SETTINGS__?.state.performance?.mixedDownloadServers?'disabled':''}>逐项选择来源…</button><button id="onlineBatchAll" class="subtle-button" ${!all.some(r=>r.remote&&!r.owned)||this.data.batchBusy?'disabled':''}>下载筛选结果…</button><button id="onlineBatch" class="subtle-button" ${!this.selected.size||this.data.batchBusy?'disabled':''}>下载所选 ${this.selected.size||''}</button></div></div>
   ${!this.data.items.length?'<p class="online-offline">尚无在线目录，可刷新获取；下方仍显示已添加的本地对象。</p>':''}
   ${LibraryUi.pager('onlineTop',this.page,pages,all.length,groupCount)}
   ${groupCount?this.groupNavigationHtml():''}
   ${visible.length?`<div class="resource-grid">${visible.map(row=>{
    const group=rowGroups.get(row);
    const header=group&&group.key!==previousGroup?`<h2 class="resource-group-heading" data-online-group-heading="${group.index}"><span class="resource-group-number">${group.index}/${groupCount}</span><span ${['character','faction'].includes(this.group)?'data-i18n-ignore':''}>${e(this.group==='faction'?(group.label==='阵营未确认'?AppI18n.translate(group.label):LibraryUi.characterValue('faction',group.label)):group.label)}</span><small>${group.count} 项</small>${this.group==='character'?this.characterButton(row.groupId):''}</h2>`:'';
    previousGroup=group?.key;return header+this.card(row);
   }).join('')}</div>`:'<div class="resource-empty"><strong>没有匹配的壁纸</strong><p>可以更改筛选，或添加本地目录。</p></div>'}
   ${LibraryUi.pager('online',this.page,pages,all.length,groupCount)}</section>`;
 }
 groupNavigationHtml(){
  const {groups,index}=this.groupNavigation;
  return `<form id="onlineGroupNavigation" class="library-group-navigation" aria-label="分组导航">
   <output id="onlineActiveGroup" aria-live="polite">${index} / ${groups.length}</output>
   <button type="button" id="onlineGroupPrev" class="subtle-button" ${index===1?'disabled':''}>上一组</button>
   <button type="button" id="onlineGroupNext" class="subtle-button" ${index===groups.length?'disabled':''}>下一组</button>
   <label class="page-jump">组序号 <input id="onlineGroupJump" type="number" min="1" max="${groups.length}" value="${index}" aria-label="组序号" required></label>
   <button type="submit" id="onlineGroupGo" class="subtle-button">跳到组</button>
  </form>`;
 }
 showGroupIndex(index){
  const nav=this.groupNavigation;
  const form=document.getElementById('onlineGroupNavigation');
  if(!form)return;
  nav.index=index;
  this.activeGroup={mode:this.group,page:this.page,key:nav.groups[index-1].key};
  form.querySelector('#onlineActiveGroup').value=index+' / '+nav.groups.length;
  form.querySelector('#onlineGroupPrev').disabled=index<=1;
  form.querySelector('#onlineGroupNext').disabled=index>=nav.groups.length;
  const input=form.querySelector('#onlineGroupJump');
  if(document.activeElement!==input)input.value=String(index);
 }
 syncGroupNavigation(scroll){
  const form=document.getElementById('onlineGroupNavigation'),nav=this.groupNavigation;
  if(!form||nav.scrollTop===scroll.scrollTop)return;
  nav.scrollTop=scroll.scrollTop;
  const heads=[...document.querySelectorAll('[data-online-group-heading]')];
  const target=heads.findLast(heading=>heading.getBoundingClientRect().top<=form.getBoundingClientRect().bottom+20)||heads[0];
  if(target&&Number(target.dataset.onlineGroupHeading)!==nav.index)this.showGroupIndex(Number(target.dataset.onlineGroupHeading));
 }
 jumpToGroup(index,focusId){
  const nav=this.groupNavigation,group=nav.groups[index-1];
  if(!group)return;
  const page=Math.floor(group.first/nav.pageSize);
  if(page!==this.page){this.page=page;this.render();}
  const scroll=document.getElementById('scrollArea'),form=document.getElementById('onlineGroupNavigation');
  const heading=document.querySelector(`[data-online-group-heading="${index}"]`);
  if(!heading||!form)return;
  // Reserve room for the sticky group controls at the top of the scroll pane.
  scroll.scrollTop+=heading.getBoundingClientRect().top-scroll.getBoundingClientRect().top-form.offsetHeight-12;
  this.groupNavigation.scrollTop=scroll.scrollTop;
  this.showGroupIndex(index);
  const input=form.querySelector('#onlineGroupJump');input.value=String(index);
  const button=document.getElementById(focusId);
  (button&&!button.disabled?button:input).focus({preventScroll:true});
 }
 dateGroupingHtml(){
  if(!Object.hasOwn(ResourceCatalogIndex.dateGroups,this.group))return '';
  const {max}=ResourceCatalogIndex.dateGroupOptions(this.dateUnit,this.dateCount);
  const units=[['day','日'],['month','月'],['year','年']];
  return `<fieldset class="library-date-grouping"><legend>日期分组间隔</legend>
   <label>时间单位<select id="onlineDateUnit" class="select-control">${units.map(([value,label])=>`<option value="${value}" ${value===this.dateUnit?'selected':''}>${label}</option>`).join('')}</select></label>
   <label>每组间隔<input id="onlineDateCount" class="text-control" type="number" min="1" max="${max}" step="1" value="${this.dateCount}"></label></fieldset>`;
 }
 bind(){const $=s=>document.querySelector(s);
  const groupNavigation=$('#onlineGroupNavigation');
  if(groupNavigation){
   const prev=$('#onlineGroupPrev'),next=$('#onlineGroupNext'),go=$('#onlineGroupGo');
   prev.onclick=()=>this.jumpToGroup(this.groupNavigation.index-1,prev.id);
   next.onclick=()=>this.jumpToGroup(this.groupNavigation.index+1,next.id);
   groupNavigation.onsubmit=event=>{event.preventDefault();this.jumpToGroup(Number($('#onlineGroupJump').value),go.id);};
  }
  document.querySelectorAll('[data-online-ownership]').forEach(e=>e.onchange=()=>{this.ownership=e.dataset.onlineOwnership;this.page=0;this.render();});
  $('#onlineMetadata')?.addEventListener('click',()=>{this.data.wikiBusy=true;this.data.wikiResourceKey=null;this.data.wikiNotices=[{template:'正在补充皮肤资料…'}];this.updateStatus();this.send('online.metadata.refresh')});
  $('#onlineHistory')?.addEventListener('click',()=>this.showHistory());
  $('#onlineHistoryClear')?.addEventListener('click',()=>{this.historyFilter=null;this.page=0;this.render()});
  $('#onlineRefresh')?.addEventListener('click',()=>{this.error=null;this.data.busy=true;this.data.catalogueNotice=null;this.data.summary='正在请求在线目录…';this.updateStatus();this.send('online.refresh')});
  $('#onlineQuery')?.addEventListener('change',ev=>{this.query=ev.target.value;this.page=0;this.render()});
  for(const [id,key]of [['onlineEdition','edition'],['onlineGroup','group'],['onlineSort','sort']])$('#'+id)?.addEventListener('change',ev=>{
   this[key]=ev.target.value;
   if(this.sort==='count'&&this.group==='none')this.sort='name';
   this.page=0;this.render();
   if(key==='group'&&Object.hasOwn(ResourceCatalogIndex.dateGroups,this.group))$('#onlineGroup')?.closest('details')?.setAttribute('open','');
  });
  const updateDateGrouping=()=>{
   const {unit,count}=ResourceCatalogIndex.dateGroupOptions($('#onlineDateUnit').value,$('#onlineDateCount').value);
   this.dateUnit=unit;this.dateCount=count;this.page=0;
   localStorage.setItem('alw.online.dateGrouping',JSON.stringify({unit,count}));
   this.render();
   $('#onlineGroup')?.closest('details')?.setAttribute('open','');
  };
  $('#onlineDateUnit')?.addEventListener('change',updateDateGrouping);
  $('#onlineDateCount')?.addEventListener('change',updateDateGrouping);
  $('#onlineDateCount')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}});
  WallpaperPolicy.bindDisplay('online',this.filters,()=>{this.page=0;this.render()});
  document.querySelectorAll('[data-online-random]').forEach(c=>c.onchange=()=>{this.randomScope[c.dataset.onlineRandom]=c.checked;localStorage.setItem('alw.online.sortScope',JSON.stringify(this.randomScope));this.page=0;this.render();document.querySelector('.sort-menu').open=true});
  $('#onlineServer')?.addEventListener('change',ev=>{this.server=ev.target.value==='default'?null:ev.target.value;this.render()});
  $('#onlineDirection')?.addEventListener('click',()=>{this.direction=this.direction==='asc'?'desc':'asc';this.render()});
  $('#onlineShuffle')?.addEventListener('click',()=>{this.shuffle();this.render()});
  LibraryUi.bindFilters('online',this.filters,()=>{this.page=0;this.render()});for(const prefix of ['online','onlineTop'])LibraryUi.bindPager(prefix,this.page,Number($('#onlineJump')?.max)||1,n=>{this.activeGroup=null;this.page=n;this.render();LibraryUi.top()});
  $('#onlineQueue')?.addEventListener('click',()=>{window.__SETTINGS__.state.tabId='downloads';this.render()});
  document.querySelectorAll('[data-online-plan]').forEach(b=>b.onclick=()=>this.plan(b.dataset.onlinePlan));
  document.querySelectorAll('[data-character-favorite]').forEach(b=>b.onclick=()=>this.setCharacterFavorite(b.dataset.characterFavorite,b.dataset.characterEnabled==='true'));
  document.querySelectorAll('[data-online-metadata]').forEach(b=>b.onclick=()=>{this.data.wikiResourceKey=b.dataset.onlineMetadata;this.data.wikiNotices=[{template:'正在补充此对象资料…'}];this.updateStatus();this.send('online.metadata.item',{key:b.dataset.onlineMetadata})});
  for(const card of document.querySelectorAll('.online-card[data-online-key]')){
   const show=()=>{const item=this.data.items.find(entry=>entry.key===card.dataset.onlineKey);if(item)this.showResourceInfo(item);};
   card.onclick=event=>{if(!event.target.closest('button,input,label,a'))show();};
   card.onkeydown=event=>{if(event.key==='Enter'&&event.target===card)show();};
   card.oncontextmenu=event=>{event.preventDefault();this.remoteMenu(event,card.dataset.onlineKey);};
  }
  document.querySelectorAll('[data-online-wiki]').forEach(b=>b.onclick=()=>this.send('online.wiki',b.dataset.onlineWiki));
  document.querySelectorAll('[data-online-check]').forEach(b=>b.onchange=()=>{if(b.checked)this.selected.add(b.dataset.onlineCheck);else this.selected.delete(b.dataset.onlineCheck);const batch=$('#onlineBatch');batch.disabled=!this.selected.size||this.data.batchBusy;batch.textContent='下载所选 '+this.selected.size;$('#onlineClearSelection').disabled=!this.selected.size;$('#onlineBatchSources').disabled=!this.selected.size||!window.__SETTINGS__?.state.performance?.mixedDownloadServers});
  $('#onlineBatchAll')?.addEventListener('click',()=>this.batchDialog());
  document.querySelectorAll('[data-batch-control]').forEach(b=>b.onclick=()=>this.send('online.batch.control',b.dataset.batchControl));
  document.querySelectorAll('[data-queue-control]').forEach(b=>b.onclick=()=>this.send('online.controlAll',b.dataset.queueControl));
  $('#onlineBatch')?.addEventListener('click',()=>this.submitBatch([...this.selected],this.server,Object.fromEntries(this.selectedSources)));
  $('#onlineClearSelection')?.addEventListener('click',()=>{this.selected.clear();this.selectedSources.clear();this.render()});
  $('#onlineBatchSources')?.addEventListener('click',()=>this.sourceDialog());
  document.querySelectorAll('[data-job-action]').forEach(b=>b.onclick=()=>this.send('online.control',{id:b.dataset.jobId,action:b.dataset.jobAction}));
  document.querySelectorAll('[data-job-redownload]').forEach(b=>b.onclick=()=>this.redownloadJob(this.data.jobs.find(j=>j.id===b.dataset.jobRedownload)));
  document.querySelectorAll('[data-job-use]').forEach(b=>b.onclick=()=>this.useWallpaper(b.dataset.jobUse));
 }
 sourceDialog(){
  const dialog=document.createElement('dialog');dialog.className='download-dialog';const e=this.esc;
  dialog.innerHTML=`<header><h2>逐项下载来源</h2><button data-close class="resource-icon">×</button></header><div class="download-content">${[...this.selected].map(key=>{const item=this.data.items.find(i=>i.key===key);if(!item)return '';return `<label class="download-server"><span data-i18n-ignore>${e(this.title(item))} · ${this.type(item.kind)}</span><select data-item-source="${e(key)}" class="select-control"><option value="">使用默认 · ${e(this.server)}</option>${item.servers.map(server=>`<option value="${server}" ${this.selectedSources.get(key)===server?'selected':''}>${server}</option>`).join('')}</select></label>`;}).join('')}<button data-save class="primary-button">保存来源</button></div>`;
  document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('[data-save]').onclick=()=>{dialog.querySelectorAll('[data-item-source]').forEach(input=>{if(input.value)this.selectedSources.set(input.dataset.itemSource,input.value);else this.selectedSources.delete(input.dataset.itemSource)});dialog.close()};dialog.showModal();
 }
 showResourceInfo(item){
  document.querySelector('.online-info-dialog')?.remove();
  const e=this.esc,dialog=document.createElement('dialog');dialog.className='download-dialog online-info-dialog';
  dialog.innerHTML=`<header><h2>更多信息</h2><button data-close class="resource-icon" aria-label="关闭">×</button></header><div class="download-content"><h3 data-i18n-ignore>${e(this.title(item))}</h3><p data-i18n-ignore>${e(item.asset)} · ${e(item.key)}</p><p>角色ID ${e(item.groupId||'未确认')} · 皮肤ID ${e(item.skinId)}</p>${LibraryUi.characterInfoHtml(item.wikiCharacter,e)}<p>换装日期 ${e(item.wikiInfo?.date||'待确认')}</p><p>资源刷新获取时间 ${item.catalogFirstSeenAt?e(new Date(item.catalogFirstSeenAt).toLocaleString()):'未确认'}</p><button data-metadata class="subtle-button">补充此对象资料</button></div>`;
  document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('[data-metadata]').onclick=()=>{this.send('online.metadata.item',{key:item.key});dialog.close()};dialog.showModal();
 }
 remoteMenu(event,key){
  document.querySelector('.online-resource-menu')?.remove();const item=this.data.items.find(i=>i.key===key);if(!item)return;
  const menu=document.createElement('div');menu.className='resource-context-menu online-resource-menu';menu.setAttribute('role','menu');
  const actions=[['更多信息',()=>this.showResourceInfo(item)],['补充此对象资料',()=>this.send('online.metadata.item',{key})]];
  if(item.groupId){const saved=(this.getLibrary()?.characterFavorites||[]).some(c=>String(c.groupId)===String(item.groupId));actions.push([saved?'取消收藏角色':'收藏角色',()=>this.setCharacterFavorite(item.groupId,!saved)]);}
  const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keyDown,true)};
  const outside=e=>{if(!menu.contains(e.target))close()},keyDown=e=>{if(e.key==='Escape')close()};
  for(const[label,run]of actions){const b=document.createElement('button');b.setAttribute('role','menuitem');b.textContent=label;b.onclick=()=>{close();run()};menu.append(b)}
  document.body.append(menu);const rect=menu.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-rect.width-8))+'px';menu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-rect.height-8))+'px';document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keyDown,true);
 }
 batchDialog(){
  const rows=this.results().filter(r=>r.remote&&!r.owned),keys=rows.map(r=>r.remote.key),server=this.edition==='CN'?'CN':this.edition==='International'&&this.server==='CN'?'JP':this.server;
  if(!keys.length)return;const d=document.createElement('dialog');d.className='download-dialog';d.innerHTML=`<header><h2>下载筛选结果</h2><button data-close class="resource-icon" aria-label="关闭">×</button></header><div class="download-content"><p>共 ${keys.length} 项未拥有的在线资源，使用 ${this.esc(server)} 来源。其他本地候选会在逐项核对后跳过或提示。</p><p>语音与台词文字按设置/默认中的对应资源类型选项下载。每项会再次检查已有资源；完整批次可能占用较多空间，未知总大小不会估算成零。</p><p>可以在下载任务中暂停或取消全部；关闭程序后，未完成任务和剩余项目会保留。</p><button id="batchConfirm" class="primary-button">下载 ${keys.length} 项</button></div>`;document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());d.querySelector('#batchConfirm').onclick=()=>{this.submitBatch(keys,server);d.close();window.__SETTINGS__.state.tabId='downloads';this.render();};d.showModal();
 }
 redownload(item){this.send('online.redownload.identify',{id:item.id});}
 redownloadJob(job){if(job.libraryId){this.redownload({id:job.libraryId});return;}this.plan(job.key,{server:job.server,mode:'redownload',});}
 requestPlan(){this.send(this.expectedOptions.mode==='redownload'?'online.redownload.plan':this.expectedOptions.mode==='supplement'?'online.supplement.plan':'online.plan',this.expectedOptions);}
 supplement(item,{voice=true,languages=['CN','JP','EN']}={}){
  const metadata=item?.metadata,remote=this.data.items.find(i=>i.kind===item?.kind&&metadata?.identityStatus==='confirmed'&&String(i.skinId)===String(metadata.skinId)&&(this.data.items.filter(r=>r.kind===i.kind&&r.skinId===i.skinId).length===1||i.asset===item.name));
  if(!remote){this.send('online.audio.identify',{id:item?.id,voice,languages});return;}
  const preferred=item.metadata?.sourceClient?.client||this.server;
  this.plan(remote.key,{server:remote.servers.includes(preferred)?preferred:remote.servers[0],voice,languages,mode:'supplement',path:item.resourceDirectory});
 }
 plan(key,options={}){
  this.planDialog?.close();this.previousPlanId=this.data.plan?.id;this.pendingPlan=key;this.error=null;
  const item=this.data.items.find(i=>i.key===key),servers=item?.servers||['JP'],wanted=this.edition==='CN'?'CN':this.edition==='International'&&this.server==='CN'?'JP':this.server,server=servers.includes(wanted)?wanted:servers.find(s=>this.edition!=='International'||s!=='CN')||servers[0];
  const kind=item?.kind||key.split(':')[0];this.expectedOptions={key,server,...this.downloadDefaults(kind),...options};
  const d=document.createElement('dialog');this.planDialog=d;d.className='download-dialog';d.innerHTML='<header><h2>下载资源</h2><button data-close class="resource-icon" aria-label="关闭">×</button></header><div class="download-content">正在核对本地资源与文件依赖…</div>';document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>{d.remove();if(this.planDialog===d){this.planDialog=null;this.pendingPlan=null;this.expectedOptions=null;}});d.showModal();this.requestPlan();
 }
 paintPlan(plan){const d=this.planDialog;if(!d?.open||d.dataset.plan===JSON.stringify(plan))return;d.dataset.plan=JSON.stringify(plan);const e=this.esc,item=this.data.items.find(i=>i.key===plan.key);const body=d.querySelector('.download-content'),reuse=plan.mode==='download'&&plan.installedPath;body.innerHTML=`<h3>${e(item?this.title(item):plan.key)}</h3><p>${this.type(item?.kind)} · 皮肤 ${e(item?.skinId)}</p>${item?.wikiInfo?.date?`<p>Wiki 收录实装时间：${e(item.wikiInfo.date)}（未区分服务器） · <a href="${e(item.wikiInfo.sourceUrl)}" target="_blank" rel="noopener">来源</a></p>`:''}<label class="download-server">下载来源 <select id="downloadServer" class="select-control">${(item?.servers||[plan.server]).map(server=>`<option value="${server}" ${server===plan.server?'selected':''}>${{JP:'日本 JP',EN:'国际 EN',CN:'中国 CN'}[server]||server}</option>`).join('')}</select></label>${plan.mode!=='supplement'?`<label class="download-fallback"><input id="downloadAutoFallback" type="checkbox" ${plan.autoFallback?'checked':''}> 失败后尝试其他服务器</label>`:''}<p>同一壁纸只下载一份，JP、EN 和 CN 可作为下载来源。</p>
   ${plan.localMatches.length?`<section class="download-owned"><strong>${plan.mode==='supplement'?'为现有本地对象补充组件':'本地已有相关资源'}</strong>${plan.localMatches.map((m,index)=>`<p>${e(m.path)}<br><small>${m.sameServer?'同一服务器':m.server?'已有 '+e(m.server)+' 版':'来源服务器未确认'} · ${m.match==='identity_conflict'?'身份冲突，未自动关联':!m.confirmed?'同名候选，身份待核对':m.valid?'引用完整':'引用缺失'}${m.variant==='hx'?' · HX 版本':''}</small><span class="download-match-actions"><button class="subtle-button" data-match="${index}" ${!m.valid?'disabled':''}>直接使用本地</button>${m.id&&m.confirmed?`<button class="subtle-button" data-repair="${e(m.id)}">重新下载／修复</button>`:''}${plan.mode!=='supplement'?`<button class="subtle-button" data-supplement="${index}" ${!m.valid?'disabled':''}>仅补充语音／资料</button>`:''}</span></p>`).join('')}<p>${plan.mode==='supplement'?'保留原模型、收藏和设置；仅下载所选组件并关联至这个对象。':'可直接使用已有对象，或单独补充语音和资料。'}</p></section>`:''}
   ${plan.warning?`<p class="online-error">${e(plan.warning)}</p>`:''}
   ${reuse?'<p>已有程序下载的副本。可直接使用，或单独补充语音和台词。</p>':`<div class="download-options"><div class="download-voice-options"><label>配音资源来源 <select id="downloadVoiceServer" class="select-control">${['auto','JP','CN','EN'].map(server=>`<option value="${server}" ${server===(plan.voiceFollowsServer?'auto':plan.voiceServer||plan.server)?'selected':''}>${server==='auto'?'跟随实际资源服务器':server}</option>`).join('')}</select></label><label>配音 <select id="downloadVoiceVariant" class="select-control">${Object.entries(Object.keys(plan.voiceOptions||{}).length?plan.voiceOptions:{[plan.voiceVariant||1]:plan.voiceVariant>1?'配音 '+plan.voiceVariant+'（待核对）':'来源默认配音'}).map(([id,label])=>`<option value="${id}" ${Number(id)===plan.voiceVariant?'selected':''}>${e(label)}</option>`).join('')}</select></label></div><label><input id="downloadVoice" type="checkbox" ${plan.voice?'checked':''}> 包含来源提供的角色语音</label><div class="download-languages"><span>台词文字</span>${['CN','JP','EN'].map(lang=>`<label><input data-download-language="${lang}" type="checkbox" ${plan.languages.includes(lang)?'checked':''}>${{CN:'中文',JP:'日文',EN:'英文'}[lang]}</label>`).join('')}</div><p>资源服务器、配音语言和台词文字分别以来源实际提供的内容为准；缺失文字保持为空。</p></div>
   <p>${plan.files.length} 个远程文件 + ${plan.generatedFiles.length} 个配置文件 · ${plan.files.every(f=>f.bytes!=null)?(plan.files.reduce((sum,f)=>sum+f.bytes,0)/1048576).toFixed(1)+' MiB':plan.files.some(f=>f.bytes!=null)?'已知 '+(plan.files.reduce((sum,f)=>sum+(f.bytes||0),0)/1048576).toFixed(1)+' MiB，部分大小未知':plan.estimateComplete?'来源未提供文件大小':'大小待查询'} <button id="estimateDownload" class="subtle-button">查询大小</button></p><details><summary>查看文件清单</summary>${plan.files.map(f=>`<div class="download-file">${e(f.relative)}${f.bytes!=null?' · '+(f.bytes/1024).toFixed(0)+' KiB':''}</div>`).join('')}</details>
   <p class="library-path">保存到：${e(plan.destination)}</p><p>${plan.forceDownload?'向当前来源核对全部文件；来源返回304且本地SHA256一致时复用，否则重新获取。校验成功后才更新资源引用。':'下载已转换资源；已有托管文件经 SHA256 核对后复用。'} 来源未提供全量校验码，原始外部文件保留。</p>`}${plan.replaceItemId?`<p id="redownloadTarget">修复对象：${e(plan.targetPath)}<br>保留收藏、备注和对象ID；成功后使用上方托管资源。</p>`:''}${plan.mode==='download'?'<label><input id="forceRedownload" type="checkbox"> 重新下载全部文件（跳过已有文件复用）</label>':''}
   <button id="confirmDownload" class="primary-button">${plan.mode==='redownload'?plan.replaceItemId?'重新下载并修复此对象':'重新下载全部文件':plan.mode==='supplement'?'补充到现有对象':reuse?'使用已下载壁纸':'加入下载队列'}</button>`;
  body.querySelectorAll('[data-repair]').forEach(b=>b.onclick=()=>this.plan(plan.key,{server:plan.server,mode:'redownload',
   replaceItemId:b.dataset.repair,voice:plan.voice,languages:plan.languages,autoFallback:plan.autoFallback,
   voiceServer:plan.voiceFollowsServer?null:plan.voiceServer,voiceVariant:plan.voiceVariant}));
  body.querySelectorAll('[data-match]').forEach((b,index)=>b.onclick=()=>{this.send('online.link',{key:plan.key,server:plan.server,path:plan.localMatches[index].path});d.close()});
  const update=(path=plan.targetPath)=>{this.previousPlanId=plan.id;this.expectedOptions={key:plan.key,server:body.querySelector('#downloadServer').value,voice:body.querySelector('#downloadVoice')?.checked??plan.voice,voiceServer:body.querySelector('#downloadVoiceServer')?.value==='auto'||!body.querySelector('#downloadVoiceServer')?null:body.querySelector('#downloadVoiceServer').value,autoFallback:body.querySelector('#downloadAutoFallback')?.checked??false,voiceVariant:Number(body.querySelector('#downloadVoiceVariant')?.value)||plan.voiceVariant||1,languages:reuse?plan.languages:[...body.querySelectorAll('[data-download-language]:checked')].map(b=>b.dataset.downloadLanguage),mode:plan.mode==='redownload'?'redownload':path?'supplement':'download',replaceItemId:plan.replaceItemId,path};body.querySelector('#confirmDownload').disabled=true;body.querySelector('#confirmDownload').textContent='正在更新清单…';this.requestPlan();};
  body.querySelectorAll('[data-supplement]').forEach(b=>b.onclick=()=>update(plan.localMatches[Number(b.dataset.supplement)].path));
  body.querySelector('#downloadAutoFallback')?.addEventListener('change',()=>update());body.querySelector('#downloadVoiceServer')?.addEventListener('change',()=>{body.querySelector('#downloadVoiceVariant').value='1';update();});body.querySelector('#downloadVoiceVariant')?.addEventListener('change',()=>update());body.querySelector('#downloadServer').onchange=()=>update();body.querySelector('#downloadVoice')?.addEventListener('change',()=>update());body.querySelectorAll('[data-download-language]').forEach(b=>b.onchange=()=>update());
  body.querySelector('#estimateDownload')?.addEventListener('click',ev=>{ev.target.disabled=true;ev.target.textContent='查询中…';this.send('online.estimate');});
  body.querySelector('#forceRedownload')?.addEventListener('change',()=>this.plan(plan.key,{server:plan.server,voice:plan.voice,languages:plan.languages,autoFallback:plan.autoFallback,voiceServer:plan.voiceFollowsServer?null:plan.voiceServer,voiceVariant:plan.voiceVariant,mode:'redownload'}));
  body.querySelector('#confirmDownload').onclick=()=>{if(reuse)this.send('online.link',{key:plan.key,server:plan.server,path:plan.installedPath});else this.send('online.enqueue',{id:plan.id});d.close()};
 }
 catalogResource(key){
  const items=this.data.items;
  if(this.jobCatalog?.items!==items)this.jobCatalog={items,byKey:new Map(items.map(item=>[item.key,item]))};
  return this.jobCatalog.byKey.get(key);
 }
 jobTitle(job){
  const resource=this.catalogResource(job.key);
  const language=WallpaperPolicy.language();
  const local=this.getLibrary()?.catalog?.items?.find(item=>item.id===job.libraryId)?.metadata;
  const combined=[...new Set(['shipNames','skinNames'].map(field=>resource?.[field]?.[language]||local?.[field]?.[language]).filter(Boolean))].join(' · ');
  return combined||job.title;
 }
 jobProgress(job){
  const template=job.reusedBytes>0?'{done}/{total} 个文件 · 已下载 {downloaded} MiB · 已复用 {reused} MiB'
   :'{done}/{total} 个文件 · 已下载 {downloaded} MiB';
  return AppI18n.format(template,{
   done:job.completedFiles,total:job.totalFiles,downloaded:(job.downloadedBytes/1048576).toFixed(1),
   reused:(job.reusedBytes/1048576).toFixed(1)
  });
 }
 updateJobs(){for(const j of this.data.jobs){const row=document.querySelector('[data-download-job="'+j.id+'"]');if(!row)continue;const p=row.querySelector('progress');p.value=j.completedFiles;p.max=Math.max(1,j.totalFiles);row.querySelector('[data-job-title]').textContent=this.jobTitle(j);row.querySelector('[data-job-progress]').textContent=this.jobProgress(j);const detail=row.querySelector('[data-job-detail]');detail.classList.toggle('library-path',Boolean(j.currentFile||!j.error));detail.textContent=j.currentFile||j.error||j.destination;const source=row.querySelector('[data-job-source]');if(source)source.textContent=j.key+' · '+j.server+' · '+({queued:'等待中',downloading:'下载中',validating:'校验并入库',paused:'已暂停',cancelled:'已取消',failed:'失败',completed:'已完成'}[j.status]||j.status);const warning=row.querySelector('[data-job-warning]');if(warning){warning.hidden=!j.warning;warning.textContent=j.warning||'';}}}
 jobsHtml(){const e=this.esc;const labels={queued:'等待中',downloading:'下载中',validating:'校验并入库',paused:'已暂停',cancelled:'已取消',failed:'失败',completed:'已完成'};
  return `<header class="resource-heading"><div><h1>下载任务</h1><p>支持暂停、继续、失败重试；已完成资源自动加入本地库。</p></div><div class="online-header-actions"><button class="subtle-button" data-queue-control="pause">暂停全部</button><button class="subtle-button" data-queue-control="resume">继续暂停项</button><button class="subtle-button" data-queue-control="cancel">取消未完成项</button></div></header>${this.data.batch?`<section class="download-secondary-plan"><strong>批量规划 · ${e(({planning:'正在添加',paused:'已暂停',cancelled:'已取消',completed:'已完成'})[this.data.batch.status]||this.data.batch.status)}</strong><p>${this.data.batch.cursor}/${this.data.batch.total} 项已核对 · 加入 ${this.data.batch.added} 项 · 跳过 ${this.data.batch.skipped} 项</p>${this.data.batch.status==='planning'?'<button class="subtle-button" data-batch-control="pause">暂停添加</button>':this.data.batch.status==='paused'?'<button class="subtle-button" data-batch-control="resume">继续剩余项目</button>':''}</section>`:''}${this.error?`<p class="online-error">${e(this.error)}</p>`:''}<div class="download-jobs">${this.data.jobs.slice().reverse().map(j=>`<article class="download-job" data-download-job="${e(j.id)}"><div><h3 data-job-title data-i18n-ignore>${e(this.jobTitle(j))}</h3><p data-job-source>${e(j.key)} · ${e(j.server)} · ${labels[j.status]||j.status}</p><progress value="${j.completedFiles}" max="${Math.max(1,j.totalFiles)}"></progress><p data-job-progress data-i18n-ignore>${e(this.jobProgress(j))}</p><p data-job-detail class="${j.currentFile||!j.error?'library-path':''}">${e(j.currentFile||j.error||j.destination)}</p><p class="online-error" data-job-warning ${j.warning?'':'hidden'}>${e(j.warning||'')}</p></div><div>${['queued','downloading'].includes(j.status)?`<button class="subtle-button" data-job-action="pause" data-job-id="${j.id}">暂停</button><button class="subtle-button" data-job-action="cancel" data-job-id="${j.id}">取消</button>`:''}${['paused','failed','cancelled'].includes(j.status)?`<button class="primary-button" data-job-action="retry" data-job-id="${j.id}">${j.status==='failed'?'重试':'继续'}</button>`:''}${j.status==='completed'?`<button class="subtle-button" data-job-redownload="${e(j.id)}">重新下载／修复</button>`:''}${j.libraryId?`<button class="primary-button" data-job-use="${e(j.libraryId)}">使用</button>`:''}</div></article>`).join('')||'<div class="resource-empty">暂无下载任务</div>'}</div>`;
 }
};
