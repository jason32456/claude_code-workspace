// The evening: rig, naturals, trout, the fight, the log. No rendering here.

import { makeRig, stepRig, measureDrag, mend, flyPos, layOut, leaderFrom, N, ROD_BACK, ROD_FWD } from './line.js';
import {
  troutSpecs, species, weightG, hatchMix, hatches, flies, EVENING_MIN, current, depth, ground,
  bankL, RIFFLE_Z,
} from './world.js';

const REAL_SECONDS = 12 * 60;
export const MIN_PER_SEC = EVENING_MIN / REAL_SECONDS;
const TIPPET_BREAK = 2.3; // kg, 5X
const REEL_DRAG = 1.25;   // kg
const TIE_SECONDS = 4;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function makeGame(seed = 7, opts = {}) {
  const R = rng(seed);
  const rig = makeRig(-3, -1);
  rig.yaw = rig.yawT = 0.55;
  rig.th = rig.thT = rig.tip = -1.2;
  rig.L = rig.Lt = 8;
  layOut(rig, 0.45, -0.89);
  const trout = troutSpecs.map((t) => ({
    ...t, lie: { x: t.x, z: t.z }, depth: Math.min(depth(t.x, t.z) * 0.7, 0.9),
    state: 'holding', timer: 2 + R() * 6, cool: R() * 4, wariness: t.wary,
    pos: [t.x, -0.5, t.z], yaw: Math.PI, inspected: -1, takeAt: 0, refusals: 0,
    window: 0.42 + t.len / 160,
  }));
  return {
    R, rig, trout, naturals: [], t: 0, min: opts.startMin ?? 0, speed: 1,
    phase: 'fishing', fly: 0, tying: 0, castNo: 0, flyCast: -1,
    angler: { x: -3, z: -1, zT: -1 },
    hooked: null, netReady: false, lost: null,
    drift: [], driftCast: -1, landedAt: 0,
    events: [], log: [], stats: { casts: 0, refusals: { drag: 0, fly: 0 }, spooked: { lined: 0, splash: 0, wading: 0, drag: 0 }, lost: { tippet: 0, slack: 0, early: 0, late: 0 }, snags: 0, tangles: 0 },
    input: { lineIn: false, lineOut: false, shoot: false, reel: false, wade: 0 },
    over: false,
  };
}

const emit = (g, type, data = {}) => g.events.push({ type, t: g.t, ...data });

// ---- input-facing actions -------------------------------------------------

export function setRod(g, th) { g.rig.thT = Math.max(ROD_FWD - 0.75, Math.min(ROD_BACK + 0.35, th)); }
export function setAim(g, yaw) { g.rig.yawT = Math.max(-0.6, Math.min(1.45, yaw)); }

export function chooseFly(g, i) {
  if (g.hooked || i === g.fly || i < 0 || i >= flies.length) return false;
  g.fly = i;
  g.tying = TIE_SECONDS;
  emit(g, 'tying', { fly: flies[i] });
  return true;
}

export function doMend(g) {
  if (g.hooked || g.tying > 0) return;
  const n = mend(g.rig);
  if (n > 3) emit(g, 'mend', { n });
}

export function tryNet(g) {
  const h = g.hooked;
  if (!h) return;
  if (g.netReady) land(g);
  else { h.fish.stamina = Math.min(1, h.fish.stamina + 0.15); h.burst = 1.2; emit(g, 'bolt'); }
}

// ---- the main step --------------------------------------------------------

