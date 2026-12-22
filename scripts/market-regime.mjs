// Market Regime data for StockGlass and the stock-verdict skill (27 Nov 2026). Context only: nothing here is scored.
// Writes data/regime.json:
//   rates     2-year and 10-year Treasury yields and the 10-year real (TIPS) yield, with 1-week and 4-week changes and a 3-year rank.
//             Source: US Treasury daily par and real yield curves (home.treasury.gov CSV); fallback FRED DGS2, DGS10, DFII10.
//   inflation CPI, core CPI, PCE, core PCE and PPI final demand (FRED: CPIAUCSL, CPILFESL, PCEPI, PCEPILFE, PPIFIS):
//             latest month, change on the month, on the year (null when the year-ago month is missing, as for Oct 2025) and the
//             3-month annualised pace, with the previous month for comparison.
//   eu        euro area: ECB deposit rate, AAA 2-year and 10-year yields, HICP and core HICP (ECB Data Portal, no key).
//   stress    financial stress with long history (11 Dec 2026), replacing what the ICE credit series lost (FRED keeps only 3 years
//             of them since April 2026): St. Louis Fed Financial Stress Index (FRED STLFSI4, weekly since 1993, the Fed's own
//             series) and the ECB's Composite Indicator of Systemic Stress for the euro area (CISS, daily since 1999). Saved as
//             summaries only (latest value, 4-week change, rank against the whole history), no raw series.
//   recession 10-year minus 3-month Treasury yield (same Treasury file; fallback FRED T10Y3M), Sahm rule (FRED SAHMREALTIME, fallback
//             computed from the BLS unemployment rate) and the smoothed US recession probability (FRED RECPROUSM156N) (22 Dec 2026).
// A series that cannot be fetched keeps its last good value (with "stale": true), so the page always shows something dated.
// Usage: node scripts/market-regime.mjs   (Node 18+, no dependencies)
import fs from "node:fs";
import path from "node:path";
import { fredSeries } from "./market-fear.mjs";
import { sahmFrom, lastPoint, FIRST_PROB } from "./lib/recession.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const OUT = path.join(ROOT, "data", "regime.json");
let prev = {}; try { prev = JSON.parse(fs.readFileSync(OUT, "utf8")); } catch {}

