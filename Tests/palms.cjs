'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const uniformValues = [];
const drawCalls = [];
const context = vm.createContext({
  window: {}, Image: class { complete = true; naturalWidth = 224; },
  P: { palms: 2, decorationDensity: 50 }, W: 900, H: 600, seed: 246, layoutRevision: 0,
  FB: { s: [] }, worldClear: () => true, curS: () => -30,
  gl: {
    activeTexture() {}, bindTexture() {}, uniform1i() {}, uniform1f() {}, enable() {},
    TRIANGLES: 'mesh', TRIANGLE_STRIP: 'quad',
    blendFunc() {}, drawArrays(...values) { drawCalls.push(values); }, disable() {},
    uniform4f(...values) { uniformValues.push(values); },
  },
});
const filename = path.join(__dirname, '../theme/beach-palms.js');
vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });

const {
  clickPalm, drawMaldivesPalms, findPalmAt, palmBend, unbendPalm,
  chooseMaldivesPalms, drawPalmCoconuts, hasPalmCoconuts,
  palmTileWidth, palmTileHeight, palmAnchorX, palmAnchorY,
} = vm.runInContext(`({
  clickPalm, drawMaldivesPalms, findPalmAt, palmBend, unbendPalm,
  chooseMaldivesPalms, drawPalmCoconuts, hasPalmCoconuts,
  palmTileWidth, palmTileHeight, palmAnchorX, palmAnchorY,
})`, context);
const hitMask = new Uint8Array(palmTileWidth * palmTileHeight);
for (let row = palmAnchorY - 38; row <= palmAnchorY; row++) {
  for (let column = palmAnchorX - 1; column <= palmAnchorX + 1; column++) {
    hitMask[row * palmTileWidth + column] = 255;
  }
}
for (let row = 75; row <= 97; row++) {
  for (let column = 111; column <= 160; column++) hitMask[row * palmTileWidth + column] = 255;
}

const palm = {x: 400, y: 430, scale: .5, variant: 0, mirror: 1, opacity: .8, retiring: false};
const other = {x: 640, y: 430, scale: .5, variant: 0, mirror: -1, opacity: .8, retiring: false};
context.fixture = {
  texture: {}, hitMasks: [hitMask], palms: [palm, other], previous: 0, count: 2,
  field: context.FB, seed: 246, width: 900, height: 600, density: 50, layout: 0,
};
const pass = { U: { uPalm: 'root', uPalmRustle: 'crown' } };
const frame = now => {
  uniformValues.length = 0;
  drawCalls.length = 0;
  drawMaldivesPalms(now, pass, () => {});
  return uniformValues.slice();
};

assert(!clickPalm(400, 423), 'Prima del disegno le palme non intercettano clic');
vm.runInContext('beachPalmsScene = fixture', context);
assert(!clickPalm(435, 435), 'La sabbia vicina resta esclusa');
assert(findPalmAt(400, 423)?.palm === palm && !palm.rustle, 'Il test della sagoma non avvia la reazione');
assert(!findPalmAt(409, 451) && findPalmAt(409, 451, true)?.palm === palm, 'La chioma proiettata è cliccabile');
assert(clickPalm(409, 451), 'Il clic sull’ombra raggiunge le fronde');

const reaction = palm.rustle;
const moved = frame(100);
assert.deepEqual(moved[0], ['root', 400, 430, .5, 0], 'La radice non cambia posizione');
assert(Math.abs(moved[1][1]) > 5, 'La fronda riceve una raffica visibile');
assert.deepEqual(moved[3].slice(0, 3), ['crown', 0, 0], 'Le altre palme non si muovono');
assert(drawCalls[0][0] === 'mesh' && drawCalls[0][2] > 4, 'La palma in movimento usa la superficie deformabile');
assert.deepEqual(drawCalls[1], ['quad', 0, 4], 'La palma ferma usa un solo quadrilatero per passata');
assert.deepEqual(drawCalls.slice(0, 2), drawCalls.slice(2), 'Le ombre usano gli stessi vertici delle chiome');
assert(clickPalm(400, 423));
assert.equal(palm.rustle, reaction, 'Un secondo clic non riavvia la raffica');

assert(clickPalm(627, 389), 'La zona delle fronde segue la palma specchiata');
assert(other.rustle);
assert(findPalmAt(628, 449, true)?.palm === other, 'Anche l’ombra segue la palma specchiata');

