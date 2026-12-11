'use strict';

const themePresets = [
  {quality: 1, speed: 22, palms: 4, kayaks: 2, birds: 3, sailboatCount: 2, walkerCount: 2, crabCount: 1, pelicanCount: 2, pelicanSpeed: 35,
    sailboatSpeed: 30, walkerSpeed: 36, crabSpeed: 32, lighthouse: 1},
  {quality: 1, speed: 32, palms: 7, kayaks: 3, birds: 6, sailboatCount: 5, walkerCount: 5, crabCount: 3, pelicanCount: 4, pelicanSpeed: 65,
    sailboatSpeed: 74, walkerSpeed: 68, crabSpeed: 76, lighthouse: 1},
  {quality: 0, speed: 9, palms: 2, kayaks: 0, birds: 1, sailboatCount: 1, walkerCount: 0, crabCount: 0, pelicanCount: 0, pelicanSpeed: 30,
    sailboatSpeed: 26, walkerSpeed: 36, crabSpeed: 36, lighthouse: 0},
];
const presetCounts = ['palms', 'kayaks', 'birds', 'sailboatCount', 'walkerCount', 'crabCount', 'pelicanCount', 'quality', 'lighthouse'];
const speedOptions = {
  speed: [5, 9, 14, 18, 22, 28, 36, 46, 58],
  sailboatSpeed: [0, 20, 35, 50, 75, 100],
  walkerSpeed: [0, 20, 35, 50, 75, 100],
  crabSpeed: [0, 20, 35, 50, 75, 100],
  pelicanSpeed: [0, 20, 35, 50, 75, 100],
};
const originalMotion = [0.78, 1.17, 0.62];
const builtIns = {brightness: [100, 30, 100], adaptive: [1, 0, 1, 1], seed: [seed, -2147483648, 4294967295, 1]};
const settingBounds = {...manifestBounds, ...builtIns};
const defaultSettings = Object.fromEntries(Object.entries(settingBounds).map(([key, spec]) => [key, spec[0]]));

function updateValues(current, patch) {
  const values = {...current};
  for (const [key, [initial, min, max, discrete]] of Object.entries(settingBounds)) {
    const value = patch[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const valid = Math.min(max, Math.max(min, value));
    values[key] = discrete || key === 'tsunamiInterval' ? Math.round(valid) : valid;
  }
  return values;
}

function resolveValues(values) {
  const preset = themePresets[values.preset];
  const resolved = {...values};
  for (const key of presetCounts) resolved[key] = values[key] ? values[key] - 1 : preset[key];
  for (const [key, choices] of Object.entries(speedOptions)) resolved[key] = choices[values[key] - 1] ?? preset[key];
  resolved.spacing = 70 * 100 / values.frequency;
  resolved.runup = 120 * Math.sqrt(values.wave / 1.6);
  resolved.originalMotion = originalMotion[values.preset];
  return resolved;
}
