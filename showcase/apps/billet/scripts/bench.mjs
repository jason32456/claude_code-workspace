// Headless checks for Billet's engine. Run: node scripts/bench.mjs
import { maxWelfare } from '../src/hungarian.js';
import { maximinPrices, roundCents, envyMatrix, envyStats, normaliseBids, solveHouse } from '../src/solve.js';
import { runSimulated, owner, brokenAssumptions } from '../src/harmony.js';
import { encodeState, decodeState } from '../src/share.js';

let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const rows = [];
const check = (name, ok, detail) => { rows.push({ name, ok, detail }); };

function perms(n) {
  if (n === 1) return [[0]];
  const out = [];
  for (const p of perms(n - 1)) for (let k = 0; k <= p.length; k++) out.push([...p.slice(0, k), n - 1, ...p.slice(k)]);
  return out;
}
function randomBids(n, rent) {
  return normaliseBids(Array.from({ length: n }, () => Array.from({ length: n }, () => Math.pow(rnd(), 1.5) * 100 + 1)), rent);
}

// 1. Hungarian vs brute force
{
  let bad = 0, total = 0;
  for (let t = 0; t < 500; t++) {
    const n = 2 + (t % 6);
    const v = randomBids(n, 1000);
    const a = maxWelfare(v);
    const w = a.reduce((s, r, i) => s + v[i][r], 0);
    let best = -Infinity;
    for (const p of perms(n)) best = Math.max(best, p.reduce((s, r, i) => s + v[i][r], 0));
    if (Math.abs(best - w) > 1e-6) bad++;
    total++;
  }
  check('Hungarian equals brute force (500 instances, n = 2–7)', bad === 0, `${bad} mismatches`);
}

// 2. LP prices envy-free, sum to rent, maximin beats random envy-free vectors
{
  let notEF = 0, sumBad = 0, beaten = 0, worstGap = 0;
  for (let t = 0; t < 200; t++) {
    const n = 2 + (t % 7);
    const rent = 1000 + Math.floor(rnd() * 4000);
    const v = randomBids(n, rent);
    const a = maxWelfare(v);
    const lp = maximinPrices(v, a, rent);
    if (!lp) { notEF++; continue; }
    const { worst } = envyStats(envyMatrix(v, a, lp.prices));
    if (worst > 1e-7) notEF++;
    if (Math.abs(lp.prices.reduce((s, x) => s + x, 0) - rent) > 1e-6) sumBad++;
    const minS = Math.min(...v.map((r, i) => r[a[i]] - lp.prices[a[i]]));
    // random walk inside the envy-free polytope from the LP point
    let p = lp.prices.slice();
    for (let k = 0; k < 200; k++) {
      const x = Math.floor(rnd() * n), y = Math.floor(rnd() * n);
      if (x === y) continue;
      const d = (rnd() - 0.5) * rent * 0.05;
      const q = p.slice(); q[x] += d; q[y] -= d;
      if (envyStats(envyMatrix(v, a, q)).worst <= 1e-9) {
        p = q;
        const ms = Math.min(...v.map((r, i) => r[a[i]] - q[a[i]]));
        if (ms > minS + 1e-6) { beaten++; worstGap = Math.max(worstGap, ms - minS); }
      }
    }
  }
  check('LP prices are envy-free (200 instances, n = 2–8)', notEF === 0, `${notEF} failures`);
  check('LP prices sum to the rent', sumBad === 0, `${sumBad} failures`);
  check('No envy-free random walk beats the maximin surplus', beaten === 0, `${beaten} beaten, worst gap ${worstGap.toExponential(2)}`);
}

// 3. Rounding
{
  let sumBad = 0, envyBad = 0, worst = 0;
  for (let t = 0; t < 300; t++) {
    const n = 2 + (t % 7);
    const rent = Math.round((500 + rnd() * 5000) * 100) / 100;
    const st = {
      rent, nonneg: false,
      rooms: Array.from({ length: n }, () => ({ name: 'r', area: 5 + rnd() * 15 })),
      people: Array.from({ length: n }, () => ({ name: 'p' })),
      bids: randomBids(n, rent),
    };
    const res = solveHouse(st);
    const cents = res.billet.prices.reduce((s, x) => s + Math.round(x * 100), 0);
    if (cents !== Math.round(rent * 100)) sumBad++;
    worst = Math.max(worst, res.billet.worst);
    if (res.billet.worst > 0.0100001) envyBad++;
  }
  check('Rounded prices sum to the rent to the cent (300 houses)', sumBad === 0, `${sumBad} failures`);
  check('Rounded prices keep envy at or below 1 cent', envyBad === 0, `worst envy ${worst.toFixed(4)}`);
}

