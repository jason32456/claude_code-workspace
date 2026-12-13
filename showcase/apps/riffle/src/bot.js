// A simple angler for the bench and the screenshot script: picks a rising
// fish, casts a little upstream of it, strikes on the take, plays it on a
// high rod and nets it. It is not smart about drag; it just recasts.
import { setRod, setAim, chooseFly, step, tryNet, doMend } from './sim.js';
import { flyPos, N } from './line.js';
import { hatchMix, flies } from './world.js';

export function makeBot(g, opts = {}) {
  const b = { phase: 'pick', t: 0, target: null, strikeAt: 0, castT: 0, mendDone: false, adj: {}, aimAdj: {}, measured: false, ...opts };
  return b;
}

export function botStep(g, b, dt) {
  const r = g.rig;
  b.t += dt;
  // Match the hatch.
  if (!g.hooked && g.tying === 0 && b.phase !== 'cast') {
    const { mix } = hatchMix(g.min);
    let best = 0, bi = g.fly;
    flies.forEach((f, i) => { if (mix[f.matches] > best + 0.08) { best = mix[f.matches]; bi = i; } });
    if (bi !== g.fly && best > 0.2) chooseFly(g, bi);
  }
  if (g.hooked) {
    const h = g.hooked;
    setRod(g, -0.05);
    g.input.reel = h.tension < 0.9;
    g.input.lineIn = g.input.reel;
    if (g.netReady) tryNet(g);
    b.phase = 'pick';
    return;
  }
  g.input.reel = false; g.input.lineIn = false;
  // Strip in the slack as the fly comes back, as fast as the current brings it.
  if (b.phase === 'drift' && r.onWater[N - 1] && b.strip !== false) {
    const fp = flyPos(r), t = r.tipPos;
    const slack = r.L - Math.hypot(fp[0] - t[0], fp[1] - t[1], fp[2] - t[2]);
    g.input.lineIn = slack > 0.7 && r.L > 4;
  }
  const taker = g.trout.find((f) => f.state === 'taking');
  if (taker && !b.strikeAt) b.strikeAt = b.t + 0.25;
  if (b.strikeAt && b.t >= b.strikeAt) { setRod(g, 0.4); b.strikeAt = 0; b.phase = 'settle'; b.castT = b.t; return; }
  if (g.tying > 0) return;
  if (b.phase === 'wade') {
    const dz = b.wadeTo - g.angler.z;
    g.input.wade = Math.abs(dz) > 0.4 ? Math.sign(dz) : 0;
    if (!g.input.wade) b.phase = 'pick';
    return;
  }
  if (b.phase === 'pick') {
    const fish = g.trout.filter((f) => f.state === 'holding' && (!b.only || b.only.includes(f.id)));
    if (!fish.length) return;
    fish.sort((a, c) => Math.hypot(a.lie.x - g.angler.x, a.lie.z - g.angler.z) - Math.hypot(c.lie.x - g.angler.x, c.lie.z - g.angler.z));
    b.target = fish[0];
    const far = Math.hypot(b.target.lie.x - g.angler.x, b.target.lie.z - g.angler.z);
    if (far > 14) {
      b.wadeTo = Math.max(-12, Math.min(26, b.target.lie.z - 8));
      b.phase = 'wade';
      return;
    }
    const tx = b.target.lie.x, tz = b.target.lie.z + 1.0;
    const yaw = Math.atan2(tx - g.angler.x, tz - g.angler.z);
    setAim(g, yaw + (b.aimAdj[b.target.id] || 0));
    const d = Math.hypot(tx - g.angler.x, tz - g.angler.z);
    r.Lt = Math.max(4, Math.min(r.maxL, (d - 2.4) / 0.9 + (b.adj[b.target.id] || 0)));
    b.measured = false;
    b.phase = 'aim'; b.castT = b.t;
  } else if (b.phase === 'aim') {
    if (b.t - b.castT > 0.8) { setRod(g, 0.5); b.phase = 'back'; b.castT = b.t; }
  } else if (b.phase === 'back') {
    const o = (N - 1) * 3, fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
    const ahead = (r.p[o] - r.tipPos[0]) * fx + (r.p[o + 2] - r.tipPos[2]) * fz;
    if ((ahead < -0.75 * r.L && b.t - b.castT > 0.3) || b.t - b.castT > 1.6) { setRod(g, -0.3); b.phase = 'fwd'; b.castT = b.t; }
  } else if (b.phase === 'fwd') {
    if (b.t - b.castT > 0.45) { setRod(g, -1.2); b.phase = 'drift'; b.castT = b.t; b.mendDone = false; }
  } else if (b.phase === 'drift') {
    if (b.mend && !b.mendDone && b.t - b.castT > 1.2) { doMend(g); b.mendDone = true; }
    const fp = flyPos(r);
    // Learn from where the fly landed, as anyone does.
    if (!b.measured && r.onWater[N - 1] && b.target) {
      b.measured = true;
      const tx = b.target.lie.x, tz = b.target.lie.z + 1.0;
      const dWant = Math.hypot(tx - g.angler.x, tz - g.angler.z), dGot = Math.hypot(fp[0] - g.angler.x, fp[2] - g.angler.z);
      const id = b.target.id;
      b.adj[id] = Math.max(-4, Math.min(6, (b.adj[id] || 0) + (dWant - dGot) * 0.8));
      const aWant = Math.atan2(tx - g.angler.x, tz - g.angler.z), aGot = Math.atan2(fp[0] - g.angler.x, fp[2] - g.angler.z);
      b.aimAdj[id] = Math.max(-0.4, Math.min(0.4, (b.aimAdj[id] || 0) + (aWant - aGot) * 0.7));
    }
    const past = b.target && r.onWater[N - 1] && b.t - b.castT > 1.5 && fp[2] < b.target.lie.z - 2.5;
    if (b.t - b.castT > 7 || past || b.target?.state === 'spooked') b.phase = 'pick';
  } else if (b.phase === 'settle') {
    if (b.t - b.castT > 1.5) { setRod(g, -1.2); b.phase = 'pick'; }
  }
}
