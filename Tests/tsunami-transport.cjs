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
let transport, landedAt, returnedAt, firstReturnFrame;
for (let frame = 0; frame < 1000; frame++) {
  const time = frame / 40;
  const wave = surgeAt(time / 10);
  if (!transport) {
    transport = BeachSurge.capture(wave, 460, 155, shoreline, obstacle);
    if (transport) transport.heading = -Math.PI / 2;
    continue;
  }
  const { x, y } = transport;
  BeachSurge.carry(transport, wave, 1 / 40, shoreline, obstacle);
  const dx = transport.x - x;
  const dy = transport.y - y;
  const distance = Math.hypot(dx, dy);
  assert(distance < 4, 'Nessun salto lungo il tragitto.');
  assert(obstacle(transport.x, transport.y), 'L’imbarcazione evita gli ostacoli.');
  assert.equal(transport.opacity, 1, 'L’imbarcazione catturata in acqua rimane visibile.');
  if (distance > 0.005) {
    const bow = Math.cos(transport.heading) * dx + Math.sin(transport.heading) * dy;
    assert(bow / distance >= 0.38, 'La prua segue il tragitto sia all’andata sia al ritorno.');
  }
  if (transport.landed) landedAt ??= time;
  if (transport.returning) firstReturnFrame ??= time;
  if (transport.done) {
    returnedAt = time;
    break;
  }
}
assert(landedAt < 7.3 && firstReturnFrame >= Math.max(7.3, landedAt + 0.75) && returnedAt < 25,
  `L’imbarcazione si ferma sulla sabbia e poi rientra in mare: ${JSON.stringify({ landedAt, firstReturnFrame, returnedAt })}.`);
assert(shoreline(transport.x, transport.y) < -35 && Math.hypot(transport.x - 460, transport.y - 155) < 1);

const traffic = [
  { x: 335, y: 165, radius: 29 }, { x: 390, y: 170, radius: 23.5 },
  { x: 450, y: 162, radius: 16 }, { x: 510, y: 165, radius: 29 }, { x: 568, y: 166, radius: 23.5 },
];
let tightestGap = Infinity;
for (let frame = 0; frame < 1100; frame++) {
  const wave = surgeAt(frame / 400);
  BeachSurge.beginFrame(wave);
  for (const actor of traffic) {
    if (!actor.drift) {
      actor.drift = BeachSurge.capture(wave, actor.x, actor.y, shoreline, obstacle, -35, actor.radius);
      if (actor.drift) actor.drift.heading = Math.PI / 2;
    } else {
      BeachSurge.carry(actor.drift, wave, 1 / 40, shoreline, obstacle);
      assert(obstacle(actor.drift.x, actor.drift.y), 'Il traffico evita anche gli ostacoli a terra.');
    }
  }
  for (let first = 0; first < traffic.length; first++) {
    const a = traffic[first].drift;
    if (!a || a.done) continue;
    for (let second = first + 1; second < traffic.length; second++) {
      const b = traffic[second].drift;
      if (!b || b.done) continue;
      const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
      assert(gap >= 1.99, 'Velieri, kayak e alligatori conservano lo spazio durante la piena.');
      tightestGap = Math.min(tightestGap, gap);
    }
  }
}
assert(tightestGap < 5, 'Le rotte si avvicinano abbastanza da esercitare l’evitamento.');
for (const { drift } of traffic) {
  assert(drift?.landed && drift.done && drift.opacity === 1, 'Gli oggetti aggirano il blocco, approdano e rientrano.');
}

const settings = { seed: 872, leccamuffo: 0, alligators: 0, pelicans: 0, sailboats: 1, walkers: 0, crabs: 0, lighthouse: 0,
  tsunamiIntensity: 100, sigma: 85, sailboatCount: 1, sailboatSpeed: 0 };
const light = { decor: [1, 1, 1], night: 0 };
const drawings = [];
const stack = [];
const ctx = {
  globalAlpha: 1, fillStyle: '', strokeStyle: '',
  save() { stack.push(this.globalAlpha); },
  restore() { this.globalAlpha = stack.pop(); },
  translate(x, y) { drawings.push({ x, y, angles: [] }); },
  beginPath() {}, clearRect() {}, setTransform() {}, moveTo() {}, closePath() {}, fill() {}, stroke() {},
  lineTo() {}, scale() {},
  rotate(angle) { drawings.at(-1).angles.push(angle); },
  ellipse() {},
};
const scene = BeachScenery.create({ getContext: () => ctx });
scene.layout({ width, height, terrain: shoreline, exclusions: [] }, settings);
let sailAshore = false, sailReturned = false, sailAligned = false, previous;
for (let frame = 0; frame <= 705; frame++) {
  drawings.length = 0;
  const time = frame / 30;
  const progress = time / 10;
  scene.draw(time, settings, light, progress, surgeAt(progress));
  assert.equal(drawings.length, 1, 'Il veliero sopravvissuto resta disegnato.');
  const drawing = drawings[0];
  const depth = shoreline(drawing.x, drawing.y);
  sailAshore ||= depth >= 3;
  sailReturned ||= sailAshore && depth < -30;
  const distance = previous && Math.hypot(drawing.x - previous.x, drawing.y - previous.y);
  if (previous && distance > 0.05 && drawing.angles.length === 2) {
    const dx = drawing.x - previous.x;
    const dy = drawing.y - previous.y;
    const [bow, roll] = drawing.angles;
    assert((Math.cos(bow) * dx + Math.sin(bow) * dy) / distance >= 0.38,
      'La prua disegnata è nella direzione del moto.');
    assert(Math.abs(roll) < 0.55, 'L’albero oscilla senza ruotare con la prua.');
    sailAligned = true;
  }
  if (previous) assert(distance < 6, 'Il veliero resta sulla sua traiettoria senza salti.');
  previous = drawing;
}
assert(sailAshore && sailReturned && sailAligned, 'Il veliero approda e rientra in mare con la prua orientata correttamente.');

const kayakCycle = vm.runInContext(`
  const W = 1050, H = 720, P = { kayaks: 1 };
  const curS = (_x, y) => 385 - y;
  const worldClear = () => true;
  const vnoise = () => 0.5;
  const first = { x: 400, y: 145, h: 0, v: 10, ph: 0, wander: 0, opacity: 1 };
  kayaks.push(first);
  let onSand = false, returned = false, same = true, exclusion = true;
  for (let frame = 1; frame <= 720; frame++) {
    const time = frame / 30;
    stepKayaks(0.026, window.BeachSurge.at(time / 10, 85, 100, W, H), 1 / 30);
    let boat = kayaks[0];
    if (!boat) break;
    same &&= boat === first && boat.opacity === 1;
    onSand ||= boat.y >= 388;
    returned ||= onSand && !boat.waveDrift && boat.y < 343;
    exclusion &&= boat.x >= 25 && boat.x <= W - 25 && boat.y >= 25 && boat.y <= H - 25;
    if (returned) break;
  }
  ({ onSand, returned, same, exclusion });
`, sandbox);
assert(kayakCycle.onSand && kayakCycle.returned && kayakCycle.same && kayakCycle.exclusion,
  `Lo stesso kayak risale a riva e ritorna in mare: ${JSON.stringify(kayakCycle)}.`);

console.log('Onda, deviazione attorno agli ostacoli, prua coerente, approdo e rientro in mare verificati per velieri e kayak.');
