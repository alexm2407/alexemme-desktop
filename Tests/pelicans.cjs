'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '../theme/scenery.js'), 'utf8'),
  sandbox, { filename: 'scenery.js' },
);

let recording;
let depth = 0;
let rippleStrokes = 0;
const ctx = {
  globalAlpha: 1,
  save() {
    depth++;
    if (depth === 1) recording.push({ wings: [], darkFeathers: 0, curves: 0, points: [] });
  },
  restore() { depth--; },
  translate(x, y) {
    if (depth === 1 && recording.at(-1).x === undefined) Object.assign(recording.at(-1), { x, y });
  },
  rotate(angle) { if (depth === 1) recording.at(-1).heading = angle; },
  scale(_x, y) {
    if (depth === 1) recording.at(-1).scale = Math.abs(y);
    if (depth === 2) recording.at(-1).wings.push(y);
  },
  bezierCurveTo() { recording.at(-1).curves++; },
  fill() {
    if (depth === 2 && this.fillStyle === 'rgb(57,67,72)') recording.at(-1).darkFeathers++;
  },
  beginPath() {}, moveTo() {},
  lineTo(x, y) { if (depth === 1) recording.at(-1).points.push([x, y]); },
  quadraticCurveTo() {}, ellipse() {},
  stroke() { if (this.strokeStyle?.startsWith('rgba(231,251,242,')) rippleStrokes++; },
  transform() {}, setTransform() {}, clearRect() {},
};
const scene = sandbox.window.BeachScenery.create({ width: 0, height: 0, getContext: () => ctx });
const settings = { seed: 872, sailboats: 0, walkers: 0, crabs: 0, lighthouse: 0, leccamuffo: 0,
  pelicans: 1, pelicanCount: 4, pelicanSpeed: 50 };
const light = { decor: [1, 1, 1] };
const terrain = (_x, y) => y - 375;
const exclusions = [
  { x: 0, y: 0, width: 72, height: 620 },
  { x: 175, y: 50, width: 95, height: 100 },
  { x: 820, y: 24, width: 190, height: 95 },
];
const environment = { width: 1120, height: 620, terrain, exclusions };
scene.layout(environment, settings);

const flightBodies = () => recording.filter(entry => entry.scale === 0.53);
const flightShadows = () => recording.filter(entry => Math.abs(entry.scale - 0.53 * 0.72) < 0.001);

let previous = [];
let directionMatches = 0;
let moving = 0;
let variedPoses = false;
let glides = 0;
let beats = 0;
let peakFlock = 0, separatedFrames = 0;
for (let index = 0; index < 2850; index++) {
  recording = [];
  scene.draw(index / 30, settings, light);
  const birds = flightBodies(), shadows = flightShadows();
  peakFlock = Math.max(peakFlock, birds.length);
  assert.equal(birds.length, shadows.length, 'Ogni pellicano visibile proietta la sua ombra');
  assert.equal(recording.indexOf(shadows[0]), 0, 'Ombre disegnate sul livello del suolo');
  const gaps = birds.flatMap((bird, n) => birds.slice(n + 1).map(next => Math.hypot(next.x - bird.x, next.y - bird.y)));
  if (gaps.every(gap => gap >= 65)) separatedFrames++;
  const nearest = current => previous.reduce((best, prior) => {
    const distance = Math.hypot(current.x - prior.x, current.y - prior.y);
    return distance < best.distance ? { prior, distance } : best;
  }, { distance: Infinity });
  for (const [index, bird] of birds.entries()) {
    const shadow = shadows[index];
    assert(Math.abs(shadow.x - bird.x - 27) < 0.001 && Math.abs(shadow.y - bird.y - 38) < 0.6,
      'L’ombra segue il corpo con uno spostamento coerente');
    assert.equal(shadow.heading, bird.heading, 'L’ombra ruota insieme al pellicano');
    assert(shadow.points.length >= 35, 'Il profilo dell’ombra contiene entrambe le ali');
    assert(bird.curves >= 15, 'Corpo, becco e ali con profili curvi');
    assert.equal(bird.darkFeathers, 2, 'Remiganti scure su entrambe le ali');
    assert.equal(bird.wings.length, 2);
    assert.equal(bird.scale, 0.53, 'Scala effettiva applicata al disegno del pellicano');
    assert((Math.abs(bird.wings[0]) + bird.wings[1]) * 26 * bird.scale < 28, 'Apertura alare minore dello scafo');
    assert(bird.wings[0] < -0.5 && bird.wings[1] > 0.5);
    assert(terrain(bird.x, bird.y) <= -38, 'Volo in acque aperte');
    assert(exclusions.every(rect => bird.x < rect.x - 16 || bird.x > rect.x + rect.width + 16
      || bird.y < rect.y - 16 || bird.y > rect.y + rect.height + 16), 'Zone riservate evitate');
    if (Math.abs(bird.wings[0]) + bird.wings[1] > 1.77) glides++;
    if (Math.abs(bird.wings[0]) + bird.wings[1] < 1.60) beats++;
    const { prior, distance } = nearest(bird);
    if (!prior || distance > 1.5) continue;
    const turn = bird.heading - prior.heading;
    assert(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.096, 'Virata continua');
    if (distance > 0.14) {
      moving++;
      if ((bird.x - prior.x) * Math.cos(bird.heading) + (bird.y - prior.y) * Math.sin(bird.heading) > 0) {
        directionMatches++;
      }
    }
  }
  if (birds.length > 1 && new Set(birds.map(bird => bird.wings[1].toFixed(2))).size > 1) variedPoses = true;
  previous = birds;
}
assert.equal(peakFlock, 4);
assert(separatedFrames > 2200, `Individui separati su 2.850 fotogrammi: ${separatedFrames}`);
assert(moving > 1000 && directionMatches / moving > 0.98, 'Becco orientato nella direzione del volo');
assert(glides > beats && beats > 120 && variedPoses, 'Planata e battiti sfalsati nel gruppo');
scene.layout({ width: 1120, height: 620, terrain, exclusions }, { ...settings, pelicans: 0 });
recording = [];
scene.draw(96, { ...settings, pelicans: 0 }, light);
assert.equal(recording.length, 0);

