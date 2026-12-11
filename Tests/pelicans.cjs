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
const angleBetween = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

function frameBird(time, values, activeScene = scene, surge = null) {
  recording = [];
  activeScene.draw(time, values, light, -1, surge);
  return flightBodies()[0];
}

function followBird(start, settings, seconds, activeScene = scene) {
  const positions = [];
  for (let frame = 1; frame <= Math.round(seconds * 30); frame++) {
    const position = frameBird(start + frame / 30, settings, activeScene);
    assert(position, 'Il pellicano resta visibile durante la virata.');
    const previousPosition = positions.at(-1);
    if (previousPosition) {
      const step = Math.hypot(position.x - previousPosition.x, position.y - previousPosition.y);
      assert(step < 2.6, 'La virata non sposta istantaneamente il pellicano.');
      assert(angleBetween(position.heading, previousPosition.heading) < 0.10, 'La virata non salta di colpo.');
      if (step > 0.1) {
        const course = Math.atan2(position.y - previousPosition.y, position.x - previousPosition.x);
        assert(angleBetween(position.heading, course) < 0.02, 'Il becco indica la direzione di spostamento.');
      }
    }
    positions.push(position);
  }
  return positions;
}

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

const solo = { ...settings, pelicanCount: 1, pelicanSpeed: 48 };
scene.layout(environment, solo);
const initial = frameBird(97, solo), initialShadow = flightShadows()[0];
assert.equal(scene.clickBird(initial.x, initial.y, { ...solo, birdInteractions: 0 }), false);
assert.equal(scene.clickBird(initial.x, initial.y, { ...solo, interactiveEffects: 0 }), false);
assert.equal(scene.clickBird(initial.x + 23, initial.y, solo), false, 'La zona interattiva segue la nuova scala');
assert.equal(scene.birdActionAt(initialShadow.x, initialShadow.y, solo), null,
  'Il clic nell’ombra non sposta il corpo col puntatore');
const shadowClick = scene.birdActionAt(initialShadow.x, initialShadow.y, solo, true);
assert.equal(shadowClick?.(), true, 'Anche l’ombra del pellicano accetta il clic');
const afterShadow = followBird(97, solo, 2.3);
const turning = afterShadow[7], cruising = afterShadow.at(-1);
assert.notDeepEqual(initialShadow.points, flightShadows()[0].points, 'Il battito cambia anche la sagoma proiettata');
assert(angleBetween(turning.heading, initial.heading) > 0.25, 'La virata è già riconoscibile nei primi fotogrammi.');
assert(terrain(turning.x, turning.y) <= -38, 'La virata rimane sopra l’acqua.');
assert((Math.abs(turning.wings[0]) + turning.wings[1]) < 1.77, 'Il pellicano batte brevemente le ali mentre vira.');
assert(angleBetween(cruising.heading, initial.heading) > 0.95, 'La rotta resta cambiata dopo la fine del battito.');
const acrossFirstRoute = -(cruising.x - initial.x) * Math.sin(initial.heading)
  + (cruising.y - initial.y) * Math.cos(initial.heading);
assert(Math.abs(acrossFirstRoute) > 38, 'Il volo prosegue lontano dalla rotta precedente.');

const beak = { x: cruising.x + Math.cos(cruising.heading) * 11, y: cruising.y + Math.sin(cruising.heading) * 11 };
const heldClick = scene.birdActionAt(beak.x, beak.y, solo);
assert(heldClick, 'Il becco disegnato risponde al clic.');
const release = followBird(99.3, solo, 0.65).at(-1);
assert(Math.hypot(release.x - cruising.x, release.y - cruising.y) > 14, 'Il bersaglio si è spostato tra pressione e rilascio.');
assert.equal(heldClick(), true, 'Il rilascio attiva lo stesso pellicano anche dopo lo spostamento.');
const afterBody = followBird(99.95, solo, 1.5).at(-1);
assert(angleBetween(afterBody.heading, release.heading) > 0.75, 'Anche il clic sul corpo cambia rotta.');
assert.equal(rippleStrokes, 0, 'Un clic sul pellicano non crea increspature');
scene.setExclusions([...exclusions, { x: afterBody.x - 2, y: afterBody.y - 2, width: 4, height: 4 }]);
assert.equal(scene.clickBird(afterBody.x, afterBody.y, solo), false, 'Esclusione immediata del clic coperto');