export function step(g, dt) {
  if (g.over) return;
  g.t += dt;
  g.min += dt * MIN_PER_SEC * g.speed;
  const rig = g.rig;
  const inp = g.input;

  // Wading along the near side of the pool.
  if (!g.hooked && inp.wade) {
    g.angler.zT = Math.max(-12, Math.min(26, g.angler.zT + inp.wade * 0.9 * dt));
  }
  const dz = g.angler.zT - g.angler.z;
  if (Math.abs(dz) > 1e-3) {
    g.angler.z += dz * Math.min(1, dt * 3);
    g.angler.x = Math.max(bankL(g.angler.z) + 2.2, -3.4);
    rig.ax = g.angler.x; rig.az = g.angler.z;
    if (Math.abs(dz) > 0.02) wadeDisturb(g);
  }

  // Line in and out.
  if (!g.hooked) {
    if (inp.lineOut) rig.Lt = Math.min(rig.maxL, rig.Lt + 2.2 * dt);
    if (inp.lineIn) rig.Lt = Math.max(3, rig.Lt - 1.5 * dt);
  }
  rig.shoot = inp.lineOut;

  if (g.tying > 0) {
    g.tying -= dt;
    if (g.tying <= 0) { g.tying = 0; emit(g, 'tied', { fly: flies[g.fly] }); }
  }

  const wasAir = rig.flyAir;
  stepRig(rig, dt);
  const drag = measureDrag(rig, dt);
  for (const e of rig.events) castEvent(g, e);
  rig.events.length = 0;

  // Fly landed this frame.
  if (wasAir && !rig.flyAir && rig.onWater[N - 1] && !g.hooked && !rig.snag) landed(g);
  if (rig.flyAir && !rig.assist && g.flyCast === g.castNo) g.flyCast = -1;

  // Snag: pulling against it breaks the tippet.
  if (rig.snag) {
    const t = rig.tipPos, s = rig.snag;
    const d = Math.hypot(t[0] - s[0], t[1] - s[1], t[2] - s[2]);
    if (!g.snagNoted) { g.snagNoted = true; g.stats.snags++; emit(g, 'snag'); }
    if (d > rig.L + 0.6 || g.input.breakOff) {
      rig.snag = null; g.snagNoted = false; g.input.breakOff = false;
      emit(g, 'snapped', { why: 'snag' });
      loseFly(g);
    }
  }

  // Record the drift trace while the fly is on the water.
  if (!g.hooked && rig.onWater[N - 1] && g.driftCast === g.castNo) {
    const fp = flyPos(rig);
    const last = g.drift[g.drift.length - 1];
    if (!last || Math.hypot(fp[0] - last[0], fp[2] - last[2]) > 0.12) {
      g.drift.push([fp[0], fp[2], drag]);
      if (g.drift.length > 500) g.drift.shift();
    }
  }

  stepNaturals(g, dt);
  for (const f of g.trout) stepTrout(g, f, dt, drag);
  if (g.hooked) stepFight(g, dt);

  if (g.min >= EVENING_MIN && !g.hooked) { g.over = true; emit(g, 'dark'); }
}

function castEvent(g, e) {
  const rig = g.rig;
  // A strike: the rod lifted hard while a fish has the fly.
  if (e.type === 'back') {
    const taker = g.trout.find((f) => f.state === 'taking' || f.state === 'rising');
    if (taker && !g.hooked) { strike(g, taker); return; }
    if (rig.onWater.reduce((a, b) => a + b, 0) > 4) emit(g, 'pickup');
  }
  if (e.type === 'forward') {
    g.castNo++;
    g.stats.casts++;
    g.flyCast = g.castNo;
    // Driving the rod down to the water slaps the line on.
    g.lastLow = rig.th < -0.85;
    if (e.fault === 'crack') {
      // The fly snaps off when the line is turned before it has straightened.
      if (g.R() < 0.5) { emit(g, 'snapped', { why: 'crack' }); loseFly(g); return; }
      emit(g, 'fault', { why: 'crack' });
    } else if (e.fault === 'early') emit(g, 'fault', { why: 'early' });
  }
  emit(g, e.type === 'back' ? 'swish-back' : 'swish', { q: e.q, v: e.v });
}

function loseFly(g) {
  g.tying = TIE_SECONDS;
  emit(g, 'tying', { fly: flies[g.fly], lost: true });
  const rig = g.rig;
  rig.Lt = rig.L = Math.max(3, rig.L - 0.9);
  layOut(rig, Math.sin(rig.yaw) * 0.3 + 0.3, -0.9);
}

