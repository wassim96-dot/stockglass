// European statements from ESEF filings (11 Dec 2026). Listed companies in the EU/EEA file their annual report in ESEF (inline
// XBRL, IFRS tags) since FY2020-21; XBRL International collects them at filings.xbrl.org (free, no key, "at present no
// restrictions on the ways that the data can be used"; coverage incomplete, Germany and Ireland weakest). For every European
// watchlist company found there, this job reads its annual filings as xBRL-JSON and saves the annual figures the page uses, in
// the same field names as the SEC path (rev, ni, eps, dsh, ocf, capex, op, gross, assets, equity, ...):
//   data/esef/<SYMBOL>.json   { symbol, lei, entity, currency, annual: [{end, rev, ...}], filings: [...] }  (oldest → newest)
//   data/esef/index.json      symbol → entity matched, years, last period; plus the symbols not found
// The page uses these years before Yahoo's when the reporting currency is the listing's currency. Each filing also holds the
// prior year, so 5 filings give about 6 years. Already-read filings are not downloaded again.
// Matching symbol → company: by name (data/universe/eu.txt names and watchlist comments) against the entity names of that
// country's filings; ambiguous or unknown names are skipped and listed. data/esef/lei-manual.json { "SYM": "LEI" } overrides.
// API: https://filings.xbrl.org/api/filings (JSON:API; filter[country], include=entity, page[size] up to 1000, sort).
// 27 Dec 2026: the site is often down for hours (front server answers, then cuts the connection). A company whose reading fails is tried again in the same run (PASSES), what was
// read is kept filing by filing, and a run that read nothing writes nothing: "updated" and symbols[].read are dates of a real reading. An outage is a warning in the run;
// the job fails (phone alert) only on the full run, when a company has not been read for ALERT_DAYS. The other scheduled runs (ESEF_OWED=yes: weekday mornings, every evening) take only what is still owed.
// Usage: node scripts/esef-statements.mjs [SYM ...]   (no arguments = European symbols of watchlist.txt)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, sleep } from "./lib/net.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.ESEF_OUT || path.join(ROOT, "data", "esef");
const BASE = process.env.ESEF_BASE || "https://filings.xbrl.org";
const UA = process.env.SEC_UA ? `StockGlass personal research (${process.env.SEC_UA})` : "StockGlass personal research wassim96-dot@users.noreply.github.com";
const MAX_FILINGS = 5, PAGES = 3, YEARS = 9, PASSES = 3;
const WAIT = +(process.env.ESEF_WAIT_MS ?? 10000);   // first pause between two tries (tests: 1 ms)
// filings.xbrl.org is slow (a list page 5–40 s, one report ~8 MB in ~12 s; tested 11 Dec 2026 from a runner): the run stops
// starting new companies after ESEF_BUDGET_MIN minutes, saves what it has, and says so (more=yes) so the workflow starts a
// follow-up run. Read filings are kept, so each run continues where the last one stopped.
const BUDGET_MS = (+process.env.ESEF_BUDGET_MIN || 24) * 60000, T0 = Date.now();
// a match whose latest annual report is older than this is not used (filings.xbrl.org lacks the newer reports, or the name
// matched a subsidiary that filed once): its file is removed and the symbol listed under "stale"
const STALE_DAYS = 760;
export const OWED_DAYS = 7, ALERT_DAYS = 21;

// Yahoo suffix → ISO country of the filings (Switzerland has no ESEF; UK files UKSEF, sometimes indexed as GB)
export const COUNTRY = { PA: "FR", DE: "DE", F: "DE", AS: "NL", BR: "BE", MI: "IT", MC: "ES", OL: "NO", ST: "SE", HE: "FI", CO: "DK", WA: "PL", LS: "PT", VI: "AT", IR: "IE", L: "GB" };
export const countryOf = sym => { const m = /\.([A-Z]{1,2})$/.exec(sym); return m ? COUNTRY[m[1]] || null : null; };

