import { makeGame, step, setRod, setAim, chooseFly, doMend, tryNet, drainEvents, flyPos, N } from './sim.js';
import { ROD_BACK } from './line.js';
import { flies, clock, describeHatch, species, EVENING_MIN } from './world.js';
import { makeScene } from './scene.js';
import { makeBot, botStep } from './bot.js';
import { makeAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('river');
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('riffle:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('riffle:' + k, JSON.stringify(v)); } catch { /* storage blocked: fine */ } },
};

let scene;
try {
  scene = makeScene(canvas, { preserve: params.has('shots') });
} catch (err) {
  document.body.insertAdjacentHTML('beforeend', '<p class="noscript">Riffle needs WebGL, and this browser didn’t offer it.</p>');
  throw err;
}
const audio = makeAudio();
let g = makeGame(Number(params.get('seed')) || (Date.now() % 100000));
const view = { mode: 0, reduced: reduced.matches, free: null, snap: true };
let paused = true, started = false, frozen = false;

// ---- fly box ------------------------------------------------------------------
const flySVG = {
  olive: '<path d="M8 20h22" stroke="#6b5a3a" stroke-width="2.2" stroke-linecap="round"/><path d="M30 20c3 0 4 3 4 5" stroke="#555" stroke-width="1.4" fill="none"/><path d="M14 19l3-13 4 13z" fill="#7d8790"/><circle cx="17" cy="20" r="4.5" fill="none" stroke="#8a7a5a" stroke-width="1.4" stroke-dasharray="1.2 1.2"/><path d="M8 20l-5-3M8 20l-5 1" stroke="#8a7a5a" stroke-width="1"/>',
  pale: '<path d="M8 20h22" stroke="#cdb878" stroke-width="2.2" stroke-linecap="round"/><path d="M30 20c3 0 4 3 4 5" stroke="#555" stroke-width="1.4" fill="none"/><path d="M14 19l3-12 3 12z" fill="#e2e0d2"/><circle cx="17" cy="20" r="4" fill="none" stroke="#d6c68e" stroke-width="1.4" stroke-dasharray="1.2 1.2"/><path d="M8 20l-5-3M8 20l-5 1" stroke="#d6c68e" stroke-width="1"/>',
  sedge: '<path d="M9 21h22" stroke="#7a5a35" stroke-width="2.4" stroke-linecap="round"/><path d="M31 21c3 0 4 3 4 5" stroke="#555" stroke-width="1.4" fill="none"/><path d="M28 19L8 13l2 8z" fill="#c4a36e"/><circle cx="28" cy="20" r="3.5" fill="none" stroke="#8a6a40" stroke-width="1.4" stroke-dasharray="1.2 1.2"/>',
  spinner: '<path d="M8 20h22" stroke="#9c4f32" stroke-width="2" stroke-linecap="round"/><path d="M30 20c3 0 4 3 4 5" stroke="#555" stroke-width="1.4" fill="none"/><path d="M18 20L6 16M18 20l12-4M18 20L6 24M18 20l12 4" stroke="#d9dde0" stroke-width="2.2" stroke-linecap="round"/><path d="M8 20l-5-2M8 20l-5 2" stroke="#9c4f32" stroke-width="1"/>',
};
const tray = $('tray');
flies.forEach((f, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'fly'; b.setAttribute('role', 'radio'); b.dataset.i = i;
  b.innerHTML = `<span class="k" aria-hidden="true">${i + 1}</span><svg viewBox="0 0 38 30" aria-hidden="true">${flySVG[f.id]}</svg><span class="nm">${f.name}</span><span class="sz">size ${f.size}</span>`;
  b.addEventListener('click', () => { pickFly(i); });
  b.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); e.stopPropagation();
      const n = (i + (e.key === 'ArrowRight' ? 1 : flies.length - 1)) % flies.length;
      pickFly(n); tray.children[n].focus();
    }
  });
  tray.appendChild(b);
});
function syncTray() {
  [...tray.children].forEach((b, i) => { b.setAttribute('aria-checked', String(i === g.fly)); b.tabIndex = i === g.fly ? 0 : -1; });
}
function pickFly(i) {
  if (g.hooked) { toast('Not while a fish is on.', 'bad'); return; }
  if (chooseFly(g, i)) syncTray();
}

