// Dated 10-year government yields and exchange rates → data/rates.json (25 Dec 2026, independent audit F04, F25).
// Read by the stock-verdict skill (scripts/market_rates.py): growth for ever and the required return follow the 10-year yield of the currency of the price.
// Yields: FRED DGS10 (US, daily) and the OECD monthly series IRLTLT01<country>M156N. A monthly average is dated on the last day of its month: it was not known before.
// Exchange rates: Federal Reserve H.10 through FRED, all of one day, as units of the currency for one euro. A series that fails keeps its last value with its old date; the reader refuses old figures.
// Usage: node scripts/rates.mjs   (daily, step of market-fear.yml)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fred } from "./lib/net.mjs";
export const ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";   // reference rates of one day, units for one euro
export const ecbTable = x => { const d = (/time=['"](\d{4}-\d\d-\d\d)['"]/.exec(x || "") || [])[1], per = {}; for (const m of (x || "").matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) per[m[1]] = +m[2]; return d && Object.keys(per).length > 10 ? { date: d, source: "European Central Bank reference rates", per_eur: per } : null; };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = path.join(ROOT, "data", "rates.json");
export const YIELDS = { USD: "DGS10", EUR: "IRLTLT01DEM156N", CHF: "IRLTLT01CHM156N", GBP: "IRLTLT01GBM156N", SEK: "IRLTLT01SEM156N", NOK: "IRLTLT01NOM156N", DKK: "IRLTLT01DKM156N", PLN: "IRLTLT01PLM156N", CAD: "IRLTLT01CAM156N", JPY: "IRLTLT01JPM156N", AUD: "IRLTLT01AUM156N" };
export const FX = { CHF: ["DEXSZUS", 1], GBP: ["DEXUSUK", -1], SEK: ["DEXSDUS", 1], NOK: ["DEXNOUS", 1], DKK: ["DEXDNUS", 1], CAD: ["DEXCAUS", 1], JPY: ["DEXJPUS", 1], HKD: ["DEXHKUS", 1], AUD: ["DEXUSAL", -1] };   // 1: units for a dollar, -1: dollars for a unit
const src = id => "https://fred.stlouisfed.org/series/" + id, r6 = v => +v.toPrecision(7);
export const monthEnd = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10);
const last = m => { const k = m && [...m.keys()].sort().at(-1); return k ? [k, m.get(k)] : null; };

// get(id) → Map(date → value) or null; prev = the saved file
export async function build(get, prev = {}, ecb = null) {
  const y10 = { ...(prev.y10 || {}) }; let fresh = 0;
  for (const [c, id] of Object.entries(YIELDS)) {
    const p = last(await get(id)); if (!p || !(p[1] > -3 && p[1] < 30)) continue;
    const date = id.startsWith("IRLTLT") ? monthEnd(p[0]) : p[0]; if (y10[c] && y10[c].date > date) continue;
    y10[c] = { v: p[1], date, source: src(id) }; fresh++;
  }
  let fx = prev.fx || {}; const eur = await get("DEXUSEU"), M = {}; for (const [c, [id]] of Object.entries(FX)) M[c] = await get(id);
  // the newest day on which the euro and every series that answered have a rate: never two days mixed
  const have = Object.values(M).filter(Boolean), day = eur && have.length ? [...eur.keys()].sort().reverse().find(d => have.every(m => m.has(d))) : null;
  if (day && !(fx.date > day)) {
    const u = eur.get(day), per = { EUR: 1, USD: u }; for (const [c, [, how]] of Object.entries(FX)) if (M[c]) per[c] = r6(how > 0 ? M[c].get(day) * u : u / M[c].get(day));
    fx = { ...(fx.more ? { more: fx.more } : {}), date: day, source: "Federal Reserve H.10 through FRED", per_eur: per }; fresh++;
  }
  // (25 Dec 2026) currencies the H.10 lacks (zloty…): the ECB table of its own day, kept apart so that two days are never mixed inside a table
  if (ecb && !((fx.more || {}).date > ecb.date)) { fx = { ...fx, more: { ...ecb, per_eur: { EUR: 1, ...Object.fromEntries(Object.entries(ecb.per_eur).filter(([c]) => !(fx.per_eur || {})[c])) } } }; fresh++; }
  return { out: { what: "10-year government yields (percent) and exchange rates (units of the currency for 1 euro), each with its date; EUR = German government bonds", y10, fx }, fresh };
}

async function main() {
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(OUT, "utf8")); } catch {}
  let ecb = null; try { const r = await fetch(ECB, { signal: AbortSignal.timeout(20000) }); if (r.ok) ecb = ecbTable(await r.text()); } catch (e) { console.log(`rates: no ECB table (${e.message})`); }
  const since = `${new Date().getUTCFullYear() - 6}-01-01`, { out, fresh } = await build(id => fred(id, since), prev, ecb);   // six years: the reader of FRED wants more than 30 points, also for monthly series
  if (!fresh) { console.log("rates: nothing could be read, the saved file stays"); return; }
  const same = JSON.stringify({ ...prev, saved: 0 }) === JSON.stringify({ ...out, saved: 0 });
  if (!same) fs.writeFileSync(OUT, JSON.stringify({ ...out, saved: new Date().toISOString().slice(0, 10) }, null, 1) + "\n");
  console.log(`rates: ${Object.entries(out.y10).map(([c, x]) => `${c} ${x.v.toFixed(2)}% (${x.date})`).join(", ")}; exchange rates of ${out.fx.date}${same ? " (unchanged)" : ""}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
