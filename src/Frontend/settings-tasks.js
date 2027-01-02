window.createTaskPanels=({state,send,esc,pageHead,group,row,render,showToast,downloadTitle,findResource})=>{
 let filter='all',status='all',performanceDraft=null;
 const kinds={'super-resolution':'超分处理',palette:'壁纸色系',download:'下载任务',image:'导出图片任务',video:'导出视频任务',web:'导出 Web 壁纸',thumbnail:'缩略图生成', 'network-preview':'网络缩略图',statistics:'统计记录生成',analysis:'贴图分析',audio:'音频管理'};
 const statuses={queued:'等待中',running:'正在执行',completed:'已完成',failed:'失败',cancelled:'已取消',interrupted:'已中断',paused:'已暂停',downloading:'下载中',validating:'正在校验'};
 const active=j=>['queued','running','downloading','validating'].includes(j.status);
 const retry=j=>j.retryable!==false&&['video','image','download'].includes(j.kind)&&!active(j)&&j.status!=='completed';
 function title(job){
  if(job.kind==='download')return downloadTitle(job);
  if(job.kind==='web'){
   const item=findResource(job.itemId);
   return ((item?.metadata || item?.notes?.title) && WallpaperPolicy.title(item)) || job.localizedTitles?.[AppI18n.language] || job.title;
  }
  if(job.itemId&&['image','video','super-resolution'].includes(job.kind))return job.title;
  return AppI18n.translate(job.title);
 }
 function progress(job){
  const text=job.progress||job.error||'';
  if(job.kind==='web'){
   if(text==="A value of type 'System.Int32' cannot be converted to a 'System.Double'.")
    return AppI18n.translate('旧版 Web 导出未能读取数字设置。');
   if(/^An item with the same key has already been added\./.test(text))
    return AppI18n.translate('旧版 Web 导出遇到重复设置项。');
  }
  const palette=job.kind==='palette'&&/^色系完成 · (\d+) · 跳过 (\d+) · 失败 (\d+)$/.exec(text);
  return palette?AppI18n.format('色系完成 · {done} · 跳过 {skipped} · 失败 {failed}',
    {done:palette[1],skipped:palette[2],failed:palette[3]}):AppI18n.translate(text);
 }
 function items(){return [...(state.tasks||[])].sort((a,b)=>Number(active(b))-Number(active(a))||new Date(b.createdAt)-new Date(a.createdAt));}
 function rows(){const all=items().filter(j=>(filter==='all'||j.kind===filter)&&(status==='all'||status==='active'&&active(j)||status===j.status));return all.map(j=>`<article class="task-row" data-task-row="${esc(j.id)}"><div><span class="chip">${kinds[j.kind]||esc(j.kind)}</span><strong data-i18n-ignore>${esc(title(j))}</strong><span class="task-status">${statuses[j.status]||esc(j.status)}</span><p role="status" data-i18n-ignore>${esc(progress(j))}</p>${j.kind==='super-resolution'?`<progress max="1" ${Number.isFinite(j.fraction)?`value="${j.fraction}"`:''} aria-label="超分进度"></progress>`:''}<small>${esc(new Date(j.createdAt).toLocaleString(AppI18n.language))}${j.output?' · '+esc(j.output):''}</small></div><div class="task-actions">${j.webPreview?`<button class="subtle-button" data-task-preview-web="${esc(j.id)}">在浏览器中预览</button>`:''}<button class="subtle-button" data-task-detail="${esc(j.id)}">详情</button>${active(j)&&j.cancellable!==false?`<button class="subtle-button" data-task-cancel="${esc(j.id)}">取消</button>`:''}${retry(j)?`<button class="subtle-button" data-task-retry="${esc(j.id)}">重新加入队列</button>`:''}${j.output&&j.kind!=='download'?`<button class="subtle-button" data-task-open="${esc(j.id)}">打开输出目录</button>`:''}</div></article>`).join('')||'<p class="setting-desc">没有符合条件的任务。</p>';}
 function html(){return pageHead('任务','后台任务按对象保存，切换壁纸后仍可在此查看进度和结果。')+`<div class="task-toolbar"><label>分类<select id="taskKind" class="select-control">${[['all','全部'],...Object.entries(kinds)].map(([k,v])=>`<option value="${k}" ${filter===k?'selected':''}>${v}</option>`).join('')}</select></label><label>状态<select id="taskStatus" class="select-control">${[['all','全部'],['active','进行中 / 等待中'],['completed','已完成'],['failed','失败'],['cancelled','已取消'],['interrupted','已中断'],['paused','已暂停']].map(([k,v])=>`<option value="${k}" ${status===k?'selected':''}>${v}</option>`).join('')}</select></label><button id="refreshTasks" class="subtle-button">刷新任务</button><button id="clearTaskHistory" class="subtle-button">清理已结束记录</button><span id="taskCounts">${items().filter(active).length} 个活动任务 · ${items().length} 条记录</span></div><div id="taskList">${rows()}</div>`;}
 function bindRows(){document.querySelectorAll('[data-task-preview-web]').forEach(b=>b.onclick=()=>send('tasks.previewWeb',{id:b.dataset.taskPreviewWeb}));document.querySelectorAll('[data-task-detail]').forEach(b=>b.onclick=()=>send('tasks.detail',{id:b.dataset.taskDetail}));document.querySelectorAll('[data-task-cancel]').forEach(b=>b.onclick=()=>send('tasks.cancel',{id:b.dataset.taskCancel}));document.querySelectorAll('[data-task-retry]').forEach(b=>b.onclick=()=>send('tasks.retry',{id:b.dataset.taskRetry}));document.querySelectorAll('[data-task-open]').forEach(b=>b.onclick=()=>send('tasks.openOutput',{id:b.dataset.taskOpen}));}
 function bind(){document.querySelector('#mixedDownloadServers')?.addEventListener('change',e=>performanceDraft.mixedDownloadServers=e.target.checked);if(state.menuId==='tools'&&state.tabId==='tasks'){
   document.querySelector('#taskKind').onchange=e=>{filter=e.target.value;render(true)};document.querySelector('#taskStatus').onchange=e=>{status=e.target.value;render(true)};document.querySelector('#refreshTasks').onclick=()=>send('tasks.state');document.querySelector('#clearTaskHistory').onclick=()=>send('tasks.clear');bindRows();send('tasks.state');
  }
  if(state.menuId==='settings'&&state.tabId==='performance'){
   document.querySelector('#preferHighPerformanceGpu').onchange=e=>performanceDraft.preferHighPerformanceGpu=e.target.checked;
   document.querySelectorAll('[data-performance]').forEach(input=>input.oninput=()=>performanceDraft[input.dataset.performance]=Number(input.value));document.querySelector('#restorePerformance').onclick=()=>send('performance.save',defaults);document.querySelector('#savePerformance').onclick=()=>send('performance.save',performanceDraft);document.querySelector('#resetPerformanceDraft').onclick=()=>{performanceDraft=null;render(true)};
  }
 }
 const defaults={preferHighPerformanceGpu:false,downloadConcurrency:1,mixedDownloadServers:false,superResolutionConcurrency:1,videoConcurrency:2,audioConcurrency:7,paletteConcurrency:10,imageConcurrency:1,encoderThreads:0,thumbnailConcurrency:2,taskHistoryLimit:300};
 function updateGpuRenderer(){
  const display=document.querySelector('#gpuRenderer');
  if(display)display.textContent=state.runtime?.model?.gpuRenderer||'—';
 }
 function graphicsPreferences(){
  const restartPending=state.preferHighPerformanceGpuAtStartup!=null&&Boolean(state.performance?.preferHighPerformanceGpu)!==state.preferHighPerformanceGpuAtStartup;
  return group('图形渲染',[
   row('优先使用高性能 GPU','保存后完全退出并重新启动程序。显卡选择由 WebView2 和系统决定。',
    `<label><input id="preferHighPerformanceGpu" type="checkbox" ${performanceDraft.preferHighPerformanceGpu?'checked':''}> 启用</label>`),
   row('当前壁纸渲染显卡','显示当前 Live2D 或动态壁纸的 WebGL 渲染设备。',
    `<output id="gpuRenderer" data-i18n-ignore>${esc(state.runtime?.model?.gpuRenderer||'—')}</output>`)
  ],restartPending?'显卡首选项已保存，重启后生效。':'');
 }
 function performance(){performanceDraft??={...defaults,...state.performance};const fields=[['downloadConcurrency','同时下载壁纸数量',1,8,'默认1；可同时下载不同壁纸，调整后立即生效'],['superResolutionConcurrency','同时超分任务数量',1,4,'默认1；多个模型副本会增加显存占用，生成与导出共用此限制'],['paletteConcurrency','同时获取色系数量',1,32,'默认10；缩略图解码与颜色统计并行，下一次获取时生效'],['videoConcurrency','同时编码视频数量',1,4,'默认2；超出数量的任务按提交顺序等待'],['audioConcurrency','同时编码音频数量',1,32,'默认7；下一次转换或下载音频时生效'],['imageConcurrency','同时导出图片任务',1,4,'适用于单张和全部表情导出'],['encoderThreads','每个视频的CPU编码线程',0,64,'0为自动分配，硬件编码器仍由显卡调度'],['thumbnailConcurrency','后台缩略图并发',1,4,'下次开始生成时生效'],['taskHistoryLimit','保留已结束任务数量',50,2000,'运行和等待任务不受此数量限制']];return pageHead('性能','调整后台任务资源分配。降低并发不会中断正在执行的任务。')+graphicsPreferences()+group('下载来源',row('允许多服务器同时下载','开启后可为勾选对象分别选择JP、EN或CN来源；每个对象使用完整来源清单',`<label><input type="checkbox" id="mixedDownloadServers" ${performanceDraft.mixedDownloadServers?'checked':''}> 启用</label>`))+group('后台任务',fields.map(([key,title,min,max,desc])=>row(title,desc,`<input class="text-control performance-number" type="number" data-performance="${key}" value="${performanceDraft[key]??defaults[key]}" min="${min}" max="${max}" step="1">`)))+`<div class="defaults-save"><button class="primary-button" id="savePerformance">保存性能设置</button><button class="subtle-button" id="resetPerformanceDraft">撤销未保存更改</button><button class="subtle-button" id="restorePerformance">恢复默认</button></div>`;}
 function detail(j){document.querySelector('.task-detail-dialog')?.remove();const d=document.createElement('dialog');d.className='task-detail-dialog';d.innerHTML=`<header><h2>任务详情</h2><button class="subtle-button" data-close>关闭</button></header><h3 data-task-title data-i18n-ignore>${esc(title(j))}</h3><p>${kinds[j.kind]||esc(j.kind)} · <strong data-detail-status>${statuses[j.status]||esc(j.status)}</strong></p><p data-detail-progress data-i18n-ignore>${esc(progress(j))}</p>${j.error&&j.error!==progress(j)?`<p class="task-error" data-i18n-ignore>${esc(j.error)}</p>`:''}<dl><dt>创建时间</dt><dd>${esc(new Date(j.createdAt).toLocaleString(AppI18n.language))}</dd>${j.startedAt?`<dt>开始时间</dt><dd>${esc(new Date(j.startedAt).toLocaleString(AppI18n.language))}</dd>`:''}${j.finishedAt?`<dt>结束时间</dt><dd>${esc(new Date(j.finishedAt).toLocaleString(AppI18n.language))}</dd>`:''}<dt>输出位置</dt><dd data-detail-output data-i18n-ignore>${esc(j.output||'—')}</dd>${j.resource?`<dt>资源位置</dt><dd data-i18n-ignore>${esc(j.resource)}</dd>`:''}</dl><details open><summary>导出参数 / 任务参数</summary><pre>${esc(JSON.stringify(j.parameters||{},null,2))}</pre></details>${j.result?`<details><summary>结果信息</summary><pre>${esc(JSON.stringify(j.result,null,2))}</pre></details>`:''}${j.files?.length?`<details><summary>输出文件 (${j.files.length})</summary><pre>${esc(j.files.join('\n'))}</pre></details>`:''}`;d.dataset.taskId=j.id;document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();}
 function receive(m){
  if(m.type==='tasks.state'){state.tasks=m.items||[];if(m.performance)state.performance=m.performance;const list=document.querySelector('#taskList');if(list){list.innerHTML=rows();bindRows();const count=document.querySelector('#taskCounts');if(count)count.textContent=items().filter(active).length+' 个活动任务 · '+items().length+' 条记录';window.AppI18n.apply(list);}
   const d=document.querySelector('.task-detail-dialog');if(d){const task=state.tasks.find(j=>j.id===d.dataset.taskId);if(task){d.querySelector('[data-task-title]').textContent=title(task);d.querySelector('[data-detail-status]').textContent=statuses[task.status]||task.status;d.querySelector('[data-detail-progress]').textContent=progress(task);d.querySelector('[data-detail-output]').textContent=task.output||'—';}}return true;}
  if(m.type==='tasks.detail'){detail(m.job);return true;}
  if(m.type==='tasks.error'||m.type==='performance.error'){showToast(m.error);return true;}
  if(m.type==='performance.saved'){state.performance=m.options;performanceDraft=null;showToast('性能设置已保存');if(state.menuId==='settings'&&state.tabId==='performance')render(true);return true;}
  if(m.type==='export.queued'){showToast('已加入后台任务队列');send('tasks.state');return true;}
  return false;
 }
 return{html,performance,bind,receive,updateGpuRenderer};
};
