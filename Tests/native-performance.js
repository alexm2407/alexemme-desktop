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
await sleep(450);
const standardPixels = canvas.width * canvas.height;
const standardFps = await sample(1400);
check(standardFps > 0 && standardFps <= 25.5, 'Frequenza standard fuori limite.');
check(standardPixels > 560000 && standardPixels <= 1_715_000, 'Buffer standard fuori limite.');

emit('deskland:lowPower', { enabled: true });
await sleep(450);
const reducedPixels = canvas.width * canvas.height;
const reducedFps = await sample(1400);
check(reducedFps > 0 && reducedFps <= 16.5, 'Frequenza a basso consumo fuori limite.');
check(reducedPixels <= 570000 && reducedPixels < standardPixels, 'Budget ridotto non applicato.');

emit('deskland:pause', { paused: true });
const coveredFps = await sample(300);
check(coveredFps === 0, 'Il renderer continua a disegnare in pausa.');
emit('deskland:pause', { paused: false });
emit('alexemme:timer', { action: 'primary' });
emit('alexemme:timer', { action: 'primary' });
await sleep(100);
return { standardPixels, standardFps, reducedPixels, reducedFps, coveredFps };