function landed(g) {
  const rig = g.rig;
  const fp = flyPos(rig);
  g.drift = [[fp[0], fp[2], 0]];
  g.driftCast = g.castNo;
  g.landedAt = g.t;
  for (const f of g.trout) f.inspected = -1;
  const v = Math.abs(rig.flyLandV);
  emit(g, 'land', { x: fp[0], z: fp[2], v, hard: !!g.lastLow, onBank: ground(fp[0], fp[2]) > 0 });
  // Fish feel the line land on them, and a fly that slaps down nearby.
  for (const f of g.trout) {
    if (f.state === 'spooked' || f.state === 'hooked') continue;
    let lined = false;
    // Only the fly line lines a fish; fine leader over its head is normal.
    for (let i = Math.floor(N * 0.3); i < leaderFrom(); i++) {
      const o = i * 3;
      if (!rig.onWater[i]) continue;
      if (Math.hypot(rig.p[o] - f.lie.x, rig.p[o + 2] - (f.lie.z + 0.6)) < 0.7) { lined = true; break; }
    }
    const dFly = Math.hypot(fp[0] - f.lie.x, fp[2] - f.lie.z);
    if (lined) spook(g, f, 'lined');
    else if (g.lastLow && dFly < 3) spook(g, f, 'splash');
  }
}

function wadeDisturb(g) {
  for (const f of g.trout) {
    if (f.state === 'spooked' || f.state === 'hooked') continue;
    const d = Math.hypot(g.angler.x - f.lie.x, g.angler.z - f.lie.z);
    if (d < 3.6) spook(g, f, 'wading');
  }
}

function spook(g, f, why) {
  if (f.state === 'gone' || f.state === 'hooked') return;
  f.state = 'spooked';
  f.timer = 45 + g.R() * 50;
  f.wariness = Math.min(0.9, f.wariness + 0.12);
  f.dart = 1.2;
  g.stats.spooked[why] = (g.stats.spooked[why] || 0) + 1;
  emit(g, 'spook', { fish: f, why, x: f.pos[0], z: f.pos[2] });
}

// ---- naturals ---------------------------------------------------------------

function stepNaturals(g, dt) {
  const { mix, total } = hatchMix(g.min);
  const rate = 0.25 + 2.6 * total;
  g.spawnAcc = (g.spawnAcc || 0) + rate * dt;
  const u = [0, 0];
  while (g.spawnAcc > 1) {
    g.spawnAcc -= 1;
    let r = g.R() * total, kind = 'olive';
    for (const h of hatches) { r -= mix[h.id]; if (r <= 0) { kind = h.id; break; } }
    if (total < 0.05) kind = 'olive';
    // Insects collect in the feeding lanes, so spawn along them more often.
    let x;
    if (g.R() < 0.7) {
      const f = g.trout[Math.floor(g.R() * g.trout.length)];
      x = f.lie.x + (g.R() - 0.5) * 1.1;
    } else x = -4 + g.R() * 15;
    const z = RIFFLE_Z + 2 + g.R() * 6;
    if (depth(x, z) <= 0.06) continue;
    g.naturals.push({ x, z, kind, age: 0, life: 40 + g.R() * 30, flutter: g.R() * 6 });
  }
  for (let i = g.naturals.length - 1; i >= 0; i--) {
    const n = g.naturals[i];
    current(n.x, n.z, u);
    n.x += u[0] * dt; n.z += u[1] * dt;
    n.age += dt;
    // Sedges skitter; duns sit; some fly off.
    if (n.kind === 'sedge') n.x += Math.sin(n.age * 7 + n.flutter) * 0.25 * dt;
    if (n.z < -38 || n.age > n.life || depth(n.x, n.z) <= 0.05) g.naturals.splice(i, 1);
  }
  if (g.naturals.length > 140) g.naturals.splice(0, g.naturals.length - 140);
}

// ---- trout -------------------------------------------------------------------

function inWindow(f, x, z, scale = 1) {
  const dx = x - f.lie.x, dz = z - f.lie.z;
  return Math.abs(dx) < f.window * scale && dz > -0.5 * scale && dz < 1.3 * scale;
}

