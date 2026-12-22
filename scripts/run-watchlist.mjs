// Weekly watchlist run: serves the site locally, opens index.html?batch=1 in headless Chromium,
// waits until every ticker is done, then writes data/runs/<date>.json, data/latest.json and data/runs/index.json.
// Usage: node scripts/run-watchlist.mjs   (needs: npm i playwright && npx playwright install chromium)
// Env: WATCHLIST=A,B,C (instead of watchlist.txt); RUN_FILE=path writes only that file (the Discovery job), not data/runs or latest.json;
// RUN_MINUTES (default 75) stops the batch and saves what it has.
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { saveFiles } from "./lib/save-files.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = 8765;
const TYPES = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".json": "application/json", ".js": "text/javascript" };

// Local server for the batch page (29 Nov 2026, security check H1/L4): loopback only, never a dot-path (.git/config holds the
// job's push token, .github the workflows), and a malformed request gets 400 instead of ending the process.
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) { res.writeHead(400); return res.end(); }
  const f = path.join(ROOT, p === "/" ? "index.html" : p);
  if (p.split(/[\/\\]/).some(s => s.startsWith(".")) || (f !== ROOT && !f.startsWith(ROOT + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).on("error", () => res.destroy()).pipe(res);
}).listen(PORT, "127.0.0.1");

// Web security off so the page can also call Yahoo / SEC / Nasdaq directly (no CORS relay needed on GitHub's servers).
const browser = await chromium.launch({ args: ["--disable-web-security", "--disable-features=IsolateOrigins,site-per-process"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", e => console.log("page error:", e.message));

// Yahoo's fund data (quoteSummary) needs a session cookie + "crumb", which a browser page cannot obtain through CORS relays.
// On GitHub's servers we get them once in Node and answer the page's quoteSummary requests with them.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
let yCookie = null, yCrumb = null;
async function yahooAuth() {
  const a = await fetch("https://fc.yahoo.com/", { headers: { "user-agent": UA }, redirect: "manual", signal: AbortSignal.timeout(20000) }).catch(() => null);
  yCookie = a ? (a.headers.get("set-cookie") || "").split(";")[0] : "";
  const b = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", { headers: { "user-agent": UA, cookie: yCookie }, signal: AbortSignal.timeout(20000) });
  yCrumb = b.ok ? (await b.text()).trim() : null;
  console.log("Yahoo crumb:", yCrumb ? "ok" : "unavailable (" + b.status + ")");
}
await page.route(/^https:\/\/query[12]\.finance\.yahoo\.com\/v10\/finance\/quoteSummary\//, async route => {
  try {
    if (yCrumb === null) await yahooAuth();
    const u = new URL(route.request().url());
    if (yCrumb) u.searchParams.set("crumb", yCrumb);
    let r = await fetch(u, { headers: { "user-agent": UA, cookie: yCookie || "" }, signal: AbortSignal.timeout(25000) });
    if (r.status === 401) { await yahooAuth(); if (yCrumb) u.searchParams.set("crumb", yCrumb); r = await fetch(u, { headers: { "user-agent": UA, cookie: yCookie || "" }, signal: AbortSignal.timeout(25000) }); }
    await route.fulfill({ status: r.status, body: await r.text(), headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
  } catch (e) { await route.fulfill({ status: 502, body: "{}", headers: { "access-control-allow-origin": "*" } }); }
});

const extra = process.env.WATCHLIST ? "&watchlist=" + encodeURIComponent(process.env.WATCHLIST) : "";
await page.goto(`http://127.0.0.1:${PORT}/index.html?batch=1&direct=1${extra}`, { waitUntil: "domcontentloaded" });

const deadline = Date.now() + (+process.env.RUN_MINUTES || 75) * 60 * 1000;
let last = -1;
while (Date.now() < deadline) {
  const st = await page.evaluate(() => window.SG_BATCH ? { done: window.SG_BATCH.done, n: window.SG_BATCH.results ? window.SG_BATCH.results.length : 0, total: window.SG_BATCH.total } : null);
  if (st && st.n !== last) { last = st.n; console.log(`progress ${st.n}/${st.total}`); }
  if (st && st.done) break;
  await new Promise(r => setTimeout(r, 5000));
}
const batch = await page.evaluate(() => window.SG_BATCH);
await browser.close(); server.close();
if (!batch || !batch.results) { console.error("No results produced"); process.exit(1); }

const day = /^\d{4}-\d{2}-\d{2}$/.test(process.env.RUN_DAY || "") ? process.env.RUN_DAY // a Saturday backup run keeps Friday's date
  : new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }); // YYYY-MM-DD, Paris date
let market = null;
try { const m = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "market.json"), "utf8")); delete m.history; market = m; } catch (e) {}
const out = { date: day, run_at: new Date().toISOString(), seconds: batch.seconds, total: batch.total, market, results: batch.results };
if (process.env.RUN_FILE) {   // Discovery job: its own file only, the watchlist history stays untouched
  fs.mkdirSync(path.dirname(path.resolve(process.env.RUN_FILE)), { recursive: true });
  fs.writeFileSync(path.resolve(process.env.RUN_FILE), JSON.stringify({ ...out, market: null }));
  for (const r of batch.results) console.log(`${r.sym.padEnd(12)} ${r.decision?.state || "∅"}  LT ${r.long_term?.score ?? "∅"}  ST ${r.timing?.score ?? "∅"}  ${r.status}`);
  process.exit(0);
}
const dir = path.join(ROOT, "data", "runs");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${day}.json`), JSON.stringify(out));
fs.writeFileSync(path.join(ROOT, "data", "latest.json"), JSON.stringify(out));
const runs = fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort();
fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ runs }));

const saved = saveFiles(batch, ROOT, day);
console.log(`Saved price history for ${saved.bars} and analyst snapshots for ${saved.analyst} symbols → data/bars, data/analyst`);

const scored = batch.results.filter(r => r.status === "scored").length;
const priced = batch.results.filter(r => r.status !== "no data" && !String(r.status).startsWith("error")).length;
console.log(`Done: ${batch.results.length} tickers, ${scored} scored, ${priced} with data, in ${batch.seconds}s → data/runs/${day}.json`);
for (const r of batch.results) console.log(`${r.sym.padEnd(12)} ${String(r.kind || "").padEnd(7)} ${(r.decision?.state || "∅").padEnd(10)} LT ${r.long_term?.score ?? "∅"}  TM ${r.timing?.score ?? "∅"}  ${r.status}  via ${JSON.stringify(r.sources || {})}`);
