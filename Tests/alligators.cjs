'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = vm.createContext({ window: {} });
const theme = path.join(__dirname, '../theme');
for (const name of ['surge.js', 'alligators.js']) {
  vm.runInContext(fs.readFileSync(path.join(theme, name), 'utf8'), sandbox, { filename: name });
}
const { BeachAlligators, BeachSurge } = sandbox.window;
const terrain = (_x, y) => y - 180;
const width = 670, height = 420;
const noGo = { x: 433, y: 198, width: 82, height: 40 };
const clear = (x, y, pad = 0) => x >= pad && x <= width - pad && y >= pad && y <= height - pad
  && !(x >= noGo.x - pad && x <= noGo.x + noGo.width + pad && y >= noGo.y - pad && y <= noGo.y + noGo.height + pad);
const homes = [
  { x: 238, y: 164, distance: -16, rank: 0.05 },
  { x: 403, y: 163, distance: -17, rank: 0.45 },
  { x: 111, y: 162, distance: -18, rank: 0.72 },
  { x: 583, y: 158, distance: -22, rank: 0.58 },
];

function fixture() {
  const colony = BeachAlligators.create(clear);
  colony.layout({ terrain }, homes, 872);
  const walker = { x: 273, y: 218, angle: 0, facing: 1, gait: 0, type: { radius: 11, low: 17 } };
  let frame = 0;
  let lastTime = 0;
  return { colony, walker, draw(surge = null, withWalker = true, enable = true) {
    lastTime = frame++ / 30;
    walker.x = 273 + lastTime * 0.8;
    walker.y = 218;
    walker.gait = lastTime * 3;
    return { time: lastTime, reptiles: colony.update(lastTime, 1 / 30, withWalker ? [walker] : [], surge, enable) };
  } };
}

const beach = fixture();
let emerged = false, fled = false, returned = false, dived = false, vanished = false, reappeared = false;
let prior, chased, newActor;
for (let frame = 0; frame < 1100; frame++) {
  const { time, reptiles } = beach.draw();
  assert(reptiles.length <= 2);
  for (const reptile of reptiles) {
    assert(clear(reptile.x, reptile.y, reptile.type.radius), 'L’animale evita i rettangoli protetti.');
    if (reptile.state === 'chase') {
      chased ||= reptile;
      assert(Math.hypot(reptile.x - beach.walker.x, reptile.y - beach.walker.y) >= 15.9,
        'L’alligatore conserva la distanza dal passeggiatore.');
      assert(terrain(beach.walker.x, beach.walker.y) >= 16, 'La fuga resta sulla terra.');
      emerged ||= terrain(reptile.x, reptile.y) >= 0;
      fled ||= Math.hypot(beach.walker.x - (273 + time * 0.8), beach.walker.y - 218) >= 15;
    }
  }
  if (chased) {
    returned ||= chased.state === 'return' && terrain(chased.x, chased.y) < 0;
    dived ||= chased.state === 'dive' && terrain(chased.x, chased.y) < -10 && chased.opacity < 0.7;
    vanished ||= dived && !reptiles.includes(chased);
    newActor ||= vanished && reptiles.find(actor => actor !== chased && !prior?.includes(actor));
    reappeared ||= Boolean(newActor);
  }
  prior = reptiles;
}
assert(emerged && fled && returned && dived && vanished && reappeared,
  `Caccia, fuga, immersione e ricambio attesi (${[emerged, fled, returned, dived, vanished, reappeared]}).`);

const touch = fixture();
let clicked;
for (let frame = 0; frame < 250; frame++) {
  const { time, reptiles } = touch.draw();
  const reptile = reptiles.find(actor => actor.state === 'approach' && actor.inWater);
  if (!reptile) continue;
  assert(BeachAlligators.hit(reptile, reptile.x, reptile.y));
  assert(!BeachAlligators.hit(reptile, reptile.x + 25, reptile.y));
  assert(touch.colony.click(reptile, time));
  assert.equal(reptile.blinkAt, time);
  assert.equal(reptile.state, 'return');
  clicked = reptile;
  break;
}
assert(clicked, 'Il clic è stato riconosciuto su un animale visibile.');
assert.equal(touch.draw(null, false, false).reptiles.length, 0, 'Il gruppo si può disattivare.');

const evacuation = fixture();
let interrupted = false;
for (let frame = 0; frame < 250; frame++) {
  const { reptiles } = evacuation.draw();
  const chaser = reptiles.find(actor => actor.state === 'chase');
  if (!chaser) continue;
  const fleeingAtWave = evacuation.colony.walkerPosition(evacuation.walker);
  assert(fleeingAtWave && Number.isFinite(fleeingAtWave.x) && Number.isFinite(fleeingAtWave.y));
  evacuation.walker.escape = { x: fleeingAtWave.x, y: fleeingAtWave.y };
  evacuation.draw(BeachSurge.at(0.35, 85, 100, width, height));
  assert.equal(evacuation.colony.walkerPosition(evacuation.walker), undefined);
  assert(!chaser.target && chaser.state !== 'chase', 'La fuga dallo tsunami ha la precedenza.');
  interrupted = true;
  break;
}
assert(interrupted, 'La simulazione ha sovrapposto inseguimento e allarme.');

const flooded = fixture();
let waveActor, carriedAshore = false, returnedAlive = false;
for (let frame = 0; frame < 800; frame++) {
  const progress = (frame - 53) / 300;
  const storm = BeachSurge.at(progress, 85, 100, width, height);
  const { reptiles } = flooded.draw(storm, false);
  waveActor ||= reptiles.find(actor => actor.state === 'wave');
  if (waveActor) {
    carriedAshore ||= waveActor.drift?.landed && terrain(waveActor.x, waveActor.y) > 0;
    if (carriedAshore) {
      assert(reptiles.includes(waveActor) && waveActor.opacity > 0.4, 'L’alligatore resta visibile dopo l’approdo.');
      returnedAlive ||= !waveActor.drift && waveActor.inWater && terrain(waveActor.x, waveActor.y) <= -11;
      if (returnedAlive) break;
    }
  }
}
assert(waveActor && carriedAshore && returnedAlive,
  `Lo stesso alligatore approda con l’onda e torna vivo in acqua (${[Boolean(waveActor), carriedAshore, returnedAlive]}).`);

console.log('Alligatori: ingresso in scena, caccia senza contatto, fuga, ritorno in acqua, immersione, ricambio e clic verificati.');
