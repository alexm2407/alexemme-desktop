(() => {
  'use strict';

  const minutesPerDay = 24 * 60;
  const day = [1, 1, 1];
  // La luce cambia soprattutto la luminosità. I canali del mare restano
  // vicini, così l'acqua preserva il turchese del riferimento anche di sera.
  const phases = [
    {
      key: 'alba', start: 'dawnTime', defaultStart: 360,
      water: [0.94, 0.96, 0.96], shallows: [0.98, 0.97, 0.94],
      sand: [1.00, 0.98, 0.95], foam: [1.00, 0.99, 0.97], decor: [0.99, 0.97, 0.95],
    },
    {
      key: 'giorno', start: 'dayTime', defaultStart: 480,
      water: day, shallows: day, sand: day, foam: day, decor: day,
    },
    {
      key: 'tramonto', start: 'sunsetTime', defaultStart: 1080,
      water: [0.93, 0.925, 0.92], shallows: [0.98, 0.956, 0.923],
      sand: [1.01, 0.966, 0.926], foam: [1.00, 0.97, 0.95], decor: [0.99, 0.955, 0.925],
    },
    {
      key: 'notte', start: 'nightTime', defaultStart: 1260,
      water: [0.59, 0.66, 0.68], shallows: [0.66, 0.73, 0.75],
      sand: [0.72, 0.75, 0.77], foam: [0.73, 0.77, 0.79], decor: [0.72, 0.75, 0.77],
    },
  ];
  const channels = ['water', 'shallows', 'sand', 'foam', 'decor'];
  const modeKeys = ['auto', ...phases.map(phase => phase.key)];
  const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const timeInDay = minute => (minute + minutesPerDay) % minutesPerDay;
  const ease = value => value * value * (3 - 2 * value);

  function configuredMinute(value, fallback) {
    if (typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value)) {
      const [hour, minute] = value.split(':').map(Number);
      return hour < 24 && minute < 60 ? hour * 60 + minute : fallback;
    }
    const number = value == null ? NaN : Number(value);
    return Number.isFinite(number) ? clamp(number, 0, minutesPerDay - 1) : fallback;
  }

  function sample(settings, date = new Date()) {
    const mode = modeKeys.includes(settings.daylightMode)
      ? settings.daylightMode : modeKeys[Number(settings.daylightMode)];
    const manual = phases.find(phase => phase.key === mode);
    let before = manual;
    let after = manual;
    let blend = 1;

    if (!manual) {
      const starts = new Map();
      for (const phase of phases) {
        starts.set(configuredMinute(settings[phase.start], phase.defaultStart), phase);
      }
      const ordered = [...starts].sort(([first], [second]) => first - second);
      const minutes = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
      const upcoming = ordered.findIndex(([start]) => start > minutes);
      const currentIndex = (upcoming > 0 ? upcoming : ordered.length) - 1;
      const beforeIndex = (currentIndex + ordered.length - 1) % ordered.length;
      const afterIndex = (currentIndex + 1) % ordered.length;
      const [start, current] = ordered[currentIndex];
      const [nextStart, next] = ordered[afterIndex];
      const elapsed = timeInDay(minutes - start);
      const interval = timeInDay(nextStart - start);
      const previousInterval = timeInDay(start - ordered[beforeIndex][0]);
      const nextInterval = timeInDay(ordered[(afterIndex + 1) % ordered.length][0] - nextStart);
      const fadeIn = Math.min(35, previousInterval / 2, interval / 2);
      const fadeOut = Math.min(35, interval / 2, nextInterval / 2);

      before = after = current;
      if (fadeIn > 0 && elapsed < fadeIn) {
        before = ordered[beforeIndex][1];
        blend = ease(0.5 + elapsed / (2 * fadeIn));
      } else if (fadeOut > 0 && interval - elapsed < fadeOut) {
        after = next;
        blend = ease(0.5 - (interval - elapsed) / (2 * fadeOut));
      }
    }

    const requested = Number(settings.daylightIntensity ?? 100);
    const intensity = Number.isFinite(requested) ? clamp(requested, 0, 100) / 100 : 1;
    const weight = key => ((before.key === key ? 1 - blend : 0) + (after.key === key ? blend : 0)) * intensity;
    const lighting = {
      phase: (blend < 0.5 ? before : after).key,
      dawn: weight('alba'), day: weight('giorno'), sunset: weight('tramonto'), night: weight('notte'),
    };

    for (const channel of channels) {
      lighting[channel] = before[channel].map((first, index) => {
        const mixed = first + (after[channel][index] - first) * blend;
        return 1 + (mixed - 1) * intensity;
      });
    }
    return lighting;
  }

  window.BeachDaylight = { sample };
})();
