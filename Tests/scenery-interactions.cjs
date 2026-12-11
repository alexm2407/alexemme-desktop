'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let randomState = 872;
const testMath = Object.create(Math);
testMath.random = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
};
const sandbox = vm.createContext({ window: {}, seed: 872, Math: testMath });
for (const name of ['surge.js', 'scenery.js', 'beach-animals.js', 'manifest-bounds.js', 'settings.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../theme', name), 'utf8'), sandbox, { filename: name });
}
const { BeachSurge, BeachScenery } = sandbox.window;
const lighting = { decor: [1, 1, 1], night: 0, dusk: 0, dawn: 0 };
const width = 1050, height = 720;
const shoreline = (_x, y) => y - 180;
const defaultSettings = {
  seed: 872, leccamuffo: 0, pelicans: 0, sailboats: 0, walkers: 0, crabs: 0, lighthouse: 0,
  tsunamiIntensity: 100, sigma: 85, walkerCount: 1, walkerSpeed: 0, crabCount: 1, crabSpeed: 0,
  sailboatCount: 1, sailboatSpeed: 0,
};

function fixture(flags, terrain = shoreline, exclusions = []) {
  let objects = [], beamAngles = [], beamStrengths = [], ripples = 0;
  const alphaStack = [];
  const ctx = {
    globalAlpha: 1,
    save() {
      if (!alphaStack.length) objects.push({ ellipse: [], lines: [], angles: [] });
      alphaStack.push(this.globalAlpha);
    },
    restore() { this.globalAlpha = alphaStack.pop(); },
    clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, closePath() {}, fill() {},
    translate(x, y) {
      if (objects.at(-1)?.x === undefined) Object.assign(objects.at(-1), { x, y, opacity: this.globalAlpha });
    },
    stroke() { if (this.strokeStyle?.startsWith('rgba(231,251,242,')) ripples++; },
    lineTo(x, y) { if (alphaStack.length) objects.at(-1).lines.push([x, y, this.globalAlpha]); },
    ellipse(x, y) { if (alphaStack.length) objects.at(-1).ellipse.push([x, y, this.globalAlpha]); },
    rotate(angle) { if (alphaStack.length) objects.at(-1).angles.push(angle); },
    scale(x) { if (alphaStack.length === 1) objects.at(-1).scale = x; },
    createLinearGradient(x, y, endX, endY) {
      beamAngles.push(Math.atan2((endY - y) / 0.52, endX - x));
      return { addColorStop(position, color) {
        if (position === 0) beamStrengths.push(Number(color.slice(color.lastIndexOf(',') + 1, -1)));
      } };
    },
  };
  const settings = { ...defaultSettings, ...flags };
  const scene = BeachScenery.create({ getContext: () => ctx });
  scene.layout({ width, height, terrain, exclusions }, settings);
  return {
    draw(time, progress = -1, light = lighting) {
      objects = []; beamAngles = []; beamStrengths = []; ripples = 0;
      scene.draw(time, settings, light, progress);
      return { objects, beamAngles, beamStrengths, beams: beamAngles.length, ripples };
    },
    click(x, y, choices = {}) { return scene.click(x, y, { ...settings, ...choices }); },
    objectAt(x, y, shadow = false) { return scene.objectActionAt(x, y, settings, shadow); },
    cover(rectangles) { scene.setExclusions(rectangles); },
  };
}

const walker = fixture({ walkers: 1 });
const idleWalker = walker.draw(0).objects[0];
assert(idleWalker);
assert.equal(walker.click(idleWalker.x, idleWalker.y - 9, { interactiveEffects: 0 }), false);
assert.equal(walker.click(idleWalker.x, idleWalker.y - 9), true);
const waving = walker.draw(0.26).objects[0];
assert(waving.lines.some(([x, y]) => x >= 5 && y <= -15), 'Il passeggiatore alza il braccio.');
walker.cover([{ x: idleWalker.x - 3, y: idleWalker.y - 14, width: 7, height: 13 }]);
assert.equal(walker.click(idleWalker.x, idleWalker.y - 9), false);

