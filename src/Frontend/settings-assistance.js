// Persistent unseen markers count task lifecycle changes, not progress updates.
window.createTaskNotifications=({state,send,esc,pageHead,group,row,toggle,select})=>{
 const key='alw.task-notifications.seen.v1';let seen={tools:{},downloads:{}};try{Object.assign(seen,JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
 let tasks=[],downloads=[];
 const active=j=>['queued','running','downloading','validating'].includes(j.status);
 const signature=j=>[j.createdAt||'',j.status,j.finishedAt||''].join('|');
 const all=()=>{const map=new Map(tasks.map(j=>[j.id,j]));for(const j of downloads)map.set('download:'+j.id,{...j,id:'download:'+j.id,kind:'download'});return [...map.values()];};
 const list=scope=>scope==='tools'?all():all().filter(j=>j.kind==='download');
 function visit(){const scope=state.menuId==='tools'&&state.tabId==='tasks'?'tools':state.menuId==='wallpaper'&&state.tabId==='downloads'?'downloads':null;if(!scope)return;const next=Object.fromEntries(list(scope).map(j=>[j.id,signature(j)]));if(JSON.stringify(seen[scope])!==JSON.stringify(next)){seen[scope]=next;localStorage.setItem(key,JSON.stringify(seen));}}
 function count(scope){const rows=list(scope);return state.defaults?.taskNotifications===false?0:state.defaults?.taskNotificationMode==='unread'?rows.filter(j=>seen[scope]?.[j.id]!==signature(j)).length:rows.filter(active).length;}
 function decorate(){visit();for(const [menu,tab,scope]of[['tools','tasks','tools'],['wallpaper','downloads','downloads']]){if(state.menuId!==menu)continue;const button=document.querySelector(`#subNav [data-tab-id="${tab}"]`);if(!button)continue;button.querySelector('.task-notification-badge')?.remove();const n=count(scope);if(!n)continue;const badge=document.createElement('span');badge.className='task-notification-badge';badge.textContent=n>99?'99+':String(n);badge.setAttribute('aria-label',(window.AppI18n?.translate('任务数量')||'任务数量')+' '+n);badge.dataset.i18nIgnore='';badge.title=String(n);button.append(badge);}}
 function receive(m){if(m.type==='tasks.state')tasks=m.items||[];else if(m.type==='online.state')downloads=m.state?.jobs||[];else return;decorate();}
 function html(){return pageHead('辅助','设置壁纸加载反馈和任务提示。')+group('任务通知',[
  row('任务通知','在工具/任务和壁纸/下载任务菜单右上角显示红色数字',toggle('taskNotifications',state.defaults?.taskNotifications!==false)),
  row('数量显示模式','未查看模式按任务计数；任务新建或状态改变后提示，进入对应页面清零。进度更新不会重复提醒。',select('taskNotificationMode',[['active','仅显示正在进行的任务数量'],['unread','未查看数量']],state.defaults?.taskNotificationMode||'active'))])+group('壁纸加载',[
  row('使用按钮的流动描边','点击使用后立即显示，直到壁纸加载完成或失败',toggle('wallpaperUseIndicator',state.defaults?.wallpaperUseIndicator!==false))
 ])+'<button id="resetAssistance" class="subtle-button">恢复默认</button>';}
 function bind(){document.querySelector('#wallpaperUseIndicator')?.addEventListener('change',e=>send('defaults.quick',{path:['wallpaperUseIndicator'],value:e.target.checked}));document.querySelector('#resetAssistance')?.addEventListener('click',()=>send('settings.reset','assistance'));document.querySelector('#taskNotifications')?.addEventListener('change',e=>send('defaults.quick',{path:['taskNotifications'],value:e.target.checked}));document.querySelector('#taskNotificationMode')?.addEventListener('change',e=>send('defaults.quick',{path:['taskNotificationMode'],value:e.target.value}));}
 return {receive,decorate,html,bind,count};
};
