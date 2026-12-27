// SEC data for the page, saved as static files (11 Dec 2026). SEC refuses Cloudflare Workers and Vercel ("Request Rate Threshold
// Exceeded", shared cloud addresses), so the page cannot read SEC live. This job reads SEC's nightly bulk file once and saves, for
// every company the page is likely to open, the same trimmed companyfacts answer the page used to get live:
//   data/edgar/tickers.json              ticker → CIK for every SEC filer (from www.sec.gov/files/company_tickers.json)
//   data/edgar/facts/CIK##########.json  the XBRL concepts index.html reads (SM / IM lists, own-namespace revenue, share count, RPO),
//                                        annual reports only (10-K, 20-F, 40-F; share count and RPO from any form), one point per period, last 11 years
//   data/edgar/sub/CIK##########.json    filing list for the filing check (watchlist companies only; data.sec.gov/submissions)
//   data/edgar/index.json                when, from which bulk file, how many companies
// Companies: every watchlist SEC filer (SEC_ALIAS included) + data/universe/us.txt (S&P 500 + 400). The page reads these files
// first and only then tries SEC live.
// Sources (public domain, US government): https://www.sec.gov/Archives/edgar/daily-index/xbrl/companyfacts.zip (rebuilt nightly,
// ~03:00 New York), data.sec.gov submissions. Fair access: "name + e-mail" User-Agent (secret SEC_UA), one request at a time,
// well under 10 per second. A file is written only when its content changed, so the repository grows only with new filings.
// Usage: node scripts/sec-bulk.mjs <companyfacts.zip | directory of CIK*.json> [--no-sub]
//        node scripts/sec-bulk.mjs --sub-only     (filing lists only, when the bulk file could not be downloaded)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fetchText, sleep } from "./lib/net.mjs";
import { secTicker, toStatements, decisionRows, histRows } from "./sec-statements.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "edgar");
const SEC_UA = process.env.SEC_UA || "StockGlass personal research wassim96-dot@users.noreply.github.com";
const KEEP_YEARS = 11;   // the page shows the last 9 fiscal years
const ANNUAL = new Set(["10-K", "10-K/A", "10-KT", "20-F", "20-F/A", "40-F", "40-F/A"]);
const UNITS = new Set(["USD", "USD/shares", "shares"]);
const SUB_FORMS = /^(10-Q|10-K|20-F|40-F|NT 10-Q|NT 10-K|NT 20-F|8-K)(\/A)?$/;
const STD_NS = new Set(["us-gaap", "ifrs-full", "dei", "srt", "invest"]);
const OWN_REV = /^(Total)?(Net)?(Sales|Revenues?)(ToThirdParties)?(FromContinuingOperations)?$/;   // same rule as index.html ownRev

// The concept lists come from index.html itself (const SM / const IM), so the saved files always hold what the page reads.
export function pageConcepts(html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")) {
  const grab = name => { const m = html.match(new RegExp(`^const ${name}=\\{.*\\};?$`, "m")); if (!m) throw Error(`index.html: const ${name} not found`);
    return vm.runInNewContext(`(${m[0].replace(new RegExp(`^const ${name}=`), "").replace(/;$/, "")})`); };
  const flat = o => new Set(Object.values(o).flat());
  const us = flat(grab("SM")); us.add("RevenueRemainingPerformanceObligation");
  return { "us-gaap": us, "ifrs-full": flat(grab("IM")), dei: new Set(["EntityCommonStockSharesOutstanding"]) };
}

