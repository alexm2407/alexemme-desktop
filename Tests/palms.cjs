'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const uniformValues = [];
const context = vm.createContext({
  window: {}, Image: class { complete = true; naturalWidth = 224; },
  P: { palms: 2, decorationDensity: 50 }, W: 900, H: 600, seed: 246, layoutRevision: 0,
  FB: { s: [] }, worldClear: () => true, curS: () => -30,
  gl: {
    activeTexture() {}, bindTexture() {}, uniform1i() {}, uniform1f() {}, enable() {},
    blendFunc() {}, drawArrays() {}, disable() {},
    uniform4f(...values) { uniformValues.push(values); },
  },
});
const filename = path.join(__dirname, '../theme/beach-palms.js');
vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });

const { clickPalm, drawMaldivesPalms, palmTileWidth, palmTileHeight, palmAnchorX, palmAnchorY } = vm.runInContext(
  '({ clickPalm, drawMaldivesPalms, palmTileWidth, palmTileHeight, palmAnchorX, palmAnchorY })', context,
);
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
  drawMaldivesPalms(now, pass, () => {});
  return uniformValues.slice();
};

assert(!clickPalm(400, 423), 'Prima del disegno le palme non intercettano clic');
vm.runInContext('beachPalmsScene = fixture', context);
assert(!clickPalm(430, 437), 'L’ombra e la sabbia vicina restano escluse');
assert(clickPalm(400, 423), 'Il clic sul tronco raggiunge le fronde');

const reaction = palm.rustle;
const moved = frame(100);
assert.deepEqual(moved[0], ['root', 400, 430, .5, 0], 'La radice non cambia posizione');
assert(Math.abs(moved[1][1]) > 5, 'La fronda riceve una raffica visibile');
assert.deepEqual(moved[3].slice(0, 3), ['crown', 0, 0], 'Le altre palme non si muovono');
assert(clickPalm(400, 423));
assert.equal(palm.rustle, reaction, 'Un secondo clic non riavvia la raffica');

assert(clickPalm(627, 389), 'La zona delle fronde segue la palma specchiata');
assert(other.rustle);
assert(!clickPalm(652, 462), 'L’ombra della palma specchiata non risponde al clic');

const still = frame(1251);
assert.deepEqual(still[1].slice(0, 3), ['crown', 0, 0], 'Le fronde tornano ferme');
assert.equal(palm.rustle, null);
assert.equal(other.rustle, null);

console.log('Palme: clic su fronde e tronco, raffica, radice fissa, ombre escluse e riposo verificati.');