const edgeScene = sandbox.window.BeachScenery.create({ width: 0, height: 0, getContext: () => ctx });
const narrowSea = { width: 440, height: 340, terrain: () => -120, exclusions: [] };
edgeScene.layout(narrowSea, solo);
let edgeTime, edgeBird;
for (let frame = 1; frame < 3600 && !edgeBird; frame++) {
  const bird = frameBird(frame / 30, solo, edgeScene);
  const c = Math.cos(bird.heading), s = Math.sin(bird.heading);
  if ((bird.x < 45 && c < -0.18) || (bird.x > narrowSea.width - 45 && c > 0.18)
      || (bird.y < 45 && s < -0.18) || (bird.y > narrowSea.height - 45 && s > 0.18)) {
    edgeTime = frame / 30;
    edgeBird = bird;
  }
}
assert(edgeBird, 'Il test ha raggiunto un pellicano in volo verso il bordo.');
assert.equal(edgeScene.clickBird(edgeBird.x, edgeBird.y, solo), true);
const edgeTurn = followBird(edgeTime, solo, 1.6, edgeScene);
assert(edgeTurn.every(bird => bird.x >= 16 && bird.x <= narrowSea.width - 16
  && bird.y >= 16 && bird.y <= narrowSea.height - 16), 'La virata resta all’interno del mare visibile.');
assert(angleBetween(edgeTurn.at(-1).heading, edgeBird.heading) > 0.75, 'Anche al bordo cambia rotta.');
assert(Math.hypot(edgeTurn.at(-1).x - edgeBird.x, edgeTurn.at(-1).y - edgeBird.y) > 27, 'Il pellicano prosegue il volo al bordo.');

const quietScene = sandbox.window.BeachScenery.create({ width: 0, height: 0, getContext: () => ctx });
const still = { ...solo, pelicanSpeed: 0 };
quietScene.layout(environment, still);
const idle = frameBird(1, still, quietScene);
assert(quietScene.clickBird(idle.x, idle.y, still), 'Il clic è attivo anche con la velocità impostata a zero.');
const idleResponse = followBird(1, still, 1.8, quietScene).at(-1);
const idleAgain = frameBird(3.2, still, quietScene);
assert(Math.hypot(idle.x - idleResponse.x, idle.y - idleResponse.y) > 20, 'La virata sposta il pellicano.');
assert(Math.hypot(idleResponse.x - idleAgain.x, idleResponse.y - idleAgain.y) < 0.01,
  'Con velocità zero, il pellicano rimane dove termina la virata.');

const waveScene = sandbox.window.BeachScenery.create({ width: 0, height: 0, getContext: () => ctx });
const ignoreClicks = { ...solo, interactiveEffects: 0 };
waveScene.layout(narrowSea, ignoreClicks);
const beforeWave = frameBird(10, ignoreClicks, waveScene);
const warning = { warning: true, crest: 120 };
let afterWave = beforeWave;
for (let frame = 1; frame <= 45; frame++) {
  afterWave = frameBird(10 + frame / 30, ignoreClicks, waveScene, warning);
}
assert(angleBetween(afterWave.heading, beforeWave.heading) > 0.8,
  'Lo tsunami provoca una virata anche con gli effetti del puntatore spenti.');

const ground = { ...settings, pelicans: 0, walkers: 1, walkerCount: 3, crabs: 1, crabCount: 3 };
scene.layout(environment, ground);
recording = [];
scene.draw(102, ground, light);
assert.equal(recording.filter(item => item.scale === 1).length, 3, 'Passeggiatori alla scala originaria');
assert.equal(recording.filter(item => item.scale === 0.43).length, 3, 'Granchi al 43% della scala originaria');

console.log('Pellicani e granchi: proporzioni, traiettorie indipendenti, ombre, cambio di rotta al clic e virata al bordo verificati.');
