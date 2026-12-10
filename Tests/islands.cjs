const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../theme/terrain.js'), 'utf8');
const sandbox = vm.createContext({innerWidth: 1500, innerHeight: 950});
vm.runInContext(source + `
  const P = {sigma: 85, warp: 34};
  seed = 2675;
  Gw = Math.ceil(W / STEP) + 2;
  Gh = Math.ceil(H / STEP) + 2;
  buildNoise();
`, sandbox);

function coastAt(rectangles, adaptive, points) {
  return vm.runInContext(`
    (() => {
      const centres = islandSources(W, H, ${JSON.stringify(rectangles)}, ${Boolean(adaptive)});
      const field = computeField(centres);
      return ${JSON.stringify(points)}.map(([x, y]) => sampleArr(field.s, x, y));
    })()
  `, sandbox);
}

const remote = [{x: 1030, y: 120, width: 68, height: 85}, {x: 460, y: 390, width: 68, height: 85}];
const focus = [[1064, 162], [494, 432], [780, 295], [360, 675]];
const island = coastAt(remote, true, focus);
assert(island[0] < -45 && island[1] < -45, 'Ogni icona distaccata è su terra');
assert(island[2] > 45 && island[3] > 45, 'Al centro rimane il canale; nessuna isola dimostrativa');

const near = [{x: 1030, y: 120, width: 68, height: 85}, {x: 1160, y: 131, width: 68, height: 85}];
assert(coastAt(near, true, [[1129, 167]])[0] < 0, 'Le icone vicine condividono la stessa isola');
const moved = [{...remote[0], x: 810}, remote[1]];
const moveSample = coastAt(moved, true, [[1064, 162], [844, 162]]);
assert(moveSample[0] > 45 && moveSample[1] < -45, 'L’isola segue la posizione aggiornata');

for (const rects of [[], remote]) {
  const demonstration = coastAt(rects, false, [[1180, 300], [365, 680], [735, 500]]);
  assert(demonstration[0] < -45 && demonstration[1] < -45, 'Due isole demo distinte');
  assert(demonstration[2] > 45, 'L’arcipelago demo mantiene il mare aperto');
}

console.log('Isole: icone distanti e vicine, canale, spostamento e arcipelago dimostrativo verificati.');