// ---- toasts --------------------------------------------------------------------
const toasts = $('toasts');
let lastToast = '', lastToastT = -10;
function toast(text, kind = '') {
  if (text === lastToast && g.t - lastToastT < 3) return;
  lastToast = text; lastToastT = g.t;
  const el = document.createElement('p');
  el.className = 'toast ' + kind;
  el.textContent = text;
  toasts.appendChild(el);
  while (toasts.children.length > 3) toasts.firstChild.remove();
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 220); }, 3600);
}
const announce = (t) => { $('announce').textContent = ''; requestAnimationFrame(() => { $('announce').textContent = t; }); };

let catchTimer = 0;
function showCatch(e) {
  $('c-len').textContent = `${e.len}\u00a0cm`;
  const lb = e.weight >= 1000 ? `${(e.weight / 1000).toFixed(2)}\u00a0kg` : `${e.weight}\u00a0g`;
  $('c-what').textContent = `A ${e.label} of ${lb}, on the ${e.fly}. Returned.`;
  $('catch').hidden = false;
  catchTimer = 4.5;
}

function handle(events) {
  for (const e of events) {
    const nm = e.fish ? e.fish.name.replace(/^The /, 'the ').replace(/^(Below|In|Under|At|Behind)/, (m) => 'the fish ' + m.toLowerCase()) : '';
    switch (e.type) {
      case 'fault': toast(e.why === 'crack' ? 'You came forward while the line was still going back. Wait for it to straighten.' : 'Too soon. The back cast hadn’t straightened, so the cast fell short.', 'bad'); break;
      case 'snapped':
        if (e.why === 'crack') toast('You cracked the fly off. Pause longer on the back cast.', 'bad');
        else if (e.why === 'tippet') toast('Snapped the tippet. Hold the rod higher so it cushions the lunges.', 'bad');
        else toast('You broke off in the alder.', 'bad');
        break;
      case 'snag': toast(coarse.matches ? 'Caught in the alder. Hold − line to break off.' : 'Caught in the alder. Strip line in with S to break off.', 'bad'); break;
      case 'spook':
        if (e.why === 'lined') toast(`You lined ${nm}. It has gone down.`, 'bad');
        else if (e.why === 'splash') toast('That landed hard. A fish nearby has stopped rising.', 'bad');
        else if (e.why === 'wading') toast('Your wading pushed a fish off its lie.', 'bad');
        else if (e.why === 'drag') toast('The fly dragged right over a fish, and it bolted.', 'bad');
        break;
      case 'refuse': toast(e.why === 'drag' ? 'Refused. The fly was dragging.' : 'A look, then a refusal. Is it the right fly?', 'bad'); break;
      case 'take': announce('Take! Lift the rod.'); break;
      case 'missed': toast('Too quick. You pulled it out of its mouth.', 'bad'); break;
      case 'spat': toast('Too slow. It spat the fly out.', 'bad'); break;
      case 'hooked': toast(`On! A ${species[e.fish.species].label}. Keep the rod up.`, 'good'); announce('Fish on.'); break;
      case 'unhooked': toast('The line went slack and the hook fell out.', 'bad'); break;
      case 'bolt': toast('Not yet. It still has a run left.', 'bad'); break;
      case 'landed': showCatch(e.entry); announce(`Landed: ${e.entry.len} centimetre ${e.entry.label}.`); break;
      case 'tied': toast(`${e.fly.name} tied on.`, 'good'); break;
      case 'dark': openLog(); break;
      default: break;
    }
  }
}

// ---- coach line ------------------------------------------------------------------
const coach = $('coach');
const coarse = matchMedia('(pointer: coarse)');
let lastBackT = -10, lastFwdT = -10;
function coachText() {
  const r = g.rig;
  if (g.hooked) {
    if (g.netReady) return 'It’s tired and close. Net it.';
    const h = g.hooked;
    if (h.tension > 1.7) return 'Too much pressure. Raise the rod.';
    if (r.th < -0.6) return 'Keep the rod high: drag up.';
    return coarse.matches ? 'Hold − line to reel in when the line goes quiet.' : 'Hold S to reel in when the line goes quiet.';
  }
  if (r.snag) return coarse.matches ? 'Hold − line to break off.' : 'Strip in with S to break off.';
  if (g.tying > 0) return 'Tying on…';
  if (g.stats.casts > 4 && g.log.length > 0) return '';
  if (g.t - lastBackT < 1.6 && lastBackT > lastFwdT) return 'Let it straighten behind you, then drag down and stop.';
  if (g.stats.casts < 3) return coarse.matches ? 'Drag up on the river to sweep into the back cast.' : 'Drag up on the river to sweep into the back cast. Space works too.';
  if (g.drift.length > 6 && !g.mendHinted) return coarse.matches ? 'Ginger on the trace means drag. Tap Mend.' : 'Ginger on the trace means drag. Mend with E or right-click.';
  if (r.onWater[N - 1] && g.drift.length > 4) {
    const fp = flyPos(r), t = r.tipPos;
    if (r.L - Math.hypot(fp[0] - t[0], fp[1] - t[1], fp[2] - t[2]) > 2.5 && !g.stripHinted) return coarse.matches ? 'The fly is coming back to you. Strip in with − line.' : 'The fly is coming back to you. Strip in the slack with S.';
  }
  return '';
}

