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

  const routeStep = 14;
  const drySand = 9;
  const shorePause = 0.8;

  function coastalRoute(x, y, terrain, isClear, target, initialDepth = terrain(x, y)) {
    const start = { x, y, depth: initialDepth, distance: 0, column: 0, row: 0, score: 0, previous: null };
    const pending = [start];
    const visited = new Map([[0, start]]);
    for (let checks = 0; pending.length && checks < 460; checks++) {
      let next = 0;
      for (let index = 1; index < pending.length; index++) {
        if (pending[index].score < pending[next].score) next = index;
      }
      const point = pending.splice(next, 1)[0];
      if (visited.get(point.column * 256 + point.row) !== point) continue;
      if (point.depth >= target) {
        const path = [];
        for (let end = point; end.previous; end = end.previous) path.push({ x: end.x, y: end.y });
        return { points: path.reverse(), length: point.distance };
      }
      // Ascend toward an exposed shore, with room to detour around Finder icons and headlands.
      for (const [dx, dy] of landDirections) {
        const horizontal = Math.sign(dx), vertical = Math.sign(dy);
        const column = point.column + horizontal, row = point.row + vertical;
        const id = column * 256 + row;
        const nextX = x + column * routeStep, nextY = y + row * routeStep;
        const distance = point.distance + routeStep * (horizontal && vertical ? Math.SQRT2 : 1);
        if (distance > 610 || (visited.get(id)?.distance ?? Infinity) <= distance) continue;
        if (!isClear(nextX, nextY) || !isClear((point.x + nextX) / 2, (point.y + nextY) / 2)) continue;
        const depth = terrain(nextX, nextY);
        if (!Number.isFinite(depth) || depth < initialDepth - 37 || depth < point.depth - 18) continue;
        const candidate = { x: nextX, y: nextY, distance, column, row, depth, previous: point,
          score: distance + Math.max(0, target - depth) * 1.78 };
        visited.set(id, candidate);
        pending.push(candidate);
      }
    }
    return null;
  }

  function intercepts(surge, depth) {
    return surge != null && surge.progress >= 0.10 && surge.progress <= 0.60
      && depth <= 0 && undertow(surge, -depth) >= surge.strength * 0.24;
  }

  function capture(surge, x, y, terrain, isClear, returnDepth = -35) {
    if (!surge) return null;
    const depth = terrain(x, y);
    if (!intercepts(surge, depth) || !isClear(x, y) || !coastExposed(terrain, x, y, depth)) return null;
    const path = coastalRoute(x, y, terrain, isClear, drySand, depth);
    if (!path?.points.length) return null;
    const first = path.points[0];
    const heading = Math.atan2(first.y - y, first.x - x);
    const speed = clamp(path.length / Math.max(1.2, (0.66 - surge.progress) * 10) * 1.14, 33, 155);
    return { x, y, heading, lean: 0, opacity: 1, elapsed: 0, speed, path: path.points,
      step: 0, retryAt: 0, resting: null, landed: false, done: false, returning: false,
      returnDepth, trail: [{ x, y }] };
  }

  function settle(drift, terrain) {
    drift.landed = terrain(drift.x, drift.y) >= 3;
    drift.resting = 0;
  }

  function carry(drift, surge, delta, terrain, isClear) {
    if (drift.done || delta <= 0) return;
    drift.elapsed += delta;
    const takeoff = terrain(drift.x, drift.y);
    if (!drift.returning && drift.resting != null) {
      drift.resting += delta;
      drift.lean *= Math.max(0, 1 - delta * 2.8);
      if (drift.resting < shorePause || (surge && surge.progress < 0.73)) return;
      drift.returning = true;
      drift.path = drift.trail.slice().reverse();
      drift.step = 0;
      drift.retryAt = 0;
    }

    const x = drift.x, y = drift.y;
    let point = drift.path[drift.step];
    const blocked = point && (!isClear(point.x, point.y) || !isClear((point.x + x) / 2, (point.y + y) / 2));
    if (!point || blocked) {
      if (drift.returning && takeoff <= drift.returnDepth && (!point || blocked)) {
        drift.done = true;
        return;
      }
      if (drift.elapsed < drift.retryAt) return;
      const replacement = drift.returning
        ? coastalRoute(x, y, (px, py) => -terrain(px, py), isClear, -drift.returnDepth)
        : terrain(x, y) < drySand ? coastalRoute(x, y, terrain, isClear, drySand) : null;
      drift.path = replacement?.points ?? [];
      drift.step = 0;
      point = drift.path[0];
      drift.retryAt = drift.elapsed + 0.9;
    }
    if (!point || (!drift.returning && drift.elapsed > 10)) {
      if (!drift.returning) settle(drift, terrain);
      return;
    }

    const dx = point.x - x, dy = point.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.001) {
      drift.step++;
      return;
    }
    const target = Math.atan2(dy, dx);
    const turn = Math.atan2(Math.sin(target - drift.heading), Math.cos(target - drift.heading));
    drift.heading += clamp(turn, -delta * 4.4, delta * 4.4);
    const lean = Math.sin(drift.elapsed * 6.4) * (drift.returning ? 0.08 : 0.19) + clamp(turn * 0.12, -0.18, 0.18);
    drift.lean += (lean - drift.lean) * Math.min(1, delta * 7);
    // Let the bow turn into the flow before advancing. Across waypoints the
    // motion accelerates only once the hull points close to its travel vector.
    const alignment = smooth(0.39, 0.93, Math.cos(target - drift.heading));
    const last = drift.step === drift.path.length - 1;
    const momentum = last ? mix(0.39, 1, smooth(0, routeStep, distance)) : 1;
    const speed = drift.returning ? clamp(drift.speed * 0.62, 33, 82) : drift.speed;
    const movement = Math.min(distance, delta * speed * momentum * alignment);
    const weight = movement / distance;
    const nextX = mix(x, point.x, weight), nextY = mix(y, point.y, weight);
    if (!isClear(nextX, nextY)) {
      // If the shore changed during motion, replan from the current position.
      drift.path = [];
      return;
    }
    if (!drift.returning && surge && surge.progress < 0.69
        && terrain(nextX, nextY) > Math.max(2, surge.front + 8)) return;
    drift.x = nextX;
    drift.y = nextY;
    if (movement < distance - 0.001) return;
    drift.step++;
    if (drift.returning) {
      if (last && terrain(nextX, nextY) <= drift.returnDepth) drift.done = true;
    } else {
      drift.trail.push({ x: nextX, y: nextY });
      if (last && terrain(nextX, nextY) >= 3) settle(drift, terrain);
    }
  }

  window.BeachSurge = { at, coastExposed, inland, undertow, intercepts, capture, carry };
})();
