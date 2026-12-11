// By AlexEmme
'use strict';

const query = new URLSearchParams(location.search);
const development = query.has('devPreview');
const card = query.has('preview') && !development;
const previewHooks = () => development ? window.beachPreview : null;
const clockNow = () => previewHooks()?.now?.() ?? Date.now();
const displayDensity = () => Math.min(4, Math.max(0.5, previewHooks()?.dpr?.() || devicePixelRatio || 1));
const canvas = document.getElementById('art');
const overlay = document.getElementById('scenery');
const graphicStatus = document.getElementById('graphic-status');
const nativeWallpaper = window.alexemmeHost === true;
const importedWallpaper = nativeWallpaper ? window.alexemmeWallpaper : null;
const importedImage = document.getElementById('imported-wallpaper');
const nativeFps = [18, 20, 28];
let rawSettings = {...defaultSettings};
let P = resolveValues(rawSettings);
let icons = [];
let systemWidgets = [];
let preparedClick;
let excluded = [];
let widgetRects = [];
let nativeInsets;
let layoutRevision = 0;
const materialImages = importedWallpaper ? [] : ['shore-sand.jpg', 'shore-stones.png'].map(filename => {
  const image = new Image();
  image.src = window.alexemmePalmURLs?.[filename] ?? 'assets/' + filename;
  image.addEventListener('load', () => {
    needsMaterials = true;
    if (suspended && settingsReady && frames) parkedFrame = true;
    schedule();
  });
  return image;
});
const materialTextures = [null, null];
let needsMaterials = true;
let materialStrength = 0;
let gl, basePass, palmPass, vao, noiseTexture;
let canRender = false;
let contextLost = false;
let windowDensity = displayDensity();
let renderScale = 1;
let suspended = nativeWallpaper && window.desklandPaused === true;
let parkedFrame = false;
let nextHealthReport = 0;
let consecutiveRenderErrors = 0;
let animationId = 0;
let wakeTimer = 0;
let importedRipple;
let nextFrameAt = 0;
let lastFrameAt = 0;
let fpsLimit = 30;
let lowPower = nativeWallpaper && window.alexemmeReducePower === true;
let time = 0;
let wavePhase = 0;
const surgeDuration = 10;
let activeTime = 0;
let surgeStarts = Infinity;
let tsunamiProgress = -1;
let frames = 0;
let previousField, nextField;
let FA, FB;
let curMix = 1;
let morphStart = 0;
let morphDuration = 1.8;
let layoutDue = 0;
let needsResize = true;
let needsCoast = true;
let needsLayout = true;
let needsNoise = true;
let lighting, lightTick = -1;
let lastKayakCheck = -2;
let settingsReady = false;
const fieldTextures = [null, null];
const kayakData = new Float32Array(16);
const kayakOpacity = new Float32Array(4);
const waterPalettes = [[0, 0, 0], [0.045, 0.066, -0.145], [0.076, -0.119, 0.115]];
const sandPalettes = [[0, 0, 0], [0.022, -0.083, -0.219], [0.022, -0.112, -0.058], [-0.025, -0.012, 0.085]];
const smooth = value => value * value * (3 - 2 * value);

const scenery = BeachScenery.create(importedWallpaper ? null : overlay);
const marine = importedWallpaper ? null : window.BeachMarine.create(curS, worldClear);
const widgets = BeachWidgets.create({
  root: document.getElementById('beach-widgets'),
  getSettings: () => P,
  clockNow,
  now: () => previewHooks()?.timerNow?.() ?? Date.now(),
  nativeClicks: false,
  storageKey: card ? 'alexemme.timer.card.v1' : 'alexemme.timer.v1',
  storage: nativeTimerStorage(),
  onLayout(rectangles) {
    widgetRects = rectangles;
    updateExclusions();
    needsLayout = true;
  },
});

