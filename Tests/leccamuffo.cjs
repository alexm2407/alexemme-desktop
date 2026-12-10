'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const theme = path.join(__dirname, '../theme');
const atlas = fs.readFileSync(path.join(theme, 'assets/leccamuffo-run.png'));
assert.equal(atlas.readUInt32BE(16), 640);
assert.equal(atlas.readUInt32BE(20), 46);
assert.equal(atlas[25], 6, 'Formato RGBA con trasparenza');

class Image {
  complete = true;
  naturalWidth = 640;
}

const sandbox = { window: {}, Image };
for (const filename of ['surge.js', 'scenery.js', 'daylight.js']) {
  const source = fs.readFileSync(path.join(theme, filename), 'utf8');
  vm.runInNewContext(source, sandbox, { filename });
}

const { BeachScenery, BeachDaylight, BeachSurge } = sandbox.window;
const settings = { seed: 872, leccamuffo: 1, leccamuffoSpeed: 54, sigma: 85, runup: 120,
  sailboats: 0, walkers: 0, crabs: 0, pelicans: 0, lighthouse: 0 };
const day = BeachDaylight.sample({ daylightMode: 2 });
const night = BeachDaylight.sample({ daylightMode: 4 });
const flat = {
  width: 1100, height: 660, dpr: 2, terrain: (_x, y) => y - 145,
  exclusions: [
    { x: 0, y: 0, width: 80, height: 660 },
    { x: 380, y: 220, width: 115, height: 160 },
    { x: 780, y: 490, width: 180, height: 120 },
  ],
};

