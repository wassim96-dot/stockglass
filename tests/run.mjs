// StockGlass offline tests (27 Nov 2026): no network, about 20 seconds. Run before every pull request (the "Tests" workflow
// runs it on each one): node tests/run.mjs [--skill ../stock-verdict]
//  1. syntax: every script, regime.js and the inline scripts of the pages compile; Python scripts compile; shell scripts parse
//  2. data files: every data/*.json parses; the glossary entries have a name, a "what" text and aliases
//  3. replay of the nightly job: data/market-history.json rebuilt by market-fear.mjs build() gives the saved phases and bear
//     states on every day since 2009 (2020 and 2022 included)
//  4. replay of the live page: liveFear() on each of the last 60 saved days, given that day's quotes, gives the saved phase
//  5. Minervini block of index.html (also used by daily-minervini.mjs) runs on a rising and a falling series
//  6. network helper: an answer that stalls after its headers is cut at the timeout; dead routes are dropped
//  7. the whole page on 8 frozen symbols against hand calculations, with deliberate mistakes that must be noticed (tests/page.mjs, fixtures/page/)
//  8. copies of shared rules agree (tests/check-copies.mjs; skill copies too with --skill)
// Exit code 1 on any failure.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { checkCopies } from "./check-copies.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const P = f => path.join(ROOT, f), J = f => JSON.parse(fs.readFileSync(P(f), "utf8"));
const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); return cond; };
/* v13: the required return follows the 10-year yield. The engine tests use 5% (so 8–10% a year and 4% for ever, the figures worked out by hand for v9–v12) and a calm share, unless a test gives its own */
const withRate = D => ({ ...D, decide: (x, t) => D.decide({ rate: { cur: "USD", y10: .05, date: x.today }, vol3y: .2, ...x }, t) });
const run = (cmd, args) => { try { execFileSync(cmd, args, { stdio: "pipe" }); return null; } catch (e) { return (e.stderr || e.stdout || e.message).toString().trim().split("\n").slice(-3).join(" | "); } };
const section = t => console.log(`\n[${t}]`);