const still = frame(1251);
assert.deepEqual(still[1].slice(0, 3), ['crown', 0, 0], 'Le fronde tornano ferme');
assert.equal(palm.rustle, null);
assert.equal(other.rustle, null);

const crown = [9, -84];
const gust = [13, -2];
assert.deepEqual(Array.from(palmBend(0, 0, gust, crown)), [0, -0], 'Radice ancorata');
assert.equal(Math.hypot(...palmBend(17, 25, gust, crown)), 0, 'I punti sotto la radice non piegano il tronco');
for (const [x, y] of [[3, -102], [1, -56], [51, -22], [-37, -30]]) {
  const displacement = palmBend(x, y, gust, crown);
  assert(displacement[0] > 8, 'Anche il centro e le fronde più basse assecondano la raffica');
  const source = unbendPalm(x + displacement[0], y + displacement[1], gust, crown);
  assert(Math.hypot(source[0] - x, source[1] - y) < 0.1, 'Il clic segue la sagoma in movimento');
}
assert(Math.abs(palmBend(1, -12, gust, crown)[0]) < 3, 'Il tronco si piega in modo progressivo vicino alla radice');

context.curS = x => x - 414;
assert(clickPalm(400, 423, 2000));
assert(clickPalm(400, 423, 2230));
assert(!hasPalmCoconuts(), 'Due clic fanno muovere le fronde senza far cadere noci');
assert(clickPalm(640, 423, 2420));
assert(clickPalm(400, 423, 2570));
assert(clickPalm(400, 423, 2700));
assert(!hasPalmCoconuts(), 'Il clic su un’altra palma interrompe la sequenza');
assert(!clickPalm(530, 520, 2780));
assert(clickPalm(400, 423, 2810));
assert(clickPalm(400, 423, 3010));
assert(!hasPalmCoconuts(), 'Il clic sulla sabbia interrompe la sequenza');
assert(clickPalm(400, 423, 3700));
assert(clickPalm(400, 423, 3910));
assert(!hasPalmCoconuts(), 'Una pausa lunga avvia una nuova sequenza');
assert(clickPalm(409, 451, 4090), 'L’ombra conta come clic sulla stessa palma');
assert(hasPalmCoconuts(), 'Il terzo clic consecutivo fa cadere le noci');

const painted = [];
const brush = {
  save() {}, restore() {}, rotate() {}, fill() {}, stroke() {}, ellipse() {}, beginPath() {}, moveTo() {},
  arc(x, y) { painted.push(['goccia', x, y]); },
  translate(x, y) { painted.push(['cocco', x, y]); },
  lineTo(x, y) { painted.push(['onda', x, y]); },
};
const effects = {palms: 2, interactiveEffects: 1, brightness: 100};
const drawCoconuts = elapsed => drawPalmCoconuts(brush, 1.251 + elapsed, effects, {});
assert(drawCoconuts(.03));
const initialY = painted.find(entry => entry[0] === 'cocco')[2];
painted.length = 0;
assert(drawCoconuts(.25));
assert(painted.some(([kind, , y]) => kind === 'cocco' && y > initialY + 9), 'La caduta avanza per gravità');
painted.length = 0;
assert(drawCoconuts(.63));
assert(painted.some(([kind]) => kind === 'goccia'), 'L’impatto in acqua produce gocce');
assert(painted.some(([kind]) => kind === 'onda'), 'L’impatto in acqua produce un’onda');
assert(painted.filter(([kind]) => kind === 'onda').every(([, x]) => x > 414), 'Le onde della caduta si fermano sulla riva');
assert(painted.some(([kind, x]) => kind === 'cocco' && x < 414), 'Una noce si posa sulla sabbia');
assert(!drawCoconuts(2) && !hasPalmCoconuts(), 'Gestione e disegno terminano con la dissolvenza');

context.mulberry32 = seed => () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
context.sampleArr = (_, x) => x - 640;
context.worldClear = (x, y, radius) => y + radius <= 280 || y - radius >= 340;
const planned = chooseMaldivesPalms();
assert(planned.length >= 2 && planned[0].x > 616, 'La prima palma può stare vicino all’acqua');
assert(planned.some(palm => palm.x <= 616), 'Altre palme decorano la spiaggia interna');

console.log('Palme: chioma intera, radice ferma, ombre, tre clic consecutivi, caduta, schizzi e posizione sulla costa verificati.');
