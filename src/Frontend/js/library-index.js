// Logical list rows only. This never deletes, moves or rewrites local copies.
globalThis.ResourceCatalogIndex=class {
 static identity(item){const m=item.metadata;return m?.identityStatus==='confirmed'&&m.skinId!=null?item.kind+':'+String(m.skinId):null;}
 static edition(item){const server=item.metadata?.sourceClient?.client;return server==='CN'?'CN':server?'International':'unknown';}
 static merge(online,locals,currentId,edition='all'){
  const rows=online.map(remote=>({key:remote.key,kind:remote.kind,remote,locals:[]})),byIdentity=new Map();
  for(const row of rows){const key=row.kind+':'+String(row.remote.skinId);if(!byIdentity.has(key))byIdentity.set(key,[]);byIdentity.get(key).push(row);}
  for(const local of locals.filter(i=>i.kind!=='video')){
   const identity=this.identity(local),candidates=byIdentity.get(identity)||[];
   const row=candidates.find(r=>r.remote?.asset.toLowerCase()===local.name.toLowerCase())||(candidates.length===1?candidates[0]:null);
   if(row)row.locals.push(local);else{const added={key:identity?'identity:'+identity:'local:'+local.id,kind:local.kind,remote:null,locals:[local]};rows.push(added);if(identity&&!candidates.length)byIdentity.set(identity,[added]);}
  }
  for(const row of rows){
   const relevant=row.locals.filter(i=>edition==='all'||this.edition(i)===edition);
   const choose=list=>list.find(i=>i.id===currentId&&i.valid)||list.find(i=>i.valid)||list.find(i=>i.id===currentId)||list[0];
   row.local=choose(relevant)||choose(row.locals);row.owned=row.locals.some(i=>i.valid);row.hasLocal=row.locals.length>0;
   const local=row.local,m=local?.metadata||{},remote=row.remote;
   row.title=globalThis.WallpaperPolicy?WallpaperPolicy.title(local||remote):local?.notes?.title||(m.identityStatus==='confirmed'&&m.displayName)||remote?.title||local?.name||remote?.asset||row.key;
   row.groupId=(m.identityStatus==='confirmed'&&m.groupId)||remote?.groupId;
   const names=(m.identityStatus==='confirmed'&&m.shipNames)||remote?.shipNames||{};
   row.character=globalThis.WallpaperPolicy?WallpaperPolicy.text(names)||row.title:names.CN||names.EN||names.JP||row.title;
   row.search=[row.title,remote?.asset,remote?.groupId,remote?.skinId,remote?.wikiCharacter?.number,m.wikiCharacter?.number,...Object.values(remote?.shipNames||{}),...Object.values(remote?.skinNames||{}),...row.locals.flatMap(i=>[i.name,i.notes?.title,i.metadata?.groupId,i.metadata?.skinId,...Object.values(i.metadata?.shipNames||{}),...Object.values(i.metadata?.skinNames||{})])].filter(Boolean).join(' ').toLowerCase();
   row.catalogFirstSeenAt=remote?.catalogFirstSeenAt||local?.catalogFirstSeenAt||null;
   row.editions=new Set([...(remote?.servers||[]).map(s=>s==='CN'?'CN':'International'),...row.locals.map(i=>this.edition(i))]);
  }
  return rows;
 }
 static wikiCharacter(row){return row.local?.metadata?.wikiCharacter||row.remote?.wikiCharacter;}
 static date(value){
  const time=/^\d{4}-\d{2}-\d{2}$/.test(value||'')?Date.parse(value):NaN;
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value?time:null;
 }
 static isRetrofit(item){
  if(!item)return false;
  const meta=item.metadata||item;
  // A character may have a retrofit date even when this item is an unrelated outfit.
  return [item.asset,item.name,meta.resourceName].some(name=>/_g(?:_hx)?$/i.test(name||''))||
   /(?:[·・]改|改造)$/.test(meta.skinNames?.CN||'')||/改$/.test(meta.skinNames?.JP||'')||
   /\(Retrofit\)$/i.test(meta.skinNames?.EN||'');
 }
 static rarity(row){
  const character=this.wikiCharacter(row);
  if(this.isRetrofit(row.local)||this.isRetrofit(row.remote))return character?.retrofitRarity||character?.rarity||'';
  return character?.rarity||'';
 }
 static mixedRelease(row){
  const character=this.wikiCharacter(row);
  const retrofit=[row.remote,row.local].some(item=>this.isRetrofit(item))?this.date(character?.retrofitDate):null;
  if(retrofit!==null)return {value:retrofit,field:'retrofitRelease'};
  const skin=this.wikiReleaseDate(row);
  if(skin!==null)return {value:skin,field:'release'};
  const debut=this.date(character?.releaseDate);
  return debut===null?null:{value:debut,field:'characterRelease'};
 }
 static dateGroups={date:'release',mixedRelease:'mixedRelease',catalogFirstSeen:'catalogFirstSeen',addedDate:'modified',viewedDate:'visited'};
 static dateGroupOptions(unit,count){
  const max={day:3650,month:120,year:100};
  const selected=Object.hasOwn(max,unit)?unit:'month';
  return {unit:selected,count:Math.min(max[selected],Math.max(1,Math.trunc(Number(count))||1)),max:max[selected]};
 }
 static dateRange(value,unit,count){
  const day=86400000;
  let start,end;
  if(unit==='day'){
   start=Math.floor(value/day/count)*count*day;
   end=start+count*day-day;
  }else{
   const date=new Date(value),year=date.getUTCFullYear(),month=date.getUTCMonth();
   const index=unit==='year'?year:year*12+month;
   const first=Math.floor(index/count)*count;
   const boundary=index=>{
    const result=new Date(0);
    result.setUTCFullYear(unit==='year'?index:Math.floor(index/12),unit==='year'?0:index%12,1);
    return result.valueOf();
   };
   start=boundary(first);
   end=boundary(first+count)-day;
  }
  const iso=time=>new Date(time).toISOString().slice(0,10);
  return {start,label:start===end?iso(start):iso(start)+'~'+iso(end)};
 }
 static wikiReleaseDate(row){
  for(const record of [row.remote?.wikiInfo,row.local?.metadata?.wikiInfo,...row.locals.map(item=>item.metadata?.wikiInfo)]){
   const date=record?.status==='reported_by_wiki'?this.date(record.date):null;
   if(date!==null)return date;
  }
  return null;
 }
 static characterNumber(row){
  const match=/^(?:no\.\s*)?([a-z]*)(\d+)$/i.exec(this.wikiCharacter(row)?.number?.trim()||'');
  if(!match)return null;
  const prefix=match[1].toLowerCase();
  const family={collab:'联动编号 · NO.Collab',plan:'方案编号 · NO.Plan',meta:'META 编号 · NO.META'}[prefix]||
   (prefix?'其他编号 · '+match[1]:'常规编号 · NO.');
  return {prefix,family,sort:prefix+match[2]};
 }
 static compareMetric(a,b,direction='asc'){
  if(a==null)return b==null?0:1;
  if(b==null)return -1;
  return (direction==='asc'?1:-1)*(typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b),'zh',{numeric:true}));
 }
 static releaseDate(row,edition='all'){
  const values=[];
  if(edition==='all')for(const record of [row.remote?.wikiInfo,...row.locals.map(i=>i.metadata?.wikiInfo)])if(record?.status==='reported_by_wiki'&&/^\d{4}-\d{2}-\d{2}$/.test(record.date||'')){const n=Date.parse(record.date);if(Number.isFinite(n))values.push(n);}
  for(const local of row.locals)for(const [server,value]of Object.entries(local.metadata?.releaseDates||{})){
   if(edition!=='all'&&(server==='CN'?'CN':'International')!==edition)continue;
   if(value.status==='confirmed'&&/^\d{4}-\d{2}-\d{2}$/.test(value.date||'')){const n=Date.parse(value.date);if(Number.isFinite(n))values.push(n);}
  }
  return values.length?Math.min(...values):null;
 }
 static metric(row,sort,edition,ranks,palette=null){
  if(sort==='palette'){const distance=palette?.enabled?globalThis.AlwPaletteSimilarity.distance(palette.colors,row.local?.palette?.colors):Infinity;return Number.isFinite(distance)?distance:null;}
  const local=row.local;
  if(sort==='favorite'){const at=Date.parse(row.favoriteAt||local?.favoriteAt||'');return Number.isFinite(at)?at:null;}
  if(sort==='random')return ranks.get(row.key)??0;
  if(sort==='release')return this.releaseDate(row,edition);
  if(sort==='characterNumber')return this.characterNumber(row)?.sort??null;
  if(sort==='characterRelease')return this.date(this.wikiCharacter(row)?.releaseDate);
  if(sort==='mixedRelease')return this.mixedRelease(row)?.value??null;
  if(sort==='catalogFirstSeen'){const at=Date.parse(row.catalogFirstSeenAt||'');return Number.isFinite(at)?at:null;}
  if(sort==='characterId')return row.groupId?Number(row.groupId):null;
  if(sort==='id')return row.remote?.skinId||local?.metadata?.skinId?Number(row.remote?.skinId||local?.metadata?.skinId):null;
  if(sort==='modified'){const t=Date.parse(local?.resourceModifiedAt||'');return Number.isFinite(t)?t:null;}
  if(sort==='size')return local?.resourceBytes??null;
  if(sort==='used')return row.locals.length?row.locals.reduce((n,i)=>n+(i.usageSeconds||0),0):null;
  if(sort==='poses')return local?.poseCount??null;
  if(sort==='drags')return local?.dragActionCount??null;
  if(sort==='booleanInteractions')return local?.kind==='live2d' ? local.booleanInteractionCount??null : null;
  if(sort==='visited'){const values=row.locals.map(i=>Date.parse(i.lastViewedAt||i.lastAccess||'')).filter(Number.isFinite);return values.length?Math.max(...values):null;}
  return row.title;
 }
 static group(row,group,edition='all',dateUnit='month',dateCount=1){
  const character=this.wikiCharacter(row);
  if(group==='characterNumber'||group==='rarity'||group==='faction'){
   const number=group==='characterNumber'?this.characterNumber(row):null;
   const value=group==='characterNumber'?number?.family:group==='rarity'?this.rarity(row):character?.faction;
   const unknown={characterNumber:'角色编号未确认',rarity:'稀有度未确认',faction:'阵营未确认'};
   return {key:group+':'+(value||'unknown'),label:value||unknown[group],rank:value?0:1};
  }
  if(Object.hasOwn(this.dateGroups,group)){
   let time=this.metric(row,this.dateGroups[group],edition);
   if(time==null)return {key:group+':unknown',label:'日期未确认',rank:1};
   if(group!=='date'&&group!=='mixedRelease'){
    const date=new Date(time);
    time=this.date([String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'));
    if(time==null)return {key:group+':unknown',label:'日期未确认',rank:1};
   }
   const {unit,count}=this.dateGroupOptions(dateUnit,dateCount);
   const range=this.dateRange(time,unit,count);
   return {key:group+':'+range.start,label:range.label,rank:0,date:range.start};
  }
  if(group==='ownership')return {key:row.owned?'owned':'unowned',label:row.owned?'已拥有':'未拥有',rank:row.owned?0:1};
  if(group==='character')return {key:row.groupId?'ship:'+row.groupId:row.key,label:row.character,rank:0};
  if(group==='type')return {key:row.kind,label:({live2d:'Live2D',spine:'动态壁纸',picture:'图片集'})[row.kind]||row.kind,rank:({live2d:0,spine:1,picture:2})[row.kind]??3};
  return {key:'all',label:'',rank:0};
 }
 static select(rows,{query='',kind='all',edition='all',ownership='all',group='ownership',sort='name',direction='asc',ranks=new Map(),groupRanks=new Map(),randomScope={groups:true,items:true},filters=null,dateUnit='month',dateCount=1}={}){
  const found=rows.filter(r=>(kind==='all'||r.kind===kind)&&(edition==='all'||r.editions.has(edition))&&(ownership==='all'||(ownership==='owned'?r.owned:!r.owned))&&r.search.includes(query.toLowerCase().trim()));
  const compareText=(a,b)=>String(a).localeCompare(String(b),'zh',{numeric:true});
  const metricSort=(a,b)=>this.compareMetric(a,b,direction);
  const buckets=new Map();for(const row of found){const g=this.group(row,group,edition,dateUnit,dateCount);if(!buckets.has(g.key))buckets.set(g.key,{...g,rows:[]});buckets.get(g.key).rows.push(row);}
  const groupMetric=g=>{
   if(sort==='count')return g.rows.length;
   if(sort==='random')return groupRanks.get(g.key)??0;
   if(sort==='name')return Object.hasOwn(this.dateGroups,group)?g.date??null:group==='rarity'&&g.rank?null:g.label;
   const values=g.rows.map(row=>this.metric(row,sort,edition,ranks,filters?.palette)).filter(v=>v!=null);
   if(!values.length)return null;
   if(['size','used','poses','drags','booleanInteractions'].includes(sort))return values.reduce((n,v)=>n+v,0);
   return values.reduce((first,value)=>metricSort(first,value)>0?value:first);
  };
  const groups=[...buckets.values()].sort((a,b)=>{
   const delta=sort==='count'||randomScope.groups!==false?metricSort(groupMetric(a),groupMetric(b)):0;
   return delta||a.rank-b.rank||(a.date!=null&&b.date!=null?a.date-b.date:compareText(a.label,b.label))||compareText(a.key,b.key);
  });
  return groups.flatMap(g=>g.rows.sort((a,b)=>{
   const effective=sort==='count'||randomScope.items===false?'name':sort;
   const delta=metricSort(this.metric(a,effective,edition,ranks,filters?.palette),this.metric(b,effective,edition,ranks,filters?.palette));
   return delta||compareText(a.title,b.title)||compareText(a.key,b.key);
  }));
 }
};
