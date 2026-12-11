const sleep = duration => new Promise(resolve => setTimeout(resolve, duration));
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  await sleep(50);
  return { timerInPausa: widgets.hostTimer('request').remainingText };
}

emit('deskland:settings', {
  seed: 872, palms: 5, daylightMode: 2, workMinutes: 1, interactiveEffects: 1,
  birds: 0, pelicans: 0, kayaks: 0, sailboats: 0, walkers: 0, crabs: 0, alligators: 0, leccamuffo: 0
});
for (let retry = 0; retry < 10 && !beachPalmImages.every(image => image.complete); retry++) await sleep(100);
let stamp = Math.max(performance.now(), nextFrameAt);
for (let step = 0; step < 8 && !beachPalmsScene?.atlas; step++) {
  if (animationId) cancelAnimationFrame(animationId);
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = 0;
  frame(stamp += 65);
}
check(canRender && beachPalmsScene?.atlas, 'Le palme WebGL non sono inizializzate.');

const size = 370, rootX = 180, rootY = 250;
const target = gl.createFramebuffer(), color = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, color);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
gl.bindFramebuffer(gl.FRAMEBUFFER, target);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
  'Il buffer di prova per le palme non è completo.');

function drawPalm(variant, windX, shadow = false) {
  const {p, U} = palmPass;
  gl.useProgram(p);
  gl.bindVertexArray(vao);
  gl.viewport(0, 0, size, size);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, beachPalmsScene.atlas);
  gl.uniform1i(U.uPalmAtlas, 6);
  gl.uniform2f(U.uRes, size, size);
  gl.uniform1f(U.uTime, 0);
  gl.uniform1f(U.uPalmMirror, variant % 2 ? -1 : 1);
  gl.uniform1f(U.uBrightness, 1);
  gl.uniform3f(U.uDecorLight, 1, 1, 1);
  gl.uniform1f(U.uPalmOpacity, 1);
  gl.uniform1f(U.uPalmShadow, Number(shadow));
  gl.uniform4f(U.uPalm, rootX, rootY, 1, variant);
  gl.uniform4f(U.uPalmRustle, windX, 0, ...BEACH_PALM_STYLES[variant].crown);
  if (windX === 0) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  else gl.drawArrays(gl.TRIANGLES, 0, palmMeshColumns * palmMeshRows * 6);
  const pixels = new Uint8Array(size * size * 4);
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  check(gl.getError() === gl.NO_ERROR, 'Il disegno WebGL della palma ha prodotto un errore.');
  return (x, y) => pixels[((size - 1 - y) * size + x) * 4 + 3];
}

function centerOf(opaque, firstRow, lastRow, minimumAlpha = 128) {
  let total = 0, weightedX = 0;
  for (let y = firstRow; y < lastRow; y++) {
    for (let x = 70; x < 290; x++) {
      if (opaque(x, y) < minimumAlpha) continue;
      total++;
      weightedX += x;
    }
  }
  return { total, x: weightedX / total };
}

const measured = [];
try {
  for (const [variant, style] of BEACH_PALM_STYLES.entries()) {
    const still = drawPalm(variant, 0);
    const moved = drawPalm(variant, 12);
    const crownLine = rootY + style.crown[1];
    const upperBefore = centerOf(still, rootY - 159, crownLine);
    const upperAfter = centerOf(moved, rootY - 159, crownLine);
    const lowerBefore = centerOf(still, crownLine, rootY - 22);
    const lowerAfter = centerOf(moved, crownLine, rootY - 22);
    const direction = variant % 2 ? -1 : 1;
    const dxUp = (upperAfter.x - upperBefore.x) * direction;
    const dxLow = (lowerAfter.x - lowerBefore.x) * direction;
    check(dxUp > 6 && dxLow > 6,
      `Stile ${variant}: anche le fronde inferiori devono seguire l’albero (${dxUp}, ${dxLow}).`);
    const oldArea = upperBefore.total + lowerBefore.total;
    const newArea = upperAfter.total + lowerAfter.total;
    check(Math.abs(oldArea - newArea) <= oldArea * 0.06,
      `Stile ${variant}: la deformazione ha tagliato parte della chioma.`);
    const rootBefore = centerOf(still, rootY - 4, rootY + 1);
    const rootAfter = centerOf(moved, rootY - 4, rootY + 1);
    check(rootBefore.total > 0 && Math.abs(rootBefore.x - rootAfter.x) < 1,
      `Stile ${variant}: la radice si è spostata.`);
    const shadowBefore = centerOf(drawPalm(variant, 0, true), rootY + 18, rootY + 85, 30);
    const shadowAfter = centerOf(drawPalm(variant, 12, true), rootY + 18, rootY + 85, 30);
    const shadowDelta = (shadowAfter.x - shadowBefore.x) * direction;
    check(shadowBefore.total > 50 && shadowDelta > 4,
      `Stile ${variant}: anche l’ombra delle fronde deve muoversi sulla sabbia (${shadowDelta}).`);
    measured.push({ variante: variant, frondeAlte: dxUp, frondeBasse: dxLow, ombra: shadowDelta });
  }
} finally {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(target);
  gl.deleteTexture(color);
}

let palmPoint;
for (let retry = 0; retry < 10 && !palmPoint; retry++) {
  for (const palm of beachPalmsScene.palms) {
    const point = {x: palm.x, y: palm.y - 2};
    if (worldClear(point.x, point.y, 0) && findPalmAt(point.x, point.y)?.palm === palm) {
      palmPoint = point;
      break;
    }
  }
  if (!palmPoint) await sleep(100);
}
check(palmPoint, 'Nessuna palma visibile è raggiungibile per la prova dei clic.');

const ellipse = CanvasRenderingContext2D.prototype.ellipse;
let coconutPainted = false;
CanvasRenderingContext2D.prototype.ellipse = function (...argumentsForEllipse) {
  if (this.canvas === overlay && this.fillStyle === '#724822') coconutPainted = true;
  return ellipse.apply(this, argumentsForEllipse);
};
try {
  for (let sequence = 1; sequence <= 3; sequence++) {
    emit('alexemme:press', { ...palmPoint, sequence });
    emit('deskland:click', { ...palmPoint, sequence, button: 0 });
    check(hasPalmCoconuts() === (sequence === 3), 'Le noci devono partire soltanto al terzo clic consecutivo.');
  }
  for (let retry = 0; retry < 10 && !coconutPainted; retry++) await sleep(50);
  check(coconutPainted, 'Il Canvas della scena non ha disegnato le noci di cocco.');
} finally {
  CanvasRenderingContext2D.prototype.ellipse = ellipse;
}

emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await sleep(50);
return { palmeMisurate: measured, cocchiDisegnatiAlTerzoClic: coconutPainted };
