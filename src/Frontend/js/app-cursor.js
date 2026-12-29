(() => {
  const host = window.__HOST__ || {};
  if (host.preview) return;
  const hiddenClass = 'alw-cursor-active';
  const rules = document.createElement('style');
  rules.textContent = `html.${hiddenClass}, html.${hiddenClass} *, html.${hiddenClass} *::before, html.${hiddenClass} *::after { cursor: none !important; }`;
  document.head.append(rules);
  const image = document.createElement('img');
  image.alt = '';
  image.id = 'app-custom-cursor';
  image.draggable = false;
  image.setAttribute('aria-hidden', 'true');
  Object.assign(image.style, {
    display: 'none', position: 'fixed', inset: '0 auto auto 0', pointerEvents: 'none',
    maxWidth: 'none', maxHeight: 'none', zIndex: '2147483647', margin: '0', padding: '0',
    border: '0', background: 'transparent'
  });
  document.body.append(image);
  let scheme, point, drawn, captureTarget, openPicker, drag = false, request = 0, timer = 0, step = 0;
  let cursorSize = host.cursorSize || {width:32, height:32};
  const loaded = new Map();
  const aliases = {
    'auto':'default', 'context-menu':'default', 'vertical-text':'text', 'cell':'crosshair',
    'no-drop':'not-allowed', 'grab':'move', 'grabbing':'move', 'all-scroll':'move',
    'n-resize':'ns-resize', 's-resize':'ns-resize', 'row-resize':'ns-resize',
    'e-resize':'ew-resize', 'w-resize':'ew-resize', 'col-resize':'ew-resize',
    'ne-resize':'nesw-resize', 'sw-resize':'nesw-resize', 'nw-resize':'nwse-resize', 'se-resize':'nwse-resize'
  };

  function hide() {
    document.documentElement.classList.remove(hiddenClass);
    placeImage(document.body, null);
    image.style.display = 'none';
    clearTimeout(timer);
    drawn = null;
  }
  function placeImage(parent, picker) {
    if (openPicker === picker && image.parentNode === parent) return;
    if (openPicker) {
      if (image.matches(':popover-open')) image.hidePopover();
      image.removeAttribute('popover');
    }
    if (image.parentNode !== parent) parent.append(image);
    if (picker) {
      image.popover = 'manual';
      image.showPopover();
    }
    openPicker = picker;
  }
  function paintFrame() {
    const { pack, urls } = drawn;
    const index = pack.sequence[step];
    const hotspot = pack.frames[index];
    const frame = urls[index];
    const pixelRatio = window.devicePixelRatio || 1;
    const scale = Math.min(cursorSize.width / frame.naturalWidth, cursorSize.height / frame.naturalHeight) / pixelRatio;
    if (image.src !== frame.src) image.src = frame.src;
    image.style.width = `${frame.naturalWidth * scale}px`;
    image.style.height = `${frame.naturalHeight * scale}px`;
    image.style.transform = `translate(${point.x - hotspot.x * scale}px, ${point.y - hotspot.y * scale}px)`;
  }
  function tick() {
    clearTimeout(timer);
    const { pack } = drawn;
    if (pack.sequence.length > 1) timer = setTimeout(() => {
      step = (step + 1) % pack.sequence.length;
      paintFrame();
      tick();
    }, pack.delays[step]);
  }
  function prepare(role) {
    if (loaded.has(role)) return loaded.get(role);
    const pack = scheme.roles[role];
    const item = {pack, urls:[], ready:false};
    loaded.set(role, item);
    const frames = pack.frames.map((_, i) => {
      const frame = new Image();
      frame.src = `https://index.local/data/cursor-schemes/${scheme.id}/${role}/${i}.png`;
      return frame;
    });
    Promise.all(frames.map(frame => frame.decode())).then(() => {
      item.urls = frames;
      item.ready = true;
      schedule();
    }).catch(() => {});
    return item;
  }
  function update() {
    request = 0;
    if (!scheme || !point || drag || document.hidden) { hide(); return; }
    const target = document.elementFromPoint(point.x, point.y);
    if (!target) { hide(); return; }
    document.documentElement.classList.remove(hiddenClass);
    const cursor = getComputedStyle(captureTarget?.isConnected ? captureTarget : target).cursor.split(',').at(-1).trim();
    if (cursor === 'none') { hide(); return; }
    const role = aliases[cursor] || cursor;
    const base = prepare('default');
    const desired = Object.hasOwn(scheme.roles, role) ? prepare(role) : base;
    const visual = desired.ready ? desired : base.ready ? base : null;
    if (!visual) { hide(); return; }
    const picker = host.surface === 'settings' ? document.querySelector('select:open') : null;
    const parent = target.closest('dialog[open]') || document.body;
    placeImage(parent, picker);
    image.style.display = 'block';
    document.documentElement.classList.add(hiddenClass);
    if (drawn !== visual) { drawn = visual; step = 0; tick(); }
    paintFrame();
  }
  function schedule() { if (!request && scheme) request = requestAnimationFrame(update); }
  function move(event) {
    if (event.pointerType !== 'mouse') return;
    drag = false;
    point = {x:event.clientX, y:event.clientY};
    schedule();
  }
  // Canvas panning stops propagation, so track mouse input before it reaches the canvas.
  for (const event of ['pointermove','pointerover','pointerdown','pointerup']) window.addEventListener(event, move, {capture:true, passive:true});
  window.addEventListener('gotpointercapture', event => {
    if (event.pointerType === 'mouse') { captureTarget = event.target; schedule(); }
  }, true);
  window.addEventListener('lostpointercapture', event => {
    if (event.pointerType === 'mouse') { captureTarget = null; schedule(); }
  }, true);
  function leave() { point = null; hide(); }
  window.addEventListener('pointerout', event => { if (event.pointerType === 'mouse' && !event.relatedTarget) leave(); }, true);
  window.addEventListener('pointercancel', event => { if (event.pointerType === 'mouse') leave(); }, true);
  for (const event of ['dragstart','dragenter','dragover']) document.addEventListener(event, () => { drag = true; hide(); });
  window.addEventListener('blur', leave);
  window.addEventListener('click', schedule, true);
  window.addEventListener('keydown', schedule, true);
  window.addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  document.addEventListener('scroll', schedule, {passive:true, capture:true});
  function select(active) {
    if (active?.id === scheme?.id) return;
    hide();
    loaded.clear();
    scheme = active && /^[a-f0-9]{32}$/.test(active.id) && active.roles?.default ? active : null;
    document.documentElement.classList.toggle('alw-custom-cursor', Boolean(scheme));
    if (scheme) { prepare('default'); schedule(); }
  }
  select(host.cursor);
  window.chrome?.webview?.addEventListener('message', ({data}) => {
    if (data?.type === 'cursor.active' || data?.type === 'cursor.state') select(data.active);
    if (data?.type === 'cursor.size') {
      cursorSize = data.size;
      schedule();
    }
  });
})();
