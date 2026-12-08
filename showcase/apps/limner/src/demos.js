// Two sample scenes drawn with canvas gradients, so the page ships no
// photographs and is never empty. Seeded, so every visit draws the same thing.

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function ridge(rand, w, base, amp, rough) {
  const pts = [];
  const oct = [rand() * 9, rand() * 9, rand() * 9];
  for (let x = 0; x <= w; x += 6) {
    const t = x / w;
    const y = base
      + Math.sin(t * 3.1 + oct[0]) * amp
      + Math.sin(t * 7.3 + oct[1]) * amp * 0.45 * rough
      + Math.sin(t * 17 + oct[2]) * amp * 0.15 * rough;
    pts.push([x, y]);
  }
  return pts;
}

export function dusk(canvas) {
  const w = (canvas.width = 960), h = (canvas.height = 640);
  const g = canvas.getContext('2d');
  const rand = rng(7);
  const horizon = h * 0.58;

  let gr = g.createLinearGradient(0, 0, 0, horizon);
  gr.addColorStop(0, '#1d2b5a');
  gr.addColorStop(0.45, '#6a4f8a');
  gr.addColorStop(0.75, '#e0806a');
  gr.addColorStop(1, '#f7c66b');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, horizon + 2);

  const sun = { x: w * 0.63, y: horizon - 36 };
  gr = g.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 200);
  gr.addColorStop(0, 'rgba(255,236,170,0.9)');
  gr.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, horizon);
  g.fillStyle = '#fff1c2';
  g.beginPath(); g.arc(sun.x, sun.y, 34, 0, Math.PI * 2); g.fill();

  for (let i = 0; i < 6; i++) {
    const cy = 70 + i * 34 + rand() * 20, cx = rand() * w, len = 180 + rand() * 260;
    g.fillStyle = i < 3 ? 'rgba(70,60,120,0.55)' : 'rgba(240,150,130,0.55)';
    g.beginPath(); g.ellipse(cx, cy, len, 9 + rand() * 8, 0, 0, Math.PI * 2); g.fill();
  }

  const layers = [
    { base: horizon - 70, amp: 34, rough: 1, top: '#7d6a9a', bot: '#a07f9c' },
    { base: horizon - 30, amp: 28, rough: 0.8, top: '#5a4c7c', bot: '#76607f' },
    { base: horizon - 4, amp: 16, rough: 0.6, top: '#3d3561', bot: '#4b3f62' },
  ];
  for (const L of layers) {
    const pts = ridge(rand, w, L.base, L.amp, L.rough);
    gr = g.createLinearGradient(0, L.base - L.amp, 0, horizon);
    gr.addColorStop(0, L.top); gr.addColorStop(1, L.bot);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, horizon + 2);
    for (const [x, y] of pts) g.lineTo(x, Math.min(y, horizon + 2));
    g.lineTo(w, horizon + 2); g.closePath(); g.fill();
  }

  // the lake: the sky upside down, darker, broken by ripples
  g.save();
  g.translate(0, horizon * 2 + 4);
  g.scale(1, -1);
  g.globalAlpha = 0.85;
  g.drawImage(canvas, 0, 0, w, horizon + 2, 0, 0, w, horizon + 2);
  g.restore();
  g.fillStyle = 'rgba(20,24,60,0.28)';
  g.fillRect(0, horizon + 2, w, h - horizon);
  for (let i = 0; i < 70; i++) {
    const y = horizon + 8 + Math.pow(rand(), 1.4) * (h - horizon);
    const x = rand() * w, len = 20 + rand() * 120 * ((y - horizon) / (h - horizon) + 0.3);
    g.fillStyle = rand() < 0.5 ? 'rgba(255,220,170,0.35)' : 'rgba(30,30,70,0.35)';
    g.fillRect(x, y, len, 2 + rand() * 2);
  }

  // near shore with pines
  const shore = ridge(rand, w, h * 0.86, 22, 0.7).map(([x, y]) => [x, y + (x > w * 0.45 ? 60 : 0) * Math.min(1, (x - w * 0.45) / 120)]);
  g.fillStyle = '#1e2a2a';
  g.beginPath(); g.moveTo(0, h);
  for (const [x, y] of shore) g.lineTo(x, y);
  g.lineTo(w, h); g.closePath(); g.fill();
  for (let i = 0; i < 14; i++) {
    const x = 20 + rand() * w * 0.45;
    const sy = shore[Math.min(shore.length - 1, Math.round(x / 6))][1];
    const th = 80 + rand() * 110, tw = th * 0.28;
    g.fillStyle = i % 3 ? '#16211f' : '#24332c';
    g.beginPath(); g.moveTo(x, sy - th); g.lineTo(x + tw, sy + 4); g.lineTo(x - tw, sy + 4); g.closePath(); g.fill();
  }
  return canvas;
}