// full companyfacts JSON → the trimmed answer the page reads (same shape as SEC's: { cik, entityName, facts: {ns: {concept: {units}}} })
export function trimForPage(j, C, now = new Date()) {
  const since = `${now.getUTCFullYear() - KEEP_YEARS}-01-01`, facts = {};
  for (const [ns, concepts] of Object.entries((j && j.facts) || {})) {
    for (const [name, c] of Object.entries(concepts || {})) {
      const own = !STD_NS.has(ns) && OWN_REV.test(name);
      if (!(C[ns] && C[ns].has(name)) && !own) continue;
      const anyForm = ns === "dei" || name === "RevenueRemainingPerformanceObligation";
      const units = {};
      for (const [u, arr] of Object.entries((c && c.units) || {})) {
        if (!UNITS.has(u)) continue;
        // one point per period (the latest filing wins, as in the page's ser()); flows only as full years (340–390 days)
        const by = new Map();
        for (const e of arr || []) {
          if (!e || !e.end || e.end < since || e.val == null || !(anyForm || ANNUAL.has(e.form))) continue;
          if (e.start && !anyForm) { const d = (Date.parse(e.end) - Date.parse(e.start)) / 864e5; if (d < 340 || d > 390) continue; }
          const k = (e.start || "") + "|" + e.end, o = by.get(k);
          if (!o || (e.filed || "") >= (o.filed || "")) by.set(k, { ...(e.start ? { start: e.start } : {}), end: e.end, val: e.val, form: e.form, filed: e.filed });
        }
        let keep = [...by.values()].sort((a, b) => a.end < b.end ? -1 : a.end > b.end ? 1 : (a.filed || "") < (b.filed || "") ? -1 : 1);
        if (anyForm) keep = keep.sort((a, b) => (a.filed || "") < (b.filed || "") ? -1 : 1).slice(-8);   // the page needs the latest only
        if (keep.length) units[u] = keep;
      }
      if (Object.keys(units).length) (facts[ns] = facts[ns] || {})[name] = { units };
    }
  }
  /* sg_v 11 (27 Dec 2026): `hist` = the accounts as known after each report of the last 6 years (histRows). sg_v 10 (25 Dec 2026, independent audit F15): lease debt of IFRS filers. sg_v 9 (25 Dec 2026, audit F07): `nodebt` = the filing has no debt line the job knows. sg_v 8 (25 Dec 2026): debt of filers that tag their bonds alone as Borrowings (Novartis). sg_v 7 (23 Dec 2026): sales of the 12 months before (`ttm.rev_prev`). sg_v 6 (23 Dec 2026): write-downs, gains on businesses sold and discontinued businesses (`wd`, `gain`, `disc`) in `sg_d`. sg_v 5 (23 Dec 2026): 12-month sales also from a second tag that equals the chosen one in the latest year. sg_v 4 (22 Dec 2026, clean-up audit): the newest balance sheet also has assets, current assets, current liabilities and inventory; interest no longer
     falls back to IFRS finance costs. sg_v 3 (22 Dec 2026, audit P0-04/06): `sg_d` = annual rows, last 12 months and newest balance sheet for the decision file, with cash, interest,
     pay in shares, software and debt due; same concepts and same revenue rule as data/sec (the skill) */
  let sg_d = null; try { sg_d = decisionRows(toStatements(j, "")); if (!sg_d.annual.length) sg_d = null; } catch (e) { console.log(`CIK ${j.cik}: decision rows not built (${e.message})`); }
  let hist = []; try { hist = histRows(j, now); } catch (e) { console.log(`CIK ${j.cik}: past accounts not built (${e.message})`); }
  return { cik: j.cik, entityName: j.entityName, sg_v: 11, sg_d, ...(hist.length ? { hist } : {}), facts };   // sg_v 2 (18 Dec 2026): the copy carries the cost-of-revenue concepts (page: noGross)
}

// concepts that look like a field the latest rows lack (22 Dec 2026): data/edgar/gaps.json lists them, so a missing tag can be added by hand
const GAP = { capex: /^PaymentsTo(Acquire|Develop|Explore|Purchase).*(Property|Plant|Equipment|Productive|Oil|RealEstate|Capital|Software|Vessel|Aircraft|Mining|Land|Building)|CapitalExpenditure|PaymentsForCapital|^(Purchase|Acquisition|Addition|Expenditure|CashOutflow|Payments).*(Property|Plant|Intangible|Tangible|Fixed)/, cash: /^Cash|MarketableSecurities.*Current|ShortTermInvestments/,
  debt: /Debt|Notes|Borrowing|LineOfCredit|Loans.*Payable/, op: /OperatingIncome|OperatingProfit|IncomeLossFrom.*Before/, int: /Interest(Expense|Paid|AndDebt)/, dep: /Depreciation|Amorti[sz]ation/, sbc: /ShareBased|StockBased|StockCompensation|EquityCompensation/, ocf: /OperatingActivities/, rev: /Revenue|^Sales/ };
