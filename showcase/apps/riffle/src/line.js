// Rod and fly line. The rod tip is a damped spring chasing the angle the
// angler asks for; the line is a Verlet chain hung from the tip. Everything a
// cast does (the loop, a collapse, a snag in the alders, drag on the water)
// comes from this file rather than from rules.

import { current, ground, trees } from './world.js';

export const N = 48;
export const ROD = 2.75;
export const SUB = 8;
export const H = 1 / (60 * SUB);
const ITER = 16;
const G = 9.81;
const LEADER_FROM = 0.78;
const FLY_VMAX = 4.5; // fraction of nodes from which the line becomes leader

export const ROD_BACK = 0.62;
export const ROD_FWD = -0.6;
export const P = { acc: 42, stop: 160, maxw: 8, cn: 1.9, cnL: 2.6, cnF: 4.0, ct: 0.18, k: 330, c: 20, kw: 7, kb: 0 };

export function makeRig(anglerX, anglerZ) {
  const p = new Float64Array(N * 3);
  const q = new Float64Array(N * 3);
  const rig = {
    ax: anglerX, az: anglerZ,
    yaw: 0.35, yawT: 0.35,
    th: -0.9, thT: -0.9, thV: 0, // rod butt angle and its target (rad from vertical, + = back)
    tip: -0.9, tipV: 0,            // tip angle (the bent rod)
    hand: [0, 0, 0], tipPos: [0, 0, 0], tipVel: [0, 0, 0],
    L: 7, Lt: 7, seg: 7 / (N - 1), maxL: 22, shoot: false,
    p, q,
    onWater: new Uint8Array(N),
    flyAir: true, flyLandV: 0, landed: false, firstTouch: true,
    snag: null, pinned: null,
    stroke: { dir: 0, peak: 0, from: 0, quiet: 0 }, assist: null, events: [],
    tension: 0, drag: 0, flyVel: [0, 0], tmp: [0, 0],
  };
  layOut(rig);
  return rig;
}

// Lay the line straight downstream on the water, as if it had just drifted.
export function layOut(rig, dirX = 0.55, dirZ = -0.83) {
  updateTip(rig, 0);
  const t = rig.tipPos;
  // A polyline from the tip down to the water, then along it; nodes are
  // placed by arc length so no segment starts out stretched.
  const dl = Math.hypot(dirX, dirZ); dirX /= dl; dirZ /= dl;
  const drop = Math.hypot(t[1], 1.2);
  const seg = rig.L / (N - 1);
  for (let i = 0; i < N; i++) {
    const s = i * seg;
    let x, y, z;
    if (s < drop) {
      const f = s / drop;
      x = t[0] + dirX * 1.2 * f; z = t[2] + dirZ * 1.2 * f; y = t[1] * (1 - f);
    } else {
      const r = 1.2 + (s - drop);
      x = t[0] + dirX * r; z = t[2] + dirZ * r; y = 0;
    }
    rig.p[i * 3] = rig.q[i * 3] = x;
    rig.p[i * 3 + 1] = rig.q[i * 3 + 1] = y;
    rig.p[i * 3 + 2] = rig.q[i * 3 + 2] = z;
    rig.onWater[i] = i > 0 && y <= 0 ? 1 : 0;
  }
  rig.flyAir = false; rig.landed = true; rig.firstTouch = false;
}

function rodDir(yaw, a, out) {
  // a = 0 is vertical; positive tips the rod back, away from where you face.
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  out[0] = -fx * Math.sin(a);
  out[1] = Math.cos(a);
  out[2] = -fz * Math.sin(a);
  return out;
}

const tmpD = [0, 0, 0];
function updateTip(rig, dt) {
  const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
  // The hand sits a little right of and in front of the shoulder.
  rig.hand[0] = rig.ax + fz * 0.32 + fx * 0.25;
  rig.hand[1] = 1.25 + 0.15 * Math.max(0, rig.th);
  rig.hand[2] = rig.az - fx * 0.32 + fz * 0.25;
  rodDir(rig.yaw, rig.tip, tmpD);
  const nx = rig.hand[0] + tmpD[0] * ROD, ny = rig.hand[1] + tmpD[1] * ROD, nz = rig.hand[2] + tmpD[2] * ROD;
  if (dt > 0) {
    rig.tipVel[0] = (nx - rig.tipPos[0]) / dt;
    rig.tipVel[1] = (ny - rig.tipPos[1]) / dt;
    rig.tipVel[2] = (nz - rig.tipPos[2]) / dt;
  }
  rig.tipPos[0] = nx; rig.tipPos[1] = ny; rig.tipPos[2] = nz;
}

export function rodButtDir(rig, out) { return rodDir(rig.yaw, rig.th, out); }

