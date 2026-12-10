const width = 480;
const height = 320;
const step = 5;
const gridWidth = Math.ceil(width / step) + 2;
const gridHeight = Math.ceil(height / step) + 2;
const canvas = document.createElement('canvas');
canvas.width = width;
canvas.height = height;
const gl = canvas.getContext('webgl2', { alpha: false });
if (!gl) throw new Error('WebGL 2 non disponibile.');

function signedDistance(x, y) {
  const west = Math.hypot((x - 126) * 1.12, y - 137) - 89;
  const east = Math.hypot(x - 321, (y - 213) * 1.28) - 48;
  return Math.min(west, east);
}

function bindTexture(slot, format, width, height, inputType, pixels, wrap) {
  gl.activeTexture(slot);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  const channels = format === gl.R16F ? gl.RED : gl.RGBA;
  gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, channels, inputType, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
}

const terrain = new Float32Array(gridWidth * gridHeight);
for (let index = 0; index < terrain.length; index++) {
  const x = index % gridWidth;
  const y = Math.floor(index / gridWidth);
  terrain[index] = signedDistance(x * step, y * step);
}
bindTexture(gl.TEXTURE1, gl.R16F, gridWidth, gridHeight, gl.FLOAT, terrain, gl.CLAMP_TO_EDGE);

const noiseSize = 64;
const noise = new Uint8Array(noiseSize ** 2 * 4);
let seed = 844110;
for (let index = 0; index < noise.length; index++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  noise[index] = seed >>> 24;
}
bindTexture(gl.TEXTURE0, gl.RGBA, noiseSize, noiseSize, gl.UNSIGNED_BYTE, noise, gl.REPEAT);
gl.viewport(0, 0, width, height);

function program({ VS, FS }) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(result, shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result));
  return result;
}

const time = 5.25;
const waveSpeed = 22;
const floats = {
  uScale: 1, uSeed: 14.56, uStep: step, uMix: 1, uTime: time, uSpeed: waveSpeed,
  uWaveTravel: time * waveSpeed, uRunup: 120, uShallow: 260, uShoal: 110,
  uGrain: 1, uDebug: 0, uWave: 1.6, uSigma: 85, uSpacing: 70, uWaves: 1,
  uShoalAlpha: 1, uFoamAmount: 1, uReflections: 1, uSparkLayers: 2,
  uTsunamiIntensity: 0.75, uBrightness: 1, uKayN: 0, uBirdN: 0,
};

function render(shader, light, { tsunami = 0, water = [0, 0, 0], sand = [0, 0, 0] } = {}) {
  gl.useProgram(shader);
  const position = name => gl.getUniformLocation(shader, name);
  for (const [name, value] of Object.entries({ uNoise: 0, uFA: 1, uFB: 1 })) {
    gl.uniform1i(position(name), value);
  }
  for (const [name, value] of Object.entries({ ...floats, uTsunamiProgress: tsunami })) {
    gl.uniform1f(position(name), value);
  }
  gl.uniform2f(position('uRes'), width, height);
  gl.uniform2f(position('uGrid'), gridWidth, gridHeight);
  const colors = {
    uWaterLight: light.water, uShallowsLight: light.shallows, uSandLight: light.sand,
    uFoamLight: light.foam, uDecorLight: light.decor, uWaterShift: water, uSandShift: sand,
  };
  for (const [name, value] of Object.entries(colors)) gl.uniform3fv(position(name), value);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  if (gl.getError() !== gl.NO_ERROR) throw new Error('Lettura del framebuffer non riuscita.');
  return pixels;
}

function stats(original, revised, region = () => true) {
  let total = 0;
  let maximum = 0;
  let count = 0;
  const originalColors = [0, 0, 0];
  const revisedColors = [0, 0, 0];
  for (let pixel = 0; pixel < width * height; pixel++) {
    const x = pixel % width;
    const y = height - 1 - Math.floor(pixel / width);
    if (!region(signedDistance(x + 0.5, y + 0.5))) continue;
    for (let channel = 0; channel < 3; channel++) {
      const component = pixel * 4 + channel;
      const diff = Math.abs(original[component] - revised[component]);
      total += diff;
      maximum = Math.max(maximum, diff);
      originalColors[channel] += original[component];
      revisedColors[channel] += revised[component];
    }
    count++;
  }
  return {
    pixel: count,
    differenzaMedia: +((total / (count * 3)).toFixed(3)),
    differenzaMax: maximum,
    rgbOriginale: originalColors.map(value => Math.round(value / count)),
    rgbNuovo: revisedColors.map(value => Math.round(value / count)),
  };
}

const upstream = program(window.shaderSets.original);
const revised = program(window.shaderSets.revised);
const light = window.BeachDaylight;
const daytime = light.sample({ daylightMode: 2 }, new Date(2026, 11, 10, 12));
const evening = light.sample({ daylightMode: 0, daylightIntensity: 100 }, new Date(2026, 11, 10, 20, 41));
const night = light.sample({ daylightMode: 4, daylightIntensity: 100 }, new Date(2026, 11, 10, 23));
const originalDay = render(upstream, daytime);
const revisedDay = render(revised, daytime);
const revisedEvening = render(revised, evening);
const revisedNight = render(revised, night);
const regions = {
  sabbiaAsciutta: distance => distance < -34,
  risacca: distance => distance >= -34 && distance < 8,
  bassiFondali: distance => distance >= 8 && distance < 120,
  mareAperto: distance => distance >= 120,
};
const dayStats = stats(originalDay, revisedDay);
if (dayStats.differenzaMedia > 0.02 || dayStats.differenzaMax > 1) {
  throw new Error('La palette diurna diverge dallo shader originale: ' + JSON.stringify(dayStats));
}
const eveningStats = Object.fromEntries(Object.entries(regions).map(([name, region]) => [
  name, stats(originalDay, revisedEvening, region),
]));
const water = eveningStats.mareAperto;
if (water.rgbNuovo[1] / water.rgbNuovo[2] < water.rgbOriginale[1] / water.rgbOriginale[2] - 0.015) {
  throw new Error('Il mare perde la sua tonalità turchese al tramonto.');
}
if (eveningStats.sabbiaAsciutta.rgbNuovo[1] < 210) throw new Error('Dominante rosa sulla sabbia.');
if (stats(originalDay, revisedNight, regions.mareAperto).differenzaMedia < 15) {
  throw new Error('La luce notturna è indistinguibile da quella diurna.');
}

const tsunami = stats(revisedDay, render(revised, daytime, { tsunami: 0.65 }));
const variant = stats(revisedDay, render(revised, daytime, { water: [0.1, -0.04, 0.1], sand: [0, -0.08, -0.09] }));
if (tsunami.differenzaMedia < 0.2 || variant.differenzaMedia < 2) throw new Error('Personalizzazioni smarrite.');

return { corrispondenzaDiurna: dayStats, seraAlle2041: eveningStats,
  ondaTsunami: tsunami.differenzaMedia, variantiPalette: variant.differenzaMedia };
