window.createAppIconPanel = ({send, group, row, select, showToast}) => {
  let style = window.__HOST__?.iconStyle === 'classic' ? 'classic' : 'wave';
  const icon = () => style === 'classic' ? 'brand/classic.ico' : 'brand/app.ico';

  function html() {
    return group('程序图标', [
      row('图标样式', '应用于窗口、任务栏和程序快捷方式。', `<div class="app-icon-picker">
        <img id="appIconPreview" src="${icon()}" width="32" height="32" alt="">
        ${select('appIconStyle', [['wave','海浪 A（默认）'],['classic','旧版双波浪']], style)}
      </div>`),
      row('程序快捷方式', '', `<div class="resource-actions">
        <button id="appIconCreateShortcut" class="subtle-button" type="button">创建快捷方式…</button>
        <button id="appIconUpdateShortcut" class="subtle-button" type="button">更新现有快捷方式…</button>
      </div>`),
    ]);
  }

  function update() {
    document.getElementById('appBrandIcon').src = icon();
    const picker = document.getElementById('appIconStyle');
    if (picker) {
      picker.value = style;
      document.getElementById('appIconPreview').src = icon();
    }
  }

  function bind() {
    const picker = document.getElementById('appIconStyle');
    if (!picker) return;
    picker.onchange = () => send('appIcon.select', picker.value);
    document.getElementById('appIconCreateShortcut').onclick = () => send('appIcon.createShortcut');
    document.getElementById('appIconUpdateShortcut').onclick = () => send('appIcon.updateShortcut');
  }

  function receive(message) {
    if (message.type === 'appIcon.shortcutSaved') { showToast('快捷方式图标已保存'); return true; }
    if (message.type !== 'appIcon.changed' && message.type !== 'appIcon.error') return false;
    style = message.style === 'classic' ? 'classic' : 'wave';
    update();
    if (message.type === 'appIcon.error') showToast(message.error);
    return true;
  }

  update();
  return {html, bind, receive};
};
