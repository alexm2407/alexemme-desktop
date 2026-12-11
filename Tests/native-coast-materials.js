const sleep = wait => new Promise(resolve => setTimeout(resolve, wait));
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  return { timerRipristinato: widgets.hostTimer('request').remainingText };
}
emit('deskland:settings', { seed: 872, daylightMode: 2, tsunami: 0, reflections: 20 });
emit('deskland:icons', [
  { x: 510, y: 300, w: 60, h: 63 },
  { x: 992, y: 105, w: 63, h: 65 },
  { x: 992, y: 287, w: 63, h: 65 },
  { x: 992, y: 480, w: 63, h: 65 },
]);
await sleep(250);
for (let retry = 0; retry < 12 && curMix < 0.9999; retry++) await sleep(190);
check(canRender && basePass && lighting && materialStrength === 1, 'Lo shader costiero non è pronto.');
setSuspended(true);

const reducedSource = FS.replace('col = coastalStones(col, p, s);', 'col = col;');
check(reducedSource !== FS, 'La prova non ha trovato le rocce nel passaggio costiero.');
const smoothCoast = makePass(reducedSource);
function pixels(pass) {
  gl.bindVertexArray(vao);
  configurePass(1800, pass);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const buffer = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
  return buffer;
}

let shore = 0, submerged = 0, offshore = 0;
const rockCoast = pixels(basePass);
try {
  const smooth = pixels(smoothCoast);
  const stride = 3;
  for (let y = 0; y < canvas.height; y += stride) {
    for (let x = 0; x < canvas.width; x += stride) {
      const index = (y * canvas.width + x) * 4;
      const relief = (smooth[index] - rockCoast[index]) + (smooth[index + 1] - rockCoast[index + 1]);
      const depth = curS(x / renderScale, (canvas.height - 1 - y) / renderScale);
      if (depth < 0 && depth > -32 && relief > 26) shore++;
      if (depth > 10 && depth < 65 && relief > 14) submerged++;
      if (depth > 100 && Math.abs(relief) > 3) offshore++;
    }
  }
  check(shore > 40, 'Pochi campioni distinguono le rocce emerse dalla sabbia.');
  check(submerged > 40, 'Pochi campioni distinguono le rocce sommerse dal fondale.');
  check(offshore === 0, 'Le rocce sono visibili anche in mare aperto.');
} finally {
  gl.deleteProgram(smoothCoast.p);
}

setSuspended(false);
emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await sleep(55);
return { campioniRocceEmerse: shore, campioniRocceSommerse: submerged, campioniMareModificati: offshore };