// 1. syntax
section("syntax");
for (const f of [...fs.readdirSync(P("scripts")).filter(f => f.endsWith(".mjs")).map(f => "scripts/" + f), ...fs.readdirSync(P("scripts/lib")).filter(f => f.endsWith(".mjs")).map(f => "scripts/lib/" + f), ...fs.readdirSync(P("tests")).filter(f => f.endsWith(".mjs")).map(f => "tests/" + f), "regime.js"]) {
  const e = run("node", ["--check", P(f)]); ok(!e, `${f} compiles${e ? ": " + e : ""}`);
}
for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith(".html"))) {
  const html = fs.readFileSync(P(f), "utf8"), rx = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi; let m, n = 0, bad = null;
  while ((m = rx.exec(html))) {
    const attrs = m[1] || ""; if (/\bsrc=/.test(attrs) || /type=["']?(application\/(ld\+)?json|text\/template)/.test(attrs) || !m[2].trim()) continue;
    n++; try { new vm.Script(m[2], { filename: f }); } catch (e) { bad = bad || `${e.message} (script ${n})`; }
  }
  ok(!bad, `${f}: ${n} inline script(s) compile${bad ? ": " + bad : ""}`);
}
for (const f of fs.readdirSync(P("scripts")).filter(f => f.endsWith(".py")).concat(["../tests/py_bridge.py"])) {
  const e = run("python3", ["-c", "import ast,sys; ast.parse(open(sys.argv[1]).read())", P("scripts/" + f)]); ok(!e, `${path.normalize("scripts/" + f)} compiles${e ? ": " + e : ""}`);
}
for (const f of fs.readdirSync(P("scripts")).filter(f => f.endsWith(".sh"))) { const e = run("bash", ["-n", P("scripts/" + f)]); ok(!e, `scripts/${f} parses${e ? ": " + e : ""}`); }

// 2. data files
section("data files");
for (const f of fs.readdirSync(P("data")).filter(f => f.endsWith(".json"))) { let e = null; try { J("data/" + f); } catch (x) { e = x.message; } ok(!e, `data/${f} parses${e ? ": " + e : ""}`); }
const GL = J("data/glossary.json"), badG = Object.entries(GL).filter(([, v]) => !v || !v.n || !v.w || !Array.isArray(v.a)).map(([k]) => k);
ok(!badG.length, `glossary: ${Object.keys(GL).length} entries with a name, a "what" text and aliases${badG.length ? "; missing in " + badG.join(", ") : ""}`);
// every tap-to-explain key the pages use exists in the glossary (28 Nov 2026): data-g="…" in the markup and code, Minervini
// rows (row("tt_…") / row("w_dir")), and the same in the skill's render.py when --skill is given. A missing key shows no ⓘ, silently.
{
  const si = process.argv.indexOf("--skill"), sk = si > 0 ? path.resolve(process.argv[si + 1]) : null;
  const files = ["index.html", "today.html", "history.html"].map(f => [f, fs.readFileSync(P(f), "utf8")]);
  if (sk && fs.existsSync(path.join(sk, "scripts/render.py"))) files.push(["skill render.py", fs.readFileSync(path.join(sk, "scripts/render.py"), "utf8")]);
  if (sk && fs.existsSync(path.join(sk, "scripts/score.py"))) files.push(["skill score.py", fs.readFileSync(path.join(sk, "scripts/score.py"), "utf8")]);
  for (const [f, src] of files) {
    const keys = new Set([...src.matchAll(/data-g=\\?"([a-z][a-z0-9_]*)\\?"/g)].map(m => m[1]).concat([...src.matchAll(/row\(\s*"((?:tt_|w_)[a-z0-9_]+)"/g)].map(m => m[1]))
      .concat([...src.matchAll(/["'](au_[a-z0-9_]+|rsi_ctx)["']/g)].map(m => m[1])));   // Aurelion card rows (4 Dec 2026)
    const miss = [...keys].filter(k => !GL[k]);
    ok(!miss.length, `${f}: ${keys.size} tap-to-explain keys all in the glossary${miss.length ? "; missing " + miss.join(", ") : ""}`);
  }
}
const MH = J("data/market-history.json"), C = Object.fromEntries(MH.columns.map((k, i) => [k, i]));
ok(MH.rows.length > 2500 && MH.rows.every((r, i) => i === 0 || r[C.date] > MH.rows[i - 1][C.date]), `market history: ${MH.rows.length} rows in date order`);

// 3. nightly job replay: the saved history rebuilt from its own inputs gives the same phases
section("replay: nightly market-fear job");
{
  const { build, reading } = await import(P("scripts/market-fear.mjs"));
  const mp = k => new Map(MH.rows.filter(r => r[C[k]] != null).map(r => [r[C.date], r[C[k]]]));
  const days = MH.rows.map(r => r[C.date]), S = build(days, mp("vix"), mp("vix3m"), mp("spx"), mp("credit"));
  // from 2009 (the first two years are the HAR model's warm-up): every phase and every bear-state flag must match
  const saved = new Map(MH.rows.map(r => [r[C.date], r])), T = S.filter(s => s.date >= "2009-01-01");
  const miss = T.filter(s => saved.get(s.date)[C.phase] !== s.phase || !!saved.get(s.date)[C.bear] !== !!s.bear);
  ok(T.length > 4000 && miss.length === 0, `build() on the saved inputs: ${T.length - miss.length}/${T.length} days since 2009 match (phase and bear state; ${T.filter(s => s.bear).length} bear days)${miss.length ? "; first: " + miss.slice(0, 3).map(s => `${s.date} ${s.phase}≠${saved.get(s.date)[C.phase]}`).join(", ") : ""}`);
  const R = reading(S); ok(R && typeof R.score === "number" && R.phase === MH.rows.at(-1)[C.phase], `reading() of the last day: ${R?.phase} ${R?.score}/10`);
}

// 4. live page replay
section("replay: live fear (page and skill)");
{
  const G = createRequire(import.meta.url)(P("regime.js")), R = MH.rows; let hit = 0, n = 0; const miss = [];
  for (let i = R.length - 60; i < R.length; i++) { n++;
    const L = G.liveFear({ columns: MH.columns, rows: R.slice(0, i) }, { date: R[i][C.date], vix: R[i][C.vix], vix3m: R[i][C.vix3m], spx: R[i][C.spx], credit: R[i][C.credit] });
    if (L && L.phase === R[i][C.phase]) hit++; else miss.push(`${R[i][C.date]} ${L?.phase}≠${R[i][C.phase]}`); }
  ok(hit === n, `liveFear(): ${hit}/${n} saved phases reproduced${miss.length ? "; " + miss.slice(0, 3).join(", ") : ""}`);
}

// 6d. plausibility checks before saving relay data (scripts/lib/sane.mjs)
section("plausibility checks (scripts/lib/sane.mjs)");
{
  const { historyProblems, priceJump } = await import(P("scripts/lib/sane.mjs"));
  const H = J("data/market-history.json"), c = Object.fromEntries(H.columns.map((k, i) => [k, i]));
  const S = H.rows.map(r => ({ date: r[c.date], vix: r[c.vix], spx: r[c.spx] }));
  ok(historyProblems(H, S).length === 0, "the saved history passes against itself");
  ok(historyProblems(H, S.map(s => ({ ...s, spx: s.spx * 1.1 }))).length > 0, "a series 10% off the saved closes is refused");
  ok(historyProblems(H, [...S.slice(0, -1), { ...S[S.length - 1], vix: 500 }]).length > 0, "a VIX of 500 is refused");
  ok(historyProblems(H, S.slice(-100)).length > 0, "a series that drops most saved days is refused");
  ok(historyProblems(null, S).length === 0, "first run (no saved history) passes");
  ok(priceJump(100, 170) && priceJump(100, 30) && !priceJump(100, 140) && !priceJump(null, 100), "price jump: more than 60% in a day is flagged");
}

// 4b. EPS fallback in merge(): a year without an EPS figure gets net income / diluted weighted shares, flagged as computed (10 Dec 2026, VeriSign case)
section("EPS fallback");
{
  const html = fs.readFileSync(P("index.html"), "utf8"), line = re => (html.match(re) || [""])[0];
  const a = html.indexOf("function merge(){"), b = html.indexOf("/* ---------- technicals");
  const code = [line(/^const YM=.*$/m), line(/^const YF1=.*$/m), html.slice(a, b)].join("\n");
  const ctx = vm.createContext({ Math, Date, Object, Array, Number, isFinite, sum: x => x.reduce((p, q) => p + q, 0), last: x => x[x.length - 1], S: null });
  let F = null, e = null;
  try { vm.runInContext(code, ctx);
    ctx.S = { yf: {}, sec: { annual: [{ end: "2024-12-31", rev: 1500, ni: 780, eps: 8.0, dsh: 97 }, { end: "2025-12-31", rev: 1600, ni: 800, dsh: 92 }] } };
    F = vm.runInContext("merge()", ctx); } catch (x) { e = x.message; }
  const L = F && F.A.at(-1), P0 = F && F.A.at(-2);
  ok(!e && L && Math.abs(L.eps - 800 / 92) < 1e-9 && L.epsC === 1 && P0.eps === 8 && !P0.epsC, `missing EPS = net income / diluted shares, flagged; reported EPS kept${e ? ": " + e : ""}`);
}

// 4b3. Nasdaq statements (11 Dec 2026): parsed from Nasdaq's tables (thousands of dollars), fill SEC's gaps in merge(), SEC wins
section("Nasdaq statements");
{
  const html = fs.readFileSync(P("index.html"), "utf8"), line = re => (html.match(re) || [""])[0];
  const a = html.indexOf("const NDF={"), b = html.indexOf("async function ndFinTask(");
  const m1 = html.indexOf("function merge(){"), m2 = html.indexOf("/* ---------- technicals");
  const code = [line(/^const nn=.*$/m), line(/^const YM=.*$/m), line(/^const YF1=.*$/m), html.slice(a, b), html.slice(m1, m2)].join("\n");
  const ctx = vm.createContext({ Math, Date, Object, Array, Number, String, parseFloat, isFinite, isN: v => typeof v === "number" && isFinite(v), sum: x => x.reduce((p, q) => p + q, 0), last: x => x[x.length - 1], S: null });
  const H = { value1: "Period Ending:", value2: "9/26/2026", value3: "9/27/2025", value4: "9/28/2024", value5: "9/30/2023" };
  const R = (l, ...v) => ({ value1: l, value2: v[0], value3: v[1], value4: v[2], value5: v[3] });
  const nd = { incomeStatementTable: { headers: H, rows: [R("Total Revenue", "$478,834,000", "$416,161,000", "$391,035,000", "$383,285,000"), R("Gross Profit", "$233,602,000", "$195,201,000", "$180,683,000", "$169,148,000"),
      R("Operating Income", "$158,063,000", "$133,050,000", "$123,216,000", "$114,301,000"), R("Interest Expense", "--", "--", "--", "--"), R("Net Income", "$132,175,000", "$112,010,000", "$93,736,000", "$96,995,000")] },
    balanceSheetTable: { headers: H, rows: [R("Cash and Cash Equivalents", "$36,305,000", "", "", ""), R("Short-Term Investments", "$20,417,000", "", "", ""), R("Short-Term Debt / Current Portion of Long-Term Debt", "$11,903,000", "", "", ""), R("Long-Term Debt", "$68,208,000", "", "", ""), R("Total Equity", "$112,093,000", "", "", "")] },
    cashFlowTable: { headers: H, rows: [R("Net Cash Flow-Operating", "$145,097,000", "", "", ""), R("Capital Expenditures", "-$9,041,000", "", "", "")] } };
  let A = null, F = null, e = null;
  try { vm.runInContext(code, ctx); ctx.D = nd; A = vm.runInContext("parseNdFin(D)", ctx);
    ctx.S = { ndf: A, yf: { annualOrdinarySharesNumber: [{ end: "2026-09-26", v: 1.5e10 }] }, sec: { annual: [{ end: "2025-09-27", rev: 416000000000, ni: 112000000000, eps: 7.4 }] } };
    F = vm.runInContext("merge()", ctx); } catch (x) { e = x.message; }
  const L = A && A.at(-1);
  ok(!e && A && A.length === 4 && A[0].end === "2023-09-30" && L.rev === 478834e6 && L.int === undefined && L.debt === 80111e6 && L.cash === 56722e6 && L.capex === -9041e6, `Nasdaq tables parsed: 4 years, dollars, "--" left empty, debt and cash summed${e ? ": " + e : ""}`);
  const y25 = F && F.A.find(x => x.end.startsWith("2025")), y26 = F && F.A.at(-1);
  ok(!e && F && F.A.length === 4 && y25.rev === 416e9 && y25.eps === 7.4 && y25.gross === 195201e6, "merge(): SEC wins where it answers, Nasdaq fills the rest");
  ok(!e && y26 && Math.abs(y26.eps - 132175e6 / 1.5e10) < 1e-9 && y26.epsC === 2 && y26.fcf === 136056e6, "merge(): no EPS and no weighted shares → net income / year-end shares (flag 2); FCF = OCF − capex");
}

// 4b4. No invented numbers (audit PR 1, 11 Dec 2026): the page never fills a missing input with 0, an older year, a default or a model.
// Static checks on the calculation code (full end-to-end parity fixtures come with PR 10), plus rfFor() run on dated yields.
section("No invented numbers");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const bad = [
    [/const va=t\.vol\|\|30/, "momentum: 30% volatility default (M17)"],
    [/clamp\(L\.tax\/L\.pretax,0,\.4\):\.25/, "ROIC: 25% tax default (N07)"],
    [/\(debt\|\|0\)\+\(eq\|\|0\)-\(cash\|\|0\)/, "invested capital: missing parts as 0 (M06)"],
    [/mcap\+\(debt\|\|0\)-\(cash\|\|0\)/, "enterprise value: missing parts as 0 (M09)"],
    [/inv=b\("inv"\)\|\|0/, "quick ratio: missing inventory as 0 (M06)"],
    [/ni\/eq\*100:last\(roes\)/, "ROE: older year when equity <= 0 (M06)"],
    [/fs="model: trailing EPS/, "forward P/E: model estimate (N01)"],
    [/nd\.beta!=null\?nd\.beta:1/, "cost of capital: beta 1 default (N15)"],
    [/\(RF\+beta\*ERP\)/, "cost of capital: constant risk-free rate (N15)"],
    [/lat\("div"\)&&sh\)dps=/, "dividend: look-back to an older year (M10)"],
    [/Math\.abs\(bb\|\|0\)\+Math\.abs\(dv\|\|0\)/, "payout yield: missing parts as 0 (M09)"],
  ];
  for (const [re, what] of bad) ok(!re.test(IX), `index.html has no ${what}`);
  const a = IX.indexOf("const rfFor="), b = IX.indexOf("\n", IX.indexOf("return age>=0", a));
  const ctx = vm.createContext({ Date, isN: v => typeof v === "number" && isFinite(v), RG: null });
  let e = null, r = {};
  try {
    vm.runInContext(IX.slice(a, b), ctx);
    const today = new Date().toISOString().slice(0, 10), old = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    ctx.RG = { rates: { y10: { value: 4.93, date: today, source: "US Treasury" } }, eu: { rates: { y10: { value: 3.2, date: old } } } };
    r.usd = vm.runInContext('rfFor("USD")', ctx); r.eur = vm.runInContext('rfFor("EUR")', ctx); r.gbp = vm.runInContext('rfFor("GBP")', ctx);
  } catch (x) { e = x.message; }
  ok(!e && r.usd && r.usd.v === 4.93 && r.eur === null && r.gbp === null, `rfFor(): fresh US yield used; a 20-day-old euro yield and an unknown market give no risk-free rate${e ? ": " + e : ""}`);
}

// 4b5. Formula bugs (audit PR 2, 11 Dec 2026): Beneish GMI, flat series, negative P/E, net cash with negative EBITDA, same-period interest cover.
section("Formula bugs");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const bad = [
    [/GM=\(\(P\.rev-P\.gross\)\/P\.rev\)\/\(\(L\.rev-L\.gross\)\/L\.rev\)/, "Beneish GMI as the cost-of-sales ratio (M01)"],
    [/pdi=s\?100\*a\/s:0;mdi=s\?100\*b\/s:0/, "ADX/DI set to 0 on a flat window (M02)"],
    [/set\("intCov",999,\{force:10\}\)/, "interest cover scored 10 without debt (N09)"],
    [/else if\(debt!=null&&cash>debt\)set\("ndEbitda",null,\{dd:"net cash",force:9\}\)/, "net cash scored without checking EBITDA (N09)"],
    [/op\/lat\("int"\)/, "interest cover mixing periods (N10)"],
  ];
  for (const [re, what] of bad) ok(!re.test(IX), `index.html has no ${what}`);
  const a = IX.indexOf("function rsiC("), b = IX.indexOf("\n", a);
  const ctx = vm.createContext({}); let e = null, flat, up, mixed;
  try { vm.runInContext(IX.slice(a, b), ctx);
    flat = vm.runInContext("rsiC(Array(40).fill(10))", ctx); up = vm.runInContext("rsiC(Array.from({length:40},(_,i)=>10+i))", ctx);
    mixed = vm.runInContext("rsiC(Array.from({length:40},(_,i)=>10+(i%2)))", ctx); } catch (x) { e = x.message; }
  ok(!e && flat === null && up === 100 && mixed > 0 && mixed < 100, `rsiC(): unchanged prices -> undefined, only gains -> 100, mixed in between${e ? ": " + e : ""}`);
}

// 4b6. EPS and trailing 12 months (audit PR 3, 11 Dec 2026): aligned consecutive quarters (M08), one EPS basis for growth (M03).
section("EPS and trailing 12 months");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const a = IX.indexOf("function merge(){"), b = IX.indexOf("/* ---------- technicals", a);
  const pre = IX.slice(IX.indexOf("const YM="), IX.indexOf("\n", IX.indexOf("const YF1=")) + 1);
  const ctx = vm.createContext({ S: {}, last: x => x[x.length - 1], sum: x => x.reduce((p, c) => p + c, 0) });
  let e = null;
  try { vm.runInContext(pre.replace(/^const /gm, "var ") + IX.slice(a, b), ctx); } catch (x) { e = x.message; }
  const qs = (ends, v) => ends.map(end => ({ end, v }));
  const Q4 = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"];
  const run = yf => { ctx.S = { yf }; return vm.runInContext("merge()", ctx); };
  let r1, r2, r3;
  if (!e) try {
    r1 = run({ quarterlyTotalRevenue: qs(Q4, 10), quarterlyNetIncome: qs(["2024-12-31", ...Q4.slice(0, 3)], 2) });   // net income lacks the latest quarter
    r2 = run({ quarterlyTotalRevenue: qs(["2024-12-31", ...Q4.slice(1)], 10) });                                       // a missing quarter (gap)
    r3 = run({ annualTotalRevenue: [{ end: "2026-06-30", v: 50 }], quarterlyTotalRevenue: qs(Q4, 10) });              // the year is newer than the quarters
  } catch (x) { e = x.message; }
  ok(!e && r1.T.rev === 40 && r1.T.ni == null && r1.T.end === "2025-12-31", `merge(): a field whose last four quarters differ from revenue's is left out of the trailing 12 months${e ? ": " + e : ""}`);
  ok(!e && r2 && r2.T.rev == null && r2.T.end == null, "merge(): quarters with a gap give no trailing 12 months");
  ok(!e && r3 && r3.T.rev == null, "merge(): quarters older than the latest fiscal year give no trailing 12 months");
  ok(/const serF=f=>\{const s0=A\.filter\(x=>x\[f\]!=null\),b2=f==="eps"&&s0\.length\?last\(s0\)\.epsC===2:null;/.test(IX)
    && /set\("epsYoY",yoyGrowth\(serF\("eps"\)\)\)/.test(IX), "EPS growth and EPS YoY compare years on one EPS basis only (M03)");
  ok(/ni:\["ProfitLossAttributableToOwnersOfParent","ProfitLoss"\]/.test(IX) && /dsh:\["AdjustedWeightedAverageShares"/.test(IX), "IFRS: net income attributable to shareholders first; diluted weighted shares read (M03)");
  const { toStatements } = await import(P("scripts/sec-statements.mjs"));
  const d = (start, end, val, form, filed) => ({ start, end, val, form, filed });
  const st = toStatements({ facts: { "us-gaap": {
    Revenues: { units: { USD: [d("2024-01-01", "2024-03-31", 100, "10-Q", "2024-05-01"), d("2024-01-01", "2024-06-30", 210, "10-Q", "2024-08-01"),
      d("2024-01-01", "2024-09-30", 330, "10-Q", "2024-11-01"), d("2024-01-01", "2024-12-31", 460, "10-K", "2025-02-01")] } },
    EarningsPerShareDiluted: { units: { "USD/shares": [d("2024-01-01", "2024-03-31", 1.01, "10-Q", "2024-05-01"), d("2024-01-01", "2024-06-30", 2.05, "10-Q", "2024-08-01"),
      d("2024-01-01", "2024-12-31", 4.37, "10-K", "2025-02-01")] } },
    WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [d("2024-01-01", "2024-03-31", 100, "10-Q", "2024-05-01"), d("2024-01-01", "2024-06-30", 101, "10-Q", "2024-08-01"),
      d("2024-01-01", "2024-12-31", 102, "10-K", "2025-02-01")] } } } } }, "TEST");
  const A = st.income.annualReports[0], qd = e => st.income.quarterlyReports.find(r => r.fiscalDateEnding === e) || {};
  ok(A.dilutedEPS === "4.37" && A.dilutedAverageShares === "102", "SEC statements: annual diluted EPS (with decimals) and diluted weighted shares (M03)");
  ok(qd("2024-03-31").dilutedEPS === "1.01" && qd("2024-06-30").dilutedEPS === "None" && qd("2024-12-31").dilutedEPS === "None"
    && qd("2024-12-31").dilutedAverageShares === "None" && st.balance.quarterlyReports.find(r => r.fiscalDateEnding === "2024-12-31")?.commonStockSharesOutstanding === "None",
    "SEC statements: per-share and share-count quarters are never year-to-date differences (Q4 shares were year − 9 months)");
}

// 4b6b. Half-year reporters and dates (12 Dec 2026): trailing 12 months from half-years, dd/mm/yyyy, a date beside each group score
section("Half-years and dates");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const a = IX.indexOf("function merge(){"), b = IX.indexOf("/* ---------- technicals", a);
  const pre = IX.slice(IX.indexOf("const YM="), IX.indexOf("\n", IX.indexOf("const YF1=")) + 1);
  const ctx = vm.createContext({ S: {}, last: x => x[x.length - 1], sum: x => x.reduce((p, c) => p + c, 0) });
  let e = null, h1, h2, h3;
  try { vm.runInContext(pre.replace(/^const /gm, "var ") + IX.slice(a, b), ctx); } catch (x) { e = x.message; }
  const run = yf => { ctx.S = { yf }; return vm.runInContext("merge()", ctx); };
  // Getlink-like: FY 2025 1595, H1 2025 739, H2 2025 856, H1 2026 824 → 1595 + 824 − 739 = 1680
  const halves = { annualTotalRevenue: [{ end: "2024-12-31", v: 1614 }, { end: "2025-12-31", v: 1595 }], annualNetIncome: [{ end: "2024-12-31", v: 317 }, { end: "2025-12-31", v: 320 }],
    quarterlyTotalRevenue: [{ end: "2025-06-30", v: 739 }, { end: "2025-12-31", v: 856 }, { end: "2026-06-30", v: 824 }],
    quarterlyNetIncome: [{ end: "2025-06-30", v: 113 }, { end: "2025-12-31", v: 207 }, { end: "2026-06-30", v: 118 }] };
  if (!e) try {
    h1 = run(halves);
    h2 = run({ ...halves, quarterlyTotalRevenue: [{ end: "2025-06-30", v: 372 }, { end: "2025-12-31", v: 1223 - 300 }, { end: "2026-06-30", v: 824 }] });   // halves that do not add up to the year
    h3 = run({ ...halves, quarterlyTotalRevenue: [{ end: "2025-06-30", v: 739 }, { end: "2025-12-31", v: 856 }] });   // nothing after the fiscal year
  } catch (x) { e = x.message; }
  ok(!e && h1.T.rev === 1680 && h1.T.ni === 325 && h1.T.end === "2026-06-30" && h1.T.start === "2025-07-01" && h1.T.basis === "half-years", `merge(): half-year reporter → fiscal year + current half − the same half a year earlier${e ? ": " + e : ""}`);
  ok(!e && h2 && h2.T.rev == null && h2.T.end == null, "merge(): vendor periods that do not add up to the fiscal year are not used as half-years");
  ok(!e && h3 && h3.T.end == null, "merge(): no half after the fiscal year → no trailing 12 months");
  // (18 Dec 2026, audit P01) the latest balance sheet is one date: a field last reported on an older quarter is not mixed in
  let bq = null;
  if (!e) try { bq = run({ ...halves, quarterlyTotalDebt: [{ end: "2026-03-31", v: 900 }, { end: "2026-06-30", v: 1000 }], quarterlyStockholdersEquity: [{ end: "2026-06-30", v: 500 }],
    quarterlyCurrentAssets: [{ end: "2026-03-31", v: 77 }] }).B; } catch (x) { e = x.message; }
  ok(!e && bq && bq.end === "2026-06-30" && bq.debt === 1000 && bq.equity === 500 && bq.ca == null, "merge(): latest balance sheet keeps only fields reported on its newest date (B.end)");
  ok(/const bal=\(\.\.\.fs\)=>bNew&&fs\.every\(f=>B\[f\]!=null\)/.test(IX) && /set\("de",eqE>0&&debtE!=null/.test(IX) && /const ev=mcap!=null&&debtN!=null&&cashN!=null\?mcap\+debtN-cashN/.test(IX)
    && /peOwn=eps>0&&px&&!S\.clsWarn\?px\/eps:null,pe=peOwn\|\|nd\.pe/.test(IX), "point-in-time ratios from one balance-sheet date; P/E = price ÷ EPS first (vendor P/E only as fallback and cross-check)");
  // (18 Dec 2026, PR B) returns on average capital; technicals-only setup label
  {let ac=null;try{const a0=IX.indexOf(" const capPts="),a1=IX.indexOf(" const[ceA,ceS]=");const c2=vm.createContext({DMY:d=>d});
    vm.runInContext("var A=[{end:'2024-12-31',equity:600,assets:1600},{end:'2025-12-31',equity:800,assets:2000}],B={},bNew=false,T={},L=A[1];"+IX.slice(a0,a1).replace(/\bconst /g,"var ")+";this.r1=avgCap(['equity'],false);this.r2=avgCap(['equity'],true)",c2);ac=c2}catch(x){e=x.message}
   ok(ac&&ac.r1[0].equity===700&&/^average capital 2024-12-31 and 2025-12-31/.test(ac.r1[1])&&ac.r2[0]==null, `avgCap: average of the balance sheets at the start and end of the period (ROE 150 / 700); no period end → none${e?": "+e:""}`)}
  ok(/"Technicals only\."/.test(IX)&&!/\(half\)/.test(IX)&&/technicals_only:S\.tscore!=null/.test(IX), "trend strength: the page says it is technicals only and never that Minervini counts for half");
  ok(/LENDERS=new Set\(\["FCFS","EZPW"/.test(IX) && /S\.isLender\?"lender"/.test(IX) && /lender:"consumer and specialty lenders/.test(IX), "consumer and specialty lenders get no generic long-term score (sector model), payment networks stay scored");
  const line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  let D = null;
  try { const c2 = vm.createContext({}); vm.runInContext(IX.slice(IX.indexOf("const p2=n=>"), IX.indexOf("const money=")).replace(/^const /, "var ") + ";this.DMY=DMY;this.DMYT=DMYT", c2); D = c2; } catch (x) { e = x.message; }
  ok(D && D.DMY("2026-06-30") === "30/06/2026" && D.DMY(Date.UTC(2026, 11, 12, 12)) === "12/12/2026" && /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(D.DMYT(Date.now())) && D.DMY(null) === "",
    "DMY: ISO days read as written (30/06/2026), timestamps as dd/mm/yyyy, nothing for no date");
  ok(!/toLocale(Date|Time)?String\(undefined/.test(IX) && !/month:"short"/.test(IX) && !/toLocale(Date|Time)?String\(undefined/.test(fs.readFileSync(P("today.html"), "utf8"))
    && !/toLocaleDateString\(undefined/.test(fs.readFileSync(P("history.html"), "utf8")), "pages: no locale date formats left (every date is dd/mm/yyyy)");
  ok(/const GRP_T=\{tech:"P",risk:"W",ltvol:"W",growth:"S",profit:"F",quality:"F",health:"FB",div:"DF",value:"PF",mkt:"E"/.test(IX) && /function grpTime\(k\)/.test(IX)
    && /sub:cmpT\(grpTime\(k\)\)/.test(IX) && /group_dates:Object\.fromEntries/.test(IX),
    "every group score shows when it was measured (under the group title, batch group_dates)");
}

// 4b7. Coverage gate (audit PR 4, 11 Dec 2026): no long-term score on too little evidence (C02); weighted indicators only.
section("Coverage gate");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  let e = null, GC = null;
  try {
    const line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
    const a = IX.indexOf("function gateCore("), b = IX.indexOf("\n}", IX.indexOf("return{ok:", a));
    GC = vm.runInNewContext(line("const MIN_COV=") + ";" + line("const GATE=") + ";" + IX.slice(a, IX.indexOf("function ltGate(", a)) + ";gateCore", {});
  } catch (x) { e = x.message; }
  const LW = { growth: 8, profit: 21, health: 9, value: 22, quality: 14, div: 3, ltvol: 7.5, tech: 0, mkt: 9.2 };
  const G = (c, ex = {}) => Object.fromEntries(Object.keys(LW).map(k => [k, { cov: ex[k] ?? c, tw: k in (ex.na || {}) ? 0 : 1, name: k }]));
  const r = (c, wn = 30, ex) => GC ? GC(G(c, ex), LW, wn, "equity") : null;
  const lv = (c, wn, ex) => { const x = r(c, wn, ex); return x && x.level; };
  ok(!e && lv(.1) === "none" && lv(.3) === "none" && lv(.5) === "provisional" && r(.5).ok === true && lv(.7) === "full", `gateCore: coverage 10% / 30% no score, 50% provisional, 70% full${e ? ": " + e : ""}`);
  ok(!e && lv(1, 30, { profit: .45 }) === "provisional" && r(1, 30, { profit: .45 }).reasons.some(x => /too little data in profit/.test(x)), "gateCore: a core group (profitability) under half its weight makes the score provisional, and says why");
  ok(!e && lv(1, 30, { profit: .3 }) === "none" && r(1, 30, { profit: .3 }).reasons.some(x => /no usable data in profit/.test(x)) && lv(1, 30, { value: 0 }) === "none", "gateCore: profitability or valuation left out (under 40%) = no score at all");
  ok(!e && lv(1, 30, { health: 0, na: { health: 1 } }) === "full" && lv(1, 30, { health: 0 }) === "provisional", "gateCore: a group whose indicators are all n/a (bank leverage ratios) does not count as missing; an empty one makes the score provisional");
  ok(!e && lv(1, 11) === "provisional" && lv(1, 5) === "none" && lv(1, 12) === "full" && GC(G(1), LW, 10, "fund").level === "full" && GC(G(1), LW, 8, "crypto").level === "full", "gateCore: 12 weighted indicators for a full score (funds 10, crypto 8), half of that for a provisional one");
  ok(!e && GC(G(1), LW, 30, "financial").level === "none" && GC(G(1), LW, 30, "financial").ok === false, "gateCore: banks, insurers and REITs stay unscored (sector model), never provisional");
  { const IXp = IX; ok(/pv\?`Provisional: built on \$\{S\.covPct\}% of the data/.test(IXp) && /S\.score!=null\?pv\?"n":SGView\.band\(S\.score\)/.test(IXp) && /% of the group’s weight/.test(IXp) && /provisional:S\.score!=null&&S\.gate&&S\.gate\.provisional\?true/.test(IXp), "Provisional score: no colour, data % in the explanation, data % under each group, provisional flag in the batch export"); }
  ok(/wn=REG\.filter\(m=>V\[m\.k\]&&V\[m\.k\]\.s==="ok"&&WE\[m\.k\]&&WE\[m\.k\]\[0\]>0\)/.test(IX), "ltGate counts only indicators with a long-term weight (weight-0 context lines used to count toward the 12)");
  ok((IX.match(/S\.score=ws&&S\.gate\.ok\?/g) || []).length === 2 && !/S\.score=ws&&ok>=(8|12)\?/.test(IX), "both score paths (stocks; funds, indices, crypto) publish a long-term score only through the gate");
  ok(/g&&!g\.ok\?\[lc\(\(g\.reasons\|\|\[\]\)\.join/.test(IX) && /label:S\.sent\?S\.sent\[0\]:S\.gate&&!S\.gate\.ok\?\(S\.gate\.sector\?"Not scored \(sector model\)":"Insufficient data"\)/.test(IX), "a withheld score shows its reasons on the page and \"Insufficient data\" in the batch file");
}

// 4b8. Statements: one provider per statement and year (N05), cross-source conflicts (N06), statement currency (C04). Audit PR 5–6, 11 Dec 2026.
section("Statements: providers, conflicts, currency");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  const code = [line("const YM="), line("const YF1="), IX.slice(IX.indexOf("function merge(){"), IX.indexOf("/* ---------- technicals"))].join("\n");
  const ctx = vm.createContext({ S: {}, last: x => x[x.length - 1], sum: x => x.reduce((p, q) => p + q, 0), isN: v => typeof v === "number" && isFinite(v) });
  let e = null; try { vm.runInContext(code, ctx); } catch (x) { e = x.message; }
  const run = S => { ctx.S = S; return vm.runInContext("merge()", ctx); };
  let r1, r2, r3, r4, r5, r6, c1, c6;
  if (!e) try {
    // TotalEnergies-like: SEC revenue 201.2 bn, Nasdaq 182.3 bn (excise taxes); SEC has no gross profit, Nasdaq has
    r1 = run({ cur: "USD", sec: { annual: [{ end: "2025-12-31", rev: 201.2e9, ni: 15e9, op: 20e9, assets: 280e9, equity: 120e9 }] }, ndf: [{ end: "2025-12-31", rev: 182.3e9, gross: 60e9, ni: 15.1e9, op: 20.1e9 }] });
    c1 = ctx.S.conflicts;
    // the two agree on revenue within 2%: Nasdaq fills the missing gross profit
    r2 = run({ cur: "USD", sec: { annual: [{ end: "2025-12-31", rev: 200e9, ni: 15e9 }] }, ndf: [{ end: "2025-12-31", rev: 201e9, gross: 60e9, ni: 15e9 }] });
    // operating income of opposite sign (TotalEnergies 2020: −6.3 bn vs +42.4 bn)
    r3 = run({ cur: "USD", sec: { annual: [{ end: "2020-12-31", rev: 140e9, op: -6.315e9, ni: -7.2e9 }] }, ndf: [{ end: "2020-12-31", rev: 140.5e9, op: 42.4e9, ni: -7.2e9 }] });
    // Yahoo statements in TWD, quote in USD: left out without a rate, converted with one (share counts unchanged)
    const yf = { annualTotalRevenue: [{ end: "2025-12-31", v: 3.8e12 }], annualNetIncome: [{ end: "2025-12-31", v: 1.7e12 }], annualOrdinarySharesNumber: [{ end: "2025-12-31", v: 2.59e10 }] };
    r4 = run({ cur: "USD", yfCur: "TWD", yf });
    r5 = run({ cur: "USD", yfCur: "TWD", yf, fx: { from: "TWD", to: "USD", rate: .031, date: "2026-12-10" } });
    // 12 Dec 2026: two data vendors that disagree (no filing): the field is left empty
    r6 = run({ cur: "USD", ndf: [{ end: "2025-12-31", rev: 100e9, op: 10e9, ni: 8e9 }], yf: { annualTotalRevenue: [{ end: "2025-12-31", v: 100.5e9 }], annualOperatingIncome: [{ end: "2025-12-31", v: 14e9 }], annualNetIncome: [{ end: "2025-12-31", v: 8e9 }] } }); c6 = ctx.S.conflicts;
  } catch (x) { e = x.message; }
  const y = r => r && r.A.at(-1);
  ok(!e && y(r1) && y(r1).rev === 201.2e9 && y(r1).gross == null && Array.isArray(c1) && c1.some(c => c.f === "rev" && c.a[0] === "SEC" && c.b[0] === "Nasdaq" && c.kept === "SEC"), `N05/N06: revenues 10% apart → the filing (SEC) figure kept and the conflict listed as kept; no gross profit borrowed from the other definition${e ? ": " + e : ""}`);
  ok(!e && y(r6) && y(r6).op == null && y(r6).rev === 100e9 && Array.isArray(c6) && c6.some(c => c.f === "op" && !c.kept), "Two data vendors (Nasdaq, Yahoo) 40% apart on operating income, no filing → left empty as a conflict");
  ok(!e && y(r2) && y(r2).rev === 200e9 && y(r2).gross === 60e9 && y(r2)._src?.income === "SEC", "N05: a source that agrees on revenue within 2% fills the missing field; the statement keeps its provider");
  ok(!e && y(r3) && y(r3).op === -6.315e9 && y(r3).rev === 140e9 && y(r3).ni === -7.2e9, "N06: operating income −6.3 bn (20-F) vs +42.4 bn (vendor) → the filing figure kept, conflict listed");
  ok(!e && r4 && r4.A.length === 0 && y(r5) && Math.abs(y(r5).rev - 3.8e12 * .031) < 1 && y(r5).shares === 2.59e10, "C04: statements in another currency are left out without a dated rate, converted with one (share counts unchanged)");
  ok(/async function fxTask\(g\)/.test(IX) && /await fxTask\(g\);/.test(IX) && /S\.yfCur=Object\.entries\(cc\)/.test(IX), "C04: Yahoo's statement currency is read and a dated exchange rate fetched before scoring");
}

// 4b9. Periods and methods (audit PRs 7–8, 11 Dec 2026): growth spans and gaps (M07), dated volatility join (M16), implied growth at the
// cost of equity (M12), original Piotroski F (M13), estimated / suspended dividends (N16, N17).
section("Periods and methods");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  let e = null, F = {};
  try {
    const fn = k => { const a = IX.indexOf(k); if (a < 0) throw new Error(k + " missing"); let d = 0, j = IX.indexOf("{", a); for (; j < IX.length; j++) { if (IX[j] === "{") d++; else if (IX[j] === "}" && --d === 0) break; } return IX.slice(a, j + 1); };
    F = vm.runInNewContext("const isN=v=>typeof v===\"number\"&&isFinite(v);" + line("const cagr=") + ";" + line("const dDays=") + ";" + fn("function spanCagr(") + fn("function yoyGrowth(") + fn("function piotroskiF(") + ";({spanCagr,yoyGrowth,piotroskiF})", {});
  } catch (x) { e = x.message; }
  const rows = ys => ys.map((y, i) => [`${y}-12-31`, 100 * 1.1 ** i]);
  ok(!e && F.spanCagr(rows([2021, 2022, 2024, 2025, 2026]), 3) === null && F.spanCagr(rows([2021, 2022, 2024, 2025, 2026]), 5) === null && F.yoyGrowth(rows([2024, 2026])) === null,
     `M07: a missing fiscal year breaks the span (no "3-year" growth over 4 years); year-on-year needs the year just before${e ? ": " + e : ""}`);
  const r4 = !e && F.spanCagr(rows([2022, 2023, 2024, 2025, 2026]), 5);
  ok(!e && r4 && r4.years === 4 && Math.abs(r4.v - 10) < .01 && /cgD=\(f,n,v\)=>v!=null&&cgS\[f\+n\]<n\?\{dd:v\.toFixed\(1\)\+"% \("\+cgS\[f\+n\]\+"y\)"\}/.test(IX), "M07: five rows give a 4-year span, shown with its true length \"(4y)\"");
  const PR = [{ ni: 93.736, ocf: 118.254, assets: 364.98, ltd: 85.75, ca: 152.987, cl: 176.392, shares: 15.117, gross: 180.683, rev: 391.035 },
    { ni: 112.01, ocf: 111.482, assets: 359.241, ltd: 78.328, ca: 147.957, cl: 165.631, shares: 14.773, gross: 195.201, rev: 416.161 },
    { ni: 132.175, ocf: 145.097, assets: 404.548, ltd: 68.208, ca: 173.857, cl: 169.915, shares: 14.8, gross: 233.602, rev: 478.834 }];
  const pf = !e && F.piotroskiF(PR), pf2 = !e && F.piotroskiF(PR.map((r, i) => i === 2 ? { ...r, ocf: null } : r));
  ok(!e && pf.f === 8 && pf.tests.eq_offer === false && pf2.f === null && pf2.n === 7, "M13: original Piotroski F, hand-scored 8 (shares up 0.2% = equity issued); an incomplete set is not scored");
  ok(/const PF=piotroskiF\(A\.slice\(-3\)\)/.test(IX) && /ltd:\["LongTermDebtNoncurrent","LongTermDebt"\]/.test(IX) && /const YM=\{ltd:"LongTermDebt",/.test(IX) && !/delete x\.ltd/.test(IX), "M13: Piotroski reads long-term debt from SEC, Nasdaq and Yahoo");
  ok(/else if\(ke==null\)set\("impG"/.test(IX) && /gg=\(ke-fy\)\/\(1\+fy\)\*100/.test(IX), "M12: implied FCF growth uses the cost of equity against market value (was WACC)");
  ok(/LV_MIN3=150,LV_N1=53,LV_MIN1=51,LV_JOIN=\.95/.test(IX) && /ltVol\(W\.map\(x=>\[dIso\(x\),x\.c\]\),sw\.map\(x=>\[dIso\(x\),x\.c\]\)/.test(IX), "M16: volatility needs 95% of its window and joins stock and sector by week");
  ok(/dps===0&&px>0\?\{dd:"0% \(suspended: none in the last 12 months\)"\}/.test(IX) && /src:"estimated: dividends paid ÷ shares, latest fiscal year"/.test(IX), "N16/N17: a suspended dividend has its own reading; a dividend derived from the statements is marked estimated");
}

// 4b10. Weights, confidence, financials, parity (audit PRs 9–11, 12 Dec 2026): M14, M19, N02, N08, M18, M21, M15.
section("Weights, confidence, financials");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  const fn = k => { const a = IX.indexOf(k); if (a < 0) return ""; let d = 0, j = IX.indexOf("{", a); for (; j < IX.length; j++) { if (IX[j] === "{") d++; else if (IX[j] === "}" && --d === 0) break; } return IX.slice(a, j + 1); };
  let e = null, G = null, RC = null;
  try { G = vm.runInNewContext(line("const MIN_COV=") + ";" + line("const GATE=") + ";" + fn("function gateCore(") + ";gateCore", {}); } catch (x) { e = x.message; }
  try { RC = vm.runInNewContext(fn("function roicCore(") + ";roicCore", {}); } catch (x) { e = e || x.message; }
  const full = Object.fromEntries(["growth", "profit", "health", "value", "quality", "div", "ltvol"].map(k => [k, { cov: 1, tw: 1, name: k }]));
  const gb = G && G(full, { growth: 8, profit: 21, health: 9, value: 22, quality: 14, div: 3, ltvol: 7.5 }, 30, "financial");
  ok(!e && gb && gb.ok === false && gb.sector === true && /CET1/.test(gb.reasons[0]) && G(full, { profit: 1 }, 30, "reit").sector === true, `M15: banks, insurers and REITs get no generic long-term score, with the reason${e ? ": " + e : ""}`);
  const rc = RC && RC(200, .2, 10, -100, 50, 400, 150);
  ok(!e && rc && Math.abs(rc.v - 80) < 1e-9 && /operating capital/.test(rc.src), "M21: roicCore falls back to operating capital (same definition as the skill)");
  ok(/const LW_S=\{[^}]*mkt:0\}/.test(IX) && /M\("dilut","quality"/.test(IX), "N08: share-count change sits in Quality; the market group leaves the long-term score");
  ok(/ pe:\[\.625,\.625\],peFwd:\[\.625,\.625\]/.test(IX) && /if\(V\.peFwd&&V\.peFwd\.s==="ok"&&V\.pe&&V\.pe\.s==="ok"\)\{WE=\{\.\.\.WE,pe:\[0,0\]\}/.test(IX), "M14: one earnings multiple: forward P/E when there is one, else trailing");
  ok(/const VAL_T=4,VAL_K=0,vmult=/.test(IX), "M19: valuation stress off (×1) until tested");
  ok(/gscore=\(k,j,noEst\)/.test(IX) && /S\.conf=clab\(S\.confCov\)/.test(IX) && /est:1\}/.test(IX), "N02: data confidence counts observed inputs only; estimates are flagged");
  ok(/function adjOrRaw\(ad,cl\)/.test(IX) && !/ad&&ad\[i\]!=null\?ad\[i\]:q\.close/.test(IX), "M18: one price basis per series (adjusted for every bar, else raw, flagged); no mixing");
}

// 4b11. ETF units, cyclicals, regime ages, effective weights (audit PRs 12–14, 12 Dec 2026): M22, N11, M23, m04–m06.
section("ETF, cyclicals, ages, weights");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  const fn = k => { const a = IX.indexOf(k); if (a < 0) return ""; let d = 0, j = IX.indexOf("{", a); for (; j < IX.length; j++) { if (IX[j] === "{") d++; else if (IX[j] === "}" && --d === 0) break; } return IX.slice(a, j + 1); };
  let e = null, FS = null;
  try { FS = vm.runInNewContext(line("const ageDays=") + ";" + line("const SPREAD_MAX_DAYS=") + ";" + fn("function freshSpreads(") + ";freshSpreads", {}); } catch (x) { e = x.message; }
  const old = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10), now = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const fsr = FS && FS({ spreads: { hy: { date: old, value: 3 }, ig: { date: now, value: 1 } } });
  ok(!e && fsr && !fsr.spreads.hy && fsr.spreads.ig && fsr.hidden.length === 1 && /s\.age=ageDays\(s\.date\)/.test(IX) && /s\.age >= 3 \? `\$\{s\.age\} days old/.test(fs.readFileSync(P("view.js"), "utf8")), `M23: a credit spread older than 7 days is hidden (named), readings show their age from 3 days${e ? ": " + e : ""}`);
  ok(/M\("sharpe","risk","Sharpe proxy 3y"/.test(IX) && /cr=CASH\[S\.cur\]\?\?null/.test(IX), "m05: Sharpe proxy label; no 3% default cash rate");
  ok(/const CYC_RX=/.test(IX) && /peak-cycle risk: latest earnings/.test(IX), "N11: cyclicals get the P/E on average earnings and a peak-cycle flag");
  ok(/const EW=\{\};/.test(IX) && /Counts for \$\{Math\.round\(EW\[k\]\)\}% of the long-term score/.test(IX), "m06: each group shows its effective weight after coverage (under its indicators)");
  ok(/fund total assets as Yahoo reports them/.test(IX), "M22: the fund-size line says what the figure is");
  ok(/semideviation of weekly returns below 0, over all weeks/.test(IX) && !/falling weeks only/.test(IX), "m04: downside volatility described as the semideviation over all weeks");
  ok(/st=!\(LW\[k\]>0\)&&TIMING\[k\],s=LW\[k\]>0\?g\.s:st\?\(S\.tech!=null\?S\.tech:g\.sT\):null/.test(IX) && /alt:info\?"Info":"None"/.test(IX), "Technicals tile shows the technicals score it counts in (short-term), not ∅; context-only groups say so");
}

// 4b2. SEC concepts are merged per year (11 Dec 2026, Fox case): an old concept must not hide recent years tagged with another one
section("SEC concept merge");
{
  const html = fs.readFileSync(P("index.html"), "utf8"), line = re => (html.match(re) || [""])[0];
  const a = html.indexOf("function ser(facts,names,unit,dur){"), b = html.indexOf("/* revenue under the company's own XBRL namespace");
  const ctx = vm.createContext({ Date, Object });
  let r = null, e = null;
  try { vm.runInContext([line(/^const DUR=.*$/m), html.slice(a, b)].join("\n"), ctx);
    const yr = (y, v) => ({ start: `${y - 1}-07-01`, end: `${y}-06-30`, val: v, form: "10-K", filed: `${y}-08-10` });
    ctx.F = { RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [yr(2019, 11)] } }, Revenues: { units: { USD: [yr(2023, 14), yr(2024, 14), yr(2025, 15), yr(2026, 16)] } } };
    r = vm.runInContext('ser(F,["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues"],"USD",true)', ctx); } catch (x) { e = x.message; }
  ok(!e && r && r.length === 5 && r.at(-1).v === 16 && r[0].v === 11, `recent years from a second concept are kept${e ? ": " + e : ""}`);
}

// 4b9. indicator audit of 18 Dec 2026 (V, AIR.PA, CIBR): one price for market value, sector text, EPS on average shares, weekly beta,
// no vendor gross profit when the filing has none, raise streak at the data limit, one point per week, ESEF gap report
section("Indicator audit 18 Dec 2026");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const a = IX.indexOf("function merge(){"), b = IX.indexOf("/* ---------- technicals", a);
  const pre = IX.slice(IX.indexOf("const YM="), IX.indexOf("\n", IX.indexOf("const YF1=")) + 1);
  const ctx = vm.createContext({ S: {}, last: x => x[x.length - 1], sum: x => x.reduce((p, c) => p + c, 0), dDiff: (x, y) => Math.round((new Date(x) - new Date(y)) / 864e5) });
  let e = null;
  try { vm.runInContext(pre.replace(/^const /gm, "var ") + IX.slice(a, b), ctx); } catch (x) { e = x.message; }
  // Visa-like: SEC gives no gross profit and no EPS; Yahoo has a gross profit (vendor-made) and year-end shares
  let r = null;
  if (!e) try {
    ctx.S = { sec: { annual: [{ end: "2025-09-30", rev: 40000, ni: 20058, op: 23994, noGross: 1 }, { end: "2026-09-30", rev: 45903, ni: 23504, op: 28110, noGross: 1 }] },
      yf: { annualTotalRevenue: [{ end: "2025-09-30", v: 40000 }, { end: "2026-09-30", v: 45903 }], annualGrossProfit: [{ end: "2025-09-30", v: 33000 }, { end: "2026-09-30", v: 37969 }],
        annualOrdinarySharesNumber: [{ end: "2025-09-30", v: 1917.45 }, { end: "2026-09-30", v: 1869 }] } };
    r = vm.runInContext("merge()", ctx);
  } catch (x) { e = x.message; }
  const L = r && r.A && r.A[r.A.length - 1];
  ok(!e && L && L.gross == null && L.rev === 45903, `merge(): a filing without gross profit is not filled with a vendor's gross profit (Visa)${e ? ": " + e : ""}`);
  ok(/x\.gross=x\.rev-x\.cor;x\.grossC=1/.test(IX) && /corKnown=!\/saved daily\/\.test\(via\)\|\|\(j\.sg_v\|\|0\)>=2/.test(IX), "SEC: gross profit = revenue − cost of revenue when GrossProfit is not tagged; no-gross flag only from a copy that carries the cost concepts");
  ok(!e && L && L.epsC === 2 && L.epsAvg === 1 && Math.abs(L.eps - 23504 / ((1869 + 1917.45) / 2)) < 1e-9, "merge(): EPS from share counts uses the average of the opening and closing shares when the previous year is there");
  // Yahoo-only stock keeps Yahoo's gross profit
  let r2 = null;
  if (!e) try { ctx.S = { yf: { annualTotalRevenue: [{ end: "2025-12-31", v: 100 }], annualGrossProfit: [{ end: "2025-12-31", v: 40 }], annualNetIncome: [{ end: "2025-12-31", v: 9 }] } }; r2 = vm.runInContext("merge()", ctx); } catch (x) { e = x.message; }
  ok(!e && r2 && r2.A[0].gross === 40, "merge(): a vendor's own statement keeps its gross profit");
  // market value: shares × price first, Nasdaq kept for ADRs and missing share classes
  ok(/if\(sh&&px&&!S\.adrK\)\{const r=nd\.mcap\?sh\*px\/nd\.mcap:1;if\(r>\.9\)\{mcap=sh\*px/.test(IX), "market value = shares × our price (Nasdaq only for ADRs or when it is over 10% higher: other share classes)");
  // sector text: Yahoo first, payment networks fixed to Financials
  {const c2 = vm.createContext({ S: {} }); let t = null;
   try { vm.runInContext(IX.slice(IX.indexOf("const SECTOR_ETF=["), IX.indexOf("\n", IX.indexOf("const SECTOR_ETF=[") + 900)).replace(/^const /gm, "var ").split("/* Canadian")[0]
       + ";" + IX.slice(IX.indexOf("const SECTOR_FIX="), IX.indexOf("\n", IX.indexOf("const secTxt=")) + 1).replace(/^const /gm, "var ")
       + ";this.f=(sym,S0)=>{S=S0;const x=secTxt(sym);return (SECTOR_ETF.find(([r])=>r.test(x))||[0,'SPY'])[1]}", c2); t = c2.f; } catch (x) { e = x.message; }
   ok(t && t("V", { sector: "Consumer Discretionary", industry: "Business Services" }) === "XLF" && t("XYZ", { sector: "Consumer Discretionary", industry: "Business Services", ySec: "Financial Services", yInd: "Credit Services" }) === "XLF"
     && t("ABC", { sector: "Technology", industry: "Software" }) === "XLK" && t("O", { ySec: "Real Estate", yInd: "REIT—Industrial" }) === "XLRE" && t("ATO", { ySec: "Utilities", yInd: "Utilities—Regulated Gas" }) === "XLU",
     `sector fund: Yahoo's sector first (Visa → XLF, not Nasdaq's Consumer Discretionary → XLY); REITs and gas utilities before industrials and energy${e ? ": " + e : ""}`)}
  // weekly beta and bar windows (copy-checked against the skill); the old 5-day beta is gone
  ok(/function weeklyBeta\(st,mk\)/.test(IX) && /function betaPick\(\)/.test(IX) && !/i\+=5\)\{a\.push/.test(IX) && /beta=BT\?BT\.v:null/.test(IX), "beta = weekly returns over 2 years (same function as the skill), used for the cost of capital too");
  // raise streak at the data limit
  ok(/≥\$\{s\} y \(data limit\)/.test(IX), "raise streak: '≥ n y (data limit)' when the dividend history starts inside the streak");
  // one point per Monday-based week
  {let w = null; try { const c3 = vm.createContext({}); vm.runInContext(IX.slice(IX.indexOf("const monK="), IX.indexOf("\n", IX.indexOf("function wkDedupe("))).replace(/^const /gm, "var ")
      + ";this.r=wkDedupe([{d:'2026-11-30',c:1},{d:'2026-12-07',c:2},{d:'2026-12-12',c:2}],x=>Date.parse(x.d));this.r2=wkDedupe([{t:Date.parse('2026-12-07T05:00Z'),c:2},{t:Date.parse('2026-12-11T21:00Z'),c:2.1}])", c3); w = c3; } catch (x) { e = x.message; }
   ok(w && w.r.length === 2 && w.r[1].d === "2026-12-12" && w.r2.length === 1 && w.r2[0].c === 2.1, `weekly series: the extra point Yahoo adds in the current week is dropped (the later close kept)${e ? ": " + e : ""}`)}
}
{
  const SS = await import(P("scripts/sec-statements.mjs"));
  const pt = (v, y) => ({ start: `${y}-01-01`, end: `${y}-12-31`, val: v, form: "10-K", fy: y, fp: "FY", filed: `${y + 1}-02-10` });
  const cf = { facts: { "us-gaap": { Revenues: { units: { USD: [pt(1000, 2024), pt(1100, 2025)] } }, CostOfRevenue: { units: { USD: [pt(400, 2024), pt(420, 2025)] } },
    NetIncomeLoss: { units: { USD: [pt(100, 2024), pt(120, 2025)] } } } } };
  let g = null, e2 = null; try { g = SS.toStatements(cf, "TEST").income.annualReports[0]; } catch (x) { e2 = x.message; }
  ok(g && g.grossProfit === "680" && g.costOfRevenue === "420", `skill SEC copy: gross profit = revenue − cost of revenue when GrossProfit is not tagged${e2 ? ": " + e2 : ""}`);
}
{
  const E = await import(P("scripts/esef-statements.mjs"));
  const j = { facts: { a: { value: "100", dimensions: { concept: "ifrs-full:Revenue", entity: "x", period: "2025-01-01T00:00:00/2026-01-01T00:00:00", unit: "iso4217:EUR" } },
    b: { value: "7", dimensions: { concept: "air:EBIT", entity: "x", period: "2025-01-01T00:00:00/2026-01-01T00:00:00", unit: "iso4217:EUR" } },
    c: { value: "5", dimensions: { concept: "ifrs-full:CurrentAssets", entity: "x", period: "2026-01-01T00:00:00", unit: "iso4217:EUR", "ifrs-full:SegmentsAxis": "y" } } } };
  const p = E.parseXbrlJson(j);
  ok(E.PARSER_V === 5 && p.rows.get("2025-12-31").rev === 100 && p.cand.op[0] === "air:EBIT" && p.cand.ca[0] === "ifrs-full:CurrentAssets (dimension)" && p.rows.get("2025-12-31").ca == null,
    "ESEF: look-alike concepts of empty fields are listed for index.json gaps (company tags, dimensioned totals); totals rule unchanged");
}

// 4c. index valuations job (scripts/index-pe.mjs): parse the Siblis answer, merge without losing saved points
section("Index valuations");
{
  const X = await import(P("scripts/index-pe.mjs"));
  const s = X.parseSeries({ data: [{ "trading_day (EOD)": "2026-09-30", value: 14.891 }, { "trading_day (EOD)": "bad", value: 3 }, { "trading_day (EOD)": "2026-06-30", value: null }] });
  ok(JSON.stringify(s) === '{"2026-09-30":14.89}', "Siblis answer → {date: value}, bad rows dropped");
  const m = X.mergeIndex({ series: { fpe: { "2025-12-31": 15.99 }, pe: { "2025-12-31": 18 } } }, { fpe: { "2026-09-30": 14.89 } });
  ok(m.series.fpe["2025-12-31"] === 15.99 && m.latest.fpe === 14.89 && m.latest.fpe_date === "2026-09-30" && m.latest.pe === 18, "new month-ends are added, saved points and other series kept");
}

// 5. Minervini block (the code between @tt-begin and @tt-end in index.html)
section("Minervini trend template");
{
  const html = fs.readFileSync(P("index.html"), "utf8"), a = html.indexOf("/* @tt-begin"), b = html.indexOf("/* @tt-end */");
  if (ok(a > 0 && b > a, "markers @tt-begin / @tt-end found")) {
    const ctx = vm.createContext({ Math, Date, Map, JSON, Number, String, Array, Object, isFinite, sum: x => x.reduce((p, q) => p + q, 0), last: x => x[x.length - 1],
      isN: v => typeof v === "number" && isFinite(v), S: null, MF: null });
    vm.runInContext(html.slice(a, b), ctx);
    const series = (f, n = 400) => Array.from({ length: n }, (_, i) => { const c = f(i); return { t: Date.UTC(2025, 0, 1) + i * 864e5, c, h: c * 1.01, l: c * 0.99, v: 1e6 }; });
    const mk = d => new Map(d.map(x => [new Date(x.t).toISOString().slice(0, 10), x.c]));
    const T = d => { ctx.S = { kind: "equity", closes: d, price: d.at(-1).c, cur: "USD", mktC: mk(series(i => 100 + i * 0.05)), mktN: "test", benchC: null, benchN: "test", mkt: null, fear: null };
      return vm.runInContext("trendTemplate()", ctx); };
    let up = null, down = null, e = null;
    try { up = T(series(i => 50 * Math.exp(i * 0.003) * (1 + 0.01 * Math.sin(i)))); down = T(series(i => 200 * Math.exp(-i * 0.002) * (1 + 0.01 * Math.sin(i)))); } catch (x) { e = x.message; }
    ok(!e && up && down, `trendTemplate() runs on synthetic data${e ? ": " + e : ""}`);
    if (up && down) ok(up.passed > down.passed && !down.met, `rising stock passes more blocks (${up.passed}/${up.total}) than a falling one (${down.passed}/${down.total}), which does not meet it`);
    let short; try { short = T(series(i => 50 + i, 199)); } catch (x) { short = "error " + x.message; }
    ok(short === null, `fewer than 200 days of prices: no reading (${short === null ? "null" : JSON.stringify(short).slice(0, 60)})`);
  }
}

// 6c. the weekly batch server (scripts/run-watchlist.mjs) serves the pages and data, never a dot-path, and survives a bad request
section("batch server (scripts/run-watchlist.mjs)");
{
  const src = fs.readFileSync(P("scripts/run-watchlist.mjs"), "utf8");
  const blk = (src.match(/const server = http\.createServer\([\s\S]*?\}\)\.listen\(PORT, "127\.0\.0\.1"\);/) || [""])[0];
  ok(blk, "server listens on 127.0.0.1 only");
  if (blk) {
    const http = await import("node:http");
    const TYPES = { ".html": "text/html", ".json": "application/json", ".js": "text/javascript", ".txt": "text/plain" };
    const srv = vm.runInNewContext(blk.replace('.listen(PORT, "127.0.0.1");', ".listen(0, '127.0.0.1');") + "\nserver", { http, fs, path, ROOT, TYPES, URL });
    await new Promise(r => srv.once("listening", r));
    const port = srv.address().port, raw = p => new Promise(res => {
      const q = http.request({ host: "127.0.0.1", port, path: p, method: "GET" }, r => { r.resume(); r.on("end", () => res(r.statusCode)); });
      q.on("error", () => res("error")); q.end(); });
    const st = {}; for (const p of ["/index.html", "/regime.js", "/data/market.json", "/watchlist.txt", "/.git/config", "/.git/HEAD", "/%2egit/config", "/.github/workflows/tests.yml", "/data/../.git/config", "/%", "/index.html"]) st[p] = await raw(p);
    ok(st["/index.html"] === 200 && st["/regime.js"] === 200 && st["/data/market.json"] === 200 && st["/watchlist.txt"] === 200, "pages, scripts and data are served");
    ok(["/.git/config", "/.git/HEAD", "/%2egit/config", "/.github/workflows/tests.yml", "/data/../.git/config"].every(p => st[p] === 404), "dot-paths (.git, .github) answer 404");
    ok(st["/%"] === 400, `a malformed request gets 400 and the server keeps running (${st["/%"]}, then ${st["/index.html"]})`);
    srv.close(); srv.closeAllConnections?.();
  }
}

// 6f. the page reads SEC files saved on this site
section("SEC files on the site");
{
  const IX = fs.readFileSync(P("index.html"), "utf8");
  ok(/siteJSON\(`data\/edgar\/facts\/CIK\$\{cik\}\.json`/.test(IX) && /siteJSON\(`data\/edgar\/sub\/CIK\$\{cik\}\.json`/.test(IX) && /siteJSON\("data\/edgar\/tickers\.json"/.test(IX), "index.html: SEC facts, filing lists and the ticker map are read from data/edgar first");
}

// 6f2. SEC files for the page from SEC's bulk file (scripts/sec-bulk.mjs, 11 Dec 2026): the page's concepts, annual forms, one point
// per period, flows as full years, share count and RPO from any form, the company's own revenue concept; filing lists trimmed
section("SEC bulk files");
{
  const B = await import(P("scripts/sec-bulk.mjs"));
  const C = B.pageConcepts();
  ok(C["us-gaap"].has("NetIncomeLoss") && C["us-gaap"].has("EarningsPerShareDiluted") && C["us-gaap"].has("RevenueRemainingPerformanceObligation") && C["ifrs-full"].has("Revenue"), "concept lists read from index.html (SM, IM) + RPO");
  const yr = (y, v, form = "10-K", filed = `${y}-02-10`) => ({ start: `${y - 1}-01-01`, end: `${y - 1}-12-31`, val: v, form, filed, accn: "x", fy: y, fp: "FY", frame: "CY" + (y - 1) });
  const j = { cik: 1, entityName: "Test Co", facts: {
    "us-gaap": { Revenues: { units: { USD: [yr(2013, 1), yr(2026, 9), yr(2026, 9.5, "10-K/A", "2026-05-01"), yr(2025, 8), { start: "2025-10-01", end: "2025-12-31", val: 2, form: "10-K", filed: "2026-02-10" }, { start: "2025-01-01", end: "2025-12-31", val: 7, form: "10-Q", filed: "2025-11-01" }], EUR: [yr(2026, 5)] } },
      Assets: { units: { USD: [{ end: "2025-12-31", val: 50, form: "10-K", filed: "2026-02-10" }, { end: "2025-09-30", val: 49, form: "10-Q", filed: "2025-11-01" }] } },
      SomethingElse: { units: { USD: [yr(2026, 1)] } },
      RevenueRemainingPerformanceObligation: { units: { USD: [{ end: "2025-09-30", val: 3, form: "10-Q", filed: "2025-11-01" }] } } },
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2026-01-20", val: 100, form: "10-K", filed: "2026-02-10" }] } }, EntityPublicFloat: { units: { USD: [{ end: "2025-06-30", val: 1, form: "10-K", filed: "2026-02-10" }] } } },
    tco: { NetSales: { units: { USD: [yr(2026, 9)] } }, Backlog: { units: { USD: [yr(2026, 1)] } } } } };
  const t = B.trimForPage(j, C, new Date("2026-12-11T00:00:00Z")), rv = t.facts["us-gaap"].Revenues.units;
  ok(rv.USD.length === 2 && rv.USD.at(-1).val === 9.5 && rv.USD.every(e => e.form.startsWith("10-K") && !("accn" in e)) && !rv.EUR, "facts: annual forms, full years only, latest filing per period, old years and other currencies dropped");
  ok(t.facts["us-gaap"].Assets.units.USD.length === 1 && !t.facts["us-gaap"].SomethingElse && t.facts["us-gaap"].RevenueRemainingPerformanceObligation, "facts: balance sheet at year end; concepts the page does not read dropped; RPO kept from a 10-Q");
  ok(t.facts.dei.EntityCommonStockSharesOutstanding && !t.facts.dei.EntityPublicFloat && t.facts.tco.NetSales && !t.facts.tco.Backlog, "facts: cover-page share count and the company's own revenue concept kept");
  const sub = B.trimSubs({ cik: "1", name: "Test Co", category: "Large accelerated filer", filings: { recent: { form: ["10-K", "4", "8-K", "10-Q"], filingDate: ["2026-02-10", "2026-02-11", "2026-01-30", "2022-11-01"], reportDate: ["2025-12-31", "", "", "2022-09-30"], items: ["", "", "2.02", ""], accessionNumber: ["a", "b", "c", "d"], primaryDocument: ["x", "y", "z", "w"] } } }, new Date("2026-12-11T00:00:00Z"));
  ok(sub.filings.recent.form.join() === "10-K,8-K" && sub.filings.recent.items[1] === "2.02" && !sub.filings.recent.primaryDocument && sub.category, "filing lists: report forms and 8-Ks of the last 3 years, filing-check fields only");
  const U = B.universe();
  ok(U.all.has("AAPL") && U.all.has("TTE") && U.all.has("BRK-B") && U.watch.has("TTE") && U.all.size > 800, "universe: watchlist SEC tickers (aliases included) + S&P 500/400, BRK.B → BRK-B");
}

// 6f3. ESEF statements (scripts/esef-statements.mjs, 11 Dec 2026): xBRL-JSON facts → page fields (totals only, full years,
// instants at year end, first concept wins), filings merged (newest wins), names matched per country, JSON:API pages read
section("ESEF statements");
{
  const E = await import(P("scripts/esef-statements.mjs"));
  const dur = (y, c, v, unit = "iso4217:EUR", extra = {}) => ({ value: String(v), decimals: -6, dimensions: { concept: "ifrs-full:" + c, entity: "lei:X", period: `${y}-01-01T00:00:00/${y + 1}-01-01T00:00:00`, unit, ...extra } });
  const ins = (y, c, v) => ({ value: String(v), dimensions: { concept: "ifrs-full:" + c, entity: "lei:X", period: `${y + 1}-01-01T00:00:00`, unit: "iso4217:EUR" } });
  const rep = y => ({ documentInfo: { documentType: "https://xbrl.org/2021/xbrl-json" }, facts: Object.fromEntries([
    dur(y, "Revenue", 100 + y - 2020), dur(y - 1, "Revenue", 98.5 + y - 2020), dur(y, "RevenueFromContractsWithCustomers", 1),
    dur(y, "ProfitLoss", 12), dur(y, "ProfitLossAttributableToOwnersOfParent", 10), dur(y, "DilutedEarningsLossPerShare", 2.5, "iso4217:EUR/xbrli:shares"),
    dur(y, "Revenue", 40, "iso4217:EUR", { "ifrs-full:SegmentsAxis": "a:Europe" }),
    { value: "5", dimensions: { concept: "ifrs-full:Revenue", entity: "lei:X", period: `${y}-10-01T00:00:00/${y + 1}-01-01T00:00:00`, unit: "iso4217:EUR" } },
    ins(y, "Assets", 500), dur(y, "CashFlowsFromUsedInOperatingActivities", 30), dur(y, "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", 8),
    { value: "x", dimensions: { concept: "ifrs-full:Equity", entity: "lei:X", period: `${y + 1}-01-01T00:00:00`, unit: "iso4217:EUR" } }].map((f, i) => ["f" + i, f])) });
  const a = E.parseXbrlJson(rep(2025)), r25 = a.rows.get("2025-12-31"), r24 = a.rows.get("2024-12-31");
  ok(a.currency === "EUR" && r25 && r25.rev === 105 && r25.ni === 10 && r25.eps === 2.5 && r25.assets === 500 && r25.ocf === 30 && r25.capex === 8 && r24.rev === 103.5 && r25.equity === undefined,
    "xBRL-JSON: totals only (segment and quarter facts ignored), first concept wins, instants dated at year end, prior year kept");
  const m = E.mergeFilings([E.parseXbrlJson(rep(2024)), a]);
  ok(m.length === 3 && m.at(-1).end === "2025-12-31" && m[1].rev === 103.5 && m[0].end === "2023-12-31" && m[0].rev === 102.5, "filings merged: newest filing wins per year, oldest → newest");
  { const rb = y => ({ documentInfo: rep(y).documentInfo, facts: { ...rep(y).facts, c1: ins(y, "CashAndCashEquivalents", 40), c2: ins(y, "CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings", 15), c3: ins(y, "NoncurrentPortionOfNoncurrentBorrowings", 60), c4: dur(y, "InterestExpense", 3) } });
    const b = E.mergeFilings([E.parseXbrlJson(rb(2025))]).at(-1), only = E.mergeFilings([E.parseXbrlJson({ ...rep(2025), facts: { ...rep(2025).facts, c3: ins(2025, "NoncurrentPortionOfNoncurrentBorrowings", 60) } })]).at(-1);
    ok(b.cash === 40 && b.debt === 75 && b.ltd === 60 && b.int === 3 && b.bcur === undefined && only.debt === undefined && only.ltd === 60 && E.PARSER_V >= 2,
      "ESEF parser 2: cash, debt = current + non-current borrowings (never one part alone), long-term debt, interest expense; older filings read again once"); }
  const ents = [{ lei: "L1", name: "L'Air Liquide S.A." }, { lei: "L2", name: "LVMH Moët Hennessy Louis Vuitton SE" }, { lei: "L3", name: "Sanofi" }, { lei: "L4", name: "Sanofi Winthrop Industrie" }, { lei: "L5", name: "Banco Santander, S.A." }];
  ok(E.matchEntity(["Air Liquide"], ents)?.lei === "L1" && E.matchEntity(["LVMH"], ents)?.lei === "L2" && E.matchEntity(["SANOFI SA"], ents)?.lei === "L3" && E.matchEntity(["BANCO SANTANDER"], ents)?.lei === "L5" && E.matchEntity(["Kering"], ents) === null && E.matchEntity(["AIR"], ents, true) === null && E.matchEntity(["SANOFI"], ents, true)?.lei === "L3",
    "names matched per country: legal forms and articles ignored, exact name preferred when several contain it, unknown → none, ticker root only as a whole name");
  { const g = { data: [{ type: "fuzzycompletions", attributes: { value: "DE' LONGHI S.P.A." }, relationships: { "lei-records": { data: { type: "lei-records", id: "815600AAAABBBBCCCC12" } } } }, { type: "fuzzycompletions", attributes: { value: "x" } }, { relationships: { "lei-records": { data: { id: "bad" } } } }] };
    const L = E.gleifLeis(g);
    ok(L.length === 1 && L[0] === "815600AAAABBBBCCCC12" && E.pickByLei(["X1234567890123456789", L[0]], [{ lei: L[0], name: null }]) === L[0] && E.pickByLei(L, [{ lei: "OTHER" }]) === null,
      "GLEIF: candidate LEIs from a name search, accepted only when that LEI files at filings.xbrl.org"); }
  ok(E.countryOf("TTE.PA") === "FR" && E.countryOf("SAP.DE") === "DE" && E.countryOf("NESN.SW") === null && E.countryOf("AAPL") === null, "Yahoo suffix → filing country (no ESEF in Switzerland)");
  const pg = { data: [{ id: "7", type: "filing", attributes: { period_end: "2025-12-31", json_url: "/529900ABCDEFGHIJKL12/2025-12-31/ESEF/FR/0/r.json", processed: "2026-03-20" }, relationships: { entity: { data: { id: "3", type: "entity" } } } }],
    included: [{ id: "3", type: "entity", attributes: { identifier: "529900ABCDEFGHIJKL12", name: "Test SA" } }] };
  const F = E.filingsFromPage(pg);
  ok(F.length === 1 && F[0].lei === "529900ABCDEFGHIJKL12" && F[0].name === "Test SA" && F[0].json_url === "https://filings.xbrl.org/529900ABCDEFGHIJKL12/2025-12-31/ESEF/FR/0/r.json", "JSON:API page: entity LEI and name from \"included\", absolute xBRL-JSON link");
  const html = fs.readFileSync(P("index.html"), "utf8"), line = re => (html.match(re) || [""])[0];
  const code = [line(/^const YM=.*$/m), line(/^const YF1=.*$/m), html.slice(html.indexOf("function merge(){"), html.indexOf("/* ---------- technicals"))].join("\n");
  const ctx = vm.createContext({ Math, Date, Object, Array, Number, isFinite, sum: x => x.reduce((p, q) => p + q, 0), last: x => x[x.length - 1], S: null });
  let A1 = null, A2 = null, e = null;
  try { vm.runInContext(code, ctx);
    ctx.S = { cur: "EUR", esef: { cur: "EUR", annual: m }, yf: { annualTotalRevenue: [{ end: "2025-12-31", v: 104 }], annualNetIncome: [{ end: "2025-12-31", v: 9 }] } }; A1 = vm.runInContext("merge()", ctx).A;
    ctx.S = { cur: "EUR", esef: { cur: "USD", annual: m }, yf: { annualTotalRevenue: [{ end: "2025-12-31", v: 999 }] } }; A2 = vm.runInContext("merge()", ctx).A; } catch (x) { e = x.message; }
  ok(!e && A1 && A1.at(-1).rev === 105 && A1.at(-1).ni === 10 && A1.length === 3 && A2.length === 1 && A2[0].rev === 999, `merge(): ESEF years before Yahoo's when the currency matches the listing, ignored otherwise${e ? ": " + e : ""}`);
}

// 6f4. ESEF job against a site that is down, unstable, then well (27 Dec 2026): a local server plays filings.xbrl.org
section("ESEF: the filings site is down or unstable");
{
  const E = await import(P("scripts/esef-statements.mjs")), http = await import("node:http"), os = await import("node:os"), { spawn } = await import("node:child_process");
  const LEI = "529900ABCDEFGHIJKL12", dir = fs.mkdtempSync(path.join(os.tmpdir(), "esef-")), rd = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
  const y1 = new Date().getUTCFullYear() - 1, fact = (y, c, v) => ({ value: String(v), dimensions: { concept: "ifrs-full:" + c, entity: "x", period: `${y}-01-01T00:00:00/${y + 1}-01-01T00:00:00`, unit: "iso4217:EUR" } });
  let mode = "down", lease = 7;
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url), m = /\/r(\d{4})\.json/.exec(u);
    if (mode === "down" || (mode === "nl" && /country\]=NL/.test(u)) || (mode === "half" && m && +m[1] < y1)) return q.socket.destroy();
    const send = j => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(j)); };
    if (m) return send({ facts: { a: fact(+m[1], "Revenue", 100), b: fact(+m[1], "ProfitLoss", 10), c: fact(+m[1], "PaymentsOfLeaseLiabilitiesClassifiedAsFinancingActivities", lease) } });
    if (/fuzzycompletions/.test(u)) return send({ data: /longhi/i.test(u) ? [{ relationships: { "lei-records": { data: { id: LEI } } } }] : [] });
    if (/country\]=(FR|IT)/.test(u)) return send({ data: [y1, y1 - 1].map(y => ({ id: String(y), type: "filing", attributes: { period_end: `${y}-12-31`, json_url: `/${LEI}/r${y}.json`, processed: `${y + 1}-03-01` }, relationships: { entity: { data: { id: "3" } } } })), included: [{ id: "3", type: "entity", attributes: { identifier: LEI, name: "ZZTEST SA" } }] });
    send({ data: [] });
  });
  await new Promise(k => srv.listen(0, "127.0.0.1", k)); const base = `http://127.0.0.1:${srv.address().port}`;
  const go = (...a) => new Promise(k => { let o = ""; const c = spawn(process.execPath, [P("scripts/esef-statements.mjs"), ...a], { env: { ...process.env, ESEF_OUT: dir, ESEF_BASE: base, GLEIF_BASE: base, ESEF_WAIT_MS: "1", GITHUB_OUTPUT: "", ESEF_OWED: "" } }); c.stdout.on("data", d => o += d); c.stderr.on("data", d => o += d); c.on("close", code => k({ code, o })); });
  const before = { symbols: { "ZZTEST.PA": { lei: LEI, read: new Date(Date.now() - 5 * 864e5).toISOString() } }, updated: "2026-12-23T14:22:14.458Z", unmatched: ["C50.PA"] };
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(before));
  const d = await go("ZZTEST.PA");
  ok(d.code === 0 && JSON.stringify(rd("index.json")) === JSON.stringify(before) && /is down::/.test(d.o) && /fetch failed: \S+/.test(d.o) && !/Pass 2/.test(d.o), "site down: nothing written, no new date, the network reason in the log, one pass only, no phone alert");
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ ...before, symbols: { "ZZTEST.PA": { lei: LEI, read: new Date(Date.now() - 22 * 864e5).toISOString() } } }));
  const l = await go("ZZTEST.PA"); ok(l.code === 1 && /not read for over 21 days: ZZTEST\.PA/.test(l.o), "site down and a company not read for over 21 days: the job fails (phone alert)");
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(before));
  mode = "well"; const w = await go("ZZTEST.PA"), f1 = rd("ZZTEST.PA.json"), i1 = rd("index.json");
  ok(w.code === 0 && f1?.annual.length === 2 && f1.annual.at(-1).lease === 7 && i1.symbols["ZZTEST.PA"].read > before.symbols["ZZTEST.PA"].read && i1.updated > before.updated && i1.unmatched.join() === "C50.PA", "site well: figures and the date of the reading saved; what an earlier run knew about other symbols stays");
  f1.filings.forEach(x => { x.pv = E.PARSER_V - 1; delete x.rows[x.period_end].lease; }); f1.annual.forEach(x => delete x.lease); fs.writeFileSync(path.join(dir, "ZZTEST.PA.json"), JSON.stringify(f1)); const r1 = i1.symbols["ZZTEST.PA"].read;
  mode = "half"; const h = await go("ZZTEST.PA"), f2 = rd("ZZTEST.PA.json"), i2 = rd("index.json");
  ok(h.code === 0 && f2.annual.length === 2 && f2.annual[1].lease === 7 && f2.annual[0].lease === undefined && f2.filings.map(x => x.pv).join() === [E.PARSER_V - 1, E.PARSER_V].join() && i2.symbols["ZZTEST.PA"].read === r1 && /answered only in part/.test(h.o),
    "site fails on the way: the newest report is saved, the older one keeps its rows and its parser number, the reading date does not move");
  mode = "well"; await go("ZZTEST.PA"); const f3 = rd("ZZTEST.PA.json"); ok(f3.annual[0].lease === 7 && f3.filings.every(x => x.pv === E.PARSER_V), "next run: the rest is read");
  mode = "nl"; fs.writeFileSync(path.join(dir, "QQOTHER.PA.json"), JSON.stringify({ annual: [{ end: "2025-12-31", rev: 1 }], filings: [] })); const n = await go("QQOTHER.PA");
  ok(!rd("index.json").unmatched.includes("QQOTHER.PA") && /list of the Netherlands could not be read/.test(n.o), "the Dutch list unread: a company is never declared \"not found\"");
  await go("DLG.MI"); ok(rd("DLG.MI.json")?.lei === LEI, "the Dutch list unread: a company that files at home, known through GLEIF (De'Longhi), is read all the same");
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  const now = Date.parse("2026-12-28T08:00:00Z"), pv = E.PARSER_V, F = { A: { filings: [{ pv }] }, B: { filings: [{ pv: pv - 1 }] }, C: { filings: [{ pv }] }, E: { filings: [{ pv: 2 }, { pv }, { pv }, { pv }] } }, day = n => new Date(now - n * 864e5).toISOString();
  const ix = { unmatched: ["U"], symbols: { A: { read: day(1) }, B: { read: day(1) }, C: { read: day(8) }, E: { read: day(1) }, G: { read: day(22) } } };
  ok(E.owed(["A", "B", "C", "D", "E", "U"], ix, s => F[s] || null, now).join() === "B,C,D", "weekday run: only companies read by an older parser, over 7 days ago, or never; names not found wait for Sunday");
  ok(E.overdue(["A", "C", "G", "D"], ix, now).join() === "G", "alert only for a known company not read for 21 days");
  const wf = fs.readFileSync(P(".github/workflows/esef-statements.yml"), "utf8"), cr = [...wf.matchAll(/^ {4}- cron: "([^"]+)"/gm)].map(x => x[1]);
  ok(cr.join("|") === "10 7 * * 0|10 7 * * 1-6|10 19 * * *" && wf.includes("github.event.schedule != '10 7 * * 0'"), "ESEF job: Sunday morning reads everything, the other mornings and every evening only what is owed");
  const sv = J("data/esef/index.json"); ok(Object.values(sv.symbols).every(v => /^\d{4}-/.test(v.read || "")), "every saved European company has the date of its last reading");
}

// 6d9. saved price history and analyst snapshot for the skill (12 Dec 2026)
section("Bug fixes of 23 Dec 2026: profit per share in the wrong unit, unfinished day, coverage text");
{
  const E = await import(P("scripts/esef-statements.mjs")), Y = (y, ni, eps) => ({ end: `${y}-12-31`, rev: 1, ni, ...(eps == null ? {} : { eps }) }), e = rows => { const L = []; return [E.epsScale(rows, L).map(r => r.eps ?? null), L]; };
  // figures as filed: Sivers, Maire (the two newest years wrong), DNB, TotalEnergies, Generali
  const [sv, l1] = e([Y(2020, -195782000, -1.37), Y(2021, -133704000, -830), Y(2022, -86384000, -410), Y(2023, -157384000, -.68), Y(2024, -183877000, -.78)]);
  ok(sv.join() === "-1.37,-0.83,-0.41,-0.68,-0.78" && l1.length === 2, `Sivers: -830 and -410 become -0.83 and -0.41 (${sv.join(", ")})`);
  const mt = e([Y(2021, 83301000, .254), Y(2022, 89892000, .274), Y(2023, 125356000, .382), Y(2024, 198682000, 605), Y(2025, 260267000, 798)])[0], dn = e([Y(2020, 18712e6, 12040000), Y(2021, 24407e6, 15740000), Y(2022, 32587e6, 21.02), Y(2023, 38166e6, 24.83)])[0], tt = e([Y(2020, -7242e6, -.029), Y(2021, 16032e6, 5.92), Y(2022, 20526e6, 7.85)])[0];
  ok(mt[3] === .605 && mt[4] === .798 && dn[0] === 12.04 && dn[1] === 15.74 && tt[0] === -2.9, "Maire (thousandths, newest years), DNB (millions) and TotalEnergies (hundredths) are brought back to one unit");
  const kg = e([Y(2022, 2773e6, 15.64), Y(2023, 3712e6, 21.08), Y(2024, 5126e6, 5.82), Y(2025, 7953e6, 9.04)]), an = e([Y(2023, 1631e6, 10.87), Y(2024, 1934e6, 12.89), Y(2025, 2137e6, 1.42)]);
  ok(!kg[1].length && !an[1].length, "real splits (Kongsberg 1 to 5, Aena 1 to 10) are left alone");
  const g = e([Y(2020, 1744e6, 1500000), Y(2021, 2847e6, .99), Y(2022, 2912e6, -6.94)])[0], none = e([Y(2024, 10, 5000), Y(2025, 12, 1)]);
  ok(g[0] === null && g[1] === .99 && g[2] === null && !none[1].length, "a figure no power of ten explains, or with the wrong sign, is left out; without a plausible share count nothing is changed");
  const saved = fs.readdirSync(P("data/esef")).filter(f => !/^(index|lei-manual)/.test(f)).map(f => [f, J("data/esef/" + f)]).filter(([, j]) => { const L = []; if (j.annual) E.epsScale(structuredClone(j.annual), L); return L.length; }).map(x => x[0]);
  ok(!saved.length, `no saved ESEF file keeps a profit per share in the wrong unit${saved.length ? ": " + saved.join(", ") : ""}`);

  // the whole page on Airbus: the clock of the fixture is moved inside, then after, the session of the last saved bar
  const { runPage, fixture } = await import("./page.mjs"), F = fixture(), IX = fs.readFileSync(P("index.html"), "utf8"), K = Object.keys(F.answers).filter(k => /^chart (AIR\.PA|\^STOXX|EX\S+) /.test(k)), last = F.answers["chart AIR.PA 2y 1d"].chart.result[0].timestamp.at(-1), day0 = new Date(last * 1e3).toISOString().slice(0, 10), at = s => Date.parse(day0 + "T" + s + ":00Z") / 1e3;
  const at_ = async t => { const A = structuredClone(F.answers); for (const k of K) A[k].chart.result[0].meta.currentTradingPeriod = { regular: { start: at("08:00"), end: at("16:30") } }; return (await runPage({ html: IX, symbols: ["AIR.PA"], answers: A, now: `${day0}T${t}:00.000Z` })).batch; };
  const mid = await at_("12:21"), auc = await at_("16:40"), end = await at_("17:00"), B = b => b.files["AIR.PA"].bars, wk = d => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
  ok(B(end).daily.at(-1).d === day0 && B(end).unfinished_day_left_out === null && B(end).weekly.at(-1).d >= wk(day0), `after the close the day is saved (${day0})`);
  ok([mid, auc].every(b => B(b).daily.at(-1).d < day0 && B(b).daily.length >= B(end).daily.length - 1 && B(b).unfinished_day_left_out === day0), "during the session and the closing auction the unfinished day is not saved as a close");
  ok(B(mid).weekly.at(-1).d < wk(day0) && (!mid.files["AIR.PA"].fund || mid.files["AIR.PA"].fund.weekly.at(-1).d < wk(day0)) && (!mid.bench?.["^STOXX"] || mid.bench["^STOXX"].weekly.at(-1).d < wk(day0)), "the stock, its sector fund and the index leave out the same unfinished week");
  const CO = vm.runInNewContext(IX.match(/const sesOpen=.*\n/)[0].replace("const sesOpen=", "globalThis.f=") + "f", { isN: v => typeof v === "number" && isFinite(v), Date }), n = Date.now() / 1e3;
  ok(CO({ currentTradingPeriod: { regular: { start: n - 60, end: n + 60 } } }) && !CO({ currentTradingPeriod: { regular: { start: n - 6e4, end: n + 2e4 } } }) && !CO({ currentTradingPeriod: { regular: { start: n + 60, end: n + 6e3 } } }) && !CO({}), "coins (all-day trading), a session that has not opened and a missing timetable count as closed");

  const src = IX.slice(IX.indexOf("const GATE="), IX.indexOf("\n", IX.indexOf("const GATE="))) + "\n" + IX.slice(IX.indexOf("function gateCore("), IX.indexOf("\nfunction ltGate("));
  const GC = vm.runInNewContext("const MIN_COV=.4;" + src + ";gateCore", {}), G = c => Object.fromEntries(["profit", "value", "health"].map(k => [k, { cov: c, tw: 1, name: k }])), txt = c => GC(G(c), { profit: 21, value: 22, health: 9 }, 30, "equity").reasons.join();
  ok(/coverage 69\.6% \(needs 70%\)/.test(txt(.6957)) && /coverage 69\.9% \(needs 70%\)/.test(txt(.69996)) && /coverage 62% \(needs 70%\)/.test(txt(.62)) && !/coverage/.test(txt(.7)), "coverage just under the limit shows its decimal, never \"70% (needs 70%)\"");
}

section("Sivers' accounts from its own reports (23 Dec 2026)");
{
  const R = J("data/reports/SIVE.ST.json"), h = R.half, y = R.annual.at(-1), IX = fs.readFileSync(P("index.html"), "utf8"), RA = vm.runInNewContext("const last=a=>a[a.length-1],DMY=s=>s;" + IX.slice(IX.indexOf("function reportAccounts("), IX.indexOf("/* ---------- SEC filing check")) + ";reportAccounts", {}), t = RA(R, null, "SEK").d.ttm;
  // by hand from the Q3 2026 report, SEK m: sales 270.3 + 140.3 − 230.3 = 180.3; operating result −199.4 − 268.5 + 108.5 = −359.4; cash flow −50.5 − 202.9 + 20.8 = −232.6
  ok(Math.round(t.rev / 1e5) === 1803 && Math.round(t.op / 1e5) === -3594 && Math.round(t.ocf / 1e5) === -2326 && t.end === "2026-09-30", `12 months to 30/09/2026: sales ${t.rev / 1e6}, operating result ${t.op / 1e6}, cash flow ${t.ocf / 1e6} SEK m, as worked out by hand`);
}

section("Saved price history and analyst snapshot");
{
  const { saveFiles } = await import(P("scripts/lib/save-files.mjs"));
  const os = await import("node:os"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sgf-"));
  const daily = Array.from({ length: 300 }, (_, i) => ({ d: `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + i % 28).padStart(2, "0")}`, o: 10, h: 11, l: 9, c: 10 + i / 100, v: 1000 }));
  const weekly = Array.from({ length: 260 }, (_, i) => ({ d: `w${i}`, c: 10 + i / 10 }));
  const mk = (eps, tgt) => ({ files: { "DLG.MI": { bars: { symbol: "DLG.MI", currency: "EUR", daily, weekly, weekly_adjusted: true, sector: { symbol: "EXH7.DE", name: "STOXX 600 Personal & household goods" } },
      fund: { symbol: "EXH7.DE", name: "STOXX 600 Personal & household goods", weekly }, analyst: { symbol: "DLG.MI", price: 46.8, eps_estimates: [{ fy: 2026, eps, analysts: 9 }], forward_pe: 19.5, target_mean: tgt } },
    "BAD": { bars: { symbol: "BAD", daily: daily.slice(0, 10), weekly: [] }, fund: null, analyst: null } }, bench: { "^STOXX": { symbol: "^STOXX", weekly, weekly_adjusted: false } } });
  let e = null, r1, r2;
  try { r1 = saveFiles(mk(2.4, 50), tmp, "2026-12-11", "2026-12-12T09:00:00.000Z"); r2 = saveFiles(mk(2.5, 52), tmp, "2026-12-18", "2026-12-19T09:00:00.000Z"); } catch (x) { e = x.message; }
  const rd = f => JSON.parse(fs.readFileSync(path.join(tmp, f), "utf8"));
  let B, A, BI, ST;
  try { B = rd("data/bars/DLG.MI.json"); A = rd("data/analyst/DLG.MI.json"); BI = rd("data/bars/index.json"); ST = rd("data/bars/_STOXX.json"); } catch (x) { e = e || x.message; }
  ok(!e && r1.bars === 1 && B.daily.length === 300 && B.weekly.length === 260 && B.sector.symbol === "EXH7.DE" && !fs.existsSync(path.join(tmp, "data/bars/BAD.json")) && BI.symbols["DLG.MI"].file === "DLG.MI.json" && BI.funds["EXH7.DE"] && ST.weekly.length === 260 && BI.benchmarks["^STOXX"].file === "_STOXX.json",
    `saveFiles: price history per stock (a stock with too few bars keeps no file), sector fund and benchmark files, index${e ? ": " + e : ""}`);
  ok(!e && A.history.length === 2 && A.history[0].run === "2026-12-11" && A.history[1].target_mean === 52 && A.target_mean === 52 && A.history[1].eps === 2.5, "saveFiles: analyst snapshot keeps one dated row per run (estimates history builds up week by week)");
  const IX = fs.readFileSync(P("index.html"), "utf8");
  ok(/function batchFiles\(\)/.test(IX) && /window\.SG_BATCH\.files=window\.SG_BATCH\.files\|\|\{\}\)\[sym\]=batchFiles\(\)/.test(IX) && /for\(const b of \["SPY","\^STOXX","\^GSPTSE"\]\)/.test(IX) && /S\.gmtOff=/.test(IX)
    && /saveFiles\(batch, ROOT, day\)/.test(fs.readFileSync(P("scripts/run-watchlist.mjs"), "utf8")) && /git add data\/runs data\/latest\.json data\/bars data\/analyst/.test(fs.readFileSync(P(".github/workflows/weekly-watchlist.yml"), "utf8")),
    "The weekly run exports bars and analyst data from the page, saves them and commits data/bars and data/analyst");
}

// 6e0. consensus data in the weekly run (12 Dec 2026): 0 of 129 stocks had a forward P/E in the 12 Dec run
section("Consensus in the weekly run");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), RW = fs.readFileSync(P("scripts/run-watchlist.mjs"), "utf8");
  ok(/if\(DIRECT\)\{const ac=new AbortController\(\)/.test(IX) && /via="Yahoo quoteSummary \(weekly run\)"/.test(IX) && /page\.route\(\/\^https:\\\/\\\/query\[12\]\\\.finance\\\.yahoo\\\.com\\\/v10\\\/finance\\\/quoteSummary/.test(RW),
    "Analyst consensus: the weekly run asks quoteSummary directly (the runner adds Yahoo's crumb, as for fund data), then the own relay");
  // (20 Dec 2026, audit follow-up) the forward EPS is fwdEps on the fiscal-year consensus, dated today; Nasdaq's multiple only without estimates
  const m = IX.match(/ if\(px&&Array\.isArray\(S\.est\)&&S\.est\.length&&L&&L\.end\)\{const qC=[^\n]*fwdEps[^\n]*\n[^\n]*\}\}\n if\(fe==null&&nd\.fpe[^\n]*/);
  const fsrc = (() => { const i = IX.indexOf("function fwdEps("); let d = 0; for (let k = IX.indexOf("{", i); k < IX.length; k++) { if (IX[k] === "{") d++; else if (IX[k] === "}" && !--d) return IX.slice(i, k + 1); } return ""; })();
  let fe = null, fs_ = null, e = null, fe2 = null;
  const ei = /^function estIn\(.*$/m.exec(IX)[0] + ";const pence=c=>c==='GBp'||c==='GBX',DMY=x=>x,fxRate=(a,b)=>a===b?1:S.fx&&S.fx.from===a&&S.fx.to===b?S.fx.rate:null;";
  let nov = null, novNo = null;
  try { const f = new Function("S", "L", "px", "nd", "TODAY", ei + fsrc + ";let fe=null,fs=null;" + m[0].replace("new Date().toISOString().slice(0,10)", "TODAY") + ";return [fe,fs]");
    [fe, fs_] = f({ est: [{ y: 2026, eps: 8.5, n: 30 }, { y: 2027, eps: 9.4, n: 28 }, { y: 2025, eps: 7.9 }] }, { end: "2025-09-27" }, 255, {}, "2026-12-20");
    [fe2] = f({ est: [] }, { end: "2025-09-27" }, 255, { fpe: 31.5 }, "2026-12-20");
    const N = { est: [{ y: 2026, eps: 9.1214 }, { y: 2027, eps: 10.0527 }], cur: "CHF", estCur: "USD" }; [nov] = f({ ...N, fx: { from: "USD", to: "CHF", rate: .8, date: "x" } }, { end: "2025-12-31" }, 129.2, {}, "2026-12-31"); [novNo] = f(N, { end: "2025-12-31" }, 129.2, {}, "2026-12-31"); } catch (x) { e = x.message; }
  ok(!e && Math.abs(fe - 255 / 9.4) < 1e-9 && /fiscal 2027 \(77% of it ahead\)/.test(fs_) && fe2 === 31.5,
    `Forward P/E: price ÷ fwdEps (September year end on 20/12/2026: FY2026 is over, 77% of FY2027 ahead, no FY2028 → FY2027 alone); Nasdaq's multiple only without estimates${e ? ": " + e : ""}`);
  ok(nov != null && Math.abs(nov - 129.2 / (10.0527 * .8)) < 1e-9 && novNo === null, "Forward P/E: a consensus in dollars against a price in francs (Novartis) is converted at the dated rate (129.20 / (10.0527 × 0.8) = 16.07), left out without one");
}

// 6e. own relay (SG_RELAY / MY_PROXY): off when empty, tried before the public relays when set
section("own relay");
{
  // the relay passes a refusal on: one request, one name (22 Dec 2026); an expired crumb is renewed once
  { const W = (await import(P("relay/worker.js"))).default, f0 = globalThis.fetch, seen = []; let code = 429, crumbs = 0;
    globalThis.fetch = async (u, o = {}) => { const x = String(u); if (x.includes("fc.yahoo.com")) return new Response("", { headers: { "set-cookie": "A=1; path=/" } }); if (x.includes("getcrumb")) { crumbs++; return new Response("abc"); }
      seen.push(o.headers["user-agent"]); return new Response("{}", { status: code }); };
    const ask = u => W.fetch(new Request("https://relay.test/?url=" + encodeURIComponent(u)));
    try { const a = await ask("https://query1.finance.yahoo.com/v8/finance/chart/AAPL"), n = seen.length; code = 401; await ask("https://query1.finance.yahoo.com/v10/finance/quoteSummary/AAPL"); const n2 = seen.length - n, st = await ask("https://stooq.com/q/d/l/?s=aapl.us");
      ok(a.status === 429 && n === 1 && n2 === 2 && crumbs === 2 && new Set(seen).size === 1 && st.status === 403, "relay: a refusal by Yahoo (429) is passed on after one request under one name, an expired crumb is renewed once, Stooq is refused"); }
    finally { globalThis.fetch = f0; } }
  const IX = fs.readFileSync(P("index.html"), "utf8");
  ok(/^const MY_PROXY="(https:\/\/[a-z0-9.-]+\.workers\.dev\/\?url=)?";$/m.test(IX), "index.html MY_PROXY is empty or a workers.dev address ending in ?url=");
  ok(/function race\(url,ok,o=\{\}\)\{[^\n]*\n if\(!MY_PROXY\)return raceAll/.test(IX), "index.html race(): own relay first, public relays only as a backup");
  const out = execFileSync(process.execPath, ["--input-type=module", "-e",
    `import { OWN_RELAY, RELAYS } from ${JSON.stringify(P("scripts/lib/net.mjs"))}; console.log(OWN_RELAY + " " + RELAYS.own("https://query1.finance.yahoo.com/v8/finance/chart/MSFT?range=1d"));`],
    { env: { ...process.env, SG_RELAY: "https://r.example.workers.dev/?url=" } }).toString().trim();
  ok(out === "https://r.example.workers.dev/?url= https://r.example.workers.dev/?url=https%3A%2F%2Fquery1.finance.yahoo.com%2Fv8%2Ffinance%2Fchart%2FMSFT%3Frange%3D1d", "jobs: SG_RELAY builds the own route");
}

// 6. network helper (local server only): a stalled answer times out, dead routes are dropped
section("network helper (scripts/lib/net.mjs)");
{
  const http = await import("node:http"), { fetchText, Routes } = await import(P("scripts/lib/net.mjs"));
  const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "application/json" }); r.write("{"); }).listen(0);   // headers, then nothing
  await new Promise(r => srv.once("listening", r));
  const t0 = Date.now(); let e = null;
  try { await fetchText(`http://127.0.0.1:${srv.address().port}/`, { timeout: 1500 }); } catch (x) { e = x; }
  const s = (Date.now() - t0) / 1000;
  ok(e && s < 4, `a server that sends headers then stalls is cut at the timeout (${s.toFixed(1)} s)`);
  const R = new Routes(["a", "b"], { maxStrikes: 2, timeout: 500 }); let calls = 0;
  for (let i = 0; i < 5; i++) await R.get("u", () => undefined, { wrap: () => { calls++; return "http://127.0.0.1:1/"; } });
  ok(calls === 4, `two dead routes are dropped after 2 failures each (${calls} calls for 5 requests)`);
  srv.close(); srv.closeAllConnections?.();
}

