// Recession watch (22 Dec 2026, context only). Sahm rule = 3-month mean of the unemployment rate minus its lowest 3-month mean of the
// previous 12 months; 0.50 or more has come with the start of past US recessions.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// October 2025 was never collected: a 3-month mean needs its three months, and the low is taken over the means that exist (at least 8 of 12).
const back = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCMonth(t.getUTCMonth() - n); return t.toISOString().slice(0, 10); };
export function sahmFrom(m) {
  if (!m || !m.size) return null; const last = [...m.keys()].sort().pop();
  const avg = n => { const v = [0, 1, 2].map(k => m.get(back(last, n + k))); return v.every(x => typeof x === "number") ? (v[0] + v[1] + v[2]) / 3 : null; };
  const now = avg(0), past = []; for (let n = 1; n <= 12; n++) { const a = avg(n); if (a != null) past.push(a); }
  return now == null || past.length < 8 ? null : new Map([[last, +(now - Math.min(...past)).toFixed(2)]]);
}
// first value of the recession probability, read from FRED on 22/12/2026: shown until the job reads the series itself (FRED often refuses GitHub's servers)
export const FIRST_PROB = { value: 1.18, date: "2026-10-01", month: "Oct 2026", source: "FRED RECPROUSM156N (Chauvet and Piger)", stale: true };
export const lastPoint = (m, source, monthly) => { if (!m || !m.size) return null; const d = [...m.keys()].sort().pop(), t = new Date(d + "T00:00:00Z");
  return { value: +m.get(d).toFixed(2), date: d, ...(monthly ? { month: `${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}` } : {}), source }; };
