(() => {
  'use strict';

  if (window.alexemmeHost !== true) return;
  const channel = window.webkit?.messageHandlers?.alexemmeHost;
  addEventListener('alexemme:layout', ({detail}) => setNativeInsets(detail));
  addEventListener('deskland:lowPower', ({detail}) => setLowPower(detail?.enabled));
  addEventListener('alexemme:timer', ({detail}) => {
    const action = typeof detail === 'string' ? detail : detail?.action;
    if (!['primary', 'reset', 'request'].includes(action)) return;
    channel?.postMessage({type: 'timer', ...widgets.hostTimer(action)});
  });
  addEventListener('alexemme:timer-settings', () => channel?.postMessage({type: 'timerSettings'}));
  channel?.postMessage({type: 'ready'});
})();
