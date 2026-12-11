const sleep = duration => new Promise(resolve => setTimeout(resolve, duration));
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };

if (restoring) {
  const state = widgets.hostTimer('request');
  check(state.status === 'paused', 'Il timer in pausa non è stato ripristinato.');
  return { timerInPausa: state.remainingText };
}

async function sample(milliseconds) {
  const started = performance.now();
  const firstFrame = frames;
  await sleep(milliseconds);
  return Number(((frames - firstFrame) * 1000 / (performance.now() - started)).toFixed(1));
}

emit('deskland:settings', { quality: 2, workMinutes: 1 });
check(window.desklandPaused === true && suspended, 'Il test deve avviare la finestra nativa in pausa.');
emit('deskland:pause', { paused: true });
for (let retry = 0; retry < 20 && (!frames || materialImages.some(image => !image.complete)); retry++) await sleep(100);
check(canRender && frames > 0 && lighting, 'Lo sfondo coperto deve disegnare almeno il primo fotogramma.');
check(activeTime === 0 && tsunamiProgress === -1, 'Nessuna onda al caricamento dello sfondo coperto.');
check(P.tsunamiInterval === 300 && surgeStarts === 300, 'Il primo tsunami è previsto dopo cinque minuti.');
await sleep(100);
const parked = frames;
await sleep(140);
check(frames === parked && activeTime === 0, 'Lo sfondo coperto resta fermo dopo il primo fotogramma.');

function waveAt(elapsed) {
  const timestamp = performance.now();
  // Start one clear timestamp tick before the sample so the frame still
  // advances through the production scheduler's elapsed-time calculation.
  activeTime = elapsed - 0.125;
  lastFrameAt = timestamp;
  drawFrame(timestamp + 125, false);
  check(Math.abs(activeTime - elapsed) < 0.00001, 'L’orologio dell’onda segue il timestamp del fotogramma.');
  return tsunamiProgress;
}

check(waveAt(1) === -1 && waveAt(299.75) === -1, 'Lo tsunami attende tutti i cinque minuti.');
const delayedFrame = performance.now();
activeTime = 297.5;
lastFrameAt = delayedFrame;
drawFrame(delayedFrame + 2750, false);
check(Math.abs(activeTime - 300.25) < 1e-8 && Math.abs(tsunamiProgress - 0.025) < 1e-8,
  'Una WebView rallentata deve rispettare l’intervallo dello tsunami.');
check(waveAt(300) === 0 && waveAt(305) === 0.5 && waveAt(310) === -1, 'La prima onda inizia e termina alle scadenze previste.');
check(waveAt(599.75) === -1 && waveAt(600) === 0, 'Le onde successive mantengono lo stesso intervallo.');
const changeAt = activeTime;
emit('deskland:settings', { tsunamiInterval: 12 });
check(P.tsunamiInterval === 42 && surgeStarts === changeAt + 42, 'L’intervallo minimo è di 42 secondi.');
check(waveAt(changeAt + 41.75) === -1 && waveAt(changeAt + 42) === 0, 'Il nuovo intervallo decorre dalla modifica.');
activeTime = 0;
tsunamiProgress = -1;
emit('deskland:settings', { tsunamiInterval: 300 });
emit('deskland:pause', { paused: false });
check(wakeTimer !== 0 || animationId !== 0, 'La finestra nativa riavvia il rendering anche dopo un avvio in pausa.');

await sleep(450);
const standardPixels = canvas.width * canvas.height;
const standardFps = await sample(1400);
const visible = !document.hidden;
check(standardFps >= (visible ? 10 : 0.1) && standardFps <= 21.5, `Frequenza standard: ${standardFps} (visibilità ${document.visibilityState}; timer ${wakeTimer}, RAF ${animationId}, frame ${frames}, passo ${nextFrameAt})`);
check(standardPixels > 560000 && standardPixels <= 1_165_000, 'Buffer standard fuori limite.');

emit('deskland:lowPower', { enabled: true });
await sleep(450);
const reducedPixels = canvas.width * canvas.height;
const reducedFps = await sample(1400);
check(reducedFps >= (visible ? 8 : 0.1) && reducedFps <= 16.5, `Frequenza ridotta: ${reducedFps} (visibilità ${document.visibilityState})`);
check(reducedPixels <= 570000 && reducedPixels < standardPixels, 'Budget ridotto non applicato.');

emit('deskland:pause', { paused: true });
const coveredClock = activeTime;
const coveredFps = await sample(300);
check(coveredFps === 0 && activeTime === coveredClock, 'Durante la pausa restano fermi sia il renderer sia l’orologio delle onde.');
emit('deskland:pause', { paused: false });
for (let retry = 0; retry < 12 && activeTime <= coveredClock; retry++) await sleep(90);
check(activeTime > coveredClock, 'L’animazione e l’orologio delle onde ripartono alla riapertura.');
emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await sleep(100);
return { standardPixels, standardFps, reducedPixels, reducedFps, coveredFps, intervallo: 300, minimo: 42, ripresa: true, visible };
