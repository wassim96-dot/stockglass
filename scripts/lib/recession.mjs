// Recession watch (22 Dec 2026, context only). Sahm rule = 3-month mean of the unemployment rate minus its lowest 3-month mean of the
// previous 12 months; 0.50 or more has come with the start of past US recessions.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function sahmFrom(m) {
  if (!m) return null; const k = [...m.keys()].sort(); if (k.length < 15) return null;
  const n = k.length - 1, t0 = Date.parse(k[n - 14]), t1 = Date.parse(k[n]); if ((t1 - t0) / 864e5 > 14 * 31) return null;   // a month is missing: no value rather than a wrong window
  const avg = i => (m.get(k[i]) + m.get(k[i - 1]) + m.get(k[i - 2])) / 3; let lo = Infinity; for (let i = n - 12; i < n; i++) lo = Math.min(lo, avg(i));
  return new Map([[k[n], +(avg(n) - lo).toFixed(2)]]);
}
export const lastPoint = (m, source, monthly) => { if (!m || !m.size) return null; const d = [...m.keys()].sort().pop(), t = new Date(d + "T00:00:00Z");
  return { value: +m.get(d).toFixed(2), date: d, ...(monthly ? { month: `${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}` } : {}), source }; };
