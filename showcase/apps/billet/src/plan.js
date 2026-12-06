// Lays rooms out as a floor plan: split the list into two groups of near-equal
// area and cut the rectangle across its longer side, recursively. Small houses
// come out as recognisable plans rather than a treemap's thin slivers.
export function floorPlan(areas, x, y, w, h) {
  const out = new Array(areas.length);
  const go = (items, x, y, w, h) => {
    if (items.length === 1) { out[items[0].i] = { x, y, w, h }; return; }
    const total = items.reduce((s, it) => s + it.a, 0);
    let best = 1, bestDiff = Infinity, acc = 0;
    for (let k = 1; k < items.length; k++) {
      acc += items[k - 1].a;
      const d = Math.abs(acc - total / 2);
      if (d < bestDiff) { bestDiff = d; best = k; }
    }
    const A = items.slice(0, best), B = items.slice(best);
    const fa = A.reduce((s, it) => s + it.a, 0) / total;
    if (w >= h) { go(A, x, y, w * fa, h); go(B, x + w * fa, y, w * (1 - fa), h); }
    else { go(A, x, y, w, h * fa); go(B, x, y + h * fa, w, h * (1 - fa)); }
  };
  go(areas.map((a, i) => ({ a, i })), x, y, w, h);
  return out;
}
