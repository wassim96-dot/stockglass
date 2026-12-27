// Phase-change alerts (run by the daily workflows): compares today's phase with the last alerted one, kept in
// data/alert-state.json, and writes alert-title.txt / alert-body.md when it changed (the workflow then opens a GitHub
// issue, which the GitHub app pushes to the owner's phone). Usage: node scripts/phase-alert.mjs fear|crypto
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const kind = process.argv[2];
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8")); } catch { return null; } };
const state = read("data/alert-state.json") || {};
const out = [];   // [title, body]
const SITE = "https://wassim96-dot.github.io/stockglass/";
// "History" line: what followed the phase in the past (backtests 2007–2026 for fear, BTC 2012–2026 / ETH 2017–2026 for crypto;
// see the stock-verdict skill references). It says what happened, never what to do (clean-up audit of 22 Dec 2026, item 15).
const FEAR_OPP = {
  fading: "🟢 **History: favourable.** Confirmed fading fear preceded the best 3-month market returns in both 2007–2016 and 2016–2026, with the smallest follow-on drops.",
  fading_unconfirmed: "🟡 **History: not confirmed.** Fear is easing, but credit is still widening, the market made a new low or it is in a bear market: in 2008 and 2022 such pauses came before further falls.",
  early: "🔴 **History: unfavourable.** The first days of a panic were usually not the bottom: average returns were normal, but the deepest drops followed.",
  peak: "🟡 **History: mixed.** Fear has lasted; returns afterwards were slightly above average overall but below average in 2007–2016, with large swings.",
  after: "⚪ **History: no edge from fear.** Returns after a scare ended were slightly below average.",
  calm: "⚪ **History: no signal from fear.**"
};
const CRYPTO_OPP = {
  accumulation: "🟡 **History: few cases.** Price is below holders' average cost. STAT, but these days come from only a handful of separate cycles, so this says little about the next one. The trend was usually still down, and the phase lasted months at times.",
  bull: "🟡 **History: trend phase.** Holders in profit but not euphoric: positive on average, with more risk late in the trend.",
  bear: "🔴 **History: the weakest phase.** Median one-year return: Bitcoin −9%, Ethereum −26%. Past bull markets returned only after price fell below holders' average cost (accumulation).",
  distribution: "🔴 **History: unfavourable.** Holders sit on large profits; one-year returns from here have been poor since 2019."
};
const STAT = { btc: "Bitcoin was higher a year later on 98–100% of such days, 2012–2026", eth: "Ethereum was higher a year later on 70–96% of such days, depending on the period, 2017–2026" };
const copp = (a, ph) => (CRYPTO_OPP[ph] || "").replace("STAT", STAT[a] || "");
if (kind === "fear") {
  const m = read("data/market.json");
  if (m && m.phase) {
    const prev = state.fear?.phase;
    if (prev && prev !== m.phase) {
      const fc = m.fading_checks;
      out.push([`Fear alert: ${m.phase_label} (was ${state.fear.label})`,
        [`**Market fear phase changed: ${state.fear.label} → ${m.phase_label}** (data of ${m.date})`, "",
         `- Fear score **${m.score}/10, ${m.label}** (premium ${m.premium_score}/10, phase ${m.phase_score}/10)`,
         `- VIX ${m.vix} · VIX/VIX3M ${m.vix_vix3m ?? "∅"}${m.stress_days ? ` · day ${m.stress_days} of stress` : ""}`,
         fc ? `- Fading checks: credit ${fc.credit_easing === false ? "still widening" : fc.credit_easing ? "easing" : "n/a"}, new 20-day low ${fc.new_low_5d ? "yes" : "no"}, bear market ${fc.bear_state ? "yes" : "no"}` : null,
         m.risk_flag ? "- ⚠️ High-risk entry (early fear)" : null, "", FEAR_OPP[m.phase] || null, "", m.note, "",
         `StockGlass: ${SITE} · Rule-based screen on public data, not investment advice.`, "", "@wassim96-dot"].filter(x => x != null).join("\n")]);
    }
    state.fear = { phase: m.phase, label: m.phase_label, date: m.date };
  }
}
if (kind === "crypto") {
  const c = read("data/crypto.json");
  state.crypto = state.crypto || {};
  for (const [a, nm] of [["btc", "Bitcoin"], ["eth", "Ethereum"]]) {
    const r = c?.assets?.[a];
    if (!r || !r.phase) continue;
    const lab = c.phases[r.phase].label, prev = state.crypto[a];
    if (prev && prev.phase !== r.phase) {
      out.push([`Crypto alert: ${nm} ${lab} (was ${prev.label})`,
        [`**${nm} cycle phase changed: ${prev.label} → ${lab}** (data of ${r.date})`, "",
         r.mvrv != null ? `- MVRV ${r.mvrv}${r.mvrv_7d != null ? ` (7-day average ${r.mvrv_7d})` : ""} · holders' average cost ${Math.round(r.realized_price).toLocaleString("en-US")} USD · price ${Math.round(r.price).toLocaleString("en-US")} USD · 200-day average ${Math.round(r.ma200).toLocaleString("en-US")} USD` : null,
         r.phase === "accumulation" && r.past_accumulation?.median_days ? `- Past accumulation phases for ${nm} lasted ${r.past_accumulation.min_days}–${r.past_accumulation.max_days} days (median ${r.past_accumulation.median_days}); prices often kept falling during them.` : null,
         "- The phase changes only after 7 days in a row outside the old one, so this is not a one-day move.",
         "", copp(a, r.phase) || null, "", c.phases[r.phase].note, "",
         `StockGlass: ${SITE} · Rule-based screen on public data, not investment advice.`, "", "@wassim96-dot"].filter(x => x != null).join("\n")]);
    }
    state.crypto[a] = { phase: r.phase, label: lab, date: r.date };
  }
}
if (process.env.TEST_ALERT === "true" && !out.length) {   // manual test from the Actions tab: sends one alert with today's reading
  const m = read("data/market.json"), c = read("data/crypto.json");
  out.push([`Test alert: StockGlass phase alerts are working`, [`This is a test. You will get an issue like this whenever the market fear phase or the Bitcoin/Ethereum cycle phase changes.`, "",
    m ? `- Market fear now: ${m.phase_label}, ${m.score}/10 ${m.label} (VIX ${m.vix}, ${m.date})` : null, m ? "  " + (FEAR_OPP[m.phase] || "") : null,
    c?.assets?.btc ? `- Bitcoin: ${c.phases[c.assets.btc.phase].label}${c.assets.btc.phase_age ? `, day ${c.assets.btc.phase_age.days} (since ${c.assets.btc.phase_age.since})` : ""} (MVRV ${c.assets.btc.mvrv})` : null, c?.assets?.btc ? "  " + copp("btc", c.assets.btc.phase) : null,
    c?.assets?.eth ? `- Ethereum: ${c.phases[c.assets.eth.phase].label}${c.assets.eth.phase_age ? `, day ${c.assets.eth.phase_age.days} (since ${c.assets.eth.phase_age.since})` : ""} (MVRV ${c.assets.eth.mvrv})` : null, c?.assets?.eth ? "  " + copp("eth", c.assets.eth.phase) : null, "",
    `You can close this issue.`, "", "@wassim96-dot"].filter(x => x != null).join("\n")]);
}
fs.writeFileSync(path.join(ROOT, "data/alert-state.json"), JSON.stringify(state, null, 1));
fs.rmSync(path.join(ROOT, "alerts"), { recursive: true, force: true });
if (out.length) {
  fs.mkdirSync(path.join(ROOT, "alerts"));
  out.forEach(([t, b], i) => { fs.writeFileSync(path.join(ROOT, `alerts/${i}.title`), t); fs.writeFileSync(path.join(ROOT, `alerts/${i}.md`), b); });
}
console.log(out.length ? `${out.length} alert(s): ${out.map(x => x[0]).join(" | ")}` : `no phase change (${kind})`);