const still = { ...settings, pelicanCount: 1, pelicanSpeed: 0 };
scene.layout(environment, still);
recording = [];
scene.draw(97, still, light);
const initial = flightBodies()[0], initialShadow = flightShadows()[0];
assert.equal(scene.clickBird(initial.x, initial.y, { ...still, birdInteractions: 0 }), false);
assert.equal(scene.clickBird(initial.x, initial.y, { ...still, interactiveEffects: 0 }), false);
assert.equal(scene.clickBird(initial.x + 23, initial.y, still), false, 'La zona interattiva segue la nuova scala');
assert.equal(scene.birdActionAt(initialShadow.x, initialShadow.y, still), null,
  'Il clic nell’ombra non sposta il corpo col puntatore');
const shadowClick = scene.birdActionAt(initialShadow.x, initialShadow.y, still, true);
assert.equal(shadowClick?.(), true, 'Anche l’ombra del pellicano accetta il clic');
recording = [];
scene.draw(97.24, still, light);
const startled = flightBodies()[0];
assert.notDeepEqual(initialShadow.points, flightShadows()[0].points, 'Il battito cambia anche la sagoma proiettata');
const dodgeDistance = Math.hypot(startled.x - initial.x, startled.y - initial.y);
assert(dodgeDistance > 4 && dodgeDistance <= 13, 'Scarto breve su un percorso libero');
assert(Math.abs(startled.heading - initial.heading) > 0.06, 'Inclinazione durante lo scarto');
assert(terrain(startled.x, startled.y) <= -38, 'Lo scarto rimane sopra l’acqua');
assert((Math.abs(startled.wings[0]) + startled.wings[1]) < 1.77, 'Breve battito d’ali');
assert.equal(scene.clickBird(startled.x, startled.y, still), true, 'Il secondo clic viene consumato');
recording = [];
scene.draw(98.07, still, light);
assert(Math.hypot(flightBodies()[0].x - initial.x, flightBodies()[0].y - initial.y) < 0.01,
  'Un altro clic non prolunga la reazione');
assert.equal(rippleStrokes, 0, 'Un clic sul pellicano non crea increspature');
scene.setExclusions([...exclusions, { x: initial.x - 2, y: initial.y - 2, width: 4, height: 4 }]);
assert.equal(scene.clickBird(initial.x, initial.y, still), false, 'Esclusione immediata del clic coperto');

const ground = { ...settings, pelicans: 0, walkers: 1, walkerCount: 3, crabs: 1, crabCount: 3 };
scene.layout(environment, ground);
recording = [];
scene.draw(99, ground, light);
assert.equal(recording.filter(item => item.scale === 1).length, 3, 'Passeggiatori alla scala originaria');
assert.equal(recording.filter(item => item.scale === 0.43).length, 3, 'Granchi al 43% della scala originaria');

console.log('Pellicani e granchi: proporzioni, profili, traiettorie indipendenti, ombre proiettate, virate, ostacoli e reazione al clic verificati.');
