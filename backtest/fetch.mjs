// Data for the past-years test (backtest/PROTOCOL.md). Runs only on the branch backtest-past-years, in GitHub Actions; never merged.
// Usage: node backtest/fetch.mjs <companyfacts.zip>
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { spawnSync } from "node:child_process";
import { getJSON, fetchText, parseLoose, Routes, RELAYS, OWN_RELAY, fred, fredBudget, sleep } from "../scripts/lib/net.mjs";
import { MAP, toStatements } from "../scripts/sec-statements.mjs";
const D = "backtest/data", ZIP = process.argv[2], step = process.argv[3] || "all"; fs.mkdirSync(D, { recursive: true });
const J = f => JSON.parse(fs.readFileSync(f, "utf8")), gz = (f, o) => fs.writeFileSync(path.join(D, f), zlib.gzipSync(JSON.stringify(o), { level: 9 }));
const T2C = J("data/edgar/tickers.json"), C2T = {}; for (const [t, c] of Object.entries(T2C)) if (!C2T[c] || t.length < C2T[c].length) C2T[c] = t;

// European companies that file (or filed) XBRL accounts with the SEC: [price symbol, SEC ticker or CIK, sector, industry]
export const EU = [["SAP.DE", "SAP", "Technology", "Software"], ["ASML.AS", "ASML", "Technology", "Semiconductor Equipment"], ["NOVO-B.CO", "NVO", "Health Care", "Pharmaceuticals"], ["NOVN.SW", "NVS", "Health Care", "Pharmaceuticals"],
  ["SAN.PA", "SNY", "Health Care", "Pharmaceuticals"], ["AZN.L", "AZN", "Health Care", "Pharmaceuticals"], ["GSK.L", "GSK", "Health Care", "Pharmaceuticals"], ["TTE.PA", "TTE", "Energy", "Oil & Gas Integrated"], ["SHEL.L", "SHEL", "Energy", "Oil & Gas Integrated"],
  ["BP.L", "BP", "Energy", "Oil & Gas Integrated"], ["EQNR.OL", "EQNR", "Energy", "Oil & Gas Integrated"], ["ENI.MI", "E", "Energy", "Oil & Gas Integrated"], ["ULVR.L", "UL", "Consumer Staples", "Household & Personal Products"], ["DGE.L", "DEO", "Consumer Staples", "Beverages - Wineries & Distilleries"],
  ["BATS.L", "BTI", "Consumer Staples", "Tobacco"], ["ABI.BR", "BUD", "Consumer Staples", "Beverages - Brewers"], ["RIO.L", "RIO", "Materials", "Other Industrial Metals & Mining"], ["PHIA.AS", "PHG", "Health Care", "Medical Devices"], ["NOKIA.HE", "NOK", "Technology", "Communication Equipment"],
  ["ERIC-B.ST", "ERIC", "Technology", "Communication Equipment"], ["STMPA.PA", "STM", "Technology", "Semiconductors"], ["LOGN.SW", "LOGI", "Technology", "Computer Hardware"], ["TEF.MC", "0000814052", "Communication Services", "Telecom Services"], ["VOD.L", "VOD", "Communication Services", "Telecom Services"],
  ["ORA.PA", "0001038143", "Communication Services", "Telecom Services"], ["RACE.MI", "RACE", "Consumer Discretionary", "Auto Manufacturers"], ["STLAM.MI", "STLA", "Consumer Discretionary", "Auto Manufacturers"], ["CNH", "CNH", "Industrials", "Farm & Heavy Construction Machinery"], ["REL.L", "RELX", "Industrials", "Specialty Business Services"],
  ["WPP.L", "WPP", "Communication Services", "Advertising Agencies"], ["PSON.L", "PSO", "Communication Services", "Publishing"], ["SN.L", "SNN", "Health Care", "Medical Devices"], ["FME.DE", "FMS", "Health Care", "Medical Care Facilities"], ["ABBN.SW", "0001091587", "Industrials", "Electrical Equipment & Parts"],
  ["CRH", "CRH", "Materials", "Building Materials"], ["MT.AS", "MT", "Materials", "Steel"], ["TEN.MI", "TS", "Energy", "Oil & Gas Equipment & Services"], ["QIA.DE", "QGEN", "Health Care", "Diagnostics & Research"], ["IHG.L", "IHG", "Consumer Discretionary", "Lodging"], ["RYA.IR", "RYAAY", "Industrials", "Airlines"],
  ["GRF.MC", "GRFS", "Health Care", "Drug Manufacturers - Specialty & Generic"], ["CCEP", "CCEP", "Consumer Staples", "Beverages - Non-Alcoholic"], ["SPOT", "SPOT", "Communication Services", "Internet Content & Information"], ["ARGX.BR", "ARGX", "Health Care", "Biotechnology"], ["NG.L", "NGG", "Utilities", "Utilities - Regulated Electric"]];