function nativeTimerStorage() {
  if (window.alexemmeHost !== true) return undefined;
  let previous = typeof window.alexemmeTimerSaved === 'string' ? window.alexemmeTimerSaved : null;
  return {
    getItem: () => previous,
    setItem(_key, value) {
      previous = value;
      window.webkit?.messageHandlers?.alexemmeHost?.postMessage({type: 'timerSave', value});
    },
  };
}

function fallback(message = '') {
  document.body.classList.toggle('graphic-fallback', Boolean(message));
  graphicStatus.hidden = !message;
  graphicStatus.textContent = message;
}

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message || 'Compilazione WebGL non riuscita.');
  }
  return shader;
}

function makePass(fragment, vertex = VS) {
  const vert = compile(gl.VERTEX_SHADER, vertex);
  let frag;
  let program;
  try {
    frag = compile(gl.FRAGMENT_SHADER, fragment);
    program = gl.createProgram();
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Collegamento WebGL non riuscito.');
    }
    const U = Object.create(null);
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let index = 0; index < count; index++) {
      const name = gl.getActiveUniform(program, index).name.replace(/\[0\]$/, '');
      U[name] = gl.getUniformLocation(program, name);
    }
    return {p: program, U};
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    if (frag) gl.deleteShader(frag);
    gl.deleteShader(vert);
  }
}

function reportToHost(type) {
  if (nativeWallpaper) window.webkit?.messageHandlers?.alexemmeHost?.postMessage({type});
}

function initializeGraphics() {
  try {
    gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, stencil: false});
    if (!gl) {
      fallback('WebGL 2 non disponibile. Orologio e timer sono ancora utilizzabili.');
      return;
    }
    vao = gl.createVertexArray();
    basePass = makePass(FS);
    palmPass = makePass(FS.slice(0, FS.indexOf('void main() {')) + BEACH_PALM_FS, BEACH_PALM_VS);
    canRender = true;
    needsResize = needsNoise = needsLayout = needsMaterials = true;
    fallback();
  } catch (error) {
    if (basePass) gl.deleteProgram(basePass.p);
    if (vao) gl.deleteVertexArray(vao);
    basePass = palmPass = vao = null;
    canRender = false;
    console.error(error);
    fallback('Il paesaggio non si è avviato. Usa «Ricarica sfondo» nel menu.');
    reportToHost('renderFailed');
  }
}

