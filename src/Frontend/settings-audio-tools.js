window.createAudioTools=({state,send,esc,render,showToast})=>{
 let scope='current',summary=null,plan=null,busy=false,error=null,sourceFormat='all',origin='all',format=null,backup=true,includeText=true,includeUnmapped=false,skip=new Set();
 const size=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':(n/1048576).toFixed(2)+' MiB';
 const formats=[['wav','WAV · PCM 无损，体积较大'],['ogg','OGG · Vorbis，较小'],['aac','AAC · M4A 容器'],['mp3','MP3 · 兼容广泛']];
 const select=(id,items,value)=>`<select id="${id}" class="select-control">${items.map(([v,s])=>`<option value="${v}" ${v===value?'selected':''}>${esc(s)}</option>`).join('')}</select>`;
 let importing=false;
 let musicOptions=null,musicServer=null,musicDownload=null;
 const musicBusyStatuses=['checking','copying','downloading','validating'];
 const downloading=()=>musicBusyStatuses.includes(musicDownload?.progress?.status);
 const musicPage=()=>state.menuId==='tools'&&state.tabId==='audio';
 function musicStatus(){
  const {progress,error,applied,reused}=musicDownload||{};
  if(!progress)return '';
  const {status,server,received,total}=progress;
  const message={checking:'正在检查本地音乐…',copying:'正在读取本地音乐…',downloading:'下载中',validating:'正在校验',completed:applied?'默认背景音乐已应用':'已获取背景音乐',failed:'音乐下载失败'}[status]||'';
  const bytes=status==='downloading'?` · ${size(received)}${total?` / ${size(total)}`:''}`:'';
  const meter=status==='downloading'?` <progress aria-label="音乐下载进度" ${total?`max="${total}" value="${received}"`:''}></progress>`:'';
  return `${esc(message)}${message&&server?` · ${esc(server)}`:''}${reused?' · 使用已校验的本地音乐':''}${bytes}${meter}${error?`${message?'<br>':''}${esc(error)}`:''}`;
 }
 function musicSection(){
  const music=state.library?.music||[];
  const server=musicServer||musicDownload?.requested||musicOptions?.preferred||'JP';
  const disabled=downloading();
  const failed=musicDownload?.progress?.status==='failed';
  const canRedownload=Boolean(musicOptions?.installed.length);
  return `<section class="settings-group"><header class="group-head"><h2>背景音乐</h2></header>
   <div class="audio-tool-controls">
    <label>预设音乐 <strong>港区</strong></label>
    <label>下载服务器${select('musicServer',(musicOptions?.servers||['JP','EN','CN']).map(id=>[id,id]),server)}</label>
    <button id="downloadMusic" class="primary-button" ${disabled?'disabled':''}>${failed?'重试':'下载音乐'}</button>
    ${canRedownload?`<button id="redownloadMusic" class="subtle-button" ${disabled?'disabled':''}>重新下载</button>`:''}
    <p id="musicDownloadStatus" role="status" aria-atomic="true">${musicStatus()}</p>
   </div><div class="audio-tool-controls">
    <label>默认背景音乐${select('defaultBgm',[['','未设置'],...music.map(track=>[track.file,track.name])],state.library?.defaultMusic||'')}</label>
    <button id="importMusic" class="subtle-button" ${importing?'disabled':''}>添加外部音频</button>
    <p id="musicImportStatus" role="status">${importing?'正在导入音频…':''}</p>
   </div></section>`;
 }
 function bindMusic(){
  function startImport(command){importing=true;send(command);render(true);}
  function startDownload(force){
   const server=musicServer||musicDownload?.requested||musicOptions?.preferred||'JP';
   if(downloading())return;
   musicDownload={progress:{status:'checking',server},requested:server,force};
   send('audio.music.download',{server,force});render(true);
  }
  document.querySelector('#defaultBgm')?.addEventListener('change',e=>send('audio.defaultMusic',e.target.value));
  const sources=document.querySelector('#musicServer');
  if(sources){sources.disabled=downloading();sources.addEventListener('change',e=>{musicServer=e.target.value;musicDownload=null;render(true);});}
  document.querySelector('#downloadMusic')?.addEventListener('click',()=>startDownload(musicDownload?.progress?.status==='failed'&&musicDownload.force));
  document.querySelector('#redownloadMusic')?.addEventListener('click',()=>startDownload(true));
  document.querySelector('#importMusic')?.addEventListener('click',()=>startImport('audio.importMusic'));
 }
 function receiveMusic(message){
  if(!message.type.startsWith('audio.music.'))return false;
  if(message.type==='audio.music.download.options'){
   musicOptions=message.options;if(musicPage())render(true);return true;
  }
  if(message.type==='audio.music.download.progress'){
   const previous=musicDownload?.progress?.status;
   musicDownload=message;
   if(musicPage()){
    if(previous!==message.progress?.status)render(true);
    else{const status=document.querySelector('#musicDownloadStatus');if(status)status.innerHTML=musicStatus();}
   }
   else if(musicBusyStatuses.includes(previous)){
    if(message.progress?.status==='failed')showToast(message.error||'音乐下载失败');
    if(message.progress?.status==='completed')showToast(message.applied?'默认背景音乐已应用':'已获取背景音乐');
   }
   return true;
  }
  importing=false;
  if(musicPage())render(true);
  if(message.type==='audio.music.error')showToast(message.error);
  if(message.type==='audio.music.saved')showToast(message.useAsDefault?'默认背景音乐已应用':'已添加背景音乐');
  return true;
 }
 function html(){format??=state.defaults?.audioStorageFormat||'ogg';return `<header class="page-head"><h1>音频工具</h1><p>统计动作关联、台词和文件占用，批量转换或清理。操作前生成文件清单，不在打开页面时自动扫描。</p></header>${musicSection()}<section class="settings-group"><header class="group-head"><h2>音频迁移</h2></header><div class="audio-tool-controls"><p>按角色编号整理程序目录内的配音与字幕。迁移后可在 root/data/audio/character 查看，壁纸各自保留语音与字幕映射。</p><button id="migrateCharacterAudio" class="subtle-button" ${busy?'disabled':''}>开始音频迁移</button></div></section><div class="analysis-toolbar"><label>范围${select('audioToolScope',[['current','当前对象'],['all','所有本地对象']],scope)}</label><button id="audioToolScan" class="primary-button" ${busy?'disabled':''}>刷新统计</button>${busy?'<button id="audioToolCancel" class="subtle-button">取消操作</button>':''}</div><div id="audioToolProgress" ${busy?'':'hidden'}><progress max="100" value="0"></progress><span>准备中…</span></div>${error?`<p role="alert">${esc(error)}</p>`:''}${summary?`<p>总计 ${summary.totalCount} 个文件 · ${size(summary.totalBytes)} · 可清理 ${summary.removableCount} 个 / ${size(summary.removableBytes)}</p>${['local','downloaded'].map(source=>`<section class="audio-stat-section"><h2>${source==='local'?'本地音频':'程序下载的音频'}</h2><div class="audio-table-wrap"><table><thead><tr><th>格式</th><th>总数量 / 大小</th><th>已关联动画</th><th>未关联动画</th><th>未提供动画映射</th><th>可清理 / 原因</th></tr></thead><tbody>${summary.rows.filter(r=>r.origin===source).map(r=>`<tr><td>${esc(r.format.toUpperCase())}</td><td>${r.count} / ${size(r.bytes)}</td><td>${r.associatedCount} / ${size(r.associatedBytes)}</td><td>${r.unassociatedCount} / ${size(r.unassociatedBytes)}</td><td>${r.unmappedCount} / ${size(r.unmappedBytes)}</td><td>${r.removableCount} / ${size(r.removableBytes)}<small>含台词 ${r.textOnlyCount} · 共用 ${r.sharedCount} · 未知清单 ${r.unknownCount}</small></td></tr>`).join('')||'<tr><td colspan="6">暂无音频</td></tr>'}</tbody></table></div></section>`).join('')}<p class="setting-desc">同一物理路径只计算一次。图片集和未提供动作映射的动态壁纸语音单独统计，不直接视为无用音频。含台词的未关联音频可按下方选项清理；无可靠清单及范围外共用文件保留。</p>${summary.warnings?.length?`<details><summary>统计提示 ${summary.warnings.length}</summary><pre>${esc(summary.warnings.join('\n'))}</pre></details>`:''}`:'<p>点击刷新统计查看当前范围的音频。</p>'}<section class="settings-group"><header class="group-head"><h2>默认存储格式</h2></header><div class="audio-tool-controls">${select('audioStorageFormat',formats,state.defaults?.audioStorageFormat||'ogg')}<button id="saveAudioStorage" class="subtle-button">保存默认格式</button><p>用于之后下载的语音和导入的背景音乐；已有音频由下方手动转换。转码不能提高原始音质，重复有损转码可能降低质量。</p></div></section><section class="settings-group"><header class="group-head"><h2>清理与转换</h2></header><div class="audio-tool-controls"><label>来源${select('audioToolOrigin',[['all','全部来源'],['local','本地'],['downloaded','程序下载']],origin)}</label><label>源格式${select('audioToolSource',[['all','全部格式'],...['wav','ogg','aac','m4a','mp3','flac','opus'].map(s=>[s,s.toUpperCase()])],sourceFormat)}</label><label>目标格式${select('audioToolFormat',formats,format)}</label><fieldset><legend>跳过源格式</legend>${['wav','ogg','aac','m4a','mp3','flac','opus'].map(f=>`<label><input data-audio-skip="${f}" type="checkbox" ${skip.has(f)?'checked':''}> ${f.toUpperCase()}</label>`).join('')}</fieldset><label><input id="audioIncludeText" type="checkbox" ${includeText?'checked':''}> 包含有台词的未关联音频（默认开启，确认删除时同时移除清单条目）</label><label><input id="audioIncludeUnmapped" type="checkbox" ${includeUnmapped?'checked':''}> 包含未提供动画映射的图片集 / 动态壁纸语音</label><label><input id="audioToolBackup" type="checkbox" ${backup?'checked':''}> 保留原音频备份（root/data/audio-backups）</label><div><button id="audioPlanClean" class="subtle-button" ${busy?'disabled':''}>预览删除未关联音频</button><button id="audioPlanConvert" class="primary-button" ${busy?'disabled':''}>预览转换清单</button></div><p>转换前校验文件和清单是否改变，转换成功且解码正常后更新关联。取消或失败会回滚未完成更改。保留备份时，原音频占用仍保留在备份目录。</p></div></section>${plan?`<section class="audio-operation-plan"><h2>${plan.mode==='clean'?'删除':'转换'}清单</h2><p>${plan.count} 个文件 / ${size(plan.bytes)} · ${plan.backup?'保留原文件备份':'完成后不保留原文件备份'}</p><div class="audio-plan-files">${plan.files.map(f=>`<p data-i18n-ignore>${esc(f.path)}<small>${f.format} · ${size(f.bytes)}</small></p>`).join('')||'<p>没有符合条件的音频。</p>'}</div><button id="audioExecute" class="primary-button" ${busy||!plan.count?'disabled':''}>确认${plan.mode==='clean'?'删除这些文件':'开始转换'}</button></section>`:''}`;}
 function options(){return {scope,sourceFormat,origin,format,skip:[...skip],backup,includeText,includeUnmapped};}
 function bind(){const $=id=>document.getElementById(id);$('migrateCharacterAudio')?.addEventListener('click',()=>{busy=true;error=null;plan=null;send('audio.tools.migrate');render(true);});for(const[id,set]of [['audioToolScope',v=>scope=v],['audioToolOrigin',v=>origin=v],['audioToolSource',v=>sourceFormat=v],['audioToolFormat',v=>format=v]])$(id)?.addEventListener('change',e=>{set(e.target.value);plan=null;summary=null;render(true);});document.querySelectorAll('[data-audio-skip]').forEach(e=>e.onchange=()=>{e.checked?skip.add(e.dataset.audioSkip):skip.delete(e.dataset.audioSkip);plan=null;render(true);});$('audioToolBackup')?.addEventListener('change',e=>{backup=e.target.checked;plan=null;render(true);});$('audioToolScan')?.addEventListener('click',()=>{busy=true;error=null;send('audio.tools.scan',options());render(true);});for(const[id,set]of [['audioIncludeText',v=>includeText=v],['audioIncludeUnmapped',v=>includeUnmapped=v]])$(id)?.addEventListener('change',e=>{set(e.target.checked);plan=null;summary=null;render(true);});$('audioToolCancel')?.addEventListener('click',()=>send('audio.tools.cancel'));$('saveAudioStorage')?.addEventListener('click',()=>send('defaults.quick',{path:['audioStorageFormat'],value:$('audioStorageFormat').value}));for(const [id,mode]of [['audioPlanClean','clean'],['audioPlanConvert','convert']])$(id)?.addEventListener('click',()=>{busy=true;error=null;plan=null;send('audio.tools.plan',{...options(),mode});render(true);});$('audioExecute')?.addEventListener('click',()=>{if(!plan)return;busy=true;send('audio.tools.execute',{id:plan.id});render(true);});}
 function receive(m){if(!m.type?.startsWith('audio.tools.'))return false;if(m.type==='audio.tools.progress'){busy=true;const box=document.getElementById('audioToolProgress');if(box){box.hidden=false;box.querySelector('progress').value=m.total?m.done/m.total*100:0;box.querySelector('span').textContent=`${m.done} / ${m.total}`;}return true;}busy=false;if(m.type==='audio.tools.state'){summary=m.summary;scope=m.scope;}if(m.type==='audio.tools.plan'){plan=m.plan;summary=m.plan.summary;}if(m.type==='audio.tools.error'){error=m.error;showToast(m.error);}if(m.type==='audio.tools.migrated'){plan=null;summary=null;showToast(AppI18n.format('音频迁移完成，移动 {files} 个文件，整理 {manifests} 份清单。',{files:m.moved,manifests:m.manifests}));}if(m.type==='audio.tools.done'){plan=null;summary=null;showToast('音频处理完成，请刷新统计。');}if(state.menuId==='tools'&&state.tabId==='audio')render(true);return true;}
 return{html,bind,receive,musicSection,bindMusic,receiveMusic};
};
