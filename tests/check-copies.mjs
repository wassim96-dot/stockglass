// Copy check (27 Nov 2026): the rules that live in several files must give the same answers. No network.
// Runs each copy on the same inputs (the saved data files plus synthetic variants that reach every branch) and lists
// every input where two copies disagree. In the repo (CI):
//   regime.js  ↔ scripts/regime.py        fearZone, creditZone, ratesRead, inflationRead, btcCycle, onchainFlows, spxStats, liveFear, fearAt
//   decision.js ↔ scripts/decision.py    decide (decision file, with the bank and insurer models)
//   creditRead in today.html ↔ scripts/weekly_review.py credit_read
// With --skill <stock-verdict folder> (local check before a release; the skill is not in this repo), also:
//   scripts/regime.py = skill scripts/regime.py (same file, and same answers), data/glossary.json = skill assets/glossary.json,
//   view.js, view.css = skill assets/view.js, assets/view.css (byte-equal: the look, the colour rules and the card texts, 22 Dec 2026),
//   ltVol in index.html = skill scripts/ltvol.py lt_vol (6 Dec 2026),
//   WI_S / LW_S / LW_F / LW_C in index.html = skill score.py WI / LENS.balanced / LENS_ETF.etf / LENS_CRYPTO.crypto,
//   aurelionCheck in index.html = skill score.py aurelion_check (Aurelion card, 4 Dec 2026).
//   gateCore in index.html = skill score.py gate_core (coverage gate, 11 Dec 2026).
//   roicCore in index.html = skill score.py roic_core (audit M21, 12 Dec 2026).
//   stopGuide / finKindCore / ltTierPick / fwdEps in index.html = skill score.py stop_guide / fin_kind_core / lt_tier_pick / fwd_eps (audit of 20 Dec 2026); w200Core = w200_core (200-week average, 20 Dec 2026).
//   spanCagr / yoyGrowth / piotroskiF in index.html = skill score.py span_cagr / yoy_growth / piotroski_f (audit M07/M13, 11 Dec 2026).
// Usage: node tests/check-copies.mjs [--skill ../stock-verdict]      exit code 1 when a copy differs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as CC from "../scripts/crypto-cycle.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const P = f => path.join(ROOT, f), J = f => JSON.parse(fs.readFileSync(P(f), "utf8"));
const norm = v => JSON.parse(JSON.stringify(v ?? null));
// compare what the pages show; fields that exist in one copy only, for its own page, are left out
// liveFear: which live quotes were used is `used` in JS and `live_inputs` in Python; rv_expected is shown on the skill page only
const VIEW = { liveFear: o => o && (({ used, live_inputs, rv_expected, ...r }) => ({ ...r, used: used ?? live_inputs ?? null }))(o),
  creditRead: o => o && { status: o.status, col: o.col, lines: o.lines } };

export function same(a, b, at = "") {          // first difference, or null; numbers equal to 1e-9 (relative); a missing field = null
  if (a === undefined) a = null; if (b === undefined) b = null;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) ? null : `${at}: ${a} ≠ ${b}`;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b ? null : `${at}: ${JSON.stringify(a)?.slice(0, 160)} ≠ ${JSON.stringify(b)?.slice(0, 160)}`;
  if (Array.isArray(a) !== Array.isArray(b)) return `${at}: array vs object`;
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) { const d = same(a[k], b[k], `${at}.${k}`); if (d) return d; }
  return null;
}

// a top-level `function name(...) {...}` or `const name={...}` taken out of a page or script (brace matching, strings skipped)
export function extract(src, start) {
  const i = src.indexOf(start); if (i < 0) return null;
  let k = src.indexOf("{", i), depth = 0, q = null;
  for (let j = k; j < src.length; j++) {
    const ch = src[j];
    if (q) { if (ch === "\\") { j++; continue; } if (ch === q) q = null; else if (q === "`" && ch === "$" && src[j + 1] === "{") { /* template expression: braces balance */ } continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; continue; }
    if (ch === "{") depth++; else if (ch === "}" && --depth === 0) return src.slice(i, j + 1);
  }
  return null;
}
const fnFrom = (file, name) => { const s = extract(fs.readFileSync(P(file), "utf8"), `function ${name}(`); if (!s) throw Error(`${name} not found in ${file}`);
  return vm.runInNewContext(`(${s})`, PAGE_GLOBALS); };
const PAGE_GLOBALS = { isN: v => typeof v === "number" && isFinite(v), sum: x => x.reduce((p, q) => p + q, 0), last: x => x[x.length - 1] };   // helpers the page functions use
const objFrom = (file, name) => { const src = fs.readFileSync(P(file), "utf8"), m = new RegExp(`(?:const |,)\\s*${name}\\s*=\\s*\\{`).exec(src); if (!m) return null;
  const s = extract(src.slice(m.index + m[0].length - 1), "{"); if (!s) return null;
  return vm.runInNewContext(`(${s})`, {}); };

function python(calls, extra = []) {
  const out = execFileSync("python3", [P("tests/py_bridge.py"), ...extra], { input: JSON.stringify(calls), maxBuffer: 256 << 20 });
  return JSON.parse(out.toString());
}

// RSI context inputs: [[date, close], …] series (calendar days or weekdays; trend, crash, flat, short, with a null)
export function rsiFixtures() {
  const series = (n, weekdays, f) => { const o = []; let t = Date.UTC(2025, 0, 6), i = 0; while (o.length < n) { const d = new Date(t), wd = d.getUTCDay();
    if (!weekdays || (wd > 0 && wd < 6)) { o.push([d.toISOString().slice(0, 10), Math.round(f(i++) * 1e4) / 1e4]); } t += 864e5; } return o; };
  const up = i => 100 + i * 0.37 + 4.1 * Math.sin(i / 3.3), down = i => 300 - i * 0.61 + 6.3 * Math.sin(i / 2.7), crash = i => i < 300 ? 90 + 7 * Math.sin(i / 5.1) + i * 0.05 : 105 - (i - 300) * 1.9 + 3 * Math.cos(i);
  const out = [];
  for (const wd of [false, true]) for (const n of [10, 16, 40, 120, 420]) for (const f of [up, down, crash]) out.push(series(n, wd, f));
  out.push(series(60, true, () => 50));                                           // flat: no gains, no losses
  const withNull = series(80, true, up); withNull[30][1] = null; out.push(withNull);
  out.push([]);
  return out;
}

// closes for the bar windows (18 Dec 2026): lengths on both sides of 22/23 (1-month), 101/102 (volatility) and 253/254 (12-1)
export function barFixtures() {
  const f = (n, k) => Array.from({ length: n }, (_, i) => Math.round((100 + i * 0.21 * k + 6 * Math.sin(i / (2.3 + k)) + (i % 7) * 0.4) * 1e4) / 1e4);
  const out = [];
  for (const n of [5, 22, 23, 101, 102, 103, 253, 254, 255, 320]) for (const k of [1, -0.6]) out.push(f(n, k));
  out.push(Array.from({ length: 300 }, () => 50));   // flat
  return out;
}
// [date, close] pairs for the weekly beta: daily weekday series (2 years and more, and too short), one point per week, shifted market
export function betaFixtures() {
  const days = (n, step, f) => { const o = []; let t = Date.UTC(2023, 0, 2), i = 0; while (o.length < n) { const d = new Date(t), wd = d.getUTCDay();
    if (step === 7 || (wd > 0 && wd < 6)) o.push([d.toISOString().slice(0, 10), Math.round(f(i++) * 1e4) / 1e4]); t += 864e5 * (step === 7 ? 7 : 1); } return o; };
  const mk = i => 400 + i * 0.3 + 9 * Math.sin(i / 4.1) + 4 * Math.cos(i / 1.7), st1 = i => 100 + i * 0.1 + 3.2 * Math.sin(i / 4.1) + 2.5 * Math.sin(i / 2.9),
    st2 = i => 50 + 2.2 * Math.sin(i / 4.1 + 0.4) - 1.1 * Math.cos(i / 1.7) + (i % 5) * 0.3;
  const out = [];
  for (const [n, s] of [[520, 1], [560, 1], [400, 1], [130, 7], [80, 7]]) for (const f of [st1, st2]) out.push([days(n, s, f), days(n, s, mk)]);
  out.push([days(520, 1, st1), days(520, 1, () => 300)]);   // flat market: no variance
  return out;
}

// Aurelion card inputs: a base company and one change at a time on both sides of each threshold (values avoid exact halves)
export function auFixtures() {
  const base = { mcap: 5e9, cur: "USD", sector: "Technology Software", fcf: 4e8, fcf_avg5: 3e8, fcf_sum5: 1.81e9, ni_sum5: 1.6e9, n5: 5, conv: 110,
    nd_ebitda: 1.04, net_cash: false, dilut: -1.03, roic: 18.2, rev_cagr5: 9.06, rev_down5: 0, rev_years: 6, fcf_cagr5: 12.3, imp_g: 3.07,
    hi52: -12.4, surprise: 4.1, above50: true, rising200: true, mratio: .8 };
  const V = [{}, { mcap: 2.4e8 }, { mcap: 1.6e10 }, { cur: "EUR", usd: 1.17, mcap: 1.4e10 }, { cur: "GBp", usd: .0134, mcap: 3e10 }, { cur: "XYZ" }, { mcap: null },
    { sector: "Financial Services Banks—Regional" }, { sector: "Insurance" }, { sector: "Energy Oil & Gas E&P" }, { sector: "Basic Materials Gold", fcf_avg5: null },
    { fcf: -2e8 }, { fcf: null }, { fcf: 0 }, { nd_ebitda: 3.21 }, { nd_ebitda: 2.91 }, { nd_ebitda: null }, { nd_ebitda: null, net_cash: true }, { dilut: 5.32 }, { dilut: null },
    { roic: 11.93 }, { roic: null }, { fcf_sum5: 1.4e9 }, { n5: 2, conv: 87.3 }, { ni_sum5: -1e8, conv: null }, { fcf: 2.9e8 }, { fcf: 8.1e8 },
    { rev_cagr5: 4.87 }, { rev_down5: 2 }, { rev_years: 3 }, { rev_cagr5: null }, { imp_g: 11.4 }, { imp_g: null }, { fcf_cagr5: null, rev_cagr5: 2.1 }, { dilut: null, fcf_cagr5: 5.2 },
    { above50: false }, { above50: false, rising200: false }, { surprise: -3.3, above50: false }, { surprise: null, rising200: null }, { mratio: .43 }, { mratio: null },
    { above50: false, rising200: false, surprise: -6.2, hi52: -41.3 }, { above50: false, rising200: false, surprise: -6.2, hi52: -21.3 }, { imp_g: 14.1, hi52: -4.2 },
    { imp_g: 14.1, hi52: -4.2, sector: "Industrials Marine Shipping" }, { imp_g: 14.1, hi52: -31.2 }, { fcf: 1.2e8 }, { fcf: 9e7, fcf_cagr5: 31.2 }];
  return V.map(v => ({ ...base, ...v }));
}

