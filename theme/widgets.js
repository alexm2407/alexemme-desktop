/* Clock and focus timer for AlexEmme Beach. See LICENSE.txt. */
(function () {
  'use strict';

  const phases = {
    work: { title: 'Concentrazione', key: 'workMinutes', minutes: 25, max: 120 },
    short: { title: 'Pausa breve', key: 'shortBreakMinutes', minutes: 5, max: 60 },
    long: { title: 'Pausa lunga', key: 'longBreakMinutes', minutes: 15, max: 120 },
  };
  const statuses = {
    idle: 'Pronto',
    running: 'In corso',
    paused: 'In pausa',
    complete: 'Completata',
  };
  const dateFormat = new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const emptyDock = { top: 0, right: 0, bottom: 0, left: 0 };
  const query = new URLSearchParams(window.location?.search);
  const desktopWallpaper = query.has('wallpaper') && !query.has('preview') && !query.has('devPreview');

  function number(value, fallback, min, max) {
    const parsed = Number(value);
    return value == null || !Number.isFinite(parsed)
      ? fallback
      : Math.max(min, Math.min(max, parsed));
  }

  function dockInsets(width, height, settings = {}) {
    const side = Math.round(number(settings.widgetDock, 0, 0, 4));
    const size = number(settings.widgetDockSize, 72, 32, 160);
    if (side === 4) return { ...emptyDock };
    if (side) return { ...emptyDock, [['bottom', 'left', 'right'][side - 1]]: size };

    const { screen } = window;
    const hasMonitorSize = screen?.width > 0 && screen?.height > 0;
    const fillsMonitor = hasMonitorSize && Math.abs(width - screen.width) <= 4
      && Math.abs(height - screen.height) <= 4;
    if (!fillsMonitor && !desktopWallpaper) return { ...emptyDock };

    if (hasMonitorSize) {
      const lostWidth = Math.max(0, screen.width - screen.availWidth);
      const lostHeight = Math.max(0, screen.height - screen.availHeight);
      const maxInset = Math.min(200, Math.min(screen.width, screen.height) * .22);
      const screenLeft = Number.isFinite(screen.left) ? screen.left : window.screenX;
      const screenTop = Number.isFinite(screen.top) ? screen.top : window.screenY;
      const left = screen.availLeft - screenLeft;
      const top = screen.availTop - screenTop;
      const knownX = !lostWidth || (left >= -4 && left <= lostWidth + 4);
      const knownY = !lostHeight || (top >= -4 && top <= lostHeight + 4);
      if (knownX && knownY && lostWidth <= maxInset && lostHeight <= maxInset) {
        const x = number(left, 0, 0, lostWidth);
        const y = number(top, 0, 0, lostHeight);
        // The host can render the whole monitor into a differently sized viewport.
        const scaleX = fillsMonitor ? 1 : width / screen.width;
        const scaleY = fillsMonitor ? 1 : height / screen.height;
        return { top: y * scaleY, right: (lostWidth - x) * scaleX,
          bottom: (lostHeight - y) * scaleY, left: x * scaleX };
      }
    }

    // Reserve all possible Dock edges when the web view omits its geometry.
    const clearance = Math.min(size, width * .09, height * .11);
    return { top: Math.min(34, clearance), right: clearance, bottom: clearance, left: clearance };
  }

  function initialTimer() {
    return { phase: 'work', status: 'idle', completed: 0, end: null, remaining: null };
  }

  function readTimer(storage, key) {
    try {
      const saved = JSON.parse(storage.getItem(key));
      const { hasOwnProperty } = Object.prototype;
      if (!saved || saved.version !== 1 || !hasOwnProperty.call(phases, saved.phase)
          || !hasOwnProperty.call(statuses, saved.status) || !Number.isInteger(saved.completed)
          || saved.completed < 0 || saved.completed > 4) return initialTimer();
      if (saved.status === 'running' && (!Number.isFinite(saved.end) || saved.end <= 0)) {
        return initialTimer();
      }
      if (saved.status === 'paused' && (!Number.isFinite(saved.remaining)
          || saved.remaining <= 0 || saved.remaining > phases[saved.phase].max * 60_000)) {
        return initialTimer();
      }
      return {
        phase: saved.phase,
        status: saved.status,
        completed: saved.completed,
        end: saved.end,
        remaining: saved.remaining,
      };
    } catch {
      return initialTimer();
    }
  }

  function sessionStore() {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  function createTimer(getSettings, storage, key) {
    let state = storage ? readTimer(storage, key) : initialTimer();

    function save(next) {
      state = next;
      try {
        storage?.setItem(key, JSON.stringify({ version: 1, ...state }));
      } catch {
        // The timer remains usable in memory if the sandbox blocks storage.
      }
    }

    function duration(phase) {
      const { key: setting, minutes, max } = phases[phase];
      return Math.round(number(getSettings()[setting], minutes, 1, max)) * 60_000;
    }

    function reconcile(timestamp) {
      if (state.status !== 'running' || timestamp < state.end) return;
      const completed = state.phase === 'work' ? Math.min(4, state.completed + 1) : state.completed;
      save({ ...state, status: 'complete', completed, end: null, remaining: null });
    }

    function nextPhase() {
      if (state.phase !== 'work') return 'work';
      return state.completed === 4 ? 'long' : 'short';
    }

    function remaining(timestamp) {
      switch (state.status) {
        case 'running': return Math.max(0, state.end - timestamp);
        case 'paused': return state.remaining;
        case 'complete': return 0;
        default: return duration(state.phase);
      }
    }

    function primary(timestamp, displayedStatus) {
      reconcile(timestamp);
      if (displayedStatus !== state.status) return;
      if (state.status === 'running') {
        save({ ...state, status: 'paused', remaining: remaining(timestamp), end: null });
        return;
      }
      const advancing = state.status === 'complete';
      const phase = advancing ? nextPhase() : state.phase;
      const completed = advancing && state.phase === 'long' ? 0 : state.completed;
      const length = state.status === 'paused' ? state.remaining : duration(phase);
      save({ phase, status: 'running', completed, end: timestamp + length, remaining: null });
    }

    return {
      get state() { return state; },
      remaining,
      reconcile,
      nextPhase,
      primary,
      reset: () => save(initialTimer()),
    };
  }

  function updateText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function intersection(a, b) {
    return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
      * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  }

  function coords(preferred, minimum, maximum, edges) {
    const positions = [preferred, minimum, maximum];
    const stride = Math.max(36, (maximum - minimum) / 16);
    for (let point = minimum + stride; point < maximum; point += stride) positions.push(point);
    positions.push(...edges.filter(point => point >= minimum && point <= maximum)
      .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred)).slice(0, 8));
    return [...new Set(positions.map(point => Math.round(point)))];
  }

  function place(width, height, anchor, bounds, obstacles, previous) {
    const { left, top } = bounds;
    const right = Math.max(left, bounds.right - width);
    const bottom = Math.max(top, bounds.bottom - height);
    const baseX = anchor % 2 ? right : left;
    const baseY = anchor < 2 ? top : bottom;

    function overlap(box) {
      let penalty = 0;
      for (const obstacle of obstacles) penalty += intersection(box, obstacle) * obstacle.weight;
      return penalty;
    }

    if (previous && previous.x >= left && previous.x <= right
        && previous.y >= top && previous.y <= bottom) {
      const current = { ...previous, width, height };
      if (overlap(current) === 0) return current;
    }
    const preferred = { x: baseX, y: baseY, width, height };
    if (overlap(preferred) === 0) return preferred;

    const horizontalEdges = obstacles.flatMap(box => [box.x - width, box.x + box.width]);
    const verticalEdges = obstacles.flatMap(box => [box.y - height, box.y + box.height]);
    const xs = coords(baseX, left, right, horizontalEdges);
    const ys = coords(baseY, top, bottom, verticalEdges);
    let best = preferred;
    let bestPenalty = overlap(preferred);
    let bestDistance = 0;
    for (const y of ys) {
      for (const x of xs) {
        const candidate = { x, y, width, height };
        const penalty = overlap(candidate);
        const distance = (x - baseX) ** 2 + (y - baseY) ** 2;
        if (penalty < bestPenalty || (penalty === bestPenalty && distance < bestDistance)) {
          best = candidate;
          bestPenalty = penalty;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  function excludes(area, padding, weight) {
    return {
      x: area.x - padding,
      y: area.y - padding,
      width: area.width + 2 * padding,
      height: area.height + 2 * padding,
      weight,
    };
  }

  function contains(rect, x, y) {
    return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
  }

  function create({
    root,
    getSettings = () => ({}),
    nativeClicks = false,
    now = Date.now,
    clockNow = now,
    storage = sessionStore(),
    storageKey = 'alexemme-beach:timer:v1',
    onLayout = () => {},
  }) {
    const document = root.ownerDocument;
    const clock = document.createElement('section');
    clock.className = 'beach-widget beach-widget--clock';
    clock.setAttribute('aria-label', 'Orologio e data');
    clock.innerHTML = '<time class="beach-widget__time"></time><time class="beach-widget__date"></time>';

    const focus = document.createElement('section');
    focus.className = 'beach-widget beach-widget--timer';
    focus.setAttribute('aria-label', 'Timer di concentrazione');
    focus.innerHTML = `
      <div class="beach-widget__timer-heading">
        <strong></strong><span class="beach-widget__sessions"></span>
      </div>
      <time class="beach-widget__remaining"></time>
      <div class="beach-widget__status" role="status"></div>
      <div class="beach-widget__commands">
        <button type="button"></button>
        <button type="button" aria-label="Azzera il timer e le sessioni">Azzera</button>
        <button type="button" aria-label="Imposta la durata del timer">Durata…</button>
      </div>`;
    root.classList.add('beach-widgets');
    root.append(clock, focus);

    const [timeLabel, dateLabel] = clock.querySelectorAll('time');
    const [primaryButton, resetButton, settingsButton] = focus.querySelectorAll('button');
    settingsButton.hidden = window.alexemmeHost !== true;
    const commandButtons = [primaryButton, resetButton];
    if (!settingsButton.hidden) commandButtons.push(settingsButton);
    const phaseLabel = focus.querySelector('strong');
    const sessionsLabel = focus.querySelector('.beach-widget__sessions');
    const remainingLabel = focus.querySelector('time');
    const statusLabel = focus.querySelector('[role="status"]');
    const timer = createTimer(getSettings, storage, storageKey);
    const positions = [null, null];
    let geometry = { width: window.innerWidth, height: window.innerHeight, icons: [] };
    let config;
    let clockFormat;
    let lastLayout = '';
    let renderedStatus = '';
    let wakeup = 0;
    let layoutWakeup = 0;
    let suspended = false;
    let destroyed = false;

    function getRects() {
      return positions.filter(Boolean).map(rect => ({ ...rect }));
    }

    function updateLayout(keepCurrent) {
      const { width, height, icons = [] } = geometry;
      const dock = geometry.dock || dockInsets(width, height, getSettings());
      const margin = Math.min(config.margin, width * .1, height * .12);
      const bounds = {
        left: Math.round(margin + (dock.left || 0)),
        top: Math.round(margin + (dock.top || 0)),
        right: Math.round(width - margin - (dock.right || 0)),
        bottom: Math.round(height - margin - (dock.bottom || 0)),
      };
      const obstacles = icons.map(icon => excludes({
        x: icon.x,
        y: icon.y,
        width: icon.width ?? icon.w,
        height: icon.height ?? icon.h,
      }, 6, 1)).filter(icon => Number.isFinite(icon.x) && Number.isFinite(icon.y)
        && Number.isFinite(icon.width) && Number.isFinite(icon.height)
        && icon.width > 0 && icon.height > 0);

      // Place timer first so its controls keep priority over the clock.
      for (const [index, panel, anchor] of [[1, focus, config.timerAnchor], [0, clock, config.clockAnchor]]) {
        const space = bounds.right - bounds.left;
        if (panel.hidden || space < 105 || bounds.bottom - bounds.top < 56) {
          positions[index] = null;
          panel.removeAttribute('data-positioned');
          panel.removeAttribute('data-animate');
          continue;
        }
        panel.style.setProperty('--widget-space', `${space}px`);
        if (index === 0) panel.style.setProperty('--clock-time-size', `${Math.min(.343 * config.size, space / 6.75)}px`);
        const rect = place(panel.offsetWidth, panel.offsetHeight, anchor,
          bounds, obstacles, keepCurrent ? positions[index] : null);
        const coversTimer = index === 0 && positions[1] && intersection(rect, positions[1]) > 0;
        if (rect.height > bounds.bottom - bounds.top || coversTimer) {
          positions[index] = null;
          panel.removeAttribute('data-positioned');
          panel.removeAttribute('data-animate');
          continue;
        }
        panel.toggleAttribute('data-animate', Boolean(positions[index]));
        panel.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
        panel.setAttribute('data-positioned', '');
        positions[index] = rect;
        obstacles.push(excludes(rect, 9, 5));
      }
      const signature = JSON.stringify(positions);
      if (lastLayout !== signature) {
        lastLayout = signature;
        onLayout(getRects());
      }
    }

    function labels(timestamp) {
      const current = timer.state;
      const seconds = Math.ceil(timer.remaining(timestamp) / 1000);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
      const finalSeconds = String(seconds % 60).padStart(2, '0');
      const nextPhase = phases[timer.nextPhase()].title.toLocaleLowerCase('it-IT');
      return {
        seconds,
        remainingText: `${minutes}:${finalSeconds}`,
        phase: phases[current.phase].title,
        status: current.status,
        action: {
          idle: 'Avvia',
          running: 'Pausa',
          paused: 'Riprendi',
          complete: `Avvia ${nextPhase}`,
        }[current.status],
      };
    }

    function hostTimer(action) {
      const timestamp = now();
      timer.reconcile(timestamp);
      if (action === 'primary') timer.primary(timestamp, timer.state.status);
      if (action === 'reset') timer.reset();
      if (action === 'primary' || action === 'reset') render();
      return labels(timestamp);
    }

    function render() {
      clearTimeout(wakeup);
      if (destroyed || suspended) return;
      const timestamp = now();
      timer.reconcile(timestamp);
      const { state } = timer;
      let nextUpdate = Infinity;

      if (!clock.hidden) {
        const date = new Date(clockNow());
        updateText(timeLabel, clockFormat.format(date));
        updateText(dateLabel, dateFormat.format(date));
        const period = config.seconds ? 1000 : 60_000;
        nextUpdate = period - timestamp % period;
      }

      const duration = timer.remaining(timestamp);
      if (!focus.hidden) {
        const current = labels(timestamp);
        updateText(phaseLabel, current.phase);
        updateText(sessionsLabel, `${state.completed}/4 sessioni`);
        updateText(remainingLabel, current.remainingText);
        remainingLabel.dateTime = `PT${current.seconds}S`;
        updateText(statusLabel, statuses[state.status]);
        focus.toggleAttribute('data-complete', state.status === 'complete');
        renderedStatus = state.status;
        updateText(primaryButton, current.action);
      }

      if (state.status === 'running') {
        const delay = focus.hidden ? duration : (duration % 1000 || 1000);
        nextUpdate = Math.min(nextUpdate, delay);
      }
      if (Number.isFinite(nextUpdate)) {
        wakeup = setTimeout(render, Math.max(40, Math.min(2_147_483_647, nextUpdate)));
      }
    }

    function refresh() {
      if (destroyed) return;
      const settings = getSettings();
      const oldConfig = config;
      config = {
        clockVisible: settings.clockVisible !== 1,
        timerVisible: settings.timerVisible !== 1,
        twelveHours: settings.clockFormat === 1,
        seconds: settings.clockSeconds === 1,
        size: number(settings.clockSize, 100, 65, 145),
        clockAnchor: Math.round(number(settings.clockAnchor, 0, 0, 3)),
        timerAnchor: Math.round(number(settings.timerAnchor, 2, 0, 3)),
        margin: number(settings.widgetMargin, 24, 8, 96),
        dock: settings.widgetDock,
        dockSize: settings.widgetDockSize,
      };
      clock.hidden = !config.clockVisible;
      focus.hidden = !config.timerVisible;
      if (!oldConfig || oldConfig.seconds !== config.seconds || oldConfig.twelveHours !== config.twelveHours) {
        clockFormat = new Intl.DateTimeFormat('it-IT', {
          hour: '2-digit',
          minute: '2-digit',
          ...(config.seconds ? { second: '2-digit' } : {}),
          hourCycle: config.twelveHours ? 'h12' : 'h23',
        });
      }
      if (!oldConfig || oldConfig.size !== config.size) clock.style.fontSize = `${config.size}%`;
      render();
      if (JSON.stringify(oldConfig) !== JSON.stringify(config)) updateLayout(false);
    }

    function setLayout(next) {
      if (destroyed) return;
      clearTimeout(layoutWakeup);
      const resized = geometry.width !== next.width || geometry.height !== next.height
        || JSON.stringify(geometry.dock) !== JSON.stringify(next.dock);
      geometry = next;
      if (resized) updateLayout(false);
      else layoutWakeup = setTimeout(() => updateLayout(true), 120);
    }

    function setSuspended(value) {
      if (destroyed || suspended === Boolean(value)) return;
      suspended = Boolean(value);
      render();
    }

    function activate(button) {
      if (destroyed || suspended) return;
      if (button === settingsButton) {
        window.dispatchEvent(new CustomEvent('alexemme:timer-settings'));
        return;
      }
      if (button === primaryButton) timer.primary(now(), renderedStatus);
      if (button === resetButton) timer.reset();
      render();
    }

    function click(x, y) {
      if (destroyed || suspended) return false;
      if (positions[1] && contains(focus.getBoundingClientRect(), x, y)) {
        const button = commandButtons.find(candidate => contains(candidate.getBoundingClientRect(), x, y));
        if (button) activate(button);
        return true;
      }
      return Boolean(positions[0] && contains(clock.getBoundingClientRect(), x, y));
    }

    function handleDomClick(event) {
      const keyboard = event.isTrusted && event.detail === 0;
      if (!nativeClicks && !keyboard) return;
      const button = event.target.closest('button');
      if (commandButtons.includes(button)) {
        event.stopPropagation();
        activate(button);
      }
    }
    focus.addEventListener('click', handleDomClick);
    refresh();

    return {
      click,
      hostTimer,
      getRects,
      refresh,
      setLayout,
      setSuspended,
      destroy() {
        destroyed = true;
        clearTimeout(wakeup);
        clearTimeout(layoutWakeup);
        focus.removeEventListener('click', handleDomClick);
        clock.remove();
        focus.remove();
      },
    };
  }

  window.BeachWidgets = { create, dockInsets };
})();
