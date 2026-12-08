import { lin8, linToOklab, oklabToLin, linToRgb8, dE } from './color.js';
import { prepare, bestRecipe } from './mix.js';

// opts: { k, minArea (px), minRadius (px), smooth (0–3), scale, tubes, mixed, seed }
export function run(rgba, w, h, opts, progress = () => {}) {
  const N = w * h;
  progress('Reading colours', 0.05);
  const lab = toLab(rgba, N);
  const soft = bilateral(lab, w, h, 2);

  progress('Choosing colours', 0.15);
  let centres = kmeans(soft, N, opts.k, opts.seed ?? 1);

  const prepared = prepare(opts.tubes);
  let recipes = null;
  if (opts.mixed && prepared.length) {
    progress('Mixing from your tubes', 0.3);
    recipes = centres.map((c) => bestRecipe(prepared, c));
    const seen = new Map();
    const keep = [];
    recipes.forEach((r) => {
      const key = r.items.map((it) => it.tube + ':' + it.parts).join('|');
      if (!seen.has(key)) { seen.set(key, keep.length); keep.push(r); }
    });
    recipes = keep;
    centres = keep.map((r) => r.lab);
  }

  progress('Painting regions', 0.4);
  let cls = assign(soft, N, centres);
  cls = modeFilter(cls, w, h, centres.length);

  progress('Merging small regions', 0.5);
  mergePass(cls, w, h, centres, (f) => f.area < opts.minArea, (f) => f.area);
  progress('Merging thin regions', 0.62);
  for (let it = 0; it < 3; it++) {
    const comp = components(cls, w, h);
    const dt = chessDT(comp.fid, w, h);
    const maxD = new Float32Array(comp.facets.length);
    for (let i = 0; i < N; i++) if (dt[i] > maxD[comp.fid[i]]) maxD[comp.fid[i]] = dt[i];
    const changed = mergePass(cls, w, h, centres, (f) => maxD[f.id] < opts.minRadius, (f) => maxD[f.id] * 1e6 + f.area, comp);
    if (!changed) break;
  }

  progress('Numbering', 0.74);
  const comp = components(cls, w, h);
  const { fid } = comp;
  const used = new Map();
  const area = new Float64Array(centres.length);
  const sum = centres.map(() => [0, 0, 0]);
  for (let i = 0; i < N; i++) {
    const c = cls[i];
    area[c]++;
    sum[c][0] += lab[i * 3]; sum[c][1] += lab[i * 3 + 1]; sum[c][2] += lab[i * 3 + 2];
  }
  const order = [...centres.keys()].filter((c) => area[c] > 0).sort((a, b) => area[b] - area[a]);
  order.forEach((c, j) => used.set(c, j));

  const palette = order.map((c) => {
    const target = recipes ? centres[c] : sum[c].map((v) => v / area[c]);
    const rgb = linToRgb8(oklabToLin(target[0], target[1], target[2]));
    return { lab: target, rgb, share: area[c] / N };
  });
  if (prepared.length) {
    progress('Finding recipes', 0.8);
    palette.forEach((p, j) => { p.recipe = recipes ? recipes[order[j]] : bestRecipe(prepared, p.lab); });
  }

  const dt = chessDT(fid, w, h);
  const facets = comp.facets.map((f) => ({ id: f.id, cls: used.get(f.cls), area: f.area, lx: 0, ly: 0, r: 0 }));
  for (let i = 0; i < N; i++) {
    const f = facets[fid[i]];
    if (dt[i] > f.r) { f.r = dt[i]; f.lx = (i % w) + 0.5; f.ly = ((i / w) | 0) + 0.5; }
  }

  progress('Drawing outlines', 0.86);
  const chains = trace(fid, w, h).map((c) => smooth(c, opts.smooth ?? 2));

  progress('Upscaling', 0.93);
  const S = opts.scale ?? 3;
  const hi = upscale(fid, w, h, S);

  return { w, h, S, fid, hi, facets, palette, chains };
}

