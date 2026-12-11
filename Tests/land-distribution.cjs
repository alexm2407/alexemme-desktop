'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Image {
  complete = true;
  naturalWidth = 640;
}

const sandbox = vm.createContext({ window: {}, Image, innerWidth: 1512, innerHeight: 982 });
for (const name of ['terrain.js', 'daylight.js', 'scenery.js', 'surge.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme', name), 'utf8'), sandbox, { filename: name });
}

const { BeachScenery, BeachDaylight } = sandbox.window;
const lighting = BeachDaylight.sample({ daylightMode: 2 });
const centralIcon = { x: 676, y: 354, width: 61, height: 83 };
const icons = [centralIcon, ...[34, 196, 311, 528, 813].map(y => ({ x: 1404, y, width: 64, height: 70 }))];
const systemWidgets = [8, 188].map(x => ({ x, y: 41, width: 180, height: 180, widget: true }));
sandbox.rectangles = [...icons, ...systemWidgets];
const coast = vm.runInContext(`
  const P = { sigma: 85, warp: 34 };
  seed = 2675;
  Gw = Math.ceil(W / STEP) + 2;
  Gh = Math.ceil(H / STEP) + 2;
  buildNoise();
  const field = computeField(islandSources(W, H, rectangles, true));
  (x, y) => -sampleArr(field.s, x, y);
`, sandbox);
const fixtures = [...icons, ...systemWidgets, { x: 24, y: 775, width: 220, height: 128 }];
let readTerrain = coast;
const environment = { width: 1512, height: 982, terrain: (x, y) => readTerrain(x, y), exclusions: fixtures };

function recorder() {
  let figures, depth;
  const stack = [];
  const ctx = {
    globalAlpha: 1,
    save() {
      stack.push(this.globalAlpha);
      depth++;
      if (depth === 1) figures.push({ type: 'other' });
    },
    restore() { this.globalAlpha = stack.pop(); depth--; },
    translate(x, y) { if (depth === 1 && figures.at(-1).x == null) Object.assign(figures.at(-1), { x, y, alpha: this.globalAlpha }); },
    ellipse(x, y) {
      if (depth === 1 && x === 0.7 && y === -14.4) {
        Object.assign(figures.at(-1), { type: 'walker', alpha: this.globalAlpha });
      }
    },
    drawImage() { Object.assign(figures.at(-1), { type: 'rabbit', alpha: this.globalAlpha }); },
    fill() {}, clearRect() {}, setTransform() {}, beginPath() {}, scale() {}, moveTo() {}, lineTo() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} }; },
  };
  return { ctx, start() { figures = []; depth = 0; }, read() { return figures.filter(figure => figure.type !== 'other'); } };
}

const probes = recorder();
const scene = BeachScenery.create({ width: 0, height: 0, getContext: () => probes.ctx });
const settings = { seed: 2675, leccamuffo: 1, leccamuffoSpeed: 54, sigma: 85, runup: 120,
  sailboats: 0, walkers: 1, walkerCount: 2, walkerSpeed: 36, crabs: 0, pelicans: 0, lighthouse: 1 };
scene.layout(environment, settings);

const central = figure => figure.x > 550 && figure.x < 862 && figure.y > 225 && figure.y < 592;
const mainCoast = figure => figure.x > 1170;
const down = figure => mainCoast(figure) && figure.y > 690;
let rabbitsOnCenter = false, rabbitsOnSouth = false, walkersOnCenter = false, walkersOnSouth = false;
let quietMin = Infinity, peak = 0;
for (let frame = 0; frame <= 4800; frame++) {
  probes.start();
  scene.draw(frame / 30, settings, lighting);
  const figures = probes.read();
  const rabbits = figures.filter(figure => figure.type === 'rabbit');
  const walkers = figures.filter(figure => figure.type === 'walker');
  peak = Math.max(peak, rabbits.length);
  if (rabbits.length >= 10) quietMin = Math.min(quietMin, walkers.length);
  rabbitsOnCenter ||= rabbits.some(central);
  rabbitsOnSouth ||= rabbits.some(down);
  walkersOnCenter ||= walkers.some(central);
  walkersOnSouth ||= walkers.some(down);
  assert(walkers.every(walker => coast(walker.x, walker.y) >= 16), 'Il passeggiatore rimane sul terreno');
  assert(rabbits.every(rabbit => coast(rabbit.x, rabbit.y) >= 42.49), 'Il coniglio rimane sulla sabbia');
}
assert(peak >= 10 && quietMin === 2, `I passeggiatori restano visibili con la colonia numerosa (picco ${peak}, minimo ${quietMin}).`);
assert(rabbitsOnCenter && rabbitsOnSouth && walkersOnCenter && walkersOnSouth,
  `La terra utile centrale e a sud accoglie entrambi (${[rabbitsOnCenter, rabbitsOnSouth, walkersOnCenter, walkersOnSouth]}).`);
console.log('Isole reali ricostruite: corridoi asciutti, conigli e persone al centro e a sud, persone visibili con la colonia numerosa.');
