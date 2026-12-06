// Su's "Rental Harmony" for three tenants and three rooms.
// The price simplex {p0+p1+p2 = R} is cut into N² small triangles. Vertex (i, j)
// has prices R·(i, j, N−i−j)/N and belongs to tenant (i + 2j) mod 3, so every
// small triangle has one vertex per tenant. A vertex's label is the room its owner
// would take there. A triangle with three different labels is three tenants at
// almost the same prices each wanting a different room: an approximate envy-free
// split. Sperner's lemma says one exists; door-following finds it while asking
// only the questions on the path.

export const key = (i, j) => `${i},${j}`;
export const owner = (i, j) => (((i + 2 * j) % 3) + 3) % 3;

export function vertexPrices(i, j, N, rent) {
  return [(rent * i) / N, (rent * j) / N, (rent * (N - i - j)) / N];
}

// The miserly-tenant rule: if exactly one room is free, everyone takes it.
export function forcedLabel(i, j, N) {
  const k = N - i - j;
  const free = [i, j, k].map((x, r) => (x === 0 ? r : -1)).filter((r) => r >= 0);
  return free.length === 1 ? free[0] : null;
}
export function freeRooms(i, j, N) {
  return [i, j, N - i - j].map((x, r) => (x === 0 ? r : -1)).filter((r) => r >= 0);
}

export function triangles(N) {
  const out = [];
  for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) {
    out.push([[i, j], [i + 1, j], [i, j + 1]]);
    if (i + j <= N - 2) out.push([[i + 1, j], [i, j + 1], [i + 1, j + 1]]);
  }
  return out;
}

const ekey = (a, b) => { const x = key(...a), y = key(...b); return x < y ? `${x}|${y}` : `${y}|${x}`; };

function edgeIndex(tris) {
  const map = new Map();
  tris.forEach((t, ti) => {
    for (let a = 0; a < 3; a++) {
      const e = ekey(t[a], t[(a + 1) % 3]);
      if (!map.has(e)) map.set(e, []);
      map.get(e).push(ti);
    }
  });
  return map;
}

// Runs the walk as far as the known labels allow. Returns either
// { ask: [i, j] } for the next question, or { done: triIndex }, plus the path.
export function walk(N, labels) {
  const tris = triangles(N);
  const edges = edgeIndex(tris);
  const lab = (v) => {
    const f = forcedLabel(v[0], v[1], N);
    if (f !== null) return f;
    const k = key(...v);
    return labels.has(k) ? labels.get(k) : undefined;
  };
  const corners = [[N, 0], [0, N], [0, 0]];
  for (const c of corners) if (lab(c) === undefined) return { ask: c, path: [], tris };

  const boundary = [...edges.entries()].filter(([, ts]) => ts.length === 1).map(([e, ts]) => {
    const [x, y] = e.split('|').map((s) => s.split(',').map(Number));
    return { a: x, b: y, tri: ts[0] };
  });
  const pairs = [[0, 1], [0, 2], [1, 2]];
  const isDoor = (u, v, pr) => {
    const s = new Set([lab(u), lab(v)]);
    return s.size === 2 && s.has(pr[0]) && s.has(pr[1]);
  };
  const counts = pairs.map((pr) => boundary.filter((e) => isDoor(e.a, e.b, pr)).length);
  const order = [0, 1, 2].sort((x, y) => (counts[y] % 2) - (counts[x] % 2) || counts[y] - counts[x]);

  const path = [];
  for (const pi of order) {
    const pr = pairs[pi];
    for (const start of boundary.filter((e) => isDoor(e.a, e.b, pr))) {
      let ti = start.tri, inEdge = ekey(start.a, start.b);
      const seen = new Set();
      const trail = [];
      while (ti !== undefined && !seen.has(ti)) {
        seen.add(ti);
        trail.push(ti);
        const t = tris[ti];
        for (const v of t) if (lab(v) === undefined) return { ask: v, path: path.concat(trail), tris, pair: pr };
        const ls = new Set(t.map(lab));
        if (ls.size === 3) return { done: ti, path: path.concat(trail), tris, pair: pr };
        let out = null;
        for (let a = 0; a < 3; a++) {
          const u = t[a], v = t[(a + 1) % 3];
          const e = ekey(u, v);
          if (e !== inEdge && isDoor(u, v, pr)) out = e;
        }
        if (!out) break;
        const nb = edges.get(out).filter((x) => x !== ti);
        inEdge = out;
        ti = nb[0];
      }
      path.push(...trail);
    }
  }
  // Fallback: scan everything. Never needed in the bench, kept so the walk is total.
  for (let ti = 0; ti < tris.length; ti++) {
    for (const v of tris[ti]) if (lab(v) === undefined) return { ask: v, path, tris };
    if (new Set(tris[ti].map(lab)).size === 3) return { done: ti, path, tris };
  }
  return { failed: true, path, tris };
}

export function proposal(N, rent, tri, labelOf) {
  const prices = [0, 0, 0];
  for (const [i, j] of tri) vertexPrices(i, j, N, rent).forEach((p, r) => (prices[r] += p / 3));
  const roomOf = [0, 0, 0];
  for (const v of tri) roomOf[owner(...v)] = labelOf(v);
  return { prices, roomOf };
}

// A simulated tenant who answers from their bids, preferring a free room on ties
// and always taking a free room when the rule forces it.
export function simulatedAnswer(values, person, prices, allowed) {
  let best = allowed[0], bestU = -Infinity;
  for (const r of allowed) {
    const u = values[person][r] - prices[r];
    if (u > bestU + 1e-9) { bestU = u; best = r; }
  }
  return best;
}

export function runSimulated(N, rent, values) {
  const labels = new Map();
  let asked = 0;
  for (let guard = 0; guard < 10000; guard++) {
    const w = walk(N, labels);
    if (!w.ask) return { ...w, labels, asked };
    const [i, j] = w.ask;
    const free = freeRooms(i, j, N);
    const allowed = free.length ? free : [0, 1, 2];
    labels.set(key(i, j), simulatedAnswer(values, owner(i, j), vertexPrices(i, j, N, rent), allowed));
    asked++;
  }
  return { failed: true };
}

// Vertices of the final triangle whose label came from the free-room rule but
// whose owner, asked honestly with these bids, would have picked another room.
export function brokenAssumptions(N, rent, values, tri) {
  const out = [];
  for (const [i, j] of tri) {
    const f = forcedLabel(i, j, N);
    if (f === null) continue;
    const honest = simulatedAnswer(values, owner(i, j), vertexPrices(i, j, N, rent), [0, 1, 2]);
    if (honest !== f) out.push({ v: [i, j], person: owner(i, j), forced: f, honest });
  }
  return out;
}