// ---- input --------------------------------------------------------------------
const drag = { on: false, id: null, x: 0, y: 0, th: 0, yaw: 0 };
canvas.addEventListener('pointerdown', (e) => {
  if (paused) return;
  audio.resume();
  if (e.button === 2) { doMend(g); g.mendHinted = true; return; }
  if (e.button !== 0) return;
  drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.th = g.rig.thT; drag.yaw = g.rig.yawT;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.on || e.pointerId !== drag.id) return;
  const scale = 900 / Math.max(500, innerHeight);
  setRod(g, drag.th + (drag.y - e.clientY) * 0.0085 * scale);
  setAim(g, drag.yaw + (e.clientX - drag.x) * 0.0028 * scale);
});
const endDrag = (e) => { if (e.pointerId !== drag.id) return; drag.on = false; canvas.classList.remove('dragging'); };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  if (paused) return;
  e.preventDefault();
  const r = g.rig;
  if (g.hooked) return;
  r.Lt = Math.max(3, Math.min(r.maxL, r.Lt - Math.sign(e.deltaY) * 0.5));
}, { passive: false });

const keys = new Set();
let spaceDown = false, lowerAt = 0;
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('dialog')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'p' || k === 'escape') { e.preventDefault(); if (started && !g.over) togglePause(); return; }
  if (paused) return;
  audio.resume();
  if (k === ' ') {
    e.preventDefault();
    if (e.repeat) return;
    spaceDown = true; lowerAt = 0;
    setRod(g, g.hooked ? -0.05 : ROD_BACK);
    return;
  }
  if (['w', 's', 'a', 'd', 'arrowup', 'arrowdown'].includes(k)) { e.preventDefault(); keys.add(k); return; }
  if (k === 'e') { doMend(g); g.mendHinted = true; return; }
  if (k === 'n') { tryNet(g); return; }
  if (k === 'v') { toggleView(); return; }
  if (k === 'm') { toggleSound(); return; }
  if (k >= '1' && k <= '4' && e.target === document.body) { pickFly(Number(k) - 1); }
});
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === ' ' && spaceDown) {
    spaceDown = false;
    if (g.hooked) setRod(g, -0.6);
    else { setRod(g, -0.3); lowerAt = g.t + 0.45; }
  }
});
addEventListener('blur', () => { keys.clear(); if (started && !paused && !g.over) togglePause(); });

function hold(id, on, off) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.resume(); on(); el.setPointerCapture(e.pointerId); });
  const up = () => off();
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}
const touchHeld = { out: false, in: false, wade: 0 };
hold('t-out', () => { touchHeld.out = true; }, () => { touchHeld.out = false; });
hold('t-in', () => { touchHeld.in = true; }, () => { touchHeld.in = false; });
hold('t-up', () => { touchHeld.wade = 1; }, () => { touchHeld.wade = 0; });
hold('t-down', () => { touchHeld.wade = -1; }, () => { touchHeld.wade = 0; });
$('t-mend').addEventListener('click', () => { doMend(g); g.mendHinted = true; });
$('b-net').addEventListener('click', () => tryNet(g));

function readInput(dt) {
  const inp = g.input;
  inp.lineOut = keys.has('w') || touchHeld.out;
  inp.lineIn = keys.has('s') || touchHeld.in;
  if (inp.lineIn) g.stripHinted = true;
  inp.reel = inp.lineIn;
  inp.wade = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0) || touchHeld.wade;
  const turn = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
  if (turn) setAim(g, g.rig.yawT + turn * 1.1 * dt);
  if (lowerAt && g.t > lowerAt && !spaceDown && !drag.on) { setRod(g, -1.2); lowerAt = 0; }
}

