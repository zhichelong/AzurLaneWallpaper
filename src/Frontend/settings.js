(() => {
  "use strict";

  const host = window.__HOST__ || {
    mode: "standalone",
    wallpaperId: "default",
    version: "0.2.3"
  };
  const bridge = window.chrome?.webview || null;
  const $ = (selector) => document.querySelector(selector);
  let exportResolution = localStorage.getItem('alw.export.resolution') || 'native';
  if (!['native','canvas','4096','3840','3072','2560','2048','1920','1024','768','512'].includes(exportResolution)) exportResolution='native';
  let navCollapsed = localStorage.getItem('alw.settings.navCollapsed') === 'true';
  function applyNavState() {
    $('.app-shell').classList.toggle('nav-collapsed', navCollapsed);
    const label=navCollapsed ? '展开导航栏' : '收起导航栏';
    $('#navToggle').setAttribute('aria-expanded', String(!navCollapsed));
    $('#navToggle').setAttribute('aria-label',label);
    $('#navToggle').title=label;
  }

  const ICONS = {
    wallpaper: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke="currentColor" stroke-width="1.6"/><circle cx="8.5" cy="9.5" r="1.4" stroke="currentColor" stroke-width="1.4"/><path d="m5.5 17 4.2-4.2 3.1 3.1 2.2-2.2 3.5 3.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    animation: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="M10.2 8.6 15.6 12l-5.4 3.4V8.6Z" fill="currentColor"/></svg>`,
    screen: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="12" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M9 20h6M12 16.5V20" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    audio: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    texture: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3.5 8.5 4.8-8.5 4.8-8.5-4.8L12 3.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m3.5 12 8.5 4.8 8.5-4.8M3.5 15.8l8.5 4.8 8.5-4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    tools: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9" cy="7" r="1.8" fill="#242424" stroke="currentColor" stroke-width="1.5"/><circle cx="15" cy="12" r="1.8" fill="#242424" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="17" r="1.8" fill="#242424" stroke="currentColor" stroke-width="1.5"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.2 7.2 0 0 0-2-1.2L14.2 3h-4.4l-.4 2.7a7.2 7.2 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7.2 7.2 0 0 0 2 1.2l.4 2.7h4.4l.4-2.7a7.2 7.2 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
    info: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5"/><path d="M12 10.5V16M12 7.8h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    clock: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  };

  const MENUS = [
    {
      id: "wallpaper",
      label: { zh: "壁纸", en: "Wallpaper" },
      icon: "wallpaper",
      tabs: [
        { id:"current",label:{zh:"当前壁纸",en:"Current wallpaper"}},
        { id: "owned", label: { zh: "已拥有", en: "Owned" } },
        { id: "favorites", label: { zh: "收藏", en: "Favorites" } },
        { id: "add", label: { zh: "添加", en: "Add" } },
        { id: "all", label: { zh: "全部", en: "All" } }
        ,{ id: "downloads", label: { zh: "下载任务", en: "Downloads" } },{ id: "stats", label: { zh: "统计", en: "Statistics" } }
      ]
    },
    {
      id: "animation",
      label: { zh: "动画", en: "Animation" },
      icon: "animation",
      tabs: [
        { id: "nodes", label: { zh: "姿态", en: "Poses" } },
        { id: "single", label: { zh: "动作", en: "Actions" } },
        { id: "basic", label: { zh: "基本", en: "Basic" } },
        { id: "flow", label: "流程（实验性）" }
      ]
    },
    {
      id: "screen",
      label: { zh: "画面", en: "Screen" },
      icon: "screen",
      tabs: [
        { id: "screen", label: { zh: "屏幕", en: "Display" } },
        { id: "background", label: { zh: "背景", en: "Background" } }
      ]
    },
    {
      id: "audio",
      label: { zh: "音频", en: "Audio" },
      icon: "audio",
      tabs: [
        { id: "basic", label: { zh: "基本", en: "Basic" } },
        { id: "playback", label: { zh: "播放", en: "Playback" } },
        { id: "subtitle", label: { zh: "字幕", en: "Subtitles" } }
      ]
    },
    {
      id: "texture",
      label: { zh: "贴图", en: "Texture" },
      icon: "texture",
      tabs: [
        { id: "adjust", label: { zh: "调整", en: "Adjust" } },
        { id: "groups", label: { zh: "组", en: "Groups" } },{id:'background',label:{zh:'背景识别',en:'Background detection'}},{id:'blackMasks',label:{zh:'黑幕',en:'Black masks'}}
      ]
    },
    {
      id: "tools",
      label: { zh: "工具", en: "Tools" },
      icon: "tools",
      tabs: [
        { id: "export", label: { zh: "导出", en: "Export" } },{id:"superResolution",label:{zh:"超分",en:"Super resolution"}},{id:'audio',label:{zh:'音频',en:'Audio'}},
        { id: "special", label: { zh: "特殊", en: "Special" } },{ id: "variables", label: { zh: "变量", en: "Variables" } },{ id: "wallpaper", label: { zh: "壁纸", en: "Wallpaper" } },{ id:"tasks",label:{zh:"任务",en:"Tasks"}},{id:"terminal",label:{zh:"终端",en:"Terminal"}}
      ]
    },
    {
      id: "settings",
      label: { zh: "设置", en: "Settings" },
      icon: "settings",
      tabs: [
        { id: "defaults", label: { zh: "默认", en: "Defaults" } },
        { id: "resources", label: { zh: "资源", en: "Resources" } },
        { id:"performance",label:{zh:"性能",en:"Performance"}},{id:"assistance",label:{zh:"辅助",en:"Assistance"}},{id:"personalization",label:{zh:"个性化",en:"Personalization"}},{id:"naming",label:{zh:"命名",en:"Naming"}},
        { id: "external", label: { zh: "外部程序", en: "External programs" } },
        { id: "shortcuts", label: { zh: "快捷键", en: "Shortcuts" } },
        { id: "fonts", label: { zh: "字体", en: "Fonts" } },
        { id: "language", label: { zh: "语言", en: "Language" } },
        { id: "about", label: { zh: "关于", en: "About" } }
        ,{ id: "history", label: { zh: "更新日志", en: "Update history" } }
      ]
    }
  ];

  const DESCRIPTIONS = {
    "wallpaper/owned": "管理当前使用的本地 Live2D 模型。",
    "wallpaper/all": "浏览与筛选可用壁纸。资源服务接入后，这里会显示真实清单。",
    "animation/nodes": "查看当前 Runtime 的动画节点与有效交互集合。",
    "animation/single": "查看已本地验证的 Viewer 映射，并逐个进行调试播放。",
    "animation/basic": "控制角色交互、鼠标跟随与点击行为。",
    "screen/screen": "调整角色在窗口中的适配、缩放、位置与帧率。",
    "audio/basic": "背景音乐与角色语音。",
    "audio/subtitle": "字幕显示与样式。",
    "texture/adjust": "只读检查当前模型的 Part 与 Drawable 资源。",
    "tools/export": "将当前项目导出为图片或视频。",
    "tools/special": "暂停角色、重置视角，并查看 Runtime 调试信息与日志。",
    "settings/shortcuts": "查看当前可用的键盘快捷键。",
    "settings/fonts": "调整界面与字幕字体。",
    "settings/language": "切换设置窗口的显示语言。"
  };

  const state = {
    lang: window.AppI18n.language,
    menuId: "wallpaper",
    tabId: "owned",
    runtime: null,
    library: null,
    libraryQuery: '',
    libraryFilters:{kinds:['live2d','spine','picture'],identity:'all',availability:'all',preview:'all'},favoriteFolder:'default',favoriteScope:'wallpaper',favoriteSort:localStorage.getItem('alw.favorites.sort'),
    libraryType: 'all',librarySort:localStorage.getItem('alw.library.sort')||'name',randomRanks:null,sortDirection:localStorage.getItem('alw.library.sortDirection')||'asc',
    previewOverrides:{},previewMode:"network",networkPreviewStatus:null,
    libraryPage: 0,videoLayerEffects:localStorage.getItem('alw.video.applyLayerEffects')!=='false',
    inventory: null,
    logs: [],
    logFile: "",
    logFilter: "all",
    historyQuery: "",
    renderKey: "",
    statusKey: "",
    toastTimer: null
  };

  function L(value) {
    if (!value) return "";
    return window.AppI18n.translate(typeof value === "string"?value:value.zh||value.en||"");
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function postHost(message) {
    try { bridge?.postMessage(message); } catch (_) {}
  }

  function send(command, value) {
    const payload = { type: "settings.command", command };
    if (value !== undefined) payload.value = value;
    postHost(payload);
  }
  const wallpaperClear=window.createWallpaperClear({send,esc,showToast});
  const favoritesPanel=window.createFavoritesPanel({state,send,esc,render:renderAll});
  const analysisPanel=window.createLayerAnalysisPanel({state,send,currentItem,esc,render:renderAll,showToast,groupContext:(e,m)=>layerGroups.context(e,m)});
  const managedMerge=window.createManagedMerge({state,send,esc,render:renderAll});
  const audioToolsPanel=window.createAudioTools({state,send,esc,render:renderAll,showToast});
  const onlineLibrary=new window.OnlineLibrary({send,render:()=>renderAll(true),esc,getLibrary:()=>state.library,getDefaults:()=>state.defaults||{},getTools:()=>state.wallpaperTools||{},previewToolbar:()=>previewToolbar(),previewProgress:()=>networkPreviewProgress(),renderLocal:(item,options)=>renderResourceCard(item,state.library,options),setCharacterFavorite,useWallpaper});

  function menuById(id) { return MENUS.find((menu) => menu.id === id) || MENUS[0]; }
  function orderedTabs(menu){const order=state.defaults?.tabOrders?.[menu.id]||[];return [...menu.tabs].sort((a,b)=>(order.indexOf(a.id)<0?999:order.indexOf(a.id))-(order.indexOf(b.id)<0?999:order.indexOf(b.id)));}
  function availableTabs(menu){const tabs=orderedTabs(menu).filter(tab=>menu.id!=='animation'||tab.id!=='flow'||currentItem()?.kind==='live2d').filter(tab=>menu.id!=='texture'||tab.id!=='blackMasks'||['live2d','spine','picture'].includes(currentItem()?.kind));return currentItem()?.kind==='picture'?tabs.filter(tab=>menu.id!=='animation'||tab.id==='nodes').filter(tab=>menu.id!=='texture'||['adjust','blackMasks'].includes(tab.id)):tabs;}
  function tabById(menu, id) { const tabs=availableTabs(menu);return tabs.find((tab) => tab.id === id) || tabs[0]; }
  function currentMenu() { return menuById(state.menuId); }
  function currentTab() { return tabById(currentMenu(), state.tabId); }

  function saveTab(menuId, tabId) {
    localStorage.setItem(`alw.settings.tab.${menuId}`, tabId);
  }

  function restoreTab(menuId) {
    const saved = localStorage.getItem(`alw.settings.tab.${menuId}`);
    return tabById(menuById(menuId), saved || "").id;
  }

  function status() { return state.runtime?.engine || null; }
  function settings() { return state.runtime?.settings || {}; }
  function config() { return state.runtime?.config || {}; }
  function metrics() { return state.runtime?.model || null; }
  function isOnline() { return Boolean(state.runtime?.engine); }

  function shortVersion(value) {
    const match = String(value || "").match(/^(\d+\.\d+\.\d+)/);
    return match ? `V${match[1]}` : "V0.2.3";
  }

  function number(value, digits = 0) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return "—";
    if (digits <= 0) return String(Math.round(numeric));
    return numeric.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
  }

  function formatTime(value) {
    const date = new Date(value || Date.now());
    if (Number.isNaN(date.getTime())) return "--:--:--";
    return date.toLocaleTimeString("zh-CN", { hour12: false });
  }

  /* ------------------------------------------------------------------ */
  /* Shell rendering                                                     */
  /* ------------------------------------------------------------------ */

  function renderNav() {
    const nav = $("#mainNav");
    nav.innerHTML = "";
    nav.onwheel=e=>{const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(delta){e.preventDefault();nav.scrollLeft+=delta*(e.deltaMode===1?24:e.deltaMode===2?nav.clientWidth:1);}};
    for (const menu of MENUS) {
      const button = document.createElement("button");
      button.type = "button";
      button.title = L(menu.label);
      button.setAttribute('aria-label',L(menu.label));
      button.className = `nav-item${menu.id === state.menuId ? " active" : ""}`;
      button.setAttribute("aria-current", menu.id === state.menuId ? "page" : "false");
      button.innerHTML = `${ICONS[menu.icon]}<span class="nav-label">${esc(L(menu.label))}</span>`;
      button.addEventListener("click", () => {
        state.menuId = menu.id;
        state.tabId = restoreTab(menu.id);
        renderAll(true, { resetScroll: true });
      });
      nav.appendChild(button);
    }
  }

  function renderTabs() {
    const menu = currentMenu();
    const nav = $("#subNav");
    nav.innerHTML = "";
    nav.onwheel=e=>{const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(delta){e.preventDefault();nav.scrollLeft+=delta*(e.deltaMode===1?24:e.deltaMode===2?nav.clientWidth:1);}};
    const sort=document.createElement('button');sort.type='button';sort.id='sortSubTabs';sort.className='subtle-button sub-sort'+(state.sortTabs?' active':'');sort.textContent=state.sortTabs?'完成':'↔';sort.title='调整二级菜单顺序';sort.setAttribute('aria-label','调整二级菜单顺序');sort.setAttribute('aria-pressed',String(Boolean(state.sortTabs)));
    sort.onclick=()=>{state.sortTabs=!state.sortTabs;renderTabs();};nav.appendChild(sort);
    function saveOrder(ids){const visible=new Set(ids),full=orderedTabs(menu).map(t=>t.id);let n=0;state.defaults.tabOrders[menu.id]=full.map(id=>visible.has(id)?ids[n++]:id);send('defaults.save',state.defaults);}
    nav.onpointermove=e=>{const drag=state.tabDrag;if(!drag||drag.pointerId!==e.pointerId)return;const button=drag.button,buttons=[...nav.querySelectorAll('[data-tab-id]')],target=buttons.find(b=>{const r=b.getBoundingClientRect();return b!==button&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});if(target){const r=target.getBoundingClientRect();nav.insertBefore(button,e.clientX<r.left+r.width/2?target:target.nextSibling);}const r=nav.getBoundingClientRect();if(e.clientX>r.right-24)nav.scrollLeft+=16;else if(e.clientX<r.left+24)nav.scrollLeft-=16;};
    nav.onpointerup=e=>{const drag=state.tabDrag;if(!drag||drag.pointerId!==e.pointerId)return;drag.button.classList.remove('sort-dragging');state.tabDrag=null;if(nav.hasPointerCapture(e.pointerId))nav.releasePointerCapture(e.pointerId);saveOrder([...nav.querySelectorAll('[data-tab-id]')].map(b=>b.dataset.tabId));};
    nav.onpointercancel=e=>{state.tabDrag=null;renderTabs();};
    for (const tab of availableTabs(menu)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `sub-tab${tab.id === state.tabId ? " active" : ""}`;
      button.dataset.tabId=tab.id;
      if(state.sortTabs){button.classList.add('sorting');
        button.onpointerdown=e=>{if(e.button!==0||!state.defaults)return;e.preventDefault();state.tabDrag={button,pointerId:e.pointerId};nav.setPointerCapture(e.pointerId);button.classList.add('sort-dragging');};
        button.onkeydown=e=>{if(e.key==='Escape'){state.sortTabs=false;renderTabs();return;}if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const ids=availableTabs(menu).map(t=>t.id),i=ids.indexOf(tab.id),j=i+(e.key==='ArrowRight'?1:-1);if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];saveOrder(ids);renderTabs();nav.querySelector(`[data-tab-id="${tab.id}"]`)?.focus();};
      }
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", tab.id === state.tabId ? "true" : "false");
      button.textContent = L(tab.label);
      button.addEventListener("click", () => {
        if(state.sortTabs)return;
        state.tabId = tab.id;
        saveTab(menu.id, tab.id);
        renderAll(true, { resetScroll: true });
      });
      nav.appendChild(button);
    }
  }

  function updateChrome() {
    const menu = currentMenu();
    const tab = currentTab();
    $("#crumb").textContent = `${L(menu.label)} / ${L(tab.label)}`;
    const kindLabel=currentItem()?.kind==='picture'?'图片':currentItem()?.kind==='spine'?'动态':'Live2D';
    $("#resourceKindLabel").textContent=kindLabel+" 壁纸";
    $("#runtimeBadge").textContent = kindLabel+(isOnline() ? " 已连接" : " 未连接");
    $("#runtimeDot").className = `status-dot ${isOnline() ? "online" : "offline"}`;
    $("#versionText").textContent = shortVersion(host.version);
  }

  let pageScrolls={},libraryPages={};try{pageScrolls=JSON.parse(sessionStorage.getItem('alw.pageScrolls')||'{}');libraryPages=JSON.parse(sessionStorage.getItem('alw.libraryPages')||'{}');}catch{}
  document.querySelector('#scrollArea').addEventListener('scroll',()=>{if(rendering||!state.renderKey)return;const scroll=document.querySelector('#scrollArea');onlineLibrary.syncGroupNavigation(scroll);pageScrolls[state.renderKey]=scroll.scrollTop;sessionStorage.setItem('alw.pageScrolls',JSON.stringify(pageScrolls));},{passive:true});
  let rendering=false,renderAgain=false;
  function renderAll(force = false, options = {}) {
    if(state.tabDrag)return;
    // Removing a focused field can synchronously commit its change event.
    // Defer that second render until the current DOM replacement has finished.
    if(rendering){renderAgain=true;return;}
    rendering=true;
    try{
    state.tabId=currentTab().id;
    const key = `${state.menuId}/${state.tabId}`;
    if (!force && state.renderKey === key) {
      updateChrome();
      return;
    }
    const scroll = $("#scrollArea");
    const oldKey=state.renderKey;if(oldKey)pageScrolls[oldKey]=scroll.scrollTop;
    if(oldKey!==key&&(oldKey==='settings/personalization'||key==='settings/personalization')){
      send('cursor.route',key==='settings/personalization');
      if(key==='settings/personalization')send('cursor.state');
    }
    if(oldKey!==key){if(['wallpaper/owned','wallpaper/favorites'].includes(oldKey))libraryPages[oldKey]=state.libraryPage;if(['wallpaper/owned','wallpaper/favorites'].includes(key))state.libraryPage=libraryPages[key]||0;sessionStorage.setItem('alw.libraryPages',JSON.stringify(libraryPages));}
    const scrollTop = oldKey!==key?(pageScrolls[key]||0):options.resetScroll?0:scroll.scrollTop;
    const currentInfo=oldKey===key&&key==='wallpaper/current'?$('.current-wallpaper-details'):null;
    const detailsState=currentInfo&&{id:currentInfo.dataset.wallpaperId, top:currentInfo.scrollTop, expanded:currentInfo.querySelector('details').open};
    const openMenus=oldKey===key?[...document.querySelectorAll('.resource-toolbar>details')].map(e=>e.open):[];
    if(oldKey==='animation/flow'&&key!==oldKey)flowPanel.leave();
    if(oldKey!==key&&(oldKey==='animation/nodes'||key==='animation/nodes')){
      motionTimeline=null;motionSeekTarget=null;pendingMotionSeek=null;
      cancelAnimationFrame(motionSeekFrame);motionSeekFrame=0;
      send('motion.progress.observe',key==='animation/nodes');
    }
    if(key==='tools/audio'&&key!==oldKey)send('audio.music.options');
    if(key.startsWith('texture/')&&!oldKey?.startsWith('texture/'))send('request.inventory');
    if(state.renderKey==='texture/adjust'&&key!==state.renderKey){pickingPanel.cancel();if(currentItem()?.kind==='picture')send('picture.inspect',{});if(currentItem()?.kind==='spine')spinePanel.leave();}
    if(oldKey==='tools/terminal'&&key!==oldKey)clearInterval(terminalTimer);
    state.renderKey = key;
    renderNav();
    renderTabs();
    renderContent();
    if(detailsState){
      const details=$('.current-wallpaper-details');
      if(details?.dataset.wallpaperId===detailsState.id){
        details.querySelector('details').open=detailsState.expanded;
        details.scrollTop=detailsState.top;
      }
    }
    document.querySelectorAll('.resource-toolbar>details').forEach((e,i)=>{if(openMenus[i]!==undefined)e.open=openMenus[i];});
    LibraryUi.bindChoices();LibraryUi.positionPopovers();personalization.apply();paintWallpaperUse();updateChrome();updateDownloadCards();taskNotifications.decorate();window.AppI18n.apply();
    scroll.scrollTop = scrollTop;
    }finally{rendering=false;if(renderAgain){renderAgain=false;queueMicrotask(()=>renderAll(true));}}
  }

  /* ------------------------------------------------------------------ */
  /* Content helpers                                                     */
  /* ------------------------------------------------------------------ */

  function pageHead(title, description) {
    return `<header class="page-head">
      <h1 id="pageTitle">${esc(title)}</h1>
      <p>${esc(description)}</p>
    </header>`;
  }

  function group(title, body, description = "") {
    const head = title
      ? `<div class="group-head"><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ""}</div>`
      : "";
    const content = Array.isArray(body) ? body.join("") : body;
    return `<section class="settings-group">${head}${content}</section>`;
  }

  function row(label, description, control, options = {}) {
    const disabled = options.disabled ? " is-disabled" : "";
    return `<div class="setting-row${disabled}">
      <div class="setting-copy">
        <div class="setting-label">${esc(label)}</div>
        ${description ? `<div class="setting-desc">${esc(description)}</div>` : ""}
      </div>
      <div class="setting-control">${control}</div>
    </div>`;
  }

  function toggle(id, checked, disabled = false) {
    return `<label class="toggle">
      <input id="${id}" type="checkbox"${checked ? " checked" : ""}${disabled ? " disabled" : ""}>
      <span class="toggle-track" aria-hidden="true"></span>
    </label>`;
  }

  function range(id, min, max, step, value, unit = "", disabled = false) {
    const numeric = Number(value);
    const bounded = Math.max(min, Math.min(max, Number.isFinite(numeric) ? numeric : min));
    const percent = ((bounded - min) / (max - min)) * 100;
    const decimals = String(step).includes(".") ? String(step).split(".")[1].length : 0;
    return `<div class="range-control">
      <input id="${id}" data-range-unit="${esc(unit)}" data-range-decimals="${decimals}" type="range" min="${min}" max="${max}" step="${step}" value="${bounded}" style="--p:${percent}%"${disabled ? " disabled" : ""}>
      <output class="range-value" for="${id}" id="${id}Value">${number(bounded, decimals)}${unit}</output>
    </div>`;
  }

  function offsetRangeLimit(value) {
    return Math.max(1000, Math.ceil(Math.abs(value) / 1000) * 1000);
  }

  function offsetRange(id, value = 0) {
    value = Number.isFinite(value) ? value : 0;
    const limit = offsetRangeLimit(value);
    return range(id, -limit, limit, 1, value, '%');
  }

  function select(id, options, value, disabled = false) {
    const html = options.map(([optionValue, optionLabel]) =>
      `<option value="${esc(optionValue)}"${String(optionValue) === String(value) ? " selected" : ""}>${esc(optionLabel)}</option>`
    ).join("");
    return `<select id="${id}" class="select-control"${disabled ? " disabled" : ""}>${html}</select>`;
  }

  function textField(id, value, disabled = true) {
    return `<input id="${id}" class="text-control" type="text" value="${esc(value)}"${disabled ? " disabled" : ""}>`;
  }

  function chip(label, kind = "") {
    return `<span class="chip${kind ? ` ${kind}` : ""}">${esc(label)}</span>`;
  }

  function chips(labels, kind = "") {
    if (!labels.length) return `<span class="chip">—</span>`;
    return `<div class="chip-row">${labels.map((label) => chip(label, kind)).join("")}</div>`;
  }

  function notice(text, title = "尚未接入", kind = "pending") {
    return `<div class="info-banner ${kind}">
      ${kind === "pending" ? ICONS.clock : ICONS.info}
      <div><strong>${esc(title)}</strong><p>${esc(text)}</p></div>
    </div>`;
  }

  function statStrip(items) {
    return `<div class="stat-strip">${items.map((item) =>
      `<div class="stat"><div class="stat-value">${esc(item.value)}</div><div class="stat-label">${esc(item.label)}</div></div>`
    ).join("")}</div>`;
  }

  function listRows(items) {
    return items.map((item) =>
      `<div class="list-row"><span class="list-key">${esc(item.key)}</span><span class="list-value">${esc(item.value)}</span></div>`
    ).join("");
  }

  function noticeNoWallpaperLibrary() {
    return notice(
      "壁纸库、下载、预览图与模型切换仍需要资源服务和 Runtime 切换接口；本页不会显示虚构的壁纸条目。",
      "资源服务未接入"
    );
  }

  /* ------------------------------------------------------------------ */
  /* Pages                                                               */
  /* ------------------------------------------------------------------ */

  function voiceLocation(item) {
    const folder = item.voiceDirectory || item.cvDirectory;
    return folder ? `<span class="library-path">${esc(folder)}</span>${item.sharedVoiceDirectoryOnly
      ? '<small class="library-source-status">角色已有共享语音，当前壁纸尚未关联。</small>' : ''}` : '未发现';
  }
  function resourceTitle(item) {
    return WallpaperPolicy.title(item);
  }
  function resourceSearchText(item) {
    const m=item.metadata||{};
    return [item.name,item.notes?.title,m.skinId,m.groupId,m.wikiCharacter?.number,...Object.values(m.shipNames||{}),...Object.values(m.skinNames||{})].filter(Boolean).join(' ').toLowerCase();
  }
  function resourceMetadataInfo(item) {
    const m=item.metadata;
    if(m?.identityStatus!=='confirmed')return `<p>资料匹配：${m?.identityStatus==='ambiguous'?'存在多个候选，尚未关联':'尚未确认'}</p>`+LibraryUi.characterInfoHtml(null,esc);
    const names=values=>Object.entries(values||{}).map(([lang,text])=>`${lang}：${text}`).join(' / ');
    const client=m.sourceClient?.client;
    const origin=client?`${client}（${m.sourceClient.status==='declared_by_export_manifest'?'现有导出记录':'根据旧提取流程推断'}）`:'未确认';
    const conflicts=(m.issues||[]).filter(issue=>['LEGACY_SKIN_CONFLICT','VOICE_SKIN_CONFLICT'].includes(issue.code));
    const release=Object.entries(m.releaseDates||{}).filter(([,value])=>value.status==='confirmed'&&value.date).map(([server,value])=>`${server} ${value.date}`).join(' / ');
    return `<div class="resource-metadata"><p>角色：<span data-i18n-ignore>${esc(names(m.shipNames))}</span></p><p>皮肤：<span data-i18n-ignore>${esc(names(m.skinNames))}</span></p>`+
      `<p>角色 ID：${esc(m.groupId||'未确认')} · 皮肤 ID：${esc(m.skinId)}${m.variant==='hx'?' · HX 变体':''}</p>`+
      `<p>目录可用服务器：${esc((m.availableServers||[]).join(' / '))}（不代表本地文件来源）</p>`+
      `<p>本地来源：${esc(origin)}</p><p>首次上线：${esc(release||'暂无可靠日期，未补填')}</p>`+
      (m.wikiInfo?.status==='reported_by_wiki'?`<p>Wiki 收录实装时间：${esc(m.wikiInfo.date)}（未区分服务器） · <a href="${esc(m.wikiInfo.sourceUrl)}" target="_blank" rel="noopener">查看原始记录</a></p>`:'')+
      LibraryUi.characterInfoHtml(m.wikiCharacter||onlineLibrary.data.items.find(remote=>remote.groupId===String(m.groupId)&&remote.wikiCharacter)?.wikiCharacter,esc)+
      `<p>换装日期：${esc(m.wikiInfo?.date||'待确认')}</p><p>资源刷新获取时间：${item.catalogFirstSeenAt?esc(new Date(item.catalogFirstSeenAt).toLocaleString()):'未确认'}</p>`+
      `<p>资料来源：Nagami 结构化目录与本地配置核对</p>`+
      (conflicts.length?`<p>旧资料冲突已记录；原文件保留，当前显示使用核对结果。</p>`:'')+'</div>';
  }

  let interactionSortLibrary;
  function scanForInteractionSort() {
    const onlineSort=document.querySelector('#onlineSort');
    const selected=onlineSort?.value ?? document.querySelector('#librarySort')?.value;
    const items=state.library?.catalog?.items;
    if(selected!=='booleanInteractions'||!items){interactionSortLibrary=null;return;}
    const key=items.filter(item=>item.kind==='live2d'&&item.valid).map(item=>item.id+':'+item.resourceRevision).sort().join(',');
    if(interactionSortLibrary===key)return;
    interactionSortLibrary=key;
    send('variable.index.scan',{skipCompleted:true});
  }

  function renderLibrary() {
    if(state.tabId==='favorites'&&state.favoriteScope==='characters'){
      onlineLibrary.characterFavoritesView=true;
      return favoritesPanel.scope()+onlineLibrary.html();
    }
    onlineLibrary.characterFavoritesView=false;
    const lib=state.library||{}, catalog=lib.catalog||{}, busy=lib.busy;
    const filtered=(catalog.items||[]).filter(i=>i.kind!=='video'&&(state.tabId!=='favorites'||(i.notes?.favorite==='true'&&(state.favoriteFolder==='all'||favoritesPanel.ids(i).includes(state.favoriteFolder))))&&state.libraryFilters.kinds.includes(i.kind)&&window.LibraryUi.matches(i,state.libraryFilters)&&resourceSearchText(i).includes(state.libraryQuery.toLowerCase())&&WallpaperPolicy.visible(i,state.libraryFilters,state.wallpaperTools)&&(!state.libraryFilters.favoriteCharacters||state.library.characterFavorites?.some(c=>String(c.groupId)===String(i.metadata?.groupId))));
    if(!state.randomRanks){
      const ids=(catalog.items||[]).map(item=>item.id);
      for(let n=ids.length-1;n>0;n--){const other=Math.floor(Math.random()*(n+1));[ids[n],ids[other]]=[ids[other],ids[n]];}
      state.randomRanks=Object.fromEntries(ids.map((id,index)=>[id,index]));
    }
    if(state.librarySort==='palette'&&!state.libraryFilters.palette?.enabled)state.librarySort='name';
    const favorites=state.tabId==='favorites';
    const selectedSort=favorites&&state.favoriteSort&&(state.favoriteSort!=='palette'||state.libraryFilters.palette?.enabled)?state.favoriteSort:state.librarySort;
    const sort=selectedSort==='favorite'?'favorite':state.randomScope?.items===false?'name':selectedSort;
    const ranks=new Map(Object.entries(state.randomRanks));
    const indexed=filtered.map(local=>({local,locals:[local],key:local.id,title:resourceTitle(local),groupId:local.metadata?.groupId,catalogFirstSeenAt:local.catalogFirstSeenAt}));
    const metrics=new Map(indexed.map(row=>[row.key,ResourceCatalogIndex.metric(row,sort,'all',ranks,state.libraryFilters.palette)]));
    filtered.sort((a,b)=>ResourceCatalogIndex.compareMetric(metrics.get(a.id),metrics.get(b.id),state.sortDirection)||
      resourceTitle(a).localeCompare(resourceTitle(b),'zh',{numeric:true}));
    const pages=Math.max(1,Math.ceil(filtered.length/(state.defaults?.pageSize||24)));state.libraryPage=Math.min(state.libraryPage,pages-1);
    const visible=filtered.slice(state.libraryPage*(state.defaults?.pageSize||24),(state.libraryPage+1)*(state.defaults?.pageSize||24));
    const heading=state.tabId==='favorites'?'收藏':'已拥有';
    return `<section class="resource-library">
      <header class="resource-heading"><div><h1 id="pageTitle">${heading}</h1><p>${filtered.length} 个资源 · 右键查看更多操作</p></div>
      ${previewToolbar()}</header>
      ${state.tabId==='favorites'?favoritesPanel.scope()+favoritesPanel.toolbar():''}
      ${lib.error?notice(lib.error,'操作失败','warn'):''}
      <div class="resource-toolbar" role="search" aria-label="壁纸搜索与筛选">
        <label class="resource-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>${textField('librarySearch',state.libraryQuery,false)}</label>
        ${window.LibraryUi.filterHtml('local',state.libraryFilters,esc,catalog.items||[])}
        ${WallpaperPolicy.sortHtml('library',selectedSort,esc,state.randomScope||{groups:true,items:true},false,state.libraryFilters.palette,favorites)}${WallpaperPolicy.displayHtml('local',state.libraryFilters)}
        <button id="librarySortDirection" class="resource-icon" title="${state.sortDirection==='desc'?'倒序，点击切换':'正序，点击切换'}" aria-label="切换排序方向">${state.sortDirection==='desc'?'↓':'↑'}</button>
        <button id="libraryShuffle" class="resource-icon" title="重新随机" aria-label="重新随机" ${selectedSort==='random'?'':'disabled'}>⟳</button>
      </div>
      ${networkPreviewProgress()}
      ${lib.thumbnailProgress?`<div class="resource-progress"><span>${esc(lib.thumbnailProgress)}</span><button id="cancelThumbnails" class="subtle-button" ${lib.thumbnailBusy?'':'hidden'}>停止生成</button></div>`:''}
      ${window.LibraryUi.pager('libraryTop',state.libraryPage,pages,filtered.length)}
      ${visible.length?`<div class="resource-grid">${visible.map(item=>renderResourceCard(item,lib)).join('')}</div>`:`<div class="resource-empty"><strong>没有找到资源</strong><p>试试角色名、皮肤名、原始资源名或 ID。</p></div>`}
      ${window.LibraryUi.pager('library',state.libraryPage,pages,filtered.length)}
    </section>`;
  }

  let relatedPage=0,relatedFor=null;
  function renderCurrentWallpaper(){
    const item=currentItem();if(!item)return pageHead('当前壁纸','尚未使用壁纸，可在列表中选择一个对象。');
    if(relatedFor!==item.id){relatedFor=item.id;relatedPage=0;}const m=item.metadata||{},identity=m.identityStatus==='confirmed';
    const related=identity?onlineLibrary.rows().filter(row=>!WallpaperPolicy.hidden(row.remote||row.local,state.wallpaperTools)).filter(row=>(m.groupId!=null&&String(row.groupId)===String(m.groupId))||(m.skinId!=null&&String(row.remote?.skinId||row.local?.metadata?.skinId)===String(m.skinId))).flatMap(row=>row.locals.length?row.locals.filter(local=>local.id!==item.id&&!WallpaperPolicy.hidden(local,state.wallpaperTools)).map(local=>({...row,local,locals:[local],owned:true,key:'related:'+local.id})):row.remote?[row]:[]):[];
    const pages=Math.max(1,Math.ceil(related.length/(state.defaults?.pageSize||24)));relatedPage=Math.min(relatedPage,pages-1);const visible=related.slice(relatedPage*(state.defaults?.pageSize||24),(relatedPage+1)*(state.defaults?.pageSize||24));
    return pageHead('当前壁纸','查看当前对象资料、管理资源及寻找相关壁纸。')+`<div class="current-wallpaper-layout"><div>${renderResourceCard(item,state.library)}</div><section class="current-wallpaper-info"><h2 id="currentWallpaperTitle" data-i18n-ignore>${esc(resourceTitle(item))}</h2><p data-i18n-ignore>${esc(item.name)}</p><div class="current-actions"><button class="subtle-button" data-library-info="${esc(item.id)}">完整详情 / 编辑备注</button><button class="subtle-button" data-library-menu="${esc(item.id)}">更多操作</button></div><div class="current-wallpaper-details" role="region" aria-labelledby="currentWallpaperTitle" tabindex="0" data-wallpaper-id="${esc(item.id)}"><div>${resourceMetadataInfo(item)||'尚未匹配角色资料'}</div><dl><dt>对象类型</dt><dd>${LibraryUi.labels[item.kind]}</dd><dt>资源目录</dt><dd class="library-path">${esc(item.resourceDirectory)}</dd><dt>入口文件</dt><dd class="library-path">${esc(item.entryFile)}</dd><dt>语音目录</dt><dd>${voiceLocation(item)}</dd><dt>补充资源目录</dt><dd class="library-path">${esc(item.supplementDirectory||'—')}</dd>${booleanInteractionDetails(item)}<dt>姿态 / 拖动 / 图片变体</dt><dd>${item.poseCount||0} / ${item.dragActionCount||0} / ${item.pictureVariantCount||0}</dd><dt>时长 / 文件大小</dt><dd>${Number(item.durationSeconds||0).toFixed(1)} 秒 / ${((item.resourceBytes||0)/1048576).toFixed(1)} MiB</dd><dt>上次查看 / 使用时长</dt><dd>${item.lastViewedAt||item.lastAccess?esc(new Date(item.lastViewedAt||item.lastAccess).toLocaleString()):'尚未查看'} / ${Math.round((item.usageSeconds||0)/60)} 分钟</dd></dl><details><summary>完整对象信息</summary><pre data-i18n-ignore>${esc(JSON.stringify(item,null,2))}</pre></details></div></section></div><section class="related-wallpapers"><h2>相关壁纸</h2><p>相同角色ID或皮肤ID · ${related.length} 项</p>${!identity?'<p>尚未确认对象身份，补充资料后可查找相关壁纸。</p>':''}${LibraryUi.pager('related',relatedPage,pages,related.length)}<div class="resource-grid">${visible.map(row=>onlineLibrary.card(row)).join('')}</div>${related.length?'':'<p>暂无相关壁纸，可刷新在线目录或补充本地资料。</p>'}</section>`;
  }

  const moreIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
  function wallpaperUseButton(item,lib){
    if(item.clearedDownloadKey)return `<button class="primary-button" data-library-redownload="${esc(item.id)}" ${lib.busy?'disabled':''}>下载</button>`;
    const current=lib.currentId===item.id;
    return `<button class="${current?'subtle-button':'primary-button'}" data-library-use="${esc(item.id)}" ${!item.valid||lib.busy?'disabled':''}>${current?'重新加载':'使用'}</button>`;
  }
  function renderResourceCard(item,lib,options={}) {
    const fields=state.wallpaperTools?.cardFields||[],detailCount=Math.max(...['picture','spine','live2d'].map(kind=>fields.filter(f=>!['name','type'].includes(f.key)&&(f.key!=='variants'||kind==='picture')&&(!['poses','booleanInteractions'].includes(f.key)||kind==='live2d')&&(f.key!=='duration'||kind==='spine')).length));document.documentElement.style.setProperty('--resource-info-height',(104+Math.max(0,Math.ceil(detailCount/2)-1)*16)+'px');
    const title=resourceTitle(item),selected=lib.currentId===item.id,favorite=item.notes?.favorite==='true',mode=previewMode(item),networkUrl=item.hasNetworkThumbnail?item.networkThumbnailUrl:options.coverUrl||networkCover(item),preview=mode==='network'?networkUrl:item.hasThumbnail?item.thumbnailUrl:null;
    return `<article class="resource-card${selected?' is-current':''}" data-library-id="${esc(item.id)}" data-card-rarity="${esc(WallpaperPolicy.cardRarity(item,options.catalogRow))}" ${options.onlineKey?`data-online-key="${esc(options.onlineKey)}"`:''} ${options.coverUrl?`data-remote-cover="${esc(options.coverUrl)}"`:""} ${options.catalogKey?`data-catalog-key="${esc(options.catalogKey)}"`:''} tabindex="0" aria-label="${esc(title)}">
      <div class="resource-preview">
      <button class="resource-cover" data-library-info="${esc(item.id)}" aria-label="查看 ${esc(title)} 详情">
        ${preview?`<img src="${esc(preview)}" alt="${mode==='network'?'网络缩略图':'实际画面'}" loading="lazy">`:`<span class="resource-cover-empty">${ICONS.wallpaper}<span>${mode==='network'?'等待网络缩略图':'尚无实际画面'}</span></span>`}
        <span class="resource-avatar-label">${mode==='network'?'网络缩略图':'实际画面'}</span>
        ${state.wallpaperTools?.cardFields?.some(f=>f.key==='type')?`<span class="resource-kind" style="color:${esc(state.wallpaperTools.cardFields.find(f=>f.key==='type').color)}">${item.kind==='live2d'?'Live2D':item.kind==='picture'?'图片集':'动态壁纸'}${item.srScales?.length?' · '+'超分':''}</span>`:''}${selected?'<span class="resource-current">正在使用</span>':''}
      </button>
      <div class="preview-card-tools"><button class="preview-icon" data-preview-toggle="${esc(item.id)}" aria-label="切换 ${esc(title)} 的预览来源" title="${mode==='network'?'切换到实际画面':'切换到网络缩略图'}">⇄</button><button class="preview-icon" data-preview-refresh="${esc(item.id)}" aria-label="重新获取 ${esc(title)} 的${mode==='network'?'网络缩略图':'实际画面'}" title="${mode==='network'?'从网络重新获取':'重新生成实际画面'}">⟳</button></div>
      </div>
      <div class="resource-card-body"><button class="resource-name" data-library-info="${esc(item.id)}" title="${esc(title)}">${state.wallpaperTools?.cardFields?.some(f=>f.key==='name')?`<h3 style="color:${esc(state.wallpaperTools.cardFields.find(f=>f.key==='name').color)}">${esc(title)}</h3>`:''}</button>
        ${state.wallpaperTools?.cardFields?.some(f=>f.key==='name')?`<p class="resource-original" title="${esc(item.name)}">${esc(item.name)}</p>`:''}
        <p class="resource-card-meta">${WallpaperPolicy.cardMeta(item,state.wallpaperTools,esc,options.catalogRow)}${!item.valid?`<span class="resource-unavailable">${item.clearedDownloadKey?'文件缺失':'资源失效'}</span>`:''}</p>
        ${favorite&&state.tabId==='favorites'?`<p class="resource-original" data-i18n-ignore>${esc(item.favoriteAt?AppI18n.format('收藏时间 · {date}',{date:new Date(item.favoriteAt).toLocaleString(AppI18n.language)}):AppI18n.translate('收藏时间未知'))}</p>`:''}
      </div>
      ${state.wallpaperTools?.showPalette!==false&&item.palette?.colors?`<div class="wallpaper-palette" data-palette-id="${esc(item.id)}">${item.palette.colors.map(c=>`<span style="background:${esc(c)}" title="${esc(c)}"></span>`).join('')}</div>`:''}
      <div class="resource-card-actions">${wallpaperUseButton(item,lib)}
        ${options.onlineKey&&!item.clearedDownloadKey?`<button class="resource-icon" data-online-plan="${esc(options.onlineKey)}" title="查看下载与补充选项${options.versionCount>1?' · '+options.versionCount+' 个本地副本':''}" aria-label="查看下载与补充选项">↓</button>`:''}<button class="resource-icon resource-favorite${favorite?' is-favorite':''}" data-library-favorite="${esc(item.id)}" aria-label="${favorite?'取消收藏':'收藏'} ${esc(title)}" aria-pressed="${favorite}">${favorite?'★':'☆'}</button>
        <button class="resource-icon" data-library-menu="${esc(item.id)}" aria-label="${esc(title)} 更多操作" title="更多操作">${moreIcon}</button>
      </div>
    </article>`;
  }

  function findResource(id) { return state.library?.catalog?.items?.find(item=>item.id===id); }

  let favoriteSequence=0;
  const wallpaperFavorites=new Map(),characterChanges=new Map();
  function paintFavorite(id,enabled,folders){
    const item=findResource(id);
    if(item){item.notes??={};item.notes.favorite=String(enabled);item.favoriteFolderIds=folders;}
    for(const button of document.querySelectorAll('[data-library-favorite]')){
      if(button.dataset.libraryFavorite!==id)continue;
      button.textContent=enabled?'★':'☆';
      button.classList.toggle('is-favorite',enabled);
      button.setAttribute('aria-pressed',String(enabled));
      button.setAttribute('aria-label',(enabled?'取消收藏':'收藏')+(item?' '+resourceTitle(item):''));
    }
  }
  function setWallpaperFavorite(id,enabled){
    const item=findResource(id);
    if(!item)return;
    const previous=wallpaperFavorites.get(id);
    const before=previous?.authoritative??{enabled:item.notes?.favorite==='true',folders:[...(item.favoriteFolderIds||[])]};
    const folders=enabled?(item.favoriteFolderIds?.length?[...item.favoriteFolderIds]:['default']):[];
    const request=++favoriteSequence;
    wallpaperFavorites.set(id,{request,enabled,folders,authoritative:before});
    paintFavorite(id,enabled,folders);
    send('library.note',{id,key:'favorite',text:String(enabled),request});
    if(state.menuId==='wallpaper'&&state.tabId==='favorites')requestStructuralRender();
  }
  function paintCharacterFavorite(id,enabled){
    if(state.library){
      const items=state.library.characterFavorites??=[];
      const index=items.findIndex(item=>String(item.groupId)===id);
      if(enabled&&index<0)items.push({groupId:id});
      if(!enabled&&index>=0)items.splice(index,1);
    }
    for(const button of document.querySelectorAll('[data-character-favorite]')){
      if(button.dataset.characterFavorite!==id)continue;
      button.dataset.characterEnabled=String(!enabled);
      const label=enabled?'取消收藏角色':'收藏角色';
      button.title=label;
      button.setAttribute('aria-label',label);
      button.textContent=button.classList.contains('resource-icon')?(enabled?'♥':'♡'):(enabled?'♥ 已收藏角色':'收藏角色');
    }
  }
  function setCharacterFavorite(groupId,enabled){
    const id=String(groupId);
    const previous=characterChanges.get(id);
    const authoritative=previous?.authoritative??Boolean(state.library?.characterFavorites?.some(item=>String(item.groupId)===id));
    const request=++favoriteSequence;
    characterChanges.set(id,{request,enabled,authoritative});
    paintCharacterFavorite(id,enabled);
    send('character.favorite',{groupId:id,enabled,request});
    if(onlineLibrary.characterFavoritesView||onlineLibrary.filters.favoriteCharacters||state.libraryFilters.favoriteCharacters)requestStructuralRender();
  }
  function applyFavoriteOverlays(revision){
    for(const [id,change] of wallpaperFavorites){
      if(change.revision!=null&&change.revision<=revision)wallpaperFavorites.delete(id);
      else paintFavorite(id,change.enabled,change.folders);
    }
    for(const [id,change] of characterChanges){
      if(change.revision!=null&&change.revision<=revision)characterChanges.delete(id);
      else paintCharacterFavorite(id,change.enabled);
    }
  }
  function receiveFavorite(message){
    if(message.type==='library.favorite'){
      const {id,enabled,folders,request,revision}=message,change=wallpaperFavorites.get(id);
      if(change&&change.request!==request){change.authoritative={enabled,folders};return;}
      wallpaperFavorites.set(id,{request,enabled,folders,revision,authoritative:{enabled,folders}});
      paintFavorite(id,enabled,folders);
      const item=findResource(id);if(item)item.favoriteAt=message.favoriteAt||null;
    }else if(message.type==='character.favorites'){
      if(state.library)state.library.characterFavorites=message.items;
      const change=characterChanges.get(message.id);
      if(change){
        change.authoritative=message.items.some(item=>String(item.groupId)===message.id);
        if(change.request===message.request){change.revision=message.revision;change.enabled=change.authoritative;}
      }
      for(const [id,pending] of characterChanges)if(pending.revision==null)paintCharacterFavorite(id,pending.enabled);
    }else if(message.type==='favorite.error'){
      const changes=message.character?characterChanges:wallpaperFavorites,change=changes.get(message.id);
      if(change?.request===message.request){
        changes.delete(message.id);
        if(message.character)paintCharacterFavorite(message.id,change.authoritative);
        else paintFavorite(message.id,change.authoritative.enabled,change.authoritative.folders);
      }
      showToast(message.error);
    }else return false;
    if(state.menuId==='wallpaper'&&(state.tabId==='favorites'||onlineLibrary.filters.favoriteCharacters||state.libraryFilters.favoriteCharacters))requestStructuralRender();
    return true;
  }
  function booleanInteractionDetails(item) {
    if(item.kind!=='live2d')return '';
    return `<dt>可互动的布尔类型变量数</dt><dd data-boolean-interaction-count>${esc(booleanInteractionCount(item))}</dd>`;
  }

  function booleanInteractionCount(item) {
    if (item.id !== currentItem()?.id) return item.booleanInteractionCount ?? '待统计';
    const snapshot = state.runtime?.variables;
    return snapshot?.itemId === item.id && Array.isArray(snapshot.rows) ? snapshot.rows.length : item.booleanInteractionCount ?? '待统计';
  }

  function applyCurrentInteractionCount() {
    const item = currentItem();
    const snapshot = state.runtime?.variables;
    if (!item || snapshot?.itemId !== item.id || !Array.isArray(snapshot.rows) ||
        item.booleanInteractionCount === snapshot.rows.length) return;
    item.booleanInteractionCount = snapshot.rows.length;
    if (state.menuId==='wallpaper'&&['owned','all','favorites','current'].includes(state.tabId))
      requestStructuralRender();
  }

  function syncBooleanInteractionDetails() {
    const dialog = document.querySelector('.resource-details[open]');
    const details = [
      [document.querySelector('.current-wallpaper-details'), currentItem()],
      [dialog, dialog && findResource(dialog.dataset.resourceId)],
    ];
    for (const [scope, item] of details) {
      const count = scope?.querySelector('[data-boolean-interaction-count]');
      if (!count || !item) continue;
      const value = booleanInteractionCount(item);
      const label = typeof value === 'number' ? String(value) : AppI18n.translate(value);
      if (count.textContent !== label) count.textContent = label;
    }
  }

  function openResourceDetails(id,{edit=false}={}) {
    const item=findResource(id);if(!item)return;
    document.querySelector('.resource-details')?.close();
    const dialog=document.createElement('dialog');dialog.className='resource-details';dialog.setAttribute('aria-labelledby','resourceDetailTitle');dialog.dataset.resourceId=id;
    dialog.innerHTML=`<header class="resource-detail-header"><span>壁纸详情</span><button class="resource-icon" data-detail-close aria-label="关闭详情">×</button></header>
      <div class="resource-detail-scroll">
        ${item.hasThumbnail?`<img class="resource-detail-preview" src="${esc(item.thumbnailUrl)}" alt="">`:''}
        <h2 id="resourceDetailTitle">${esc(resourceTitle(item))}</h2><p class="resource-detail-original">${esc(item.name)}</p>
        <div class="resource-detail-stats"><span><strong>${item.poseCount??0}</strong>姿态</span><span><strong>${item.dragActionCount??0}</strong>拖动动作</span><span><strong>${((item.resourceBytes||0)/1048576).toFixed(1)}</strong>MiB</span></div>
        <section><h3>备注名称</h3><div class="resource-note"><input class="text-control" aria-label="备注名称" data-library-note-input="${esc(id)}" value="${esc(item.notes?.title||'')}" placeholder="自定义名称"><button class="subtle-button" data-library-note="${esc(id)}">保存</button></div></section>
        <section><h3>角色与皮肤</h3>${resourceMetadataInfo(item)||'<p>尚未补充角色资料。</p>'}</section>
        <section><h3>本地资源</h3><dl>${booleanInteractionDetails(item)}<dt>资源目录</dt><dd class="library-path">${esc(item.resourceDirectory)}</dd><dt>语音目录</dt><dd>${voiceLocation(item)}</dd><dt>上次查看</dt><dd>${item.lastViewedAt||item.lastAccess?esc(new Date(item.lastViewedAt||item.lastAccess).toLocaleString()):'尚未查看'}</dd><dt>使用时长</dt><dd>${Math.round((item.usageSeconds||0)/60)} 分钟</dd></dl>${item.invalidReason?`<p class="resource-unavailable">${esc(item.invalidReason)}</p>`:''}</section>
      </div><footer class="resource-detail-footer">${wallpaperUseButton(item,state.library)}<button class="subtle-button" data-library-lively="${esc(id)}" ${!item.valid?'disabled':''}>Lively 桌面</button></footer>`;
    document.body.append(dialog);bindResourceActions(dialog);
    dialog.querySelector('[data-detail-close]').onclick=()=>dialog.close();
    dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
    dialog.addEventListener('close',()=>{dialog.remove();document.querySelector(`[data-library-id="${CSS.escape(id)}"] [data-library-menu]`)?.focus();});
    dialog.showModal();if(edit)dialog.querySelector('input').focus();send('library.view',id);
  }

  const resourceMenuActions=[
    {label:item=>item.clearedDownloadKey?'下载':state.library?.currentId===item.id?'重新加载':'使用',disabled:item=>!item.valid&&!item.clearedDownloadKey||state.library?.busy,run:item=>item.clearedDownloadKey?onlineLibrary.redownload(item):useWallpaper(item.id)},
    {label:()=> '查看详情',run:item=>openResourceDetails(item.id)},
    {label:()=> '补充此对象资料',run:item=>{send('online.metadata.item',{id:item.id});showToast('正在补充此对象资料…')}},
    {label:item=>state.library?.characterFavorites?.some(c=>String(c.groupId)===String(item.metadata?.groupId))?'取消收藏角色':'收藏角色',disabled:item=>!item.metadata?.groupId,run:item=>setCharacterFavorite(item.metadata.groupId,!state.library?.characterFavorites?.some(c=>String(c.groupId)===String(item.metadata.groupId)))},
    {label:()=> '超分 / 画质版本',run:item=>{state.menuId='tools';state.tabId='superResolution';renderAll(true);send('sr.state');if(currentItem()?.id!==item.id)showToast('请先使用此壁纸，再生成或切换其超分版本');}},
    {label:item=>item.kind==='picture'?'导出图片…':'导出视频…',hidden:item=>!['picture','spine'].includes(item.kind),disabled:item=>!item.valid,run:item=>objectExportPanel.open(item)},
    {label:()=> '保存当前帧图片…',hidden:item=>item.kind!=='spine',disabled:item=>!item.valid,run:item=>objectExportPanel.open(item,'image')},
    {label:()=>webWallpaperPanel.caption,hidden:item=>!webWallpaperPanel.supports(item),disabled:item=>!item.valid,run:item=>webWallpaperPanel.open(item)},
    {label:()=> '从网络重新获取缩略图',run:item=>requestNetworkPreview(item,true,false)},
    {label:()=> '寻找相关色系壁纸',disabled:item=>!item.valid,run:item=>{if(item.palette?.colors?.length){onlineLibrary.filters.palette={enabled:true,colors:[...item.palette.colors],tolerance:28};onlineLibrary.page=0;state.menuId='wallpaper';state.tabId='all';renderAll(true);}else{state.pendingPaletteSearch=item.id;send('palette.compute',{ids:[item.id],force:false});showToast('正在获取此壁纸色系');}}},
    {label:()=> '重新获取色系',disabled:item=>!item.valid,run:item=>send('palette.compute',{ids:[item.id],force:true})},
    {label:()=> '重新生成实际画面',disabled:item=>!item.valid,run:item=>{state.previewOverrides[item.id]='actual';requestThumbnail(item,true,false);renderAll(true);}},
    {label:item=>item.notes?.favorite==='true'?'取消收藏':'加入收藏',run:item=>setWallpaperFavorite(item.id,item.notes?.favorite!=='true')},
    {label:()=> '加入 / 管理收藏夹',run:item=>favoritesPanel.assign(item)},
    {label:()=> '编辑备注',run:item=>openResourceDetails(item.id,{edit:true})},
    {label:()=> '在 Lively 桌面使用',disabled:item=>!item.valid,run:item=>send('library.lively',item.id)},
    {label:()=> '重新下载／修复…',run:item=>onlineLibrary.redownload(item)},
    {label:()=> '清除...',run:item=>wallpaperClear.open(item,resourceTitle(item))},
    {label:()=> '打开资源文件夹',run:item=>send('library.openFolder',item.id)}
  ];
  let closeResourceMenu=null;
  function showResourceMenu(event,id) {
    const item=findResource(id);if(!item)return;
    showContextActions(event,resourceMenuActions.filter(action=>!action.hidden?.(item)).map(action=>({
      label:action.label(item), disabled:action.disabled?.(item), run:()=>action.run(findResource(id)||item)
    })));
  }
  function showContextActions(event,actions) {
    event.preventDefault();closeResourceMenu?.();
    const menu=document.createElement('div');menu.className='resource-context-menu';menu.setAttribute('role','menu');
    for(const action of actions){const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.textContent=action.label;button.disabled=Boolean(action.disabled);button.onclick=()=>{close();action.run()};menu.append(button);}
    document.body.append(menu);const rect=menu.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-rect.width-8))+'px';menu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-rect.height-8))+'px';
    const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);closeResourceMenu=null;};
    const outside=e=>{if(!menu.contains(e.target))close();};
    const keys=e=>{const buttons=[...menu.querySelectorAll('button:not(:disabled)')];if(e.key==='Escape'){e.preventDefault();close();}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const index=buttons.indexOf(document.activeElement);buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}else if(e.key==='Tab')close();};
    closeResourceMenu=close;document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);menu.querySelector('button:not(:disabled)')?.focus();
  }
  const thumbnailAttempts=new Set(),networkPreviewAttempts=new Set();let thumbnailObserver=null,thumbnailTimer=null,networkPreviewTimer=null;const thumbnailRequests=new Map(),networkPreviewRequests=new Map();
  function previewMode(item){return item?.clearedDownloadKey&&!item.hasThumbnail?'network':state.previewOverrides[item?.id]||state.previewMode||'network';}
  function networkCover(item){const m=item.metadata;if(m?.identityStatus!=='confirmed')return null;const rows=onlineLibrary.data.items.filter(r=>r.kind===item.kind&&String(r.skinId)===String(m.skinId));return (rows.find(r=>r.asset===item.name)||(rows.length===1?rows[0]:null))?.coverUrl||null;}
  function previewToolbar(){return `<div class="preview-toolbar"><button id="previewSourceToggle" class="subtle-button" title="切换列表预览来源">预览：${state.previewMode==='actual'?'实际画面':'网络缩略图'} ⇄</button><button id="refreshNetworkPreviews" class="subtle-button" ${state.networkPreviewStatus?.busy?'disabled':''}>补齐缺失网络缩略图</button><button id="libraryThumbnails" class="subtle-button" ${state.library?.thumbnailBusy?'disabled':''}>一键生成本地实际画面</button></div>`;}
  function networkPreviewProgress(){const status=state.networkPreviewStatus;return status?`<div class="network-preview-progress" role="status"><span>${esc(status.progress)}</span><button class="subtle-button" id="cancelNetworkPreviews" ${status.busy?'':'hidden'}>停止获取</button></div>`:'';}
  function requestNetworkPreview(item,force=false,automatic=true){
    if(!item||automatic&&state.networkPreviewPaused)return;const key=item.id+':'+item.networkThumbnailVersion;
    if(automatic&&networkPreviewAttempts.has(key))return;if(automatic)networkPreviewAttempts.add(key);
    networkPreviewRequests.set(item.id,{force,automatic});clearTimeout(networkPreviewTimer);networkPreviewTimer=setTimeout(()=>{for(const force of [false,true])for(const automatic of [false,true]){const ids=[...networkPreviewRequests].filter(([,v])=>v.force===force&&v.automatic===automatic).map(([id])=>id);if(ids.length)send('network.preview.request',{ids,force,automatic});}networkPreviewRequests.clear();},90);
  }
  function requestThumbnail(item,force=false,automatic=true){
    if(!item?.valid||automatic&&state.thumbnailAutoPaused)return;const key=item.id+':'+item.thumbnailVersion;
    if(automatic&&thumbnailAttempts.has(key))return;if(automatic)thumbnailAttempts.add(key);
    thumbnailRequests.set(item.id,{force,automatic});clearTimeout(thumbnailTimer);thumbnailTimer=setTimeout(()=>{for(const force of [false,true])for(const automatic of [false,true]){const ids=[...thumbnailRequests].filter(([,v])=>v.force===force&&v.automatic===automatic).map(([id])=>id);if(ids.length)send('library.thumbnail.request',{ids,force,automatic});}thumbnailRequests.clear();},90);
  }
  function updateThumbnailCards(item,error,source='actual'){
    if(previewMode(item)!==source)return;
    document.querySelectorAll('[data-library-id]').forEach(card=>{if(card.dataset.libraryId!==item.id)return;const cover=card.querySelector('.resource-cover');if(!cover)return;let image=cover.querySelector('img'),empty=cover.querySelector('.resource-cover-empty');
      if(error){card.title=error;if(image?.complete&&image.naturalWidth>0)return;if(!empty){empty=document.createElement('span');empty.className='resource-cover-empty';cover.prepend(empty);}image?.remove();empty.textContent=source==='network'?'网络预览获取失败，可点击 ⟳ 重试':'实际画面生成失败，可点击 ⟳ 重试';return;}
      if(!image){image=document.createElement('img');image.alt=source==='network'?'网络缩略图':'实际画面';image.loading='lazy';cover.prepend(image);}empty?.remove();image.style.display='';image.onerror=()=>source==='network'?requestNetworkPreview(item,true,true):requestThumbnail(item,true,true);image.src=source==='network'?item.networkThumbnailUrl:item.thumbnailUrl;
    });
  }
  const cardMetricAttempts=new Set();
  function observeThumbnails(){const metrics=[...document.querySelectorAll('[data-library-id]')].map(e=>findResource(e.dataset.libraryId)).filter(i=>i?.kind==='picture'&&!i.pictureVariantCount&&!cardMetricAttempts.has(i.id)).slice(0,120);if(metrics.length){metrics.forEach(i=>cardMetricAttempts.add(i.id));send('library.cardMetrics',metrics.map(i=>i.id));}
    thumbnailObserver?.disconnect();thumbnailObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){const card=entry.target,item=findResource(card.dataset.libraryId);if(item){const network=previewMode(item)==='network',image=card.querySelector('.resource-cover img');if(network&&!item.hasNetworkThumbnail)requestNetworkPreview(item);if(!network&&!item.hasThumbnail)requestThumbnail(item);if(image){const retry=()=>{image.style.display='none';const cover=card.querySelector('.resource-cover');if(!cover.querySelector('.resource-cover-empty')){const pending=document.createElement('span');pending.className='resource-cover-empty';pending.textContent=network?'网络缩略图暂不可用，可点击 ⟳ 重试':'实际画面暂不可用，可点击 ⟳ 重试';cover.prepend(pending);}if(network)requestNetworkPreview(item,true,true);else requestThumbnail(item,true,true);};image.onerror=retry;if(image.complete&&image.naturalWidth===0)retry();}}thumbnailObserver.unobserve(card);}},{rootMargin:'80px'});
    document.querySelectorAll('[data-library-id]').forEach(card=>thumbnailObserver.observe(card));
    $('#previewSourceToggle')?.addEventListener('click',()=>{state.previewMode=state.previewMode==='network'?'actual':'network';state.previewOverrides={};send('preview.mode',state.previewMode);renderAll(true);});
    $('#refreshNetworkPreviews')?.addEventListener('click',()=>{state.previewMode='network';state.previewOverrides={};state.networkPreviewPaused=false;send('preview.mode','network');send('network.preview.request',{force:false});renderAll(true);});
    $('#cancelNetworkPreviews')?.addEventListener('click',()=>{state.networkPreviewPaused=true;networkPreviewRequests.clear();clearTimeout(networkPreviewTimer);send('network.preview.cancel');});
    document.querySelectorAll('[data-preview-toggle]').forEach(button=>button.onclick=()=>{const item=findResource(button.dataset.previewToggle);state.previewOverrides[item.id]=previewMode(item)==='network'?'actual':'network';renderAll(true);});
    document.querySelectorAll('[data-preview-refresh]').forEach(button=>button.onclick=()=>{const item=findResource(button.dataset.previewRefresh);if(previewMode(item)==='network')requestNetworkPreview(item,true,false);else requestThumbnail(item,true,false);});
  }
  let wallpaperUse=null;
  function paintWallpaperUse(root=document){
    for(const button of root.querySelectorAll('[data-library-use],[data-job-use]')){
      const active=state.defaults?.wallpaperUseIndicator!==false&&
        wallpaperUse?.id===(button.dataset.libraryUse||button.dataset.jobUse);
      button.classList.toggle('wallpaper-use-loading',active);
      if(active)button.setAttribute('aria-busy','true');
      else button.removeAttribute('aria-busy');
    }
  }
  function useWallpaper(id){
    if(wallpaperUse||!id)return;
    wallpaperUse={id,request:crypto.randomUUID()};
    paintWallpaperUse();
    send('library.use',wallpaperUse);
  }
  function bindResourceActions(root=document) {
    paintWallpaperUse(root);
    root.querySelectorAll('[data-library-info]').forEach(button=>button.addEventListener('click',()=>openResourceDetails(button.dataset.libraryInfo)));
    root.querySelectorAll('[data-library-menu]').forEach(button=>button.addEventListener('click',event=>{const r=button.getBoundingClientRect();showResourceMenu({preventDefault(){},clientX:r.right,clientY:r.bottom},button.dataset.libraryMenu)}));
    root.querySelectorAll('[data-library-id]').forEach(card=>{
      card.addEventListener('contextmenu',event=>showResourceMenu(event,card.dataset.libraryId));
      card.addEventListener('keydown',event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){const r=card.getBoundingClientRect();showResourceMenu({preventDefault:()=>event.preventDefault(),clientX:r.left+20,clientY:r.top+20},card.dataset.libraryId);}else if(event.key==='Enter'&&event.target===card)openResourceDetails(card.dataset.libraryId)});
    });
    root.querySelectorAll('[data-library-redownload]').forEach(button=>button.addEventListener('click',()=>onlineLibrary.redownload(findResource(button.dataset.libraryRedownload))));
    root.querySelectorAll('[data-library-use]').forEach(button=>button.addEventListener('click',()=>useWallpaper(button.dataset.libraryUse)));
    root.querySelectorAll('[data-library-favorite]').forEach(button=>button.addEventListener('click',()=>setWallpaperFavorite(button.dataset.libraryFavorite,button.getAttribute('aria-pressed')!=='true')));
    root.querySelectorAll('[data-library-lively]').forEach(button=>button.addEventListener('click',()=>send('library.lively',button.dataset.libraryLively)));
    root.querySelectorAll('[data-library-note]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.libraryNote;send('library.note',{id,key:'title',text:root.querySelector(`[data-library-note-input="${CSS.escape(id)}"]`).value});showToast('备注已保存');}));
  }

  function renderWallpaperAdd() {
    const lib=state.library||{},busy=lib.busy;
    return pageHead('添加壁纸','拖入文件夹，或拖入资源文件以识别同目录的完整资源包。')+
      group('导入到本地资源库',`<div class="drop-zone">将文件夹或资源文件拖到此窗口</div><div class="library-toolbar">${textField('importPath','',false)}<button id="libraryImport" class="primary-button" ${busy?'disabled':''}>选择文件夹导入…</button><button id="libraryImportPath" class="subtle-button" ${busy?'disabled':''}>导入路径</button></div>`,`导入内容保存到 ${lib.dataDirectory||'root'}\\data\\imports，下载内容预留在 data/downloads。`)+
      group('引用外部目录',`<div class="library-toolbar">${textField('libraryPath','',false)}<button id="libraryBrowse" class="subtle-button" ${busy?'disabled':''}>选择目录…</button><button id="libraryAdd" class="subtle-button" ${busy?'disabled':''}>添加路径</button><button id="libraryScan" class="primary-button" ${busy?'disabled':''}>${busy?'处理中…':'重新扫描'}</button><button id="libraryRepairIndex" class="subtle-button" ${busy?'disabled':''}>修复索引</button><span data-i18n-ignore>${esc(AppI18n.format('引用外部目录 · {count} 个',{count:lib.catalog?.sources?.length||0}))}</span></div><div class="scroll-list">${(lib.catalog?.sources||[]).map(source=>`<div class="list-row"><span class="list-key"><span class="library-path">${esc(source.path)}</span><small class="library-source-status">${esc(source.error||(source.available?'可用':'尚未扫描'))}</small></span><button class="subtle-button" data-library-remove="${esc(source.path)}" ${busy?'disabled':''}>移除引用</button></div>`).join('')}</div>`,'引用目录直接读取资源；导入会复制完整资源包。启动使用已有索引，外部目录新增内容后请重新扫描。支持 Live2D、动态壁纸和图片集。')+
      (lib.error?notice(lib.error,'操作失败','warn'):'');
  }
  function renderWallpaperOwned() {
    if(state.library)return renderLibrary();
    const current = settings();
    const engine = status();
    const model = metrics();
    const mode = (state.runtime?.mode || host.mode || "standalone").toUpperCase();
    const fit = current.fit === "game" ? "游戏视角" : current.fit === "cover" ? "铺满窗口" : "完整显示";
    const title = state.runtime?.title || host.wallpaperId || "default";
    const modelInfo = model
      ? `${Math.round(model.originalWidth || 0)} × ${Math.round(model.originalHeight || 0)}`
      : "—";
    return pageHead("已拥有", DESCRIPTIONS["wallpaper/owned"]) + `
      <div class="hero">
        <div class="hero-main">
          <div class="hero-kicker"><span class="status-dot ${isOnline() ? "online" : "offline"}"></span>${isOnline() ? "Live2D 正在运行" : "Live2D 未连接"}</div>
          <h2>${esc(title)}</h2>
          <div class="hero-subtitle">${esc(host.wallpaperId || "default")} · 本地 Live2D 模型 · ${esc(engine?.sceneId || "—")} / ${esc(engine?.idlePoseId || "—")}</div>
          <div class="hero-actions">
            <button id="wallOpen" class="primary-button" type="button">显示角色窗口</button>
            <button id="wallRefresh" class="subtle-button" type="button">刷新状态</button>
          </div>
        </div>
        <div class="hero-meta">
          <div class="meta-row"><span>渲染模式</span><strong>${esc(mode)}</strong></div>
          <div class="meta-row"><span>画面适配</span><strong>${esc(fit)}</strong></div>
          <div class="meta-row"><span>缩放</span><strong>${esc(number(current.scale || 1, 2))}×</strong></div>
          <div class="meta-row"><span>帧率上限</span><strong>${current.fps ? `${esc(number(current.fps))} FPS` : "不限"}</strong></div>
        </div>
      </div>
      ${group("模型信息", [
        row("模型尺寸", "Cubism 原始画布尺寸", `<span class="chip">${esc(modelInfo)}</span>`),
        row("纹理数量", "当前模型加载的纹理数", `<span class="chip">${esc(model?.textures ?? "—")}</span>`),
        row("交互集合", "当前状态经 InteractionResolver 解析", `<span class="chip">${esc(config().activeHitAreas?.length ?? 0)} 有效</span> <span class="chip warn">${esc(config().pendingHitAreas?.length ?? 0)} 待验证</span>`)
      ])}
      ${group("资源库", [
        row("壁纸库", "下载与资源清单尚未接入", chip("未接入"), { disabled: true }),
        row("切换模型", "需要 Runtime 模型切换接口", chip("未接入"), { disabled: true })
      ])}
      ${noticeNoWallpaperLibrary()}
    `;
  }

  function renderWallpaperAll(){onlineLibrary.characterFavoritesView=false;return onlineLibrary.html();}

  function animationButtons(items, pose = false) {
    const engine = status();
    const current = pose ? engine?.idlePoseId : engine?.activeMotion?.group;
    return `<div class="animation-grid">${items.map(item => `<button type="button" class="subtle-button animation-choice" data-animation-id="${esc(item.id)}" title="${esc(animationNote(item.id))}" data-animation-${pose ? 'pose' : 'play'}="${esc(item.id)}" aria-pressed="${item.id === current}">${esc(currentItem()?.animationIds?.[item.id]!==undefined?'#'+currentItem().animationIds[item.id]+' · ':'')}${esc(item.label)}${animationNote(item.id)?`<small class="animation-note">${esc(animationNote(item.id))}</small>`:''}${item.id === current ? '<span aria-hidden="true"> ✓</span>' : ''}</button>`).join('')}</div>`;
  }

  let motionTimeline=null,motionSeekTarget=null,pendingMotionSeek=null,motionSeekFrame=0,motionSeekReply=0;
  function playingMotionLabel(){
    const motion=motionTimeline?.itemId===currentItem()?.id?motionTimeline?.motion:null;
    const group=motion?.group||status()?.activeMotion?.group||status()?.currentMotion;
    return config().animations?.find(item=>item.id===group)?.label||group||'等待角色加载';
  }
  function playbackProgressRows(){
    return [
      row('当前动作','',`<span class="chip" id="playingMotionLabel">${esc(playingMotionLabel())}</span>`),
      row('当前动画进度','拖动可定位到当前动画的一帧',range('motionProgress',0,100,0.1,0,'%',true))
    ];
  }
  function updateMotionProgress(){
    const input=$('#motionProgress');
    if(!input)return;
    const itemId=currentItem()?.id;
    const current=motionTimeline?.itemId===itemId?motionTimeline?.motion:null;
    input.disabled=!current;
    const label=$('#playingMotionLabel'),name=playingMotionLabel();
    if(label.dataset.motionName!==name){label.dataset.motionName=name;label.textContent=name;}
    if(input===state.activeRange||pendingMotionSeek?.itemId===itemId&&pendingMotionSeek?.reply!==undefined)return;
    input.value=current?String(Math.round(current.progress*1000)/10):'0';
    syncRangeValue(input);
    if(!current)$('#motionProgressValue').textContent='—';
  }
  function receiveMotionProgress(message){
    if(state.menuId!=='animation'||state.tabId!=='nodes'||message.itemId!==currentItem()?.id)return;
    motionTimeline=message;
    if(pendingMotionSeek&&(message.reply!==undefined&&pendingMotionSeek.reply===message.reply||
      message.motion?.token!==pendingMotionSeek.token))pendingMotionSeek=null;
    updateMotionProgress();
  }
  function bindMotionProgress(){
    const input=$('#motionProgress');
    if(!input)return;
    input.setAttribute('aria-label',AppI18n.translate('当前动画进度'));
    updateMotionProgress();
    input.addEventListener('pointerdown',()=>{motionSeekTarget=motionTimeline;});
    input.addEventListener('lostpointercapture',()=>{motionSeekTarget=null;});
    input.addEventListener('pointercancel',()=>{motionSeekTarget=null;});
    input.addEventListener('input',()=>{
      const target=motionSeekTarget&&input===state.activeRange?motionSeekTarget:motionTimeline;
      if(!target?.motion||target.itemId!==currentItem()?.id)return;
      pendingMotionSeek={itemId:target.itemId,token:target.motion.token,progress:Number(input.value)/100};
      if(!motionSeekFrame)motionSeekFrame=requestAnimationFrame(()=>{
        motionSeekFrame=0;
        if(!pendingMotionSeek||!input.isConnected||pendingMotionSeek.reply!==undefined)return;
        pendingMotionSeek.reply=++motionSeekReply;
        send('motion.seek',pendingMotionSeek);
      });
    });
  }

  function renderAnimationNodes() {
    if(config().pictureVariants)return pageHead('图片版本与表情','切换此图片集的已有版本和表情，导出会使用当前选择。')+
      group('版本',row('图片版本','仅显示资源实际提供的版本',select('pictureVariant',config().pictureVariants.map(v=>[v.id,v.label]),settings().pictureVariant||config().pictureVariants[0]?.id)))+
      group('表情',row('当前表情','选择原图或差分表情',expressionScrubber()));
    if(config().variants?.length)return pageHead('动态壁纸变体','切换资源变体和表情。')+group('变体',[
      row('当前变体','切换后重新加载该对象，备注和索引保持不变。',select('dynamicVariant',config().variants.map(v=>[v.id,v.label]),config().activeVariant))
    ])+group('播放',playbackProgressRows())+spineExpressionControls();
    const items = (config().animations || []).filter(item => item.category === 'pose');
    return pageHead("姿态", "选择角色姿态，自动执行对应的进入动作。") +
      group("播放", [...playbackProgressRows(),
        row("重置姿态", "清除本次交互进度并恢复默认姿态", '<button id="specialResetPose" class="subtle-button" type="button">重置</button>')]) +
      group("待机姿态", animationButtons(items, true));
  }

  function renderAnimationSingle() {
    const items = config().animations || [];
    const categories = [['main','主界面台词'],['touch','触摸'],['event','事件'],['drag','拖动动作'],['other','其他动作']];
    if(config().capabilities?.spine)return pageHead('动作','选择动作播放。可右键导出静态动作或表情的图片。')+
      spineExpressionControls()+group('动作',animationButtons(items.filter(item=>!item.imageExport)))+
      (items.some(item=>item.imageExport)?group('静态姿态与表情动作',animationButtons(items.filter(item=>item.imageExport))):'');
    return pageHead("动作", "选择动作播放；交互进度会随所选动作继续或重置。") +
      categories.map(([category, label]) => {
        const entries = items.filter(item => item.category === category);
        return entries.length ? group(label, animationButtons(entries)) : '';
      }).join('');
  }
  function spineExpressionControls(){
    if(!config().spineExpressions?.length)return '';
    const locked=config().spineExpressionLocked===true;
    const description=locked?'当前动作自带表情，切回普通动作后可继续调整。':'在当前动作上叠加表情，导出沿用所选表情。';
    return group('表情',row('当前表情',description,expressionScrubber(locked),{disabled:locked}));
  }
  function renderAnimationBasic() {
    const current = settings();
    if(config().capabilities?.spine)return pageHead('基本','调整动态壁纸的互动与播放。')+group('交互',[
      row('交互指导','显示当前姿态可使用的动态壁纸交互区域',toggle('chkGuide',Boolean(current.guide),!config().capabilities.spineInteraction),{disabled:!config().capabilities.spineInteraction}),
      row('点击互动','点击或拖动资源定义的交互区域',toggle('chkClick',current.click!==false,!config().capabilities.spineInteraction),{disabled:!config().capabilities.spineInteraction}),
      ...(config().capabilities.spineCensored?[row('调整版服装','使用资源提供的调整版动作',toggle('chkCensored',Boolean(current.censored)))]:[])
    ])+(config().capabilities.spineInteraction?'<p class="setting-desc">蓝色交互框支持拖动。</p>':`<p class="setting-desc">${config().spineInteractionSource==='loading'?'正在读取资源的交互配置…':config().spineInteractionSource==='failed'?'交互配置读取失败，重新打开壁纸可重试。':'当前资源没有可用的交互配置。'}</p>`)+
      `<div id="spineClickDisabled" ${current.guide&&current.click===false?'':'hidden'}><p class="setting-desc">灰色虚线框表示点击互动已关闭。</p><button id="enableSpineClick" class="subtle-button">启用点击互动</button></div>`+
      group('播放',[row('播放速度','调整动画时间推进速度',range('playbackSpeed',.1,3,.1,current.playbackSpeed||1,'×')),
        row('重置姿态','回到默认待机并恢复交互区域','<button id="specialResetPose" class="subtle-button" type="button">重置</button>')]);
    return pageHead("基本", DESCRIPTIONS["animation/basic"]) + `
      ${group("交互", [
        row("交互指导", "在角色画面上显示经过解析的有效交互区域", toggle("chkGuide", Boolean(current.guide))),
        row("优化显示框", "播放动画时隐藏指导框，并隐藏仅支持拖动或当前点击无响应的区域；仍可正常拖动", toggle("chkOptimizeGuide", current.optimizeGuide !== false)),
        row("显示非当前区域", "同时显示 INACTIVE 与 PENDING 诊断框，仅用于检查", toggle("chkInactive", Boolean(current.inactive))),
        row("鼠标跟随", "角色视线跟随鼠标位置", toggle("chkFollow", current.mouseFollow !== false)),
        row("点击互动", "点击有效区域时触发当前状态的交互", toggle("chkClick", current.click !== false)),
        row("调整版服装", "切换角色资源提供的服装版本", toggle("chkCensored", Boolean(current.censored)))
      ])}
      ${group("自动动作", [
        row("播放速度", "调整动画时间推进速度",range('playbackSpeed',.1,3,.1,current.playbackSpeed||1,'×')),
        row("自动台词", "空闲达到设定间隔后播放当前姿态允许的主界面台词", toggle("chkAuto", current.idleChatter !== false)),
        row("自动台词间隔", "10 秒至 10 分钟",range('idleInterval',10,600,1,current.idleInterval||30,' 秒')),
        row('自动切换姿态','使用动画页已有姿态的进入动作；默认关闭',toggle('autoPoses',Boolean(current.autoPoses?.enabled))),
        row('自动姿态间隔','保持无操作达到间隔后切换',range('autoPoseInterval',10,600,1,current.autoPoses?.interval||60,' 秒'))
      ])}
      ${notice("交互指导默认关闭；开启后只显示 InteractionResolver 确认的区域，不会把全部 HitArea 变成有效点击。", "指导模式", "info")}
    `;
  }

  function renderSpineFraming(){const f=metrics()?.spineFraming,n=f?.native,raw=f?.raw;return group('动态壁纸画面范围',[
    row('画面范围','自动测量动画多个时刻的有效像素，使用固定范围播放',select('spineBoundsMode',[['content','自动有效画面（去除外围留白与黑框）'],['transparent','仅去除透明留白'],['visible','有效画面（忽略外围纯黑）'],['raw','原始骨骼范围']],settings().spineBoundsMode||'content')),
    row('原始输出尺寸','按有效画面计算，不放大到贴图大小',`<span class="chip">${n?`${n.width} × ${n.height}`:'正在测量'}</span>`),
    row('骨骼范围 / 贴图','骨骼坐标范围与贴图尺寸不等于最终可见画面',`<span class="chip">${raw?`${Math.round(raw.width)} × ${Math.round(raw.height)} / 贴图长边 ${n?.textureEdge||'?'}`:'—'}</span>`),
    row('重新测量','保留当前适配、缩放和图层设置','<button id="spineRemeasure" class="subtle-button">重新测量画面</button>')
  ]);}
  function renderBackground(){const o=settings().background||{mode:'solid',color:'#263449',color2:'#65758c'};return pageHead('背景','设置窗口画面的底色，用于区分透明留白与素材自带黑框。背景不会写入透明PNG或视频源画面。')+group('显示背景',[
    row('类型','仅影响壁纸窗口背景',select('backgroundMode',[['solid','纯色'],['gradient','渐变'],['checker','棋盘格'],['palette','根据当前画面取色'],['wallpaper-palette','当前壁纸色系'],['wallpaper-image','当前壁纸图片']],o.mode||'solid')),
    ...(o.mode==='palette'?[row('画面色系','从当前已应用贴图效果的画面提取主色和辅色，按对象保存','<button id="backgroundPalette" class="subtle-button">重新取色并加载</button>')]:[]),
    row('主颜色','',`<input id="backgroundColor" type="color" value="${esc(o.color||'#263449')}">`),
    ...(o.mode!=='solid'?[row('图片模糊','当前壁纸图片背景',range('sceneBlur',0,100,1,o.blur??24,' px')),row('图片亮度','当前壁纸图片背景',range('sceneBrightness',.05,1.5,.05,o.brightness??.35,'×')),row('第二颜色','',`<input id="backgroundColor2" type="color" value="${esc(o.color2||'#65758c')}">`)]:[]),
    row('快速辨认','棋盘格和浅色背景更容易看到素材自带的黑框','<button id="backgroundChecker" class="subtle-button">棋盘格</button><button id="backgroundLight" class="subtle-button">浅色</button>')
  ]);}
  function renderScreen() {
    const current = settings();
    return pageHead("屏幕", DESCRIPTIONS["screen/screen"]) + `
      ${group("显示适配", [
        row("适配方式", currentItem()?.kind==='spine'?"完整显示保留全部有效画面；铺满窗口会裁去超出屏幕比例的边缘":"游戏视角使用角色原有取景；完整显示可查看模型画布", select("fit", [...(currentItem()?.kind==='live2d'?[["game", "游戏视角"]]:[]), ["contain", "完整显示"], ["cover", "铺满窗口"],["width","对齐宽"],["height","对齐高"]], current.fit || "game")),
        row("缩放", AppI18n.format('缩放范围 {min}–{max} 倍，可在设置 / 默认调整。', {min:state.defaults?.zoomMinimum??.1,max:state.defaults?.zoomMaximum??100}), range("scale", state.defaults?.zoomMinimum??.1, state.defaults?.zoomMaximum??100, 0.01, current.scale || 1, "×")),
        row("水平位置", "相对窗口宽度的百分比", offsetRange("offsetPercentX", current.offsetPercentX)),
        row("垂直位置", "相对窗口高度的百分比", offsetRange("offsetPercentY", current.offsetPercentY))
      ])}
      ${currentItem()?.kind==='spine'?renderSpineFraming()+group('动态壁纸特效',[
        row('显示特效',({loading:'正在获取来源提供的特效层…',failed:'特效加载失败，可关闭再开启重试。',unavailable:'当前来源没有提供独立特效层。',ready:'显示来源提供的粒子和光效图层。'})[metrics()?.effectsStatus]||'显示来源提供的粒子和光效图层。',toggle('spineEffects',current.spineEffects!==false))
      ]):''}
      ${group('黑幕',[row('隐藏黑幕','隐藏自动识别和手动标记的黑幕。可在贴图 / 黑幕查看。',toggle('hideBlackMasks',current.hideBlackMasks===true))])}
      ${group("鼠标操作", [
        row("开启滚轮缩放","以鼠标所在位置为中心缩放画面",toggle("wheelZoom",Boolean(current.wheelZoom))),
        row("开启鼠标拖动画面",currentItem()?.kind==='live2d'?"拖动空白区域移动画面；中键可在任意位置拖动，角色交互优先":"按住鼠标左键或中键拖动画面",toggle("dragPan",Boolean(current.dragPan)))
      ])}
      ${group("渲染性能", [
        ...(currentItem()?.kind==='picture'?[]:[row("帧率上限", "限制动画渲染帧率", range("fps", 10, 144, 1, current.fps || 60, " FPS"))]),
        row("放大插值","关闭后按原始像素块显示放大画面",toggle("magnificationInterpolation",current.magnificationInterpolation!==false)),
        row("渲染分辨率", "数值为渲染长边，画布仍随窗口显示",select("renderEdge",[["0","自动（窗口 / DPI）"],...[4096,2560,2048,1920,1024].map(x=>[String(x),String(x)])],String(current.renderEdge||0))),
        row("图形硬件", "GPU 由 WebView2 / Windows 自动选择", chip("自动"), { disabled: true })
      ])}
      <div class="hero-actions" style="margin: 0 0 18px">
        <button id="screenCenter" class="subtle-button" type="button">定位到画面中心</button><button id="screenReset" class="subtle-button" type="button">重置画面</button>
      </div>
      ${notice("渲染分辨率可独立调整；WebView2 由 Windows 选择 GPU，系统级显卡偏好请在 Windows 图形设置中调整。", "部分能力未接入")}
    `;
  }

  function renderAudioBasic() {
    const tracks=state.library?.music||[],music=settings().music||{};
    const choices=[['__default__','跟随默认背景音乐'],['off','关闭'],...tracks.map(line=>[line.file,line.name])];
    const selected=music.file==='off'?'off':music.file&&tracks.some(line=>line.file===music.file)?music.file:'__default__';
    const missing=!state.library?.defaultMusic&&!tracks.some(track=>track.downloaded||track.file===music.file);
    return pageHead("基本", DESCRIPTIONS["audio/basic"]) + `
      ${group("音量", [
        row("背景音乐", "导入本地音乐后循环播放",`<div class="background-music-controls">${range("musicVolume",0,100,1,Math.round((music.volume??.5)*100),"%")}
          ${missing?'<button id="openBgmTools" class="subtle-button">下载背景音乐</button>':''}</div>`),
        row("角色语音", "角色语音的播放音量", range("voiceVolume", 0, 100, 1, Math.round((settings().audio?.voiceVolume ?? .5)*100), "%"))
      ])}
      ${group("语音资源", [
        row('角色语音','使用当前已下载的配音',toggle('voiceEnabled',settings().audio?.enabled!==false)),
        row('配音语言','只有来源实际提供且已下载的配音才可切换',select('voiceVariant',(settings().audio?.voiceVariants?.length?settings().audio.voiceVariants:[{id:'local',label:'当前本地配音'}]).map(v=>[v.id,v.label]),settings().audio?.voiceVariant||'local')),
        row('补充配音与文字','核对当前皮肤后选择来源和实际配音标签','<button id="downloadCurrentVoice" class="subtle-button">管理 / 下载配音…</button>')
      ])}
      ${group('背景音乐',row('背景音乐文件','选择当前壁纸播放的背景音乐',select('musicFile',choices,selected)))}
      ${notice(settings().audio?.available ? `已关联 ${settings().audio?.actionCount||0} 个动作，可在“播放”中试听全部 ${settings().audio?.fileCount||0} 条音频。` : "当前尚未关联动作语音；可到“播放”检查已有音频。", "角色语音", "info")}
    `;
  }

  const actionLabels={login:'登录',home:'返回港区',mission:'任务',mission_complete:'任务完成',complete:'委托完成',mail:'邮件',touch_head:'摸头',touch_body:'触摸身体',touch_special:'特殊触摸',wedding:'誓约',main_1:'主界面台词 1',main_2:'主界面台词 2',main_3:'主界面台词 3',main_4:'主界面台词 4'};
  function renderAudioPlayback() {
    const audio=settings().audio||{},entries=[...(audio.entries||[])].sort((a,b)=>Number(Boolean(b.actions?.length))-Number(Boolean(a.actions?.length))||a.name.localeCompare(b.name,'en',{numeric:true}));
    return pageHead('播放','直接试听当前壁纸的本地音频。未关联的语音仍可单独播放。')+
      `<div class="library-toolbar"><span>${entries.length} 条音频${audio.mappingMode==='dialogue'?' · 角色台词试听':' · '+(audio.actionCount||0)+' 个动作已配音'}${audio.sharedCount?' · '+audio.sharedCount+' 条引用共享音频':''}</span><button id="audioStop" class="subtle-button">停止播放</button></div>`+
      (audio.muted?notice('当前语音音量为 0，请到“基本”调整音量。','已静音','warn'):'')+
      (audio.error?notice(audio.error,'播放失败','warn'):'')+
      (audio.triggerState==='unmapped'?notice('当前动作 '+(audio.lastAction||'')+' 没有关联语音；音频文件仍可单独试听。','此动作未配音','warn'):'')+
      `<div class="audio-grid">${entries.map(line=>`<article class="audio-card"><h3>名称：<span data-i18n-ignore>${esc(line.name)}</span></h3><p>触发动画：${esc((line.actions||[]).map(action=>actionLabels[action]||action).join('、')||'未关联动画')}</p><p>时长：${Number.isFinite(line.duration)?Number(line.duration).toFixed(2)+' 秒':'播放时读取'}</p><button class="primary-button" data-audio-play="${esc(line.file)}">播放</button><button class="subtle-button" data-audio-text="${esc(line.file)}">查看台词</button></article>`).join('')}</div>`+
      (!entries.length?notice('当前壁纸没有可播放的音频。','暂无音频'):'');
  }
  function currentItem(){return state.library?.catalog?.items?.find(item=>item.id===state.library.currentId);}
  function animationNote(id){return currentItem()?.notes?.['animation:'+id]||'';}
  const animationMenuActions=[{label:'导出为视频',run(id){state.videoSequence=id;state.menuId='tools';state.tabId='export';renderAll(true);}},{label:'添加 / 编辑备注',run(id){
    const dialog=document.createElement('dialog');dialog.className='note-dialog';
    dialog.innerHTML=`<form method="dialog"><h3>动画备注 · ${esc(id)}</h3><textarea rows="4" aria-label="动画备注">${esc(animationNote(id))}</textarea><div class="library-toolbar"><button value="cancel" class="subtle-button">取消</button><button value="save" class="primary-button">保存</button></div></form>`;
    document.body.append(dialog);dialog.addEventListener('close',()=>{if(dialog.returnValue==='save'&&currentItem())send('library.note',{id:currentItem().id,key:'animation:'+id,text:dialog.querySelector('textarea').value});dialog.remove();});dialog.showModal();dialog.querySelector('textarea').focus();
  }}];
  function showAnimationMenu(event,id){
    document.querySelector('.animation-context-menu')?.remove();
    const menu=document.createElement('div');menu.className='animation-context-menu';menu.setAttribute('role','menu');
    const item=currentItem(),actions=[...animationMenuActions];
    if(item?.kind==='spine'&&config().animations?.some(action=>action.id===id&&action.imageExport)){
      actions.unshift({label:'导出图片',run:()=>objectExportPanel.open(item,'image','file',id)});
    }
    for(const action of actions){const button=document.createElement('button');button.className='subtle-button';button.textContent=action.label;button.setAttribute('role','menuitem');button.onclick=()=>{menu.remove();action.run(id);};menu.append(button);}
    document.body.append(menu);menu.style.left=Math.min(event.clientX,innerWidth-menu.offsetWidth-8)+'px';menu.style.top=Math.min(event.clientY,innerHeight-menu.offsetHeight-8)+'px';
    menu.querySelector('button').focus();
    const dismiss=e=>{if(!menu.contains(e.target)){menu.remove();document.removeEventListener('pointerdown',dismiss);}};document.addEventListener('pointerdown',dismiss);
    menu.addEventListener('keydown',e=>{if(e.key==='Escape')menu.remove();});
  }
  function renderAudioSubtitle() {
    const o=settings().subtitles||{},languages=settings().audio?.subtitleLanguages||[];
    return pageHead('字幕','使用已经保存在本地的台词文本，随实际语音显示。')+
      group('字幕',[
        row('开启字幕','没有对应文本的语音不会显示字幕',toggle('chkSubtitle',Boolean(o.enabled))),
        row('字幕语言','缺少所选文字时，可核对并补下载',select('subtitleLanguage',['CN','JP','EN'].map(lang=>[lang,({CN:'中文',JP:'日文',EN:'英文'})[lang]+(languages.includes(lang)?'':' · 未下载')]),o.language||'CN')),
        row('补充字幕','只补充台词文字，保留已有声音','<button id="downloadCurrentSubtitles" class="subtle-button">管理 / 下载字幕…</button>'),
        row('字号','像素',range('subtitleSize',10,72,1,o.size||22,' px')),
        row('水平位置','屏幕百分比',range('subtitleX',5,95,1,o.x??50,'%')),
        row('垂直位置','屏幕百分比',range('subtitleY',5,95,1,o.y??90,'%')),
        row('透明度','整体透明度',range('subtitleOpacity',0,1,.05,o.opacity??1,'')),
        row('文字颜色','',`<input id="subtitleColor" type="color" value="${esc(o.color||'#ffffff')}">`),
        row('底色','',`<input id="subtitleBackground" type="color" value="${esc(o.background||'#000000')}">`),
        row('底色透明度','',range('subtitleBackgroundOpacity',0,1,.05,o.backgroundOpacity??.65,''))
      ])+(!languages.length?notice('该清单没有本地字幕文本。','暂无字幕','info'):'');
  }

  const layerGroups=window.createLayerGroups({state,esc,send,currentItem,render:renderAll});
  const layerBrowser=window.createLayerBrowser({state,esc,send,currentItem,render:renderAll,groupContext:layerGroups.context});
  const picturePanel=window.createPicturePanel({state,esc,send,render:renderAll,context:layerGroups.context});
  const flowPanel=window.createFlowPanel({currentItem,send,pageHead});
  const blackMaskPanel=window.createBlackMaskPanel({state,currentItem,send,esc,pageHead,group,row,toggle,render:renderAll,showToast});
  window.__ALW_BLACK_MASK_CONTEXT__=blackMaskPanel.contextItem;
  const spinePanel=window.createSpinePanel({state,esc,send,render:renderAll,groupContext:layerGroups.context});
  const pickingPanel=window.createPickingPanel({state,send,esc,currentItem,render:renderAll});
  function renderTexture(){return pickingPanel.html()+(currentItem()?.kind==='picture'?picturePanel.render():currentItem()?.kind==='spine'?spinePanel.render():layerBrowser.render());}

  const wallpaperToolsPanel=window.createWallpaperTools({state,send,esc,row,group,select,toggle,pageHead,render:renderAll,showToast});
  const wallpaperDetailsPanel=window.createWallpaperDetailsPanel({state,send,esc,group,row,toggle});
  const variablesPanel=window.createVariablesPanel({currentItem,runtime:()=>state.runtime?.variables,send,esc,pageHead,showContextActions,showToast});
  window.__WALLPAPER_FORMAT_SETTING__=wallpaperToolsPanel.formatSetting;
  const defaultContext=window.createDefaultContext({state,currentItem,send,showToast,onlineLibrary,render:renderAll});
  const taskPanels=window.createTaskPanels({state,send,esc,pageHead,group,row,render:renderAll,showToast,downloadTitle:job=>onlineLibrary.jobTitle(job),findResource});
  const objectExportPanel=window.createObjectExportDialog({state,send,esc,showToast});
  const webWallpaperPanel=window.createWebWallpaperPanel({send,esc,showToast,resourceTitle});
  const exportBackgroundUi=window.createExportBackgroundUi({state,send,currentItem,esc,group,row,select,range});window.__ALW_EXPORT_BACKGROUND__=exportBackgroundUi;
  const namingPanel=window.createNamingPanel({state,currentItem,send,esc,row,group,pageHead,render:renderAll,showToast});window.__ALW_NAMING__=namingPanel;
  const personalization=window.createPersonalization({state,currentItem,send,esc,row,group,select,range,pageHead,render:renderAll});
  const cursorPanel=window.createCursorPanel({send,esc,group,row,select,showToast});
  const appIconPanel=window.createAppIconPanel({send,group,row,select,showToast});
  const updatePanel=window.createUpdatePanel({send,esc,group,row,showToast});
  const taskNotifications=window.createTaskNotifications({state,send,esc,pageHead,group,row,toggle,select});
  const preferencesPanel=window.createPreferencesPanel({state,send,esc,row,group,select,range,toggle,textField,pageHead,render:renderAll,showToast});
  const superResolutionPanel=window.createSuperResolutionPanel({state,send,esc,row,group,select,textField,toggle,pageHead,currentItem,render:renderAll,showToast});
  const externalProgramsPanel=window.createExternalProgramsPanel({state,send,esc,row,group,textField,pageHead,render:renderAll,showToast});
  function applyDefaults(d,reset=false){
    const first=!state.defaults,previousFavoriteSort=state.defaults?.favoriteSort;
    state.defaults=d;setUiFontPercent(d.uiFontPercent??100);if(first||reset)state.previewMode=d.previewSource||"network";
    if((first||reset||previousFavoriteSort!==d.favoriteSort)&&d.favoriteSort&&d.favoriteSort!=='inherit')state.favoriteSort=d.favoriteSort;
    else if(reset||!first&&previousFavoriteSort!==d.favoriteSort){
      state.favoriteSort=null;
      localStorage.removeItem('alw.favorites.sort');
    }
    if(first&&d.uiFontFamily!=null){
      localStorage.setItem('alw.uiFont',d.uiFontFamily);applyUiFont(d.uiFontFamily);
    }
    document.documentElement.style.setProperty('--resource-card-width',d.cardWidth+'px');
    document.documentElement.style.setProperty('--library-popover-height',(d.libraryPopoverHeight??360)+'px');
    if(first||reset){
      onlineLibrary.group=d.libraryGroup||'ownership';onlineLibrary.edition=d.libraryEdition||'all';onlineLibrary.ownership=d.libraryOwnership||'all';
      onlineLibrary.randomScope={groups:d.librarySortGroups??true,items:d.librarySortItems??true};
      state.randomScope={...onlineLibrary.randomScope};
    }
    if(first||reset){state.videoKeepEntrance=d.videoKeepEntrance!==false;state.librarySort=d.librarySort;state.sortDirection=d.sortDirection;state.libraryPage=0;onlineLibrary.sort=d.librarySort;onlineLibrary.direction=d.sortDirection;onlineLibrary.page=0;
      exportResolution=d.imageResolution;Object.assign(state,{pictureExportFormat:d.pictureFormat,pictureExportQuality:d.pictureQuality,pictureExportCompression:d.pictureCompression,pictureExportLossless:d.pictureLossless,pictureExportResolution:d.imageResolution,videoResolution:d.videoResolution,videoFps:d.videoFps,videoCodec:d.videoCodec,videoRateMode:d.videoRateMode,videoQuality:d.videoQuality,videoBitrateMbps:d.videoBitrateMbps,videoPreset:d.videoPreset,videoAudio:d.videoAudio,videoLayerEffects:d.videoLayerEffects,videoApplyCurrentState:d.videoCurrentState!==false});
    }
  }
  function expressionChoices(){return config().pictureFaces||config().spineExpressions||[];}
  function expressionScrubber(locked=false){const faces=expressionChoices(),index=Math.max(0,faces.findIndex(f=>f.id===(config().activePictureFace??config().activeSpineExpression??settings().pictureFace??'')));
    return `<div class="expression-scrubber"><button id="facePrevious" class="subtle-button" aria-label="上一个表情" ${locked||index===0?'disabled':''}>‹</button><input id="pictureFaceSlider" aria-label="滑动选择表情" type="range" min="0" max="${Math.max(0,faces.length-1)}" step="1" value="${index}" ${locked||faces.length<2?'disabled':''}><button id="faceNext" class="subtle-button" aria-label="下一个表情" ${locked||index>=faces.length-1?'disabled':''}>›</button><output id="pictureFaceLabel">${esc(faces[index]?.label||'原始表情')} · ${index+1}/${faces.length||1}</output></div>`;
  }
  function outputControls(video=false){const prefix=video?'video':'image',directory=state[prefix+'OutputDirectory']??'',name=state[prefix+'OutputName']??'',fallback=state.defaults?.[video?'videoDirectory':'imageDirectory']||(video?'EXE/root/Video':'EXE/root/Screenshots');
    return group(video?'视频保存位置':'图片保存位置',[
      row('输出目录','留空使用默认；相对目录以 EXE 目录为基准',`<div class="export-path-control"><input id="${prefix}OutputDirectory" class="text-control" value="${esc(directory)}" placeholder="${esc(fallback)}"><button class="subtle-button" data-export-browse="${prefix}">选择…</button></div>`),
      row(currentItem()?.kind==='picture'?'文件 / 文件夹名称':'文件名称',currentItem()?.kind==='picture'?'无需扩展名；留空自动命名。全部表情使用该名称创建文件夹；重名自动编号':'无需扩展名；留空自动命名，重名自动编号',`<input id="${prefix}OutputName" class="text-control" maxlength="120" value="${esc(name)}" placeholder="自动命名">`)
    ])+group('超分画质',superResolutionPanel.exportControls(prefix))+exportBackgroundUi.html(prefix);
  }
  function exportOutput(video=false){const prefix=video?'video':'image';return {...(document.querySelector('#'+prefix+'OutputName')?.namingContext||{}),background:exportBackgroundUi.options(prefix),...superResolutionPanel.exportOptions(prefix),outputDirectory:state[prefix+'OutputDirectory']||'',outputName:state[prefix+'OutputName']||''};}
  function renderPictureExport(){
    const format=state.pictureExportFormat||'png',lossless=state.pictureExportLossless!==false,model=metrics(),busy=state.pictureExportStatus?.busy;
    const native=model?.exportDefault;
    return pageHead('图片导出','保存当前图片，或后台合成全部表情差分。使用 libvips 转换，保持当前图层与图片版本。')+outputControls()+group('格式与尺寸',[
      row('格式','PNG 和 WebP 可保留透明度；JPG 的透明区域使用白色底',select('pictureExportFormat',[['png','PNG'],['webp','WebP'],['jpg','JPG']],format)),
      ...(format==='png'?[row('压缩等级','PNG 始终无损；等级越高通常越慢，不改变像素质量',range('pictureExportCompression',0,9,1,Number(state.pictureExportCompression??6),''))]:format==='webp'?[row('无损','保留合成像素和透明度',toggle('pictureExportLossless',lossless)),...(!lossless?[row('质量','有损编码质量 1–100',range('pictureExportQuality',1,100,1,Number(state.pictureExportQuality)||90,''))]:[])]:[row('质量','JPG 有损编码质量 1–100',range('pictureExportQuality',1,100,1,Number(state.pictureExportQuality)||90,''))]),
      row('分辨率',native?.tiled?'原始尺寸使用分块导出，保留完整像素。固定分辨率表示长边。':'固定分辨率表示长边；原始保留当前画质的输出尺寸。',select('pictureExportResolution',[['native',`原始 ${native?.width||'?'} × ${native?.height||'?'}`],...['4096','3840','3072','2560','2048','1920','1024','768','512'].map(n=>[n,n])],state.pictureExportResolution||'native'))
    ])+group('导出',[
      row('当前图片','包含当前表情、图层透明度和位置调整',`<button id="pictureExportCurrent" class="primary-button" >保存当前图片</button>`),
      row('全部表情差分','每个表情导出一张完整合成图，保存到独立文件夹',`<button id="pictureExportFaces" class="subtle-button" >一键导出全部表情</button>`)
    ])+`<p id="pictureExportStatus" class="setting-desc" role="status">${esc(state.pictureExportStatus?.error||state.pictureExportStatus?.path||state.pictureExportStatus?.progress||'使用所选目录，留空时使用默认输出位置')}</p><button id="pictureExportCancel" class="subtle-button" ${busy?'':'hidden'}>取消全部图片任务</button>`;
  }
  function videoQualityControls(){const nvenc=(state.videoCodec||'hevc_nvenc').endsWith('_nvenc');return [
    row('质量控制','恒定质量按画面复杂程度分配码率；目标码率按指定体积预算编码',select('videoRateMode',[['quality','恒定质量'],['bitrate','目标码率']],state.videoRateMode||'quality')),
    (state.videoRateMode||'quality')==='quality'?row(nvenc?'质量 CQ':'质量 CRF','数值越低越清晰、文件越大；建议16–24，默认20',range('videoQuality',1,51,1,state.videoQuality??20,'')):row('目标码率','单位Mbps；高分辨率复杂画面建议提高码率',range('videoBitrateMbps',1,200,1,state.videoBitrateMbps??20,' Mbps')),
    row('编码预设','高质量预设花更多时间压缩，文件质量还受上方质量值影响',select('videoPreset',[['quality','高质量（较慢）'],['balanced','均衡'],['fast','快速']],state.videoPreset||'quality'))
  ].join('');}
  function videoFramingOptions(){return state.videoFrames?.[currentItem()?.id]||{frameMode:'visible',frameLayer:''};}
  function videoLoopOptions(){return state.videoLoops?.[currentItem()?.id]||{loopRounding:true,posePeriod:0,effectPeriod:0};}
  function currentExportSequence(){let value=($('#videoSequence')?.value||state.videoSequence||status()?.currentMotion||status()?.idlePoseId||'idle').split(',')[0].trim();if(/^#\d+$/.test(value))value=Object.keys(currentItem()?.animationIds||{}).find(id=>currentItem().animationIds[id]===Number(value.slice(1)))||value;return value;}
  function refreshExportSourcePeriods(){const o={...videoLoopOptions()},numeric=[['videoPosePeriod','posePeriod'],['videoEffectPeriod','effectPeriod']];for(const[id,key]of numeric)if($('#'+id))o[key]=Number($('#'+id).value);if($('#videoLoopRounding'))o.loopRounding=$('#videoLoopRounding').checked;for(const kind of ['pose','effect']){const e=$('#video'+(kind==='pose'?'Pose':'Effect')+'SourcePeriod');if(e)e.innerHTML=window.exportSourcePeriod(config().exportTiming,currentExportSequence(),o,$('#videoKeepEntrance')?.checked??state.videoKeepEntrance!==false,kind,esc);}}
  function videoLoopControls(){const o=videoLoopOptions();return currentItem()?.kind==='live2d'?group('循环周期微调',[
    row('修正末帧时长','默认开启：只把比整数秒少不超过1个源帧的周期补至整数，例如23.983→24；仅作用于跳过入场的导出，不改模型',toggle('videoLoopRounding',o.loopRounding!==false)),
    row('姿态周期（秒）','0按自动计算；手动填写后将当前姿态完整动作映射到此周期',`<div class="export-period-input"><input id="videoPosePeriod" class="text-control" type="number" min="0" max="600" step=".001" value="${o.posePeriod||0}"><div id="videoPoseSourcePeriod">${window.exportSourcePeriod(config().exportTiming,currentExportSequence(),o,state.videoKeepEntrance!==false,'pose',esc)}</div></div>`),
    row('特效周期（秒）','0按自动计算；可填24等微调值。没有并行特效时忽略',`<div class="export-period-input"><input id="videoEffectPeriod" class="text-control" type="number" min="0" max="600" step=".001" value="${o.effectPeriod||0}"><div id="videoEffectSourcePeriod">${window.exportSourcePeriod(config().exportTiming,currentExportSequence(),o,state.videoKeepEntrance!==false,'effect',esc)}</div></div>`)
  ]):'';}
  function videoFramingControls(){const f=videoFramingOptions(),p=state.videoPreview?.itemId===currentItem()?.id?state.videoPreview:null;return group('导出画幅与预览',[
    row('自动获取背景','计算并保存网格重合分数或原图非透明像素，选择一个候选作为导出画幅','<button id="openLayerAnalysis" class="subtle-button">背景识别…</button>'),
    row('画幅范围','可见内容会去除透明留白；指定贴图按所选动画中的网格范围裁剪，其他内容超出范围时会被裁掉',select('videoFrameMode',[['visible','可见内容'],['canvas','完整画布'],['layer','指定贴图']],f.frameMode)),
    ...(f.frameMode==='layer'?[row('画幅贴图','Live2D：网格编号（从0开始）或 ArtMesh ID；动态壁纸：贴图槽位名、附件名或完整 ID',`<input id="videoFrameLayer" class="text-control" value="${esc(f.frameLayer)}" placeholder="600 或 ArtMesh21">`)]:[]),
    row('视频预览','使用相同贴图效果和画幅生成首段最多3秒的低分辨率无声预览；最终文件使用上方设置',`<button id="videoPreview" class="subtle-button" ${p?.busy?'disabled':''}>${p?.busy?'正在生成预览…':'生成 / 刷新预览'}</button>`)
  ])+`<div id="videoPreviewResult" class="export-video-preview" ${p?'':'hidden'}>${p?.error?`<p role="alert">${esc(p.error)}</p>`:p?.url?`<p>${p.result.framing?.previewOnly?'预览画幅参考':'最终画幅'}：<strong>${p.result.finalWidth} × ${p.result.finalHeight}</strong> · <span data-i18n-ignore>${esc(p.result.framing.layer?.id||'')}</span></p>${window.exportPreviewNotice(p.result,esc)}<video controls loop muted playsinline preload="metadata" src="${esc(p.url)}"></video><p class="setting-desc">修改参数或图层后，请重新生成预览。</p>`:p?.busy?'<p role="status">正在后台准备预览，可在工具 / 任务查看进度。</p>':''}</div>`;}
  function exportSpineEffects(){return state.exportSpineEffects?.[currentItem()?.id]??(settings().spineEffects!==false);}
  function renderWebWallpaperExport(item) {
    const button = webWallpaperPanel.button(item);
    return button ? group('Web 壁纸', row('导出目标', '支持普通 Web、Lively 和 Wallpaper Engine。', button)) : '';
  }
  function renderSpineExport(item){
    const clips=config().animations||[],active=clips.some(c=>c.id===state.spineVideoAnimation)?state.spineVideoAnimation:clips.some(c=>c.id===status()?.currentMotion)?status().currentMotion:clips[0]?.id,busy=state.runtime?.wallpaperId!==currentItem()?.name||!config().capabilities?.spine,audio=settings().audio?.actionCount>0;
    return pageHead('动态壁纸导出','将当前动态壁纸导出为图片、视频或 Web 壁纸。')+renderWebWallpaperExport(item)+outputControls(true)+group('循环视频',[
      ...(clips.length>1?[row('动画','选择实际骨骼动画',select('spineVideoAnimation',clips.map(a=>[a.id,a.label||a.id]),active))]:[]),
      row('编码器','NVENC 需要对应显卡支持',select('videoCodec',[['libx264','H.264（软件）'],['libx265','HEVC（软件）'],['h264_nvenc','H.264 NVENC'],['hevc_nvenc','HEVC NVENC'],['av1_nvenc','AV1 NVENC']],state.videoCodec||'hevc_nvenc')),
      videoQualityControls(),
      row('帧率','10–90 FPS',range('videoFps',10,90,1,state.videoFps||30,' FPS')),
      row('分辨率','按所选动画的有效画面范围保持比例',select('videoResolution',[['native','原始（尺寸见视频预览）'],...['4096','3840','3072','2560','2048','1920','1024','768','512'].map(x=>[x,x])],state.videoResolution||'1920')),
      row('时长','0 表示一个完整循环；可微调小数秒，指定时长可能截断循环',`<input id="videoDuration" class="text-control" type="number" min="0" max="600" step=".001" value="${state.videoDuration||0}">`),
      row('应用动态特效','控制独立粒子和光效图层，预览使用同一选项',toggle('videoSpineEffects',exportSpineEffects())),
      row('应用当前贴图效果','包含骨骼层和绘制槽位的显隐、透明度调整',toggle('videoLayerEffects',state.videoLayerEffects!==false)),
      ...(audio?[row('语音音轨','包含所选动画已关联的本地语音',toggle('videoAudio',state.videoAudio!==false))]:[]),
    ])+videoFramingControls()+group('开始',[row('导出 MP4','后台渲染，不改变当前壁纸',`<button id="videoExport" class="primary-button" ${busy?'disabled':''}>导出视频</button>`)])+'<button id="openExports" class="subtle-button">打开导出目录</button><button id="showExportTasks" class="subtle-button">查看后台任务</button>'+`<p id="videoStatus" class="setting-desc" role="status">${esc(state.library?.videoProgress||'')}${state.library?.videoPath?' · '+esc(state.library.videoPath):''}</p>${state.library?.videoBusy?'<button id="videoCancel" class="subtle-button">取消全部视频任务</button>':''}${state.library?.videoError?notice(state.library.videoError,'视频导出失败','warn'):''}`+`<details class="spine-screenshot" ${state.spineScreenshotOpen?'open':''}><summary>保存当前帧图片</summary>${outputControls()}${group('当前帧图片',[
      row('分辨率','按当前有效画面范围输出',select('exportResolution',[['native',`原始（${metrics()?.exportDefault?.width||'?'} × ${metrics()?.exportDefault?.height||'?'}）`],...['4096','3840','3072','2560','2048','1920','1024','768','512'].map(x=>[x,x])],exportResolution)),
      row('应用动态特效','控制独立粒子和光效图层',toggle('imageSpineEffects',exportSpineEffects())),
      row('保存当前帧','透明背景 PNG','<button id="capturePng" class="primary-button">保存图片</button>')])}<p id="captureResult" class="setting-desc" role="status"></p></details>`;
  }
  function renderToolsExport() {
    const item = currentItem();
    if (!item) return pageHead('导出', DESCRIPTIONS['tools/export']) + notice('等待角色加载', '添加壁纸');
    if (item.kind === 'picture') return renderPictureExport();
    if (item.kind === 'spine') return renderSpineExport(item);
    const model = metrics();
    const native = model?.exportDefault;
    const edge = native?.textureEdge || 4096;
    const longest = exportResolution==='native' ? edge : exportResolution==='canvas' ? Math.max(model?.originalWidth || 1,model?.originalHeight || 1) : Number(exportResolution);
    const iw=model?.originalWidth || 1, ih=model?.originalHeight || 1;
    const dimensions=model ? `${Math.round(iw*longest/Math.max(iw,ih))} × ${Math.round(ih*longest/Math.max(iw,ih))} 像素` : '等待角色加载';
    const description = item.kind === 'live2d' ? '将当前壁纸导出为图片、视频或 Web 壁纸。' : DESCRIPTIONS['tools/export'];
    return pageHead("导出", description) + renderWebWallpaperExport(item) + `
      ${outputControls()}
      ${group("当前帧图片", [
        row("分辨率", "数值表示输出长边；保持画面比例。原始按模型最大纹理尺寸导出。", select("exportResolution", [['native',`原始（纹理长边 ${edge}）`], ...[4096,3840,3072,2560,2048,1920,1024,768,512].map(n=>[String(n),String(n)]), ['canvas',`模型画布（${iw} × ${ih}）`]], exportResolution)),
        row("输出尺寸", "完整当前帧，保留透明背景，不受窗口缩放和偏移影响", `<span id="exportDimensions" class="chip">${esc(dimensions)}</span>`),
        row("保存 PNG", "", '<button id="capturePng" class="primary-button" type="button">保存图片</button>')
      ])}
      <p id="captureResult" class="setting-desc" role="status"></p>
      ${group("项目", [
        row("项目", "当前加载的本地模型", textField("exportProject", host.wallpaperId || "default"), { disabled: true }),
        row("类型", "Live2D 或动态壁纸", select("exportType", [["live2d", "Live2D"], ["video", "动态壁纸"]], "live2d", true), { disabled: true })
      ])}
      ${outputControls(true)}
      ${group("视频", [
        row('动画序列','输入动画名或 #编号，以英文逗号分隔。留空使用当前动作。',`<input id="videoSequence" class="text-control" value="${esc(state.videoSequence||'')}" placeholder="login,main_1 或 #0,#3">`),
        row('编码器','软件编码兼容性较好；NVENC 需要对应显卡支持',select('videoCodec',[['libx264','H.264（软件）'],['libx265','HEVC（软件）'],['h264_nvenc','H.264 NVENC'],['hevc_nvenc','HEVC NVENC'],['av1_nvenc','AV1 NVENC']],state.videoCodec||'hevc_nvenc')),
        videoQualityControls(),
      row('帧率','10–90 FPS',range('videoFps',10,90,1,state.videoFps||30,' FPS')),
        row('分辨率','数值为长边；比例由下方画幅范围决定',select('videoResolution',[['native','原始'],...['4096','3840','3072','2560','2048','1920','1024','768','512'].map(x=>[x,x])],state.videoResolution||'1920')),
        row('语音音轨','合成已关联的本地动作语音',toggle('videoAudio',state.videoAudio!==false)),
        row('保留姿态入场动画','关闭后跳过入场，同步姿态与特效循环并预热物理摆动；时长0时导出完整共同循环',toggle('videoKeepEntrance',state.videoKeepEntrance!==false)),
        row('应用当前状态','保留当前天气、场景、服饰、表情及交互开关；关闭使用所选姿态的默认交互状态，贴图效果独立控制',toggle('videoApplyCurrentState',state.videoApplyCurrentState!==false)),
        row('应用当前贴图效果','导出当前部件和网格的显隐、透明度调整；关闭使用原始效果',toggle('videoLayerEffects',state.videoLayerEffects!==false)),
        row('每段时长','0 自动包含姿态和并行特效的完整共同循环；可填小数微调，手动时长可能截断循环',`<input id="videoDuration" class="text-control" type="number" min="0" max="600" step=".001" value="${state.videoDuration||0}">`),
      ])}
      ${videoLoopControls()}
      ${videoFramingControls()}
      ${group('开始',[row('开始','后台导出到所选目录，附带同名 JSON 序列信息',`<button id="videoExport" class="primary-button" >导出 MP4</button><button id="videoExportAll" class="subtle-button" >导出全部动画</button>`)])}
      ${group('记录操作序列',`<div class="library-toolbar"><button id="recordStart" class="subtle-button">开始记录</button><button id="recordStop" class="subtle-button">停止记录并填入序列</button><span>${settings().recording?'正在记录…':'未记录'} · ${(settings().recorded||[]).length} 个动作</span></div>`,'记录当前壁纸播放过的动画编号；记录的是动画顺序，不是鼠标轨迹。')}
      <button id="openExports" class="subtle-button">打开导出目录</button><button id="showExportTasks" class="subtle-button">查看后台任务</button>
      <p id="videoStatus" class="setting-desc" role="status">${esc(state.library?.videoProgress||'')}${state.library?.videoPath?' · '+esc(state.library.videoPath):''}</p>
      ${state.library?.videoBusy?'<button id="videoCancel" class="subtle-button">取消全部视频任务</button>':''}
      ${state.library?.videoError?notice(state.library.videoError,'视频导出失败','warn'):''}
    `;
  }

  let terminalTimer;
  const terminalMiB=bytes=>bytes==null?'—':(bytes/1048576).toFixed(1)+' MiB';
  const terminalPercent=value=>value==null?'—':value.toFixed(1)+'%';
  function renderTerminal(){
    return pageHead('终端','查看本机资源与程序进程。')+
      group('本机资源',[
        row('系统 CPU','', '<span class="chip" id="terminalCpu">—</span>'),
        row('物理内存','已用 / 总量','<span class="chip" id="terminalMemory">—</span>'),
        row('专用显存','各显卡专用显存使用量合计','<span class="chip" id="terminalGpu">—</span>')
      ])+
      group('程序进程',`<div class="resource-actions"><button id="terminalRefresh" class="subtle-button" type="button">刷新数据</button><span id="terminalSample" class="setting-desc" role="status"></span></div>
      <div class="terminal-table"><table><thead><tr><th>进程</th><th>PID</th><th>CPU</th><th>工作集内存</th><th>私有内存</th></tr></thead><tbody id="terminalProcesses"></tbody></table></div>`);
  }
  function receiveTerminal(message){
    if(state.menuId!=='tools'||state.tabId!=='terminal')return;
    if(message.error)$('#terminalSample').textContent=message.error;
    else{
      const sample=message.snapshot;
      $('#terminalCpu').textContent=terminalPercent(sample.systemCpu);
      $('#terminalMemory').textContent=sample.totalMemory==null?'—':terminalMiB(sample.totalMemory-sample.availableMemory)+' / '+terminalMiB(sample.totalMemory);
      $('#terminalGpu').textContent=sample.gpuDedicatedBytes==null?AppI18n.translate('当前驱动未提供计数器'):terminalMiB(sample.gpuDedicatedBytes);
      $('#terminalSample').textContent=new Date(sample.at).toLocaleTimeString(AppI18n.language);
      $('#terminalProcesses').innerHTML=sample.processes.map(p=>`<tr><td data-i18n-ignore>${esc(p.name)}</td><td>${p.pid}</td><td>${terminalPercent(p.cpu)}</td><td>${terminalMiB(p.memory)}</td><td>${terminalMiB(p.privateBytes)}</td></tr>`).join('');
    }

  }
  function renderToolsSpecial() {
    if(currentItem()?.kind==='picture')return pageHead('图片工具','调整图片视角或恢复图片图层。')+wallpaperDetailsPanel.html()+group('图片操作',[row('重置视角','恢复缩放与画面位置','<button id="specialResetView" class="subtle-button">重置视角</button>'),row('恢复图层','恢复所有图片图层透明度与偏移','<button id="pictureLayersReset" class="subtle-button">恢复图层</button>')]);
    const current = settings();
    const engine = status();
    return pageHead("特殊", DESCRIPTIONS["tools/special"]) + wallpaperDetailsPanel.html() + `
      ${group("播放控制", [
        row("暂停角色", "停止 Live2D ticker 的模型更新与动作推进", `<button id="specialPause" class="subtle-button" type="button">${current.paused ? "继续" : "暂停"}</button>`),
        row("重置视角", "恢复缩放与位置，不改动当前动画状态", `<button id="specialResetView" class="subtle-button" type="button">重置视角</button>`),
        row("恢复默认姿势", "回到配置中的默认 Scene / Idle", `<button id="specialResetPose" class="subtle-button" type="button">恢复默认</button>`)
      ])}
      ${group("当前状态", [
        row("场景 / Idle", "Runtime 当前保持的节点", `<span class="chip">${esc(engine?.sceneId || "—")} / ${esc(engine?.idlePoseId || "—")}</span>`),
        row("正在播放", "当前活动动作", `<span class="chip">${esc(engine?.activeMotion?.group || engine?.currentMotion || "—")}</span>`)
      ])}
      ${notice("这些操作通过 Runtime 命令执行，不直接操作 Live2D 窗口的界面元素。", "通过 Runtime 执行", "info")}
      <div class="section-heading">诊断</div>
      ${notice("调试日志只写入浏览器控制台、Runtime 日志文件与本页，不再覆盖 Live2D 角色画面。", "日志已移出角色画面", "info")}
      ${group("渲染视图", [
        row("视口尺寸", "WebView2 页面可用区域", `<span class="list-value" id="diagViewport">—</span>`),
        row("Canvas 尺寸", "CSS 像素尺寸", `<span class="list-value" id="diagCanvas">—</span>`),
        row("设备像素比", "Windows DPI 缩放", `<span class="list-value" id="diagDpr">—</span>`),
        row("渲染后端", "PixiJS renderer", `<span class="list-value" id="diagRenderer">—</span>`),
        row("模型布局", "当前模型边界与画布占比", `<span class="list-value" id="diagModel">—</span>`)
      ])}
      <section class="settings-group">
        <div class="group-head">
          <h2>调试日志</h2>
          <p>Live2D 页面不再渲染日志面板。此处保留实时日志、级别筛选与清理入口。</p>
        </div>
        <div class="log-toolbar">
          <div class="segmented" id="logFilters">
            <button type="button" data-log-filter="all">全部</button>
            <button type="button" data-log-filter="info">信息</button>
            <button type="button" data-log-filter="warn">警告</button>
            <button type="button" data-log-filter="error">错误</button>
          </div>
          <div class="log-toolbar-actions">
            <span class="chip" id="logCount">0 条</span>
            <button id="clearLogs" class="danger-button" type="button">清空</button>
          </div>
        </div>
        <div id="logList" class="log-list"></div>
        <div class="log-path">日志文件：${esc(state.logFile || "将在此处显示")}</div>
      </section>
    `;
  }

  function renderSettingsShortcuts() {
    const o=state.library?.shortcuts||{enabled:false,commands:['pause','screenshot','settings']};
    return pageHead('快捷键','全局快捷键在窗口未聚焦时也可使用。冲突时显示占用提示。')+group('全局快捷键',[
      row('开启全局快捷键','默认关闭',toggle('globalShortcuts',o.enabled)),
      ...[['pause','暂停 / 继续','Ctrl + Alt + P'],['screenshot','保存当前帧','Ctrl + Alt + S'],['settings','打开设置','Ctrl + Alt + O']].map(([key,label,chord])=>row(label,chord,toggle('shortcut-'+key,o.commands.includes(key))))
    ])+(o.errors||[]).map(error=>notice(error,'快捷键冲突','warn')).join('')+group('窗口内快捷键',[row('打开设置','F10 / Ctrl+,',''),row('交互指导','G',''),row('暂停 / 继续','Space','')]);
  }
  let subtitleFontDraft;
  function renderSettingsFonts() {
    const fonts=[...(host.fonts||['Microsoft YaHei UI','Segoe UI','Arial']).map(name=>[name,name]),...(state.customFonts||host.customFonts||[]).map(f=>[f.family,f.name+' · 自定义'])];
    const kind=currentItem()?.kind||'live2d';
    const subtitleFont=subtitleFontDraft||settings().subtitles?.font||state.defaults?.views?.[kind]?.subtitleFont||'Microsoft YaHei UI';
    if(!fonts.some(([name])=>name===subtitleFont))fonts.push([subtitleFont,subtitleFont]);
    return pageHead('字体','设置界面字体与角色字幕字体。')+group('字体',[
      row('界面字体大小','100%–500%，即时调整文字大小',range('uiFontPercent',100,500,1,state.defaults?.uiFontPercent??100,'%')),
      row('程序界面字体','保存在本机',select('uiFont',fonts,localStorage.getItem('alw.uiFont')||'Microsoft YaHei UI')),
      row('字幕字体','保存后应用于所有壁纸',select('subtitleFont',fonts,subtitleFont))
    ])+group('自定义字体',row('字体路径','支持TTF、OTF、WOFF、WOFF2；导入后复制到便携root/fonts',`<input id="fontFilePath" class="text-control" placeholder="输入字体路径"><button id="fontImportPath" class="subtle-button">导入路径</button><button id="fontBrowse" class="subtle-button">选择字体文件…</button>`))+group('字体预览','<p class="font-preview-sample" data-i18n-ignore>碧蓝航线 · 壁纸角色 · 青鸟华光简行楷<br>AzurLane Wallpaper 0123456789</p>')+'<div class="resource-actions"><button id="saveFonts" class="primary-button">保存当前配置</button><button id="resetFonts" class="subtle-button">恢复默认字体</button></div>';
  }
  function renderSettingsLanguage(){return pageHead('语言','选择界面语言。资源名称和用户备注保持原文。')+group('界面语言',row('语言','语言文件仅包含界面翻译；作者、版本与更新地址来自固定信息配置',select('langSelect',[['zh-CN','简体中文'],['en','English'],['ja','日本語']],state.lang==='zh'?'zh-CN':state.lang)));}
  function updateHistoryEntries(entries,version,query){
    const language=state.lang==='zh'?'zh-CN':state.lang;
    const search=text=>text.normalize('NFKC').toLocaleLowerCase(language);
    const keywords=search(query).trim().split(/\s+/).filter(Boolean);
    const labels={
      'zh-CN':{added:'新增',optimized:'优化',improved:'优化',fixed:'修复'},
      en:{added:'Added',optimized:'Optimized',improved:'Improved',fixed:'Fixed'},
      ja:{added:'追加',optimized:'改善',improved:'改善',fixed:'修正'}
    };
    const scoped=version==='all'?entries:entries.filter(entry=>entry.version===version);
    const results=scoped.map(entry=>{
      const translated=entry.changes?.[language];
      const changes=translated?.length?translated:entry.changes?.['zh-CN']||[];
      const names=labels[translated?.length?language:'zh-CN']||labels['zh-CN'];
      const matching=changes.filter(line=>{
        const description=typeof line==='string'?line:line.text;
        const text=search((names[line.type||'added']||'')+' '+(description||''));
        return keywords.every(word=>text.includes(word));
      });
      if(!matching.length)return '';
      return `<section class="settings-group" data-i18n-ignore><header class="group-head"><h2>V${esc(entry.version)} <small>${esc(entry.date)}</small></h2></header><ul class="history-changes">${matching.map(line=>{
        const type=names[line.type||'added']||'';
        return `<li>${type?`<span class="history-type">${type}</span>`:''}${esc(typeof line==='string'?line:line.text)}</li>`;
      }).join('')}</ul></section>`;
    }).join('');
    return results||`<p class="setting-desc" role="status" data-i18n-ignore>${esc(AppI18n.translate(keywords.length?'未找到匹配的更新条目':'暂无更新日志'))}</p>`;
  }

  function renderUpdateHistory(){
    const heading=pageHead('更新日志','按版本查看功能更新和修复记录。');
    const entries=state.updateHistory?.entries||[];
    if(!entries.length)return heading+'<p class="setting-desc" role="status">暂无更新日志</p>';
    const current=entries.find(entry=>entry.version===state.historyVersion)||entries[0];
    const selected=state.historyVersion==='all'?'all':current.version;
    const versions=[...entries.map(entry=>[entry.version,`V${entry.version} · ${entry.date}`]),['all','全部版本']];
    return heading+`<div class="resource-actions">
      <label for="historyVersion">查看版本</label>${select('historyVersion',versions,selected)}
      <input type="search" id="historySearch" class="text-control" value="${esc(state.historyQuery)}" placeholder="搜索更新条目" aria-label="搜索更新条目">
      </div>
      <div id="historyEntries">${updateHistoryEntries(entries,selected,state.historyQuery)}</div>`;
  }


  function renderAbout(){const p=state.productInformation||{},locale=state.lang==='zh'?'zh-CN':state.lang,a=p.about?.[locale]||p.about?.['zh-CN']||{};return `<section data-i18n-ignore><header class="page-head"><h1>${esc(a.title||'关于')}</h1><p>${esc(a.description||'')}</p></header>${group(p.productName||'AzurLane Wallpaper',[
    row(a.authorLabel||'作者','',`<span class="chip">${esc(p.author||'')}</span>`),row(a.versionLabel||'当前版本','',`<span class="chip">${esc(p.version||host.version)}</span>`),
    row('Telegram',esc(p.updateUrl||''),`<button id="aboutUpdates" class="primary-button">${esc(a.updates||'获取更新')}</button>`),
    row('GitHub',esc(p.githubUrl||''),`<button id="aboutGithub" class="subtle-button">${esc(a.githubProject||'项目主页')}</button><button id="aboutGithubReleases" class="primary-button">${esc(a.githubUpdates||'GitHub 更新')}</button>`)
  ])}</section>`;}

  function renderContent() {
    const key = `${state.menuId}/${state.tabId}`;
    const renderers = {
      "wallpaper/owned": renderWallpaperOwned,
      "wallpaper/current":renderCurrentWallpaper,
      "wallpaper/favorites": renderLibrary,
      "wallpaper/add": renderWallpaperAdd,
      "wallpaper/all": renderWallpaperAll,
      "wallpaper/stats":wallpaperToolsPanel.statistics,
      "wallpaper/downloads": ()=>onlineLibrary.html(true),
      "animation/nodes": renderAnimationNodes,
      "animation/single": renderAnimationSingle,
      "animation/basic": renderAnimationBasic,
      "screen/screen": renderScreen,
      "screen/background": renderBackground,
      "audio/basic": renderAudioBasic,
      "audio/playback": renderAudioPlayback,
      "audio/subtitle": renderAudioSubtitle,
      "texture/adjust": renderTexture,
      "texture/groups": ()=>layerGroups.render(),
      "texture/background":()=>analysisPanel.html(),
      "tools/export": renderToolsExport,
      "tools/superResolution": superResolutionPanel.tools,
      "tools/audio":()=>audioToolsPanel.html()+managedMerge.html('voice'),
      "tools/wallpaper":()=>wallpaperToolsPanel.html()+managedMerge.html('wallpaper'),
      "tools/tasks":taskPanels.html,
      "tools/special": renderToolsSpecial,
      "tools/variables": variablesPanel.html,
      "tools/terminal": renderTerminal,
      "settings/defaults": preferencesPanel.defaults,
      "settings/resources": ()=>preferencesPanel.resources()+updatePanel.resources(),
      "settings/external": ()=>externalProgramsPanel.html()+superResolutionPanel.external(),
      "settings/performance":taskPanels.performance,
      "settings/assistance":taskNotifications.html,
      "settings/personalization":()=>appIconPanel.html()+personalization.html()+cursorPanel.html(),
      "animation/flow":flowPanel.render,
      "texture/blackMasks":blackMaskPanel.render,
      "settings/naming":namingPanel.html,
      "settings/shortcuts": renderSettingsShortcuts,
      "settings/fonts": renderSettingsFonts,
      "settings/language": renderSettingsLanguage,
      "settings/history": renderUpdateHistory,
      "settings/about":()=>renderAbout()+updatePanel.about()
    };
    const render = renderers[key];
    $("#content").innerHTML = render
      ? render()
      : pageHead(L(currentTab().label), "页面骨架已建立，具体功能待接入。");
    if(key==='tools/export')window.installExportSections($('#content'),currentItem()?.kind||'live2d');
    if(key==='tools/superResolution')window.installExportSections($('#content'),'superResolution');
    bindPageControls();pickingPanel.bind();defaultContext.decorate();analysisPanel.sync();analysisPanel.bind();audioToolsPanel.bind();audioToolsPanel.bindMusic();managedMerge.bind();
    document.querySelectorAll('#content input[type="range"]').forEach(syncRangeValue);
    onlineLibrary.bind();LibraryUi.installSearchClear();
    scanForInteractionSort();
    observeThumbnails();
    $('#pictureVariant')?.addEventListener('change',e=>send('picture.variant',e.target.value));
    $('#pictureFace')?.addEventListener('change',e=>send('picture.face',e.target.value));
    if (key === "tools/special") {
      wallpaperDetailsPanel.bind();
      updateDiagnostics();
      renderLogList();
    }
    if (key === 'tools/variables') {
      variablesPanel.sync();
      send('variable.index.state');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Controls                                                            */
  /* ------------------------------------------------------------------ */

  function bindToggle(id, command) {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener("change", () => send(command, input.checked));
  }

  function syncRangeValue(input){
    if(!(input instanceof HTMLInputElement)||input.type!=='range')return;
    const min=Number(input.min),max=Number(input.max),value=Number(input.value),percent=max>min?(value-min)/(max-min)*100:0;
    input.style.setProperty('--p',Math.max(0,Math.min(100,percent))+'%');
    const output=document.getElementById(input.dataset.rangeOutput||input.id+'Value');if(!output)return;
    const scale=Number(input.dataset.rangeScale||1),step=String(input.step||'1'),decimals=Number(input.dataset.rangeDecimals??(step.includes('.')?step.split('.')[1].length:0));
    output.textContent=number(value*scale,decimals)+(input.dataset.rangeUnit||'');
  }
  document.addEventListener('pointerdown',event=>{state.pointerDown=true;if(event.target.matches?.('input[type=range]'))state.activeRange=event.target;},true);window.addEventListener('pointerup',()=>{state.activeRange=null;state.pointerDown=false;},true);
  document.addEventListener('input',event=>syncRangeValue(event.target),true);
  document.addEventListener('change',event=>syncRangeValue(event.target),true);

  function bindRange(id, command, unit = "", transform = (value) => value) {
    const input = document.getElementById(id);if(!input)return;
    input.addEventListener('change',()=>send(command,transform(Number(input.value))));
  }

  function bindSelect(id, command) {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener("change", () => send(command, input.value));
  }

  function bindPageControls() {
    $('#openWebWallpaper')?.addEventListener('click',()=>webWallpaperPanel.open(currentItem()));
    bindMotionProgress();
    $('#aboutUpdates')?.addEventListener('click',()=>send('host.openUpdates'));
    $('#aboutGithub')?.addEventListener('click',()=>send('host.openGithub'));
    $('#aboutGithubReleases')?.addEventListener('click',()=>send('host.openGithubReleases'));
    updatePanel.bind();
    const historyVersion=$('#historyVersion');
    const historySearch=$('#historySearch');
    if(historyVersion&&historySearch){
      const update=()=>{
        state.historyVersion=historyVersion.value;
        state.historyQuery=historySearch.value;
        $('#historyEntries').innerHTML=updateHistoryEntries(state.updateHistory.entries,state.historyVersion,state.historyQuery);
      };
      historyVersion.addEventListener('change',update);
      historySearch.addEventListener('input',update);
    }

    $('.spine-screenshot')?.addEventListener('toggle',e=>{if(e.target.isConnected)state.spineScreenshotOpen=e.target.open;});
    for(const [id,key]of [['backgroundMode','mode'],['backgroundColor','color'],['backgroundColor2','color2']])$('#'+id)?.addEventListener('change',e=>{const item=currentItem(),value={[key]:e.target.value};if(key==='mode'&&e.target.value.startsWith('wallpaper-')){value.colors=item?.palette?.colors||['#263449','#65758c'];value.image=item?.thumbnailUrl;value.blur=Number($('#sceneBlur')?.value||24);value.brightness=Number($('#sceneBrightness')?.value||.35);if(!item?.hasThumbnail)send('library.thumbnail.request',{ids:[item.id],automatic:true});if(!item?.palette)send('palette.compute',{ids:[item.id],force:false});}send(id==='backgroundMode'&&e.target.value==='palette'?'background.palette':'set.background',value);if(id==='backgroundMode'){state.runtime.settings.background={...settings().background,...value};renderAll(true);}});for(const[id,key]of [['sceneBlur','blur'],['sceneBrightness','brightness']])$('#'+id)?.addEventListener('input',e=>send('set.background',{[key]:Number(e.target.value)}));
    $('#backgroundPalette')?.addEventListener('click',()=>send('background.palette'));
    $('#backgroundChecker')?.addEventListener('click',()=>send('set.background',{mode:'checker',color:'#b8c2ce',color2:'#778494'}));$('#backgroundLight')?.addEventListener('click',()=>send('set.background',{mode:'solid',color:'#e4e9ef'}));
    if(state.menuId==='animation'&&state.tabId==='flow')flowPanel.bind();
    blackMaskPanel.bind();
    preferencesPanel.bind();wallpaperToolsPanel.bind();taskPanels.bind();taskNotifications.bind();personalization.bind();cursorPanel.bind();namingPanel.bind();exportBackgroundUi.bind('image');exportBackgroundUi.bind('video');
    appIconPanel.bind();
    WallpaperPolicy.bindDisplay('local',state.libraryFilters,()=>{state.libraryPage=0;renderAll(true)});
    document.querySelectorAll('[data-library-random]').forEach(c=>c.onchange=()=>{state.randomScope??={groups:true,items:true};state.randomScope[c.dataset.libraryRandom]=c.checked;renderAll(true)});
    externalProgramsPanel.bind();
    superResolutionPanel.bind();
    for(const prefix of ['image','video'])for(const field of ['OutputDirectory','OutputName'])$('#'+prefix+field)?.addEventListener('input',e=>state[prefix+field]=e.target.value);
    document.querySelectorAll('[data-export-browse]').forEach(b=>b.onclick=()=>send('export.browse',b.dataset.exportBrowse));
    const faceSlider=$('#pictureFaceSlider');if(faceSlider){
      const faces=expressionChoices(),itemId=currentItem()?.id,command=config().capabilities?.spine?'spine.expression':'picture.face';let timer=null;
      const choose=final=>{const i=Number(faceSlider.value),f=faces[i];if(!f)return;$('#pictureFaceLabel').textContent=f.label+' · '+(i+1)+'/'+faces.length;$('#facePrevious').disabled=i===0;$('#faceNext').disabled=i===faces.length-1;clearTimeout(timer);const commit=()=>{if(currentItem()?.id===itemId)send(command,f.id);};if(final)commit();else timer=setTimeout(commit,70);};
      faceSlider.oninput=()=>choose(false);faceSlider.onchange=()=>choose(true);
      $('#facePrevious').onclick=()=>{faceSlider.value=Number(faceSlider.value)-1;choose(true);};$('#faceNext').onclick=()=>{faceSlider.value=Number(faceSlider.value)+1;choose(true);};
    }
    if(currentItem()?.kind==='picture'&&state.menuId==='texture')picturePanel.bind();
    if(currentItem()?.kind==='spine'&&state.menuId==='texture'&&state.tabId==='adjust')spinePanel.bind();
    for(const id of ['pictureExportFormat','pictureExportResolution','pictureExportQuality','pictureExportCompression','pictureExportLossless'])$('#'+id)?.addEventListener('change',e=>{state[id]=e.target.type==='checkbox'?e.target.checked:e.target.value;renderAll(true);});
    function exportPicture(allFaces){send('export.picture',{format:state.pictureExportFormat||'png',quality:Number(state.pictureExportQuality)||90,compression:Number(state.pictureExportCompression??6),lossless:state.pictureExportLossless!==false,resolution:state.pictureExportResolution||'native',allFaces,...exportOutput()});}
    $('#pictureExportCurrent')?.addEventListener('click',()=>exportPicture(false));$('#pictureExportFaces')?.addEventListener('click',()=>exportPicture(true));$('#pictureExportCancel')?.addEventListener('click',()=>send('export.picture.cancel'));
    $('#magnificationInterpolation')?.addEventListener('change',e=>send('set.magnificationInterpolation',e.target.checked));
    $('#spineBoundsMode')?.addEventListener('change',e=>send('set.spineBoundsMode',e.target.value));
    $('#spineEffects')?.addEventListener('change',e=>send('set.spineEffects',e.target.checked));
    $('#spineRemeasure')?.addEventListener('click',()=>send('spine.remeasure'));
    for(const id of ['videoRateMode','videoPreset','videoQuality','videoBitrateMbps'])$('#'+id)?.addEventListener('change',e=>{state[id]=['videoQuality','videoBitrateMbps'].includes(id)?Number(e.target.value):e.target.value;if(id==='videoRateMode')renderAll(true);});
    $('#spineVideoAnimation')?.addEventListener('change',e=>{state.spineVideoAnimation=e.target.value;renderAll(true);});
    for(const id of ['videoSequence','videoCodec','videoFps','videoResolution','videoDuration'])$('#'+id)?.addEventListener('change',e=>{state[id]=['videoFps','videoDuration'].includes(id)?Number(e.target.value):e.target.value;if(id==='videoCodec')renderAll(true);});
    for(const id of ['videoFrameMode','videoFrameLayer'])$('#'+id)?.addEventListener('change',e=>{state.videoFrames??={};state.videoFrames[currentItem().id]={...videoFramingOptions(),[id==='videoFrameMode'?'frameMode':'frameLayer']:e.target.value};state.videoPreview=null;renderAll(true);});
    for(const[id,key]of [['videoLoopRounding','loopRounding'],['videoPosePeriod','posePeriod'],['videoEffectPeriod','effectPeriod']])$('#'+id)?.addEventListener('change',e=>{state.videoLoops??={};state.videoLoops[currentItem().id]={...videoLoopOptions(),[key]:key==='loopRounding'?e.target.checked:Number(e.target.value)};state.videoPreview=null;});
    for(const id of ['videoLoopRounding','videoPosePeriod','videoEffectPeriod','videoKeepEntrance','videoSequence'])$('#'+id)?.addEventListener('input',refreshExportSourcePeriods);
    function exportVideo(all=false,preview=false){
      if(!preview&&document.querySelector('#videoOutputName')&&!document.querySelector('#videoOutputName').reportValidity())return;
      if(state.runtime?.wallpaperId!==currentItem()?.name){showToast('等待角色加载');return;}
      const animations=config().animations||[],ids=currentItem()?.animationIds||{};
      let sequence=currentItem()?.kind==='spine'?[animations.some(a=>a.id===state.spineVideoAnimation)?state.spineVideoAnimation:animations.some(a=>a.id===status()?.currentMotion)?status().currentMotion:animations[0]?.id]:all?animations.map(a=>a.id):(state.videoSequence||status()?.currentMotion||'idle').split(',').map(x=>x.trim()).filter(Boolean);
      sequence=sequence.map(value=>/^#\d+$/.test(value)?Object.keys(ids).find(id=>ids[id]===Number(value.slice(1))):value);
      if(sequence.some(value=>!animations.some(a=>a.id===value))){showToast('动画名称或编号无效');return;}
      const value={...exportOutput(true),sequence,rateMode:state.videoRateMode||'quality',quality:state.videoQuality??20,bitrateMbps:state.videoBitrateMbps??20,preset:state.videoPreset||'quality',applyLayerEffects:state.videoLayerEffects!==false,keepEntrance:state.videoKeepEntrance!==false,audio:state.videoAudio!==false&&(currentItem()?.kind!=='spine'||settings().audio?.actionCount>0),codec:state.videoCodec||'hevc_nvenc',fps:state.videoFps||30,resolution:state.videoResolution||'1920'};
      Object.assign(value,videoFramingOptions());
      if(currentItem()?.kind==='spine')value.applySpineEffects=exportSpineEffects();
      if(currentItem()?.kind==='live2d')Object.assign(value,videoLoopOptions());
      if(currentItem()?.kind==='live2d')value.applyCurrentState=state.videoApplyCurrentState!==false;
      if(!Number.isFinite(state.videoDuration??0)||state.videoDuration<0||state.videoDuration>600){showToast('导出时长必须为0–600秒');return;}
      if(currentItem()?.kind==='live2d'&&[value.posePeriod,value.effectPeriod].some(v=>!Number.isFinite(v)||v<0||v>600||v>0&&v<.001)){showToast('微调周期必须为0或0.001–600秒');return;}
      if(value.frameMode==='layer'&&!value.frameLayer.trim()){showToast('请输入用于画幅的贴图名称或编号');return;}
      if(state.videoDuration>0)value.duration=state.videoDuration;
      if(preview){value.request=crypto.randomUUID();state.videoPreview={request:value.request,itemId:currentItem().id,busy:true};send('export.preview',value);renderAll(true);}
      else send('export.video',value);
    }
    for(const id of ['videoSpineEffects','imageSpineEffects'])$('#'+id)?.addEventListener('change',e=>{
      state.exportSpineEffects??={};state.exportSpineEffects[currentItem().id]=e.target.checked;
      state.videoPreview=null;renderAll(true);
    });
    $('#videoKeepEntrance')?.addEventListener('change',e=>state.videoKeepEntrance=e.target.checked);
    $('#videoApplyCurrentState')?.addEventListener('change',e=>{state.videoApplyCurrentState=e.target.checked;state.videoPreview=null;});
    $('#videoExport')?.addEventListener('click',()=>exportVideo());
    $('#videoExportAll')?.addEventListener('click',()=>exportVideo(true));
    $('#videoPreview')?.addEventListener('click',()=>exportVideo(false,true));
    $('#showExportTasks')?.addEventListener('click',()=>{state.menuId='tools';state.tabId='tasks';renderAll(true);send('tasks.state')});
    $('#openExports')?.addEventListener('click',()=>send('host.openExports'));
    $('#videoCancel')?.addEventListener('click',()=>send('export.video.cancel'));
    for(const id of ['globalShortcuts','shortcut-pause','shortcut-screenshot','shortcut-settings'])$('#'+id)?.addEventListener('change',()=>send('host.shortcuts',{enabled:$('#globalShortcuts').checked,commands:['pause','screenshot','settings'].filter(key=>$('#shortcut-'+key).checked)}));
    if(currentItem()?.kind==='live2d'&&state.menuId==='texture'&&state.tabId==='adjust')layerBrowser.bind();else{layerBrowser.leave();if(['live2d','spine'].includes(currentItem()?.kind)&&state.menuId==='texture'&&state.tabId==='groups')layerGroups.bind();}
    $('#videoLayerEffects')?.addEventListener('change',e=>{state.videoLayerEffects=e.target.checked;localStorage.setItem('alw.video.applyLayerEffects',String(e.target.checked));});
    $('#videoAudio')?.addEventListener('change',e=>state.videoAudio=e.target.checked);
    $('#recordStart')?.addEventListener('click',()=>send('record.start'));
    $('#recordStop')?.addEventListener('click',()=>{send('record.stop');state.videoSequence=(settings().recorded||[]).join(',');renderAll(true);});
    $('#openBgmTools')?.addEventListener('click',()=>{state.menuId='tools';state.tabId='audio';renderAll(true,{resetScroll:true});});
    $('#musicFile')?.addEventListener('change',e=>send('set.music',{file:e.target.value==='__default__'?null:e.target.value}));
    $('#musicVolume')?.addEventListener('change',e=>send('set.music',{volume:Number(e.target.value)/100}));
    $('#voiceEnabled')?.addEventListener('change',e=>send('set.voiceEnabled',e.target.checked));
    $('#dynamicVariant')?.addEventListener('change',event=>send('library.variant',event.target.value));
    $('#libraryImport')?.addEventListener('click',()=>send('library.import'));
    $('#libraryImportPath')?.addEventListener('click',()=>{const path=$('#importPath').value.trim();if(path)send('library.import',path);});
    $('#cancelThumbnails')?.addEventListener('click',()=>{state.thumbnailAutoPaused=true;thumbnailRequests.clear();clearTimeout(thumbnailTimer);send('library.thumbnails.cancel');});
    $('#libraryThumbnails')?.addEventListener('click',()=>{state.thumbnailAutoPaused=false;state.previewMode='actual';state.previewOverrides={};send('preview.mode','actual');send('library.thumbnails');renderAll(true);});
    bindResourceActions($('#content'));favoritesPanel.bind();
    if(state.menuId==='wallpaper'&&state.tabId==='current')LibraryUi.bindPager('related',relatedPage,Number($('#relatedJump')?.max)||1,n=>{relatedPage=n;renderAll(true)});
    window.LibraryUi.bindFilters('local',state.libraryFilters,()=>{state.libraryPage=0;renderAll(true);});
    if(state.menuId==='wallpaper'&&['owned','favorites'].includes(state.tabId)){const count=Number($('#libraryJump')?.max)||1;for(const prefix of ['library','libraryTop'])window.LibraryUi.bindPager(prefix,state.libraryPage,count,n=>{state.libraryPage=n;renderAll(true,{resetScroll:true});});}
    document.querySelectorAll('[data-audio-play]').forEach(button=>button.addEventListener('click',()=>send('audio.play',button.dataset.audioPlay)));
    document.querySelectorAll('[data-audio-text]').forEach(button=>button.onclick=()=>{const line=settings().audio?.entries?.find(e=>e.file===button.dataset.audioText);if(!line)return;const dialog=document.createElement('dialog');dialog.className='audio-dialog';const texts=Object.entries(line.texts||{}).filter(([,text])=>typeof text==='string'&&text.trim());dialog.innerHTML=`<header><h2>台词</h2><button class="subtle-button" data-close>关闭</button></header><strong data-i18n-ignore>${esc(line.name)}</strong>${texts.length?texts.map(([language,text])=>`<h3>${esc(language)}</h3><p data-i18n-ignore>${esc(text)}</p>`).join(''):'<p>当前音频没有可用台词，可下载字幕资料后重试。</p>'}`;document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();});
    $('#audioStop')?.addEventListener('click',()=>send('audio.stop'));
    document.querySelectorAll('[data-animation-id]').forEach(button=>button.addEventListener('contextmenu',event=>{event.preventDefault();showAnimationMenu(event,button.dataset.animationId);}));
    $('#libraryBrowse')?.addEventListener('click',()=>send('library.add'));
    $('#libraryAdd')?.addEventListener('click',()=>{const path=$('#libraryPath').value.trim();if(path)send('library.add',path);});
    $('#libraryScan')?.addEventListener('click',()=>send('library.scan'));
    $('#libraryRepairIndex')?.addEventListener('click',()=>send('library.repairIndex'));
    $('#librarySearch')?.setAttribute('placeholder','搜索角色、皮肤、资源名、ID或备注');
    $('#librarySearch')?.addEventListener('change',event=>{state.libraryQuery=event.target.value;state.libraryPage=0;renderAll(true);});

    $('#librarySortDirection')?.addEventListener('click',()=>{state.sortDirection=state.sortDirection==='asc'?'desc':'asc';localStorage.setItem('alw.library.sortDirection',state.sortDirection);state.libraryPage=0;renderAll(true);});
    $('#libraryShuffle')?.addEventListener('click',()=>{state.randomRanks=null;state.libraryPage=0;renderAll(true);});
    $('#librarySort')?.addEventListener('change',event=>{const value=event.target.value;if(state.tabId==='favorites'){state.favoriteSort=value;localStorage.setItem('alw.favorites.sort',value);}else{state.librarySort=value;localStorage.setItem('alw.library.sort',value);}state.libraryPage=0;renderAll(true);});



    document.querySelectorAll('[data-library-remove]').forEach(b=>b.addEventListener('click',()=>send('library.remove',b.dataset.libraryRemove)));


    document.querySelectorAll('[data-animation-pose]').forEach(button => button.addEventListener('click', () => send('animation.pose', button.dataset.animationPose)));
    document.querySelectorAll('[data-animation-play]').forEach(button => button.addEventListener('click', () => send('animation.play', button.dataset.animationPlay)));
    document.getElementById("capturePng")?.addEventListener("click", () => {
      if(!document.querySelector('#imageOutputName')?.reportValidity())return;const options={resolution:exportResolution,...exportOutput()};if(currentItem()?.kind==='spine'){
        options.applySpineEffects=exportSpineEffects();
        if(options.superResolution||options.outputUpscale)send("export.picture",{...options,format:"png"});
        else send("export.screenshot",options);
      }else if(options.superResolution||options.outputUpscale)send("export.picture",{...options,format:"png"});
      else send("export.screenshot",options);
      const result = document.getElementById("captureResult");
      if (result) result.textContent = "正在保存…";
    });
    document.getElementById('exportResolution')?.addEventListener('change', event => {
      exportResolution=event.target.value;
      localStorage.setItem('alw.export.resolution',exportResolution);
      renderAll(true);
    });
    document.getElementById("wallOpen")?.addEventListener("click", () => postHost({ type: "host.openLive2D" }));
    document.getElementById("wallRefresh")?.addEventListener("click", () => {
      send("request.status");
      postHost({ type: "host.requestState" });
      showToast("已请求 Runtime 状态");
    });

    bindToggle("chkGuide", "set.guide");
    bindToggle("chkOptimizeGuide", "set.optimizeGuide");
    bindToggle("chkInactive", "set.inactive");
    bindToggle("chkFollow", "set.mouseFollow");
    bindToggle("chkClick", "set.click");
    if($('#terminalRefresh')){
      $('#terminalRefresh').onclick=()=>send('terminal.snapshot');
      clearInterval(terminalTimer);
      terminalTimer=setInterval(()=>send('terminal.snapshot'),2000);
      send('terminal.snapshot');
    }
    $('#enableSpineClick')?.addEventListener('click',()=>send('set.click',true));
    bindToggle("chkCensored", "set.censored");
    bindToggle("chkAuto", "set.idleChatter");
    $('#autoPoses')?.addEventListener('change',e=>send('set.autoPoses',{enabled:e.target.checked}));
    $('#autoPoseInterval')?.addEventListener('change',e=>send('set.autoPoses',{interval:Number(e.target.value)}));
    bindRange('playbackSpeed','set.playbackSpeed','×');
    bindRange('idleInterval','set.idleInterval',' 秒');
    $('#chkSubtitle')?.addEventListener('change',e=>send('set.subtitles',{enabled:e.target.checked}));
    const subtitleFields={subtitleLanguage:'language',subtitleSize:'size',subtitleX:'x',subtitleY:'y',subtitleOpacity:'opacity',subtitleColor:'color',subtitleBackground:'background',subtitleBackgroundOpacity:'backgroundOpacity'};
    for(const [id,key] of Object.entries(subtitleFields))$('#'+id)?.addEventListener('change',e=>{send('set.subtitles',{[key]:['language','color','background','font'].includes(key)?e.target.value:Number(e.target.value)});if(key==='language'&&!(settings().audio?.subtitleLanguages||[]).includes(e.target.value)&&currentItem())onlineLibrary.supplement(currentItem(),{voice:false,languages:[e.target.value]});});
    $('#voiceVariant')?.addEventListener('change',e=>send('set.voiceVariant',e.target.value));
    $('#downloadCurrentVoice')?.addEventListener('click',()=>{if(currentItem())onlineLibrary.supplement(currentItem());});
    $('#downloadCurrentSubtitles')?.addEventListener('click',()=>{if(currentItem())onlineLibrary.supplement(currentItem(),{voice:false,languages:['CN','JP','EN']});});
    $('#fontBrowse')?.addEventListener('click',()=>send('fonts.import',''));$('#fontImportPath')?.addEventListener('click',()=>send('fonts.import',$('#fontFilePath').value));
    $('#uiFont')?.addEventListener('change',async e=>{const value=e.target.value,custom=(state.customFonts||host.customFonts||[]).find(f=>f.family===value);if(custom){const {loadCustomFonts}=await import('./js/custom-fonts.js');const result=await loadCustomFonts([custom]);if(result.failed.length){showToast('字体加载失败：'+result.failed[0].error);return;}}applyUiFont(value);localStorage.setItem('alw.uiFont',value);});
    $('#uiFontPercent')?.addEventListener('input',e=>{setUiFontPercent(Number(e.target.value));});$('#uiFontPercent')?.addEventListener('change',e=>send('defaults.quick',{path:['uiFontPercent'],value:Number(e.target.value)}));
    $('#subtitleFont')?.addEventListener('change',e=>{subtitleFontDraft=e.target.value;});
    $('#saveFonts')?.addEventListener('click',()=>send('fonts.save',{
      family:localStorage.getItem('alw.uiFont')||'',percent:Number($('#uiFontPercent').value),subtitleFont:$('#subtitleFont').value
    }));
    $('#resetFonts')?.addEventListener('click',()=>{
      localStorage.removeItem('alw.uiFont');applyUiFont('');
      send('fonts.save',{family:'',percent:100,subtitleFont:'Microsoft YaHei UI'});
    });

    bindRange('offsetPercentX','set.offsetPercent','%',value=>({x:value}));
    bindRange('offsetPercentY','set.offsetPercent','%',value=>({y:value}));
    $('#renderEdge')?.addEventListener('change',e=>send('set.renderEdge',Number(e.target.value)));
    bindRange("scale", "set.scale", "×");
    bindToggle("wheelZoom","set.wheelZoom");bindToggle("dragPan","set.dragPan");
    bindRange("offsetX", "set.offset", " px", (value) => ({
      x: value,
      y: Number(settings().offsetY) || 0
    }));
    bindRange("offsetY", "set.offset", " px", (value) => ({
      x: Number(settings().offsetX) || 0,
      y: value
    }));
    bindRange("fps", "set.fps", " FPS");
    bindRange("voiceVolume", "set.voiceVolume", "%");

    document.getElementById("fit")?.addEventListener("change", (event) => send("set.fit", event.target.value));
    document.getElementById("screenCenter")?.addEventListener("click", () => send("center.view"));document.getElementById("screenReset")?.addEventListener("click", () => send("reset.view"));

    document.getElementById("specialPause")?.addEventListener("click", () => send("set.paused", !Boolean(settings().paused)));
    document.getElementById("specialResetView")?.addEventListener("click", () => send("reset.view"));
    if(state.menuId==='tools')document.getElementById("pictureLayersReset")?.addEventListener("click",()=>send("picture.layers.reset"));
    document.getElementById("specialResetPose")?.addEventListener("click", () => send("reset.pose"));

    document.querySelectorAll("[data-test-mapping]").forEach((button) => {
      button.addEventListener("click", () => {
        send("test.viewerMapping", button.dataset.testMapping);
        showToast(`已发送调试播放：${button.dataset.testMapping}`);
      });
    });

    document.getElementById("langSelect")?.addEventListener("change", async (event) => {
      state.lang = event.target.value;await window.AppI18n.setLanguage(state.lang);
      localStorage.setItem("alw.settings.lang", state.lang);
      renderAll(true, { resetScroll: true });
    });

    document.querySelectorAll("[data-log-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        state.logFilter = button.dataset.logFilter;
        renderLogList();
      });
    });
    document.getElementById("clearLogs")?.addEventListener("click", () => {
      state.logs = [];
      postHost({ type: "settings.clearLogs" });
      renderLogList();
      showToast("日志已清空");
    });
  }

  /* ------------------------------------------------------------------ */
  /* Diagnostics and logs                                                */
  /* ------------------------------------------------------------------ */

  function updateDiagnostics() {
    const model = metrics();
    const viewport = model?.viewport;
    const canvas = model?.canvas;
    const setText = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    setText("diagViewport", viewport ? `${Math.round(viewport.width)} × ${Math.round(viewport.height)}` : `${window.innerWidth} × ${window.innerHeight}`);
    setText("diagCanvas", canvas ? `${Math.round(canvas.width)} × ${Math.round(canvas.height)}` : "—");
    setText("diagDpr", model?.resolution ? `${number(model.resolution, 2)}×` : `${number(window.devicePixelRatio || 1, 2)}×`);
    setText("diagRenderer", model?.renderer === 1 ? "WebGL" : model?.renderer === 2 ? "Canvas" : "—");
    if (model?.bounds) {
      const ratio = viewport?.height ? (model.bounds.height / viewport.height) * 100 : 0;
      setText("diagModel", `${Math.round(model.bounds.width)} × ${Math.round(model.bounds.height)} · ${number(ratio)}% 高度`);
    } else {
      setText("diagModel", "—");
    }
    const engine = status();
    setText("diagScene", engine?.sceneId || "—");
    setText("diagPose", engine?.idlePoseId || "—");
    setText("diagMotion", engine?.activeMotion?.group || engine?.currentMotion || "—");
    setText("diagLogFile", state.logFile || "—");
  }

  function levelGroup(level) {
    if (level === "warn") return "warn";
    if (level === "error") return "error";
    return "info";
  }

  function renderLogList() {
    const list = document.getElementById("logList");
    if (!list) return;
    const previousBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    const filtered = state.logs.filter((entry) => {
      if (state.logFilter === "all") return true;
      if (state.logFilter === "info") return entry.level === "info" || entry.level === "ok";
      return entry.level === state.logFilter;
    });
    document.querySelectorAll("[data-log-filter]").forEach((button) => {
      button.classList.toggle("active", button.dataset.logFilter === state.logFilter);
    });
    const count = document.getElementById("logCount");
    if (count) count.textContent = `${state.logs.length} 条`;
    if (!filtered.length) {
      list.innerHTML = `<div class="log-empty">当前筛选下没有日志。</div>`;
      return;
    }
    list.innerHTML = filtered.map((entry) => {
      const level = levelGroup(entry.level);
      const data = entry.data == null ? "" : `<div class="log-data">${esc(JSON.stringify(entry.data).slice(0, 1600))}</div>`;
      return `<div class="log-row" data-level="${esc(level)}">
        <span class="log-time">${esc(formatTime(entry.at))}</span>
        <span class="log-level ${level}">${esc(String(entry.level || "info").toUpperCase())}</span>
        <span class="log-message">${esc(entry.message || "")}</span>
        ${data}
      </div>`;
    }).join("");
    if (previousBottom) list.scrollTop = list.scrollHeight;
  }

  function onSettingsLog(entry) {
    state.logs.push(entry);
    if (state.logs.length > 300) state.logs.splice(0, state.logs.length - 300);
    if (state.menuId === "tools" && state.tabId === "special") {
      renderLogList();
    }
    const count = document.getElementById("logCount");
    if (count) count.textContent = `${state.logs.length} 条`;
  }

  /* ------------------------------------------------------------------ */
  /* Host messages                                                       */
  /* ------------------------------------------------------------------ */

  function syncCamera(camera){
    if(state.runtime?.settings)Object.assign(state.runtime.settings,camera);
    if(state.menuId!=='screen'||state.tabId!=='screen')return;
    for(const id of ['scale','offsetPercentX','offsetPercentY']){
      const input=$('#'+id);
      if(!input||input===state.activeRange)continue;
      const value=Number.isFinite(camera[id])?camera[id]:id==='scale'?1:0;
      if(id!=='scale'){
        const limit=offsetRangeLimit(value);
        if(Number(input.max)!==limit){input.min=-limit;input.max=limit;}
      }
      input.value=value;
      syncRangeValue(input);
    }
  }
  function structureSettings(){
    const s=settings(),{scale,offsetX,offsetY,offsetPercentX,offsetPercentY,audio,...stable}=s;
    if(state.menuId==='texture')return {rawParts:s.rawParts,rawMeshes:s.rawMeshes,spineLayers:s.spineLayers,
      pictureLayers:s.pictureLayers,fit:s.fit,heatmap:s.heatmap,face:s.pictureFace};
    if(state.menuId==='audio')return {...stable,audio};
    return stable;
  }
  function statusKey() {
    const engine = state.runtime?.engine || {};
    return JSON.stringify({
      wallpaper: host.wallpaperId,
      title: state.runtime?.title,
      scene: engine.sceneId,
      pose: engine.idlePoseId,
      motion: engine.activeMotion?.group || engine.currentMotion,
      mode: engine.interactionMode,
      settings: structureSettings(),
      spineExpression: state.runtime?.config?.activeSpineExpression,
      spineInteractionSource: state.runtime?.config?.spineInteractionSource,
      spineEffectsStatus: state.runtime?.model?.effectsStatus,
      active: state.runtime?.config?.activeHitAreas?.length,
      inactive: state.runtime?.config?.inactiveHitAreas?.length,
      pending: state.runtime?.config?.pendingHitAreas?.length,
      inventory: [state.inventory?.counts,state.inventory?.drawables?.[0]?.area]
    });
  }

  let structureTimer;function requestStructuralRender(){if(structureTimer)return;structureTimer=setTimeout(()=>{structureTimer=null;if(state.activeRange||state.pointerDown||document.querySelector('.resource-context-menu,.library-filter-menu[open],dialog[open]')||document.activeElement?.matches('input,select,textarea')){requestStructuralRender();return;}renderAll(true);},220);}
  function updateDownloadCards(){
    const active=(onlineLibrary.data.jobs||[]).filter(job=>['queued','downloading','validating','paused'].includes(job.status));
    if(!active.length){document.querySelectorAll('.card-download-progress').forEach(box=>box.remove());return;}
    const byKey=new Map(active.map(job=>[job.key,job]));
    const byLocal=new Map(active.filter(job=>job.libraryId||job.replaceItemId).map(job=>[job.libraryId||job.replaceItemId,job]));
    const bySkin=new Map();
    for(const remote of onlineLibrary.data.items){
      const job=byKey.get(remote.key);
      if(job&&remote.skinId)bySkin.set(remote.kind+':'+remote.skinId,job);
    }
    const localItems=new Map((state.library?.catalog?.items||[]).map(item=>[item.id,item]));
    for(const card of document.querySelectorAll('.resource-card')){
      const item=localItems.get(card.dataset.libraryId);
      const job=byLocal.get(item?.id)||byKey.get(card.dataset.onlineKey||card.dataset.catalogKey)
        ||(item&&(byKey.get(item.kind+':'+item.name)||bySkin.get(item.kind+':'+item.metadata?.skinId)));
      let box=card.querySelector('.card-download-progress');
      if(!job){box?.remove();continue;}
      if(!box){
        box=document.createElement('div');box.className='card-download-progress';
        box.innerHTML='<progress max="100"></progress><span></span>';
        card.querySelector('.resource-card-actions')?.before(box);
      }
      const percent=job.totalFiles?job.completedFiles/job.totalFiles*100:0;
      box.dataset.status=job.status;
      box.querySelector('progress').value=percent;
      const text=Math.round(percent)+'% · '+({queued:'等待中',downloading:'下载中',validating:'正在校验',paused:'已暂停'}[job.status]||job.status);
      const label=box.querySelector('span');if(label.textContent!==text)label.textContent=text;
    }
  }
  function onHostMessage(message) {
    if(webWallpaperPanel.receive(message))return;
    if(updatePanel.receive(message))return;
    if (!message) return;
    if(message.type==='fonts.saved'){
      Object.assign(state.defaults,{uiFontFamily:message.family,uiFontPercent:message.percent,views:message.views});
      if(message.subtitleFont){
        subtitleFontDraft=undefined;
        if(settings().subtitles)settings().subtitles.font=message.subtitleFont;
      }
      setUiFontPercent(message.percent);showToast('字体配置已保存');
      if(state.menuId==='settings'&&state.tabId==='fonts')renderAll(true);
      return;
    }
    if(message.type==='fonts.state'){state.customFonts=message.fonts;import('./js/custom-fonts.js').then(m=>m.loadCustomFonts(message.fonts)).then(result=>{if(result.failed.length)showToast('字体加载失败：'+result.failed[0].error);if(state.menuId==='settings'&&state.tabId==='fonts')renderAll(true);});return;}if(message.type==='fonts.error'){showToast(message.error);return;}
    if(exportBackgroundUi.receive(message)||namingPanel.receive(message))return;
    if(cursorPanel.receive(message))return;
    if(appIconPanel.receive(message))return;
    if(message.type==='motion.progress'){receiveMotionProgress(message);return;}
    if(message.type==='palette.updated'){const item=findResource(message.id);if(item)item.palette=message.palette;if(state.pendingPaletteSearch===message.id){state.pendingPaletteSearch=null;onlineLibrary.filters.palette={enabled:true,colors:[...message.palette.colors],tolerance:28};onlineLibrary.page=0;state.menuId='wallpaper';state.tabId='all';renderAll(true);}for(const card of document.querySelectorAll('[data-library-id="'+message.id+'"]')){let box=card.querySelector('.wallpaper-palette');if(state.wallpaperTools?.showPalette===false){box?.remove();continue;}if(!box){box=document.createElement('div');box.className='wallpaper-palette';card.querySelector('.resource-card-actions').before(box);}box.innerHTML=message.palette.colors.map(c=>`<span style="background:${esc(c)}" title="${esc(c)}"></span>`).join('');}personalization?.apply();if(currentItem()?.id===message.id&&settings().background?.mode==='wallpaper-palette')send('set.background',{colors:message.palette.colors});return;}
    if(message.type==='palette.completed'){showToast(`色系完成 ${message.done} · 跳过 ${message.skipped} · 失败 ${message.failed}`);return;}
    taskNotifications.receive(message);
    if(analysisPanel.receive(message))return;
    if(pickingPanel.receive(message))return;
    if(wallpaperClear.receive(message)||managedMerge.receive(message))return;
    if(audioToolsPanel.receive(message)||audioToolsPanel.receiveMusic(message))return;
    if(superResolutionPanel.receive(message))return;
    if(flowPanel.receive(message)||blackMaskPanel.receive(message))return;
    if(objectExportPanel.receive(message)||taskPanels.receive(message))return;
    if(message.type==='library.cardMetrics'){for(const updated of message.items||[]){const item=findResource(updated.id);if(item)Object.assign(item,updated);}if(state.menuId==='wallpaper'&&['owned','favorites','all'].includes(state.tabId))renderAll(true);return;}
    if(message.type==='thumbnail.updated'){
      for(const updated of message.items||[]){const item=state.library?.catalog?.items?.find(i=>i.id===updated.id);if(item){Object.assign(item,updated);updateThumbnailCards(item);if(currentItem()?.id===item.id&&settings().background?.mode==='wallpaper-image')send('set.background',{image:item.thumbnailUrl});}}personalization.apply();
      return;
    }
    if(message.type==='thumbnail.failed'){
      if(message.id){const item=findResource(message.id);if(item)updateThumbnailCards(item,message.error);}else showToast(message.error);
      return;
    }
    if(message.type==='thumbnail.progress'){
      if(state.library){state.library.thumbnailBusy=message.busy;state.library.thumbnailProgress=message.progress;}
      const button=$('#libraryThumbnails');if(button)button.disabled=Boolean(message.busy);
      const toolProgress=document.querySelector('#wallpaperJobStatus');if(toolProgress)toolProgress.textContent=message.progress;const regen=document.querySelector('#regenerateActual');if(regen)regen.disabled=message.busy;
      const progress=document.querySelector('.resource-progress');if(progress){progress.querySelector('span').textContent=message.progress;const cancel=progress.querySelector('button');if(cancel)cancel.hidden=!message.busy;}

      return;
    }
    if(message.type==='preview.mode'){state.previewMode=message.mode;if(state.defaults)state.defaults.previewSource=message.mode;return;}
    if(message.type==='network.preview.updated'){for(const updated of message.items||[]){const item=findResource(updated.id);if(item){Object.assign(item,updated);updateThumbnailCards(item,null,'network');}}return;}
    if(message.type==='network.preview.failed'){const item=findResource(message.id);if(item)updateThumbnailCards(item,message.error,'network');return;}
    if(message.type==='network.preview.progress'){
      state.networkPreviewStatus=message;let el=document.querySelector('.network-preview-progress');if(el){el.querySelector('span').textContent=message.progress;const cancel=el.querySelector('button');if(cancel)cancel.hidden=!message.busy;}

      const button=$('#refreshNetworkPreviews');if(button)button.disabled=message.busy;return;
    }
    if(preferencesPanel.receive(message))return;
    if(wallpaperToolsPanel.receive(message))return;
    if(message.type==='wallpaper.details.options'){wallpaperDetailsPanel.receive(message.options);return;}
    if(message.type==='wallpaper.details.error'){showToast(message.error);return;}
    if(message.type==='variable.index.updated'){
      const item=findResource(message.id);
      if(item)item.booleanInteractionCount=message.count;
      applyCurrentInteractionCount();
      syncBooleanInteractionDetails();
      if(state.menuId==='wallpaper'&&['owned','all','favorites','current'].includes(state.tabId))requestStructuralRender();
      return;
    }
    if(variablesPanel.receive(message))return;
    if(externalProgramsPanel.receive(message))return;
    if(message.type==='defaults.saved'){personalization.reset();const reset=Boolean(state.pendingDefaults);state.pendingDefaults=false;applyDefaults(message.defaults,reset);if(reset)showToast('默认值已保存');renderAll(true);return;}
    if(message.type==='export.directory'){state[message.target+'OutputDirectory']=message.path;renderAll(true);return;}
    if(message.type==='export.preview'){if(state.videoPreview?.request!==message.request)return;state.videoPreview={...state.videoPreview,...message,busy:false};if(state.menuId==='tools'&&state.tabId==='export'&&currentItem()?.id===state.videoPreview.itemId)renderAll(true);return;}
    if(message.type==='export.error'){showToast(message.error);const result=$('#captureResult');if(result)result.textContent=message.error;return;}
    if(message.type==='video.state'){if(state.library){Object.assign(state.library,{videoBusy:message.busy,videoProgress:message.progress,videoPath:message.path,videoError:message.error});}const node=$('#videoStatus');if(node)node.textContent=[message.progress,message.path,message.error].filter(Boolean).join(' · ');const cancel=$('#videoCancel');if(cancel)cancel.hidden=!message.busy;return;}
    if(message.type==='video.progress'){if(state.library){state.library.videoProgress=message.progress;state.library.videoBusy=message.busy;}const node=$('#videoStatus');if(node)node.textContent=message.progress;return;}
    if(message.type==='spine.export.plan'){if(currentItem()?.id!==message.wallpaperId)return;state.spineExportPlan={...message,key:message.wallpaperId+':'+message.name+':'+message.mode};if(state.menuId==='tools'&&state.tabId==='export'&&state.spinePlanKey===state.spineExportPlan.key){}return;}
    if(message.type==='spine.preview'){spinePanel.receive(message);return;}
    if(message.type==='picture.preview'){picturePanel.receive(message);return;}
    if(message.type==='picture.export.status'){if(message.itemId&&message.itemId!==currentItem()?.id)return;state.pictureExportStatus=message;const result=$('#pictureExportStatus');if(result)result.textContent=message.error||[message.progress,message.path].filter(Boolean).join(' · ');for(const id of ['pictureExportCurrent','pictureExportFaces'])if($('#'+id))$('#'+id).disabled=false;if($('#pictureExportCancel'))$('#pictureExportCancel').hidden=!message.busy;return;}
    if(message.type==='online.redownload.target'){onlineLibrary.plan(message.key,{server:message.server,mode:'redownload',replaceItemId:message.replaceItemId});return;}
    if(message.type==='online.audio.target'){onlineLibrary.plan(message.key,{server:message.server,mode:'supplement',path:message.path,voice:message.voice,languages:message.languages});return;}
    if(receiveFavorite(message))return;
    if(message.type==='library.use.finished'){
      if(wallpaperUse?.request===message.request){
        wallpaperUse=null;paintWallpaperUse();
        if(message.error)showToast(message.error);
      }
      return;
    }
    if(message.type==='online.history'){onlineLibrary.receiveHistory(message);return;}
    if(message.type==='online.state'){
      const previous=onlineLibrary.data;
      onlineLibrary.receive(message.state);onlineLibrary.updateStatus();
      if(previous.busy&&!onlineLibrary.data.busy){
        showToast(onlineLibrary.catalogueStatus()||onlineLibrary.data.error||'目录刷新完成');
        if(document.querySelector('.catalog-history-dialog[open]'))send('online.history');
      }
      if((previous.wikiBusy||previous.metadataKey)&&!onlineLibrary.data.wikiBusy&&!onlineLibrary.data.metadataKey)showToast(onlineLibrary.metadataStatus()||'资料补充完成');
      updateDownloadCards();
      const listingDownloads=state.menuId==='wallpaper'&&state.tabId==='downloads';
      const structural=JSON.stringify([onlineLibrary.data.fetchedAt,onlineLibrary.data.wikiNotices,onlineLibrary.data.wikiResourceKey,
        listingDownloads?onlineLibrary.data.jobs?.map(j=>[j.id,j.status]):null]);
      const changed=previous.items!==onlineLibrary.data.items||structural!==state.onlineStructure;
      const initialized=Boolean(state.onlineStructure);state.onlineStructure=structural;
      if(changed&&(initialized&&state.menuId==='wallpaper'&&['all','downloads','current'].includes(state.tabId)||state.menuId==='tools'&&state.tabId==='tasks'))requestStructuralRender();
      if(listingDownloads)onlineLibrary.updateJobs?.();
      return;
    }
    if(message.type==='online.error'){onlineLibrary.data.busy=false;onlineLibrary.data.wikiBusy=false;onlineLibrary.data.metadataKey=null;onlineLibrary.updateStatus();onlineLibrary.error=message.error;document.querySelector('.download-content')?.insertAdjacentHTML('afterbegin',`<p class="online-error">${esc(message.error)}</p>`);showToast(message.error);if(!document.querySelector('.download-dialog'))renderAll(true);return;}
    if(message.type==='layer.preview'){layerBrowser.receive(message);return;}
    if(message.type==='library.indexRepaired'){showToast('壁纸索引已修复');return;}
    if(message.type==='library.state') {
      if(state.inventoryItemId!==message.currentId)state.inventory=null;
      const motionOwnerChanged=state.library?.currentId!==message.currentId;
      const previousPalettes=new Map((state.library?.catalog?.items||[]).filter(i=>i.palette?.colors?.length).map(i=>[i.id,i.palette]));for(const item of message.catalog?.items||[])if(!item.palette&&previousPalettes.has(item.id))item.palette=previousPalettes.get(item.id);state.library=message;
      applyCurrentInteractionCount();
      applyFavoriteOverlays(message.revision||0);
      if(state.renderKey==='tools/variables')variablesPanel.sync();
      if(motionOwnerChanged&&state.menuId==='animation'&&state.tabId==='nodes'){
        motionTimeline=pendingMotionSeek=motionSeekTarget=null;
        updateMotionProgress();
        send('motion.progress.observe',true);
      }
      const editing=document.activeElement&&/input|select|textarea/i.test(document.activeElement.tagName);
      const structure=JSON.stringify([message.currentId,message.revision,message.characterFavorites,message.music,message.defaultMusic,message.catalog?.items?.map(i=>[i.id,i.valid,i.notes,i.favoriteFolderIds,i.favoriteAt,i.clearedDownloadKey,i.actualThumbnailCleared,i.resourceRevision,i.srVersionId,i.srScales,i.booleanInteractionCount])]);if(structure!==state.libraryStructure){state.libraryStructure=structure;if(!editing)requestStructuralRender();}
      if(message.error)showToast(message.error);
      return;
    }
    if (message.type === "export.completed") {
      const result = document.getElementById("captureResult");
      if (result) result.textContent = `已保存：${message.path}`;
      showToast("图片已保存");
      return;
    }
    if(message.type==='terminal.snapshot'){receiveTerminal(message);return;}
    if(message.type==='wallpaper.camera'){
      if(currentItem()?.id===message.itemId)syncCamera(message.camera);
      return;
    }
    if (message.type === "settings.state") {
      const historyArrived=message.updateHistory&&!state.updateHistory;
      if(message.updateHistory)state.updateHistory=message.updateHistory;
      if(message.wallpaperTools)state.wallpaperTools=message.wallpaperTools;
      if(message.wallpaperDetails)wallpaperDetailsPanel.receive(message.wallpaperDetails);
      if(message.performance)state.performance=message.performance;
      if(message.preferHighPerformanceGpuAtStartup!=null)state.preferHighPerformanceGpuAtStartup=message.preferHighPerformanceGpuAtStartup;
      if(message.externalPrograms)state.externalPrograms=message.externalPrograms;
      const firstRuntime = !state.runtime;
      if(message.productInformation)state.productInformation=message.productInformation;
      if(message.defaults&&!state.defaults)applyDefaults(message.defaults);
      state.runtime = message.live2dStatus || state.runtime;
      applyCurrentInteractionCount();
      syncBooleanInteractionDetails();
      if(state.renderKey==='tools/variables')variablesPanel.sync();
      if(state.menuId==='settings'&&state.tabId==='performance')taskPanels.updateGpuRenderer();
      const spineClickNotice=$('#spineClickDisabled');
      if(spineClickNotice){
        const current=settings(),click=$('#chkClick'),guide=$('#chkGuide');
        spineClickNotice.hidden=!current.guide||current.click!==false;
        if(click)click.checked=current.click!==false;
        if(guide)guide.checked=Boolean(current.guide);
      }
      const slider=$('#pictureFaceSlider');
      if(slider&&config().capabilities?.spine&&slider!==state.activeRange){
        const faces=expressionChoices(),active=faces.findIndex(face=>face.id===config().activeSpineExpression);
        if(active>=0){
          const locked=config().spineExpressionLocked===true;
          slider.value=String(active);slider.disabled=locked||faces.length<2;
          $('#pictureFaceLabel').textContent=faces[active].label+' · '+(active+1)+'/'+faces.length;
          $('#facePrevious').disabled=locked||active===0;
          $('#faceNext').disabled=locked||active===faces.length-1;
        }
      }
      if(message.inventory){
        state.inventory=message.inventory;
        state.inventoryItemId=message.currentId;
      }
      if(state.menuId==='texture'){
        const c=config();
        const spineKey=c.capabilities?.spine?JSON.stringify([message.currentId,c.activeVariant,c.activeSpineExpression,status()?.currentMotion]):null;
        if(!message.inventory&&(message.inventoryReady||spineKey&&state.spineInventoryKey!==spineKey))send('request.inventory');
        state.spineInventoryKey=spineKey;
      }
      if (Array.isArray(message.logs)) state.logs = message.logs.slice(-300);
      if (message.logFile) state.logFile = message.logFile;
      if (message.mode) host.mode = message.mode;
      if (message.live2dStatus?.wallpaperId) host.wallpaperId = message.live2dStatus.wallpaperId;
      else if (message.wallpaperId) host.wallpaperId = message.wallpaperId;
      if(state.menuId==='screen'&&state.tabId==='screen'){
        syncCamera(settings());
        for(const id of ['wheelZoom','dragPan']){const input=document.getElementById(id);if(input&&input!==document.activeElement)input.checked=Boolean(current[id]);}
      }

      const updateInventory=Boolean(message.inventory)&&state.menuId==='texture';
      if(message.inventoryReady&&state.menuId==='animation'&&state.tabId==='flow')send('flow.observe',true);
      if(message.inventoryReady&&state.menuId==='animation'&&state.tabId==='nodes')send('motion.progress.observe',true);
      const stableFlow=state.menuId==='animation'&&state.tabId==='flow';
      const key = !stableFlow&&['animation','screen','audio','texture'].includes(state.menuId)?statusKey():state.statusKey;
      const focused = document.activeElement && /input|select|textarea/i.test(document.activeElement.tagName);
      if (firstRuntime || (historyArrived&&state.menuId==='settings'&&state.tabId==='history') || (!focused&&(updateInventory||key!==state.statusKey&&['animation','screen','audio','texture'].includes(state.menuId)))) {
        state.statusKey = key;
        renderAll(true);
      } else {
        if(firstRuntime||historyArrived)updateChrome();
        if(state.menuId==='tools'&&state.tabId==='special')updateDiagnostics();
      }
      return;
    }
    if (message.type === "settings.log") {
      onSettingsLog(message.entry);
      return;
    }
    if (message.type === "settings.logs") {
      state.logs = Array.isArray(message.logs) ? message.logs : [];
      if (message.logFile) state.logFile = message.logFile;
      if (state.menuId === "tools" && state.tabId === "special") renderLogList();
    }
  }

  function showToast(text) {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }

  if (bridge) {
    bridge.addEventListener("message", (event) => onHostMessage(event.data));
  }

  $("#btnRefresh")?.addEventListener("click", () => {
    send("request.status");
    postHost({ type: "host.requestState" });
    showToast("正在刷新 Runtime 状态");
  });
  $("#btnOpenLive2D")?.addEventListener("click", () => postHost({ type: "host.openLive2D" }));
  $('#navToggle').addEventListener('click', () => {
    navCollapsed=!navCollapsed;
    localStorage.setItem('alw.settings.navCollapsed',String(navCollapsed));
    applyNavState();
  });
  applyNavState();
  function setUiFontPercent(percent){document.documentElement.style.setProperty('--ui-font-scale',percent/100);document.documentElement.dataset.largeFont=percent>=200?'true':'false';}
  function applyUiFont(family){const stack=family?'\"'+family.replaceAll('\"','')+'\", \"Microsoft YaHei UI\", sans-serif':'\"Segoe UI Variable Text\",\"Microsoft YaHei UI\",sans-serif';document.documentElement.style.setProperty('--font',stack);document.body.style.fontFamily=stack;}applyUiFont(localStorage.getItem('alw.uiFont')||'');import('./js/custom-fonts.js').then(m=>m.loadCustomFonts(host.customFonts||[]));

  document.addEventListener('dragover',event=>{event.preventDefault();event.dataTransfer.dropEffect='copy';});
  document.addEventListener('drop',event=>{
    event.preventDefault();
    const files=Array.from(event.dataTransfer.files);
    if(files.length && bridge?.postMessageWithAdditionalObjects) {
      const cursorDrop=state.menuId==='settings'&&state.tabId==='personalization';
      const srDrop=state.menuId==='tools'&&state.tabId==='superResolution';
      bridge.postMessageWithAdditionalObjects({type:cursorDrop?'cursor.drop':srDrop?'sr.drop':'library.drop'},files);
      showToast(cursorDrop?'正在导入鼠标方案…':srDrop?'已加入外部图片超分列表':'正在识别并导入资源…');
    }
  });

  state.tabId = restoreTab(state.menuId);
  AppI18n.ready.then(()=>{
    renderAll(true);
    postHost({ type: "settings.ready" });
    send('online.state');
  });

  window.__SETTINGS__ = {
    state,
    renderAll,
    renderLogList,
    send
  };
})();
