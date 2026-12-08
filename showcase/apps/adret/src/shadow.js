import { sunPosition, daylight, dayOfYear, leafOn } from './sun.js';

const RAD = Math.PI / 180;
export const CELL = 0.25;
export const STEP = 0.1; // hours of sun time per sample
const BARE = 0.25; // what a leafless deciduous canopy still blocks

export function rectCorners(o) {
  const c = Math.cos((o.rot || 0) * RAD), s = Math.sin((o.rot || 0) * RAD);
  const hw = o.w / 2, hd = o.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [o.x + x * c - y * s, o.y + x * s + y * c]);
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

// Direction on the plan (x right, y down) that shadows fall, per metre of
// height. `north` is the compass bearing that plan-up points to.
export function shadowVector(sun, north) {
  const L = 1 / Math.tan(sun.alt * RAD);
  const b = (sun.az + 180 - north) * RAD;
  return [Math.sin(b) * L, -Math.cos(b) * L, Math.sin(b), -Math.cos(b), L];
}

export function treeBlock(o, leaf) {
  const dens = o.density ?? 0.85;
  if (o.leaf === 'evergreen') return dens;
  return leaf * dens + (1 - leaf) * Math.min(BARE, dens);
}

export function shadowShapes(objects, sun, north, leaf) {
  const [sx, sy, dx, dy, L] = shadowVector(sun, north);
  const out = [];
  for (const o of objects) {
    if (o.kind === 'building') {
      const f = rectCorners(o);
      out.push({ type: 'poly', id: o.id, block: 1, pts: hull(f.concat(f.map(([x, y]) => [x + sx * o.h, y + sy * o.h]))) });
    } else if (o.kind === 'wall') {
      const a = [o.x1, o.y1], b = [o.x2, o.y2];
      out.push({ type: 'poly', id: o.id, block: 1, pts: hull([a, b, [b[0] + sx * o.h, b[1] + sy * o.h], [a[0] + sx * o.h, a[1] + sy * o.h]]) });
    } else if (o.kind === 'tree') {
      const z0 = (o.base + o.top) / 2, c = Math.max(0.05, (o.top - o.base) / 2);
      out.push({
        type: 'ellipse', id: o.id, block: treeBlock(o, leaf),
        cx: o.x + sx * z0, cy: o.y + sy * z0, dx, dy,
        a: Math.sqrt(o.r * o.r + c * c * L * L), b: o.r,
      });
    }
  }
  return out;
}

// [xmin, xmax] where the horizontal line at y crosses a shape, or null.
export function rowSpan(s, y) {
  if (s.type === 'poly') {
    let lo = Infinity, hi = -Infinity;
    const p = s.pts, n = p.length;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % n];
      if ((y1 <= y && y <= y2) || (y2 <= y && y <= y1)) {
        if (y1 === y2) { lo = Math.min(lo, x1, x2); hi = Math.max(hi, x1, x2); continue; }
        const x = x1 + (y - y1) / (y2 - y1) * (x2 - x1);
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
    }
    return lo <= hi ? [lo, hi] : null;
  }
  const { dx, dy, a, b } = s, ex = -dy, ey = dx, Y = y - s.cy;
  const ia = 1 / (a * a), ib = 1 / (b * b);
  const A = dx * dx * ia + ex * ex * ib;
  const B = 2 * Y * (dx * dy * ia + ex * ey * ib);
  const C = Y * Y * (dy * dy * ia + ey * ey * ib) - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const r = Math.sqrt(disc);
  return [s.cx + (-B - r) / (2 * A), s.cx + (-B + r) / (2 * A)];
}

export function transmissionAt(shapes, x, y) {
  let t = 1;
  for (const s of shapes) {
    const span = rowSpan(s, y);
    if (span && x >= span[0] && x <= span[1]) t *= 1 - s.block;
  }
  return t;
}

export function gridSize(site) {
  return { nx: Math.max(1, Math.round(site.w / CELL)), ny: Math.max(1, Math.round(site.d / CELL)) };
}

// Multiplies `trans` by (1 - block) in every cell whose centre lies in a shape.
export function applyShapes(trans, nx, ny, shapes) {
  for (const s of shapes) {
    const keep = 1 - s.block;
    let ylo, yhi;
    if (s.type === 'poly') { ylo = Infinity; yhi = -Infinity; for (const p of s.pts) { ylo = Math.min(ylo, p[1]); yhi = Math.max(yhi, p[1]); } }
    else { const ext = Math.sqrt((s.a * s.dy) ** 2 + (s.b * s.dx) ** 2); ylo = s.cy - ext; yhi = s.cy + ext; }
    const j0 = Math.max(0, Math.ceil(ylo / CELL - 0.5)), j1 = Math.min(ny - 1, Math.floor(yhi / CELL - 0.5));
    for (let j = j0; j <= j1; j++) {
      const span = rowSpan(s, (j + 0.5) * CELL);
      if (!span) continue;
      const i0 = Math.max(0, Math.ceil(span[0] / CELL - 0.5)), i1 = Math.min(nx - 1, Math.floor(span[1] / CELL - 0.5));
      const row = j * nx;
      for (let i = i0; i <= i1; i++) trans[row + i] *= keep;
    }
  }
}

export function monthHours(scene, month) {
  const { site, objects } = scene;
  const { nx, ny } = gridSize(site);
  const hours = new Float32Array(nx * ny);
  const trans = new Float32Array(nx * ny);
  const doy = dayOfYear(month);
  const day = daylight(site.lat, doy);
  if (day.length === 0) return hours;
  const leaf = leafOn(site.lat, month);
  const first = Math.floor(day.rise / STEP), last = Math.ceil(day.set / STEP);
  for (let k = first; k < last; k++) {
    const t0 = Math.max(k * STEP, day.rise), t1 = Math.min((k + 1) * STEP, day.set);
    if (t1 <= t0) continue;
    const sun = sunPosition(site.lat, doy, (t0 + t1) / 2);
    if (sun.alt <= 0.05) continue;
    trans.fill(1);
    applyShapes(trans, nx, ny, shadowShapes(objects, sun, site.north, leaf));
    const w = t1 - t0;
    for (let c = 0; c < trans.length; c++) hours[c] += trans[c] * w;
  }
  return hours;
}

export function yearHours(scene) {
  return Array.from({ length: 12 }, (_, m) => monthHours(scene, m));
}
