(() => {
  'use strict';

  const tau = 2 * Math.PI;
  const type = { type: 'alligator', radius: 8 };
  const maxActors = 2;
  const safeDistance = 16;
  const steering = [0, 0.48, -0.48, 0.94, -0.94, 1.45, -1.45, 2.12, -2.12];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const smooth = value => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function ellipse(ctx, color, x, y, rx, ry) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, tau);
    ctx.fill();
  }

  function draw(ctx, palette, item, time) {
    const back = palette.alligatorBack;
    const hide = palette.alligatorHide;
    const belly = palette.alligatorBelly;
    const edge = palette.alligatorEdge;
    const water = item.inWater;
    const swim = Math.sin(item.gait) * (water ? 1.5 : 0.75);
    const blink = (time - (item.blinkAt ?? -10) < 0.19) || (time * 0.17 + item.variant) % 1 < 0.026;
    ctx.rotate(item.angle + (item.drift?.lean ?? 0));
    if (water) {
      ctx.save();
      ctx.globalAlpha *= 0.3;
      ctx.strokeStyle = palette.linen;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(-14.8, swim * 0.5);
      ctx.quadraticCurveTo(-10.2, 4.2, -3.1, 4.5);
      ctx.moveTo(-12.2, -swim * 0.4);
      ctx.quadraticCurveTo(-7.3, -4.1, -2.2, -4.3);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha *= 0.22;
      ellipse(ctx, palette.shade, -1, 1.15, 11.6, 3.65);
      ctx.restore();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.05;
      for (const side of [-1, 1]) {
        const shift = Math.sin(item.gait + side * 0.9) * 1.35;
        ctx.beginPath();
        ctx.moveTo(-4.3, 1.5 * side);
        ctx.quadraticCurveTo(-6.3, 4.5 * side, -4.8 + shift, 4.1 * side);
        ctx.moveTo(2.4, 1.4 * side);
        ctx.quadraticCurveTo(1.7, 4.45 * side, 4.2 - shift, 3.9 * side);
        ctx.stroke();
      }
    }

    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.moveTo(-3.1, -2.6);
    ctx.quadraticCurveTo(-10.1, -2.25 + swim, -15.25, swim * 0.75);
    ctx.quadraticCurveTo(-11.4, 1.55 + swim, -5.2, 2.35);
    ctx.quadraticCurveTo(-1.7, 3.5, 3.8, 2.25);
    ctx.lineTo(5.8, 2.15);
    ctx.quadraticCurveTo(8.7, 1.95, 11.95, 1.5);
    ctx.quadraticCurveTo(13.45, 0, 11.95, -1.55);
    ctx.lineTo(5.9, -2.05);
    ctx.quadraticCurveTo(1.8, -3.55, -3.1, -2.6);
    ctx.fill();
    ellipse(ctx, hide, -0.6, 0, 5.75, water ? 1.9 : 2.3);
    ellipse(ctx, back, -2.1, -0.46, 4.35, 1.15);
    ellipse(ctx, belly, 8.35, 0.15, 4.45, 1.3);
    ellipse(ctx, hide, 8.35, -0.19, 3.95, 0.9);
    for (const offset of [-2.5, -0.6, 1.5]) ellipse(ctx, belly, offset, -0.51, 0.54, 0.39);
    for (const side of [-1, 1]) {
      ellipse(ctx, back, 4.7, side * 1.49, 1.14, 0.9);
      if (!blink) ellipse(ctx, edge, 4.96, side * 1.53, 0.56, 0.47);
      ellipse(ctx, edge, 11.08, side * 0.76, 0.34, 0.28);
    }
  }

  function hit(item, x, y) {
    if (item.opacity < 0.37 || item.state === 'dive') return false;
    const dx = x - item.x, dy = y - item.y;
    const angle = item.angle + (item.drift?.lean ?? 0);
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const along = dx * cosine + dy * sine;
    const across = dy * cosine - dx * sine;
    return ((along + 0.5) / 17) ** 2 + (across / 5.5) ** 2 <= 1;
  }

  function create(isClear) {
    let terrain = () => -Infinity;
    let seed;
    let homes = [];
    let nextSpawn = 0;
    let serial = 0;
    let lastSurfacedHome;
    const actors = [];
    const fleeing = new Map();

    function layout(environment, candidates, nextSeed) {
      terrain = environment.terrain;
      if (seed !== nextSeed) {
        seed = nextSeed;
        actors.length = 0;
        fleeing.clear();
        serial = nextSpawn = 0;
        lastSurfacedHome = null;
      }
      homes = candidates.filter(point => point.distance > -51 && point.distance <= -8 && isClear(point.x, point.y, 13));
      homes = homes.filter(({ x, y }) => {
        for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
          const landX = x + 47 * Math.cos(angle), landY = y + 47 * Math.sin(angle);
          if (terrain(landX, landY) > 7 && isClear(landX, landY, 8)) return true;
        }
        return false;
      });
      if (!homes.length) {
        actors.length = 0;
        fleeing.clear();
      }
    }

    function setState(actor, state, time) {
      actor.state = state;
      actor.stateAt = time;
    }

    function chooseHome(points, variant) {
      let best, grade = Infinity;
      for (const home of homes) {
        if (actors.some(actor => distance(actor.home, home) < 72 || distance(actor, home) < 63)) continue;
        const nearest = points.reduce((score, walker) => Math.min(score, distance(home, walker)), 180);
        const variation = (home.rank + (variant * 0.618) % 1) % 1;
        const recentlyUsed = lastSurfacedHome ? Math.max(0, 76 - distance(home, lastSurfacedHome)) * 1.8 : 0;
        const score = Math.abs(nearest - 56) * 0.65 + Math.abs(terrain(home.x, home.y) + 18) * 0.7 + variation * 25 + recentlyUsed;
        if (score < grade) { best = home; grade = score; }
      }
      return best;
    }

    function spawn(time, walkers) {
      const home = chooseHome(walkers, serial);
      nextSpawn = time + (home ? 7 + serial % 4 : 4);
      if (!home) return;
      serial += 1;
      lastSurfacedHome = home;
      const heading = (home.rank + (serial * 0.618) % 1) % 1 * tau;
      actors.push({
        type, x: home.x, y: home.y, home, state: 'surface', stateAt: time, trail: [home],
        angle: heading, gait: serial, variant: serial * 0.327, opacity: 0, inWater: true,
      });
    }

    function step(actor, x, y, speed, delta, allows, turning = 6) {
      const length = Math.hypot(x - actor.x, y - actor.y);
      if (length < 0.2 || delta <= 0) return false;
      const desired = Math.atan2(y - actor.y, x - actor.x);
      const shift = Math.min(speed * delta, length);
      for (const offset of steering) {
        const angle = desired + offset;
        const nextX = actor.x + Math.cos(angle) * shift;
        const nextY = actor.y + Math.sin(angle) * shift;
        if (!allows(nextX, nextY)) continue;
        const difference = Math.atan2(Math.sin(angle - actor.angle), Math.cos(angle - actor.angle));
        actor.angle += clamp(difference, -delta * turning, delta * turning);
        actor.x = nextX;
        actor.y = nextY;
        actor.gait += delta * (3 + speed * 0.4);
        return true;
      }
      return false;
    }

    function retreat(actor, time) {
      if (actor.target) {
        const run = fleeing.get(actor.target);
        if (run?.chaser === actor) {
          run.chaser = null;
          run.releasedAt = time;
        }
        actor.target = null;
      }
      setState(actor, 'return', time);
    }

    function approach(actor, walker, time) {
      actor.target = walker;
      setState(actor, 'approach', time);
    }

    function startChase(actor, time) {
      const { target } = actor;
      const existing = fleeing.get(target);
      if (existing?.chaser) {
        retreat(actor, time);
        return;
      }
      fleeing.set(target, {
        x: existing?.x ?? target.x, y: existing?.y ?? target.y,
        angle: existing?.angle ?? Math.atan2(target.y - actor.y, target.x - actor.x),
        gait: existing?.gait ?? target.gait,
        chaser: actor,
      });
      setState(actor, 'chase', time);
    }

    function updateWalkers(time, delta, visible) {
      for (const [walker, run] of fleeing) {
        if (!visible.includes(walker) || walker.escape) {
          if (run.chaser) retreat(run.chaser, time);
          fleeing.delete(walker);
          continue;
        }
        const { chaser } = run;
        const separation = chaser ? distance(run, chaser) : 0;
        const clear = (x, y) => isClear(x, y, walker.type.radius) && terrain(x, y) >= walker.type.low - 1
          && (!chaser || Math.hypot(x - chaser.x, y - chaser.y) >= Math.max(safeDistance, separation - 0.05));
        let destinationX = walker.x, destinationY = walker.y, speed = 19;
        if (chaser) {
          const heading = Math.atan2(run.y - chaser.y, run.x - chaser.x);
          destinationX = run.x + 82 * Math.cos(heading);
          destinationY = run.y + 82 * Math.sin(heading);
          speed = 41;
        } else if (distance(run, walker) < 1.5) {
          fleeing.delete(walker);
          continue;
        } else {
          const t = smooth((time - run.releasedAt) / 1.5);
          speed = 24 - 5 * t;
        }
        if (step(run, destinationX, destinationY, speed, delta, clear, 10)) {
          walker.facing = Math.sign(Math.cos(run.angle)) || walker.facing;
        }
        walker.x = run.x;
        walker.y = run.y;
        walker.gait = run.gait;
      }
    }

    function updateActor(actor, time, delta, walkers, surge) {
      const age = time - actor.stateAt;
      const safe = (x, y) => isClear(x, y, type.radius);
      const waterOnly = (x, y) => safe(x, y) && terrain(x, y) <= -2;
      if (actor.state === 'wave') {
        window.BeachSurge.carry(actor.drift, surge, delta, terrain, safe);
        actor.x = actor.drift.x;
        actor.y = actor.drift.y;
        actor.angle = actor.drift.heading;
        actor.opacity = Math.min(1, actor.opacity + delta * 1.4);
        actor.inWater = terrain(actor.x, actor.y) < 0;
        if (actor.drift.done) {
          actor.drift = null;
          setState(actor, 'patrol', time);
        }
        return true;
      }
      const elevation = terrain(actor.x, actor.y);
      actor.inWater = elevation < 0;
      if (actor.inWater && surge && actor.opacity > 0 && time >= (actor.nextCapture ?? 0)) {
        const drift = window.BeachSurge?.capture?.(surge, actor.x, actor.y, terrain, safe, -11, 16);
        actor.nextCapture = time + 0.12;
        if (drift) {
          retreat(actor, time);
          drift.heading = actor.angle;
          actor.drift = drift;
          setState(actor, 'wave', time);
          return true;
        }
      }
      if (actor.state === 'surface') {
        actor.opacity = smooth(age / 1.2);
        if (age >= 1.2) setState(actor, 'patrol', time);
      } else if (actor.state === 'patrol') {
        let closest, reach = 128;
        for (const walker of walkers) {
          if (walker.escape || fleeing.get(walker)?.chaser || actors.some(other => other.target === walker)) continue;
          const separation = distance(actor, walker);
          if (separation < reach) { closest = walker; reach = separation; }
        }
        if (closest && !surge?.warning && !surge?.rinse) {
          approach(actor, closest, time);
        } else if (age >= 5 && !surge) {
          retreat(actor, time);
        } else {
          const heading = actor.angle + delta * 0.63;
          step(actor, actor.x + 15 * Math.cos(heading), actor.y + 15 * Math.sin(heading), 12, delta, waterOnly);
        }
      } else if (actor.state === 'approach' || actor.state === 'chase') {
        const { target } = actor;
        const separation = distance(actor, target);
        if (!walkers.includes(target) || target.escape || separation > 141 || surge?.warning || surge?.rinse
            || age > (actor.state === 'chase' ? 3.4 : 5.6)) {
          retreat(actor, time);
        } else if (actor.state === 'approach' && (separation < 27 || (elevation >= 0 && separation < 70))) {
          startChase(actor, time);
        } else {
          const clear = (x, y) => safe(x, y) && terrain(x, y) <= 68
            && Math.hypot(x - target.x, y - target.y) >= safeDistance;
          step(actor, target.x, target.y, actor.inWater ? 23 : 17, delta, clear);
        }
      } else if (actor.state === 'return') {
        const homeDistance = distance(actor, actor.home);
        if (actor.inWater && !surge?.warning && elevation < -11 && (homeDistance < 8 || age > 5)) {
          setState(actor, 'dive', time);
        } else {
          while (actor.trail.length) {
            const point = actor.trail.at(-1);
            if (safe(point.x, point.y) && distance(actor, point) > 3) break;
            actor.trail.pop();
          }
          const destination = actor.trail.at(-1) ?? actor.home;
          const speed = 18 + 7 * (1 - smooth(age / 1.8));
          const moved = step(actor, destination.x, destination.y, speed, delta, safe);
          if (!moved && age > 1.2) {
            if (actor.trail.length) actor.trail.pop();
            let alternative, best = Infinity;
            for (const home of homes) {
              const range = distance(actor, home);
              if (range < best && home !== actor.home && safe(home.x, home.y)) { alternative = home; best = range; }
            }
            if (alternative) actor.home = alternative;
          }
        }
      } else if (actor.state === 'dive') {
        actor.opacity = 1 - smooth(age / 1.45);
        if (age >= 1.45) return false;
        step(actor, actor.x + 6 * Math.cos(actor.angle), actor.y + 6 * Math.sin(actor.angle), 5, delta, waterOnly);
      }
      if (actor.state !== 'return' && actor.state !== 'dive' && distance(actor, actor.trail.at(-1)) >= 8) {
        actor.trail.push({ x: actor.x, y: actor.y });
      }
      return true;
    }

    function update(time, delta, walkers, surge, enabled = true) {
      if (!enabled) {
        actors.length = 0;
        fleeing.clear();
        nextSpawn = time + 0.5;
        return actors;
      }
      updateWalkers(time, delta, walkers);
      for (let index = actors.length - 1; index >= 0; index--) {
        if (!updateActor(actors[index], time, delta, walkers, surge)) actors.splice(index, 1);
      }
      if (actors.length < maxActors && time >= nextSpawn && homes.length && !surge
        && actors.every(actor => actor.state !== 'wave')) spawn(time, walkers);
      return actors.filter(actor => actor.opacity > 0.015 && isClear(actor.x, actor.y, type.radius));
    }

    function click(actor, time) {
      if (actor.state === 'dive') return false;
      actor.blinkAt = time;
      if (actor.state !== 'return' && actor.state !== 'wave') retreat(actor, time);
      return true;
    }

    return { layout, update, click, walkerPosition: walker => fleeing.get(walker) };
  }

  window.BeachAlligators = { create, draw, hit };
})();
