(() => {
  // By AlexEmme
  'use strict';

  const tau = 2 * Math.PI;
  const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const ramp = (start, end, value) => {
    const position = clamp((value - start) / (end - start), 0, 1);
    return position * position * (3 - 2 * position);
  };
  const rabbitSheet = typeof Image === 'function' ? new Image() : null;
  if (rabbitSheet) rabbitSheet.src = './assets/leccamuffo-run.png';
  const rabbitFrameWidth = 40, rabbitFrameHeight = 46, rabbitGround = 44;
  const rabbitScale = 0.31;
  const rabbitFrameTime = 0.12, rabbitCycle = rabbitFrameTime * 7 + 0.22;
  const rabbitType = { type: 'rabbit', radius: 8 };
  const rabbitEscapeAngles = [0, -0.5, 0.5, -1.02, 1.02, -1.7, 1.7, Math.PI];
  const pelicanScale = 0.53, crabScale = 0.43;
  const pelicanReactionTime = 1.05;
  const species = [
    { type: 'boat', enabled: 'sailboats', count: 'sailboatCount', speed: 'sailboatSpeed',
      initial: 3, limit: 8, radius: 25, low: -Infinity, high: -30, length: 225, rate: 10 },
    { type: 'walker', enabled: 'walkers', count: 'walkerCount', speed: 'walkerSpeed',
      initial: 3, limit: 10, radius: 14, low: 17, high: 130, length: 130, rate: 15 },
    { type: 'crab', enabled: 'crabs', count: 'crabCount', speed: 'crabSpeed',
      initial: 4, limit: 12, radius: 6, low: 7, high: 62, length: 60, rate: 10 },
    { type: 'pelican', enabled: 'pelicans', count: 'pelicanCount', speed: 'pelicanSpeed',
      initial: 2, limit: 5, radius: 16, low: -Infinity, high: -38, length: 330, rate: 31 },
  ];
  const colors = {
    ink: [48, 66, 75], shade: [38, 91, 98], cream: [255, 246, 220], linen: [235, 231, 205],
    wood: [163, 83, 63], coral: [227, 105, 78], blush: [245, 156, 109], blue: [64, 144, 158],
    deepBlue: [54, 105, 132], mint: [114, 173, 151], yellow: [252, 203, 121],
    stone: [165, 151, 129], tile: [199, 98, 76], ivory: [241, 231, 205], red: [175, 70, 53],
    skin: [174, 109, 72], lightSkin: [223, 157, 111], hair: [74, 56, 55],
    pelicanWhite: [250, 245, 227], pelicanCream: [227, 225, 214], pelicanShade: [192, 199, 193],
    pelicanCovert: [212, 219, 211], pelicanPrimary: [57, 67, 72], pelicanFeather: [99, 110, 110],
    pelicanPouch: [228, 166, 100], pelicanBill: [251, 205, 132],
    gullBody: [252, 252, 249], gullWing: [204, 214, 224], gullTip: [51, 56, 66],
    alligatorBack: [104, 124, 77], alligatorHide: [74, 100, 66],
    alligatorBelly: [158, 158, 101], alligatorEdge: [40, 61, 43],
  };
  const initialLight = [1, 1, 1];

  function number(value, fallback) {
    const parsed = Number(value ?? fallback);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function fraction(value, fallback = 50) {
    return clamp(number(value, fallback), 0, 100) / 100;
  }

  function rabbitGroundDepth(settings) {
    const sigma = number(settings.sigma, 85);
    const runup = number(settings.runup, 120);
    return 8 + Math.min(runup * 0.2875, sigma * 0.78);
  }

  function random(index) {
    let bits = Math.imul(index ^ (index >>> 16), 0x45d9f3b);
    bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
    return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
  }

  function inside(rectangle, x, y, pad = 0) {
    return x >= rectangle.x - pad && x <= rectangle.x + rectangle.width + pad
      && y >= rectangle.y - pad && y <= rectangle.y + rectangle.height + pad;
  }

  function fill(ctx, paint, points) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let index = 2; index < points.length; index += 2) ctx.lineTo(points[index], points[index + 1]);
    ctx.fill();
  }

  function stroke(ctx, paint, width, points) {
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let index = 2; index < points.length; index += 2) ctx.lineTo(points[index], points[index + 1]);
    ctx.stroke();
  }

  function ellipse(ctx, paint, x, y, radiusX, radiusY) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, 0, 0, tau);
    ctx.fill();
  }

  function shadow(ctx, palette, radiusX, radiusY, offset = 0) {
    ctx.globalAlpha *= 0.21;
    ellipse(ctx, palette.shade, offset, 2, radiusX, radiusY);
    ctx.globalAlpha /= 0.21;
  }

  function sailboat(ctx, palette, item, time, lighting) {
    const stripe = [palette.coral, palette.mint, palette.yellow, palette.deepBlue][item.variant];
    const facing = item.facing;
    ctx.scale(facing, 1);
    shadow(ctx, palette, 17, 4, 3);
    const trim = (item.clickPose || 0) * (item.clickSide || 1) * 0.064;
    const wave = item.waveDrift;
    const floating = wave?.resting == null;
    item.drawnRoll = (floating ? 0.055 * Math.sin(time * 1.65 + item.phase) : 0.12) + trim + (wave?.lean || 0);
    ctx.rotate(item.drawnRoll);
    if (floating) {
      const wake = 0.62 + 0.26 * Math.sin(time * 1.8 + item.phase);
      ctx.globalAlpha *= 0.47 * wake;
      stroke(ctx, palette.linen, 1.1, [-27, 4, -18, 3, -13, 2]);
      stroke(ctx, palette.linen, 0.9, [-20, 7, -13, 6, -9, 4]);
      ctx.globalAlpha /= 0.47 * wake;
    }
    fill(ctx, palette.ink, [-15, 0, 17, -2, 12, 4, 6, 6, -11, 6]);
    fill(ctx, stripe, [-15, 0, 17, -2, 12, 2, -12, 3]);
    stroke(ctx, palette.wood, 1.15, [0, 0, 0, -27]);
    const flutter = trim * 22;
    fill(ctx, palette.cream, [-1, -26, -1, -5, -12 + flutter, -4]);
    fill(ctx, palette.linen, [-1, -18, -1, -5, -9 + flutter * 0.78, -4]);
    fill(ctx, stripe, [1, -20, 13 + flutter, -4, 1, -5]);
    fill(ctx, palette.cream, [1, -12, 9.5, -8.7, 11, -6.5, 1, -8.2]);
    fill(ctx, stripe, [0.6, -27, 5.8, -27 - Math.sin(time * 4 + item.phase), 0.6, -24]);
    if (lighting.night > 0.22) ellipse(ctx, palette.yellow, 10, 0, 1.3, 1.3);
  }

  // A broad wing has rounded coverts and individually visible dark primaries at its tip.
  function pelicanWing(ctx, palette, side, span, sweep) {
    ctx.save();
    ctx.scale(1, side * span);
    ctx.transform(1, 0, sweep, 1, 0, 0);
    ctx.fillStyle = side < 0 ? palette.pelicanCream : palette.pelicanWhite;
    ctx.beginPath();
    ctx.moveTo(2.2, 0);
    ctx.bezierCurveTo(6.7, 5.2, 5.9, 10.1, 3.2, 15.1);
    ctx.bezierCurveTo(1.0, 20.3, -2.7, 24.9, -6.4, 25.9);
    ctx.bezierCurveTo(-8.1, 26.4, -8.3, 25.4, -7.8, 24.1);
    ctx.quadraticCurveTo(-11.2, 26.1, -10.6, 22.4);
    ctx.quadraticCurveTo(-13.5, 23.7, -12.7, 20.3);
    ctx.quadraticCurveTo(-15.3, 20.8, -14.1, 17.7);
    ctx.bezierCurveTo(-14.1, 11.6, -11.2, 5.1, -6.6, 0);
    ctx.fill();

    ctx.fillStyle = palette.pelicanPrimary;
    ctx.beginPath();
    ctx.moveTo(3.2, 15.1);
    ctx.bezierCurveTo(1.0, 20.3, -2.7, 24.9, -6.4, 25.9);
    ctx.bezierCurveTo(-8.1, 26.4, -8.3, 25.4, -7.8, 24.1);
    ctx.quadraticCurveTo(-11.2, 26.1, -10.6, 22.4);
    ctx.quadraticCurveTo(-13.5, 23.7, -12.7, 20.3);
    ctx.quadraticCurveTo(-15.3, 20.8, -14.1, 17.7);
    ctx.quadraticCurveTo(-13.8, 15.8, -12.9, 13.7);
    ctx.quadraticCurveTo(-7.3, 17.2, 3.2, 15.1);
    ctx.fill();

    ctx.fillStyle = palette.pelicanCovert;
    ctx.beginPath();
    ctx.moveTo(-2.4, 1.8);
    ctx.bezierCurveTo(-4.3, 5.8, -4.8, 9.0, -6.8, 11.7);
    ctx.quadraticCurveTo(-9.0, 13.6, -12.7, 13.6);
    ctx.quadraticCurveTo(-10.6, 8.2, -6.8, 3.0);
    ctx.fill();

    stroke(ctx, palette.pelicanFeather, 0.7, [-4.7, 17.4, -7.8, 24.1]);
    stroke(ctx, palette.pelicanFeather, 0.65, [-8.7, 17.2, -10.6, 22.4]);
    ctx.restore();
  }

  function pelican(ctx, palette, item, time) {
    // Broad, stable glides are interrupted by a short burst of slow, deep wingbeats.
    const rhythm = (time * 0.10 + item.flightOffset) % 1;
    const effort = ramp(0.025, 0.085, rhythm) * (1 - ramp(0.27, 0.36, rhythm));
    const reaction = item.flightReaction;
    const startledBeat = reaction
      ? Math.sin(reaction.age * 11) * ramp(0, 0.16, reaction.age) * (1 - ramp(0.36, 0.84, reaction.age))
      : 0;
    const beat = clamp(Math.sin(rhythm * 48) * effort + startledBeat, -1, 1);
    const dodge = reaction ? reaction.side * reaction.strength : 0;
    const bank = item.flightBank + 0.16 * dodge + (item.near ? 0.09 * Math.sin(time * 2 + item.flightOffset * tau) : 0);
    const spread = 1 - 0.20 * Math.abs(beat);
    item.flightBob = beat * 0.75 * pelicanScale;
    item.drawnHeading = item.flightHeading + dodge * 0.16;
    ctx.scale(pelicanScale, pelicanScale);
    ctx.globalAlpha *= 0.13;
    ellipse(ctx, palette.shade, 5, 16, 11.6, 2.7);
    ctx.globalAlpha /= 0.13;
    ctx.translate(0, beat * 0.75);
    ctx.rotate(item.drawnHeading);

    pelicanWing(ctx, palette, -1, spread * (0.87 - bank), -0.015 - beat * 0.11);
    pelicanWing(ctx, palette, 1, spread * (0.94 + bank), 0.015 - beat * 0.095);

    ctx.fillStyle = palette.pelicanShade;
    ctx.beginPath();
    ctx.moveTo(-10.1, -3.1);
    ctx.quadraticCurveTo(-13.8, -3.6, -16.9, -2.8);
    ctx.quadraticCurveTo(-18.0, 0, -16.9, 3.0);
    ctx.quadraticCurveTo(-13.7, 4.0, -8.6, 2.5);
    ctx.fill();

    ctx.fillStyle = palette.pelicanWhite;
    ctx.beginPath();
    ctx.moveTo(-14, -2.7);
    ctx.bezierCurveTo(-9.1, -6.6, -0.3, -7.1, 5.8, -4.8);
    ctx.bezierCurveTo(12.1, -3.5, 12.6, 1.0, 8.9, 4.1);
    ctx.bezierCurveTo(2.7, 8.0, -9.0, 5.5, -14, 1.3);
    ctx.fill();

    ctx.fillStyle = palette.pelicanCream;
    ctx.beginPath();
    ctx.moveTo(-11.0, 1.5);
    ctx.bezierCurveTo(-4.5, 2.5, 2.3, 5.3, 8.3, 2.3);
    ctx.bezierCurveTo(7.7, 6.4, -3.9, 6.6, -11.0, 1.5);
    ctx.fill();

    // The head stays close to the breast, with a lowered soft pouch below the straight bill.
    ellipse(ctx, palette.pelicanCream, 5.2, 0.8, 5.4, 3.6);
    ellipse(ctx, palette.pelicanWhite, 8.4, -2.0, 4.7, 3.7);
    ctx.fillStyle = palette.pelicanPouch;
    ctx.beginPath();
    ctx.moveTo(9.9, -2.2);
    ctx.quadraticCurveTo(16.2, -1.6, 24.5, -0.5);
    ctx.bezierCurveTo(22.8, 0.8, 19.7, 3.7, 15.3, 4.4);
    ctx.quadraticCurveTo(10.3, 5.0, 9.9, -2.2);
    ctx.fill();

    ctx.fillStyle = palette.pelicanBill;
    ctx.beginPath();
    ctx.moveTo(10.4, -3.4);
    ctx.quadraticCurveTo(17.3, -3.1, 24.9, -1.5);
    ctx.quadraticCurveTo(25.3, -0.9, 24.2, -0.4);
    ctx.quadraticCurveTo(17.3, -0.5, 10.2, 0.2);
    ctx.quadraticCurveTo(9.4, -1.6, 10.4, -3.4);
    ctx.fill();
    ellipse(ctx, palette.pelicanPrimary, 9.5, -3.5, 0.71, 0.68);
  }

  function gull(ctx, palette, bird, shadowOnly) {
    ctx.translate(bird.x + (shadowOnly ? 34 : 0), bird.y + (shadowOnly ? 55 : 0));
    ctx.rotate(bird.h);
    const reach = 15 * (0.68 + 0.32 * Math.cos(bird.ph));
    const wing = shadowOnly ? palette.shade : palette.gullWing;
    if (shadowOnly) ctx.globalAlpha *= 0.12;
    for (const side of [-1, 1]) {
      const extent = reach * side;
      ctx.fillStyle = wing;
      ctx.beginPath();
      ctx.moveTo(1, 0);
      ctx.quadraticCurveTo(2.5, extent * 0.44, -3, extent + side);
      ctx.quadraticCurveTo(-4.3, extent * 0.93, -4.7, extent * 0.50);
      ctx.quadraticCurveTo(-4.0, extent * 0.27, -3.4, 0);
      ctx.fill();
      if (!shadowOnly) {
        fill(ctx, palette.gullTip, [-1.25, extent * 0.78, -3, extent + side,
          -4.1, extent * 0.91, -4.25, extent * 0.76]);
      }
    }
    const body = shadowOnly ? palette.shade : palette.gullBody;
    fill(ctx, body, [-4, -1.35, -8.5, -2.35, -8.5, 2.35, -4, 1.35]);
    ellipse(ctx, body, 0.8, 0, 6.2, 1.9);
    if (!shadowOnly) ellipse(ctx, palette.yellow, 7.2, 0, 0.9, 0.7);
  }

  function walker(ctx, palette, item) {
    const stride = Math.sin(item.gait) * 2.5;
    const rise = Math.abs(Math.cos(item.gait)) * 0.75;
    const top = [palette.coral, palette.blue, palette.yellow, palette.mint][item.variant];
    const skin = item.variant % 2 === 0 ? palette.lightSkin : palette.skin;
    ctx.scale(item.facing, 1);
    shadow(ctx, palette, 6.5, 2, 1.5);
    stroke(ctx, palette.deepBlue, 1.55, [-0.5, -6, -1 + stride * 0.65, -3, -1 + stride, 0]);
    stroke(ctx, palette.ink, 1.65, [1.5, -6, 1 - stride * 0.65, -3, 1 - stride, -0.5]);
    ctx.translate(0, -rise);
    const wave = item.clickPose || 0;
    stroke(ctx, skin, 1.35, [1.8, -12, 3.5 + wave * 1.8, -9.5 - wave * 3.3,
      3 + stride * 0.45 + wave * 3.1, -7.5 - wave * 8.3]);
    fill(ctx, top, [-2, -12, 2, -13, 2.7, -7, -2.35, -6.5]);
    ellipse(ctx, skin, 0.7, -14.4, 2.2, 2.5);
    ellipse(ctx, palette.hair, -0.5, -15.1, 1.2, 2);
    if (item.variant % 3 === 0) {
      ellipse(ctx, palette.linen, 0.5, -16.9, 2.8, 1.5);
      ellipse(ctx, palette.yellow, 0.6, -16, 3.5, 0.65);
    }
    if (item.variant === 1) {
      stroke(ctx, palette.cream, 0.8, [-1.6, -11.4, 1.95, -11.4]);
      stroke(ctx, palette.cream, 0.8, [-1.9, -9.6, 2.2, -9.6]);
    }
  }

  function rabbit(ctx, palette, item, lighting, brightness) {
    // Both directions use original running frames. A shared crop preserves the rise of each jump.
    const frame = Math.min(7, Math.floor(item.runTime / rabbitFrameTime));
    const column = frame + (item.facing < 0 ? 8 : 0);
    const scale = rabbitScale * item.size;
    shadow(ctx, palette, 4.2 * item.size, 1.25);
    const light = lighting.decor || initialLight;
    const shade = clamp((light[0] * 0.21 + light[1] * 0.72 + light[2] * 0.07) * brightness, 0.18, 1.16);
    if (shade < 0.99) {
      if ('filter' in ctx) ctx.filter = `brightness(${shade.toFixed(2)})`;
      else ctx.globalAlpha *= shade;
    }
    if (item.lostAt != null) ctx.scale(1, 0.63 + 0.37 * item.opacity);
    ctx.drawImage(rabbitSheet, column * rabbitFrameWidth, 0, rabbitFrameWidth, rabbitFrameHeight,
      -rabbitFrameWidth * scale / 2, -rabbitGround * scale + (item.sink ?? 0),
      rabbitFrameWidth * scale, rabbitFrameHeight * scale);
  }

  function crab(ctx, palette, item) {
    const scuttle = Math.sin(item.gait * 1.8);
    ctx.scale(crabScale, crabScale);
    shadow(ctx, palette, 8, 1.9, 1);
    for (const side of [-1, 1]) {
      const twitch = scuttle * side;
      stroke(ctx, palette.red, 0.86, [side * 3, 0, side * 5, 1.1, side * 6.9, 2 + twitch]);
      stroke(ctx, palette.tile, 0.9, [side * 3.4, -1, side * 5.5, 0, side * 7.5, 0.2 - twitch]);
      stroke(ctx, palette.red, 1.0, [side * 3.2, -2, side * 5.1, -2.8, side * 6.2, -3.4]);
      const lift = (item.clickPose || 0) * (side === item.clickSide ? 3.0 : 1.35);
      ellipse(ctx, palette.coral, side * 6.2, -4.25 + 0.35 * twitch - lift, 1.65, 1.45);
      fill(ctx, palette.coral, [side * 5, -4.5 - lift, side * 5.25, -6 - lift, side * 6.3, -4.8 - lift]);
    }
    ellipse(ctx, palette.red, 0, -1.5, 4.65, 2.55);
    ellipse(ctx, palette.coral, -0.3, -2.2, 4.4, 1.9);
    ellipse(ctx, palette.ink, -1.9, -4.1, 0.63, 0.8);
    ellipse(ctx, palette.ink, 1.9, -4.1, 0.63, 0.8);
  }

  function lighthouse(ctx, palette, lamp) {
    shadow(ctx, palette, 17, 4.8, 6);
    fill(ctx, palette.stone, [-14, 1, -11, -5, 10, -5, 15, 0, 10, 5, -11, 5]);
    fill(ctx, palette.ivory, [-9, 0, -6, -47, 6, -47, 9, 0]);
    fill(ctx, palette.linen, [1, 0, 1, -47, 6, -47, 9, 0]);
    fill(ctx, palette.tile, [-7.7, -19, -6.9, -31, 7, -31, 7.9, -19]);
    fill(ctx, palette.red, [1, -19, 1, -31, 7, -31, 7.9, -19]);
    fill(ctx, palette.deepBlue, [-2.4, 0, -2.4, -8.5, 0, -10.6, 2.7, -8.5, 2.7, 0]);
    fill(ctx, palette.ink, [-2, -16.3, -1.7, -19.8, 1.7, -19.8, 2, -16.3]);
    fill(ctx, palette.ink, [-11, -48, 11, -48, 9, -43.2, -9, -43.2]);
    fill(ctx, palette.cream, [-10.2, -49, 10.2, -49, 10.2, -47, -10.2, -47]);
    fill(ctx, palette.deepBlue, [-7.4, -49, -7.4, -58.6, 7.4, -58.6, 7.4, -49]);
    fill(ctx, palette.mint, [-5.6, -50, -5.6, -57.2, 5.6, -57.2, 5.6, -50]);
    if (lamp > 0.03) {
      ctx.globalAlpha *= clamp(0.34 + lamp, 0, 1);
      ellipse(ctx, '#fff0bd', 0, -53.6, 4.1, 3.45);
      ctx.globalAlpha /= clamp(0.34 + lamp, 0, 1);
    }
    stroke(ctx, palette.ink, 0.9, [0, -49, 0, -58.6]);
    fill(ctx, palette.tile, [-9.7, -57.8, 0, -66, 9.7, -57.8]);
    fill(ctx, palette.red, [0, -66, 9.7, -57.8, 1.5, -57.8]);
    ellipse(ctx, palette.yellow, 0, -66.4, 1.1, 1.1);
  }

  function drawBeam(ctx, beacon, angle, reach, strength) {
    const x = beacon.x;
    const y = beacon.y - 53.6;
    const horizontal = Math.cos(angle);
    const vertical = Math.sin(angle);
    const endX = x + horizontal * reach;
    const endY = y + vertical * reach * 0.52;
    const gradient = ctx.createLinearGradient(x, y, endX, endY);
    gradient.addColorStop(0, `rgba(255,235,176,${strength * 0.49})`);
    gradient.addColorStop(0.2, `rgba(255,236,191,${strength * 0.26})`);
    gradient.addColorStop(1, 'rgba(255,230,184,0)');
    const spread = reach * 0.16;
    fill(ctx, gradient, [x, y, endX - vertical * spread, endY + horizontal * spread * 0.62,
      endX + vertical * spread, endY - horizontal * spread * 0.62]);
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return {
      layout() {}, setExclusions() {}, draw() {}, move() {}, leave() {},
      click() { return false; }, clickBird() { return false; },
      clickObject() { return false; }, ripple() { return false; }
    };

    let width = 0;
    let height = 0;
    let terrain = () => -Infinity;
    let routeTerrain = terrain;
    let exclusions = [];
    let pointer = null;
    let beacon = null;
    let movers = [];
    let drawn = [];
    let lastTime = null;
    let lastPalette = '';
    let palette = {};
    let seed = 0;
    let hasPaint = false;
    const ripples = [];
    const rabbits = [];
    let rabbitHome = null;
    let rabbitDepth = 42.5;
    let rabbitSerial = 0;
    let rabbitStage = 'growth';
    let rabbitStageAt = null;
    let rabbitGrowthStartedAt = null;
    let rabbitRepopulateAt = 0;
    const alligators = window.BeachAlligators?.create(open);

    function open(x, y, pad) {
      return x >= pad && x <= width - pad && y >= pad && y <= height - pad
        && !exclusions.some(rectangle => inside(rectangle, x, y, pad));
    }

    function inHabitat(x, y, type, sample, pad = type.radius, low = type.low) {
      if (!open(x, y, pad)) return false;
      const distance = sample(x, y);
      return distance >= low && distance <= type.high;
    }

    function beaconFits(candidate, sample) {
      const { x, y } = candidate;
      const distance = sample(x, y);
      if (distance < 21 || distance > 115 || y < 87 || !open(x, y, 22)) return false;
      if (sample(x - 10, y + 3) < 12 || sample(x + 10, y + 3) < 12) return false;
      return !exclusions.some(rectangle => rectangle.x < x + 17 && rectangle.x + rectangle.width > x - 17
        && rectangle.y < y + 7 && rectangle.y + rectangle.height > y - 70);
    }

    function routeFits(route, type, low = type.low) {
      const count = Math.ceil(route.length / 9);
      const clearance = type.radius + (type.type === 'pelican' ? 16 : 5);
      for (let step = 0; step <= count; step++) {
        const distance = (step / count - 0.5) * route.length;
        if (!inHabitat(route.x + distance * route.dx, route.y + distance * route.dy,
          type, routeTerrain, clearance, low)) return false;
      }
      return true;
    }

    function formationRoute(leader, index, type) {
      if (!leader || type.type !== 'pelican') return null;
      const row = Math.ceil(index / 2);
      const side = index % 2 ? -1 : 1;
      const route = { ...leader, x: leader.x - row * (leader.dx * 39 + side * leader.dy * 31),
        y: leader.y + row * (side * leader.dx * 31 - leader.dy * 39) };
      return routeFits(route, type) ? route : null;
    }

    function findRoute(type, candidates, preferred, spacing, low = type.low) {
      const clear = point => preferred.every(item => Math.hypot(item.x - point.x, item.y - point.y) >= spacing);
      for (const point of candidates) {
        if (point.distance < low || point.distance > type.high || !open(point.x, point.y, type.radius + 5)
          || !clear(point)) continue;

        const gradientX = routeTerrain(point.x + 12, point.y) - routeTerrain(point.x - 12, point.y);
        const gradientY = routeTerrain(point.x, point.y + 12) - routeTerrain(point.x, point.y - 12);
        const tangent = Math.atan2(-gradientX, gradientY);
        const heading = type.low === -Infinity ? point.rank * 1.18 - 0.59 : tangent;
        const main = Number.isFinite(heading) ? heading : 0;
        const maxLength = type.length * (0.78 + point.rank * 0.32);
        const angles = [main, main + Math.PI / 3];
        const lengths = [maxLength, maxLength * 0.61, maxLength * 0.36];
        for (const length of lengths) {
          for (const angle of angles) {
            const route = { x: point.x, y: point.y, length, dx: Math.cos(angle), dy: Math.sin(angle) };
            if (routeFits(route, type, low)) return route;
          }
        }
      }
      return null;
    }

    function layout(environment, settings) {
      ({ width, height, terrain, exclusions = [] } = environment);
      routeTerrain = environment.routeTerrain || terrain;
      const dpr = environment.dpr || 1;
      const pixelsWide = Math.max(1, Math.round(width * dpr));
      const pixelsHigh = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
        hasPaint = false;
      }
      ctx.setTransform(pixelsWide / Math.max(1, width), 0, 0, pixelsHigh / Math.max(1, height), 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const currentSeed = number(settings.seed, 583);
      const changedSeed = currentSeed !== seed;
      if (changedSeed) {
        seed = currentSeed;
        movers = [];
        beacon = null;
      }

      const density = fraction(settings.decorationDensity);
      let candidates;
      function candidatePoints() {
        if (candidates) return candidates;
        candidates = [];
        const grid = Math.max(19, Math.sqrt(width * height / 3000));
        for (let row = 0; row * grid + 12 < height - 12; row++) {
          for (let column = 0; column * grid + 12 < width - 12; column++) {
            const rank = random(seed + row * 919 + column * 4133);
            const x = (column + 0.3 + rank * 0.4) * grid;
            const y = (row + 0.7 - rank * 0.4) * grid;
            candidates.push({ x, y, rank, distance: routeTerrain(x, y) });
          }
        }
        candidates.sort((first, second) => first.rank - second.rank);
        return candidates;
      }

      if (Number(settings.lighthouse ?? 1) === 0) beacon = null;
      else if (!beacon || !beaconFits(beacon, routeTerrain)) {
        beacon = null;
        let best = Infinity;
        for (const point of candidatePoints()) {
          if (!beaconFits(point, routeTerrain)) continue;
          const score = Math.abs(point.distance - 36) + point.rank * 23
            + Math.abs(point.y / height - 0.63) * 48;
          if (score < best) {
            best = score;
            beacon = { ...point, type: { type: 'lighthouse', radius: 16 } };
          }
        }
      }

      const previous = movers;
      movers = [];
      for (const type of species) {
        const limit = Number(settings[type.enabled] ?? 1) === 0 ? 0
          : Math.round(clamp(number(settings[type.count], type.initial), 0, type.limit));
        const planned = [];
        let leaderPhase;
        const spacing = type.radius * (4.8 - density * 2.25);
        for (let index = 0; index < limit; index++) {
          const id = `${type.type}:${index}`;
          const former = previous.find(item => item.id === id);
          const retained = former && routeFits(former.route, type);
          const formation = retained ? null : formationRoute(planned[0], index, type);
          const route = retained ? former.route : formation || findRoute(type, candidatePoints(), planned, spacing);
          if (!route) continue;
          const variation = random(seed + index * 1613 + type.length * 799);
          if (former) former.route = route;
          const item = former || {
            id, type, route, phase: route === formation ? leaderPhase - index * 0.085 : variation * tau,
            gait: variation * tau, variant: Math.floor(variation * 4),
            near: false, facing: 1, reactX: 0, reactY: 0, opacity: 0,
          };
          if (!former && type.type === 'pelican') {
            item.flightOffset = variation;
            item.flightBank = 0;
          }
          leaderPhase ??= item.phase;
          planned.push(route);
          movers.push(item);
        }
      }
      setRabbitHabitat(settings, candidatePoints, changedSeed);
      alligators?.layout(environment, candidatePoints(), seed);
      drawn = [];
    }

    function rabbitGroundClear(x, y, pad = rabbitType.radius) {
      return open(x, y, pad) && !(beacon && Math.abs(x - beacon.x) < pad + 14
        && y >= beacon.y - 68 && y <= beacon.y + pad + 7);
    }

    function rabbitHabitat(x, y, minimum = rabbitDepth, knownDepth) {
      return rabbitGroundClear(x, y) && (knownDepth ?? terrain(x, y)) >= minimum;
    }

    function setRabbitHabitat(settings, candidatePoints, changedSeed) {
      if (changedSeed || Number(settings.leccamuffo ?? 1) === 0) {
        rabbitHome = null;
        rabbits.length = 0;
        rabbitStage = 'growth';
        rabbitStageAt = null;
        rabbitGrowthStartedAt = null;
        rabbitRepopulateAt = 0;
        rabbitSerial = 0;
      }
      if (Number(settings.leccamuffo ?? 1) === 0) return;
      rabbitDepth = rabbitGroundDepth(settings);
      if (rabbitHome && rabbitGroundClear(rabbitHome.x, rabbitHome.y, rabbitType.radius + 5)
        && routeTerrain(rabbitHome.x, rabbitHome.y) >= rabbitDepth) return;

      rabbitHome = null;
      let best = Infinity;
      for (const point of candidatePoints()) {
        if (point.distance < rabbitDepth || !rabbitGroundClear(point.x, point.y, rabbitType.radius + 11)) continue;
        const score = Math.abs(point.distance - (rabbitDepth + 24)) * 0.006 + point.rank;
        if (score < best) {
          best = score;
          rabbitHome = point;
        }
      }
    }

    function rabbitSpace(x, y, rabbit, spacing = 11) {
      return rabbits.every(other => other === rabbit || other.lostAt != null
        || (x - other.x) ** 2 + (y - other.y) ** 2 >= spacing * spacing);
    }

    function addRabbit(origin, time, founder) {
      if (!origin) return false;
      const angle = random(seed + rabbitSerial * 977 + Math.floor(time) * 389) * tau;
      const reach = founder ? 23 : 15;
      for (let attempt = 0; attempt < 12; attempt++) {
        const direction = angle + attempt * 2.4;
        const distance = reach + 7 * (attempt % 4);
        const x = origin.x + Math.cos(direction) * distance;
        const y = origin.y + Math.sin(direction) * distance;
        if (!rabbitHabitat(x, y) || !rabbitSpace(x, y, null, 16)) continue;
        const serial = ++rabbitSerial;
        rabbits.push({ type: rabbitType, x, y, founder, serial, bornAt: time, opacity: 0,
          size: founder ? 1 : 0.63, facing: Math.cos(angle) >= 0 ? 1 : -1,
          heading: angle, target: angle, nextPlan: time + 0.09 * (serial % 5), runTime: 0 });
        return true;
      }
      return false;
    }

    function rabbitUnderThreat(rabbit, surge, depth) {
      if (!surge?.warning && !surge?.rinse) return false;
      if (depth > surge.runup + 13) return false;
      if (rabbit.checkedSurge == null || surge.progress < rabbit.checkedSurge) {
        rabbit.exposed = Boolean(window.BeachSurge?.coastExposed(terrain, rabbit.x, rabbit.y, depth));
      }
      rabbit.checkedSurge = surge.progress;
      return rabbit.exposed;
    }

    function headInland(rabbit, depth) {
      const x = rabbit.x, y = rabbit.y;
      const dx = terrain(x + 9, y) - terrain(x - 9, y);
      const dy = terrain(x, y + 9) - terrain(x, y - 9);
      const uphill = Math.atan2(dy, dx);
      let best = depth - 16;
      let escape = rabbit.heading;
      for (const offset of rabbitEscapeAngles) {
        const direction = uphill + offset;
        const vx = Math.cos(direction), vy = Math.sin(direction);
        const nearer = terrain(x + vx * 16, y + vy * 16);
        const aheadX = x + vx * 36, aheadY = y + vy * 36;
        if (!rabbitGroundClear(aheadX, aheadY) || nearer < Math.min(rabbitDepth, depth) - 2) continue;
        const safety = terrain(aheadX, aheadY) - Math.abs(offset) * 2;
        if (safety > best) {
          best = safety;
          escape = direction;
        }
      }
      return escape;
    }

    function planRabbit(rabbit, time, depth, alarm, partner) {
      rabbit.nextPlan = time + (alarm ? 0.32 : 0.72) + 0.04 * (rabbit.serial % 5);
      if (alarm) {
        rabbit.target = headInland(rabbit, depth);
        return;
      }
      if (rabbit.startledUntil > time) {
        rabbit.target = rabbit.startledHeading;
        return;
      }
      if (rabbit.leaveAt != null) {
        rabbit.target = Math.atan2(rabbit.y - rabbitHome.y, rabbit.x - rabbitHome.x);
        return;
      }

      const meeting = partner && rabbitStage === 'growth' && time >= rabbitStageAt - 2.3;
      const destination = meeting ? partner : rabbitHome;
      const dx = destination.x - rabbit.x, dy = destination.y - rabbit.y;
      const distance = Math.hypot(dx, dy);
      const noise = random(seed + Math.floor(time * 1.7) * 619 + rabbit.serial * 4447);
      if (!meeting && !rabbit.founder && noise > 0.62) {
        const neighbor = rabbits.find(other => other !== rabbit && other.lostAt == null
          && (other.x - rabbit.x) ** 2 + (other.y - rabbit.y) ** 2 < 20 ** 2);
        if (neighbor) {
          rabbit.pauseUntil = time + 0.22;
          rabbit.facing = Math.sign(neighbor.x - rabbit.x) || rabbit.facing;
          rabbit.target = Math.atan2(neighbor.y - rabbit.y, neighbor.x - rabbit.x) + 0.7;
          return;
        }
      }
      if (meeting && distance <= 24) {
        rabbit.pauseUntil = time + 0.23 + noise * 0.18;
        rabbit.facing = Math.sign(dx) || rabbit.facing;
        return;
      }
      const towards = Math.atan2(dy, dx);
      const distanceLimit = rabbit.founder ? 86 : 51 + rabbit.size * 21;
      rabbit.target = meeting || distance > distanceLimit ? towards : rabbit.heading + (noise - 0.5) * 1.7;
      if (!meeting && noise > 0.94) rabbit.pauseUntil = time + 0.35;
    }

    function stepRabbit(rabbit, time, delta, speed, surge, partner) {
      const age = time - rabbit.bornAt;
      if (rabbit.lostAt != null) {
        const elapsed = time - rabbit.lostAt;
        rabbit.opacity = Math.max(0, 1 - elapsed / 1.35);
        rabbit.sink = 4 * (1 - rabbit.opacity);
        return;
      }
      rabbit.size = rabbit.founder ? 1 : 0.63 + 0.37 * Math.min(1, age / 27);
      rabbit.opacity = Math.min(1, age * 3);

      if (rabbit.leaveAt != null) rabbit.opacity *= Math.max(0, 1 - (time - rabbit.leaveAt) / 1.4);

      const depth = terrain(rabbit.x, rabbit.y);
      if (!surge) rabbit.checkedSurge = null;
      const alarm = rabbitUnderThreat(rabbit, surge, depth);
      if (alarm !== rabbit.alarmed) rabbit.nextPlan = time;
      rabbit.alarmed = alarm;
      if (alarm && surge.rinse && depth < surge.front - 1) {
        rabbit.submerged = (rabbit.submerged ?? 0) + delta;
        if (rabbit.submerged > 0.53 - surge.strength * 0.23) {
          rabbit.lostAt = time;
          rabbit.runTime = rabbitFrameTime * 5;
          return;
        }
      } else rabbit.submerged = 0;

      if (!rabbitHabitat(rabbit.x, rabbit.y, alarm ? -2 : rabbitDepth, depth)) {
        rabbit.opacity = 0;
        rabbit.target = headInland(rabbit, depth);
        if (!alarm && (depth < rabbitDepth - 8 || !open(rabbit.x, rabbit.y, rabbitType.radius))) {
          rabbit.relocate = true;
          return;
        }
      } else if (time >= rabbit.nextPlan) planRabbit(rabbit, time, depth, alarm, partner);
      if (!alarm && rabbit.pauseUntil > time && !(rabbit.startledUntil > time)) {
        rabbit.runTime = 0;
        return;
      }

      const turn = Math.atan2(Math.sin(rabbit.target - rabbit.heading), Math.cos(rabbit.target - rabbit.heading));
      rabbit.heading += clamp(turn, -delta * 5.4, delta * 5.4);
      const pace = alarm ? 86 : rabbit.startledUntil > time ? 62 : 18 + 34 * speed;
      const step = delta * pace * (0.78 + 0.22 * rabbit.size);
      const cos = Math.cos(rabbit.heading), sin = Math.sin(rabbit.heading);
      const x = rabbit.x + cos * step, y = rabbit.y + sin * step;
      if (!rabbitHabitat(x, y, Math.min(depth, alarm ? 0 : rabbitDepth)) || !rabbitSpace(x, y, rabbit, 9.5)) {
        const newBearing = rabbit.heading + (rabbit.serial % 2 ? 1 : -1) * (alarm ? 0.85 : 1.24);
        rabbit.target = newBearing;
        if (alarm) rabbit.nextPlan = Math.max(rabbit.nextPlan, time + 0.12);
        return;
      }
      rabbit.x = x;
      rabbit.y = y;
      if (Math.abs(cos) > 0.16) rabbit.facing = Math.sign(cos);
      rabbit.runTime = (rabbit.runTime + delta * (pace / 34)) % rabbitCycle;
    }

    function advanceRabbitColony(time, limit, founders) {
      rabbitStageAt ??= time + 6 + random(seed) * 1.4;
      if (rabbitStage === 'growth') {
        rabbitGrowthStartedAt ??= time;
        if (rabbits.length >= limit || time - rabbitGrowthStartedAt >= 100) {
          rabbitStage = 'full';
          rabbitStageAt = time + 11;
        } else if (time >= rabbitStageAt && founders.length === 2
          && Math.hypot(founders[0].x - founders[1].x, founders[0].y - founders[1].y) <= 42) {
          const parent = founders[rabbitSerial % 2];
          const born = addRabbit(parent, time, false);
          rabbitStageAt = time + (born ? 4.4 + random(seed + rabbitSerial * 851) : 0.85);
        }
      } else if (rabbitStage === 'full' && (time >= rabbitStageAt || rabbits.length > limit)) {
        rabbitStage = 'departures';
        rabbitStageAt = time;
      } else if (rabbitStage === 'departures' && time >= rabbitStageAt) {
        const leaving = rabbits.findLast(rabbit => !rabbit.founder && rabbit.leaveAt == null);
        if (leaving) {
          leaving.leaveAt = time;
          rabbitStageAt = time + 0.86;
        } else {
          rabbitStage = 'rest';
          rabbitStageAt = time + 8;
        }
      } else if (rabbitStage === 'rest' && time >= rabbitStageAt) {
        rabbitStage = 'growth';
        rabbitGrowthStartedAt = time;
        rabbitStageAt = time + 4;
      }
    }

    function updateRabbits(time, delta, settings, surge, visible) {
      if (!rabbitHome || !rabbitSheet?.complete || !rabbitSheet.naturalWidth || Number(settings.leccamuffo ?? 1) === 0) return;
      const limit = Math.round(clamp(number(settings.leccamuffoPopulationLimit, 15), 2, 15));
      const speed = fraction(settings.leccamuffoSpeed, 54);
      if (surge?.warning || surge?.rinse) rabbitRepopulateAt = time + 4.8;
      for (let index = rabbits.length - 1; index >= 0; index--) {
        const rabbit = rabbits[index];
        const aboveLimit = rabbits.length > limit && !rabbit.founder;
        if (aboveLimit || rabbit.relocate || (rabbit.lostAt != null && time - rabbit.lostAt >= 1.35)
          || (rabbit.leaveAt != null && time - rabbit.leaveAt >= 1.4)) rabbits.splice(index, 1);
      }
      if (!rabbits.length) {
        rabbitStage = 'growth';
        rabbitStageAt = null;
        rabbitGrowthStartedAt = null;
      }
      const founders = rabbits.filter(rabbit => rabbit.founder && rabbit.lostAt == null);
      if (time >= rabbitRepopulateAt) {
        if (founders.length < 2 && rabbits.length < limit) {
          const missing = 2 - founders.length;
          for (let index = 0; index < missing && rabbits.length < limit; index++) {
            if (addRabbit(rabbitHome, time, true)) founders.push(rabbits[rabbits.length - 1]);
          }
          if (founders.length < 2) rabbitRepopulateAt = time + 2.4;
        }
        advanceRabbitColony(time, limit, founders);
      }
      for (const rabbit of rabbits) {
        const partner = rabbit === founders[0] ? founders[1] : rabbit === founders[1] ? founders[0] : null;
        stepRabbit(rabbit, time, delta, speed, surge, partner);
        if (rabbit.opacity > 0) visible.push(rabbit);
      }
    }

    function rabbitHit(rabbit, x, y) {
      const radius = 8.5 * rabbit.size;
      return ((x - rabbit.x) / radius) ** 2 + ((y - rabbit.y + radius * 0.72) / (radius * 1.16)) ** 2 <= 1;
    }

    function startleRabbit(rabbit, x, y) {
      if (rabbit.startledUntil > lastTime) return;
      const dx = rabbit.x - x, dy = rabbit.y - y - rabbit.size * 5;
      rabbit.startledHeading = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : rabbit.heading;
      rabbit.startledUntil = lastTime + 0.75;
      rabbit.nextPlan = lastTime;
    }

    function tint(lighting, brightness) {
      const factors = lighting.decor || initialLight;
      const quantized = factors.map(value => Math.round(value * brightness * 64));
      const key = quantized.join(',');
      if (lastPalette === key) return;
      lastPalette = key;
      palette = Object.fromEntries(Object.entries(colors).map(([name, rgb]) => [name,
        `rgb(${rgb.map((value, index) => clamp(Math.round(value * quantized[index] / 64), 0, 255)).join(',')})`]));
    }

    function setFlightHeading(item, delta, acrossReach) {
      const { phase, route } = item;
      const forward = -Math.sin(phase) * route.length / 2;
      const lateral = Math.cos(phase) * acrossReach;
      const dx = route.dx * forward - route.dy * lateral;
      const dy = route.dy * forward + route.dx * lateral;
      const ideal = Math.atan2(dy, dx);
      item.flightHeading ??= ideal;
      const difference = ideal - item.flightHeading;
      const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
      item.flightHeading += clamp(turn, -delta * 2.8, delta * 2.8);
      const leaning = clamp(turn * 0.37, -0.14, 0.14);
      item.flightBank += (leaning - item.flightBank) * Math.min(1, delta * 4);
    }

    function birdEffects(settings) {
      return Number(settings.interactiveEffects ?? 1) !== 0 && Number(settings.birdInteractions ?? 1) !== 0;
    }

    function clickPose(item, time, effects) {
      if (!effects || item.clickedAt == null) return 0;
      const duration = item.type.type === 'lighthouse' ? 1.25 : 0.83;
      const age = (time - item.clickedAt) / duration;
      return age >= 1 ? 0 : ramp(0, 0.26, age) * (1 - ramp(0.40, 1, age));
    }

    function setPelicanEvasion(item, side, fromWave) {
      const sine = Math.sin(item.drawnHeading), cosine = Math.cos(item.drawnHeading);
      item.flightReaction = { start: lastTime, age: 0, strength: 0, side, dx: 0, dy: 0, fromWave };
      for (const direction of [side, -side]) {
        const moveX = -sine * direction * 13, moveY = cosine * direction * 13;
        if (!inHabitat(item.x + moveX, item.y + moveY, item.type, terrain)) continue;
        Object.assign(item.flightReaction, { side: direction, dx: moveX, dy: moveY });
        break;
      }
    }

    function beginGroundEscape(item, x, y, surge) {
      if (!surge?.warning && !surge?.rinse) return null;
      const depth = terrain(x, y);
      if (depth < item.type.low || depth > surge.runup + 10) return null;
      item.waveExposed ??= window.BeachSurge.coastExposed(terrain, x, y, depth);
      return item.waveExposed ? { x, y, direction: null, nextTurn: 0, covered: 0 } : null;
    }

    function retreatToRoute(item, escape, x, y, time, delta, clear) {
      escape.recededAt ??= time;
      const elapsed = time - escape.recededAt;
      const distance = Math.hypot(x - escape.x, y - escape.y);
      if (distance < 2 || elapsed > 9) {
        item.escape = null;
        item.waveOpacity = 1;
        return;
      }
      const blend = Math.min(1, delta * 23 / distance);
      const nextX = escape.x + (x - escape.x) * blend;
      const nextY = escape.y + (y - escape.y) * blend;
      if (clear(nextX, nextY) && terrain(nextX, nextY) >= item.type.low - 2) {
        escape.x = nextX;
        escape.y = nextY;
      }
    }

    function groundWave(item, x, y, time, delta, surge) {
      if (!surge && !item.escape) {
        item.waveExposed = undefined;
        return;
      }
      const fleeing = surge ? alligators?.walkerPosition(item) : null;
      item.escape ||= beginGroundEscape(item, fleeing?.x ?? x, fleeing?.y ?? y, surge);
      const escape = item.escape;
      if (!escape) return;
      const clear = (px, py) => open(px, py, item.type.radius);
      item.waveOpacity = 1;
      item.sink = 0;
      if (escape.lostAt != null) {
        item.waveOpacity = Math.max(0, 1 - (time - escape.lostAt) / 1.1);
        item.sink = (1 - item.waveOpacity) * 3;
        if (!surge) escape.recededAt ??= time;
        if (escape.recededAt != null && time - escape.recededAt > 2.4 + item.variant * 0.6) {
          item.escape = null;
          item.returnedAt = time;
          return;
        }
      } else if (!surge) {
        retreatToRoute(item, escape, x, y, time, delta, clear);
        if (!item.escape) return;
      } else {
        const depth = terrain(escape.x, escape.y);
        if (time >= escape.nextTurn) {
          escape.direction = depth < surge.runup + 4 ? window.BeachSurge.inland(terrain, escape.x, escape.y, 13, clear) : null;
          escape.nextTurn = time + 0.16 + 0.026 * item.variant;
        }
        if (escape.direction) {
          const distance = delta * (item.type.type === 'walker' ? 43 : 24);
          const nextX = escape.x + escape.direction.x * distance;
          const nextY = escape.y + escape.direction.y * distance;
          if (clear(nextX, nextY) && terrain(nextX, nextY) >= depth - 1) {
            escape.x = nextX;
            escape.y = nextY;
            item.facing = Math.sign(escape.direction.x) || item.facing;
            item.gait = (item.gait + delta * 13) % tau;
          }
        }
        escape.covered = surge.rinse && terrain(escape.x, escape.y) < surge.front - 3 ? escape.covered + delta : 0;
        if (escape.covered > 0.36) escape.lostAt = time;
      }
      item.x = escape.x;
      item.y = escape.y;
      return item.waveOpacity > 0 && clear(item.x, item.y);
    }

    function boatDrift(item, time, delta, surge) {
      const wave = item.waveDrift;
      const clear = (x, y) => open(x, y, item.type.radius);
      window.BeachSurge.carry(wave, surge, delta, terrain, clear);
      if (wave.done) {
        item.waveDrift = null;
        item.phase += Math.PI * 0.84 + random(seed + Math.floor(time * 40) + item.variant * 67) * 1.6;
        item.variant = (item.variant + 1) % 4;
        item.clickedAt = null;
        item.clickPose = 0;
        item.launchedAt = time;
        return;
      }
      item.x = wave.x;
      item.y = wave.y;
      item.waveOpacity = wave.opacity;
      const forward = Math.cos(wave.heading);
      if (Math.abs(forward) > 0.24) item.facing = Math.sign(forward);
      return wave.opacity > 0 && clear(item.x, item.y);
    }

    function animate(item, time, delta, settings, surge) {
      const { type, route } = item;
      const isPelican = type.type === 'pelican';
      const isBoat = type.type === 'boat';
      if (isBoat && item.waveDrift) {
        item.clickPose = clickPose(item, time, Number(settings.interactiveEffects ?? 1) !== 0);
        const drifting = boatDrift(item, time, delta, surge);
        if (drifting !== undefined) return drifting;
      }
      if (isBoat && item.launchedAt != null) {
        item.waveOpacity = ramp(0, 0.83, time - item.launchedAt);
        if (item.waveOpacity === 1) item.launchedAt = null;
      }
      const speed = fraction(settings[type.speed], isPelican ? 35 : 50);
      const turning = -Math.sin(item.phase);
      const footSpeed = type.rate * speed * 1.65;
      item.phase = (item.phase + delta * footSpeed * 2 / route.length) % tau;
      item.gait = (item.gait + delta * speed * 10 * (0.2 + 0.8 * Math.abs(turning))) % tau;
      if (Math.abs(turning * route.dx) > 0.11) item.facing = Math.sign(turning * route.dx);
      const acrossReach = isPelican ? 13 : type.type === 'boat' ? 3.5 : 2;
      const across = Math.sin(item.phase) * acrossReach;
      if (isPelican) setFlightHeading(item, delta, acrossReach);
      const along = Math.cos(item.phase) * route.length / 2;
      const x = route.x + route.dx * along - route.dy * across;
      const y = route.y + route.dy * along + route.dx * across;
      const radius = type.type === 'crab' ? 24 : type.radius + 8;
      const distance = pointer ? Math.hypot(x - pointer.x, y - pointer.y) : Infinity;
      const effects = isPelican ? birdEffects(settings) : Number(settings.interactiveEffects ?? 1) !== 0;
      const near = distance < radius && effects;
      const strength = near && type.type === 'crab' ? (1 - distance / radius) * 7 : 0;
      const avoidX = strength * (x - (pointer?.x ?? x)) / Math.max(2, distance);
      const avoidY = strength * (y - (pointer?.y ?? y)) / Math.max(2, distance);
      item.reactX += (avoidX - item.reactX) * Math.min(1, delta * 6);
      item.reactY += (avoidY - item.reactY) * Math.min(1, delta * 6);

      item.near = near;
      item.clickPose = clickPose(item, time, effects);
      if (type.type === 'walker') {
        if (item.clickPose) item.facing = item.clickSide;
        else if (near && Math.abs(turning) < 0.45) item.facing = Math.sign(pointer.x - x) || item.facing;
      }
      if (type.type === 'walker' || type.type === 'crab') {
        const escaping = groundWave(item, x, y, time, delta, surge);
        if (escaping !== undefined) return escaping;
        if (item.returnedAt != null) {
          item.waveOpacity = ramp(0, 0.8, time - item.returnedAt);
          item.sink = 0;
          if (item.waveOpacity === 1) item.returnedAt = null;
        }
      }
      if (isPelican && !surge) item.evadedWave = false;
      if (isPelican && surge?.warning && !item.evadedWave && !item.flightReaction && Number.isFinite(item.drawnHeading)
        && Math.abs(-terrain(x, y) - surge.crest) < 31) {
        setPelicanEvasion(item, item.variant % 2 ? 1 : -1, true);
        item.evadedWave = true;
      }
      if (isPelican && item.flightReaction) {
        const reaction = item.flightReaction;
        reaction.age = time - reaction.start;
        if ((!effects && !reaction.fromWave) || reaction.age >= pelicanReactionTime) item.flightReaction = null;
        else {
          reaction.strength = ramp(0, 0.26, reaction.age) * (1 - ramp(0.28, pelicanReactionTime, reaction.age));
          const evadeX = x + reaction.dx * reaction.strength;
          const evadeY = y + reaction.dy * reaction.strength;
          if (inHabitat(evadeX, evadeY, type, terrain)) {
            item.x = evadeX;
            item.y = evadeY;
            return true;
          }
        }
      }
      let reactX = item.reactX, reactY = item.reactY;
      if (isBoat) {
        const boatX = item.x ?? x, boatY = item.y ?? y;
        if (!surge) item.waveProbe = null;
        else if (item.waveProbe !== Math.floor(surge.progress * 18)
          && window.BeachSurge.intercepts(surge, terrain(boatX, boatY))) {
          item.waveProbe = Math.floor(surge.progress * 18);
          const wave = window.BeachSurge.capture(surge, boatX, boatY, terrain, (px, py) => open(px, py, type.radius));
          if (wave) {
            item.waveDrift = wave;
            item.clickPose = 0;
            return boatDrift(item, time, delta, surge);
          }
        }
      } else if (type.type === 'crab' && item.clickPose) {
        reactX += route.dx * item.clickPose * item.clickSide * 4.5;
        reactY += route.dy * item.clickPose * item.clickSide * 4.5;
      }
      if (inHabitat(x + reactX, y + reactY, type, terrain)) {
        item.x = x + reactX;
        item.y = y + reactY;
        return true;
      }
      item.x = x;
      item.y = y;
      return inHabitat(x, y, type, terrain);
    }

    function ring(x, y, radius, alpha, segments) {
      if (alpha <= 0) return;
      ctx.strokeStyle = `rgba(231,251,242,${alpha})`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      let adjoining = false;
      for (let index = 0; index <= segments; index++) {
        const angle = tau * index / segments;
        const pointX = x + Math.cos(angle) * radius;
        const pointY = y + Math.sin(angle) * radius * 0.51;
        const clear = terrain(pointX, pointY) < -1 && open(pointX, pointY, 0);
        if (clear) {
          if (adjoining) ctx.lineTo(pointX, pointY);
          else ctx.moveTo(pointX, pointY);
        }
        adjoining = clear;
      }
      ctx.stroke();
    }

    function draw(time, settings, lighting, tsunamiProgress = -1, surge = null, aerial = []) {
      if (!surge && tsunamiProgress > 0) {
        surge = window.BeachSurge?.at(tsunamiProgress, settings.sigma, number(settings.tsunamiIntensity, 75), width, height);
      }
      const delta = lastTime === null ? 0 : clamp(time - lastTime, 0, 0.12);
      lastTime = time;
      const effects = Number(settings.interactiveEffects ?? 1) !== 0;
      if (!effects) ripples.length = 0;
      if (hasPaint) ctx.clearRect(0, 0, width, height);
      hasPaint = false;
      if (!movers.length && !beacon && !ripples.length && !rabbitHome && !alligators && !aerial.length) return;
      const brightness = fraction(settings.brightness, 100);
      tint(lighting, brightness);
      for (const bird of aerial) {
        if (bird.x < -54 || bird.x > width + 20 || bird.y < -75 || bird.y > height + 20) continue;
        ctx.save();
        gull(ctx, palette, bird, true);
        ctx.restore();
      }
      const ringSegments = Number(settings.quality ?? 1) > 0 ? 44 : 26;
      for (let index = ripples.length - 1; index >= 0; index--) {
        const ripple = ripples[index];
        const age = time - ripple.start;
        if (age >= 1.65) {
          ripples.splice(index, 1);
          continue;
        }
        const fade = 1 - clamp(age / 1.65, 0, 1);
        const size = 3 + (1 - fade * fade) * 35;
        ring(ripple.x, ripple.y, size, fade * 0.46 * brightness, ringSegments);
        ring(ripple.x, ripple.y, size - 5, size > 10 ? fade * 0.18 * brightness : 0, ringSegments);
        hasPaint = true;
      }

      let glow = ((lighting.night || 0) + (lighting.sunset || 0) * 0.44 + (lighting.dawn || 0) * 0.25)
        * fraction(settings.lighthouseIntensity, 65) * brightness;
      let litBeacon = null;
      if (beacon && beaconFits(beacon, terrain)) {
        const signal = clickPose(beacon, time, effects);
        let alarm = 0;
        if (!surge) beacon.waveExposed = undefined;
        else if (surge.warning || surge.rinse) {
          const depth = terrain(beacon.x, beacon.y);
          if (depth < surge.runup + 15) {
            beacon.waveExposed ??= window.BeachSurge.coastExposed(terrain, beacon.x, beacon.y, depth);
            if (beacon.waveExposed) {
              alarm = surge.strength * (0.25 + 0.75 * Math.cos(time * 5) ** 2);
              if (surge.rinse && depth < surge.front - 12) glow *= 0.55 + 0.45 * Math.sin(time * 14) ** 2;
            }
          }
        }
        glow = Math.max(glow, (signal * 0.56 + alarm * 0.56) * brightness);
        if (glow > 0.018) {
          const rate = fraction(settings.lighthouseSpeed) * 0.87 + signal * 1.6 + alarm;
          beacon.angle = ((beacon.angle ?? -0.27) + delta * rate) % tau;
          drawBeam(ctx, beacon, beacon.angle, clamp(width * 0.28, 155, 480), glow);
        }
        litBeacon = beacon;
      }

      const visible = movers.filter(item => animate(item, time, delta, settings, surge));
      updateRabbits(time, delta, settings, surge, visible);
      if (alligators) {
        const walkers = visible.filter(item => item.type.type === 'walker');
        const reptiles = alligators.update(time, delta, walkers, surge, Number(settings.alligators ?? 1) !== 0);
        visible.push(...reptiles);
      }
      if (litBeacon) visible.push(litBeacon);
      // Use this order for painting and hit testing. Flight is above the ground plane.
      visible.sort((first, second) => Number(first.type.type === 'pelican') - Number(second.type.type === 'pelican')
        || first.y - second.y);
      for (const item of visible) {
        ctx.save();
        ctx.translate(item.x, item.y + (item.sink || 0));
        if (item.type.type === 'rabbit' || item.type.type === 'alligator') ctx.globalAlpha *= item.opacity;
        else if (item.waveOpacity != null) ctx.globalAlpha *= item.waveOpacity;
        if (item === litBeacon) lighthouse(ctx, palette, glow);
        else if (item.type.type === 'boat') sailboat(ctx, palette, item, time, lighting);
        else if (item.type.type === 'walker') walker(ctx, palette, item);
        else if (item.type.type === 'pelican') pelican(ctx, palette, item, time);
        else if (item.type.type === 'rabbit') rabbit(ctx, palette, item, lighting, brightness);
        else if (item.type.type === 'alligator') window.BeachAlligators.draw(ctx, palette, item, time);
        else crab(ctx, palette, item);
        ctx.restore();
      }
      for (const bird of aerial) {
        if (bird.x < -20 || bird.x > width + 20 || bird.y < -20 || bird.y > height + 20) continue;
        ctx.save();
        gull(ctx, palette, bird, false);
        ctx.restore();
      }
      hasPaint ||= visible.length > 0 || aerial.length > 0;
      drawn = visible;
    }

    function setExclusions(rectangles) { exclusions = rectangles; }
    function move(x, y) { pointer = Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null; }
    function leave() { pointer = null; }

    function clickBird(x, y, settings) {
      if (!birdEffects(settings) || Number(settings.pelicans ?? 1) === 0 || !open(x, y, 0)) return false;
      for (let index = drawn.length - 1; index >= 0; index--) {
        const item = drawn[index];
        if (item.type.type !== 'pelican' || !inHabitat(item.x, item.y, item.type, terrain)) continue;
        const dx = x - item.x, dy = y - item.y - item.flightBob;
        const cosine = Math.cos(item.drawnHeading), sine = Math.sin(item.drawnHeading);
        const front = (dx * cosine + dy * sine) / pelicanScale;
        const across = (-dx * sine + dy * cosine) / pelicanScale;
        const onBody = ((front - 4) / 25) ** 2 + (across / 10) ** 2 <= 1;
        const onWing = ((front + 7) / 13) ** 2 + (across / 26) ** 2 <= 1;
        if (!onBody && !onWing) continue;
        if (item.flightReaction) return true;

        const side = Math.abs(across) < 1 ? item.variant % 2 * 2 - 1 : -Math.sign(across);
        setPelicanEvasion(item, side, false);
        return true;
      }
      return false;
    }

    function objectHit(item, x, y) {
      const dx = x - item.x, dy = y - item.y - (item.sink || 0);
      if (item.type.type === 'alligator') return window.BeachAlligators?.hit(item, x, y) ?? false;
      if (item.type.type === 'rabbit') return item.lostAt == null && item.opacity >= 0.45 && rabbitHit(item, x, y);
      if (item === beacon) {
        return (Math.abs(dx) <= 16 && dy >= -7 && dy <= 6)
          || (Math.abs(dx) <= 9 && dy >= -65 && dy < -7)
          || (Math.abs(dx) <= 12 && dy >= -51 && dy <= -43);
      }
      if (item.type.type === 'walker') return Math.abs(dx) <= 8 && dy >= -20 && dy <= 4;
      if (item.type.type === 'crab') return (dx / 7) ** 2 + ((dy + 1) / 5) ** 2 <= 1;
      if (item.type.type === 'boat') {
        const roll = item.drawnRoll || 0;
        const horizontal = dx * item.facing;
        const front = Math.cos(roll) * horizontal + Math.sin(roll) * dy;
        const altitude = -Math.sin(roll) * horizontal + Math.cos(roll) * dy;
        const hull = (front / 20) ** 2 + ((altitude - 1) / 8) ** 2 <= 1;
        return hull || (altitude >= -28 && altitude <= 0 && Math.abs(front) < 4 + (altitude + 28) * 0.47);
      }
      return false;
    }

    function clickObject(x, y, settings) {
      if (Number(settings.interactiveEffects ?? 1) === 0 || !open(x, y, 0)) return false;
      for (let index = drawn.length - 1; index >= 0; index--) {
        const item = drawn[index];
        if (item.escape?.lostAt != null || (item.waveOpacity ?? 1) < 0.4 || !objectHit(item, x, y)) continue;
        if (item.type.type === 'alligator') return alligators?.click(item, lastTime) ?? false;
        if (item.type.type === 'rabbit') {
          if (Number(settings.leccamuffo ?? 1) === 0) continue;
          startleRabbit(item, x, y);
        } else if (item.clickedAt == null || lastTime - item.clickedAt > 0.95) {
          item.clickedAt = lastTime;
          item.clickSide = Math.sign(x - item.x) || item.facing || 1;
        }
        return true;
      }
      return false;
    }

    function ripple(x, y, settings) {
      if (Number(settings.interactiveEffects ?? 1) === 0 || !open(x, y, 0) || terrain(x, y) >= -2) return false;
      if (ripples.length === 7) ripples.shift();
      ripples.push({ x, y, start: lastTime ?? 0 });
      return true;
    }

    function click(x, y, settings) {
      return clickBird(x, y, settings) || clickObject(x, y, settings) || ripple(x, y, settings);
    }

    return { layout, setExclusions, draw, move, leave, click, clickBird, clickObject, ripple };
  }

  window.BeachScenery = { create };
})();
