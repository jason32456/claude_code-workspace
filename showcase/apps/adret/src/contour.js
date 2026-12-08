// Marching squares over cell-centre values. Returns polylines in plan metres,
// joined through shared grid edges so each line can carry one label.
export function contours(values, nx, ny, level, cell) {
  const v = (i, j) => values[j * nx + i];
  const pt = (key) => {
    const [t, a, b] = key.split(',');
    const i = +a, j = +b;
    if (t === 'h') { const f = (level - v(i, j)) / (v(i + 1, j) - v(i, j)); return [(i + 0.5 + f) * cell, (j + 0.5) * cell]; }
    const f = (level - v(i, j)) / (v(i, j + 1) - v(i, j)); return [(i + 0.5) * cell, (j + 0.5 + f) * cell];
  };
  const adj = new Map();
  const link = (a, b) => {
    (adj.get(a) || adj.set(a, []).get(a)).push(b);
    (adj.get(b) || adj.set(b, []).get(b)).push(a);
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      if (Number.isNaN(v(i, j) + v(i + 1, j) + v(i + 1, j + 1) + v(i, j + 1))) continue;
      const a = v(i, j) >= level, b = v(i + 1, j) >= level, c = v(i + 1, j + 1) >= level, d = v(i, j + 1) >= level;
      const code = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = `h,${i},${j}`, R = `v,${i + 1},${j}`, B = `h,${i},${j + 1}`, L = `v,${i},${j}`;
      const mid = (v(i, j) + v(i + 1, j) + v(i + 1, j + 1) + v(i, j + 1)) / 4 >= level;
      switch (code) {
        case 1: case 14: link(L, B); break;
        case 2: case 13: link(B, R); break;
        case 3: case 12: link(L, R); break;
        case 4: case 11: link(T, R); break;
        case 6: case 9: link(T, B); break;
        case 7: case 8: link(L, T); break;
        case 5: if (mid) { link(L, T); link(B, R); } else { link(L, B); link(T, R); } break;
        case 10: if (mid) { link(T, R); link(L, B); } else { link(L, T); link(B, R); } break;
      }
    }
  }
  const seen = new Set();
  const lines = [];
  const walk = (start) => {
    const line = [start];
    seen.add(start);
    let cur = start;
    for (;;) {
      const next = (adj.get(cur) || []).find((k) => !seen.has(k));
      if (!next) break;
      seen.add(next); line.push(next); cur = next;
    }
    return line;
  };
  for (const [k, n] of adj) if (n.length === 1 && !seen.has(k)) lines.push(walk(k));
  for (const k of adj.keys()) if (!seen.has(k)) { const l = walk(k); l.push(l[0]); lines.push(l); }
  return lines.map((l) => l.map(pt));
}
