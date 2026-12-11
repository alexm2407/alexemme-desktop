const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const timerLabel = () => document.querySelector('.beach-widget__remaining').textContent;
const timerButton = () => document.querySelector('.beach-widget__commands button').textContent;

if (restoring) {
  emit('alexemme:timer', { action: 'request' });
  check(timerButton() === 'Riprendi', 'La nuova WebView non ha ripristinato il timer in pausa.');
  const saved = JSON.parse(window.alexemmeTimerSaved);
  const seconds = Math.ceil(saved.remaining / 1000);
  const expected = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  check(timerLabel() === expected, 'La durata ripristinata dal canale nativo non corrisponde.');
  await sleep(50);
  return { timerRipristinato: expected, urlLocale: location.protocol };
}

emit('deskland:settings', { seed: 872, leccamuffo: 1, daylightMode: 2, workMinutes: 1 });
emit('alexemme:layout', { top: 24, right: 0, bottom: 0, left: 80 });
for (let retry = 0; retry < 10 && !beachPalmImages.every(image => image.complete); retry++) await sleep(100);
let stamp = Math.max(performance.now(), nextFrameAt, layoutDue);
// A test window can be throttled when inactive. Draw bounded frames through the real WebKit Canvas.
function advance() {
  cancelAnimationFrame(animationId);
  stamp += 35;
  frame(stamp);
}
for (let step = 0; step < 90 && (needsCoast || needsLayout || curMix < 1); step++) advance();
check(!needsCoast && !needsLayout && curMix === 1, 'La configurazione del terreno non si è stabilizzata.');
// Only compare points drawn on the same shoreline used by the assertions below.
nativeSmokeDraws.length = 0;
for (let step = 0; step < 45 && nativeSmokeDraws.length < 30; step++) advance();
nextFrameAt = 0;
lastFrameAt = 0;
check(canRender && frames > 5, JSON.stringify({
  verifica: 'Avvio WebGL',
  canRender, frames, suspended, errors: nativeSmokeErrors,
  status: document.querySelector('#graphic-status')?.textContent,
  url: location.href,
}));
check(!nativeSmokeErrors.length, nativeSmokeErrors.join('; '));
check(beachPalmImages.every(image => image.naturalWidth > 0) && beachPalmsScene?.atlas,
  'Le palme non sono state composte nella texture WebGL.');
check(nativeSmokeDraws.length > 8, 'Leccamuffo non è stato disegnato nella vista reale.');
const rabbit = [...nativeSmokeDraws];
check(new Set(rabbit.map(point => point.frame)).size >= 3, 'La corsa non usa più fotogrammi.');
check(rabbit.every(point => Math.abs(point.width / point.height - 40 / 46) < 0.0001),
  'Le proporzioni del coniglio sono cambiate.');
check(rabbit.every(point => point.x > 94 && curS(point.x, point.y) < -42),
  'Il coniglio incontra il Dock o la riva.');

emit('alexemme:timer', { action: 'request' });
check(timerLabel() === '01:00' && timerButton() === 'Avvia', 'Impostazione nativa del timer ignorata.');
emit('alexemme:timer', { action: 'primary' });
check(timerButton() === 'Pausa', 'Il menu nativo non ha avviato il timer.');
emit('deskland:pause', { paused: true });
const frozen = frames;
await sleep(1450);
check(frames === frozen && animationId === 0 && wakeTimer === 0, 'La pausa nativa ha lasciato attivo il rendering.');
emit('deskland:pause', { paused: false });
check(animationId !== 0 || wakeTimer !== 0, 'La ripresa non ha pianificato un fotogramma.');
for (let retry = 0; retry < 20 && frames === frozen; retry++) await sleep(100);
check(frames > frozen, 'Il rendering non è ripreso.');
check(Number(timerLabel().slice(-2)) > 0 && timerLabel() !== '01:00',
  'Il tempo trascorso durante la sospensione non è stato contabilizzato.');
emit('alexemme:timer', { action: 'primary' });
check(timerButton() === 'Riprendi', 'Il menu nativo non ha messo in pausa il timer.');
await sleep(50);

return { urlLocale: location.protocol, fotogrammi: frames,
  corse: rabbit.length, dimensioni: [rabbit[0].width, rabbit[0].height],
  timerInPausa: timerLabel() };
