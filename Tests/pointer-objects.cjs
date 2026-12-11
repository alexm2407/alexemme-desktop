'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({
  W: 800, H: 600, P: { kayaks: 1 }, curS: () => 140, worldClear: () => true, vnoise: () => 0.5,
});
const filename = path.join(__dirname, '../theme/beach-animals.js');
vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
const { kayaks, kayakActionAt, stepKayaks } = vm.runInContext('({ kayaks, kayakActionAt, stepKayaks })', context);

const kayak = { x: 100, y: 100, h: 0, v: 14, ph: 0, wander: 0, opacity: 1 };
kayaks.push(kayak);
assert.equal(kayakActionAt(126, 113), null, 'L’ombra ha una posizione diversa dalla canoa.');
const fromShadow = kayakActionAt(126, 113, true);
assert.equal(typeof fromShadow, 'function');
assert.equal(kayak.strokeAge, undefined, 'La pressione iniziale deve individuare il bersaglio senza attivarlo.');
kayak.x += 60;
assert.equal(fromShadow(), true);
assert.equal(kayak.strokeAge, 0, 'Il rilascio del mouse agisce sulla canoa anche dopo che si è spostata.');

function checkMotion(canoe, frames) {
  for (let frame = 0; frame < frames; frame++) {
    const prior = { x: canoe.x, y: canoe.y, heading: canoe.h };
    stepKayaks(1 / 30);
    assert(kayaks.includes(canoe), 'La canoa continua sulla stessa traiettoria.');
    const dx = canoe.x - prior.x, dy = canoe.y - prior.y;
    assert(Math.hypot(dx, dy) < 1, 'La canoa non salta al cambio di rotta.');
    assert(Math.abs(canoe.h - prior.heading) < 0.045, 'La prua cambia direzione progressivamente.');
    assert(Math.abs(dx * Math.sin(canoe.h) - dy * Math.cos(canoe.h)) < 1e-8,
      'La prua segue lo spostamento della canoa.');
  }
}

checkMotion(kayak, 60);
assert(kayak.h > 0.95 && kayak.y > 112, 'Il clic sull’ombra produce una svolta percepibile.');
const direction = kayak.h;
const turningPoint = kayak.y;
checkMotion(kayak, 120);
assert.equal(kayak.h, direction, 'Dopo la pagaiata la canoa mantiene la nuova rotta in mare aperto.');
assert(kayak.y > turningPoint + 35, 'La canoa continua nella nuova direzione anche terminata la reazione.');
kayaks.pop();
assert.equal(fromShadow(), false, 'Il rilascio non deve agire su un oggetto rimosso.');

const nearObstacle = { x: 300, y: 290, h: 0, v: 14, ph: 0, wander: 0, opacity: 1 };
context.worldClear = (x, y, margin) => x + margin <= 335 || x - margin >= 390 ||
  y + margin <= 337 || y - margin >= 420;
kayaks.push(nearObstacle);
assert.equal(kayakActionAt(nearObstacle.x, nearObstacle.y)?.(), true, 'Anche il clic sullo scafo avvia la virata.');
checkMotion(nearObstacle, 75);
assert(nearObstacle.h < -0.95 && nearObstacle.y < 270 && context.worldClear(nearObstacle.x, nearObstacle.y, 25),
  'Vicino a un ostacolo, la canoa sceglie la svolta libera.');

console.log('Canoa: clic sul corpo e sull’ombra, prua coerente, virata progressiva e nuova rotta libera.');
