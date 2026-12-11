const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}

const width = 1050, height = 720;
const shoreline = (_x, y) => y - 180;
const defaults = {
  seed: 872, leccamuffo: 0, pelicans: 0, sailboats: 0, sailboatCount: 1, sailboatSpeed: 0,
  walkers: 0, crabs: 0, lighthouse: 0, alligators: 0,
};
const day = { decor: [1, 1, 1], night: 0, sunset: 0, dawn: 0 };

function fixture(changes) {
  const surface = document.createElement('canvas');
  const scene = BeachScenery.create(surface);
  const settings = { ...defaults, ...changes };
  scene.layout({ width, height, dpr: 1, terrain: shoreline, exclusions: [] }, settings);
  const pen = surface.getContext('2d');
  return {
    draw(time, light = day) { scene.draw(time, settings, light); },
    pixels() { return pen.getImageData(0, 0, width, height).data; },
  };
}

function shadow(pixels) {
  let area = 0, totalAlpha = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index], green = pixels[index + 1], blue = pixels[index + 2], alpha = pixels[index + 3];
    if (red <= 14 && green >= 15 && green <= 37 && blue >= 27 && blue <= 52 && alpha >= 16 && alpha <= 155) {
      area++;
      totalAlpha += alpha;
    }
  }
  return { area, totalAlpha };
}

const sailboat = fixture({ sailboats: 1 });
sailboat.draw(0);
const sunShadow = shadow(sailboat.pixels());
sailboat.draw(0, { ...day, night: 1 });
const moonShadow = shadow(sailboat.pixels());
check(sunShadow.area > 170, 'L’ombra del veliero non si distingue nel Canvas diurno.');
check(moonShadow.totalAlpha > 0 && moonShadow.totalAlpha < sunShadow.totalAlpha * 0.58,
  'Il contrasto dell’ombra del veliero non diminuisce con la luce notturna.');

emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await new Promise(resolve => setTimeout(resolve, 50));
return { pixelOmbraDiurna: sunShadow.area, pixelOmbraNotturna: moonShadow.area };