function uploadNoise() {
  if (noiseTexture) gl.deleteTexture(noiseTexture);
  const {S, d} = makeNoiseImage();
  noiseTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

function uploadMaterials() {
  let loaded = true;
  for (let index = 0; index < materialImages.length; index++) {
    const image = materialImages[index];
    let texture = materialTextures[index];
    if (!texture) {
      texture = materialTextures[index] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
        new Uint8Array(index === 0 ? [181, 181, 181, 255] : [0, 0, 0, 0]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, index === 0 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, index === 0 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (!image.complete || !image.naturalWidth) {
      loaded = false;
      continue;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
    } catch (error) {
      loaded = false;
      console.warn('Materiale costiero non disponibile', error);
    }
  }
  materialStrength = Number(loaded);
  needsMaterials = false;
}

function allocateFields() {
  for (let index = 0; index < fieldTextures.length; index++) {
    if (fieldTextures[index]) gl.deleteTexture(fieldTextures[index]);
    fieldTextures[index] = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, fieldTextures[index]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, Gw, Gh, 0, gl.RED, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
}

const fieldFloat = new Float32Array(1);
const fieldBits = new Uint32Array(fieldFloat.buffer);
function asHalf(value) {
  fieldFloat[0] = value;
  const bits = fieldBits[0], sign = (bits >>> 16) & 0x8000;
  const exponent = ((bits >>> 23) & 0xff) - 112;
  if (exponent <= 0) return sign;
  if (exponent >= 31) return sign | 0x7c00;
  return sign | (exponent << 10) | ((bits & 0x7fffff) >>> 13);
}

function uploadField(index, field) {
  const data = new Uint16Array(Gw * Gh);
  for (let cell = 0; cell < data.length; cell++) data[cell] = asHalf(field.s[cell]);
  gl.bindTexture(gl.TEXTURE_2D, fieldTextures[index]);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Gw, Gh, gl.RED, gl.HALF_FLOAT, data);
}

function sizeCanvases() {
  const oldWidth = W, oldHeight = H, oldStep = STEP;
  const rect = (importedWallpaper ? importedImage : canvas).getBoundingClientRect();
  W = Math.max(1, rect.width);
  H = Math.max(1, rect.height);
  windowDensity = displayDensity();
  if (importedWallpaper) return;
  STEP = Math.max(5, Math.ceil(Math.sqrt(W * H / 220000)));
  const maxDpr = (nativeWallpaper ? [0.75, 1.25, 1.75] : [0.82, 1.5, 2])[P.quality];
  const pixelBudget = nativeWallpaper
    ? (lowPower ? 560000 : [620000, 1150000, 2500000][P.quality])
    : (lowPower ? 1200000 : [950000, 2900000, 5700000][P.quality]);
  renderScale = Math.min(windowDensity, maxDpr, Math.sqrt(pixelBudget / (W * H)), card ? 0.65 : Infinity);
  const limit = gl?.getParameter(gl.MAX_TEXTURE_SIZE) || 8192;
  renderScale = Math.min(renderScale, limit / Math.max(W, H));
  const pixelsWide = Math.max(1, Math.round(W * renderScale));
  const pixelsHigh = Math.max(1, Math.round(H * renderScale));
  if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
  if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
  Gw = Math.ceil(W / STEP) + 2;
  Gh = Math.ceil(H / STEP) + 2;
  const geometryChanged = W !== oldWidth || H !== oldHeight || STEP !== oldStep;
  if (geometryChanged) {
    FA = FB = NZ = null;
    layoutDue = 0;
    needsCoast = needsLayout = true;
  }
  if (canRender && (geometryChanged || !fieldTextures[0])) {
    allocateFields();
    if (FB) {
      uploadField(previousField, FA);
      if (previousField !== nextField) uploadField(nextField, FB);
    }
  }
}

function curS(x, y) {
  if (!FB) return 999;
  const target = sampleArr(FB.s, x, y);
  return curMix >= 1 ? target : sampleArr(FA.s, x, y) * (1 - curMix) + target * curMix;
}

function updateCoast() {
  if (!NZ || NZ.wx.length !== Gw * Gh || needsNoise) buildNoise();
  const anchors = [...(P.adaptive ? icons : []), ...systemWidgets];
  const destination = computeField(islandSources(W, H, anchors, P.adaptive || systemWidgets.length > 0));
  if (!FB) {
    FA = FB = destination;
    previousField = nextField = 0;
    curMix = 1;
    if (canRender) uploadField(nextField, FB);
    return;
  }
  if (curMix < 1) {
    // Conserva la costa realmente visibile se le icone cambiano prima che la transizione finisca.
    const blend = new Float32Array(FB.s.length);
    for (let index = 0; index < blend.length; index++) {
      blend[index] = FA.s[index] + (FB.s[index] - FA.s[index]) * curMix;
    }
    FA = {s: blend};
    if (canRender) uploadField(nextField, FA);
  } else {
    FA = FB;
  }
  previousField = nextField;
  nextField = 1 - previousField;
  FB = destination;
  if (canRender) uploadField(nextField, FB);
  morphStart = activeTime;
  morphDuration = card ? 0.8 : 1.65;
  curMix = 0;
}

function worldClear(x, y, margin) {
  return excluded.every(rect => x + margin <= rect.x || y + margin <= rect.y ||
    x - margin >= rect.x + rect.width || y - margin >= rect.y + rect.height);
}

function dockRects(insets) {
  const {top = 0, right = 0, bottom = 0, left = 0} = insets || {};
  return [
    {x: 0, y: 0, width: W, height: top},
    {x: W - right, y: 0, width: right, height: H},
    {x: 0, y: H - bottom, width: W, height: bottom},
    {x: 0, y: 0, width: left, height: H},
  ].filter(rect => rect.width > 0 && rect.height > 0);
}

function availableDock() {
  if (!nativeInsets) return BeachWidgets.dockInsets(W, H, P);
  if (!P.widgetDock) return nativeInsets;
  return {...BeachWidgets.dockInsets(W, H, P), top: nativeInsets.top};
}

function setNativeInsets(insets) {
  const values = ['top', 'right', 'bottom', 'left'];
  if (!insets || !values.every(key => Number.isFinite(insets[key]) && insets[key] >= 0)) return;
  if (nativeInsets && values.every(key => nativeInsets[key] === insets[key])) return;
  nativeInsets = {...insets};
  needsLayout = true;
  schedule();
}

function updateExclusions(dock = availableDock()) {
  excluded = [...icons, ...systemWidgets, ...dockRects(dock), ...widgetRects];
  scenery.setExclusions(excluded);
}

function updateLayout() {
  const dock = availableDock();
  widgets.setLayout({width: W, height: H, icons: [...icons, ...systemWidgets], dock});
  updateExclusions(dock);
  layoutRevision++;
  if (canRender) {
    scenery.layout({
      width: W, height: H,
      dpr: Math.min(windowDensity, nativeWallpaper ? (lowPower ? 0.85 : P.quality === 2 ? 1.5 : 1) : 2,
        Math.sqrt((nativeWallpaper ? 2100000 : 4200000) / (W * H)), card ? 1 : Infinity),
      terrain: (x, y) => -curS(x, y),
      routeTerrain: (x, y) => -sampleArr(FB.s, x, y),
      exclusions: excluded,
    }, P);
    syncKayaks();
    syncBirds(frames > 0);
    marine.layout(W, H);
  }
}

function updatePending(timestamp) {
  if (needsResize) {
    sizeCanvases();
    needsResize = false;
  }
  if (layoutDue > timestamp) return;
  if (needsNoise && canRender) uploadNoise();
  if (needsMaterials && canRender) uploadMaterials();
  if (needsCoast) {
    if (!importedWallpaper) updateCoast();
    needsCoast = false;
    needsLayout = true;
  }
  needsNoise = false;
  if (needsLayout) {
    updateLayout();
    needsLayout = false;
  }
  layoutDue = 0;
}

function deferCoastLayout() {
  // Authoring controls and Finder can send several updates before the coast is rebuilt.
  if (frames) layoutDue = performance.now() + 85;
}

function configurePass(now, pass) {
  const {p, U} = pass;
  gl.useProgram(p);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTextures[previousField]);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fieldTextures[nextField]);
  if (U.uSandMaterial) {
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, materialTextures[0]);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, materialTextures[1]);
  }
  if (pass.settings !== P || pass.layout !== layoutRevision || pass.light !== lighting ||
      pass.reduced !== lowPower || pass.photos !== materialStrength) {
    pass.settings = P;
    pass.layout = layoutRevision;
    pass.light = lighting;
    pass.reduced = lowPower;
    pass.photos = materialStrength;
    gl.uniform1i(U.uNoise ?? null, 0);
    gl.uniform1i(U.uFA ?? null, 1);
    gl.uniform1i(U.uFB ?? null, 2);
    if (U.uSandMaterial) {
      gl.uniform1i(U.uSandMaterial, 3);
      gl.uniform1i(U.uStoneMaterial, 4);
      gl.uniform1f(U.uPhotoMaterials, materialStrength);
    }
    gl.uniform2f(U.uRes, canvas.width / renderScale, canvas.height / renderScale);
    gl.uniform2f(U.uGrid ?? null, Gw, Gh);
    gl.uniform1f(U.uScale ?? null, renderScale);
    gl.uniform1f(U.uSeed ?? null, (seed % 997) * 0.37);
    gl.uniform1f(U.uStep ?? null, STEP);
    gl.uniform1f(U.uTsunamiIntensity ?? null, P.tsunamiIntensity / 100);
    gl.uniform1f(U.uRunup ?? null, P.runup);
    gl.uniform1f(U.uShallow ?? null, P.shallow);
    gl.uniform1f(U.uShoal ?? null, P.shoal);
    gl.uniform1f(U.uShoalAlpha ?? null, P.shoalAlpha / 100);
    gl.uniform1f(U.uFoamAmount ?? null, P.foam / 100);
    gl.uniform1f(U.uReflections ?? null, P.reflections / 100);
    gl.uniform1f(U.uSparkLayers ?? null, P.quality === 0 || lowPower ? 1 : 2);
    gl.uniform1f(U.uGrain ?? null, P.quality === 0 ? 0.6 : 1);
    gl.uniform1f(U.uWave ?? null, P.wave);
    gl.uniform1f(U.uSigma ?? null, P.sigma);
    gl.uniform1f(U.uSpacing ?? null, P.spacing);
    gl.uniform3fv(U.uWaterLight ?? null, lighting.water);
    gl.uniform3fv(U.uShallowsLight ?? null, lighting.shallows);
    gl.uniform3fv(U.uSandLight ?? null, lighting.sand);
    gl.uniform3fv(U.uFoamLight ?? null, lighting.foam);
    gl.uniform3fv(U.uDecorLight, lighting.decor);
    gl.uniform3fv(U.uWaterShift ?? null, waterPalettes[P.waterPalette]);
    gl.uniform3fv(U.uSandShift ?? null, sandPalettes[P.sandPalette]);
    gl.uniform1f(U.uBrightness, P.brightness / 100);
  }
  gl.uniform1f(U.uMix ?? null, curMix);
  gl.uniform1f(U.uTime, now / 1000);
  gl.uniform1f(U.uWaveTravel ?? null, wavePhase * P.spacing);
  gl.uniform1f(U.uTsunamiProgress ?? null, tsunamiProgress);
  gl.uniform1f(U.uKayN ?? null, kayaks.length);
  gl.uniform4fv(U.uKay ?? null, kayakData);
  gl.uniform4fv(U.uKayOpacity ?? null, kayakOpacity);
}

