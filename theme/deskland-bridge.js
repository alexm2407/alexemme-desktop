(() => {
  'use strict';

  const host = window.chrome?.webview;
  const recentStructured = [];
  const pendingRaw = [];
  const coordinates = detail => detail && Number.isFinite(detail.x) && Number.isFinite(detail.y);
  const primary = detail => coordinates(detail) && (detail.button == null || detail.button === 0);
  const samePoint = (first, second) => Math.abs(first.x - second.x) < 3 && Math.abs(first.y - second.y) < 3;
  const recent = () => performance.now() - 150;

  function structuredClick(event) {
    const point = event.detail;
    if (!primary(point)) return;
    const duplicate = pendingRaw.findIndex(entry => samePoint(entry.point, point));
    if (duplicate >= 0) {
      clearTimeout(pendingRaw[duplicate].timeout);
      pendingRaw.splice(duplicate, 1);
    } else {
      while (recentStructured.length && recentStructured[0].at < recent()) recentStructured.shift();
      if (recentStructured.length >= 8) recentStructured.shift();
      recentStructured.push({point, at: performance.now()});
    }
    click(point.x, point.y, point.sequence);
  }

  function rawClick(point) {
    if (!primary(point)) return;
    const duplicate = recentStructured.findIndex(entry => entry.at >= recent() && samePoint(entry.point, point));
    if (duplicate >= 0) {
      recentStructured.splice(duplicate, 1);
      return;
    }
    if (pendingRaw.length >= 8) return;
    const entry = {point, timeout: setTimeout(() => {
      const index = pendingRaw.indexOf(entry);
      if (index >= 0) pendingRaw.splice(index, 1);
      click(point.x, point.y);
    }, 40)};
    pendingRaw.push(entry);
  }

  function handlePause(next) {
    if (next) {
      for (const entry of pendingRaw) clearTimeout(entry.timeout);
      pendingRaw.length = recentStructured.length = 0;
    }
    setSuspended(next);
  }

  function readIcons(detail) {
    const rects = Array.isArray(detail) ? detail : detail?.icons ?? detail?.rects;
    if (Array.isArray(rects)) setIcons(rects);
  }

  addEventListener('deskland:icons', event => readIcons(event.detail ?? window.desklandIcons));
  addEventListener('deskland:settings', event => setSettings(event.detail?.settings ?? event.detail ?? window.desklandSettings));
  addEventListener('deskland:reset', () => setSettings({}, true));
  addEventListener('deskland:pause', event => {
    const detail = event.detail;
    handlePause(typeof detail === 'boolean' ? detail : detail?.paused ?? detail?.v ?? window.desklandPaused);
  });
  addEventListener('deskland:pointer', event => {
    const point = event.detail ?? window.desklandPointer;
    if (coordinates(point)) pointer(point.x, point.y, point.inside !== false, Boolean(point.down));
    else pointer(0, 0, false, false);
  });
  addEventListener('deskland:click', structuredClick);

  function physicalToCss(message) {
    const ratio = devicePixelRatio || 1;
    return {...message, x: message.x / ratio, y: message.y / ratio};
  }

  function handleRaw(payload) {
    let message = payload;
    if (typeof message === 'string') {
      try { message = JSON.parse(message); } catch { return; }
    }
    if (!message || typeof message !== 'object') return;
    const ratio = devicePixelRatio || 1;
    switch (message.t) {
      case 'icons':
        if (message.vis === false) setIcons([]);
        else if (Array.isArray(message.r)) {
          setIcons(message.r.filter(rect => Array.isArray(rect) && rect.length >= 4).map(([left, top, right, bottom]) =>
            ({x: left / ratio, y: top / ratio, w: (right - left) / ratio, h: (bottom - top) / ratio})));
        }
        break;
      case 'settings': setSettings(message.v); break;
      case 'reset': setSettings(message.v || {}, true); break;
      case 'pause': handlePause(message.v); break;
      case 'fps': setFps(message.v); break;
      case 'lowPower': setLowPower(message.v); break;
      case 'pointer': {
        const point = physicalToCss(message);
        pointer(point.x, point.y, point.inside !== false && coordinates(point), Boolean(point.down));
        break;
      }
      case 'pointerClick': rawClick(physicalToCss(message)); break;
    }
  }

  if (host?.addEventListener) host.addEventListener('message', event => handleRaw(event.data));
  if (query.has('preview') && parent !== window) {
    addEventListener('message', event => {
      if (event.source === parent) handleRaw(event.data);
    });
    parent.postMessage(JSON.stringify({t: 'ready'}), '*');
  }

  // La miniatura ufficiale e il browser possono ricevere mouse fisico. I clic DOM
  // sintetici del bridge sono già coperti da deskland:click oppure pointerClick.
  if (!query.has('wallpaper')) {
    let press = null;
    addEventListener('pointerdown', event => {
      if (event.isTrusted && event.button === 0) press = {x: event.clientX, y: event.clientY};
    });
    addEventListener('pointermove', event => {
      if (event.isTrusted) pointer(event.clientX, event.clientY, true, Boolean(event.buttons));
    }, {passive: true});
    document.documentElement.addEventListener('pointerleave', event => {
      if (event.isTrusted) pointer(0, 0, false, false);
    });
    addEventListener('click', event => {
      if (!event.isTrusted || event.button !== 0) return;
      const origin = press;
      press = null;
      if (event.detail && origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8) return;
      // I tasti del timer gestiscono l'attivazione da tastiera in autonomia.
      if (event.detail === 0) return;
      click(event.clientX, event.clientY);
    });
  }

  readIcons(window.desklandIcons);
  if (window.desklandSettings) setSettings(window.desklandSettings);
  if (typeof window.desklandPaused === 'boolean') handlePause(window.desklandPaused);
  if (host?.postMessage) host.postMessage('ready');
})();
