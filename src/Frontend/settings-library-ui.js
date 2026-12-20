// Shared compact filters and paging: no modal card expansion.
window.LibraryUi={
 wikiFilters:[['wikiFactions','阵营','faction'],['wikiRarities','稀有度','rarity'],['wikiHullTypes','舰种','hullType'],['wikiClassifications','角色分类','classifications']],
 types:['live2d','spine','picture'],labels:{live2d:'Live2D',spine:'动态壁纸',picture:'图片集'},
 filterHtml(prefix,state,esc,items=[]){const kinds=state.kinds||this.types,{tabs,panels}=this.characterFiltersHtml(prefix,state,esc,items);return `<details class="library-filter-menu"><summary>筛选 · ${kinds.map(k=>this.labels[k]).join(' / ')||'未选类型'}</summary><div class="library-filter-popover"><strong>类型（可多选）</strong>${this.types.map(k=>`<label><input type="checkbox" data-${prefix}-kind="${k}" ${kinds.includes(k)?'checked':''}> ${this.labels[k]}</label>`).join('')}<label>资料匹配<select id="${prefix}Identity" class="select-control">${[['all','全部'],['matched','已匹配'],['unmatched','未匹配 / 有冲突']].map(([k,v])=>`<option value="${k}" ${state.identity===k?'selected':''}>${v}</option>`).join('')}</select></label><label>资源状态<select id="${prefix}Availability" class="select-control">${[['all','全部'],['valid','可使用'],['invalid','失效 / 文件缺失']].map(([k,v])=>`<option value="${k}" ${state.availability===k?'selected':''}>${v}</option>`).join('')}</select></label><label>预览缓存<select id="${prefix}Preview" class="select-control">${[['all','全部'],['network','有网络缩略图'],['actual','有实际画面'],['missing','暂无预览缓存']].map(([k,v])=>`<option value="${k}" ${state.preview===k?'selected':''}>${v}</option>`).join('')}</select></label>${tabs}<button id="${prefix}ResetFilters" class="subtle-button">清除筛选</button></div>${panels}</details>`;},
 matches(item,filters,remote=null){const matched=!!remote||item?.metadata?.identityStatus==='confirmed';if(!this.matchesCharacter(item,filters,remote))return false;return(filters.identity!=='matched'||matched)&&(filters.identity!=='unmatched'||!matched)&&(filters.availability!=='valid'||item?.valid)&&(filters.availability!=='invalid'||item&&!item.valid)&&(filters.preview!=='network'||item?.hasNetworkThumbnail)&&(filters.preview!=='actual'||item?.hasThumbnail)&&(filters.preview!=='missing'||!item?.hasNetworkThumbnail&&!item?.hasThumbnail);},
 characterFiltersHtml(prefix,filters,esc,items){
  const records=items.map(item=>item.metadata?.wikiCharacter||item.wikiCharacter).filter(Boolean);
  const tabs=[],panels=[];
  const add=(key,label,body,count=0)=>{
   const id=prefix+'WikiPanel-'+key;
   tabs.push(`<button type="button" class="wiki-filter-trigger" data-wiki-panel="${id}" aria-controls="${id}" aria-expanded="false"><span>${label}</span><small>${count||'全部'}</small><span aria-hidden="true">›</span></button>`);
   panels.push(`<section id="${id}" class="library-filter-popover wiki-filter-panel" aria-label="${label}" hidden><header><strong>${label}</strong><button type="button" class="resource-icon wiki-filter-close" aria-label="关闭角色筛选">×</button></header><div class="wiki-filter-panel-body">${body}</div></section>`);
  };
  for(const[key,label,field] of this.wikiFilters){
   const selected=filters[key]||[];
   const labelFor=value=>this.characterValue(field,value);
   const options=[...new Set([...records.flatMap(record=>Array.isArray(record[field])?record[field]:[record[field]]),...selected].filter(value=>value&&value!=='__unknown__'))]
    .sort((a,b)=>labelFor(a).localeCompare(labelFor(b),window.AppI18n?.language||'zh-CN',{numeric:true}));
   if(field==='rarity')options.sort((a,b)=>['N','R','SR','SSR','UR'].indexOf(a)-['N','R','SR','SSR','UR'].indexOf(b));
   const body=[...options,'__unknown__'].map(value=>`<label><input type="checkbox" data-${prefix}-character-filter="${key}" value="${esc(value)}" ${selected.includes(value)?'checked':''}>${value==='__unknown__'?'<span>资料未确认</span>':`<span data-i18n-ignore>${esc(labelFor(value))}</span>`}</label>`).join('');
   add(key,label,body,selected.length);
  }
  const fields=[['WikiNumber','角色编号','text','wikiNumber'],['CharacterReleaseFrom','角色实装起始日期','date','characterReleaseFrom'],['CharacterReleaseTo','角色实装结束日期','date','characterReleaseTo']];
  add('dates','编号与实装日期',fields.map(([id,label,type,key])=>`<label class="wiki-filter-input"><span>${label}</span><input id="${prefix}${id}" class="text-control" type="${type}" ${type==='text'?'placeholder="NO.071 / Collab001"':''} value="${esc(filters[key]||'')}"></label>`).join(''),fields.filter(([, , ,key])=>filters[key]).length);
  return {tabs:`<fieldset class="wiki-filter-fields"><legend>Wiki角色资料</legend>${tabs.join('')}</fieldset>`,panels:panels.join('')};
 },
 matchesCharacter(item,filters,remote=null){
  const record=item?.metadata?.wikiCharacter||item?.wikiCharacter||remote?.wikiCharacter;
  for(const[key,,field] of this.wikiFilters){
   const selected=filters[key]||[];
   if(!selected.length)continue;
   const raw=record?.[field],values=(Array.isArray(raw)?raw:[raw]).filter(Boolean);
   if(!values.length){if(!selected.includes('__unknown__'))return false;}
   else if(!selected.some(value=>values.includes(value)))return false;
  }
  const number=(filters.wikiNumber||'').trim().toLowerCase().replace(/^no\./,'');
  if(number&&!String(record?.number||'').toLowerCase().replace(/^no\./,'').includes(number))return false;
  const date=record?.releaseDate;
  if(filters.characterReleaseFrom&&(!date||date<filters.characterReleaseFrom))return false;
  if(filters.characterReleaseTo&&(!date||date>filters.characterReleaseTo))return false;
  return true;
 },
 characterValue(field,value){
  if(Array.isArray(value))return value.map(entry=>this.characterValue(field,entry)).join(' / ');
  return value?window.AppI18n?.gameTerm(field,value)??value:'';
 },
 characterInfoHtml(record,esc){
  record??={};
  const rarity=[...new Set([record.rarity,this.characterValue('rarityName',record.rarityName)].filter(Boolean))].join(' · ');
  const fields=[['角色编号',record.number],['阵营',this.characterValue('faction',record.faction)],['稀有度',rarity],['舰种',this.characterValue('hullType',record.hullType)],['角色分类',this.characterValue('classifications',record.classifications)],['角色实装日期',record.releaseDate]];
  if(record.hasRetrofit){fields.push(['改造后稀有度',record.retrofitRarity]);if(record.retrofitDate)fields.push(['改造实装日期',record.retrofitDate]);}
  return `<section class="wiki-character-info"><dl>${fields.map(([label,value])=>`<div class="wiki-character-row"><dt>${esc(label)}</dt><dd>${value?`<span data-i18n-ignore>${esc(value)}</span>`:'待确认'}</dd></div>`).join('')}</dl>${record.sourceUrl?`<a href="${esc(record.sourceUrl)}" target="_blank" rel="noopener">Wiki角色资料来源</a>`:''}</section>`;
 },
 bindChoices(){
  for(const input of document.querySelectorAll('[data-library-choice] input')){
   input.onchange=()=>{
    const select=document.getElementById(input.name);
    select.value=input.value;select.dispatchEvent(new Event('change',{bubbles:true}));
   };
  }
 },
 menuHtml(id,label,options,value,extra=''){
  const current=options.find(([key])=>key===value)?.[1]||'全部';
  return `<details class="library-filter-menu"><summary>${label} · ${current}</summary><div class="library-filter-popover">${extra}${WallpaperPolicy.choicesHtml(id,options,value,label)}</div></details>`;
 },
 closePopovers(except=null){for(const d of document.querySelectorAll('.library-filter-menu[open]'))if(d!==except)d.open=false;},
 positionWikiPanel(menu){
  const panel=menu.querySelector('.wiki-filter-panel:not([hidden])');
  if(!panel||!menu.open)return;
  const trigger=menu.querySelector(`[aria-controls="${panel.id}"]`);
  const main=menu.querySelector('.library-filter-popover').getBoundingClientRect();
  const anchor=trigger.getBoundingClientRect();
  const width=panel.offsetWidth,gap=8;
  const right=main.right+gap,left=main.left-width-gap;
  const sideways=right+width<=innerWidth-gap?right:left>=gap?left:null;
  panel.classList.toggle('wiki-filter-overlay',sideways===null);
  panel.style.left=(sideways??Math.max(gap,Math.min(main.left,innerWidth-width-gap)))+'px';
  const top=sideways===null?main.top:Math.max(main.top,Math.min(anchor.top,main.bottom-32));
  panel.style.top=Math.max(gap,Math.min(top,innerHeight-panel.offsetHeight-gap))+'px';
 },
 showWikiPanel(menu,id){
  for(const panel of menu.querySelectorAll('.wiki-filter-panel'))panel.hidden=panel.id!==id;
  for(const button of menu.querySelectorAll('[data-wiki-panel]'))button.setAttribute('aria-expanded',String(button.dataset.wikiPanel===id));
  if(id)this.positionWikiPanel(menu);
 },
 positionPopovers(){
  if(!this._popoverEventsBound){
   this._popoverEventsBound=true;
   document.addEventListener('pointerdown',event=>{
    const menu=event.target.closest?.('.library-filter-menu');
    this.closePopovers(menu);
    if(menu&&event.target.closest('summary')===menu.querySelector('summary'))this.showWikiPanel(menu,null);
   },true);
   const closeIfOutside=event=>{if(!event.target.closest?.('.library-filter-popover,.sort-popover'))this.closePopovers();};
   document.addEventListener('wheel',closeIfOutside,{capture:true,passive:true});
   document.addEventListener('scroll',closeIfOutside,{capture:true,passive:true});
   document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    const panel=document.querySelector('.library-filter-menu[open] .wiki-filter-panel:not([hidden])');
    if(!panel){this.closePopovers();return;}
    const menu=panel.closest('.library-filter-menu');
    this.showWikiPanel(menu,null);
    menu.querySelector(`[aria-controls="${panel.id}"]`)?.focus({preventScroll:true});
    event.preventDefault();
   },true);
   window.addEventListener('resize',()=>this.closePopovers());
  }
  for(const menu of document.querySelectorAll('.library-filter-menu')){
   if(menu.dataset.positioned)continue;
   menu.dataset.positioned='1';
   const main=menu.querySelector('.library-filter-popover,.sort-popover');
   if(!main)continue;
   const position=()=>{
    if(!menu.open){this.showWikiPanel(menu,null);return;}
    this.closePopovers(menu);
    const box=menu.getBoundingClientRect();
    Object.assign(main.style,{position:'fixed',left:Math.max(8,Math.min(box.left,innerWidth-main.offsetWidth-12))+'px',
     right:'auto',top:Math.max(8,Math.min(box.bottom+4,innerHeight-main.offsetHeight-12))+'px'});
    this.positionWikiPanel(menu);
   };
   menu.addEventListener('toggle',position);
   main.addEventListener('scroll',()=>this.positionWikiPanel(menu),{passive:true});
   menu.querySelectorAll('[data-wiki-panel]').forEach(button=>button.onclick=()=>{
    const opening=button.getAttribute('aria-expanded')!=='true';
    this.showWikiPanel(menu,opening?button.dataset.wikiPanel:null);
    if(opening)document.getElementById(button.dataset.wikiPanel)?.querySelector('.wiki-filter-panel-body input')?.focus({preventScroll:true});
   });
   menu.querySelectorAll('.wiki-filter-close').forEach(button=>button.onclick=()=>{
    const id=button.closest('.wiki-filter-panel').id;
    this.showWikiPanel(menu,null);
    menu.querySelector(`[aria-controls="${id}"]`)?.focus({preventScroll:true});
   });
   if(menu.open)position();
  }
 },
 bindFilters(prefix,state,change){const original=change;change=()=>{
  const readMenu=()=>document.querySelector(`#${prefix}ResetFilters`)?.closest('.library-filter-menu');
  const current=readMenu(),scroll=current?.querySelector('.library-filter-popover')?.scrollTop||0;
  const panel=current?.querySelector('.wiki-filter-panel:not([hidden])');
  const panelScroll=panel?.scrollTop||0;
  const active=panel?.contains(document.activeElement)?document.activeElement:null;
  original();
  const menu=readMenu();
  if(menu&&current?.open){
   menu.open=true;
   menu.querySelector('.library-filter-popover').scrollTop=scroll;
   if(panel){
    this.showWikiPanel(menu,panel.id);
    const next=document.getElementById(panel.id);
    if(next)next.scrollTop=panelScroll;
    if(active){
     const input=active.id?document.getElementById(active.id):[...next?.querySelectorAll('input')||[]].find(input=>input.value===active.value);
     input?.focus({preventScroll:true});
    }
   }
  }
 };const root=document;root.querySelectorAll(`[data-${prefix}-kind]`).forEach(e=>e.onchange=()=>{state.kinds=[...root.querySelectorAll(`[data-${prefix}-kind]:checked`)].map(e=>e.getAttribute('data-'+prefix+'-kind'));change();});for(const [id,key]of [['Identity','identity'],['Availability','availability'],['Preview','preview']])root.querySelector('#'+prefix+id)?.addEventListener('change',e=>{state[key]=e.target.value;change();});root.querySelectorAll(`[data-${prefix}-character-filter]`).forEach(input=>input.addEventListener('change',()=>{const key=input.getAttribute('data-'+prefix+'-character-filter');state[key]=[...root.querySelectorAll(`[data-${prefix}-character-filter="${key}"]:checked`)].map(box=>box.value);change();}));for(const[id,key]of [['WikiNumber','wikiNumber'],['CharacterReleaseFrom','characterReleaseFrom'],['CharacterReleaseTo','characterReleaseTo']])root.querySelector('#'+prefix+id)?.addEventListener('change',e=>{state[key]=e.target.value;change();});root.querySelector('#'+prefix+'ResetFilters')?.addEventListener('click',()=>{Object.assign(state,{kinds:[...this.types],identity:'all',availability:'all',preview:'all',wikiFactions:[],wikiRarities:[],wikiHullTypes:[],wikiClassifications:[],wikiNumber:'',characterReleaseFrom:'',characterReleaseTo:''});change();});},
 pager(prefix,page,pages,total,groups){
  const count=total===undefined?'':AppI18n.format('共 {total} 项',{total})+(groups==null?'':' · '+AppI18n.format('{count} 组',{count:groups}));
  return `<footer class="resource-pagination"><span data-i18n-ignore>${count}</span><div><button id="${prefix}Prev" class="resource-icon" aria-label="上一页" ${page?'':'disabled'}>‹</button><span>${page+1} / ${pages}</span><button id="${prefix}Next" class="resource-icon" aria-label="下一页" ${page+1<pages?'':'disabled'}>›</button><label class="page-jump">跳至 <input id="${prefix}Jump" type="number" min="1" max="${pages}" value="${page+1}" aria-label="跳转页码"></label><button id="${prefix}Go" class="subtle-button">跳转</button><button id="${prefix}Top" class="subtle-button">回到顶部 ↑</button></div></footer>`;
 },
 installSearchClear(){
  for(const input of document.querySelectorAll('#content input')){
   if(input.dataset.clearSearch||!(/搜索|search/i.test(input.placeholder||'')||input.type==='search'))continue;
   input.dataset.clearSearch='1';const wrapper=document.createElement('span');wrapper.className='search-clear-wrap';input.before(wrapper);wrapper.append(input);
   const button=document.createElement('button');button.type='button';button.className='search-clear';button.textContent='×';button.title='清空搜索';button.setAttribute('aria-label','清空搜索');wrapper.append(button);
   const sync=()=>button.hidden=!input.value;input.addEventListener('input',sync);sync();
   button.addEventListener('pointerdown',e=>e.preventDefault());
   button.onclick=()=>{const id=input.id;input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));if(input.isConnected)input.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById(id)?.focus();};
  }
 },
 top(){const node=document.querySelector('#content');node?.scrollTo({top:0,behavior:'smooth'});node?.parentElement?.scrollTo({top:0,behavior:'smooth'});},
 bindPager(prefix,page,pages,change){const $=s=>document.querySelector(s),go=n=>{if(!Number.isFinite(n))return;change(Math.max(0,Math.min(pages-1,Math.floor(n))));};$('#'+prefix+'Prev')?.addEventListener('click',()=>go(page-1));$('#'+prefix+'Next')?.addEventListener('click',()=>go(page+1));const jump=()=>go(Number($('#'+prefix+'Jump').value)-1);$('#'+prefix+'Go')?.addEventListener('click',jump);$('#'+prefix+'Jump')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();jump();}});$('#'+prefix+'Top')?.addEventListener('click',()=>this.top());}
};