function render(surge) {
  for (let index = 0; index < kayaks.length; index++) {
    const boat = kayaks[index], offset = index * 4;
    kayakData[offset] = boat.x; kayakData[offset + 1] = boat.y; kayakData[offset + 2] = boat.h; kayakData[offset + 3] = boat.ph;
    kayakOpacity[index] = boat.opacity ?? 1;
  }
  gl.bindVertexArray(vao);
  const now = time * 1000;
  configurePass(now, basePass);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  drawMaldivesPalms(now, palmPass, configurePass, surge);
  scenery.draw(time, P, lighting, tsunamiProgress, surge, birds, marine);
}

function schedule() {
  if (animationId || wakeTimer || (suspended && !parkedFrame) ||
      !(canRender || needsResize || needsCoast || needsLayout)) return;
  if (parkedFrame || (nativeWallpaper && document.hidden)) {
    // When WebKit stops animation callbacks, the native host still decides whether the desktop is covered.
    const wait = parkedFrame || !nextFrameAt ? 0 : nextFrameAt - performance.now();
    wakeTimer = setTimeout(() => {
      wakeTimer = 0;
      frame(performance.now());
    }, Math.max(0, Math.ceil(wait)));
    return;
  }
  animationId = requestAnimationFrame(frame);
}

function stopScheduledFrame() {
  if (animationId) cancelAnimationFrame(animationId);
  if (wakeTimer) clearTimeout(wakeTimer);
  animationId = wakeTimer = 0;
}