// ---- top tools ----------------------------------------------------------------
function toggleView() {
  view.mode = view.mode ? 0 : 1;
  $('b-view').setAttribute('aria-label', view.mode ? 'Switch to the shoulder view' : 'Switch to the high bank view');
}
function toggleSound() {
  audio.setOn(!audio.on);
  $('b-sound').setAttribute('aria-pressed', String(audio.on));
  $('b-sound').setAttribute('aria-label', audio.on ? 'Turn sound off' : 'Turn sound on');
  store.set('sound', audio.on);
}
$('b-view').addEventListener('click', toggleView);
$('b-sound').addEventListener('click', toggleSound);
$('b-pause').addEventListener('click', togglePause);
$('b-end').addEventListener('click', openLog);
$('b-end2').addEventListener('click', () => { $('pause').close(); openLog(); });
$('b-resume').addEventListener('click', togglePause);
$('pause').addEventListener('cancel', (e) => { e.preventDefault(); togglePause(); });
$('title').addEventListener('cancel', (e) => e.preventDefault());
$('log').addEventListener('cancel', (e) => e.preventDefault());
if (store.get('sound') === false) toggleSound();

function togglePause() {
  if (!started || g.over) return;
  paused = !paused;
  if (paused) { $('pause').showModal(); audio.suspend(); }
  else { $('pause').close(); audio.resume(); canvas.focus?.(); }
}

function showHud(on) {
  for (const id of ['hud-top', 'flybox', 'readout']) $(id).hidden = !on;
  $('touch').hidden = !on || !matchMedia('(pointer: coarse)').matches;
}

function start() {
  $('title').close();
  g = makeGame(Number(params.get('seed')) || (Date.now() % 100000));
  started = true; paused = false;
  showHud(true);
  syncTray();
  audio.resume();
  view.snap = true;
}
$('b-start').addEventListener('click', start);
$('b-back').addEventListener('click', () => {
  // Ending early is undoable until dark.
  $('log').close(); g.over = false; paused = false; showHud(true); audio.resume();
});
$('b-again').addEventListener('click', () => { $('log').close(); g = makeGame(Date.now() % 100000); started = true; paused = false; showHud(true); syncTray(); view.snap = true; });