// One 60 Hz frame of rod + line.
export function stepRig(rig, dt) {
  // The arm: it accelerates into a stroke and can stop hard, which is what a
  // caster's "acceleration to a stop" means. Speed is capped at a human rate.
  const want = rig.thT - rig.th;
  const dir = Math.sign(want);
  const stopDist = (rig.thV * rig.thV) / (2 * P.stop);
  let a;
  if (Math.abs(want) < 1e-4 && Math.abs(rig.thV) < 0.05) { rig.thV = 0; a = 0; }
  else if (Math.sign(rig.thV) === dir && Math.abs(want) <= stopDist) a = -dir * P.stop;
  else a = dir * P.acc;
  rig.thV = Math.max(-P.maxw, Math.min(P.maxw, rig.thV + a * dt));
  const nth = rig.th + rig.thV * dt;
  if ((rig.thT - nth) * dir < 0) { rig.th = rig.thT; rig.thV = 0; } else rig.th = nth;
  detectStroke(rig, dt);
  rig.yaw += (rig.yawT - rig.yaw) * Math.min(1, dt * 8);
  rig.L += (rig.Lt - rig.L) * Math.min(1, dt * 6);

  const h = dt / SUB;
  for (let s = 0; s < SUB; s++) {
    // The rod tip lags the butt: a spring, loaded by the line pulling on it.
    const k = P.k, c = P.c;
    const acc = k * (rig.th - rig.tip) - c * (rig.tipV - rig.thV);
    rig.tipV += acc * h;
    rig.tip += rig.tipV * h;
    updateTip(rig, h);
    substep(rig, h);
  }
  if (rig.assist) {
    const A = rig.assist;
    A.t += dt;
    if (rig.shoot && !A.back) rig.Lt = Math.min(rig.maxL, rig.Lt + A.v * 0.35 * dt);
    // Once the loop has turned over, the line is on its own.
    if (A.t > A.dur || (A.t > 0.25 && extension(rig) > 0.93)) rig.assist = null;
  }
}

// A stroke is the rod moving fast in one direction; the stop at its end is
// what throws the line. Quality depends on speed and, for the forward cast,
// on whether the back cast had straightened before you came forward.
function detectStroke(rig, dt) {
  const S = rig.stroke;
  const w = rig.thV;
  const tipSpeed = Math.hypot(rig.tipVel[0], rig.tipVel[1], rig.tipVel[2]);
  if (Math.abs(w) > 2.5 && Math.sign(w) !== S.dir) {
    // A new stroke, or a reversal that ends the previous one.
    if (S.dir !== 0) endStroke(rig, S);
    S.dir = Math.sign(w); S.peak = 0; S.from = rig.th; S.quiet = 0;
    S.ext = extension(rig); S.flyBack = flyAlong(rig, -S.dir);
  }
  if (S.dir !== 0) {
    S.peak = Math.max(S.peak, tipSpeed);
    // Mouse and touch input arrive in steps, so a stroke only ends once the
    // rod has been still for a moment, not at every hitch.
    if (Math.abs(w) < 0.6) { S.quiet += dt; if (S.quiet > 0.09) endStroke(rig, S); }
    else S.quiet = 0;
  }
}

function endStroke(rig, S) {
  const arc = Math.abs(rig.th - S.from);
  // Lowering the rod after a cast is not another cast: a forward cast has
  // to start from behind the vertical.
  const isCast = S.dir > 0 || S.from > -0.1;
  if (arc > 0.45 && S.peak > 4 && isCast) throwLine(rig, S.dir, S.peak, S.ext, S.flyBack, arc);
  S.dir = 0; S.peak = 0; S.quiet = 0;
}

function extension(rig) {
  const o = (N - 1) * 3, t = rig.tipPos;
  return Math.hypot(rig.p[o] - t[0], rig.p[o + 1] - t[1], rig.p[o + 2] - t[2]) / rig.L;
}
// How fast the fly is still travelling in direction sign (+1 forward).
function flyAlong(rig, sign) {
  const o = (N - 1) * 3, fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
  return sign * ((rig.p[o] - rig.q[o]) * fx + (rig.p[o + 2] - rig.q[o + 2]) * fz) / H;
}