// page field → IFRS concepts, first one present wins (per year)
const I = "ifrs-full:";
export const FIELDS = {
  rev: ["Revenue", "RevenueFromContractsWithCustomers", "RevenueFromSaleOfGoods", "RevenueAndOperatingIncome"],
  ni: ["ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
  eps: ["DilutedEarningsLossPerShare", "BasicAndDilutedEarningsLossPerShare", "BasicEarningsLossPerShare", "DilutedEarningsLossPerShareFromContinuingOperations", "BasicEarningsLossPerShareFromContinuingOperations"],
  dsh: ["AdjustedWeightedAverageShares", "WeightedAverageShares"],
  ocf: ["CashFlowsFromUsedInOperatingActivities"],
  capex: ["PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", "PurchaseOfPropertyPlantAndEquipment", "PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets"],
  op: ["ProfitLossFromOperatingActivities"],
  gross: ["GrossProfit"],
  cor: ["CostOfSales"],   // 18 Dec 2026: gross profit = revenue − cost of sales when GrossProfit is not tagged
  pretax: ["ProfitLossBeforeTax"],
  tax: ["IncomeTaxExpenseContinuingOperations"],
  div: ["DividendsPaidClassifiedAsFinancingActivities", "DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities", "DividendsPaid"],
  buy: ["PaymentsToAcquireOrRedeemEntitysShares"],
  sga: ["SellingGeneralAndAdministrativeExpense"],
  dep: ["DepreciationAndAmortisationExpense", "DepreciationAmortisationAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss"],
  assets: ["Assets"],
  equity: ["EquityAttributableToOwnersOfParent", "Equity"],
  ca: ["CurrentAssets"],
  cl: ["CurrentLiabilities"],
  inv: ["Inventories"],
  ppe: ["PropertyPlantAndEquipment"],
  recv: ["TradeAndOtherCurrentReceivables", "CurrentTradeReceivables"],
  ret: ["RetainedEarnings"],
  // 12 Dec 2026 (parser 2): cash, borrowings and interest, so leverage, interest cover, EV and ROIC no longer depend on Yahoo for Europe.
  // Debt = total borrowings as reported, else current + non-current borrowings when both are tagged (never one part alone).
  cash: ["CashAndCashEquivalents"],
  bor: ["Borrowings"],
  bcur: ["CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings", "ShorttermBorrowings"],
  bnc: ["NoncurrentPortionOfNoncurrentBorrowings", "LongtermBorrowings"],
  lbor: ["LeaseLiabilities"], lcur: ["CurrentLeaseLiabilities"], lnc: ["NoncurrentLeaseLiabilities"],   // 25 Dec 2026 (parser 5, independent audit F15)
  int: ["InterestExpense", "InterestExpenseOnBorrowings"],
  // 22 Dec 2026 (parser 4), for owner earnings: pay in shares, intangibles, lease repayments and interest that IFRS puts under financing
  sbc: ["AdjustmentsForSharebasedPayments", "ExpenseFromSharebasedPaymentTransactionsWithEmployees", "ExpenseFromEquitysettledSharebasedPaymentTransactions"],
  intang: ["PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities", "PurchaseOfIntangibleAssets"],
  lease: ["PaymentsOfLeaseLiabilitiesClassifiedAsFinancingActivities"],
  intfin: ["InterestPaidClassifiedAsFinancingActivities"],
  capexall: ["PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets"],
};
const INSTANT = new Set(["assets", "equity", "ca", "cl", "inv", "ppe", "recv", "ret", "cash", "bor", "bcur", "bnc", "lbor", "lcur", "lnc"]);
// filings read by an older parser are read again once (their saved rows lack the newer fields)
export const PARSER_V = 5;   // 5 (25 Dec 2026): lease debt; 4 (22 Dec 2026): pay in shares, intangibles, lease repayments, interest under financing; 3 (18 Dec 2026): reads the newest filing once more to list concepts for empty fields (index.json gaps)
// (18 Dec 2026, audit 4) fields often missing for European filers (Airbus: no operating profit, pretax, capex, current items or debt): the
// concepts of the newest filing that look like them, any prefix and with or without dimensions, go to index.json "gaps" for review
export const GAP_RX = { op: /Operat|EBIT/i, pretax: /BeforeTax|BeforeIncomeTax/i, capex: /PurchaseOf.*(PropertyPlant|Intangible)|Capital(Expenditure|Investment)/i,
  ca: /^CurrentAssets$|TotalCurrentAssets/i, cl: /^CurrentLiabilities$|TotalCurrentLiabilities/i, debt: /Borrowing|FinancingLiabilit|FinancialDebt|^Debt/i, ocf: /OperatingActivities/i };
const DAY = 864e5;
const ymd = t => new Date(t).toISOString().slice(0, 10);
// xBRL-JSON dates: "2024-01-01T00:00:00" means the start of that day, i.e. the end of the previous day
const endOf = s => { const t = Date.parse(s.length === 10 ? s + "T00:00:00Z" : s.replace(/Z?$/, "Z")); return /T00:00:00/.test(s) ? ymd(t - DAY) : ymd(t); };

// xBRL-JSON (OIM) report → { currency, rows: Map(end → {field: value}) } from facts without extra dimensions
export function parseXbrlJson(j) {
  const facts = (j && j.facts) || {}, byField = {}, cur = {}, cand = {};
  for (const f of Object.values(facts)) {
    const d0 = f && f.dimensions;
    if (d0 && d0.concept) { const ln = d0.concept.split(":").pop(), dim = Object.keys(d0).some(k => !["concept", "entity", "period", "unit", "language"].includes(k));
      for (const [g, rx] of Object.entries(GAP_RX)) if (rx.test(ln)) { const k = d0.concept + (dim ? " (dimension)" : ""); (cand[g] = cand[g] || {})[k] = (cand[g][k] || 0) + 1; } }
    const d = d0; if (!d || !d.concept || !d.period || !d.concept.startsWith(I)) continue;
    if (Object.keys(d).some(k => !["concept", "entity", "period", "unit", "language"].includes(k))) continue;   // a breakdown, not the total
    const name = d.concept.slice(I.length), v = parseFloat(f.value); if (!isFinite(v)) continue;
    for (const [field, list] of Object.entries(FIELDS)) {
      const rank = list.indexOf(name); if (rank < 0) continue;
      let end;
      if (INSTANT.has(field)) { if (d.period.includes("/")) continue; end = endOf(d.period); }
      else { if (!d.period.includes("/")) continue; const [a, b] = d.period.split("/"); const n = (Date.parse(b.replace(/Z?$/, "Z")) - Date.parse(a.replace(/Z?$/, "Z"))) / DAY; if (n < 340 || n > 390) continue; end = endOf(b); }
      const k = field + "|" + end, o = byField[k];
      if (!o || rank < o.rank) byField[k] = { field, end, v, rank };
      const u = String(d.unit || ""), m = /^iso4217:([A-Z]{3})$/.exec(u); if (m && !["eps"].includes(field)) cur[m[1]] = (cur[m[1]] || 0) + 1;
    }
  }
  const rows = new Map();
  for (const { field, end, v } of Object.values(byField)) { if (!rows.has(end)) rows.set(end, { end }); rows.get(end)[field] = v; }
  const currency = Object.entries(cur).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const top = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
  return { currency, rows, cand: Object.fromEntries(Object.keys(GAP_RX).map(g => [g, top(cand[g])])) };
}

// (23 Dec 2026) Some reports tag profit per share in thousandths, cents or millions (Sivers -830 for -0.83, DNB 15,740,000 for 15.74, TotalEnergies -0.029 for -2.90).
// Net income ÷ profit per share is a share count: the median of the plausible ones (500,000 shares or more) is the yardstick. A year 50 times or more away from it is
// moved by the power of ten (100 or more) that brings it back within a factor of 2, else left out: a missing figure stays missing. A real split of up to 1 to 50 is
// never touched. Profit and profit per share of opposite signs, more than a tenth of the yardstick year's size apart: left out too.
export function epsScale(rows, log = []) {
  const n = r => r.eps && r.ni ? r.ni / r.eps : null, c = rows.map(n).filter(v => v >= 5e5).sort((a, b) => a - b);
  if (!c.length) return rows;
  const ref = c.length % 2 ? c[(c.length - 1) / 2] : Math.sqrt(c[c.length / 2 - 1] * c[c.length / 2]);
  for (const r of rows) { const v = n(r); if (v == null) continue; const was = r.eps, y = r.end.slice(0, 4);
    if (v < 0) { if (Math.abs(was * ref) > .1 * Math.abs(r.ni) && Math.abs(r.ni) > 0) { delete r.eps; log.push(`${y}: ${was} left out (sign against net income)`); } continue; }
    const e = Math.log10(v / ref); if (Math.abs(e) < Math.log10(50)) continue;
    const k = Math.round(e);
    if (Math.abs(k) >= 2 && Math.abs(e - k) <= Math.log10(2)) { r.eps = +(was * 10 ** k).toPrecision(8); log.push(`${y}: ${was} → ${r.eps}`); }
    else { delete r.eps; log.push(`${y}: ${was} left out (does not fit net income and the share count)`); } }
  return rows;
}

// several filings (newest last) → annual rows, newest filing wins per year and field; keeps years with revenue or net income
export function mergeFilings(parsed, log) {
  const out = new Map();
  for (const p of parsed) for (const [end, r] of p.rows) { const o = out.get(end) || { end }; Object.assign(o, r); out.set(end, o); }
  for (const r of out.values()) {   // borrowings → debt (reported total, else both parts), long-term debt = the non-current part
    if (r.bor != null) r.debt = r.bor; else if (r.bcur != null && r.bnc != null) r.debt = r.bcur + r.bnc;
    if (r.bnc != null) r.ltd = r.bnc;
    if (r.gross == null && r.cor != null && r.rev != null) r.gross = r.rev - Math.abs(r.cor);
    delete r.cor;
    if (r.capexall != null && (r.capex == null || Math.abs(r.capex) === Math.abs(r.capexall))) { r.capex = r.capexall; r.intang = 0; }   // one line for all investment: intangibles are inside
    delete r.capexall;
    if (r.lbor != null) r.leasedebt = r.lbor; else if (r.lcur != null && r.lnc != null) r.leasedebt = r.lcur + r.lnc;   // never one part alone
    delete r.bor; delete r.bcur; delete r.bnc; delete r.lbor; delete r.lcur; delete r.lnc;
  }
  return epsScale([...out.values()].filter(r => r.rev != null || r.ni != null).sort((a, b) => a.end < b.end ? -1 : 1).slice(-YEARS), log);
}

// names → comparable token lists (accents, punctuation, legal forms and articles removed)
const LEGAL = new Set(["SA", "SE", "AG", "NV", "PLC", "ASA", "AB", "SPA", "S", "P", "A", "OYJ", "AS", "A/S", "KGAA", "CO", "LTD", "LIMITED", "HOLDING", "HOLDINGS", "GROUP", "GROUPE", "THE", "L", "SOCIETE", "ANONYME", "POUR", "ORD", "PAR", "PS", "REG", "INC", "CORP", "BANK", "BANCO", "NAMEN", "AKT", "DE", "ET", "D", "N"]);
export const tokens = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(t => t && !LEGAL.has(t));
// candidate names for one symbol → the entity of that country whose name contains all the tokens of a candidate (first token first);
// whole = the entity's name must be exactly the candidate (used for the bare ticker root)
export function matchEntity(cands, entities, whole = false) {
  for (const c of cands) {
    const ct = tokens(c); if (!ct.length || ct.join("").length < 3) continue;
    const hits = entities.filter(e => { const et = tokens(e.name); return whole ? et.join(" ") === ct.join(" ") : et[0] === ct[0] && ct.every(t => et.includes(t)); });
    const ids = [...new Set(hits.map(h => h.lei))];
    if (ids.length === 1) return hits[0];
    const exact = hits.filter(h => tokens(h.name).join(" ") === ct.join(" "));
    if (new Set(exact.map(h => h.lei)).size === 1) return exact[0];
  }
  return null;
}

async function get(url, json = true, timeout = 120000) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetchText(url, { timeout, accept: json ? "application/vnd.api+json, application/json" : "*/*", headers: { "user-agent": UA } });
      if (r.status === 404) return null;
      if (r.ok) return json ? JSON.parse(r.text) : r.text;
      if (r.status === 429 && k < 2) { await sleep(WAIT * 3); continue; }
      throw Error(`HTTP ${r.status}`);
    } catch (e) { if (k === 2) throw e; await sleep(WAIT * (k + 1)); }
  }
}
export const why = e => [e?.message, e?.cause?.code || e?.cause?.message].filter(Boolean).join(": ");   // "fetch failed" alone does not say what happened
const abs = u => !u ? null : /^https?:/.test(u) ? u : BASE + (u.startsWith("/") ? "" : "/") + u;
const leiFromUrl = u => (/\/([A-Z0-9]{20})\//.exec(u || "") || [])[1] || null;

// one country's filings: [{ id, lei, name, period_end, json_url, added }]
export function filingsFromPage(j) {
  const ent = new Map(); for (const x of j.included || []) if (x.type === "entity") ent.set(String(x.id), x.attributes || {});
  return (j.data || []).map(f => {
    const a = f.attributes || {}, eid = f.relationships?.entity?.data?.id, e = ent.get(String(eid)) || {};
    return { id: String(f.id), lei: e.identifier || leiFromUrl(a.json_url) || leiFromUrl(a.package_url), name: e.name || null,
      period_end: a.period_end || null, json_url: abs(a.json_url), added: a.processed || a.date_added || "" };
  }).filter(f => f.lei && f.json_url && f.period_end);
}
async function countryFilings(cc) {
  const all = [];
  for (let p = 1; p <= PAGES; p++) {
    const j = await get(`${BASE}/api/filings?filter[country]=${cc}&include=entity&sort=-processed&page[size]=1000&page[number]=${p}`);
    if (!j) throw Error("HTTP 404");   // an address that moved is a failure, never "this country has no filings"
    all.push(...filingsFromPage(j));
    if ((j.data || []).length < 1000) break;
    await sleep(1500);
  }
  return all;
}

// 12 Dec 2026: GLEIF (the global LEI register, free API, CC0) for names the filings list does not match: candidate LEIs for the
// company's name, accepted only when that LEI actually files at filings.xbrl.org (a filing in the country list, named or not).
export const GLEIF = process.env.GLEIF_BASE || "https://api.gleif.org/api/v1";
export function gleifLeis(j) {
  return [...new Set(((j && j.data) || []).map(d => d?.relationships?.["lei-records"]?.data?.id || (d?.type === "lei-records" ? d.id : null))
    .filter(x => /^[A-Z0-9]{20}$/.test(x || "")))];
}
export function pickByLei(leis, filings) { const have = new Set(filings.map(f => f.lei)); return leis.find(l => have.has(l)) || null; }
async function gleifCandidates(names) {
  const out = [];
  for (const n of names.slice(0, 2)) {
    if (!n || n.length < 3) continue;
    try { const j = await get(`${GLEIF}/fuzzycompletions?field=entity.legalName&q=${encodeURIComponent(n)}`); out.push(...gleifLeis(j)); } catch (e) { console.log(`GLEIF ${n}: ${e.message}`); }
    await sleep(500);
  }
  return [...new Set(out)];
}

// what a weekday run still has to read: no file, one of the newest three filings read by an older parser, or no complete reading for OWED_DAYS. Names the site does not hold wait for the full run.
export function owed(syms, ix, fileOf, now = Date.now()) {
  const skip = new Set([...(ix.unmatched || []), ...(ix.stale || [])]);
  return syms.filter(s => { if (skip.has(s)) return false; const f = fileOf(s), t = Date.parse(ix.symbols?.[s]?.read || "");
    return !f || !(now - t < OWED_DAYS * DAY) || (f.filings || []).slice(-3).some(x => (x.pv || 1) < PARSER_V); });
}
// companies that were found before and have had no complete reading for ALERT_DAYS
export const overdue = (syms, ix, now = Date.now()) => syms.filter(s => ix.symbols?.[s] && !(now - Date.parse(ix.symbols[s].read || ix.updated || "") < ALERT_DAYS * DAY));

function watchSymbols() {
  const lines = fs.readFileSync(path.join(ROOT, "watchlist.txt"), "utf8").split("\n");
  const out = new Map();
  for (const l of lines) { const sym = l.replace(/#.*/, "").trim().split(/\s+/)[0]; if (!sym || !countryOf(sym)) continue;
    const note = (l.split("#")[1] || "").split(/[·(]/)[0].trim(); out.set(sym.toUpperCase(), note ? [note] : []); }
  try { for (const l of fs.readFileSync(path.join(ROOT, "data", "universe", "eu.txt"), "utf8").split("\n")) {
    const [s, , n] = l.split("\t"); if (s && n && out.has(s.toUpperCase())) out.get(s.toUpperCase()).push(n.trim()); } } catch {}
  return out;
}

async function main() {
  const args = process.argv.slice(2), W = watchSymbols(), owedOnly = process.env.ESEF_OWED === "yes" && !args.length;
  let syms = args.length ? new Map(args.map(s => [s.toUpperCase(), W.get(s.toUpperCase()) || []])) : W;
  const all = [...syms.keys()], fileOf = s => { try { return JSON.parse(fs.readFileSync(path.join(OUT, `${s}.json`), "utf8")); } catch { return null; } };
  fs.mkdirSync(OUT, { recursive: true });
  let manual = {}; try { manual = JSON.parse(fs.readFileSync(path.join(OUT, "lei-manual.json"), "utf8")); } catch {}
  const ixPath = path.join(OUT, "index.json"); let ix = {}; try { ix = JSON.parse(fs.readFileSync(ixPath, "utf8")); } catch {}
  ix.symbols = ix.symbols || {};
  if (owedOnly) { const o = new Set(owed(all, ix, fileOf)); if (!o.size) { console.log("ESEF: nothing owed, every company was read in the last 7 days"); return; }
    syms = new Map([...syms].filter(([s]) => o.has(s))); console.log(`ESEF: ${o.size} still to read (${[...o].join(" ")})`); }
  const byCountry = new Map(); for (const s of syms.keys()) { const c = countryOf(s); if (c) { if (!byCountry.has(c)) byCountry.set(c, []); byCountry.get(c).push(s); } }
  // answers = replies of filings.xbrl.org; done = companies with a final result in this run (read, not found, too old)
  let saved = 0, same = 0, answers = 0, lastWhy = "", more = false; const unmatched = [], stale = [], left = [], done = new Set();
  const hasFile = s => fs.existsSync(path.join(OUT, `${s}.json`));
  for (const list of byCountry.values()) list.sort((a, b) => hasFile(a) - hasFile(b));   // companies without a file first
  // many groups listed elsewhere are registered (and file) in the Netherlands: Airbus, Ferrari, Ferrovial, Stellantis…
  if (!byCountry.has("NL") && [...byCountry.keys()].some(c => c !== "GB")) byCountry.set("NL", []);
  const lists = new Map();   // country → { F, entities }, each list read once per run (a failed one again in the next pass)
  const listOf = async cc => {
    if (!lists.has(cc)) {
      let F = null; try { F = await countryFilings(cc); answers++; } catch (e) { lastWhy = why(e); console.log(`${cc}: filings list failed (${lastWhy}); previous files kept`); }
      const entities = F ? [...new Map(F.filter(f => f.name).map(f => [f.lei, { lei: f.lei, name: f.name }])).values()] : [];
      if (F) console.log(`${cc}: ${F.length} filings, ${entities.length} companies`);
      lists.set(cc, { F, entities });
    }
    return lists.get(cc);
  };
  const find = (sym, entities) => matchEntity(syms.get(sym), entities) || matchEntity([sym.split(".")[0]], entities, true);   // ticker root: whole name only (AIR ≠ Air Liquide)
  // one company → "done" (final result) or "retry" (the site failed on the way; what was read is saved)
  const company = async (sym, cc, home) => {
    let F = home.F, entities = home.entities;
    const nlOf = async () => { const nl = await listOf("NL"); if (!nl.F) throw Error("the list of the Netherlands could not be read"); return nl; };   // unknown is not "not found"
    let m = manual[sym] ? { lei: manual[sym], name: entities.find(e => e.lei === manual[sym])?.name || null } : find(sym, entities);
    try {
      const abroad = cc !== "NL" && cc !== "GB";
      if (!m && abroad) { const nl = await listOf("NL"), x = nl.F && find(sym, nl.entities); if (x) { m = x; F = nl.F; console.log(`${sym}: found in the Netherlands`); } }
      if (!m) {   // (12 Dec 2026) GLEIF: the company's LEI, if it files in the home country or the Netherlands
        const leis = await gleifCandidates(syms.get(sym) || []);
        const lh = pickByLei(leis, home.F), nl = !lh && abroad ? await nlOf() : null, ln = nl ? pickByLei(leis, nl.F) : null;   // found at home: the Dutch list is not needed
        if (lh || ln) { const L = lh || ln; if (ln) F = nl.F; m = { lei: L, name: (lh ? home : nl).F.find(f => f.lei === L && f.name)?.name || null }; console.log(`${sym}: matched through GLEIF (${L})`); }
      }
      if (!m) { unmatched.push(sym); return "done"; }
      // latest filing per period (amendments and language versions: the latest processed wins), newest MAX_FILINGS periods
      if (!F.some(f => f.lei === m.lei) && cc !== "NL") { const nl = await nlOf(); if (nl.F.some(f => f.lei === m.lei)) F = nl.F; }   // a manual LEI that files in NL
    } catch (e) { console.log(`${sym}: ${why(e)}; previous file kept`); return "retry"; }
    const per = new Map(); for (const f of F.filter(f => f.lei === m.lei)) { const o = per.get(f.period_end); if (!o || f.added > o.added) per.set(f.period_end, f); }
    const fl = [...per.values()].sort((a, b) => a.period_end < b.period_end ? -1 : 1).slice(-MAX_FILINGS);
    if (!fl.length) { unmatched.push(sym); return "done"; }
    const age = (Date.now() - Date.parse(fl.at(-1).period_end + "T00:00:00Z")) / 864e5;
    if (age > STALE_DAYS) {
      console.log(`${sym}: ${m.name} (${m.lei}) latest report ${fl.at(-1).period_end}: too old, not used`);
      stale.push(sym); delete ix.symbols[sym]; try { fs.unlinkSync(path.join(OUT, `${sym}.json`)); } catch {} return "done";
    }
    const file = path.join(OUT, `${sym}.json`), prev = fileOf(sym);
    const known = new Map((prev?.filings || []).map(f => [f.id, f])), parsed = []; let cand = null, down = null;
    for (const f of [...fl].reverse()) {   // newest first: if the site fails on the way, the year that counts is already in
      const kf = known.get(f.id), fresh = kf?.rows && ((kf.pv || 1) === PARSER_V || ((kf.pv || 1) >= 2 && !fl.slice(-3).includes(f)));   // older rows stay; the newest three filings (4 years) are read again by a newer parser
      let rows = fresh ? new Map(Object.entries(kf.rows)) : null, currency = fresh ? kf.currency || null : null, pv = PARSER_V;
      if (!rows && !down) {
        try { await sleep(WAIT / 10); const j = await get(f.json_url, true, 240000); answers++; if (!j) continue; const p = parseXbrlJson(j); rows = p.rows; currency = p.currency; if (f === fl.at(-1)) cand = p.cand; }
        catch (e) { down = lastWhy = why(e); }
      }
      if (!rows) {   // the site failed: the rows of the older reading stay, marked with their own parser so that they are read again
        if (!kf?.rows) { console.log(`${sym}: ${down}; report to ${f.period_end} never read, previous file kept`); return "retry"; }
        rows = new Map(Object.entries(kf.rows)); currency = kf.currency || null; pv = kf.pv || 1;
      }
      parsed.unshift({ ...f, rows, currency, pv });
    }
    const epsLog = [], annual = mergeFilings(parsed, epsLog), currency = parsed.at(-1)?.currency || null;
    if (!annual.length) { console.log(`${sym}: no annual figures in ${parsed.length} filings`); unmatched.push(sym); return "done"; }
    const seen = down ? ix.symbols[sym]?.read : new Date().toISOString();   // the date of the last complete reading
    if (prev && prev.annual && prev.annual.length > annual.length) { console.log(`${sym}: fewer years than the saved file; kept`); if (down) return "retry"; if (ix.symbols[sym]) ix.symbols[sym].read = seen; same++; return "done"; }
    const out = { symbol: sym, lei: m.lei, entity: m.name, currency, source: "ESEF annual reports via filings.xbrl.org (XBRL International); IFRS tags, consolidated totals",
      annual, ...(epsLog.length ? { eps_scale: epsLog } : {}), filings: parsed.map(p => ({ id: p.id, period_end: p.period_end, json_url: p.json_url, currency: p.currency, pv: p.pv, rows: Object.fromEntries(p.rows) })) };
    const s = JSON.stringify(out); let old = null; try { old = fs.readFileSync(file, "utf8"); } catch {}
    if (old !== s) { fs.writeFileSync(file, s); saved++; } else if (!down) same++;
    ix.symbols[sym] = { lei: m.lei, entity: m.name, currency, years: annual.length, last: annual.at(-1).end, matched: manual[sym] ? "manual" : "name", ...(seen ? { read: seen } : {}) };
    if (cand) { const la = annual.at(-1), miss = Object.keys(GAP_RX).filter(g => la[g] == null);   // empty fields of the newest year, with look-alike concepts
      ix.gaps = ix.gaps || {}; if (miss.length) ix.gaps[sym] = Object.fromEntries(miss.map(g => [g, cand[g] || []])); else delete ix.gaps[sym]; }
    if (down) { console.log(`${sym}: ${down}; ${parsed.filter(p => p.pv === PARSER_V).length} of ${parsed.length} reports up to date, the others keep their older reading`); return "retry"; }
    console.log(`${sym}: ${m.name} (${m.lei}) · ${annual.length} years to ${annual.at(-1).end} · ${currency}`);
    return "done";
  };
  let todo = byCountry;
  for (let pass = 1; pass <= PASSES && todo.size && !more; pass++) {
    if (pass > 1) { console.log(`Pass ${pass}: ${[...todo.values()].flat().length} left`); await sleep(WAIT * 6); }
    const next = new Map(), before = answers;
    for (const [cc, list] of todo) {
      if (Date.now() - T0 > BUDGET_MS) { more = true; left.push(...list); continue; }
      const home = await listOf(cc), again = [];
      for (const sym of list) {
        if (Date.now() - T0 > BUDGET_MS) { more = true; left.push(sym); continue; }
        if (home.F && await company(sym, cc, home) === "done") done.add(sym); else again.push(sym);
      }
      if (again.length) next.set(cc, again);
      await sleep(WAIT / 7);
    }
    for (const [cc, l] of [...lists]) if (!l.F) lists.delete(cc);
    todo = next;
    if (answers === before) break;   // not one answer in a whole pass: the site is down, the next scheduled run tries again
  }
  const failed = [...todo.values()].flat();
  // a symbol this run could not judge keeps what an earlier run found out about it
  const keep = (k, now) => [...new Set([...now, ...(ix[k] || []).filter(s => W.has(s) && !done.has(s))])].sort();
  if (done.size || saved) {
    ix.unmatched = keep("unmatched", unmatched); ix.stale = keep("stale", stale);
    if (!args.length) ix.left_for_next_run = [...new Set([...left, ...failed])]; for (const s of [...unmatched, ...stale]) delete ix.symbols[s];
    ix.updated = new Date().toISOString();
    ix.note = "read: the last time every report of the company was read; updated: the last run that read something. unmatched: not found at filings.xbrl.org by name (Swiss listings have no ESEF and are not listed); stale: matched, but the latest report there is over 2 years old. Add \"SYM\": \"LEI\" to data/esef/lei-manual.json to force a match. Reports in another currency than the listing (e.g. USD for AZN.ST) are saved but not used by the page.";
    fs.writeFileSync(ixPath, JSON.stringify(ix, null, 1));
  }
  console.log(`ESEF: ${saved} written, ${same} unchanged, ${failed.length} failed${failed.length ? ` (${failed.join(" ")})` : ""}, ${unmatched.length} not found (${unmatched.join(" ")}), ${stale.length} too old (${stale.join(" ")})${more ? `, ${left.length} left for the next run` : ""}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `more=${more && saved > 0 ? "yes" : "no"}\n`);
  const open = failed.concat(left);
  if (open.length && lastWhy) console.log(`::warning title=${answers ? "filings.xbrl.org answered only in part" : "filings.xbrl.org is down"}::${open.length} companies not read (${lastWhy}). Their saved figures stay; the next scheduled run tries again.`);
  const late = owedOnly ? [] : overdue(open, ix);
  if (late.length) { console.log(`::error::not read for over ${ALERT_DAYS} days: ${late.join(" ")}`); process.exit(1); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