function toLab(rgba, N) {
  const out = new Float32Array(N * 3);
  const t = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    linToOklab(lin8(rgba[i * 4]), lin8(rgba[i * 4 + 1]), lin8(rgba[i * 4 + 2]), t);
    out[i * 3] = t[0]; out[i * 3 + 1] = t[1]; out[i * 3 + 2] = t[2];
  }
  return out;
}

// A 3×3 bilateral pass in OKLab: flattens noise and texture inside an area
// without softening the edges that separate it from the next.
function bilateral(src, w, h, passes) {
  let a = src, b = new Float32Array(src.length);
  const sr = 1 / (2 * 0.04 * 0.04);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      let s0 = 0, s1 = 0, s2 = 0, ws = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = (yy * w + xx) * 3;
          const d0 = a[j] - a[i], d1 = a[j + 1] - a[i + 1], d2 = a[j + 2] - a[i + 2];
          const wt = Math.exp(-(d0 * d0 + d1 * d1 + d2 * d2) * sr) * (dx && dy ? 0.6 : 1);
          s0 += wt * a[j]; s1 += wt * a[j + 1]; s2 += wt * a[j + 2]; ws += wt;
        }
      }
      b[i] = s0 / ws; b[i + 1] = s1 / ws; b[i + 2] = s2 / ws;
    }
    [a, b] = [b, a === src ? new Float32Array(src.length) : a];
  }
  return a;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

// k-means on a histogram of quantised colours, weighted by count, so each
// iteration costs bins × k instead of pixels × k.
export function kmeans(lab, N, k, seed) {
  const bins = new Map();
  for (let i = 0; i < N; i++) {
    const L = lab[i * 3], A = lab[i * 3 + 1], B = lab[i * 3 + 2];
    const key = ((L * 63) | 0) * 4096 + (((A + 0.4) * 63) | 0) * 64 + (((B + 0.4) * 63) | 0);
    let e = bins.get(key);
    if (!e) { e = [0, 0, 0, 0]; bins.set(key, e); }
    e[0] += L; e[1] += A; e[2] += B; e[3]++;
  }
  const pts = [...bins.values()].map((e) => [e[0] / e[3], e[1] / e[3], e[2] / e[3], e[3]]);
  k = Math.max(1, Math.min(k, pts.length));
  const rand = rng(seed);
  const C = [];
  let total = 0;
  for (const p of pts) total += p[3];
  let r = rand() * total;
  for (const p of pts) { r -= p[3]; if (r <= 0) { C.push(p.slice(0, 3)); break; } }
  if (!C.length) C.push(pts[0].slice(0, 3));
  const d2 = pts.map((p) => sq(p, C[0]));
  while (C.length < k) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) s += d2[i] * pts[i][3];
    if (s === 0) break;
    let t = rand() * s, pick = pts.length - 1;
    for (let i = 0; i < pts.length; i++) { t -= d2[i] * pts[i][3]; if (t <= 0) { pick = i; break; } }
    const c = pts[pick].slice(0, 3);
    C.push(c);
    for (let i = 0; i < pts.length; i++) d2[i] = Math.min(d2[i], sq(pts[i], c));
  }
  const asg = new Int32Array(pts.length);
  for (let it = 0; it < 30; it++) {
    let moved = 0;
    for (let i = 0; i < pts.length; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < C.length; c++) { const d = sq(pts[i], C[c]); if (d < bd) { bd = d; best = c; } }
      if (asg[i] !== best || it === 0) { moved++; asg[i] = best; }
    }
    const acc = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      const a = acc[asg[i]], p = pts[i], wgt = p[3];
      a[0] += p[0] * wgt; a[1] += p[1] * wgt; a[2] += p[2] * wgt; a[3] += wgt;
    }
    acc.forEach((a, c) => { if (a[3]) C[c] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
    if (!moved) break;
  }
  return C;
}
const sq = (p, c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;

function assign(lab, N, C) {
  const cls = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const p = [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
    let best = 0, bd = Infinity;
    for (let c = 0; c < C.length; c++) { const d = sq(p, C[c]); if (d < bd) { bd = d; best = c; } }
    cls[i] = best;
  }
  return cls;
}

function modeFilter(cls, w, h, k) {
  const out = new Uint8Array(cls);
  const cnt = new Int32Array(k);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    let best = cls[i], bc = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = cls[i + dy * w + dx];
      if (++cnt[c] > bc) { bc = cnt[c]; best = c; }
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) cnt[cls[i + dy * w + dx]] = 0;
    if (bc >= 5) out[i] = best;
  }
  return out;
}