// ---- the log --------------------------------------------------------------------
function openLog() {
  if (g.hooked) { toast('Land this one first.', 'bad'); return; }
  g.over = true; paused = true;
  if ($('pause').open) $('pause').close();
  showHud(false);
  $('coach').hidden = true; $('net').hidden = true; $('catch').hidden = true;
  toasts.replaceChildren();
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('log-where').textContent = `${date}. The Riffle Pool, evening rise, until ${clock(Math.min(g.min, EVENING_MIN))}.`;
  const ol = $('log-entries');
  ol.innerHTML = '';
  if (!g.log.length) {
    const li = document.createElement('li');
    li.className = 'blank';
    li.innerHTML = '<span class="empty">Blank. The river keeps its fish tonight.</span>';
    ol.appendChild(li);
  }
  for (const e of g.log) {
    const li = document.createElement('li');
    const wt = e.weight >= 1000 ? `${(e.weight / 1000).toFixed(2)}\u00a0kg` : `${e.weight}\u00a0g`;
    li.innerHTML = `<span class="t">${clock(e.min)}</span><span class="w"></span><span class="l">${e.len}&nbsp;cm</span>`;
    li.querySelector('.w').textContent = `${cap(e.label)}, ${wt}, ${e.name.toLowerCase().replace(/^the /, 'the ')}. ${e.fly}. Returned.`;
    ol.appendChild(li);
  }
  const s = g.stats;
  const parts = [`${s.casts} ${s.casts === 1 ? 'cast' : 'casts'}.`];
  const refs = s.refusals.drag + s.refusals.fly;
  if (refs) parts.push(`${refs} ${refs === 1 ? 'refusal' : 'refusals'}${s.refusals.drag ? `, ${s.refusals.drag} of them for drag` : ''}.`);
  const sp = Object.entries(s.spooked).filter(([, v]) => v > 0);
  const spWords = { lined: 'lined', splash: 'by a splashy cast', wading: 'by wading', drag: 'by drag', early: 'by striking too soon' };
  if (sp.length) parts.push(`Put down ${sp.map(([k, v]) => `${v} ${spWords[k] || k}`).join(', ')}.`);
  const lost = s.lost.tippet + s.lost.slack;
  if (lost) parts.push(`Lost ${lost} after hooking ${lost === 1 ? 'it' : 'them'}.`);
  if (s.lost.late) parts.push(`${s.lost.late} spat the fly before the strike.`);
  if (s.snags) parts.push(`${s.snags} in the alders.`);
  const best = g.log.reduce((m, e) => (e.len > (m?.len || 0) ? e : m), null);
  const prev = store.get('best');
  if (best && (!prev || best.len > prev.len)) { store.set('best', { len: best.len, label: best.label, when: Date.now() }); parts.push('A new best fish.'); }
  $('log-notes').textContent = parts.join(' ');
  $('b-back').hidden = !(g.min < EVENING_MIN - 0.5);
  $('log').showModal();
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function showBest() {
  const b = store.get('best');
  $('best').textContent = b ? `Your best so far: a ${b.len}\u00a0cm ${b.label}.` : '';
}
showBest();

// ---- HUD per frame ------------------------------------------------------------------
let hudAcc = 0;
function hud(dt) {
  hudAcc += dt;
  if (hudAcc < 0.1) return;
  hudAcc = 0;
  $('clock').textContent = clock(g.min);
  $('hatch').textContent = describeHatch(g.min);
  $('line-out').textContent = g.rig.L.toFixed(1);
  const ty = $('tying');
  ty.hidden = !(g.tying > 0);
  if (g.tying > 0) $('tying-bar').style.transform = `scaleX(${1 - g.tying / 4})`;
  const ten = $('tension');
  ten.hidden = !g.hooked;
  if (g.hooked) {
    const v = Math.min(1, g.hooked.tension / 2.3);
    $('t-fill').style.transform = `scaleX(${v})`;
    $('t-meter').setAttribute('aria-valuenow', String(Math.round(v * 100)));
    $('t-meter').classList.toggle('hot', v > 0.72);
    $('t-state').textContent = v > 0.72 ? 'Near breaking' : v > 0.54 ? 'Giving line' : v < 0.05 ? 'Slack' : 'Steady';
  }
  $('net').hidden = !g.netReady;
  const c = coachText();
  coach.hidden = !c || paused;
  if (c && coach.textContent !== c) coach.textContent = c;
  if (catchTimer > 0) { catchTimer -= 0.1; if (catchTimer <= 0) $('catch').hidden = true; }
}

// ---- loop ------------------------------------------------------------------------
const STEP = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused && !frozen) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 6) {
      readInput(STEP);
      step(g, STEP);
      acc -= STEP; n++;
      const ev = drainEvents(g);
      for (const e of ev) { if (e.type === 'back') lastBackT = g.t; if (e.type === 'swish-back') lastBackT = g.t; if (e.type === 'swish') lastFwdT = g.t; }
      scene.onEvents(ev);
      audio.events(ev, STEP);
      handle(ev);
    }
    if (n === 6) acc = 0;
  } else if (!started) {
    // Behind the title, the river runs on its own.
    step(g, dt * 0.5); scene.onEvents(drainEvents(g));
  }
  g.flyId = flies[g.fly].id;
  scene.update(g, dt, view);
  view.snap = false;
  if (started) hud(dt);
  requestAnimationFrame(frame);
}

function resize() { scene.resize(innerWidth, innerHeight); }
addEventListener('resize', resize);
resize();
reduced.addEventListener?.('change', () => { view.reduced = reduced.matches; });
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !paused && !g.over) togglePause(); last = performance.now(); });

g.min = 18;
for (let i = 0; i < 240; i++) step(g, 1 / 30);
drainEvents(g);
$('title').showModal();
requestAnimationFrame(frame);

// Hooks for the screenshot script and the bench, not part of the game.
window.__riffle = {
  get g() { return g; }, view, scene,
  start, openLog,
  set frozen(v) { frozen = v; },
  run(sec, fn) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { fn?.(g, i); step(g, STEP); const ev = drainEvents(g); scene.onEvents(ev); handle(ev); } },
  setRod: (t) => setRod(g, t), setAim: (a) => setAim(g, a), chooseFly: (i) => { chooseFly(g, i); syncTray(); }, mend: () => doMend(g), net: () => tryNet(g),
  hud: () => { hudAcc = 1; hud(0); },
  // Let the bench's angler fish until cond(g) is true (or the time runs out).
  bot(cond, maxSec = 600, opts = {}) {
    const b = this._bot && this._bot.g === g ? this._bot : (this._bot = Object.assign(makeBot(g, opts), { g }));
    Object.assign(b, opts);
    const n = maxSec * 60;
    for (let i = 0; i < n; i++) {
      botStep(g, b, STEP); step(g, STEP);
      const ev = drainEvents(g); scene.onEvents(ev); handle(ev);
      if (cond(g)) return true;
      if (g.over) return false;
    }
    return false;
  },
};
