const RAD = Math.PI / 180;

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

// The 21st of each month: close to the solstices and equinoxes, so June and
// December are the year's extremes.
export const dayOfYear = (month) => START[month] + 21;

export function declination(doy) {
  const g = (2 * Math.PI / 365) * (doy - 1);
  return 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
}

// t is sun time in hours (12 = the sun at its highest). Azimuth is a compass
// bearing in degrees, clockwise from true north.
export function sunPosition(lat, doy, t) {
  const phi = lat * RAD;
  const d = declination(doy);
  const H = (t - 12) * 15 * RAD;
  const sinAlt = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) / RAD + 180;
  az = ((az % 360) + 360) % 360;
  return { alt: alt / RAD, az };
}

// Geometric sunrise and sunset in sun time; null bounds mean polar night.
export function daylight(lat, doy) {
  const phi = lat * RAD;
  const d = declination(doy);
  const c = -Math.tan(phi) * Math.tan(d);
  if (c >= 1) return { rise: 12, set: 12, length: 0 };
  if (c <= -1) return { rise: 0, set: 24, length: 24 };
  const h0 = Math.acos(c) / RAD / 15;
  return { rise: 12 - h0, set: 12 + h0, length: 2 * h0 };
}

// Fraction of full leaf for a deciduous tree in each month.
const LEAF_NORTH = [0, 0, 0, 0.5, 1, 1, 1, 1, 1, 1, 0.5, 0];
export const leafOn = (lat, month) => LEAF_NORTH[lat >= 0 ? month : (month + 6) % 12];

export const growingMonths = (lat) => (lat >= 0 ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2]);

export function formatSunTime(t) {
  const m = Math.round(t * 60);
  const h = Math.floor(m / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
