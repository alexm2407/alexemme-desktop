// Derivato da Deskland Preview (GPL-3.0). Crediti e modifiche in NOTICE.txt.
'use strict';

// 沙滩的五款椰子树，树根更靠沙地内侧；素材和投影仅在初始化时合成。
const BEACH_PALM_STYLES = [
  {file: 'beach-coconut-palm-v2.png', foot: [.454, .98], crown: [9, -84], radius: 80},
  {file: 'beach-coconut-palm-curved.png', foot: [.470, .98], crown: [18, -80], radius: 84, faceSea: true},
  {file: 'beach-coconut-palm-airy.png', foot: [.415, .98], crown: [27, -82], radius: 84},
  {file: 'beach-coconut-palm-windswept.png', foot: [.25, .98], crown: [40, -78], radius: 78, width: 148, height: 138},
  {file: 'beach-coconut-palm-arch.png', foot: [.84, .98], crown: [-45, -65], radius: 70, width: 128, height: 119, size: 1.35, faceSea: true}
];
const palmTileWidth = 240, palmTileHeight = 272;
const palmAnchorX = 120, palmAnchorY = 170;
const palmMeshColumns = 16, palmMeshRows = 16, palmRootRow = 10;
const palmRustleDuration = 1.15;
const palmBendRadius = 45;
const palmBendAngle = .002;
const palmStill = [0, 0];
const palmShadowScaleX = .85;
const palmShadowScaleY = .50;
const palmShadowSkew = .08;
const palmClickGap = 650;
const palmClickSpan = 1150;
const coconutGravity = 345;
const maximumCoconuts = 12;
const palmCoconuts = [];
const beachPalmImages = BEACH_PALM_STYLES.map(style => {
  const image = new Image();
  if (!window.alexemmeWallpaper) image.src = window.alexemmePalmURLs?.[style.file] ?? 'assets/' + style.file;
  return image;
});
let beachPalmsScene = null;
let palmClickSequence = null;
const BEACH_PALM_VS = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec4 uPalm;
uniform float uPalmMirror;
uniform float uPalmShadow;
uniform float uTime;
uniform vec4 uPalmRustle;
out vec2 palmUV;
void main() {
  const vec2 tile = vec2(${palmTileWidth}.0, ${palmTileHeight}.0);
  const vec2 root = vec2(${palmAnchorX}.0, ${palmAnchorY}.0);
  vec2 corner;
  bool bending = any(notEqual(uPalmRustle.xy, vec2(0.0)));
  if (bending) {
    // The grid has a row exactly at the root, keeping both passes rooted in the same position.
    const ivec2 triangle[6] = ivec2[6](
      ivec2(0, 0), ivec2(1, 0), ivec2(0, 1),
      ivec2(0, 1), ivec2(1, 0), ivec2(1, 1));
    int cell = gl_VertexID / 6;
    ivec2 node = ivec2(cell % ${palmMeshColumns}, cell / ${palmMeshColumns}) + triangle[gl_VertexID % 6];
    float row = float(node.y);
    float y = row <= ${palmRootRow}.0 ? row * root.y / ${palmRootRow}.0
      : root.y + (row - ${palmRootRow}.0) * (tile.y - root.y) / ${palmMeshRows - palmRootRow}.0;
    corner = vec2(float(node.x) / ${palmMeshColumns}.0, y / tile.y);
  } else {
    corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  }
  vec2 local = corner * tile - root;
  if (bending && local.y < 0.0) {
    float weight = smoothstep(5.0, ${palmBendRadius}.0, length(local)) * smoothstep(0.0, 14.0, -local.y);
    float angle = uPalmRustle.x * ${palmBendAngle};
    vec2 aboutCrown = local - uPalmRustle.zw;
    vec2 twist = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * aboutCrown - aboutCrown;
    local += (uPalmRustle.xy + twist) * weight;
  }
  local.x *= uPalmMirror;
  float a = sin(uTime * .65 + uPalm.w * 2.0) * .008;
  local = mat2(cos(a), sin(a), -sin(a), cos(a)) * local;
  if (uPalmShadow > 0.5) {
    local = vec2(local.x * ${palmShadowScaleX}, local.x * ${palmShadowSkew} - local.y * ${palmShadowScaleY});
  }
  vec2 p = uPalm.xy + local * uPalm.z;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  palmUV = corner;
}`;
const BEACH_PALM_FS = `
uniform sampler2D uPalmAtlas;
uniform float uPalmOpacity;
uniform float uPalmShadow;
uniform vec4 uPalm;
in vec2 palmUV;
void main() {
  const vec2 tile = vec2(${palmTileWidth}.0, ${palmTileHeight}.0);
  vec2 inset = 0.25 / tile;
  vec2 sampleUV = clamp(palmUV, inset, vec2(1.0) - inset);
  vec4 tree = texture(uPalmAtlas, vec2((sampleUV.x + uPalm.w) / ${BEACH_PALM_STYLES.length}.0, sampleUV.y));
  if (tree.a < .002) discard;
  if (uPalmShadow > 0.5) {
    float alpha = tree.a * uPalmOpacity * .28;
    o = vec4(vec3(.11, .26, .23) * uDecorLight * uBrightness * alpha, alpha);
  } else {
    float alpha = tree.a * uPalmOpacity;
    o = vec4(tree.rgb * uDecorLight * uBrightness * alpha, alpha);
  }
}`;

function makeMaldivesPalmAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = palmTileWidth * BEACH_PALM_STYLES.length * 2;
  atlas.height = palmTileHeight * 2;
  const ctx = atlas.getContext('2d');ctx.scale(2, 2);
  const hitCanvas = document.createElement('canvas');
  hitCanvas.width = palmTileWidth; hitCanvas.height = palmTileHeight;
  const hitCtx = hitCanvas.getContext('2d', {willReadFrequently: true});
  const hitMasks = [];
  for (let variant = 0; variant < BEACH_PALM_STYLES.length; variant++) {
    const image = beachPalmImages[variant], style = BEACH_PALM_STYLES[variant];
    const width = style.width || 168, height = style.height || 156;
    const footX = style.foot[0] * width, footY = style.foot[1] * height;
    ctx.save();ctx.translate(variant * palmTileWidth, 0);
    ctx.save();ctx.translate(palmAnchorX, palmAnchorY);ctx.filter = 'saturate(.94) brightness(.98)';
    ctx.drawImage(image, -footX, -footY, width, height);ctx.restore();ctx.restore();

    hitCtx.clearRect(0, 0, palmTileWidth, palmTileHeight);
    hitCtx.drawImage(image, palmAnchorX - footX, palmAnchorY - footY, width, height);
    const shape = hitCtx.getImageData(0, 0, palmTileWidth, palmTileHeight).data;
    const mask = new Uint8Array(palmTileWidth * palmTileHeight);
    for (let i = 0; i < mask.length; i++) mask[i] = shape[i * 4 + 3];
    hitMasks.push(mask);
  }
  // 一次性压低黄色与饱和度，保持偏灰的深绿色；不增加每帧的调色开销。
  const pixels = ctx.getImageData(0, 0, atlas.width, atlas.height), rgba = pixels.data;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    let r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const yellow = Math.max(0, Math.min(1, (r / Math.max(g, 1) - .60) / .35)) * Math.max(0, Math.min(1, (g - b) / 50));
    r *= 1 - yellow * .22;g *= 1 - yellow * .06;b += yellow * 10;
    const gray = r * .2126 + g * .7152 + b * .0722;
    rgba[i] = (gray + (r - gray) * .70) * .97;
    rgba[i + 1] = (gray + (g - gray) * .70) * .97;
    rgba[i + 2] = (gray + (b - gray) * .70) * .97;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = gl.createTexture();gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return {texture, hitMasks};
}

function palmWind(palm, now) {
  const wave = palm.waveWind || 0;
  let windX = wave * (16 + Math.sin(now / 160) * 3) * palm.mirror;
  let windY = wave * 3;
  if (palm.rustle) {
    const age = Math.max(0, (now - palm.rustle.start) / 1000);
    if (age >= palmRustleDuration) palm.rustle = null;
    else {
      const strength = (1 - age / palmRustleDuration) ** 2;
      const swing = Math.sin(age * 11) * strength;
      windX += palm.rustle.direction * swing * 13;
      windY -= Math.abs(swing) * 2.2;
    }
  }
  return windX || windY ? [Math.max(-24, Math.min(24, windX)), windY] : palmStill;
}

function palmBend(localX, localY, [windX, windY], [crownX, crownY]) {
  const smooth = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  const strength = smooth((Math.hypot(localX, localY) - 5) / (palmBendRadius - 5)) * smooth(-localY / 14);
  const angle = windX * palmBendAngle;
  const c = Math.cos(angle) - 1, s = Math.sin(angle);
  const x = localX - crownX, y = localY - crownY;
  return [(windX + c * x - s * y) * strength, (windY + s * x + c * y) * strength];
}

function unbendPalm(x, y, wind, crown) {
  if (wind === palmStill || y >= 0) return [x, y];
  let originalX = x, originalY = y;
  for (let iteration = 0; iteration < 7; iteration++) {
    const [dx, dy] = palmBend(originalX, originalY, wind, crown);
    originalX = x - dx;
    originalY = y - dy;
  }
  return [originalX, originalY];
}

const palmLandDepth = (x, y) => -curS(x, y);

function updatePalmWave(palm, surge, depth, dt) {
  let gust = 0;
  if (!surge) palm.waveExposed = undefined;
  else if (surge.rinse && depth < surge.front + 12) {
    palm.waveExposed ??= window.BeachSurge.coastExposed(palmLandDepth, palm.x, palm.y, depth);
    if (palm.waveExposed) gust = surge.strength * Math.max(0, Math.min(1, (surge.front + 12 - depth) / 36));
  }
  const current = palm.waveWind || 0;
  if (gust || current) palm.waveWind = Math.abs(gust - current) > 0.004 ? current + (gust - current) * Math.min(1, dt * 5) : gust;
}

function palmHit(mask, x, y, tolerance) {
  const left = Math.max(0, Math.floor(x - tolerance)), right = Math.min(palmTileWidth - 1, Math.ceil(x + tolerance));
  const top = Math.max(0, Math.floor(y - tolerance)), bottom = Math.min(palmTileHeight - 1, Math.ceil(y + tolerance));
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      if ((column - x) ** 2 + (row - y) ** 2 <= tolerance ** 2 && mask[row * palmTileWidth + column] >= 56) return true;
    }
  }
  return false;
}

function findPalmAt(x, y, shadowOnly = false) {
  const scene = beachPalmsScene;
  if (!scene?.hitMasks || !P.palms || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = scene.palms.length - 1; i >= 0; i--) {
    const palm = scene.palms[i];
    if (palm.retiring || palm.opacity < .1) continue;
    let dx = (x - palm.x) / palm.scale, dy = (y - palm.y) / palm.scale;
    if (shadowOnly) {
      dx /= palmShadowScaleX;
      dy = (dx * palmShadowSkew - dy) / palmShadowScaleY;
    }
    if (Math.abs(dx) > palmTileWidth / 2 + 32 || dy < -palmAnchorY - 12 || dy > 12) continue;
    const angle = Math.sin(scene.previous / 1000 * .65 + palm.variant * 2) * .008;
    const c = Math.cos(angle), s = Math.sin(angle);
    const crown = BEACH_PALM_STYLES[palm.variant].crown;
    const [localX, localY] = unbendPalm((dx * c + dy * s) * palm.mirror, dy * c - dx * s,
      palm.lastWind || palmStill, crown);
    if (palmHit(scene.hitMasks[palm.variant], localX + palmAnchorX, localY + palmAnchorY, 4)) return {palm, localX};
  }
  return null;
}

function resetPalmClicks() {
  palmClickSequence = null;
}

function rustlePalm(hit, clickedAt = typeof performance === 'undefined' ? beachPalmsScene?.previous : performance.now()) {
  if (!hit) return false;
  const {palm, localX} = hit;
  if (!beachPalmsScene?.palms.includes(palm) || palm.retiring || palm.opacity < .1) return false;
  const crownX = BEACH_PALM_STYLES[palm.variant].crown[0];
  if (!palm.rustle) {
    palm.rustle = {start: beachPalmsScene.previous, direction: localX > crownX ? -1 : 1};
  }
  const sequence = palmClickSequence;
  if (sequence?.palm !== palm || clickedAt - sequence.last > palmClickGap || clickedAt - sequence.first > palmClickSpan) {
    palmClickSequence = {palm, first: clickedAt, last: clickedAt, count: 1};
  } else {
    sequence.last = clickedAt;
    if (++sequence.count === 3) {
      resetPalmClicks();
      dropPalmCoconuts(palm, beachPalmsScene.previous / 1000);
    }
  }
  return true;
}

function clickPalm(x, y, clickedAt) {
  const hit = findPalmAt(x, y) || findPalmAt(x, y, true);
  if (!hit) resetPalmClicks();
  return rustlePalm(hit, clickedAt);
}

function dropPalmCoconuts(palm, start) {
  const crown = BEACH_PALM_STYLES[palm.variant].crown;
  const wind = palm.lastWind || palmStill;
  const angle = Math.sin(start * .65 + palm.variant * 2) * .008;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const seaX = curS(palm.x + 8, palm.y) - curS(palm.x - 8, palm.y);
  const seaY = curS(palm.x, palm.y + 8) - curS(palm.x, palm.y - 8);
  const gradient = Math.hypot(seaX, seaY);
  const shore = curS(palm.x, palm.y);
  const nearWater = shore > -25 && gradient > .2;

  for (let index = 0; index < 3 && palmCoconuts.length < maximumCoconuts; index++) {
    const localX = crown[0] + (index - 1) * 7;
    const localY = crown[1] + 8 + Math.random() * 5;
    const [bendX, bendY] = palmBend(localX, localY, wind, crown);
    const trunkX = (localX + bendX) * palm.mirror;
    const trunkY = localY + bendY;
    const x = palm.x + (trunkX * cosine - trunkY * sine) * palm.scale;
    const y = palm.y + (Math.random() - .5) * 6;
    const height = Math.max(12, y - (palm.y + (trunkX * sine + trunkY * cosine) * palm.scale));
    const fall = Math.sqrt(2 * height / coconutGravity);
    // Two coconuts from a palm at the shoreline can roll toward the sea.
    const outward = nearWater && index !== 1 ? -shore + 8 + Math.random() * 7 : 0;
    const landX = outward ? palm.x + seaX / gradient * outward : x + (index - 1) * 8 + wind[0] * palm.scale;
    const landY = outward ? palm.y + seaY / gradient * outward : y + 2 + Math.random() * 7;
    const radius = Math.max(2.35, palm.scale * (4.8 + Math.random() * 1.15));
    palmCoconuts.push({
      start: start + index * .085, x, y, height, landX, landY, fall, radius,
      spin: (index === 0 ? -1 : 1) * (4 + Math.random() * 3)
    });
  }
}

function hasPalmCoconuts() {
  return palmCoconuts.length > 0;
}

function paintCoconutRing(ctx, x, y, radius, alpha) {
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  let adjoining = false;
  for (let step = 0; step <= 16; step++) {
    const angle = step * Math.PI / 8;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius * .53;
    const clear = curS(px, py) > .5 && worldClear(px, py, 1);
    if (clear) {
      if (adjoining) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    adjoining = clear;
  }
  ctx.stroke();
}

function paintCoconutSplash(ctx, x, y, age, light) {
  const fade = 1 - age / .84;
  ctx.strokeStyle = '#d8fcf3';
  ctx.lineWidth = .85;
  paintCoconutRing(ctx, x, y, 2.8 + age * 23, fade * .78 * light);
  if (age > .13) paintCoconutRing(ctx, x, y, 1.8 + (age - .13) * 19, fade * .42 * light);

  if (age >= .32) return;
  ctx.fillStyle = '#e9fcf2';
  ctx.globalAlpha = (1 - age / .32) * light;
  ctx.beginPath();
  for (let drop = -2; drop <= 2; drop++) {
    const px = x + drop * (1.3 + age * 20);
    const py = y + age * (140 * age - 39 - (2 - Math.abs(drop)) * 14);
    const size = drop % 2 ? .72 : 1.12;
    if (!worldClear(px, py, 2)) continue;
    ctx.moveTo(px + size, py);
    ctx.arc(px, py, size, 0, Math.PI * 2);
  }
  ctx.fill();
}

function drawPalmCoconuts(ctx, time, settings, lighting) {
  if (!settings.palms || !settings.interactiveEffects) palmCoconuts.length = 0;
  if (!palmCoconuts.length) return false;
  const light = Math.max(.18, Math.min(1, (settings.brightness ?? 100) / 100 * (1 - (lighting?.night || 0) * .52)));
  let painted = false;
  for (let index = palmCoconuts.length - 1; index >= 0; index--) {
    const coconut = palmCoconuts[index];
    const {x, y, fall, landX, landY, height, radius, spin} = coconut;
    const age = time - coconut.start;
    if (age < 0) continue;
    const impact = age - fall;
    if (impact >= 0) coconut.wet ??= curS(landX, landY) > 0;
    if (impact >= (coconut.wet ? .84 : 1.4)) {
      palmCoconuts.splice(index, 1);
      continue;
    }
    const progress = Math.min(1, age / fall);
    const groundX = x + (landX - x) * progress;
    const groundY = y + (landY - y) * progress;
    const altitude = impact < 0 ? Math.max(0, height - coconutGravity * age * age / 2)
      : Math.max(0, impact * coconutGravity * (fall * .21 - impact / 2));
    if (!worldClear(groundX, groundY - altitude, 5)) continue;
    ctx.save();
    if (coconut.wet) {
      paintCoconutSplash(ctx, groundX, groundY, impact, light);
    } else {
      const opacity = 1 - Math.max(0, impact - .72) / .68;
      if (worldClear(groundX, groundY, 4)) {
        ctx.fillStyle = '#222a1e';
        ctx.globalAlpha = opacity * (.23 - Math.min(.13, altitude * .003));
        ctx.beginPath();
        ctx.ellipse(groundX + 1.2, groundY + 1.5, radius * 1.25, radius * .52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = opacity * light;
      ctx.translate(groundX, groundY - altitude - radius * .72);
      ctx.rotate(Math.min(age, fall + .17) * spin);
      ctx.fillStyle = '#724822';
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * .78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d3a462';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * .72, radius * .55, 0, Math.PI, Math.PI * 1.76);
      ctx.stroke();
    }
    ctx.restore();
    painted = true;
  }
  return painted;
}

function beachPalmClear(x, y, radius) {
  return worldClear(x, y, radius + 7);
}
function chooseMaldivesPalms() {
  const random = mulberry32((seed ^ 0x41fc72) >>> 0), chosen = [], order = BEACH_PALM_STYLES.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {const j = Math.floor(random() * (i + 1));[order[i], order[j]] = [order[j], order[i]];}
  const styleRandom = mulberry32((seed ^ 0x6ac309) >>> 0);
  while (order.length < 10) order.push(Math.floor(styleRandom() * BEACH_PALM_STYLES.length));
  for (const variant of order) {
    const style = BEACH_PALM_STYLES[variant], spacing = (76 + random() * 46) * (1.45 - P.decorationDensity / 100);
    const scale = .496 * (style.size || 1), radius = style.radius * scale;
    const offsetX = random() * 13, offsetY = random() * 13;
    const prefersShore = chosen.length % 3 === 0;
    let coastal = null, coastalCount = 0, inland = null, inlandCount = 0;
    for (let y = 100 * scale + offsetY; y < H - 55 * scale; y += 13) for (let x = radius + 5 + offsetX; x < W - radius - 5; x += 13) {
      const shore = sampleArr(FB.s, x, y);
      if (shore > -8 || shore < -58 || (!prefersShore && shore > -24)) continue;
      if (chosen.some(q => Math.hypot(q.x - x, q.y - y) < spacing)) continue;
      // Curved trunks face the water without rotating the upright silhouette.
      const seaX = style.faceSea ? sampleArr(FB.s, x + 8, y) - sampleArr(FB.s, x - 8, y) : 0;
      const mirror = style.faceSea && seaX * style.crown[0] < 0 ? -1 : 1;
      const crownX = x + style.crown[0] * scale * mirror, crownY = y + style.crown[1] * scale;
      if (crownX < radius + 3 || crownX > W - radius - 3 || crownY < radius + 3) continue;
      if (!beachPalmClear(x, y - 16 * scale, 10 * scale) || !beachPalmClear(crownX, crownY, radius)) continue;
      if (shore > -24) {
        if (random() < 1 / ++coastalCount) coastal = {x, y, scale, variant, mirror};
      } else if (random() < 1 / ++inlandCount) {
        inland = {x, y, scale, variant, mirror};
      }
    }
    const selected = coastal || inland;
    if (selected) chosen.push(selected);
  }
  return chosen;
}

function drawMaldivesPalms(now, pass, configurePass, surge = null, context) {
  if ((!P.palms && !beachPalmsScene) || !FB || !beachPalmImages.every(image => image.complete && image.naturalWidth)) return;
  if (!beachPalmsScene) {
    try {
      const {texture, hitMasks} = makeMaldivesPalmAtlas();
      beachPalmsScene = {atlas: texture, hitMasks, palms: [], previous: now};
    } catch (error) {
      // Un errore dell'atlante lascia attivi mare, animali e widget.
      beachPalmsScene = {unavailable: true};
      console.warn('Palme non disponibili.', error);
    }
  }
  if (beachPalmsScene.unavailable) return;
  const scene = beachPalmsScene, dt = Math.max(0, Math.min(.1, (now - scene.previous) / 1000));scene.previous = now;
  const count = Math.max(0, Math.min(10, Math.round(Number.isFinite(P.palms) ? P.palms : 4)));
  const layoutChanged = scene.field !== FB || scene.seed !== seed || scene.width !== W || scene.height !== H || scene.density !== P.decorationDensity || scene.layout !== layoutRevision;
  if (layoutChanged || scene.count !== count) {
    if (layoutChanged || !scene.placements) scene.placements = count ? chooseMaldivesPalms() : null;
    if (count && !scene.placements) scene.placements = chooseMaldivesPalms();
    const next = (scene.placements || []).slice(0, count);
    for (const old of scene.palms) old.retiring = true;
    for (const p of next) {
      const old = scene.palms.find(q => Math.hypot(q.x - p.x, q.y - p.y) < 26 && Math.abs(q.scale - p.scale) < .02);
      if (old && old.mirror === p.mirror) {old.retiring = false;old.variant = p.variant;} else scene.palms.push({...p, opacity: 0, retiring: false});
    }
    if (scene.palms.length > 20) {
      // Conserva tutte le nuove posizioni e le dissolvenze ancora più visibili.
      const active = scene.palms.filter(palm => !palm.retiring);
      const fading = scene.palms.filter(palm => palm.retiring).sort((a, b) => b.opacity - a.opacity);
      scene.palms = [...active, ...fading.slice(0, Math.max(0, 20 - active.length))];
    }
    scene.palms.sort((a, b) => a.y - b.y);
    scene.field = FB;scene.seed = seed;scene.width = W;scene.height = H;
    scene.count = count; scene.density = P.decorationDensity; scene.layout = layoutRevision;
  }
  configurePass(now, pass, context);
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D, scene.atlas);gl.uniform1i(pass.U.uPalmAtlas, 6);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const palm of scene.palms) {
    const style = BEACH_PALM_STYLES[palm.variant];
    const crownClear = beachPalmClear(palm.x + style.crown[0] * palm.scale * palm.mirror,
      palm.y + style.crown[1] * palm.scale, style.radius * palm.scale);
    if (!crownClear || !beachPalmClear(palm.x, palm.y, 8)) { palm.opacity = 0; continue; }
    const depth = palmLandDepth(palm.x, palm.y);
    const onSand = Math.max(0, Math.min(1, depth / 4));
    updatePalmWave(palm, surge, depth, dt);
    const target = palm.retiring ? 0 : onSand;
    palm.opacity += (target - palm.opacity) * (1 - Math.exp(-dt * 4));
    if (palm.opacity >= .003) palm.lastWind = palmWind(palm, now);
  }
  // Project the same deformed vertices first, beneath every tree body.
  for (const shadow of [1, 0]) {
    gl.uniform1f(pass.U.uPalmShadow, shadow);
    for (const palm of scene.palms) {
      if (palm.opacity < .003) continue;
      const style = BEACH_PALM_STYLES[palm.variant], wind = palm.lastWind;
      gl.uniform4f(pass.U.uPalm, palm.x, palm.y, palm.scale, palm.variant);
      gl.uniform1f(pass.U.uPalmOpacity, palm.opacity);
      gl.uniform1f(pass.U.uPalmMirror, palm.mirror);
      gl.uniform4f(pass.U.uPalmRustle, wind[0], wind[1], style.crown[0], style.crown[1]);
      if (wind === palmStill) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      else gl.drawArrays(gl.TRIANGLES, 0, palmMeshColumns * palmMeshRows * 6);
    }
  }
  scene.palms = scene.palms.filter(p => !p.retiring || p.opacity > .003);
  gl.disable(gl.BLEND);
}
