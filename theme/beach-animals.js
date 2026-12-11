// Derivato da Deskland Preview (GPL-3.0). Crediti e modifiche in NOTICE.txt.
'use strict';

const kayaks = [];
const kayakDepth = (x, y) => -curS(x, y);
const kayakClear = (x, y) => inScreen(x, y, 25) && worldClear(x, y, 25);
const kayakPassage = (x, y) => kayakClear(x, y) && curS(x, y) > 55;
const kayakStrokeDuration = 1.16;
const kayakVisualScale = 0.87;
function spawnKayak() {
  for (let t = 0; t < 400; t++) {
    const x = 60 + Math.random() * (W - 120), y = 60 + Math.random() * (H - 120);
    if (curS(x, y) > 130 && worldClear(x, y, 35) && kayaks.every(k => Math.hypot(k.x - x, k.y - y) > 160))
      return { x, y, h: Math.random() * Math.PI * 2, v: 11 + Math.random() * 5, ph: Math.random() * 6,
        wander: Math.random() * 100, fade: 0, opacity: 0 };
  }
  return null;
}
function syncKayaks() {
  const want = Math.max(0, Math.min(4, Math.round(P.kayaks)));
  while (kayaks.length > want) kayaks.pop();
  while (kayaks.length < want) { const k = spawnKayak(); if (!k) break; kayaks.push(k); }
}
function kayakActionAt(x, y, includeShadow = false) {
  if (!P.kayaks || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (includeShadow && typeof curS === 'function' && curS(x, y) <= 0) return null;
  const offsetX = includeShadow ? 8 : 0;
  const offsetY = includeShadow ? 13 : 0;
  for (let i = kayaks.length - 1; i >= 0; i--) {
    const boat = kayaks[i], dx = x - boat.x - offsetX, dy = y - boat.y - offsetY;
    if ((boat.opacity ?? 1) < 0.3 || dx * dx + dy * dy > 29 ** 2) continue;
    const cosine = Math.cos(boat.h), sine = Math.sin(boat.h);
    const forward = (dx * cosine + dy * sine) / kayakVisualScale;
    const across = (dy * cosine - dx * sine) / kayakVisualScale;
    const onHull = (forward / 28) ** 2 + (across / 10) ** 2 <= 1;
    const paddle = Math.PI / 2 + Math.sin(boat.ph) * 0.55;
    const alongPaddle = (forward - 0.5) * Math.cos(paddle) + across * Math.sin(paddle);
    const acrossPaddle = across * Math.cos(paddle) - (forward - 0.5) * Math.sin(paddle);
    if (!onHull && (Math.abs(alongPaddle) > 20 || Math.abs(acrossPaddle) > 6)) continue;
    const side = Math.abs(across) > 3 ? -across : cosine * (H / 2 - boat.y) - sine * (W / 2 - boat.x);
    return () => {
      if (!kayaks.includes(boat) || (boat.opacity ?? 1) < 0.3) return false;
      boat.clickTurn = side < 0 ? -1 : 1;
      boat.strokeAge = 0;
      return true;
    };
  }
  return null;
}

function clickKayak(x, y) {
  return (kayakActionAt(x, y) || kayakActionAt(x, y, true))?.() ?? false;
}

function paddleStrength(boat, dt) {
  if (boat.strokeAge == null) return 0;
  boat.strokeAge += dt;
  if (boat.strokeAge < kayakStrokeDuration) return Math.sin(Math.PI * boat.strokeAge / kayakStrokeDuration);
  boat.strokeAge = null;
  return 0;
}

// By AlexEmme
function kayakClickCourse(boat, side) {
  for (const offset of [1, -1, 0.58, -0.58, 1.52, -1.52]) {
    const heading = boat.h + side * offset * Math.PI / 3;
    const x = Math.cos(heading), y = Math.sin(heading);
    if ([26, 50, 76].every(distance => kayakPassage(boat.x + x * distance, boat.y + y * distance))) return heading;
  }
  return null;
}

function stepKayaks(dt, surge = null, waveStep = dt) {
  const clearance = 64; // Include the paddle on either side of the hull.
  const plans = [];
  for (let i = 0; i < kayaks.length; i++) {
    const k = kayaks[i];
    if (k.fade != null) {
      k.fade = Math.min(1, k.fade + waveStep * 1.2);
      k.opacity = k.fade;
      if (k.fade === 1) k.fade = null;
    }
    if (!surge) k.waveProbe = null;
    else if (!k.waveDrift && k.waveProbe !== Math.floor(surge.progress * 18)
      && window.BeachSurge.intercepts(surge, kayakDepth(k.x, k.y))) {
      k.waveProbe = Math.floor(surge.progress * 18);
      const drift = window.BeachSurge.capture(surge, k.x, k.y, kayakDepth, kayakClear, -42, 23.5);
      if (drift) {
        drift.heading = k.h;
        k.waveDrift = drift;
        k.clickHeading = null;
        k.fade = null;
      }
    }
    const paddle = paddleStrength(k, waveStep);
    if (k.waveDrift) {
      const drift = k.waveDrift;
      window.BeachSurge.carry(drift, surge, waveStep, kayakDepth, kayakClear);
      k.x = drift.x;
      k.y = drift.y;
      k.h = drift.heading + drift.lean * 0.28 + paddle * 0.05;
      k.opacity = Math.min(1, (k.opacity ?? 1) + waveStep * 1.4);
      const moving = drift.resting == null || drift.returning;
      if (moving) k.ph = (k.ph + waveStep * (1.8 + paddle * 2.8)) % (Math.PI * 2);
      if (drift.done) k.waveDrift = null;
      plans[i] = null;
      continue;
    }
    if (k.clickTurn) {
      k.clickHeading = kayakClickCourse(k, k.clickTurn);
      k.clickTurn = 0;
    }
    let heading = k.h;
    const ax = k.x + Math.cos(k.h) * 70, ay = k.y + Math.sin(k.h) * 70;
    const margin = !inScreen(ax, ay, 40) || !worldClear(ax, ay, 40);
    if (k.clickHeading != null) {
      heading = turnToward(k.h, k.clickHeading, 1.05 * dt);
      if (!kayakPassage(k.x + Math.cos(heading) * 22, k.y + Math.sin(heading) * 22)) {
        k.clickHeading = null;
        heading = k.h;
      }
    }
    if (k.clickHeading == null) {
      if (curS(ax, ay) < 75 || margin) {
        let gx = curS(k.x + 10, k.y) - curS(k.x - 10, k.y), gy = curS(k.x, k.y + 10) - curS(k.x, k.y - 10);
        if (margin) { gx += (W / 2 - k.x) * 0.02; gy += (H / 2 - k.y) * 0.02; }
        if (Math.hypot(gx, gy) > 0.001) heading = turnToward(k.h, Math.atan2(gy, gx), 0.9 * dt);
      } else {
        k.wander += dt * 0.3;
        heading += (vnoise(k.wander, i * 10) - 0.5) * 0.25 * dt;
      }
    }
    const fx = Math.cos(k.h), fy = Math.sin(k.h);
    let steerX = Math.cos(heading), steerY = Math.sin(heading), speed = 1, avoiding = false;
    for (let j = 0; j < kayaks.length; j++) {
      if (i === j) continue;
      const other = kayaks[j];
      if (other.waveDrift) continue;
      const dx = other.x - k.x, dy = other.y - k.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 210) continue;
      const rvx = Math.cos(other.h) * other.v - fx * k.v;
      const rvy = Math.sin(other.h) * other.v - fy * k.v;
      const closing = dx * rvx + dy * rvy;
      const ahead = Math.max(0, Math.min(7, -closing / Math.max(.01, rvx * rvx + rvy * rvy)));
      const closest = Math.hypot(dx + rvx * ahead, dy + rvy * ahead);
      const risk = Math.max(0, Math.min(1, (110 - distance) / 46),
        closing < 0 ? (1 - Math.min(1, closest / 90)) * (1 - ahead / 8) : 0);
      if (risk <= 0) continue;
      avoiding = true;
      // 相向时都向自己的右侧绕行；交叉或追尾时同时远离另一艘船。
      const awayX = distance > .001 ? -dx / distance : -fy;
      const awayY = distance > .001 ? -dy / distance : fx;
      steerX += (awayX * 2 - fy * 1.6) * risk;
      steerY += (awayY * 2 + fx * 1.6) * risk;
      if (dx * fx + dy * fy > 0 && closing < 0)
        speed = Math.min(speed, .25 + .75 * Math.max(0, Math.min(1, (distance - clearance) / 50)));
    }
    if (avoiding) {
      const d = Math.atan2(Math.sin(Math.atan2(steerY, steerX) - k.h), Math.cos(Math.atan2(steerY, steerX) - k.h));
      heading = k.h + Math.sign(d) * Math.min(Math.abs(d), dt);
    }
    k.ph = (k.ph + dt * (2.4 + paddle * 2.8)) % (Math.PI * 2);
    const v = k.v * (0.75 + 0.25 * Math.abs(Math.sin(k.ph))) * speed * (1 + paddle * 0.24);
    plans[i] = { h: heading, dx: Math.cos(heading) * v * dt, dy: Math.sin(heading) * v * dt };
  }
  // 根据同一帧的路线检查最近间距。极端相遇时减速，继续转向，不推开或瞬移船只。
  for (let pass = 0; pass < kayaks.length; pass++) {
    for (let i = 0; i < kayaks.length; i++) for (let j = i + 1; j < kayaks.length; j++) {
      const a = plans[i], b = plans[j];
      if (!a || !b) continue;
      const dx = kayaks[j].x - kayaks[i].x, dy = kayaks[j].y - kayaks[i].y;
      const vx = b.dx - a.dx, vy = b.dy - a.dy, vv = vx * vx + vy * vy;
      const dot = dx * vx + dy * vy;
      if (dot >= 0 || vv < 1e-12) continue;
      const closestAt = Math.max(0, Math.min(1, -dot / vv));
      if (Math.hypot(dx + vx * closestAt, dy + vy * closestAt) >= clearance) continue;
      const gap = dx * dx + dy * dy - clearance * clearance;
      const fraction = gap <= 0 ? 0 : Math.max(0, Math.min(1, gap / (-dot + Math.sqrt(Math.max(0, dot * dot - vv * gap))) - .001));
      a.dx *= fraction; a.dy *= fraction; b.dx *= fraction; b.dy *= fraction;
    }
  }
  for (let i = kayaks.length - 1; i >= 0; i--) {
    const k = kayaks[i], plan = plans[i];
    if (!plan) continue;
    k.h = plan.h;
    if (k.clickHeading != null && Math.abs(k.h - k.clickHeading) < 0.001) k.clickHeading = null;
    const x = k.x + plan.dx, y = k.y + plan.dy;
    if (kayakClear(x, y) && curS(x, y) >= 40) {
      k.x = x;
      k.y = y;
    }
    if (curS(k.x, k.y) < 40 || !kayakClear(k.x, k.y)) {
      const replacement = spawnKayak();
      if (replacement) kayaks[i] = replacement;
      else kayaks.splice(i, 1);
    }
  }
}