function stepTrout(g, f, dt, drag) {
  if (f.state === 'gone') return;
  const rig = g.rig;
  f.cool -= dt;
  f.timer -= dt;
  // Where the fish is, for drawing: holding a little under the surface,
  // rising to it to feed, darting off when spooked.
  const target = [f.lie.x, -f.depth, f.lie.z];
  if (f.state === 'rising' || f.state === 'taking') target[1] = -0.08;
  if (f.state === 'spooked') { target[0] = f.lie.x + 1.2 * Math.sin(f.id.length); target[1] = -Math.max(0.5, f.depth * 1.3); target[2] = f.lie.z - 1.5; }
  if (f.state !== 'hooked') {
    const k = f.state === 'spooked' && f.dart > 0 ? 6 : 2.2;
    f.dart = Math.max(0, (f.dart || 0) - dt);
    for (let c = 0; c < 3; c++) f.pos[c] += (target[c] - f.pos[c]) * Math.min(1, dt * k);
    f.yaw = Math.PI + Math.sin(g.t * 0.7 + f.len) * 0.12;
  }

  if (f.state === 'spooked') {
    if (f.timer <= 0) { f.state = 'holding'; f.cool = 6; emit(g, 'settled', { fish: f }); }
    return;
  }
  if (f.state === 'hooked') return;
  const { mix, total } = hatchMix(g.min);
  const activity = 0.25 + 0.75 * Math.min(1, total * 1.3);

  if (f.state === 'holding') {
    // Rise to naturals drifting through the window.
    if (f.cool <= 0) {
      for (let i = 0; i < g.naturals.length; i++) {
        const n = g.naturals[i];
        if (!inWindow(f, n.x, n.z)) continue;
        if (g.R() < 0.55 * activity) {
          g.naturals.splice(i, 1);
          f.cool = 2.5 + g.R() * 7 / activity;
          emit(g, 'rise', { x: n.x, z: n.z, size: f.len, fish: f, kind: 'natural' });
        } else f.cool = 1;
        break;
      }
    }
    // Inspect the fly once per drift.
    const fp = flyPos(rig);
    if (rig.onWater[N - 1] && !rig.flyAir && g.tying === 0 && g.t - g.landedAt > 0.4 && f.inspected !== g.castNo && inWindow(f, fp[0], fp[2])) {
      f.inspected = g.castNo;
      f.state = 'inspecting';
      f.timer = 0.35 + g.R() * 0.6;
      f.dragSum = drag; f.dragN = 1;
    }
  } else if (f.state === 'inspecting') {
    f.dragSum += drag; f.dragN++;
    const fp = flyPos(rig);
    if (!rig.onWater[N - 1] || !inWindow(f, fp[0], fp[2], 1.7)) { f.state = 'holding'; return; }
    if (f.timer > 0) return;
    decide(g, f, mix, total, activity);
  } else if (f.state === 'rising') {
    if (f.timer <= 0) {
      // The fly goes down.
      f.state = 'taking';
      f.takeAt = g.t;
      f.timer = 0.55 + f.len / 110 * (species[f.species].slow);
      const fp = flyPos(rig);
      emit(g, 'take', { x: fp[0], z: fp[2], size: f.len, fish: f });
    }
  } else if (f.state === 'taking') {
    if (f.timer <= 0) {
      f.state = 'holding';
      f.cool = 8;
      f.wariness = Math.min(0.9, f.wariness + 0.08);
      g.stats.lost.late++;
      emit(g, 'spat', { fish: f });
    }
  } else if (f.state === 'refused') {
    if (f.timer <= 0) { f.state = 'holding'; f.cool = 5; }
  }
}

