// Wrap existing groups without replacing controls, so bindings and unsaved
// values continue to work. Actions/status remain outside collapsed options.
window.installExportSections=function(content,kind){
 let saved={};try{saved=JSON.parse(localStorage.getItem('alw.export.sections')||'{}');}catch{}
 const toolbar=document.createElement('div');toolbar.className='export-fold-toolbar';
 for(const [value,label]of [[true,'全部展开'],[false,'全部折叠']]){
  const button=document.createElement('button');button.type='button';button.className='subtle-button';button.textContent=label;button.dataset.exportExpand=String(value);
  button.onclick=()=>{content.querySelectorAll('details.export-section').forEach(d=>{d.open=value;saved[d.dataset.exportSection]=value;});localStorage.setItem('alw.export.sections',JSON.stringify(saved));};toolbar.append(button);
 }
 content.querySelector('.page-head')?.after(toolbar);
 for(const group of [...content.children].filter(e=>e.classList.contains('settings-group'))){
  const head=group.querySelector(':scope>.group-head'),title=head?.querySelector('h2')?.textContent;if(!title||['开始','导出','当前帧图片'].includes(title))continue;
  const caption=title==='补充导出背景'?title+(group.querySelector('#imageBackgroundEnabled')?' · 图片':' · 视频'):title;
  const key=kind+':'+caption,details=document.createElement('details');details.className='defaults-section export-section';details.dataset.exportSection=key;details.open=saved[key]??['循环视频','视频','格式与尺寸','当前壁纸'].includes(title);
  const summary=document.createElement('summary');const name=document.createElement('span');name.textContent=caption;
  if(title==='Web 壁纸'){
   const badge=document.createElement('span');badge.className='web-export-test-label';badge.textContent='测试';name.append(' ',badge);
  }
  summary.append(name);details.append(summary);
  const body=document.createElement('div');body.className='defaults-section-body';head.remove();group.before(details);body.append(group);details.append(body);
  details.addEventListener('toggle',()=>{saved[key]=details.open;localStorage.setItem('alw.export.sections',JSON.stringify(saved));});
 }
};