/* ======================================================================
   海鸟：在画面上空滑翔，时而盘旋、时而扇几下翅膀；飞出画面会兜回来
   ====================================================================== */
const birds = [];
const gullStartleDuration = 1.05;
const turnToward = (h, target, rate) => { let d = target - h; d = Math.atan2(Math.sin(d), Math.cos(d)); return h + Math.sign(d) * Math.min(Math.abs(d), rate); };
function spawnBird(fromEdge) {
  const H2 = H;
  let x = Math.random() * W, y = Math.random() * H2;
  if (fromEdge) {                                    // 从画面外飞进来
    const side = Math.floor(Math.random() * 4);
    if (side === 0) x = -40; else if (side === 1) x = W + 40; else if (side === 2) y = -40; else y = H2 + 40;
  }
  const h = Math.atan2(H2 / 2 - y, W / 2 - x) + (Math.random() - 0.5) * 1.2;
  return { x, y, h, v: 36 + Math.random() * 16, mode: 0, modeT: 2 + Math.random() * 4, ph: 0, flap: false, flapT: Math.random() * 3, wander: Math.random() * 100 };
}
function syncBirds(fromEdge = true) {
  const want = Math.max(0, Math.min(8, Math.round(P.birds)));
  while (birds.length > want) birds.pop();
  while (birds.length < want) birds.push(spawnBird(fromEdge));
}