// Long-term volatility inputs (6 Dec 2026): weekly series of several shapes and lengths (calm, wild, crash, flat, short, too short,
// with junk values), against sector series of other lengths, and without a sector. Values are rounded to 4 decimals.
export function lvFixtures() {
  const ser = (n, f) => Array.from({ length: n }, (_, i) => Math.round(f(i) * 1e4) / 1e4);
  const calm = i => 50 * Math.exp(0.002 * i + 0.012 * Math.sin(i / 2.3)), wild = i => 80 * Math.exp(0.004 * i + 0.09 * Math.sin(i / 1.7) + 0.05 * Math.cos(i / 4.1)),
    crash = i => i < 90 ? 120 + 6 * Math.sin(i / 3.1) + i * 0.3 : 147 - (i - 90) * 1.31 + 4 * Math.cos(i / 2.2), flat = () => 20, sect = i => 300 * Math.exp(0.0015 * i + 0.03 * Math.sin(i / 2.9)),
    tiny = i => 100 + 0.2 * Math.sin(i);
  const out = [];
  for (const f of [calm, wild, crash]) for (const n of [20, 30, 60, 104, 105, 130, 157, 200, 260]) for (const [sf, sn] of [[sect, 260], [sect, 120], [sect, 40], [tiny, 260], [null, 0]])
    out.push([ser(n, f), sf ? ser(sn, sf) : null, sf ? "XLK" : null]);
  out.push([ser(200, flat), ser(200, sect), "Flat sector"], [ser(200, sect), ser(200, flat), null], [[], ser(200, sect), "X"], [[1, null, 2, -3, "a", 4, ...ser(150, calm)], [0, ...ser(160, sect)], "Junk"]);
  // (M16, 11 Dec 2026) dated series joined by week: same weeks, a day apart, 4% and 10% of weeks missing, another period, short histories
  const dts = (n, off = 0, y0 = "2022-01-03") => Array.from({ length: n }, (_, i) => new Date(Date.parse(y0 + "T00:00:00Z") + (i * 7 + off) * 864e5).toISOString().slice(0, 10));
  const dated = (n, f, off, y0) => dts(n, off, y0).map((d, i) => [d, Math.round(f(i) * 1e4) / 1e4]);
  for (const n of [60, 106, 150, 157, 200]) {
    const st = dated(n, wild, 0);
    out.push([st, dated(n, sect, 0), "XLK"], [st, dated(n, sect, 1), "XLK"], [st, dated(n, sect, 0).filter((_, i) => i % 25), "XLK"], [st, dated(n, sect, 0).filter((_, i) => i % 10), "XLK"],
      [st, dated(n, sect, 0, "2015-01-05"), "XLK"], [st, null, null], [st, ser(n, sect), "XLK"]);
  }
  return out;
}

// decision file (22 Dec 2026): seeded random companies around every threshold, plus missing fields, splits, scale errors, other share classes
export function decisionFixtures(n = 260) {
  let z = 20261222; const rnd = () => (z = (z * 1103515245 + 12345) % 2147483648) / 2147483648, u = (a, b) => Math.round((a + (b - a) * rnd()) * 1e4) / 1e4, pick = a => a[Math.floor(rnd() * a.length)], maybe = (p, v) => rnd() < p ? null : v;
  const SEC = [["Technology", "Semiconductors"], ["Technology", "Software—Application"], ["Financial Services", "Banks—Regional"], ["Financial Services", "Credit Services"], ["Healthcare", "Biotechnology"], ["Industrials", "Specialty Industrial Machinery"],
    ["Consumer Defensive", "Discount Stores"], ["Energy", "Oil & Gas E&P"], ["", ""], ["Industrials", "Airports & Air Services"], ["Utilities", "Utilities—Diversified"], ["Consumer Cyclical", "Luxury Goods"]], T = ["XX", "MA", "FCFS", "BRK-B", "SNDK", "AZN"], out = [];
  for (let i = 0; i < n; i++) {
    const ny = pick([2, 4, 5, 6, 8]), g = u(-.08, .35), m = u(-.05, .42), sh0 = u(5e7, 5e9), dl = u(-.03, .05), y0 = 2026 - ny, spl = pick([null, null, 2, 10, 3, .125]), sy = Math.floor(rnd() * ny), restated = rnd() < .4, noSbc = rnd() < .25, miss = u(0, .12);
    let rev = u(1e8, 5e10); const annual = [];
    for (let k = 0; k < ny; k++) { rev *= 1 + g + u(-.05, .05); const op = rev * (m + u(-.03, .03)), ni = op * .8, sh = sh0 * Math.pow(1 + dl, k), pre = spl && k < sy ? spl : 1, d = sh / pre;
      annual.push({ end: `${y0 + k}-12-31`, rev, op: maybe(miss, op), ni, eps: maybe(miss, ni / (restated ? sh : d)), dsh: maybe(miss, rnd() < .04 ? d / 1e6 : d), shares: d * 1.01, ocf: maybe(miss / 3, op * u(.9, 1.4)), capex: rev * u(.01, .1), intang: maybe(.6, rev * .01), sbc: noSbc ? null : maybe(miss, rev * u(0, .15)),
        int: maybe(miss, rev * u(0, .05)), dep: maybe(miss, rev * .04), pretax: op * .95, tax: op * .2, debt: maybe(miss, pick([0, rev * u(.05, 1.5)])), cash: maybe(miss, rev * u(.02, .6)), equity: rev * u(-.1, 1.2), div: maybe(.4, ni * .3) }); }
    const L = annual[ny - 1], sh = sh0 * Math.pow(1 + dl, ny - 1), price = u(5, 900), sc = pick(SEC);
    out.push({ ticker: pick(T), sector: sc[0], industry: sc[1], today: pick(["2026-06-20", "2026-12-22", "2027-03-01"]), price: maybe(.02, price), shares: maybe(.02, rnd() < .06 ? sh / 10 : sh), mcap_ref: maybe(.5, price * sh * u(.93, 1.07)), annual,
      ttm: rnd() < .5 ? { end: "2026-09-30", rev: L.rev * 1.06, op: L.op, ocf: L.ocf, capex: L.capex, sbc: L.sbc, int: L.int, dep: L.dep, div: L.div } : null,
      balance: rnd() < .6 ? { end: "2026-09-30", debt: maybe(miss, L.debt), cash: L.cash, due12: maybe(.4, L.rev * u(0, .3)), due24: maybe(.6, L.rev * u(0, .6)) } : null,
      splits: rnd() < .5 ? null : spl ? [{ date: `${y0 + sy}-06-15`, ratio: spl }] : [], filing_flags: pick([null, [], [], ["late annual report"]]), currency_ok: rnd() < .03 ? false : true,
      settings: rnd() < .2 ? { req_low: .07, req_high: .12, cap: .1, loss_budget: .01 } : undefined, per_adr: rnd() < .05, ifrs: rnd() < .2 });
  }
  // a steady company with little debt, then one change at a time
  const B = k => Array.from({ length: 6 }, (_, i) => { const rev = 1e9 * Math.pow(1.07, i); return { end: `${2020 + i}-12-31`, rev, op: rev * .2 * k, ni: rev * .15 * k, eps: rev * .15 * k / 1e8, dsh: 1e8, shares: 1e8, ocf: rev * .2 * k, capex: rev * .04 * k, sbc: rev * .01, int: 1e6, dep: rev * .03, pretax: rev * .19 * k, tax: rev * .04 * k, debt: 2e8, cash: 1e8, equity: 9e8, div: 2e7 }; });
  const base = { ticker: "ST", sector: "Consumer Defensive", industry: "Packaged Foods", today: "2026-03-01", price: 25, shares: 1e8, annual: B(1), splits: [], filing_flags: [], currency_ok: true }, S = f => { const x = JSON.parse(JSON.stringify(base)); f(x); return x; };
  out.push(base, S(x => { x.annual = B(.25); x.annual.forEach(r => { r.equity = 6e9; }); }), S(x => { x.annual.at(-1).ocf = x.annual.at(-1).capex * 1.3; }), S(x => { x.annual.at(-1).ocf = 0; }), S(x => { x.annual.forEach(r => delete r.sbc); }), S(x => { x.annual.forEach(r => delete r.int); }),
    S(x => { x.annual.at(-1).debt = 4e9; }), S(x => { x.annual.forEach((r, i) => { r.dsh = 1e8 * Math.pow(1.05, i); }); }), S(x => { x.today = "2026-12-22"; }), S(x => { x.today = "2027-04-01"; }), S(x => { x.splits = null; x.annual.slice(0, 5).forEach(r => { r.dsh /= 10; r.eps *= 10; r.shares /= 10; }); }),
    S(x => { x.price = 400; }), S(x => { x.price = 14; }), S(x => { x.quality_view = { level: "low", why: "main patent expires in 2028" }; }), S(x => { x.quality_view = { level: "high" }; }), S(x => { x.ifrs = true; }), S(x => { x.sector = "Healthcare"; x.industry = "Biotechnology"; }), S(x => { delete x.annual.at(-1).debt; x.annual.at(-1).cash = null; }));
  // v9 (25 Dec 2026): newest growth from each source, one-year debt, splits before and after a jump, a missing year, an older interest, buybacks at the 15% limit, limits that cannot work, falling sales
  const Tt = (x, o) => { const L = x.annual.at(-1); x.today = "2026-12-22"; x.ttm = { ...L, end: "2026-09-30", ...o }; x.balance = { end: "2026-09-30", debt: 2e8, cash: 1e8, equity: 9e8 }; }, hf = (m, a, b) => ({ end: m === 9 ? "2026-09-30" : "2026-06-30", months: m, rev: a, op: a / 5, prev: { end: "2025-06-30", rev: b, op: b / 5 } });
  for (const g of [-.2, -.01, .02, .0651, .2]) { out.push(S(x => { Tt(x, {}); x.ttm.rev_prev = x.ttm.rev / (1 + g); }), S(x => { x.annual.at(-1).rev = x.annual.at(-2).rev * (1 + g); })); for (const m of [3, 6, 9]) out.push(S(x => { x.today = "2026-12-22"; x.balance = { end: "2026-06-30", debt: 2e8, cash: 1e8 }; x.settings = { max_age: 400 }; x.latest = hf(m, 8e8 * (1 + g), 8e8); })); }
  for (const [a, b] of [[4e8, 4.1e8], [1e8, 4e8], [3.2e8, 3.2e8], [0, 0]]) out.push(S(x => { x.balance = { end: "2025-12-31", debt: 5e8, cash: 1e8, due12: a, due24: b }; }));
  for (const y of ["2017-06-01", "2021-06-01", "2023-06-01", "2024-06-01", "2025-11-17"]) for (const k of [1, 3, 4]) out.push(S(x => { x.splits = [{ date: y, ratio: 2 }]; x.annual.slice(0, k).forEach(r => { r.dsh /= 2; r.shares /= 2; r.eps *= 2; }); }));
  for (const i of [1, 3, 4]) out.push(S(x => { x.annual.splice(i, 1); })); out.push(S(x => { Tt(x, { int: null, dep: null }); }), S(x => { Tt(x, { int: null }); x.balance.debt = 9e8; }), S(x => { Tt(x, { int: null }); x.annual.at(-1).debt = 0; x.balance.debt = 9e8; }), S(x => { x.annual.at(-1).debt = 3e9; x.annual.at(-1).ocf = null; }));
  for (const p of [.5, 1, 2, 4]) out.push(S(x => { x.price = p; })); for (const s of [{ req_low: .04 }, { req_low: .05 }, { req_low: .12, req_high: .08 }, { cap: 0 }, { loss_budget: -.01 }, { req_high: 2 }]) out.push(S(x => { x.settings = s; }));
  for (const e of [-9e8, -2.5e8]) for (const n of [2, 4, 6]) out.push(S(x => { x.annual.slice(-n).forEach(r => { r.equity = e; }); })); out.push(S(x => { x.annual.forEach((r, i) => { const k = Math.pow(.9, i) / Math.pow(1.07, i); for (const f of ["rev", "op", "ni", "ocf", "capex", "eps"]) r[f] *= k; }); }), S(x => { x.annual.forEach(r => { for (const f of ["op", "ni", "equity", "dsh", "shares"]) delete r[f]; }); x.quality_view = { level: "high", why: "x" }; }));
  // v11 (25 Dec 2026): missing debt, dates and terms; price dates; no debt line; hand-set limits that are not numbers
  for (const [a, b] of [[null, 1e8], [null, 2.4e8], [null, 5e8], [1e8, null], [4e8, null], [null, null], [3e8, 1e8]]) for (const dbt of [2e8, 5e8]) out.push(S(x => { Tt(x, {}); Object.assign(x.balance, { debt: dbt, due12: a, due24: b }); }), S(x => { Tt(x, {}); x.annual.at(-1).debt = dbt; Object.assign(x.balance, { debt: null, due12: a, due24: b }); }));
  for (const dt of ["2026-12-22", "2026-12-23", "2026-12-30", "2026-12-12", "2026-12-11", null]) out.push(S(x => { Tt(x, {}); x.price_date = dt; }));
  for (const [as, eq, cl] of [[2e9, 1.6e9, 3e8], [2e9, 1.2e9, 3e8], [9e9, 1e9, 3e8], [null, 1e9, 3e8]]) for (const nw of [0, 1]) out.push(S(x => { Tt(x, {}); const L = x.annual.at(-1); L.debt = 0; L.nodebt = 1; L.assets = as; L.equity = eq; L.cl = cl; x.balance = { end: nw ? "2026-09-30" : "2025-12-31", cash: 1e8, assets: as, equity: eq, cl, ...(nw ? {} : { debt: 0, nodebt: 1 }) }; }));
  for (const e of ["2025-10-31", "2025-06-30", "2024-12-31", "2026-05-31", "2026-06-10"]) out.push(S(x => { Tt(x, {}); x.annual.forEach(r => delete r.debt); x.balance = { end: e, debt: 2e8, cash: 1e8 }; }));
  out.push(S(x => { Tt(x, { op: null, pretax: null }); x.balance.debt = 9e8; }), S(x => { Tt(x, { op: null, pretax: null }); x.balance.debt = 6e8; }), S(x => { Tt(x, {}); x.annual.at(-1).ocf = null; }), S(x => { Tt(x, { int: 1e5 }); x.ifrs = true; x.ttm.lease = 1e6; }), S(x => { Tt(x, {}); x.lender = true; }), S(x => { Tt(x, {}); x.mcap_ref = x.price * x.shares * 1.25; }), S(x => { Tt(x, {}); x.mcap_ref = x.price * x.shares * .7; }));
  for (const f of ["2024-02-15", "2026-02-15"]) out.push(S(x => { x.annual.at(-1).filed = f; x.annual.slice(0, 3).forEach(r => { r.dsh /= 2; r.shares /= 2; r.eps *= 2; }); x.splits = [{ date: "2026-01-20", ratio: 2 }]; }));
  for (const s of [{ req_low: "0.08" }, { years: 3 }, { years: 0 }, { cost: .2 }, { cost: .999 }, { disc: .045 }, { req_low: .05, req_high: .05 }, { req_low: .3, req_high: .9 }]) out.push(S(x => { x.settings = s; })); for (const t of ["Unknown", "n/a", "Other", "Banking", "Investment Banking", "-"]) out.push(S(x => { x.sector = null; x.industry = t; }));
  out.push(S(x => { Tt(x, {}); x.ttm.rev_prev = x.ttm.rev * 1.6; }), S(x => { x.price = 3000; x.settings = { max_multiple: 1e6 }; }));
  // v12 (25 Dec 2026, third audit): one more missing figure, no debt line with large short-term liabilities, an old zero, limits out of range, a price dated a day later, falling sales, explicit "not a lender", a check that was not done
  for (const cl of [0, 5e7, 3e8, 9e8, null]) for (const nd of [1, null]) for (const d of [[0, null], [0, 0], [null, null], [5e7, null], [null, 4e8]]) out.push(S(x => { Tt(x, {}); const L = x.annual.at(-1); L.debt = 0; if (nd) L.nodebt = 1; x.balance = { end: "2026-09-30", cash: 1e8, assets: 2e9, equity: 1e9, cl, due12: d[0], due24: d[1], ...(nd ? { debt: 0, nodebt: 1 } : {}) }; }));
  for (const s of [{ years: 5.0 }, { g_floor: .6 }, { g_floor: 0 }, { old_margin: -.8 }, { old_margin: 0 }, { debt_max: -1 }, { cap: true }, { nonsense: .1 }, { max_age: 0 }, { cover_min: 2 }, { g_cap: 1.5 }, { zz: 1, aa: 1 }]) out.push(S(x => { x.settings = s; }));
  for (const g of [-.05, -.1, -.15, -.2, -.204, -.3]) for (const p of [10, 14, 25, 60]) out.push(S(x => { Tt(x, {}); x.ttm.rev_prev = x.ttm.rev / (1 + g); x.price = p; }));
  for (const l of [true, false, null]) out.push(S(x => { x.ticker = "FCFS"; x.lender = l; }), S(x => { x.sector = "Financial Services"; x.industry = "Credit Services"; x.lender = l; }));
  for (const o of [true, false]) for (const f of [null, [], ["x"]]) out.push(S(x => { x.filings_open = o; x.filing_flags = f; }));
  return out.concat(financialFixtures());
}

