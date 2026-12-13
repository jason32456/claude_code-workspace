// Headless checks for the line, the water and the trout. Run: node scripts/bench.mjs
import { makeRig, stepRig, layOut, measureDrag, mend, flyPos, N, P } from '../src/line.js';
import { makeGame, step, setRod, setAim, drainEvents } from '../src/sim.js';
import { ground, current } from '../src/world.js';
import { makeBot, botStep } from '../src/bot.js';

let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

// 1. Scripted good casts land the fly most of a line length out.
function cast(L, yaw = 0.6, back = 0.5, fwd = -0.3) {
  const rig = makeRig(-3, 0); rig.yaw = rig.yawT = yaw; rig.th = rig.thT = rig.tip = -1.25; rig.L = rig.Lt = L;
  layOut(rig, Math.sin(yaw), Math.cos(yaw));
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  let t = 0, phase = 0, tf = 0, below = 0;
  for (let f = 0; f < 600; f++) {
    t += 1 / 60;
    const fp = flyPos(rig);
    const ahead = (fp[0] - rig.tipPos[0]) * fx + (fp[2] - rig.tipPos[2]) * fz;
    if (phase === 0 && t > 0.2) { rig.thT = back; phase = 1; }
    if (phase === 1 && ahead < -0.75 * L) { rig.thT = fwd; phase = 2; tf = t; }
    if (phase === 2 && t - tf > 0.45) { rig.thT = -1.2; phase = 3; }
    stepRig(rig, 1 / 60);
    rig.events.length = 0;
    for (let i = 1; i < N; i++) if (rig.p[i * 3 + 1] < ground(rig.p[i * 3], rig.p[i * 3 + 2]) - 1e-6 && ground(rig.p[i * 3], rig.p[i * 3 + 2]) > 0) below++;
    if (phase >= 2 && rig.onWater[N - 1]) return { ahead, frac: ahead / L, v: rig.flyLandV, below, snag: !!rig.snag };
    if (rig.snag) return { snag: true };
  }
  return { frac: 0, below };
}
for (const L of [6, 9, 12, 15]) {
  const r = cast(L);
  ok(r.frac >= (L < 8 ? 0.4 : 0.7), `cast ${L} m lands ${(r.frac * 100).toFixed(0)}% of the line out (${r.ahead?.toFixed(1)} m), fly at ${Math.abs(r.v ?? 0).toFixed(1)} m/s`);
}
const bad = cast(12, 0.6, 0.5, -0.3);
const early = (() => {
  const rig = makeRig(-3, 0); rig.yaw = rig.yawT = 0.6; rig.th = rig.thT = rig.tip = -1.25; rig.L = rig.Lt = 12;
  layOut(rig, Math.sin(0.6), Math.cos(0.6));
  const fx = Math.sin(0.6), fz = Math.cos(0.6);
  let t = 0, ev = [];
  for (let f = 0; f < 600; f++) {
    t += 1 / 60;
    if (f === 12) rig.thT = 0.5;
    if (f === 30) rig.thT = -0.3; // far too soon: the line is still unrolling behind
    if (f === 57) rig.thT = -1.2;
    stepRig(rig, 1 / 60); ev.push(...rig.events); rig.events.length = 0;
    if (f > 40 && rig.onWater[N - 1]) { const fp = flyPos(rig); return { frac: ((fp[0] - rig.tipPos[0]) * fx + (fp[2] - rig.tipPos[2]) * fz) / 12, ev }; }
  }
  return { frac: 0, ev };
})();
ok(early.frac < 0.6 && early.ev.some((e) => e.fault), `coming forward too early collapses the cast (${(early.frac * 100).toFixed(0)}%, fault ${early.ev.find((e) => e.fault)?.fault})`);

