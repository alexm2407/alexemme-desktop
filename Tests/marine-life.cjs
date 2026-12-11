'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let shape = 0;
class Path2D { constructor() { this.id = shape++; } }
const sandbox = vm.createContext({ window: {}, Path2D });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme/marine-life.js'), 'utf8'), sandbox);
const { BeachMarine } = sandbox.window;
const width = 1220, height = 750;
const depth = (_x, y) => y - 220;
const obstacles = [[370, 196, 500, 298], [65, 305, 165, 420], [890, 325, 1010, 405]];
const clear = (x, y, pad = 0) => x >= pad && x <= width - pad && y >= pad && y <= height - pad &&
  obstacles.every(([left, top, right, bottom]) => x + pad < left || x - pad > right || y + pad < top || y - pad > bottom);

function recordingContext() {
  const events = [];
  const stack = [];
  let x = 0, y = 0;
  return {
    events, globalAlpha: 1,
    save() { stack.push([x, y, this.globalAlpha]); },
    restore() { [x, y, this.globalAlpha] = stack.pop(); },
    translate(dx, dy) { x += dx; y += dy; },
    rotate() {}, scale() {}, beginPath() {}, ellipse() {}, stroke() {},
    fill(sprite) { if (sprite) events.push({ id: sprite.id, x, y, alpha: this.globalAlpha }); },
  };
}

function fixture(terrain = depth) {
  let seed = 90751;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const marine = BeachMarine.create(terrain, clear, random);
  marine.layout(width, height);
  const context = recordingContext();
  const settings = { quality: 1, originalMotion: 0.78, interactiveEffects: 1 };
  let frame = 0;
  return { marine, settings, tick(delta = 1 / 30, surge = null) {
    frame += delta;
    marine.step(frame, delta, settings, surge);
    context.events.length = 0;
    const painted = marine.draw(context, { night: 0 }, 1);
    assert.equal(context.globalAlpha, 1, 'Each animal restores the Canvas state.');
    return { events: context.events.slice(), painted };
  } };
}

const ocean = fixture();
const sharkBody = 0, sharkFin = 2, rayBody = 5, fishBody = 6;
let closestRay = Infinity, approach = false, rayDeparted = false, finOnly = false, outlineOnly = false;
let firstFish, highestFish = Infinity, landedFish, firstRayDepth, activeFin;
for (let frame = 0; frame < 3600; frame++) {
  const { events, painted } = ocean.tick();
  assert.ok(painted || !events.length);
  const sharks = events.filter(event => event.id === sharkBody);
  const fins = events.filter(event => event.id === sharkFin);
  const rays = events.filter(event => event.id === rayBody);
  const fish = events.find(event => event.id === fishBody);
  assert.ok(sharks.length <= 2 && fins.length <= 2 && rays.length <= 1);
  for (const actor of [...sharks, ...fins, ...rays, ...(fish ? [fish] : [])]) {
    assert.ok(clear(actor.x, actor.y, 10), 'Animals stay beyond the bounds of desktop objects.');
    assert.ok(depth(actor.x, actor.y) > 18, 'The projections remain over water.');
  }
  if (fins.length) activeFin = true;
  finOnly ||= fins.some(fin => !sharks.some(shark => shark.x === fin.x && shark.y === fin.y));
  outlineOnly ||= sharks.some(shark => !fins.some(fin => shark.x === fin.x && shark.y === fin.y));
  if (rays.length) {
    const distance = depth(rays[0].x, rays[0].y);
    firstRayDepth ??= distance;
    if (distance < firstRayDepth - 7) approach = true;
    closestRay = Math.min(closestRay, distance);
    if (approach && distance > closestRay + 13) rayDeparted = true;
  }
  if (fish && !landedFish) {
    firstFish ??= fish;
    highestFish = Math.min(highestFish, fish.y);
    if (fish.y > highestFish + 1.5) landedFish = fish;
  }
}
assert.ok(activeFin && outlineOnly && finOnly, 'A shark surfaces, can show its silhouette temporarily, then slips beneath.');
assert.ok(approach && rayDeparted && closestRay < 40, 'A ray enters the shallows and turns back offshore.');
assert.ok(firstFish && landedFish && highestFish < firstFish.y - 3 && Math.abs(landedFish.x - firstFish.x) > 5,
  'A fish moves upward and forward before descending.');

const clickable = fixture();
let shark, dive;
for (let frame = 0; frame < 360 && !dive; frame++) {
  shark = clickable.tick().events.find(event => event.id === sharkFin && event.alpha > 0.55);
  if (shark) dive = clickable.marine.actionAt(shark.x, shark.y);
}
assert.equal(typeof dive, 'function');
assert.equal(dive(), true, 'Clicking a visible shark triggers a dive.');
let after;
for (let frame = 0; frame < 19; frame++) after = clickable.tick();
assert.ok(!after.events.some(event => event.id === sharkBody || event.id === sharkFin));
clickable.settings.interactiveEffects = 0;
clickable.tick();
assert.equal(dive(), false, 'A prepared action respects disabling effects before release.');

const land = fixture(() => -100);
for (let frame = 0; frame < 800; frame++) assert.equal(land.tick().painted, false);
const paused = fixture();
const beforePause = paused.tick(5);
assert.deepEqual(paused.tick(0), beforePause, 'One suspended tick advances no animal or animation.');
const wave = fixture();
const surge = { warning: true, crest: 250, body: 500 };
for (let frame = 0; frame < 420; frame++) assert.equal(wave.tick(1 / 30, surge).painted, false);

sandbox.innerWidth = width;
sandbox.innerHeight = height;
sandbox.rectangles = [
  { x: 585, y: 310, width: 64, height: 70 },
  { x: 9, y: 45, width: 180, height: 180, widget: true },
  { x: 190, y: 45, width: 180, height: 180, widget: true },
  ...[42, 215, 395, 580].map(y => ({ x: 1120, y, width: 62, height: 70 })),
];
vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme/terrain.js'), 'utf8'), sandbox);
const reconstructed = vm.runInContext(`
  const P = { sigma: 85, warp: 34 };
  seed = 2675;
  Gw = Math.ceil(W / STEP) + 2;
  Gh = Math.ceil(H / STEP) + 2;
  buildNoise();
  const field = computeField(islandSources(W, H, rectangles, true));
  (x, y) => sampleArr(field.s, x, y);
`, sandbox);
const actual = fixture(reconstructed);
const species = new Set();
for (let frame = 0; frame < 1800; frame++) {
  for (const actor of actual.tick().events) {
    if (![sharkBody, sharkFin, rayBody, fishBody].includes(actor.id)) continue;
    assert.ok(reconstructed(actor.x, actor.y) > 0, 'Animated marine silhouettes stay in water on the adaptive coast.');
    species.add(actor.id);
  }
}
assert.equal(species.size, 4, 'All effects occur in the first minute on an adaptive desktop coast.');
console.log('Marine life: animated silhouettes, jumps, clicks, pause, obstacles, and surge verified.');