function frame(timestamp) {
  animationId = 0;
  if (wakeTimer) {
    clearTimeout(wakeTimer);
    wakeTimer = 0;
  }
  if (suspended && !parkedFrame) return;
  if (!parkedFrame && timestamp + 1.4 < nextFrameAt) { schedule(); return; }
  const staticFrame = suspended;
  parkedFrame = false;
  try {
    drawFrame(timestamp, staticFrame);
    consecutiveRenderErrors = 0;
  } catch (error) {
    console.error('Errore di rendering di AlexEmme Maree', error);
    if (++consecutiveRenderErrors >= 3) {
      canRender = false;
      fallback('Il paesaggio si è fermato. Usa «Ricarica sfondo» nel menu.');
      reportToHost('renderFailed');
      return;
    }
  }
  schedule();
}

function drawFrame(timestamp, staticFrame) {
  const fps = nativeWallpaper ? Math.min(fpsLimit, lowPower ? 15 : nativeFps[P.quality]) : fpsLimit;
  const interval = 1000 / fps;
  nextFrameAt = nextFrameAt ? Math.max(timestamp + interval / 2, nextFrameAt + interval) : timestamp + interval;
  const delta = !staticFrame && lastFrameAt ? Math.max(0, (timestamp - lastFrameAt) / 1000) : 0;
  const elapsed = Math.min(0.09, delta);
  lastFrameAt = staticFrame ? 0 : timestamp;
  time += elapsed;
  // Integrate in cycles so changing the distance between waves preserves their phase.
  wavePhase = (wavePhase + elapsed * P.speed / P.spacing) % waveCyclePeriod;
  // Even if WebKit draws less than once a second, the scheduled tsunami follows active time.
  if (!staticFrame) activeTime += delta;
  const surgeElapsed = (activeTime - surgeStarts) % P.tsunamiInterval;
  tsunamiProgress = P.tsunami && activeTime >= surgeStarts && surgeElapsed < surgeDuration
    ? surgeElapsed / surgeDuration : -1;
  if (P.tsunami && development) {
    const simulated = previewHooks()?.tsunamiProgress?.();
    if (Number.isFinite(simulated)) tsunamiProgress = Math.min(1, Math.max(-1, simulated));
  }
  if (windowDensity !== displayDensity()) needsResize = needsLayout = true;
  updatePending(timestamp);
  if (canRender) {
    curMix = FA === FB ? 1 : smooth(Math.max(0, Math.min(1, (activeTime - morphStart) / morphDuration)));
    const tick = Math.floor(clockNow() / 1000);
    if (tick !== lightTick) {
      lighting = BeachDaylight.sample(P, new Date(tick * 1000));
      lightTick = tick;
    }
    if (time - lastKayakCheck > 1.8) {
      syncKayaks();
      lastKayakCheck = time;
    }
    const surge = window.BeachSurge.at(tsunamiProgress, P.sigma, P.tsunamiIntensity, W, H);
    if (!staticFrame) {
      window.BeachSurge.beginFrame(surge);
      stepKayaks(elapsed * P.originalMotion, surge, elapsed);
      stepBirds(elapsed * P.originalMotion, surge);
      marine.step(time, elapsed, P, surge);
    }
    render(surge);
    frames++;
    if (nativeWallpaper && !staticFrame && timestamp >= nextHealthReport) {
      nextHealthReport = timestamp + 12000;
      reportToHost('renderAlive');
    }
    previewHooks()?.onFrame?.({frame: frames, frameCount: frames, time, timestamp, width: W, height: H,
      renderWidth: canvas.width, renderHeight: canvas.height, dpr: windowDensity, scale: renderScale,
      phase: lighting.phase, tsunamiProgress, curMix, icons: icons.length, settings: P, canRender, paused: suspended});
  }
}