const crab = fixture({ crabs: 1 });
const idleCrab = crab.draw(0).objects[0];
assert.equal(crab.click(idleCrab.x, idleCrab.y), true);
const snapping = crab.draw(0.27).objects[0];
assert(snapping.ellipse.some(([x, y]) => Math.abs(x) > 5 && y < -6.5), 'Il granchio alza le chele.');
assert(Math.hypot(snapping.x - idleCrab.x, snapping.y - idleCrab.y) > 3, 'Il granchio scatta.');

const sailSetting = { sailboats: 1, sailboatSpeed: 38 };
const openSea = () => -120;
const sailboat = fixture(sailSetting, openSea);
const sailboatPlain = fixture(sailSetting, openSea);
const idleBoat = sailboat.draw(0).objects[0];
sailboatPlain.draw(0);
const center = idleBoat.angles[0];
const bowX = idleBoat.x + Math.cos(center) * 16;
const bowY = idleBoat.y + Math.sin(center) * 16;
assert(sailboat.objectAt(bowX, bowY), 'La zona cliccabile segue la prua ruotata.');
const shadowX = idleBoat.x + 12;
const shadowY = idleBoat.y + 17;
assert(!sailboat.objectAt(shadowX, shadowY), 'Il centro dell’ombra resta separato dallo scafo.');
assert(sailboat.objectAt(shadowX, shadowY, true), 'La zona cliccabile raggiunge anche l’ombra proiettata.');
assert.equal(sailboat.click(idleBoat.x, idleBoat.y - 20), true, 'Anche l’albero è cliccabile.');
let previousBoat = idleBoat;
let totalDistance = 0;
const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
for (let frame = 1; frame <= 82; frame++) {
  const time = frame / 30;
  const { objects, ripples } = sailboat.draw(time);
  const tackingBoat = objects[0];
  const plainBoat = sailboatPlain.draw(time).objects[0];
  assert.equal(ripples, 0, 'Il clic è consumato dalla barca.');
  const dx = tackingBoat.x - previousBoat.x, dy = tackingBoat.y - previousBoat.y;
  const distance = Math.hypot(dx, dy);
  const [bow, mast] = tackingBoat.angles;
  assert(distance > 0 && distance < 1.2, 'Il veliero avanza senza saltare.');
  assert(Math.abs(angleDelta(bow, Math.atan2(dy, dx))) < 0.001, 'La prua segue lo spostamento reale.');
  assert(Math.abs(mast) < 0.17, 'L’albero resta diritto e accenna solo una leggera inclinazione.');
  assert(Math.abs(angleDelta(previousBoat.angles[0], bow)) < 0.056, 'La prua vira progressivamente.');
  if (frame === 82) {
    assert(Math.abs(angleDelta(plainBoat.angles[0], bow)) > 0.60, 'La virata persiste oltre la reazione al clic.');
    assert(Math.hypot(tackingBoat.x - plainBoat.x, tackingBoat.y - plainBoat.y) > 25, 'La barca prende un’altra rotta.');
  }
  totalDistance += distance;
  previousBoat = tackingBoat;
}
assert(totalDistance > 60, 'La velocità del veliero è ben visibile.');

const channelBoat = fixture(sailSetting, openSea);
const channelStart = channelBoat.draw(0).objects[0];
const channelHeading = channelStart.angles[0];
const block = {
  x: channelStart.x + Math.cos(channelHeading) * 92 - 29,
  y: channelStart.y + Math.sin(channelHeading) * 92 - 29,
  width: 58, height: 58,
};
channelBoat.cover([block]);
let position = channelStart, movingFrames = 0, diverted = false, crossingDiagonal = false;
for (let frame = 1; frame <= 360; frame++) {
  const vessel = channelBoat.draw(frame / 30).objects[0];
  assert(vessel, 'Il veliero resta visibile quando incontra un ostacolo.');
  assert(vessel.x < block.x - 25 || vessel.x > block.x + block.width + 25 ||
    vessel.y < block.y - 25 || vessel.y > block.y + block.height + 25,
  'Il veliero rispetta la distanza dall’ostacolo.');
  const dx = vessel.x - position.x, dy = vessel.y - position.y;
  const distance = Math.hypot(dx, dy);
  assert(distance < 1.2, 'La correzione della rotta non teletrasporta il veliero.');
  if (distance > 0) {
    movingFrames++;
    const [bow] = vessel.angles;
    assert(Math.abs(angleDelta(bow, Math.atan2(dy, dx))) < 0.001);
    crossingDiagonal ||= Math.abs(dy) > distance * 0.35 && Math.abs(dx) > distance * 0.35;
  }
  diverted ||= Math.abs(angleDelta(channelHeading, vessel.angles[0])) > 0.85;
  position = vessel;
}
assert(movingFrames > 310 && diverted && crossingDiagonal, 'Il veliero aggira l’ostacolo anche in diagonale.');