// 2. Drag comes from the line, not from rules: line laid across the fast
// middle drags the fly sooner than line laid along one current lane.
function dragTime(points, doMend = -1, mean = false) {
  const rig = makeRig(-3, 0); rig.L = rig.Lt = 12; rig.th = rig.thT = rig.tip = -1.2;
  layOut(rig, 1, 0);
  // Lay the line along the given polyline on the water, slack-free.
  const pts = [rig.tipPos.slice()];
  for (const p of points) pts.push([p[0], 0, p[1]]);
  const seglen = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); seglen.push(d); total += d; }
  rig.L = rig.Lt = total;
  for (let i = 0; i < N; i++) {
    let s = (i / (N - 1)) * total, k = 0;
    while (k < seglen.length - 1 && s > seglen[k]) { s -= seglen[k]; k++; }
    const f = Math.min(1, s / seglen[k]);
    for (let c = 0; c < 3; c++) rig.p[i * 3 + c] = rig.q[i * 3 + c] = pts[k][c] + (pts[k + 1][c] - pts[k][c]) * f;
    rig.onWater[i] = i > 0 && rig.p[i * 3 + 1] <= 0.001 ? 1 : 0;
  }
  rig.flyAir = false;
  let first = 20, sum = 0, n = 0;
  for (let f = 0; f < 60 * 20; f++) {
    if (f === doMend) mend(rig);
    stepRig(rig, 1 / 60); rig.events.length = 0;
    const d = measureDrag(rig, 1 / 60);
    if (f > 30 && d > 0.12 && first === 20) first = f / 60;
    if (f >= 25 && f < 205) { sum += d; n++; }
  }
  return mean ? sum / n : first;
}
const across = dragTime([[-1.5, 2], [3, 8], [9, 8]]);           // fly far side, line over the thalweg
const lane = dragTime([[-2.2, 2], [-2.4, 7], [-2.5, 13]]);        // all in the slow near-side lane
ok(lane > across + 1.5, `line across the fast water drags after ${across.toFixed(1)} s; in one lane it drifts ${lane.toFixed(1)} s`);
const far = [[-1.5, 3], [3, 7], [10, 9]]; // fly in the slow far-bank water, belly in the fast middle
const plain = dragTime(far, -1, true), mended = dragTime(far, 20, true);
ok(mended < plain * 0.75, `an upstream mend cuts drag over the next 3 s: ${mended.toFixed(3)} m/s against ${plain.toFixed(3)} m/s`);

// 3. The current field: slack water behind a stone, faster either side.
const u = [0, 0];
const behind = Math.abs(current(3.4, 11.5, u)[1]);
const beside = Math.abs(current(3.4 + 1.3, 11.5, u)[1]);
ok(behind < beside * 0.6, `slack behind the first stone (${behind.toFixed(2)} m/s) against ${beside.toFixed(2)} m/s beside it`);

// 4. A whole evening: the sim runs to dark without errors and fish rise.
const g = makeGame(3);
let rises = 0;
for (let i = 0; i < 60 * 60 * 12 + 60; i++) {
  step(g, 1 / 60);
  for (const e of drainEvents(g)) if (e.type === 'rise') rises++;
  if (g.over) break;
}
ok(g.over && rises > 40, `an evening runs to dark with ${rises} rises to naturals`);
// 5. A plain bot that casts at the nearest riser, strikes and plays the fish
// on a high rod lands fish over an evening; it is not good enough to land
// them all.
const tally = { landed: 0, lost: 0, takes: 0, refusals: 0, casts: 0 };
for (const seed of [1, 2, 3]) {
  const gb = makeGame(seed);
  const bot = makeBot(gb, { mend: true });
  for (let i = 0; i < 60 * 60 * 13 && !gb.over; i++) {
    botStep(gb, bot, 1 / 60);
    step(gb, 1 / 60);
    for (const e of drainEvents(gb)) {
      if (e.type === 'take') tally.takes++;
      if (e.type === 'refuse') tally.refusals++;
      if (e.type === 'snapped' && e.why === 'tippet' || e.type === 'unhooked') tally.lost++;
    }
  }
  tally.landed += gb.log.length; tally.casts += gb.stats.casts;
}
ok(tally.landed >= 2 && tally.casts > 100, `bot over three evenings: ${tally.casts} casts, ${tally.takes} takes, ${tally.refusals} refusals, ${tally.landed} landed, ${tally.lost} lost`);
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
