window.createUpdatePanel = ({send, esc, row, group, showToast}) => {
  let state = {phase:'idle', packages:[]};
  const top = document.getElementById('btnPortableUpdate');
  const label = text => AppI18n.translate(text);
  const size = bytes => `${(bytes / 1048576).toLocaleString(AppI18n.language,{maximumFractionDigits:1})} MiB`;
  const date = value => new Date(value).toLocaleString(AppI18n.language);
  const busy = () => ['checking','downloading','verifying','installing'].includes(state.phase);
  const phaseLabel = () => ({
    available:'有新版本', downloading:'下载中 {percent}%', verifying:'正在校验更新包…', ready:'安装并重启', installing:'正在退出并安装…',
  })[state.phase] || '有新版本';
  const statusText = () => {
    if (!state.supported) return label('当前程序目录不支持自动安装。');
    if (state.error) return label(state.error);
    if (state.phase === 'checking') return label('正在检查更新…');
    if (state.release) return `${label('有新版本')} · v${state.release.version}`;
    if (state.lastChecked) return label('已是最新版本');
    return '';
  };

  function about() {
    return group('应用更新', row('检查更新','',`<button id="updateCheck" type="button" class="subtle-button">检查更新</button>
      <p class="setting-desc" id="updateCheckStatus" role="status" data-i18n-ignore></p>`));
  }

  function resources() {
    return group('更新安装包', `<div id="updatePackageList"></div>`);
  }

  function renderPackages() {
    const target = document.getElementById('updatePackageList');
    if (!target) return;
    const packages = state.packages.map(pack => row(`v${pack.version}`, pack.name, `<span class="chip">${size(pack.size)}</span>
      ${pack.canDelete ? `<button type="button" class="subtle-button" data-update-remove="${esc(pack.name)}">删除安装包</button>` : ''}`));
    target.innerHTML = packages.length ? packages.join('') : row('暂无已下载的更新安装包','','');
    target.querySelectorAll('[data-update-remove]').forEach(button => button.onclick = () => {
      if (window.confirm('删除这个旧安装包？')) send('updates.remove', button.dataset.updateRemove);
    });
    AppI18n.apply(target);
  }

  function updateControls(includePackages = true) {
    top.hidden = !state.supported || !state.release;
    top.textContent = top.hidden ? '' : AppI18n.format(phaseLabel(), {percent:Math.min(100, Math.floor(100 * state.received / state.release.size))});
    const check = document.getElementById('updateCheck');
    if (check) {
      check.disabled = !state.supported || busy();
      const last = state.lastChecked ? ` · ${label('最近检查时间')} ${date(state.lastChecked)}` : '';
      document.getElementById('updateCheckStatus').textContent = statusText() + last;
      check.onclick = () => send('updates.check');
    }
    const dialog = document.getElementById('portableUpdateDialog');
    if (dialog && state.release) {
      dialog.querySelector('#updateVersionChange').textContent = `v${state.current} → v${state.release.version}`;
      dialog.querySelector('#updateReleaseSize').textContent = size(state.release.size) + (state.release.publishedAt ? ` · ${date(state.release.publishedAt)}` : '');
      const notes = dialog.querySelector('#updateReleaseNotes');
      const text = state.release.notes.trim() || label('此版本没有填写更新日志。');
      if (notes.textContent !== text) notes.textContent = text;
      const primary = dialog.querySelector('#updateDownloadOrInstall');
      primary.hidden = !['available','ready'].includes(state.phase);
      primary.textContent = label(state.phase === 'ready' ? '安装并重启' : '下载更新');
      dialog.querySelector('#updateCancelDownload').hidden = state.phase !== 'downloading';
      dialog.querySelector('#updateProgress').hidden = !busy();
      const progress = dialog.querySelector('progress');
      progress.max = state.release.size;
      if (state.phase === 'downloading') progress.value = state.received;
      else progress.removeAttribute('value');
      dialog.querySelector('#updateProgressLabel').textContent = top.textContent;
      dialog.querySelector('#updateDialogError').textContent = state.error ? label(state.error) : '';
    } else if (dialog) dialog.close();
    if (includePackages) renderPackages();
  }

  top.onclick = () => {
    if (!state.release || document.getElementById('portableUpdateDialog')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'download-dialog update-dialog';
    dialog.id = 'portableUpdateDialog';
    dialog.setAttribute('aria-labelledby','updateDialogTitle');
    dialog.innerHTML = `<header><h2 id="updateDialogTitle">应用更新</h2><button type="button" class="resource-icon" aria-label="关闭" data-close>×</button></header>
      <div class="download-content">
        <strong id="updateVersionChange"></strong><p id="updateReleaseSize" class="setting-desc"></p>
        <h3>更新日志</h3><div id="updateReleaseNotes" tabindex="0" data-i18n-ignore></div>
        <div id="updateProgress" role="status" hidden><progress aria-label="更新下载进度"></progress><span id="updateProgressLabel" data-i18n-ignore></span></div>
        <p id="updateDialogError" class="online-error" role="alert" data-i18n-ignore></p>
      </div>
      <footer class="dialog-actions"><button id="updateCancelDownload" type="button" class="subtle-button" hidden>取消下载</button>
        <button id="updateDownloadOrInstall" type="button" class="primary-button" data-i18n-ignore></button></footer>`;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.querySelector('#updateCancelDownload').onclick = () => send('updates.cancel');
    dialog.querySelector('#updateDownloadOrInstall').onclick = () => {
      if (state.phase === 'ready') {
        if (window.confirm('安装会关闭程序，完成后会自动重启。现在安装？')) send('updates.install', false);
      } else if (state.phase === 'available') send('updates.download');
    };
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    document.body.append(dialog);
    AppI18n.apply(dialog);
    updateControls(false);
    dialog.showModal();
  };

  function receive(message) {
    if (message.type === 'updates.activeTasks') {
      if (window.confirm('仍有下载或导出任务。中断这些任务并安装更新？')) send('updates.install', true);
      return true;
    }
    if (message.type === 'updates.error') { showToast(message.error); return true; }
    if (message.type !== 'updates.state') return false;
    state = {...message, packages:message.packages || state.packages};
    updateControls(Boolean(message.packages));
    return true;
  }

  return {about, resources, bind:updateControls, receive};
};
