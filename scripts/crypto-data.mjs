// Crypto data for StockGlass and the stock-verdict skill: on-chain history (Coin Metrics Community, CC BY-NC 4.0),
// perpetual funding (OKX), the Crypto Fear & Greed Index (alternative.me) and total stablecoin supply (DefiLlama, 29 Nov 2026).
// Writes data/crypto-history.json. Exchange flows (FlowInExNtv / FlowOutExNtv / SplyExNtv) feed the on-chain flow lines (regime.js onchainFlows).
import fs from "node:fs";
import path from "node:path";
import { cycleReading, week7, HOLD } from "./crypto-cycle.mjs";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36";
const get = async (u, t = 30000) => { const r = await fetch(u, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(t) }); if (!r.ok) throw Error("HTTP " + r.status + " " + (await r.text()).slice(0, 200)); return r.json(); };
const METRICS = ["PriceUSD", "CapMrktCurUSD", "CapMVRVCur", "AdrActCnt", "TxCnt", "HashRate", "SplyCur", "FlowInExNtv", "FlowOutExNtv", "SplyExNtv"];
const watch = fs.readFileSync(path.join(ROOT, "watchlist.txt"), "utf8").split("\n").map(l => l.split("#")[0].trim()).filter(s => /-USD$/.test(s));
const assets = [...new Set(["btc", "eth", ...watch.map(s => s.replace(/-USD$/, "").toLowerCase())])];
// last saved file: a source that fails today keeps its previous data instead of being wiped from the page (27 Nov 2026)
let prev = {}; try { prev = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "crypto-history.json"), "utf8")); } catch {}
const kept = [];
const out = { updated: new Date().toISOString(), source: { onchain: "Coin Metrics Community API (CC BY-NC 4.0)", funding: "OKX public API", fng: "alternative.me Crypto Fear & Greed Index", stables: "DefiLlama stablecoins (total circulating, USD)" }, assets: {}, funding: {}, fng: null, stables: null };
for (const a of assets) {
  const rows = []; let url = `https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=${a}&metrics=${METRICS.join(",")}&frequency=1d&start_time=2010-01-01&page_size=10000&ignore_unsupported_errors=true&ignore_forbidden_errors=true`;
  try {
    while (url) { const j = await get(url); for (const d of j.data || []) rows.push([d.time.slice(0, 10), ...METRICS.map(m => d[m] != null ? +(+d[m]).toPrecision(8) : null)]); url = j.next_page_url || null; await new Promise(r => setTimeout(r, 700)); }
    // Coin Metrics publishes the newest day with price only for a while: drop trailing days missing MVRV that earlier days have (29 Nov 2026)
    const mi = METRICS.indexOf("CapMVRVCur") + 1; while (rows.length > 1 && rows.at(-1)[mi] == null && rows.some(r => r[mi] != null)) rows.pop();
    const have = METRICS.filter((m, k) => rows.some(r => r[k + 1] != null));
    const old = prev.assets?.[a];
    if (old?.rows?.length && rows.length < 0.9 * old.rows.length) throw Error(`only ${rows.length} days (had ${old.rows.length}): an incomplete answer`);
    out.assets[a] = { columns: ["date", ...METRICS], have, rows };
    console.log(`${a}: ${rows.length} days (${rows[0]?.[0]} → ${rows.at(-1)?.[0]}), metrics: ${have.join(", ")}`);
  } catch (e) { console.log(`${a}: no on-chain data (${e.message.slice(0, 120)})`);
    if (prev.assets?.[a]) { out.assets[a] = prev.assets[a]; kept.push(`${a} on-chain`); } }
}
for (const a of assets) {
  try { const j = await get(`https://www.okx.com/api/v5/public/funding-rate-history?instId=${a.toUpperCase()}-USDT-SWAP&limit=100`);
    const v = (j.data || []).map(x => [+x.fundingTime, +x.realizedRate]).sort((p, q) => p[0] - q[0]);
    if (v.length) { out.funding[a] = v; console.log(`${a} funding: ${v.length} periods`); }
  } catch (e) { console.log(`${a} funding: none (${e.message.slice(0, 80)})`); if (prev.funding?.[a]) { out.funding[a] = prev.funding[a]; kept.push(`${a} funding`); } }
}
try { const j = await get("https://api.alternative.me/fng/?limit=0"); out.fng = (j.data || []).map(x => [new Date(+x.timestamp * 1000).toISOString().slice(0, 10), +x.value]).sort(); console.log(`fng: ${out.fng.length} days`); } catch (e) { console.log("fng: none", e.message); if (prev.fng) { out.fng = prev.fng; kept.push("fear & greed"); } }
// total stablecoin supply in USD, daily, last 4 years (context line "Stablecoin supply")
try { const j = await get("https://stablecoins.llama.fi/stablecoincharts/all", 60000);
  const v = (Array.isArray(j) ? j : []).map(x => [new Date(+x.date * 1000).toISOString().slice(0, 10), x.totalCirculatingUSD && x.totalCirculatingUSD.peggedUSD]).filter(x => x[1] > 0)
    .map(x => [x[0], Math.round(x[1] / 1e6)]).slice(-1461);   // million USD
  if (v.length < 400) throw Error(`only ${v.length} days`);
  out.stables = v; console.log(`stables: ${v.length} days, last ${v.at(-1)[0]} ${v.at(-1)[1]} M$`);
} catch (e) { console.log("stables: none", e.message.slice(0, 120)); if (prev.stables) { out.stables = prev.stables; kept.push("stablecoin supply"); } }
if (kept.length) console.log(`::warning::kept the last saved data for: ${kept.join(", ")}`);
if (!out.assets.btc) { console.error("No Bitcoin data, today or saved: nothing written"); process.exit(1); }
fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data", "crypto-history.json"), JSON.stringify(out));