function throwLine(rig, dir, peak, ext, flyBack, arc) {
  const back = dir > 0;
  const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
  // Where the rod stopped sets the cast plane: a high stop throws high.
  const stopA = rig.th;
  let elev = back ? 0.2 + 0.25 * (0.6 - stopA) : -0.05 + 0.5 * (stopA + 0.35);
  elev = Math.max(-0.35, Math.min(0.5, elev));
  const s = back ? -1 : 1;
  const d = [s * fx * Math.cos(elev), Math.sin(elev), s * fz * Math.cos(elev)];
  let q = Math.min(1, (peak - 4) / 9) * (0.55 + 0.45 * Math.min(1, arc / 1.1));
  let fault = null;
  if (!back) {
    // Coming forward before the line has straightened behind you.
    if (ext < 0.72) { q *= Math.max(0.15, (ext - 0.3) / 0.42); fault = 'early'; }
    // ...or while the fly is still travelling back: the line cracks.
    if (flyBack > 6 && ext < 0.9) fault = 'crack';
  } else {
    const wet = rig.onWater.reduce((a, b) => a + b, 0) / N;
    if (wet > 0.5 && rig.L > 14) q *= 0.7;
  }
  const v = 6 + 12 * q;
  rig.assist = { d, v, k: 1.5 + 3.5 * q, lift: 0.6 * q, t: 0, dur: 0.25 + (rig.L / v) * 1.3, back, q };
  rig.events.push({ type: back ? 'back' : 'forward', q, fault, v });
}

function substep(rig, h) {
  const { p, q, onWater } = rig;
  const seg = rig.L / (N - 1);
  rig.seg = seg;
  const u = rig.tmp;
  const h2 = h * h;
  for (let i = 1; i < N; i++) {
    const o = i * 3;
    if (rig.pinned && i === N - 1) continue;
    if (rig.snag && i === N - 1) { p[o] = rig.snag[0]; p[o + 1] = rig.snag[1]; p[o + 2] = rig.snag[2]; q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; continue; }
    let vx = p[o] - q[o], vy = p[o + 1] - q[o + 1], vz = p[o + 2] - q[o + 2];
    const f = i / (N - 1);
    if (onWater[i]) {
      // Held by the surface film: horizontal speed relaxes to the current.
      current(p[o], p[o + 2], u);
      const kw = 1 - Math.exp(-P.kw * h);
      vx += (u[0] * h - vx) * kw;
      vz += (u[1] * h - vz) * kw;
      if (vy < 0) vy = 0;
      vy *= 0.5;
    } else {
      // Air drag, much stronger across the line than along it, which is
      // what lets a loop roll out instead of the line falling in a heap.
      const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
      let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const vt = vx * tx + vy * ty + vz * tz;
      const cn = f > 0.97 ? P.cnF : f > LEADER_FROM ? P.cnL : P.cn;
      const ct = P.ct;
      const kn = 1 - cn * h, kt = 1 - ct * h;
      const nx = vx - vt * tx, ny = vy - vt * ty, nz = vz - vt * tz;
      vx = vt * tx * kt + nx * kn;
      vy = vt * ty * kt + ny * kn;
      vz = vt * tz * kt + nz * kn;
      const A = rig.assist;
      if (A) {
        // Line speed carries the loop out along the cast plane: steer every
        // node that is already travelling with the cast toward the cast's
        // speed and direction, and let its speed hold it up against gravity.
        const along = (vx * A.d[0] + vy * A.d[1] + vz * A.d[2]) / h;
        if (along > A.v * 0.2) {
          const ka = 1 - Math.exp(-A.k * h);
          vx += (A.d[0] * A.v * h - vx) * ka;
          vy += (A.d[1] * A.v * h - vy) * ka;
          vz += (A.d[2] * A.v * h - vz) * ka;
          vy += G * h2 * A.lift;
        }
      }
    }
    if (i === N - 1 && !onWater[i]) {
      // A hackled fly is mostly air resistance: it parachutes down.
      if (vy < -FLY_VMAX * h) vy = -FLY_VMAX * h;
    }
    q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2];
    p[o] += vx;
    p[o + 1] += vy - (onWater[i] ? 0 : G * h2);
    p[o + 2] += vz;
  }
  // Pin the first node to the rod tip.
  p[0] = rig.tipPos[0]; p[1] = rig.tipPos[1]; p[2] = rig.tipPos[2];
  q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
  const lastFixed = !!(rig.pinned || rig.snag);
  let firstCorr = 0;
  for (let it = 0; it < ITER; it++) {
    for (let i = 0; i < N - 1; i++) {
      const a = i * 3, b = a + 3;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const d = Math.hypot(dx, dy, dz) || 1e-9;
      // Taut: pull together. Slack: only resist when the nodes nearly
      // overlap in the air, so line on the water can pile up as slack.
      const air = !onWater[i] && !onWater[i + 1];
      if (d < seg && (!air || d > seg * 0.7)) continue;
      const diff = (d - seg) / d;
      const wa = i === 0 ? 0 : 1;
      const wb = i + 1 === N - 1 && lastFixed ? 0 : 1;
      const ws = wa + wb;
      if (!ws) continue;
      const ca = (wa / ws) * diff, cb = (wb / ws) * diff;
      p[a] += dx * ca; p[a + 1] += dy * ca; p[a + 2] += dz * ca;
      p[b] -= dx * cb; p[b + 1] -= dy * cb; p[b + 2] -= dz * cb;
      if (i === 0 && it === ITER - 1) firstCorr = d - seg;
    }
  }
  // Bending stiffness: an airborne node is nudged toward the line through its
  // neighbours, which is what makes a loop unroll instead of folding.
  if (P.kb > 0) for (let i = 1; i < N - 1; i++) {
    if (onWater[i] || (lastFixed && i === N - 2)) continue;
    const a = (i - 1) * 3, o = i * 3, b = (i + 1) * 3;
    const kb = P.kb * (i / (N - 1) > LEADER_FROM ? 0.6 : 1);
    for (let c = 0; c < 3; c++) p[o + c] += kb * ((p[a + c] + p[b + c]) * 0.5 - p[o + c]);
  }
  rig.tension = Math.max(0, firstCorr) / h2 * 0.0004;
  // Contacts: water surface, banks, canopies.
  for (let i = 1; i < N; i++) {
    const o = i * 3;
    const g = ground(p[o], p[o + 2]);
    if (g > 0) {
      if (p[o + 1] < g) { p[o + 1] = g; q[o] = p[o] - (p[o] - q[o]) * 0.2; q[o + 2] = p[o + 2] - (p[o + 2] - q[o + 2]) * 0.2; q[o + 1] = p[o + 1]; }
      onWater[i] = 0;
    } else if (p[o + 1] <= 0) {
      if (!onWater[i]) {
        onWater[i] = 1;
        if (i === N - 1) {
          rig.flyLandV = (q[o + 1] - p[o + 1]) / h;
          rig.flyAir = false;
          rig.landed = true;
        }
      }
      p[o + 1] = 0;
    } else if (p[o + 1] > 0.02) {
      if (onWater[i] && i === N - 1) rig.flyAir = true;
      onWater[i] = 0;
    }
    if (!rig.snag && !rig.pinned && i === N - 1 && p[o + 1] > 0.8) {
      for (const t of trees) {
        const dx = p[o] - t.x - (t.lean || 0), dy = p[o + 1] - t.cy, dz = p[o + 2] - t.z;
        if (dx * dx + dy * dy * 1.6 + dz * dz < t.r * t.r * 0.85) { rig.snag = [p[o], p[o + 1], p[o + 2]]; break; }
      }
    }
  }
  if (rig.pinned) {
    const o = (N - 1) * 3;
    p[o] = rig.pinned[0]; p[o + 1] = rig.pinned[1]; p[o + 2] = rig.pinned[2];
    q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2];
  }
}

