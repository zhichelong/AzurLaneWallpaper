window.createSuperResolutionPanel=({state,send,esc,row,group,select,textField,toggle,pageHead,currentItem,render,showToast})=>{
 let draft=null,dirty=false,requested=false,result='',output='',recursive=true,allVersions=false,route=false;
 const options=()=>draft??=structuredClone(state.sr?.engine?.options||state.externalPrograms?.superResolution?.options||{engine:'vulkan',model:'realesr-animevideov3-x2',scale:2,tile:256,half:true,device:'auto',gpu:-1,alpha:'bicubic',executable:'',modelDirectory:''});
 const models=()=>state.sr?.engine?.models||state.externalPrograms?.superResolution?.models||[];
 const bytes=n=>(Number(n||0)/1048576).toFixed(1)+' MiB';
 const actions=html=>`<div class="resource-actions">${html}</div>`;
 const button=(id,label,kind='subtle-button')=>`<button id="${id}" class="${kind}">${label}</button>`;
 function modelControls(){const o=options();return[
  row('模型','仅显示与所选引擎兼容的模型；超分始终读取原始贴图',select('srModel',models().filter(m=>m.engine===o.engine).map(m=>[m.id,m.label+(m.installed?' · 已安装':' · 未安装')]),o.model)),
  row('模型倍率','由模型固定；需要其他倍率时请选择对应模型',`<span id="srNativeScale" class="chip">${models().find(m=>m.id===o.model&&m.engine===o.engine)?.nativeScale||o.scale}×</span>`)
 ];}
 function external(){const o=options(),e=state.sr?.engine||state.externalPrograms?.superResolution||{};return group('Real-ESRGAN（实验性）',[
  row('引擎','Python 可使用现有环境；Vulkan 是免 Python 的便携扩展',select('srEngine',[['python','Python / PyTorch'],['vulkan','ncnn / Vulkan']],o.engine)),
  row('程序位置','留空使用程序管理的扩展；Python 请选择环境中的 python.exe',textField('srExecutable',o.executable||'',false)),
  actions(button('srBrowse','选择程序…')+button('srSave','保存配置','primary-button')+button('srProbe','检测环境')),
  row('模型目录','留空使用扩展自带或程序管理的模型目录',textField('srModelDirectory',o.modelDirectory||'',false)),
  actions(button('srModelFolder','选择目录…')+button('srImportModel','导入当前模型…')+button('srDownloadModel',o.engine==='python'?'下载当前模型':'下载 Vulkan 扩展及模型')),
  ...modelControls(),
  row('检测状态',e.installed?'已找到引擎；可点击检测环境验证依赖和显卡':'尚未找到引擎，请指定已有程序或安装扩展',`<span class="library-path" data-i18n-ignore>${esc(e.executable||'')}</span>`),
  actions(button('srInstall',o.engine==='python'?'配置独立 Python 环境…':'安装 Vulkan 扩展')+button('srOpenExtension','打开扩展目录')),
  `<p class="setting-desc">扩展和模型按需下载，存放于 root/extensions/RealESRGAN。Python 配置会单独创建环境；现有 Python 环境不会被修改。Vulkan 与 Python 使用不同模型格式。</p><p id="srResult" role="status">${esc(result)}</p>`
 ]);}
 function tools(){const item=currentItem(),versions=(state.sr?.versions||[]).filter(v=>allVersions||v.itemId===item?.id);return pageHead('超分（实验性）','生成可切换的壁纸贴图版本，或批量处理外部图片。原始资源始终保留。')+
 group('当前壁纸',[
  row('对象','',item?`<span class="chip">${esc(({picture:'图片集',live2d:'Live2D',spine:'动态壁纸'})[item.kind])}</span> <span data-i18n-ignore>${esc(WallpaperPolicy.title(item))}</span>`:'尚未选择壁纸'),
  row('正在使用','选择已有画质版本；保留当前姿态、交互和画面位置',select('srCurrentVersion',[['','原始'],...(state.sr?.versions||[]).filter(v=>v.itemId===item?.id).sort((a,b)=>a.scale-b.scale||a.createdAt.localeCompare(b.createdAt)).map(v=>[v.id,`${v.scale}× · ${v.model}${v.valid?'':' · 已失效'}`])],item?.srVersionId||'',!item)),
  ...modelControls(),row('完成后切换','仅影响此壁纸，其他对象独立记录',toggle('srActivate',state.srActivate!==false)),
  actions(button('srGenerate','生成超分版本','primary-button')+button('srConfigure','配置引擎与下载模型')+button('srRefresh','刷新')),
  '<div id="srActiveProgress" role="status"></div>',
  `<p class="setting-desc">全部图集、外部场景及图片表情差分一起处理。生成时可继续使用原始版本；完成后可在下方管理中切换。</p>`
 ])+group('高级参数',[
  row('分块大小','较小的分块降低推理显存占用，但不能降低最终纹理的加载占用',`<input id="srTile" class="text-control" type="number" min="32" max="2048" step="32" value="${oNum('tile',256)}">`),
  row('GPU 编号','-1 为自动选择；Vulkan 与 CUDA 的显卡编号可能不同',`<input id="srGpu" class="text-control" type="number" min="-1" max="15" value="${oNum('gpu',-1)}">`),
  ...(options().engine==='python'?[row('计算设备','CPU 处理大图可能耗时较长',select('srDevice',[['auto','自动 / CUDA'],['cpu','CPU']],options().device)),row('FP16','CUDA 推理使用半精度',toggle('srHalf',options().half!==false)),row('透明度','双三次保留平滑边缘；AI 方式同时增强透明通道',select('srAlpha',[['bicubic','双三次'],['realesrgan','AI 增强']],options().alpha))]:[]),
  actions(button('srSaveAdvanced','保存参数'))
 ])+group('版本管理',[
  row('显示范围','默认管理当前壁纸；也可查看全部对象',toggle('srAllVersions',allVersions)),
  `<div class="sr-versions">${versions.length?versions.map(v=>`<article class="sr-version"><div><strong data-i18n-ignore>${esc(v.name)}</strong> <span class="chip">${v.scale}×</span>${v.active?' <span class="chip">正在使用</span>':''}<p data-i18n-ignore>${esc(v.model)} · ${v.count} 张 · ${bytes(v.bytes)}</p><p>${esc(new Date(v.createdAt).toLocaleString())}${v.valid?'':' · 原始资源变化或文件缺失，请重新生成'}</p></div><div class="resource-actions"><button class="primary-button" data-sr-use="${esc(v.id)}" ${!v.valid?'disabled':''}>使用</button><button class="subtle-button" data-sr-folder="${esc(v.id)}">打开目录</button><button class="subtle-button" data-sr-delete="${esc(v.id)}" ${v.inUse?'disabled':''}>删除</button></div></article>`).join(''):'<p>尚未生成超分版本。</p>'}</div>`,
  actions(button('srOpenVersions','打开超分存储目录'))
 ])+group('外部图片',[
  `<div class="drop-zone">拖入图片或文件夹到此窗口，加入超分列表</div>`,
  actions(button('srAddFiles','添加图片…')+button('srAddFolder','添加文件夹…')+button('srClearFiles','清空列表')),
  `<ul class="sr-inputs">${(state.sr?.external||[]).map(p=>`<li data-i18n-ignore>${esc(p)}</li>`).join('')}</ul>`,
  row('包含子目录','保留输入文件夹层级；已有输出同名时停止并提示',toggle('srRecursive',recursive)),
  row('输出目录','结果保存为无损 PNG，文件名追加倍率；不会替换输入图片',textField('srExternalOutput',output,false)),
  actions(button('srOutputBrowse','选择输出目录…')+button('srExternalRun','开始处理','primary-button'))
 ])+group('扩展管理',[
  row('扩展和模型','移除扩展后，已生成的超分版本仍可使用',''),
  actions(button('srDeleteModel','删除当前模型')+button('srRemoveEngine','移除程序管理的引擎')+button('srTasks','查看后台任务')),
  `<p id="srResult" role="status">${esc(result)}</p>`
 ]);}
 function oNum(key,fallback){const n=Number(options()[key]??fallback);return Number.isFinite(n)?n:fallback;}
 function save(){dirty=false;send('sr.save',options());}
 function confirmAction(title,text,run){const d=document.createElement('dialog');d.className='download-dialog';d.innerHTML=`<header><h2>${esc(title)}</h2></header><div class="download-content"><p>${esc(text)}</p><div class="resource-actions"><button data-cancel class="subtle-button">取消</button><button data-confirm class="primary-button">确认</button></div></div>`;document.body.append(d);d.querySelector('[data-cancel]').onclick=()=>d.close();d.querySelector('[data-confirm]').onclick=()=>{d.close();run();};d.onclose=()=>d.remove();d.showModal();}
 function install(){save();if(options().engine==='vulkan'){send('sr.install',{engine:'vulkan'});showToast('已加入扩展安装任务');return;}
  const d=document.createElement('dialog');d.className='download-dialog';d.innerHTML=`<header><h2>配置独立 Python 环境</h2></header><div class="download-content"><p>指定已安装的 Python 3.10–3.12。程序会在自己的扩展目录建立独立环境，下载 PyTorch 和 Real-ESRGAN 依赖，可能需要较多时间和存储空间。</p><label>基础 Python 路径<input id="srBasePython" class="text-control" value="${esc(options().executable||'')}"></label><label><input id="srCpuInstall" type="checkbox"> CPU 环境（未勾选时安装 CUDA 版本）</label><div class="resource-actions"><button data-cancel class="subtle-button">取消</button><button data-install class="primary-button">开始配置</button></div></div>`;document.body.append(d);d.querySelector('[data-cancel]').onclick=()=>d.close();d.querySelector('[data-install]').onclick=()=>{send('sr.install',{engine:'python',python:d.querySelector('#srBasePython').value,cpu:d.querySelector('#srCpuInstall').checked});d.close();};d.onclose=()=>d.remove();d.showModal();
 }
 function exportControls(prefix,item=currentItem()){const primary=row(item?.srVersionId?'重新超分（实验性）':'超分（实验性）',item?.srVersionId?'未勾选时沿用当前版本；勾选后从原始贴图重新生成，再导出':'从原始贴图生成或复用匹配的增强版本，再导出；不改变指定输出分辨率',`<label class="toggle"><input id="${prefix}SuperResolution" type="checkbox" ${state[prefix+'SuperResolution']?'checked':''}><span></span></label>`);return primary+`<p class="setting-desc" data-i18n-ignore>${esc(options().model)} · ${options().scale}×</p>`+(prefix==='image'?row('成图放大 2×（实验性）','直接用原始资源渲染图片，再由 AI 放大宽高；与贴图超分二选一',toggle('imageOutputUpscale',Boolean(state.imageOutputUpscale))):'');}
 function exportOptions(prefix){return {superResolution:Boolean(document.querySelector('#'+prefix+'SuperResolution')?.checked??state[prefix+'SuperResolution']),outputUpscale:prefix==='image'&&Boolean(document.querySelector('#imageOutputUpscale')?.checked??state.imageOutputUpscale)};}
 function bind(){for(const id of ['imageSuperResolution','videoSuperResolution','imageOutputUpscale'])document.getElementById(id)?.addEventListener('change',e=>{state[id]=e.target.checked;if(e.target.checked&&id!=='videoSuperResolution'){const other=id==='imageOutputUpscale'?'imageSuperResolution':'imageOutputUpscale';state[other]=false;const box=document.getElementById(other);if(box)box.checked=false;}});const $=id=>document.getElementById(id),active=state.menuId==='tools'&&state.tabId==='superResolution',ext=state.menuId==='settings'&&state.tabId==='external';if(active!==route){route=active;send('sr.route',active);}if(!active&&!ext)return;
  if(!requested){requested=true;send('sr.state');}
  const click=(id,fn)=>{if($(id))$(id).onclick=fn;};
  for(const[id,key]of [['srEngine','engine'],['srModel','model'],['srExecutable','executable'],['srModelDirectory','modelDirectory'],['srTile','tile'],['srGpu','gpu'],['srDevice','device'],['srHalf','half'],['srAlpha','alpha']])$(id)?.addEventListener('change',e=>{dirty=true;options()[key]=e.target.type==='checkbox'?e.target.checked:['scale','tile','gpu'].includes(key)?Number(e.target.value):e.target.value;if(key==='engine'){const model=models().find(m=>m.engine===options().engine);options().model=model?.id||'';options().scale=model?.nativeScale||2;options().executable='';options().modelDirectory='';draft=structuredClone(options());save();render(true);}else if(key==='model'){options().scale=models().find(m=>m.id===options().model&&m.engine===options().engine)?.nativeScale||2;save();render(true);}});
  for(const id of ['srSave','srSaveAdvanced'])click(id,()=>{save();showToast('超分配置已保存');});
  click('srBrowse',()=>send('sr.browse','executable'));click('srModelFolder',()=>send('sr.modelFolder'));click('srProbe',()=>{save();send('sr.probe');});click('srInstall',install);click('srDownloadModel',()=>{save();if(options().engine==='python')send('sr.downloadModel',options().model);else install();});click('srImportModel',()=>{save();send('sr.importModel');});
  click('srGenerate',()=>{if(!currentItem()){showToast('请先使用一个壁纸');return;}save();send('sr.generate',{itemId:currentItem().id,activate:state.srActivate!==false});showToast('已加入超分任务，可继续浏览壁纸');});
  $('srActivate')?.addEventListener('change',e=>state.srActivate=e.target.checked);$('srAllVersions')?.addEventListener('change',e=>{allVersions=e.target.checked;render(true);});
  $('srCurrentVersion')?.addEventListener('change',e=>send('sr.select',{itemId:currentItem().id,version:e.target.value||null}));click('srConfigure',()=>{state.menuId='settings';state.tabId='external';render(true);});click('srRefresh',()=>send('sr.state'));
  for(const[id,key]of [['srOpenExtension','extension'],['srOpenVersions','versions']])click(id,()=>send('sr.open',key));
  click('srTasks',()=>{state.menuId='tools';state.tabId='tasks';render(true);send('tasks.state');});
  document.querySelectorAll('[data-sr-use]').forEach(b=>b.onclick=()=>{const v=state.sr.versions.find(v=>v.id===b.dataset.srUse);send('sr.select',{itemId:v.itemId,version:v.id});});
  document.querySelectorAll('[data-sr-folder]').forEach(b=>b.onclick=()=>send('sr.open',b.dataset.srFolder));document.querySelectorAll('[data-sr-delete]').forEach(b=>b.onclick=()=>confirmAction('删除超分版本','删除增强图片和版本记录；原始资源保留。正在使用的版本会先切回原始。',()=>send('sr.delete',b.dataset.srDelete)));
  click('srDeleteModel',()=>confirmAction('删除当前模型','仅删除程序管理目录内的模型，已生成的壁纸版本保留。',()=>send('sr.deleteModel',options().model)));
  click('srRemoveEngine',()=>confirmAction('移除超分引擎','仅移除程序管理的引擎目录，外部 Python 环境和已生成的超分版本保留。',()=>send('sr.removeExtension',options().engine)));
  click('srAddFiles',()=>send('sr.external.add'));click('srAddFolder',()=>send('sr.external.folder'));click('srClearFiles',()=>send('sr.external.clear'));
  $('srExternalOutput')?.addEventListener('input',e=>output=e.target.value);$('srRecursive')?.addEventListener('change',e=>recursive=e.target.checked);click('srOutputBrowse',()=>send('export.browse','sr-external'));click('srExternalRun',()=>{save();send('sr.external.run',{output,recursive});});
 }
 function receive(m){if(m.type==='tasks.state'){const box=document.querySelector('#srActiveProgress');if(box){const jobs=(m.items||[]).filter(j=>j.kind==='super-resolution'&&['queued','running'].includes(j.status));box.innerHTML=jobs.map(j=>`<p>${esc(j.title)} · ${esc(j.progress||'')}</p><progress max="1" ${Number.isFinite(j.fraction)?`value="${j.fraction}"`:''}></progress>`).join('');}return false;}if(m.type==='sr.state'){state.sr=m.state;if(!dirty)draft=structuredClone(m.state.engine.options);if(draft===null)options();if((state.menuId==='tools'&&state.tabId==='superResolution')||(state.menuId==='settings'&&state.tabId==='external'))render(true);return true;}
  if(m.type==='sr.browsed'){dirty=true;options()[m.target]=m.path;render(true);return true;}if(m.type==='sr.external.show'){state.menuId='tools';state.tabId='superResolution';render(true);return true;}
  if(m.type==='sr.probed'||m.type==='sr.error'){result=m.message||m.error;showToast(result);const box=document.querySelector('#srResult');if(box)box.textContent=result;return true;}
  if(m.type==='export.directory'&&m.target==='sr-external'){output=m.path;if(document.querySelector('#srExternalOutput'))document.querySelector('#srExternalOutput').value=output;return true;}return false;
 }
 return{tools,external,bind,receive,exportControls,exportOptions};
};
