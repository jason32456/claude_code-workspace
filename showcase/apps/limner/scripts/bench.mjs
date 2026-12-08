// node scripts/bench.mjs — headless checks on the pipeline and the mixing model.
import { run, components } from '../src/pipeline.js';
import { TUBES, prepare, mixLin, bestRecipe } from '../src/mix.js';
import { linToOklab, rgb8ToOklab, dE } from '../src/color.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } };

function blobs(w, h, seed) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cs = Array.from({ length: 14 }, () => ({ x: r() * w, y: r() * h, c: [r() * 255, r() * 255, r() * 255] }));
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = cs[0], bd = Infinity;
    for (const c of cs) { const d = (c.x - x) ** 2 + ((c.y - y) * 1.3) ** 2 + 400 * Math.sin(x * 0.05 + c.x); if (d < bd) { bd = d; best = c; } }
    const i = (y * w + x) * 4, n = (r() - 0.5) * 40;
    px[i] = best.c[0] + n; px[i + 1] = best.c[1] + n; px[i + 2] = best.c[2] + n; px[i + 3] = 255;
  }
  return px;
}

const tubes = TUBES.filter((t) => t.on);
for (let seed = 1; seed <= 12; seed++) {
  const w = 200 + seed * 17, h = 150 + seed * 9;
  const minArea = Math.round(w * h * 0.0015), minRadius = 2;
  for (const mixed of [false, true]) {
    const t0 = performance.now();
    const res = run(blobs(w, h, seed), w, h, { k: 6 + seed, minArea, minRadius, smooth: 2, scale: 2, tubes, mixed, seed });
    const ms = performance.now() - t0;
    const tag = `seed ${seed}${mixed ? ' mixed' : ''}`;
    // facets are connected, distinct-coloured from every neighbour, and big enough
    const cls = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) cls[i] = res.facets[res.fid[i]].cls;
    const again = components(cls, w, h);
    ok(again.facets.length === res.facets.length, `${tag}: facets are maximal components`);
    ok(res.facets.every((f) => f.area >= minArea), `${tag}: every facet ≥ minArea (smallest ${Math.min(...res.facets.map((f) => f.area))})`);
    ok(res.facets.every((f) => f.r >= minRadius), `${tag}: every facet holds a label`);
    ok(res.facets.every((f) => res.fid[Math.floor(f.ly) * w + Math.floor(f.lx)] === f.id), `${tag}: label inside its facet`);
    ok(Math.abs(res.palette.reduce((s, p) => s + p.share, 0) - 1) < 1e-9, `${tag}: shares sum to 1`);
    ok(res.palette.every((p, i) => i === 0 || p.share <= res.palette[i - 1].share), `${tag}: numbered by area`);
    ok(res.palette.every((p) => p.recipe && p.recipe.items.length <= 3), `${tag}: recipe for every colour`);
    if (mixed) ok(res.palette.every((p) => dE(p.lab, p.recipe.lab) < 1e-9), `${tag}: mixed palette is exactly mixable`);
    // every boundary edge is drawn once
    let edges = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x && res.fid[y * w + x] !== res.fid[y * w + x - 1]) edges++;
      if (y && res.fid[y * w + x] !== res.fid[(y - 1) * w + x]) edges++;
    }
    const smooth0 = run(blobs(w, h, seed), w, h, { k: 6 + seed, minArea, minRadius, smooth: 0, scale: 1, tubes: [], mixed: false, seed });
    let traced = 0;
    for (const c of smooth0.chains) {
      const q = c.closed ? [...c.pts, c.pts[0], c.pts[1]] : c.pts;
      for (let i = 2; i < q.length; i += 2) traced += Math.abs(q[i] - q[i - 2]) + Math.abs(q[i + 1] - q[i - 1]);
    }
    let edges0 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x && smooth0.fid[y * w + x] !== smooth0.fid[y * w + x - 1]) edges0++;
      if (y && smooth0.fid[y * w + x] !== smooth0.fid[(y - 1) * w + x]) edges0++;
    }
    ok(traced === edges0, `${tag}: traced length ${traced} = boundary edges ${edges0}`);
    if (!mixed) console.log(`${tag}: ${w}×${h}, ${res.palette.length} colours, ${res.facets.length} regions, ${res.chains.length} lines, ${ms.toFixed(0)} ms`);
  }
}

// mixing model sanity
const P = prepare(TUBES);
P.forEach((t, i) => {
  const parts = P.map((_, j) => (j === i ? 1 : 0));
  const l = mixLin(P, parts);
  ok(dE(linToOklab(...l), t.lab) < 1e-6, `${t.id} alone reproduces itself`);
  const r = bestRecipe(P, t.lab);
  ok(r.err < 1e-6, `${t.id} recipe finds itself`);
});
const wi = P.findIndex((t) => t.id === 'white'), ui = P.findIndex((t) => t.id === 'ultra');
let lastL = -1;
for (let k = 0; k <= 8; k++) {
  const parts = P.map(() => 0); parts[ui] = 1; parts[wi] = k;
  const L = linToOklab(...mixLin(P, parts))[0];
  ok(L > lastL, `more white is lighter (${k})`); lastL = L;
}
const yi = P.findIndex((t) => t.id === 'lemon');
const parts = P.map(() => 0); parts[yi] = 2; parts[ui] = 1;
const g = linToOklab(...mixLin(P, parts));
ok(g[1] < -0.02, `lemon + ultramarine is green (a = ${g[1].toFixed(3)})`);
const targets = [[200, 60, 50], [90, 140, 70], [230, 200, 160], [60, 80, 140], [120, 120, 120]];
const tubesOn = prepare(TUBES.filter((t) => t.on));
for (const t of targets) {
  const t0 = performance.now();
  const r = bestRecipe(tubesOn, rgb8ToOklab(t));
  console.log(`rgb(${t}) → ${r.items.map((i) => i.parts + ' ' + i.tube).join(' + ')}  ΔE ${r.err.toFixed(3)}  ${(performance.now() - t0).toFixed(0)} ms`);
}
console.log(fails ? `${fails} failures` : 'all checks pass');
process.exit(fails ? 1 : 0);