// Match the visible body, tail and wings with a small tolerance for a click.
function gullHit(bird, x, y) {
  const c = Math.cos(bird.h), s = Math.sin(bird.h);
  const forward = c * x + s * y, side = Math.abs(-s * x + c * y);
  const tolerance = 2.8;
  const body = (Math.hypot((forward - 0.8) / 6.2, side / 1.9) - 1) * 1.9;
  const tail = Math.max(side - 1.4 - (-forward - 4) * 0.25, -forward - 8.5, forward + 4);
  const reach = 15 * (0.68 + 0.32 * Math.cos(bird.ph));
  const tip = Math.max(0, Math.min(1, (side - 1) / reach));
  const lead = 1 + 1.3 * Math.sin(tip * Math.PI) - 4 * tip * tip;
  const chord = 4.4 - 3.1 * tip;
  const wing = Math.max(forward - lead, lead - chord - forward, side - reach - 1);
  const beak = Math.hypot(forward - 7.2, side) - 0.9;
  return Math.min(body, tail, wing, beak) <= tolerance;
}

const gullShadowOffset = {x: 34, y: 55};

function gullActionAt(x, y, shadowOnly = false) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= W || y >= H) return null;
  let target = null;
  let nearest = 23 * 23;
  const px = x - (shadowOnly ? gullShadowOffset.x : 0);
  const py = y - (shadowOnly ? gullShadowOffset.y : 0);
  for (const bird of birds) {
    const dx = px - bird.x, dy = py - bird.y;
    const distance = dx * dx + dy * dy;
    if (distance < nearest && gullHit(bird, dx, dy)) {
      target = bird;
      nearest = distance;
    }
  }
  if (!target) return null;
  const s = Math.sin(target.h), c = Math.cos(target.h);
  const side = c * (py - target.y) - s * (px - target.x);
  const towardCenter = c * (H / 2 - target.y) - s * (W / 2 - target.x);
  const turn = Math.abs(side) > 0.8 ? -Math.sign(side) : (towardCenter < 0 ? -1 : 1);
  return () => {
    if (!birds.includes(target)) return false;
    target.startle ||= { remaining: gullStartleDuration, turn };
    return true;
  };
}