export function gapsOf(j, d) {
  const P = d && (d.ttm || d.annual.at(-1)), B = (d && d.balance) || {}, out = {}; if (!P) return null; const since = `${+P.end.slice(0, 4) - 1}`;
  for (const [f, rx] of Object.entries(GAP)) { if ((f === "cash" || f === "debt" ? B[f] : P[f]) != null) continue; const c = [];
    for (const [ns, o] of Object.entries(j.facts || {})) if (ns !== "dei") for (const [n, x] of Object.entries(o)) if (rx.test(n)) { const v = Object.values(x.units || {}).flat().filter(e => ANNUAL.has(e.form) && e.end >= since && e.val).at(-1); if (v) c.push([n, v.val]); }
    out[f] = c.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 7).map(x => x[0] + " " + x[1]); }
  if (d.securities_lost) { const c = [], end = (d.balance || {}).end;   // which tags carry the securities now
    for (const [ns, o] of Object.entries(j.facts || {})) if (ns !== "dei") for (const [n, x] of Object.entries(o)) if (/Securities|ShortTermInvest|CurrentInvest/.test(n)) { const v = Object.values(x.units || {}).flat().filter(e => !e.start && e.end === end && e.val).at(-1); if (v) c.push([n, v.val]); }
    out.securities_lost = ["last seen " + d.securities_lost, ...c.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 7).map(x => x[0] + " " + x[1])]; }
  return Object.keys(out).length ? out : null;
}

// submissions JSON → the filing-check fields, last 3 years, the forms the page looks at
export function trimSubs(j, now = new Date()) {
  const r = (j && j.filings && j.filings.recent) || {}, since = `${now.getUTCFullYear() - 3}-01-01`;
  const recent = { form: [], filingDate: [], reportDate: [], items: [], accessionNumber: [] };
  for (let i = 0; i < (r.form || []).length; i++) {
    if (!SUB_FORMS.test(r.form[i]) || (r.filingDate[i] || "") < since) continue;
    recent.form.push(r.form[i]); recent.filingDate.push(r.filingDate[i]); recent.reportDate.push((r.reportDate || [])[i] || "");
    recent.items.push((r.items || [])[i] || ""); recent.accessionNumber.push(r.accessionNumber[i]);
  }
  return { cik: j.cik, name: j.name, category: j.category, filings: { recent } };
}

// universe: watchlist SEC tickers + S&P 500 / 400 (Wikipedia's BRK.B → SEC's BRK-B)
export function universe(root = ROOT) {
  const out = new Set();
  const wl = fs.readFileSync(path.join(root, "watchlist.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]).filter(Boolean);
  const watch = new Set(); for (const s of wl) { const t = secTicker(s); if (t) { out.add(t); watch.add(t); } }
  try { for (const l of fs.readFileSync(path.join(root, "data", "universe", "us.txt"), "utf8").split("\n")) {
    if (!l || l.startsWith("#")) continue; const t = l.split("\t")[0].trim().toUpperCase().replace(/\./g, "-"); if (/^[A-Z][A-Z0-9-]*$/.test(t)) out.add(t); } } catch {}
  return { all: out, watch };
}

const writeIfChanged = (file, obj) => {
  const s = JSON.stringify(obj); let old = null; try { old = fs.readFileSync(file, "utf8"); } catch {}
  if (old === s) return false; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, s); return true;
};
async function secJSON(url) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetchText(url, { timeout: 60000, accept: "application/json", headers: { "user-agent": SEC_UA, "accept-encoding": "gzip, deflate" } });
      if (r.status === 404) return null;
      if (r.ok) return JSON.parse(r.text);
      if (r.status === 403) throw Error(`HTTP 403 (SEC refused this runner: ${r.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)})`);
      throw Error(`HTTP ${r.status}`);
    } catch (e) { if (k === 2 || /403/.test(e.message)) throw e; await sleep(2000 * (k + 1)); }
  }
}

// the CIK files we need, read from the zip (unzip extracts only those members) or from a directory of extracted files
function readFacts(src, ciks, tmp) {
  if (fs.statSync(src).isDirectory()) return name => { try { return JSON.parse(fs.readFileSync(path.join(src, name), "utf8")); } catch { return null; } };
  fs.mkdirSync(tmp, { recursive: true });
  const names = [...ciks].map(c => `CIK${c}.json`);
  for (let i = 0; i < names.length; i += 400) {   // in chunks, to keep the command line short
    const r = spawnSync("unzip", ["-o", "-qq", src, ...names.slice(i, i + 400), "-d", tmp], { encoding: "utf8" });
    if (r.status !== 0 && r.status !== 11) throw Error(`unzip failed (${r.status}): ${(r.stderr || "").slice(0, 300)}`);   // 11 = some names not in the zip
  }
  return name => { try { return JSON.parse(fs.readFileSync(path.join(tmp, name), "utf8")); } catch { return null; } };
}