// ---- readings (data/crypto.json): crypto cycle phase per asset; same rule in the skill's scripts/crypto_reading.py ----
// Phase from MVRV (market value / realised value = price / average cost of all coins) and the 200-day average:
//   accumulation: MVRV <= 1 (price below holders' average cost) · distribution: MVRV in the top 10% of its last 4 years
//   bull: price above its 200-day average · bear: price below it. Coins without on-chain data use Bitcoin's phase.
//   The phase changes only after HOLD (7) days in a row outside the old one (27 Dec 2026).
// Scores (backtest 2012–2026 BTC, 2017–2026 ETH, see the skill's references/crypto.md; shrunk towards 5 for few cycles):
export const CPH = {
  accumulation: { lt: 6, tm: 5.5, label: "Accumulation", note: "Price is below the average cost of all coins (MVRV ≤ 1): holders are at a loss on average. In 2012–2026 Bitcoin was higher one year later on 98–100% of such days, but those days come from few bear markets: counted once per episode, it was higher in 5 of 7 cases, Ethereum in 4 of 11. The phase can last months." },
  bull: { lt: 6, tm: 6, label: "Bull market", note: "Price above its 200-day average with holders in profit but not euphoric: the trend phase of the cycle." },
  bear: { lt: 3.5, tm: 4, label: "Bear market", note: "Price below its 200-day average while holders are still in profit on average (MVRV > 1): historically weak — Bitcoin's median one-year return from such days was −9%, Ethereum's −26%. The cycle usually ends with a drop into accumulation (price under the average cost)." },
  distribution: { lt: 3.5, tm: 5, label: "Distribution", note: "MVRV in the top 10% of its last 4 years: holders sit on large profits and long-term holders sell into strength. Momentum can carry prices higher for weeks, but one-year returns from here have been poor since 2019." }
};
const RD = { updated: out.updated, method: "Crypto cycle phase: accumulation (MVRV ≤ 1), distribution (MVRV in the top 10% of its last 4 years), else bull (price above its 200-day average) or bear. The phase changes only after 7 days in a row outside the old one. Coins without on-chain data use Bitcoin's phase. Long-term phase scores: accumulation 6, bull 6, bear 3.5, distribution 3.5; timing: 5.5, 6, 4, 5.", phases: CPH, assets: {} };
for (const [a, A] of Object.entries(out.assets)) RD.assets[a] = cycleReading(A.rows, A.columns);
const btc = RD.assets.btc;
for (const r of Object.values(RD.assets)) if (r?.phase && r.days_outside > 0) r.phase_wait = `The newest day alone reads ${CPH[r.phase_today].label} (day ${r.days_outside} of the ${HOLD} in a row needed to change the phase).`;
for (const a of Object.keys(RD.assets)) { const r = RD.assets[a]; if (r && !r.phase && btc?.phase) Object.assign(r, { phase: btc.phase, ...(btc.phase_wait ? { phase_wait: btc.phase_wait } : {}), phase_source: "Bitcoin's cycle (no on-chain data for this coin)" }); }
for (const [a, v] of Object.entries(out.funding)) { const last = week7(v), f = last && last.reduce((p, q) => p + q[1], 0) / 7 * 365 * 100; if (RD.assets[a] && last) RD.assets[a].funding_annual = +f.toFixed(1); }   // paid over 7 days, whatever the number of settlements a day (audit F47)
for (const a of Object.keys(RD.assets)) {   // coins without on-chain data: Bitcoin's phase age, but their own price change since it began
  const r = RD.assets[a]; if (!r || r.mvrv != null || !btc?.phase_age) continue;
  const A = out.assets[a], pi = A.columns.indexOf("PriceUSD"), row = A.rows.find(x => x[0] >= btc.phase_age.since && x[pi] != null);
  Object.assign(r, { phase_age: { ...btc.phase_age, price_at_start: row ? row[pi] : null, change_since_start: row ? +((r.price / row[pi] - 1) * 100).toFixed(1) : null }, past_accumulation: btc.past_accumulation });
}
if (out.fng?.length) { const f = out.fng.at(-1); RD.fng = { date: f[0], value: f[1] }; }
fs.writeFileSync(path.join(ROOT, "data", "crypto.json"), JSON.stringify(RD, null, 1));
console.log("readings:", Object.entries(RD.assets).map(([a, r]) => `${a} ${r?.phase} (MVRV ${r?.mvrv ?? "–"}, ${r?.phase_source || ""})`).join("; "));
