import fs from "node:fs";
import path from "node:path";

// 12 Dec 2026: price history and analyst snapshot per watchlist stock, for the stock-verdict skill (its connectors cannot reach
// Yahoo for European listings). data/bars/<SYM>.json (daily ~320 bars + weekly 5 years + sector fund name), data/bars/<FUND>.json
// (sector fund weekly), data/bars/<BENCH>.json (SPY, ^STOXX, ^GSPTSE weekly), data/analyst/<SYM>.json (latest snapshot + one dated
// row per run). A stock whose data did not load keeps its previous file. Symbols keep their case; "^" becomes "_" in file names.
export function saveFiles(batch, root, day, now = new Date().toISOString()) {
  const fname = s => s.replace(/\^/g, "_").replace(/[^A-Za-z0-9._=-]/g, "_") + ".json";
  const bdir = path.join(root, "data", "bars"), adir = path.join(root, "data", "analyst");
  fs.mkdirSync(bdir, { recursive: true }); fs.mkdirSync(adir, { recursive: true });
  const read = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const bix = read(path.join(bdir, "index.json")) || { symbols: {}, funds: {}, benchmarks: {} }, aix = read(path.join(adir, "index.json")) || { symbols: {} };
  const src = "Yahoo Finance chart, saved by the StockGlass weekly run";
  let nb = 0, na = 0;
  for (const [sym, F] of Object.entries(batch.files || {})) {
    if (F?.bars && (F.bars.daily?.length >= 60 || F.bars.weekly?.length >= 53)) {
      fs.writeFileSync(path.join(bdir, fname(sym)), JSON.stringify({ ...F.bars, source: src, saved: now, run: day }));
      bix.symbols[sym] = { file: fname(sym), daily: F.bars.daily.length, weekly: F.bars.weekly.length, last_daily: F.bars.daily.at(-1)?.d || null, last_weekly: F.bars.weekly.at(-1)?.d || null, sector: F.bars.sector?.symbol || null, saved: now }; nb++;
    }
    if (F?.fund && F.fund.weekly?.length >= 53 && !bix.funds[F.fund.symbol]?.saved?.startsWith(now.slice(0, 10))) {
      fs.writeFileSync(path.join(bdir, fname(F.fund.symbol)), JSON.stringify({ symbol: F.fund.symbol, name: F.fund.name, weekly: F.fund.weekly, source: src, saved: now, run: day }));
      bix.funds[F.fund.symbol] = { file: fname(F.fund.symbol), name: F.fund.name, weekly: F.fund.weekly.length, last_weekly: F.fund.weekly.at(-1)?.d || null, saved: now };
    }
    if (F?.analyst) {
      const f = path.join(adir, fname(sym)), prev = read(f) || { history: [] }, A = F.analyst;
      const next = A.eps_estimates?.find(e => e.eps != null) || null;
      const row = { run: day, price: A.price, forward_pe: A.forward_pe, eps_fy: next?.fy ?? null, eps: next?.eps ?? null, analysts: next?.analysts ?? null, target_mean: A.target_mean, revision_pct_90d: A.revision?.pct_90d ?? null };
      const history = (prev.history || []).filter(h => h.run !== day).concat(row).sort((a, b) => a.run < b.run ? -1 : 1);
      fs.writeFileSync(f, JSON.stringify({ ...A, saved: now, run: day, history }));
      aix.symbols[sym] = { file: fname(sym), saved: now, runs: history.length }; na++;
    }
  }
  for (const [b, B] of Object.entries(batch.bench || {})) {
    fs.writeFileSync(path.join(bdir, fname(b)), JSON.stringify({ ...B, source: src, saved: now, run: day }));
    bix.benchmarks[b] = { file: fname(b), weekly: B.weekly.length, last_weekly: B.weekly.at(-1)?.d || null, saved: now };
  }
  bix.updated = now; aix.updated = now;
  bix.note = "Price history saved by the weekly run (Yahoo Finance chart). daily: d o h l c v, trading day of the exchange; weekly: d c, adjusted for dividends when weekly_adjusted is true, p = the same close without dividends. Read by the stock-verdict skill (scripts/sg_bars.py).";
  aix.note = "Analyst snapshot saved by the weekly run (Nasdaq consensus for US stocks, Yahoo/S&P Global consensus otherwise); history = one row per run. Read by the stock-verdict skill (scripts/sg_analyst.py).";
  fs.writeFileSync(path.join(bdir, "index.json"), JSON.stringify(bix)); fs.writeFileSync(path.join(adir, "index.json"), JSON.stringify(aix));
  return { bars: nb, analyst: na };
}
