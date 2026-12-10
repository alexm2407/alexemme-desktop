(() => {
  // By AlexEmme
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (from, to, weight) => from + (to - from) * weight;
  const smooth = (from, to, value) => {
    const weight = clamp((value - from) / (to - from), 0, 1);
    return weight * weight * (3 - 2 * weight);
  };
  const landDirections = [
    [1, 0], [0.707, 0.707], [0, 1], [-0.707, 0.707],
    [-1, 0], [-0.707, -0.707], [0, -1], [0.707, -0.707],
  ];

  function at(progress, sigma, intensity, width, height) {
    if (!(progress > 0 && progress < 1) || !(intensity > 0)) return null;
    // By AlexEmme
    // Use the crest and run-up contours from the sea shader for wildlife and scenery.
    const strength = clamp(intensity / 100, 0, 1);
    const spread = Number.isFinite(sigma) ? sigma : 85;
    const runup = clamp((48 + spread * 0.88) * mix(0.55, 1.15, strength), 34, 152);
    const offshore = Math.min(390, spread * 3.4, Math.max(155, Math.min(width, height) * 0.33) + 60 * strength);
    const crest = mix(offshore, -runup * 0.39, smooth(0.03, 0.57, progress));
    const curl = smooth(0.03, 0.27, progress) * (1 - smooth(0.48, 0.65, progress));
    const body = mix(36, 105, strength) * (0.33 + 0.67 * curl);
    const furthest = mix(8, -runup, smooth(0.40, 0.69, progress));
    const front = -mix(furthest, 13, smooth(0.69, 0.94, progress));
    return { progress, strength, runup, front, crest, body,
      warning: progress >= 0.12 && progress <= 0.71, rinse: progress >= 0.42 && progress <= 0.91 };
  }

  function coastExposed(terrain, x, y, depth = terrain(x, y)) {
    if (depth <= -112) return true;
    const slopeX = terrain(x - 9, y) - terrain(x + 9, y);
    const slopeY = terrain(x, y - 9) - terrain(x, y + 9);
    const slope = Math.hypot(slopeX, slopeY);
    if (slope <= 0.1) {
      // A saddle can have no clear gradient; keep exposed shores active there.
      const lookAhead = Math.max(20, 110 + depth);
      return landDirections.some(([dx, dy]) => terrain(x + dx * lookAhead, y + dy * lookAhead) < -42);
    }
    const lookAhead = Math.max(0, 110 + depth) / slope;
    return terrain(x + slopeX * lookAhead, y + slopeY * lookAhead) < -42;
  }

  function inland(terrain, x, y, distance, isClear) {
    let best = null;
    let bestDepth = terrain(x, y) + 0.6;
    for (const [dx, dy] of landDirections) {
      const nextX = x + dx * distance, nextY = y + dy * distance;
      if (!isClear(nextX, nextY)) continue;
      const depth = terrain(nextX, nextY);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = { x: dx, y: dy };
      }
    }
    return best;
  }

  function undertow(surge, waterDepth) {
    if (!surge || surge.progress < 0.05 || surge.progress > 0.63) return 0;
    const lip = (waterDepth - surge.crest) / Math.max(24, surge.body);
    return surge.strength * (1 - smooth(0.07, 0.83, Math.abs(lip)))
      * smooth(0.05, 0.16, surge.progress) * (1 - smooth(0.48, 0.63, surge.progress));
  }

  window.BeachSurge = { at, coastExposed, inland, undertow };
})();