function setSuspended(value) {
  const next = Boolean(value);
  if (next === suspended) {
    if (next && canRender && !frames) {
      parkedFrame = true;
      schedule();
    }
    return;
  }
  suspended = next;
  widgets.setSuspended(next);
  if (importedWallpaper) updateImportedImage();
  if (suspended) {
    stopScheduledFrame();
    importedRipple?.cancel();
    preparedClick = undefined;
    scenery.leave();
    resetPalmClicks();
    if (canRender && !frames) {
      parkedFrame = true;
      schedule();
    }
  } else {
    parkedFrame = false;
    lastFrameAt = nextFrameAt = nextHealthReport = 0;
    lightTick = -1;
    schedule();
  }
}

function replaceDesktopRegions(rectangles, old, widget) {
  const next = rectangles.filter(rect => rect && typeof rect === 'object').map(rect => ({
    x: Number(rect.x), y: Number(rect.y), width: Number(rect.w ?? rect.width), height: Number(rect.h ?? rect.height),
  })).filter(rect => Object.values(rect).every(Number.isFinite) && rect.width > 0 && rect.height > 0);
  const keys = ['x', 'y', 'width', 'height'];
  if (next.length === old.length && next.every((rect, index) =>
    keys.every(key => Math.abs(rect[key] - old[index][key]) < 0.25))) return;
  if (widget) systemWidgets = next.map(rect => ({ ...rect, widget: true }));
  else icons = next;
  updateExclusions();
  needsCoast ||= widget || Boolean(P.adaptive);
  needsLayout = true;
  deferCoastLayout();
  schedule();
}

