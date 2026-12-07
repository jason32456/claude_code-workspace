// node scripts/bench.mjs — headless checks for Kerf, no dependencies.
import { solve, baseline, prepare, ffd } from '../src/solve.js';
import { parseLength, formatInput, formatLength, TICKS } from '../src/units.js';
import { encodeState, decodeState } from '../src/share.js';
import { plan } from '../src/job.js';

let seed = 20261207;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const results = [];
const check = (name, pass, detail) => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  — ${detail}`); };

// Independent brute force: every set partition of the individual pieces, each
// block given its cheapest stock under the shed limits. Shares no code with src/.
function brute(job) {
  const pieces = [];
  job.items.forEach((it) => { for (let q = 0; q < it.qty; q++) pieces.push(it.len); });
  const n = pieces.length;
  let best = Infinity;
  const lab = new Array(n).fill(0);
  const blocksOf = (k) => {
    const bl = Array.from({ length: k }, () => []);
    lab.forEach((b, i) => bl[b].push(pieces[i]));
    return bl;
  };
  const assign = (needs, i, left, cost) => {
    if (cost >= best) return;
    if (i === needs.length) { best = cost; return; }
    for (let s = 0; s < job.stocks.length; s++) {
      const st = job.stocks[s];
      if (left[s] <= 0 || st.len - 2 * job.trim < needs[i]) continue;
      left[s]--; assign(needs, i + 1, left, cost + st.cost); left[s]++;
    }
  };
  const rec = (i, k) => {
    if (i === n) {
      const needs = blocksOf(k).map((b) => b.reduce((a, x) => a + x, 0) + (b.length - 1) * job.kerf);
      needs.sort((a, b) => b - a);
      assign(needs, 0, job.stocks.map((s) => s.supply), 0);
      return;
    }
    for (let b = 0; b <= k; b++) { lab[i] = b; rec(i + 1, Math.max(k, b + 1)); }
  };
  rec(0, 0);
  return best;
}

// Physical replay: lay the pieces end to end with a kerf between, inside the trims.
function replay(job, res) {
  const P = res.P;
  const placed = P.items.map(() => 0), used = P.stocks.map(() => 0);
  for (const b of res.boards) {
    const st = P.stocks[b.s];
    used[b.s]++;
    let x = job.trim, n = 0;
    b.a.forEach((q, i) => { for (let k = 0; k < q; k++) { if (n++) x += job.kerf; x += P.items[i].len; placed[i]++; } });
    if (x > st.len - job.trim) return `board of ${st.len} overfilled to ${x + job.trim}`;
  }
  for (let i = 0; i < P.items.length; i++) if (placed[i] !== P.items[i].qty) return `piece ${P.items[i].len}: ${placed[i]} of ${P.items[i].qty}`;
  for (let s = 0; s < P.stocks.length; s++) if (used[s] > P.stocks[s].supply) return `shed ${P.stocks[s].len} used ${used[s]} of ${P.stocks[s].supply}`;
  let cost = 0;
  for (const b of res.boards) cost += P.stocks[b.s].cost;
  if (cost !== res.cost) return `cost ${cost} vs reported ${res.cost}`;
  return null;
}

function randomSmall() {
  const kerf = rnd() < 0.3 ? 0 : ri(1, 40);
  const trim = rnd() < 0.6 ? 0 : ri(1, 50);
  const stocks = [];
  const ny = ri(1, 3);
  for (let s = 0; s < ny; s++) { const len = ri(10, 30) * 1000; stocks.push({ len, cost: Math.round(len / 10 * (0.7 + rnd() * 0.6)), supply: Infinity }); }
  const nshed = rnd() < 0.5 ? 0 : ri(1, 2);
  for (let s = 0; s < nshed; s++) stocks.push({ len: ri(4, 20) * 1000 + ri(0, 999), cost: 0, supply: ri(1, 2) });
  const total = nshed ? ri(2, 7) : ri(2, 9);
  const types = ri(1, Math.min(4, total));
  const lens = Array.from({ length: types }, () => ri(1500, 15000));
  const items = lens.map((len) => ({ len, qty: 0 }));
  for (let q = 0; q < total; q++) items[q < types ? q : ri(0, types - 1)].qty++;
  const merged = [];
  for (const it of items) { const m = merged.find((x) => x.len === it.len); if (m) m.qty += it.qty; else merged.push({ ...it }); }
  return { items: merged, stocks, kerf, trim };
}

// 1. brute force agreement, 2. bound below optimum, 3. replay
{
  let mismatch = 0, boundAbove = 0, falseOptimal = 0, replayFail = 0, infeasAgree = 0, n = 0, provenOpt = 0, firstBad = '';
  for (let t = 0; t < 400; t++) {
    const job = randomSmall();
    const bf = brute(job);
    const res = solve(job);
    n++;
    if (!Number.isFinite(bf)) {
      if (res.infeasible) infeasAgree++; else { mismatch++; firstBad ||= JSON.stringify(job); }
      continue;
    }
    if (res.infeasible) { mismatch++; firstBad ||= JSON.stringify(job); continue; }
    if (res.cost !== bf) { mismatch++; firstBad ||= `${JSON.stringify(job)} kerf=${res.cost} brute=${bf}`; }
    if (res.lp.bound != null && res.lp.bound > bf) boundAbove++;
    if (res.optimal) provenOpt++;
    if (res.optimal && res.cost !== bf) falseOptimal++;
    const r = replay(job, res);
    if (r) { replayFail++; firstBad ||= r; }
  }
  check(`Plan cost equals brute force over all set partitions (${n} jobs, ≤ 9 pieces, ${infeasAgree} impossible)`, mismatch === 0, `${mismatch} mismatches${firstBad ? ' first: ' + firstBad : ''}`);
  check('The bound never exceeds the true optimum', boundAbove === 0, `${boundAbove} above`);
  check('"Proven cheapest" is never wrong', falseOptimal === 0, `${provenOpt} labelled proven, ${falseOptimal} wrong`);
  check('Every board passes the physical replay (kerf, trim, counts, shed limits)', replayFail === 0, `${replayFail} failures`);
}

// 4. Chvátal's paper rolls
{
  const job = { items: [{ len: 45, qty: 97 }, { len: 36, qty: 610 }, { len: 31, qty: 395 }, { len: 14, qty: 211 }], stocks: [{ len: 100, cost: 1, supply: Infinity }], kerf: 0, trim: 0 };
  const res = solve(job);
  const r = replay(job, res);
  check('Chvátal’s paper rolls: LP 452.25, plan 453 rolls, proven', Math.abs(res.lp.value - 452.25) < 1e-6 && res.cost === 453 && res.optimal && !r,
    `LP ${res.lp.value.toFixed(4)}, bound ${res.lp.bound}, plan ${res.cost} (${res.method}), ${res.lp.columns} columns, ${res.ms.toFixed(0)} ms`);
}

// 5. Planted triplets: optimum is n/3 boards by construction
{
  let hit = 0, ffdHit = 0, proven = 0, worst = 0, replayFail = 0, msMax = 0;
  const N = 60;
  for (let t = 0; t < N; t++) {
    const W = 1000, trip = ri(6, 14), lens = [];
    for (let k = 0; k < trip; k++) {
      for (;;) { const a = ri(251, 499), b = ri(251, 499), c = W - a - b; if (c > 250 && c < 500) { lens.push(a, b, c); break; } }
    }
    const m = new Map(); for (const l of lens) m.set(l, (m.get(l) || 0) + 1);
    const job = { items: [...m].map(([len, qty]) => ({ len, qty })), stocks: [{ len: W, cost: 1, supply: Infinity }], kerf: 0, trim: 0 };
    const res = solve(job);
    msMax = Math.max(msMax, res.ms);
    if (replay(job, res)) replayFail++;
    if (res.cost === trip) hit++;
    if (res.optimal) proven++;
    worst = Math.max(worst, res.cost - trip);
    const P = prepare(job);
    const f = ffd(P, P.items.map((i) => i.qty), [Infinity], [0]);
    if (f.length === trip) ffdHit++;
  }
  check(`Planted triplets (${N} jobs, 18–42 pieces, optimum known)`, replayFail === 0 && hit >= N * 0.9,
    `Kerf optimal ${hit}/${N} (proven ${proven}), worst +${worst} board; first-fit decreasing optimal ${ffdHit}/${N}; slowest ${msMax.toFixed(0)} ms`);
}

// 6. units and share links
{
  const cases = [["7' 11 1/2", 'in', 95.5 * 32], ['23-1/2"', 'in', 23.5 * 32], ['1/8', 'in', 4], ['8ft', 'in', 96 * 32], ['2.4m', 'mm', 24000], ['602,5', 'mm', 6025], ['240cm', 'mm', 24000], ['3.2', 'mm', 32]];
  let bad = cases.filter(([s, u, v]) => parseLength(s, u) !== v).map(([s]) => s);
  for (let k = 0; k < 2000; k++) {
    const u = k % 2 ? 'in' : 'mm', t = ri(1, 200000);
    if (parseLength(formatInput(t, u), u) !== t) bad.push(`${u}:${t}`);
  }
  const fmtOk = formatLength(95.5 * 32, 'in') === '95½″' && formatLength(96 * 32, 'in', { stock: true }) === '8′' && formatLength(24000, 'mm', { stock: true }) === '2.4 m';
  check('Lengths parse and format both ways (mm and inch fractions, 2,000 round trips)', !bad.length && fmtOk, bad.length ? 'bad: ' + bad.slice(0, 5).join(', ') : `0 failures, 1/${TICKS.in}″ and 0.1 mm resolution`);
  const st = { unit: 'in', cur: '€', kerf: '1/8', trim: '', keep: '12', pieces: [{ len: '23 1/2', qty: '4', label: 'Leçon “A”' }], yard: [{ len: "8'", price: '6.48' }], shed: [{ len: '30', qty: '2' }] };
  const back = decodeState(encodeState(st));
  check('Share link round-trips', JSON.stringify(back) === JSON.stringify(st) && decodeState('%%%') === null, 'including non-ASCII labels; junk rejected');
}

// 7. medium jobs: speed, replay, gap
{
  let slow = 0, msMax = 0, replayFail = 0, proven = 0, gaps = [], beatsBaseline = 0, worseThanBaseline = 0;
  const N = 200;
  for (let t = 0; t < N; t++) {
    const kerf = ri(0, 40), trim = ri(0, 20);
    const stocks = [];
    for (let s = 0; s < ri(1, 3); s++) { const len = [18000, 24000, 30000, 36000, 48000][ri(0, 4)]; stocks.push({ len, cost: Math.round(len / 10 * (0.8 + rnd() * 0.4)), supply: Infinity }); }
    if (rnd() < 0.5) stocks.push({ len: ri(5000, 15000), cost: 0, supply: ri(1, 4) });
    const types = ri(3, 8), items = [];
    for (let k = 0; k < types; k++) { const len = ri(2000, 16000); if (!items.some((x) => x.len === len)) items.push({ len, qty: ri(1, 10) }); }
    const job = { items, stocks, kerf, trim };
    const res = solve(job);
    if (res.infeasible) continue;
    msMax = Math.max(msMax, res.ms);
    if (res.ms > 400) slow++;
    if (replay(job, res)) replayFail++;
    if (res.optimal) proven++;
    else if (res.lp.bound) gaps.push((res.cost - res.lp.bound) / res.lp.bound);
    const b = baseline(job);
    if (b && b.score.cost > res.cost) beatsBaseline++;
    if (b && b.score.cost < res.cost) worseThanBaseline++;
  }
  gaps.sort((a, b) => a - b);
  check(`Medium jobs (${N}, 3–8 lengths, up to 80 pieces) solve in under 400 ms`, slow === 0 && replayFail === 0 && worseThanBaseline === 0,
    `slowest ${msMax.toFixed(0)} ms; proven cheapest ${proven}/${N}; unproven gap median ${gaps.length ? (gaps[gaps.length >> 1] * 100).toFixed(1) : 0}%, worst ${gaps.length ? (gaps[gaps.length - 1] * 100).toFixed(1) : 0}%; cheaper than one-length first-fit in ${beatsBaseline}, dearer in ${worseThanBaseline}`);
}

// 8. the page's own pipeline on the examples
{
  const { EXAMPLES } = await import('../src/examples.js');
  const out = Object.entries(EXAMPLES).map(([k, st]) => { const p = plan(st); return `${k}: ${p.ok ? (p.optimal ? 'proven' : 'gap') : 'ERROR ' + JSON.stringify(p.errors)} ${p.ok ? p.res.ms.toFixed(0) + ' ms' : ''}`; });
  check('Built-in examples plan without errors', out.every((s) => !s.includes('ERROR')), out.join('; '));
}

console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