export function components(cls, w, h) {
  const N = w * h;
  const fid = new Int32Array(N).fill(-1);
  const facets = [];
  const stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (fid[s] !== -1) continue;
    const id = facets.length, c = cls[s];
    let sp = 0, area = 0;
    stack[sp++] = s; fid[s] = id;
    while (sp) {
      const i = stack[--sp]; area++;
      const x = i % w;
      if (x > 0 && fid[i - 1] === -1 && cls[i - 1] === c) { fid[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && fid[i + 1] === -1 && cls[i + 1] === c) { fid[i + 1] = id; stack[sp++] = i + 1; }
      if (i >= w && fid[i - w] === -1 && cls[i - w] === c) { fid[i - w] = id; stack[sp++] = i - w; }
      if (i < N - w && fid[i + w] === -1 && cls[i + w] === c) { fid[i + w] = id; stack[sp++] = i + w; }
    }
    facets.push({ id, cls: c, area });
  }
  return { fid, facets };
}

// Give every facet that fails `bad` to the neighbour nearest in colour,
// worst first. Writes the result into cls. Returns whether anything changed.
function mergePass(cls, w, h, C, bad, key, comp = components(cls, w, h)) {
  const { fid, facets } = comp;
  const n = facets.length;
  const nb = Array.from({ length: n }, () => new Map());
  const N = w * h;
  for (let i = 0; i < N; i++) {
    const a = fid[i];
    if ((i % w) < w - 1) { const b = fid[i + 1]; if (a !== b) { inc(nb[a], b); inc(nb[b], a); } }
    if (i < N - w) { const b = fid[i + w]; if (a !== b) { inc(nb[a], b); inc(nb[b], a); } }
  }
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const area = facets.map((f) => f.area);
  const fc = facets.map((f) => f.cls);
  const queue = facets.filter(bad).sort((a, b) => key(a) - key(b));
  let changed = false;
  for (const f of queue) {
    const a = find(f.id);
    if (a !== f.id) continue;
    if (area[a] !== f.area && !bad({ ...f, area: area[a] })) continue;
    let best = -1, bs = Infinity;
    for (const [b0, len] of nb[a]) {
      const b = find(b0);
      if (b === a) continue;
      const s = dE(C[fc[a]], C[fc[b]]) - len * 1e-5;
      if (s < bs) { bs = s; best = b; }
    }
    if (best < 0) continue;
    parent[a] = best;
    area[best] += area[a];
    for (const [b0, len] of nb[a]) { const b = find(b0); if (b !== best) inc(nb[best], b, len); }
    nb[a] = null;
    changed = true;
  }
  if (changed) for (let i = 0; i < N; i++) cls[i] = fc[find(fid[i])];
  return changed;
}
const inc = (m, k, v = 1) => m.set(k, (m.get(k) || 0) + v);

// Chessboard distance from each pixel to the nearest pixel of another facet
// (or to the image edge), by the two-pass chamfer.
export function chessDT(fid, w, h) {
  const N = w * h, INF = 1e9;
  const d = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, f = fid[i];
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
      fid[i - 1] !== f || fid[i + 1] !== f || fid[i - w] !== f || fid[i + w] !== f;
    d[i] = edge ? 1 : INF;
  }
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (d[i] === 1) continue;
    d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1, d[i - w + 1] + 1);
  }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 1; x--) {
    const i = y * w + x;
    if (d[i] === 1) continue;
    d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1, d[i + w - 1] + 1);
  }
  return d;
}

