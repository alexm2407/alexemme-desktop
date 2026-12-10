const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}

const sea = (_x, y) => y - 475;
const environment = { width: 800, height: 540, dpr: 1, terrain: sea, exclusions: [] };
const point = { x: 140, y: 120 };
const gull = { ...point, h: 0.1, ph: 0 };
const defaults = { seed: 1, alligators: 0, leccamuffo: 0, lighthouse: 0, crabs: 0, walkers: 0,
  sailboats: 1, sailboatCount: 1, sailboatSpeed: 0, pelicans: 1, pelicanCount: 1, pelicanSpeed: 0 };
const light = { decor: [1, 1, 1], night: 0 };

const surface = document.createElement('canvas');
const pen = surface.getContext('2d', { willReadFrequently: true });
const operations = {
  save: pen.save.bind(pen), restore: pen.restore.bind(pen),
  translate: pen.translate.bind(pen), scale: pen.scale.bind(pen)
};
let depth, figures, align;
pen.save = function () {
  if (++depth === 1) figures.push({ type: 'gull' });
  operations.save();
};
pen.restore = function () {
  depth--;
  operations.restore();
};
pen.translate = function (x, y) {
  if (depth !== 1 || figures.at(-1).x != null) return operations.translate(x, y);
  // Preserve the real geometry for ordering. For raster comparison make the same
  // silhouettes cross at exactly the same screen point in all three compositions.
  const figure = figures.at(-1);
  Object.assign(figure, { x, y });
  const shadow = x === gull.x + 34 && y === gull.y + 55;
  operations.translate(align && !shadow ? point.x : x, align && !shadow ? point.y : y);
};
pen.scale = function (x, y) {
  if (depth === 1) {
    if (x === 0.53 && y === 0.53) figures.at(-1).type = 'pelican';
    else if (x > 0.55 && x < 0.58 && y < 0.4) figures.at(-1).type = 'pelicanShadow';
    else figures.at(-1).type = 'boat';
  }
  operations.scale(x, y);
};

function resolve(flags, birds = [], overlap = false) {
  depth = 0;
  figures = [];
  align = overlap;
  pen.clearRect(0, 0, surface.width, surface.height);
  const scene = BeachScenery.create(surface);
  const settings = { ...defaults, ...flags };
  scene.layout(environment, settings);
  scene.draw(0, settings, light, -1, null, birds);
  return { figures, pixels: overlap ? pen.getImageData(point.x - 18, point.y - 18, 36, 36).data : null };
}

let seed;
for (let candidate = 1; candidate <= 30; candidate++) {
  const { figures } = resolve({ seed: candidate });
  const boat = figures.find(figure => figure.type === 'boat');
  const pelican = figures.find(figure => figure.type === 'pelican');
  if (boat && pelican && boat.y > pelican.y + 10) {
    check(figures.indexOf(boat) < figures.indexOf(pelican), 'La barca ha precedenza sul pellicano.');
    seed = candidate;
    break;
  }
}
check(seed, 'Manca uno scenario con la barca più in basso del pellicano.');

function verifyOverlap(back, front, combined) {
  let conflicts = 0;
  for (let pixel = 0; pixel < back.length; pixel += 4) {
    if (back[pixel + 3] < 254 || front[pixel + 3] < 254) continue;
    const differences = [0, 1, 2].filter(channel => Math.abs(back[pixel + channel] - front[pixel + channel]) >= 8);
    if (!differences.length) continue;
    conflicts++;
    check(differences.every(channel => Math.abs(combined[pixel + channel] - front[pixel + channel]) <= 2),
      'Un elemento in secondo piano copre il colore dell’uccello nella zona d’incrocio.');
  }
  check(conflicts > 12, 'Le sagome non si sovrappongono a sufficienza per verificare l’occlusione.');
  return conflicts;
}

const boat = resolve({ seed, pelicans: 0 }, [], true).pixels;
const pelican = resolve({ seed, sailboats: 0 }, [], true).pixels;
const boatAndPelican = resolve({ seed }, [], true).pixels;
const gullAlone = resolve({ seed, sailboats: 0, pelicans: 0 }, [gull], true).pixels;
const all = resolve({ seed }, [gull], true).pixels;
const overlapPelican = verifyOverlap(boat, pelican, boatAndPelican);
const overlapGull = verifyOverlap(boatAndPelican, gullAlone, all);
check(document.getElementById('art').compareDocumentPosition(document.getElementById('scenery')) &
  Node.DOCUMENT_POSITION_FOLLOWING, 'Il livello aereo deve essere sopra al mare, ai kayak e alle palme.');

emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await new Promise(resolve => setTimeout(resolve, 50));
return { pixelPellicanoSopraVeliero: overlapPelican, pixelGabbianoSopraScena: overlapGull };