function simulation(environment, options = settings) {
  const translations = [];
  const stack = [];
  let x = 0, y = 0;
  const ctx = {
    globalAlpha: 1,
    filter: 'none',
    save() { stack.push([x, y, this.globalAlpha, this.filter]); },
    restore() { [x, y, this.globalAlpha, this.filter] = stack.pop(); },
    translate(dx, dy) { x += dx; y += dy; },
    drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh) {
      assert.equal(image.src, './assets/leccamuffo-run.png');
      assert.equal(sw, 40);
      assert.equal(sh, 46);
      assert.equal(sy, 0);
      assert(Math.abs(dw / dh - sw / sh) < 0.0001, 'Proporzioni originali');
      assert(Math.abs(dx + dw / 2) < 0.0001, 'Centro orizzontale');
      assert(dw >= 7.8 && dw <= 12.41 && dh >= 8.98 && dh <= 14.27, 'Scala coerente per adulti e cuccioli');
      const sink = dy + dh * 44 / 46;
      assert(sink >= -0.0001 && sink <= 4.001, 'Le zampe toccano la sabbia salvo durante l’affondamento');
      translations.push({ x, y, frame: sx / sw, opacity: this.globalAlpha, filter: this.filter, width: dw, sink });
    },
    beginPath() {}, ellipse() {}, fill() {}, clearRect() {}, setTransform() {}, scale() {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const scene = BeachScenery.create(canvas);
  scene.layout(environment, options);
  assert.equal(canvas.width, environment.width * (environment.dpr || 1));
  assert.equal(canvas.height, environment.height * (environment.dpr || 1));

  let time = 0;
  function draw({ light = day, surge = -1, parameters = options } = {}) {
    translations.length = 0;
    time += 1 / 30;
    scene.draw(time, parameters, light, surge);
    // La rotta dei conigli deve rispettare anche le aree riservate al Finder.
    const cap = parameters.leccamuffoPopulationLimit ?? 15;
    assert(translations.length <= cap, `Più di ${cap} conigli contemporanei`);
    for (const point of translations) {
      if (surge < 0) assert(environment.terrain(point.x, point.y) >= 42.49, 'Le zampe sono sulla sabbia asciutta');
      assert(environment.exclusions.every(rect =>
        point.x < rect.x - 7.99 || point.x > rect.x + rect.width + 7.99 ||
        point.y < rect.y - 7.99 || point.y > rect.y + rect.height + 7.99), 'Rispetta tutte le esclusioni');
    }
    return [...translations];
  }
  return { scene, draw };
}

const colony = simulation(flat);
const frames = new Set();
const counts = [];
let young = false;
let observedFifteen = false;
let returnedToTwo = false;
let resumedBirths = false;
let approach = false;
for (let index = 0; index < 30 * 290; index++) {
  const rabbits = colony.draw();
  counts.push(rabbits.length);
  for (const rabbit of rabbits) {
    frames.add(rabbit.frame);
    young ||= rabbit.width < 9 && rabbit.opacity > 0.4;
  }
  if (rabbits.length === 2) approach ||= Math.hypot(rabbits[0].x - rabbits[1].x, rabbits[0].y - rabbits[1].y) < 26;
  observedFifteen ||= rabbits.length === 15;
  returnedToTwo ||= observedFifteen && rabbits.length === 2;
  resumedBirths ||= returnedToTwo && rabbits.length > 2;
  if (resumedBirths) break;
}
assert.equal(counts[20], 2, 'Due fondatori allo stato iniziale');
assert(approach && young, 'Incontro degli adulti e comparsa di un cucciolo in scala');
assert(observedFifteen && returnedToTwo && resumedBirths,
  `La colonia deve ripartire dopo il picco di 15. Picco osservato ${Math.max(...counts)}.`);
assert(frames.size >= 14, 'Entrambe le sequenze di corsa');
assert(colony.draw({ light: night }).some(point => /^brightness\(0\./.test(point.filter)), 'Segue l’illuminazione');
assert.equal(colony.draw({ parameters: { ...settings, leccamuffo: 0 } }).length, 0, 'Disattivazione prima del ricalcolo');

const clicked = simulation(flat, { ...settings, leccamuffoPopulationLimit: 2 });
const control = simulation(flat, { ...settings, leccamuffoPopulationLimit: 2 });
let pair;
for (let step = 0; step < 60; step++) {
  pair = clicked.draw();
  control.draw();
}
assert.equal(pair.length, 2);
assert.equal(clicked.scene.click(pair[0].x, pair[0].y - 5, { ...settings, interactiveEffects: 0 }), false);
clicked.scene.click(pair[0].x, pair[0].y - 5, settings);
let withoutClick;
for (let step = 0; step < 22; step++) {
  pair = clicked.draw();
  withoutClick = control.draw();
}
assert(pair.some(rabbit => withoutClick.every(other => Math.hypot(rabbit.x - other.x, rabbit.y - other.y) > 5)),
  'Il clic spaventa il coniglio e cambia la sua traiettoria');

const shore = { ...flat, terrain: (_x, y) => Math.min(y - 250, 374 - y) };
const waveOptions = { ...settings, tsunamiIntensity: 100 };
const disaster = simulation(shore, waveOptions);
for (let step = 0; step < 50; step++) disaster.draw();
let caught = false;
let emptied = false;
let ranInland = false;
let previous = disaster.draw();
for (let step = 0; step < 310; step++) {
  const rabbits = disaster.draw({ surge: (step + 1) / 311 });
  caught ||= rabbits.some(point => point.sink > 0.3);
  emptied ||= caught && rabbits.length === 0;
  if (step < 160 && rabbits.length === 2 && previous.length === 2) {
    ranInland ||= rabbits.some((point, index) =>
      Math.hypot(point.x - previous[index].x, point.y - previous[index].y) > 1.8);
  }
  previous = rabbits;
}
assert(BeachSurge.coastExposed(shore.terrain, 600, 296), 'Costa esposta al mare nel caso di prova');
assert(ranInland && caught && emptied, 'Prima scappano e poi scompaiono se travolti');
let recovered;
for (let step = 0; step < 210; step++) recovered = disaster.draw();
assert.equal(recovered.length, 2, 'La colonia riparte dopo il ritiro dell’onda');

const hinterland = { ...flat, terrain: (_x, y) => {
  const depth = Math.min(y - 235, 423 - y);
  return depth > 38 ? depth + 42 : depth;
} };
const reachingSafety = simulation(hinterland, waveOptions);
for (let frame = 0; frame < 60; frame++) reachingSafety.draw();
for (let frame = 1; frame < 306; frame++) {
  const rabbits = reachingSafety.draw({ surge: frame / 306 });
  assert.equal(rabbits.length, 2, 'I due conigli sopravvivono se raggiungono il terreno interno');
  assert(rabbits.every(rabbit => Math.abs(rabbit.sink) < 0.001), 'L’onda superficiale non trascina chi ha trovato riparo');
}

const smallIsland = { ...flat, exclusions: [], terrain: (x, y) => 65 - Math.hypot(x - 560, y - 350) };
const smallColony = simulation(smallIsland);
let smallPeak = 0;
let smallRest = false;
for (let frame = 0; frame < 142 * 30; frame++) {
  const count = smallColony.draw().length;
  smallPeak = Math.max(smallPeak, count);
  smallRest ||= smallPeak > 2 && count === 2;
}
assert(smallPeak > 2 && smallRest, 'Anche su un’isola stretta la colonia lascia spazio a un nuovo ciclo');

const noLand = { ...flat, terrain: () => -100 };
assert.equal(simulation(noLand).draw().length, 0, 'Nessun coniglio senza sabbia');
console.log('Leccamuffo: interazioni, nascite, 15 conigli, ritorno a due, ripartenza, scala, fuga e tsunami verificati.');
