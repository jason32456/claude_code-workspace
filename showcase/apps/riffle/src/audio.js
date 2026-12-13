// Synthesised sound: the river, the line through the air, rises, the reel.

export function makeAudio() {
  let ctx = null, master = null, river = null, on = true;
  const ensure = () => {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = on ? 0.8 : 0;
    master.connect(ctx.destination);
    // River: brown noise, low-passed, with a slow swell.
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.value = 0.35;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lg = ctx.createGain(); lg.gain.value = 0.08;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(); lfo.start();
    river = { g, lp };
    return ctx;
  };
  const noiseBuf = () => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  let nb = null;
  function noise(dur, f0, f1, q, vol, type = 'bandpass') {
    if (!ensure() || !on) return;
    nb = nb || noiseBuf();
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = nb;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(dur, f0, f1, vol, type = 'sine') {
    if (!ensure() || !on) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  let reelAcc = 0;
  return {
    resume() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
    setOn(v) { on = v; if (master) master.gain.value = v ? 0.8 : 0; },
    get on() { return on; },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    events(evs, dt) {
      for (const e of evs) {
        switch (e.type) {
          case 'swish': case 'swish-back': noise(0.28, 500 + 900 * e.q, 1800 + 2400 * e.q, 1.2, 0.12 + 0.2 * e.q); break;
          case 'land': if (e.hard) noise(0.18, 1400, 500, 0.8, 0.18); else noise(0.08, 3000, 2000, 2, 0.04); break;
          case 'rise': tone(0.09, 520 + 300 / (e.size / 25), 180, 0.08); noise(0.06, 2200, 900, 1.5, 0.05); break;
          case 'take': tone(0.14, 300, 90, 0.16); noise(0.12, 1200, 400, 1, 0.12); break;
          case 'refuse': noise(0.22, 1600, 500, 0.8, 0.14); break;
          case 'hooked': noise(0.35, 900, 300, 0.7, 0.25); break;
          case 'snapped': tone(0.05, 2400, 1800, 0.12, 'square'); break;
          case 'landed': tone(0.25, 660, 880, 0.08, 'triangle'); break;
          case 'reel-out': reelAcc += e.rate * dt * 45; while (reelAcc > 1) { reelAcc -= 1; noise(0.015, 4200, 3800, 6, 0.08); } break;
          case 'reel-in': reelAcc += dt * 18; while (reelAcc > 1) { reelAcc -= 1; noise(0.012, 2600, 2400, 6, 0.05); } break;
          default: break;
        }
      }
    },
  };
}
