// Discovery (4 Dec 2026): every day, 5 US + 5 European stocks that are not on watchlist.txt go through StockGlass's own scoring
// (scripts/run-watchlist.mjs with RUN_FILE). 22 Dec 2026 (audit): a stock is starred when the decision file finds a sound business priced
// inside or below the required-return range. 26 Dec 2026 (owner's request): both methods count again. ★★ = the decision file and the long-term
// score (≥ 7.5, full score) both pass, ★ = one of them; a stock that is not safe or of low quality gets no star. Rule: `both` in view.js.
//   node scripts/discovery.mjs universe [--force]          refresh data/universe/{us,eu}.txt when older than 28 days
//   node scripts/discovery.mjs pick --out picks.json       choose today's stocks (smart rotation, seeded by the date)
//   node scripts/discovery.mjs finish --picks picks.json --run raw.json   history, daily file, alerts
// Universe: S&P 500 + S&P 400 (Wikipedia constituents tables; S&P 500 backup: datasets/s-and-p-500-companies on GitHub) and
// STOXX Europe 600 (iShares STOXX Europe 600 UCITS ETF holdings CSV), Yahoo symbols. A refresh that fails, loses > 10% of rows
// or whose sample of symbols does not resolve on Yahoo keeps the previous file.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fetchText, yahooChart, sleep } from "./lib/net.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const UDIR = path.join(ROOT, "data", "universe"), DDIR = path.join(ROOT, "data", "discovery");
const { both, BOTH_MIN } = createRequire(import.meta.url)("../view.js");  // the shared rule of the two methods
export const read2 = r => both(r.state, r.lt, r.prov);
export const passes = r => { const b = read2(r); return b.blocked ? [] : [b.dec && "dec", b.score && "score"].filter(Boolean); };   // the methods a stock passes
export const NEAR = .15, NEAR_LT = 6.5;                                 // near miss: price at most 15% above the range, or a long-term score from 6.5
export const STATE_TXT = { close: "too close to call", below: "below range", in_range: "in range", price_high: "above range", weak: "low quality", unsafe: "not safe", none: "no conclusion" };
export const PER_REGION = +process.env.DISCOVERY_PER_REGION || 5;      // stocks per region per day (3 new + 1 near miss + 1 re-check at 5)
const SITE = "https://wassim96-dot.github.io/stockglass/", REPO = "wassim96-dot/stockglass";
const DAY = 864e5, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const parisDay = (d = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

// ---------- universe sources ----------
const strip = h => h.replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#160;|&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
// Wikipedia constituents table → [{sym, sector, name}] (columns found by header: Symbol / Security / GICS Sector)
export function parseWikiTable(html) {
  const t = (/<table[^>]*id="constituents"[\s\S]*?<\/table>/.exec(html) || /<table[^>]*wikitable[\s\S]*?<\/table>/.exec(html) || [])[0];
  if (!t) return [];
  const rows = [...t.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(m => [...m[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(c => strip(c[1])));
  const h = rows.shift() || [], is = h.findIndex(x => /^(symbol|ticker)/i.test(x)), in_ = h.findIndex(x => /security|company/i.test(x)), ig = h.findIndex(x => /gics sector|sector/i.test(x));
  if (is < 0) return [];
  return rows.filter(r => r[is]).map(r => ({ sym: r[is].replace(/\./g, "-").toUpperCase(), name: r[in_] || "", sector: r[ig] || "" })).filter(r => /^[A-Z][A-Z0-9-]{0,6}$/.test(r.sym));
}
// CSV line → fields (quotes, commas inside quotes)
const csvLine = l => { const o = []; let cur = "", q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ",") { o.push(cur); cur = ""; } else cur += c; } o.push(cur); return o.map(s => s.trim()); };
const EXCH = [[/copenhagen/i, ".CO"], [/stockholm/i, ".ST"], [/helsinki/i, ".HE"], [/oslo/i, ".OL"], [/london/i, ".L"], [/xetra|deutsche b|frankfurt/i, ".DE"], [/paris/i, ".PA"],
  [/amsterdam/i, ".AS"], [/brussels/i, ".BR"], [/lisbon/i, ".LS"], [/dublin|irish/i, ".IR"], [/madrid|bme|mercado continuo|espa/i, ".MC"], [/italiana|milan/i, ".MI"], [/six swiss|swiss/i, ".SW"],
  [/wiener|vienna/i, ".VI"], [/warsaw/i, ".WA"]];
const LOC = { "United Kingdom": ".L", Switzerland: ".SW", Germany: ".DE", France: ".PA", Netherlands: ".AS", Italy: ".MI", Spain: ".MC", Sweden: ".ST", Denmark: ".CO", Finland: ".HE",
  Norway: ".OL", Belgium: ".BR", Portugal: ".LS", Austria: ".VI", Ireland: ".IR", Poland: ".WA" };
export function yahooSym(ticker, exchange, location) {
  const suf = (EXCH.find(([re]) => re.test(exchange || "")) || [])[1] || LOC[location];
  if (!suf || !ticker) return null;
  const t = ticker.trim().toUpperCase().replace(/\.+$/, "").replace(/[\s/.]+/g, "-");
  return /^[A-Z0-9][A-Z0-9-]{0,11}$/.test(t) ? t + suf : null;
}
// iShares holdings CSV → [{sym, sector, name}] (equity rows only)
export function parseIshares(csv) {
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/), hi = lines.findIndex(l => /^"?Ticker"?,/.test(l));
  if (hi < 0) return [];
  const h = csvLine(lines[hi]), ix = k => h.findIndex(x => x.toLowerCase() === k);
  const iT = ix("ticker"), iN = ix("name"), iS = ix("sector"), iA = ix("asset class"), iE = ix("exchange"), iL = ix("location");
  const out = [], seen = new Set();
  for (const l of lines.slice(hi + 1)) {
    const f = csvLine(l); if (f.length < h.length - 2 || (iA >= 0 && f[iA] !== "Equity")) continue;
    const sym = yahooSym(f[iT], f[iE], f[iL]); if (!sym || seen.has(sym)) continue;
    seen.add(sym); out.push({ sym, name: f[iN] || "", sector: f[iS] || "" });
  }
  return out;
}
export const fmtUniverse = (rows, src) => `# ${src}\n# updated ${new Date().toISOString()}\n` + rows.map(r => [r.sym, r.sector, r.name].map(x => String(x).replace(/[\t\n]/g, " ")).join("\t")).join("\n") + "\n";
export const readUniverse = text => text.split("\n").filter(l => l && !l.startsWith("#")).map(l => { const [sym, sector, name] = l.split("\t"); return { sym, sector: sector || "", name: name || "" }; });

async function getText(url) { const r = await fetchText(url, { timeout: 45000 }); if (!r.ok) throw Error(`HTTP ${r.status} for ${url}`); return r.text; }
async function sourceUS() {
  const a = parseWikiTable(await getText("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies").catch(e => (console.log("S&P 500 Wikipedia:", e.message), "")));
  let sp5 = a;
  if (sp5.length < 450) {   // backup: the datasets project's CSV on GitHub
    const t = await getText("https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv").catch(() => "");
    const L = t.split(/\r?\n/), h = csvLine(L[0] || ""), iS = h.indexOf("Symbol"), iN = h.indexOf("Security"), iG = h.indexOf("GICS Sector");
    sp5 = L.slice(1).map(csvLine).filter(f => f[iS]).map(f => ({ sym: f[iS].replace(/\./g, "-"), name: f[iN] || "", sector: f[iG] || "" }));
  }
  const sp4 = parseWikiTable(await getText("https://en.wikipedia.org/wiki/List_of_S%26P_400_companies").catch(e => (console.log("S&P 400 Wikipedia:", e.message), "")));
  const m = new Map(); for (const r of [...sp5, ...sp4]) if (!m.has(r.sym)) m.set(r.sym, r);
  return { rows: [...m.values()], src: `S&P 500 (${sp5.length}) + S&P 400 (${sp4.length}): Wikipedia constituents tables${a.length < 450 ? "; S&P 500 from datasets/s-and-p-500-companies" : ""}` };
}
async function sourceEU() {
  // the holdings link of the product page (Swiss site), then the German site's
  const urls = ["https://www.ishares.com/ch/individual/en/products/251931/ishares-stoxx-europe-600-ucits-etf-de-fund/1495092304805.ajax?fileType=csv&fileName=EXSA_holdings&dataType=fund",
    "https://www.ishares.com/de/privatanleger/de/produkte/251931/ishares-stoxx-europe-600-ucits-etf-de-fund/1478358465952.ajax?fileType=csv&fileName=EXSA_holdings&dataType=fund"];
  let rows = [], err = null;
  for (const u of urls) { try { rows = parseIshares(await getText(u)); if (rows.length > 500) break; err = Error(`${rows.length} equities parsed from ${u.split("/")[2]}`); } catch (e) { err = e; } }
  if (rows.length <= 500) throw err;
  return { rows, src: `STOXX Europe 600: iShares STOXX Europe 600 UCITS ETF (DE) holdings CSV (${rows.length} equities)` };
}
async function refresh(region, getter, min, force) {
  const file = path.join(UDIR, `${region}.txt`);
  let old = []; try { old = readUniverse(fs.readFileSync(file, "utf8")); } catch {}
  const stamp = (() => { try { return Date.parse(/# updated (\S+)/.exec(fs.readFileSync(file, "utf8"))[1]); } catch { return 0; } })();
  if (!force && old.length && stamp && (Date.now() - stamp) / DAY < 28) { console.log(`${region}: ${old.length} stocks, updated ${new Date(stamp).toISOString().slice(0, 10)}`); return; }
  try {
    const { rows, src } = await getter();
    if (rows.length < min || (old.length && rows.length < old.length * 0.9)) throw Error(`only ${rows.length} rows (saved file has ${old.length})`);
    // sample check: the symbols must resolve on Yahoo (through the relays)
    const sample = [...rows].sort(() => Math.random() - 0.5).slice(0, 10); let ok = 0;
    for (const r of sample) { try { if (await yahooChart(r.sym, "5d", { timeout: 15000 })) ok++; } catch {} await sleep(300); }
    if (ok < 7) throw Error(`only ${ok}/10 sample symbols resolve on Yahoo`);
    fs.mkdirSync(UDIR, { recursive: true }); fs.writeFileSync(file, fmtUniverse(rows, src));
    console.log(`${region}: ${rows.length} stocks saved (${src}); Yahoo sample ${ok}/10`);
  } catch (e) { console.log(`${region}: refresh failed (${e.message}); ${old.length ? "previous file kept" : "no file yet"}`); if (!old.length) throw e; }
}

// ---------- rotation ----------
export function rng(seed) { let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let a = h >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const watchSet = text => new Set(text.split(/\r?\n/).map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]).filter(Boolean).map(x => x.toUpperCase()));
// universe [{sym, sector}], history {sym: entry}, watch Set, today "YYYY-MM-DD" → [{sym, sector, name, slot}]
export function pickRegion(universe, history, watch, today, region, n = PER_REGION) {
  const R = rng(`${today}|${region}`), H = s => history[s] || {};
  const ok = universe.filter(u => !watch.has(u.sym.toUpperCase()) && !(H(u.sym).fail_until > today));
  const chosen = [], taken = new Set(), take = (u, slot) => { chosen.push({ sym: u.sym, sector: u.sector, name: u.name, slot }); taken.add(u.sym); };
  // sector counts over the last 30 days of picks in this region
  const cnt = {}; for (const [, e] of Object.entries(history)) if (e.region === region && e.picked && days(e.picked, today) <= 30) cnt[e.sector || "?"] = (cnt[e.sector || "?"] || 0) + 1;
  const never = () => ok.filter(u => !H(u.sym).checked && !taken.has(u.sym));
  const newPick = slot => {
    const pool = never(); if (!pool.length) return false;
    const secs = [...new Set(pool.map(u => u.sector || "?"))].sort(), min = Math.min(...secs.map(s => cnt[s] || 0));
    const low = secs.filter(s => (cnt[s] || 0) === min), sec = low[Math.floor(R() * low.length)];
    const inSec = pool.filter(u => (u.sector || "?") === sec), u = inSec[Math.floor(R() * inSec.length)];
    take(u, slot); cnt[sec] = (cnt[sec] || 0) + 1; return true;
  };
  const nNew = Math.max(0, n - 2);
  for (let i = 0; i < nNew; i++) newPick("new");
  if (chosen.length < n) {   // near miss, checked 30+ days ago: does not pass both methods yet, and just misses at least one; first those with both in reach, then the closest
    /* a score saved before 26/12/2026 does not say whether it was provisional: it is left out */
    const gap = e0 => { const e = e0.prov === undefined ? { ...e0, lt: null } : e0; if (["unsafe", "weak"].includes(e.state) || passes(e).length === 2) return null;   // [methods out of reach, distance to the limits]
      const p = passes(e), d = p.includes("dec") ? 0 : ["price_high", "close"].includes(e.state) && e.over > 0 && e.over <= NEAR ? e.over / NEAR : null, s = p.includes("score") ? 0 : !e.prov && e.lt != null && e.lt >= NEAR_LT && e.lt < BOTH_MIN ? BOTH_MIN - e.lt : null;
      return d > 0 || s > 0 ? [(d == null) + (s == null), (d ?? 0) + (s ?? 0)] : null; };
    const nm = ok.filter(u => !taken.has(u.sym) && H(u.sym).checked && days(H(u.sym).checked, today) >= 30).map(u => ({ u, g: gap(H(u.sym)) })).filter(x => x.g)
      .sort((a, b) => a.g[0] - b.g[0] || a.g[1] - b.g[1] || (H(a.u.sym).checked < H(b.u.sym).checked ? -1 : 1) || (a.u.sym < b.u.sym ? -1 : 1)).map(x => x.u);
    if (nm.length) take(nm[0], "near miss");
  }
  if (chosen.length < n) {   // re-check: oldest check, 60+ days ago
    const rc = ok.filter(u => !taken.has(u.sym) && H(u.sym).checked && days(H(u.sym).checked, today) >= 60)
      .sort((a, b) => (H(a.sym).checked < H(b.sym).checked ? -1 : H(a.sym).checked > H(b.sym).checked ? 1 : a.sym < b.sym ? -1 : 1));
    if (rc.length) take(rc[0], "re-check");
  }
  while (chosen.length < n && newPick("new")) {}
  return chosen;
}

// ---------- results → history and alerts ----------
// new stars: a stock that passes at least one method; not again within 30 days unless it passes a method it did not pass then, or fell from "in range" to "below range"
export function alertsFor(results, history, today) {
  return results.filter(r => passes(r).length).filter(r => {
    const a = (history[r.sym] || {}).alerted, was = a && (a.m || passes(a));
    return !a || days(a.date, today) >= 30 || passes(r).some(m => !was.includes(m)) || (r.state === "below" && a.state !== "below");
  });
}
export function updateHistory(history, results, today) {
  for (const r of results) {
    const e = history[r.sym] = { ...(history[r.sym] || {}), region: r.region, sector: r.sector || (history[r.sym] || {}).sector || "", name: r.name || (history[r.sym] || {}).name || "", picked: today };
    if (r.lt != null || (r.state && r.state !== "none")) { e.checked = today; e.lt = r.lt; e.st = r.st; e.prov = !!r.prov; e.state = r.state || null; e.over = r.over ?? null; delete e.fail_until; }
    else { e.fails = (e.fails || 0) + 1; e.fail_until = addDays(today, 90); }
  }
  return history;
}
const usSessionOpen = (now = new Date()) => { const ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" })), m = ny.getHours() * 60 + ny.getMinutes();
  return ny.getDay() > 0 && ny.getDay() < 6 && m >= 570 && m < 975; };
// the owner's @mention is what makes GitHub push a phone notification for an issue opened by github-actions (same as the other alerts)
const MENTION = "@" + (process.env.ALERT_MENTION || "wassim96-dot");
// daily summary issue: one table with every stock of the day, those that pass both methods first (starred ones in bold)
export function summaryTitle(results, today) { const n = k => results.filter(r => passes(r).length === k).length; return `Discovery ${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}: ${n(2)} pass both methods, ${n(1)} pass one`; }
export function summaryBody(results, today) {
  const pc = v => v == null ? "∅" : (v >= 0 ? "+" : "−") + Math.abs(v * 100).toFixed(1) + "%", cell = s => String(s).replace(/\|/g, "/");
  const f = v => v == null ? "∅" : v.toFixed(1), priced = r => ["below", "in_range", "price_high", "close"].includes(r.state);
  const rows = [...results].sort((a, b) => passes(b).length - passes(a).length).map(r => { const p = passes(r), b = (m, x) => p.includes(m) ? `**${x}**` : x;
    return `| ${"★".repeat(p.length)} | [${p.length ? `**${cell(r.sym)}**` : cell(r.sym)}](${SITE}?s=${encodeURIComponent(r.sym)}) ${cell(r.name || "")}, ${r.region === "us" ? "US" : "EU"} | ${b("dec", STATE_TXT[r.state] || "∅")}${priced(r) && r.exp != null ? ` (${pc(r.exp)})` : ""} | ${b("score", f(r.lt))}${r.prov ? " (prov.)" : ""} | ${f(r.st)} |`; });
  const why = results.filter(r => r.why && !priced(r)).map(r => `- ${cell(r.sym)}: ${cell(r.why)}`);
  return [`Today's ${results.length} stocks off the watchlist (${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}). ★★ = passes both methods, ★ = passes one.`, "",
    "- **Decision file** passes when data, safety and quality are passed and the price is inside the range for the required return in the base case (10-year yield of the currency plus 3 to 5 points), or clearly below it. In brackets: base case return a year.",
    `- **Long-term score** passes from ${BOTH_MIN} out of 10. "prov." = provisional, on 40–70% of the data: it never counts. A stock that is not safe or of low quality gets no star.`, "",
    "| | Stock | Decision file | Long-term | Trend |", "|---|---|---|---|---|", ...rows, "", ...(why.length ? ["Why no price verdict:", ...why, ""] : []),
    ...(results.some(r => r.intraday) ? ["US stocks were read during the US session (live price, not a close).", ""] : []),
    "Neither method is proven to predict returns. Rule-based screen, not investment advice.", "", MENTION].join("\n");
}

// ---------- commands ----------
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
async function main() {
  const cmd = process.argv[2], today = process.env.DISCOVERY_DAY || parisDay();
  if (cmd === "universe") {
    const force = process.argv.includes("--force");
    await refresh("us", sourceUS, 800, force);
    await refresh("eu", sourceEU, 500, force);
    return;
  }
  const hist = readJSON(path.join(DDIR, "history.json"), { symbols: {} });
  if (cmd === "pick") {
    const watch = watchSet(fs.readFileSync(path.join(ROOT, "watchlist.txt"), "utf8"));
    const picks = [];
    for (const region of ["us", "eu"]) {
      const U = readUniverse(fs.readFileSync(path.join(UDIR, `${region}.txt`), "utf8"));
      for (const p of pickRegion(U, hist.symbols, watch, today, region)) picks.push({ ...p, region });
    }
    fs.writeFileSync(arg("--out"), JSON.stringify({ date: today, picks }));
    for (const p of picks) console.log(`${p.region} ${p.sym.padEnd(10)} ${p.slot.padEnd(9)} ${p.sector}`);
    console.log("symbols=" + picks.map(p => p.sym).join(","));
    return;
  }
  if (cmd === "finish") {
    const P = readJSON(arg("--picks"), null), RUN = readJSON(arg("--run"), { results: [] });
    if (!P) throw Error("no picks file");
    const by = new Map((RUN.results || []).map(r => [r.sym.toUpperCase(), r]));
    const open = usSessionOpen(), at = new Date().toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
    const results = P.picks.map(p => { const r = by.get(p.sym.toUpperCase()) || {}, lt = r.status === "scored" ? r.long_term?.score ?? null : null, dc = r.decision || null, dp = dc?.price;
      return { sym: p.sym, region: p.region, slot: p.slot, sector: r.sector || p.sector, name: r.name || p.name, status: r.status || "not run", state: dc?.state || null, exp: dp?.expected ?? null, over: dp?.high > 0 ? +(dp.price / dp.high - 1).toFixed(4) : null, why: dc?.reasons?.[0] || null, lt, st: lt != null ? r.timing?.score ?? null : null,
        lt_label: r.long_term?.label || null, prov: lt != null && !!r.long_term?.provisional, st_label: r.timing?.label || null, aurelion: r.aurelion || null, intraday: p.region === "us" && open && (lt != null || dp) ? at : null }; });
    const alerts = alertsFor(results, hist.symbols, today);
    updateHistory(hist.symbols, results, today);
    for (const a of alerts) hist.symbols[a.sym].alerted = { date: today, state: a.state, lt: a.lt, m: passes(a) };
    const opened = alerts.map(a => a.sym);   // 10 Dec 2026: no separate issue per hit any more; the daily summary is the only notification
    // daily summary: a new issue with the table; yesterday's summary issues (opened by the job) are closed
    const sT = summaryTitle(results, today), sB = summaryBody(results, today);
    if (process.env.DISCOVERY_DRY_RUN === "1" || !process.env.GH_TOKEN) console.log(`[summary, not sent] ${sT}\n${sB}`);
    else {
      const repo = process.env.GITHUB_REPOSITORY || REPO;
      try {
        const open = JSON.parse(execFileSync("gh", ["api", `repos/${repo}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`], { encoding: "utf8" }));
        for (const i of open) if (/^Discovery (\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}): /.test(i.title) && !i.pull_request) execFileSync("gh", ["api", "-X", "PATCH", `repos/${repo}/issues/${i.number}`, "-f", "state=closed"], { stdio: "ignore" });
      } catch (e) { console.log("could not close older summaries:", e.message); }
      for (let k = 0; k < 3; k++) { try { execFileSync("gh", ["issue", "create", "-R", repo, "--title", sT, "--body", sB], { stdio: "inherit" }); break; } catch (e) { await sleep(5000); } }
    }
    fs.mkdirSync(DDIR, { recursive: true });
    hist.updated = new Date().toISOString();
    fs.writeFileSync(path.join(DDIR, "history.json"), JSON.stringify(hist));
    fs.writeFileSync(path.join(DDIR, `${today}.json`), JSON.stringify({ date: today, run_at: new Date().toISOString(), rule: `both methods: decision state below or in_range, long-term score >= ${BOTH_MIN} (full)`, results: results.map(r => ({ ...r, passes: passes(r) })), alerts: opened }, null, 1));
    for (const r of results) console.log(`${r.region} ${r.sym.padEnd(10)} ${r.slot.padEnd(9)} ${r.state || "∅"}  LT ${r.lt ?? "∅"}  ${"★".repeat(passes(r).length)}  ${r.status}${r.intraday ? " (intraday)" : ""}`);
    console.log(`Discovery ${today}: ${results.filter(r => r.state && r.state !== "none").length}/${results.length} with a conclusion, ${alerts.length} starred, summary issue only`);
    return;
  }
  console.log("usage: discovery.mjs universe [--force] | pick --out FILE | finish --picks FILE --run FILE");
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
