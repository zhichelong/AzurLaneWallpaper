window.createWebWallpaperPanel = ({send, esc, showToast, resourceTitle}) => {
  let dialog, itemId, media, task = false;
  const supports = item => ['live2d','spine'].includes(item?.kind);
  const caption = '导出为web...';
  const languages = {CN:'简体中文', JP:'日文', EN:'English'};
  const button = item => supports(item) ? `<button type="button" id="openWebWallpaper" class="subtle-button"${item.valid?'':' disabled'}>${caption}</button>` : '';
  const checkedSubtitles = () => Array.from(dialog.querySelectorAll('[name=subtitleLanguages]:checked'), input => input.value);

  function open(item) {
    if (!supports(item) || !item.valid || dialog) return;
    itemId = item.id;
    media = null;
    dialog = document.createElement('dialog');
    dialog.className = 'download-dialog web-wallpaper-dialog';
    dialog.innerHTML = `<header><h2>${caption} <span class="web-export-test-label">测试</span></h2><button class="resource-icon" type="button" aria-label="关闭" data-close>×</button></header>
      <form class="download-content">
        <h3 data-i18n-ignore>${esc(resourceTitle(item))}</h3>
        <label>目标 <select name="target" class="select-control">
          <option value="web">普通 Web</option><option value="lively">Lively</option><option value="wallpaperEngine">Wallpaper Engine</option>
        </select></label>
        <label>保存位置 <input class="text-control" name="directory" placeholder="留空使用 WebWallpapers 目录"></label>
        <button type="button" class="subtle-button" data-browse>选择目录…</button>
        <p data-help class="setting-desc"></p>
        <label class="web-export-checkbox"><input type="checkbox" name="voice" checked> 包含角色语音</label>
        <fieldset class="web-export-languages">
          <legend>导出的字幕语言（可多选）</legend>
          ${Object.entries(languages).map(([code, name]) =>
            `<label class="web-export-checkbox"><input type="checkbox" name="subtitleLanguages" value="${code}" checked> ${name}</label>`).join('')}
        </fieldset>
        <p data-media class="setting-desc"></p>
        <div class="resource-actions"><button class="primary-button" type="submit">导出</button></div>
        <p role="status" data-result></p><div class="resource-actions" data-actions hidden></div>
      </form>`;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.querySelector('[data-browse]').onclick = () => send('webWallpaper.browse');
    dialog.querySelector('select').onchange = updateHelp;
    const form = dialog.querySelector('form');
    form.addEventListener('change', event => {
      if (event.target.type === 'checkbox') updateMedia();
    });
    form.onsubmit = event => {
      event.preventDefault();
      if (task) return;
      const {target, directory, voice} = event.currentTarget.elements;
      send('webWallpaper.export', {itemId, target:target.value, directory:directory.value,
        voice:voice.checked, subtitleLanguages:checkedSubtitles(), fetchMissing:true});
    };
    dialog.addEventListener('close', () => { dialog.remove(); dialog = null; }, {once:true});
    document.body.append(dialog);
    updateHelp();
    updateMedia();
    updateBusy();
    AppI18n.apply(dialog);
    dialog.showModal();
    send('webWallpaper.media', {itemId});
  }

  function updateMedia() {
    const {voice} = dialog.querySelector('form').elements;
    const selected = checkedSubtitles();
    const notes = [];
    if (selected.length && !media?.languages)
      notes.push(AppI18n.translate('如果本地缺少所选语言的字幕，将先下载字幕，再导出 Web 壁纸。'));
    else if (selected.length) {
      const missing = selected.filter(code => !media.languages.includes(code));
      if (missing.length) {
        const names = missing.map(code => AppI18n.translate(languages[code])).join(' · ');
        notes.push(AppI18n.format('导出前将尝试下载这些字幕：{languages}', {languages:names}));
      }
    }
    if (voice.checked && !media?.voice)
      notes.push(AppI18n.translate('如果本地没有角色语音，将先下载语音，再导出 Web 壁纸。'));
    dialog.querySelector('[data-media]').textContent = notes.join(' ');
  }

  function updateHelp() {
    const target = dialog.querySelector('select').value;
    dialog.querySelector('[data-help]').textContent = ({
      web:'输出独立网页目录。解压后双击 run.bat 可在 Windows 浏览器中播放。',
      lively:'输出 ZIP，可直接拖入 Lively。建议使用 WebView2。',
      wallpaperEngine:'输出本地 Web 项目。可用 Wallpaper Engine 预览，或在编辑器中导入 index.html。',
    })[target];
  }

  function updateBusy() {
    if (!dialog) return;
    dialog.querySelector('button[type="submit"]').disabled = task;
    if (task) {
      dialog.querySelector('[data-result]').textContent = '正在导出 Web 壁纸…';
      dialog.querySelector('[data-actions]').hidden = true;
    }
  }

  function receive(message) {
    if (!message.type?.startsWith('webWallpaper.')) return false;
    if (message.type === 'webWallpaper.preview.error') {
      showToast(AppI18n.translate(message.error));
    } else if (message.type === 'webWallpaper.preview.ready') {
      return true;
    } else if (message.type === 'webWallpaper.directory') {
      if (dialog) dialog.querySelector('input').value = message.path;
    } else if (message.type === 'webWallpaper.media') {
      if (dialog && itemId === message.itemId) {
        media = message;
        updateMedia();
      }
    } else if (message.type === 'webWallpaper.progress') {
      if (dialog) dialog.querySelector('[data-result]').textContent = AppI18n.translate(message.progress);
    } else if (message.type === 'webWallpaper.started') {
      task = true;
      updateBusy();
    } else {
      task = message.busy === true;
      updateBusy();
      const success = message.type === 'webWallpaper.finished';
      if (!dialog) { showToast(success?'Web 壁纸已导出':message.error); return true; }
      const result = dialog.querySelector('[data-result]');
      const actions = dialog.querySelector('[data-actions]');
      actions.replaceChildren();
      actions.hidden = !success;
      result.textContent = success ? [AppI18n.translate('Web 壁纸已导出'), message.path, ...message.warnings.map(w => AppI18n.translate(w))].join('\n') : AppI18n.translate(message.error);
      if (success) {
        function action(text, command) {
          const btn = document.createElement('button');
          btn.type='button'; btn.className='subtle-button'; btn.textContent=text;
          btn.onclick=() => send(command);
          actions.append(btn);
        }
        if (message.target === 'web') action('在浏览器中预览', 'webWallpaper.preview');
        action('打开输出目录', 'webWallpaper.folder');
        if (message.target === 'lively') action('打开 Lively', 'webWallpaper.openHost');
        if (message.target === 'wallpaperEngine') action('在 Wallpaper Engine 中预览', 'webWallpaper.openHost');
      }
      AppI18n.apply(dialog);
    }
    return true;
  }
  return {supports, caption, button, open, receive};
};
