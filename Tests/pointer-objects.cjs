'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ W: 800, H: 600, P: { kayaks: 1 }, curS: () => 110 });
const filename = path.join(__dirname, '../theme/beach-animals.js');
vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
const { kayaks, kayakActionAt } = vm.runInContext('({ kayaks, kayakActionAt })', context);

const kayak = { x: 100, y: 100, h: 0, ph: 0, opacity: 1 };
kayaks.push(kayak);
assert.equal(kayakActionAt(126, 113), null, 'L’ombra ha una posizione diversa dalla canoa.');
const fromShadow = kayakActionAt(126, 113, true);
assert.equal(typeof fromShadow, 'function');
assert.equal(kayak.strokeAge, undefined, 'La pressione iniziale deve individuare il bersaglio senza attivarlo.');
kayak.x += 60;
assert.equal(fromShadow(), true);
assert.equal(kayak.strokeAge, 0, 'Il rilascio del mouse agisce sulla canoa anche dopo che si è spostata.');
kayaks.pop();
assert.equal(fromShadow(), false, 'Il rilascio non deve agire su un oggetto rimosso.');

console.log('Canoa: clic sul corpo e sulla proiezione, bersaglio conservato durante il movimento.');
