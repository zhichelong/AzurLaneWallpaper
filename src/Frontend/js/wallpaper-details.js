const fields = ['name', 'skinId', 'fps', 'sceneId', 'motion', 'uptime', 'directory'];
const labels = {
  'zh-CN': ['壁纸', '皮肤 ID', '帧率', '场景 ID', '动画', '运行时长', '项目目录'],
  en: ['Wallpaper', 'Skin ID', 'Frame rate', 'Scene ID', 'Animation', 'Session time', 'Project folder'],
  ja: ['壁紙', 'スキン ID', 'フレームレート', 'シーン ID', 'アニメーション', '実行時間', 'プロジェクトフォルダー'],
};
const staticLabels = {'zh-CN':'静态', en:'Static', ja:'静止画'};

function sessionTime(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}

export function createWallpaperDetails({host, bridge, state, video, staticPicture = false}) {
  if (!host?.wallpaperDetails || host.preview || host.webExport || !bridge) return null;

  let details = host.wallpaperDetails;
  let panel, started, timer, frames = 0, lastPoll = 0, lastVideoFrame;
  const values = new Map();

  function render() {
    const now = performance.now();
    const sample = state();
    const quality = values.has('fps') ? video?.getVideoPlaybackQuality?.() : null;
    const frame = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : null;
    const count = frame === null ? frames : frame - (lastVideoFrame ?? frame);
    const fps = staticPicture ? staticLabels[details.language] ?? staticLabels.en
      : sample.paused || video?.paused ? '0 FPS'
      : lastPoll && now > lastPoll ? Math.round(Math.max(0, count) * 1000 / (now - lastPoll)) + ' FPS' : '—';
    lastPoll = now;
    lastVideoFrame = frame;
    frames = 0;

    const data = {...details.identity, ...sample, fps, uptime:sessionTime(Math.floor((now - started) / 1000))};
    for (const [key, label] of values) {
      const text = String(data[key] ?? '—');
      if (label.textContent !== text) label.textContent = text;
    }
  }

  function updatePanel() {
    if (!panel) return;
    clearInterval(timer);
    timer = undefined;
    panel.replaceChildren();
    values.clear();
    panel.hidden = !details.options.visible;
    if (panel.hidden) return;

    let group;
    const fieldLabels = labels[details.language] ?? labels.en;
    for (const key of details.options.order) {
      const field = details.options.fields[key];
      if (!field?.enabled) continue;
      if (!group || field.breakBefore) {
        group = document.createElement('div');
        group.className = 'wallpaper-details-line';
        panel.append(group);
      }
      const row = document.createElement('div');
      row.className = 'wallpaper-details-row';
      row.style.color = field.color;
      row.style.fontSize = field.size + 'px';
      row.dataset.detail = key;
      const label = document.createElement('span');
      label.className = 'wallpaper-details-label';
      label.textContent = fieldLabels[fields.indexOf(key)];
      const text = document.createElement('span');
      text.className = 'wallpaper-details-value';
      row.append(label, text);
      group.append(row);
      values.set(key, text);
    }
    if (!values.size) return;
    lastPoll = 0;
    frames = 0;
    lastVideoFrame = undefined;
    render();
    timer = setInterval(render, 750);
  }

  function receive(event) {
    if (event.data?.type !== 'wallpaper.details') return;
    const next = event.data.value;
    details = {...next, identity:next.identity?.id === host.resource.id ? next.identity : details.identity};
    updatePanel();
  }

  function shortcut(event) {
    if (!panel || event.defaultPrevented || event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey ||
        event.metaKey || event.target?.closest?.('input,textarea,select,button,a,[contenteditable=true]')) return;
    event.preventDefault();
    if (!event.repeat) bridge.postMessage({type:'settings.command',command:'wallpaper.details.toggle'});
  }

  bridge.addEventListener('message', receive);
  window.addEventListener('keydown', shortcut);
  return {
    ready() {
      started = performance.now();
      panel = document.createElement('aside');
      panel.className = 'wallpaper-details-overlay';
      document.body.append(panel);
      updatePanel();
    },
    frame() { if (values.has('fps')) frames++; },
    dispose() {
      clearInterval(timer);
      bridge.removeEventListener('message', receive);
      window.removeEventListener('keydown', shortcut);
      panel?.remove();
    },
  };
}

