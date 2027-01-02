(() => {
  'use strict';
  const config = window.__ALW_WEB_CONFIG__;
  const {resource, controls, target, about, localization} = config;
  if (target === 'web' && location.protocol === 'file:') {
    const messages = {
      'zh-CN':'请双击同一目录中的 run.bat，在默认浏览器中打开壁纸。',
      en:'Double-click run.bat in this folder to open the wallpaper in your default browser.',
      ja:'このフォルダーの run.bat をダブルクリックすると、既定のブラウザーで壁紙が開きます。',
    };
    document.documentElement.lang = config.language;
    document.getElementById('loading').hidden = true;
    const error = document.getElementById('error');
    error.textContent = messages[config.language] ?? messages.en;
    error.hidden = false;
    return;
  }
  const preferences = resource.preferences;
  const live = resource.type === 'live2d';
  const wallpaperEngine = target === 'wallpaperEngine';
  for (const key of ['rootUrl', 'audioUrl', 'dialogueUrl']) {
    if (resource[key]) resource[key] = new URL(resource[key], location.href).href;
  }
  window.__HOST__ = {
    webExport: true, mode: 'standalone', resource, language: config.language,
    wallpaperId: resource.name, settingsObserved: false,
  };

  const menuLabels = {
    en: {menu:'Wallpaper controls', close:'Close', resume:'Resume', reset:'Restore view', scroll:'Scroll menu',
      defaultAnimation:'Restore initial animation', poses:'Poses', action:'Actions', engineLinks:'Open these links under About in Wallpaper Engine’s wallpaper settings.'},
    ja: {menu:'壁紙の操作', close:'閉じる', resume:'再生', reset:'表示を戻す', scroll:'メニューをスクロール',
      defaultAnimation:'初期アニメーションに戻す', poses:'ポーズ', action:'アクション', engineLinks:'Wallpaper Engine の壁紙設定にある「情報」からリンクを開けます。'},
    'zh-CN': {menu:'壁纸控制', close:'关闭', resume:'继续', reset:'恢复构图', scroll:'滚动菜单',
      defaultAnimation:'恢复初始动画', poses:'姿态', action:'动作', engineLinks:'可在 Wallpaper Engine 壁纸设置的「关于」中打开链接。'},
  };
  const menuLocales = {'zh-chs':'zh-CN', 'zh-cht':'zh-CN', 'en-us':'en', 'ja-jp':'ja'};
  let locale = localization ? 'en-us' : config.language;
  let labels = menuLabels[menuLocales[locale] ?? locale] ?? menuLabels.en;
  document.documentElement.lang = menuLocales[locale] ?? locale;
  const translated = key => localization?.[locale]?.[key] ?? localization?.['en-us']?.[key] ?? key;
  const translations = [];
  const values = Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, control.value]));
  let ready = false, hostPaused = false, hostFps = wallpaperEngine ? 30 : Infinity;
  let volume = preferences.voiceVolume ?? .5;
  const subtitles = {...preferences.subtitles};
  const background = {...preferences.background};
  const bridge = window.__ALW_WEB_BRIDGE__ = new EventTarget();

  function send(command, value) {
    bridge.dispatchEvent(new MessageEvent('message', {data: {type:'runtime.command', command, value}}));
  }

  const applyPause = () => send('set.paused', values.paused || hostPaused || document.hidden);
  const applyVolume = () => send('set.voiceVolume', values.muted ? 0 : volume * 100);
  const applyFps = () => send('set.fps', Math.min(values.fps, hostFps));
  const simpleCommands = {
    guide:'set.guide', interaction:'set.click', follow:'set.mouseFollow', dragpan:'set.dragPan',
    wheelzoom:'set.wheelZoom', voice:'set.voiceEnabled', fit:'set.fit', bounds:'set.spineBoundsMode',
    interpolation:'set.magnificationInterpolation', blackmasks:'set.hideBlackMasks',
    idlechatter:'set.idleChatter', idleinterval:'set.idleInterval',
  };
  const subtitleFields = {
    subtitles:'enabled', subtitlelanguage:'language', subtitlesize:'size', subtitlefont:'font',
    subtitlex:'x', subtitley:'y', subtitlecolor:'color', subtitlebackground:'background',
    subtitleopacity:'opacity', subtitlebackgroundopacity:'backgroundOpacity',
  };
  const backgroundFields = {backgroundmode:'mode', backgroundcolor:'color', backgroundcolor2:'color2'};
  const pending = new Set();

  function animations() {
    const runtime = window.__ALW__;
    return live ? runtime.animations : runtime.getAnimations();
  }

  function playAnimation(id) {
    if (!id) {
      if (live && resource.initialPose) send('animation.pose', resource.initialPose);
      else send('reset.pose');
      return;
    }
    const animation = animations().find(item => item.id === id);
    if (animation) send(animation.category === 'pose' ? 'animation.pose' : 'animation.play', id);
  }

  function rgbHex(value) {
    return '#' + value.trim().split(/\s+/).map(channel =>
      Math.round(Math.max(0, Math.min(1, Number(channel))) * 255).toString(16).padStart(2, '0')).join('');
  }

  function apply(name) {
    const value = values[name];
    if (Object.hasOwn(simpleCommands, name)) send(simpleCommands[name], value);
    else if (Object.hasOwn(subtitleFields, name)) {
      subtitles[subtitleFields[name]] = controls[name].type === 'color' ? rgbHex(value) : name.endsWith('opacity') ? value / 100 : value;
      send('set.subtitles', {...subtitles});
    } else if (Object.hasOwn(backgroundFields, name)) {
      background[backgroundFields[name]] = controls[name].type === 'color' ? rgbHex(value) : value;
      send('set.background', {...background});
    } else switch (name) {
      case 'paused': applyPause(); break;
      case 'muted': case 'volume': applyVolume(); break;
      case 'scale': send('set.scale', value / 100); break;
      case 'offsetx': send('set.offsetPercent', {x:value}); break;
      case 'offsety': send('set.offsetPercent', {y:value}); break;
      case 'fps': applyFps(); break;
      case 'speed': send('set.playbackSpeed', value / 100); break;
      case 'animation': playAnimation(value); break;
      case 'showsettings': case 'settingsx': case 'settingsy': positionSettings(); break;
    }
  }

  function setProperty(name, raw) {
    const control = Object.hasOwn(controls, name) && controls[name];
    if (!control) return;
    let value = raw;
    switch (control.type) {
      case 'bool': value = raw === true || raw === 'true' || raw === 1; break;
      case 'slider':
        if (!Number.isFinite(Number(raw))) return;
        value = Math.max(control.min, Math.min(name === 'scale' ? resource.zoomRange.max * 100 : control.max, Number(raw)));
        break;
      case 'combo':
        if (!control.options.some(option => option.value === raw)) return;
        break;
      case 'color':
        if (typeof raw !== 'string' || !/^\s*(?:\d*\.?\d+\s+){2}\d*\.?\d+\s*$/.test(raw)) return;
        break;
      case 'textinput': if (typeof raw !== 'string') return; break;
      default: return;
    }
    if (name === 'volume') volume = value / 100;
    if (values[name] === value) return;
    values[name] = value;
    if (ready) apply(name); else pending.add(name);
    refresh(name);
  }

  const corner = document.getElementById('wallpaper-menu-button');
  const menu = document.getElementById('wallpaper-menu');
  function translateElement(element, text, attribute) {
    const update = () => attribute ? element.setAttribute(attribute, text()) : element.textContent = text();
    translations.push(update);
    update();
  }

  function updateLanguage(language) {
    const next = Object.hasOwn(localization, language) ? language : 'en-us';
    if (next === locale) return;
    locale = next;
    labels = menuLabels[menuLocales[locale]] ?? menuLabels.en;
    document.documentElement.lang = menuLocales[locale] ?? 'en';
    for (const update of translations) update();
    updateScroll();
  }

  function element(tag, parent, text, attributes = {}) {
    const control = document.createElement(tag);
    if (text) control.textContent = text;
    for (const [key, value] of Object.entries(attributes)) control.setAttribute(key, value);
    parent.append(control);
    return control;
  }
  function button(parent, text, action, attributes) {
    const control = element('button', parent, text, {type:'button', ...attributes});
    control.addEventListener('click', action);
    return control;
  }

  translateElement(corner, () => labels.menu, 'title');
  translateElement(corner, () => labels.menu, 'aria-label');
  const header = element('header', menu);
  translateElement(element('strong', header), () => labels.menu);
  translateElement(button(header, '×', () => toggle(false, true), {class:'wallpaper-menu-close'}), () => labels.close, 'aria-label');
  const tabs = element('nav', menu);
  translateElement(tabs, () => labels.menu, 'aria-label');
  const viewport = element('div', menu, '', {class:'wallpaper-menu-viewport'});
  const content = element('div', viewport, '', {class:'wallpaper-menu-content'});
  const rail = element('div', viewport, '', {class:'wallpaper-menu-rail', role:'scrollbar', tabindex:'0',
    'aria-valuemin':'0', 'aria-controls':'wallpaper-menu-content'});
  translateElement(rail, () => labels.scroll, 'aria-label');
  content.id = 'wallpaper-menu-content';
  const thumb = element('div', rail, '', {class:'wallpaper-menu-thumb'});
  const tabButtons = {}, sections = {}, refreshers = new Map();
  for (const tab of ['basic', 'motion', 'about']) {
    const id = 'wallpaper-web-' + tab;
    tabButtons[tab] = button(tabs, '', () => showTab(tab), {'aria-controls':id});
    sections[tab] = element('section', content, '', {id});
    translateElement(tabButtons[tab], () => translated(controls[tab].text));
    translateElement(sections[tab], () => translated(controls[tab].text), 'aria-label');
  }

  function refresh(name) {
    refreshers.get(name)?.();
  }

  function checkbox(parent, name) {
    if (!controls[name]) return;
    const control = button(parent, '', () => setProperty(name, !values[name]),
      {class:'wallpaper-menu-toggle', 'data-control':name, 'aria-pressed':String(values[name])});
    translateElement(control, () => name === 'paused' && values.paused ? labels.resume : translated(controls[name].text));
    refreshers.set(name, () => {
      control.setAttribute('aria-pressed', String(values[name]));
      if (name === 'paused') control.textContent = values.paused ? labels.resume : translated(controls.paused.text);
    });
  }

  function slider(parent, name) {
    const {text, min, max, step} = controls[name];
    const label = element('label', parent, '', {class:'wallpaper-menu-slider'});
    translateElement(element('span', label), () => translated(text));
    const output = element('output', label);
    const input = element('input', label, '', {type:'range', min, max, step, 'data-control':name});
    translateElement(input, () => translated(text), 'aria-label');
    input.addEventListener('input', () => setProperty(name, input.valueAsNumber));
    refreshers.set(name, () => {
      input.max = Math.max(max, values[name]);
      input.value = values[name];
      output.value = values[name];
    });
    refresh(name);
  }

  const basic = sections.basic;
  const playback = element('div', basic, '', {class:'wallpaper-menu-switches'});
  for (const name of ['paused', 'guide', 'interaction', 'follow', 'dragpan', 'wheelzoom']) checkbox(playback, name);
  slider(basic, 'scale');
  const reset = button(basic, '', () => {
    send('set.fit', preferences.fit);
    send('set.scale', preferences.scale ?? 1);
    if (preferences.offsetPercentX != null || preferences.offsetPercentY != null) {
      send('set.offsetPercent', {x:preferences.offsetPercentX ?? 0, y:preferences.offsetPercentY ?? 0});
    } else send('set.offset', {x:preferences.offsetX ?? 0, y:preferences.offsetY ?? 0});
    values.scale = Math.round((preferences.scale ?? 1) * 100);
    refresh('scale');
  }, {'data-control':'reset'});
  translateElement(reset, () => labels.reset);
  if (controls.audio) {
    translateElement(element('h3', basic), () => translated(controls.audio.text));
    const audio = element('div', basic, '', {class:'wallpaper-menu-switches'});
    for (const name of ['voice', 'muted']) checkbox(audio, name);
    slider(basic, 'volume');
  }
  checkbox(basic, 'subtitles');
  if (controls.subtitlelanguage?.options.length > 1) {
    const label = element('label', basic, '', {class:'wallpaper-menu-select'});
    translateElement(element('span', label), () => translated(controls.subtitlelanguage.text));
    const select = element('select', label);
    for (const option of controls.subtitlelanguage.options)
      translateElement(element('option', select, '', {value:option.value}), () => translated(option.label));
    select.value = values.subtitlelanguage;
    select.addEventListener('change', () => setProperty('subtitlelanguage', select.value));
    refreshers.set('subtitlelanguage', () => { select.value = values.subtitlelanguage; });
  }

  const motion = sections.motion;
  slider(motion, 'speed');
  translateElement(button(motion, '', () => playAnimation(''), {'data-animation':''}), () => labels.defaultAnimation);
  function fillAnimations() {
    for (const category of ['pose', 'action']) {
      const list = animations().filter(item => (item.category === 'pose') === (category === 'pose'));
      if (!list.length) continue;
      translateElement(element('h3', motion), () => category === 'pose' ? labels.poses : labels.action);
      const section = element('div', motion, '', {class:'wallpaper-menu-animations'});
      for (const item of list) {
        const control = button(section, '', () => playAnimation(item.id), {'data-animation':item.id});
        translateElement(control, () => window.__ALW__.getAnimationLabel(item.id, menuLocales[locale] ?? locale));
      }
    }
  }

  const info = sections.about;
  element('h3', info, about.productName + ' ' + about.version);
  for (const [name, url] of [['GitHub', about.githubUrl], ['Telegram', about.telegramUrl]]) {
    const row = element('p', info, '', {class:'wallpaper-menu-link'});
    if (wallpaperEngine) {
      element('strong', row, name);
      element('small', row, url);
    } else {
      element('a', row, name, {href:url, target:'_blank', rel:'noopener noreferrer'});
    }
  }
  if (wallpaperEngine) translateElement(element('p', info), () => labels.engineLinks);

  function syncScale() {
    const runtime = window.__ALW__;
    const scale = live ? runtime.renderer.wallpaper.scale : runtime.settings.scale;
    values.scale = Math.round(scale * 100);
    refresh('scale');
  }

  function showTab(tab) {
    for (const name in sections) {
      sections[name].hidden = tab !== name;
      tabButtons[name].setAttribute('aria-current', String(tab === name));
    }
    content.scrollTop = 0;
    updateScroll();
  }

  function toggle(open, focusCorner = false) {
    menu.hidden = !open;
    corner.setAttribute('aria-expanded', String(open));
    if (open) {
      syncScale();
      positionSettings();
      updateScroll();
    } else if (focusCorner) corner.focus();
  }

  function positionSettings() {
    if (!wallpaperEngine) return;
    corner.hidden = values.showsettings === false;
    if (corner.hidden) {
      toggle(false);
      return;
    }
    const margin = 8;
    const {width, height} = corner.getBoundingClientRect();
    const x = margin + Math.max(0, innerWidth - 2 * margin - width) * (values.settingsx ?? 100) / 100;
    const y = margin + Math.max(0, innerHeight - 2 * margin - height) * (values.settingsy ?? 0) / 100;
    Object.assign(corner.style, {left:x+'px', top:y+'px', right:'auto'});
    const below = innerHeight - y - height;
    const above = y;
    const up = above > below;
    const panelWidth = Math.min(380, innerWidth - margin * 2);
    const left = Math.max(margin, Math.min(innerWidth - panelWidth - margin, x + width / 2 - panelWidth / 2));
    Object.assign(menu.style, {left:left+'px', right:'auto', width:panelWidth+'px',
      top:up?'auto':(y+height+8)+'px', bottom:up?(innerHeight-y+8)+'px':'auto',
      height:Math.max(0, Math.min(620, Math.max(above, below)-margin-8))+'px'});
  }

  function updateScroll() {
    const max = content.scrollHeight - content.clientHeight;
    rail.style.visibility = max > 1 ? 'visible' : 'hidden';
    if (max <= 1) return;
    const height = Math.min(rail.clientHeight, Math.max(34, rail.clientHeight * content.clientHeight / content.scrollHeight));
    thumb.style.height = height + 'px';
    thumb.style.top = (rail.clientHeight - height) * content.scrollTop / max + 'px';
    rail.setAttribute('aria-valuemax', String(max));
    rail.setAttribute('aria-valuenow', String(Math.round(content.scrollTop)));
  }

  let drag = null;
  function scrollFromPointer(event) {
    const travel = rail.clientHeight - thumb.offsetHeight;
    if (travel > 0) content.scrollTop = (event.clientY - rail.getBoundingClientRect().top - drag.offset) / travel * (content.scrollHeight - content.clientHeight);
  }
  rail.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    drag = {id:event.pointerId, offset:event.target === thumb ? event.clientY - thumb.getBoundingClientRect().top : thumb.offsetHeight / 2};
    rail.setPointerCapture(event.pointerId);
    scrollFromPointer(event);
  });
  rail.addEventListener('pointermove', event => { if (event.pointerId === drag?.id) scrollFromPointer(event); });
  rail.addEventListener('lostpointercapture', () => { drag = null; });
  rail.addEventListener('keydown', event => {
    const step = {ArrowDown:40, ArrowUp:-40, PageDown:content.clientHeight, PageUp:-content.clientHeight}[event.key];
    if (!step) return;
    event.preventDefault();
    content.scrollTop += step;
  });
  content.addEventListener('scroll', updateScroll, {passive:true});
  new ResizeObserver(updateScroll).observe(content);
  corner.addEventListener('click', () => toggle(menu.hidden));
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !corner.contains(event.target)) toggle(false);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) toggle(false, true);
  });
  document.addEventListener('visibilitychange', () => { if (ready) applyPause(); });
  window.addEventListener('resize', positionSettings);
  showTab('basic');

  window.livelyPropertyListener = setProperty;
  window.livelyWallpaperPlaybackChanged = data => {
    try { hostPaused = (typeof data === 'string' ? JSON.parse(data) : data)?.IsPaused === true; if (ready) applyPause(); } catch {}
  };
  window.wallpaperPropertyListener = {
    applyUserProperties(properties) {
      for (const [name, property] of Object.entries(properties)) if (property && 'value' in property) setProperty(name, property.value);
    },
    applyGeneralProperties(properties) {
      if (Number.isFinite(properties.fps) && properties.fps > 0) { hostFps = properties.fps; if (ready) applyFps(); }
      if (localization && typeof properties.language === 'string') updateLanguage(properties.language);
    },
    setPaused(paused) { hostPaused = paused; if (ready) applyPause(); },
  };

  bridge.postMessage = message => {
    if (message.type !== 'live2d.ready') return;
    ready = true;
    for (const name of pending) apply(name);
    pending.clear();
    applyPause();
    applyVolume();
    applyFps();
    fillAnimations();
    positionSettings();
    corner.disabled = false;
  };
})();

