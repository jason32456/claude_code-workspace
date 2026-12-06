// Dense two-phase simplex with Bland-style tie breaking.
// maximise c·x subject to A x <= b, x >= 0. b may be negative.
// Returns { status: 'optimal' | 'infeasible' | 'unbounded', x, value }.
const EPS = 1e-9;

export function simplex(A, b, c) {
  const m = b.length, n = c.length;
  const N = new Array(n + 1), B = new Array(m);
  const D = Array.from({ length: m + 2 }, () => new Float64Array(n + 2));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) D[i][j] = A[i][j];
  for (let i = 0; i < m; i++) { B[i] = n + i; D[i][n] = -1; D[i][n + 1] = b[i]; }
  for (let j = 0; j < n; j++) { N[j] = j; D[m][j] = -c[j]; }
  N[n] = -1; D[m + 1][n] = 1;

  const pivot = (r, s) => {
    const inv = 1 / D[r][s];
    for (let i = 0; i < m + 2; i++) {
      if (i === r) continue;
      const f = D[i][s] * inv;
      if (f === 0) continue;
      const Di = D[i], Dr = D[r];
      for (let j = 0; j < n + 2; j++) if (j !== s) Di[j] -= Dr[j] * f;
    }
    for (let j = 0; j < n + 2; j++) if (j !== s) D[r][j] *= inv;
    for (let i = 0; i < m + 2; i++) if (i !== r) D[i][s] *= -inv;
    D[r][s] = inv;
    const t = B[r]; B[r] = N[s]; N[s] = t;
  };

  const run = (phase) => {
    const x = phase === 1 ? m + 1 : m;
    for (let guard = 0; guard < 50000; guard++) {
      let s = -1;
      for (let j = 0; j <= n; j++) {
        if (phase === 2 && N[j] === -1) continue;
        if (s === -1 || D[x][j] < D[x][s] - EPS || (Math.abs(D[x][j] - D[x][s]) <= EPS && N[j] < N[s])) s = j;
      }
      if (D[x][s] > -EPS) return true;
      let r = -1;
      for (let i = 0; i < m; i++) {
        if (D[i][s] < EPS) continue;
        if (r === -1) { r = i; continue; }
        const a = D[i][n + 1] / D[i][s], bb = D[r][n + 1] / D[r][s];
        if (a < bb - EPS || (Math.abs(a - bb) <= EPS && B[i] < B[r])) r = i;
      }
      if (r === -1) return false;
      pivot(r, s);
    }
    return false;
  };

  let r = 0;
  for (let i = 1; i < m; i++) if (D[i][n + 1] < D[r][n + 1]) r = i;
  if (m > 0 && D[r][n + 1] < -EPS) {
    pivot(r, n);
    if (!run(1) || D[m + 1][n + 1] < -1e-7) return { status: 'infeasible' };
    for (let i = 0; i < m; i++) {
      if (B[i] !== -1) continue;
      let s = -1;
      for (let j = 0; j <= n; j++) if (s === -1 || D[i][j] < D[i][s] || (D[i][j] === D[i][s] && N[j] < N[s])) s = j;
      pivot(i, s);
    }
  }
  if (!run(2)) return { status: 'unbounded' };
  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) if (B[i] >= 0 && B[i] < n) x[B[i]] = D[i][n + 1];
  return { status: 'optimal', x, value: D[m][n + 1] };
}
