// Persistent application defaults and storage tools. The host validates every save.
window.createPreferencesPanel=function({state,send,esc,row,group,select,range,toggle,textField,pageHead,render,showToast}){
 let draft=null,loading=false,viewKind='live2d',downloadKind='live2d';
 let sections={};try{sections=JSON.parse(localStorage.getItem('alw.defaults.sections')||'{}');}catch{}
 const section=(key,title,body,description='')=>`<details class="defaults-section" data-default-section="${key}" ${sections[key]?'open':''}><summary><span>${esc(title)}</span><small>${esc(description)}</small></summary><div class="defaults-section-body">${group('',body)}</div></details>`;
 const saveSections=()=>localStorage.setItem('alw.defaults.sections',JSON.stringify(sections));
 const actions=()=>'<div class="defaults-save defaults-actions"><button id="saveDefaults" class="primary-button">保存默认值</button><button id="discardDefaults" class="subtle-button">撤销未保存更改</button><button id="restoreDefaultsPage" class="subtle-button">恢复此页默认</button><span id="defaultsStatus" role="status"></span><button data-default-expand="true" class="subtle-button">全部展开</button><button data-default-expand="false" class="subtle-button">全部折叠</button></div>';
 const resolutions=[['native','原始'],...['4096','3840','3072','2560','2048','1920','1024','768','512'].map(x=>[x,x])];
 const sorts=WallpaperPolicy.sorts.filter(([key])=>key!=='count');
 const read=path=>path.split('.').reduce((v,k)=>v?.[k],draft);
 function field(path,label,type,options,description=''){
  const id='default_'+path.replaceAll('.','_'),v=read(path);
  const control=type==='select'?select(id,options,v):type==='bool'?toggle(id,v):type==='number'?`<input id="${id}" type="number" class="text-control" min="${options[0]}" max="${options[1]}" step="${options[2]||1}" value="${esc(v)}">`:textField(id,v,false);
  return row(label,description,`<div data-default-path="${path}" data-default-type="${type}">${control}</div>`);
 }
 function defaults(){
  if(!state.defaults)return (window.__WALLPAPER_FORMAT_SETTING__?.()||'')+pageHead('默认','正在读取配置…');
  draft??=structuredClone(state.defaults);
  return pageHead('默认','统一设置后续打开与导出的默认值。右键“保存为默认”的项目会在后续打开同类壁纸时统一采用；“从默认中加载”立即应用于当前选项。')+actions()+
   section('library','壁纸列表',[(window.__WALLPAPER_FORMAT_SETTING__?.()||''),
    field('previewSource','默认预览来源','select',[['network','网络缩略图'],['actual','实际画面']]),
    field('librarySort','默认排序','select',sorts),field('sortDirection','排序方向','select',[['asc','正序'],['desc','倒序']]),
    field('favoriteSort','收藏默认排序','select',[['inherit','跟随壁纸列表排序'],...sorts,['favorite','收藏时间']]),
    field('libraryGroup','默认分组','select',WallpaperPolicy.groups),
    field('libraryPopoverHeight','选项菜单最大高度','number',[160,1000],'单位 px，内容超出时在菜单内滚动'),
    field('pageSize','每页对象数量','number',[6,120], '同时用于本地列表和全部资源列表'),field('cardWidth','对象卡片最小宽度','number',[150,400], '单位 px；较小的值可显示更多列，窗口较窄时自动适配')])+
   section('zoom','画面缩放范围',[field('zoomMinimum','最小缩放倍率','number',[.01,1,.01]),field('zoomMaximum','最大缩放倍率','number',[1,1000,1])],'默认0.1–100倍；三种壁纸共用，保存后立即生效')+
   [viewKind].map(kind=>section('wallpaper','壁纸默认参数',[row('壁纸类型','切换类型分别设置，未保存的更改会保留',select('defaultViewKind',[['live2d','Live2D'],['spine','动态壁纸'],['picture','图片集']],viewKind)),
    field(`views.${kind}.fit`,'适配方式','select',[...(kind==='live2d'?[['game','游戏视角']]:[]),['contain','完整显示'],['cover','填满'],['width','适配宽度'],['height','适配高度']]),
    field(`views.${kind}.scale`,'缩放倍率','number',[draft.zoomMinimum??.1,draft.zoomMaximum??100,.01]),field(`views.${kind}.magnificationInterpolation`,'放大插值','bool'),field(`views.${kind}.hideBlackMasks`,'隐藏黑幕','bool'),field(`views.${kind}.wheelZoom`,'开启滚轮缩放','bool'),field(`views.${kind}.dragPan`,'开启鼠标拖动画面','bool'),...(kind!=='picture'?[field(`views.${kind}.fps`,'帧率上限','number',[10,144])]:[]),
    ...(kind!=='picture'?[field(`views.${kind}.playbackSpeed`,'播放速度','number',[.1,3,.1])]:[]),field(`views.${kind}.voiceEnabled`,'开启动作配音','bool'),field(`views.${kind}.voiceVolume`,'配音音量','number',[0,1,.05]),
    field(`views.${kind}.subtitles`,'开启字幕','bool'),field(`views.${kind}.subtitleLanguage`,'字幕语言','select',[['CN','简体中文'],['JP','日语'],['EN','英语']]),
    field(`views.${kind}.subtitleSize`,'字幕字号','number',[10,72]),field(`views.${kind}.subtitleFont`,'字幕字体','text'),
    ...(kind==='live2d'?[field('views.live2d.guide','交互指导','bool'),field('views.live2d.mouseFollow','鼠标跟随','bool'),field('views.live2d.click','点击交互','bool'),field('views.live2d.idleChatter','待机语音','bool'),field('views.live2d.optimizeGuide','优化显示框','bool'),field('views.live2d.idleInterval','待机台词间隔','number',[5,600])]:[]),
    ...(kind==='spine'?[field('spineBoundsMode','画面范围','select',[['content','自动有效画面（去除外围留白与黑框）'],['transparent','仅去除透明留白'],['visible','有效画面（忽略外围纯黑）'],['raw','原始骨骼范围']]),field('views.spine.spineEffects','显示特效','bool')]:[]),
    ...(kind==='picture'?[field('pictureExpression','默认表情','select',[['source','资源默认表情'],['original','原始表情']])]:[])
   ])).join('')+
   section('image','图片输出',[
    field('imageDirectory','默认输出目录','text',null,'留空为 EXE/root/Screenshots；相对路径以 EXE 目录为基准')+`<button class="subtle-button" data-default-browse="imageDirectory">选择目录…</button>`,
    field('imageResolution','默认分辨率','select',resolutions),field('pictureFormat','图片集默认格式','select',[['png','PNG'],['webp','WebP'],['jpg','JPG']]),field('pictureQuality','有损质量','number',[1,100]),field('pictureCompression','PNG 压缩等级','number',[0,9]),field('pictureLossless','WebP 无损','bool')])+
   section('video','视频输出',[
    field('videoDirectory','默认输出目录','text',null,'留空为 EXE/root/Video；相对路径以 EXE 目录为基准')+`<button class="subtle-button" data-default-browse="videoDirectory">选择目录…</button>`,
    field('videoResolution','默认分辨率','select',resolutions),field('videoFps','导出帧率','number',[10,90]),field('videoCodec','默认编码器','select',[['libx264','H.264 软件'],['libx265','HEVC 软件'],['h264_nvenc','H.264 NVENC'],['hevc_nvenc','HEVC NVENC'],['av1_nvenc','AV1 NVENC']]),field('videoRateMode','质量控制','select',[['quality','恒定质量'],['bitrate','目标码率']]),field('videoQuality','默认质量CQ / CRF','number',[1,51],'数值越低越清晰，默认20'),field('videoBitrateMbps','默认码率Mbps','number',[1,200]),field('videoPreset','默认编码预设','select',[['quality','高质量'],['balanced','均衡'],['fast','快速']]),field('videoAudio','包含动作语音','bool'),field('videoLayerEffects','应用当前贴图效果','bool'),field('videoCurrentState','应用当前状态','bool'),field('videoKeepEntrance','保留姿态入场动画','bool')])+
   section('downloads','下载默认选项',[
    field('downloads.server','优先下载服务器','select',[['JP','日本 JP'],['EN','国际 EN'],['CN','中国 CN']]),
    field('downloads.autoFallback','失败后尝试其他服务器','bool',null,'403、404、网络失败或超时后按整套资源切换来源；显示最终服务器'),
    field('downloads.preferOriginalServer','重新下载优先原来源','bool',null,'关闭后使用上方优先服务器；弹窗中仍可临时选择'),

    field('downloads.voiceServer','配音资源来源','select',[['auto','跟随实际资源服务器'],['JP','日本 JP'],['EN','国际 EN'],['CN','中国 CN']]),
    field('downloads.voiceVariant','默认配音序号','number',[1,100], '1为来源默认配音；没有该序号时需在下载弹窗选择实际提供的配音'),
    row('内容类型','分别保存语音和台词文字选项',select('defaultDownloadKind',[['live2d','Live2D'],['spine','动态壁纸'],['picture','图片集']],downloadKind)),
    field(`downloads.contents.${downloadKind}.voice`,'包含角色语音','bool'),
    row('台词文字','只下载勾选的语言；图片集和动态壁纸初始均不勾选',`<div class="default-download-languages">${['CN','JP','EN'].map(lang=>`<label><input type="checkbox" data-default-download-language="${lang}" ${read('downloads.contents.'+downloadKind+'.languages').includes(lang)?'checked':''}>${{CN:'中文',JP:'日文',EN:'英文'}[lang]}</label>`).join('')}</div>`)
   ]);
 }
 const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':(n/1048576).toFixed(2)+' MiB';
 function resources(){const s=state.resources;
  return pageHead('资源','查看存储占用，清理可重新生成的过期临时文件。')+`<div class="resource-actions"><button id="refreshResources" class="subtle-button" ${loading?'disabled':''}>${loading?'正在统计…':'刷新统计'}</button><button id="cleanResources" class="subtle-button" ${loading?'disabled':''}>清理过期缓存</button></div>`+
   (state.resourceLibrary?group('资源库',row('对象统计',`${state.resourceLibrary.sources} 个来源目录`,`<span class="chip">共 ${state.resourceLibrary.total} · Live2D ${state.resourceLibrary.live2d} · 动态 ${state.resourceLibrary.spine} · 图片 ${state.resourceLibrary.picture}</span>`)):'')+
   group('存储位置',s?(s.rows||[]).map(r=>row(r.label,r.path,`<span class="chip">${bytes(r.bytes)} · ${r.count} 个文件</span>`)):row('统计','首次打开自动统计；目录较大时可能需要一些时间',''))+
   group('超分管理',row('增强版本与扩展','增强版本保存在数据目录，扩展和模型按需安装；分别在超分管理中删除','<button id="manageSuperResolution" class="subtle-button">管理超分版本</button>'))+
   group('可清理内容',[row('日志','保留最近7天和当日日志',''),row('导出临时文件','清理超过1天的图片转换与视频音频临时文件；正在导出时跳过',''),row('保留内容','原始资源、下载、导入、缩略图、浏览器资料、导出成品及用户配置均保留','')])+
   (s?`<p role="status">上次清理 ${s.deleted} 个文件，释放 ${bytes(s.removed)}${s.skippedBusy?'；已跳过正在使用的导出缓存':''}。</p><p class="setting-desc">${(s.errors||[]).map(esc).join('<br>')}</p>`:'');
 }
 function scan(clean=false){loading=true;send(clean?'resources.clean':'resources.stats');render(true);}
 function bind(){
  document.querySelector('#manageSuperResolution')?.addEventListener('click',()=>{state.menuId='tools';state.tabId='superResolution';render(true);send('sr.state');});
  document.querySelectorAll('[data-default-section]').forEach(el=>el.addEventListener('toggle',()=>{sections[el.dataset.defaultSection]=el.open;saveSections();}));
  document.querySelectorAll('[data-default-expand]').forEach(el=>el.onclick=()=>{for(const box of document.querySelectorAll('[data-default-section]')){box.open=el.dataset.defaultExpand==='true';sections[box.dataset.defaultSection]=box.open;}saveSections();});
  document.querySelector('#defaultDownloadKind')?.addEventListener('change',e=>{downloadKind=e.target.value;render(true);});
  document.querySelectorAll('[data-default-download-language]').forEach(el=>el.onchange=()=>{draft.downloads.contents[downloadKind].languages=[...document.querySelectorAll('[data-default-download-language]:checked')].map(e=>e.dataset.defaultDownloadLanguage);document.querySelector('#defaultsStatus').textContent='有未保存的更改';});
  document.querySelector('#defaultViewKind')?.addEventListener('change',e=>{viewKind=e.target.value;render(true);});
  document.querySelectorAll('[data-default-path]').forEach(box=>box.querySelector('input,select')?.addEventListener('change',e=>{
   const path=box.dataset.defaultPath.split('.'),key=path.pop();let target=draft;for(const k of path)target=target[k];target[key]=box.dataset.defaultType==='bool'?e.target.checked:box.dataset.defaultType==='number'?Number(e.target.value):e.target.value;
   const status=document.querySelector('#defaultsStatus');if(status)status.textContent='有未保存的更改';
  }));
  document.querySelector('#restoreDefaultsPage')?.addEventListener('click',()=>{draft=null;state.pendingDefaults=true;send('settings.reset','defaults');});
  document.querySelector('#saveDefaults')?.addEventListener('click',()=>{draft.tabOrders=structuredClone(state.defaults.tabOrders);state.pendingDefaults=true;send('defaults.save',draft);});
  document.querySelector('#discardDefaults')?.addEventListener('click',()=>{draft=null;render(true);});
  document.querySelectorAll('[data-default-browse]').forEach(b=>b.onclick=()=>send('export.browse','default:'+b.dataset.defaultBrowse));
  document.querySelector('#refreshResources')?.addEventListener('click',()=>scan());document.querySelector('#cleanResources')?.addEventListener('click',()=>scan(true));
  if(state.menuId==='settings'&&state.tabId==='resources'&&!state.resources&&!loading){loading=true;send('resources.stats');document.querySelector('#refreshResources').disabled=true;document.querySelector('#cleanResources').disabled=true;}
 }
 function receive(message){
  if(message.type==='resources.error'){loading=false;state.resources={rows:[],errors:[message.error],deleted:0,removed:0};showToast(message.error);if(state.menuId==='settings'&&state.tabId==='resources')render(true);return true;}
  if(message.type==='resources.state'){state.resources=message.snapshot;state.resourceLibrary=message.library;loading=false;if(state.menuId==='settings'&&state.tabId==='resources')render(true);return true;}
  if(message.type==='defaults.error'){state.pendingDefaults=false;showToast(message.error);const el=document.querySelector('#defaultsStatus');if(el)el.textContent=message.error;return true;}
  if(message.type==='defaults.saved'){draft=null;return false;}
  if(message.type==='export.directory'&&message.target.startsWith('default:')){draft??=structuredClone(state.defaults);draft[message.target.slice(8)]=message.path;render(true);return true;}
  return false;
 }
 return {defaults,resources,bind,receive};
};