// 6b. strings from relay answers never reach the page as HTML (29 Nov 2026): money() escapes an unknown currency, the
// Yahoo currency is accepted only as an ISO code, CSV cells that start like a formula are quoted
section("relay strings");
{
  const IX = fs.readFileSync(P("index.html"), "utf8"), HI = fs.readFileSync(P("history.html"), "utf8");
  const line = (src, re) => (src.match(re) || [""])[0];
  const evil = '<img src=x onerror=alert(1)>';
  const ixCode = [line(IX, /^const esc=.*$/m), line(IX, /^const CUR=.*$/m), line(IX, /^const money=.*$/m)].join("\n");
  const m1 = vm.runInNewContext(ixCode + "\nmoney", { isN: v => typeof v === "number" && isFinite(v) });
  ok(!m1(1.5, evil).includes("<") && m1(1.5, "EUR").startsWith("€"), "index.html money(): unknown currency escaped, known ones kept");
  ok(/S\.cur=\/\^\(\?:\[A-Z\]\{3\}\|GBp\|GBX\)\$\/\.test\(m\.currency\)/.test(IX), "index.html: Yahoo currency accepted only as an ISO code");
  const q = vm.runInNewContext(line(HI, /const q=v=>.*?;   \/\//).replace(/;   \/\/$/, "") + "\nq", {});
  ok(q("=HYPERLINK(1)") === "'=HYPERLINK(1)" && q(-1.5) === "-1.5" && q('a"b') === '"a""b"', "history.html CSV: formula-like text quoted, numbers kept");
  ok(HI.includes('id="sec"') && HI.includes(`cell("Added"`) && HI.includes(`cell("Last run"`) && ["Decision", "Long-term", "Price range", "Trend"].every(x => HI.includes(`("${x}",`)) && HI.includes("SGView.checks(TT,r.aurelion)") && !HI.includes("border:1px solid") && HI.includes("Full analysis") && HI.includes("const SECT=") && !HI.includes('class="tile"'),
     "history.html (7 Dec 2026): same cards as the Watchlist Review (six tiles, sector filter, dated prices, Full analysis), no outlines, no summary tiles");
}

// 6h. SEC statements (scripts/sec-statements.mjs): XBRL facts → Alpha Vantage fields (concept switch, restatement,
// year-to-date cash flows turned into quarters, watchlist symbol → SEC ticker)
section("SEC statements");
{
  const { toStatements, secTicker } = await import(P("scripts/sec-statements.mjs"));
  const d = (start, end, val, form, filed) => ({ start, end, val, form, filed });
  const cf = { facts: { "us-gaap": {
    Revenues: { units: { USD: [d("2023-01-01", "2023-12-31", 400, "10-K", "2024-02-01"), d("2023-01-01", "2023-12-31", 410, "10-K", "2025-02-01"),
      d("2024-01-01", "2024-03-31", 100, "10-Q", "2024-05-01"), d("2024-04-01", "2024-06-30", 105, "10-Q", "2024-08-01"), d("2024-07-01", "2024-09-30", 110, "10-Q", "2024-11-01")] } },
    RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [d("2024-01-01", "2024-12-31", 440, "10-K", "2025-02-01")] } },
    NetCashProvidedByUsedInOperatingActivities: { units: { USD: [d("2024-01-01", "2024-03-31", 30, "10-Q", "2024-05-01"), d("2024-01-01", "2024-06-30", 70, "10-Q", "2024-08-01"),
      d("2024-01-01", "2024-09-30", 100, "10-Q", "2024-11-01"), d("2024-01-01", "2024-12-31", 150, "10-K", "2025-02-01")] } },
    Assets: { units: { USD: [{ end: "2023-12-31", val: 900, form: "10-K", filed: "2024-02-01" }, { end: "2024-12-31", val: 1000, form: "10-K", filed: "2025-02-01" }] } },
  } } };
  const st = toStatements(cf, "TEST"), A = st.income.annualReports, Q = st.cashflow.quarterlyReports;
  ok(A.map(r => r.fiscalDateEnding).join() === "2024-12-31,2023-12-31", "annual dates newest first");
  ok(A[0].totalRevenue === "440" && A[1].totalRevenue === "410", "revenue follows the concept switch and takes the restated value");
  ok(A[1].filed === "2024-02-01", "`filed` = first publication of the year");
  ok(st.balance.annualReports[0].totalAssets === "1000" && A[0].grossProfit === "None", "instants by year end; missing fields are \"None\"");
  ok(Q.find(r => r.fiscalDateEnding === "2024-06-30")?.operatingCashflow === "40", "year-to-date cash flow → quarter (H1 − Q1)");
  ok(!Q.some(r => r.fiscalDateEnding === "2024-12-31"), "a quarter with no income figure is dropped");
  const { currencyOf } = await import(P("scripts/sec-statements.mjs"));
  ok(currencyOf({ "us-gaap": { Revenues: { units: { RUB: [1, 2, 3, 4].map(k => ({ end: `201${k}-12-31`, val: 1 })), USD: [{ end: "2025-12-31", val: 1 }] } } } }) === "USD",
    "currency = the one of the latest facts, not the most used (Nebius: roubles → dollars)");
  const own = toStatements({ facts: { "ifrs-full": { ProfitLoss: { units: { USD: [d("2024-01-01", "2024-12-31", 5, "20-F", "2025-02-01")] } } },
    nvs: { NetSalesToThirdParties: { units: { USD: [d("2024-01-01", "2024-12-31", 50, "20-F", "2025-02-01")] } } } } }, "NVS");
  ok(own.income.annualReports[0].totalRevenue === "50" && own.revenue_concept === "nvs:NetSalesToThirdParties", "revenue from the company's own concept when no standard one exists");
  const fb = toStatements({ facts: { "us-gaap": {
      Revenues: { units: { USD: [d("2024-01-01", "2024-12-31", 100, "10-K", "2025-02-01")] } },
      SellingAndMarketingExpense: { units: { USD: [d("2024-01-01", "2024-12-31", 7, "10-K", "2025-02-01")] } },
      GeneralAndAdministrativeExpense: { units: { USD: [d("2024-01-01", "2024-12-31", 3, "10-K", "2025-02-01")] } },
      LongTermDebt: { units: { USD: [{ end: "2024-12-31", val: 50, form: "10-K", filed: "2025-02-01" }] } },
      LongTermDebtCurrent: { units: { USD: [{ end: "2024-12-31", val: 5, form: "10-K", filed: "2025-02-01" }] } } },
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2025-01-20", val: 900, form: "10-K", filed: "2025-02-01" }] } } } } }, "FB");
  ok(fb.income.annualReports[0].sellingGeneralAndAdministrative === "10" && fb.balance.annualReports[0].longTermDebt === "45" && fb.balance.annualReports[0].commonStockSharesOutstanding === "900",
    "fallbacks: SG&A = selling + G&A, long-term debt = total − current, shares from the cover page");
  ok(secTicker("NOVN.SW") === "NVS" && secTicker("BRK-B") === "BRK-B" && [secTicker("AI.PA"), secTicker("BTC-USD"), secTicker("^GSPC")].every(v => v === null), "watchlist symbol → SEC ticker");
}

// 6i. Watchlist edits from the page (scripts/watchlist-edit.mjs, used by watchlist-edit.yml)
section("watchlist edit");
{
  const { parseTitle, editWatchlist } = await import(P("scripts/watchlist-edit.mjs"));
  const base = "# head\nAAPL\nCB        # Chubb\n# --- EU ---\nASML.AS\n";
  ok(JSON.stringify(parseTitle("Watchlist: add asml.as")) === '{"op":"add","sym":"ASML.AS"}' && parseTitle("Watchlist: remove ^GSPC").sym === "^GSPC", "title → add/remove + symbol");
  ok([parseTitle("Watchlist: add AAPL; rm -rf"), parseTitle("Watchlist: delete AAPL"), parseTitle("add AAPL"), parseTitle("Watchlist: add $(x)")].every(v => v === null), "anything else is refused");
  const a = editWatchlist(base, "add", "NVDA");
  ok(a.changed && a.text.endsWith("# --- Added from the page ---\nNVDA\n") && editWatchlist(a.text, "add", "MSFT").text.endsWith("NVDA\nMSFT\n"), "add: appended under one 'Added from the page' section");
  ok(!editWatchlist(base, "add", "ASML.AS").changed && !editWatchlist(base, "remove", "MSFT").changed, "no change when already there / not there");
  const r = editWatchlist(base, "remove", "CB");
  ok(r.changed && !/Chubb/.test(r.text) && /# --- EU ---\nASML.AS/.test(r.text), "remove: the symbol's line goes (with its comment), headers stay");
}

// 6j. Discovery job (scripts/discovery.mjs): rotation, alerts, universe parsers
section("discovery");
{
  const D = await import(P("scripts/discovery.mjs"));
  const secs = ["Tech", "Health", "Energy", "Financials", "Industrials"];
  const U = Array.from({ length: 50 }, (_, i) => ({ sym: `S${i}`, sector: secs[i % 5], name: `Co ${i}` }));
  const today = "2026-12-04", watch = new Set(["S0", "S1", "S2"]);
  const H = { S10: { region: "us", sector: "Tech", checked: "2026-10-20", lt: 5.1, prov: false, state: "price_high", over: .08, picked: "2026-10-20" },     // near miss, 45 days ago
              S11: { region: "us", sector: "Health", checked: "2026-11-20", lt: 7.3, state: "price_high", over: .02, picked: "2026-11-20" },   // near miss but only 14 days ago
              S12: { region: "us", sector: "Energy", checked: "2026-08-01", lt: 7.4, state: "price_high", over: .4, picked: "2026-08-01" },   // oldest check
              S13: { region: "us", sector: "Energy", checked: "2026-09-01", lt: 5.0, picked: "2026-09-01" },
              S14: { region: "us", sector: "Financials", fails: 1, fail_until: "2027-01-10", picked: "2026-10-12" },
              S15: { region: "us", sector: "Tech", checked: "2026-11-30", lt: 5, picked: "2026-11-30" }, S20: { region: "us", sector: "Tech", checked: "2026-11-28", lt: 5, picked: "2026-11-28" } };
  const p = D.pickRegion(U, H, watch, today, "us", 5), syms = p.map(x => x.sym);
  ok(p.length === 5 && new Set(syms).size === 5 && !syms.some(s => watch.has(s)) && !syms.includes("S14"), "5 distinct picks; watchlist and recently failed stocks excluded");
  ok(p.filter(x => x.slot === "new").length === 3 && p.filter(x => x.slot === "new").every(x => !H[x.sym]), "3 never-checked stocks");
  { const q = D.pickRegion(U, { ...H, S21: { region: "us", sector: "Tech", checked: "2026-10-20", state: "close", over: .01, picked: "2026-10-20" }, S22: { region: "us", sector: "Tech", checked: "2026-10-20", state: "close", over: -.2, picked: "2026-10-20" } }, watch, today, "us", 5);
    const b = D.summaryBody([{ sym: "S21", region: "us", state: "close", exp: .071, why: "a year of heavy investment moves the result" }], today);
    ok(q.find(x => x.slot === "near miss")?.sym === "S21" && /too close to call \(\+7\.1%\)/.test(b) && !/Why no price verdict/.test(b), "near miss: a stock 1% above its range that is too close to call comes first, one under its range is no near miss; the summary shows its base case");
    const near = E => D.pickRegion(U, { ...H, S21: { region: "us", sector: "Tech", checked: "2026-10-20", picked: "2026-10-20", ...E } }, watch, today, "us", 5).find(x => x.slot === "near miss")?.sym;
    ok(near({ state: "below", lt: 7.2, prov: false }) === "S21" && near({ state: "none", lt: 7.45, prov: false }) === "S21" && near({ state: "price_high", over: .5, lt: 7.45, prov: true }) === "S10" && near({ state: "none", lt: 7.45 }) === "S10" && near({ state: "unsafe", lt: 7.45, prov: false }) === "S10" && near({ state: "below", lt: 8, prov: false }) === "S10",
      "near miss on both methods: passes one and just misses the other first; a long-term score from 6.5 counts too, never a provisional or unmarked one, an unsafe stock, or one that already passes both"); }
  ok(p.find(x => x.slot === "near miss")?.sym === "S10" && p.find(x => x.slot === "re-check")?.sym === "S12", "near miss = at most 15% above the range, checked 30+ days ago; re-check = oldest check 60+ days ago");
  ok(!p.filter(x => x.slot === "new").some(x => x.sector === "Tech"), "new picks avoid the sector most picked in the last 30 days");
  ok(JSON.stringify(D.pickRegion(U, H, watch, today, "us", 5)) === JSON.stringify(p) && JSON.stringify(D.pickRegion(U, H, watch, "2026-12-05", "us", 5)) !== JSON.stringify(p), "same date = same picks; another date = other picks");
  const p2 = D.pickRegion(U.slice(0, 12), { S10: H.S10 }, watch, today, "us", 5);
  ok(p2.length === 5 && p2.filter(x => x.slot === "new").length === 4, "no re-check candidate: the slot falls back to a never-checked stock");
  ok(D.pickRegion(U.slice(0, 3), {}, watch, today, "us", 5).length === 0, "nothing eligible: no picks");
  const hist = { A: { alerted: { date: "2026-11-20", state: "in_range" } }, B: { alerted: { date: "2026-11-20", state: "in_range" } }, C: { alerted: { date: "2026-10-01", state: "below" } }, D: { alerted: { date: "2026-11-20", lt: 7.6 } } };
  const al = D.alertsFor([{ sym: "A", state: "in_range" }, { sym: "B", state: "below" }, { sym: "C", state: "below" }, { sym: "D", state: "in_range" }, { sym: "E", state: "in_range" }, { sym: "F", state: "price_high", lt: 9 }, { sym: "G", state: "none", lt: 8, prov: true }, { sym: "H", state: "unsafe", lt: 9 }, { sym: "A2", state: "in_range", lt: 7.5 }], { ...hist, A2: hist.A }, today).map(r => r.sym);
  ok(al.join() === "B,C,D,E,F,A2", "stars: one method is enough, never a provisional score or an unsafe stock; same stock again only after 30 days, when it passes the other method too or when it falls below the range");
  ok(D.passes({ state: "below", lt: 7.5 }).join() === "dec,score" && D.passes({ state: "price_high", lt: 7.4 }).length === 0 && D.passes({ state: "weak", lt: 9 }).length === 0, "both methods: 7.5 passes, 7.4 does not; low quality blocks the score");
  const h2 = D.updateHistory({}, [{ sym: "X", region: "eu", sector: "Tech", lt: 7.2, st: 5 }, { sym: "Y", region: "eu", sector: "Energy", lt: null }], today);
  ok(h2.X.checked === today && h2.X.lt === 7.2 && h2.Y.fail_until === "2027-03-04" && !h2.Y.checked, "history: scored → checked; no data → skipped for 90 days");
  const wiki = '<table class="wikitable sortable" id="constituents"><tr><th>Symbol</th><th>Security</th><th>GICS Sector</th></tr><tr><td><a href="x">BRK.B</a></td><td><a>Berkshire</a></td><td>Financials</td></tr><tr><td>MMM</td><td>3M</td><td>Industrials<sup>[1]</sup></td></tr></table>';
  ok(JSON.stringify(D.parseWikiTable(wiki)) === '[{"sym":"BRK-B","name":"Berkshire","sector":"Financials"},{"sym":"MMM","name":"3M","sector":"Industrials"}]', "Wikipedia table → Yahoo symbols (BRK.B → BRK-B)");
  const csv = 'Fund Holdings as of,"Dec 03, 2026"\n\nTicker,Name,Sector,Asset Class,Market Value,Weight (%),Notional Value,Shares,Price,Location,Exchange,Currency\n"ASML","ASML HOLDING NV","Information Technology","Equity","1","3","1","1","1","Netherlands","Euronext Amsterdam","EUR"\n"NOVO B","NOVO NORDISK","Health Care","Equity","1","2","1","1","1","Denmark","Omx Nordic Exchange Copenhagen A/S","DKK"\n"BP.","BP PLC","Energy","Equity","1","1","1","1","1","United Kingdom","London Stock Exchange","GBP"\n"EUR","EUR CASH","Cash","Cash","1","0","1","1","1","Germany","-","EUR"';
  ok(D.parseIshares(csv).map(r => r.sym).join() === "ASML.AS,NOVO-B.CO,BP.L", "iShares holdings → Yahoo symbols (exchange suffix, spaces and trailing dots), cash rows dropped");
  const sr = [{ sym: "MEDP", region: "us", name: "Medpace", state: "below", exp: .157, lt: 7.6, st: 6.5 }, { sym: "SRG.MI", region: "eu", name: "Snam", state: "none", why: "Needs the regulated-asset model" }, { sym: "X", region: "eu", name: "A|B", state: null }, { sym: "NTAP", region: "us", name: "NetApp", state: "price_high", exp: .043, lt: 7.6, st: 6.2 }];
  const sb = D.summaryBody(sr, today);
  ok(D.summaryTitle(sr, today) === "Discovery 04/12/2026: 1 pass both methods, 1 pass one" && /\| ★★ \| \[\*\*MEDP\*\*\]\([^)]+\?s=MEDP\) Medpace, US \| \*\*below range\*\* \(\+15\.7%\) \| \*\*7\.6\*\* \| 6\.5 \|/.test(sb) && /\| ★ \| [^|]+NetApp, US \| above range \(\+4\.3%\) \| \*\*7\.6\*\* \| 6\.2 \|/.test(sb) && sb.indexOf("NTAP") < sb.indexOf("SRG.MI")
    && /\|  \| \[SRG\.MI\][^|]+, EU \| no conclusion \| ∅ \| ∅ \|/.test(sb) && /- SRG\.MI: Needs the regulated-asset model/.test(sb) && /A\/B/.test(sb) && sb.includes("not investment advice.") && sb.endsWith("@wassim96-dot"), "daily summary: one table row per stock, starred states in bold, the reason when there is no verdict, owner mentioned (phone notification)");
  ok(D.watchSet("AAPL  # Apple\n# x\nasml.as\n").has("ASML.AS") && D.watchSet("AAPL # a").size === 1, "watchlist symbols read like the page does");
}

// 6f. Watchlist Review (scripts/weekly_review.py): horizons that start from the same run share one section (no repeated cards)
section("watchlist review");
{
  const out = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "sg-review-"));
  const err = run("python3", [P("scripts/weekly_review.py"), "--out", out]);
  if (ok(!err, `weekly_review.py renders${err ? ": " + err : ""}`)) {
    const html = fs.readFileSync(path.join(out, "review.html"), "utf8"), rj = JSON.parse(fs.readFileSync(path.join(out, "review.json"), "utf8"));
    const n = Object.keys(rj.tickers || {}).length, mcs = (html.match(/<article class="mc"/g) || []).length, lns = (html.match(/<button type="button" class="more" aria-expanded="false">/g) || []).length, stk = Object.values(rj.tickers).filter(t => t.decision).length;
    ok(mcs === n && lns === n, `one card with "Full analysis" per ticker (${mcs} of ${n} tickers)`);
    ok((html.match(/<i>Decision<\/i>/g) || []).length === stk && (html.match(/<i>Price range<\/i>/g) || []).length === stk && (html.match(/<i>Long-term<\/i>/g) || []).length === n && (html.match(/<i>Trend<\/i>/g) || []).length === n && (html.match(/<i>Minervini<\/i>/g) || []).length === stk && (html.match(/<i>Aurelion<\/i>/g) || []).length === stk && !/Minervini template/.test(html) && !/font-size:1[0-2](\.\d+)?px/.test(html) && !html.includes("border:1px solid"),
       `six tiles on every stock (${stk}: decision, long-term, price range, trend, Minervini full check, Aurelion), two on funds, indices and coins, no text under 13 px, no outlines`);
    ok(html.includes('id="q"') && html.includes('id="sf"') && !/<option value="Health Care"/.test(html) && /<em>\d\d\/\d\d\/\d{4}<\/em>/.test(html) && html.includes('<details class="fc">') && html.includes(">Added<") && html.includes(">Last run<") && !html.includes('class="tc"') && !html.includes("<h3>Long-term score up"),
       "review layout: search + one filter (one name per sector), dd/mm/yyyy dates with three dated prices, folded market cards");
    const C = rj.coverage;
    ok(C && C.stocks > 0 && Array.isArray(C.withheld) && Array.isArray(C.most_missing) && C.most_missing.every(([l, p]) => typeof l === "string" && p > 0 && p <= 100)
       && html.includes(">Data coverage<") && /stocks have a long-term score/.test(html), "audit N03: the review reports scores withheld by the coverage gate and the scored indicators missing most often");
  }
  /* 26 Dec 2026, layout "six tiles": the counts, what changed, the owner's stocks (command line only) and "close to a limit" are choices of the one filter, said on the card itself */
  {
    const R = path.join(out, "repo"), day = ["2026-12-25", "2027-01-01"], st = ["below", "in_range", "price_high", "weak", "unsafe", "none"], L = { below: "Sound business, price below the required-return range", none: "Cannot conclude" };
    fs.mkdirSync(path.join(R, "scripts"), { recursive: true }); fs.cpSync(P("scripts/weekly_review.py"), path.join(R, "scripts/weekly_review.py")); fs.mkdirSync(path.join(R, "data/runs"), { recursive: true });
    const row = (i, s, px) => ({ sym: "T" + i, name: `Test ${i} <b>, Inc.`, kind: "equity", cur: "USD", price: px, chg_1w: i - 3, sector: "Technology", long_term: { score: [7.6, 7.2, 7.5, 6, 9, null][i] }, timing: { score: 5 }, decision: { engine: "x", state: s, label: L[s] || s, reasons: s === "none" ? ["Needs the bank model"] : [], price: { price: px, low: 100, high: 110, expected: .1 }, safety: { oe: [s !== "unsafe", 1] }, quality: { level: "high", passed: 5, known: 6 }, size: { max_weight: .05 }, base: { end: "2026-09-30" } } });
    const A1 = st.map((s, i) => row(i, s, [97, 105, 112, 50, 50, 50][i])), B1 = A1.map((r, i) => i === 0 ? row(0, "in_range", 101) : r);
    [A1, B1].forEach((rs, i) => fs.writeFileSync(path.join(R, "data/runs", day[i] + ".json"), JSON.stringify({ results: rs }))); fs.writeFileSync(path.join(R, "data/runs/index.json"), JSON.stringify({ runs: day }));
    const e2 = run("python3", [path.join(R, "scripts/weekly_review.py"), "--out", R, "--owned", "T5,ZZZ"]), h = e2 ? "" : fs.readFileSync(path.join(R, "review.html"), "utf8"), card = i => { const a = h.indexOf(`id="t-T${i}"`); return a < 0 ? "" : h.slice(a, h.indexOf("</article>", a)); }, opt = x => h.includes(`>${x}</option>`);
    ok(!e2 && opt("Passes both (1)") && opt("Decision file only (1)") && opt("Long-term score only (1)") && opt("Passes neither (2)") && opt("Not enough data (1)") && /data-r="neither"/.test(card(4)) && card(4).includes("Not met: cash earned<br>The score alone would pass")
      && card(4).includes(">9.0</b>") && card(4).includes('<i>Price range</i><div class="v tx"><b style="color:var(--ink2)">None'), `review: counts per reading of the two methods in the filter, an unsafe stock never passes and shows no range${e2 ? ": " + e2 : ""}`);
    ok(opt("Changed since last run (1)") && card(0).includes("Below range → in range") && [1, 2, 3, 4, 5].every(i => !card(i).includes(" → ")  || !/data-f="[^"]*chg/.test(card(i))) && /data-f="chg near"/.test(card(0)), "review: only the stock whose state changed is marked, from → to");
    ok(opt("Your stocks (1)") && /data-f="own"/.test(card(5)) && card(5).includes("Sector model needed") && h.includes("Not on the watchlist: ZZZ") && !/Your stocks|data-f="[^"]*own/.test(fs.readFileSync(path.join(out, "review.html"), "utf8")), "review: the owner's stocks come from the command line only, never from the repository");
    ok(card(0).includes("Inside, 1% over the low end") && card(2).includes("2% above the range") && !/data-f="[^"]*near/.test(card(3)), "review: distance to the nearest range limit, sound businesses only");
    /* audit of 26 Dec 2026: a run with holes in it (a page that failed, a score block or a price that is missing) still gives a page, and says what is missing */
    { const C1 = [...B1.slice(0, 4).map((r, i) => i === 1 ? { ...r, long_term: null, timing: null } : i === 2 ? { ...r, price: null, chg_1w: null } : i === 3 ? { ...r, decision: { ...r.decision, state: "unsafe", safety: { brandnew: [false, 1] } } } : r), { sym: "T4", name: "T4", long_term: {}, timing: {}, groups: {}, metrics: {}, status: "error" }];
      fs.writeFileSync(path.join(R, "data/runs/2027-01-08.json"), JSON.stringify({ results: C1 })); fs.writeFileSync(path.join(R, "data/runs/index.json"), JSON.stringify({ runs: [...day, "2027-01-08"] }));
      const e4 = run("python3", [path.join(R, "scripts/weekly_review.py"), "--out", R]), h4 = e4 ? "" : fs.readFileSync(path.join(R, "review.html"), "utf8"), cd = i => { const a = h4.indexOf(`id="t-T${i}"`); return h4.slice(a, h4.indexOf("</article>", a)); };
      ok(!e4 && cd(4).includes("No figures in this run") && !cd(4).includes("Scores only") && h4.includes(">No figures in this run (1)</option>") && !h4.includes("ETFs, indices and coins (") && cd(1).includes("Decision file only") && cd(3).includes("Not met: brandnew") && (cd(1).match(/>None<\/b>/g) || []).length === 2, `review: a run with holes gives a page; a stock that failed is never shown as a fund${e4 ? ": " + e4 : ""}`); }
    ok(!h.includes("<b>, Inc") && h.includes("Test 0 &lt;b&gt;"), "review: names are escaped, legal forms dropped");
  }
  /* 26 Dec 2026: StockGlass Lite, the artifact page on both methods, made from the saved runs */
  { const e3 = run("python3", [P("scripts/lite_page.py"), "--out", out]), l = e3 ? "" : fs.readFileSync(path.join(out, "lite.html"), "utf8"), js = [...l.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]), n = J("data/latest.json").results.length;
    const W = l ? JSON.parse(/\{\nconst W=(\[.*?\]),F=\[/.exec(l)[1]) : []; let bad = ""; for (const c of js) try { new vm.Script(c); } catch (x) { bad = x.message; }
    ok(!e3 && !bad && js.length === 2 && W.length === n && js[0].includes("function both(") && /noindex/.test(l) && /not investment advice/.test(l) && !/owned/i.test(js[1]), `StockGlass Lite: every line of the last run, the rule of view.js, no holdings${e3 || bad ? ": " + (e3 || bad) : ""}`); }
  fs.rmSync(out, { recursive: true, force: true });
}

