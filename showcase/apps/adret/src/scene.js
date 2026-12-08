export const CITIES = [
  ['Reykjavík', 64.1], ['Stockholm', 59.3], ['Edinburgh', 55.95], ['London', 51.5], ['Paris', 48.9],
  ['Seattle', 47.6], ['Toronto', 43.7], ['Chicago', 41.9], ['New York', 40.7], ['Tokyo', 35.7],
  ['Los Angeles', 34.1], ['Phoenix', 33.4], ['Singapore', 1.35], ['Cape Town', -33.9], ['Sydney', -33.9],
  ['Buenos Aires', -34.6], ['Auckland', -36.8], ['Melbourne', -37.8],
];

let nextId = 1;
export const newId = () => `o${nextId++}`;
const tag = (list) => list.map((o) => ({ id: newId(), ...o }));

const fenceRing = (w, d, h, skip = []) => [
  ['Back fence', 0, 0, w, 0], ['Left fence', 0, 0, 0, d], ['Right fence', w, 0, w, d], ['Front fence', 0, d, w, d],
].filter(([n]) => !skip.includes(n)).map(([name, x1, y1, x2, y2]) => ({ kind: 'wall', name, x1, y1, x2, y2, h }));

export const EXAMPLES = {
  london: {
    label: 'Terraced back garden, London',
    make: () => ({
      site: { lat: 51.5, north: 0, w: 7, d: 18 },
      objects: tag([
        { kind: 'building', name: 'House', x: 3.5, y: 16, w: 7, d: 4, rot: 0, h: 8 },
        { kind: 'building', name: 'Back extension', x: 5.75, y: 12.5, w: 2.5, d: 3, rot: 0, h: 3.2 },
        { kind: 'wall', name: 'Left fence', x1: 0, y1: 0, x2: 0, y2: 14, h: 1.8 },
        { kind: 'wall', name: 'Right fence', x1: 7, y1: 0, x2: 7, y2: 11, h: 1.8 },
        { kind: 'wall', name: 'Back fence', x1: 0, y1: 0, x2: 7, y2: 0, h: 1.8 },
        { kind: 'tree', name: 'Apple', x: 1.75, y: 2.5, r: 1.75, base: 1.4, top: 4.5, leaf: 'deciduous', density: 0.8 },
        { kind: 'bed', name: 'Veg bed', x: 4.75, y: 4.5, w: 3.5, d: 1.25, rot: 0 },
        { kind: 'bed', name: 'Fence border', x: 0.75, y: 9, w: 1, d: 5, rot: 0 },
        { kind: 'bed', name: 'Patio pots', x: 2, y: 13.25, w: 3, d: 1, rot: 0 },
      ]),
    }),
  },
  melbourne: {
    label: 'Suburban lot, Melbourne',
    make: () => ({
      site: { lat: -37.8, north: 180, w: 16, d: 24 },
      objects: tag([
        { kind: 'building', name: 'House', x: 8, y: 4.5, w: 12, d: 9, rot: 0, h: 6 },
        { kind: 'building', name: 'Shed', x: 2, y: 21.5, w: 3, d: 2.5, rot: 0, h: 2.4 },
        ...fenceRing(16, 24, 1.8, ['Back fence']),
        { kind: 'tree', name: 'Gum', x: 12.5, y: 19.25, r: 3, base: 3, top: 12, leaf: 'evergreen', density: 0.6 },
        { kind: 'tree', name: 'Lemon', x: 2.75, y: 14, r: 1.5, base: 0.6, top: 3.2, leaf: 'evergreen', density: 0.8 },
        { kind: 'bed', name: 'Veg patch', x: 8, y: 15, w: 4, d: 2.5, rot: 0 },
        { kind: 'bed', name: 'Side bed', x: 15, y: 12.5, w: 1, d: 5, rot: 0 },
        { kind: 'bed', name: 'Under the gum', x: 10.5, y: 22, w: 3, d: 1.25, rot: 0 },
      ]),
    }),
  },
  phoenix: {
    label: 'Walled courtyard, Phoenix',
    make: () => ({
      site: { lat: 33.4, north: 0, w: 10, d: 10 },
      objects: tag([
        ...fenceRing(10, 10, 2.4).map((o) => ({ ...o, name: o.name.replace('fence', 'wall') })),
        { kind: 'tree', name: 'Mesquite', x: 6.5, y: 4, r: 2.25, base: 1.8, top: 5, leaf: 'evergreen', density: 0.55 },
        { kind: 'bed', name: 'Chillies', x: 2.25, y: 8.25, w: 3, d: 1, rot: 0 },
        { kind: 'bed', name: 'Herbs', x: 8.5, y: 8.5, w: 1.5, d: 1.5, rot: 0 },
        { kind: 'bed', name: 'North wall bed', x: 5, y: 0.75, w: 6, d: 1, rot: 0 },
      ]),
    }),
  },
  blank: {
    label: 'Empty plot',
    make: () => ({ site: { lat: 45, north: 0, w: 12, d: 10 }, objects: [] }),
  },
};

const num = (v, lo, hi, dflt) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : dflt);
const str = (v, dflt) => (typeof v === 'string' ? v.slice(0, 40) : dflt);

export function sanitize(raw) {
  const s = raw?.site || {};
  const site = { lat: num(s.lat, -89.9, 89.9, 45), north: ((num(s.north, -360, 720, 0) % 360) + 360) % 360, w: num(s.w, 2, 30, 12), d: num(s.d, 2, 30, 10) };
  const objects = [];
  for (const o of Array.isArray(raw?.objects) ? raw.objects.slice(0, 80) : []) {
    const base = { id: newId(), name: str(o.name, '') };
    if (o.kind === 'building' || o.kind === 'bed') {
      objects.push({ ...base, kind: o.kind, x: num(o.x, -50, 80, 1), y: num(o.y, -50, 80, 1), w: num(o.w, 0.25, 40, 2), d: num(o.d, 0.25, 40, 2), rot: num(o.rot, -360, 360, 0), ...(o.kind === 'building' ? { h: num(o.h, 0.1, 100, 3) } : {}) });
    } else if (o.kind === 'wall') {
      objects.push({ ...base, kind: 'wall', x1: num(o.x1, -50, 80, 0), y1: num(o.y1, -50, 80, 0), x2: num(o.x2, -50, 80, 1), y2: num(o.y2, -50, 80, 0), h: num(o.h, 0.1, 50, 1.8) });
    } else if (o.kind === 'tree') {
      const b = num(o.base, 0, 60, 1);
      objects.push({ ...base, kind: 'tree', x: num(o.x, -50, 80, 1), y: num(o.y, -50, 80, 1), r: num(o.r, 0.25, 20, 2), base: b, top: num(o.top, b + 0.25, 80, b + 3), leaf: o.leaf === 'evergreen' ? 'evergreen' : 'deciduous', density: num(o.density, 0.05, 1, 0.85) });
    }
  }
  return { site, objects };
}

const r2 = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

export function encode(scene) {
  const plain = { site: scene.site, objects: scene.objects.map(({ id, ...o }) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)]))) };
  const bytes = new TextEncoder().encode(JSON.stringify(plain));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decode(text) {
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return sanitize(JSON.parse(json));
  } catch {
    return null;
  }
}
