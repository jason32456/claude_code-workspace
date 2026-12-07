// Lengths are integers internally: 0.1 mm in metric, 1/32 inch in imperial.
export const TICKS = { mm: 10, in: 32 };
const NB = ' ';

export function parseLength(raw, unit) {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  if (!s) return null;
  if (unit === 'mm') {
    s = s.replace(/\s+/g, '');
    if (/^\d+,\d+(mm|cm|m)?$/.test(s)) s = s.replace(',', '.');
    const m = s.match(/^(\d+(?:\.\d*)?|\.\d+)(mm|cm|m)?$/);
    if (!m) return null;
    const mult = m[2] === 'm' ? 1000 : m[2] === 'cm' ? 10 : 1;
    return Math.round(parseFloat(m[1]) * mult * TICKS.mm);
  }
  // feet, then inches: 8', 8ft, 7' 11 1/2", 23-1/2, 23.5in, 1/8
  let total = 0;
  const ft = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*-?\s*/);
  if (ft) { total += parseFloat(ft[1]) * 12; s = s.slice(ft[0].length); }
  s = s.replace(/\s*(?:"|in|inch|inches)\s*$/, '').trim();
  if (s) {
    const m = s.match(/^(?:(\d+(?:\.\d+)?)(?:\s+|\s*-\s*|$))?(?:(\d+)\s*\/\s*(\d+))?$/);
    if (!m || (m[1] == null && m[2] == null)) return null;
    if (m[1] != null) total += parseFloat(m[1]);
    if (m[2] != null) { const den = +m[3]; if (!den) return null; total += +m[2] / den; }
  } else if (!ft) return null;
  return Math.round(total * TICKS.in);
}

export function parseCount(raw) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  return parseInt(s, 10);
}

// Price to integer cents, or null for blank, or NaN for junk.
export function parsePrice(raw) {
  const s = String(raw ?? '').trim().replace(/^[^\d.,]+/, '').replace(',', '.');
  if (!s) return null;
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === '.') return NaN;
  return Math.round(parseFloat(s) * 100);
}

const FR = { '1/2': '½', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

function inches(t, pretty) {
  const w = Math.floor(t / 32), rem = t % 32;
  const whole = pretty ? w.toLocaleString('en-US') : String(w);
  if (!rem) return whole;
  const g = gcd(rem, 32), f = `${rem / g}/${32 / g}`;
  const frac = pretty && FR[f] ? FR[f] : f;
  if (!w) return frac;
  return pretty && FR[f] ? `${whole}${frac}` : `${whole} ${frac}`;
}

// For input fields: plain ASCII the parser reads back.
export function formatInput(t, unit) {
  if (t == null) return '';
  if (unit === 'mm') return String(+(t / TICKS.mm).toFixed(1));
  return inches(t, false);
}

// For display. opts.stock: lengths sold by the foot / metre read that way.
export function formatLength(t, unit, opts = {}) {
  if (unit === 'mm') {
    const mm = t / TICKS.mm;
    if (opts.stock && mm >= 1000 && mm % 100 === 0) return `${+(mm / 1000).toFixed(1)}${NB}m`;
    return `${mm % 1 ? mm.toFixed(1) : mm}${opts.bare ? '' : NB + 'mm'}`;
  }
  if (opts.stock && t >= 12 * 32 && t % (12 * 32) === 0) return `${t / 384}′`;
  return `${inches(t, true)}${opts.bare ? '' : '″'}`;
}

export function convertLength(t, from, to) {
  if (from === to || t == null) return t;
  const mm = from === 'mm' ? t / TICKS.mm : (t / TICKS.in) * 25.4;
  return to === 'mm' ? Math.round(mm * TICKS.mm) : Math.round((mm / 25.4) * TICKS.in);
}

export function formatMoney(cents, cur) {
  const neg = cents < 0, v = Math.abs(cents);
  const s = (v / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? '−' : ''}${cur}${s}`;
}
