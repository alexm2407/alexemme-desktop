const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}

const difference = (first, second) => Math.abs(Math.atan2(Math.sin(second - first), Math.cos(second - first)));
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);
const bearing = (first, second) => Math.atan2(second.y - first.y, second.x - first.x);
const pointAlong = (actor, offset) => ({
  x: actor.x + Math.cos(actor.heading) * offset,
  y: actor.y + Math.sin(actor.heading) * offset,
});
const quiet = { lighthouse: 0, sailboats: 0, pelicans: 0, walkers: 0, crabs: 0, alligators: 0, leccamuffo: 0,
  kayaks: 1, palms: 1, birds: 1, tsunami: 0, interactiveEffects: 1, birdInteractions: 1 };

emit('deskland:settings', { ...quiet, seed: 872, daylightMode: 2, workMinutes: 1 });
emit('alexemme:layout', { top: 0, right: 0, bottom: 0, left: 0 });
const timestamp = performance.now() + 120;
drawFrame(timestamp, false);
check(canRender && W > 600 && H > 350, 'Il renderer nativo non è disponibile.');
const daylight = BeachDaylight.sample(P, new Date());
const sea = { width: W, height: H, dpr: 1, terrain: () => -150, exclusions: excluded };
const pen = overlay.getContext('2d');
const originalRotate = pen.rotate;
const originalScale = pen.scale;
let measure = '', pelicanBody = false, drawing;

pen.scale = function (x, y) {
  if (measure === 'pellicano' && x === 0.53 && y === 0.53) pelicanBody = true;
  return originalScale.call(this, x, y);
};
pen.rotate = function (angle) {
  originalRotate.call(this, angle);
  if (!drawing && (measure === 'veliero' || pelicanBody)) {
    const { a, b, e, f } = this.getTransform();
    drawing = { x: e, y: f, heading: Math.atan2(b, a) };
    pelicanBody = false;
  }
};

function sceneFixture(kind) {
  const vessel = kind === 'veliero';
  const settings = { ...P, ...quiet, sailboats: Number(vessel), sailboatCount: 1, sailboatSpeed: 38,
    pelicans: Number(!vessel), pelicanCount: 1, pelicanSpeed: 58 };
  scenery.layout(sea, { ...settings, seed: 871 });
  scenery.layout(sea, { ...settings, seed: 872 });
  emit('deskland:settings', { sailboats: Number(vessel), pelicans: Number(!vessel), kayaks: 1 });
  measure = kind;
  return frame => {
    drawing = null;
    scenery.draw(frame / 30, settings, daylight);
    check(drawing, `Sagoma ${kind} assente dal Canvas.`);
    return drawing;
  };
}

function kayakFixture() {
  emit('deskland:settings', { sailboats: 0, pelicans: 0, kayaks: 2 });
  scenery.layout(sea, { ...P, ...quiet, seed: 870 });
  scenery.draw(0, { ...P, ...quiet }, daylight);
  const spokes = Array.from({ length: 8 }, (_, index) => index * Math.PI / 4);
  let launch;
  for (let y = 110; y < H - 110 && !launch; y += 38) {
    for (let x = 110; x < W - 110 && !launch; x += 38) {
      if (curS(x, y) > 125 && spokes.every(direction => {
        const px = x + Math.cos(direction) * 102, py = y + Math.sin(direction) * 102;
        return curS(px, py) > 78 && worldClear(px, py, 30);
      })) launch = { x, y };
    }
  }
  check(launch, 'Non è stata trovata acqua aperta per la prova della canoa.');
  const canoe = { ...launch, h: 0.30, v: 16, ph: 1.0, wander: 13, opacity: 1 };
  kayaks.splice(0, kayaks.length, canoe);
  return frame => {
    if (frame) stepKayaks(P.originalMotion / 30, null, 1 / 30);
    check(kayaks[0] === canoe, 'La canoa della prova è uscita dalla sua rotta navigabile.');
    return { x: canoe.x, y: canoe.y, heading: canoe.h };
  };
}

function compare(kind, fixture, rear) {
  const travel = (clicked, sequence) => {
    const step = fixture(kind);
    const start = step(0);
    const aim = pointAlong(start, rear);
    check(worldClear(aim.x, aim.y, 0) && objectActionAt(aim.x, aim.y), `Il clic non intercetta ${kind} all’inizio.`);
    if (clicked) emit('alexemme:press', { ...aim, sequence });
    let moving;
    for (let index = 1; index <= 21; index++) moving = step(index);
    check(distance(start, moving) > 6, `Il bersaglio ${kind} non si è mosso fra pressione e rilascio.`);
    check(!objectActionAt(aim.x, aim.y), `Il punto della pressione raggiunge ancora ${kind} al rilascio.`);
    if (clicked) emit('deskland:click', { ...aim, button: 0, sequence });
    let earlier, end = moving, maxStep = 0;
    for (let index = 22; index <= 94; index++) {
      const current = step(index);
      maxStep = Math.max(maxStep, distance(end, current));
      if (index === 87) earlier = current;
      end = current;
    }
    check(maxStep < 4.5, `La reazione sposta ${kind} con un salto.`);
    return { ...end, direction: bearing(earlier, end) };
  };

  const plain = travel(false, 0);
  const clicked = travel(true, 550 + (kind === 'veliero' ? 1 : kind === 'canoa' ? 2 : 3));
  const turn = difference(plain.heading, clicked.heading);
  const route = difference(plain.direction, clicked.direction);
  const offset = distance(plain, clicked);
  check(turn > 0.48 && route > 0.35 && offset > 12,
    `Cambio di rotta insufficiente per ${kind} (orientamento ${turn.toFixed(2)}, rotta ${route.toFixed(2)}, distanza ${offset.toFixed(1)}).`);
  if (kind !== 'pellicano') check(difference(clicked.heading, clicked.direction) < 0.2,
    `La prua di ${kind} non segue la direzione di navigazione.`);
  return { gradi: Math.round(route * 180 / Math.PI), distanza: Math.round(offset) };
}

let routes;
try {
  routes = {
    veliero: compare('veliero', sceneFixture, -14),
    pellicano: compare('pellicano', sceneFixture, -7),
    canoa: compare('canoa', kayakFixture, -19),
  };
  render(null);
  const renderedKayak = gl.getUniform(basePass.p, gl.getUniformLocation(basePass.p, 'uKay[0]'));
  check(difference(renderedKayak[2], kayaks[0].h) < 0.001
      && distance({ x: renderedKayak[0], y: renderedKayak[1] }, kayaks[0]) < 0.001,
    'La posizione o la prua della canoa non raggiunge il renderer WebGL.');
} finally {
  pen.rotate = originalRotate;
  pen.scale = originalScale;
}

emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await new Promise(resolve => setTimeout(resolve, 55));
return { rotteAlClic: routes };