// 6g. Cboe's official VIX file (scripts/lib/net.mjs parseCboe): US dates → ISO, closes kept, junk lines skipped
section("Cboe VIX file");
{
  const { parseCboe } = await import(P("scripts/lib/net.mjs"));
  const m = parseCboe("DATE,OPEN,HIGH,LOW,CLOSE\r\n01/02/1990,17.24,17.24,17.24,17.24\r\n11/27/2026,24.1,24.5,23.6,23.81\r\nbad,line\r\n11/30/2026,,,,\r\n");
  ok(m.size === 2 && m.get("1990-01-02") === 17.24 && m.get("2026-11-27") === 23.81, "parseCboe: dates to ISO, closes kept, empty and junk rows skipped");
  const H = J("data/market-history.json"), c = Object.fromEntries(H.columns.map((k, i) => [k, i])), last = H.rows[H.rows.length - 1];
  ok(m.get(last[c.date]) === undefined || Math.abs(m.get(last[c.date]) / last[c.vix] - 1) < 0.01, "sample close agrees with the saved history where they overlap");
  const MF = fs.readFileSync(P("scripts/market-fear.mjs"), "utf8");
  ok(/volIndex\("VIX", "\^VIX", spx\)/.test(MF) && /volIndex\("VIX3M", "\^VIX3M", spx\)/.test(MF), "market-fear reads VIX and VIX3M through volIndex (Cboe first, Yahoo fills and falls back)");
}

// 6z. decision file v5 (22 Dec 2026): real SEC rows of eight companies (tests/fixtures/decision-cases.json) and rules that must always hold
section("decision file v5");
{
  const D = withRate(createRequire(import.meta.url)(P("decision.js"))), RT = J("data/sector-routes.json"), C = J("tests/fixtures/decision-cases.json").cases, pc = v => v == null ? null : Math.round(v * 1000) / 10;
  const fix = (s, known = null, anchor) => D.splitBasis(C[s].annual, known, anchor || C[s].dei).rows;
  ok(pc(D.growth(fix("NFLX"), "eps", 5)) === 33 && D.growth(fix("NFLX"), "dsh", 3) < 0, "Netflix: EPS +33.0% a year over 5 years across the 10:1 split (was −16.1%), share count falling");
  ok(pc(D.growth(fix("GOOGL"), "eps", 5)) === 29.8, "Alphabet: 2020 was already restated, left alone: EPS +29.8% a year (a plain split factor gives a wrong 136%)");
  ok(pc(D.growth(fix("GOOGL", [{ date: "2022-07-18", ratio: 20 }]), "eps", 5)) === 29.8 && pc(D.growth(fix("NFLX", [{ date: "2025-11-17", ratio: 10 }]), "eps", 5)) === 33, "the same figures when the price source gives the splits");
  ok(D.growth(fix("KLAC"), "eps", 5) > .15 && D.growth(fix("WMT"), "eps", 5) > .05 && D.growth(fix("NOW"), "eps", 5) > .5, "KLA, Walmart, ServiceNow: EPS growth positive after the split repair");
  ok(fix("MCD").every(r => r.dsh > 6e8 && r.dsh < 1e9), "McDonald's: share counts filed as 752, 741… are read in millions");
  ok(pc(D.growth(C.MA.annual, "rev", 5)) === 16.5, "Mastercard: sales +16.5% a year over 5 years from one revenue concept (a mix gave 6.8%)");
  const oneC = D.oneSeries([{ id: "mix", pts: { "2020-12-31": 14, "2021-12-31": 17 } }, { id: "total", pts: { "2021-12-31": 19, "2022-12-31": 22, "2023-12-31": 25 } }]).map(x => x.id);
  ok(oneC.join() === "total", "one revenue concept: a second concept that disagrees in a shared year never fills the gap");
  const inp = (s, x = {}) => ({ ticker: s, sector: "Technology", industry: "Software", today: "2026-12-22", price: C[s].price, shares: C[s].dei || C[s].balance.shares, annual: C[s].annual, ttm: C[s].ttm, balance: C[s].balance, splits: null, filing_flags: [], currency_ok: true, ...x });
  { const f = p => (fs.readFileSync(P(p), "utf8").match(/SEC_ALIAS ?= ?\{([\s\S]*?)\};/) || [, ""])[1].replace(/\s|,\s*$/g, "").replace(/,$/, ""); ok(f("index.html") && f("index.html") === f("scripts/sec-statements.mjs"), "home listings of SEC filers: same list on the page and in the job"); }
  const ma = D.decide(inp("MA", { shares: 876e6 }), RT);
  ok(ma.state === "price_high" && Math.round(ma.price.low) === 516 && Math.round(ma.price.high) === 616 && pc(ma.price.implied) === 24 && pc(ma.price.implied_ten) === 11.1 && ma.size === null && /above the range/.test(ma.nosize[0]) && pc(ma.price.chance.p) === 29.4 && Math.round(ma.base.oe / 1e6) === 14793 && ma.route.key === "payments",
    `Mastercard: owner earnings 14.793 bn; the price needs 24% growth in year one, fading, or 11.1% a year over 10 years; no size above the range; range 516–616 at a yield of 5% (checked with a second calculation written from the document, 25/12/2026; v8 printed 583–636, where the state did not change)`);
  { const IX9 = fs.readFileSync(P("index.html"), "utf8"), a = IX9.indexOf("const mAdd="), mAdd = Function(IX9.slice(a, IX9.indexOf("\n", a)) + ";return mAdd")();
    ok(["2025-12-31", "2026-06-30", "2026-03-15", "2023-10-31"].map(d => mAdd(d, 4)).join() === "2026-04-30,2026-10-31,2026-07-15,2024-02-29" && /"20-F":"4m"/.test(IX9), "20-F and 40-F: due 4 months after the year end, a month end gives a month end"); }
  // ---- engine v9 (25 Dec 2026, external audit): each fault it found, with the result worked out by hand
  { const M9 = (x = {}) => inp("MA", { shares: 876e6, splits: [], ...x }), dec = x => D.decide(x, RT), test = (o, k) => o.safety.find(t => t.k === k), at = p => dec(M9({ price: p })), near = (x, y, e = 1e-9) => Math.abs(x - y) < e;
    const hi = ma.price.high, lo = ma.price.low;
    ok(at(hi * 1.001).state === "close" && at(hi * 1.06).state === "price_high" && at(hi * .999).state === "in_range" && at(lo * 1.001).state === "in_range" && at(lo * .999).state === "close" && at(lo * .9).state === "below" && near(at(hi).price.expected, .08, 1e-6) && near(at(lo).price.expected, .1, 1e-6) && near(at(hi).price.high, hi, .01),
      "v9: the state changes exactly at the two printed limits, and the limits do not move with the price; v13: just outside them it is too close to call, further away below or above");
    { const y = (e, k) => ({ end: e, rev: 100, op: 30, dsh: k, shares: k }), R = [y("2023-12-31", 10), y("2024-12-31", 100), y("2025-12-31", 100)];
      ok(D.splitBasis(R, [{ date: "2023-06-01", ratio: 10 }], 100).rows[0].dsh === 10 && D.splitBasis(R, [{ date: "2024-06-01", ratio: 10 }], 100).rows[0].dsh === 100, "v9: a tenfold jump in 2024 is explained by a split of 2024, never by one of 2023"); }
    { const slow = M9({ ttm: { ...C.MA.ttm, rev_prev: C.MA.ttm.rev / 1.02 } }), o = dec(slow);
      ok(near(o.price.growth_now, .02) && near(o.price.growth_used, .02) && o.price.high < hi && o.gaps.some(x => /sales have slowed/.test(x)) && near(ma.price.growth_used, ma.price.growth_3y), "v9: sales up 2% over the last 12 months: the scenarios start from 2%, not from the 3-year average, and the card says so"); }
    { const B = { ...C.MA.balance, debt: 60e9, cash: 5e9, due12: 30e9, due24: 32e9 }, o = dec(M9({ balance: B })), p = dec(M9({ balance: { ...B, due12: 15e9 } }));
      ok(test(o, "due").pass === false && /within 12 months/.test(test(o, "due").note || test(o, "due").text || JSON.stringify(test(o, "due"))) && test(p, "due").pass === true, "v9: 30 bn due in 12 months against 5 bn of cash and about 15 bn a year fails, although 32 bn in 24 months is covered; 15 bn passes"); }
    { const o = dec(M9({ balance: null, ttm: { ...C.MA.ttm, int: undefined, debt: 3 * C.MA.annual.at(-1).debt, cash: 0 } })), i0 = Math.abs(C.MA.annual.at(-1).int);
      ok(near(o.inputs.int / i0, 3, 1e-6) && o.gaps.some(x => /raised as much as the debt/.test(x)), "v9: the newest report has three times the debt and no interest: the last year's interest is tripled, with a printed gap"); }
    { const A = base0 => base0.filter((r, i, a) => i !== a.length - 2), o = dec(M9({ annual: A(C.MA.annual) }));
      ok(test(o, "oe").pass === null && o.state === "none" && o.quality?.facts?.find(f => f.k === "conversion")?.pass !== true, "v9: a year missing between the three: the cash test is unknown, so no conclusion"); }
    { const s = D.scenarios(-.04, .3, 20, .09, D.DEFAULTS || D.C || { ...ma.settings }), e = n => s.find(x => x.name === n);
      ok(e("bear").growth[4] < e("base").growth[4] && e("base").growth[4] < e("bull").growth[4] && e("bear").exit_multiple <= e("base").exit_multiple, "v9: with sales falling 4% a year the bear case still recovers slower than the base case, and the bull case faster"); }
    { const p = D.path(100, 1, 100, .5, 0, { growth: [0], margin_end: .5, exit_multiple: 2 }, 0)[0];   // earns 50, value 100: 33% could be bought back, 15% is the limit
      ok(near(p.price, 100 / .85) && near(p.ann, .5), "v9: 50 earned on a value of 100: 22.5 buys the 15% limit, the other 27.5 stays in cash for the shares left: +50%, nothing is lost"); }
    ok(dec(M9({ filing_flags: ["restatement"] })).size == null && dec(M9({ settings: { req_low: .045 } })).state === "none" && dec(M9({ settings: { req_low: .1, req_high: .08 } })).state === "none" && dec(M9({ settings: { req_low: .06, req_high: .07 } })).state !== "none",
      "v9: no position size after a failed safety test; limits that cannot work give no conclusion"); }
  // buybacks at the price before the money leaves (v8), by hand: 100 of value earning 10 a year, no growth, same multiple, no costs. All of it to buybacks: +10% every year (110, 121…).
  // 4 a share as a dividend and 6 for buybacks: 100 / (100 / 106) = 106 plus 4 = +10% in year 1 too: how the money is paid out does not change the return
  { const flat = { growth: [0, 0, 0, 0, 0], margin_end: .1, exit_multiple: 10 }, a = D.path(100, 1, 100, .1, 0, flat, 0), b = D.path(100, 1, 100, .1, 4, flat, 0), near = (x, y) => Math.abs(x - y) < 1e-9;
    ok(a.every((y, i) => near(y.price, 100 * 1.1 ** (i + 1)) && near(y.ann, .1)) && near(b[0].price, 106) && near(b[0].ann, .1), "buybacks by hand: a flat business at 10 times its earnings returns 10% a year, all in buybacks or partly in dividends");
    ok(D.path(100, 1, 100, .1, 0, { ...flat, margin_end: -.1 }, 0).every(y => Number.isFinite(y.price)), "years without earnings: no buyback and no division by zero"); }
  const gap3 = C.MA.annual.map((r, i, a) => i >= a.length - 1 ? { ...r, dsh: undefined, shares: undefined } : r); ok(D.growth(gap3, "dsh", 3) === null, "share-count growth: unknown when the newest year has no count, never an older rate");
  const jump = C.MA.annual.map((r, i, a) => i < a.length - 1 ? { ...r, dsh: r.dsh / 2, shares: r.shares / 2 } : r); ok(D.decide(inp("MA", { shares: 876e6, annual: jump, splits: [] }), RT).safety.find(x => x.k === "dilution").pass === false, "a share count that doubles with no split on the source's list is a share issue, not a split");
  { const o = D.decide(inp("MA", { shares: 340e6, splits: [] }), RT); ok(Math.round(o.base.shares / 1e6) === 876 && o.gaps.some(x => /one share class/.test(x)) && o.state === "price_high", "one share class counted instead of all: the accounts' diluted count is used, never a price range on a part of the shares"); }
  const sn = D.decide(inp("SNDK", { shares: 144e6, mcap_ref: 92.32 * 1.44e9 }), RT);
  ok(sn.base && Math.abs(sn.base.shares / (1.44e9 * 1.0616) - 1) < .001 && sn.notes.some(n => /options and similar rights add 6\.2%/.test(n)) && sn.notes.some(n => /another split basis \(10:1\)/.test(n)), "SanDisk: a share count from before the 10:1 split is not multiplied with today's price");
  ok(D.decide(inp("SNDK", { shares: 144e6, mcap_ref: 92.32 * .576e8 }), RT).state === "none", "shares × price far above the market value: no conclusion");
  // price can only make the state worse or better in one direction; removing an input never helps
  const ORD = ["below", "in_range", "price_high"]; let mono = true, miss = true; const base = inp("MA", { shares: 876e6 });
  for (const s of ["MA", "NFLX", "KLAC", "WMT", "NOW"]) { let last = -1; for (const k of [.1, .3, .5, .8, 1, 1.3, 2, 5, 10]) { const o = D.decide(inp(s, { price: C[s].price * k, shares: C[s].dei || 876e6, splits: null }), RT), q = ORD.indexOf(o.state); if (q >= 0) { if (q < last) mono = false; last = q; } } }
  ok(mono, "a dearer price never improves the state (×0.1 to ×10, five companies)");
  for (const f of ["price", "shares", "annual", "sector"]) { const x = { ...base, [f]: f === "annual" ? [] : null }; if (f === "sector") { x.industry = null; x.ticker = "ZZ"; } if (D.decide(x, RT).state !== "none") miss = false; }
  for (const f of ["rev", "ocf", "capex"]) { const cut = r => { const o = { ...r }; delete o[f]; return o; }; if (D.decide({ ...base, annual: base.annual.map(cut), ttm: cut(base.ttm) }, RT).state !== "none") miss = false; }
  ok(miss, "price, shares, statements, sector, sales, cash flow or investment missing: always Cannot conclude");
  const noDebt = D.decide({ ...base, balance: null, ttm: null, today: "2026-04-01", annual: base.annual.map(r => { const o = { ...r }; delete o.debt; return o; }) }, RT);
  ok(noDebt.state === "none" && noDebt.reasons.some(r => /not enough data/.test(r)), "debt unknown: Cannot conclude, never read as no debt");
  ok(D.decide({ ...base, filing_flags: ["Non-reliance on earlier statements"] }, RT).state === "unsafe" && D.decide({ ...base, ttm: { ...base.ttm, int: base.ttm.op / 2 } }, RT).state === "unsafe", "one failed safety test ends the file, whatever the rest");
  ok(D.decide({ ...base, today: "2027-12-01" }, RT).reasons.some(r => /too old/.test(r)), "old accounts: no conclusion, with their date");
  ok(D.decide({ ...base, ticker: "ZZ", sector: "Financial Services", industry: "Banks—Regional" }, RT).state === "none" && D.route(RT, "V", "Finance", "Credit Services").key === "payments" && D.route(RT, "XX", "Finance", "Credit Services").model === "needs", "banks and lenders need their own model; payment networks use the general one");
  const W = J("data/latest.json").results.filter(r => r.kind === "equity" && (r.sector || r.industry)); ok(W.every(r => D.route(RT, r.sym, r.sector, r.industry)), `every watchlist stock has a sector route (${W.length})`);
  ok(D.entryDates("2026-12-22", 4).join() === "2026-12-22,2027-01-19,2027-02-16,2027-03-16", "entry plan: parts on fixed dates, the last one within 12 weeks");
  ok(!/\b(buy|sell|hold)\b/i.test(JSON.stringify(D.STATES) + JSON.stringify(RT)), "states and routes hold no buy / sell / hold wording");
}

