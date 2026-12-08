// node scripts/bench.mjs — headless checks for the sun, the shadows and the share links.
import { sunPosition, daylight, dayOfYear, declination, leafOn } from '../src/sun.js';
import { shadowShapes, shadowVector, transmissionAt, monthHours, yearHours, treeBlock, rectCorners, gridSize, CELL } from '../src/shadow.js';
import { EXAMPLES, encode, decode, sanitize } from '../src/scene.js';

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failures++; };
const RAD = Math.PI / 180;
let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const between = (a, b) => a + rand() * (b - a);

// 1. The sun
{
  let worst = 0;
  for (const lat of [-60, -33.9, 0, 23.4, 40.7, 51.5, 64]) {
    const eq = sunPosition(lat, 80, 12).alt; // 21 March
    worst = Math.max(worst, Math.abs(eq - (90 - Math.abs(lat))));
  }
  check(worst < 0.6, `equinox noon altitude is 90° − |lat| (worst error ${worst.toFixed(2)}°)`);
  let w2 = 0;
  for (const lat of [30, 40.7, 51.5, 60]) w2 = Math.max(w2, Math.abs(sunPosition(lat, dayOfYear(5), 12).alt - (90 - lat + 23.44)));
  check(w2 < 0.6, `June solstice noon altitude is 90° − lat + 23.44° (worst error ${w2.toFixed(2)}°)`);
  const eqDay = [0, 3, 6, 9].map((m) => daylight(0, dayOfYear(m)).length);
  check(eqDay.every((l) => Math.abs(l - 12) < 1 / 6), `equator day length is 12 h all year (${eqDay.map((l) => l.toFixed(2)).join(', ')})`);
  check(daylight(70, dayOfYear(5)).length === 24 && daylight(70, dayOfYear(11)).length === 0, 'polar day at 70° N in June, polar night in December');
  check(daylight(-70, dayOfYear(11)).length === 24, 'polar day at 70° S in December');
  let w3 = 0;
  for (const lat of [-45, -20, 10, 35, 52, 60]) for (const m of [0, 3, 5, 8, 11]) {
    const doy = dayOfYear(m), d = declination(doy), day = daylight(lat, doy);
    if (day.length === 0 || day.length === 24) continue;
    const az = sunPosition(lat, doy, day.rise).az;
    const want = Math.acos(Math.sin(d) / Math.cos(lat * RAD)) / RAD;
    w3 = Math.max(w3, Math.abs(az - want));
  }
  check(w3 < 0.05, `sunrise azimuth matches cos A = sin δ / cos φ (worst ${w3.toFixed(3)}°)`);
  check(sunPosition(51.5, 172, 9).az < 180 && sunPosition(51.5, 172, 15).az > 180, 'morning sun is in the east, afternoon in the west (north)');
  check(Math.abs(sunPosition(-37.8, 172, 12).az) < 1e-6 || Math.abs(sunPosition(-37.8, 172, 12).az - 360) < 1e-6, 'noon sun is due north in the southern hemisphere');
  check(leafOn(51.5, 6) === 1 && leafOn(51.5, 0) === 0 && leafOn(-37.8, 0) === 1, 'leaf seasons flip across the equator');
}

// 2. A 1 m pole at the equinox
{
  let worst = 0;
  for (const lat of [10, 33.4, 51.5, 60]) {
    const sun = sunPosition(lat, 80, 12);
    const v = shadowVector(sun, 0);
    worst = Math.max(worst, Math.abs(v[4] - Math.tan(lat * RAD)) / Math.tan(lat * RAD));
  }
  const v = shadowVector(sunPosition(51.5, 80, 12), 0);
  check(v[1] < 0 && Math.abs(v[0]) < 1e-9, 'noon shadow in London points north (plan-up)');
  const turned = shadowVector(sunPosition(51.5, 80, 12), 90);
  check(turned[0] < -0.9 * turned[4] && Math.abs(turned[1]) < 1e-9, 'with plan-up facing east, north is to the left');
  check(worst < 0.03, `1 m pole at equinox noon casts tan φ (worst relative error ${(worst * 100).toFixed(2)}%)`);
}

// 3. Polygons against an independent 3D ray-march
function rayBlocked(o, x, y, sun, north, leaf) {
  const [, , dx, dy] = shadowVector(sun, north);
  const ux = -dx, uy = -dy, tz = Math.tan(sun.alt * RAD); // towards the sun, per metre of ground
  if (o.kind === 'building') {
    const c = Math.cos(-(o.rot || 0) * RAD), s = Math.sin(-(o.rot || 0) * RAD);
    const px = (x - o.x) * c - (y - o.y) * s, py = (x - o.x) * s + (y - o.y) * c;
    const vx = ux * c - uy * s, vy = ux * s + uy * c;
    let t0 = 0, t1 = Infinity;
    for (const [p, v, lo, hi] of [[px, vx, -o.w / 2, o.w / 2], [py, vy, -o.d / 2, o.d / 2], [0, tz, 0, o.h]]) {
      if (Math.abs(v) < 1e-12) { if (p < lo || p > hi) return 0; continue; }
      let a = (lo - p) / v, b = (hi - p) / v;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    return t0 <= t1 ? 1 : 0;
  }
  if (o.kind === 'wall') {
    const ex = o.x2 - o.x1, ey = o.y2 - o.y1;
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) return 0;
    const s = ((o.x1 - x) * ey - (o.y1 - y) * ex) / den;
    const t = ((o.x1 - x) * uy - (o.y1 - y) * ux) / den;
    return s >= 0 && t >= 0 && t <= 1 && s * tz <= o.h ? 1 : 0;
  }
  if (o.kind === 'tree') {
    const z0 = (o.base + o.top) / 2, c = Math.max(0.05, (o.top - o.base) / 2);
    const px = x - o.x, py = y - o.y, pz = -z0;
    const A = (ux * ux + uy * uy) / (o.r * o.r) + tz * tz / (c * c);
    const B = 2 * ((px * ux + py * uy) / (o.r * o.r) + pz * tz / (c * c));
    const C = (px * px + py * py) / (o.r * o.r) + pz * pz / (c * c) - 1;
    const disc = B * B - 4 * A * C;
    return disc >= 0 && (-B + Math.sqrt(disc)) / (2 * A) >= 0 ? treeBlock(o, leaf) : 0;
  }
  return 0;
}
const marchT = (objs, x, y, sun, north, leaf) => objs.reduce((t, o) => t * (1 - rayBlocked(o, x, y, sun, north, leaf)), 1);

