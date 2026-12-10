const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const allowNativeReplies = () => new Promise(resolve => setTimeout(resolve, 50));
const timer = action => {
  emit('alexemme:timer', { action });
  return widgets.hostTimer('request');
};

if (restoring) {
  const state = timer('request');
  check(state.status === 'paused' && state.remainingText === '07:00', 'Durata salvata assente al ricaricamento.');
  await allowNativeReplies();
  return { richiesteImpostazioniTimer: 0, timerInPausa: state.remainingText };
}

let timestamp = Date.now();
Date.now = () => timestamp;
emit('deskland:settings', { workMinutes: 2, interactiveEffects: 0 });
check(timer('primary').remainingText === '02:00', 'Durata di concentrazione iniziale errata.');
emit('deskland:settings', { workMinutes: 7, shortBreakMinutes: 9, longBreakMinutes: 11 });

const button = document.querySelector('[aria-label="Imposta la durata del timer"]');
check(button && !button.hidden && getComputedStyle(button).visibility === 'visible', 'Pulsante Durata assente.');
const bounds = button.getBoundingClientRect();
emit('deskland:click', { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, button: 0 });
const unchanged = timer('request');
check(unchanged.status === 'running' && unchanged.remainingText === '02:00', 'La sessione attiva è cambiata.');

for (let workSession = 1; workSession <= 4; workSession++) {
  timestamp += (workSession === 1 ? 2 : 7) * 60_000;
  const expectedBreak = workSession === 4 ? '11:00' : '09:00';
  check(timer('primary').remainingText === expectedBreak, 'La durata della pausa non corrisponde.');
  if (workSession < 4) {
    timestamp += 9 * 60_000;
    check(timer('primary').remainingText === '07:00', 'La nuova durata di concentrazione non è stata applicata.');
  }
}

check(timer('reset').remainingText === '07:00', 'Il timer azzerato non usa la nuova durata.');
timer('primary');
const paused = timer('primary');
check(paused.status === 'paused' && paused.remainingText === '07:00', 'Il timer non conserva la durata in pausa.');
await allowNativeReplies();
return { richiesteImpostazioniTimer: 1, concentrazione: paused.remainingText, pausaBreve: '09:00', pausaLunga: '11:00' };
