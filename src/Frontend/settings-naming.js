window.createNamingPanel=({state,currentItem,send,esc,row,group,pageHead,render,showToast})=>{
 let draft=null,request=0;const pending=new Map(),inputState=new Map(),bindings=new Set();
 const localized = token => [token, ...['_cn','_en','_jp'].map(suffix => token + suffix)];
 const commandGroups = [
  ['壁纸资料', [
   [['name','name_cn','name_en','name_jp'], '角色名称'],
   [['name_ui'], '角色 ID'],
   [['skin','skin_cn','skin_en','skin_jp'], '皮肤名称'],
   [['skin_ui','skin_id'], '皮肤 ID'],
   [['type_wallpaper','type_wallpaper_cn','type_wallpaper_en','type_wallpaper_jp'], '壁纸类型'],
  ]],
  ['角色图鉴资料', [
   [['character_number'], '角色编号'],
   [localized('character_faction'), '阵营'],
   [localized('character_rarity'), '稀有度'],
   [localized('character_hull_type'), '舰种'],
   [localized('character_classification'), '角色分类'],
   [['character_release_date'], '角色实装日期'],
  ]],
  ['日期与时间', [
   [['wiki_time_all'], 'Wiki 日期'],
   [['wiki_time_y','wiki_time_m','wiki_time_d'], 'Wiki 年、月、日'],
   [['online_time_all'], '创建日期和时间'],
   [['YY','Y'], '四位年份、两位年份'],
   [['MM','M','DD','D'], '月、日，大写双字母补零'],
   [['hour','HOUR','min','MIN','sec','SEC','msec','MSEC'], '时、分、秒、毫秒，小写命令补零'],
  ]],
  ['导出参数', [
   [['wp_w','wp_h'], '输出宽度、高度'],
   [['format'], '文件格式'],
   [['duration'], '视频时长（秒）'],
   [['codec','cq','crf','fps'], '视频编码、质量和帧率'],
  ]],
  ['其他命令', [
   [['random:6'], '随机字符，数量可设为 1–64'],
  ]],
 ];
 const tokens = commandGroups.flatMap(([, rows]) => rows.flatMap(([commands]) => commands));
 function commandList() {
  return `<div class="naming-token-list" role="region" aria-label="基础命令" tabindex="0">
   ${commandGroups.map(([title, rows]) => `<section class="naming-token-category">
    <h3>${title}</h3>
    <dl>${rows.map(([commands, label]) => `<div>
     <dt>${label}</dt><dd>${commands.map(token => `<code>/{${token}}</code>`).join('')}</dd>
    </div>`).join('')}</dl>
   </section>`).join('')}
  </div>
  <div class="naming-token-notes">
   <p>带语言后缀的命令默认跟随界面语言。加 _cn、_en 或 _jp 可固定为中文、英文或日文。</p>
   <p><span>文件夹示例</span> <code>/{folder:/{type_wallpaper_en}}/{name}_/{skin}</code></p>
   <p>普通字符串可用英文双引号包裹。文件名仍须符合 Windows 规则。</p>
  </div>`;
 }
 const initial=()=>({defaults:{live2d:'/{name}_/{skin}_/{online_time_all}_/{random:6}',spine:'/{name}_/{skin}_/{online_time_all}_/{random:6}',picture:'/{name}_/{skin}_/{online_time_all}_/{random:6}'},aliases:{},groups:{},commandColor:'#65d68d',literalColor:'#ffffff',errorColor:'#ff7373'}),read=()=>draft??=structuredClone(state.defaults?.naming||initial());
 function html(){const d=read();return pageHead('命名','名称模板在导出时解析。缺少的资源属性替换为NULL；重复文件自动编号。')+group('各类型默认名称',Object.entries(d.defaults).map(([k,v])=>row(({live2d:'Live2D',spine:'动态壁纸',picture:'图片集'})[k],'文件夹命令只能连续放在模板开头',`<input class="text-control naming-default" data-naming-type="${k}" value="${esc(v)}" maxlength="2000">`)))+group('基础命令',commandList())+group('命名别名',`<p>基础名称继续有效。输入目标命令与新别名，例如YY → year、MM → !^&M。别名不能与基础命令、复合命令或其他别名冲突。</p><div class="naming-rule-editor"><select id="namingAliasTarget" class="select-control">${tokens.map(t=>`<option>${t}</option>`).join('')}</select><input id="namingAliasName" class="text-control" placeholder="新别名，例如year"><button id="namingAddAlias" class="subtle-button">添加别名</button></div>${Object.entries(d.aliases).map(([a,t])=>`<div class="naming-rule"><code>/{${esc(t)}} → /{${esc(a)}}</code><button data-naming-remove-alias="${esc(a)}" class="subtle-button">移除</button></div>`).join('')}`)+group('复合命令',`<p>例如hms = /{hour}-/{min}-/{sec}。仅可引用基础命令；不允许别名、文件夹或其他复合命令嵌套。</p><div class="naming-rule-editor"><input id="namingGroupName" class="text-control" placeholder="命令名，例如hms"><input id="namingGroupValue" class="text-control" placeholder="/{hour}-/{min}-/{sec}"><button id="namingAddGroup" class="subtle-button">添加复合命令</button></div>${Object.entries(d.groups).map(([k,v])=>`<div class="naming-rule"><code>/{${esc(k)}} = ${esc(v)}</code><button data-naming-remove-group="${esc(k)}" class="subtle-button">移除</button></div>`).join('')}`)+group('名称预览颜色',['commandColor','literalColor','errorColor'].map((k,i)=>row(['命令','普通字符串','未知命令 / 非法字符'][i],'',`<input data-naming-color="${k}" type="color" value="${d[k]}">`)))+'<div class="defaults-save"><button id="namingSave" class="primary-button">保存命名设置</button><button id="namingReset" class="subtle-button">恢复默认</button><span id="namingSettingsError" role="alert"></span></div>';}
 function help(anchor){document.querySelector('.naming-help')?.remove();const d=document.createElement('div');d.className='naming-help resource-context-menu';d.innerHTML='<strong>输出命名</strong><p>/{name} 角色 · /{skin} 皮肤<br><code>/{type_wallpaper}</code> <span>壁纸类型</span><br>/{YY}-/{MM}-/{DD} 日期<br>/{random:6} 随机字符<br>/{folder:/{name}} 创建文件夹<br>缺失资料显示NULL，红色内容阻止导出。</p><button id="namingDetails">详情 / 设置命名</button><button id="namingHelpClose">关闭</button>';(anchor.closest('dialog')||document.body).append(d);const r=anchor.getBoundingClientRect();d.style.left=Math.max(8,Math.min(innerWidth-d.offsetWidth-8,r.left))+'px';d.style.top=Math.max(8,Math.min(innerHeight-d.offsetHeight-8,r.bottom+4))+'px';d.querySelector('#namingDetails').onclick=()=>{anchor.closest('dialog')?.close();d.remove();state.menuId='settings';state.tabId='naming';render(true);};d.querySelector('#namingHelpClose').onclick=()=>d.remove();}
 function attach(input,item,parameters,buttons){if(!input||input.dataset.namingBound)return;input.dataset.namingBound='1';input.maxLength=2000;const helpButton=document.createElement('button');helpButton.type='button';helpButton.className='resource-icon naming-help-button';helpButton.textContent='?';helpButton.title='输出命名说明';input.after(helpButton);helpButton.onclick=()=>help(helpButton);const box=document.createElement('div');box.className='naming-preview';input.parentElement.style.flexWrap='wrap';input.parentElement.append(box);let timer;const key=input.id+':'+item.id,record=inputState.get(key)||{created:new Date().toISOString(),seed:crypto.randomUUID()};inputState.set(key,record);
  const refresh=()=>{clearTimeout(timer);input.dataset.namingValid='pending';input.setCustomValidity('正在解析名称');for(const b of buttons())if(b)b.disabled=true;timer=setTimeout(()=>{const id='name-'+(++request);pending.set(id,{input,box,buttons});input.dataset.namingRequest=id;box.innerHTML='<p>正在解析名称和输出参数…</p>';const p={...parameters(),outputName:input.value,namingCreatedAt:record.created,namingSeed:record.seed,namingLanguage:AppI18n.language};input.namingContext=p;for(const b of buttons())if(b){b.dataset.namePending='1';b.disabled=true;}send('naming.preview',{request:id,itemId:item.id,parameters:p});},120);};const controller=new AbortController();bindings.add({input,controller});input.addEventListener('input',refresh,{signal:controller.signal});for(const type of ['input','change'])document.addEventListener(type,e=>{if(input.isConnected&&e.target!==input&&e.target.matches?.('input,select')&&e.target.closest('dialog')===input.closest('dialog'))refresh();},{signal:controller.signal});refresh();
 }
 function bindExports(){for(const b of bindings)if(!b.input.isConnected){b.controller.abort();bindings.delete(b);}const item=currentItem();if(!item)return;for(const prefix of['image','video']){const input=document.getElementById(prefix+'OutputName');attach(input,item,()=>{const m=state.runtime?.model||{},resolution=document.getElementById(prefix==='video'?'videoResolution':item.kind==='picture'?'pictureExportResolution':'exportResolution')?.value||'native',edge=resolution==='native'?Math.max(m.originalWidth||0,m.originalHeight||0):Number(resolution),scale=edge/Math.max(m.originalWidth||1,m.originalHeight||1);return {namingMode:prefix==='video'?'video':'image',resolution,sequence:(item.kind==='spine'?[state.spineVideoAnimation||state.runtime?.engine?.currentMotion||'normal']:(document.querySelector('#videoSequence')?.value||state.videoSequence||state.runtime?.engine?.currentMotion||'idle').split(',').map(v=>v.trim())).map(v=>/^#\d+$/.test(v)?Object.keys(item.animationIds||{}).find(k=>item.animationIds[k]===Number(v.slice(1)))||v:v),...(state.videoFrames?.[item.id]||{frameMode:'visible',frameLayer:''}),...(state.videoLoops?.[item.id]||{}),keepEntrance:document.querySelector('#videoKeepEntrance')?.checked??state.videoKeepEntrance!==false,applyLayerEffects:document.querySelector('#videoLayerEffects')?.checked??state.videoLayerEffects!==false,applyCurrentState:document.querySelector('#videoApplyCurrentState')?.checked??state.videoApplyCurrentState!==false,wp_w:(prefix==='video'?Math.ceil(Math.round((m.originalWidth||0)*scale)/2)*2:Math.round((m.originalWidth||0)*scale))||undefined,wp_h:(prefix==='video'?Math.ceil(Math.round((m.originalHeight||0)*scale)/2)*2:Math.round((m.originalHeight||0)*scale))||undefined,format:prefix==='image'?state.pictureExportFormat||'png':undefined,...(prefix==='video'?{fps:state.videoFps||30,codec:state.videoCodec||'hevc_nvenc',quality:state.videoQuality??20,duration:state.videoDuration>0?state.videoDuration:undefined}:{})};},()=>[...document.querySelectorAll(prefix==='video'?'#videoExport,#videoExportAll':'#capturePng,#pictureExportCurrent,#pictureExportFaces')]);}}
 function bind(){document.querySelectorAll('[data-naming-type]').forEach(e=>e.oninput=()=>read().defaults[e.dataset.namingType]=e.value);document.querySelectorAll('[data-naming-color]').forEach(e=>e.oninput=()=>read()[e.dataset.namingColor]=e.value);document.querySelector('#namingAddAlias')?.addEventListener('click',()=>{const name=document.querySelector('#namingAliasName').value.replace(/^\/\{|\}$/g,'');if(!name||read().aliases[name]||read().groups[name]||tokens.includes(name)){showToast('名称为空或与已有命令冲突');return;}read().aliases[name]=document.querySelector('#namingAliasTarget').value;render(true);});document.querySelector('#namingAddGroup')?.addEventListener('click',()=>{const name=document.querySelector('#namingGroupName').value;if(!name||read().groups[name]||read().aliases[name]||tokens.includes(name)){showToast('名称为空或与已有命令冲突');return;}read().groups[name]=document.querySelector('#namingGroupValue').value;render(true);});for(const[k,selector]of[['aliases','alias'],['groups','group']])document.querySelectorAll('[data-naming-remove-'+selector+']').forEach(e=>e.onclick=()=>{delete read()[k][e.getAttribute('data-naming-remove-'+selector)];render(true);});document.querySelector('#namingSave')?.addEventListener('click',()=>send('defaults.quick',{path:['naming'],value:read()}));document.querySelector('#namingReset')?.addEventListener('click',()=>{draft=initial();send('defaults.quick',{path:['naming'],value:draft});render(true);});bindExports();}
 function receive(m){if(m.type==='defaults.saved'){draft=null;bindExports();return false;}if(m.type==='defaults.error'){const box=document.querySelector('#namingSettingsError');if(box)box.textContent=m.error;return false;}if(m.type!=='naming.preview')return false;const p=pending.get(m.request);pending.delete(m.request);if(!p||!p.input.isConnected||p.input.dataset.namingRequest!==m.request)return true;const n=state.defaults?.naming||initial(),r=m.result,error=m.error||r?.errors?.join('；');p.box.innerHTML=(r?`<div class="naming-tokens">${r.spans.map(s=>`<span style="color:${s.kind==='command'?n.commandColor:s.kind==='error'?n.errorColor:n.literalColor}" ${s.kind==="error"?"":"data-i18n-ignore"}>${esc(s.text)}</span>`).join('')}</div>`:'')+`<p style="color:${error?n.errorColor:'inherit'}">${error?esc(error):'<span>将会被命名为：</span><span data-i18n-ignore>'+esc(r.relative)+'</span>'}</p>`;p.input.setCustomValidity(error||'');p.input.dataset.namingValid=error?'false':'true';for(const b of p.buttons())if(b){delete b.dataset.namePending;b.disabled=!!error||b.dataset.modelReady==='false';}return true;}
 return {html,bind,receive,attach};
};
