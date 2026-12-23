// Watchlist edits from the page (4 Dec 2026): the "+ Watchlist" / "− Watchlist" chip in index.html opens a pre-filled GitHub
// issue titled "Watchlist: add SYM" or "Watchlist: remove SYM". The workflow watchlist-edit.yml (issues opened by the repo
// owner only) runs this script, which edits watchlist.txt; the workflow commits, comments and closes the issue.
// Usage: TITLE="Watchlist: add NVDA" node scripts/watchlist-edit.mjs   → prints a one-line result; exit 0 changed, 3 no change, 2 bad title
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const parseTitle = t => {
  const m = /^\s*Watchlist:\s*(add|remove)\s+([A-Za-z0-9^][A-Za-z0-9.\-=^]{0,19})\s*$/.exec(t || "");
  return m ? { op: m[1].toLowerCase(), sym: m[2].toUpperCase().replace(/^([A-Z]{1,5})\.([AB])$/, "$1-$2") } : null;   // BRK.B → BRK-B, as clsSym in index.html
};
const SECTION = "# --- Added from the page ---";
const first = l => l.replace(/#.*/, "").trim().split(/\s+/)[0].toUpperCase();

// → { text, changed, msg }
export function editWatchlist(text, op, sym) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  const has = lines.some(l => first(l) === sym);
  if (op === "add") {
    if (has) return { text, changed: false, msg: `${sym} is already on the watchlist` };
    if (!lines.includes(SECTION)) lines.push("", SECTION);
    lines.push(sym);
    return { text: lines.join("\n") + "\n", changed: true, msg: `${sym} added to the watchlist` };
  }
  if (!has) return { text, changed: false, msg: `${sym} is not on the watchlist` };
  const out = lines.filter(l => first(l) !== sym);
  return { text: out.join("\n") + "\n", changed: true, msg: `${sym} removed from the watchlist` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const p = parseTitle(process.env.TITLE);
  if (!p) { console.log('Title not understood: use "Watchlist: add SYMBOL" or "Watchlist: remove SYMBOL" (Yahoo symbol, e.g. ASML.AS).'); process.exit(2); }
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "watchlist.txt");
  const r = editWatchlist(fs.readFileSync(file, "utf8"), p.op, p.sym);
  if (r.changed) fs.writeFileSync(file, r.text);
  console.log(r.msg);
  process.exit(r.changed ? 0 : 3);
}
