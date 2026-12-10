const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const timerLabel = () => document.querySelector('.beach-widget__remaining').textContent;
const timerButton = () => document.querySelector('.beach-widget__commands button');

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  check(timerButton().textContent === 'Riprendi', 'La nuova WebView non ha ripristinato il timer in pausa.');
  const saved = JSON.parse(window.alexemmeTimerSaved);
  const seconds = Math.ceil(saved.remaining / 1000);
  const expected = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  check(timerLabel() === expected, 'La durata ripristinata dal canale nativo non corrisponde.');
  await sleep(50);
  return { timerRipristinato: expected };
}

check(typeof scenery.clickBird === 'function' && typeof clickGull === 'function' && typeof clickPalm === 'function',
  'Manca il gestore di clic su un uccello o su una palma.');
check(P.leccamuffoPopulationLimit === 15 && P.crabCount === 1 && P.birdInteractions === 1,
  'Il limite iniziale di conigli, il numero di granchi o il controllo degli uccelli non corrisponde.');

emit('deskland:settings', { seed: 872, leccamuffo: 1, daylightMode: 2, workMinutes: 1 });
emit('alexemme:layout', { top: 24, right: 0, bottom: 0, left: 80 });
for (let retry = 0; retry < 10 && !beachPalmImages.every(image => image.complete); retry++) await sleep(100);

const canvas = document.getElementById('scenery');
const context = canvas.getContext('2d');
const reductions = [];
let rippleStrokes = 0;
const originalScale = context.scale;
const originalStroke = context.stroke;
context.scale = function (x, y) {
  if (x === y && x > 0.3 && x < 0.65) {
    const { a, d, e, f } = this.getTransform();
    reductions.push({ x: e / a, y: f / d, scale: x });
  }
  return originalScale.call(this, x, y);
};
context.stroke = function (...args) {
  if (typeof this.strokeStyle === 'string' && this.strokeStyle.replaceAll(' ', '').startsWith('rgba(231,251,242,')) {
    rippleStrokes++;
  }
  return originalStroke.apply(this, args);
};

let stamp = Math.max(performance.now(), nextFrameAt);
function advance(count = 1) {
  for (let step = 0; step < count; step++) {
    cancelAnimationFrame(animationId);
    stamp += 42;
    frame(stamp);
  }
  cancelAnimationFrame(animationId);
  animationId = 0;
}

const pelicanClicks = [];
const gullClicks = [];
const palmClicks = [];
let sceneryClicks = 0;
const originalBirdAction = scenery.birdActionAt;
const originalGullAction = gullActionAt;
const originalPalmTarget = findPalmAt;
const originalRustlePalm = rustlePalm;
const originalClickScenery = scenery.ripple;
const recordAction = (actionAt, results) => (...arguments_) => {
  const action = actionAt(...arguments_);
  if (!action) return null;
  return () => {
    const result = action();
    results.push(result);
    return result;
  };
};
scenery.birdActionAt = recordAction(originalBirdAction, pelicanClicks);
gullActionAt = recordAction(originalGullAction, gullClicks);
rustlePalm = hit => {
  const result = originalRustlePalm(hit);
  palmClicks.push(result);
  return result;
};
scenery.ripple = (x, y, settings) => {
  sceneryClicks++;
  originalClickScenery(x, y, settings);
};

function dispatchClick(point, button = 0) {
  emit('deskland:click', { ...point, button });
}

function setGull(point) {
  const gull = spawnBird(false);
  Object.assign(gull, { x: point.x, y: point.y, h: 0, ph: 0 });
  birds.splice(0, birds.length, gull);
  return gull;
}

function syntheticScene() {
  const sand = (x, y) => Math.min(540 - x, x - 10, y - 45, H - 35 - y);
  scenery.layout({ width: W, height: H, dpr: 1, terrain: sand, routeTerrain: sand, exclusions: excluded },
    { ...P, seed: 873, pelicanCount: 2, crabCount: 2, lighthouse: 0 });
  time += 0.035;
  scenery.draw(time, P, BeachDaylight.sample(P, new Date()), -1);
}

