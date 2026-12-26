window.createWallpaperTools=({state,send,esc,row,group,select,toggle,pageHead,render,showToast})=>{
 let draft=null,error='',stats=null,busy=false;
 const defaults=()=>state.wallpaperTools||{thumbnailFormat:'png',blacklist:[],cardFields:[{key:'name',color:'#d7dee8'},{key:'size',color:'#aab8ca'},{key:'variants',color:'#aab8ca'},{key:'poses',color:'#aab8ca'},{key:'type',color:'#d7dee8'}]};
 const read=()=>draft??=structuredClone(defaults());
 function formatSetting(){return group('缩略图',row('缩略图格式','WebP可减小预览缓存体积；已有缓存继续复用，重新生成可转换旧格式',select('settingsThumbnailFormat',[['png','PNG'],['webp','WebP']],defaults().thumbnailFormat)));}
 function html(){const d=read();return pageHead('壁纸工具','预览缓存、隐藏规则与对象卡片显示。')+group('缩略图',[
 row('缩略图格式','新生成的实际画面和网络缩略图使用此格式',select('toolsThumbnailFormat',[['png','PNG'],['webp','WebP']],d.thumbnailFormat)),
 row('忽略黑幕','生成本地实际缩略图时排除自动识别和手动标记的黑幕。已有缩略图可勾选覆盖后重新生成。',`<label><input id="thumbnailIgnoreBlackMasks" type="checkbox" ${d.thumbnailIgnoreBlackMasks?'checked':''}> 启用</label>`),
 `<div class="wallpaper-option-actions"><label><input id="thumbnailOverwrite" type="checkbox"> 覆盖已有缩略图</label><label><input id="thumbnailPreserveTarget" type="checkbox" checked> 保留目标格式已有缩略图</label><button id="regenerateActual" class="subtle-button" ${state.library?.thumbnailBusy?'disabled':''}>重新生成实际缩略图</button><button id="convertNetwork" class="subtle-button">转换网络缩略图</button><span id="wallpaperJobStatus" role="status">${esc(state.library?.thumbnailProgress||'')}</span>${state.library?.thumbnailBusy?'<button id="cancelToolThumbnails" class="subtle-button">停止生成</button>':''}</div>`
 ])+group('壁纸色系',`<label><input id="showWallpaperPalette" type="checkbox" ${d.showPalette!==false?'checked':''}> 展示壁纸色系</label><p>从实际缩略图提取最多5种代表颜色；没有实际缩略图时先在后台生成。</p><label><input id="paletteForce" type="checkbox"> 重新获取已有色系</label><button id="paletteAll" class="subtle-button">获取所有已拥有壁纸色系</button><p id="paletteStatus" role="status"></p>`)+group('黑名单关键字',`<p>规则仅隐藏列表对象，不删除文件；可在“显示”中暂时关闭或仅查看隐藏项。</p><div class="wallpaper-rule-editor">${select('keywordType',[['name','名称包含'],['characterId','角色ID'],['skinId','皮肤ID']],'name')}<input id="keywordValue" class="text-control" placeholder="例如 _夜"><button id="addKeyword" class="subtle-button">添加关键字</button></div><div class="wallpaper-rule-list">${d.blacklist.map((r,i)=>`<div><span>${({name:'名称包含',characterId:'角色ID',skinId:'皮肤ID'})[r.type]} · <b data-i18n-ignore>${esc(r.value)}</b></span><button data-remove-keyword="${i}" class="subtle-button">移除</button></div>`).join('')||'<p>未设置隐藏规则</p>'}</div>`)+group('卡片显示内容',cardFields(d))+`<div class="defaults-save"><button id="saveWallpaperTools" class="primary-button">保存壁纸工具设置</button><button id="discardWallpaperTools" class="subtle-button">撤销未保存更改</button><span id="wallpaperToolsError" role="status">${esc(error)}</span></div>`;}
 function cardFields(d){
  const mixed=d.mixedReleaseDate===true;
  return `<p>最多8项常规信息；混合收录时间会使用所采用的日期类型颜色。</p>
  <label class="card-mixed-date"><input id="cardMixedRelease" type="checkbox" ${mixed?'checked':''}> 混合收录时间</label>
  <div class="card-field-options">${WallpaperPolicy.fields.map(([key,label])=>{
   const field=d.cardFields.find(f=>f.key===key),date=WallpaperPolicy.dateFields.includes(key);
   const inactive=date&&mixed;
   const color=date?WallpaperPolicy.dateColor(d,key):field?.color||'#d7dee8';
   return `<div class="card-field-option"><label class="${inactive?'card-field-inactive':''}"><input type="checkbox" data-card-field="${key}" ${field?'checked':''} ${inactive?'disabled':''}> ${label}</label>
   <input type="color" data-card-color="${key}" aria-label="${label}" value="${esc(color)}" ${field||date?'':'disabled'}></div>`;
  }).join('')}</div>`;
 }
 const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':(n/1048576).toFixed(2)+' MiB';
 function statistics(){return pageHead('统计','点击刷新生成快照；不会持续扫描目录。')+`<div class="resource-actions"><button id="refreshWallpaperStats" class="primary-button" ${busy?'disabled':''}>${busy?'正在统计…':'刷新统计'}</button><span>${stats?esc(new Date(stats.createdAt).toLocaleString()):'尚未统计'}</span></div>`+(stats?group('资源与使用',[
 row('已确认角色',`${stats.unknownObjects} 个对象身份未确认`,`<span class="chip">${stats.characters}</span>`),row('对象数量',`${stats.knownObjects} 个对象已匹配资料`,`<span class="chip">${stats.total}</span>`),
 ...stats.types.map(t=>row(({live2d:'Live2D',spine:'动态壁纸',picture:'图片集'})[t.kind],`${t.local} 本地 · ${t.downloaded} 下载`,`<span class="chip">${t.total}</span>`)),
 row('浏览与使用',`${stats.seen} 个已看过 · ${stats.total-stats.seen} 个未看`,`<span class="chip">${(stats.usageSeconds/3600).toFixed(2)} h</span>`),row('在线目录','已缓存的在线对象，不包含在本地对象数中',`<span class="chip">${stats.online}</span>`)
 ])+group('存储快照',stats.storage.map(s=>row(({program:'程序文件',data:'个人数据（不含缓存）',cache:'缓存',resources:'索引资源总量'})[s.key],s.key==='resources'?'根据对象索引按资源目录去重；可能位于程序外部':`${s.files} 个文件`, `<span class="chip">${bytes(s.bytes)}</span>`)))+`<p>${stats.scanErrors?'部分文件无法读取：'+stats.scanErrors:''}</p>`:'<p class="setting-desc">尚未生成统计，点击上方按钮查看。</p>');}
 function save(run){pending=run||null;send('wallpaper.tools.save',read());}
 let pending=null;
 function bind(){const $=s=>document.querySelector(s);
  $('#refreshWallpaperStats')?.addEventListener('click',()=>{busy=true;send('wallpaper.stats');render(true)});
  $('#settingsThumbnailFormat')?.addEventListener('change',e=>{draft=structuredClone(defaults());draft.thumbnailFormat=e.target.value;save()});
  if(state.menuId!=='tools'||state.tabId!=='wallpaper')return;
  $('#thumbnailIgnoreBlackMasks').onchange=e=>read().thumbnailIgnoreBlackMasks=e.target.checked;
  $('#toolsThumbnailFormat').onchange=e=>read().thumbnailFormat=e.target.value;
  $('#keywordType').onchange=e=>{const id=e.target.value!=='name';$('#keywordValue').type=id?'number':'text';$('#keywordValue').min='0';$('#keywordValue').step='1';$('#keywordValue').value='';};
  $('#addKeyword').onclick=()=>{const type=$('#keywordType').value,value=$('#keywordValue').value.trim();if(!value||type!=='name'&&!/^\d+$/.test(value)){showToast('请输入有效关键字或数字ID');return;}if(!read().blacklist.some(r=>r.type===type&&r.value===value))read().blacklist.push({type,value});render(true)};
  document.querySelectorAll('[data-remove-keyword]').forEach(b=>b.onclick=()=>{read().blacklist.splice(Number(b.dataset.removeKeyword),1);render(true)});
  document.querySelectorAll('[data-card-field]').forEach(c=>c.onchange=()=>{if(c.checked){if(read().cardFields.length>=8){c.checked=false;showToast('最多选择8项信息');return;}read().cardFields.push({key:c.dataset.cardField,color:'#d7dee8'});}else read().cardFields=read().cardFields.filter(f=>f.key!==c.dataset.cardField);render(true)});
  $('#cardMixedRelease').onchange=e=>{read().mixedReleaseDate=e.target.checked;render(true);$('#cardMixedRelease')?.focus({preventScroll:true});};
  document.querySelectorAll('[data-card-color]').forEach(c=>c.oninput=()=>{
   const key=c.dataset.cardColor;
   if(WallpaperPolicy.dateFields.includes(key)){read().dateColors??={};read().dateColors[key]=c.value;}
   else{const field=read().cardFields.find(f=>f.key===key);if(field)field.color=c.value;}
  });
  $('#showWallpaperPalette').onchange=e=>read().showPalette=e.target.checked;
  $('#paletteAll').onclick=()=>send('palette.compute',{force:$('#paletteForce').checked});
  $('#saveWallpaperTools').onclick=()=>save();$('#discardWallpaperTools').onclick=()=>{draft=null;error='';render(true)};
  const opts=()=>({overwrite:$('#thumbnailOverwrite').checked,preserveTarget:$('#thumbnailPreserveTarget').checked});
  $('#regenerateActual').onclick=()=>{const v=opts();save(()=>send('library.thumbnails.regenerate',v))};$('#convertNetwork').onclick=()=>{const v=opts();save(()=>send('network.preview.convert',v))};$('#cancelToolThumbnails')?.addEventListener('click',()=>send('library.thumbnails.cancel'));
 }
 function receive(m){if(m.type==='wallpaper.tools.saved'){state.wallpaperTools=m.options;draft=null;error='已保存';const run=pending;pending=null;render(true);if(run)run();return true}if(m.type==='wallpaper.tools.error'){error=m.error;pending=null;showToast(error);return true}if(m.type==='wallpaper.stats'){stats=m.snapshot;busy=false;if(state.menuId==='wallpaper'&&state.tabId==='stats')render(true);return true}if(m.type==='wallpaper.stats.error'){busy=false;showToast(m.error);render(true);return true}if(m.type==='network.preview.converted'){showToast(m.error||`已转换 ${m.converted} · 跳过 ${m.skipped}`);send('request.status');return true}return false;}
 return{html,statistics,formatSetting,bind,receive};
};