{
  let cells = 0, mismatch = 0, grazing = 0;
  for (let n = 0; n < 200; n++) {
    const site = { lat: between(-60, 65), north: Math.floor(between(0, 360)), w: 12, d: 10 };
    const objects = [];
    const k = 1 + Math.floor(rand() * 5);
    for (let i = 0; i < k; i++) {
      const kind = ['building', 'wall', 'tree'][Math.floor(rand() * 3)];
      if (kind === 'building') objects.push({ id: 'b' + i, kind, x: between(1, 11), y: between(1, 9), w: between(0.5, 4), d: between(0.5, 4), rot: between(-45, 45), h: between(1, 8) });
      if (kind === 'wall') objects.push({ id: 'w' + i, kind, x1: between(0, 12), y1: between(0, 10), x2: between(0, 12), y2: between(0, 10), h: between(0.5, 3) });
      if (kind === 'tree') { const base = between(0, 3); objects.push({ id: 't' + i, kind, x: between(0, 12), y: between(0, 10), r: between(0.5, 3), base, top: base + between(0.5, 8), leaf: rand() < 0.5 ? 'evergreen' : 'deciduous', density: between(0.3, 1) }); }
    }
    const month = Math.floor(rand() * 12), doy = dayOfYear(month), day = daylight(site.lat, doy);
    if (day.length === 0) continue;
    const t = between(day.rise, day.set), sun = sunPosition(site.lat, doy, t);
    if (sun.alt < 3) continue;
    const leaf = leafOn(site.lat, month);
    const shapes = shadowShapes(objects, sun, site.north, leaf);
    for (let j = 0; j < 40; j++) for (let i = 0; i < 48; i++) {
      const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      cells++;
      const a = transmissionAt(shapes, x, y), b = marchT(objects, x, y, sun, site.north, leaf);
      if (Math.abs(a - b) < 1e-9) continue;
      const near = [[0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].some(([ox, oy]) => Math.abs(marchT(objects, x + ox, y + oy, sun, site.north, leaf) - a) < 1e-9);
      if (near) grazing++; else mismatch++;
    }
  }
  check(mismatch === 0, `${cells.toLocaleString()} cells on random scenes: ${mismatch} disagree with the ray-march, ${grazing} grazing within 1 cm of an edge`);
}

// 4. An empty plot sees the whole day
{
  const scene = { site: { lat: 51.5, north: 30, w: 8, d: 6 }, objects: [] };
  let worst = 0;
  for (let m = 0; m < 12; m++) {
    const h = monthHours(scene, m), want = daylight(51.5, dayOfYear(m)).length;
    for (const v of h) worst = Math.max(worst, Math.abs(v - want));
  }
  check(worst < 0.12, `empty plot gets the full day length every month (worst ${(worst * 60).toFixed(1)} min)`);
  const b = { site: { lat: 51.5, north: 0, w: 8, d: 8 }, objects: [{ id: 'x', kind: 'building', x: 4, y: 4, w: 2, d: 2, rot: 0, h: 3 }] };
  const jun = monthHours(b, 5), { nx } = gridSize(b.site);
  const at = (x, y) => jun[Math.floor(y / CELL) * nx + Math.floor(x / CELL)];
  check(at(4, 2.6) < at(4, 5.4) && at(4, 4) === 0, 'in June a London shed shades its north side, not its south side');
}

// 5. Share links
{
  let ok = true;
  for (const ex of Object.values(EXAMPLES)) {
    const s = sanitize(ex.make());
    const back = decode(encode(s));
    const strip = (x) => JSON.stringify({ site: x.site, objects: x.objects.map(({ id, ...o }) => o) });
    if (strip(back) !== strip(s)) ok = false;
  }
  check(ok, 'share links round-trip for every example');
  check(decode('not*base64') === null, 'a broken link is rejected, not crashed on');
}

// 6. Speed
{
  const scene = sanitize(EXAMPLES.melbourne.make());
  scene.site.w = 20; scene.site.d = 15;
  for (let i = 0; i < 3; i++) scene.objects.push({ id: 'e' + i, kind: 'tree', x: 4 + i * 5, y: 8, r: 2, base: 1, top: 6, leaf: 'deciduous', density: 0.8 });
  yearHours(scene);
  const t0 = performance.now();
  yearHours(scene);
  const ms = performance.now() - t0;
  check(ms < 400, `20 × 15 m garden with ${scene.objects.length} objects, all 12 months: ${ms.toFixed(0)} ms`);
}

console.log(failures ? `\n${failures} failed` : '\nall checks pass');
process.exit(failures ? 1 : 0);
