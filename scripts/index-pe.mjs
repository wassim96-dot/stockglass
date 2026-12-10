// Index valuations → data/index-pe.json (monthly job, index-pe.yml).
// Source: Siblis Research free API (no key; 500 requests/day per IP; non-commercial use, attribution
// "© Siblis Research, Ltd."; https://github.com/siblisresearch/global-equity-valuations-api).
// The free tier exposes selected month-end snapshots only (9 dates from Dec 2023 when this was written), so the file keeps every
// point it has ever seen and grows one month-end at a time: a 10-year baseline builds up from saved snapshots, never invented.
// Never writes a file that lost data: a series that fails keeps its earlier points.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getJSON, sleep } from "./lib/net.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "index-pe.json");
const BASE = process.env.SIBLIS_BASE || "https://siblisresearch.supabase.co/functions/v1/free-data-api";

// Indices the page and the skill can match to an ETF (key = Siblis ticker). US sector indices give no forward P/E.
export const INDICES = {
  SXXP: { name: "STOXX Europe 600", match: ["stoxx europe 600", "stoxx 600", "europe 600"] },
  CAC: { name: "CAC 40", match: ["cac 40", "cac40"] },
  DAX: { name: "DAX", match: ["dax"] },
  UKX: { name: "FTSE 100", match: ["ftse 100"] },
  USA: { name: "U.S. Large Cap (S&P 500-like)", match: ["s&p 500", "s&p500", "sp 500"] },
  NDX: { name: "NASDAQ 100", match: ["nasdaq 100", "nasdaq-100", "nasdaq100"] },
  "US-SMALL": { name: "U.S. Small Cap", match: ["russell 2000", "s&p 600", "small cap"] },
  WORLD: { name: "Developed World (MSCI World-like)", match: ["msci world", "ftse developed", "developed world"] },
  ACWI: { name: "Global (ACWI)", match: ["acwi", "all country world", "ftse all-world", "all-world"] },
  EMER: { name: "Emerging Markets", match: ["emerging"] },
};
export const RATIOS = { "pe-trailing": "pe", "pe-forward": "fpe", cape: "cape", "dividend-yield": "dy" };

// One API answer → {date: value}; tolerant of the date key's name ("trading_day (EOD)" today).
export function parseSeries(j) {
  const out = {};
  for (const p of (j && Array.isArray(j.data) ? j.data : [])) {
    const d = p["trading_day (EOD)"] ?? p.trading_day ?? p.date, v = Number(p.value);
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(v) && v > 0 && v < 1000) out[d] = Math.round(v * 100) / 100;
  }
  return out;
}

// Merge new points into the saved series (new value wins for the same date) and recompute "latest".
export function mergeIndex(old = {}, fresh = {}) {
  const series = { ...(old.series || {}) };
  for (const [k, pts] of Object.entries(fresh)) series[k] = Object.fromEntries(Object.entries({ ...(series[k] || {}), ...pts }).sort(([a], [b]) => (a < b ? -1 : 1)));
  const latest = {};
  for (const [k, pts] of Object.entries(series)) { const ds = Object.keys(pts); if (ds.length) { const d = ds[ds.length - 1]; latest[k] = pts[d]; latest[k + "_date"] = d; } }
  return { series, latest };
}

async function main() {
  const old = (() => { try { return JSON.parse(fs.readFileSync(OUT, "utf8")); } catch { return { indices: {} }; } })();
  const indices = {}; let got = 0, failed = 0;
  for (const [tk, meta] of Object.entries(INDICES)) {
    const fresh = {};
    for (const [ratio, key] of Object.entries(RATIOS)) {
      try { const s = parseSeries(await getJSON(`${BASE}/v1/${encodeURIComponent(tk)}/${ratio}`, { timeout: 20000 })); if (Object.keys(s).length) { fresh[key] = s; got++; } }
      catch (e) { failed++; console.log(`${tk} ${ratio}: ${e.message.slice(0, 120)}`); }
      await sleep(400);
    }
    const m = mergeIndex((old.indices || {})[tk], fresh);
    if (Object.keys(m.series).length) indices[tk] = { name: meta.name, match: meta.match, ...m };
  }
  console.log(`index-pe: ${got} series fetched, ${failed} failed`);
  if (!got) { console.log("no series fetched: previous file kept"); process.exit(failed ? 1 : 0); }
  const out = { updated: new Date().toISOString(), source: "Siblis Research free API (month-end snapshots)", attribution: "© Siblis Research, Ltd. Non-commercial use.",
    url: "https://siblisresearch.com/global-valuations-database/", method: "aggregate market cap / aggregate earnings; forward = next 12 months consensus; CAPE = price / 10-year average real earnings", indices };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  for (const [tk, x] of Object.entries(indices)) console.log(`${tk.padEnd(9)} P/E ${x.latest.pe ?? "∅"}  fwd ${x.latest.fpe ?? "∅"}  CAPE ${x.latest.cape ?? "∅"}  DY ${x.latest.dy ?? "∅"}  (${x.latest.pe_date || x.latest.fpe_date || "?"})`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
