window.createVariablesPanel = ({currentItem, runtime, send, esc, pageHead, showContextActions, showToast}) => {
  const format = (text, values) => AppI18n.format(text, values);
  const noteKey = name => 'variable:' + name;
  let previousList, previousKey, pendingLookup, locationDialog, progress;
  let skipCompleted = localStorage.getItem('alw.variables.skipCompleted') !== 'false';

  function syncProgress() {
    const button = document.getElementById('scanInteractionVariables');
    if (!button) return;
    const output = document.getElementById('interactionVariableProgress');
    button.disabled = progress?.busy === true;
    output.textContent = progress ? format(
      progress.busy ? '正在统计 {done}/{total} · 跳过 {skipped} · 失败 {failed}'
        : '统计完成 {done}/{total} · 跳过 {skipped} · 失败 {failed}', progress) : '';
  }

  function html() {
    return pageHead('变量', '这里显示能找到指导框的 0 / 1 开关。右键可跳转到对应姿态或添加备注。') +
      `<section class="variable-index-controls">
        <button id="scanInteractionVariables" class="subtle-button">获取所有 Live2D 可互动的布尔类型变量数</button>
        <label><input id="skipCompletedVariables" type="checkbox" ${skipCompleted ? 'checked' : ''}> 跳过完成的</label>
        <output id="interactionVariableProgress" data-i18n-ignore role="status"></output>
      </section><div id="variableList"></div>`;
  }

  function selectLocation(itemId, request, targets) {
    const choose = target => send('variable.goto', {itemId, request, sceneId:target.sceneId, poseId:target.poseId});
    if (targets.length === 1) {
      choose(targets[0]);
      return;
    }
    locationDialog?.close();
    const dialog = document.createElement('dialog');
    locationDialog = dialog;
    dialog.className = 'note-dialog variable-scenes-dialog';
    dialog.innerHTML = `<form method="dialog">
      <h3>选择场景或姿态</h3>
      <div class="variable-scenes" aria-label="可互动的场景或姿态"></div>
      <div class="library-toolbar"><button class="subtle-button">取消</button></div>
    </form>`;
    const list = dialog.querySelector('.variable-scenes');
    const showScene = new Set(targets.map(target => target.sceneId)).size > 1;
    const labels = new Set();
    for (const target of targets) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'subtle-button';
      const label = AppI18n.translate(target.label);
      const heading = showScene ? AppI18n.translate(target.sceneLabel) + ' · ' + label : label;
      button.textContent = labels.has(heading) ? heading + ' · ' + target.poseId : heading;
      labels.add(heading);
      button.dataset.i18nIgnore = '';
      button.addEventListener('click', () => {
        dialog.close();
        if (currentItem()?.id === itemId) choose(target);
      });
      list.append(button);
    }
    dialog.addEventListener('close', () => {
      if (locationDialog === dialog) locationDialog = null;
      dialog.remove();
    });
    document.body.append(dialog);
    AppI18n.apply(dialog);
    dialog.showModal();
  }

  function receive(message) {
    if (message.type === 'variable.index.progress') {
      progress = message;
      syncProgress();
      return true;
    }
    if (message.type !== 'variable.locations' && message.type !== 'variable.goto.result') return false;
    if (message.itemId !== currentItem()?.id) return true;
    if (message.type === 'variable.goto.result') {
      if (message.error) showToast(AppI18n.translate(message.error));
      return true;
    }
    if (message.request !== pendingLookup) return true;
    pendingLookup = null;
    if (message.error) showToast(AppI18n.translate(message.error));
    else if (!message.targets.length) showToast(AppI18n.translate('没有找到可直接互动的场景。'));
    else selectLocation(message.itemId, message.request, message.targets);
    return true;
  }

  function editNote(item, name) {
    const dialog = document.createElement('dialog');
    dialog.className = 'note-dialog';
    dialog.innerHTML = `<form method="dialog">
      <h3>备注名称 · <span data-i18n-ignore>${esc(name)}</span></h3>
      <input class="text-control" name="note" aria-label="备注名称" maxlength="120" value="${esc(item.notes?.[noteKey(name)] || '')}" autofocus>
      <div class="library-toolbar">
        <button value="save" class="primary-button">保存</button>
        <button value="cancel" class="subtle-button" formnovalidate>取消</button>
      </div>
    </form>`;
    dialog.addEventListener('close', () => {
      if (dialog.returnValue === 'save') {
        send('library.note', {id:item.id, key:noteKey(name), text:dialog.querySelector('input').value.trim()});
      }
      dialog.remove();
    });
    document.body.append(dialog);
    AppI18n.apply(dialog);
    dialog.showModal();
  }

  function sync() {
    const list = document.querySelector('#variableList');
    if (!list) return;
    syncProgress();
    document.getElementById('scanInteractionVariables').onclick = () => {
      progress = {busy:true, done:0, total:0, skipped:0, failed:0};
      syncProgress();
      send('variable.index.scan', {skipCompleted});
    };
    document.getElementById('skipCompletedVariables').onchange = event => {
      skipCompleted = event.target.checked;
      localStorage.setItem('alw.variables.skipCompleted', String(skipCompleted));
    };
    const item = currentItem();
    const snapshot = runtime();
    const live = item?.kind === 'live2d';
    const rows = live && snapshot?.itemId === item.id ? snapshot.rows : null;
    const failed = live && snapshot?.itemId === item.id && snapshot.indexFailed;
    const key = JSON.stringify([item?.id, live, failed, rows?.map(row => [row.name, row.areas, item.notes?.[noteKey(row.name)]])]);
    if (list !== previousList || key !== previousKey) {
      previousList = list;
      previousKey = key;
      if (!rows?.length) {
        const message = !live ? '请先使用一个 Live2D 壁纸。'
          : failed ? '无法读取当前壁纸的互动变量。'
          : !rows ? '正在读取当前壁纸的变量…' : '当前壁纸没有可互动的 0 / 1 开关。';
        list.innerHTML = `<p class="resource-empty">${esc(message)}</p>`;
      } else {
        list.innerHTML = `<table class="variable-table">
          <thead><tr><th scope="col">变量名称</th><th scope="col">指导框</th><th scope="col">备注名称</th><th scope="col">开关状态</th></tr></thead>
          <tbody>${rows.map(row => `<tr data-variable="${esc(row.name)}">
            <th scope="row" data-i18n-ignore>${esc(row.name)}</th>
            <td data-i18n-ignore>${esc(row.areas.join(' · '))}</td>
            <td class="variable-note" data-i18n-ignore>${esc(item.notes?.[noteKey(row.name)] || '—')}</td>
            <td><button type="button" class="variable-switch" role="switch">
              <span class="variable-switch-label" aria-hidden="true"></span>
              <span class="variable-switch-track" aria-hidden="true"></span>
            </button></td>
          </tr>`).join('')}</tbody>
        </table>`;
      }
      AppI18n.apply(list);
    }
    const byName = new Map((rows || []).map(row => [row.name, row]));
    for (const tr of list.querySelectorAll('[data-variable]')) {
      const row = byName.get(tr.dataset.variable);
      const button = tr.querySelector('button');
      button.setAttribute('aria-checked', String(row.enabled));
      button.setAttribute('aria-label', format('{name} 开关', {name:row.name}));
      button.querySelector('.variable-switch-label').textContent = AppI18n.translate(row.enabled ? '开' : '关');
    }
    list.onclick = event => {
      const button = event.target.closest('.variable-switch');
      if (!button) return;
      const row = byName.get(button.closest('[data-variable]').dataset.variable);
      send('variable.toggle', {itemId:item.id, name:row.name, enabled:!row.enabled});
    };
    list.oncontextmenu = event => {
      const row = event.target.closest('[data-variable]');
      if (!row) return;
      const name = row.dataset.variable;
      showContextActions(event, [
        {label:'备注', run:()=>editNote(item, name)},
        {label:'跳转至含此变量的场景', run:()=>{
          const request = pendingLookup = crypto.randomUUID();
          send('variable.locations', {itemId:item.id, name, request});
        }},
      ]);
    };
  }

  return {html, sync, receive};
};