// watchlist shares in Europe without SEC accounts (ESEF copy in data/esef)
export const EU_ESEF = ["AI.PA", "DG.PA", "DLG.MI", "GTT.PA", "SIVE.ST", "SOI.PA", "SU.PA", "AENA.MC", "BVI.PA", "RMS.PA", "SAF.PA", "TEL.OL"];
export const WATCH_US = ["AAPL", "AMZN", "BRK-B", "CAT", "CB", "FCFS", "GOOG", "KO", "MA", "MSTR", "NFLX", "USAR", "ADBE", "FICO", "MEDP", "B"];

const clean = s => s.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>|<!--[\s\S]*?-->/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[https?:\S+ ([^\]]*)\]/g, "$1").replace(/'''?/g, "").trim();
async function members() {
  const j = await getJSON("https://en.wikipedia.org/w/api.php?action=query&prop=revisions&titles=List_of_S%26P_500_companies&rvlimit=1&rvstart=2016-06-30T00:00:00Z&rvdir=older&rvprop=content%7Ctimestamp%7Cids&rvslots=main&format=json", { headers: { "user-agent": "StockGlass personal research (github.com/wassim96-dot/stockglass)" } });
  const r = Object.values(j.query.pages)[0].revisions[0], text = r.slots.main["*"]; fs.writeFileSync(path.join(D, "sp500-2016.wiki.txt"), text);
  const table = text.slice(text.indexOf("{|"), text.indexOf("\n|}")), out = [];
  for (const row of table.split(/\n\|-+[^\n]*/)) { const cik = (row.match(/\b0\d{9}\b/) || [])[0], c = row.trim().replace(/^\|/, "").split(/\n\||\|\|/).map(x => x.trim()); if (!cik || c.length < 6) continue;
    const m = c[0].match(/\{\{[^|}]+\|([^}|]+)/) || c[0].match(/\[\S+ ([A-Z.\-]+)\]/) || [0, clean(c[0])]; const rest = c.map(clean), gi = rest.findIndex(x => /^(Industrials|Health Care|Information Technology|Consumer Discretionary|Consumer Staples|Financials|Energy|Utilities|Materials|Real Estate|Telecommunications? Services)$/i.test(x));
    out.push({ sym: m[1].trim(), name: rest[1], sector: rest[gi], industry: rest[gi + 1], cik }); }
  fs.writeFileSync(path.join(D, "members.json"), JSON.stringify({ revision: r.revid, date: r.timestamp, rows: out }, null, 0)); console.log(`members: ${out.length}, page of ${r.timestamp}`); if (out.length < 450) throw Error("too few members parsed"); return out;
}
// accounts: every point with its filing date, only the concepts the job reads
const used = {}; for (const g of Object.values(MAP)) for (const ch of Object.values(g)) for (const [n, c] of ch) (used[n] = used[n] || new Set()).add(c);
const EXTRA = /^(SalesRevenue|PaymentsTo(Acquire|Explore|Develop|Purchase)|PaymentsFor(Capital|Proceeds.*Property)|CapitalExpenditure|PurchaseOf(Property|Intangible)|EarningsPerShare|WeightedAverageNumberOf|AdjustedWeightedAverageShares|WeightedAverageShares|DilutedEarningsLoss|BasicEarningsLoss|LongTermDebt|ShortTermBorrowings|CommercialPaper|ShorttermBorrowings|LongtermBorrowings|CurrentPortion|Borrowings|Other(Nonc|C)urrentFinancialLiabilities|SellingAndMarketing|GeneralAndAdministrative|EntityCommonStock|DebtCurrent|DebtInstrument(Carrying|Face)Amount|LineOfCredit|NotesPayable|(Senior|Convertible|Unsecured|Secured).*(Notes|Debt)|.*NoncurrentBorrowings|LongTermNotes)/;
const STD = new Set(["us-gaap", "ifrs-full", "dei"]), OWN = /^(Total)?(Net)?(Sales|Revenues?)(ToThirdParties)?(FromContinuingOperations)?$/;
function trim(j) { const facts = {}; for (const [ns, o] of Object.entries(j.facts || {})) for (const [n, c] of Object.entries(o || {})) { if (!(used[ns] && used[ns].has(n)) && !(STD.has(ns) && EXTRA.test(n)) && !(!STD.has(ns) && OWN.test(n))) continue;
    const units = {}; for (const [u, l] of Object.entries(c.units || {})) { const k = l.filter(f => f.end >= "2008-06-01").map(({ start, end, val, form, filed }) => ({ ...(start ? { start } : {}), end, val, form, filed })); if (k.length) units[u] = k; } if (Object.keys(units).length) (facts[ns] = facts[ns] || {})[n] = { units }; } return { cik: j.cik, entityName: j.entityName, facts }; }
async function accounts(M) {
  const want = new Map(); for (const m of M) want.set(m.cik, m.sym); for (const [, t] of EU) { const c = /^\d{10}$/.test(t) ? t : T2C[t]; if (c) want.set(c, t); else console.log("no CIK for", t); } for (const t of WATCH_US) if (T2C[t]) want.set(T2C[t], t);
  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "cf"); fs.mkdirSync(dir, { recursive: true }); const names = [...want.keys()].map(c => `CIK${c}.json`); for (let i = 0; i < names.length; i += 100) spawnSync("unzip", ["-qo", ZIP, ...names.slice(i, i + 100), "-d", dir]);
  const out = {}, miss = []; let diff = 0; for (const c of want.keys()) { const f = path.join(dir, `CIK${c}.json`); if (!fs.existsSync(f)) { miss.push(c + " " + want.get(c)); continue; } const j = J(f), t = trim(j); out[c] = t;
    const s = x => { const y = toStatements(x, ""); return JSON.stringify([y.income, y.balance, y.cashflow, y.no_debt_tagged]); }; try { if (s(j) !== s(t)) { diff++; if (diff < 6) console.log("trim changes the statements of", want.get(c)); } } catch (e) { console.log(want.get(c), e.message); } }
  const K = Object.keys(out), n = 4; for (let i = 0; i < n; i++) gz(`facts-${i}.json.gz`, Object.fromEntries(K.filter((_, k) => k % n === i).map(k => [k, out[k]]))); fs.writeFileSync(path.join(D, "facts-missing.json"), JSON.stringify(miss)); console.log(`accounts: ${K.length} companies, ${miss.length} without a file, ${diff} changed by trimming`);
}
const R = new Routes(["query1", "query2", ...(OWN_RELAY ? ["own"] : []), "allorigins", "codetabs", "corsproxy"]);
async function chart(sym) { const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=1356998400&period2=${Math.floor(Date.now() / 1e3)}&interval=1d&events=div%2Csplit`;
  return R.get(u, t => { const j = parseLoose(t), r = j?.chart?.result?.[0]; if (r?.timestamp?.length) return r; if (j?.chart?.error?.code === "Not Found") return null; return undefined; }, { wrap: (n, x) => n === "query1" ? x : n === "query2" ? x.replace("query1", "query2") : RELAYS[n](x), timeout: 40000 }); }
const mon = d => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
function pack(r) { const off = r.meta.gmtoffset || 0, q = r.indicators.quote[0].close, a = r.indicators.adjclose?.[0]?.adjclose || q, w = {}; r.timestamp.forEach((t, i) => { if (q[i] == null || a[i] == null) return; const d = new Date((t + off) * 1e3).toISOString().slice(0, 10); w[mon(d)] = [d, +q[i].toPrecision(7), +a[i].toPrecision(7)]; });
  return { cur: r.meta.currency, name: r.meta.longName || r.meta.shortName, ex: r.meta.exchangeName, w: Object.values(w), splits: Object.values(r.events?.splits || {}).map(x => ({ date: new Date((x.date + off) * 1e3).toISOString().slice(0, 10), ratio: x.numerator / x.denominator, n: x.numerator, d: x.denominator })) }; }
async function prices(M) {
  const P = {}, list = new Map(); const add = (s, why) => { if (s && !list.has(s)) list.set(s, why); };
  for (const s of ["SPY", "EXSA.DE", "^STOXX"]) add(s, "benchmark"); for (const [s] of EU) add(s, "eu"); for (const s of [...EU_ESEF, "ABX.TO"]) add(s, "watch"); for (const s of WATCH_US) add(s, "watch");
  for (const m of M) add(C2T[m.cik] || m.sym.replace(".", "-"), "member"); let k = 0; const bad = [];
  for (const [s] of list) { let r; for (let i = 0; i < 3 && r === undefined; i++) { r = await chart(s); if (r === undefined) await sleep(3000); } k++; if (!r) { bad.push(s); console.log(s, r === null ? "unknown symbol" : "no answer"); continue; }
    P[s] = pack(r);
    if (k % 50 === 0) console.log(`${k}/${list.size}`); await sleep(250); }
  gz("prices.json.gz", P); fs.writeFileSync(path.join(D, "prices-missing.json"), JSON.stringify(bad)); console.log(`prices: ${Object.keys(P).length} of ${list.size}; missing ${bad.join(" ")}; ${JSON.stringify(R.stat)}`);
}
async function rates() { fredBudget.maxFailedSeries = 99; const out = {}; for (const id of ["DGS10", "IRLTLT01DEM156N", "IRLTLT01CHM156N", "IRLTLT01GBM156N", "IRLTLT01SEM156N", "IRLTLT01NOM156N", "IRLTLT01DKM156N", "IRLTLT01CAM156N", "DEXUSEU", "DEXSZUS", "DEXUSUK", "DEXSDUS", "DEXNOUS", "DEXDNUS", "DEXCAUS"]) { const m = await fred(id, "2012-01-01"); if (m) out[id] = Object.fromEntries(m); else console.log("no", id); }
  fs.writeFileSync(path.join(D, "rates.json"), JSON.stringify(out)); console.log("rates:", Object.keys(out).length, "series"); }
// second pass: later SEC numbers of the same company (a new holding above it), and four share classes the first pass looked for under another symbol
export const SUCCESSORS = { "0001001039": ["0001744489"], "0000701221": ["0001739940"], "0001441634": ["0001649338", "0001730168"], "0000006769": ["0001841666"], "0000034088": ["0002115436"], "0000096021": ["0002134688"], "0000108772": ["0001770450"], "0000884629": ["0001578845"] };
async function more() {
  const M = J(path.join(D, "members.json")).rows, dir = path.join(process.env.RUNNER_TEMP || "/tmp", "cf2"), by = s => (M.find(m => m.sym === s) || {}).cik; fs.mkdirSync(dir, { recursive: true });
  const S = { ...SUCCESSORS }; for (const [s, l] of [["AVGO", ["0001649338", "0001730168"]], ["KHC", ["0001637459"]], ["MDT", ["0001613103"]], ["MYL", ["0001623613"]], ["ENDP", ["0001593034"]], ["AGN", ["0001578845"]], ["WRK", ["0001732845"]], ["CI", ["0001739940"]], ["DIS", ["0001744489"]], ["APA", ["0001841666"]], ["XOM", ["0002115436"]], ["SYY", ["0002134688"]], ["XRX", ["0001770450"]], ["BHI", ["0001701605"]]]) if (by(s)) S[by(s)] = l;
  for (const k of Object.keys(S)) if (!M.some(m => m.cik === k)) delete S[k]; const all = [...new Set(Object.values(S).flat())]; spawnSync("unzip", ["-qo", ZIP, ...all.map(c => `CIK${c}.json`), "-d", dir]); const out = {};
  for (const c of all) { const f = path.join(dir, `CIK${c}.json`); if (fs.existsSync(f)) { out[c] = trim(J(f)); console.log(c, out[c].entityName); } else console.log("no file", c); }
  gz("facts-more.json.gz", out); fs.writeFileSync(path.join(D, "successors.json"), JSON.stringify(S)); const P = {};
  for (const s of ["CMCSA", "BF-B", "NWSA", "DD", "DTE", "PRU"]) { const r = await chart(s); if (!r) { console.log("no price", s); continue; } P[s] = pack(r); } gz("prices-more.json.gz", P); console.log(Object.keys(P));
}
if (step === "more") { await more(); process.exit(0); }
const M = fs.existsSync(path.join(D, "members.json")) && J(path.join(D, "members.json")).rows.length > 450 ? J(path.join(D, "members.json")).rows : await members();
if (step === "all" || step === "accounts") await accounts(M); if (step === "all" || step === "rates") await rates(); if (step === "all" || step === "prices") await prices(M);
