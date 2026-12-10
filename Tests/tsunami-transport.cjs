'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = vm.createContext({ window: {} });
for (const name of ['surge.js', 'scenery.js', 'beach-animals.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme', name), 'utf8'), sandbox, { filename: name });
}
const { BeachSurge, BeachScenery } = sandbox.window;
const width = 1050, height = 720;
const shoreline = (_x, y) => y - 385;
const open = (x, y) => x >= 20 && x <= width - 20 && y >= 20 && y <= height - 20;
const surgeAt = progress => BeachSurge.at(progress, 85, 100, width, height);

const lagoon = (_x, y) => Math.max(-28, shoreline(0, y));
assert.equal(BeachSurge.capture(surgeAt(0.50), 450, 225, lagoon, open), null, 'L’onda non entra nella laguna.');
assert.equal(BeachSurge.capture(surgeAt(0.35), 450, 25, shoreline, open), null, 'L’onda non raggiunge l’imbarcazione al largo.');

const obstacle = (x, y) => open(x, y) && !(x >= 408 && x <= 512 && y >= 329 && y <= 414);
let transport, landedAt, fadedAt;
for (let frame = 0; frame < 500; frame++) {
  const time = frame / 40;
  const wave = surgeAt(time / 10);
  if (!transport) {
    transport = BeachSurge.capture(wave, 460, 155, shoreline, obstacle);
    continue;
  }
  const { x, y, opacity } = transport;
  BeachSurge.carry(transport, wave, 1 / 40, shoreline, obstacle);
  assert(Math.hypot(x - transport.x, y - transport.y) < 4, 'Nessun salto lungo il tragitto.');
  assert(obstacle(transport.x, transport.y), 'Il relitto resta lontano dagli ostacoli.');
  if (transport.landed) {
    landedAt ??= time;
    assert(shoreline(transport.x, transport.y) >= 3, 'Il relitto si ferma sulla sabbia.');
    assert(transport.opacity <= opacity || opacity === 1);
    if (transport.opacity > 0.05 && transport.opacity < 0.85) fadedAt ??= time;
  }
  if (transport.done) {
    assert.equal(transport.opacity, 0);
    assert(time >= 9, 'La sostituzione aspetta che sia passata l’onda.');
    break;
  }
}
assert(transport?.done && landedAt < 7 && fadedAt > landedAt + 0.95,
  `La barca va a riva e sfuma gradualmente: ${JSON.stringify({ landedAt, fadedAt })}.`);

const settings = { seed: 872, leccamuffo: 0, alligators: 0, pelicans: 0, sailboats: 1, walkers: 0, crabs: 0, lighthouse: 0,
  tsunamiIntensity: 100, sigma: 85, sailboatCount: 1, sailboatSpeed: 0 };
const light = { decor: [1, 1, 1], night: 0 };
const drawings = [];
const stack = [];
const ctx = {
  globalAlpha: 1, fillStyle: '', strokeStyle: '',
  save() { stack.push(this.globalAlpha); },
  restore() { this.globalAlpha = stack.pop(); },
  translate(x, y) { drawings.push({ x, y, opacity: 1 }); },
  beginPath() {}, clearRect() {}, setTransform() {}, moveTo() {}, closePath() {}, fill() {}, stroke() {},
  lineTo() {}, rotate() {}, scale() {},
  ellipse() { drawings.at(-1).opacity = this.globalAlpha; },
};
const scene = BeachScenery.create({ getContext: () => ctx });
scene.layout({ width, height, terrain: shoreline, exclusions: [] }, settings);
let sailAshore = false, sailFading = false, sailRespawned = false;
for (let frame = 0; frame <= 450; frame++) {
  drawings.length = 0;
  const time = frame / 30;
  const progress = time / 10;
  scene.draw(time, settings, light, progress, surgeAt(progress));
  for (const drawing of drawings) {
    const depth = shoreline(drawing.x, drawing.y);
    if (depth >= 3) {
      sailAshore = true;
      sailFading ||= drawing.opacity < 0.16 && drawing.opacity > 0.045;
    }
    if (sailFading && depth < -30) sailRespawned = true;
  }
}
assert(sailAshore && sailFading && sailRespawned, 'Il veliero disegnato approda, sfuma e si rigenera in mare.');

const kayakCycle = vm.runInContext(`
  const W = 1050, H = 720, P = { kayaks: 1 };
  const curS = (_x, y) => 385 - y;
  const worldClear = () => true;
  const vnoise = () => 0.5;
  let randomSeed = 17;
  Math.random = () => (randomSeed = (randomSeed * 48271) % 2147483647) / 2147483647;
  const first = { x: 400, y: 145, h: 0, v: 10, ph: 0, wander: 0, opacity: 1 };
  kayaks.push(first);
  let onSand = false, faded = false, relaunched = false, exclusion = true;
  for (let frame = 1; frame <= 510; frame++) {
    const time = frame / 30;
    stepKayaks(0.026, window.BeachSurge.at(time / 10, 85, 100, W, H), 1 / 30);
    let boat = kayaks[0];
    if (!boat) break;
    if (boat === first && boat.y >= 388) {
      onSand = true;
      faded ||= boat.opacity < 0.9 && boat.opacity > 0.05;
    }
    if (boat !== first && boat.y < 255 && boat.opacity > 0.95) relaunched = true;
    exclusion &&= boat.x >= 25 && boat.x <= W - 25 && boat.y >= 25 && boat.y <= H - 25;
  }
  ({ onSand, faded, relaunched, exclusion });
`, sandbox);
assert(kayakCycle.onSand && kayakCycle.faded && kayakCycle.relaunched && kayakCycle.exclusion,
  `Il kayak segue la stessa sequenza lungo la costa: ${JSON.stringify(kayakCycle)}.`);

console.log('Onda, deviazione attorno agli ostacoli, approdo, dissolvenza e ricambio in mare verificati per velieri e kayak.');
