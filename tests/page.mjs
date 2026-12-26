// Runs the whole of index.html in Node, without a browser and without the network: a stand-in for the few browser objects it uses, a frozen clock and
// answers served from a table. The weekly batch (?batch=1) then works exactly as on GitHub: same loading, merging, scoring and decision code.
// Used by tests/run.mjs ("whole page"); by hand: node tests/page.mjs [index.html] prints each result as one line of JSON.
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import zlib from "node:zlib"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const fixture = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/fixtures/page/inputs.json.gz"))));

// an element that accepts everything the page does to it and shows nothing
function el() {
  const own = {}, f = () => {};
  const p = new Proxy(function () {}, {
    get: (_, k) => k in own ? own[k] : k === "style" || k === "dataset" ? (own[k] = {}) : k === "classList" ? { add: f, remove: f, toggle: f, contains: () => false }
      : k === "querySelectorAll" || k === "getElementsByTagName" ? () => [] : k === "children" || k === "childNodes" ? [] : k === "getBoundingClientRect" ? () => ({ top: 0, left: 0, width: 390, height: 0, right: 0, bottom: 0 })
      : k === "innerHTML" || k === "textContent" || k === "value" || k === "className" || k === "id" ? "" : k === "closest" ? () => null : k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined
      : typeof k === "string" && /^(offset|client|scroll)(Top|Left|Width|Height)$/.test(k) ? 0 : typeof k === "string" && /^(get|has|set|add|remove|append|insert|replace|query|create|focus|blur|click|scroll|matches|contains)/.test(k) ? (k.startsWith("get") ? () => null : k.startsWith("has") || k === "matches" || k === "contains" ? () => false : () => el()) : undefined,
    set: (_, k, v) => { own[k] = v; return true; }, deleteProperty: (_, k) => delete own[k], apply: () => el(),
  });
  return p;
}

