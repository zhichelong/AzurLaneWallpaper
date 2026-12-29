(() => {
  const area = document.getElementById('scrollArea');
  const track = document.getElementById('cursorScrollbar');
  const thumb = track.firstElementChild;
  const root = document.documentElement;
  const customCursor = () => root.classList.contains('alw-custom-cursor');
  let enabled = customCursor();
  let drag, thumbHeight = 0;

  function update() {
    const height = area.clientHeight;
    const overflow = area.scrollHeight - height;
    track.hidden = !enabled || overflow <= 0;
    if (track.hidden) { finish(); return; }
    const trackHeight = track.clientHeight;
    thumbHeight = Math.min(trackHeight, Math.max(24, trackHeight * height / area.scrollHeight));
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.top = `${area.scrollTop / overflow * (trackHeight - thumbHeight)}px`;
  }

  function finish() {
    if (!drag) return;
    const { pointerId } = drag;
    drag = null;
    track.classList.remove('dragging');
    if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId);
  }

  track.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    if (event.target !== thumb) {
      area.scrollTop += Math.sign(event.clientY - thumb.getBoundingClientRect().top) * area.clientHeight;
      return;
    }
    drag = { pointerId: event.pointerId, y: event.clientY, scrollTop: area.scrollTop };
    track.setPointerCapture(event.pointerId);
    track.classList.add('dragging');
  });
  track.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    const travel = track.clientHeight - thumbHeight;
    if (travel > 0) area.scrollTop = drag.scrollTop + (event.clientY - drag.y) / travel * (area.scrollHeight - area.clientHeight);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    track.addEventListener(event, input => { if (drag?.pointerId === input.pointerId) finish(); });
  }
  window.addEventListener('blur', finish);
  track.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? area.clientHeight : 1;
    event.preventDefault();
    area.scrollBy(event.deltaX * unit, event.deltaY * unit);
  }, {passive: false});

  area.addEventListener('scroll', update, {passive: true});
  const resize = new ResizeObserver(update);
  resize.observe(area);
  resize.observe(document.getElementById('content'));
  new MutationObserver(() => {
    if (enabled === customCursor()) return;
    enabled = customCursor();
    update();
  }).observe(root, {attributes: true, attributeFilter: ['class']});
  update();
})();