const relaxed = vm.runInContext('resolveValues(defaultSettings)', sandbox);
const lighthouse = fixture({ lighthouse: relaxed.lighthouse, lighthouseIntensity: relaxed.lighthouseIntensity });
const idleBeacon = lighthouse.draw(0);
assert.equal(idleBeacon.beams, 1, 'Il faro del preset predefinito è acceso di giorno.');
const daylightBeam = idleBeacon.beamStrengths[0];
assert(daylightBeam > 0.14);
assert.notEqual(lighthouse.draw(0.03).beamAngles[0], idleBeacon.beamAngles[0], 'Il fascio avanza senza clic.');
assert.equal(lighthouse.click(idleBeacon.objects[0].x, idleBeacon.objects[0].y - 55), true);
assert(lighthouse.draw(0.45).beamStrengths[0] > daylightBeam, 'Il faro emette un segnale anche di giorno.');
assert.equal(lighthouse.draw(2.2).beamStrengths[0], daylightBeam, 'Il faro torna alla normale intensità diurna.');
assert(lighthouse.draw(2.3, 0.46).beamStrengths[0] > daylightBeam, 'Il faro segnala l’arrivo dello tsunami.');
assert.equal(fixture({ lighthouse: 0 }).draw(0).objects.length, 0);
const unlit = fixture({ lighthouse: 1, lighthouseIntensity: 0 });
const unlitTower = unlit.draw(0).objects[0];
assert(unlitTower && unlit.click(unlitTower.x, unlitTower.y - 54));
assert.equal(unlit.draw(0.47, 0.46).beams, 0, 'Lo zero non accende il fascio neanche al clic o con l’onda.');

const narrowShore = (x, y) => Math.min(x - 418, 450 - x, y - 45, 136 - y);
const compact = fixture({ lighthouse: 1 }, narrowShore, [
  { x: 0, y: 0, width, height: 24 },
  { x: 350, y: 0, width: 65, height: 150 },
  { x: 453, y: 45, width: 68, height: 102 },
]);
const compactTower = compact.draw(0).objects[0];
assert(compactTower && compactTower.scale < 1 && narrowShore(compactTower.x, compactTower.y) > 0,
  'Una striscia di terra troppo stretta per il faro normale accoglie il faro compatto.');
assert.equal(compact.click(compactTower.x, compactTower.y - 54 * compactTower.scale), true,
  'Il clic segue la lanterna compatta.');
assert.equal(compact.objectAt(compactTower.x, compactTower.y - 67), null,
  'La parte vuota sopra il faro compatto non è cliccabile.');

const night = { ...lighting, night: 1 };
const rotating = fixture({ lighthouse: 1 });
const firstBeam = rotating.draw(0, -1, night);
assert(firstBeam.beamStrengths[0] > daylightBeam, 'Il faro si vede di più di notte.');
const lens = firstBeam.objects[0];
const beamAt = time => rotating.draw(time, -1, night).beamAngles[0];
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const initialAngle = beamAt(1 / 30);
assert(turn(firstBeam.beamAngles[0], initialAngle) > 0);
assert.equal(rotating.click(lens.x, lens.y - 54), true);
assert(Math.abs(turn(initialAngle, beamAt(2 / 30))) < 0.025, 'L’inversione mantiene la direzione istantanea del fascio.');
for (let frame = 3; frame <= 65; frame++) beamAt(frame / 30);
assert(turn(beamAt(66 / 30), beamAt(67 / 30)) < 0, 'Il fascio mantiene la rotazione inversa dopo il segnale.');
assert.equal(rotating.click(lens.x, lens.y - 54), true);
for (let frame = 68; frame <= 86; frame++) beamAt(frame / 30);
assert(turn(beamAt(87 / 30), beamAt(88 / 30)) > 0, 'Un nuovo clic inverte nuovamente il fascio.');

