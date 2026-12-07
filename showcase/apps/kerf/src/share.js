// The whole job travels in the URL hash: JSON → UTF-8 → base64url.
const FIELDS = { pieces: ['len', 'qty', 'label'], yard: ['len', 'price'], shed: ['len', 'qty'] };

export function encodeState(st) {
  const compact = {
    u: st.unit, c: st.cur, k: st.kerf, t: st.trim, e: st.keep,
    p: st.pieces.map((r) => FIELDS.pieces.map((f) => r[f])),
    y: st.yard.map((r) => FIELDS.yard.map((f) => r[f])),
    s: st.shed.map((r) => FIELDS.shed.map((f) => r[f])),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const str = (v, max = 40) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const rows = (arr, fields) => (Array.isArray(arr) ? arr.slice(0, 40).map((r) => Object.fromEntries(fields.map((f, i) => [f, str(Array.isArray(r) ? r[i] : '')]))) : []);

export function decodeState(hash) {
  try {
    const b64 = hash.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    if (!o || typeof o !== 'object') return null;
    return {
      unit: o.u === 'in' ? 'in' : 'mm', cur: str(o.c, 3) || '$',
      kerf: str(o.k), trim: str(o.t), keep: str(o.e),
      pieces: rows(o.p, FIELDS.pieces), yard: rows(o.y, FIELDS.yard), shed: rows(o.s, FIELDS.shed),
    };
  } catch { return null; }
}