function setIcons(rectangles) {
  replaceDesktopRegions(rectangles, icons, false);
}

function setSystemWidgets(rectangles) {
  replaceDesktopRegions(rectangles, systemWidgets, true);
}

function setSettings(update = {}, reset = false) {
  if (!update || typeof update !== 'object') return;
  const old = P;
  const previous = rawSettings;
  rawSettings = updateValues(reset ? defaultSettings : previous, update);
  const changed = Object.keys(rawSettings).filter(key => rawSettings[key] !== previous[key]);
  if (!changed.length && settingsReady && !reset) return;
  const firstSettings = !settingsReady;
  settingsReady = true;
  P = resolveValues(rawSettings);
  const changedSeed = P.seed !== seed;
  if (changedSeed) {
    seed = P.seed;
    needsNoise = true;
  }
  if (firstSettings || P.tsunami !== old.tsunami || P.tsunamiInterval !== old.tsunamiInterval) {
    surgeStarts = P.tsunami ? activeTime + P.tsunamiInterval : Infinity;
  }
  if (changedSeed || P.sigma !== old.sigma || P.warp !== old.warp || P.adaptive !== old.adaptive) {
    needsCoast = true;
    deferCoastLayout();
  }
  if (P.quality !== old.quality) needsResize = true;
  if (importedWallpaper) importedImage.style.filter = `brightness(${P.brightness}%)`;
  if (changed.some(key => /^(preset|palms|kayaks|birds|sailboat|lighthouse|walker|crab|pelican|alligators|leccamuffo|wave|decorationDensity|clock|timerVisible|timerAnchor|widget|quality)/.test(key))) {
    needsLayout = true;
  }
  if (!P.interactiveEffects) scenery.leave();
  lightTick = -1;
  widgets.refresh();
  schedule();
}

function pointer(x, y, inside, down) {
  if (importedWallpaper) return;
  if (suspended || !inside || down || !P.interactiveEffects || !worldClear(x, y, 5)) {
    scenery.leave();
    return;
  }
  scenery.move(x, y);
}

function desktopItemAt(x, y) {
  const contains = rect => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
  return icons.some(contains) || systemWidgets.some(contains);
}

function objectActionAt(x, y) {
  const bird = includeShadow => P.birdInteractions &&
    (gullActionAt(x, y, includeShadow) || scenery.birdActionAt(x, y, P, includeShadow));
  const palm = includeShadow => {
    const hit = findPalmAt(x, y, includeShadow);
    return hit ? Object.assign(() => rustlePalm(hit), { palm: true }) : null;
  };
  return bird(false) || scenery.objectActionAt(x, y, P) || palm(false) || kayakActionAt(x, y, false) || marine.actionAt(x, y)
    || bird(true) || scenery.objectActionAt(x, y, P, true) || palm(true) || kayakActionAt(x, y, true);
}

function prepareClick(x, y, sequence) {
  preparedClick = undefined;
  if (!Number.isInteger(sequence) || suspended || !canRender || !P.interactiveEffects ||
      desktopItemAt(x, y) || !worldClear(x, y, 0)) return;
  const action = objectActionAt(x, y);
  if (action) preparedClick = { sequence, action, at: performance.now() };
}