async function main() {
  const args = process.argv.slice(2), subOnly = args.includes("--sub-only"), noSub = args.includes("--no-sub");
  const src = args.find(a => !a.startsWith("--"));
  if (!subOnly && (!src || !fs.existsSync(src))) throw Error("usage: node scripts/sec-bulk.mjs <companyfacts.zip | dir> [--no-sub] | --sub-only");
  fs.mkdirSync(OUT, { recursive: true });
  const ixPath = path.join(OUT, "index.json"); let ix = {}; try { ix = JSON.parse(fs.readFileSync(ixPath, "utf8")); } catch {}
  const U = universe();

  // ticker → CIK (one request; the saved map is kept when SEC refuses)
  let map = null;
  try {
    const t = await secJSON("https://www.sec.gov/files/company_tickers.json");
    const m = {}; for (const o of Object.values(t || {})) m[String(o.ticker).toUpperCase()] = String(o.cik_str).padStart(10, "0");
    if (Object.keys(m).length < 5000) throw Error(`only ${Object.keys(m).length} tickers`);
    map = Object.fromEntries(Object.entries(m).sort((a, b) => a[0] < b[0] ? -1 : 1));
    if (writeIfChanged(path.join(OUT, "tickers.json"), map)) console.log(`tickers.json: ${Object.keys(map).length} tickers`);
  } catch (e) {
    console.log(`company_tickers.json: ${e.message}; saved map used`);
    try { map = JSON.parse(fs.readFileSync(path.join(OUT, "tickers.json"), "utf8")); } catch { throw Error("no ticker → CIK map (SEC refused and none saved)"); }
  }
  const want = new Map(); for (const t of U.all) if (map[t]) want.set(map[t], t);
  /* (25 Dec 2026) a company taken off the watchlist keeps its file on the site, so the file is still refreshed: 36 had stayed in an older format */
  { const tick = Object.fromEntries(Object.entries(map).reverse().map(([t, c]) => [c, t])); let files = []; try { files = fs.readdirSync(path.join(OUT, "facts")); } catch {}
    for (const f of files) { const c = (f.match(/^CIK(\d{10})\.json$/) || [])[1]; if (c && !want.has(c)) want.set(c, tick[c] || c); } }
  const watchCiks = new Set([...U.watch].map(t => map[t]).filter(Boolean));

  let written = 0, same = 0, missing = 0; const gaps = {};
  if (!subOnly) {
    const C = pageConcepts(), get = readFacts(src, new Set(want.keys()), path.join(process.env.RUNNER_TEMP || "/tmp", "sg-cf"));
    for (const [cik, t] of want) {
      const j = get(`CIK${cik}.json`);
      if (!j) { missing++; continue; }   // no XBRL facts (new listing, fund): the page falls back to SEC live / Yahoo
      const trimmed = trimForPage(j, C);
      if (!Object.keys(trimmed.facts).length) { missing++; continue; }
      const gp = gapsOf(j, trimmed.sg_d); if (gp) gaps[t] = gp;
      if (gp && gp.securities_lost) console.log(`::warning::${t}: short-term investments vanished from the newest balance sheet (${gp.securities_lost.join("; ")}): look for a new tag`);
      if (writeIfChanged(path.join(OUT, "facts", `CIK${cik}.json`), trimmed)) written++; else same++;
    }
    console.log(`facts: ${want.size} companies wanted, ${written} written, ${same} unchanged, ${missing} without XBRL facts`);
    writeIfChanged(path.join(OUT, "gaps.json"), gaps);
    ix.facts = { v: 11, companies: written + same, missing, bulk_last_modified: process.env.SEC_ZIP_LM || ix.facts?.bulk_last_modified || null, updated: new Date().toISOString() };
  }

  // filing lists for the watchlist (the filing check): one request per company, 150 ms apart; a 403 stops the loop, files kept
  if (!noSub) {
    let ok = 0, kept = 0;
    for (const cik of watchCiks) {
      await sleep(150);
      try { const j = await secJSON(`https://data.sec.gov/submissions/CIK${cik}.json`); if (!j) continue; writeIfChanged(path.join(OUT, "sub", `CIK${cik}.json`), trimSubs(j)); ok++; }
      catch (e) { kept++; console.log(`submissions CIK${cik}: ${e.message}; previous file kept`); if (/403/.test(e.message)) { kept += watchCiks.size - ok - kept; break; } }
    }
    console.log(`submissions: ${ok} saved, ${kept} kept from before`);
    ix.submissions = { companies: ok, kept, updated: ok ? new Date().toISOString() : ix.submissions?.updated || null };
  }
  ix.source = "SEC EDGAR (companyfacts bulk file, submissions API), public domain; trimmed for the page by scripts/sec-bulk.mjs";
  fs.writeFileSync(ixPath, JSON.stringify(ix, null, 1));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