export function pears(canvas) {
  const w = (canvas.width = 960), h = (canvas.height = 720);
  const g = canvas.getContext('2d');
  const table = h * 0.6;

  let gr = g.createLinearGradient(0, 0, w, table);
  gr.addColorStop(0, '#4f5a3a'); gr.addColorStop(1, '#2c3324');
  g.fillStyle = gr; g.fillRect(0, 0, w, table);
  gr = g.createRadialGradient(w * 0.3, h * 0.15, 10, w * 0.3, h * 0.15, w * 0.6);
  gr.addColorStop(0, 'rgba(230,220,170,0.35)'); gr.addColorStop(1, 'rgba(230,220,170,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, table);

  gr = g.createLinearGradient(0, table, 0, h);
  gr.addColorStop(0, '#7a4a2c'); gr.addColorStop(1, '#4a2a18');
  g.fillStyle = gr; g.fillRect(0, table, w, h - table);

  // cloth with three folds
  g.beginPath();
  g.moveTo(w * 0.08, table + 20); g.bezierCurveTo(w * 0.35, table - 10, w * 0.7, table + 10, w * 0.95, table + 30);
  g.lineTo(w * 0.98, h); g.lineTo(w * 0.02, h); g.closePath();
  gr = g.createLinearGradient(0, table, 0, h);
  gr.addColorStop(0, '#dfe3ea'); gr.addColorStop(1, '#b7c2d4');
  g.fillStyle = gr; g.fill();
  for (const [x0, x1, c] of [[0.2, 0.12, '#9eaac0'], [0.52, 0.58, '#a7b3c8'], [0.8, 0.9, '#98a4bb']]) {
    g.strokeStyle = c; g.lineWidth = 18; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * x0, table + 40); g.quadraticCurveTo(w * (x0 + x1) / 2 + 30, h * 0.82, w * x1, h); g.stroke();
  }

  const fruit = [
    { x: 0.33, y: 0.6, s: 1.0, body: '#c9b23a', light: '#f1e48a', dark: '#6e6420', blush: 'rgba(190,80,40,0.45)' },
    { x: 0.56, y: 0.64, s: 0.9, body: '#a8b83a', light: '#e2ea8a', dark: '#4e5a1c', blush: null },
    { x: 0.76, y: 0.62, s: 0.62, body: '#b4362a', light: '#f08a6a', dark: '#5a1410', blush: null, round: true },
  ];
  for (const f of fruit) {
    const cx = w * f.x, base = h * f.y, R = 95 * f.s;
    g.save();
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(30,25,30,0.55)';
    g.beginPath(); g.ellipse(cx + R * 0.5, base + 6, R * 1.2, R * 0.28, 0, 0, Math.PI * 2); g.fill();
    g.restore();
    g.beginPath();
    if (f.round) {
      g.arc(cx, base - R, R, 0, Math.PI * 2);
    } else {
      g.moveTo(cx, base);
      g.bezierCurveTo(cx + R * 1.35, base, cx + R * 1.2, base - R * 1.55, cx + R * 0.5, base - R * 1.9);
      g.bezierCurveTo(cx + R * 0.3, base - R * 2.1, cx + R * 0.35, base - R * 2.65, cx, base - R * 2.65);
      g.bezierCurveTo(cx - R * 0.35, base - R * 2.65, cx - R * 0.3, base - R * 2.1, cx - R * 0.5, base - R * 1.9);
      g.bezierCurveTo(cx - R * 1.2, base - R * 1.55, cx - R * 1.35, base, cx, base);
    }
    gr = g.createRadialGradient(cx - R * 0.4, base - R * 1.6, R * 0.1, cx, base - R, R * 1.6);
    gr.addColorStop(0, f.light); gr.addColorStop(0.45, f.body); gr.addColorStop(1, f.dark);
    g.fillStyle = gr; g.fill();
    if (f.blush) {
      gr = g.createRadialGradient(cx + R * 0.45, base - R * 0.9, 0, cx + R * 0.45, base - R * 0.9, R * 0.7);
      gr.addColorStop(0, f.blush); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, base - R, R, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(255,255,240,0.75)';
    g.beginPath(); g.ellipse(cx - R * 0.42, base - R * 1.35, R * 0.12, R * 0.2, -0.5, 0, Math.PI * 2); g.fill();
    const top = f.round ? base - R * 2 : base - R * 2.65;
    g.strokeStyle = '#3a2614'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx, top + 8); g.quadraticCurveTo(cx + 6, top - 18, cx + 18, top - 30); g.stroke();
  }
  return canvas;
}

export const DEMOS = {
  dusk: { name: 'Dusk over the hills', draw: dusk },
  pears: { name: 'Pears on a cloth', draw: pears },
};
