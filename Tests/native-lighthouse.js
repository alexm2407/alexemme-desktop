const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}

const sampleCanvas = document.createElement('canvas');
const pen = sampleCanvas.getContext('2d', { willReadFrequently: true });
const realGradient = pen.createLinearGradient.bind(pen);
let beam;
pen.createLinearGradient = (x, y, endX, endY) => {
  beam = { x, y, endX, endY, angle: Math.atan2((endY - y) / 0.52, endX - x) };
  return realGradient(x, y, endX, endY);
};

const scene = BeachScenery.create(sampleCanvas);
const terrain = (x, _y) => x - 722;
const exclusions = [
  { x: 0, y: 0, width: 940, height: 24 },
  { x: 0, y: 600, width: 940, height: 40 },
  { x: 832, y: 178, width: 108, height: 220 },
];
const settings = { ...resolveValues(defaultSettings), sailboats: 0, walkers: 0, crabs: 0,
  pelicans: 0, leccamuffo: 0, alligators: 0 };
scene.layout({ width: 940, height: 640, terrain, exclusions }, settings);
const day = BeachDaylight.sample({ daylightMode: 2 });
const night = BeachDaylight.sample({ daylightMode: 4 });

function draw(time, light, overrides = {}) {
  beam = null;
  scene.draw(time, { ...settings, ...overrides }, light);
  return beam;
}

function sampledAlpha(vector) {
  const x = Math.round(vector.x + (vector.endX - vector.x) * 0.31);
  const y = Math.round(vector.y + (vector.endY - vector.y) * 0.31);
  return pen.getImageData(x, y, 1, 1).data[3];
}

const daytime = draw(0, day);
check(daytime, 'Il fascio del faro deve funzionare di giorno nel preset predefinito.');
const dayAlpha = sampledAlpha(daytime);
const nightAlpha = sampledAlpha(draw(0, night));
check(dayAlpha >= 12 && nightAlpha > dayAlpha * 1.6, 'Il fascio deve essere visibile di giorno e più luminoso di notte.');

const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const beforeClick = draw(1 / 30, day);
check(turn(daytime.angle, beforeClick.angle) > 0, 'Il fascio deve ruotare di giorno.');
check(scene.click(beforeClick.x, beforeClick.y, settings), 'Un clic sulla lanterna deve raggiungere il faro.');
let last = beforeClick;
for (let frame = 2; frame <= 67; frame++) last = draw(frame / 30, day);
check(turn(last.angle, draw(68 / 30, day).angle) < 0, 'Il fascio deve ruotare in senso inverso dopo il clic.');
check(draw(69 / 30, day, { lighthouseIntensity: 0 }) === null, 'L’intensità zero spegne il fascio.');
check(draw(70 / 30, day, { lighthouse: 0 }) === null, 'Il controllo Mostra il faro lo disattiva.');

emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await new Promise(resolve => setTimeout(resolve, 50));
return { intensitaDiurna: dayAlpha, intensitaNotturna: nightAlpha, inversioneAlClic: true };
