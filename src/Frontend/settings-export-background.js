window.createExportBackgroundUi=({state,send,currentItem,esc,group,row,select,range})=>{
 const requests=new Map();const defaults={enabled:false,mode:'palette',blur:32,brightness:.7};
 const read=prefix=>state.exportBackgrounds?.[prefix]||defaults;
 function html(prefix){const o=read(prefix);return group('补充导出背景',[
  row('添加背景','填充主画面透明区域；图片与视频均可使用',`<label><input type="checkbox" id="${prefix}BackgroundEnabled" ${o.enabled?'checked':''}> 开启</label>`),
  row('背景方式','主图片使用模糊放大画面，并以色系补齐透明部分',select(prefix+'BackgroundMode',[['palette','色系'],['image','主图片＋色系']],o.mode)),
  row('背景模糊','主图片背景的模糊强度',range(prefix+'BackgroundBlur',0,100,1,o.blur,' px')),
  row('背景亮度','只影响补充背景，主画面保持原样',range(prefix+'BackgroundBrightness',.05,1,.05,o.brightness,'×')),
  `<div class="export-background-preview-actions"><button type="button" class="subtle-button" id="${prefix}BackgroundPreview">预览背景合成</button><div id="${prefix}BackgroundResult" class="export-background-result" hidden></div></div>`
 ]);}
 function options(prefix,item=currentItem()){const o=read(prefix);return {...o,colors:item?.palette?.colors||[]};}
 function bind(prefix,item=currentItem(),root=document){const get=id=>root.querySelector('#'+prefix+id);for(const[field,key]of[['Enabled','enabled'],['Mode','mode'],['Blur','blur'],['Brightness','brightness']])get('Background'+field)?.addEventListener('input',e=>{state.exportBackgrounds??={};state.exportBackgrounds[prefix]={...read(prefix),[key]:key==='enabled'?e.target.checked:['blur','brightness'].includes(key)?Number(e.target.value):e.target.value};});get('BackgroundPreview')?.addEventListener('click',()=>{if(!item)return;const request=crypto.randomUUID(),box=get('BackgroundResult'),button=get('BackgroundPreview');box.hidden=false;box.textContent='正在生成背景合成预览…';button.disabled=true;requests.set(request,{box,button});send('export.background.preview',{request,itemId:item.id,background:options(prefix,item)});});}
 function receive(m){if(m.type!=='export.background.preview')return false;const target=requests.get(m.request);requests.delete(m.request);if(!target?.box?.isConnected)return true;const {box,button}=target;button.disabled=false;box.innerHTML=m.error?`<p role="alert">${esc(m.error)}</p>`:`<img src="${m.data}" alt="背景合成预览"><small>构图示意；视频使用导出预览确认最终画幅。</small>`;return true;}
 return {html,bind,options,receive};
};