function click(x, y, sequence) {
  const press = preparedClick;
  preparedClick = undefined;
  if (suspended || !Number.isFinite(x) || !Number.isFinite(y)) return;
  if (desktopItemAt(x, y) || widgets.click(x, y) || !P.interactiveEffects || !worldClear(x, y, 0)) {
    resetPalmClicks();
    return;
  }
  if (importedWallpaper) {
    if (importedWallpaper.clickEffect === 'ripple' && !lowPower) rippleOnImportedImage(x, y);
    return;
  }
  if (!canRender) return;
  let action = press && press.sequence === sequence && performance.now() - press.at <= 1200 ? press.action : null;
  if (action) {
    if (!action.palm) resetPalmClicks();
    if (action()) return;
  }
  action = objectActionAt(x, y);
  if (!action?.palm) resetPalmClicks();
  if (action?.()) return;
  scenery.ripple(x, y, P);
}

function setFps(value) {
  if (Number.isFinite(value)) fpsLimit = Math.min(30, Math.max(12, value));
}

function setLowPower(value) {
  if (lowPower === Boolean(value)) return;
  lowPower = Boolean(value);
  if (importedWallpaper) {
    updateImportedImage();
  } else {
    needsResize = needsLayout = true;
    schedule();
  }
}

if (development) {
  addEventListener('beach:preview-clock', () => {
    lightTick = -1;
    widgets.refresh();
  });
}

document.addEventListener('visibilitychange', () => {
  stopScheduledFrame();
  if (!nativeWallpaper) lastFrameAt = 0;
  nextFrameAt = 0;
  schedule();
});

addEventListener('resize', () => {
  needsResize = needsLayout = true;
  schedule();
});

canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  stopScheduledFrame();
  lastFrameAt = nextFrameAt = 0;
  contextLost = true;
  canRender = false;
  basePass = palmPass = vao = noiseTexture = null;
  fieldTextures.fill(null);
  materialTextures.fill(null);
  beachPalmsScene = null;
  fallback('Grafica sospesa. Attendo il ripristino del paesaggio.');
  reportToHost('renderContextLost');
  if (!window.__desklandBridge || !query.has('wallpaper')) {
    window.chrome?.webview?.postMessage?.('renderContextLost');
  }
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!contextLost) return;
  contextLost = false;
  lastFrameAt = nextFrameAt = 0;
  initializeGraphics();
  nextHealthReport = 0;
  if (suspended && canRender) parkedFrame = true;
  schedule();
});

function updateImportedImage() {
  const next = ((suspended || lowPower) && importedWallpaper.poster) || importedWallpaper.image;
  if (importedImage.getAttribute('src') !== next) importedImage.src = next;
}

function rippleOnImportedImage(x, y) {
  const mark = document.getElementById('imported-ripple');
  importedRipple?.cancel();
  mark.style.left = `${x}px`;
  mark.style.top = `${y}px`;
  importedRipple = mark.animate([
    {transform: 'translate(-50%, -50%) scale(.25)', opacity: .8},
    {transform: 'translate(-50%, -50%) scale(2.5)', opacity: 0}
  ], {duration: 500, easing: 'ease-out'});
}

if (importedWallpaper) {
  document.body.classList.add('imported-theme');
  importedImage.addEventListener('load', () => fallback());
  importedImage.addEventListener('error', () => {
    fallback('Impossibile caricare lo sfondo selezionato. Scegli un altro sfondo dal menu.');
  });
  importedImage.style.objectFit = importedWallpaper.fit === 'contain' ? 'contain' : 'cover';
  suspended = window.desklandPaused === true;
  widgets.setSuspended(suspended);
  updateImportedImage();
} else {
  widgets.setSuspended(suspended);
  initializeGraphics();
  if (!nativeWallpaper) setSettings({});
}
schedule();