function decide(g, f, mix, total, activity) {
  const fly = flies[g.fly];
  const share = total > 0.03 ? mix[fly.matches] / total : 0.35;
  const match = Math.min(1, share * (1 + f.eager) + f.eager * 0.5 + (total < 0.15 ? 0.3 : 0));
  // What the fish judges is how the fly behaved while it watched it.
  const d = f.dragSum / f.dragN;
  const dragOk = d < 0.11 ? 1 : d > 0.32 ? 0 : 1 - (d - 0.11) / 0.21;
  const p = Math.min(0.95, match * dragOk * Math.pow(1 - f.wariness, 1.5) * (0.55 + 0.6 * activity) * 1.15);
  emit(g, 'decide', { fish: f, p, drag: d, match });
  if (g.R() < p) {
    f.state = 'rising';
    f.timer = 0.12 + g.R() * 0.18;
    emit(g, 'rising', { fish: f });
    return;
  }
  if (d > 0.42 && g.R() < 0.5) { g.stats.refusals.drag++; spook(g, f, 'drag'); return; }
  if (dragOk < 0.6) {
    g.stats.refusals.drag++;
    f.state = 'refused'; f.timer = 2.5;
    f.wariness = Math.min(0.9, f.wariness + 0.05);
    const fp = flyPos(g.rig);
    emit(g, 'refuse', { fish: f, why: 'drag', x: fp[0], z: fp[2], size: f.len });
  } else if (match < 0.6 && g.R() < 0.5) {
    g.stats.refusals.fly++;
    f.state = 'refused'; f.timer = 2.5;
    const fp = flyPos(g.rig);
    emit(g, 'refuse', { fish: f, why: 'fly', x: fp[0], z: fp[2], size: f.len });
  } else {
    f.state = 'holding';
  }
}

function strike(g, f) {
  if (f.state === 'rising') {
    // Too soon: the fly is pulled out of its mouth.
    g.stats.lost.early++;
    spook(g, f, 'early');
    emit(g, 'missed', { why: 'early', fish: f });
    return;
  }
  const dtTake = g.t - f.takeAt;
  if (dtTake < 0.08) { g.stats.lost.early++; spook(g, f, 'early'); emit(g, 'missed', { why: 'early', fish: f }); return; }
  hook(g, f);
}

// ---- the fight -------------------------------------------------------------

function hook(g, f) {
  const rig = g.rig;
  const fp = flyPos(rig);
  f.state = 'hooked';
  rig.assist = null;
  const mass = weightG(f.species, f.len) / 1000;
  g.hooked = {
    fish: f, mass, pos: [fp[0], -0.2, fp[2]], vel: [0, 0, 0],
    stamina: 1, runT: 0.6, runDir: [0, 0], burst: 1, slack: 0, tension: 0, peak: 0, t: 0,
    power: species[f.species].power * (0.6 + f.len / 50),
  };
  rig.pinned = g.hooked.pos;
  rig.thT = Math.max(rig.thT, -0.2);
  emit(g, 'hooked', { fish: f });
}