// banks and insurers (23 Dec 2026): random companies, then a steady bank and a steady insurer with one change at a time, both sides of every limit
export const steady = kind => { const bank = kind === "bank", eq = i => 5e10 * Math.pow(1.04, i);
  return { ticker: bank ? "BK" : "IN", sector: "Financial Services", industry: bank ? "Banks—Diversified" : "Insurance—Diversified", today: "2026-12-23", price: bank ? 62 : 70, shares: 1e9, splits: [], filing_flags: [], currency_ok: true,
    financial: { kind, currency: "EUR", standard: "IFRS", read: "2026-12-23", annual: Array.from({ length: 6 }, (_, i) => ({ end: `${2020 + i}-12-31`, ni: eq(i) * .12, equity: eq(i), intang: bank ? eq(i) * .1 : undefined, shares: 1e9, dps: eq(i) * .06 / 1e9, ...(bank ? { prov: 1e9, ppop: 9e9, ci: .5, cor: .003 } : { cr: .93, pyd: .02 }) })),
      ytd: { end: "2026-09-30", ni: 5.6e9, prov: 8e8, ppop: 7e9 }, ytd_prev: { end: "2025-09-30", ni: 5.4e9, prov: 7e8, ppop: 6.8e9 }, balance: { end: "2026-09-30", equity: 6.3e10, intang: bank ? 6.3e9 : undefined, shares: 1e9 },
      reg: bank ? { end: "2026-09-30", cet1: .145, cet1_req: .105, npl: .02, lcr: 1.5 } : { end: "2026-09-30", solvency: 2.1, solvency_basis: "Solvency II" }, sources: [] } }; };
