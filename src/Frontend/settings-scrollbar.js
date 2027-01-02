(() => {
  const area = document.getElementById('scrollArea');
  const track = document.getElementById('cursorScrollbar');
  const content = document.getElementById('content');
  const root = document.documentElement;
  const nested = '.scroll-list,.resource-detail-scroll,.current-wallpaper-details,.library-filter-popover,.layer-preview-pane,.layer-pick-results';
  const numbers = 'input[type=number]:not([step=any]):not([readonly]):not(:disabled)';
  const rails = new Map();
  const fields = new Map();
  let scheduled = 0;
  const customCursor = () => root.classList.contains('alw-custom-cursor');

  function scrollbar(scroller, rail) {
    const thumb = rail.firstElementChild;
    let drag, thumbHeight = 0;
    function finish() {
      if (!drag) return;
      const { pointerId } = drag;
      drag = null;
      rail.classList.remove('dragging');
      if (rail.hasPointerCapture(pointerId)) rail.releasePointerCapture(pointerId);
    }
    function update(show, height) {
      const overflow = scroller.scrollHeight - scroller.clientHeight;
      const hidden = !show || overflow <= 0;
      if (rail.hidden !== hidden) rail.hidden = hidden;
      if (rail.hidden) { finish(); return; }
      const length = height ?? rail.clientHeight;
      thumbHeight = Math.min(length, Math.max(24, length * scroller.clientHeight / scroller.scrollHeight));
      thumb.style.height = `${thumbHeight}px`;
      thumb.style.top = `${scroller.scrollTop / overflow * (length - thumbHeight)}px`;
    }
    rail.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      if (event.target !== thumb) {
        scroller.scrollTop += Math.sign(event.clientY - thumb.getBoundingClientRect().top) * scroller.clientHeight;
        return;
      }
      drag = { pointerId: event.pointerId, y: event.clientY, scrollTop: scroller.scrollTop };
      rail.setPointerCapture(event.pointerId);
      rail.classList.add('dragging');
    });
    rail.addEventListener('pointermove', event => {
      if (drag?.pointerId !== event.pointerId) return;
      const travel = rail.clientHeight - thumbHeight;
      if (travel > 0) scroller.scrollTop = drag.scrollTop + (event.clientY - drag.y) / travel * (scroller.scrollHeight - scroller.clientHeight);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      rail.addEventListener(event, input => { if (drag?.pointerId === input.pointerId) finish(); });
    rail.addEventListener('wheel', event => {
      if (event.ctrlKey) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scroller.clientHeight : 1;
      event.preventDefault();
      scroller.scrollBy(event.deltaX * unit, event.deltaY * unit);
    }, {passive:false});
    return {update, finish};
  }

  function stepper(input, buttons) {
    for (const [direction, label, glyph] of [[1, '增大数值', '▴'], [-1, '减小数值', '▾']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.setAttribute('aria-label', label);
      button.textContent = glyph;
      button.onpointerdown = event => event.preventDefault();
      button.onclick = () => {
        if (input.disabled || input.readOnly) return;
        const previous = input.value;
        try { direction > 0 ? input.stepUp() : input.stepDown(); }
        catch { return; }
        input.focus({preventScroll:true});
        if (input.value === previous) return;
        input.dispatchEvent(new Event('input', {bubbles:true}));
        input.dispatchEvent(new Event('change', {bubbles:true}));
      };
      buttons.append(button);
    }
  }

  // Attach each control to its own scrollport or field so it is clipped and
  // hidden with the rest of the panel, including collapsed details.
  const main = scrollbar(area, track);
  const resize = new ResizeObserver(schedule);
  resize.observe(area);
  resize.observe(content);

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(update);
  }

  function addRail(scroller) {
    const element = document.createElement('div');
    element.className = 'cursor-nested-rail';
    element.hidden = true;
    element.setAttribute('aria-hidden', 'true');
    element.append(Object.assign(document.createElement('div'), {className:'scroll-thumb'}));
    if (getComputedStyle(scroller).position === 'static') scroller.classList.add('cursor-scroll-host');
    scroller.append(element);
    const widget = {element, control:scrollbar(scroller, element)};
    rails.set(scroller, widget);
    resize.observe(scroller);
    return widget;
  }

  function updateRail(scroller, {element, control}) {
    const height = scroller.clientHeight - 2;
    const visible = height > 8 && !scroller.closest('[hidden],details:not([open])') &&
      scroller.scrollHeight > scroller.clientHeight;
    if (visible) {
      element.style.top = `${scroller.scrollTop + 1}px`;
      element.style.left = `${scroller.scrollLeft + scroller.clientWidth - 12}px`;
      element.style.height = `${height}px`;
    }
    control.update(visible, height);
  }

  function addField(input) {
    const field = document.createElement('span');
    field.className = 'cursor-number-field';
    const buttons = document.createElement('span');
    buttons.className = 'cursor-number-stepper';
    stepper(input, buttons);
    const focused = input === document.activeElement;
    input.before(field);
    field.append(input, buttons);
    if (focused) input.focus({preventScroll:true});
    fields.set(input, field);
  }

  function update() {
    scheduled = 0;
    const enabled = customCursor();
    main.update(enabled);
    for (const [scroller, {element, control}] of rails) {
      if (enabled && scroller.isConnected) continue;
      control.finish();
      element.remove();
      scroller.classList.remove('cursor-scroll-host');
      resize.unobserve(scroller);
      rails.delete(scroller);
    }
    for (const [input, field] of fields) {
      if (enabled && input.isConnected && input.matches(numbers)) continue;
      if (input.parentNode === field && field.isConnected) {
        const focused = input === document.activeElement;
        field.replaceWith(input);
        if (focused) input.focus({preventScroll:true});
      } else {
        field.remove();
      }
      fields.delete(input);
    }
    if (!enabled) return;
    for (const scroller of document.querySelectorAll(nested)) {
      const widget = rails.get(scroller) ?? addRail(scroller);
      updateRail(scroller, widget);
    }
    for (const input of document.querySelectorAll(numbers))
      if (!fields.has(input)) addField(input);
  }

  document.addEventListener('scroll', event => {
    if (event.target === area) main.update(customCursor());
    const widget = rails.get(event.target);
    if (widget) updateRail(event.target, widget);
  }, {capture:true, passive:true});
  window.addEventListener('resize', schedule);
  window.addEventListener('blur', () => {
    main.finish();
    for (const {control} of rails.values()) control.finish();
  });
  new MutationObserver(schedule).observe(document.body, {
    childList:true, subtree:true, attributes:true, attributeFilter:['open','hidden','disabled','readonly','type','step']
  });
  let previous = customCursor();
  new MutationObserver(() => {
    if (previous === customCursor()) return;
    previous = customCursor();
    schedule();
  }).observe(root, {attributes:true, attributeFilter:['class']});
  update();
})();
