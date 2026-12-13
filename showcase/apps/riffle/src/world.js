// The river: geometry, current, cover. Pure functions so the bench can run
// them in node without three.js.
//
// x runs across the river (left bank at XL, right bank at XR), z runs along
// it, and the water flows toward −z. The angler wades the left (near) side.

export const XL = -5.5;
export const XR = 11.5;
export const W = XR - XL;
export const Z_MIN = -40;
export const Z_MAX = 62;
export const RIFFLE_Z = 31;
export const U0 = 0.95;

export const boulders = [
  { x: 3.4, z: 13.5, r: 0.62, h: 0.32 },
  { x: 7.6, z: 21.0, r: 0.75, h: 0.4 },
  { x: 0.4, z: 25.5, r: 0.5, h: 0.22 },
  { x: 9.2, z: 6.0, r: 0.55, h: 0.18 },
];

// Canopy spheres the line can catch in. The two behind the start position are
// there to punish a back cast that is aimed low and left.
export const trees = [
  { x: -12.5, z: -9.5, trunk: 6.2, cy: 6.4, r: 3.0 },
  { x: -10.5, z: -18.0, trunk: 5.5, cy: 5.6, r: 2.7 },
  { x: -7.8, z: 17.5, trunk: 5.6, cy: 5.6, r: 2.8, lean: 0.9 },
  { x: -9.6, z: 31.0, trunk: 7.0, cy: 7.2, r: 3.4 },
  { x: 15.5, z: 2.0, trunk: 7.4, cy: 7.6, r: 3.6 },
  { x: 14.8, z: 26.0, trunk: 6.8, cy: 7.0, r: 3.3 },
  { x: 16.5, z: 44.0, trunk: 8.0, cy: 8.2, r: 3.8 },
  { x: -10.2, z: 48.0, trunk: 7.5, cy: 7.6, r: 3.5 },
  { x: 17.0, z: -18.0, trunk: 7.0, cy: 7.0, r: 3.4 },
  { x: -9.0, z: -26.0, trunk: 6.0, cy: 6.0, r: 3.0 },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The banks wander a little so the river doesn't read as a canal.
export function bankL(z) { return XL + 0.6 * Math.sin(z * 0.09 + 0.7) + 0.35 * Math.sin(z * 0.23); }
export function bankR(z) { return XR + 0.8 * Math.sin(z * 0.07 + 2.1) + 0.3 * Math.sin(z * 0.19 + 1.0); }

// Water depth (positive, metres) at a point; 0 on dry land.
export function depth(x, z) {
  const l = bankL(z), r = bankR(z);
  if (x <= l || x >= r) return 0;
  const s = (x - l) / (r - l);
  // Deeper toward the far (outside) bank, shallower over the riffle.
  let d = 1.35 * Math.pow(Math.sin(Math.PI * s), 0.7) * (0.75 + 0.45 * s);
  d *= 1 - 0.55 * smooth(RIFFLE_Z - 4, RIFFLE_Z + 3, z);
  d *= 1 - 0.25 * smooth(-10, -30, z);
  for (const b of boulders) {
    const q = Math.hypot(x - b.x, z - b.z);
    d -= 0.6 * Math.exp(-(q * q) / (b.r * b.r * 1.4));
  }
  return Math.max(0.05, d);
}

// Ground height: the riverbed below 0 inside the channel, banks above it.
export function ground(x, z) {
  const l = bankL(z), r = bankR(z);
  if (x > l && x < r) return -depth(x, z);
  const out = x <= l ? l - x : x - r;
  const lip = 0.35 * smooth(0, 0.9, out);
  const rise = 0.06 * out + 0.9 * smooth(6, 30, out) + 0.25 * Math.sin(z * 0.11 + x * 0.05);
  return lip + rise;
}

// Surface current (ux, uz) in m/s. uz < 0 is downstream.
export function current(x, z, out) {
  const l = bankL(z), r = bankR(z);
  if (x <= l || x >= r) { out[0] = 0; out[1] = 0; return out; }
  const s = (x - l) / (r - l);
  const edge = smooth(0, 0.07, s) * smooth(1, 0.93, s);
  let u = (0.18 + 0.82 * Math.exp(-(((s - 0.58) / 0.27) ** 2))) * edge;
  u *= 1 + 0.75 * smooth(RIFFLE_Z - 3, RIFFLE_Z + 2, z);
  let ux = 0;
  for (const b of boulders) {
    const dx = x - b.x, dz = z - b.z;
    const across = Math.exp(-((dx / (b.r * 1.25)) ** 2));
    // Slack water behind the stone, tapering downstream.
    const behind = dz < b.r ? Math.exp(-Math.max(0, -dz) / (b.r * 7)) * smooth(b.r * 1.5, -b.r * 0.5, dz) : 0;
    u *= 1 - 0.78 * across * behind;
    // Water squeezed past either side runs faster.
    const side = Math.exp(-(((Math.abs(dx) - b.r * 1.9) / b.r) ** 2)) * Math.exp(-Math.abs(dz) / (b.r * 5));
    u *= 1 + 0.32 * side;
    // A little cross-flow pulling water into the wake.
    ux -= 0.12 * Math.sign(dx) * across * behind * smooth(0, -3, dz);
  }
  out[0] = ux;
  out[1] = -U0 * u;
  return out;
}

// Trout. Each lie is on a seam or under cover, where food comes to the fish
// and the fish doesn't have to work for it.
export const troutSpecs = [
  { id: 'tail', species: 'brown', name: 'The tail fish', x: 0.6, z: 5.0, len: 24, wary: 0.05, eager: 0.6 },
  { id: 'stone', species: 'brown', name: 'Below the first stone', x: 3.15, z: 10.2, len: 31, wary: 0.22, eager: 0.35 },
  { id: 'lane', species: 'rainbow', name: 'In the main lane', x: 5.8, z: 2.0, len: 34, wary: 0.12, eager: 0.4 },
  { id: 'alder', species: 'brown', name: 'Under the alder', x: -4.15, z: 18.5, len: 43, wary: 0.38, eager: 0.15 },
  { id: 'far', species: 'brown', name: 'The far-bank fish', x: 10.0, z: 15.5, len: 52, wary: 0.48, eager: 0.05 },
  { id: 'head', species: 'grayling', name: 'At the head of the pool', x: 4.6, z: 27.0, len: 36, wary: 0.2, eager: 0.3 },
  { id: 'big', species: 'brown', name: 'Behind the big stone', x: 7.35, z: 17.6, len: 46, wary: 0.42, eager: 0.1 },
];

export const species = {
  brown: { label: 'brown trout', k: 0.0108, power: 1.0, slow: 1.0 },
  rainbow: { label: 'rainbow trout', k: 0.0112, power: 1.25, slow: 0.85 },
  grayling: { label: 'grayling', k: 0.0094, power: 0.8, slow: 0.75 },
};

export const weightG = (sp, len) => species[sp].k * len ** 3;

// The evening's hatches, by minutes after 19:00.
export const hatches = [
  { id: 'olive', label: 'blue-winged olives', short: 'olives', c: 22, w: 26, peak: 1.0 },
  { id: 'pale', label: 'pale wateries', short: 'pale wateries', c: 68, w: 26, peak: 0.85 },
  { id: 'sedge', label: 'sedges', short: 'sedges', c: 116, w: 24, peak: 1.0 },
  { id: 'spinner', label: 'a spinner fall', short: 'spinners', c: 150, w: 14, peak: 0.9 },
];

export const flies = [
  { id: 'olive', name: 'Olive Dun', size: 16, matches: 'olive' },
  { id: 'pale', name: 'Pale Watery', size: 18, matches: 'pale' },
  { id: 'sedge', name: 'Elk Hair Sedge', size: 14, matches: 'sedge' },
  { id: 'spinner', name: 'Spent Spinner', size: 16, matches: 'spinner' },
];

export const EVENING_MIN = 165;

export function hatchMix(min) {
  const mix = {};
  let total = 0;
  for (const h of hatches) {
    const v = h.peak * Math.exp(-(((min - h.c) / h.w) ** 2));
    mix[h.id] = v;
    total += v;
  }
  return { mix, total };
}

export function clock(min) {
  const m = Math.floor(min) + 19 * 60;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

export function describeHatch(min) {
  const { mix } = hatchMix(min);
  const sorted = hatches.map((h) => [h, mix[h.id]]).sort((a, b) => b[1] - a[1]);
  const [a, b] = sorted;
  if (a[1] < 0.12) return 'Nothing much on the water';
  const lead = a[1] > 0.55 ? `${cap(a[0].short)} hatching` : `A few ${a[0].short}`;
  if (b[1] > 0.2) return `${lead}, some ${b[0].short}`;
  return lead;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