const incoming = fixture({ walkers: 1 });
const firstDepth = shoreline(0, incoming.draw(0).objects[0].y);
let escapedDepth = firstDepth;
for (let frame = 1; frame <= 180; frame++) {
  const time = frame / 30;
  const survivor = incoming.draw(time, time / 10).objects[0];
  if (survivor) escapedDepth = Math.max(escapedDepth, shoreline(0, survivor.y));
}
assert(escapedDepth - firstDepth > 20 && escapedDepth > BeachSurge.at(0.69, 85, 100, width, height).front, `Il passeggiatore corre nell’entroterra prima che arrivi il fronte (${firstDepth} → ${escapedDepth}).`);
assert(incoming.draw(6.7, 0.67).objects.length === 1, 'Il passeggiatore raggiunge un punto sicuro.');

const plateau = (_x, y) => Math.min(y - 180, 264 - y);
const trapped = fixture({ crabs: 1 }, plateau);
const originalCrab = trapped.draw(0).objects[0];
assert(originalCrab);
let fading = false;
for (let frame = 1; frame <= 243; frame++) {
  const time = frame / 30;
  const survivor = trapped.draw(time, time / 10).objects[0];
  fading ||= Boolean(survivor?.ellipse.some(([, , alpha]) => alpha > 0.21 && alpha < 0.9));
}
assert(fading, 'L’animale raggiunto dall’acqua scompare gradualmente.');
assert.equal(trapped.draw(8.15, 0.815).objects.length, 0, 'L’animale sommerso non viene ridisegnato.');
for (let frame = 245; frame <= 516; frame++) trapped.draw(frame / 30, frame < 300 ? frame / 300 : -1);
const newCrab = trapped.draw(17.25).objects[0];
assert(newCrab && plateau(newCrab.x, newCrab.y) >= 7, 'Dopo la ritirata la spiaggia si ripopola.');
assert(Math.hypot(newCrab.x - originalCrab.x, newCrab.y - originalCrab.y) >= 50, 'Il ricambio arriva su un tratto differente della costa.');

const pond = (_x, y) => Math.max(-35, Math.min(y - 180, 264 - y));
assert.equal(BeachSurge.coastExposed(pond, 250, 208), false);
const protectedCrab = fixture({ crabs: 1 }, pond);
for (let frame = 0; frame <= 260; frame++) {
  assert.equal(protectedCrab.draw(frame / 30, frame / 300).objects.length, 1, 'Lo tsunami non raggiunge l’acqua chiusa.');
}

const crest = BeachSurge.at(0.31, 85, 100, width, height);
assert(crest.warning && !crest.rinse);
assert(BeachSurge.undertow(crest, crest.crest) > 0.7);
assert.equal(BeachSurge.undertow(crest, crest.crest + 2 * crest.body), 0);
assert.equal(BeachSurge.at(0.2, 85, 0, width, height), null);
const paddle = vm.runInContext(`
  const W = 1000, H = 800, P = { kayaks: 1 };
  const BeachSurge = window.BeachSurge;
  const vnoise = () => 0.5;
  const worldClear = () => true;
  let currentDepth = 150;
  const curS = (_x, y) => currentDepth + 400 - y;
  const makeKayak = () => ({ x: 400, y: 400, h: 0, ph: 0, wander: 0, v: 10 });
  kayaks.push(makeKayak());
  stepKayaks(0.08);
  const plain = { ...kayaks[0] };
  kayaks[0] = makeKayak();
  const clicked = clickKayak(405, 401);
  const missed = clickKayak(496, 492);
  stepKayaks(0.08);
  const quicker = { ...kayaks[0] };
  const surge = BeachSurge.at(0.22, 85, 100, W, H);
  currentDepth = surge.crest;
  kayaks[0] = makeKayak();
  for (let frame = 0; frame < 12; frame++) stepKayaks(1 / 30, surge);
  ({ plain, quicker, displaced: kayaks[0], clicked, missed });
`, sandbox);
assert(paddle.clicked && !paddle.missed);
assert(paddle.quicker.x > paddle.plain.x && paddle.quicker.ph > paddle.plain.ph, 'Il kayak accelera la pagaiata.');
assert(paddle.displaced.y > 400.5, 'Il kayak viene spostato dal fronte dell’onda.');

console.log('Passeggiatori, granchi, faro, velieri, kayak, fuga, dissolvenza, ripopolamento e acque chiuse verificati.');
