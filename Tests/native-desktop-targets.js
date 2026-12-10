const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const sleep = wait => new Promise(resolve => setTimeout(resolve, wait));

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}

emit('deskland:settings', { adaptive: 1, daylightMode: 2, alligators: 0 });
const calendar = { x: 8, y: 41, w: 180, h: 180 };
const weather = { x: 188, y: 41, w: 180, h: 180 };
const file = { x: 670, y: 315, w: 62, h: 70 };
emit('deskland:icons', [file]);
emit('alexemme:widgets', [calendar, weather]);
await sleep(260);
for (let retry = 0; retry < 12 && curMix < 0.9999; retry++) await sleep(200);
check(canRender && systemWidgets.length === 2, 'I due widget del sistema non risultano nel renderer.');
for (const rect of [calendar, weather, file]) {
  const x = rect.x + rect.w / 2, y = rect.y + rect.h / 2;
  check(curS(x, y) < -10, 'Manca terreno sotto il widget o l’icona.');
  check(!worldClear(x, y, 0), 'Gli oggetti collocati sulla Scrivania possono ricevere clic dello sfondo.');
}
check(widgetRects.every(widget => [calendar, weather].every(system =>
  widget.x + widget.width <= system.x + 0.5 || widget.x >= system.x + system.w - 0.5 ||
  widget.y + widget.height <= system.y + 0.5 || widget.y >= system.y + system.h - 0.5)),
  'Orologio o timer coprono il calendario o il meteo.');

const point = { x: 445, y: 270 };
check(worldClear(point.x, point.y, 0), 'Il punto della prova incontra un widget.');
const detectors = { gull: gullActionAt, scene: scenery.objectActionAt, kayak: kayakActionAt };
let movingFamily = '';
let probes = 0;
const hits = [];
function target(family, x, y, shadow) {
  probes++;
  if (shadow || family !== movingFamily || Math.abs(x - point.x) > 1 || Math.abs(y - point.y) > 1) return null;
  return () => { hits.push(family); return true; };
}
gullActionAt = (x, y, shadow) => target('gabbiano', x, y, shadow);
scenery.objectActionAt = (x, y) => target(movingFamily === 'veliero' ? 'veliero' : 'passeggiatore', x, y, false);
kayakActionAt = (x, y, shadow) => target('canoa', x, y, shadow);

try {
  const families = ['veliero', 'gabbiano', 'canoa', 'passeggiatore'];
  for (const [index, family] of families.entries()) {
    movingFamily = family;
    const sequence = index + 10;
    emit('alexemme:press', { ...point, sequence });
    movingFamily = '';
    emit('deskland:click', { x: point.x + 3, y: point.y, sequence, button: 0 });
    check(hits.at(-1) === family, `Il clic si perde se si sposta: ${family}.`);
  }
  check(hits.length === 4, 'Ogni clic deve attivare un solo bersaglio.');
  movingFamily = 'gabbiano';
  emit('alexemme:press', { ...point, sequence: 91 });
  movingFamily = '';
  emit('deskland:click', { x: point.x + 3, y: point.y, sequence: 92, button: 0 });
  check(hits.length === 4, 'È stato riutilizzato un clic abbandonato.');

  movingFamily = 'gabbiano';
  const probesBeforeWidget = probes;
  emit('alexemme:press', { x: 80, y: 80, sequence: 100 });
  emit('deskland:click', { x: 80, y: 80, sequence: 100, button: 0 });
  check(hits.length === 4 && probes === probesBeforeWidget, 'Il widget ha perso la priorità.');
} finally {
  gullActionAt = detectors.gull;
  scenery.objectActionAt = detectors.scene;
  kayakActionAt = detectors.kayak;
}

emit('alexemme:widgets', []);
check(systemWidgets.length === 0, 'Un widget rimosso è rimasto nella scena.');
emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await sleep(60);
return { isoleSottoIWidget: 2, bersagliDuranteIlMovimento: hits };
