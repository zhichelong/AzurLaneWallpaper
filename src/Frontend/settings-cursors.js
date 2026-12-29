window.createCursorPanel = ({send, esc, group, row, select, showToast}) => {
  let state = {selected:null, schemes:[]}, busy = false;
  const section = () => document.getElementById('cursorSettings');
  function content() {
    const options = [['system','系统光标'], ...state.schemes.map(scheme => [scheme.id, scheme.name])];
    const current = state.schemes.find(scheme => scheme.id === state.selected);
    const disabled = busy ? ' disabled' : '';
    return group('鼠标', [
      row('当前鼠标方案','应用于壁纸和设置窗口。',select('cursorScheme',options,state.selected || 'system',busy)),
      row('导入鼠标方案','拖入包含 .cur 或 .ani 的 ZIP 文件或文件夹。',`<div class="resource-actions">
        <button type="button" id="cursorImportZip" class="subtle-button"${disabled}>导入 ZIP</button>
        <button type="button" id="cursorImportFolder" class="subtle-button"${disabled}>导入文件夹</button>
        </div>`),
      ...(current?[row('管理鼠标方案','',`<div class="resource-actions">
        <button type="button" id="cursorRename" class="subtle-button"${disabled}>重命名</button>
        <button type="button" id="cursorDelete" class="subtle-button"${disabled}>删除方案</button>
        </div>`)]:[]),
      busy?'<p class="setting-desc" role="status">正在导入鼠标方案…</p>':''
    ]);
  }
  function bind() {
    const root = section();
    if (!root) return;
    root.querySelectorAll('#cursorScheme option[value]:not([value=system])').forEach(option => { option.dataset.i18nIgnore = ''; });
    root.querySelector('#cursorScheme').onchange = event => send('cursor.select', event.target.value === 'system' ? null : event.target.value);
    root.querySelector('#cursorImportZip').onclick = () => send('cursor.importZip');
    root.querySelector('#cursorImportFolder').onclick = () => send('cursor.importFolder');
    const selected = state.schemes.find(scheme => scheme.id === state.selected);
    if (!selected) return;
    root.querySelector('#cursorRename').onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.className = 'favorite-editor';
      dialog.innerHTML = `<form method="dialog"><h2>重命名鼠标方案</h2>
        <input class="text-control" type="text" maxlength="80" aria-label="鼠标方案名称" value="${esc(selected.name)}" required>
        <div class="dialog-actions"><button type="button" data-cancel class="subtle-button">取消</button><button class="primary-button">保存</button></div></form>`;
      const input = dialog.querySelector('input');
      dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
      dialog.querySelector('form').onsubmit = event => {
        if (!input.value.trim()) { event.preventDefault(); return; }
        send('cursor.rename', {id:selected.id,name:input.value.trim()});
      };
      dialog.addEventListener('close', () => dialog.remove(), {once:true});
      document.body.append(dialog);
      dialog.showModal();
      input.select();
    };
    root.querySelector('#cursorDelete').onclick = () => {
      if (window.confirm('删除当前鼠标方案？')) send('cursor.delete', selected.id);
    };
  }
  function receive(message) {
    if (message.type === 'cursor.error') { showToast(message.error); return true; }
    if (message.type !== 'cursor.state') return false;
    state = message.state;
    busy = message.importing;
    const root = section();
    if (root) {
      root.innerHTML = content();
      bind();
      AppI18n.apply(root);
    }
    return true;
  }
  return {html:() => `<div id="cursorSettings">${content()}</div>`, bind, receive};
};
