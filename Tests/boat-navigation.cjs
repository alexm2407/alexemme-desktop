'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const desktop = { width: 1512, height: 982 };
const sandbox = vm.createContext({ window: {}, innerWidth: desktop.width, innerHeight: desktop.height });
for (const name of ['terrain.js', 'daylight.js', 'surge.js', 'scenery.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme', name), 'utf8'), sandbox, { filename: name });
}
const { BeachScenery, BeachDaylight } = sandbox.window;
const naturalLight = BeachDaylight.sample({ daylightMode: 2 });
const nightLight = BeachDaylight.sample({ daylightMode: 4 });
const settings = { seed: 872, leccamuffo: 0, alligators: 0, pelicans: 0, sailboats: 1,
  walkers: 0, crabs: 0, lighthouse: 0, sailboatCount: 1, sailboatSpeed: 30, sigma: 85 };

function fixture(environment, overrides) {
  const stack = [];
  let boats;
  const ctx = {
    globalAlpha: 1,
    save() {
      if (!stack.length) boats.push({ shadows: [] });
      stack.push(this.globalAlpha);
    },
    restore() { this.globalAlpha = stack.pop(); },
    translate(x, y) {
      if (stack.length === 1) Object.assign(boats.at(-1), { x, y });
    },
    ellipse(x, y, width, height, angle) {
      if (x === 12 && y === 17) boats.at(-1).shadows.push({ width, height, angle, opacity: this.globalAlpha });
    },
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, closePath() {},
    rotate() { if (stack.length === 2) boats.at(-1).opacity = this.globalAlpha; },
    lineTo() {}, scale() {}, fill() {}, stroke() {},
  };
  const options = { ...settings, ...overrides };
  const scene = BeachScenery.create({ getContext: () => ctx });
  scene.layout(environment, options);
  return {
    scene,
    draw(time, progress = -1, light = naturalLight) {
      boats = [];
      scene.draw(time, options, light, progress);
      return boats;
    },
    shapeAt(x, y) { return scene.objectActionAt(x, y, options); },
    shadowAt(x, y) { return scene.objectActionAt(x, y, options, true); },
  };
}

const freeWater = () => -120;
const moored = fixture({ width: 1050, height: 720, terrain: freeWater }, { sailboatSpeed: 0 });
const boat = moored.draw(0)[0];
assert.equal(boat.shadows.length, 2, 'Ombra proiettata con bordo più morbido.');
assert(boat.shadows[0].width > boat.shadows[1].width);
assert(boat.shadows[0].opacity + boat.shadows[1].opacity > 0.39);
assert(!moored.shapeAt(boat.x + 12, boat.y + 17) && moored.shadowAt(boat.x + 12, boat.y + 17),
  'L’ombra resta visibile e interattiva oltre il profilo dello scafo.');
const byNight = moored.draw(0.1, -1, nightLight)[0];
assert.equal(byNight.x, boat.x, 'Lo zero esplicito nelle impostazioni mantiene il veliero fermo.');
assert(byNight.shadows[1].opacity < boat.shadows[1].opacity * 0.5, 'L’ombra si attenua con la luce notturna.');

const icons = [{ x: 676, y: 354, width: 61, height: 83 },
  ...[34, 196, 311, 528, 813].map(y => ({ x: 1404, y, width: 64, height: 70 }))];
const systemWidgets = [8, 188].map(x => ({ x, y: 41, width: 180, height: 180, widget: true }));
sandbox.rectangles = [...icons, ...systemWidgets];
const fieldForSeed = vm.runInContext(`
  const P = { sigma: 85, warp: 34 };
  (mapSeed) => {
    seed = mapSeed;
    Gw = Math.ceil(W / STEP) + 2;
    Gh = Math.ceil(H / STEP) + 2;
    buildNoise();
    const field = computeField(islandSources(W, H, rectangles, true));
    return (x, y) => -sampleArr(field.s, x, y);
  };
`, sandbox);
const overlay = { x: 24, y: 775, width: 220, height: 128 };
const exclusions = [...sandbox.rectangles, overlay, { x: 0, y: 902, width: desktop.width, height: 80 },
  { x: 0, y: 0, width: desktop.width, height: 29 }];
// One of the seeds reproduces the red boat beside the lower-left widget.
for (const [seed, count, frames] of [[106, 1, 1800], [3, 6, 3900]]) {
  const coast = fieldForSeed(seed);
  const busy = fixture({ ...desktop, terrain: coast, exclusions }, { seed, sailboatCount: count });
  let occupancy = new Map(), nearOverlay = false;
  for (let frame = 0; frame <= frames; frame++) {
    const time = frame / 30;
    const paints = busy.draw(time, time >= 5 && time < 15 ? (time - 5) / 10 : -1);
    const next = new Map();
    for (const { x, y } of paints) {
      if (x > 375 || y < 680) continue;
      nearOverlay = true;
      const position = `${x.toFixed(3)},${y.toFixed(3)}`;
      const first = occupancy.get(position) ?? time;
      assert(time - first < 6, `Il veliero resta incastrato vicino al widget (${position}).`);
      next.set(position, first);
    }
    occupancy = next;
  }
  assert(nearOverlay, 'La prova deve attraversare la zona attorno all’ostacolo in basso a sinistra.');
}

const shoreline = (_x, y) => y - 385;
const grounded = fixture({ width: 1050, height: 720, terrain: shoreline }, { sailboatSpeed: 0, tsunamiIntensity: 100 });
let shore = false, returned = false, fading = false;
for (let frame = 0; frame <= 1060; frame++) {
  const time = frame / 30;
  const current = grounded.draw(time, time / 10)[0];
  if (!current) continue;
  if (!shore && shoreline(current.x, current.y) > 3) {
    shore = true;
    // The full-width new exclusion prevents the normal return from land.
    grounded.scene.setExclusions([{ x: 0, y: 295, width: 1050, height: 50 }]);
  }
  if (shore && current.opacity < 0.99) fading = true;
  if (shore && shoreline(current.x, current.y) < -30 && current.opacity > 0.99) returned = true;
  if (returned) break;
}
assert(shore && fading && returned, `Quando il rientro è impossibile il veliero sfuma e si rilancia in mare (approdo: ${shore}, dissolvenza: ${fading}, ritorno: ${returned}).`);
console.log('Velieri verificati sulla costa, dopo lo tsunami e con ombre proiettate di giorno e di notte.');