// 7. copies of shared rules
section("Page design A 22 Dec 2026");
{
  // the cards are drawn by view.js + view.css (shared with the skill); index.html only collects the data
  const V = createRequire(import.meta.url)(P("view.js")), IX = fs.readFileSync(P("index.html"), "utf8"), VS = fs.readFileSync(P("view.js"), "utf8"), CSS = fs.readFileSync(P("view.css"), "utf8"), TD = fs.readFileSync(P("today.html"), "utf8");
  ok(/<script src="view\.js"><\/script>/.test(IX) && /<link rel="stylesheet" href="view\.css">/.test(IX) && (IX.match(/<style>/g) || []).length === 2 && !/glossInit|foldInit|id="fin"|function chart\(/.test(IX), "index.html uses view.js and view.css; the old cards and the revenue / net income chart are gone");
  ok(/glossInit/.test(TD) && /foldInit/.test(TD), "today.html keeps its own explanations and folds (regime.js)");
  // names: every indicator of the page has a short name and one line that fits a 390 px phone beside its date
  const keys = [...new Set([...IX.matchAll(/^\s*M\("([A-Za-z0-9]+)",/gm)].map(m => m[1]))], noName = keys.filter(k => !V.NAMES[k]);
  ok(keys.length > 60 && !noName.length, `every indicator has a plain name and a one-line explanation (${keys.length})${noName.length ? "; missing " + noName : ""}`);
  const li = V.indicator({ k: "rs", d: "+9.9 pt", v: 9.9, sc: 7, vs: "XLK" }), lc = V.indicator({ k: "intCov", d: "22.2×", v: 22.2, sc: 10, alt: "The decision file reads 7.7×" });
  ok(li.t === "Return against XLK" && lc.t === "The decision file reads 7.7×" && lc.t.length <= 36, "relative strength names its yardstick on the card; an older ratio says there when the decision reads another figure");
  const long = Object.entries(V.NAMES).filter(([, [n, t]]) => n.length > 26 || t.length > 36 || !t).map(x => x[0]); ok(!long.length, `names ≤ 26 characters, explanations ≤ 36${long.length ? ": " + long : ""}`);
  const gk = [...new Set([...VS.matchAll(/"((?:dec|w|p|fw|oc|btc)_[a-z]+|vix3m|vrp|ccc|hy|ig|fund_adj|live_cr|stk_cr|ma200|ust10|us2y|real10|t10y3m|sahm|recprob|stlfsi|ciss|hicp|chicp|eu_dfr|eu10|curve|ddath|mom90|vol30|cfng)"/g)].map(m => m[1]))], gm = gk.filter(k => !GL[k]);
  ok(gk.length > 30 && !gm.length, `view.js: ${gk.length} explanation keys all in the glossary${gm.length ? "; missing " + gm : ""}`);
  // decision card: colour of each state, danger (purple) for a failed safety test and a losing severe case, folds, no advice word
  const dc = { state: "price_high", label: "Sound business, price above the required-return range", reasons: [], route: { name: "Technology hardware", look: "x" }, gaps: [], notes: [], settings: { req_low: .08, req_high: .1, cap: .05, loss_budget: .02, cover_min: 3, debt_max: 4, dilution_max: .03 },
    price: { price: 342, low: 234, high: 255, expected: .015, implied: .133, growth_3y: .077, multiple: 43.2, oe_yield: .023 }, base: { end: "2026-09-26", oe_used: 1.15e11, margin: .24, basis: "3 years", sbc_known: true }, size: { max_weight: .026, stress_loss: -.75 },
    safety: [{ k: "oe", label: "a", pass: true, value: 3e11, unit: "money" }, { k: "debt", label: "b", pass: false, value: 6.2, unit: "×" }, { k: "filings", label: "c", pass: null }], quality: { level: "high", passed: 1, known: 1, facts: [{ k: "cash", label: "d", pass: true, value: 5, unit: "of 5" }] },
    scenarios: [{ name: "severe", ann: -.244, growth: [-.1, 0, .02, .03, .03], margin_end: .17, exit_multiple: 12 }, { name: "base", ann: .015, growth: [.05, .05, .05, .04, .04], margin_end: .24, exit_multiple: 32.2 }], tests: [{ k: "growth", limit: .026, now: .055 }] };
  const D = V.decision(dc, { cur: "USD", edit: true, price_date: "21/12/2026", filed: "03/11/2026" }), row = (c, n) => [...c.rows, ...c.folds.flatMap(f => f.rows || [])].find(r => r.n === n) || {};
  ok(D.c === "w" && D.chip === "Above range" && row(D, "Expected return").c === "w" && row(D, "Expected return").v === "+1.5%" && row(D, "Growth the price needs").c === "w" && row(D, "Owner earnings").c === "s" && row(D, "Largest position").c === "a", "decision card: state chip and row colours follow the rules (below 8% red, sales growth under the growth needed red, half of the cap amber)");
  ok(row(D, "Debt to profit").c === "d" && row(D, "Debt to profit").v === "6.2×" && row(D, "Severe").c === "d" && row(D, "Filings").v === "Unknown" && D.folds.find(f => f.id === "safety").c === "d" && !D.folds.some(f => f.op), "decision card: a failed safety test and a losing severe case are purple; no group starts open");
  ok(["below", "in_range", "price_high", "weak", "unsafe", "none"].map(k => V.CHIP[k][1]).join("") === "sawwdn" && V.CHIP.close[1] === "a" && D.head.includes("{limits}") && D.head.includes('data-k="req_low"') && D.head.includes("$234 – $255") && !V.decision(dc, { cur: "USD" }).head.includes("<input"), "decision card: six states, the limits above the result, editable only on the page");
  ok(V.decision({ ...dc, state: "unsafe" }, {}).folds.some(f => f.id === "calc") && !V.decision({ ...dc, state: "unsafe" }, {}).rows.some(r => r.n === "Expected return"), "decision card: after a failed first test the price calculation is folded and marked as not used");
  // SanDisk, 23 Dec 2026: an empty previous session, a loss year in the margins, a cycle average, a young listing
  { const HF = IX2 => { const a = IX2.indexOf("function dayHole("); return Function(IX2.slice(a, IX2.indexOf("async function prevTask(")) + ";return dayHole")(); }, H = HF(fs.readFileSync(P("index.html"), "utf8")), t = d => Date.parse(d + "T14:30:00Z") / 1e3, T3 = ["2026-12-21", "2026-12-22", "2026-12-23"].map(t);
    ok(H(T3, [91.85, null, 86.5], -18000) === "empty" && H([T3[0], T3[2]], [91.85, 86.5], -18000) === "gap" && H(T3, [91.85, 86.34, 86.5], -18000) === null && H(["2026-12-18", "2026-12-21"].map(t), [92, 91], -18000) === null && H(T3, [91.85, 86.34, null], -18000) === null && H([T3[0], T3[2]], [1, 2], 0, "crypto") === null, "1-day change: a missing previous session is seen (empty row or skipped weekday); weekends and coins are not holes");
    const IT = fs.readFileSync(P("index.html"), "utf8"), a = IT.indexOf("function perfOf("), PF = (S, p) => Function("S", "PER", "last", IT.slice(a, IT.indexOf("\n", a)) + ";return perfOf")(S, { "1W": 7 }, x => x[x.length - 1])(p), cl = [{ t: 1, c: 91.85 }, { t: 2, c: 86.5 }];
    ok(Math.abs(PF({ price: 86.535, closes: cl, prevC: 86.34 }, "1D") - .2258) < .001 && PF({ price: 86.5, closes: cl, prevC: 0 }, "1D") === null && Math.abs(PF({ price: 86.5, closes: cl }, "1D") + 5.8247) < .001 && /prevC:null/.test(IT), "1-day change: uses the previous close when a session is missing, shows nothing when it is unknown, never two days as one");
    const c = V.decision({ ...dc, state: "weak", base: { ...dc.base, basis: "5-year average, cyclical sector", margin: .06, margin_latest: .59, margin_3y: .302, oe_used: 1.7e9 }, quality: { level: "low", passed: 0, known: 2, facts: [{ k: "steady", label: "s", pass: false, value: -66.77, unit: "ratio" }, { k: "growth", label: "g", pass: null }, { k: "roic", label: "r", pass: false, value: -.033, unit: "%" }] }, now: { l: "now", roic: 1.41, years: 3, om: .725, avg: .005, g: { v: 2.724, l: "now", p: "x" } } }, { cur: "USD" });
    ok(row(c, "Steady margin").v === "Loss year" && row(c, "Return on capital").t === "Middle of 3 years; now 141%" && row(c, "Sales growth").t === "Needs 5 fiscal years; now +272.4%" && row(c, "Owner earnings").t === "$1.7 bn; cycle average, now 59.0%", "decision card: a loss year is named instead of a meaningless ratio; the years counted, the missing history and the cycle average are said"); }
  // "now" beside the decision's figures (23 Dec 2026): worked out by hand below, display only
  { const yr = (e, rev, op, x) => ({ end: e, rev, op, ni: op * .75, pretax: op, tax: op * .25, int: 5, dep: 10, ocf: op, capex: 10, debt: 100, cash: 40, equity: 140, dsh: 100, ...x }), A5 = [yr("2021-12-31", 500, 100), yr("2022-12-31", 550, 110), yr("2023-12-31", 600, 120), yr("2024-12-31", 650, 130), yr("2025-12-31", 700, 140, { dsh: 98 })];
    const x = { today: "2026-12-23", annual: A5, ttm: { ...yr("2026-09-30", 780, 156), rev_prev: 650 }, balance: { end: "2026-09-30", debt: 90, cash: 50, equity: 160 }, latest: { end: "2026-09-30", months: 3, rev: 220, op: 40, prev: { end: "2025-09-30", rev: 200, op: 35 } }, splits: [] }, o = V.decNow(x), nr = (a, b) => Math.abs(a - b) < 1e-9;
    ok(nr(o.g.v, .2) && o.g.l === "now" && nr(o.om, .2) && nr(o.avg, .2) && nr(o.roic, 156 * .75 / 200) && nr(o.conv, 146 / 117) && nr(o.sh.v, -.02) && o.sh.y === "2025" && nr(o.was.cover, 28) && nr(o.was.debt, 60 / 150) && o.was.y === "2025", "now figures: 12-month sales growth, margin, return on capital, cash conversion, share count and last year's debt tests as worked out by hand");
    const q = V.decNow({ ...x, ttm: { ...x.ttm, rev_prev: undefined } }), y = V.decNow({ ...x, ttm: null, latest: null }), s2 = V.decNow({ ...x, annual: A5.map((r, i) => i === 4 ? { ...r, dsh: 980 } : r), splits: [{ date: "2025-06-01", ratio: 10 }] });
    ok(nr(q.g.v, .1) && /quarter/.test(q.g.p) && nr(y.g.v, 700 / 650 - 1) && y.g.l === "in 2025" && y.l === "to 12/2025" && !s2.sh && V.decNow(null) === null && V.decNow({ annual: [] }) === null && !V.decNow({ ...x, balance: null }).roic, "now figures: the newest quarter, then the last full year stand in and say so; a split year, a missing balance sheet or no input give no figure");
    const base = { ...dc.base, margin_latest: .255, margin_3y: .237, oe: 1.22e11 }, c0 = V.decision({ ...dc, base }, { cur: "USD" }), c1 = V.decision({ ...dc, base, now: o }, { cur: "USD", year: 26 }), all = c => [...c.rows, ...c.folds.flatMap(f => f.rows || [])];
    ok(all(c0).map(r => r.n + r.v + r.c).join() === all(c1).map(r => r.n + r.v + r.c).join() && row(c1, "Growth the price needs").t === "Sales now +20.0%, 3 years +7.7%" && row(c1, "Expected return").t === "A year for 5 years; past year +26.0%" && row(c1, "Cash every year").t === "Good years; now $122 bn" && !/undefined|NaN|∅/.test(all(c1).map(r => r.t).join()) && all(c1).every(r => r.t.length <= 38), "decision card: the now figures change only the small line, never a value, a colour or a state; lines stay short"); }
  // market: danger rules
  const F = { score: 5, phase: "calm", vix: 17, vix_pct: 49, vix_vix3m: .85, premium_score: 5, date: "2026-12-21", market: { above_200d: true, ret_24m: 20 } }, mk = x => V.market({ F, cc: { date: "2026-12-21", spreads: {} }, RG: {}, spx: { dist200: 4, from_high: -2, last: 7000, date: "2026-12-21" }, ...x }), fo = (c, i) => c.folds.find(f => f.id === i) || {};
  const calm = mk({}), bear = mk({ spx: { dist200: -9, from_high: -16, last: 6000, date: "2026-12-21" } }), inv = mk({ F: { ...F, vix: 31, vix_vix3m: 1.05 } });
  ok(fo(calm, "trend").c === "s" && calm.c !== "d" && fo(bear, "trend").c === "d" && bear.chip === "Danger" && bear.c === "d" && fo(inv, "fear").rows.filter(r => r.c === "d").length === 2, "market card: S&P 500 15% under its high, VIX at 30 and VIX above its 3-month level are purple; any of them makes the chip Danger");
  const ccc = v => fo(mk({ cc: { date: "2026-12-21", spreads: { ccc: { value: v, date: "2026-12-18", chg_1w: 0, chg_4w: 0, pct_3y: 50 } } } }), "credit");
  ok(ccc(12).c === "d" && ccc(12).s === "Weak tail" && ccc(11.9).c === "a", "market card: CCC spread purple from 12%, and alone it reads Weak tail, not a general stress");
  const rec = (a, b, c) => fo(mk({ RG: { updated: "2026-12-22T10:00:00Z", recession: { t10y3m: { value: a, date: "2026-12-21" }, sahm: { value: b, date: "2026-11-01", month: "Nov 2026" }, prob: { value: c, date: "2026-10-01", month: "Oct 2026" } } } }), "recession");
  ok(rec(.57, -.03, 1.2).s === "No signal" && rec(.57, -.03, 1.2).c === "s" && rec(-.1, .5, 55).s === "3 signals" && rec(-.1, .5, 55).c === "d" && !rec(-.1, .5, 55).op && rec(.5, .3, 1).c === "w", "recession watch: inverted 10-year minus 3-month, Sahm rule from 0.50 and probability from 50% are purple; the group stays closed like the others");
  // bitcoin
  const bt = (st, dd) => V.bitcoin({ B: { state: st, price: 50000, date: "2026-12-21", note: "", n: { ath: 1e5, dd, ma200: 6e4, ret30: -.1, mom90: -1, vol: 50, volP: .5, mvrv: .9, mvrvP: .05, funding: 4, fng: 20 } } });
  ok(bt("Capitulation", -50).c === "d" && bt("Capitulation", -50).rows[0].c === "d" && bt("Bull expansion", -5).c === "s" && bt("Bull expansion", -5).rows[0].c === "s" && V.bitcoin({ B: null }) === null, "bitcoin card: stress states and 40% under the record are purple; no data, no card");
  // (30 Dec 2026) Binance moved about 506,000 BTC to new addresses of its own: a large fall of the coins on exchanges is then no good sign
  const fl = n => V.bitcoin({ B: { state: "Stress", price: 50000, date: "2026-12-29", note: "", n: { ath: 1e5, dd: -50, ma200: 6e4, ret30: -.1, mom90: -1, vol: 50, volP: .5 } }, flows: { date: "2026-12-29", n } }).folds[0].rows.filter(r => /^(Coins leaving|On exchanges)/.test(r.n));
  const fa = fl({ net_pct: -4.3, net_rank: .01, bal30: -12.2, own7: 2.4, own30: 17.5 }), fb = fl({ net_pct: -4.3, net_rank: .01, bal30: -12.2, own7: null, own30: null });
  ok(fa.length === 2 && fa.every(r => r.c === "a" && /unclear/.test(r.t) && /no sign of buying/.test([].concat(r.x).join(" "))) && fb.every(r => r.c === "s" && !/unclear/.test(r.t)), "coins on exchanges: amber with a warning when exchanges reorganised their own wallets, green otherwise");
  // indicators: danger limits, hollow marks, values cut from their details, missing data
  const I = (k, d, v, sc, o) => V.indicator({ k, d, v, sc, ...o });
  ok(I("altman", "1.50", 1.5, 1).c === "d" && I("altman", "3.0", 3, 7).c === "s" && I("beneish", "-1.50", -1.5, 2).c === "d" && I("ndEbitda", "4.5×", 4.5, 1).c === "d" && I("intCov", "1.2×", 1.2, 0).c === "d" && I("pe", "38×", 38, 2, { ctx: true }).h === true && I("pe", "∅", null, null).v === "No data" && I("pe", "∅", null, null).c === "n", "indicators: danger limits, hollow mark for information only, missing data without colour");
  ok(V.splitValue("+48.3% · avg ↑6.1%")[0] === "+48.3%" && V.splitValue("bear -1.28")[0] === "−1.28" && V.splitValue("≥8 y (data limit)")[0] === "≥8 y" && V.splitValue("net cash")[0] === "net cash", "indicators: the value alone on the card, its details in the explanation");
  // identity: 200-week average against the price, five periods, names escaped
  const id = V.identity({ name: "<b>A", sub: "A", price: 342, cur: "USD", perf: [["1D", 1.3], ["1Y", null]], lo: 243, hi: 361, w200: { sma: 230.6, dist: 48.3, slope: 6.1 } });
  ok(/200-week average<\/div><div class="l"><b>\$231<\/b><b class="cs">\+48\.3%/.test(id) && id.includes("48.3% above its 200-week average") && id.includes("Average +6.1%, 13 wk") && id.includes("&lt;b&gt;A") && id.includes("∅") && id.indexOf("1-year low") < id.indexOf("200-week"), "top of the page: the 200-week average stands after the 1-year range with the price's distance; names escaped; a missing period shows ∅");
  ok(V.identity({ name: "A", price: 1, cur: "USD", w200none: "needs 200 weeks, has 90" }).includes("needs 200 weeks, has 90"), "top of the page: a short history says how many weeks are missing");
  // colours readable on every surface, dark and light (WCAG 4.5:1), and nothing under 13 px
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }, cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  for (const [nm, blk] of [["dark", CSS.slice(CSS.indexOf(":root{"), CSS.indexOf("html[data-theme"))], ["light", CSS.slice(CSS.indexOf('html[data-theme="light"]{'), CSS.indexOf(".v,.v *"))]]) {
    const t = Object.fromEntries([...blk.matchAll(/--([a-z0-9]+):(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]])), low = [];
    for (const c of ["ink", "ink2", "ink3", "link", "s", "a", "w", "d", "n"]) for (const b of ["page", "card", "band"]) if (cr(t[c], t[b]) < 4.5) low.push(`${c} on ${b} ${cr(t[c], t[b]).toFixed(1)}`);
    if (cr(t.ong, t.gold) < 4.5) low.push("text on the selected gold");
    ok(!t.dec && lum(t.head) < Math.min(lum(t.page), lum(t.card), lum(t.plot), lum(t.band)), `${nm} theme: the contour of the price chart is the darkest ground`);
    if (nm === "dark") ok(lum(t.plot) > lum(t.card), "dark theme: the inside of the chart is lighter than its tile");
    for (const c of ["s", "a", "w", "d", "n"]) if (cr(t.onc, t[c]) < 4.5) low.push(`chip ${c}`);
    ok(!low.length, `${nm} theme: every text colour reads at 4.5:1 or more on its surfaces${low.length ? ": " + low.join(", ") : ""}`);
  }
  /* owner's look of 23 Dec 2026, "No cards": titles and indexes stand on the page, thin lines separate; only tiles, buttons and the chart have a ground */
  { const rule = k => (CSS.match(new RegExp("(?:^|\\})" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}", "m")) || [])[1];
    const own = [".v .v-h", ".v .v-f", ".v-r_", ".v-rg", ".v-t", ".v-g", ".v-kf", ".v-dc", ".v section", ".v-tp"].filter(k => rule(k) === undefined || /background/.test(rule(k)));
    ok(!own.length, `look: no title, index or text has a ground of its own${own.length ? ": " + own : ""}`);
    ok(/\.v-r_\+\.v-r_\{border-top:1px solid var\(--sep\)\}/.test(CSS) && /class="v-i"[^`]*aria-label="Explain/.test(VS), "look: thin line between two indexes, info button on each");
    ok(!/linearGradient|class="g"/.test(VS) && /\.v-gr\{[^}]*border:3px solid var\(--head\)/.test(CSS) && /fill:none/.test(rule(".v-gr path")), "price chart: one line and one contour; no grid, no level line, no fill");
    ok(/isOpen\("rows\." \+ c\.id, false\)/.test(VS) && /const tabOf = \(c, L\) => L\.some\(f => f\.id === st\["tab\." \+ c\.id\]\)/.test(VS) && /drawFold\(\{ \.\.\.f, op: 0 \}/.test(VS) && /c\.id === "news"\) h \+= [^;]*op: 1/.test(VS), "opening state: key figures and every group closed, news in full");
    ok(/st\["tab\." \+ id\] = tabOf\(c, L\) === d\.t \? "" : d\.t/.test(VS) && /W\.scrollBy\(\{ top: dy/.test(VS), "a tap opens one group, a second tap closes it, another replaces it; what was tapped keeps its place on the screen");
    const sizes = [...new Set([...CSS.replace(/@media\(max-width:374px\)[^\n]*/, "").matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map(m => +m[1]))].sort((a, b) => a - b).join();
    ok(sizes === "13,15,17,20,22,28", `look: only Apple's text sizes (${sizes})`); }
  /* PC layout (23 Dec 2026, owner's pick A): the decision on the left; the older scores first on the right, market and bitcoin under them; the phone keeps its reading order */
  { const eq = (IX.match(/else if\(eq\)L\.push\((.*)\);/) || [])[1] || "", o = [...eq.matchAll(/\["(\w+)","(\w)"/g)].map(m => m[1] + ":" + m[2]).join();
    ok(o === "both:l,scores:r,dec:l,next:l,market:e,btc:e" && /class="v-r"><div class="v-m"><\/div><div class="v-e"><\/div><\/div>/.test(VS) && /\.v-l,\.v-r,\.v-m,\.v-e\{display:contents\}/.test(CSS), `order: both methods, the score tiles, then the rest; on a PC the decision left, scores right, market and bitcoin below them (${o})`);
    /* opening state (26 Dec 2026, owner's request): both methods and the score tiles open, every other card closed; no card sets its own */
    ok(/OPEN = o\.open \|\| \["both", "scores"\], shut = c => !OPEN\.includes\(c\.id\)/.test(VS) && !/\bshut: ?1/.test(VS + IX) && /st\.ver !== 2/.test(VS) && /NEWS = \/\^news\\\.\//.test(VS) && /open:\["both","fig"\]/.test(fs.readFileSync(P("scripts/lite_page.py"), "utf8")), "opening state (the News card is remembered like the others; StockGlass Lite opens its two cards): only Both methods and Scores out of 10 are open at first; choices made under the older state are forgotten once");
    const tt = V.minervini({ blocks: [["", true], ["", true]], rules: Array(8).fill(["", true]), full: { passed: 9, total: 11, ratio: 9 / 11 }, verdict: ["🟢 Template met"] }, {}), sc = V.scores({ stock: true, groups: [{ k: "tech", n: "Technicals", s: 5 }, { k: "mkt", n: "Market & sentiment", s: null }], checks: [...tt, ...V.aurelion({ na: "market cap about $81.5 bn, outside Aurelion's $0.25–15 bn universe" }, "")] }), T = sc.tiles;
    ok(T.map(t => t.k).join() === "tech,tt,au,mkt,gates" && T[1].alt === "9/11" && T[1].s === null && Math.abs(T[1].bar - 90 / 11) < 1e-9 && T[2].alt === "Too big" && T[2].bar === 0 && /in no score/.test(T[1].note) && V.scores({ stock: true, groups: [] }).tiles.map(t => t.alt).join() === "No data,No data,No data" && !V.scores({ groups: [] }).tiles.length,
      "score tiles: Minervini (full check, points of 11), Aurelion and the gates have their own tile, marked as in no score; a missing check says so");
    const gt = V.scores({ stock: true, groups: [{ k: "mkt", n: "Market & sentiment", s: null }], gates: { id: "gates", n: "Screening gates", s: "3 of 5", c: "a", t: "Simple quality and value limits", rows: [V.row("P/E", "Under 25", "31", "w")] } }).tiles.at(-1);
    ok(gt.k === "gates" && gt.n === "Gates" && gt.alt === "3/5" && gt.bar === 6 && gt.s === null && gt.rows.length === 1 && !/id: ?"prev"|Previous scores",/.test(IX), "the screening gates are the last score tile; no card Previous scores any more"); }
  { const B = V.both, k = (...x) => B(...x).k, c = V.bothCard({ d: { state: "below", price: { low: 100, high: 120 }, when: { cur: "USD" } }, lt: 7.6, prov: false, tm: 3.2, px: 95.5, date: "25/12/2026" }), z = V.bothCard({ d: { state: "unsafe" }, lt: 8.1, prov: false, tm: null });
    ok(k("below", 7.5) === "both" && k("in_range", 7.4) === "dec" && k("price_high", 7.6) === "score" && k("none", 7.6) === "score" && k("close", 7) === "neither" && k("none", null) === "none" && k("none", 9, true) === "none" && k("in_range", 9, true) === "dec" && k("unsafe", 9) === "neither" && B("weak", 9).blocked,
      "both methods: price below or inside the range, long-term score from 7.5; a provisional score never counts, not safe or low quality never passes");
    ok(c.chip === "Passes both" && V.bothCard({ d: { state: "price_high" }, lt: 7.6 }).chip === "Score only" && c.rows.map(r => r.v).join() === "Below range,7.6,$100 – $120,3.2" && c.rows.map(r => r.c).join() === "s,s,n,w" && c.grid === 1 && c.rows.map(r => r.g).join() === "Decision,Long-term,Price range,Trend" && c.rows.every(r => r.t && r.d) && c.rows.map(r => r.q || "").join("|") === "||Price $95.50|" && !z.rows[2].q && z.rows[2].v === "None" && V.bothCard({ d: { state: "price_high" }, lt: null }).rows[1].v === "None" && V.bothCard({ d: { state: "in_range" }, lt: 7.9, prov: true }).rows[1].c === "n" && c.rows[3].h && /does not count as passed/.test(z.note) && z.chip === "Passes neither" && /not averaged/.test(c.note), "both methods card: four tiles in the order of the watchlist cards, each with its line and date behind a tap; no range for an unsafe stock; the reason when a good score is blocked");
    const HB = fs.readFileSync(P("history.html"), "utf8"), DB = fs.readFileSync(P("scripts/discovery.mjs"), "utf8"); ok([HB, TD].every(x => x.includes('src="view.js"') && x.includes("SGView.both(")) && DB.includes('("../view.js")'), "history, Minervini page and Discovery read the one rule in view.js"); }
  /* the same balance sheet from two sources: the filing stays (it says when the debt is due) */
  const nb = new Function(IX.slice(IX.indexOf("function newerBal("), IX.indexOf("function decInput(")) + "return newerBal")(), FB = { end: "2026-09-26", debt: 80, due12: 12, due24: 21 };
  ok(nb(FB, { end: "2026-09-30", debt: 79 }) === FB && nb(FB, { end: "2026-06-30", debt: 79 }) === FB && nb({ end: "2026-09-26" }, { end: "2026-09-30", debt: 79 }).debt === 79, "balance sheet: a vendor's month-end date does not replace the filing; it does when the filing has no debt total");
  ok((x => x.debt === 70 && x.due24 === 21 && x.due12 === undefined)(nb(FB, { end: "2026-12-31", debt: 70 })), "balance sheet: a newer quarter counts and keeps the yearly two-year debt schedule");
  /* price line: drawn only when the history covers the period and agrees with the change shown */
  const DY = 864e5, T0 = Date.UTC(2026, 11, 21), LN = n => Array.from({ length: n }, (_, i) => [T0 - (n - 1 - i) * DY, 100 + i]), ix = (n, one) => V.identity({ name: "A", price: 99 + n, cur: "USD", perf: [["1W", ((99 + n) / (92 + n) - 1) * 100], ["1Y", one]], line: LN(n) });
  const w1 = ix(400, (499 / 134 - 1) * 100), w2 = ix(100, 25), w3 = ix(400, -20);
  ok((w1.match(/<svg/g) || []).length === 2 && /data-long="1Y"/.test(w1) && /data-p="1W" aria-pressed="\{p:1W\}"/.test(w1), "price line: one per period, period buttons, opens on the longest one");
  ok((w2.match(/<svg/g) || []).length === 1 && /data-long="1W"/.test(w2) && w2.includes("No price line for this period") && (w3.match(/<svg/g) || []).length === 1, "price line: left out when the history is too short or contradicts the change");
  const one = c => V.identity({ name: "A", price: 98, cur: "USD", perf: [["1D", c]], line: [[T0 - DY, 100], [T0, 98]] }).includes("<svg");
  ok(one(-2) && !one(2) && !one(null), "price line: never in another direction than the change, never without a change");
  { /* 5 years (27 Dec 2026): weekly closes, plain price; by hand 100 → 180 = +80%, 100 → 1,250 = +1150% */
    const W5 = (n, v) => Array.from({ length: n }, (_, i) => [T0 - (n - 1 - i) * 7 * DY, i ? 100 + (v - 100) * i / (n - 1) : 100]), d5 = (n, v, px = v) => V.identity({ name: "A", price: px, cur: "USD", perf: [["1Y", (499 / 134 - 1) * 100]], line: LN(400).map(p => [p[0], p[1] * px / 499]), line5: W5(n, v) }), a = d5(262, 180), late = d5(261, 180), young = d5(200, 180);
    ok(Math.abs(V.five(W5(261, 180), 180) - 80) < 1e-9 && /5Y<b class="cs">\+80\.0%/.test(a) && /Price line, last 5 years/.test(a) && ["2022", "2023", "2024", "2025", "2026"].every(y => a.includes(">" + y + "<")) && /5Y<b class="cs">\+1150%/.test(d5(261, 1250)), "5-year line: +80.0% by hand, years underneath, no decimal from 100%");
    ok(/data-long="1Y"/.test(a) && /\+80\.0%/.test(late), "5-year line: the page still opens on 1 year; a history that starts a few days late counts");
    ok(V.five(W5(200, 180), 180) === null && young.includes("Needs 5 years of prices") && /5Y<b class="cn">∅/.test(young) && V.five(W5(261, 180), 18) === null && V.five([], 5) === null, "5-year line: none for a younger share, nor when the price is on another basis (a split since)");
    ok(/p:p>0\?p:null/.test(IX) && /x\.p>0\)\.map\(x=>\[x\.t,x\.p\]\)/.test(IX), "5-year line: drawn from closes without dividends (TotalEnergies: 33.72 with them, December 2021)"); }
  ok(!V.identity({ name: "A", price: 1, cur: "USD", perf: [["1D", 1]] }).includes("<svg") && !V.identity({ name: "A", price: 1, cur: "USD", perf: [["1D", 1]] }).includes("<button"), "price line: without a price history the changes stand alone, without buttons");
  ok(![...CSS.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].some(m => +m[1] < 13), "view.css: no text under 13 px");
  ok(/data-o="\$\{on\}"/.test(VS) && /const on = "card\." \+ c\.id|on = "card\." \+ c\.id/.test(VS) && /localStorage/.test(VS) && /id="folds"/.test(IX), "every card has its +/− button, remembered in the browser; Close all / Open all in the top bar");
  // review of 22 Dec 2026: what changes the meaning of a number stands on the card, not behind the explanation; a colour follows the number shown
  { const I = (k, d, v, sc) => V.indicator({ k, d, v, sc }), y4 = I("revCagr5", "5.0% (4y)", 5, 5), gy = I("shY", "2.2% gross", 2.2, null), ax = I("adx", "11 ↑", 11, 7), mc = I("macd", "bear -0.55", -.55, 2), mk = o => V.market(o).folds, F = (L, i) => L.find(f => f.id === i);
    ok(y4.n === "Revenue, 4 years" && gy.n === "Gross payout yield" && I("mvrvP", "2th pct", 2, null).v === "2" && I("divY", "n/a", null, null).v === "n/a" && ax.c === "a" && /rising/.test(ax.t) && /below/.test(mc.t), "indicator rows: years really covered, gross payout, rank, ADX direction and MACD side on the card");
    const cr = F(mk({ cc: { date: "2026-12-18", hy_adj: { chg_1w: .7, chg_4w: -.1 } } }), "credit"), lo = F(mk({ local: { name: "STOXX Europe 600", dist: 2.9, label: "Mixed", text: "x" } }), "trend"), inf = F(mk({ RG: { updated: "2026-12-22", inflation: { ccpi: { yoy: 2.9, ann3m: 3.6, month: "Nov 2026" } } } }), "infl").rows[0];
    ok(cr.rows[0].c === "a" && cr.s === "Steady" && /no spreads/.test(cr.t), "credit: bond funds alone never read as healthy; the colour follows the 4-week number");
    ok(lo.s === "Mixed" && lo.rows[0].v === "Mixed" && /200-day/.test(lo.rows[0].t) && inf.c === "w" && /3\.6% a year/.test(inf.t) && inf.d === "Nov 2026", "the asset's own market keeps its label; inflation shows the 3-month pace that gives the colour, and its month");
    const g = V.decision({ ...dc, state: "none", reasons: ["Ends with a full stop."], base: { ...dc.base, sbc_known: false, sbc_allowance: .06 }, safety: [{ k: "oe", label: "x", pass: false, value: -288e6, unit: "money", critical: true }] }, { cur: "EUR" }), sf = F(g.folds, "safety");
    ok(sf.c === "a" && sf.rows[0].c === "a" && /6% of sales/.test(sf.rows[0].t) && !/\.\.</.test(g.head), "a safety test that fails only with an assumed pay in shares is unknown (amber), never purple"); }
  // Sahm rule from the BLS unemployment rate when FRED refuses
  const { sahmFrom, lastPoint } = await import("../scripts/lib/recession.mjs"), ur = a => new Map(a.map((v, i) => [`${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`, v]));
  const flat = Array(15).fill(4), up = [...Array(12).fill(4), 4.3, 4.6, 4.9], val = a => { const x = sahmFrom(a); return x && [...x.values()][0]; }, gap = n => { const m = ur([4.1, 4.3, 4.3, 4.4, 4.4, 4.5, 4.4, 4.3, 4.4, 4.3, 4.3, 4.3, 4.2, 4.1, 4.1, 4.2, 4.1, 4]); m.delete(n); return m; };
  ok(val(ur(flat)) === 0 && val(ur(up)) === .6 && val(ur(flat.slice(0, 9))) === null && val(gap("2025-05-01")) === -.03 && val(gap("2026-05-01")) === null && lastPoint(ur(up), "x", true).month === "Mar 2026",
    "Sahm rule: 3-month mean minus its 12-month low; one month never collected is tolerated in the past (UNRATE to Nov 2026 gives FRED's own −0.03), not in the latest three months");
}

section("Audit 20 Dec 2026");
{
  // sizing, sector routing, the top-label guard, the price check, one earnings slot and unmeasured setup points (same rules in the skill, copy-checked)
  const IX = fs.readFileSync(P("index.html"), "utf8");
  const line = k => IX.slice(IX.indexOf(k), IX.indexOf("\n", IX.indexOf(k)));
  const fn = n => { const i = IX.indexOf(n); let d = 0; for (let k = IX.indexOf("{", i); k < IX.length; k++) { if (IX[k] === "{") d++; else if (IX[k] === "}" && !--d) return IX.slice(i, k + 1); } return ""; };
  let A = null, e = null;
  try { A = vm.runInNewContext(fn("function stopGuide(") + ";" + line("const FIN_RX=") + ";" + line("const LENDER_RX=").replace(/,\s*$/, "") + ";" + line("const NOT_FIN_RX=") + ";" + line("const LT_STRONG_VAL=") + ";"
    + fn("function finKindCore(") + ";" + fn("function ltTierPick(") + ";({stopGuide,finKindCore,ltTierPick})", {}); } catch (x) { e = x.message; }
  ok(A && A.stopGuide(20).size === null && A.stopGuide(20).over === true, `stopGuide: no position size above a 10% stop (was 12% for a 20% stop = 2.4% risk)${e ? ": " + e : ""}`);
  ok(A && Math.abs(A.stopGuide(8).size - 15.625) < 1e-9 && A.stopGuide(10).size === 12.5, "stopGuide: 1.25% / stop distance inside 10% (8% → 15.6%, 10% → 12.5%)");
  ok(A && A.finKindCore("Insurance software") === null && A.finKindCore("Banking software Technology") === null && A.finKindCore("Banks - Regional") === "fin" && A.finKindCore("Pawn shops") === "lender" && A.finKindCore("Credit Services") === null,
    "finKindCore: software and technology texts are never banks, insurers or lenders; Visa-style Credit Services stays generic");
  ok(/S\.secKind=finKindCore\(\(S\.yInd\|\|S\.ySec\?\[S\.yInd,S\.ySec\]:\[S\.industry,S\.sector\]\)/.test(IX), "sector routing reads Yahoo's sector and industry first, Nasdaq's text only without them");
  const C = [7.5, 6.2, 4.5, 3, -1];
  ok(A && A.ltTierPick(9.1, "full", 7, C)[0] === 0 && A.ltTierPick(7.5, "full", 3.5, C)[0] === 1 && A.ltTierPick(8, "provisional", 8, C)[0] === 1 && A.ltTierPick(8, "full", null, C)[1] === "no valuation score" && A.ltTierPick(6.5, "full", 1, C)[1] === null,
    "ltTierPick: Strong long-term profile needs a full score and valuation >= 4/10, else the next label with the reason; lower tiers untouched");
  ok(!/the price is reasonable for them/.test(IX) && /valuation does not score weak \(4\/10 or more\)/.test(IX), "the top long-term explanation no longer claims a reasonable price");
  ok(!/pchk|priceCheck/.test(IX) && /capped:S\.ltCap\|\|undefined/.test(IX), "the price check of 20 Dec is withdrawn (audit of 22 Dec 2026); batch rows still carry capped");
  ok(/else if\(V\.pe&&V\.pe\.s==="ok"&&!\(V\.peFwd&&V\.peFwd\.s==="ok"\)\)\{WE=\{\.\.\.WE,peFwd:\[0,0\]\}/.test(IX), "one earnings slot: a trailing P/E alone leaves no empty forward slot counted as missing");
  ok(/notMeasured:\(5-Bk\.length\)\+\(TT_ENTRY-FI\.length\)/.test(IX) && /full_not_measured:S\.tt\.full\.notMeasured/.test(IX), "Minervini full check lists points not measured apart (never failed); batch full_not_measured");
  const G = JSON.parse(fs.readFileSync(P("data/glossary.json"), "utf8"));
  const DM = fs.readFileSync(P("scripts/daily-minervini.mjs"), "utf8");
  ok(/max_position_pct: T\.stop\.size == null \? null : Math\.round\(T\.stop\.size\)/.test(DM), "daily Minervini: no position size above a 10% stop");
  // follow-up: forward EPS as a next-12-month blend, no market-bottom wording
  {   // (23 Dec 2026) BRK.B was read as an insurer: the hyphen symbol finds the saved files and the holding route
    let C = null; try { C = vm.runInNewContext(fn("function clsSym(") + ";clsSym", {}); } catch (x) { C = null; }
    const T = J("data/sector-routes.json").routes.find(r => r.tickers.includes("BRK-B"));
    ok(C && C("brk.b") === "BRK-B" && C("BF/B") === "BF-B" && C("TTE.PA") === "TTE.PA" && C("III.L") === "III.L" && C("BTC-USD") === "BTC-USD" && T.key === "holding" && / sym=clsSym\(sym\);/.test(IX),
      "share class typed with a dot (BRK.B) → Yahoo symbol BRK-B (holding route); exchange suffixes untouched");
    const W = await import(P("scripts/watchlist-edit.mjs")); ok(W.parseTitle("Watchlist: add brk.b").sym === "BRK-B" && W.parseTitle("Watchlist: add TTE.PA").sym === "TTE.PA", "watchlist edit: BRK.B saved as BRK-B");
  }
  let FW = null; try { FW = vm.runInNewContext(fn("function fwdEps(") + ";fwdEps", {}); } catch (x) { FW = null; }
  const f1 = FW && FW([{ y: 2026, eps: 5 }, { y: 2027, eps: 6 }], "2025-12-31", "2026-12-20"), f2 = FW && FW([{ y: 2026, eps: 5 }], "2025-12-31", "2026-12-20");
  ok(f1 && Math.abs(f1.eps - (11 / 365 * 5 + 354 / 365 * 6)) < 1e-9 && f2 === null, "fwdEps: in late December the forward EPS is next year's (11/365 of FY2026 + 354/365 of FY2027); a year almost over alone gives none");
  ok(/f=fwdEps\(estIn\(S\.est,S\.estCur,qC/.test(IX) && /if\(fe==null&&nd\.fpe&&nd\.fpe>0\)\{fe=nd\.fpe;/.test(IX), "forward P/E from the consensus per fiscal year first (fwdEps), Nasdaq's multiple only without estimates");
  const RJ = fs.readFileSync(P("regime.js"), "utf8"), cz = RJ.indexOf("function creditZone"), zones = RJ.slice(RJ.indexOf("function fearZone"), RJ.indexOf("\n  function ", cz + 10));
  ok(zones.length > 500 && !/bottom/i.test(zones) && !/best market phase/.test(IX), "history zones (fearZone, creditZone) and the direction note make no market-bottom claims");
  // 200-week average (20 Dec 2026): context line in Technicals, weight 0, needs 200 weekly closes
  let W2 = null; try { W2 = vm.runInNewContext(fn("function w200Core(") + ";w200Core", {}); } catch (x) { W2 = null; }
  const ser = Array.from({ length: 220 }, (_, i) => 100 + 0.5 * i), w2a = W2 && W2(ser, 246), w2b = W2 && W2(ser.slice(0, 199), 246);
  ok(w2a && Math.abs(w2a.sma - 159.75) < 1e-9 && Math.abs(w2a.dist - (246 / 159.75 - 1) * 100) < 1e-9 && Math.abs(w2a.slope - (159.75 / 153.25 - 1) * 100) < 1e-9 && w2a.reading === "Positive" && w2b === null,
    "w200Core: average of the last 200 weekly closes, its 13-week change, Positive above a rising average; none with 199 closes");
  ok(/w200:\[0,0\],stack:\[0,\.25\]/.test(IX) && /w200:\[0,0\],stack:\[\.5,\.5\]/.test(IX) && /w200Set\(set,t\.p\)/.test(IX) && G.w200 && /hi52:"Trend",e200:"Trend",w200:"Trend"/.test(IX),
    "200-week average: shown in Technicals (Trend), weight 0 for stocks and funds, glossary w200");
}

section("whole page (22 Dec 2026, clean-up audit): 8 saved symbols through the real index.html, against hand calculations");
{
  const { runPage, fixture } = await import(P("tests/page.mjs")), F = fixture(), X = J("tests/fixtures/page/expected.json"), IX = fs.readFileSync(P("index.html"), "utf8");
  const go = html => runPage({ html, symbols: F.symbols, answers: F.answers, now: F.now }), at = (r, w) => w.split(".").reduce((o, k) => o == null ? o : o[k], r);
  // [symbol, figure, page value, value by hand] for each figure more than 0.6% away, and each decision state that differs
  const wrong = b => { const R = Object.fromEntries(b.results.map(r => [r.sym, r])), out = [];
    for (const [s, L] of Object.entries(X.values)) for (const [w, v] of L) { const g = at(R[s], w); if (typeof g !== "number" || Math.abs(g - v) > Math.max(.006 * Math.abs(v), .06 * (/^chg/.test(w) ? 1 : 0))) out.push(`${s} ${w}: page ${g}, by hand ${+v.toPrecision(5)}`); }
    for (const [s, st] of Object.entries(X.states)) if ((R[s]?.decision || {}).state !== st) out.push(`${s} state: page ${R[s]?.decision?.state}, expected ${st}`); return out; };
  let r = null, e = null; try { r = await go(IX); } catch (x) { e = x.message; }
  ok(r && !r.errors.length && r.batch.results.length === 8, `the weekly batch runs all 8 symbols without an error${e ? ": " + e : r && r.errors.length ? ": " + r.errors.join("; ") : ""}`);
  const n = Object.values(X.values).flat().length, w = r ? wrong(r.batch) : ["no result"];
  ok(!w.length, `${n} figures and ${Object.keys(X.states).length} decision states match the hand calculations${w.length ? ": " + w.join(" | ") : ""}`);
  // the inputs themselves, against figures typed from NVIDIA's 10-Q for the quarter to 25/10/2026 (balance sheet, in millions of dollars)
  const nb = F.answers["data/edgar/facts/CIK0001045810.json"].sg_d.balance;
  ok(nb.end === "2026-10-25" && nb.assets === 372188e6 && nb.debt === 32371e6 && nb.cash === (29089 + 24423) * 1e6, "saved NVIDIA balance sheet = its 10-Q: assets 372,188, long-term debt 32,371, cash 29,089 + debt securities 24,423");
  const S = s => r.batch.results.find(x => x.sym === s);
  ok(r && /investment 2021–2025 \(Yahoo\); pre-tax profit 2023–2025 \(Yahoo\)/.test((S("TTE.PA").decision.notes || []).join(" ")), "figures taken from the vendor because the filing tags none are named in the decision's notes");
  ok(r && S("MEUD.PA").metrics.age.d === "≥ 2.8 y", "a fund older than Yahoo's launch date shows \"≥\" and the age of its first price");
  const left = s => { const x = S(s); return x.timing.minervini_check == null && x.aurelion == null && x.timing.technicals != null && x.timing.technicals === x.timing.score; };
  ok(r && left("MEUD.PA") && left("BTC-USD") && [S("MEUD.PA"), S("BTC-USD")].every(x => x.tiles.old === 0) && r.batch.results.filter(x => x.kind === "equity").every(x => !x.crypto), "a fund or a coin keeps nothing from the stock loaded before it (Minervini, Aurelion, technicals), nor a stock from a coin");
  { const A3 = structuredClone(F.answers), an = A3["data/edgar/facts/CIK0000320193.json"].sg_d.annual.at(-1), z = v => [{ asOfDate: an.end, currencyCode: "USD", reportedValue: { raw: v } }];   // a vendor that sees half the interest and twice the debt
    A3["accounts AAPL"] = { timeseries: { result: [["annualTotalDebt", 2 * an.debt], ["annualCashCashEquivalentsAndShortTermInvestments", an.cash], ["annualInterestExpense", 5e8], ["annualTotalRevenue", an.rev], ["annualNetIncome", an.ni], ["annualEBITDA", an.op + an.dep]].map(([k, v]) => ({ meta: { type: [k] }, [k]: z(v) })) } };
    const h = (await runPage({ html: IX, symbols: ["AAPL"], answers: A3, now: F.now })).batch.results[0], st = h.decision.state === S("AAPL").decision.state;
    // (23 Dec 2026) one source for debt: whatever the vendor says, the score shows the ratio the decision tested
    const sv = k => (h.decision.safety[k] || [])[1], eq = (a, b) => a != null && b != null && Math.abs(a / b - 1) < 1e-4;
    ok(eq(h.metrics.ndEbitda.v, sv("debt")) && eq(h.metrics.intCov.v, sv("cover")) && st && !Object.keys(h.tiles.alt).length, `a vendor with other debt and interest changes neither card: net debt / EBITDA ${h.metrics.ndEbitda.d}, interest cover ${h.metrics.intCov.d} in both`); }
  // (25 Dec 2026) engine v13 on the page: the yield, the tax and the exchange rate reach the decision, and without them it says so
  { const run1 = async (sym, f) => { const A = structuredClone(F.answers); A["data/rates.json"] = { y10: { USD: { v: 5, date: "2026-12-18" }, EUR: { v: 3.3, date: "2026-12-18" } }, fx: { date: "2026-12-18", per_eur: { EUR: 1, USD: 1.17 } } }; f(A); return (await runPage({ html: IX, symbols: [sym], answers: A, now: F.now })).batch.results[0].decision; };
    const e0 = await run1("ENI.MI", () => {}), e1 = await run1("ENI.MI", A => { A["data/rates.json"].y10.EUR.v = 5; }), e2 = await run1("ENI.MI", A => { delete A["data/rates.json"].y10.EUR; }), e3 = await run1("ENI.MI", A => { A["data/rates.json"].y10.EUR.date = "2026-08-01"; });
    const pc = v => Math.round(v * 1000) / 10; ok(e0.engine === "2026-12-25 v14 decision file" && pc(e1.price.req_low - e0.price.req_low) === 1.7 && pc(e0.price.req_high - e0.price.req_low) === 2 && e0.price.req_low >= .063 && e0.price.req_low < .068 && e1.price.high < e0.price.high, `the euro yield sets Eni's required return (yield + 3 to + 5 points, and a little more for its debt): 1.7 points more yield, 1.7 points more return asked, a lower range (${JSON.stringify([e0.price.req_low, e0.price.req_high, e0.price.high, e1.price.high])})`);
    ok([e2, e3].every(d => !d.size && d.state !== "below" && d.state !== "in_range"), `no yield, or one 143 days old: ${e2.state} / ${e3.state}, no size`);
    const nm = A => { for (const k in A) if (/^chart TTE\.PA /.test(k)) A[k].chart.result[0].meta.longName = "TotalEnergies SE"; }, t0 = await run1("TTE.PA", A => { nm(A); A["data/ftt-fr.json"] = { ...J("data/ftt-fr.json"), companies: [], other_names: {} }; }), t1 = await run1("TTE.PA", A => { nm(A); A["data/ftt-fr.json"] = J("data/ftt-fr.json"); }); ok(t1.price.high < t0.price.high && t1.price.high / t0.price.high > .99, `the French tax on share purchases lowers TotalEnergies' range a little (${t0.price.high} → ${t1.price.high})`);
    // the independent check of the same day (engine v14)
    ok(e0.safety.debt && !(e0.gaps || []).some(g => /lease debt/.test(g)), "Eni: Yahoo's debt already holds the leases, so no lease debt is added and no gap is printed");
    { const W = {}; new Function("window", "globalThis", fs.readFileSync(P("decision.js"), "utf8"))(W, W); const D = W.SGDecision, RO = J("data/sector-routes.json"), HC = J("tests/fixtures/heavy-case.json"), h = D.decide(HC, RO), n = D.decide({ ...HC, ttm: null }, RO);
      ok(h.state === "close" && h.price.price < h.price.low && h.size === null && /one of the readings puts the price above its range/.test((h.nosize || []).join()), "a year of heavy investment: one reading says too close to call, the other above the range: no largest position"); }
    { const fx = (R, a, b) => vm.runInNewContext("const RATES=R0,pence=c=>c===\"GBp\"||c===\"GBX\",isN=v=>typeof v===\"number\"&&isFinite(v);" + /const ageD=.*;/.exec(IX)[0].replace("now=Date.now()", 'now=Date.parse("2026-12-25")') + IX.slice(IX.indexOf("function fxTo("), IX.indexOf("\n", IX.indexOf("function fxTo("))) + ";fxTo(a,b)", { R0: R, a, b }), H = { date: "2026-12-18", per_eur: { EUR: 1, USD: 1.17 } }, E1 = { date: "2026-12-24", per_eur: { EUR: 1, PLN: 4.23 } };
      ok(Math.abs(fx({ fx: { ...H, more: E1 } }, "PLN", "EUR") - 1 / 4.23) < 1e-12 && fx({ fx: H }, "PLN", "EUR") === null && fx({ fx: { ...H, more: { ...E1, date: "2026-10-01" } } }, "PLN", "EUR") === null, "zloty: the ECB table is used when the Federal Reserve has none, and never when it is old"); }
    const VW = {}; new Function("window", "globalThis", fs.readFileSync(P("view.js"), "utf8"))(VW, VW); const HX = fs.readFileSync(P("history.html"), "utf8"), WR = fs.readFileSync(P("scripts/weekly_review.py"), "utf8"), DX = fs.readFileSync(P("scripts/discovery.mjs"), "utf8");
    ok(VW.SGView.CHIP.close && [HX, WR, DX].every(x => /close"?:\s*"[Tt]oo close to call"/.test(x)), "the state \"too close to call\" has a name on the page, in the history, the weekly review and Discovery"); }
  // (23 Dec 2026) freshness rule: the newest profit is used even when that report lacks sales; the old price base is said on the card; the newest quarter is shown and tests nothing
  { const D0 = JSON.parse(fs.readFileSync(P("tests/fixtures/son-sg-d.json"), "utf8")), W = {}; new Function("window", "globalThis", fs.readFileSync(P("decision.js"), "utf8"))(W, W); const DE = withRate(W.SGDecision), RO = JSON.parse(fs.readFileSync(P("data/sector-routes.json"), "utf8"));
    const x = { ticker: "SON", sector: "Consumer Cyclical", industry: "Packaging & Containers", today: "2026-12-23", price: 50, shares: D0.balance.shares || D0.annual.at(-1).shares, annual: D0.annual, ttm: D0.ttm, balance: D0.balance, splits: [], filing_flags: [] }, R = DE.decide(x, RO);
    ok(R.inputs.end === D0.ttm.end && R.inputs.op === D0.ttm.op && R.state === "unsafe" && R.gaps.some(g => /^old data in the price range/.test(g)), `newest report first: a missing sales line keeps the 12 months to ${R.inputs.end} for the debt tests, and the old price base is said`);
    const R1 = DE.decide({ ...x, ttm: null }, RO); ok(R1.inputs.end === D0.annual.at(-1).end && R1.gaps.some(g => /^old data/.test(g)), "only a full year left: it is used, with an old-data warning");
    const L1 = { end: "2026-09-27", rev: 2e9, op: 1e8, months: 3, prev: { end: "2025-09-28", rev: 1.9e9, op: 2e8 } }, R2 = DE.decide({ ...x, latest: L1 }, RO); ok(JSON.stringify({ ...R2, latest: null }) === JSON.stringify({ ...R, latest: null }), "the newest quarter is shown only: it changes no test and no price"); }
  { const D0 = JSON.parse(fs.readFileSync(P("tests/fixtures/son-sg-d.json"), "utf8")), W = {}; for (const f of ["decision.js", "view.js"]) new Function("window", "globalThis", fs.readFileSync(P(f), "utf8"))(W, W); const DE = withRate(W.SGDecision), RO = JSON.parse(fs.readFileSync(P("data/sector-routes.json"), "utf8"));
    const go = x => DE.decide({ ticker: "SON", sector: "Consumer Cyclical", industry: "Packaging & Containers", today: "2026-12-23", price: 50, shares: D0.balance.shares, annual: D0.annual, ttm: { ...D0.ttm, ...x }, balance: D0.balance, splits: [], filing_flags: [] }, RO), R0 = go({}), R = go({ wd: 843513e3, gain: 362649e3 }), O = R.oneoff, C = W.SGView.decision(R, { cur: "USD", price_date: "23/12/2026" }), q = C.rows.find(r => r.n === "One-off items");
    ok(R0.oneoff === null && JSON.stringify({ ...R, oneoff: null }) === JSON.stringify(R0), "one-off items change no test, state or price");
    /* by hand: 202.215 + 843.513 − 362.649 = 683.079; ÷ 188.485 = 3.62; (4,291.666 − 183.101) ÷ (683.079 + 527.715) = 3.39 */
    ok(Math.abs(O.op / 683079e3 - 1) < 1e-9 && O.cover.toFixed(2) === "3.62" && O.debt.toFixed(2) === "3.39" && O.changes.join() === "cover,debt" && q && q.c === "a" && /Pay attention: one-off items decide both debt checks/.test(C.head), `one-off items (Sonoco): "${q && q.t}", ${q && q.v}, said above the decision`);
    const G = go({ wd: 0, gain: 978350e3, disc: 6e8 }).oneoff, S1 = go({ wd: 5e6 }).oneoff; ok(G === null && S1 === null, "a gain beside a discontinued business is not taken off, and a small item is not shown"); }
  { const A5 = structuredClone(F.answers), k = "data/edgar/facts/CIK0000320193.json"; A5[k].sg_d = JSON.parse(fs.readFileSync(P("tests/fixtures/son-sg-d.json"), "utf8"));   // Sonoco's saved rows of 23/12/2026: the last 12 months without sales, then with them
    for (const rev of [null, 7371478000]) { if (rev) A5[k].sg_d.ttm.rev = rev; const h = (await runPage({ html: IX, symbols: ["AAPL"], answers: A5, now: F.now })).batch.results[0], s = h.decision.safety, m = h.metrics;
      ok(Math.abs(m.ndEbitda.v / s.debt[1] - 1) < 1e-4 && Math.abs(m.intCov.v / s.cover[1] - 1) < 1e-4, `Sonoco's rows ${rev ? "with" : "without"} 12-month sales: both cards read ${m.ndEbitda.d} and ${m.intCov.d}`); } }
  // one share class counted instead of all (Heico): Apple with a cover-page count cut to 40% must be valued on the diluted count of its accounts
  { const A2 = structuredClone(F.answers), k = "data/edgar/facts/CIK0000320193.json", an = A2[k].sg_d.annual.at(-1), px = S("AAPL").price; A2[k].facts.dei.EntityCommonStockSharesOutstanding.units.shares.forEach(x => { x.val = Math.round(.4 * x.val); });
    const h = (await runPage({ html: IX, symbols: ["AAPL"], answers: A2, now: F.now })).batch.results[0], m = h.metrics, near = (a, b) => Math.abs(a / b - 1) < .006;
    ok(near(m.ps.v, px * an.dsh / an.rev) && near(m.evEbitda.v, (px * an.dsh + an.debt - an.cash) / (an.op + an.dep)) && h.decision.state === S("AAPL").decision.state && /one share class only/.test((h.decision.gaps || []).join(" ")), `one share class on the cover page: price/sales and EV/EBITDA use the diluted count (${m.ps.d}, ${m.evEbitda.d}), the decision keeps its own rule`); }
  // price and per-share figures of two different share classes: no share count, so no decision (never a range built on the wrong class)
  { const A4 = structuredClone(F.answers), e = A4["data/esef/AIR.PA.json"]; for (const y of e.annual) if (y.eps) y.eps *= 1000; const h = (await runPage({ html: IX, symbols: ["AIR.PA"], answers: A4, now: F.now })).batch.results[0];
    ok(/different share classes/.test(h.warning || "") && h.decision.price == null && h.decision.state === "none", "a share-class mismatch gives the decision no share count: no price range"); }
  // the test is tested: one deliberate mistake at a time in a copy of the page must be noticed
  const BREAK = [["EBITDA doubled", "T.ebitda=T.op+Math.abs(d)", "T.ebitda=2*(T.op+Math.abs(d))"], ["old-year EBITDA", "ebitda=T.ebitda!=null?T.ebitda:", "ebitda=false?0:"], ["weekly \"1 month\" of 7 days", 'chg_1m:ret("1M")', 'chg_1m:ret("1W")'], ["weekly \"1 year\" of 6 months", 'chg_1y:ret("1Y")', 'chg_1y:ret("6M")'],
    ["\"1M\" tile of 90 days", '"1M":30', '"1M":90'], ["coins on a 252-day year", "{y:365,m:30}", "{y:252,m:21}"], ["fund age in the wrong unit", "const a=isN(Q.inc)?(Date.now()-Q.inc)/315576e5:null,h=W.length?(Date.now()-W[0].t)/315576e5", "const a=isN(Q.inc)?(Date.now()-Q.inc)/365e5:null,h=W.length?(Date.now()-W[0].t)/365e5"],
    ["investment set to 0", "o.capex=Math.abs(q.capex)", "o.capex=0"], ["capital of another date", '"equity","assets","ca","cl","inv"])if(b2', '"equity"])if(b2']];
  const missed = []; for (const [name, a, b] of BREAK) { if (!IX.includes(a)) { missed.push(name + " (text not found)"); continue; } let q = null; try { q = await go(IX.replace(a, b)); } catch (x) { missed.push(`${name} (crashed: ${x.message})`); continue; } if (q.errors.length || !wrong(q.batch).length) missed.push(name + (q.errors.length ? " (crashed)" : "")); }
  ok(!missed.length, `${BREAK.length} deliberate mistakes are all noticed${missed.length ? "; missed: " + missed.join(", ") : ""}`);
}

section("Figures read from company reports (22 Dec 2026)");
{
  const dir = P("data/reports"), files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json")) : [], bad = [], N = v => typeof v === "number" && isFinite(v), D = s => Date.parse(s + "T00:00:00Z") / 864e5;
  for (const f of files) { const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), no = m => bad.push(`${f}: ${m}`), rows = [...j.annual, ...(j.half ? [j.half.cur, j.half.prev] : []), ...(j.balance ? [j.balance] : [])];
    if (j.symbol + ".json" !== f || !/^[A-Z]{3}$/.test(j.currency) || !["IFRS", "US GAAP", "Swiss GAAP FER", "French GAAP"].includes(j.standard) || !(D(j.read) > 0)) no("symbol, currency, standard or read date");
    if (!j.sources.length || j.sources.some(s => !/^https:\/\//.test(s.url) || !s.title || !(D(s.published) > 0))) no("a source without address, title or date");
    for (const r of rows) { if (!(D(r.end) > 0) || !j.sources[r.src]) no(`${r.end}: no date or no source`); for (const [k, v] of Object.entries(r)) if (!["end", "start", "filed", "src", "intang_in_capex"].includes(k) && !N(v)) no(`${r.end} ${k} is not a number`);
      for (const k of ["capex", "intang", "sbc", "lease", "intfin", "int", "dep", "debt", "cash", "div", "buy"]) if (r[k] < 0) no(`${r.end} ${k} is negative`); if (N(r.rev) && N(r.op) && r.op > .85 * r.rev) no(`${r.end}: operating profit near sales`);
      if (N(r.eps) && N(r.ni) && r.dsh > 0 && r.ni && Math.abs(r.eps * r.dsh / r.ni - 1) > .05 && !(j.notes || []).some(n => /eps|per share/i.test(n))) no(`${r.end}: profit per share × shares is not the net income, and no note says why`); }
    j.annual.forEach((r, i) => { const p = j.annual[i - 1]; if (p && !(D(r.end) - D(p.end) >= 350 && D(r.end) - D(p.end) <= 380)) no(`${p.end} → ${r.end} is not a year`); }); }
  ok(files.length > 0 && !bad.length, `${files.length} report files: every row has its document and date, no negative cost, years follow each other${bad.length ? "; " + bad.slice(0, 6).join("; ") : ""}`);
  const { runPage, fixture } = await import("./page.mjs"), F = fixture(), IX = fs.readFileSync(P("index.html"), "utf8"), go = async (rep, esef) => { const A = structuredClone(F.answers), e = A["data/esef/AIR.PA.json"]; if (esef === null) delete A["data/esef/AIR.PA.json"]; else if (esef) Object.assign(e, esef); if (rep) A["data/reports/AIR.PA.json"] = rep(structuredClone(e.annual)); return (await runPage({ html: IX, symbols: ["AIR.PA"], answers: A, now: F.now })).batch.results[0].decision; };
  // hand-made accounts: the year 1000, first half 520 against 480 a year earlier → 12 months 1040; the half-year report leaves out intangibles and lease repayments
  const Y = (y, rev) => ({ end: `${y}-12-31`, filed: `${y + 1}-03-01`, rev: rev * 1e8, op: rev * 2e7, ni: rev * 1.4e7, dsh: 79e7, ocf: rev * 2e7, capex: rev * 3e6, intang: y < 2025 ? 1e8 : 1e9, sbc: 5e8, lease: 4e8, tax: 6e9, pretax: rev * 2e7, int: 1e8, dep: 2e9, assets: 9e10, equity: 3e10, cash: 1e10, debt: 8e9, src: 0 }), H = (y, rev) => ({ start: `${y}-01-01`, end: `${y}-06-30`, filed: `${y}-07-30`, rev: rev * 1e8, op: rev * 2e7, ni: rev * 1.4e7, dsh: 78e7, ocf: rev * 2e7, capex: rev * 3e6, sbc: 25e7, src: 1 });
  const rep = (cur, k = 1) => () => ({ symbol: "AIR.PA", currency: cur, standard: "IFRS", read: "2026-12-22", annual: [700, 780, 850, 930, 1000].map((v, i) => Y(2021 + i, v * k)), half: { cur: H(2026, 520 * k), prev: H(2025, 480 * k) }, balance: { end: "2026-06-30", assets: 9e10, equity: 3e10, cash: 1e10, debt: 8e9, src: 1 }, sources: [{ title: "Annual Report 2025", url: "https://x", published: "2026-03-01" }, { title: "Half-year report 2026", url: "https://x", published: "2026-07-30" }], notes: [] });
  const a = await go(rep("EUR")), t = (a.notes || []).join(" ");
  ok(a.base && a.base.end === "2026-06-30" && Math.abs(a.base.rev / 104e9 - 1) < 1e-6 && Math.abs(a.base.oe / (104e9 * .17 - 1e9 - 4e8 - 5e8) - 1) < 1e-4, `last 12 months = year + this half − last year's half (sales 104.0 bn), costs the half-year report leaves out taken from the year (owner earnings ${a.base && (a.base.oe / 1e9).toFixed(2)} bn)`);
  ok(/read on 22\/12\/2026 in the company’s own Annual Report 2025 and Half-year report 2026/.test(t) && /taken from the last full year: software and other intangibles, lease repayments/.test(t), "the decision names the documents, the day they were read, and the costs carried over");
  const b = await go(rep("USD")); ok(b.base && /USD converted to EUR at/.test((b.notes || []).join(" ")) && b.base.rev < 104e9 && b.base.rev > 70e9, "accounts in another currency are converted at a dated rate");
  const pt = await go(() => { const x = rep("EUR")(); x.annual.forEach(r => { delete r.lease; }); x.half.cur.lease = 3e8; return x; }); ok(/Only the part since 01\/01\/2026 is known, not the full 12 months: lease repayments/.test((pt.notes || []).join(" ")) && Math.abs(pt.base.oe / (104e9 * .17 - 1e9 - 3e8 - 5e8) - 1) < 1e-4, "a cost the years lack but the newest report shows is counted for that part, and the note says so (Aker BP)");
  const wn = await go(() => ({ ...rep("EUR")(), warning: "auditors did not certify the accounts" })); ok(wn.state === "unsafe" && /certify/.test(JSON.stringify(wn.reasons)), "accounts the auditors refused to certify fail the filing test");
  const old = await go(x => ({ ...rep("EUR")(), annual: [Y(2022, 700), Y(2023, 800)], half: undefined, balance: undefined })), none = await go(null); ok(old.base && none.base && old.base.end === none.base.end && old.base.rev === none.base.rev && !/own Annual/.test((old.notes || []).join(" ")), "a report file older than the ESEF copy is not used");
  const mix = await go(x => ({ ...rep("EUR")(), annual: [], half: undefined, balance: { end: "2026-06-30", debt: 8e9, cash: 1e10, equity: 3e10, src: 0 } })); ok(mix.base && mix.base.end === none.base.end && /years from its ESEF annual report/.test((mix.notes || []).join(" ")), "a report file without years takes them from the ESEF copy");
  const usd = await go(null, { currency: "USD", annual: [700, 780, 850, 930, 1000].map((v, i) => Y(2021 + i, v)) }); ok(usd.base && /ESEF annual report/.test((usd.notes || []).join(" ")) && /USD converted/.test((usd.notes || []).join(" ")), "an ESEF report in another currency than the quote is converted for the decision (Aker BP)");
}

section("Banks and insurers (23 Dec 2026)");
{
  // their own models (docs/decision-file.md, v7): results worked out by hand here, then rules that must always hold, then the saved figures and the page
  const D = withRate(createRequire(import.meta.url)(P("decision.js"))), RT = J("data/sector-routes.json"), V = createRequire(import.meta.url)(P("view.js")), { steady } = await import("./check-copies.mjs");
  const run = (k, f = () => {}) => { const x = steady(k); f(x, x.financial, x.financial.annual); return D.decide(x, RT); }, near = (a, b, t = 1e-4) => Math.abs(a - b) < t, saf = (o, k) => o.safety.find(s => s.k === k).pass;
  // returns of the steady bank: profit 12% of equity, tangible equity 90% of it, growth 4% a year → .12 / (.9 × (1 + 1/1.04) / 2) = 13.5948% each year;
  // last 12 months: 60.8326 × .12 + 5.6 − 5.4 = 7.4999 bn; tangible equity a year earlier (30/09/2025) lies 273 days of 365 between 52.6437 (2024) and 54.7494 (2025) = 54.2187 bn (v10);
  // 7.4999 / ((54.2187 + 56.7) / 2) = 13.5233%, lower than the average, so it is the one used
  const b = run("bank"), n = run("insurer");
  ok(near(b.base.ret_avg, .135948) && near(b.base.ret_latest, .135233) && near(b.base.ret, b.base.ret_latest, 1e-12) && b.base.end === "2026-09-30" && near(b.price.multiple, 62e9 / 56.7e9), "bank by hand: 13.6% on tangible equity on average, 13.5% in the last 12 months, the lower one is used; price ÷ tangible book 1.09×");
  ok(near(n.base.ret_avg, .122353) && near(n.price.multiple, 70e9 / 63e9), "insurer by hand: 12% / ((1 + 1/1.04) / 2) = 12.2% on equity on average, price ÷ book 1.11×");
  // a bank that earns exactly 9%, pays nothing in dividends and trades at book is worth its book: 9% a year less the cost of one purchase and one sale (0.1% each)
  const fair = (k, m = 1) => run(k, (x, F, A) => { A.forEach((r, i) => { r.equity = 5e10 * 1.04 ** i; r.intang = 0; r.ni = .09 * (r.equity + r.equity / 1.04) / 2; r.dps = 0; }); F.ytd = F.ytd_prev = F.balance = null; F.reg.end = "2025-12-31"; x.today = "2026-03-01"; x.price = A.at(-1).equity / 1e9 * m; });
  const want = (1.09 ** 5 * .999 / 1.001) ** .2 - 1;
  ok(["bank", "insurer"].every(k => { const o = fair(k); return near(o.price.expected, want, 1e-9) && o.price.need > .09 && o.price.need < .0915 && o.state === "in_range" && o.price.low < o.price.price && o.price.price < o.price.high; }), "fair price by hand: a 9% return is worth exactly its book value at 9% a year, inside the 8–10% range");
  ok(fair("bank", .7).state === "below" && fair("bank", 1.4).state === "price_high" && fair("bank", 1.4).price.need > .09 && fair("bank", .7).price.need < .09, "the same bank at 0.7× and 1.4× its book: below and above the range, and the return the price needs moves with it");
  // the independent review of 23 Dec 2026
  ok(["bank", "insurer"].every(k => { let lo = 20, hi = 200; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (run(k, x => { x.price = m; }).price.expected > .09) lo = m; else hi = m; } const o = run(k, x => { x.price = lo; }); return near(o.price.need, o.price.delivered, 1e-6) && o.state === "in_range"; }), "at the price where the base case pays 9% a year, the return the price needs is the return the company earns: the card cannot contradict itself");
  ok(run("bank", (x, F) => { F.ytd.ni = -3e9; F.ytd_prev = null; }).state === "unsafe" && run("bank", (x, F) => { F.ytd_prev = null; F.balance = null; F.reg.end = "2025-12-31"; x.today = "2026-06-01"; }).gaps.some(t => /not used: the same months/.test(t)), "a loss this year fails the profit test even when last year's months are missing; a profit that cannot be used is said");
  const thou = (o, ks) => ks.forEach(q => { if (o && o[q] != null) o[q] /= 1e3; }), M = ["ni", "equity", "intang", "tangible", "prov", "ppop", "gain"];
  ok([(x, F, A) => [...A, F.ytd, F.ytd_prev, F.balance].forEach(r => thou(r, M)), (x, F) => thou(F.balance, M), (x, F, A) => A.forEach(r => thou(r, M))].every(f => ["bank", "insurer"].every(k => { const o = run(k, f); return o.state === "none" && /wrong unit/.test(o.reasons.join()); })) && run("bank", (x, F) => { F.reg.cet1 = 14.6; }).state === "none" && run("insurer", (x, F) => { F.reg.solvency = 211; }).state === "none", "figures in thousands, or a ratio typed as a percentage: Cannot conclude, wrong unit");
  ok(["balance", "ytd", "ytd_prev", "reg"].every(q => ["bank", "insurer"].every(k => { const o = run(k, (x, F) => { delete F[q].end; }); return o.state === "none" && /no date on/.test(o.reasons.join()); })), "a block of figures without its date: Cannot conclude");
  ok(/zero or negative/.test(run("bank", (x, F) => { F.ytd.gain = 5e10; }).reasons.join()) && run("insurer", (x, F, A) => { A.forEach(r => { delete r.pyd; }); F.reg.pyd = .02; }).state === "none", "the reason says what is wrong; one figure on old claims is not enough to pass the reserve test");
  const ORD = ["below", "in_range", "price_high"]; let mono = true; for (const k of ["bank", "insurer"]) { let last = -1, ex = 9; for (const p of [5, 20, 40, 50, 60, 70, 80, 100, 150, 300, 800]) { const o = run(k, x => { x.price = p; }), q = ORD.indexOf(o.state); if (q < last || o.price.expected > ex + 1e-9) mono = false; last = q; ex = o.price.expected; } if (last !== 2) mono = false; }
  ok(mono, "a dearer price never improves the state nor the expected return (5 to 800, bank and insurer)");
  const cut = { bank: [(x, F) => { F.reg.cet1 = null; }, (x, F) => { F.reg.cet1_req = null; }, (x, F, A) => { A.concat(F.ytd, F.ytd_prev).forEach(r => { delete r.prov; }); }], insurer: [(x, F) => { F.reg.solvency = null; }, (x, F, A) => { A.forEach(r => { delete r.cr; }); }, (x, F, A) => { A.forEach(r => { delete r.pyd; }); }] };
  const both = [x => { delete x.financial; }, (x, F) => { F.annual = []; }, (x, F, A) => { [...A, F.balance].forEach(r => { delete r.equity; }); }, (x, F, A) => { [...A, F.balance].forEach(r => { delete r.shares; }); }, (x, F) => { F.annual = F.annual.slice(-2); }, (x, F) => { F.kind = "other"; }, x => { x.today = "2027-12-01"; }, x => { x.price = null; }];
  ok(["bank", "insurer"].every(k => [...both, ...cut[k]].every(f => run(k, f).state === "none")), "capital, loan losses, solvency, combined ratio, reserves, book value, share count, years, price or the whole file missing: always Cannot conclude");
  ok(["cet1", "npl", "lcr"].every((f, i) => run("bank", (x, F) => { F.reg[f] = [.114, .06, 1][i]; }).state === "unsafe") && run("bank", (x, F) => { F.ytd.prov = 9e9; }).state === "unsafe" && run("insurer", (x, F) => { F.reg.solvency = 1.4; }).state === "unsafe" && run("insurer", (x, F, A) => { A.forEach(r => { r.cr = 1.02; }); }).state === "unsafe" && run("insurer", (x, F, A) => { A.forEach(r => { r.pyd = -.01; }); }).state === "unsafe" && ["bank", "insurer"].every(k => run(k, (x, F, A) => { A[4].ni = -1; }).state === "unsafe"), "one failed test ends the file: thin capital, bad loans, liquidity, loan losses, solvency, claims above premiums, reserves too small, a loss year");
  const g0 = run("bank"), g1 = run("bank", (x, F, A) => { A[5].ni += 3e9; A[5].gain = 3e9; }); ok(near(g1.base.ret, g0.base.ret, 1e-9) && near(g1.price.low, g0.price.low, 1e-6 * g0.price.low) && g1.notes.some(t => /one-time gains/.test(t)), "a one-time gain on a sold business raises neither the return used nor the price range");
  ok(run("bank").scenarios[0].exit_multiple === .5 && run("bank").price.multiple > .5 && run("bank").size.stress_loss < -.4 && run("bank").size.max_weight < .05, "severe case: half of book value at the sale, and the largest position is cut for it");
  ok(D.route(RT, "MS", "Finance", "Investment Bankers/Brokers/Service").model === "bank" && D.route(RT, "CB", "Finance", "Property-Casualty Insurers").model === "insurer" && D.route(RT, "XX", "Finance", "Credit Services").model === "needs", "Morgan Stanley goes to the bank model, Chubb to the insurer model; lenders still need their own");
  // the card: words, lengths, colours
  for (const [k, o] of [["bank", b], ["insurer", n]]) { const c = V.decision(o, { cur: "EUR", price_date: "22/12/2026" }), rows = [...c.rows, ...c.folds.flatMap(f => f.rows || [])], txt = JSON.stringify(c);
    ok(rows.some(r => r.n === "Return the price needs") && rows.some(r => r.n === (k === "bank" ? "Price ÷ tangible book" : "Price ÷ book")) && !/owner earnings|undefined|NaN/i.test(rows.map(r => r.n + r.t + r.v).join("|")) && !/\b(buy|sell|hold)\b/i.test(rows.map(r => r.n + " " + r.t).join("|")), `${k} card: return needed and price to book instead of owner earnings; nothing undefined, no advice word`);
    const long = rows.filter(r => r.n.length > 26 || (r.t || "").length > 40).map(r => r.n + " / " + r.t); ok(!long.length && !!txt && rows.every(r => !r.k || GL[r.k]), `${k} card: short names and lines, every explanation in the glossary${long.length ? ": " + long.join("; ") : ""}`); }
  // the saved figures
  const dir = P("data/financials"), files = fs.readdirSync(dir).filter(f => f.endsWith(".json")), bad = [], N = v => typeof v === "number" && isFinite(v), T = s => Date.parse(s + "T00:00:00Z") / 864e5;
  const RG = { ci: [.2, 1.2], cor: [-.005, .05], cr: [.5, 1.3], pyd: [-.2, .2], ret: [-1, .6], cet1: [.05, .35], cet1_req: [.045, .2], npl: [0, .3], lcr: [.5, 5], solvency: [.5, 6] };
  for (const f of files) { const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), no = m => bad.push(`${f}: ${m}`), rows = [...j.annual, j.ytd, j.ytd_prev, j.balance, j.reg].filter(Boolean);
    if (!["bank", "insurer"].includes(j.kind) || !/^[A-Z]{3}$/.test(j.currency) || !["IFRS", "US GAAP"].includes(j.standard) || !(T(j.read) > 0)) no("kind, currency, standard or read date");
    if (!j.sources.length || j.sources.some(s => !/^https:\/\//.test(s.url) || !s.title || !(T(s.date) > 0) || T(s.date) > T(j.read))) no("a source without address, title or date");
    for (const r of rows) { if (!(T(r.end) > 0) || T(r.end) > T(j.read)) no(`${r.end}: date`); for (const [k, v] of Object.entries(r)) { if (["end", "solvency_basis"].includes(k)) continue; if (!N(v)) no(`${r.end} ${k} is not a number`); else if (RG[k] && !(v >= RG[k][0] && v <= RG[k][1])) no(`${r.end} ${k} = ${v}`); }
      if (N(r.equity) && !(r.equity > 1e9) || N(r.shares) && !(r.shares > 1e7)) no(`${r.end}: not in full units`); if (N(r.equity) && N(r.intang) && r.intang >= r.equity) no(`${r.end}: intangibles above equity`); }
    j.annual.forEach((r, i) => { const p = j.annual[i - 1]; if (p && !(T(r.end) - T(p.end) >= 350 && T(r.end) - T(p.end) <= 380)) no(`${p.end} → ${r.end} is not a year`); if (p && N(r.equity) && N(p.equity) && !(r.equity / p.equity > .6 && r.equity / p.equity < 1.7)) no(`${r.end}: equity jumps`); });
    if (!!j.ytd !== !!j.ytd_prev || j.ytd && Math.abs(T(j.ytd.end) - T(j.ytd_prev.end) - 365) > 8) no("this year to date and last year do not line up"); }
  ok(files.length >= 13 && !bad.length, `${files.length} bank and insurer files: dated sources, full units, plausible ratios, years follow each other${bad.length ? "; " + bad.slice(0, 6).join("; ") : ""}`);
  const lack = J("data/latest.json").results.filter(r => r.kind === "equity" && ["bank", "insurer"].includes((D.route(RT, r.sym, r.sector, r.industry) || {}).model) && !files.includes(r.sym + ".json")).map(r => r.sym); ok(true, `watchlist banks and insurers without a file: ${lack.join(", ") || "none"} (they read Cannot conclude)`);
  // the whole page, Morgan Stanley's frozen quote with a hand-made bank file, then the same file in euros
  const { runPage, fixture } = await import("./page.mjs"), F = fixture(), IX = fs.readFileSync(P("index.html"), "utf8"), MS = F.symbols.includes("MS") ? "MS" : null;
  const go = async (f, rate) => { const A = structuredClone(F.answers); A["data/sector-routes.json"] = RT; if (rate) { const c = structuredClone(A["chart USDEUR=X 5d 1d"]), r = c.chart.result[0]; r.indicators.quote[0].close = r.indicators.quote[0].close.map(() => rate); r.meta.regularMarketPrice = rate; A["chart EURUSD=X 5d 1d"] = c; } if (f) A["data/financials/MS.json"] = f; return (await runPage({ html: IX, symbols: ["MS"], answers: A, now: F.now })).batch.results[0].decision; };
  const bk = cur => { const x = steady("bank").financial; x.currency = cur; x.sources = [{ title: "Report Q3 2026", url: "https://x", date: "2026-10-20" }]; const k = 1.6; for (const r of [...x.annual, x.balance]) r.shares *= k; return x; };
  const p0 = await go(null), p1 = await go(bk("USD")), p2 = await go(bk("EUR"), 1.25), p3 = await go(bk("EUR"));
  ok(MS && p0.state === "none" && /no bank figures/.test(p0.reasons.join()) && p1.base && p1.base.kind === "bank" && near(p1.base.ret_latest, .135233) && p1.price.need > 0 && /Report Q3 2026 \(20\/10\/2026\)/.test(p1.notes.join()), `page: without a file Cannot conclude with the reason; with one the bank model runs and names its document (${p1.state})`);
  ok(p2.base && near(p2.base.book / p1.base.book, 1.25) && near(p2.base.ret_latest, p1.base.ret_latest, 1e-6) && /EUR converted to USD at 1\.250/.test(p2.notes.join()) && p3.state === "none" && /no dated rate/.test(p3.reasons.join()), "page: accounts in euros at 1.25 dollars give 1.25 times the book value and the same returns; without a dated rate, Cannot conclude");
}

section("SEC job (22 Dec 2026, clean-up audit)");
{
  const { toStatements, decisionRows, lostSecurities } = await import(P("scripts/sec-statements.mjs")), { gapsOf } = await import(P("scripts/sec-bulk.mjs"));
  const dur = (y, v, form = "20-F") => ({ start: `${y}-01-01`, end: `${y}-12-31`, val: v, form, filed: `${y + 1}-03-01` }), ins = (d, v, form = "20-F") => ({ end: d, val: v, form, filed: d.slice(0, 4) + "-12-31" }), u = (...l) => ({ units: { USD: l } });
  const base = { Revenue: u(dur(2025, 100)), ProfitLoss: u(dur(2025, 10)), Assets: u(ins("2025-12-31", 200)), ProfitLossFromOperatingActivities: u(dur(2025, 30)), FinanceCosts: u(dur(2025, 50)) };
  const i1 = toStatements({ facts: { "ifrs-full": base } }, "T").income.annualReports[0].interestExpense, i2 = toStatements({ facts: { "ifrs-full": { ...base, InterestPaidClassifiedAsOperatingActivities: u(dur(2025, 8)) } } }, "T").income.annualReports[0].interestExpense,
    i3 = toStatements({ facts: { "ifrs-full": { ...base, InterestPaidClassifiedAsOperatingActivities: u(dur(2025, 8)), InterestExpenseOnBorrowings: u(dur(2025, 9)) } } }, "T").income.annualReports[0].interestExpense;
  ok(i1 === "None" && i2 === "8" && i3 === "9", "interest: IFRS finance costs are never used; interest on borrowings first, then interest paid");
  const i4 = toStatements({ facts: { "ifrs-full": { ...base, InterestExpenseOnBorrowings: u(dur(2025, 8)), LongtermBorrowings: u(ins("2025-12-31", 900)) } } }, "T").income.annualReports[0].interestExpense;
  ok(i4 === "None", "IFRS interest under 1% of the debt (borrowed late in the year, Genmab) is left empty");
  const q = (s, e, v) => ({ start: s, end: e, val: v, form: "10-Q", filed: e }), G = { Revenues: u(dur(2025, 100, "10-K"), q("2026-01-01", "2026-03-31", 30)), NetIncomeLoss: u(dur(2025, 10, "10-K"), q("2026-01-01", "2026-03-31", 3)), Assets: u(ins("2025-12-31", 200, "10-K"), ins("2026-03-31", 210, "10-Q")), AssetsCurrent: u(ins("2026-03-31", 90, "10-Q")), LiabilitiesCurrent: u(ins("2026-03-31", 40, "10-Q")),
    CashAndCashEquivalentsAtCarryingValue: u(ins("2025-12-31", 10, "10-K"), ins("2026-03-31", 12, "10-Q")), MarketableSecuritiesCurrent: u(ins("2025-12-31", 50, "10-K")) };
  const a = toStatements({ facts: { "us-gaap": { ...G, RenamedSecurities: u(ins("2026-03-31", 55, "10-Q")) } } }, "T"), b = toStatements({ facts: { "us-gaap": { ...G, DebtSecuritiesCurrent: u(ins("2026-03-31", 55, "10-Q")) } } }, "T"), d = decisionRows(a), d2 = decisionRows(b);
  const gp = gapsOf({ facts: { "us-gaap": { ...G, RenamedSecurities: u(ins("2026-03-31", 55, "10-Q")) } } }, d);
  ok(lostSecurities(a) === "2025-12-31" && d.balance.cash === 12 && lostSecurities(b) === null && d2.balance.cash === 67 && gp.securities_lost && /RenamedSecurities 55/.test(gp.securities_lost.join()), "securities: a renamed line is reported with the likely new tag; DebtSecuritiesCurrent counts as cash");
  const QS = [["2026-01-01", "2026-03-31"], ["2025-10-01", "2025-12-31"], ["2025-07-01", "2025-09-30"], ["2025-04-01", "2025-06-30"]], F4 = v => u(...QS.map(([s, e]) => q(s, e, v))), yr = v => u(dur(2025, v, "10-K"), ...QS.map(([s, e]) => q(s, e, v / 4)));
  const dp = extra => decisionRows(toStatements({ facts: { "us-gaap": { Revenues: yr(100), NetIncomeLoss: yr(10), OperatingIncomeLoss: yr(20), Assets: u(ins("2025-12-31", 200, "10-K")), DepreciationAndAmortization: u(dur(2025, 12, "10-K")), ...extra } } }, "T")), n1 = dp({ Depreciation: F4(1) }), n2 = dp({ DepreciationAndAmortization: yr(12) }), n3 = dp({ Depreciation: F4(5) });
  ok(n1.ttm && n1.ttm.op === 20 && n1.ttm.dep == null && n1.annual.at(-1).dep === 12 && n2.ttm.dep === 12 && n3.ttm.dep === 20, "12-month depreciation: quarters under another, narrower tag are not used; a fuller one is");
  /* Sonoco (23 Dec 2026): two sales tags equal in the latest year, 8% apart in an older one, and only the second in the quarterly reports */
  { const Q8 = y => [["01-01", "03-31"], ["04-01", "06-30"], ["07-01", "09-30"]].map(([s, e], i) => q(`${y}-${s}`, `${y}-${e}`, (y - 2023) * 10 + i)), F2 = (...l) => u(dur(2024, 60, "10-K"), dur(2025, 90, "10-K"), ...Q8(2024), ...Q8(2025), ...l), Lq = (...l) => decisionRows(toStatements({ facts: { "us-gaap": { Revenues: F2(...l), OperatingIncomeLoss: F2(...l), NetIncomeLoss: F2(...l), Assets: u(ins("2025-12-31", 200, "10-K")) } } }, "T")).latest, a = Lq(), b = Lq(q("2026-01-01", "2026-03-31", 35));
    ok(a && a.end === "2025-12-31" && a.op === 27 && a.prev.end === "2024-12-31" && a.prev.op === 27, "newest quarter after an annual report: the year minus its three quarters, beside the same one a year earlier");
    ok(b && b.end === "2026-03-31" && b.op === 35 && b.prev.end === "2025-03-31" && b.prev.op === 20, "newest quarter after a quarterly report: beside the same quarter a year earlier"); }
  { // one-off items: Sonoco's own filings (SEC company concepts read 23/12/2026)
    const k = (s, e, v, form = "10-Q") => ({ start: s, end: e, val: v * 1e3, form, filed: e }), Y = (a24, a25) => [k("2024-01-01", "2024-12-31", a24, "10-K"), k("2025-01-01", "2025-12-31", a25, "10-K")], nine = (p, n) => [k("2025-01-01", "2025-09-28", p), k("2026-01-01", "2026-09-27", n)];
    const f = { Revenues: u(...Y(5e6, 7518753), ...nine(5750777, 5603502), k("2026-06-29", "2026-09-27", 2041575)), NetIncomeLoss: u(...Y(1e5, 1003011), k("2026-06-29", "2026-09-27", -732102)), OperatingIncomeLoss: u(...Y(3e5, 1017735)), Assets: u({ end: "2025-12-31", val: 1e10, form: "10-K", filed: "2026-02-26" }),
      GoodwillImpairmentLoss: u(...Y(0, 0), ...nine(0, 828875)), AssetImpairmentCharges: u(...Y(0, 12532), ...nine(11402, 842383)), GainLossOnSaleOfBusiness: u(...Y(0, 978350), ...nine(616476, 775)) }, L = toStatements({ facts: { "us-gaap": f } }, "T").one_offs, n = L[0];
    ok(n.end === "2026-09-27" && n.wd === 843513e3 && n.gain === 362649e3 && L[1].end === "2025-12-31" && L[1].gain === 978350e3, `one-off items of the last 12 months = year + 9 months − 9 months a year earlier: write-downs ${n.wd / 1e6} m, gain ${n.gain / 1e6} m`); }
  const y4 = v => dur(2024, v, "10-K"), rv = (now, old) => decisionRows(toStatements({ facts: { "us-gaap": { ...G, Revenues: u(y4(100), dur(2025, 100, "10-K")), RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [y4(old), dur(2025, now, "10-K"), ...QS.map(([s, e]) => q(s, e, now / 4))] } }, NetIncomeLoss: yr(10), OperatingIncomeLoss: yr(20) } } }, "T"));
  const s1 = rv(100, 92), s2 = rv(90, 92); ok(s1.ttm && s1.ttm.rev === 100 && s1.annual.at(-1).rev === 100 && s1.annual.at(-2).rev === 100 && s2.ttm && s2.ttm.rev == null, "12-month sales: a tag equal to the chosen one in the latest year fills the quarters, a different one does not");
  ok(d2.balance.end === "2026-03-31" && d2.balance.assets === 210 && d2.balance.ca === 90 && d2.balance.cl === 40, "the newest balance sheet carries assets, current assets and current liabilities of the same date");
}

section("Corrections of 25 Dec 2026 (engine v10)");
{
  const D = withRate(createRequire(import.meta.url)(P("decision.js"))), RT = J("data/sector-routes.json"), C = J("tests/fixtures/decision-cases.json").cases, { steady } = await import("./check-copies.mjs"), IX = fs.readFileSync(P("index.html"), "utf8");
  const line = h => { const i = IX.indexOf(h); return IX.slice(i, IX.indexOf("\n", i)); };
  const x = (s, o = {}) => ({ ticker: s, sector: "Technology", industry: "Software", today: "2026-12-22", price: C[s].price, shares: C[s].dei || C[s].balance.shares, annual: C[s].annual, ttm: C[s].ttm, balance: C[s].balance, splits: null, filing_flags: [], currency_ok: true, ...o }), run = (s, o) => D.decide(x(s, o), RT);
  const p0 = run("MA", { price_date: "2026-12-12" }), p1 = run("MA", { price_date: "2026-12-11" }), b1 = D.decide({ ...steady("bank"), price_date: "2026-01-01" }, RT);
  ok(p0.price && p1.state === "none" && p1.route && /the price is of 11\/12\/2026: too old/.test(p1.reasons.join()) && b1.state === "none" && /too old to compare/.test(b1.reasons.join()), "a price older than 10 days gives no range (10 days still does), for a company and for a bank (F10)");
  ok(["Application Software for Insurance", "Technology Services, Banks"].every(t => !["bank", "insurer"].includes((D.route(RT, "ZZZ", "Technology", t) || {}).model)) && D.route(RT, "ZZZ", "Finance", "Major Banks").model === "bank" && D.route(RT, "ZZZ", "Technology", "Software", true).key === "lenders", "software for banks or insurers never takes their model; a company marked as a lender always takes the lender route (F19)");
  const y2 = steady("bank"); y2.financial.annual.slice(-2).forEach(r => { r.ci = .95; }); y2.financial.annual.slice(0, -2).forEach(r => { delete r.ci; }); const y3 = steady("bank"), q = o => o.quality && o.quality.facts ? JSON.stringify(o.quality.facts) : JSON.stringify(o.quality);
  ok(q(D.decide(y2, RT)) !== q(D.decide(y3, RT)), "a bank's cost ratio needs three years to count as a fact (F33)");
  // Novartis, figures of its annual reports 2024 and 2025 and half-year report 2025 (balance sheet and note on financial debts), million dollars
  const { toStatements } = await import(P("scripts/sec-statements.mjs")), dur = (y, v) => ({ start: `${y}-01-01`, end: `${y}-12-31`, val: v * 1e6, form: "20-F", filed: `${y + 1}-02-01` }), at = (d, v, f = "20-F") => ({ end: d, val: v * 1e6, form: f, filed: d < "2025-07" ? "2025-07-17" : "2026-02-04" }), U = (...l) => ({ units: { USD: l } }), E = ["2024-12-31", "2025-12-31"], two = (a, b, ...m) => U(at(E[0], a), at(E[1], b), ...m);
  const N = { Revenue: U(dur(2024, 50317), dur(2025, 54532)), ProfitLoss: U(dur(2024, 11939), dur(2025, 13967)), Assets: two(102246, 110949), Borrowings: two(24722, 28729), OtherNoncurrentFinancialLiabilities: two(21366, 27935), CurrentPortionOfLongtermBorrowings: two(3356, 794), ShorttermBorrowings: two(642, 682), CommercialPapersIssued: two(4091, 4045), OtherCurrentFinancialLiabilities: two(8232, 5602) };
  const nv = toStatements({ facts: { "ifrs-full": N } }, "NVS").balance.annualReports.map(b => [+b.longTermDebt / 1e6, +b.shortTermDebt / 1e6]), ot = toStatements({ facts: { "ifrs-full": { ...N, Borrowings: two(33000, 34000) } } }, "T").balance.annualReports.map(b => +b.longTermDebt / 1e6 + +b.shortTermDebt / 1e6);
  ok(nv.join() === "27935,5602,21366,8232" && ot.join() === "34000,33000", "Novartis: debt of 33,537 m$ in 2025 (27,935 long term + 5,602 short term, commercial paper included), as in its report; a company whose Borrowings is the full total keeps it");
  const G = vm.runInNewContext(line("function gateLimit(") + IX.slice(IX.indexOf("\n", IX.indexOf("function gateLimit(")), IX.indexOf("\nfunction ltGate(")) + ";gateLimit", {}), full = { ok: true, level: "full", provisional: false, reasons: [] };
  ok(G(full, "x").level === "provisional" && G(full, "none").ok === false && G(full, null) === full && /S\.gate=gateLimit\(ltGate/.test(IX), "a coin without data of its own and a fund without its valuation are provisional at most; a coin with prices alone has no long-term score (F37, F43)");
  // cost of leverage over 7 days: the same 0.01% per 8 hours paid three times a day or in 24 hourly parts costs the same: .0001 × 3 × 365 = 10.95% a year
  const { week7 } = await import(P("scripts/crypto-cycle.mjs")), t0 = Date.UTC(2026, 11, 1), pay = (h, v) => Array.from({ length: 10 * 24 / h }, (_, i) => [t0 + i * h * 36e5, v]), yr = v => week7(v).reduce((a, r) => a + r[1], 0) / 7 * 365;
  ok(Math.abs(yr(pay(8, 1e-4)) - .1095) < 1e-9 && Math.abs(yr(pay(1, 1e-4 / 8)) - .1095) < 1e-9 && week7(pay(8, 1e-4).slice(0, 9)) === null, "perpetual funding: the days count, not the number of payments (10.95% a year at 8-hour or hourly settlement); under 7 days of data: none (F47)");
  const VJ = fs.readFileSync(P("view.js"), "utf8"), long = [...VJ.matchAll(/id: "\w+", n: "([^"]{15,})"/g)].map(m => m[1]).filter(n => !VJ.includes(`"${n}": "`)); ok(/"Other funds, same index": "Peers"/.test(VJ) && /\.v-tb span\{[^}]*text-overflow:ellipsis/.test(fs.readFileSync(P("view.css"), "utf8")), `tabs: a short name for the fund's peers, and a name that is too long is cut, never laid over its neighbour${long.length ? " (long names left: " + long.join(", ") + ")" : ""}`);
}

section("Corrections of 25 Dec 2026, second audit (engine v11)");
{
  /* a made-up company in million dollars: sales 1,000 flat, operating profit 200, depreciation 30, cash earned 220 - 40 - 10 = 170 a year, debt 400, cash 100, equity 800, all assets 1,600, bills due within a year 200 */
  const D = withRate(createRequire(import.meta.url)(P("decision.js"))), RT = J("data/sector-routes.json"), M = 1e6, IX = fs.readFileSync(P("index.html"), "utf8");
  const row = (end, o = {}) => ({ end, rev: 1000 * M, op: 200 * M, ni: 140 * M, ocf: 220 * M, capex: 40 * M, sbc: 10 * M, int: 10 * M, dep: 30 * M, pretax: 190 * M, tax: 50 * M, debt: 400 * M, cash: 100 * M, equity: 800 * M, assets: 1600 * M, cl: 200 * M, shares: 100 * M, dsh: 100 * M, due12: 50 * M, due24: 100 * M, ...o });
  const run = (bal = {}, top = {}, ann = {}) => { const A = [2021, 2022, 2023, 2024, 2025].map(y => row(`${y}-12-31`, ann)), t = row("2026-09-30"), b = { end: "2026-09-30" };
    for (const k of ["debt", "cash", "equity", "assets", "cl", "shares", "due12", "due24"]) { b[k] = t[k]; delete t[k]; } Object.assign(b, bal); for (const k in b) if (b[k] === null) delete b[k]; for (const r of A) for (const k in r) if (r[k] === null) delete r[k];
    return D.decide({ ticker: "TST", sector: "Technology", industry: "Software", today: "2026-12-25", price: 20, price_date: "2026-12-24", shares: 100 * M, mcap_ref: 2000 * M, annual: A, ttm: { ...t, rev_prev: 1000 * M }, balance: b, splits: [], filing_flags: [], currency_ok: true, ...top }, RT); };
  const T = (r, k) => (r.safety.find(x => x.k === k) || {}).pass, r0 = run(), nd = { debt: 0, due12: 0, due24: null, nodebt: 1 };
  ok(r0.price && r0.size && !r0.nosize && T(r0, "due") === true, "v11: complete and recent figures give a state, a range and a size");
  // other long-term liabilities 1,600 - 800 - 200 = 600: 10% interest 60, 200 / 60 = 3.3 times; net 500 over 230 = 2.2 years: passes. Equity 500: 900, 200 / 90 = 2.2 times: the filing cannot prove there is no debt
  ok(T(run(nd), "cover") === true && T(run({ ...nd, equity: 500 * M }), "cover") === null && run({ ...nd, equity: 500 * M }).state === "none" && run({ ...nd, assets: null }, {}, { assets: null }).state === "none" && T(run({ debt: 0, due12: 0, due24: null }), "cover") === true,
    "no debt line in a filing: passes only if it still would with every other long-term liability counted as debt (Textron, NVR), else Cannot conclude (F07)");
  // one year covers 100 + 170 = 270, two years 440
  const u = (d12, d24, debt = 400 * M) => run({ due12: d12 === null ? null : d12 * M, due24: d24 === null ? null : d24 * M, debt }, {}, { due12: null, due24: null });
  ok(T(u(null, 250), "due") === true && T(u(null, 500), "due") === false && T(u(null, 300), "due") === null && u(null, 300).state === "none" && T(u(null, null, 250 * M), "due") === true && T(u(300, 320), "due") === false,
    "debt due with one date or none: 250 in 24 months passes (one year brings 270), 500 fails (two years bring 440), 300 cannot be concluded; no date at all passes when one year covers everything (F05)");
  const old = run({ debt: null, due12: null, due24: null }); ok(old.price && old.size === null && /total debt/.test((old.nosize || []).join()), "a newest balance sheet without its debt: the older debt must pass with 25% more, and no position size is given (N01)");
  const fd = run({}, { price_date: "2027-01-05" }), nod = run({}, { price_date: null }); ok(fd.state === "none" && /after the day of the run/.test(fd.reasons.join()) && nod.price && nod.size === null, "a price dated after the run stops the file; a price without a date gives no size (N03)");
  ok(run({}, { settings: { req_low: "0.08" } }).state === "none" && run({}, { settings: { years: 3 } }).state === "none", "limits that are text, or another horizon than 5 years, stop the file instead of giving a wrong range (N05, F26)");
  const lo = run({}, { settings: { req_low: .05, req_high: .06 } }), hi = run({}, { settings: { req_low: .12, req_high: .14 } }), m = r => (r.scenarios.find(s => s.name === "base") || {}).exit_multiple; ok(Math.abs(m(lo) - m(hi)) < 1e-9 && lo.price.high > hi.price.high, "the return you ask for moves the price you can pay, not the price the business is sold at in 5 years (F29)");
  const fall = (() => { const x = { rev_prev: 1250 * M }; return D.decide({ ticker: "TST", sector: "Technology", industry: "Software", today: "2026-12-25", price: 20, price_date: "2026-12-24", shares: 100 * M, annual: [2021, 2022, 2023, 2024, 2025].map(y => row(`${y}-12-31`, y > 2022 ? { rev: 1250 * M } : {})), ttm: { ...row("2026-09-30"), ...x }, balance: { ...row("2026-09-30") }, splits: [], filing_flags: [], currency_ok: true }, RT); })();
  ok(fall.price && Math.abs(fall.price.growth_used + .2) < 1e-9, "sales that fall 20% start the scenarios from -20%, no longer from -5% (N04)");
  // pages: the card says why there is no size, the scores follow the same rules as the skill
  const VJ = fs.readFileSync(P("view.js"), "utf8"); ok(/No size is worked out because/.test(VJ) && /implied_edge === "high" \? "over "/.test(VJ), "card: Largest position says Not given with the reason; growth beyond the scale reads over or under");
  const sg = vm.runInNewContext("(" + /function stopGuide\(st\)\{.*\}/.exec(IX)[0] + ")", {}); ok(sg(0) === null && sg(5).size === 25, "a stop distance of 0 gives no size; 5% gives 25% (1.25 / 5)");
  // funding: a week with a missing day, or fewer than one payment a day, is no reading
  const { week7, phaseSeries, cycleReading } = await import(P("scripts/crypto-cycle.mjs")), t0 = Date.UTC(2026, 11, 1), pay = Array.from({ length: 30 }, (_, i) => [t0 + i * 8 * 36e5, 1e-4]);
  ok(week7(pay) && week7(pay.filter((_, i) => i < 15 || i > 19)) === null && week7(pay.filter((_, i) => i % 12 === 0)) === null, "funding: no 7-day figure when a day is missing or payments are too few (F47)");
  const rows = Array.from({ length: 900 }, (_, i) => [new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10), 100, i % 5 === 2 && i < 890 ? null : 1.5, 1]), cr = cycleReading(rows, ["date", "PriceUSD", "CapMVRVCur", "AdrActCnt"]);
  ok(cr.phase == null && cr.mvrv_pct_4y == null, "a coin with a fifth of its history missing gets no phase and no rank, also under 4 years (F46)");
  const { decisionRows } = await import(P("scripts/sec-statements.mjs")).catch(() => ({})), st = { no_debt_tagged: true, income: { annualReports: [{ fiscalDateEnding: "2025-12-31", totalRevenue: 1000 }], quarterlyReports: [] }, balance: { annualReports: [{ fiscalDateEnding: "2025-12-31", totalAssets: 900, totalShareholderEquity: 400, totalCurrentLiabilities: 100 }], quarterlyReports: [] }, cashflow: { annualReports: [{}], quarterlyReports: [] } };
  const dr = decisionRows(st); ok(dr.balance.nodebt === 1 && dr.balance.debt === 0 && dr.annual[0].nodebt === 1 && dr.balance.assets === 900, "SEC file: a company without a debt line is marked, with what the check needs (sg_v 9)");
}

section("Corrections of 25 Dec 2026, third audit (engine v12)");
{
  /* the same made-up company as above: cash earned 170 a year, cash 100, so one year covers 270 and two years 440 (million) */
  const D = withRate(createRequire(import.meta.url)(P("decision.js"))), RT = J("data/sector-routes.json"), M = 1e6, IX = fs.readFileSync(P("index.html"), "utf8");
  const row = (end, o = {}) => ({ end, rev: 1000 * M, op: 200 * M, ni: 140 * M, ocf: 220 * M, capex: 40 * M, sbc: 10 * M, int: 10 * M, dep: 30 * M, pretax: 190 * M, tax: 50 * M, shares: 100 * M, dsh: 100 * M, ...o }), B = { debt: 400 * M, cash: 100 * M, equity: 800 * M, assets: 1600 * M, cl: 200 * M, due12: 50 * M, due24: 100 * M };
  const run = (bal = {}, top = {}, last = {}) => { const A = [2021, 2022, 2023, 2024, 2025].map(y => row(`${y}-12-31`, y === 2025 ? { ...B, ...last } : B)), b = { end: "2026-09-30", ...B, ...bal };
    return D.decide({ ticker: "TST", sector: "Technology", industry: "Software", today: "2026-12-25", price: 20, price_date: "2026-12-24", shares: 100 * M, mcap_ref: 2000 * M, annual: A, ttm: { ...row("2026-09-30"), rev_prev: 1000 * M }, balance: b, splits: [], filing_flags: [], currency_ok: true, ...top }, RT); };
  const T = (r, k) => (r.safety.find(x => x.k === k) || {}).pass, why = r => (r.nosize || []).join(" | ");
  // debt 400 against 270: with both dates missing nothing shows it is covered. A known 300 in the first year fails, so removing dates must not end in a size
  const q3 = run({ due12: null, due24: null }), k3 = run({ due12: 300 * M, due24: null }); ok(k3.state === "unsafe" && T(q3, "due") === null && q3.price && q3.size === null && /dates of the debt/.test(why(q3)), "both debt dates missing: no position size, as with one missing (Q03)");
  const sized = []; for (const a of [null, 0, 50, 100, 270, 271, 300]) for (const b of [null, 0, 50, 270, 271, 400, 440, 441]) if (a == null || b == null || a <= b) { const r = run({ due12: a == null ? null : a * M, due24: b == null ? null : b * M }); if (r.size && !(b != null ? b <= 440 && (a == null ? b <= 270 : a <= 270) : a != null && a <= 270)) sized.push([a, b]); }
  ok(!sized.length, "debt dates, every combination: a size only when both horizons are shown to be covered (270 in one year, 440 in two; the whole debt is 400)", JSON.stringify(sized));
  const q4 = run({ debt: null, due12: null, due24: null, cl: 900 * M }, {}, { debt: 0, due12: 0, due24: null }); ok(q4.size === null && /does not give the total debt/.test(why(q4)) && q4.gaps.some(g => /there was none on 31\/12\/2025/.test(g)), "an older debt of zero is never read as today's: said, checked, no size (Q04)");
  // no debt line: short-term liabilities 200 are within 270, 900 are not
  const nd = { debt: 0, due12: 0, due24: null, nodebt: 1 }, a5 = run(nd), b5 = run({ ...nd, cl: 900 * M }), c5 = run({ ...nd, cl: 900 * M, due24: 0 }); ok(T(a5, "due") === true && a5.size && T(b5, "due") === null && b5.size === null && /could hold a loan/.test(why(b5)) && c5.size === null, "no debt line in the filing: its short-term liabilities must be covered within a year, else no size (Trex, Q05)");
  const at6 = p => run({}, { ttm: { ...row("2026-09-30"), rev_prev: 1250 * M }, price: p, mcap_ref: p * 100 * M }), f6 = at6(34), g6 = at6(8.2), lo = f6.scenarios.map(s => s.low), lg = g6.scenarios.map(s => s.low); ok(f6.scenarios[0].ann <= f6.scenarios[1].ann && Math.min(...lo) === lo[0] && f6.state === "price_high" && f6.size === null && g6.state === "in_range" && Math.min(...lg) === lg[0] && g6.size.model_loss === lg[0] && Math.abs(g6.size.max_weight - Math.min(.05, .02 / Math.max(.5, -lg[0]))) < 1e-9, "sales falling 20%: the severe case is never kinder than the bear case, and the size is set by the worst of the four, never under 50% (Q06, F01)");
  let bad = 0; for (let g = -20; g <= 20; g++) for (const m of [1, 5, 10, 20, 40, 100]) { const s = D.scenarios(g / 100, .1, m, .09, D.DEFAULTS).map(x => D.path(m, 1, 10, .1, 0, x, .001).at(-1).ann); if (s.some((v, i) => i && v < s[i - 1] - 1e-9)) bad++; } ok(bad === 0, "246 starting points: severe ≤ bear ≤ base ≤ bull");
  const st = s => run({}, { settings: s }); ok(st({ years: 5.0 }).price && [{ g_floor: .6 }, { old_margin: -.8 }, { debt_max: -1 }, { req_lo: .09 }, { cap: true }].every(s => st(s).state === "none") && /check req_lo/.test(st({ req_lo: .09 }).reasons.join()), "limits: out of range, of the wrong kind or with a name that does not exist stop the file and are named (Q09)");
  const p1 = run({}, { price_date: "2026-12-26" }); ok(p1.price && p1.size === null && /a day after the run/.test(why(p1)), "a price dated a day after the run gives no size (Q10)");
  ok(run({}, { filing_flags: null, filings_open: true }).size === null && run({}, { filing_flags: null }).size, "late-filing check possible and not done: no size; not possible (Europe): a printed gap");
  const LT = RT.routes.find(r => r.key === "lenders").tickers[0]; ok(D.route(RT, LT, "Industrials", "Machinery").key === "lenders" && D.route(RT, LT, "Industrials", "Machinery", false).key !== "lenders", "marked as not a lender: its ticker does not make it one (F19)");
  // coins
  const { cycleReading, phaseSeries } = await import(P("scripts/crypto-cycle.mjs")), C = ["date", "PriceUSD", "CapMVRVCur", "AdrActCnt"], rows = (n, f) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2021, 0, 1) + i * 864e5).toISOString().slice(0, 10), 100, f(i, n), 1]);
  for (const n of [731, 1461]) { const one = cycleReading(rows(n, (i, k) => i === k - 1 ? 1.3 : null), C); if (one.phase != null || one.mvrv_pct_4y != null) bad++; } ok(bad === 0, "a coin with a single known ratio gets no phase and no rank, whatever its age (Q07)");
  const z = [0, -1].map(v => cycleReading(rows(800, (i, k) => i === k - 1 ? v : 1.5), C)); ok(z.every(r => r.realized_price == null && r.phase == null) && cycleReading(rows(800, () => 1.5), C).phase === "bear", "a ratio of zero or less is a wrong figure: no average cost, no phase (Q08)");
  ok(/stop:st!=null\?\(g=>g&&\(/.test(IX) && /with the worst or best valuation/.test(IX), "page: a flat price gives no stop and no error (Q02); a fund without its valuation prints the possible range of its score (F37)");
  const mod = fs.readFileSync(P("scripts/sec-bulk.mjs"), "utf8"); ok(/if \(c && !want\.has\(c\)\) want\.set/.test(mod), "SEC job: a file already on the site is refreshed even when its company left the watchlist");
}

section("coin phases and alert texts (22 Dec 2026, clean-up audit)");
{
  const { phaseSeries } = await import(P("scripts/crypto-cycle.mjs")), c = { PriceUSD: 0, CapMVRVCur: 1 };
  // 1,000 days: MVRV falls slowly from 3 to 1.5 while the price stays level, then one last day decides
  const ph = (m, p) => phaseSeries([...Array.from({ length: 1000 }, (_, i) => [100, 3 - 1.5 * i / 999]), [p, m]], c).at(-1);
  ok(ph(.99, 90) === "accumulation" && ph(1.4, 90) === "bear" && ph(1.4, 110) === "bull" && ph(3.2, 110) === "distribution", "phase: accumulation only at MVRV 1 or less; else top tenth, then above or below the 200-day average");
  // steady phase (27 Dec 2026): Bitcoin at MVRV 1.009 for one day sent two alerts in two days
  const { steadyPhase, daysOutside, cycleReading } = await import(P("scripts/crypto-cycle.mjs")), A = "accumulation", B = "bear", rep = (x, n) => Array(n).fill(x), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(steadyPhase([...rep(A, 3), B, A, ...rep(B, 6), A]), rep(A, 12)) && same(steadyPhase([A, ...rep(B, 7)]), [...rep(A, 7), B]) && same(steadyPhase([A, ...rep(B, 3), null, ...rep(B, 4)]), [...rep(A, 4), null, ...rep(A, 3), B]) && daysOutside([A, B, null, B], A) === 2 && daysOutside([B, A], A) === 0,
    "steady phase: it changes on the 7th day in a row outside the old one, never before; a day without a reading is not counted");
  const H = J("data/crypto-history.json").assets.btc, at = d => cycleReading(H.rows.filter(r => r[0] <= d), H.columns), d24 = at("2026-12-24"), d25 = at("2026-12-25"), d26 = at("2026-12-26");
  ok([d24, d25, d26].every(r => r.phase === A && r.phase_age.since === "2026-12-04") && d25.phase_today === B && d25.days_outside === 1 && d25.mvrv > 1 && d26.days_outside === 0, "Bitcoin 24 to 26/12/2026: one day at MVRV 1.009 stays accumulation, same start date, no alert");
  { const w = H.rows.filter(r => r[0] >= "2026-12-20" && r[0] <= "2026-12-26").map(r => r[H.columns.indexOf("CapMVRVCur")]), hole = H.rows.filter(r => r[0] <= "2026-12-26").map(r => r[0] === "2026-12-23" ? r.map((v, i) => i === H.columns.indexOf("CapMVRVCur") ? null : v) : r);
    ok(w.length === 7 && d26.mvrv_7d === .965 && Math.abs(w.reduce((a, v) => a + v, 0) / 7 - .965) < 5e-4 && cycleReading(hole, H.columns).mvrv_7d === null, "weekly MVRV: average of 20 to 26/12/2026 = 0.965 (0.930, 0.905, 0.969, 0.951, 0.995, 1.009, 0.997); a missing day leaves it empty"); }
  ok(at("2026-12-09").phase === B && at("2026-12-10").phase === A && at("2026-12-10").phase_age.since === "2026-12-04", "Bitcoin 12/2026: the new phase counts from the 7th day (10/12) and is dated from its first (04/12)");
  const T = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "sg-al-")), m0 = J("data/market.json"); fs.mkdirSync(path.join(T, "scripts")); fs.mkdirSync(path.join(T, "data")); fs.copyFileSync(P("scripts/phase-alert.mjs"), path.join(T, "scripts/phase-alert.mjs"));
  const text = p => { fs.writeFileSync(path.join(T, "data/market.json"), JSON.stringify({ ...m0, phase: p, phase_label: p })); fs.writeFileSync(path.join(T, "data/alert-state.json"), JSON.stringify({ fear: { phase: "x", label: "x" } })); execFileSync("node", [path.join(T, "scripts/phase-alert.mjs"), "fear"], { stdio: "pipe" }); const D = path.join(T, "alerts"); return fs.readdirSync(D).map(f => fs.readFileSync(path.join(D, f), "utf8")).join("\n"); };
  let t = {}; try { t = { fading: text("fading"), early: text("early"), fading_unconfirmed: text("fading_unconfirmed") }; } catch (x) { t.e = x.message; } fs.rmSync(T, { recursive: true, force: true });
  ok(/🟢/.test(t.fading) && !/🔴/.test(t.fading) && /🔴/.test(t.early) && !/🟢/.test(t.early) && /🟡/.test(t.fading_unconfirmed) && /not investment advice/.test(t.fading) && !/\b(wait for|partial entries|before entering|entry|buying|building)\b/i.test(Object.values(t).join(" ")), "fear alert: history only, no instruction; green only when fading fear is confirmed, red in early fear, amber when unconfirmed" + (t.e ? ": " + t.e : ""));
}

section("Independent audit of 25 Dec 2026: forward test, first published figures, lease debt, dated rates");
{
  const SS = await import(P("scripts/sec-statements.mjs")), ES = await import(P("scripts/esef-statements.mjs")), RA = await import(P("scripts/rates.mjs")), FP = await import(P("scripts/forward_prices.mjs"));
  const y = (val, filed, yr = 2023) => ({ start: `${yr}-01-01`, end: `${yr}-12-31`, val, filed, form: "10-K" }), u = l => ({ units: { USD: l } }), qf = (end, start, val, filed) => ({ start, end, val, filed, form: "10-Q" });
  const cf = { facts: { "us-gaap": { Assets: u([{ end: "2022-12-31", val: 900, filed: "2023-02-10", form: "10-K" }, { end: "2023-12-31", val: 950, filed: "2024-02-10", form: "10-K" }]),
    Revenues: u([y(1200, "2023-02-10", 2022), y(1100, "2023-08-01", 2022), y(1300, "2024-02-10", 2023), qf("2023-06-30", "2023-04-01", 300, "2023-08-05")]), NetIncomeLoss: u([y(120, "2023-02-10", 2022), y(60, "2023-08-01", 2022), y(130, "2024-02-10", 2023), y(55, "2024-02-15", 2022), qf("2023-06-30", "2023-04-01", 100, "2023-08-05"), qf("2023-06-30", "2023-04-01", 20, "2024-03-20")]) } } };
  const st = SS.withHistory(cf, "T"), r22 = st.income.annualReports.find(r => r.fiscalDateEnding === "2022-12-31"), q2 = st.income.quarterlyReports.find(r => r.fiscalDateEnding === "2023-06-30");
  const at = (r, day) => (r.history || []).slice().reverse().reduce((o, h) => h.before > day ? { ...o, ...h.v } : o, { ...r });
  ok(+at(r22, "2023-06-01").netIncome === 120 && +at(r22, "2023-06-01").totalRevenue === 1200 && +at(r22, "2023-09-01").netIncome === 60 && +at(r22, "2024-01-10").totalRevenue === 1100 && +at(r22, "2024-06-01").netIncome === 55, "a year corrected twice reads right on every date (F26)", JSON.stringify(r22.history));
  ok(q2 && +q2.netIncome === 20 && +at(q2, "2023-10-01").netIncome === 100 && +at(q2, "2024-04-01").netIncome === 20 && !st.income.annualReports.find(r => r.fiscalDateEnding === "2023-12-31").history && st.history_from === "2023-02-10", "a corrected quarter reads right too; a year never corrected has no history", JSON.stringify(q2));
  const lg = [], e = ES.mergeFilings([{ rows: new Map([["2025-12-31", { rev: 100, ni: 5, lcur: 7, lnc: 33 }], ["2024-12-31", { rev: 90, ni: 5, lcur: 7 }]]) }], lg);
  ok(e.find(r => r.end === "2025-12-31").leasedebt === 40 && e.find(r => r.end === "2024-12-31").leasedebt === undefined && !("lcur" in e[0]), "ESEF: lease debt = current + non-current, never one part alone (F15)");
  const get = async id => ({ DGS10: new Map([["2026-12-23", 4.9]]), IRLTLT01DEM156N: new Map([["2026-11-01", 3.1]]), DEXUSEU: new Map([["2026-12-17", 1.1], ["2026-12-18", 1.2]]), DEXSZUS: new Map([["2026-12-17", .8]]), DEXUSUK: new Map([["2026-12-17", 1.32], ["2026-12-18", 1.31]]) })[id] || null;
  const { out } = await RA.build(get, { y10: { USD: { v: 5, date: "2026-12-22" }, GBP: { v: 5, date: "2026-11-30" } } });
  ok(out.y10.USD.v === 4.9 && out.y10.EUR.date === "2026-11-30" && out.y10.GBP.v === 5 && out.fx.date === "2026-12-17" && Math.abs(out.fx.per_eur.CHF - .88) < 1e-9 && Math.abs(out.fx.per_eur.GBP - 1.1 / 1.32) < 1e-6, "rates: a month is dated by its last day, currencies all of one day, a failed series keeps its old date (F04, F25)");
  { const t = RA.ecbTable("<Cube time='2026-12-24'>" + ["USD", "PLN", "HKD", "AUD", "CHF", "GBP", "SEK", "NOK", "DKK", "CAD", "JPY"].map((c, i) => `<Cube currency='${c}' rate='${i + 1.5}'/>`).join("")), o2 = (await RA.build(get, {}, t)).out.fx, o3 = (await RA.build(async () => null, { fx: o2 }, null)).out.fx;
    ok(t.date === "2026-12-24" && t.per_eur.PLN === 2.5 && o2.date === "2026-12-17" && o2.more.date === "2026-12-24" && o2.more.per_eur.PLN === 2.5 && !("USD" in o2.more.per_eur) && o3.more.date === "2026-12-24" && RA.ecbTable("<html>error</html>") === null, "rates: the ECB table fills only the currencies the Federal Reserve lacks, with its own date"); }
  const D = J("data/rates.json"); ok(["USD", "EUR", "CHF", "GBP", "SEK", "NOK", "DKK", "PLN", "CAD", "JPY"].every(c => D.y10[c] && D.y10[c].v > -3 && /^\d{4}-\d\d-\d\d$/.test(D.y10[c].date) && /^https:/.test(D.y10[c].source)), "data/rates.json: ten currencies, each dated and sourced");
  const m = FP.merge({ "2026-12-07": 100, "2026-12-14": 100 }, { "2026-12-07": 10, "2026-12-14": 10, "2026-12-21": 11 }), k = FP.merge({ "2026-12-14": 100 }, { "2026-12-14": 101, "2026-12-21": 99 });
  ok(m.split === .1 && m.w["2026-12-07"] === 10 && k.split === null && k.w["2026-12-14"] === 100, "forward prices: a split rescales the past, a small correction never rewrites a saved week");
  const py = code => { try { return execFileSync("python3", ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(P("scripts"))})\nimport forward_test as F\n${code}`], { encoding: "utf8" }).trim(); } catch (x) { return "ERR " + String(x.stderr || x.message).slice(-300); } };
  ok(py("print(round(F.sign_flip_p([.02]*8),4), round(F.sign_flip_p([.02,-.02]*4),2))") === "0.0078 1.0", "forward test: exact sign test on whole periods");
  ok(py("import datetime as dt\nd=[(dt.date(2027,1,1)+dt.timedelta(weeks=k)).isoformat() for k in range(156)]\nb=F.pick_blocks(d,13)\nprint(len(b),min((dt.date.fromisoformat(y)-dt.date.fromisoformat(x)).days for x,y in zip(b,b[1:])))") === "12 91", "forward test: 156 weekly runs give 12 periods of 13 weeks that do not overlap");
  const fa = +py("import io,contextlib\nwith contextlib.redirect_stdout(io.StringIO()): r=F.cmd_check(1000)\nprint(r)"); ok(fa >= .03 && fa <= .07, "forward test: 3 to 7% false alarms at 5% when there is nothing to find (F03)", String(fa));
  ok(py("g=dict(primary=True,look='first look',ic=.05,p=.0078,p_labels=.005)\nprint(F.verdict(g,{'ic':.1},{'ic':.05}),F.verdict({**g,'ic':-.05},{'ic':.1},{'ic':.05}),F.verdict({**g,'p_labels':.2},{'ic':.1},{'ic':.05}),F.verdict(g,{'ic':.04},{'ic':.05}))") === "True False False False", "forward test: every condition of the rule can refuse");
  // the rule is read on the first 8 and the first 12 periods only; a company that leaves the market keeps its last price
  const rows = n => `rows=[]\nimport datetime as dt\nfor b in range(${n}):\n  d=(dt.date(2027,1,8)+dt.timedelta(weeks=13*b)).isoformat()\n  for i in range(60): rows.append(dict(run=d,sym=f"S{i}",sector="A" if i%2 else "B",state="below" if i<20 else "price_high" if i<40 else "in_range",exp=.1-i/1000,oey=.05+(i*7%60)/1000,r13=(.03 if i<20 else 0)*(1 if b<12 else -9)+(i%5)/500+(b%3)/100,r52=None))\n`;
  ok(py(rows(12) + "a=F.u_tests(rows)[0]\n" + rows(16) + "b=F.u_tests(rows)[0]\nprint(a['blocks'],b['blocks'],b['finished'],a['ic']==b['ic'],a['p']==b['p'],a['look'],a['passed']==b['passed'])") === "12 12 16 True True final True", "forward test: after 12 periods the answer never changes", py(rows(12) + "print(F.u_tests(rows)[0])"));
  ok(py(rows(12).replace("1 if b<12", "1 if b<8").replace("else -9", "else -1.2") + "a=F.u_tests(rows)[0]\nprint(a['look'],a['passed_first_look'],a['passed'],a['p']<.045)") === "final True True False", "forward test: a pass at the first look stands", py(rows(12).replace("1 if b<12", "1 if b<8").replace("else -9", "else -1.2") + "print(F.u_tests(rows)[0])"));
  ok(py(rows(9) + "a=F.u_tests(rows)[0]\nprint(a['blocks'],a['finished'],a['look'])") === "8 9 first look", "forward test: the first look reads 8 periods, not 9");
  ok(py(rows(4) + "import random\nfor r in rows:\n  if r['sym']=='S59': r['state']='close'\na=F.u_tests(rows)\nfor k in range(4):\n  for i in range(30): rows.append(dict(run=sorted({r['run'] for r in rows})[k],sym=f'X{i}',sector='A',state='none',exp=None,oey=.2+i/100,r13=i/10,r52=None))\nb=F.u_tests(rows)\nprint(a[2]['ic']==b[2]['ic'],a[1]['ic']==b[1]['ic'],'close' in F.SAFE)") === "True True True", "forward test: the base case and the owner-earnings yield are ranked on the same companies");
  const L = J("data/forward/universe-list.json").stocks; ok(L.length === 200 && new Set(L.map(x => x.cik)).size === 200 && L.every(x => fs.existsSync(P(`data/edgar/facts/CIK${x.cik}.json`))), "forward test: 200 different companies, each with saved SEC accounts");
}

section("Faults found by the past-years test (26 Dec 2026)");
{
  const { toStatements, decisionRows } = await import(P("scripts/sec-statements.mjs")), FP = await import(P("scripts/forward_prices.mjs")), IX = fs.readFileSync(P("index.html"), "utf8");
  // sales under the tag most goods companies used until 2018 (Coca-Cola, Johnson & Johnson), then the present tag
  const y = (c, l) => [c, { units: { USD: l.map(([e, v]) => ({ start: `${e}-01-01`, end: `${e}-12-31`, val: v, form: "10-K", filed: `${e + 1}-02-20` })) } }];
  const cf = { facts: { "us-gaap": Object.fromEntries([y("SalesRevenueGoodsNet", [[2015, 900], [2016, 950], [2017, 1000]]), y("RevenueFromContractWithCustomerExcludingAssessedTax", [[2017, 1000], [2018, 1100]]), y("NetIncomeLoss", [[2015, 90], [2016, 95], [2017, 100], [2018, 110]]), y("Assets", [[2018, 5000]])]) } };
  ok(JSON.stringify(decisionRows(toStatements(cf, "")).annual.map(r => r.rev)) === "[900,950,1000,1100]", "SEC sales: the tag used until 2018 fills the older years when both agree in a shared year");
  // spin-offs listed as splits
  const i = IX.indexOf("function realSplit("), rs = new Function(IX.slice(i, IX.indexOf("\n", i)) + ";return realSplit")();
  ok([2, 4, 1.5, .1, 1.1, .05, 7, 20, 1.25, 2.002, 50, .0333333333].every(rs) && ![1.196, 1.241, 1.272, 1.841, 2.376, 1.057, 1.0027455, 0, NaN].some(rs), "a spin-off that Yahoo lists as a split (3M 1196:1000) creates no share; real splits and bonus shares stay");
  const sp = FP.merge({ "2026-12-07": 100, "2026-12-14": 100 }, { "2026-12-07": 54.32, "2026-12-14": 54.32, "2026-12-21": 55 }); ok(sp.split === null && sp.w["2026-12-07"] === 54.32, "forward prices: a large spin-off rescales the saved prices but not the share count");
  // share count of the forward test
  const py = code => { try { return execFileSync("python3", ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(P("scripts"))})\nimport forward_test as F\n${code}`], { encoding: "utf8" }).trim(); } catch (x) { return String(x.message).slice(-300); } };
  const A = "a=[dict(end='2025-12-31',ni=1000e6,eps=2.0,dsh=500e6,shares=495e6)]\n";
  ok(py(A + "print(F.u_count(a,None,[('2026-10-20',490e6)],[],'2026-12-26')[1])") === "490000000.0", "forward test: the cover of the newest filing is the share count");
  ok(py(A + "print(round(F.u_count(a,dict(end='2026-09-30',dsh=500.0),[('2026-10-20',490.0)],[],'2026-12-26')[1]))") === "490000000", "forward test: a count filed in millions is put back on its scale (McDonald's)");
  ok(py(A + "print(round(F.u_count(a,dict(end='2026-09-30',dsh=500e6),[('2010-01-27',117e6)],[],'2026-12-26')[1]))") === "500000000", "forward test: a cover count years older than the accounts is not used (Visa, Ares)");
  ok(py(A + "c=lambda v,e:round(F.u_count(a,dict(end='2026-09-30',dsh=500e6),[(e,v)],[('2026-11-02',4)],'2026-12-26')[1])\nprint(c(1960e6,'2026-10-20'),c(490e6,'2026-10-20'))") === "1960000000 1960000000", "forward test: a split counts once, whether the cover is before or after it");
  ok(py("print(F.u_count([dict(end='2025-12-31',ni=5e6)],None,[('2019-04-29',103e6)],[],'2026-12-26'))") === "(None, None)", "forward test: no usable count stays missing");
}

section("today against its own past (27 Dec 2026)");
{
  const V = createRequire(import.meta.url)(P("view.js")), { histRows } = await import(P("scripts/sec-statements.mjs")), iso = t => new Date(t).toISOString().slice(0, 10), day = "2026-12-24", T0 = Date.parse(day);
  /* 261 weeks: price 100 for 209 weeks, then 150 for the last 52. One report, profit 5 a share, 10 shares, sales 500, free cash 50, core profit 90, net debt 80, equity 250.
     By hand at 100: P/E 20, P/S 2, P/FCF 20, EV/EBITDA (1000 + 80) / 90 = 12, yield 5%; at 150: 30, 3, 30, (1500 + 80) / 90 = 17.56, yield 3.33% */
  const wk = Array.from({ length: 261 }, (_, i) => [iso(T0 - (260 - i) * 7 * 864e5), i < 209 ? 100 : 150]), rep = (f, e, o = {}) => ({ f, e, eps: 5, rev: 500, fcf: 50, eb: 90, nd: 80, eq: 250, sh: 10, ...o });
  const H = Array.from({ length: 21 }, (_, i) => rep(iso(T0 - (1820 - i * 91) * 864e5 - 30 * 864e5), iso(T0 - (1820 - i * 91) * 864e5 - 60 * 864e5))), vals = { pe: 30, ps: 3, pfcf: 30, evEbitda: 17.5556, fcfY: 3.3333, pb: 6 };
  const o = V.past({ hist: H, wk, price: 150, day, vals }), c = (r, k) => r[k] && r[k].p.map(x => x[1]).join(" ");
  ok(c(o, "pe") === "30.0× 20.0× +50%" && c(o, "ps") === "3.0× 2.0× +50%" && c(o, "evEbitda") === "17.6× 12.0× +46%" && c(o, "fcfY") === "3.3% 5.0% −1.7 pt" && !o.pb, "multiples: last year, 5 years and the gap as worked out by hand; a yield in points; P/B only for banks and insurers");
  ok(c(V.past({ hist: H, wk, price: 150, day, vals, fin: true }), "pb") === "6.0× 4.0× +50%" && !V.past({ hist: H, wk, price: 150, day, vals, fin: true }).ps, "a bank or insurer: P/E and P/B only");
  /* a 2-for-1 split after the tenth report: prices are on today's basis, the older reports are as filed (10 a share, 5 shares) */
  const cut = iso(Date.parse(H[9].f) + 5 * 864e5), HS = H.map((r, i) => i < 10 ? { ...r, eps: 10, sh: 5 } : r), s = V.past({ hist: HS, splits: [{ date: cut, ratio: 2 }], wk, price: 150, day, vals });
  ok(c(s, "pe") === c(o, "pe") && c(s, "ps") === c(o, "ps"), "a share split changes nothing");
  ok(!V.past({ hist: H, wk, price: 150, day, vals: { pe: 40 } }).pe, "a figure more than 10% away from the one on the page is left out (another share class, another currency)");
  const L2 = V.past({ hist: H.map((r, i) => i < 8 ? { ...r, eps: -1 } : r), wk, price: 150, day, vals: { pe: 30 } }), S2 = V.past({ hist: H, wk: wk.slice(-60), price: 150, day, vals: { pe: 30 } });
  ok(c(L2, "pe") === "30.0× ∅ ∅" && c(S2, "pe") === "30.0× ∅ ∅" && !V.past({ hist: H, wk: wk.slice(-20), price: 150, day, vals: { pe: 30 } }).pe, "two years of losses, or too few weeks: no 5-year level, never a guess");
  /* profit doubles in the last report, filed 10 days ago: only the weeks after the filing use it */
  const N = [...H, rep(iso(T0 - 10 * 864e5), iso(T0 - 85 * 864e5), { eps: 10 })]; ok(c(V.past({ hist: N, wk, price: 150, day, vals: { pe: 15 } }), "pe") === "30.0× 20.0× −25%", "each week uses the accounts published by then");
  const Y = [2021, 2022, 2023, 2024, 2025].map((y, i) => ({ end: `${y}-12-31`, rev: 1000, gross: 400 + i * 10, op: [100, 120, 110, 200, 130][i], ni: 80, ocf: 90, capex: 40, dep: 20, pretax: 100, tax: 25, debt: 300, cash: 100, equity: 300 })), y = V.past({ annual: Y, vals: { gross: 45, op: 15, roic: 20, de: 120, ndEbitda: 2 }, day });
  /* by hand: gross 42.0 (middle of 40 to 44), op 12.0; ROIC = op × 0.75 / 500, middle of the four years with a year before (18, 16.5, 30, 19.5) = 18.75; debt / equity 100%; net debt 200 over op + 20: 1.67, 1.43, 1.54, 0.91, 1.33 → 1.43 */
  ok(c(y, "gross") === " 42.0% +3.0 pt" && c(y, "op") === " 12.0% +3.0 pt" && y.roic.m5 === 18.75 && c(y, "de") === " 100% +20 pt" && c(y, "ndEbitda") === " 1.4× +0.6×", "margins, return on capital and debt against the middle of the last 5 years");
  const y4 = V.past({ hist: null, annual: Y.map((r, i) => ({ ...r, eps: 5, dsh: i < 4 ? 5 : 10, filed: `${2022 + i}-03-01`, ...(i < 4 ? { eps: 10 } : {}) })), splits: [{ date: "2025-06-10", ratio: 2 }], wk, price: 150, day, vals: { pe: 30 } }); ok(y4.pe && y4.pe.m5 === 20 && /yearly accounts/.test(y4.pe.x), "without the quarterly history the yearly accounts are used, and the explanation says so; a split inside them is seen in the share count");
  /* the job: a year corrected later is seen only from the day of the correction; an identical second filing adds no row */
  const u = (n, l, unit = "USD") => ({ [n]: { units: { [unit]: l.map(([start, end, val, filed, form = "10-K"]) => ({ ...(start ? { start } : {}), end, val, filed, form })) } } }), yr = (y2, v, f) => [`${y2}-01-01`, `${y2}-12-31`, v, f];
  const cf = { facts: { "us-gaap": { ...u("Revenues", [yr(2023, 1000, "2024-02-20"), yr(2024, 1100, "2025-02-20"), yr(2024, 1050, "2025-08-01")]), ...u("NetIncomeLoss", [yr(2023, 100, "2024-02-20"), yr(2024, 120, "2025-02-20")]), ...u("NetCashProvidedByUsedInOperatingActivities", [yr(2023, 150, "2024-02-20"), yr(2024, 170, "2025-02-20")]), ...u("PaymentsToAcquirePropertyPlantAndEquipment", [yr(2023, 50, "2024-02-20"), yr(2024, 60, "2025-02-20")]),
    ...u("WeightedAverageNumberOfDilutedSharesOutstanding", [yr(2023, 50, "2024-02-20"), yr(2024, 48, "2025-02-20")], "shares"), ...u("StockholdersEquity", [[null, "2023-12-31", 700, "2024-02-20"], [null, "2024-12-31", 800, "2025-02-20"]]) } } };
  const R = histRows(cf, new Date("2026-12-27")); ok(R.map(r => `${r.f} ${r.rev} ${r.fcf} ${r.eps} ${r.eq}`).join() === "2024-02-20 1000 100 2 700,2025-02-20 1100 110 2.5 800,2025-08-01 1050 110 2.5 800", "SEC job: one row per report with the figures known that day");
  const { runPage, fixture } = await import("./page.mjs"), F = fixture(), g = await runPage({ html: fs.readFileSync(P("index.html"), "utf8"), symbols: [], answers: F.answers, now: F.now, open: "AAPL" }), sc = g.drawn.at(-1).find(x => x[0] === "scores")[2], rows = sc.tiles.flatMap(t => t.rows || []), pr = rows.filter(r => r.p);
  ok(pr.some(r => r.k === "pe") && pr.some(r => r.k === "op") && pr.every(r => r.p.length === 3), `StockGlass: ${pr.length} indexes of Apple carry their past (${pr.map(r => r.k).join(", ")})`);
  const v0 = V.indicator({ k: "pe", d: "30.0×", v: 30, sc: 5, past: o.pe }), v1 = V.indicator({ k: "pe", d: "30.0×", v: 30, sc: 5 }); ok(v0.c === v1.c && v0.v === v1.v && v0.p && !v1.p, "the past changes neither the value nor the colour of an index");
}

section("steady loading: one layout from the first moment");
{
  const { runPage, fixture } = await import("./page.mjs"), F = fixture(), IX = fs.readFileSync(P("index.html"), "utf8"), ids = L => L.map(x => x[0]).join(" "), id = L => (L.find(x => x[0] === "id") || [, , {}])[2].identity || "", word = L => (/class="wait"[^>]*><b>([^<]*)/.exec(id(L)) || [, ""])[1];
  const visit = (open, o = {}) => runPage({ html: IX, symbols: [], answers: F.answers, now: F.now, open, ...o }), card = (L, k) => (L.find(x => x[0] === k) || [])[2], cells = L => (card(L, "both") || { rows: [] }).rows.map(r => r.v).join("|");
  const one = await visit("AAPL"), end = one.drawn.at(-1), wait = one.drawn.filter(L => word(L)), seen = L => L.filter(x => x[2]).map(x => x[0]).filter(k => k !== "btc" && k !== "market").join(" ");
  ok(wait.length && wait.every(L => word(L) === "Loading…" && seen(L) === seen(end) && /200-week average/.test(id(L)) && !/\d/.test(cells(L))), `first visit: the same cards in the same order from the first drawing (${ids(end)}), with empty places and no half-computed score`);
  ok(wait.every(L => ["both", "scores", "dec", "next", "src"].every(k => card(L, k).t === card(end, k).t) && card(L, "scores").tiles.map(t => t.n).join() === card(end, "scores").tiles.map(t => t.n).join()), "the empty places carry the titles and the tiles of the final page");
  ok(!word(end) && /\d/.test(cells(end)), "the finished page has its figures and no waiting word");
  const two = await visit("AAPL", { store: one.store }), first = two.drawn[0];
  const bare = L => id(L).replace(/<div class="v-chips">.*?<\/div>/, "");   // without the row of the watchlist button, which holds the waiting word
  ok(word(first) === "Updating…" && cells(first) === cells(end) && bare(first) === bare(end), "second visit: the last finished page at once, marked \"Updating…\" with the time it was made");
  ok(!one.store.get("sg2_page_AAPL").match(/\blive \d\d:\d\d/), "a saved page never says \"live\"");
  const A = Object.fromEntries(Object.entries(F.answers).filter(([k]) => /^data\//.test(k) && !/AAPL|CIK/.test(k))), st = new Map([...one.store].filter(([k]) => !k.startsWith("sg_"))), off = await visit("AAPL", { store: st, answers: A });
  ok(off.stale && word(off.drawn.at(-1)) === "Not updated" && cells(off.drawn.at(-1)) === cells(end), "no source answers: the saved page stays, marked \"Not updated\"");
  const old = new Map([...one.store].map(([k, v]) => [k, k === "sg2_page_AAPL" ? v.replace(/"id":"[^"]*"/, '"id":"older"') : v])), up = await visit("AAPL", { store: old });
  ok(word(up.drawn[0]) === "Loading…", "a page saved by an older version of the site is never drawn");
}

section("copies of shared rules");
{
  const i = process.argv.indexOf("--skill"), skill = i > 0 ? path.resolve(process.argv[i + 1]) : null;
  const pr = checkCopies({ skill, log: l => console.log(l) });
  pr.forEach(p => fails.push(p));
}

console.log(`\n${fails.length ? `${fails.length} FAILED:\n  - ` + fails.join("\n  - ") : "ALL PASSED"}`);
process.exit(fails.length ? 1 : 0);
