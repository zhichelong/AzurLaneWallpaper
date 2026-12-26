window.createWallpaperClear = ({send, esc, showToast}) => {
  let active = null;
  const options = [
    ['voice', '删除该角色音频'],
    ['subtitles', '删除字幕'],
    ['thumbnail', '删除实际画面缩略图'],
    ['metadata', '清空角色资料'],
    ['body', '删除壁纸本体'],
    ['palette', '删除色系']
  ];
  const usage = [['animation', '动画探索进度'], ['duration', '使用时长'], ['lastUsed', '上次使用及查看时间']];

  function open(item, title) {
    active?.dialog.close();
    const dialog = document.createElement('dialog');
    dialog.className = 'download-dialog wallpaper-clear-dialog';
    dialog.innerHTML = `<header><h2>清除壁纸数据</h2><button class="resource-icon" aria-label="关闭" data-close>×</button></header>
      <div class="download-content"><h3 data-i18n-ignore>${esc(title)}</h3><div data-clear-content role="status">正在检查可清除项目…</div></div>`;
    const entry = active = {id: item.id, dialog};
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      if (active === entry) active = null;
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    send('library.clear.review', {id: item.id});
  }

  function render(available) {
    const {id, dialog} = active;
    const field = ([key, label]) => `<label><input type="checkbox" value="${key}" ${available[key] ? key === 'body' ? 'checked' : '' : 'disabled'}> ${label}</label>`;
    const content = dialog.querySelector('[data-clear-content]');
    content.removeAttribute('role');
    content.innerHTML = `<p>只清除程序管理的数据。删除本体后保留壁纸卡片，使用时需重新下载。</p>
      <div class="wallpaper-clear-options">${options.slice(0, 4).map(field).join('')}
        <fieldset><legend>清空使用数据</legend>${usage.map(field).join('')}</fieldset>
        ${options.slice(4).map(field).join('')}
      </div>
      <p data-clear-error role="alert" hidden></p>
      <div class="dialog-actions"><button class="subtle-button" data-cancel>取消</button>
        <button class="primary-button" data-apply>确认清除</button></div>`;
    const checked = () => [...content.querySelectorAll('input:checked:not(:disabled)')].map(input => input.value);
    const apply = content.querySelector('[data-apply]');
    const sync = () => { apply.disabled = checked().length === 0; };
    content.addEventListener('change', sync);
    sync();
    content.querySelector('[data-cancel]').onclick = () => dialog.close();
    apply.onclick = () => {
      const actions = checked();
      if (!actions.length) return;
      apply.disabled = true;
      send('library.clear.apply', {id, actions});
    };
  }

  function receive(message) {
    if (!message.type?.startsWith('library.clear.')) return false;
    if (message.type === 'library.clear.done') showToast('已清除所选数据');
    if (!active || message.id !== active.id) return true;
    if (message.type === 'library.clear.review') render(message.available);
    if (message.type === 'library.clear.done') active.dialog.close();
    if (message.type === 'library.clear.error') {
      const error = active.dialog.querySelector('[data-clear-error]') || active.dialog.querySelector('[data-clear-content]');
      error.textContent = message.error;
      error.hidden = false;
      const apply = active.dialog.querySelector('[data-apply]');
      if (apply) apply.disabled = false;
    }
    return true;
  }
  return {open, receive};
};