// Boundaries between facets on the pixel-corner lattice, chained between
// junctions so that two neighbours always share exactly the same line.
export function trace(fid, w, h) {
  const W = w + 1;
  const hE = new Uint8Array(w * (h + 1));
  const vE = new Uint8Array(W * h);
  const deg = new Uint8Array(W * (h + 1));
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) if (fid[y * w + x] !== fid[(y - 1) * w + x]) {
    hE[y * w + x] = 1; deg[y * W + x]++; deg[y * W + x + 1]++;
  }
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) if (fid[y * w + x] !== fid[y * w + x - 1]) {
    vE[y * W + x] = 1; deg[y * W + x]++; deg[(y + 1) * W + x]++;
  }
  const next = (x, y) => {
    if (x < w && hE[y * w + x]) { hE[y * w + x] = 0; return [x + 1, y]; }
    if (x > 0 && hE[y * w + x - 1]) { hE[y * w + x - 1] = 0; return [x - 1, y]; }
    if (y < h && vE[y * W + x]) { vE[y * W + x] = 0; return [x, y + 1]; }
    if (y > 0 && vE[(y - 1) * W + x]) { vE[(y - 1) * W + x] = 0; return [x, y - 1]; }
    return null;
  };
  const chains = [];
  const walk = (x, y, closed) => {
    let p = next(x, y);
    if (!p) return;
    const pts = [x, y];
    while (p) {
      [x, y] = p;
      pts.push(x, y);
      if (deg[y * W + x] !== 2) break;
      p = next(x, y);
    }
    chains.push({ pts, closed });
  };
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const d = deg[y * W + x];
    if (d && d !== 2) for (let e = 0; e < d; e++) walk(x, y, false);
  }
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    if (deg[y * W + x] === 2 && (hasEdge(x, y))) walk(x, y, true);
  }
  function hasEdge(x, y) {
    return (x < w && hE[y * w + x]) || (x > 0 && hE[y * w + x - 1]) || (y < h && vE[y * W + x]) || (y > 0 && vE[(y - 1) * W + x]);
  }
  return chains;
}

function smooth({ pts, closed }, iters) {
  let p = [];
  const n = pts.length / 2;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], y = pts[i * 2 + 1];
    const m = p.length;
    if (m >= 4) {
      const ax = p[m - 4], ay = p[m - 3], bx = p[m - 2], by = p[m - 1];
      if ((bx - ax) * (y - by) - (by - ay) * (x - bx) === 0) { p[m - 2] = x; p[m - 1] = y; continue; }
    }
    p.push(x, y);
  }
  if (closed && p.length > 4 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p.length -= 2;
  for (let it = 0; it < iters && p.length >= 6; it++) {
    const q = [];
    const m = p.length / 2;
    if (!closed) q.push(p[0], p[1]);
    const segs = closed ? m : m - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % m;
      const x0 = p[i * 2], y0 = p[i * 2 + 1], x1 = p[j * 2], y1 = p[j * 2 + 1];
      q.push(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1);
    }
    if (!closed) { q.splice(2, 2); q.splice(q.length - 2, 2); q.push(p[p.length - 2], p[p.length - 1]); }
    p = q;
  }
  return { pts: Float32Array.from(p), closed };
}

// Facet ids at S× the working size. Each output pixel takes the facet with the
// most bilinear weight among its four nearest source pixels, which turns pixel
// stairs into clean diagonals that sit under the smoothed outlines.
export function upscale(fid, w, h, S) {
  const W = w * S, H = h * S;
  const out = new Int32Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    const sy = (Y + 0.5) / S - 0.5;
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(sy))), y1 = Math.min(h - 1, y0 + 1);
    const fy = Math.min(1, Math.max(0, sy - y0));
    for (let X = 0; X < W; X++) {
      const sx = (X + 0.5) / S - 0.5;
      const x0 = Math.max(0, Math.min(w - 1, Math.floor(sx))), x1 = Math.min(w - 1, x0 + 1);
      const fx = Math.min(1, Math.max(0, sx - x0));
      const a = fid[y0 * w + x0], b = fid[y0 * w + x1], c = fid[y1 * w + x0], d = fid[y1 * w + x1];
      if (a === b && a === c && a === d) { out[Y * W + X] = a; continue; }
      const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
      let best = a, bw = -1;
      for (const f of [a, b, c, d]) {
        const s = (f === a ? wa : 0) + (f === b ? wb : 0) + (f === c ? wc : 0) + (f === d ? wd : 0);
        if (s > bw) { bw = s; best = f; }
      }
      out[Y * W + X] = best;
    }
  }
  return out;
}