// How fast the fly moves relative to the water under it: the definition of drag.
export function measureDrag(rig, dt) {
  const o = (N - 1) * 3;
  const vx = (rig.p[o] - rig.q[o]) / H, vz = (rig.p[o + 2] - rig.q[o + 2]) / H;
  rig.flyVel[0] = vx; rig.flyVel[1] = vz;
  if (!rig.onWater[N - 1]) { rig.drag += (0 - rig.drag) * Math.min(1, dt * 4); return rig.drag; }
  current(rig.p[o], rig.p[o + 2], rig.tmp);
  const d = Math.hypot(vx - rig.tmp[0], vz - rig.tmp[1]);
  rig.drag += (d - rig.drag) * Math.min(1, dt * 5);
  return rig.drag;
}

// Throw the line on the water back upstream, the way a roll of the wrist does.
export function mend(rig) {
  const { p, q, onWater } = rig;
  const yawUp = 1; // upstream is +z
  let n = 0;
  const reach = Math.floor((N - 1) * 0.82);
  // Feed a little line into the mend so the belly has slack to give.
  rig.Lt = rig.L = Math.min(rig.maxL, rig.L + 0.7);
  for (let i = 1; i <= reach; i++) {
    if (!onWater[i]) continue;
    const s = i / reach;
    const amp = Math.sin(Math.PI * Math.min(1, s * 1.05));
    const o = i * 3;
    p[o + 1] = 0.03;
    onWater[i] = 0;
    // Velocity is position minus previous, per substep.
    q[o + 1] = p[o + 1] - 3.2 * amp * H;
    q[o + 2] = p[o + 2] - yawUp * 7.5 * amp * H;
    q[o] = p[o];
    n++;
  }
  return n;
}

export const flyPos = (rig) => { const o = (N - 1) * 3; return [rig.p[o], rig.p[o + 1], rig.p[o + 2]]; };
export const leaderFrom = () => Math.floor((N - 1) * LEADER_FROM);
