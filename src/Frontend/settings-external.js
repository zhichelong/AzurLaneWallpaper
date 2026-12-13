window.createExternalProgramsPanel=({state,send,esc,row,group,textField,pageHead,render,showToast})=>{
 let draft=null,requested=false,error=null;
 const messages={unchecked:'尚未检测',notFound:'未找到 Lively，请选择已安装的程序或前往官网安装',invalidPath:'保存的程序位置已失效，请重新选择',notInitialized:'已找到 Lively，请先启动一次完成初始化，再刷新检测',invalidSettings:'Lively 配置无法读取，请先在 Lively 中完成设置后刷新检测',ready:'Lively 已就绪'};
 function html(){const value=state.externalPrograms?.lively||{};draft??=value.configuredPath||'';
  return pageHead('外部程序','指定桌面壁纸等外部程序的位置。保存到 root，升级时会一并保留。')+group('Lively Wallpaper',[
   row('程序位置','留空使用自动检测；支持可执行文件或安装目录',textField('livelyPath',draft,false)),
   `<div class="resource-actions"><button id="livelyBrowse" class="subtle-button">选择程序…</button><button id="livelySave" class="primary-button">保存位置</button><button id="livelyAuto" class="subtle-button">使用自动检测</button><button id="livelyRefresh" class="subtle-button">刷新检测</button></div>`,
   row('检测状态',messages[value.code]||messages.unchecked,value.executablePath?`<span data-i18n-ignore class="library-path">${esc(value.executablePath)}</span>`:''),
   `<div class="resource-actions"><button id="livelyLaunch" class="subtle-button" ${value.executablePath?'':'disabled'}>启动 Lively</button><button id="livelyDownload" class="subtle-button">Lively 官方下载</button></div>`
  ])+`<p id="livelyResult" role="status" class="setting-desc">${esc(error||'本工具可独立预览和导出，桌面使用需要安装并初始化 Lively Wallpaper。')}</p>`;
 }
 function bind(){if(state.menuId!=='settings'||state.tabId!=='external')return;const $=s=>document.querySelector(s);
  $('#livelyPath')?.addEventListener('input',e=>{draft=e.target.value;$('#livelyResult').textContent='有未保存的更改';});
  $('#livelySave').onclick=()=>{error=null;send('lively.save',draft||'');};$('#livelyBrowse').onclick=()=>send('lively.browse');$('#livelyAuto').onclick=()=>{draft='';error=null;send('lively.save','');};$('#livelyRefresh').onclick=()=>send('lively.status');$('#livelyLaunch').onclick=()=>send('lively.launch');$('#livelyDownload').onclick=()=>send('lively.download');
  if(!requested){requested=true;send('lively.status');}
 }
 function receive(m){
  if(m.type==='external.state'){state.externalPrograms=m.state;if(draft===null)draft=m.state?.lively?.configuredPath||'';if(state.menuId==='settings'&&state.tabId==='external')render(true);return true;}
  if(m.type==='lively.browsed'){draft=m.path;error='有未保存的更改';state.menuId='settings';state.tabId='external';render(true);return true;}
  if(m.type==='lively.saved'){draft=null;error='程序位置已保存';showToast(error);return true;}
  if(m.type==='lively.sent'){showToast('已向 Lively 发送壁纸');return true;}
  if(m.type==='lively.error'){error=m.error;state.menuId='settings';state.tabId='external';render(true);showToast(error);return true;}
  return false;
 }
 return {html,bind,receive};
};
