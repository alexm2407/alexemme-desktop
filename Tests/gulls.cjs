'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ W: 800, H: 600, vnoise: () => 0.5 });
const filename = path.join(__dirname, '../theme/beach-animals.js');
vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
const { birds, clickGull, gullActionAt, stepBirds } = vm.runInContext('({ birds, clickGull, gullActionAt, stepBirds })', context);

function gull(x, y, overrides = {}) {
  return { x, y, h: 0, v: 42, mode: 0, modeT: 10, ph: 0, flap: false, flapT: 10, wander: 0, ...overrides };
}

const leading = gull(200, 190);
const other = gull(206, 190);
birds.push(leading, other);

assert.equal(gullActionAt(234, 245), null, 'L’ombra non è confusa con il corpo');
const shadowClick = gullActionAt(234, 245, true);
assert(shadowClick && !leading.startle, 'Il riconoscimento del bersaglio lascia l’animazione ferma');
assert(shadowClick() && leading.startle && !other.startle, 'Il clic sull’ombra muove il gabbiano corrispondente');
leading.startle = null;
assert(!clickGull(215, 205), 'Lo spazio diagonale esterno alle ali resta libero');
assert(clickGull(200, 186), 'Il clic raggiunge il gabbiano più vicino');
assert(leading.startle && !other.startle, 'Reagisce un solo gabbiano');
assert.equal(leading.startle.turn, 1, 'Il gabbiano vira dalla parte opposta alla punta del clic');

for (let frame = 0; frame < 6; frame++) stepBirds(1 / 30);
assert(leading.ph > 2.2, 'Il battito d’ali accelera durante la reazione');
assert(leading.x > other.x - 6, 'Il gabbiano avanza più rapidamente');
assert(leading.h > other.h, 'La direzione cambia gradualmente');

const reaction = leading.startle;
const remaining = reaction.remaining;
assert(clickGull(leading.x, leading.y), 'Un secondo clic è ancora riconosciuto');
assert.equal(leading.startle, reaction);
assert.equal(leading.startle.remaining, remaining, 'Il clic successivo non riavvia la manovra');

for (let frame = 0; frame < 40; frame++) stepBirds(1 / 30);
assert.equal(leading.startle, null, 'La reazione termina');
const returnedHeading = leading.h;
const previous = { x: leading.x, y: leading.y };
stepBirds(1 / 30);
assert.equal(leading.h, returnedHeading);
assert(Math.abs(Math.hypot(leading.x - previous.x, leading.y - previous.y) - 42 / 30) < 1e-8,
  'La velocità torna a quella della planata');

const rotated = gull(350, 240, { h: Math.PI / 2 });
birds.splice(0, birds.length, rotated);
assert(clickGull(334.2, 236.4), 'La zona delle ali segue la rotazione dello shader');
rotated.ph = Math.PI;
rotated.startle = null;
assert(!clickGull(334.2, 236.4), 'Le punte non sono cliccabili quando le ali sono raccolte');
assert(clickGull(350, 247.8), 'Il becco ruotato è cliccabile');

birds.splice(0, birds.length, gull(-70, 200));
assert(!clickGull(5, 200), 'Un gabbiano fuori schermo non intercetta i clic');
assert(!clickGull(-1, 200));
assert(!clickGull(NaN, 200));

console.log('Gabbiani: sagoma, ombra, gabbiano più vicino, battito, virata e fine reazione verificati.');