try {
  advance(15);
  check(canRender && beachPalmsScene?.atlas && !nativeSmokeErrors.length,
    `Paesaggio, texture o WebKit non pronti: ${nativeSmokeErrors.join('; ')}`);

  // A wide stretch of sand isolates the initial pair from the live icon layout.
  for (const count of [2, 0]) {
    emit('deskland:settings', { leccamuffoPopulationLimit: 12, leccamuffo: count ? 1 : 0 });
    advance();
    check(P.leccamuffoPopulationLimit === 12, 'Il controllo nativo ha ignorato il limite della colonia.');
    nativeSmokeDraws.length = 0;
    for (let step = 0; step < 3; step++) {
      nativeSmokeDraws.length = 0;
      syntheticScene();
    }
    const rabbits = [...nativeSmokeDraws];
    check(rabbits.length === count, `Sulla sabbia attesi ${count} conigli, trovati ${rabbits.length}.`);
    for (const rabbit of rabbits) {
      check(rabbit.x < 530 && rabbit.x > 90 && rabbit.y > 55, 'Un coniglio entra nell’acqua o nell’area Dock.');
      check(Math.abs(rabbit.width / rabbit.height - 40 / 46) < 0.0001, 'Proporzioni di Leccamuffo alterate.');
    }
  }

  reductions.length = 0;
  syntheticScene();
  const pelicans = reductions.filter(entry => entry.scale >= 0.48);
  const crabs = reductions.filter(entry => entry.scale < 0.48);
  check(pelicans.length > 0 && pelicans.every(entry => entry.scale <= 0.55), 'Pellicani senza la riduzione prevista.');
  check(crabs.length > 0 && crabs.every(entry => entry.scale <= 0.45), 'Granchi senza la riduzione prevista.');

  // The gliding gull is painted above the pelican and receives the coincident click.
  const pelican = pelicans.find(point => worldClear(point.x, point.y, 6));
  check(pelican, 'Nessun pellicano cliccabile nel mare libero.');
  const layeredGull = setGull(pelican);
  const ripplesBefore = sceneryClicks;
  dispatchClick(pelican);
  check(gullClicks.at(-1) === true && layeredGull.startle && pelicanClicks.length === 0 && sceneryClicks === ripplesBefore,
    'Un clic sul gabbiano in primo piano ha raggiunto il pellicano o ha prodotto un’increspatura.');
  birds.length = 0;
  dispatchClick(pelican);
  check(pelicanClicks.at(-1) === true && sceneryClicks === ripplesBefore,
    'Tolto il gabbiano, il pellicano deve ricevere il clic.');
  dispatchClick(pelican);
  check(pelicanClicks.at(-1) === true && sceneryClicks === ripplesBefore,
    'Un secondo clic su un pellicano già in reazione si è propagato.');

  const gulf = { x: W * 0.94, y: H * 0.08 };
  const gull = setGull(gulf);
  const idleGull = JSON.stringify(gull);
  dispatchClick(gulf);
  const startledGull = JSON.stringify(gull);
  check(gullClicks.at(-1) === true && startledGull !== idleGull && sceneryClicks === ripplesBefore,
    'Il clic sul gabbiano non ha avviato una reazione.');
  dispatchClick(gulf);
  check(JSON.stringify(gull) === startledGull && sceneryClicks === ripplesBefore,
    'Il secondo clic ha azzerato la reazione del gabbiano o prodotto un’increspatura.');

  const icon = { x: gulf.x - 8, y: gulf.y - 8, w: 16, h: 16 };
  emit('deskland:icons', [icon]);
  const attempts = pelicanClicks.length + gullClicks.length;
  dispatchClick(gulf);
  check(pelicanClicks.length + gullClicks.length === attempts && sceneryClicks === ripplesBefore,
    'Un clic sull’icona ha reagito nel tema.');
  emit('deskland:icons', []);
  const dock = { x: 25, y: H * 0.54 };
  setGull(dock);
  dispatchClick(dock);
  check(pelicanClicks.length + gullClicks.length === attempts && sceneryClicks === ripplesBefore,
    'Un clic sul Dock ha reagito nel tema.');

  // The dedicated switch leaves the existing water effect available.
  emit('deskland:settings', { birdInteractions: 0 });
  setGull(gulf);
  dispatchClick(gulf);
  check(pelicanClicks.length + gullClicks.length === attempts && sceneryClicks === ripplesBefore + 1,
    'Il controllo degli uccelli non è indipendente dalle increspature.');
  rippleStrokes = 0;
  syntheticScene();
  check(rippleStrokes > 0, 'Il clic in mare non genera più increspature Canvas.');
  dispatchClick(gulf, 2);
  check(sceneryClicks === ripplesBefore + 1, 'Il tasto secondario ha alterato il tema.');

  let crown;
  let clickedPalm;
  for (const palm of beachPalmsScene.palms) {
    const style = BEACH_PALM_STYLES[palm.variant];
    for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const x = palm.x + style.crown[0] * palm.scale * palm.mirror + dx;
      const y = palm.y + style.crown[1] * palm.scale + dy;
      const hit = originalPalmTarget(x, y);
      if (worldClear(x, y, 4) && hit) {
        crown = { x, y };
        clickedPalm = hit.palm;
        break;
      }
    }
    if (crown) break;
  }
  check(crown && clickedPalm, 'Nessuna chioma della scena era cliccabile.');
  clickedPalm.rustle = null;
  dispatchClick(crown);
  check(palmClicks.at(-1) === true && clickedPalm.rustle && sceneryClicks === ripplesBefore + 1,
    'Il clic sulla palma si è propagato agli effetti del terreno.');

  emit('deskland:settings', { birdInteractions: 1, interactiveEffects: 0 });
  dispatchClick(gulf);
  check(pelicanClicks.length + gullClicks.length === attempts && sceneryClicks === ripplesBefore + 1,
    'Il controllo generale degli effetti non protegge tutti i clic.');

  const box = timerButton().getBoundingClientRect();
  check(box.width > 0 && box.height > 0, 'Il comando Avvia non è visibile.');
  emit('deskland:settings', { interactiveEffects: 1 });
  const button = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  setGull(button);
  dispatchClick(button);
  check(timerButton().textContent === 'Pausa' && pelicanClicks.length + gullClicks.length === attempts,
    'Il clic sul timer non ha priorità sul gabbiano.');

  emit('deskland:pause', { paused: true });
  const frozen = frames;
  dispatchClick(gulf);
  await sleep(1150);
  check(frames === frozen && animationId === 0 && sceneryClicks === ripplesBefore + 1,
    'Clic o rendering in background durante la pausa.');
  emit('deskland:pause', { paused: false });
  check(animationId !== 0 || wakeTimer !== 0, 'La ripresa non riavvia l’animazione.');
  advance();
  nextFrameAt = 0;
  lastFrameAt = 0;
  emit('alexemme:timer', { action: 'primary' });
  check(timerButton().textContent === 'Riprendi', 'Il timer non risponde al comando nativo durante il collaudo.');
  await sleep(50);

  return { urlLocale: location.protocol, reagiscono: ['pellicani', 'gabbiani', 'palme'],
    dimensioniRelative: { pellicani: pelicans[0].scale, granchi: crabs[0].scale },
    conteggiConigliVerificati: [2, 0], timerInPausa: timerLabel() };
} finally {
  context.scale = originalScale;
  context.stroke = originalStroke;
  scenery.birdActionAt = originalBirdAction;
  gullActionAt = originalGullAction;
  rustlePalm = originalRustlePalm;
  scenery.ripple = originalClickScenery;
}