export function financialFixtures(n = 160) {
  let z = 20261223; const rnd = () => (z = (z * 1103515245 + 12345) % 2147483648) / 2147483648, u = (a, b) => Math.round((a + (b - a) * rnd()) * 1e4) / 1e4, pick = a => a[Math.floor(rnd() * a.length)], maybe = (p, v) => rnd() < p ? null : v, out = [];
  for (let i = 0; i < n; i++) {
    const bank = rnd() < .5, x = steady(bank ? "bank" : "insurer"), F = x.financial, ny = pick([1, 3, 4, 6, 6]), ro = u(-.02, .24), gr = u(-.03, .09), dl = u(-.05, .05), miss = u(0, .1), n0 = u(2e8, 4e9), e0 = u(5e9, 1.5e11), us = rnd() < .3;
    F.standard = us ? "US GAAP" : "IFRS"; F.annual = F.annual.slice(-ny).map((r, k) => { const eq = e0 * Math.pow(1 + gr, k), ni = eq * (ro + u(-.03, .03)), sh = n0 * Math.pow(1 + dl, k); return { end: r.end, ni: maybe(miss / 4, ni), equity: maybe(miss / 3, eq), shares: maybe(miss, sh), dps: maybe(miss, Math.max(ni, 0) * u(.1, .9) / sh), ret: maybe(.6, ro),
      ...(bank ? { intang: maybe(miss / 3, eq * u(0, .3)), prov: maybe(miss, eq * u(0, .05)), ppop: maybe(miss, eq * u(.02, .25)), ci: maybe(miss, u(.3, .8)), cor: maybe(miss, u(0, .014)) } : { cr: maybe(miss, u(.85, 1.06)), pyd: maybe(miss, u(-.02, .05)) }) }; });
    if (rnd() < .2) { F.annual.at(-1).gain = e0 * u(-.02, .04); if (F.ytd && rnd() < .5) { F.ytd.gain = e0 * u(0, .02); F.ytd_prev.gain = maybe(.5, e0 * u(0, .02)); } }
    if (bank && rnd() < .2) F.annual.forEach(r => { if (r.equity) r.tangible = r.equity * .8; });
    const L = F.annual.at(-1), sh = n0 * Math.pow(1 + dl, ny - 1), eq = L.equity || e0;
    if (rnd() < .3) F.balance = null; else F.balance = { end: "2026-09-30", equity: eq * u(.95, 1.1), intang: maybe(miss, eq * .1), shares: maybe(miss, sh * u(.97, 1.01)) };
    if (rnd() < .3) { F.ytd = null; F.ytd_prev = null; } else { F.ytd.ni = eq * ro * u(.5, 1); F.ytd_prev.ni = maybe(miss, eq * ro * .7); if (rnd() < .1) F.ytd_prev.end = "2025-06-30"; }
    F.reg = bank ? { end: "2026-09-30", cet1: maybe(miss, u(.1, .18)), cet1_req: maybe(miss, u(.08, .12)), npl: maybe(.2, u(0, .08)), lcr: maybe(.2, u(.9, 2)) } : { end: pick(["2026-09-30", "2026-06-30", "2025-12-31"]), solvency: maybe(miss, u(1, 3)), solvency_basis: us ? "US statutory" : "Solvency II" };
    x.price = Math.max(eq, 1e9) / sh * u(.4, 3.2); x.shares = rnd() < .05 ? sh / 10 : sh * u(.9, 1.1); x.mcap_ref = maybe(.5, x.price * sh); x.splits = pick([null, [], [{ date: "2024-06-15", ratio: 2 }]]); x.filing_flags = pick([null, [], [], ["late annual report"]]); x.per_adr = rnd() < .05; x.currency_ok = rnd() < .03 ? false : true;
    x.today = pick(["2026-12-23", "2026-12-23", "2026-12-23", "2027-02-20", "2027-06-01"]); if (rnd() < .15) x.settings = { req_low: .07, req_high: .12, cap: .1, loss_budget: .01 }; out.push(x);
  }
  for (const k of ["bank", "insurer"]) {
    const S = f => { const x = JSON.parse(JSON.stringify(steady(k))); f(x, x.financial, x.financial.annual); out.push(x); };
    S(() => {}); for (const p of [10, 30, 45, 50, 55, 80, 100, 140, 300]) S(x => { x.price = p; });
    S(x => { delete x.financial; }); S((x, F) => { F.kind = k === "bank" ? "insurer" : "bank"; }); S((x, F) => { F.annual = []; }); S((x, F, A) => { A.at(-1).ni = -1e9; }); S((x, F, A) => { A.forEach(r => { r.ni /= 4; r.ci = .8; r.cr = .99; r.pyd = -.001; }); F.ytd.ni /= 4; F.ytd_prev.ni /= 4; });
    S((x, F, A) => { A.forEach(r => { r.ni /= 3; r.ci = .8; r.cor = .02; r.cr = .99; }); F.ytd.ni /= 3; F.ytd_prev.ni /= 3; }); S((x, F, A) => { A.forEach((r, i) => { r.shares = 1e9 * Math.pow(1.04, i); }); F.balance.shares = 1.22e9; x.shares = 1.22e9; }); S((x, F, A) => { A.forEach((r, i) => { r.ret = .1 + i / 100; if (i < 5) r.equity = null; }); });
    S(x => { x.quality_view = { level: "low", why: "a dated reason" }; }); S((x, F) => { F.annual = F.annual.slice(-3); }); S((x, F) => { F.balance = null; F.ytd = null; }); S((x, F) => { F.reg.end = "2025-12-31"; }); S((x, F) => { F.reg.end = "2025-10-01"; }); S((x, F) => { F.reg = {}; }); S((x, F, A) => { A.forEach(r => { r.dps = null; }); });
    S((x, F, A) => { delete A.at(-1).ni; }); S((x, F) => { delete F.ytd.ni; }); S((x, F) => { F.ytd_prev = null; }); S((x, F) => { F.ytd_prev = null; F.ytd.ni = -3e9; }); S((x, F) => { F.ytd.gain = 5e10; }); S((x, F) => { F.reg.cet1 = 14.6; F.reg.solvency = 211; }); S(x => { x.price = 1000; });
    for (const q of ["balance", "ytd", "ytd_prev", "reg"]) { S((x, F) => { delete F[q].end; }); S((x, F) => { for (const z of ["ni", "equity", "intang"]) if (F[q][z] != null) F[q][z] /= 1e3; }); }
    S((x, F, A) => { A.forEach(r => { delete r.pyd; }); F.reg.pyd = .02; });
    S((x, F) => { F.reg.solvency_basis = "US RBC"; }); S((x, F) => { F.reg.cet1 = .12; F.reg.cet1_req = .11; }); S((x, F, A) => { A.splice(4, 1); }); S((x, F, A) => { A.forEach(r => { delete r.equity; r.ret = .05; }); }); S((x, F, A) => { A.forEach(r => { r.ni = r.equity * .06; }); F.ytd = null; });
    const near = k === "bank" ? [["cet1", .115], ["cet1", .1149], ["npl", .05], ["npl", .0501], ["lcr", 1.1], ["lcr", 1.0999]] : [["solvency", 1.5], ["solvency", 1.4999]]; for (const [f, v] of near) S((x, F) => { F.reg[f] = v; });
    if (k === "insurer") for (const v of [2, 1.9999]) S((x, F) => { F.reg = { ...F.reg, solvency: v, solvency_basis: "US statutory" }; F.standard = "US GAAP"; });
    if (k === "bank") for (const v of [3.6e9, 3.7e9, 8e9]) S((x, F) => { F.ytd.prov = v; }); else for (const v of [.95, .9999, 1, 1.01]) S((x, F, A) => { A.forEach(r => { r.cr = v; }); }); if (k === "insurer") S((x, F, A) => { A.slice(-3).forEach(r => { r.pyd = -.001; }); });
  }
  return out;
}