// url → key of the answer table: the page's own data files by path, Yahoo's by kind and symbol
export function keyOf(url) {
  let u = String(url);
  for (let i = 0; i < 2 && /[?&](url|quest)=https?%3A/.test(u); i++) u = decodeURIComponent(u.replace(/^.*?[?&](url|quest)=/, ""));
  u = u.replace(/^https:\/\/r\.jina\.ai\//, "");
  if (!/^https?:/.test(u)) return u.split("?")[0];
  const x = new URL(u), last = decodeURIComponent(x.pathname.split("/").pop());
  if (/finance\.yahoo\.com$/.test(x.hostname)) {
    if (x.pathname.includes("/chart/")) return `chart ${last} ${x.searchParams.get("range")} ${x.searchParams.get("interval")}`;
    if (x.pathname.includes("/timeseries/")) return `accounts ${last}`; if (x.pathname.includes("quoteSummary")) return `summary ${last}`; if (x.pathname.includes("finance/search")) return `search ${x.searchParams.get("q")}`;
  }
  return u;
}

// open: a symbol opened as on a phone (no batch); store: what the browser kept from an earlier visit. Gives back every list of cards the page drew, in order.
export async function runPage({ html, symbols, answers, now, sources = {}, open = "", store = new Map() }) {
  // dated yields and exchange rates (engine v13): fixed test figures unless a test gives its own
  const d2 = new Date(Date.parse(now) - 2 * 864e5).toISOString().slice(0, 10); answers = { "data/rates.json": { y10: Object.fromEntries([["USD", 5], ["EUR", 3.3], ["GBP", 5.2], ["CHF", .6], ["DKK", 3.2], ["SEK", 3], ["NOK", 4.2], ["CAD", 3.7], ["JPY", 2.6], ["PLN", 6.2]].map(([c, v]) => [c, { v, date: d2 }])), fx: { date: d2, per_eur: { EUR: 1, USD: 1.17, GBP: .87, CHF: .93, DKK: 7.47, SEK: 11, NOK: 11.6, CAD: 1.61, JPY: 183, PLN: 4.23, HKD: 9.1 } } }, "data/ftt-fr.json": JSON.parse(fs.readFileSync(path.join(ROOT, "data/ftt-fr.json"), "utf8")), ...answers };
  const src = f => sources[f] ?? fs.readFileSync(path.join(ROOT, f), "utf8"), T0 = Date.parse(now), real = Date.now();
  // frozen clock that still moves on a little, so timeouts and "seconds" behave
  class D extends Date { constructor(...a) { a.length ? super(...a) : super(T0 + (Date.now() - real)); } static now() { return T0 + (Date.now() - real); } }
  D.now = () => T0 + (globalThis.Date.now() - real);
  const doc = { readyState: "complete", hidden: false, documentElement: el(), body: el(), head: el(), activeElement: { tagName: "BODY" }, getElementById: id => ids[id] || (ids[id] = el()), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener: () => {}, createTreeWalker: () => ({ nextNode: () => null }) }, ids = {}, missing = new Set();
  const w = { document: doc, location: { search: open ? `?s=${open}` : `?batch=1&watchlist=${symbols.join(",")}`, href: "http://test/index.html" }, URLSearchParams, URL, AbortController, Blob: class {}, console: { log() {}, warn() {}, error() {} }, navigator: {},
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, Date: D, TextDecoder, TextEncoder, structuredClone,
    clearTimeout: t => clearTimeout(t), requestAnimationFrame: f => setTimeout(f, 0), matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => "" }), innerWidth: 390, scrollTo() {},
    fetch: async u => { const k = keyOf(u), a = answers[k]; if (a === undefined) { missing.add(k); return { ok: false, status: 404, json: async () => { throw Error("404"); }, text: async () => "" }; } const t = JSON.stringify(a); return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => typeof a === "string" ? a : t, headers: { get: () => null } }; } };
  // short waits end at once; time limits (5 s and more) stay out of the way
  w.setTimeout = (f, t) => { const long = (t || 0) >= 5000, h = setTimeout(f, long ? 30000 : 0); if (long) h.unref(); return h; };
  w.setInterval = () => 0; const drawn = w.__drawn = []; w.window = w; w.self = w; w.globalThis = w; const ctx = vm.createContext(w);
  for (const f of ["regime.js", "decision.js", "view.js"]) vm.runInContext(src(f), ctx, { filename: f });
  w.__cards = {}; vm.runInContext("{const V=window.SGView;window.SGView=Object.assign({},V,{create:()=>({set:c=>{__cards.last=c;__drawn.push(JSON.stringify(c))},update(){},toggleAll(){},anyOpen:()=>false})})}", ctx);   // drawing is tested elsewhere; the page only hands over its cards
  // the batch hides a stock's error on purpose; here it must show
  const HIDE = "if(S.sym===sym)draw()}catch(e){}", errors = [], tiles = w.__tiles = {}; if (!html.includes(HIDE)) throw Error("tests/page.mjs: the batch loop of index.html has changed"); w.__err = (s, e) => errors.push(`${s}: ${e && e.message}`);
  html = html.replace(HIDE, "if(S.sym===sym){draw();__tiles[sym]=Object.fromEntries([\"1W\",\"1M\",\"1Y\"].map(p=>[p,perfOf(p)]));__tiles[sym].old=[S.bal,S.auIn&&S.fq,S.nEst,S.adrK,S.clsWarn].filter(Boolean).length;__tiles[sym].alt=Object.fromEntries(Object.entries(S.v||{}).filter(([,v])=>v&&v.alt).map(([k,v])=>[k,v.alt]))}}catch(e){__err(sym,e)}");
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  for (const s of scripts) vm.runInContext(s, ctx, { filename: "index.html" });
  if (open) { const stop = Date.now() + 60000, on = x => vm.runInContext(x, ctx); while (on("S.loading!==false")) { if (Date.now() > stop) throw Error("the page did not finish loading"); await new Promise(r => setTimeout(r, 5)); } await new Promise(r => setTimeout(r, 350)); return { drawn: drawn.map(x => JSON.parse(x)), store, stale: !!on("S.stale") }; }
  const end = Date.now() + 60000; while (!(w.SG_BATCH && w.SG_BATCH.done)) { if (Date.now() > end) throw Error(`the batch did not finish (${w.SG_BATCH ? w.SG_BATCH.results.length : 0} of ${symbols.length})`); await new Promise(r => setTimeout(r, 5)); }
  for (const r of w.SG_BATCH.results) r.tiles = tiles[r.sym];   // the 1W, 1M and 1Y tiles at the top of the page, and the rows that name the decision's own figure
  return { batch: JSON.parse(JSON.stringify(w.SG_BATCH)), missing: [...missing], errors };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const F = fixture(), r = await runPage({ html: fs.readFileSync(process.argv[2] || path.join(ROOT, "index.html"), "utf8"), symbols: F.symbols, answers: F.answers, now: F.now });
  for (const x of r.batch.results) console.log(JSON.stringify(x)); process.exit(0);
}
