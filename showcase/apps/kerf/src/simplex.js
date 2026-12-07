// Dense two-phase simplex. minimise c·x  s.t.  A_i·x (>= | <=) b_i, x >= 0, b >= 0.
// Returns the primal x, the objective and the row duals y (y_i >= 0 on >= rows,
// <= 0 on <= rows), which column generation prices new patterns with.
// `warm` is a feasible basis (structural index j, or -(i+1) for row i's slack);
// column generation passes the last optimal basis back, which skips phase 1.
const EPS = 1e-9;

export function solveLP(c, A, b, types, warm) {
  const m = A.length, n = c.length;
  const art = [];
  types.forEach((t, i) => { if (t === '>=') art.push(i); });
  const N = n + m + art.length;
  const T = A.map((row, i) => {
    const r = new Float64Array(N + 1);
    for (let j = 0; j < n; j++) r[j] = row[j] || 0;
    r[n + i] = types[i] === '>=' ? -1 : 1;
    r[N] = b[i];
    return r;
  });
  const basis = new Int32Array(m);
  for (let i = 0; i < m; i++) basis[i] = n + i;
  art.forEach((row, k) => { T[row][n + m + k] = 1; basis[row] = n + m + k; });
  const isArt = (j) => j >= n + m;

  const pivot = (pr, pc) => {
    const R = T[pr], p = R[pc];
    for (let j = 0; j <= N; j++) R[j] /= p;
    for (let i = 0; i < m; i++) {
      if (i === pr) continue;
      const f = T[i][pc];
      if (Math.abs(f) < 1e-15) continue;
      const Ri = T[i];
      for (let j = 0; j <= N; j++) Ri[j] -= f * R[j];
    }
    basis[pr] = pc;
  };

  const run = (cost, allowArt) => {
    let iter = 0, bland = false;
    for (;;) {
      if (++iter > 20000) return 'cycle';
      if (iter > 400) bland = true;
      let pc = -1, best = -EPS;
      for (let j = 0; j < N; j++) {
        if (!allowArt && isArt(j)) continue;
        let r = cost[j];
        for (let i = 0; i < m; i++) r -= cost[basis[i]] * T[i][j];
        if (r < best) {
          if (bland) { pc = j; break; }
          best = r; pc = j;
        }
      }
      if (pc < 0) return 'optimal';
      let pr = -1, ratio = Infinity;
      for (let i = 0; i < m; i++) {
        const a = T[i][pc];
        if (a > EPS) {
          const q = T[i][N] / a;
          if (q < ratio - 1e-12 || (Math.abs(q - ratio) <= 1e-12 && basis[i] < basis[pr])) { ratio = q; pr = i; }
        }
      }
      if (pr < 0) return 'unbounded';
      pivot(pr, pc);
    }
  };

  let warmOk = false;
  if (warm && warm.length === m) {
    const done = new Uint8Array(m);
    warmOk = true;
    for (const code of warm) {
      const j = code >= 0 ? code : n + (-code - 1);
      let pr = -1, big = 1e-9;
      for (let i = 0; i < m; i++) if (!done[i] && Math.abs(T[i][j]) > big) { big = Math.abs(T[i][j]); pr = i; }
      if (pr < 0) { warmOk = false; break; }
      pivot(pr, j); done[pr] = 1;
    }
    for (let i = 0; warmOk && i < m; i++) if (T[i][N] < -1e-9 || isArt(basis[i])) warmOk = false;
    if (!warmOk) {
      // Start again cold.
      return solveLP(c, A, b, types);
    }
    for (let i = 0; i < m; i++) if (T[i][N] < 0) T[i][N] = 0;
  }

  if (art.length && !warmOk) {
    const c1 = new Float64Array(N);
    for (let j = n + m; j < N; j++) c1[j] = 1;
    const s = run(c1, true);
    if (s !== 'optimal') return { status: s };
    let w = 0;
    for (let i = 0; i < m; i++) if (isArt(basis[i])) w += T[i][N];
    if (w > 1e-7) return { status: 'infeasible' };
    for (let i = 0; i < m; i++) {
      if (!isArt(basis[i])) continue;
      for (let j = 0; j < n + m; j++) if (Math.abs(T[i][j]) > 1e-9) { pivot(i, j); break; }
    }
  }
  const c2 = new Float64Array(N);
  for (let j = 0; j < n; j++) c2[j] = c[j];
  const s = run(c2, false);
  if (s !== 'optimal') return { status: s };

  const x = new Float64Array(n);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][N];
  let obj = 0;
  for (let j = 0; j < n; j++) obj += c[j] * x[j];
  const y = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const j = n + i, sigma = types[i] === '>=' ? -1 : 1;
    let v = 0;
    for (let r = 0; r < m; r++) v += c2[basis[r]] * T[r][j];
    y[i] = sigma * v;
  }
  const basisOut = Array.from(basis, (j) => (j < n ? j : -(j - n + 1)));
  return { status: 'optimal', x, obj, y, basis: basisOut };
}
