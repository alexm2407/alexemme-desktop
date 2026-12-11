(() => {
  'use strict';

  const tau = Math.PI * 2;
  const turns = [0, -0.5, 0.5, -1, 1, -1.65, 1.65, Math.PI];
  const raySpans = [89, 62];
  const rayCheckpoints = Array.from({ length: 11 }, (_, i) => (i + 1) / 12);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const smooth = (from, to, value) => {
    const t = clamp((value - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const difference = (target, heading) => Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
  const range = (random, min, max) => min + random() * (max - min);

  const sharkBody = new Path2D('M26 0C24-3 15-5 5-5L-2-10Q-6-10-7-5Q-13-4-20-2L-20 2Q-13 4-7 5Q-5 10 0 9L5 5C16 5 25 3 26 0Z');
  const sharkTail = new Path2D('M-16-2Q-20-3-26-8Q-28-9-27-6L-23 0L-27 6Q-28 9-25 8Q-21 4-16 2Z');
  const sharkFin = new Path2D('M-7 2Q-4 0 0-5Q3-8 4-5Q4-1 7 1Z');
  const finWake = new Path2D('M5 1Q-1 4-17 3M5 2Q-1 5-13 5');
  const rayWing = new Path2D('M10 0Q4-2-4-13Q-7-14-10-8Q-12-5-7 0Z');
  const rayBack = new Path2D('M12 0Q5-4-4-3Q-7-2-9-1Q-17-2-24 0Q-25 1-23 1L-9 1Q-4 3 2 3Q9 3 12 0Z');
  const fishBack = new Path2D('M7 0Q5-3 1-3Q-2-3-5-1L-8-3L-7 0L-8 3L-5 1Q-2 4 3 3Q6 2 7 0Z');
  const fishBelly = new Path2D('M-4 1Q2 2 6 0Q5 3 1 3Q-2 3-4 1Z');
  const fishShine = new Path2D('M-1-2Q2-3 5-1L1-1Z');

  function fill(ctx, path, color) {
    ctx.fillStyle = color;
    ctx.fill(path);
  }

  function ellipse(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  }

  function drawShark(ctx, item, time, brightness) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.heading);
    ctx.scale(item.size, item.size);
    if (item.body > 0.035) {
      ctx.globalAlpha = item.body * brightness;
      fill(ctx, sharkBody, '#163e48');
      ctx.save();
      ctx.translate(-18, 0);
      ctx.rotate(Math.sin(time * 4.1 + item.phase) * 0.13);
      ctx.translate(18, 0);
      fill(ctx, sharkTail, '#163e48');
      ctx.restore();
    }
    if (item.fin > 0.035) {
      ctx.globalAlpha = item.fin * brightness * 0.52;
      ctx.strokeStyle = '#b5e1db';
      ctx.lineWidth = 0.85;
      ctx.stroke(finWake);
      ctx.globalAlpha = item.fin * brightness;
      fill(ctx, sharkFin, '#283d43');
    }
    ctx.restore();
  }

  function drawRay(ctx, item, time, brightness) {
    const flap = Math.sin(time * (item.startled ? 7.5 : 4.2) + item.phase) * 0.22;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.heading);
    ctx.scale(item.size, item.size);
    ctx.globalAlpha = item.opacity * brightness;
    ctx.save();
    ctx.scale(1, 0.86 + flap);
    fill(ctx, rayWing, '#223f46');
    ctx.restore();
    ctx.save();
    ctx.scale(1, -0.86 + flap);
    fill(ctx, rayWing, '#2b5051');
    ctx.restore();
    fill(ctx, rayBack, '#223f46');
    ctx.restore();
  }

  function splash(ctx, x, y, age, brightness) {
    if (age < 0 || age > 0.58) return;
    const fade = 1 - age / 0.58;
    ctx.globalAlpha = brightness * fade * 0.62;
    ctx.strokeStyle = '#c9eee4';
    ctx.lineWidth = 0.9;
    ellipse(ctx, x, y, 2.5 + 13 * age, 1.2 + 5.2 * age);
    ctx.stroke();
    if (age >= 0.22) return;
    ctx.fillStyle = '#d7eee3';
    for (let index = -1; index <= 1; index++) {
      ellipse(ctx, x + index * (2 + 14 * age), y - 22 * age + index * index * 1.7, 0.8, 0.8);
      ctx.fill();
    }
  }

  function drawFish(ctx, item, brightness) {
    ctx.save();
    splash(ctx, item.startX, item.startY, item.age, brightness * 0.72);
    if (item.age < item.duration) {
      const p = item.age / item.duration;
      ctx.globalAlpha = brightness * smooth(0, 0.13, p) * (1 - smooth(0.86, 1, p));
      ctx.translate(item.x, item.jumpY);
      ctx.rotate(item.heading);
      fill(ctx, fishBack, item.warm ? '#517f86' : '#3f727f');
      fill(ctx, fishBelly, item.warm ? '#e5c080' : '#c2d7cb');
      fill(ctx, fishShine, '#eef0d3');
    } else {
      splash(ctx, item.endX, item.endY, item.age - item.duration, brightness);
    }
    ctx.restore();
  }

  function waveNear(surge, depth) {
    return surge && surge.warning && Math.abs(depth - surge.crest) < surge.body * 0.95;
  }

  // By AlexEmme
  function rayCoordinate(start, control, end, p) {
    const q = 1 - p;
    return q * q * start + 2 * p * q * control + p * p * end;
  }

  function intersectsBody(item, x, y, radiusX, radiusY) {
    const dx = x - item.x, dy = y - (item.jumpY ?? item.y);
    if (Math.abs(dx) > radiusX || Math.abs(dy) > radiusX) return false;
    const forward = Math.cos(item.heading), right = Math.sin(item.heading);
    const along = (dx * forward + dy * right) / radiusX;
    const across = (dy * forward - dx * right) / radiusY;
    return along * along + across * across <= 1;
  }

  function create(depthAt, isClear, random = Math.random) {
    let width = 0, height = 0, time = 0;
    let sharks = [], ray = null, fish = null;
    let nextShark = 1.7, nextRay = 0.55, nextFish = 2.7;
    let interactionEnabled = true;

    function layout(newWidth, newHeight) {
      width = newWidth;
      height = newHeight;
    }

    function clear(x, y, margin) {
      return x >= margin && y >= margin && x <= width - margin && y <= height - margin && isClear(x, y, margin);
    }

    function water(x, y, margin, minimum) {
      return clear(x, y, margin) && depthAt(x, y) >= minimum;
    }

    function buildShark() {
      for (let tries = 0; tries < 17; tries++) {
        const x = range(random, 38, width - 38), y = range(random, 38, height - 38);
        if (!water(x, y, 32, 58) || sharks.some(other => Math.hypot(x - other.x, y - other.y) < 110)) continue;
        const heading = range(random, 0, tau);
        return {
          x, y, heading, target: heading, nextTurn: time,
          size: range(random, 0.78, 1.04), speed: range(random, 20, 28), phase: range(random, 0, tau),
          bank: range(random, -0.16, 0.16), surface: time + range(random, 0.7, 2.1),
          leave: time + range(random, 38, 59), dive: -Infinity, body: 0, fin: 0, wake: 0,
        };
      }
      return null;
    }

    function steerShark(item) {
      const heading = item.heading + item.bank + Math.sin(time * 0.77 + item.phase) * 0.32;
      for (const turn of turns) {
        const target = heading + turn;
        const dx = Math.cos(target), dy = Math.sin(target);
        if (water(item.x + dx * 44, item.y + dy * 44, 26, 47) &&
            water(item.x + dx * 20, item.y + dy * 20, 26, 42)) {
          item.target = target;
          return;
        }
      }
      item.target = item.heading + 1.5;
    }

    function stepShark(item, dt, motion, surge) {
      if (time >= item.nextTurn) {
        steerShark(item);
        item.nextTurn = time + 0.43;
      }
      const sinceDive = time - item.dive;
      const turn = difference(item.target, item.heading);
      item.heading += clamp(turn, -dt * 2.6, dt * 2.6);
      const stride = dt * motion * item.speed * (Math.max(0.35, Math.cos(turn)) + 0.67 * (1 - smooth(0, 1.1, sinceDive)));
      const x = item.x + Math.cos(item.heading) * stride, y = item.y + Math.sin(item.heading) * stride;
      if (water(x, y, 28, 41)) {
        item.x = x;
        item.y = y;
      } else {
        item.nextTurn = time;
      }
      if ((item.dive >= item.surface && sinceDive > 0.48) || time - item.surface > 4.7) {
        item.surface = time + range(random, 7, 14);
      }
      const age = time - item.surface;
      const depth = depthAt(item.x, item.y);
      const horizon = waveNear(surge, depth) || depth < 40 || !clear(item.x, item.y, 26) ? 0 : 1;
      item.wake += (horizon - item.wake) * Math.min(1, dt * 5);
      const diveFade = item.dive >= item.surface ? 1 - smooth(0, 0.48, sinceDive) : 1;
      const visible = diveFade * item.wake * (1 - smooth(item.leave - 4, item.leave, time));
      item.body = visible * 0.45 * smooth(0, 1.05, age) * (1 - smooth(1.65, 2.75, age));
      item.fin = visible * 0.94 * smooth(0.85, 1.73, age) * (1 - smooth(3.0, 4.13, age));
    }

    function buildRay() {
      // Trace a curved pass whose middle follows the bank and whose ends lie in deeper water.
      for (let tries = 0; tries < 38; tries++) {
        const x = range(random, 28, width - 28), y = range(random, 28, height - 28);
        if (!clear(x, y, 22)) continue;
        const depth = depthAt(x, y);
        if (depth < 24 || depth > 39) continue;
        const dx = depthAt(x + 6, y) - depthAt(x - 6, y), dy = depthAt(x, y + 6) - depthAt(x, y - 6);
        const slope = Math.hypot(dx, dy);
        if (slope < 3) continue;
        const nx = dx / slope, ny = dy / slope, side = random() < 0.5 ? -1 : 1;
        for (const span of raySpans) {
          const sideways = span * side * 0.84;
          const startX = x + nx * span - ny * sideways, startY = y + ny * span + nx * sideways;
          const endX = x + nx * span + ny * sideways, endY = y + ny * span - nx * sideways;
          if (!water(startX, startY, 24, 66) || !water(endX, endY, 24, 66)) continue;
          const controlX = x - nx * span, controlY = y - ny * span;
          const pathClear = rayCheckpoints.every(p => water(
            rayCoordinate(startX, controlX, endX, p), rayCoordinate(startY, controlY, endY, p), 24, 22,
          ));
          if (!pathClear) continue;
          return { x: startX, y: startY, startX, startY, controlX, controlY, endX, endY,
            size: range(random, 0.72, 0.92), duration: span * range(random, 0.168, 0.202), phase: range(random, 0, tau),
            heading: Math.atan2(controlY - startY, controlX - startX), direction: 1, progress: 0,
            opacity: 0, startle: -Infinity, startled: false };
        }
      }
      return null;
    }

    function stepRay(item, dt, motion, surge) {
      const sinceStartle = time - item.startle;
      item.startled = sinceStartle < 1.5;
      const haste = 1 + 1.45 * (1 - smooth(0.4, 2.4, sinceStartle));
      item.progress = clamp(item.progress + item.direction * dt * motion * haste / item.duration, 0, 1);
      const p = item.progress, q = 1 - p;
      item.x = rayCoordinate(item.startX, item.controlX, item.endX, p);
      item.y = rayCoordinate(item.startY, item.controlY, item.endY, p);
      const velocityX = q * (item.controlX - item.startX) + p * (item.endX - item.controlX);
      const velocityY = q * (item.controlY - item.startY) + p * (item.endY - item.controlY);
      const target = Math.atan2(item.direction * velocityY, item.direction * velocityX);
      const turn = difference(target, item.heading);
      item.heading += clamp(turn, -dt * 6.1, dt * 6.1);
      const depth = depthAt(item.x, item.y);
      if (depth < 20 || !clear(item.x, item.y, 23)) return false;
      const alpha = waveNear(surge, depth) ? 0 : 0.60 * (1 - smooth(26, 68, depth));
      item.opacity += (alpha - item.opacity) * Math.min(1, dt * 5);
      return p > 0 && p < 1;
    }

    function buildFish(surge) {
      for (let tries = 0; tries < 18; tries++) {
        const startX = range(random, 30, width - 30), startY = range(random, 42, height - 30);
        const angle = range(random, 0, tau), distance = range(random, 27, 44), jumpHeight = range(random, 14, 23);
        const endX = startX + Math.cos(angle) * distance, endY = startY + Math.sin(angle) * distance;
        if (!water(startX, startY, 16, 36) || !water(endX, endY, 16, 36) ||
            !water((startX + endX) / 2, (startY + endY) / 2 - jumpHeight, 14, 27) ||
            waveNear(surge, depthAt(startX, startY))) continue;
        return { x: startX, y: startY, jumpY: startY, startX, startY, endX, endY, height: jumpHeight,
          duration: range(random, 0.70, 0.99), heading: angle, age: 0, warm: random() > 0.44, startle: -Infinity };
      }
      return null;
    }

    function stepFish(item, dt, motion) {
      const kick = 1 - smooth(0, 0.33, time - item.startle);
      item.age += dt * motion * (1 + kick * 0.67);
      const p = clamp(item.age / item.duration, 0, 1);
      const dx = item.endX - item.startX, dy = item.endY - item.startY;
      item.x = item.startX + dx * p;
      item.y = item.startY + dy * p;
      item.jumpY = item.y - 4 * item.height * p * (1 - p);
      item.heading = Math.atan2(dy - 4 * item.height * (1 - 2 * p), dx) + kick * 0.23 * (dx > 0 ? 1 : -1);
      return item.age < item.duration + 0.58 && water(item.x, item.y, 15, 28) && clear(item.x, item.jumpY, 11);
    }

    function step(now, delta, settings, surge) {
      interactionEnabled = Number(settings.interactiveEffects ?? 1) !== 0;
      if (width < 125 || height < 105 || delta <= 0) return;
      time = now;
      const dt = Math.min(0.12, delta), motion = clamp(Number(settings.originalMotion) || 1, 0.6, 1.35);
      const maxSharks = width * height > 785000 && Number(settings.quality ?? 1) > 0 ? 2 : 1;
      if (sharks.length > maxSharks) sharks.length = maxSharks;
      for (let index = sharks.length - 1; index >= 0; index--) {
        const item = sharks[index];
        if (time >= item.leave || !clear(item.x, item.y, 20) || depthAt(item.x, item.y) < 24) sharks.splice(index, 1);
        else stepShark(item, dt, motion, surge);
      }
      if (sharks.length < maxSharks && time >= nextShark) {
        const item = buildShark();
        if (item) sharks.push(item);
        nextShark = time + (item ? range(random, 8, 14) : range(random, 1.3, 2.2));
      }
      if (ray && !stepRay(ray, dt, motion, surge)) {
        ray = null;
        nextRay = time + range(random, 5, 10);
      }
      if (!ray && time >= nextRay && width > 185 && height > 150 && !surge?.warning) {
        ray = buildRay();
        nextRay = time + range(random, 2.7, 4.4);
      }
      if (fish && !stepFish(fish, dt, motion)) fish = null;
      if (!fish && time >= nextFish && !surge?.warning) {
        fish = buildFish(surge);
        nextFish = time + range(random, 3.8, 7.7);
      }
    }

    function draw(ctx, lighting, brightness) {
      if (width < 125 || height < 105) return false;
      const light = brightness * (1 - (lighting?.night ?? 0) * 0.25);
      let painted = false;
      for (const item of sharks) {
        if (item.body < 0.035 && item.fin < 0.035) continue;
        drawShark(ctx, item, time, light);
        painted = true;
      }
      if (ray && ray.opacity >= 0.035) {
        drawRay(ctx, ray, time, light);
        painted = true;
      }
      if (fish) {
        drawFish(ctx, fish, light);
        painted = true;
      }
      return painted;
    }

    function actionAt(x, y) {
      if (!interactionEnabled || !clear(x, y, 0)) return null;
      if (fish && fish.age > fish.duration * 0.10 && fish.age < fish.duration * 0.94 && intersectsBody(fish, x, y, 10, 5)) {
        const item = fish;
        return () => {
          if (fish !== item || !interactionEnabled) return false;
          item.startle = time;
          return true;
        };
      }
      if (ray?.opacity > 0.15 && intersectsBody(ray, x, y, 21, 12)) {
        const item = ray;
        return () => {
          if (ray !== item || !interactionEnabled) return false;
          item.startle = time;
          item.direction = item.progress < 0.5 ? -1 : 1;
          return true;
        };
      }
      for (const item of sharks) {
        const hit = item.body > 0.14 ? intersectsBody(item, x, y, 26 * item.size, 11 * item.size)
          : item.fin > 0.19 && intersectsBody(item, x, y, 12 * item.size, 8 * item.size);
        if (hit) return () => {
          if (!sharks.includes(item) || !interactionEnabled) return false;
          item.dive = time;
          item.target = item.heading + (random() < 0.5 ? -0.68 : 0.68);
          item.nextTurn = time + 0.54;
          return true;
        };
      }
      return null;
    }

    return { layout, step, draw, actionAt };
  }

  window.BeachMarine = { create };
})();
