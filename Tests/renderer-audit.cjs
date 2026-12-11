'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture(importInfo = null) {
  const classes = new Set();
  const nodes = new Map();
  const listeners = new Map();
  let contextRequests = 0;
  let imageRequests = 0;
  let sizeWrites = 0;
  let nextFrame = 0;
  let timestamp = 10;
  function node(id) {
    if (nodes.has(id)) return nodes.get(id);
    const handlers = new Map();
    let width = 300;
    let height = 150;
    const result = {
      style: {},
      get width() { return width; },
      set width(value) { width = value; sizeWrites++; },
      get height() { return height; },
      set height(value) { height = value; sizeWrites++; },
      getContext() { contextRequests++; return null; },
      getAttribute(name) { return this[name] ?? null; },
      getBoundingClientRect: () => ({width: 800, height: 600}),
      addEventListener(name, handler) { handlers.set(name, handler); },
      emit(name) { handlers.get(name)?.({preventDefault() {}}); },
    };
    nodes.set(id, result);
    return result;
  }
  const page = {
    URLSearchParams, location: {search: '?wallpaper=1'},
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
    alexemmeHost: Boolean(importInfo), alexemmeWallpaper: importInfo, desklandPaused: Boolean(importInfo),
    Image: class { set src(value) { if (value) imageRequests++; } addEventListener() {} },
    document: {
      body: {classList: {
        add(name) { classes.add(name); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      }},
      getElementById: node,
      addEventListener(name, handler) { listeners.set(name, handler); },
    },
    addEventListener() {},
    requestAnimationFrame: () => ++nextFrame,
    cancelAnimationFrame() {},
    setTimeout: () => ++nextFrame,
    clearTimeout() {},
    performance: {now: () => timestamp},
    BeachMarine: {create: () => ({})},
    BeachWidgets: {create: () => ({setSuspended() {}, refresh() {}, setLayout() {}}), dockInsets: () => ({})},
  };
  page.window = page;
  const context = vm.createContext(page);
  for (const name of ['terrain', 'manifest-bounds', 'settings', 'beach-shader', 'beach-palms', 'scenery', 'wallpaper']) {
    const script = path.join(__dirname, '../theme', name + '.js');
    vm.runInContext(fs.readFileSync(script, 'utf8'), context, {filename: script});
  }
  return {
    run: source => vm.runInContext(source, context),
    node, classes, listeners,
    setTime(value) { timestamp = value; },
    stats: () => ({contextRequests, imageRequests, sizeWrites}),
  };
}

const beach = fixture();
beach.run('updatePending = () => {}; drawFrame(1000, false); drawFrame(3400, false);');
assert.equal(beach.run('activeTime'), 2.4, 'Il tempo attivo deve seguire un fotogramma molto in ritardo.');
assert.equal(beach.run('time'), 0.09, 'Il salto grafico per fotogramma resta limitato.');
beach.run('drawFrame(4000, true); drawFrame(8000, false);');
assert.equal(beach.run('activeTime'), 2.4, 'Il fotogramma statico non conta come animazione.');
beach.listeners.get('visibilitychange')();
beach.run('drawFrame(12000, false);');
assert.equal(beach.run('activeTime'), 2.4, 'La ripresa nel browser non recupera il tempo in background.');

beach.run('wavePhase = waveCyclePeriod - 0.01;');
const phase = beach.run('wavePhase');
beach.run('setSettings({frequency: 160});');
assert.equal(beach.run('wavePhase'), phase, 'Una nuova frequenza conserva la fase corrente.');
beach.run('drawFrame(12075, false);');
assert.ok(beach.run('wavePhase > 0 && wavePhase < 0.05'), 'Il ciclo riparte su un fronte continuo.');

beach.run('sizeCanvases();');
const sizeWrites = beach.stats().sizeWrites;
beach.run('sizeCanvases();');
assert.equal(beach.stats().sizeWrites, sizeWrites, 'Una misura identica non rialloca il framebuffer.');
assert.equal(beach.run('setIcons([null, {}, {x: 400, y: 120, w: 40, h: 60}]); icons.length'), 1);
beach.run('frames = 1; setSettings({sigma: 100});');
assert.equal(beach.run('layoutDue'), 95);
beach.setTime(60);
beach.run('setSettings({sigma: 125});');
assert.equal(beach.run('layoutDue'), 145, 'La costa è ricalcolata una sola volta dopo una serie di variazioni.');
beach.setTime(80);
beach.run('setIcons([{x: 480, y: 120, w: 40, h: 60}]);');
assert.equal(beach.run('layoutDue'), 165);
assert.equal(beach.run('worldClear(490, 130, 0)'), false, 'La protezione delle icone resta immediata.');

beach.run('lastFrameAt = 22000;');
beach.node('art').emit('webglcontextlost');
assert.equal(beach.run('animationId || wakeTimer || lastFrameAt'), 0, 'Il contesto perso ferma ogni fotogramma pendente.');

const media = fixture({image: 'media://wallpaper/image', poster: 'media://wallpaper/poster'});
assert.deepEqual(media.stats(), {contextRequests: 0, imageRequests: 0, sizeWrites: 0},
  'Lo sfondo importato non usa contesti grafici né i materiali della spiaggia.');
const picture = media.node('imported-wallpaper');
assert.equal(picture.src, 'media://wallpaper/poster');
picture.emit('error');
assert.equal(media.node('graphic-status').hidden, false);
assert.equal(media.classes.has('graphic-fallback'), true);
media.run('setSuspended(false);');
assert.equal(picture.src, 'media://wallpaper/image');
picture.emit('load');
assert.equal(media.node('graphic-status').hidden, true);
assert.equal(media.classes.has('graphic-fallback'), false);

console.log('Verificati ritardi del renderer, fase delle onde, sospensione e ripristino degli sfondi importati.');
