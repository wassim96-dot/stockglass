// Weekly closes of the frozen test list → data/forward/universe.json (25 Dec 2026, independent audit F03). Used only by scripts/forward_test.py; list: data/forward/universe-list.json.
// Each week keeps the closes it was given: a week already saved is never rewritten, except for a split, which rescales the earlier closes of that stock and is noted.
// Usage: node scripts/forward_prices.mjs   (weekly job, before forward_test.py universe)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { yahooChart, sleep } from "./lib/net.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), D = path.join(ROOT, "data", "forward"), OUT = path.join(D, "universe.json");
const monday = t => { const d = new Date(t); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
// one Yahoo chart answer → { "Monday of the week": last close of that week }, finished weeks only (up to `today`)
export function weeks(res, today) {
  const t = res.timestamp || [], c = res.indicators?.quote?.[0]?.close || [], o = {}, now = monday(Date.parse(today + "T00:00:00Z")), fri = new Date(Date.parse(today + "T00:00:00Z")).getUTCDay();
  t.forEach((s, i) => { const v = c[i], w = monday(s * 1e3); if (v > 0 && (w < now || (w === now && (fri === 6 || fri === 0)))) o[w] = +v.toPrecision(7); });
  return o;
}
// same rule as realSplit in index.html: a spin-off shows up as an odd ratio and creates no share
export function realSplit(q) { if (!(q > 0)) return false; for (let n = 2; n <= 50; n++) for (const x of [n, 1 / n, n / 2, 2 / n]) if (x !== 1 && Math.abs(x / q - 1) < .01) return true; return q > 50 || q < .02; }   // wider: this ratio is measured on rounded prices
// saved weeks + new weeks: old ones stay; when the overlap shows one common ratio of 1.4 or more (a split), the saved ones are rescaled
export function merge(old = {}, add = {}) {
  const both = Object.keys(old).filter(w => add[w] > 0), q = both.map(w => add[w] / old[w]).sort((a, b) => a - b), m = q.length ? q[q.length >> 1] : 1, split = (m > 1.4 || m < .72) && q.every(x => Math.abs(x / m - 1) < .02);
  const base = split ? Object.fromEntries(Object.entries(old).map(([w, v]) => [w, +(v * m).toPrecision(7)])) : old, out = { ...add, ...base };
  return { w: Object.fromEntries(Object.entries(out).sort(([a], [b]) => a < b ? -1 : 1).slice(-215)), split: split && realSplit(m) ? +m.toPrecision(4) : null };
}
async function main() {
  const L = JSON.parse(fs.readFileSync(path.join(D, "universe-list.json"), "utf8")), today = new Date().toISOString().slice(0, 10); let U = { weeks: {}, splits: [] }; try { U = JSON.parse(fs.readFileSync(OUT, "utf8")); } catch {}
  let ok = 0; for (const s of ["SPY", ...L.stocks.map(x => x.sym)]) {
    try { const r = await yahooChart(s, U.weeks[s] ? "1y" : "5y"); if (!r) continue; const m = merge(U.weeks[s], weeks(r, today)); U.weeks[s] = m.w; if (m.split) U.splits.push({ sym: s, seen: today, ratio: m.split }); ok++; } catch (e) { console.log(s, e.message); }
    await sleep(120);
  }
  if (ok < .6 * L.stocks.length) { console.log(`forward prices: only ${ok} of ${L.stocks.length} stocks answered: nothing saved this week`); return; }
  U.updated = new Date().toISOString(); fs.writeFileSync(OUT, JSON.stringify(U)); console.log(`forward prices: ${ok} of ${L.stocks.length + 1} series`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