// ---------- inputs: saved data + variants that reach every branch ----------
// coverage gate (11 Dec 2026, audit C02): group coverages around 40% / 50% / 70%, groups that do not apply (tw 0), counts around the minimum
// periods (audit M07): spans around 3/4/5 years ± 1 month, missing years, 52-53-week fiscal years, negative and zero values
export function periodFixtures() {
  const ys = (y0, n, md = "12-31", step = 365.25) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${y0}-${md}T00:00:00Z`) + Math.round(i * step) * 864e5).toISOString().slice(0, 10));
  const S = [];
  for (const md of ["12-31", "09-26", "01-31"]) for (const n of [3, 4, 5, 6, 7]) for (const step of [365.25, 364, 371]) {
    const d = ys(2018, n, md, step); S.push(d.map((x, i) => [x, 100 * 1.08 ** i]));
    S.push(d.map((x, i) => [x, i === 1 ? null : 100 + 10 * i]));               // a middle value missing (year present)
    S.push(d.filter((_, i) => i !== 1).map((x, i) => [x, 50 + 5 * i]));        // a fiscal year missing
    S.push(d.map((x, i) => [x, i === 0 ? -5 : 10 + i]), d.map((x, i) => [x, i === d.length - 1 ? -3 : 10 + i]), d.map((x, i) => [x, i === 0 ? 0 : 10 + i]));
  }
  S.push([], [["2024-12-31", 1]], [["2024-12-31", 1], ["2025-12-31", null]], [["2023-12-31", 1], ["2025-12-31", 2]], [["2025-06-30", 1], ["2025-12-31", 2]]);
  return S;
}
// Piotroski (audit M13): the nine tests on both sides of each comparison, missing fields, zero assets, fewer than three years
export function piotroskiFixtures() {
  const base = [{ ni: 80, ocf: 95, assets: 900, ltd: 300, ca: 400, cl: 300, shares: 100, gross: 400, rev: 1000 },
    { ni: 90, ocf: 110, assets: 1000, ltd: 280, ca: 420, cl: 300, shares: 100, gross: 420, rev: 1050 },
    { ni: 120, ocf: 130, assets: 1050, ltd: 250, ca: 470, cl: 310, shares: 99, gross: 470, rev: 1150 }];
  const out = [base];
  const tweaks = [["ni", -10], ["ocf", -5], ["ocf", 100], ["ltd", 400], ["ltd", 0], ["ca", 300], ["shares", 101], ["shares", 100], ["gross", 400], ["rev", 900], ["assets", 0], ["ltd", null], ["ocf", null], ["cl", 0]];
  for (const [k, v] of tweaks) for (const y of [0, 1, 2]) { const R = base.map(o => ({ ...o })); R[y][k] = v; out.push(R); }
  out.push(base.slice(1), base.slice(2), [], [{}, {}, {}]);
  return out;
}

// ROIC (audit M21): positive / zero / negative invested capital, operating-capital fallback, missing tax rate or parts
// audit of 20 Dec 2026: stop distances on both sides of 10% (sizing), sector texts (tech words beat bank/insurer/lender words),
// long-term label guard (score, gate level, valuation group, cuts), price check (implied vs delivered on both sides of ±2 points)
export function auditFixtures() {
  const stops = [null, 0, 0.05, 0.1, 3.3, 7.5, 9.99, 10, 10.01, 14.2, 20, 55];
  const texts = ["", "Banks - Regional Financial Services", "Insurance - Life", "Insurance Brokers", "Capital Markets", "Credit Services Financial Services",
    "Software - Application insurance", "Insurance software", "Banking software Technology", "Pawn shops", "specialty lender", "Consumer Finance",
    "Information Technology Services", "Semiconductors", "Major Banks Finance", "EDP Services banks", "Mortgage Finance", "Asset Management", null];
  const cuts = [7.5, 6.2, 4.5, 3, -1];
  const tiers = [];
  for (const sc of [null, 9.1, 7.5, 7.49, 6.2, 2.1]) for (const lv of ["full", "provisional"]) for (const v of [null, 2.3, 3.96, 4, 7.2]) tiers.push([sc, lv, v, cuts]);
  const pc = [[null, 5, "x"], [5, null, "x"], [4.1, 6.3, "FCF, 5 years"], [4, 6, "FCF, 5 years"], [8.4, 6.3, "revenue, 5 years"], [8.3, 6.3, "revenue, 3 years"], [-1.2, 3.4, "FCF, 5 years"], [3, 3, "FCF, 5 years"], [0, -2.5, "revenue, 5 years"]];
  // forward EPS (fwdEps): Dec and Sep year ends, dates early / mid / late in the fiscal year, one or two years ahead, a loss year, Feb year end
  const E = (...a) => a.map(([y, eps]) => ({ y, eps }));
  const fe = [];
  for (const [est, le] of [[E([2026, 5], [2027, 6], [2028, 7]), "2025-12-31"], [E([2026, 5]), "2025-12-31"], [E([2027, 7.2], [2028, 8.1]), "2026-09-26"], [E([2027, 7.2]), "2026-09-26"],
    [E([2026, -1.5], [2027, 2.25]), "2025-12-31"], [E([2026, 3.3], [2027, 3.9]), "2025-02-28"], [E([2025, 4], [2026, 4.4]), "2025-12-31"], [[], "2025-12-31"], [E([2026, 5]), "bad"]])
    for (const d of ["2026-01-05", "2026-06-30", "2026-07-03", "2026-12-20", "2027-01-15"]) fe.push([est, le, d]);
  // 200-week average (w200Core): lengths around 200 and 213, rising / falling / V-shaped series, given price or last close, bad values
  const ser = (n, f) => Array.from({ length: n }, (_, i) => Math.round(f(i) * 1000) / 1000);
  const w2 = [];
  for (const n of [0, 199, 200, 212, 213, 260]) for (const [f, p] of [[i => 50 + i * 0.37, null], [i => 300 - i * 0.61, 140.25], [i => 80 + Math.abs(i - 150) * 0.9 + Math.sin(i / 7) * 3, 101.5]]) w2.push([ser(n, f), p]);
  w2.push([[...ser(205, i => 40 + i * 0.2), null, "x", -3, 0], 61.75]);
  const syms = ["BRK.B", "brk/b", " BRK-B ", "BF.B", "MOG.A", "MA", "TTE.PA", "III.L", "ABX.TO", "SIVE.ST", "BTC-USD", "^GSPC", "ABCDEF.B", "7203.T", "X.AB", "", null];   // share classes and what must stay as it is
  return { stops, texts, tiers, pc, fe, w2, syms };
}

export function roicFixtures() {
  const out = [];
  for (const op of [200, -50, 0, null]) for (const tr of [.2, 0, null]) for (const [debt, eq, cash] of [[500, 800, 300], [10, -100, 50], [0, 0, 0], [null, 800, 300], [100, 50, 400]])
    for (const [as, cl] of [[2000, 400], [400, 150], [300, 400], [null, 400]]) out.push([op, tr, debt, eq, cash, as, cl]);
  return out;
}

export function gateFixtures() {
  const LW = { growth: 8, profit: 21, health: 9, value: 22, quality: 14, div: 3, ltvol: 7.5, tech: 0, mkt: 9.2 };
  const names = { growth: "Growth", profit: "Profitability", health: "Financial health", value: "Valuation", quality: "Quality", div: "Dividend", ltvol: "Long-term volatility", tech: "Technicals", mkt: "Market & sentiment" };
  const mk = c => Object.fromEntries(Object.keys(LW).map(k => [k, { cov: c[k] ?? 1, tw: c["tw_" + k] ?? 1, name: names[k] }]));
  const C = [{}, { ltvol: 0 }, { ltvol: 0, growth: .25 }, { profit: .49 }, { profit: .5 }, { value: .39 }, { health: 0, tw_health: 0 }, { health: 0 },
    { growth: .1, profit: .1, health: .1, value: .1, quality: .1, div: .1, ltvol: .1, mkt: .1 }, { growth: .3, profit: .3, value: .3, quality: .3 },
    { growth: .5, profit: .5, health: .5, value: .5, quality: .5, div: .5, ltvol: .5, mkt: .5 }, { growth: .7, profit: .7, health: .7, value: .7, quality: .7, div: .7, ltvol: .7, mkt: .7 },
    { growth: .69, profit: .69, health: .69, value: .69, quality: .69, div: .69, ltvol: .69, mkt: .69 },
    ...[.6957, .69996, .3962, .39996].map(v => ({ growth: v, profit: Math.max(v, .41), health: v, value: Math.max(v, .41), quality: v, div: v, ltvol: v, mkt: v })), ...[.6957, .69996].map(v => ({ growth: v, profit: v, health: v, value: v, quality: v, div: v, ltvol: v, mkt: v })), { mkt: 0, ltvol: 0, div: 0 }, { quality: .41, ltvol: .41 }];
  const out = [];
  for (const c of C) for (const [wn, kind] of [[20, "equity"], [11, "equity"], [12, "equity"], [9, "fund"], [10, "fund"], [8, "crypto"], [7, "crypto"], [20, "financial"], [20, "reit"], [20, "lender"]]) out.push([mk(c), LW, wn, kind]);
  return out;
}

export function fixtures() {
  const MK = J("data/market.json"), RG = J("data/regime.json"), MH = J("data/market-history.json"), CH = J("data/crypto-history.json");
  const F = [], CC = [], RGs = [], BTC = [], LIVE = [], CL = [];
  const cyc = (arr, k) => arr[k % arr.length];      // walk a list of values alongside a larger grid
  // values on both sides of every threshold used by the rules (VIX 40, VIX rank 10%, spreads 3 / 4.5 / 5 / 6 / 12 %, ranks 20 / 80 %,
  // 1- and 4-week change thresholds, real yield 2%, rate moves ±0.25 pt, inflation 2.5 / 3.5 % and ±0.3 pt)
  for (const phase of ["calm", "early", "peak", "fading", "fading_unconfirmed", "after"]) for (const vix of [14, 39.9, 40, 40.1]) for (const up of [true, false]) for (const bear of [true, false]) for (const p of [5, 9.9, 10, 11, 60])
    F.push({ ...MK, phase, vix, vix_pct: p, market: { ...(MK.market || {}), above_200d: up, bear_state: bear } });
  F.push(MK, null);
  const base = MK.credit_check || {};
  CC.push(base, null, { ...base, spreads: null }, { hy: { series: "HYG/IEF", chg_1w: -0.4, chg_4w: 1.1 }, spx: { chg_1w: 1, chg_4w: -2 } });
  const HYV = [2.6, 2.99, 3, 3.01, 3.7, 4.49, 4.5, 4.51, 4.99, 5, 5.01, 5.99, 6, 6.01, 7.1], C4 = [-0.9, -0.41, -0.4, -0.39, -0.1, 0, 0.39, 0.4, 0.41, 0.6], C1 = [-0.3, -0.21, -0.2, -0.19, 0, 0.19, 0.2, 0.21, 0.29];
  const PCT = [10, 19, 20, 21, 50, 79, 80, 81, 97], ADJ = [-1.1, -0.99, -0.6, -0.49, 0, 0.26, 0.49, 0.51, 0.99, 1.01];
  const CCC = [null, { value: 12, chg_4w: 1, chg_1w: 0.5 }, { value: 13.9, chg_4w: 1.4, chg_1w: 0.6 }, { value: 9.1, chg_4w: 0.1, chg_1w: 0 }, { value: 11.99, chg_4w: 1.01, chg_1w: -0.49 }, { value: 12.01, chg_4w: 0.99, chg_1w: 0.51 }, { value: 10, chg_4w: -1.2, chg_1w: -0.6 }];
  let k = 0;
  for (const v of HYV) for (const c4 of C4) for (const c1 of C1) { k++;
    const q = cyc(CCC, k), ig = { value: 0.98, chg_1w: cyc([-0.06, -0.04, 0, 0.04, 0.06], k), chg_4w: cyc([-0.11, -0.09, 0, 0.09, 0.11], k + 2), pct_3y: cyc(PCT, k + 3), date: "2026-11-24", stale: k % 5 === 0 };
    CC.push({ ...base, version: k % 17 === 0 ? undefined : base.version,
      spreads: { ...(base.spreads || {}), hy: { value: v, chg_1w: c1, chg_4w: c4, pct_3y: cyc(PCT, k), date: "2026-11-24", stale: k % 3 === 0 }, ig: k % 11 === 0 ? null : ig,
        ccc: q && { ...q, pct_3y: cyc(PCT, k + 5), date: "2026-11-24", stale: k % 4 === 0 } },
      hy_adj: k % 13 === 0 ? null : { chg_1w: cyc(ADJ, k), chg_4w: cyc(ADJ, k + 3) }, ig_adj: { chg_1w: cyc(ADJ, k + 1) / 2, chg_4w: cyc(ADJ, k + 4) / 2 },
      ust10: { value: 4.4, chg_1w: c1, chg_4w: -c4 }, spx: { chg_1w: -c1 * 5, chg_4w: cyc([-6, -2, 0, 2, 6], k) } });
  }
  RGs.push(RG, null, {});
  const INF = [2, 2.49, 2.5, 2.51, 3, 3.49, 3.5, 3.51, 4.2];
  for (const c of [-0.4, -0.26, -0.25, -0.24, 0, 0.24, 0.25, 0.26, 0.4]) for (const inv of [true, false]) for (const r10 of [1.6, 1.99, 2, 2.01, 2.4]) { k++;
    const hot = cyc(INF, k), yo = cyc([hot - 0.31, hot - 0.29, hot + 0.29, hot + 0.31, null], k);
    RGs.push({ ...RG, rates: { ...RG.rates, y2: { ...(RG.rates?.y2 || {}), value: 4.5, chg_1w: +(c * 0.6).toFixed(3), chg_4w: c }   /* not c / 2: an exact half (-0.125) rounds differently in JS (away from zero) and Python (to even) */, y10: { ...(RG.rates?.y10 || {}), value: inv ? 4.2 : 4.8 },
      real10: { ...(RG.rates?.real10 || {}), value: r10, chg_1w: c, chg_4w: k % 9 === 0 ? null : c } },
      inflation: Object.fromEntries(Object.entries(RG.inflation || {}).map(([key, x]) => [key, x && { ...x, ann3m: hot, yoy: yo }])) });
  }
  const btc = CH.assets.btc, fund = CH.funding && CH.funding.btc;
  const fngAt = cut => { const f = (CH.fng || []).filter(r => !cut || r[0] <= cut); return f.length ? f[f.length - 1][1] : null; };   // as index.html passes it
  // cycle tops, bottoms, recoveries and stress periods
  for (const cut of ["2015-01-14", "2017-12-17", "2018-12-15", "2019-06-26", "2020-03-13", "2020-10-21", "2021-04-14", "2021-07-20", "2021-11-10", "2022-06-18",
                     "2022-11-21", "2023-03-10", "2023-10-24", "2024-03-14", "2024-08-05", "2025-04-08", "2025-10-06", null]) {
    const rows = cut ? btc.rows.filter(r => r[0] <= cut) : btc.rows;
    BTC.push([{ ...btc, rows }, cut ? null : fund, fngAt(cut)]);
  }
  BTC.push([CH.assets.eth, null, null], [null, null, null]);
  // MVRV percentile on an exact half (22 Dec 2026: 630 of 6,000 days = 10.5% → JS 11, Python round() 10; both must round up)
  { const iM = btc.columns.indexOf("CapMVRVCur"), base = btc.rows.filter(r => r[0] <= "2025-10-06" && r[iM] != null).slice(-1000);
    const lower = base.slice(0, -1).map(r => r[iM]).sort((a, b) => a - b);
    for (const k of [105, 125]) { const last = [...base[999]]; last[iM] = (lower[k - 1] + lower[k]) / 2; BTC.push([{ ...btc, rows: [...base.slice(0, -1), last] }, null, null]); } }
  // on-chain flows (29 Nov 2026): exchange flows cut at several dates, synthetic stablecoin paths around the ±2% lines
  const OC = [], st = CH.stables || [];
  for (const cut of ["2021-11-10", "2022-06-18", "2022-11-12", "2024-03-14", "2025-04-08", null]) {
    for (const a of ["btc", "eth"]) { const A = CH.assets[a]; if (!A) continue; OC.push([{ ...A, rows: cut ? A.rows.filter(r => r[0] <= cut) : A.rows }, null, a.toUpperCase()]); }
  }
  for (const g of [-0.07, -0.021, -0.019, 0, 0.019, 0.021, 0.06]) OC.push([null, Array.from({ length: 120 }, (_, i) => ["2026-" + String(i).padStart(3, "0"), 1000 * Math.pow(1 + g, i / 30) + 0.37]), null]);
  if (st.length) OC.push([CH.assets.btc, st, "BTC"], [null, st.slice(0, 80), null]);
  // (30 Dec 2026) exchanges moving coins between their own wallets: just under and just over the limit, up and down, a missing day (not counted), 8 and 31 days ago (out of the window)
  const cols = ["date", "PriceUSD", "SplyCur", "FlowInExNtv", "FlowOutExNtv", "SplyExNtv"], dayN = i => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
  for (const [at, jump, gap] of [[498, 980, 0], [498, 1030, 0], [498, -1030, 0], [498, -1030, 1], [490, 1500, 0], [465, 1500, 0], [498, 0, 0]]) { let s = 1e5; OC.push([{ columns: cols, rows: Array.from({ length: 500 }, (_, i) => {
    s += (i % 7) * 10 - 30 + (i === at ? jump : 0); return [dayN(i + (gap && i >= at ? 1 : 0)), 100, 1e6, 200 + (i % 7) * 10, 230, s]; }) }, null, "BTC"]); }
  OC.push([null, null, null]);
  const R = MH.rows, c = Object.fromEntries(MH.columns.map((k, i) => [k, i]));
  for (let i = R.length - 60; i < R.length; i++) LIVE.push([{ columns: MH.columns, rows: R.slice(0, i) },
    { date: R[i][c.date], vix: R[i][c.vix], vix3m: R[i][c.vix3m], spx: R[i][c.spx], credit: R[i][c.credit] }, R[i][c.phase]]);
  // live credit estimate: saved fund closes (synthetic) and live prices up, down, missing; spread dates inside, before and
  // after the saved window
  const dates = Array.from({ length: 15 }, (_, i) => new Date(Date.UTC(2026, 10, 6 + i)).toISOString().slice(0, 10));
  const fc = { dates, HYG: dates.map((_, i) => 79 + i * 0.03), LQD: dates.map((_, i) => 108 - i * 0.02), IEF: dates.map((_, i) => 95 + i * 0.01), raw_last: { HYG: 78.6, LQD: 107.4, IEF: 94.9 } };
  for (const sd of ["2026-11-18", "2026-11-20", "2026-11-01", "2026-12-01"]) for (const [h, l, i] of [[78.9, 107.9, 95.3], [77.8, 106.2, 94.1], [null, 107.5, 95], [78.6, 107.4, null]])
    CL.push([{ ...base, durations: { HYG: 3.2, LQD: 8.3, IEF: 7.3 }, fund_closes: fc, spreads: { ...(base.spreads || {}),
      hy: { value: 3.72, date: sd, chg_1w: 0.29, chg_4w: 0.54, pct_3y: 97 }, ig: { value: 0.98, date: sd, chg_1w: 0.06, chg_4w: null, pct_3y: 88 }, ccc: { value: 14.05, date: sd, chg_4w: 0.84 } } },
      { HYG: h, LQD: l, IEF: i, t: 1795793000000 }]);
  CL.push([base, { HYG: 78, LQD: 107, IEF: 95 }], [null, null]);
  return { F, CC, RGs, BTC, OC, LIVE, CL, MH };
}

export function checkCopies({ skill = null, log = console.log } = {}) {
  const require = createRequire(import.meta.url), G = require(P("regime.js"));
  const X = fixtures(), problems = [];
  const cases = [];          // [label, js result, python call]
  X.F.forEach((f, i) => cases.push([`fearZone #${i}`, G.fearZone(f), { fn: "regime.fear_zone", args: [f] }]));
  X.CC.forEach((cc, i) => cases.push([`creditZone #${i}`, G.creditZone(cc), { fn: "regime.credit_zone", args: [cc] }]));
  X.RGs.forEach((rg, i) => { cases.push([`ratesRead #${i}`, G.ratesRead(rg), { fn: "regime.rates_read", args: [rg] }]);
    cases.push([`inflationRead #${i}`, G.inflationRead(rg), { fn: "regime.inflation_read", args: [rg] }]); });
  X.BTC.forEach((a, i) => cases.push([`btcCycle #${i}`, G.btcCycle(...a), { fn: "regime.btc_cycle", args: a }]));
  X.OC.forEach((a, i) => cases.push([`onchainFlows #${i}`, G.onchainFlows(...a), { fn: "regime.onchain_flows", args: a }]));
  X.LIVE.forEach(([h, live], i) => cases.push([`liveFear ${live.date}`, G.liveFear(h, live), { fn: "regime.live_fear", args: [h, live] }]));
  X.CL.forEach(([cc, live], i) => { const L = G.creditLive(cc, live);
    cases.push([`creditLive #${i}`, L, { fn: "regime.credit_live", args: [cc, live] }]);
    if (L) cases.push([`creditZone(live) #${i}`, G.creditZone(L), { fn: "regime.credit_zone", args: [L] }]); });
  for (const live of [null, { spx: 7000.5, date: "2099-01-04" }, { spx: null, date: "2099-01-04" }]) cases.push([`spxStats #${live ? live.spx : 0}`, G.spxStats(X.MH, live), { fn: "regime.spx_stats", args: [X.MH, live] }]);
  cases.push(["spxStats #short", G.spxStats({ columns: X.MH.columns, rows: X.MH.rows.slice(-200) }, null), { fn: "regime.spx_stats", args: [{ columns: X.MH.columns, rows: X.MH.rows.slice(-200) }, null] }]);
  for (const b of [0, 5]) cases.push([`fearAt back=${b}`, G.fearAt(X.MH, b), { fn: "regime.fear_at", args: [X.MH, b] }]);

  const compare = (label, cs, res) => {       // one line per function, with the first differing input
    const by = {};
    cs.forEach(([name, js], i) => { const r = res[i], fn = name.split(/[ #]/)[0] || "creditRead", b = by[fn] = by[fn] || { n: 0, bad: 0, first: null }, V = VIEW[fn] || (x => x);
      const d = r.err ? ` python error ${r.err}` : same(norm(V(norm(js))), norm(V(norm(r.ok))));
      b.n++; if (d) { b.bad++; b.first = b.first || `${name}${d}`; } });
    for (const [fn, b] of Object.entries(by)) {
      log(`${b.bad ? "FAIL" : "ok  "} ${label} ${fn}: ${b.n - b.bad}/${b.n} inputs agree`);
      if (b.bad) problems.push(`${label} ${fn}: ${b.bad} of ${b.n} inputs differ, first: ${b.first}`);
    }
  };
  compare("regime.js ↔ scripts/regime.py", cases, python(cases.map(c => c[2])));

  // decision file (22 Dec 2026, v13 on 25 Dec): decision.js = scripts/decision.py on random companies around every threshold
  const DX = require(P("decision.js")), RT = J("data/sector-routes.json"), dc = [];
  const FX = decisionFixtures(); FX.forEach((x, i) => { if (x.ttm && i % 3) Object.assign(x.ttm, { wd: i % 3 === 1 ? Math.abs(x.ttm.op || 1e8) * .6 : 0, gain: i % 2 ? x.ttm.rev * .05 : -x.ttm.rev * .02, disc: i % 5 ? null : x.ttm.rev * .04 }); });   // one-off items
  /* v13 (25 Dec 2026): a dated yield for every company (none, old, or half a date for a few), volatility, purchase tax, lease debt, accounts in another currency, spare cash, options */
  const YL = [["USD", .0502], ["EUR", .033], ["CHF", .0058], ["PLN", .0618], ["JPY", -.002], ["USD", .05]];
  FX.forEach((x, i) => { const [cur, y10] = YL[i % 6], date = i % 41 === 7 ? "2025-06-01" : i % 43 === 9 ? "2026-02" : new Date(Date.parse(x.today) - 9 * 864e5).toISOString().slice(0, 10); if (i % 47 !== 5) x.rate = { cur, y10, date };
    x.vol3y = i % 11 === 4 ? null : .15 + (i * 7 % 60) / 100; if (i % 5 === 2) x.buy_tax = .004; if (i % 7 === 3) x.rate_acc = i % 3 ? { cur: "USD", y10: .0502, date } : { cur: "TWD", y10: null }; if (i % 6 === 1 && x.balance) x.balance.leasedebt = 1.5e8; if (i % 8 === 5) (x.annual || []).forEach(r => { if (r.rev) r.lease = .03 * r.rev; });
    if (i % 9 === 4 && (x.annual || []).length) { const L = x.annual.at(-1), B = x.balance && x.balance.debt != null ? x.balance : L; B.cash = (B.debt || 0) + L.rev * (.1 + (i % 4) * .3); } if (i % 10 === 6 && (x.annual || []).length) { const L = x.annual.at(-1); if (L.dsh) L.dsh *= 1 + (i % 50) / 300; } });
  for (const x of [...FX]) { const o = DX.decide(x, RT); if (o.price && !x.mcap_ref) FX.push({ ...x, price: (o.price.low + o.price.high) / 2 }); }   // the same companies priced inside their range
  for (const x of [...FX]) { const o = DX.decide(x, RT); if (o.price && o.state !== "none" && !x.mcap_ref && o.price.low) FX.push({ ...x, price: o.price.low * .985 }, { ...x, price: o.price.high * 1.015 }); }   // just outside the range: too close to call
  { const H = J("tests/fixtures/heavy-case.json"); for (const k of [.3, .5, .7, .9, .96, 1, 1.04, 1.1, 1.3]) for (const q of [1, null]) FX.push({ ...H, price: H.price * k, annual: q ? H.annual : H.annual.map(r => ({ ...r, sbc: null })), ttm: q ? H.ttm : { ...H.ttm, sbc: null } }, { ...H, price: H.price * k, rate: { ...H.rate, date: "20261222" } }, { ...H, price: H.price * k, rate_acc: {} }); }   // v14: heavy investment and unknown pay in shares together; half-written dates
  FX.forEach((x, i) => dc.push([`decide #${i}`, DX.decide(x, RT), { fn: "decision.decide", args: [norm(x), RT] }]));
  compare("decision.js ↔ scripts/decision.py", dc, python(dc.map(c => c[2])));
  { const n = {}; dc.forEach(c => n[c[1].state] = (n[c[1].state] || 0) + 1); const miss = Object.keys(DX.STATES).filter(k => !n[k]); log(`${miss.length ? "FAIL" : "ok  "} decision fixtures reach every state (${JSON.stringify(n)})`); if (miss.length) problems.push("decision fixtures never reach: " + miss.join(", ")); }

  // creditRead copies
  const CRt = fnFrom("today.html", "creditRead"), cr = X.CC.map((cc, i) => [`creditRead #${i}`, CRt(cc)]);
  compare("creditRead today.html ↔ weekly_review.py", cr, python(X.CC.map(cc => ({ fn: "weekly.credit_read", args: [cc] }))));

  // both methods (26 Dec 2026): view.js both ↔ weekly_review.py both_read, every state against scores on both sides of the limit
  { const V = createRequire(import.meta.url)(P("view.js")), C = []; for (const s of [null, "none", "below", "in_range", "close", "price_high", "weak", "unsafe"]) for (const l of [null, 0, 6.2, 7.4, 7.5, 7.6, 10]) for (const p of [false, true]) C.push([s, l, p]);
    compare("both view.js ↔ weekly_review.py", C.map(a => { const { c, ...r } = V.both(...a); return [`both ${a}`, r]; }), python(C.map(a => ({ fn: "weekly.both_read", args: a }))));
    const K = [], naT = v => ({ na: `market cap about $${v} bn, outside Aurelion's $0.25–15 bn universe` });   // Minervini and Aurelion in one word, both sides of each limit
    for (const T of [null, {}, ...[[2, 11], [6, 10], [6, 11], [7, 11], [8, 10], [9, 11], [10, 11], [11, 11], [0, 9]].map(([a, b]) => ({ passed: 1, total: 5, full_passed: a, full_total: b }))]) K.push([T, null]);
    for (const A of [null, naT("81.5"), naT("0.2"), naT("1.0"), { na: "banks, insurers and other financials: free cash flow and EBITDA do not apply" }, { na: "market cap in US dollars not available" }, ...[0, 3, 4, 5, 6, 7].map(m => ({ met: m, total: 7, stage: "s2" }))]) K.push([{ full_passed: 8, full_total: 10 }, A]);
    compare("checks view.js ↔ weekly_review.py", K.map((a, i) => [`checks #${i}`, V.checks(...a)]), python(K.map(a => ({ fn: "weekly.checks_read", args: a }))));
    if (skill) compare("both view.js ↔ skill score.py", C.map(a => { const { c, ...r } = V.both(...a); return [`both ${a}`, r]; }), python(C.map(a => ({ fn: "skill_score.both_read", args: a })), ["--score", path.join(skill, "scripts/score.py")])); }

  if (skill) {
    const S = f => path.join(skill, f);
    const eqFile = (a, b, label) => { const ok = fs.existsSync(b) && fs.readFileSync(a, "utf8") === fs.readFileSync(b, "utf8");
      log(`${ok ? "ok  " : "FAIL"} ${label}`); if (!ok) problems.push(`${label}: files differ (or the skill copy is missing)`); };
    eqFile(P("scripts/regime.py"), S("scripts/regime.py"), "scripts/regime.py = skill scripts/regime.py");
    eqFile(P("scripts/decision.py"), S("scripts/decision.py"), "scripts/decision.py = skill scripts/decision.py");
    eqFile(P("data/ftt-fr.json"), S("assets/ftt-fr.json"), "data/ftt-fr.json = skill assets/ftt-fr.json");
    eqFile(P("data/sector-routes.json"), S("assets/sector-routes.json"), "data/sector-routes.json = skill assets/sector-routes.json");
    compare("regime.js ↔ skill regime.py", cases, python(cases.map(c => c[2]), ["--regime", S("scripts/regime.py")]));
    const gA = J("data/glossary.json"), gB = fs.existsSync(S("assets/glossary.json")) ? JSON.parse(fs.readFileSync(S("assets/glossary.json"), "utf8")) : null;
    const gd = gB ? same(gA, gB, "glossary") : "skill assets/glossary.json missing";
    log(`${gd ? "FAIL" : "ok  "} data/glossary.json = skill assets/glossary.json`); if (gd) problems.push(gd);
    for (const f of ["view.js", "view.css"]) eqFile(P(f), S("assets/" + f), `${f} = skill assets/${f}`);
    const K = python([{ fn: "skill_score.consts", args: [] }], ["--score", S("scripts/score.py")])[0];
    if (K.err) problems.push(`skill score.py constants: ${K.err}`);
    else for (const [js, py] of [["WI_S", K.ok.WI], ["LW_S", K.ok.LENS?.balanced], ["LW_F", K.ok.LENS_ETF?.etf], ["LW_C", K.ok.LENS_CRYPTO?.crypto]]) {
      const o = objFrom("index.html", js);
      if (o && "e200" in o) { o.s200 = o.e200; delete o.e200; }   // the page calls the 200-day indicator e200, the skill s200
      // by design: StockGlass has two scores, so the EPS surprise counts once in its entry timing; the skill counts it in its
      // third score (timing + guidance & news) and gives it 0 in timing. Every other weight must match.
      if (js === "WI_S" && o?.surprise && py?.surprise) { o.surprise = [o.surprise[0], 0]; log("     note: WI_S.surprise timing weight differs by design (no third score in StockGlass)"); }
      const z = x => x && Object.fromEntries(Object.entries(x).filter(([, v]) => !(Array.isArray(v) && v.every(w => w === 0))));   // a missing indicator = weight 0
      const d = same(norm(z(o)), norm(z(py)), js);
      log(`${d ? "FAIL" : "ok  "} index.html ${js} = skill score.py`); if (d) problems.push(`weights ${d}`);
    }
    // short-term setup score (28 Nov 2026): index.html setupScore = skill setup_score on technicals x full-check fixtures, and the same labels
    const html = fs.readFileSync(P("index.html"), "utf8"), sw = +(/SETUP_W=([\d.]+)/.exec(html) || [])[1];
    const SSf = vm.runInNewContext(`(${extract(html, "function setupScore(")})`, { SETUP_W: sw, SETUP_MIN: +(/SETUP_MIN=(\d+)/.exec(html) || [])[1] });
    const techs = [null, 0, 2.3, 4.1, 5.0, 6.04, 7.6, 10], fulls = [null, { passed: 0, total: 0 }, { passed: 0, total: 10 }, { passed: 4, total: 9 }, { passed: 5, total: 10 }, { passed: 7, total: 11 }, { passed: 9, total: 11 }, { passed: 11, total: 11 }];
    const ss = []; techs.forEach(t => fulls.forEach(f => { for (const d of [0, .01, .05, .11]) { const tt = t == null ? null : Math.round((t + d) * 100) / 100; ss.push([`setupScore #${ss.length}`, SSf(tt, f), { fn: "skill_score.setup_score", args: [tt, f] }]); } }));
    compare("index.html ↔ skill score.py", ss, python(ss.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // RSI context line (4 Dec 2026): index.html rsiNote = skill rsi_note on daily (crypto) and weekday (stock) series of several shapes and lengths
    const RNf = vm.runInNewContext(extract(html, "function rsiSeries(") + ";" + extract(html, "function rsiNote(") + ";rsiNote", {});
    const rn = rsiFixtures().map((x, i) => [`rsiNote #${i}`, RNf(x), { fn: "skill_score.rsi_note", args: [x] }]);
    compare("index.html rsiNote ↔ skill score.py rsi_note", rn, python(rn.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // weekly Bollinger context line (18 Dec 2026): index.html bollNote = skill boll_note on the same series as the RSI line
    const BNf = vm.runInNewContext(extract(html, "function bollNote(") + ";bollNote", {});
    const bn = rsiFixtures().map((x, i) => [`bollNote #${i}`, BNf(x), { fn: "skill_score.boll_note", args: [x] }]);
    compare("index.html bollNote ↔ skill score.py boll_note", bn, python(bn.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // bar windows and weekly beta (18 Dec 2026, audit 5/6): index.html barWin / weeklyBeta = skill bar_windows / weekly_beta
    const BWf = vm.runInNewContext(extract(html, "function barWin(") + ";barWin", {});
    const bw = barFixtures().flatMap((x, i) => [[`barWin #${i}`, BWf(x), { fn: "skill_score.bar_windows", args: [x] }], [`barWin #${i} (coin year)`, BWf(x, 365, 30), { fn: "skill_score.bar_windows", args: [x, 365, 30] }]]);
    compare("index.html barWin ↔ skill score.py bar_windows", bw, python(bw.map(c => c[2]), ["--score", S("scripts/score.py")]));
    const WBf = vm.runInNewContext(extract(html, "function weeklyBeta(") + ";weeklyBeta", {});
    const wb = betaFixtures().map((x, i) => [`weeklyBeta #${i}`, WBf(x[0], x[1]), { fn: "skill_score.weekly_beta", args: x }]);
    compare("index.html weeklyBeta ↔ skill score.py weekly_beta", wb, python(wb.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // Aurelion card (4 Dec 2026): index.html aurelionCheck = skill aurelion_check on inputs that cross every threshold and branch
    const AUf = vm.runInNewContext(html.slice(html.indexOf("const AU_FIN="), html.indexOf("function aurelionCheck(")) + extract(html, "function aurelionCheck(") + ";aurelionCheck", {});
    const au = auFixtures().map((x, i) => [`aurelionCheck #${i}`, AUf(x), { fn: "skill_score.aurelion_check", args: [x] }]);
    compare("index.html aurelionCheck ↔ skill score.py aurelion_check", au, python(au.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // dated exchange rates, the French tax on share purchases and the coin phases (25 Dec 2026): index.html fxTo / buyTax / CPH_LT, CPH_TM = skill fx_to / buy_tax / CRYPTO_PH
    { const day = "2026-12-25", RT_ = { fx: { date: "2026-12-18", per_eur: { EUR: 1, USD: 1.17, GBP: .87, CHF: .93 } } }, R = [RT_, { fx: { ...RT_.fx, date: "2026-10-01" } }, { fx: { ...RT_.fx, date: "2026-12-30" } }, {}], FXc = i => vm.runInNewContext(`const pence=c=>c==="GBp"||c==="GBX",isN=v=>typeof v==="number"&&isFinite(v);` + /const ageD=.*;/.exec(html)[0].replace("now=Date.now()", `now=Date.parse("${day}T00:00:00Z")`) + extract(html, "function fxTo(") + ";fxTo", { RATES: R[i] });
      const fx = R.flatMap((r, i) => [["USD", "EUR"], ["EUR", "USD"], ["GBp", "USD"], ["GBX", "EUR"], ["GBP", "GBP"], ["CHF", "USD"], ["XYZ", "USD"]].map(([a, b]) => [`fxTo #${i} ${a} ${b}`, FXc(i)(a, b), { fn: "skill_score.fx_to", args: [a, b, r, day] }]));
      compare("index.html fxTo ↔ skill score.py fx_to", fx, python(fx.map(c => c[2]), ["--score", S("scripts/score.py")]));
      const FT = J("data/ftt-fr.json"), BT = vm.runInNewContext("const FTT=null;" + extract(html, "function buyTax(") + ";buyTax", {}), nm = [...FT.companies, ...Object.values(FT.other_names).flat(), "Compagnie Générale des Établissements Michelin SCA", "Société Générale Société anonyme", "Societe Generale SA", "Airbus SE", "Générale de Santé", "Caisse Régionale de Crédit Agricole Mutuel de Paris", "Crédit Agricole S.A.", "Ubisoft Entertainment SA", "Apple Inc.", ""];
      const bt = nm.flatMap(x => ["X.PA", "X"].map(t => [`buyTax ${x} ${t}`, BT(x, t, FT), { fn: "skill_score.buy_tax", args: [x, t, day] }])); compare("index.html buyTax ↔ skill score.py buy_tax", bt, python(bt.map(c => c[2]), ["--score", S("scripts/score.py")]));
      if (!K.err) for (const [js, k] of [["CPH_LT", 0], ["CPH_TM", 1]]) { const d = same(vm.runInNewContext("(" + new RegExp(js + "=(\\{[^}]*\\})").exec(html)[1] + ")"), Object.fromEntries(Object.entries(K.ok.CRYPTO_PH).map(([p, v]) => [p, v[k]])), js); log(`${d ? "FAIL" : "ok  "} index.html ${js} = skill score.py CRYPTO_PH`); if (d) problems.push(d); } }
    // coverage gate (11 Dec 2026, audit C02): index.html gateCore = skill gate_core
    const GCf = vm.runInNewContext(html.slice(html.indexOf("const MIN_COV="), html.indexOf("\n", html.indexOf("const MIN_COV="))) + html.slice(html.indexOf("const GATE="), html.indexOf("\n", html.indexOf("const GATE="))) + extract(html, "function gateCore(") + ";gateCore", {});
    const gc = gateFixtures().map((x, i) => [`gateCore #${i}`, GCf(...x), { fn: "skill_score.gate_core", args: x }]);
    compare("index.html gateCore ↔ skill score.py gate_core", gc, python(gc.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // (25 Dec 2026) what a score is about must be measured: index.html gateLimit = skill gate_limit
    const GLf = vm.runInNewContext(extract(html, "function gateLimit(") + ";gateLimit", {}), gl = gateFixtures().slice(0, 60).flatMap((x, i) => [null, "none", "a reason"].map(w => { const g = GCf(...x); return [`gateLimit #${i} ${w}`, GLf(g, w), { fn: "skill_score.gate_limit", args: [g, w] }]; }));
    compare("index.html gateLimit ↔ skill score.py gate_limit", gl, python(gl.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // periods and Piotroski (11 Dec 2026, audit M07/M13): index.html spanCagr / yoyGrowth / piotroskiF = skill span_cagr / yoy_growth / piotroski_f
    const PCX = vm.runInNewContext("const isN=v=>typeof v===\"number\"&&isFinite(v);" + html.slice(html.indexOf("const cagr="), html.indexOf("\n", html.indexOf("const cagr="))) + html.slice(html.indexOf("const dDays="), html.indexOf("\n", html.indexOf("const dDays="))) + extract(html, "function spanCagr(") + extract(html, "function yoyGrowth(") + extract(html, "function piotroskiF(") + ";({spanCagr,yoyGrowth,piotroskiF})", {});
    const pc = [];
    periodFixtures().forEach((r, i) => { for (const n of [3, 5]) pc.push([`spanCagr #${i} n=${n}`, PCX.spanCagr(r, n), { fn: "skill_score.span_cagr", args: [r, n] }]); pc.push([`yoyGrowth #${i}`, PCX.yoyGrowth(r), { fn: "skill_score.yoy_growth", args: [r] }]); });
    piotroskiFixtures().forEach((R, i) => pc.push([`piotroskiF #${i}`, PCX.piotroskiF(R), { fn: "skill_score.piotroski_f", args: [R] }]));
    compare("index.html spanCagr / yoyGrowth / piotroskiF ↔ skill score.py", pc, python(pc.map(c => c[2]), ["--score", S("scripts/score.py")]));
    const RCf = vm.runInNewContext(extract(html, "function roicCore(") + ";roicCore", {});
    const rc = roicFixtures().map((x, i) => [`roicCore #${i}`, RCf(...x), { fn: "skill_score.roic_core", args: x }]);
    compare("index.html roicCore ↔ skill score.py roic_core", rc, python(rc.map(c => c[2]), ["--score", S("scripts/score.py")]));
    // audit of 20 Dec 2026: stopGuide / finKindCore / ltTierPick in index.html = skill stop_guide / fin_kind_core / lt_tier_pick
    {
      const line = k => html.slice(html.indexOf(k), html.indexOf("\n", html.indexOf(k)));
      const AX = vm.runInNewContext(extract(html, "function stopGuide(") + ";" + line("const FIN_RX=") + ";" + line("const LENDER_RX=").replace(/,\s*$/, "") + ";" + line("const NOT_FIN_RX=") + ";" + line("const LT_STRONG_VAL=")
        + ";" + extract(html, "function finKindCore(") + ";" + extract(html, "function ltTierPick(") + ";" + extract(html, "function fwdEps(") + ";" + extract(html, "function clsSym(") + ";" + extract(html, "function w200Core(") + ";({stopGuide,finKindCore,ltTierPick,fwdEps,clsSym,w200Core})", {});
      const F = auditFixtures(), ac = [];
      F.stops.forEach((x, i) => ac.push([`stopGuide #${i}`, AX.stopGuide(x), { fn: "skill_score.stop_guide", args: [x] }]));
      F.texts.forEach((x, i) => ac.push([`finKindCore #${i}`, AX.finKindCore(x), { fn: "skill_score.fin_kind_core", args: [x] }]));
      F.tiers.forEach((x, i) => ac.push([`ltTierPick #${i}`, AX.ltTierPick(...x), { fn: "skill_score.lt_tier_pick", args: x }]));
      F.fe.forEach((x, i) => ac.push([`fwdEps #${i}`, AX.fwdEps(...x), { fn: "skill_score.fwd_eps", args: x }]));
      F.syms.forEach(x => ac.push([`clsSym ${x}`, AX.clsSym(x), { fn: "skill_score.cls_sym", args: [x] }]));
      F.w2.forEach((x, i) => ac.push([`w200Core #${i}`, AX.w200Core(...x), { fn: "skill_score.w200_core", args: x }]));
      for (const sym of ["AAPL", "MSFT", "SPY", "TTE.PA", "GTT.PA"]) {   // saved weekly closes of the site
        try { const B = JSON.parse(fs.readFileSync(new URL(`../data/bars/${sym}.json`, import.meta.url), "utf8")); const c = (Array.isArray(B.weekly) ? B.weekly : []).map(w => w.c);
          if (c.length) ac.push([`w200Core ${sym}`, AX.w200Core(c, null), { fn: "skill_score.w200_core", args: [c, null] }]); } catch (e) { }
      }
      compare("index.html stopGuide / finKindCore / ltTierPick / fwdEps / clsSym / w200Core ↔ skill score.py (audit 20 Dec)", ac, python(ac.map(c => c[2]), ["--score", S("scripts/score.py")]));
    }
    // coin phase (27 Dec 2026): every day of the saved history (one-day and steady phase), and the full reading on the last 60 days
    { const CH = J("data/crypto-history.json").assets;
      const py = JSON.parse(execFileSync("python3", ["-c", `import json,sys
sys.path.insert(0, sys.argv[1])
import crypto_reading as C
A = json.load(open(sys.argv[2]))["assets"]; out = {}
for a in ("btc", "eth"):
    c = {k: i for i, k in enumerate(A[a]["columns"])}; R = [r for r in A[a]["rows"] if r[c["PriceUSD"]] is not None]; d = C.phase_series(R, c)
    keep = lambda r: {k: r.get(k) for k in ("date", "mvrv", "mvrv_7d", "phase", "phase_today", "days_outside")} | {"since": (r.get("phase_age") or {}).get("since"), "days": (r.get("phase_age") or {}).get("days")}
    out[a] = {"day": d, "steady": C.steady_phase(d), "read": [keep(C.cycle(A[a], x[0])) for x in R[-60:]]}
print(json.dumps(out))`, S("scripts"), P("data/crypto-history.json")], { maxBuffer: 256 << 20 }).toString());
      for (const a of ["btc", "eth"]) { const X = CH[a], c = Object.fromEntries(X.columns.map((k, i) => [k, i])), R = X.rows.filter(r => r[c.PriceUSD] != null), d = CC.phaseSeries(R, c);
        const read = R.slice(-60).map(x => { const r = CC.cycleReading(R.filter(y => y[0] <= x[0]), X.columns); return { date: r.date, mvrv: r.mvrv, mvrv_7d: r.mvrv_7d, phase: r.phase, phase_today: r.phase_today, days_outside: r.days_outside, since: r.phase_age?.since, days: r.phase_age?.days }; });
        const df = same(norm({ day: d, steady: CC.steadyPhase(d), read }), py[a], `coin phase ${a}`); log(`${df ? "FAIL" : "ok  "} crypto-cycle.mjs ↔ skill crypto_reading.py, ${a}: ${d.length} days`); if (df) problems.push(df); } }
    // Long-term volatility (6 Dec 2026): index.html ltVol = skill ltvol.py lt_vol on series that cross the 27/105/157-week limits, the floors and every branch
    const LVf = vm.runInNewContext(html.slice(html.indexOf("const LV_W="), html.indexOf("function ltVol(")) + extract(html, "function ltVol(") + ";ltVol", {});
    const lvc = lvFixtures().map((x, i) => [`ltVol #${i}`, LVf(...x), { fn: "skill_ltvol.lt_vol", args: x }]);
    compare("index.html ltVol ↔ skill ltvol.py lt_vol", lvc, python(lvc.map(c => c[2]), ["--score", S("scripts/score.py")]));
    if (!K.err) for (const [js, py] of [["TM_T_S", K.ok.TM_TIERS], ["TM_T_F", K.ok.TM_TIERS_ETF]]) {
      const m = new RegExp(`const ${js}=`).exec(html), seg = js === "TM_T_F" && m ? (() => { const st = new RegExp("const TM_T_S=").exec(html), e = html.indexOf(";", html.indexOf("]]", st.index)); return html.slice(m.index + 13, html.indexOf(";", m.index)).replace("TM_T_S", `(${html.slice(st.index + 13, e)})`); })() : m ? html.slice(m.index + m[0].length, html.indexOf(";", html.indexOf("]]", m.index)) ) : null;
      let arr = null; try { arr = vm.runInNewContext(`(()=>{const tiers=a=>a.map(([l,m],i)=>[[7.5,6.2,4.5,3,-1][i],l,m]);return ${seg}})()`, {}); } catch (e) { arr = null; }
      const d = arr ? same(arr.map(x => [x[0], x[1], x[2]]), (py || []).map(x => [x[0], x[1], x[2]]), js) : `${js} not found in index.html`;
      log(`${d ? "FAIL" : "ok  "} index.html ${js} labels = skill score.py`); if (d) problems.push(`labels ${d}`);
    }
  } else log("     (skill copies not checked: run with --skill <stock-verdict folder>)");

  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const i = process.argv.indexOf("--skill"), skill = i > 0 ? path.resolve(process.argv[i + 1]) : null;
  const pr = checkCopies({ skill });
  if (pr.length) { console.log(`\n${pr.length} difference(s):`); pr.forEach(p => console.log("  - " + p)); process.exit(1); }
  console.log("\nAll copies agree.");
}
