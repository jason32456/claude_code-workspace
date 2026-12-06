const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function encodeState(st) {
  const compact = {
    s: st.sym, r: st.rent, n: st.nonneg ? 1 : 0,
    m: st.rooms.map((x) => [x.name, x.area]),
    p: st.people.map((x) => x.name),
    b: st.bids,
  };
  return b64(JSON.stringify(compact));
}

export function decodeState(str) {
  try {
    const c = JSON.parse(unb64(str));
    if (!Array.isArray(c.m) || !Array.isArray(c.p) || !Array.isArray(c.b)) return null;
    const n = c.m.length;
    if (n < 2 || n > 8 || c.p.length !== n || c.b.length !== n) return null;
    return {
      sym: String(c.s ?? '$').slice(0, 4), rent: +c.r || 0, nonneg: !!c.n,
      rooms: c.m.map(([name, area]) => ({ name: String(name).slice(0, 40), area: +area || 0 })),
      people: c.p.map((name) => ({ name: String(name).slice(0, 30) })),
      bids: c.b.map((row) => Array.from({ length: n }, (_, k) => +row[k] || 0)),
    };
  } catch { return null; }
}
