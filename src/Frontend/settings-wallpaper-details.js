window.createWallpaperDetailsPanel = ({state, send, esc, group, row, toggle}) => {
  const names = {
    name:'角色／壁纸名称', skinId:'皮肤 ID', fps:'当前帧率', sceneId:'当前场景 ID',
    motion:'当前动画', uptime:'本次运行时长', directory:'项目目录',
  };

  function html() {
    const options = state.wallpaperDetails;
    if (!options) return '';
    const fields = options.order.map(key => {
      const field = options.fields[key];
      return `
      <fieldset class="wallpaper-detail-field" data-wallpaper-detail="${key}">
        <legend><label><input type="checkbox" name="enabled"${field.enabled?' checked':''}> ${esc(names[key])}</label></legend>
        <button type="button" class="detail-grip" title="拖动排序" aria-label="${esc(names[key])} · 拖动排序">
          <svg viewBox="0 0 16 22" width="18" height="22" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="5" r="1.7"/><circle cx="11" cy="5" r="1.7"/>
            <circle cx="5" cy="11" r="1.7"/><circle cx="11" cy="11" r="1.7"/>
            <circle cx="5" cy="17" r="1.7"/><circle cx="11" cy="17" r="1.7"/>
          </svg>
        </button>
        <label>文字颜色 <input type="color" name="color" value="${esc(field.color)}"></label>
        <label>字号 (px) <input type="number" class="text-control" name="size" min="10" max="72" value="${field.size}"></label>
        <label class="detail-break"><input type="checkbox" name="breakBefore"${field.breakBefore?' checked':''}> 换行</label>
      </fieldset>`;
    }).join('');
    return group('显示详情信息', [
      row('在壁纸窗口显示', '按 Tab 切换显示。信息从左上角开始，排满自动换行。勾选「换行」让该项另起一行。', toggle('showWallpaperDetails', options.visible)),
      `<div class="wallpaper-detail-fields">${fields}</div>`,
    ]);
  }

  function bindOrder(list) {
    const cards = () => Array.from(list.children);
    const save = () => send('wallpaper.details.order', cards().map(card => card.dataset.wallpaperDetail));
    let drag;
    list.onpointerdown = event => {
      const handle = event.target.closest('.detail-grip');
      if (!handle || drag || event.button !== 0) return;
      event.preventDefault();
      const card = handle.closest('fieldset');
      drag = {card, pointer:event.pointerId, original:cards()};
      list.setPointerCapture(event.pointerId);
      card.classList.add('detail-moving');
    };
    list.onpointermove = event => {
      if (drag?.pointer !== event.pointerId) return;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-wallpaper-detail]');
      if (!target || target === drag.card || target.parentNode !== list) return;
      const items = cards();
      list.insertBefore(drag.card, items.indexOf(drag.card) < items.indexOf(target) ? target.nextSibling : target);
    };
    function finish(event) {
      if (drag?.pointer !== event.pointerId) return;
      const {card, original} = drag;
      drag = null;
      card.classList.remove('detail-moving');
      if (event.type !== 'pointerup') list.append(...original);
      else if (cards().some((item, i) => item !== original[i])) save();
    }
    list.onpointerup = list.onlostpointercapture = list.onpointercancel = finish;
    list.onkeydown = event => {
      const handle = event.target.closest('.detail-grip');
      if (!handle || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const card = handle.closest('fieldset');
      const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
      const neighbor = forward ? card.nextElementSibling : card.previousElementSibling;
      if (!neighbor) return;
      list.insertBefore(card, forward ? neighbor.nextSibling : neighbor);
      handle.focus();
      save();
    };
  }

  function bind() {
    const visible = document.querySelector('#showWallpaperDetails');
    visible?.addEventListener('change', () => send('wallpaper.details.show', visible.checked));
    const list = document.querySelector('.wallpaper-detail-fields');
    if (!list) return;
    bindOrder(list);
    for (const field of list.children) {
      field.addEventListener('change', () => {
        const read = name => field.querySelector(`[name=${name}]`);
        const key = field.dataset.wallpaperDetail;
        const previous = state.wallpaperDetails.fields[key];
        const input = read('size');
        input.value = Number.isFinite(input.valueAsNumber)
          ? Math.round(Math.min(72, Math.max(10, input.valueAsNumber))) : previous.size;
        send('wallpaper.details.field', {key, field: {
          enabled:read('enabled').checked, color:read('color').value,
          size:input.valueAsNumber, breakBefore:read('breakBefore').checked,
        }});
      });
    }
  }

  function receive(options) {
    state.wallpaperDetails = options;
    const visible = document.querySelector('#showWallpaperDetails');
    if (visible) visible.checked = options.visible;
  }

  return {html, bind, receive};
};

