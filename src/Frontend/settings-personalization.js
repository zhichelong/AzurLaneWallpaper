window.createPersonalization=({state,currentItem,send,esc,row,group,select,range,pageHead,render})=>{
 // Representative colors sampled from the BWiki ship portrait frames.
 const rarityColors={
  N:['#9da4ad','#b4bac6'],R:['#74c9fc','#63b8eb','#8cd4fb'],
  SR:['#b1a2f9','#8a79fe','#d1c6ff'],SSR:['#f1cf47','#fde98e','#f9bd4e'],
  UR:['#fcdbaa','#fecbdc','#c6c4ff','#a8def2','#fcdbaa'],
  PR:['#d6cf28','#ffe72b'],DR:['#b3acfd','#d18ad3','#65b1d7','#b3acfd'],
  unknown:['#737d8b','#a1aab7']
 };
 const rarityChoices=[['N','普通 N'],['R','稀有 R'],['SR','精锐 SR'],['SSR','超稀有 SSR'],['UR','海上传奇 UR'],['PR','最高方案 SSR'],['DR','决战方案 UR'],['unknown','稀有度未确认']];
 const palettePreview=['#6cbecf','#b19be2','#edb081'];
 let draft=null,outlineRarity='UR';
 const initial=()=>({background:{mode:'default',method:'palette',blur:24,brightness:.35},cards:{mode:'default',method:'palette',blur:12,brightness:.35},thumbnailBackground:false,cardOutline:{source:'off',style:'gradient',colors:{}},progressMode:'default',progressColor:'#60cdff',progressColor2:'#a67bff',wallpaperUseMode:'default',wallpaperUseColor:'#60cdff',wallpaperUseColor2:'#a67bff'}),read=()=>draft??=structuredClone({...initial(),...state.defaults?.personalization});let wanted=new Set();
 function colors(item){if(item?.valid&&!item.palette?.colors?.length&&!wanted.has('palette:'+item.id)){wanted.add('palette:'+item.id);send('palette.compute',{ids:[item.id],force:false});}return item?.palette?.colors||['#263449','#65758c','#47436b'];}
 function visual(item,style){if(style.mode==='default')return null;const cs=colors(item);if(style.method==='palette')return {image:AlwPaletteBackground(cs),filter:`brightness(${style.brightness})`};const url=item?.hasThumbnail?item.thumbnailUrl:null;if(!url){if(item?.valid&&!wanted.has(item.id)){wanted.add(item.id);send('library.thumbnail.request',{ids:[item.id],automatic:true});}return {image:AlwPaletteBackground(cs),filter:`brightness(${style.brightness})`};}return {image:`url("${url.replaceAll('"','%22')}")`+(style.method==='image-palette'?','+AlwPaletteBackground(cs):''),filter:`blur(${style.blur}px) brightness(${style.brightness})`};}
 function outlineColors(outline,key,palette){
  if(outline.source==='off')return [];
  if(outline.source==='palette')return outline.colors.palette||palette||[];
  const rarity=Object.hasOwn(rarityColors,key)?key:'unknown';
  return outline.colors[rarity]||rarityColors[rarity];
 }
 function paintOutline(element,style,colors){
  const valid=colors.filter(color=>/^#[0-9a-f]{6}$/i.test(color));
  if(!valid.length){
   delete element.dataset.cardOutline;
   element.style.removeProperty('--card-outline-paint');
   element.style.removeProperty('--card-outline-stops');
   element.style.removeProperty('--card-outline-highlight');
   return;
  }
  element.dataset.cardOutline=style;
  let paint=valid[0];
  if(style==='animated'){
   const stops=valid.length===1?[paint,`color-mix(in srgb, ${paint} 35%, transparent)`]:valid;
   element.style.setProperty('--card-outline-stops',[...stops,stops[0]].join(', '));
   element.style.setProperty('--card-outline-highlight',`color-mix(in srgb, ${valid[0]} 52%, white)`);
  }else if(style==='gradient'&&valid.length>1){
   paint=`linear-gradient(125deg, ${valid.join(', ')})`;
  }
  element.style.setProperty('--card-outline-paint',paint);
 }
 function apply(){
  const p={...initial(),...(draft||state.defaults?.personalization)};
  let bg=document.getElementById('settings-wallpaper-background');
  if(!bg){bg=document.createElement('div');bg.id='settings-wallpaper-background';document.body.prepend(bg);}
  const v=visual(currentItem(),p.background);bg.hidden=!v;document.body.classList.toggle('personalized',!!v);
  if(v){bg.style.backgroundImage=v.image;bg.style.filter=v.filter;}
  const items=new Map((state.library?.catalog?.items||[]).map(item=>[item.id,item]));
  const outline=p.cardOutline,pendingPalettes=new Set();
  for(const card of document.querySelectorAll('.resource-card')){
   const item=items.get(card.dataset.libraryId),cover=card.querySelector('.resource-cover');
   if(cover)cover.style.backgroundImage=p.thumbnailBackground&&item?AlwPaletteBackground(colors(item)):'';
   const background=visual(item,p.cards);
   let layer=card.querySelector('.card-personal-background');
   if(!background)layer?.remove();
   else{
    if(!layer){layer=document.createElement('div');layer.className='card-personal-background';card.prepend(layer);}
    layer.style.backgroundImage=background.image;layer.style.filter=background.filter;
   }
   const border=outlineColors(outline,card.dataset.cardRarity,item?.palette?.colors);
   if(outline.source==='palette'&&!border.length&&item?.valid&&item.hasThumbnail&&!wanted.has('palette:'+item.id)){
    wanted.add('palette:'+item.id);pendingPalettes.add(item.id);
   }
   paintOutline(card,outline.style,border);
  }
  if(pendingPalettes.size)send('palette.compute',{ids:[...pendingPalettes],force:false});
  const sample=document.getElementById('personalCardOutlineSample');
  if(sample)paintOutline(sample,outline.style,outlineColors(outline,outlineRarity,palettePreview));
  document.documentElement.style.setProperty('--download-fill',p.progressMode==='default'?'var(--accent)':p.progressMode==='solid'?p.progressColor:`linear-gradient(100deg,${p.progressColor},${p.progressColor2},${p.progressColor})`);document.body.dataset.progressMode=p.progressMode;
  const useMode=p.wallpaperUseMode,accent='var(--accent)';
  const start=useMode==='default'?accent:p.wallpaperUseColor;
  const end=useMode==='default'?'#a67bff':useMode==='solid'?start:p.wallpaperUseColor2;
  document.documentElement.style.setProperty('--wallpaper-use-color',start);
  document.documentElement.style.setProperty('--wallpaper-use-color-2',end);
 }
 function section(key,title){const d=read()[key];return group(title,[row('背景来源','默认保持原有界面；当前壁纸使用实际缩略图或色系',select('personal_'+key+'_mode',[['default','默认'],['wallpaper',key==='cards'?'此卡片的壁纸':'当前壁纸']],d.mode)),row('方式','色系生成多色渐变；图片使用实际缩略图',select('personal_'+key+'_method',[['palette','色系'],['image','图片'],['image-palette','图片＋色系']],d.method)),row('模糊','图片背景的模糊半径',range('personal_'+key+'_blur',0,100,1,d.blur,' px')),row('亮度','保留文字与导航层次',range('personal_'+key+'_brightness',.05,1.5,.05,d.brightness,'×'))]);}
 function cardOutlineSection(outline){
  const rows=[row('颜色来源','按舰船稀有度或壁纸的实际色系取色',select('personalCardOutlineSource',
   [['off','关闭'],['rarity','稀有度'],['palette','壁纸色系']],outline.source))];
  if(outline.source==='off')return group('壁纸卡片描边',rows);
  rows.push(row('描边样式','',select('personalCardOutlineStyle',[['gradient','渐变'],['solid','纯色'],['animated','流动']],outline.style)));
  if(outline.source==='rarity')rows.push(row('配置稀有度','分别设置各稀有度的颜色',select('personalCardOutlineRarity',rarityChoices,outlineRarity)));
  const key=outline.source==='rarity'?outlineRarity:'palette';
  const values=outlineColors(outline,outlineRarity,palettePreview);
  const solid=outline.style==='solid';
  const swatches=(solid?values.slice(0,1):values).map((color,index)=>`<span class="card-outline-color">
   <input type="color" data-card-outline-color="${index}" aria-label="描边颜色 ${index+1}" value="${esc(color)}">
   ${!solid&&values.length>1?`<button type="button" class="resource-icon" data-remove-outline-color="${index}" aria-label="移除颜色 ${index+1}">×</button>`:''}</span>`).join('');
  const add=solid?'':`<button type="button" class="subtle-button" id="personalOutlineAddColor" ${values.length>=8?'disabled':''}>添加颜色</button>`;
  const reset=`<button type="button" class="subtle-button" id="personalOutlineResetColors" ${outline.colors[key]?'':'disabled'}>${key==='palette'?'恢复按壁纸取色':'恢复稀有度配色'}</button>`;
  const description=key==='palette'?'默认使用壁纸已提取的色系。编辑下方颜色后，将统一使用这组自定义颜色。':'默认颜色参考舰船图鉴。渐变和流动可设置多个颜色。';
  rows.push(row('描边颜色',description,`<div class="card-outline-editor"><div class="card-outline-swatches">${swatches}</div><div class="card-outline-swatches">${add}${reset}</div></div>`));
  rows.push(row('效果预览','',`<span id="personalCardOutlineSample" class="card-outline-sample">壁纸卡片</span>`));
  return group('壁纸卡片描边',rows);
 }
 function html(){const d=read();return pageHead('个性化','分别设置窗口、壁纸卡片和下载进度。导航与内容使用独立层次。')+section('background','设置窗口背景')+section('cards','壁纸卡片背景')+cardOutlineSection(d.cardOutline)+group('缩略图透明区域',row('为缩略图提供色系背景','仅补充预览的透明区域，不修改缩略图文件',`<label><input id="personalThumbnailBackground" type="checkbox" ${d.thumbnailBackground?'checked':''}> 开启</label>`))+group('下载进度颜色',[row('颜色方式','动态渐变只在活动下载时显示',select('personalProgressMode',[['default','默认'],['solid','单色'],['gradient','渐变'],['animated','不断变化的渐变']],d.progressMode)),row('起始颜色','',`<input id="personalColor" type="color" value="${esc(d.progressColor)}">`),row('结束颜色','',`<input id="personalColor2" type="color" value="${esc(d.progressColor2)}">`)])+group('壁纸加载描边颜色',[
  row('颜色方式','用于等待壁纸加载的使用按钮',select('personalUseMode',[['default','默认'],['solid','单色'],['gradient','渐变']],d.wallpaperUseMode)),
  row('起始颜色','',`<input id="personalUseColor" type="color" value="${esc(d.wallpaperUseColor)}">`),
  row('结束颜色','',`<input id="personalUseColor2" type="color" value="${esc(d.wallpaperUseColor2)}">`),
  row('效果预览','',`<span class="subtle-button wallpaper-use-loading wallpaper-use-sample">使用</span>`)
 ])+'<div class="defaults-save"><button id="personalSave" class="primary-button">保存个性化</button><button id="personalReset" class="subtle-button">恢复默认</button></div>';}
 function bindCardOutline(){
  const $=id=>document.getElementById(id);
  const rerender=id=>{render(true);$(id)?.focus({preventScroll:true});};
  const current=()=>read().cardOutline;
  const key=()=>current().source==='rarity'?outlineRarity:'palette';
  function customColors(){
   const outline=current();
   return outline.colors[key()]??=[...outlineColors(outline,outlineRarity,palettePreview)];
  }
  const source=$('personalCardOutlineSource'),style=$('personalCardOutlineStyle'),rarity=$('personalCardOutlineRarity');
  if(source)source.onchange=event=>{current().source=event.target.value;rerender(source.id);};
  if(style)style.onchange=event=>{current().style=event.target.value;rerender(style.id);};
  if(rarity)rarity.onchange=event=>{outlineRarity=event.target.value;rerender(rarity.id);};
  const reset=$('personalOutlineResetColors');
  for(const input of document.querySelectorAll('[data-card-outline-color]')){
   input.oninput=()=>{customColors()[Number(input.dataset.cardOutlineColor)]=input.value;if(reset)reset.disabled=false;apply();};
  }
  for(const button of document.querySelectorAll('[data-remove-outline-color]')){
   button.onclick=()=>{customColors().splice(Number(button.dataset.removeOutlineColor),1);rerender('personalOutlineAddColor');};
  }
  const add=$('personalOutlineAddColor');
  if(add)add.onclick=()=>{const colors=customColors();if(colors.length<8)colors.push(colors.at(-1));rerender(add.id);};
  if(reset)reset.onclick=()=>{delete current().colors[key()];rerender('personalCardOutlineStyle');};
 }
 function bind(){
  bindCardOutline();document.querySelector('#personalThumbnailBackground')?.addEventListener('change',e=>{read().thumbnailBackground=e.target.checked;apply();});for(const key of['background','cards'])for(const field of['mode','method','blur','brightness'])document.getElementById('personal_'+key+'_'+field)?.addEventListener('input',e=>{read()[key][field]=['blur','brightness'].includes(field)?Number(e.target.value):e.target.value;apply();});for(const[id,key]of[['personalProgressMode','progressMode'],['personalColor','progressColor'],['personalColor2','progressColor2'],['personalUseMode','wallpaperUseMode'],['personalUseColor','wallpaperUseColor'],['personalUseColor2','wallpaperUseColor2']])document.getElementById(id)?.addEventListener('input',e=>{read()[key]=e.target.value;apply();});document.querySelector('#personalSave')?.addEventListener('click',()=>send('defaults.quick',{path:['personalization'],value:read()}));document.querySelector('#personalReset')?.addEventListener('click',()=>{draft=initial();send('defaults.quick',{path:['personalization'],value:draft});render(true);});}
 return {apply,html,bind,reset:()=>{draft=null;}};
};
