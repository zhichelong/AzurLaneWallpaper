globalThis.WallpaperPolicy={
 language(){return ({en:'EN',ja:'JP'})[window.AppI18n?.language]||'CN'},
 text(values){const lang=this.language();return values?.[lang]||values?.CN||values?.EN||values?.JP||''},
 title(item){if(item.notes?.title)return item.notes.title;const m=item.metadata||item;const ship=this.text(m.shipNames),skin=this.text(m.skinNames);return [...new Set([ship,skin].filter(Boolean))].join(' · ')||m.displayName||item.title||item.name||item.asset||''},
 cardRarity(item,row){
  row??=item.metadata?{local:item}:{remote:item};
  const character=ResourceCatalogIndex.wikiCharacter(row);
  if(ResourceCatalogIndex.isRetrofit(row.local)||ResourceCatalogIndex.isRetrofit(row.remote))
   return ResourceCatalogIndex.rarity(row);
  if(character?.rarityName==='最高方案')return 'PR';
  if(character?.rarityName==='决战方案')return 'DR';
  return character?.rarity||'';
 },
 hidden(item,options){const m=item.metadata||item;return(options?.blacklist||[]).some(rule=>rule.type==='name'?[item.name,item.asset,m.resourceName,m.displayName,item.notes?.title,...String(item.resourceDirectory||'').split(/[\\/]/).slice(-2),...Object.values(m.shipNames||{}),...Object.values(m.skinNames||{})].filter(Boolean).some(value=>String(value).toLocaleLowerCase().includes(rule.value.toLocaleLowerCase())):m[rule.type==='characterId'?'groupId':'skinId']!=null&&Number(m[rule.type==='characterId'?'groupId':'skinId'])===Number(rule.value))},
 visible(item,filters,options){if(filters.superResolved&&!item.srScales?.length)return false;if(!AlwPaletteSimilarity.matches(item.palette?.colors,filters.palette))return false;const hidden=this.hidden(item,options);if(filters.hiddenOnly?!hidden:filters.applyKeywords!==false&&hidden)return false;const seen=!!(item.lastViewedAt||item.lastAccess);return filters.seen==='seen'?seen:filters.seen==='unseen'?!seen:true},
 sorts:[['name','名称'],['random','乱序'],['characterId','角色ID'],['characterNumber','角色编号'],['id','皮肤ID'],['visited','最近查看'],['poses','姿态数量'],['drags','拖动动作数量'],['booleanInteractions','布尔互动变量数'],['used','使用时长'],['size','文件大小'],['modified','本地修改时间'],['release','Wiki收录实装时间'],['characterRelease','角色实装时间'],['mixedRelease','混合收录时间'],['catalogFirstSeen','资源刷新获取时间'],['count','数量']],
 fields:[['name','名称'],['size','大小'],['variants','图片变体数量'],['duration','动态壁纸时长'],['poses','Live2D姿态数量'],['booleanInteractions','布尔互动变量数'],['release','Wiki收录实装时间'],['used','使用时长'],['type','对象类型'],['characterId','角色ID'],['skinId','皮肤ID'],['characterNumber','角色编号'],['faction','阵营'],['rarity','稀有度'],['hullType','舰种'],['classification','角色分类'],['characterRelease','角色实装时间'],['retrofitRelease','改造实装日期'],['catalogFirstSeen','资源刷新获取时间']],
 dateFields:['release','characterRelease','retrofitRelease','catalogFirstSeen'],
 dateColor(options,key){return options?.dateColors?.[key]||options?.cardFields?.find(field=>field.key===key)?.color||'#d7dee8'},
 sortHelp:{
  name:'按当前界面语言显示的名称排序。',random:'使用当前随机顺序。点击刷新按钮重新打乱。',
  characterId:'按游戏内部角色 ID 的数值排序。',characterNumber:'按 Wiki 角色编号的前缀及数字部分排序，例如 NO.071、NO.Collab001、NO.Plan001、NO.META001。',
  id:'按游戏内部皮肤 ID 的数值排序。',visited:'按最后一次查看壁纸的时间排序。',poses:'按已读取的 Live2D 姿态数量排序。',
  drags:'按已读取的拖动动作数量排序。',booleanInteractions:'按 Live2D 可互动的布尔类型变量数排序，未统计的壁纸排在最后。',used:'按累计使用时间排序。',size:'按本地资源文件大小排序。',
  modified:'按本地资源入口文件的修改时间排序。',release:'按 Wiki 收录的换装实装日期或已确认的所选服实装日期排序。',
  characterRelease:'按 Wiki 记录的角色首次实装日期排序。',mixedRelease:'改造皮肤优先采用改造实装日期，其余优先采用 Wiki 换装实装日期，再用角色首次实装日期补齐。日期均缺失的对象排在最后。',
  catalogFirstSeen:'按本地在线目录首次记录该对象的时间排序。',palette:'按与当前色系筛选颜色的距离排序，正序最相似。',
  count:'按每组内符合当前筛选的对象数量排序。'
 },
 groups:[['ownership','已拥有 / 未拥有'],['character','角色'],['characterNumber','角色编号'],['rarity','稀有度'],['faction','阵营'],['date','日期 · Wiki收录'],['mixedRelease','混合收录时间'],['catalogFirstSeen','资源刷新获取时间'],['addedDate','日期 · 本地修改'],['viewedDate','日期 · 最近查看'],['type','类型'],['none','不分组']],
 choicesHtml(id,options,value,label){
  return `<select id="${id}" hidden>${options.map(([key,text])=>`<option value="${key}" ${key===value?'selected':''}>${text}</option>`).join('')}</select><div class="library-menu-choices" role="group" aria-label="${label}">${options.map(([key,text])=>`<label data-library-choice="${id}"><input type="radio" name="${id}" value="${key}" ${key===value?'checked':''}><span>${text}</span></label>`).join('')}</div>`;
 },
 sortHtml(prefix,value,esc,scope={groups:true,items:true},grouped=true,palette=null,favorite=false){const sorts=[...this.sorts];if(palette?.enabled)sorts.push(['palette','色系相似度']);if(favorite)sorts.push(['favorite','收藏时间']);const label=sorts.find(x=>x[0]===value)?.[1]||'名称';return `<details class="library-filter-menu sort-menu"><summary>排序 · ${label}</summary><div class="library-filter-popover">${this.choicesHtml(prefix+'Sort',sorts.filter(([k])=>k!=='count'||grouped),value,'排序方法')}${value==='count'?'<small>按每组对象数量排序</small>':`<strong>排序作用于</strong><label ${prefix==='library'?'hidden':''}><input type="checkbox" data-${prefix}-random="groups" ${scope.groups?'checked':''}> 组</label><label><input type="checkbox" data-${prefix}-random="items" ${scope.items?'checked':''}> 单个对象</label>`}</div></details>`},
 displayHtml(prefix,filters){return `<details class="library-filter-menu"><summary>显示</summary><div class="library-filter-popover"><label><input type="checkbox" data-${prefix}-display="applyKeywords" ${filters.applyKeywords!==false?'checked':''}> 应用关键字</label><label><input type="checkbox" data-${prefix}-display="hiddenOnly" ${filters.hiddenOnly?'checked':''}> 仅查看被隐藏的内容</label><label><input type="checkbox" data-${prefix}-display="superResolved" ${filters.superResolved?'checked':''}> 超分过对象</label><label><input type="checkbox" data-${prefix}-display="favoriteCharacters" ${filters.favoriteCharacters?'checked':''}> 收藏角色</label><label>浏览状态<select id="${prefix}Seen" class="select-control">${[['all','全部'],['seen','看过的对象'],['unseen','没看过的对象']].map(([k,v])=>`<option value="${k}" ${filters.seen===k?'selected':''}>${v}</option>`).join('')}</select></label><fieldset class="palette-filter"><legend>相似色系</legend><label><input id="${prefix}PaletteEnabled" type="checkbox" ${filters.palette?.enabled?'checked':''}> 按色系显示</label><label>指定颜色<input id="${prefix}PaletteColor" type="color" value="${filters.palette?.colors?.[0]||'#809fc4'}"></label><div class="palette-filter-colors">${(filters.palette?.colors||[]).map(c=>`<span style="background:${c}" title="${c}"></span>`).join('')}</div><label>相似范围<input id="${prefix}PaletteTolerance" type="range" min="5" max="80" step="1" value="${filters.palette?.tolerance??28}"></label><small>范围越大匹配越宽；未获取色系的对象不匹配。</small><button id="${prefix}PaletteClear" class="subtle-button">清除色系条件</button></fieldset></div></details>`},
 bindDisplay(prefix,filters,render){const update=()=>{const open=document.querySelector('#'+prefix+'PaletteEnabled')?.closest('details')?.open;render();const d=document.querySelector('#'+prefix+'PaletteEnabled')?.closest('details');if(d)d.open=Boolean(open);};document.querySelector('#'+prefix+'PaletteEnabled')?.addEventListener('change',e=>{filters.palette={colors:['#809fc4'],tolerance:28,...filters.palette,enabled:e.target.checked};update();});document.querySelector('#'+prefix+'PaletteColor')?.addEventListener('change',e=>{filters.palette={...filters.palette,colors:[e.target.value],enabled:true};update();});document.querySelector('#'+prefix+'PaletteTolerance')?.addEventListener('change',e=>{filters.palette={colors:['#809fc4'],...filters.palette,tolerance:Number(e.target.value),enabled:true};update();});document.querySelector('#'+prefix+'PaletteClear')?.addEventListener('click',()=>{filters.palette=null;update();});document.querySelectorAll(`[data-${prefix}-display]`).forEach(e=>e.onchange=()=>{filters[e.getAttribute('data-'+prefix+'-display')]=e.checked;render()});document.querySelector('#'+prefix+'Seen')?.addEventListener('change',e=>{filters.seen=e.target.value;render()})},
 cardMeta(item,options,esc,row=null){
  const m=item.metadata||item;
  const fields=options?.cardFields||[];
  const mixed=options?.mixedReleaseDate===true;
  const parts=fields.filter(f=>f.key!=='name'&&f.key!=='type'&&(!mixed||!this.dateFields.includes(f.key))).map(f=>{let text='';if(f.key==='size'&&item.resourceBytes!=null)text=(item.resourceBytes/1048576).toFixed(1)+' MiB';if(f.key==='variants'&&item.kind==='picture')text=item.pictureVariantCount?item.pictureVariantCount+' 变体':'变体待读取';if(f.key==='poses'&&item.kind==='live2d')text=(item.poseCount||0)+' 姿态';if(f.key==='duration'&&item.kind==='spine')text=item.durationSeconds?Number(item.durationSeconds).toFixed(1)+' 秒':'时长待读取';if(f.key==='release')text=m.wikiInfo?.date||'';if(f.key==='used')text=(Number(item.usageSeconds||0)/3600).toFixed(1)+' h';if(f.key==='characterId')text=m.groupId?'角色ID '+m.groupId:'';if(f.key==='skinId')text=m.skinId?'皮肤ID '+m.skinId:'';
   if(f.key==='booleanInteractions'&&item.kind==='live2d'&&item.id)
    text=item.booleanInteractionCount==null?AppI18n.translate('布尔互动变量数待统计'):AppI18n.format('布尔互动变量 · {count}',{count:item.booleanInteractionCount});
   const character=m.wikiCharacter||item.wikiCharacter;
   if(f.key==='characterNumber')text=character?.number||'';
   if(f.key==='faction')text=LibraryUi.characterValue('faction',character?.faction);
   if(f.key==='rarity')text=ResourceCatalogIndex.rarity(row||(item.metadata?{local:item}:{remote:item}));
   if(f.key==='hullType')text=LibraryUi.characterValue('hullType',character?.hullType);
   if(f.key==='classification')text=LibraryUi.characterValue('classifications',character?.classifications);
   if(f.key==='characterRelease')text=character?.releaseDate||'';
   if(f.key==='retrofitRelease'&&ResourceCatalogIndex.isRetrofit(item))text=character?.retrofitDate||'';
   if(f.key==='catalogFirstSeen')text=item.catalogFirstSeenAt?new Date(item.catalogFirstSeenAt).toLocaleString():'';
      const color=this.dateFields.includes(f.key)?this.dateColor(options,f.key):f.color;
   const localizedTerm=['faction','hullType','classification'].includes(f.key);
   return text?`<span ${localizedTerm?'data-i18n-ignore':''} style="color:${esc(color)}" title="${esc(text)}">${esc(text)}</span>`:'';
  }).join('');
  if(!mixed)return parts;
  const date=ResourceCatalogIndex.mixedRelease(row||(item.metadata?{local:item,locals:[item]}:{remote:item,locals:[]}));
  if(!date)return parts;
  const text=new Date(date.value).toISOString().slice(0,10),label=this.fields.find(([key])=>key===date.field)?.[1];
  return parts+`<span data-card-date="${date.field}" style="color:${esc(this.dateColor(options,date.field))}" title="${esc(label)}">${text}</span>`;
 }
};
