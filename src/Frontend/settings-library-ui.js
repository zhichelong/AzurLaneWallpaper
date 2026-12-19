// Shared compact filters and paging: no modal card expansion.
window.LibraryUi={
 types:['live2d','spine','picture'],labels:{live2d:'Live2D',spine:'动态壁纸',picture:'图片集'},
 filterHtml(prefix,state,esc,items=[]){const kinds=state.kinds||this.types;return `<details class="library-filter-menu"><summary>筛选 · ${kinds.map(k=>this.labels[k]).join(' / ')||'未选类型'}</summary><div class="library-filter-popover"><strong>类型（可多选）</strong>${this.types.map(k=>`<label><input type="checkbox" data-${prefix}-kind="${k}" ${kinds.includes(k)?'checked':''}> ${this.labels[k]}</label>`).join('')}<label>资料匹配<select id="${prefix}Identity" class="select-control">${[['all','全部'],['matched','已匹配'],['unmatched','未匹配 / 有冲突']].map(([k,v])=>`<option value="${k}" ${state.identity===k?'selected':''}>${v}</option>`).join('')}</select></label><label>资源状态<select id="${prefix}Availability" class="select-control">${[['all','全部'],['valid','可使用'],['invalid','失效 / 文件缺失']].map(([k,v])=>`<option value="${k}" ${state.availability===k?'selected':''}>${v}</option>`).join('')}</select></label><label>预览缓存<select id="${prefix}Preview" class="select-control">${[['all','全部'],['network','有网络缩略图'],['actual','有实际画面'],['missing','暂无预览缓存']].map(([k,v])=>`<option value="${k}" ${state.preview===k?'selected':''}>${v}</option>`).join('')}</select></label>${this.characterFiltersHtml(prefix,state,esc,items)}<button id="${prefix}ResetFilters" class="subtle-button">清除筛选</button></div></details>`;},
 matches(item,filters,remote=null){const matched=!!remote||item?.metadata?.identityStatus==='confirmed';if(!this.matchesCharacter(item,filters,remote))return false;return(filters.identity!=='matched'||matched)&&(filters.identity!=='unmatched'||!matched)&&(filters.availability!=='valid'||item?.valid)&&(filters.availability!=='invalid'||item&&!item.valid)&&(filters.preview!=='network'||item?.hasNetworkThumbnail)&&(filters.preview!=='actual'||item?.hasThumbnail)&&(filters.preview!=='missing'||!item?.hasNetworkThumbnail&&!item?.hasThumbnail);},
 characterFiltersHtml(prefix,filters,esc,items){
  const records=items.map(item=>item.metadata?.wikiCharacter||item.wikiCharacter).filter(Boolean);
  const sets=[['wikiFactions','阵营','faction'],['wikiRarities','稀有度','rarity'],['wikiHullTypes','舰种','hullType'],['wikiClassifications','角色分类','classifications']];
  const groups=sets.map(([key,label,field])=>{
   const selected=filters[key]||[];
   const options=[...new Set([...records.flatMap(record=>Array.isArray(record[field])?record[field]:[record[field]]),...selected].filter(value=>value&&value!=='__unknown__'))].sort((a,b)=>a.localeCompare(b,'zh',{numeric:true}));
   if(field==='rarity')options.sort((a,b)=>['N','R','SR','SSR','UR'].indexOf(a)-['N','R','SR','SSR','UR'].indexOf(b));
   return `<details class="wiki-filter-group" ${selected.length?'open':''}><summary>${label} · ${selected.length?selected.length+'项':'全部'}</summary><div>${[...options,'__unknown__'].map(value=>`<label><input type="checkbox" data-${prefix}-character-filter="${key}" value="${esc(value)}" ${selected.includes(value)?'checked':''}> ${esc(value==='__unknown__'?'资料未确认':value)}</label>`).join('')}</div></details>`;
  }).join('');
  return `<fieldset class="wiki-filter-fields"><legend>Wiki角色资料</legend>${groups}<label>角色编号<input id="${prefix}WikiNumber" class="text-control" placeholder="NO.071 / Collab001" value="${esc(filters.wikiNumber||'')}"></label><label>角色实装起始日期<input id="${prefix}CharacterReleaseFrom" class="text-control" type="date" value="${esc(filters.characterReleaseFrom||'')}"></label><label>角色实装结束日期<input id="${prefix}CharacterReleaseTo" class="text-control" type="date" value="${esc(filters.characterReleaseTo||'')}"></label></fieldset>`;
 },
 matchesCharacter(item,filters,remote=null){
  const record=item?.metadata?.wikiCharacter||item?.wikiCharacter||remote?.wikiCharacter;
  for(const[key,field]of [['wikiFactions','faction'],['wikiRarities','rarity'],['wikiHullTypes','hullType'],['wikiClassifications','classifications']]){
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
 characterInfoHtml(record,esc){
  record??={};
  const fields=[['角色编号',record.number],['阵营',record.faction],['稀有度',[record.rarity,record.rarityName].filter(Boolean).join(' · ')],['舰种',record.hullType],['角色分类',record.classifications?.join(' / ')],['角色实装日期',record.releaseDate||'待确认']];
  if(record.hasRetrofit){fields.push(['改造后稀有度',record.retrofitRarity||'待确认']);if(record.retrofitDate)fields.push(['改造实装日期',record.retrofitDate]);}
  return `<section class="wiki-character-info"><dl>${fields.map(([label,value])=>`<div class="wiki-character-row"><dt>${esc(label)}</dt><dd data-i18n-ignore>${esc(value||'待确认')}</dd></div>`).join('')}</dl>${record.sourceUrl?`<a href="${esc(record.sourceUrl)}" target="_blank" rel="noopener">Wiki角色资料来源</a>`:''}</section>`;
 },
 bindChoices(){
  for(const input of document.querySelectorAll('[data-library-choice] input')){
   input.onchange=()=>{
    const select=document.getElementById(input.name);
    select.value=input.value;select.dispatchEvent(new Event('change',{bubbles:true}));
   };
  }
 },
 menuHtml(id,label,options,value){
  const current=options.find(([key])=>key===value)?.[1]||'全部';
  return `<details class="library-filter-menu"><summary>${label} · ${current}</summary><div class="library-filter-popover">${WallpaperPolicy.choicesHtml(id,options,value,label)}</div></details>`;
 },
 closePopovers(except=null){for(const d of document.querySelectorAll('.library-filter-menu[open]'))if(d!==except)d.open=false;},
 positionPopovers(){if(!this._popoverEventsBound){this._popoverEventsBound=true;document.addEventListener('pointerdown',e=>this.closePopovers(e.target.closest?.('.library-filter-menu')),true);document.addEventListener('wheel',event=>{if(!event.target.closest?.('.library-filter-popover,.sort-popover'))this.closePopovers();},{capture:true,passive:true});document.addEventListener('scroll',event=>{if(!event.target.closest?.('.library-filter-popover,.sort-popover'))this.closePopovers();},{capture:true,passive:true});document.addEventListener('keydown',e=>{if(e.key==='Escape')this.closePopovers();},true);window.addEventListener('resize',()=>this.closePopovers());}for(const d of document.querySelectorAll('.library-filter-menu')){if(d.dataset.positioned)continue;d.dataset.positioned='1';const position=()=>{const p=d.querySelector('.library-filter-popover,.sort-popover');if(!p||!d.open)return;this.closePopovers(d);const r=d.getBoundingClientRect();Object.assign(p.style,{position:'fixed',left:Math.max(8,Math.min(r.left,innerWidth-p.offsetWidth-12))+'px',right:'auto',top:Math.max(8,Math.min(r.bottom+4,innerHeight-p.offsetHeight-12))+'px'});};d.addEventListener('toggle',position);}},
 bindFilters(prefix,state,change){const original=change;change=()=>{
  const readMenu=()=>document.querySelector(`#${prefix}ResetFilters`)?.closest('.library-filter-menu');
  const current=readMenu(),scroll=current?.querySelector('.library-filter-popover')?.scrollTop||0;
  const sections=[...current?.querySelectorAll('.wiki-filter-group')||[]].map(section=>section.open);
  original();
  const menu=readMenu();
  if(menu&&current?.open){
   menu.open=true;
   menu.querySelectorAll('.wiki-filter-group').forEach((section,index)=>section.open=section.open||sections[index]);
   menu.querySelector('.library-filter-popover').scrollTop=scroll;
  }
 };const root=document;root.querySelectorAll(`[data-${prefix}-kind]`).forEach(e=>e.onchange=()=>{state.kinds=[...root.querySelectorAll(`[data-${prefix}-kind]:checked`)].map(e=>e.getAttribute('data-'+prefix+'-kind'));change();});for(const [id,key]of [['Identity','identity'],['Availability','availability'],['Preview','preview']])root.querySelector('#'+prefix+id)?.addEventListener('change',e=>{state[key]=e.target.value;change();});root.querySelectorAll(`[data-${prefix}-character-filter]`).forEach(input=>input.addEventListener('change',()=>{const key=input.getAttribute('data-'+prefix+'-character-filter');state[key]=[...root.querySelectorAll(`[data-${prefix}-character-filter="${key}"]:checked`)].map(box=>box.value);change();}));for(const[id,key]of [['WikiNumber','wikiNumber'],['CharacterReleaseFrom','characterReleaseFrom'],['CharacterReleaseTo','characterReleaseTo']])root.querySelector('#'+prefix+id)?.addEventListener('change',e=>{state[key]=e.target.value;change();});root.querySelector('#'+prefix+'ResetFilters')?.addEventListener('click',()=>{Object.assign(state,{kinds:[...this.types],identity:'all',availability:'all',preview:'all',wikiFactions:[],wikiRarities:[],wikiHullTypes:[],wikiClassifications:[],wikiNumber:'',characterReleaseFrom:'',characterReleaseTo:''});change();});},
 pager(prefix,page,pages,total){return `<footer class="resource-pagination"><span>${total===undefined?'':'共 '+total+' 项'}</span><div><button id="${prefix}Prev" class="resource-icon" aria-label="上一页" ${page?'':'disabled'}>‹</button><span>${page+1} / ${pages}</span><button id="${prefix}Next" class="resource-icon" aria-label="下一页" ${page+1<pages?'':'disabled'}>›</button><label class="page-jump">跳至 <input id="${prefix}Jump" type="number" min="1" max="${pages}" value="${page+1}" aria-label="跳转页码"></label><button id="${prefix}Go" class="subtle-button">跳转</button><button id="${prefix}Top" class="subtle-button">回到顶部 ↑</button></div></footer>`;},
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