function stepFight(g, dt) {
  const h = g.hooked, f = h.fish, rig = g.rig;
  h.t += dt;
  const tip = rig.tipPos;
  const dx = h.pos[0] - tip[0], dy = h.pos[1] - tip[1], dz = h.pos[2] - tip[2];
  const dist = Math.hypot(dx, dy, dz);
  const stretch = dist - rig.L;
  // A high rod is a spring: it soaks up a lunge that a low rod passes
  // straight to the tippet.
  const lift = Math.max(0, Math.min(1, (rig.th + 1.2) / 1.25));
  const k = 3.4 * (1 - 0.72 * lift);
  const T = Math.max(0, stretch * k);
  h.tension += (T - h.tension) * Math.min(1, dt * 12);
  h.peak = Math.max(h.peak * (1 - dt), h.tension);

  // The reel gives line above its drag setting and takes it back on demand.
  if (h.tension > REEL_DRAG) {
    const pay = (h.tension - REEL_DRAG) * 3.2 * dt;
    rig.L += pay; rig.Lt = rig.L;
    g.events.push({ type: 'reel-out', t: g.t, rate: pay / dt });
  } else if (g.input.reel || g.input.lineIn) {
    rig.L = Math.max(1.6, rig.L - 1.25 * dt); rig.Lt = rig.L;
    g.events.push({ type: 'reel-in', t: g.t });
  } else if (g.input.lineOut) { rig.L = Math.min(30, rig.L + 1.2 * dt); rig.Lt = rig.L; }

  if (h.tension > TIPPET_BREAK) {
    g.stats.lost.tippet++;
    emit(g, 'snapped', { why: 'tippet', fish: f });
    endFight(g, false, 'tippet');
    loseFly(g);
    return;
  }
  if (stretch < -1.2) h.slack += dt; else h.slack = Math.max(0, h.slack - dt * 2);
  if (h.slack > 2.6) {
    g.stats.lost.slack++;
    emit(g, 'unhooked', { fish: f });
    endFight(g, false, 'slack');
    return;
  }

  // The fish: bursts away from you, preferably downstream or toward cover,
  // and rests between them. Stamina falls with every run and with the
  // pressure you keep on it.
  h.runT -= dt;
  if (h.runT <= 0) {
    const away = Math.atan2(h.pos[0] - g.angler.x, h.pos[2] - g.angler.z);
    const a = away + (g.R() - 0.5) * 1.8 + (g.R() < 0.4 ? Math.PI * 0.5 * Math.sign(g.R() - 0.5) : 0);
    h.runDir = [Math.sin(a), Math.cos(a) - 0.35];
    const n = Math.hypot(h.runDir[0], h.runDir[1]); h.runDir[0] /= n; h.runDir[1] /= n;
    h.runT = 1.2 + g.R() * 2.8;
    h.burst = g.R() < 0.55 * h.stamina + 0.1 ? 1 : 0.25;
  }
  const swim = h.power * h.burst * (0.35 + 0.65 * h.stamina) * 2.6;
  const u = [0, 0];
  current(h.pos[0], h.pos[2], u);
  const pull = (h.tension * 9.81) / Math.max(0.15, h.mass) * 0.12;
  const ax = h.runDir[0] * swim - (dx / dist) * pull - h.vel[0] * 1.6;
  const az = h.runDir[1] * swim - (dz / dist) * pull - h.vel[2] * 1.6;
  h.vel[0] += ax * dt; h.vel[2] += az * dt;
  h.pos[0] += (h.vel[0] + u[0] * 0.3) * dt;
  h.pos[2] += (h.vel[2] + u[1] * 0.3) * dt;
  // Stay in the river.
  const d = depth(h.pos[0], h.pos[2]);
  if (d < 0.15 || ground(h.pos[0], h.pos[2]) > 0) { h.pos[0] -= h.vel[0] * dt * 2; h.pos[2] -= h.vel[2] * dt * 2; h.vel[0] *= -0.4; h.vel[2] *= -0.4; h.runT = 0; }
  h.pos[1] = -Math.min(0.7, Math.max(0.12, d * 0.5)) * (0.4 + 0.6 * h.stamina);
  f.pos[0] = h.pos[0]; f.pos[1] = h.pos[1]; f.pos[2] = h.pos[2];
  f.yaw = Math.atan2(h.vel[0], h.vel[2]);
  h.stamina = Math.max(0, h.stamina - dt * (0.012 + 0.05 * h.burst * swim / 2.6 + 0.055 * Math.min(1.5, h.tension)));
  h.burst = Math.max(0.15, h.burst - dt * 0.12);

  const near = Math.hypot(h.pos[0] - g.angler.x, h.pos[2] - g.angler.z);
  const ready = near < 3.2 && h.stamina < 0.32;
  if (ready !== g.netReady) { g.netReady = ready; emit(g, ready ? 'net-ready' : 'net-gone'); }
}

function endFight(g, landedOk, why) {
  const h = g.hooked;
  const f = h.fish;
  g.rig.pinned = null;
  g.hooked = null;
  g.netReady = false;
  f.state = landedOk ? 'gone' : 'spooked';
  f.timer = landedOk ? 1e9 : 90;
  f.wariness = Math.min(0.95, f.wariness + 0.25);
  if (!landedOk) g.lost = { fish: f, why, t: g.t };
}

function land(g) {
  const h = g.hooked, f = h.fish;
  const entry = {
    name: f.name, species: f.species, label: species[f.species].label,
    len: f.len, weight: Math.round(weightG(f.species, f.len)), fly: flies[g.fly].name,
    min: g.min, fight: h.t,
  };
  g.log.push(entry);
  emit(g, 'landed', { entry, fish: f });
  endFight(g, true);
  g.rig.L = g.rig.Lt = 6;
  layOut(g.rig, Math.sin(g.rig.yaw), Math.cos(g.rig.yaw));
}

export function drainEvents(g) { const e = g.events; g.events = []; return e; }
export { flyPos, N };