function clickGull(x, y) {
  return (gullActionAt(x, y) || gullActionAt(x, y, true))?.() ?? false;
}

function stepBirds(dt, surge = null) {
  const H2 = H, m = 90;
  birds.forEach((b, i) => {
    if ((b.modeT -= dt) <= 0) {                       // 换一种飞法：直飞 / 向左或向右盘旋
      b.mode = Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0;
      b.modeT = b.mode ? 4 + Math.random() * 6 : 3 + Math.random() * 5;
    }
    b.wander += dt * 0.4;
    if (b.x < -m || b.x > W + m || b.y < -m || b.y > H2 + m)
      b.h = turnToward(b.h, Math.atan2(H2 / 2 - b.y, W / 2 - b.x), 1.3 * dt);
    else b.h += (b.mode * 0.55 + (vnoise(b.wander, i * 7.3) - 0.5) * 0.8) * dt;
    if (!surge) b.evadedWave = false;
    else if (surge.warning && !b.evadedWave) {
      const depth = curS(b.x, b.y);
      if (Math.abs(depth - surge.crest) < 42) {
        const [seaX, seaY] = seaward(b.x, b.y);
        const turn = Math.cos(b.h) * seaY - Math.sin(b.h) * seaX;
        b.startle ||= { remaining: gullStartleDuration, turn: turn < 0 ? -1 : 1 };
        b.evadedWave = true;
      }
    }
    let startle = 0;
    if (b.startle) {
      b.startle.remaining = Math.max(0, b.startle.remaining - dt);
      startle = Math.sin(Math.PI * b.startle.remaining / gullStartleDuration);
      b.h += b.startle.turn * startle * 0.65 * dt;
      if (b.startle.remaining === 0) b.startle = null;
    }
    if ((b.flapT -= dt) <= 0) { b.flap = !b.flap; b.flapT = b.flap ? 0.8 + Math.random() * 1.2 : 2.5 + Math.random() * 4; }
    if (b.flap || startle > 0 || Math.cos(b.ph) < 0.97) b.ph = (b.ph + dt * (9 + startle * 6)) % (Math.PI * 2);
    const v = b.v * ((b.flap ? 1.15 : 1) + startle * 0.15);
    b.x += Math.cos(b.h) * v * dt; b.y += Math.sin(b.h) * v * dt;
  });
}


/* ======================================================================
   游泳的人
   ====================================================================== */
// 离岸方向（陆地场的梯度，指向海）
function seaward(x, y) {
  const gx = curS(x + 8, y) - curS(x - 8, y), gy = curS(x, y + 8) - curS(x, y - 8), l = Math.hypot(gx, gy) || 1;
  return [gx / l, gy / l];
}
const inScreen = (x, y, m) => x > m && y > m && x < W - m && y < H - m;