// 4. Non-negative option
{
  let neg = 0, fallbacks = 0;
  for (let t = 0; t < 200; t++) {
    const n = 3 + (t % 5);
    const v = randomBids(n, 1000);
    v[0] = v[0].map((_, k) => (k === 0 ? 1000 : 0));
    const st = { rent: 1000, nonneg: true, rooms: v.map(() => ({ name: 'r', area: 0 })), people: v.map(() => ({ name: 'p' })), bids: v };
    const res = solveHouse(st);
    if (res.nonnegFailed) fallbacks++;
    else if (Math.min(...res.billet.prices) < 0) neg++;
  }
  check('With "no negative prices" every price is ≥ 0 (or the fallback is reported)', neg === 0, `${fallbacks} reported fallbacks`);
}

// 5. Harmony / Sperner
{
  let fails = 0, notFull = 0;
  const byN = {};
  for (let t = 0; t < 150; t++) {
    const rent = 2100;
    const v = randomBids(3, rent);
    const a = maxWelfare(v);
    for (const N of [2, 4, 8, 16, 32]) {
      const res = runSimulated(N, rent, v);
      if (!res.tris || res.done === undefined) { fails++; continue; }
      const tri = res.tris[res.done];
      const lab = (x) => {
        const k = `${x[0]},${x[1]}`;
        if (res.labels.has(k)) return res.labels.get(k);
        const free = [x[0], x[1], N - x[0] - x[1]].map((q, r) => (q === 0 ? r : -1)).filter((r) => r >= 0);
        return free[0];
      };
      if (new Set(tri.map(lab)).size !== 3 || new Set(tri.map((x) => owner(...x))).size !== 3) notFull++;
      const prices = [0, 0, 0];
      for (const [i, j] of tri) [i, j, N - i - j].forEach((q, r) => (prices[r] += (rent * q) / N / 3));
      const roomOf = [0, 0, 0];
      for (const x of tri) roomOf[owner(...x)] = lab(x);
      const { worst } = envyStats(envyMatrix(v, roomOf, prices));
      const slot = (byN[N] ??= { envy: [], asked: [], broken: 0 });
      slot.asked.push(res.asked);
      if (brokenAssumptions(N, rent, v, tri).length) slot.broken++;
      else slot.envy.push(worst);
    }
  }
  const med = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  check('Harmony always ends on a fully labelled triangle (150 tenants × 5 meshes)', fails === 0 && notFull === 0, `${fails} failed walks, ${notFull} not fully labelled`);
  const ns = Object.keys(byN).map(Number);
  const line = ns.map((N) => `N=${N}: median envy ${med(byN[N].envy).toFixed(1)}, max ${Math.max(...byN[N].envy).toFixed(1)}, ${mean(byN[N].asked).toFixed(1)} questions, free-room rule broken in ${byN[N].broken}/150`).join('; ');
  let shrinking = true;
  for (let k = 1; k < ns.length; k++) if (Math.max(...byN[ns[k]].envy) > Math.max(...byN[ns[k - 1]].envy) + 1e-9) shrinking = false;
  const boundOk = ns.every((N) => Math.max(...byN[N].envy) <= (2 * 2100) / N + 1e-6);
  check('Harmony envy (when the free-room rule holds) shrinks with the mesh and stays under 2R/N', shrinking && boundOk, line);
}

// 6. Share link
{
  const st = { sym: '€', rent: 2400.5, nonneg: true, rooms: [{ name: 'Bay ✦', area: 14 }, { name: 'Box', area: 7 }], people: [{ name: 'Zoë' }, { name: 'Ben' }], bids: [[1500, 900.5], [1200, 1200.5]] };
  const back = decodeState(encodeState(st));
  check('Share link round-trips', JSON.stringify(back) === JSON.stringify(st), '');
}

let pass = 0;
for (const r of rows) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`); if (r.ok) pass++; }
console.log(`\n${pass}/${rows.length} passed`);
process.exit(pass === rows.length ? 0 : 1);