const TRE = new Map();   // one download per file: several maturities come from the same one
async function treasury(type, col) {   // returns Map(date -> value) over the last 3 calendar years
  const m = new Map(), y = new Date().getUTCFullYear();
  for (const yr of [y - 3, y - 2, y - 1, y]) {
    const u = `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${yr}/all?type=${type}&field_tdr_date_value=${yr}&page&_format=csv`;
    try {
      if (!TRE.has(u)) { const r = await fetch(u, { headers: { "user-agent": UA, accept: "text/csv" }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw Error("HTTP " + r.status); TRE.set(u, await r.text()); }
      const lines = TRE.get(u).trim().split(/\r?\n/), head = lines[0].split(",").map(s => s.replace(/"/g, "").trim().toLowerCase());
      const ci = head.indexOf(col.toLowerCase()); if (ci < 0) throw Error("no column " + col);
      for (const l of lines.slice(1)) { const x = l.split(",").map(s => s.replace(/"/g, "").trim()), d = x[0].match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (d && x[ci] !== "" && !isNaN(+x[ci])) m.set(`${d[3]}-${d[1]}-${d[2]}`, +x[ci]); }
    } catch (e) { console.log("Treasury", type, yr, e.message); }
  }
  return m.size > 200 ? m : null;
}
function stats(m, src) {
  const k = [...m.keys()].sort(), v = k.map(x => m.get(x)), n = v.length - 1, lv = v[n], w = v.slice(-756);
  const d = j => n - j >= 0 ? +(lv - v[n - j]).toFixed(2) : null;
  return { value: lv, date: k[n], chg_1w: d(5), chg_4w: d(20), pct_3y: Math.round(100 * w.filter(x => x < lv).length / w.length), source: src };
}
const keep = (n, o) => n || (o ? { ...o, stale: true } : null);

const rates = { source: "US Treasury daily par and real yield curves (fallback FRED)" };
for (const [key, type, col, fred] of [["y2", "daily_treasury_yield_curve", "2 Yr", "DGS2"], ["y10", "daily_treasury_yield_curve", "10 Yr", "DGS10"], ["real10", "daily_treasury_real_yield_curve", "10 YR", "DFII10"]]) {
  let m = await treasury(type, col), src = "US Treasury";
  if (!m) { const cosd = new Date(Date.now() - 3.2 * 365 * 864e5).toISOString().slice(0, 10); m = await fredSeries(fred, cosd); src = "FRED " + fred; }
  rates[key] = keep(m ? stats(m, src) : null, prev.rates && prev.rates[key]);
}

// fallbacks when FRED refuses GitHub's servers: BLS public API v1 (no key; CPI, core CPI, PPI) and DBnomics (mirrors BLS and BEA)
async function blsSeries(id) {
  try {
    const r = await fetch(`https://api.bls.gov/publicAPI/v1/timeseries/data/${id}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const j = await r.json(), d = j?.Results?.series?.[0]?.data || [], m = new Map();
    for (const x of d) if (/^M(0[1-9]|1[0-2])$/.test(x.period) && !isNaN(+x.value)) m.set(`${x.year}-${x.period.slice(1)}-01`, +x.value);
    if (m.size > 12) return m; throw Error("too few rows " + m.size);
  } catch (e) { console.log("BLS", id, e.message); return null; }
}
async function dbnomics(code) {
  try {
    const r = await fetch(`https://api.db.nomics.world/v22/series/${code}?observations=1&format=json`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const doc = (await r.json())?.series?.docs?.[0], m = new Map();
    (doc?.period || []).forEach((p, i) => { const v = doc.value[i]; if (/^\d{4}-\d{2}$/.test(p) && typeof v === "number") m.set(p + "-01", v); });
    if (m.size > 12) return m; throw Error("too few rows " + m.size);
  } catch (e) { console.log("DBnomics", code, e.message); return null; }
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const inflation = { source: "BLS CPI and PPI, BEA PCE (BLS API, DBnomics mirror or FRED), seasonally adjusted monthly index" };
for (const [key, id, bls, dbn] of [["cpi", "CPIAUCSL", "CUSR0000SA0", "BLS/cu/CUSR0000SA0"], ["ccpi", "CPILFESL", "CUSR0000SA0L1E", "BLS/cu/CUSR0000SA0L1E"],
    ["pce", "PCEPI", null, "BEA/NIPA-T20804/DPCERG-M"], ["cpce", "PCEPILFE", null, "BEA/NIPA-T20804/DPCCRG-M"], ["ppi", "PPIFIS", "WPSFD4", "BLS/wp/WPSFD4"]]) {
  let x = null;
  // official BLS first (fast, no key), then DBnomics (BLS and BEA mirrors), FRED last (slow from GitHub's servers)
  let m = bls ? await blsSeries(bls) : null, via = "BLS " + bls;
  if (!m && dbn) { m = await dbnomics(dbn); via = "DBnomics " + dbn; }
  if (!m) { m = await fredSeries(id, "2023-01-01"); via = "FRED " + id; }
  if (m) {
    const k = [...m.keys()].sort(), last = k[k.length - 1], at = (d, mo) => { const t = new Date(d + "T00:00:00Z"); t.setUTCMonth(t.getUTCMonth() - mo); return m.get(t.toISOString().slice(0, 10)); };
    const v = m.get(last), p1 = at(last, 1), p2 = at(last, 2), p3 = at(last, 3), p12 = at(last, 12);
    const r = (a, b, pw = 1) => a != null && b != null ? +((Math.pow(a / b, pw) - 1) * 100).toFixed(2) : null;
    const t = new Date(last + "T00:00:00Z");
    x = { id, via, date: last, month: `${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`, mom: r(v, p1), prev_mom: r(p1, p2), yoy: r(v, p12), ann3m: r(v, p3, 4) };
  }
  inflation[key] = keep(x, prev.inflation && prev.inflation[key]);
  await new Promise(res => setTimeout(res, 1500));   // the relays refuse parallel calls
}

// Euro area (10 Dec 2026, context only): ECB Data Portal API (no key; reuse with attribution to the ECB).
// Deposit facility rate, AAA government yield curve 2-year and 10-year spot rates (daily), HICP headline and core annual rates (monthly).
// HICP moved from the ICP to the HICP dataset on 4 Feb 2026: both keys are tried, the one with the latest month wins.
async function ecb(flowKey, start) {
  try {
    const r = await fetch(`https://data-api.ecb.europa.eu/service/data/${flowKey}?format=csvdata&startPeriod=${start}`, { headers: { "user-agent": UA, accept: "text/csv" }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const lines = (await r.text()).trim().split(/\r?\n/), h = lines.shift().split(","), it = h.indexOf("TIME_PERIOD"), iv = h.indexOf("OBS_VALUE"), m = new Map();
    if (it < 0 || iv < 0) throw Error("unexpected CSV header");
    for (const l of lines) { const c = l.split(","), v = parseFloat(c[iv]); if (c[it] && Number.isFinite(v)) m.set(/^\d{4}-\d{2}$/.test(c[it]) ? c[it] + "-01" : c[it], v); }
    if (!m.size) throw Error("no rows"); return m;
  } catch (e) { console.log("ECB", flowKey, e.message); return null; }
}
const back = d => { const t = new Date(d + "T00:00:00Z"); return days => { const x = new Date(t); x.setUTCDate(x.getUTCDate() - days); return x.toISOString().slice(0, 10); }; };
function dailyPoint(m, source) {
  if (!m) return null; const k = [...m.keys()].sort(), last = k[k.length - 1], v = m.get(last), b = back(last);
  const at = d => { let r = null; for (const x of k) { if (x <= d) r = m.get(x); else break; } return r; };
  const ch = d => { const p = at(d); return p != null ? +(v - p).toFixed(2) : null; };
  return { value: +v.toFixed(2), date: last, chg_1w: ch(b(7)), chg_4w: ch(b(28)), source };
}
const startD = (() => { const t = new Date(); t.setUTCDate(t.getUTCDate() - 120); return t.toISOString().slice(0, 10); })(), startM = `${new Date().getUTCFullYear() - 2}-01`;
const euRates = { source: "ECB Data Portal (deposit facility rate; AAA euro area government yield curve)" };
euRates.dfr = keep(dailyPoint(await ecb("FM/D.U2.EUR.4F.KR.DFR.LEV", startD), "ECB"), prev.eu && prev.eu.rates && prev.eu.rates.dfr);
euRates.y2 = keep(dailyPoint(await ecb("YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y", startD), "ECB"), prev.eu && prev.eu.rates && prev.eu.rates.y2);
euRates.y10 = keep(dailyPoint(await ecb("YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y", startD), "ECB"), prev.eu && prev.eu.rates && prev.eu.rates.y10);
const euInfl = { source: "Eurostat HICP via the ECB Data Portal, annual rate of change (not seasonally adjusted)" };
for (const [key, keys] of [["hicp", ["HICP/M.U2.N.000000.4D0.ANR", "ICP/M.U2.N.000000.4.ANR"]], ["chicp", ["HICP/M.U2.N.XEF000.4D0.ANR", "ICP/M.U2.N.XEF000.4.ANR"]]]) {
  let best = null, via = null;
  for (const fk of keys) { const m = await ecb(fk, startM); if (m) { const l = [...m.keys()].sort().pop(); if (!best || l > [...best.keys()].sort().pop()) { best = m; via = fk; } } }
  let x = null;
  if (best) { const k = [...best.keys()].sort(), last = k[k.length - 1], t = new Date(last + "T00:00:00Z");
    x = { via: "ECB " + via, date: last, month: `${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`, yoy: +best.get(last).toFixed(1), prev_yoy: k.length > 1 ? +best.get(k[k.length - 2]).toFixed(1) : null }; }
  euInfl[key] = keep(x, prev.eu && prev.eu.inflation && prev.eu.inflation[key]);
}
const eu = { rates: euRates, inflation: euInfl };

// Financial stress (11 Dec 2026): latest value, change over about 4 weeks and the share of the history below it
function stressPoint(m, source, since) {
  if (!m || m.size < 100) return null;
  const k = [...m.keys()].sort(), last = k[k.length - 1], v = m.get(last), vals = k.map(x => m.get(x));
  const b = new Date(last + "T00:00:00Z"); b.setUTCDate(b.getUTCDate() - 28); const d4 = b.toISOString().slice(0, 10);
  let p4 = null; for (const x of k) { if (x <= d4) p4 = m.get(x); else break; }
  const below = vals.filter(x => x < v).length;
  return { value: +v.toFixed(3), date: last, chg_4w: p4 != null ? +(v - p4).toFixed(3) : null, pct: Math.round(below / vals.length * 100), since: since || k[0], n: vals.length, source };
}
const stress = {
  us: keep(stressPoint(await fredSeries("STLFSI4", "1993-12-31"), "St. Louis Fed Financial Stress Index (FRED STLFSI4; 0 = normal)"), prev.stress && prev.stress.us),
  ea: keep(stressPoint(await ecb("CISS/D.U2.Z0Z.4F.EC.SS_CIN.IDX", "1999-01-01"), "ECB Composite Indicator of Systemic Stress, euro area (CISS; 0 = no stress, 1 = maximum)"), prev.stress && prev.stress.ea),
};

// Recession watch (22 Dec 2026, context only): scripts/lib/recession.mjs
const pr = prev.recession || {}, since = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), recession = {};
{ const a = await treasury("daily_treasury_yield_curve", "10 Yr"), b = a && await treasury("daily_treasury_yield_curve", "3 Mo"); let m = null, src = "US Treasury, 10-year minus 3-month";
  if (a && b) { m = new Map(); for (const [d, v] of a) if (b.has(d)) m.set(d, v - b.get(d)); }
  if (!m || !m.size) { m = await fredSeries("T10Y3M", since(120)); src = "FRED T10Y3M"; }
  recession.t10y3m = keep(lastPoint(m, src), pr.t10y3m); }
{ let m = await fredSeries("SAHMREALTIME", since(500)), src = "FRED SAHMREALTIME"; if (!m) { m = sahmFrom(await blsSeries("LNS14000000")); src = "computed from the BLS unemployment rate (LNS14000000)"; }
  recession.sahm = keep(lastPoint(m, src, true), pr.sahm); }
recession.prob = keep(lastPoint(await fredSeries("RECPROUSM156N", since(500)), "FRED RECPROUSM156N (Chauvet and Piger)", true), pr.prob || FIRST_PROB);

const out = { updated: new Date().toISOString(), rates, inflation, eu, stress, recession, previous: prev.updated ? { updated: prev.updated, rates: prev.rates, inflation: prev.inflation } : null };
if (out.previous) { delete out.previous.rates?.source; }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`euro area: deposit ${eu.rates.dfr?.value ?? "∅"}%, 2y ${eu.rates.y2?.value ?? "∅"}, 10y ${eu.rates.y10?.value ?? "∅"}; HICP ${eu.inflation.hicp?.month ?? "∅"} ${eu.inflation.hicp?.yoy ?? "∅"}%, core ${eu.inflation.chicp?.yoy ?? "∅"}%`);
console.log(`stress: US ${stress.us?.value ?? "∅"} (rank ${stress.us?.pct ?? "∅"}%), euro area CISS ${stress.ea?.value ?? "∅"} (rank ${stress.ea?.pct ?? "∅"}%)`);
console.log(`recession watch: 10y-3m ${recession.t10y3m?.value ?? "∅"}, Sahm ${recession.sahm?.month ?? "∅"} ${recession.sahm?.value ?? "∅"}, probability ${recession.prob?.month ?? "∅"} ${recession.prob?.value ?? "∅"}%`);
console.log(`rates: 2y ${rates.y2?.value ?? "∅"}, 10y ${rates.y10?.value ?? "∅"}, real 10y ${rates.real10?.value ?? "∅"}; core PCE ${inflation.cpce?.month ?? "∅"} ${inflation.cpce?.yoy ?? "∅"}% y/y`);
