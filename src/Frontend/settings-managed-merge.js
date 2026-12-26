window.createManagedMerge = ({send, esc, render, state}) => {
  const panels = {wallpaper: {}, voice: {}};
  const current = () => state.menuId === 'tools' ? ({wallpaper: 'wallpaper', audio: 'voice'})[state.tabId] : null;
  const size = bytes => new Intl.NumberFormat(AppI18n.language, {maximumFractionDigits: 2}).format(bytes / 1048576) + ' MiB';
  let busy = null;

  function html(kind) {
    const {preview, result, status, error} = panels[kind];
    const wallpaper = kind === 'wallpaper';
    const message = result && (wallpaper
      ? AppI18n.format('已迁移 {moved} 个壁纸，移除 {removed} 个 CN 重复对象。', result)
      : AppI18n.format('已合并 {count} 个文件，释放 {size}，跳过 {skipped} 个文件。', {
      count: result.count, size: size(result.bytes), skipped: result.skipped
    }));
    const eligible = wallpaper ? preview?.cnDirectory : preview?.count;
    return `<section class="settings-group">
      <header class="group-head"><h2>${wallpaper ? '合并服务器资源' : '合并重复角色语音'}</h2></header>
      <div class="audio-tool-controls">
        <p>${wallpaper ? '将 CN 独有壁纸移到 International。同名对象保留 International 的整套文件，移除 CN 对象及其文件。' : '同一角色的相同语音文件共用一份存储，保留各换装的配音、动作和字幕关联。'}</p>
        <p>仅处理程序目录内的下载资源，用户导入目录不参与合并。</p>
        <div><button id="managedMergeScan" class="subtle-button" ${busy ? 'disabled' : ''}>扫描可合并文件</button>
        ${eligible ? `<button id="managedMergeApply" class="primary-button" ${busy ? 'disabled' : ''}>确认合并</button>` : ''}
        ${busy === kind && (!wallpaper || status === '正在扫描可合并文件…') ? '<button id="managedMergeCancel" class="subtle-button">取消操作</button>' : ''}</div>
        ${preview ? previewHtml(preview, wallpaper) : ''}
        ${status || message ? `<p role="status">${esc(status || '')} ${esc(message || '')}</p>` : ''}
        ${result?.remaining ? '<p>CN 目录仍有未纳入合并的内容，已保留。</p>' : ''}
        ${error ? `<p role="alert">${esc(error)}</p>` : ''}
      </div>
    </section>`;
  }

  function previewHtml(preview, wallpaper) {
    if (wallpaper && !preview.cnDirectory) return '<p>没有旧 CN 下载目录。</p>';
    if (!wallpaper && !preview.count) return '<p>没有发现可合并的文件。</p>';
    const summary = wallpaper
      ? AppI18n.format('将迁移 {moved} 个壁纸，移除 {removed} 个 CN 重复对象。', preview)
      : AppI18n.format('可合并 {count} 个文件，最多可释放 {size}。', {count: preview.count, size: size(preview.bytes)});
    const rows = wallpaper
      ? preview.packages.map(({kind, asset, duplicate}) => `<p><code>${esc(kind)}/${esc(asset)}</code> · ${duplicate ? '保留 International，移除 CN' : '移至 International'}</p>`)
      : preview.files.map(({keep, replace}) => `<p data-i18n-ignore>${esc(replace)} → ${esc(keep)}</p>`);
    return `<p>${esc(summary)}</p>${rows.length ? `<details><summary>查看合并清单（最多 100 项）</summary>
      <div class="audio-plan-files">${rows.join('')}</div></details>` : ''}`;
  }

  function bind() {
    const kind = current();
    if (!kind) return;
    const panel = panels[kind];
    const start = action => {
      busy = kind;
      panel.error = null;
      panel.result = null;
      panel.status = action === 'scan' ? '正在扫描可合并文件…' : '正在合并文件…';
      if (action === 'scan') panel.preview = null;
      send('managed.merge.' + action, {kind, id: panel.preview?.id});
      render(true);
    };
    document.getElementById('managedMergeScan')?.addEventListener('click', () => start('scan'));
    document.getElementById('managedMergeApply')?.addEventListener('click', () => start('apply'));
    document.getElementById('managedMergeCancel')?.addEventListener('click', () => send('managed.merge.cancel', {kind}));
  }

  function receive(message) {
    if (!message.type?.startsWith('managed.merge.') || !Object.hasOwn(panels, message.kind)) return false;
    const panel = panels[message.kind];
    busy = null;
    panel.status = null;
    if (message.type === 'managed.merge.preview') panel.preview = message;
    if (message.type === 'managed.merge.error') panel.error = message.error;
    if (message.type === 'managed.merge.done') {
      panel.preview = null;
      panel.result = message;
    }
    if (message.cancelled || message.type === 'managed.merge.cancelled') panel.status = '操作已取消。';
    if (current()) render(true);
    return true;
  }

  return {html, bind, receive};
};
