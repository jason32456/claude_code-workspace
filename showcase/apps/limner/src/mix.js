import { rgb8ToLin, linToOklab, linToRgb8, fromHex } from './color.js';

// Approximate masstone colours of common artist's tubes. `strength` is the
// model's tinting power: in a single-constant Kubelka–Munk mix it stands in
// for the scattering that real white has and the dye strength of phthalos.
export const TUBES = [
  { id: 'white', name: 'Titanium white', short: 'white', hex: '#F5F5F0', strength: 4, on: true },
  { id: 'black', name: 'Ivory black', short: 'black', hex: '#1F1E1D', strength: 3, on: true },
  { id: 'lemon', name: 'Lemon yellow', short: 'lemon', hex: '#F2E01E', strength: 0.8, on: true },
  { id: 'cadyel', name: 'Cadmium yellow', short: 'cad. yellow', hex: '#F7B504', strength: 1.1, on: true },
  { id: 'ochre', name: 'Yellow ochre', short: 'ochre', hex: '#C99A3B', strength: 0.8, on: true },
  { id: 'cadred', name: 'Cadmium red', short: 'cad. red', hex: '#CB2A20', strength: 1.2, on: true },
  { id: 'crimson', name: 'Alizarin crimson', short: 'crimson', hex: '#8B1C2E', strength: 1.4, on: true },
  { id: 'ultra', name: 'Ultramarine blue', short: 'ultramarine', hex: '#22328F', strength: 1, on: true },
  { id: 'phblue', name: 'Phthalo blue', short: 'phthalo blue', hex: '#0D3A6E', strength: 4, on: true },
  { id: 'phgreen', name: 'Phthalo green', short: 'phthalo green', hex: '#0A4F3E', strength: 4, on: false },
  { id: 'sap', name: 'Sap green', short: 'sap green', hex: '#4E6A27', strength: 1, on: true },
  { id: 'bsienna', name: 'Burnt sienna', short: 'burnt sienna', hex: '#8A3F20', strength: 1, on: true },
  { id: 'bumber', name: 'Burnt umber', short: 'burnt umber', hex: '#4B301F', strength: 1.2, on: true },
  { id: 'purple', name: 'Dioxazine purple', short: 'purple', hex: '#3C1F52', strength: 2.5, on: false },
];

const ks = (R) => { R = Math.min(Math.max(R, 0.0005), 1); return ((1 - R) * (1 - R)) / (2 * R); };
const unks = (K) => 1 + K - Math.sqrt(K * K + 2 * K);

export function prepare(tubes) {
  return tubes.map((t) => {
    const lin = rgb8ToLin(fromHex(t.hex));
    return { ...t, k: lin.map(ks), lab: linToOklab(lin[0], lin[1], lin[2]) };
  });
}

export function mixLin(prepared, parts) {
  const out = [0, 0, 0];
  let wsum = 0;
  for (let i = 0; i < prepared.length; i++) {
    if (!parts[i]) continue;
    const w = parts[i] * prepared[i].strength;
    wsum += w;
    for (let c = 0; c < 3; c++) out[c] += w * prepared[i].k[c];
  }
  return out.map((K) => unks(K / wsum));
}

const MAX_PARTS = 20;

// Exhaustive over every single tube, pair and triple with whole parts summing to
// at most MAX_PARTS. Each extra tube and each extra part costs a little, so a
// simpler recipe wins when it is about as close.
export function bestRecipe(prepared, target) {
  const n = prepared.length;
  if (!n) return null;
  const K = prepared.map((p) => p.k.map((v) => v * p.strength));
  const S = prepared.map((p) => p.strength);
  const lab = [0, 0, 0];
  const [t0, t1, t2] = target;
  let bestScore = Infinity, bestErr = 0, bestIdx = null, bestParts = null;
  const test = (k0, k1, k2, wsum, nt, total, idx, parts) => {
    linToOklab(unks(k0 / wsum), unks(k1 / wsum), unks(k2 / wsum), lab);
    const err = Math.hypot(lab[0] - t0, lab[1] - t1, lab[2] - t2);
    const score = err + 0.004 * (nt - 1) + 0.0006 * total;
    if (score < bestScore) { bestScore = score; bestErr = err; bestIdx = idx; bestParts = parts; }
  };
  for (let a = 0; a < n; a++) test(K[a][0], K[a][1], K[a][2], S[a], 1, 1, [a], [1]);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const A = K[a], B = K[b];
    for (let pa = 1; pa < MAX_PARTS; pa++) for (let pb = 1; pa + pb <= MAX_PARTS; pb++) {
      if (gcd(pa, pb) !== 1) continue;
      const k0 = pa * A[0] + pb * B[0], k1 = pa * A[1] + pb * B[1], k2 = pa * A[2] + pb * B[2];
      const sc0 = bestScore;
      test(k0, k1, k2, pa * S[a] + pb * S[b], 2, pa + pb, null, null);
      if (bestScore < sc0) { bestIdx = [a, b]; bestParts = [pa, pb]; }
    }
  }
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) {
    const A = K[a], B = K[b], C = K[c];
    for (let pa = 1; pa < MAX_PARTS; pa++) for (let pb = 1; pa + pb < MAX_PARTS; pb++) {
      const g2 = gcd(pa, pb);
      const ab0 = pa * A[0] + pb * B[0], ab1 = pa * A[1] + pb * B[1], ab2 = pa * A[2] + pb * B[2];
      const sab = pa * S[a] + pb * S[b];
      for (let pc = 1; pa + pb + pc <= MAX_PARTS; pc++) {
        if (g2 !== 1 && gcd(g2, pc) !== 1) continue;
        const sc0 = bestScore;
        test(ab0 + pc * C[0], ab1 + pc * C[1], ab2 + pc * C[2], sab + pc * S[c], 3, pa + pb + pc, null, null);
        if (bestScore < sc0) { bestIdx = [a, b, c]; bestParts = [pa, pb, pc]; }
      }
    }
  }
  const parts = new Array(n).fill(0);
  bestIdx.forEach((i, j) => { parts[i] = bestParts[j]; });
  const lin = mixLin(prepared, parts);
  return {
    items: bestIdx.map((i, j) => ({ tube: prepared[i].id, parts: bestParts[j] })),
    err: bestErr,
    lab: linToOklab(lin[0], lin[1], lin[2]),
    rgb: linToRgb8(lin),
  };
}

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

export const grade = (err) => (err < 0.03 ? 'close' : err < 0.07 ? 'near' : 'off');
