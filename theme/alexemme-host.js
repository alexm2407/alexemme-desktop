(() => {
  'use strict';

  if (window.alexemmeHost !== true) return;
  const channel = window.webkit?.messageHandlers?.alexemmeHost;
  addEventListener('alexemme:layout', ({detail}) => setNativeInsets(detail));
  addEventListener('alexemme:widgets', ({detail}) => {
    if (Array.isArray(detail)) setSystemWidgets(detail);
  });
  addEventListener('alexemme:press', ({detail}) => {
    if (Number.isFinite(detail?.x) && Number.isFinite(detail?.y)) prepareClick(detail.x, detail.y, detail.sequence);
  });
  addEventListener('deskland:lowPower', ({detail}) => setLowPower(detail?.enabled));
  addEventListener('alexemme:timer', ({detail}) => {
    const action = typeof detail === 'string' ? detail : detail?.action;
    if (!['primary', 'reset', 'request'].includes(action)) return;
    channel?.postMessage({type: 'timer', ...widgets.hostTimer(action)});
  });
  addEventListener('alexemme:timer-settings', () => channel?.postMessage({type: 'timerSettings'}));
  channel?.postMessage({type: 'ready'});
})();
