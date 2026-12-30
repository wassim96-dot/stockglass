/* StockGlass shared module (27 Nov 2026), loaded by index.html and today.html; the stock-verdict skill has the same rules in
   scripts/regime.py. Nothing here changes a score except liveFear(), which recomputes the market-fear reading from today's quotes
   with the exact rules of scripts/market-fear.mjs (the nightly job), so the entry-timing score uses the live reading and the saved
   readings are shown for comparison.
   - liveFear(hist, live): fear phase and score for a live row appended to data/market-history.json
   - fearAt(hist, i): score of a saved row (for "vs last close" and "vs a week ago")
   - fearZone(F), creditZone(cc): plain, colour-coded readings vs history (stress, easing, bull run, bearish risk); not forecasts, never a call on a market low
   - creditLive(cc, live): today's high-yield and investment-grade spreads estimated from FRED's last value and the bond funds' move
   - ratesRead(rg), inflationRead(rg): Market Regime panel lines from data/regime.json
   - btcCycle(asset, funding, fng): BTC Cycle panel (unscored), from data/crypto-history.json (Coin Metrics Community)
   - glossInit(G): tap any indicator or line to open a short beginner explanation (data/glossary.json, same file as the skill) */
(function (W) {
  "use strict";
  const PH = { calm: [5, "Calm"], early: [5, "Early fear"], peak: [5.5, "Peak stress"], fading: [7.5, "Fading fear (confirmed)"], fading_unconfirmed: [5.5, "Fading fear (unconfirmed)"], after: [4.5, "After fear"] };
  const STRESS = new Set(["early", "peak", "fading", "fading_unconfirmed"]);
  const isN = v => typeof v === "number" && isFinite(v);
  const C = { good: "var(--good)", bad: "var(--bad)", warn: "var(--warn)", ink: "var(--ink2)" };

  /* ---------- market fear ---------- */
  function rowsOf(hist) {
    const c = {}; hist.columns.forEach((k, i) => c[k] = i);
    return hist.rows.map(r => ({ date: r[c.date], vix: r[c.vix], vix3m: r[c.vix3m], spx: r[c.spx], rvhar: r[c.rvhar], vrp: r[c.vrp], credit: r[c.credit], phase: r[c.phase], bear: !!r[c.bear] }));
  }
  function scoreAt(R, i, vrp) {          // premium percentile over the last 10 years (5 if less), same as reading()
    const n = i + 1, win = R.slice(Math.max(0, n - (n >= 2520 ? 2520 : 1260)), n), v = vrp ?? R[i].vrp;
    const pv = win.filter(s => s.vrp < v).length / win.length, pk = win.filter(s => s.vix < R[i].vix).length / win.length;
    const prem = 3 + 4 * pv, ph = PH[R[i].phase][0], score = +(0.3 * prem + 0.7 * ph).toFixed(1);
    return { pv, pk, prem, ph, score, label: score >= 6.5 ? "Supportive" : score <= 4.5 ? "Unsupportive" : "Neutral", years: win.length / 252 };
  }
  function fearAt(hist, back = 0) {
    const R = rowsOf(hist).filter(r => r.vrp != null), i = R.length - 1 - back; if (i < 300) return null;
    const s = scoreAt(R, i);
    return { date: R[i].date, vix: R[i].vix, phase: R[i].phase, phase_label: PH[R[i].phase][1], score: s.score, label: s.label, vix_pct: Math.round(s.pk * 100), vrp_pct: Math.round(s.pv * 100) };
  }
  /* live = {date, vix, vix3m?, spx?, credit? (HYG/IEF ratio), t} — missing pieces fall back to the last close */
  function liveFear(hist, live) {
    let R = rowsOf(hist).filter(r => r.vrp != null); if (R.length < 600 || !live || !isN(live.vix)) return null;
    if (R[R.length - 1].date >= live.date) R = R.slice(0, -1);   // today's close already saved: recompute today from the live quotes
    const P = R[R.length - 1];
    const L = { date: live.date, vix: live.vix, vix3m: isN(live.vix3m) ? live.vix3m : P.vix3m, spx: isN(live.spx) ? live.spx : P.spx, credit: isN(live.credit) ? live.credit : P.credit, rvhar: P.rvhar };
    L.vrp = L.vix * L.vix - L.rvhar;
    const A = R.concat([L]), i = A.length - 1, yr = A.slice(Math.max(0, i - 251), i + 1);
    const pct = (arr, x) => arr.filter(a => a < x).length / arr.length;
    const stress = (L.vix3m && L.vix / L.vix3m > 1) || pct(yr.map(x => x.vix), L.vix) >= 0.9;
    const hi52 = Math.max(...yr.map(x => x.spx)), ago = A[i - 251] && A[i - 251].spx;
    L.bear = L.spx < 0.85 * hi52 && ago != null && L.spx < ago;
    L.new_low5 = A.slice(i - 4, i + 1).some((x, k) => { const at = i - 4 + k; return x.spx <= Math.min(...A.slice(Math.max(0, at - 19), at + 1).map(y => y.spx)); });
    const cw = A.slice(i - 19, i + 1).map(x => x.credit).filter(x => x != null);
    L.credit_easing = L.credit == null || cw.length < 10 ? null : L.credit > Math.min(...cw);
    let age = 0, peak = 0, last = -999;
    for (let k = R.length - 1; k >= 0 && STRESS.has(R[k].phase); k--) { age++; peak = Math.max(peak, R[k].vix); }
    for (let k = R.length - 1; k >= 0; k--) if (STRESS.has(R[k].phase)) { last = k; break; }
    if (stress) { age = age ? age + 1 : 1; peak = age === 1 ? L.vix : Math.max(peak, L.vix); } else age = 0;
    if (!stress) L.phase = i - last <= 20 ? "after" : "calm";
    else if (age <= 5 && L.vix >= 0.95 * peak) L.phase = "early";
    else if (L.vix <= 0.85 * peak) L.phase = (L.credit_easing === true && !L.new_low5 && !L.bear) ? "fading" : "fading_unconfirmed";
    else L.phase = "peak";
    const s = scoreAt(A, i), w200 = A.slice(-200), ma200 = w200.reduce((a, x) => a + x.spx, 0) / w200.length, a24 = A[i - 504] && A[i - 504].spx;
    return { live: true, t: live.t, date: L.date, vix: +L.vix.toFixed(2), vix3m: L.vix3m != null ? +(+L.vix3m).toFixed(2) : null, vix_vix3m: L.vix3m ? +(L.vix / L.vix3m).toFixed(3) : null,
      vrp: +L.vrp.toFixed(1), vrp_pct: Math.round(s.pv * 100), vix_pct: Math.round(s.pk * 100), window_years: +s.years.toFixed(1), phase: L.phase, phase_label: PH[L.phase][1],
      stress_days: age, vix_peak: stress ? peak : null, risk_flag: L.phase === "early", premium_score: +s.prem.toFixed(1), phase_score: s.ph, score: s.score, label: s.label,
      fading_checks: L.phase.startsWith("fading") ? { credit_easing: L.credit_easing, new_low_5d: L.new_low5, bear_state: L.bear } : null,
      market: { index: "S&P 500", above_200d: L.spx > ma200, ret_24m: a24 ? +((L.spx / a24 - 1) * 100).toFixed(1) : null, bear_state: L.bear },
      used: { vix3m: isN(live.vix3m), spx: isN(live.spx), credit: isN(live.credit) } };
  }

  /* ---------- historical zones (context, never scored) ---------- */
  function fearZone(F) {
    if (!F) return null;
    const v = F.vix, p = F.vix_pct, up = F.market && F.market.above_200d, bear = F.market && F.market.bear_state;
    let z;
    if (F.phase === "early") z = ["Bearish phase starting", C.bad, "Fear has just begun. In past stress episodes the deepest follow-on drops came after the first days of fear."];
    else if (F.phase === "peak" && v >= 40) z = ["Panic zone: extreme fear", C.warn, "VIX closes above 40 happened in 2008–09, 2010, 2011, 2015, 2020 and 2025; in late 2008 prices still fell much further after the first one. Extreme fear does not mark a turning point by itself."];
    else if (F.phase === "peak") z = ["Stress peak", C.warn, "Fear is at a stress level. After past peaks markets often retested their lows; nothing here says the decline is over."];
    else if (F.phase === "fading") z = ["Fear fading, credit stable", C.good, "Fear is fading with credit stable and no new low, as in the 2009, 2016, 2020 and 2022–23 recoveries; in other episodes the easing did not last. Easing fear does not show that the decline is over."];
    else if (F.phase === "fading_unconfirmed") z = ["Fear easing, credit not confirming", C.warn, "Fear is easing, but credit is still widening, the market made a new low or it is in a bear state: in 2008 and 2022 such pauses were followed by new lows."];
    else if (F.phase === "after") z = ["Recovery stage after stress", C.ink, "Stress ended within the last month; returns right after have been below average."];
    else if (up && p != null && p <= 10) z = ["Late bull: complacency", C.warn, "Very low VIX with the market in an uptrend. Sharp corrections have started from such calm (January 2018, July 2024)."];
    else if (up && !bear) z = ["Bull-market conditions", C.good, "Calm volatility with the S&P 500 above its 200-day average: the usual backdrop of bull runs."];
    else z = ["Quiet downtrend", C.bad, "Calm volatility but the S&P 500 below its 200-day average: bear markets have calm stretches too."];
    if (bear) z[2] += " Bear state: the S&P 500 is more than 15% below its 52-week high with a negative 12-month return.";
    return { tag: z[0], col: z[1], txt: z[2] + " Based on history, not a forecast." };
  }
  function creditZone(cc) {
    const sp = cc && cc.spreads, H = sp && sp.hy; if (!H || !isN(H.value)) return null;
    const lv = H.value, c4 = H.chg_4w, c1 = H.chg_1w, wid = (isN(c4) && c4 >= 0.4) || (isN(c1) && c1 >= 0.2), nar = isN(c4) && c4 <= -0.4;
    let z;
    if (wid && lv < 4.5) z = ["Bearish risk: stress building from tight levels", C.bad, `The high-yield spread (${lv.toFixed(2)}%) is widening from a tight level. In 2007, 2015 and early 2022 this came before or with stock declines.`];
    else if (wid) z = ["Credit stress, still widening", C.bad, `The high-yield spread (${lv.toFixed(2)}%) is high and still rising. In 2008, 2011, 2015–16 and 2020 stock declines continued while spreads were still widening.`];
    else if (nar && lv >= 5) z = ["Spreads turning down from stress", C.good, `The high-yield spread (${lv.toFixed(2)}%) is falling from a stress level, as it did around the 2009, 2016, 2020 and 2022 market lows; a falling spread can turn up again and does not mark a low by itself.`];
    else if (nar) z = ["Credit easing", C.good, "Spreads are narrowing: lenders are calmer, consistent with a healthy or recovering market."];
    else if (lv < 3) z = ["Late cycle: very tight spreads", C.warn, `At ${lv.toFixed(2)}% lenders ask little extra yield: complacency with little cushion (as in 2007, 2021 and late 2024).`];
    else if (lv >= 6) z = ["High but stable spreads", C.warn, "Stress has paused; spreads have not started to fall."];
    else z = ["Normal credit conditions", C.ink, "Spreads near normal levels (long-run average about 5%): no stress signal."];
    const Q = sp.ccc;
    if (Q && isN(Q.chg_4w) && isN(c4) && Q.chg_4w >= 1 && Q.chg_4w > 2 * c4) z[2] += ` The riskiest bonds (CCC, ${Q.value.toFixed(2)}%) widen fastest (+${Q.chg_4w.toFixed(2)} pt in 4 weeks): stress is concentrated in weak borrowers.`;
    else if (Q && isN(Q.value) && Q.value >= 12) z[2] += ` CCC spreads at ${Q.value.toFixed(2)}% signal serious stress among weak borrowers.`;
    return { tag: z[0], col: z[1], txt: z[2] + " Based on history (ICE BofA since 1996), not a forecast." };
  }

  /* ---------- live credit estimate (27 Nov 2026) ----------
     FRED publishes the ICE BofA spreads once a day, a day or two late; no free source has them live. Estimate: FRED's last value
     moved by the bond fund's rate-adjusted return since that date (HYG for high yield, LQD for investment grade, IEF for
     Treasuries): return = fund − (fund duration / IEF duration) × IEF, and a spread change of Δ points moves the fund by about
     −duration × Δ, so Δ ≈ −return / duration. Live prices are unadjusted; they are put on the dividend-adjusted basis of the saved
     closes with the last close's ratio (off by the dividend on an ex-dividend day). CCC has no fund: it keeps FRED's value.
     cc = credit_check with fund_closes; live = {HYG, LQD, IEF (prices), t}. Returns a copy of cc with estimated hy / ig, or null. */
  function creditLive(cc, live) {
    const F = cc && cc.fund_closes, sp = cc && cc.spreads; if (!F || !sp || !live || !isN(live.IEF)) return null;
    const D = cc.durations || { HYG: 3.2, LQD: 8.3, IEF: 7.3 }, n = F.dates.length - 1, r2 = v => Math.round(v * 100) / 100;
    const adjNow = k => isN(live[k]) && F.raw_last && F.raw_last[k] ? live[k] * F[k][n] / F.raw_last[k] : null;
    const out = { ...cc, spreads: { ...sp }, live: { t: live.t || null } };
    let any = false;
    for (const [key, fund] of [["hy", "HYG"], ["ig", "LQD"]]) {
      const s = sp[key]; if (!s || !isN(s.value)) continue;
      let i = -1; for (let j = 0; j <= n; j++) if (F.dates[j] <= s.date) i = j;
      const p1 = adjNow(fund), i1 = adjNow("IEF"); if (i < 0 || p1 == null || i1 == null) continue;
      const ret = (p1 / F[fund][i] - 1) - D[fund] / D.IEF * (i1 / F.IEF[i] - 1), d = -ret * 100 / D[fund];
      out.spreads[key] = { ...s, value: r2(s.value + d), chg_1w: isN(s.chg_1w) ? r2(s.chg_1w + d) : s.chg_1w, chg_4w: isN(s.chg_4w) ? r2(s.chg_4w + d) : s.chg_4w,
        est: true, delta: r2(d), base: { value: s.value, date: s.date }, stale: false };
      any = true;
    }
    return any ? out : null;
  }

  /* ---------- fold cards (28 Nov 2026): an arrow in each card's top-right corner folds it to its title ----------
     Cards start open (28 Nov 2026) unless listed in `folded`; what the viewer chooses is remembered in this browser (localStorage, per
     card title). The title itself keeps opening its glossary explanation, so only the arrow folds. Cards that are drawn
     again (live updates) keep their state: new cards are picked up automatically.
     groups: [{ sel, head, keep }] — sel = the card, head = its title element (kept visible), keep = also kept when folded.
     Copy: skill assets/fold.js (same function; tests/check-copies.mjs compares them). */
  function foldInit({ groups, folded = [], ns = "page" }) {
    const KEY = "sg_fold_" + ns, D = document;
    let st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { st = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode: not remembered */ } };
    if (!D.getElementById("fold-css")) { const s = D.createElement("style"); s.id = "fold-css";
      s.textContent = `.fold-c{position:relative}.fold-c>.fold-h{padding-right:54px}
.fold-b{position:absolute;top:8px;right:8px;width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:12px;background:color-mix(in srgb,var(--ink3,#8199ba) 13%,transparent);color:var(--ink2,#c9d7ea);cursor:pointer;line-height:0;z-index:2;-webkit-tap-highlight-color:transparent}
.fold-b:hover,.fold-b:focus-visible{background:color-mix(in srgb,currentColor 22%,transparent);outline:none}.fold-b:focus-visible{box-shadow:0 0 0 2px currentColor}.fold-b span{display:grid;transition:transform .15s}
.folded .fold-b span{transform:rotate(-90deg)}.fold-c{min-width:0;max-width:100%;box-sizing:border-box}.fold-c>.fold-h{min-width:0;flex-wrap:wrap}.folded{min-height:60px!important;padding-bottom:10px!important}.folded>.fold-h{margin-bottom:0!important}.folded>*:not(.fold-h):not(.fold-b):not(.fold-keep){display:none!important}
.fold-all{border:1px solid var(--ln,rgba(150,190,240,.2));background:transparent;color:var(--ink2,#b7c9e2);border-radius:999px;padding:6px 14px;font:inherit;font-size:14px;min-height:44px;cursor:pointer}`;
      D.head.appendChild(s); }
    // the card's name: the title's own text, else its first element (a title wrapped in a span), never the status chips
    const title = h => ([...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ").trim() || (h.firstElementChild || h).textContent.trim()).replace(/\s+/g, " ").slice(0, 60);
    const set = (el, closed) => { el.classList.toggle("folded", closed); const b = el.querySelector(":scope>.fold-b");
      if (b) { b.setAttribute("aria-expanded", String(!closed)); b.setAttribute("aria-label", (closed ? "Expand " : "Fold ") + el.dataset.fk); b.title = closed ? "Expand" : "Fold"; } };
    function apply(el, g) {
      const h = el.querySelector(g.head); if (!h) return; const k = title(h); if (!k) return;
      h.classList.add("fold-h"); el.classList.add("fold-c"); el.dataset.fk = k;
      if (g.keep) el.querySelectorAll(g.keep).forEach(x => { if (x.parentElement === el) x.classList.add("fold-keep"); });
      if (!el.querySelector(":scope>.fold-b")) { const b = D.createElement("button"); b.type = "button"; b.className = "fold-b"; b.innerHTML = '<span><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span>';   // 44 px tap target (28 Nov 2026)
        b.addEventListener("click", ev => { ev.stopPropagation(); ev.preventDefault(); const c = !el.classList.contains("folded"); st[el.dataset.fk] = c; save(); set(el, c); label(); });
        el.appendChild(b); }
      set(el, el.dataset.fk in st ? !!st[el.dataset.fk] : folded.includes(el.dataset.fk));   // 28 Nov 2026: open by default
    }
    const label = () => { const all = [...D.querySelectorAll(".fold-c")], c = all.length && all.every(el => el.classList.contains("folded"));
      D.querySelectorAll("[data-fold-all]").forEach(a => { const t = c ? "Expand all" : "Fold all"; if (a.textContent !== t) a.textContent = t; }); };   // unchanged text: no DOM write (the observer would loop)
    const scan = () => { groups.forEach(g => D.querySelectorAll(g.sel).forEach(el => apply(el, g))); label(); };
    let t = null; new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 30); }).observe(D.body, { childList: true, subtree: true });
    scan();
    // expand / fold everything at once: any element with data-fold-all (a button the page provides)
    D.addEventListener("click", ev => { const a = ev.target.closest("[data-fold-all]"); if (!a) return; ev.preventDefault();
      const all = [...D.querySelectorAll(".fold-c")], c = !all.every(el => el.classList.contains("folded"));
      all.forEach(el => { st[el.dataset.fk] = c; set(el, c); }); save(); label(); });
    return { scan };
  }

  /* ---------- rates and inflation (data/regime.json) ---------- */
  const pt = v => !isN(v) ? "∅" : (v >= 0 ? "+" : "") + v.toFixed(2) + " pt", pc = (v, d = 1) => !isN(v) ? "∅" : (v >= 0 ? "+" : "") + v.toFixed(d) + "%";
  function ratesRead(rg, live) {
    const R = rg && rg.rates; if (!R) return [];
    const L = [], y2 = R.y2, r10 = R.real10, y10 = R.y10;
    if (y2) { const c = y2.chg_4w, k = !isN(c) ? "neu" : c >= .25 ? "neg" : c <= -.25 ? "pos" : "neu";
      L.push(["2-year Treasury yield", `${y2.value.toFixed(2)}% · ${pt(y2.chg_1w)} over 1 week, ${pt(c)} over 4 weeks`, k, k === "neg" ? "markets price higher Fed rates (hawkish): a headwind" : k === "pos" ? "markets price lower Fed rates; if stocks fall too, a growth scare" : "little change in expected Fed rates"]); }
    if (r10) { const c = r10.chg_4w, hi = r10.value >= 2, k = !isN(c) ? (hi ? "neg" : "neu") : c >= .25 ? "neg" : c <= -.25 ? "pos" : hi ? "neg" : "neu";
      L.push(["10-year real yield", `${r10.value.toFixed(2)}% · ${pt(r10.chg_1w)} over 1 week, ${pt(c)} over 4 weeks`, k, (isN(c) && c >= .25 ? "rising real rates weigh on valuations, most on growth stocks" : isN(c) && c <= -.25 ? "falling real rates support valuations" : hi ? "above 2%: restrictive for valuations" : "no strong pressure on valuations") + (hi && isN(c) && Math.abs(c) >= .25 ? " (level above 2% = restrictive)" : "")]); }
    if (y10 && y2) { const sl = +(y10.value - y2.value).toFixed(2), k = sl < 0 ? "neg" : "neu";
      L.push(["Yield curve (10-year − 2-year)", `${pt(sl)}${live && isN(live.y10) ? ` · live 10-year ${live.y10.toFixed(2)}%` : ""}`, k, sl < 0 ? "inverted: a classic recession warning, with long lags" : sl < .5 ? "flat to slightly positive" : "positive: normal shape"]); }
    return L;
  }
  function inflationRead(rg) {
    const I = rg && rg.inflation; if (!I) return [];
    const L = [], line = (key, nm, hot, cool) => { const x = I[key]; if (!x) return;
      const k = isN(x.ann3m) ? (x.ann3m >= hot ? "neg" : x.ann3m <= cool ? "pos" : "neu") : "neu", acc = isN(x.ann3m) && isN(x.yoy) ? (x.ann3m > x.yoy + .3 ? "accelerating" : x.ann3m < x.yoy - .3 ? "decelerating" : "steady") : null;
      L.push([nm, `${x.month}: ${pc(x.mom, 2)} on the month${isN(x.yoy) ? `, ${pc(x.yoy, 1)} on the year` : ", yearly change not published"}${isN(x.ann3m) ? `, 3-month pace ${pc(x.ann3m, 1)}/yr` : ""}${isN(x.prev_mom) ? ` (previous month ${pc(x.prev_mom, 2)})` : ""}`, k,
        (k === "neg" ? "running hot: keeps pressure on rates" : k === "pos" ? "cooling: room for lower rates" : "near the upper end of normal") + (acc ? `; ${acc}` : "")]); };
    line("cpce", "Core PCE inflation", 3.5, 2.5); line("pce", "PCE inflation", 3.5, 2.5); line("ccpi", "Core CPI", 3.5, 2.5); line("cpi", "CPI inflation", 3.5, 2.5); line("ppi", "PPI (producer prices)", 4, 2);
    return L;
  }

  /* ---------- BTC cycle (unscored) ---------- */
  /* the settlements of the last 7 days (25 Dec 2026, audit F47): a contract can settle every 8, 4 or 1 hours, so the days count, not the number of payments */
  const week7 = v => { const e = v && v.length ? v[v.length - 1][0] : 0, w = (v || []).filter(x => x[0] > e - 7 * 864e5); return w.length >= 7 && v[0][0] <= e - 6.6 * 864e5 && w[0][0] <= e - 5.9 * 864e5 && w.every((x, i) => !i || x[0] - w[i - 1][0] <= 1.1 * 864e5) ? w : null; };   /* at least one payment a day, no missing day (audit F47) */
  function btcCycle(A, funding, fng) {
    if (!A || !A.rows) return null;
    const c = {}; A.columns.forEach((k, i) => c[k] = i);
    const R = A.rows.filter(r => r[c.PriceUSD]); if (R.length < 400) return null;
    const P = R.map(r => r[c.PriceUSD]), M = R.map(r => r[c.CapMVRVCur]), n = P.length - 1, px = P[n];
    const ma = (k, i = n) => { let s = 0; for (let j = i - k + 1; j <= i; j++) s += P[j]; return s / k; };
    const m200 = ma(200), m50 = ma(50), lr = []; for (let j = n - 89; j <= n; j++) lr.push(Math.log(P[j] / P[j - 1]));
    const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
    const s90 = sd(lr), mom90 = s90 > 1e-9 ? Math.log(px / P[n - 90]) / (s90 * Math.sqrt(90)) : 0, mom30 = px / P[n - 30] - 1;
    const ath = Math.max(...P), dd = (px / ath - 1) * 100;
    const v30 = k => { const a = []; for (let j = k - 29; j <= k; j++) a.push(Math.log(P[j] / P[j - 1])); return sd(a) * Math.sqrt(365) * 100; };
    const vol = v30(n), vh = []; for (let k = n - 364; k <= n; k += 7) vh.push(v30(k)); const volp = vh.filter(x => x < vol).length / vh.length;
    const mv = M[n], mh = M.slice(0, n + 1).filter(x => x != null), mvp = mv != null ? mh.filter(x => x < mv).length / mh.length : null;
    const m7 = M.slice(-7).filter(x => typeof x === "number" && x > 0), mv7 = mv != null && m7.length === 7 ? m7.reduce((a, x) => a + x, 0) / 7 : null;   /* 7-day average (27 Dec 2026, owner request): shown only, no rule reads it */
    let above10 = true; for (let j = n - 9; j <= n; j++) if (P[j] <= ma(200, j)) { above10 = false; break; }
    let stressed1y = false; for (let j = n - 365; j < n - 10; j += 5) { const pk = Math.max(...P.slice(0, j + 1)); if ((P[j] / pk - 1) <= -0.4 && P[j] < ma(200, j) || (M[j] != null && M[j] < 1)) { stressed1y = true; break; } }
    const f = week7(funding), fa = f ? f.reduce((a, x) => a + x[1], 0) / 7 * 365 * 100 : null;
    const valZ = mv != null && (mv < 1 || mvp <= .1), stress = dd <= -40 && px < m200, capit = stress && volp >= .8, euph = mvp != null && mvp >= .9;
    const early = valZ && mom30 > 0 && !(isN(fa) && fa > 30), recov = above10 && mom90 > 0 && stressed1y, defen = px < m200 && mom90 < 0, expan = px > m200 && m50 > m200 && !euph;
    const S = euph ? ["Euphoria warning", C.bad, "Risk-management warning", "MVRV is in the top 10% of its history: holders sit on huge profits. Past cycle tops came in such zones, though each peak was lower than the last."]
      : capit ? ["Capitulation", C.warn, "Context", "Deep drawdown below the trend with a volatility spike: forced selling. Capitulations came near past lows, but often weeks or months before the final low."]
      : early ? ["Early high-risk setup", C.good, "Early high-risk entry setup", `Valuation zone with the price turning up over 30 days and ${isN(fa) ? "no leverage excess" : "leverage not checked (no funding data)"}. Early: prices fell further after some past setups.`]
      : recov ? ["Confirmed recovery", C.good, "Confirmed recovery signal", "Price above its 200-day average for 10 days with positive 90-day momentum after a stress period: how the 2019 and 2023 recoveries looked."]
      : stress ? ["Stress", C.warn, "Risk warning", `Price ${Math.abs(dd).toFixed(0)}% below its high and under its 200-day average. Past bear markets fell 75–85% from the top; stress is not yet the bottom.`]
      : defen ? ["Defensive (downtrend)", C.bad, "Risk reduction", "Below the 200-day average with negative momentum: the trend points down."]
      : expan ? ["Bull expansion", C.good, "Trend state", "Above the 200-day average with the 50-day above the 200-day: the healthy part of the cycle."]
      : ["Neutral", C.ink, "Trend state", "No extreme valuation or trend condition."];
    const L = [
      ["MVRV", mv != null ? `${mv.toFixed(2)} · higher than ${Math.round(mvp * 100)}% of history · realized price ${Math.round(px / mv).toLocaleString("en-US")} $` : "∅", mv == null ? "neu" : valZ ? "pos" : euph ? "neg" : "neu", mv == null ? "no on-chain data" : mv < 1 ? "below 1: holders at a loss on average, the zone of past bottoms" : euph ? "euphoric zone of past tops" : "between bottom and top zones"],
      ["Valuation zone", valZ ? "yes" : "no", valZ ? "pos" : "neu", valZ ? "attractive valuation zone, not an entry signal by itself" : "no deep-value signal"],
      ["200-day average", `${Math.round(m200).toLocaleString("en-US")} $ · price ${(Math.abs(px / m200 - 1) * 100).toFixed(1)}% ${px >= m200 ? "above" : "below"}; 50-day ${m50 >= m200 ? "above" : "below"} the 200-day`, px >= m200 ? "pos" : "neg", px >= m200 ? "bull trend" : "bear trend"],
      ["90-day momentum", `${mom90 >= 0 ? "+" : ""}${mom90.toFixed(2)} (volatility-scaled) · 30-day return ${pc(mom30 * 100)}`, mom90 > 0 ? "pos" : "neg", mom90 > 0 ? "momentum up" : "momentum down"],
      ["Drawdown from all-time high", `${dd.toFixed(1)}% (high ${Math.round(ath).toLocaleString("en-US")} $)`, dd <= -40 ? "neg" : "neu", dd <= -75 ? "as deep as past bear-market lows" : dd <= -40 ? "stress territory" : "moderate"],
      ["30-day volatility", `${vol.toFixed(0)}%/yr · higher than ${Math.round(volp * 100)}% of the last year`, volp >= .8 ? "mix" : "neu", volp >= .8 ? "volatility spike" : "normal"],
      ["Funding & sentiment", `${isN(fa) ? `funding ${fa >= 0 ? "+" : ""}${fa.toFixed(1)}%/yr` : "funding ∅"}${fng ? ` · Fear & Greed ${fng}` : ""}`, isN(fa) && fa > 30 ? "neg" : isN(fa) && fa < 0 ? "pos" : "neu", isN(fa) && fa > 30 ? "crowded leveraged longs" : isN(fa) && fa < 0 ? "shorts pay longs: pessimism" : isN(fa) ? "no leverage excess" : "leverage not checked"]];
    return { date: R[n][0], price: px, state: S[0], col: S[1], type: S[2], note: S[3] + " Labels describe, they do not predict; only trend and MVRV have published evidence.", lines: L,
      flags: { valuation_zone: valZ, stress, capitulation: capit, early_setup: early, confirmed_recovery: recov, defensive: defen, expansion: expan, euphoria: euph },
      n: { ath, dd, ma200: m200, ma50: m50, ret30: mom30, mom90, vol, volP: volp, mvrv: mv, mvrv7: mv7, mvrvP: mvp, funding: fa, fng: fng ?? null } };   /* the same figures as numbers (22 Dec 2026, for view.js) */
  }

  /* ---------- on-chain flows (29 Nov 2026, context only, same rules as scripts/regime.py onchain_flows) ----------
     Exchange net flow over 7 days vs the last 3 years, coins held on exchanges and their 30-day change (Coin Metrics),
     total stablecoin supply (DefiLlama). Evidence: exchange inflows came with weaker returns over the next days
     (Hoang & Baur 2021; Chi, Chu & Hao 2024); stablecoin issuance did not predict prices (Lyons & Viswanath-Natraj 2019).
     Own wallets (30 Dec 2026): coins held must change by inflow minus outflow. The part of the daily change that the flows do not explain is
     coins that changed label, exchanges reorganising their own wallets (Binance moved about 506,000 BTC from 6 to 12 Dec 2026). From OWN_MIN %
     of the coins held, summed over the window, the line reads neutral and says so. In BTC since 2011: 0.7% of days over 7 days. */
  const OWN_MIN = 1;
  function onchainFlows(A, stables, unit) {
    const L = [], N = { net_pct: null, net_rank: null, bal30: null, own7: null, own30: null, stable30: null }; let date = null;
    if (A && A.rows && A.columns.indexOf("FlowInExNtv") >= 0) {
      const c = {}; A.columns.forEach((k, i) => c[k] = i);
      const R = A.rows.filter(r => r[c.FlowInExNtv] != null && r[c.FlowOutExNtv] != null && r[c.SplyExNtv] > 0);
      if (R.length >= 400) {
        const n = R.length - 1, net = j => { let s = 0; for (let k = j - 6; k <= j; k++) s += R[k][c.FlowInExNtv] - R[k][c.FlowOutExNtv]; return s; };
        const x = j => net(j) / R[j][c.SplyExNtv] * 100, xn = x(n), h = []; for (let j = Math.max(6, n - 1094); j <= n; j++) h.push(x(j));
        const p = h.filter(v => v < xn).length / h.length, nv = net(n), ex = R[n][c.SplyExNtv], sp = c.SplyCur != null ? R[n][c.SplyCur] : null;
        const ch = R[n - 30] ? (ex / R[n - 30][c.SplyExNtv] - 1) * 100 : null; date = R[n][0];
        const own = w => { let s = 0; for (let k = Math.max(1, n - w + 1); k <= n; k++) if (Date.parse(R[k][0]) - Date.parse(R[k - 1][0]) === 864e5) s += Math.abs(R[k][c.SplyExNtv] - R[k - 1][c.SplyExNtv] - (R[k][c.FlowInExNtv] - R[k][c.FlowOutExNtv])) / R[k][c.SplyExNtv] * 100; return s; };
        const o7 = own(7), o30 = own(30), OWN_TXT = "exchanges reorganised their own wallets: not a sign of buying or selling";
        N.net_pct = xn; N.net_rank = p; N.bal30 = ch; N.own7 = o7 >= OWN_MIN ? o7 : null; N.own30 = o30 >= OWN_MIN ? o30 : null;
        L.push(["Exchange net flow (7 days)", `${nv >= 0 ? "+" : "−"}${Math.round(Math.abs(nv)).toLocaleString("en-US")} ${unit || "coins"} (${xn >= 0 ? "+" : "−"}${Math.abs(xn).toFixed(2)}% of exchange balances) · higher than ${Math.round(p * 100)}% of the last 3 years`,
          N.own7 != null ? "neu" : p >= .9 ? "neg" : p <= .1 ? "pos" : "neu", N.own7 != null ? OWN_TXT : p >= .9 ? "unusually large inflows: more coins ready to be sold" : p <= .1 ? "unusually large outflows: fewer coins ready to be sold" : "normal range"]);
        if (ch != null) L.push(["Coins on exchanges", `${Math.round(ex).toLocaleString("en-US")} ${unit || "coins"}${sp ? ` · ${(ex / sp * 100).toFixed(1)}% of supply` : ""} · ${ch >= 0 ? "+" : "−"}${Math.abs(ch).toFixed(1)}% over 30 days`,
          N.own30 != null ? "neu" : ch <= -2 ? "pos" : ch >= 2 ? "neg" : "neu", N.own30 != null ? OWN_TXT : ch <= -2 ? "exchange balances falling: less supply ready to sell" : ch >= 2 ? "exchange balances rising: more supply ready to sell" : "stable"]);
      }
    }
    if (stables && stables.length > 91) {
      const m = stables.length - 1, v = stables[m][1], c30 = (v / stables[m - 30][1] - 1) * 100, c90 = (v / stables[m - 90][1] - 1) * 100; N.stable30 = c30;
      L.push(["Stablecoin supply", `${(v / 1000).toFixed(0)} bn $ · ${c30 >= 0 ? "+" : "−"}${Math.abs(c30).toFixed(1)}% over 30 days, ${c90 >= 0 ? "+" : "−"}${Math.abs(c90).toFixed(1)}% over 90 days`,
        c30 <= -2 ? "mix" : "neu", c30 <= -2 ? "money leaving crypto; supply follows demand rather than leading prices" : c30 >= 2 ? "more cash parked in crypto; on its own this has not predicted prices" : "flat"]);
      if (!date) date = stables[m][0];
    }
    return L.length ? { date, stables_date: stables && stables.length ? stables[stables.length - 1][0] : null, lines: L, n: N } : null;
  }

  /* ---------- S&P 500 trend in numbers (22 Dec 2026, context only, same rules as scripts/regime.py spx_stats) ----------
     Distance to the mean of the last 200 closes and to the highest close of the last 252, on the saved history plus today's quote. */
  function spxStats(hist, live) {
    let R = rowsOf(hist).filter(r => r.vrp != null && isN(r.spx) && r.spx > 0).map(r => ({ d: r.date, v: r.spx }));
    if (live && isN(live.spx) && live.spx > 0 && live.date) { R = R.filter(r => r.d < live.date); R.push({ d: live.date, v: live.spx }); }
    if (R.length < 252) return null;
    const L = R[R.length - 1], m = R.slice(-200).reduce((a, r) => a + r.v, 0) / 200, h = Math.max(...R.slice(-252).map(r => r.v));
    return { date: L.d, last: L.v, dist200: (L.v / m - 1) * 100, from_high: (L.v / h - 1) * 100 };
  }

  /* ---------- tap-to-explain glossary ---------- */
  function glossInit(G) {
    if (!G || W.__gloss) return; W.__gloss = G;
    const idx = []; for (const [k, v] of Object.entries(G)) for (const a of (v.a || [])) idx.push([a.toLowerCase(), k]);
    idx.sort((x, y) => y[0].length - x[0].length);
    const norm = t => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
    const find = t => { t = norm(t); for (const [a, k] of idx) if (t.startsWith(a)) return k; return null; };
    const st = document.createElement("style");
    st.textContent = `[data-g]{cursor:pointer}[data-g]:not(.m)::after,.m[data-g] .mr>span::after{content:"ⓘ";font-size:.8em;margin-left:4px;opacity:.5;font-weight:400}
#gpop{position:fixed;inset:auto 12px 12px 12px;max-width:440px;margin:0 auto;z-index:9999;background:var(--bg3,var(--bg,#fff));color:var(--ink,#111);border:1px solid var(--ln,#ccd);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:16px 18px 14px;font-size:15px;line-height:1.5;max-height:70vh;overflow:auto}
#gpop h5{margin:0 26px 6px 0;font-size:17px}#gpop p{margin:6px 0}#gpop b{font-weight:650}#gpop .x{position:absolute;top:8px;right:10px;border:0;background:none;font-size:20px;cursor:pointer;color:inherit;opacity:.6}
#gpop .lv{background:color-mix(in srgb,var(--warn,#c80) 10%,transparent);border-radius:8px;padding:6px 8px}#gpop .s{opacity:.7;font-size:12.5px}
.gx{display:none!important}#gpop .gw{display:block;opacity:.8;font-size:12.5px;margin-top:8px;padding-top:6px;border-top:1px solid var(--ln,#ccd)}#gpop .cmp{font-style:normal}
.gt{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12.5px;font-weight:400;color:var(--ink3,#789);letter-spacing:0;text-transform:none}.gt.gts>span{display:none}.gt.gts::before{content:attr(data-s)}`;
    document.head.appendChild(st);
    const pop = document.createElement("div"); pop.id = "gpop"; pop.hidden = true; pop.setAttribute("role", "dialog"); document.body.appendChild(pop);
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const cl = t => { t = String(t).replace(/^(higher|lower|above|below)[^=]{0,40}=\s*/i, m => /^(higher|lower)\s*=/i.test(m) ? "" : m); return t.charAt(0).toUpperCase() + t.slice(1); };
    // (20 Dec 2026) a line's own text (description, weights, readings) and its date sit in a hidden ".gx" block of the line, not on the card:
    // the popover merges them with the glossary entry. ".gd" = the line's own definition (replaces the glossary's "what"), ".gw" = when it was measured.
    const gxOf = el => { for (const p of [el, el && el.parentElement]) { const g = p && [...p.children].find(c => c.classList && c.classList.contains("gx")); if (g) return g; } return null; };
    const show = (k, el) => { const x = G[k], g = gxOf(el); if (!x && !g) return;
      const gd = g && g.querySelector(":scope>.gd"), gw = g && g.querySelector(":scope>.gw"), ex = g ? [...g.children].filter(c => c !== gd && c !== gw && c.textContent.trim()).map(c => `<p>${c.innerHTML}</p>`).join("") : "";
      pop.innerHTML = `<button class="x" aria-label="Close">×</button><h5>${esc(x ? x.n : g.dataset.t || "")}</h5>${gd ? `<p>${gd.innerHTML}</p>` : x ? `<p>${esc(x.w)}</p>` : ""}${ex}`
        + (x ? `<p><b>Higher ↑</b> ${esc(cl(x.hi))}</p><p><b>Lower ↓</b> ${esc(cl(x.lo))}</p>${x.lv ? `<p class="lv"><b>Levels to know</b> ${esc(x.lv)}</p>` : ""}` : "")
        + `${gw ? `<p class="gw">${gw.innerHTML}</p>` : ""}<p class="s">Plain explanation for beginners; context, not advice.</p>`;
      pop.hidden = false; };
    // a date next to a title stays on one line: its text shrinks down to 10 px, then the short form (data-s) replaces it
    const over = e => e.scrollWidth > e.clientWidth, shrink = e => { let f = parseFloat(getComputedStyle(e).fontSize) || 12.5; while (over(e) && f > 10) { f -= .5; e.style.fontSize = f + "px"; } };
    const fit = () => document.querySelectorAll(".gt").forEach(e => { if (!e.offsetParent) return; e.classList.remove("gts"); e.style.fontSize = ""; shrink(e);
      if (over(e) && e.dataset.s) { e.classList.add("gts"); e.style.fontSize = ""; shrink(e); } });
    const mark = () => {
      document.querySelectorAll(".m[data-k]:not([data-g])").forEach(el => { if (G[el.dataset.k]) el.dataset.g = el.dataset.k; });
      [...document.querySelectorAll(".cws h4:not([data-g]),.fw h4:not([data-g]),.cw h3>span:first-child:not([data-g]),.cw>h3:not([data-g]),#mrp>h3:not([data-g]),#btcp>h3:not([data-g]),.gl-t:not([data-g]),.grp .gh h3:not([data-g]),.snm:not([data-g]),.br>span:first-child:not([data-g]),.tile h3:not([data-g]),.tile>b:not([data-g])")].reverse().forEach(el => { const k = el.querySelector("[data-g]") ? null : find(el.textContent); el.dataset.g = k || ""; });
      document.querySelectorAll('[data-g=""]').forEach(el => el.removeAttribute("data-g"));
      document.querySelectorAll(".gx").forEach(g => { const p = g.parentElement; if (!p || p.matches("[data-g]") || p.querySelector(":scope>[data-g]")) return;   // a line with its own text but no glossary entry still opens
        const t = p.matches(".m") ? p : p.querySelector(":scope>h4,:scope>span:not(.gx)") || p; t.dataset.g = "_"; });
      tint(); fit();
    };
    // Colour the main value of every line that ends with a reading ("→ Positive / Negative / Mixed / Neutral", 29 Nov 2026):
    // a score "x/10" takes the score-bar scale (red 0 → amber 5 → green 10), any other value the reading's colour.
    const VAL = /(?<![\w.,:\-–\/])[−+-]?(?:[$€£]\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:\/10|%(?:\/yr?)?|×|pt|bp|bn|M)(?![a-z]))?(?![\w\-–\/:])/g;
    const scale = s => { const h = s <= 5 ? 4 + s / 5 * 44 : 48 + (s - 5) / 5 * 102, lt = document.documentElement.dataset.theme === "light";
      return `hsl(${h.toFixed(0)} ${lt ? "72% 32%" : "88% 64%"})`; };
    const tint = () => {
      for (const r of document.querySelectorAll('b[style*="color"],span.tag[style*="color"]')) {
        const p = r.parentElement, prev = r.previousSibling;
        if (!p || p.dataset.tv || !prev || prev.nodeType !== 3 || !/→\s*$/.test(prev.data)) continue;
        p.dataset.tv = "1";
        const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n, off = 0;   // only a value near the start of the line (prose further on is left as is)
        while ((n = w.nextNode())) {
          if (r.contains(n) || n.parentElement.closest(".tv,[style*='color'],.ts,.hz")) { if (n === prev) break; off += n.data.length; continue; }
          const t = n === prev ? n.data.replace(/→\s*$/, "") : n.data, m = [...t.matchAll(VAL)].find(v => /[−+$€£.%×]|\/10|pt|bp|bn|M$/.test(v[0]));   // a plain integer (a year, "S&P 500") is not a value
          if (m && off + m.index > 60) break;
          if (m) { const sp = document.createElement("span"), x = m[0], s10 = /\/10$/.test(x) ? parseFloat(x.replace(/[^\d.]/g, "")) : null;
            sp.className = "tv"; sp.textContent = x; sp.style.cssText = `color:${s10 != null && s10 <= 10 ? scale(s10) : r.style.color};font-weight:650`;
            const rest = n.splitText(m.index); rest.data = rest.data.slice(x.length); n.parentNode.insertBefore(sp, rest); break; }
          if (n === prev) break;
          off += n.data.length;
        }
      }
      // every other "x/10" score in a line (summary lines, saved readings) takes the score-bar scale too
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: x => /\d\/10\b(?!\/)/.test(x.data) && !x.parentElement.closest(".tv,script,style,svg,.ring,.sc,.br,.src,.gs,.chip,button,#gpop,[data-g]:not(p)") ? 1 : 3 });   // counts ("6/10 scored", "4/10 checks") stay as they are
      const hits = []; let q; while ((q = tw.nextNode())) hits.push(q);
      for (const x of hits) { let node = x, m;
        while (node && (m = node.data.match(/(?<![\w.])(\d{1,2}(?:\.\d)?)\/10\b(?!\/)/))) {
          const sp = document.createElement("span"); sp.className = "tv"; sp.textContent = m[0]; sp.style.cssText = `color:${scale(+m[1])};font-weight:650`;
          const rest = node.splitText(m.index); rest.data = rest.data.slice(m[0].length); node.parentNode.insertBefore(sp, rest); node = rest; }
      }
    };
    document.addEventListener("click", ev => {
      if (ev.target.closest("#gpop .x")) { pop.hidden = true; return; }
      if (ev.target.closest("#gpop")) return;
      const el = ev.target.closest("[data-g]"); if (el && !ev.target.closest("a,button,input")) { ev.stopPropagation(); show(el.dataset.g, el); return; }
      pop.hidden = true; setTimeout(fit, 60);   // a card opened by its fold button gets its dates fitted
    }, true);
    W.addEventListener("resize", () => { clearTimeout(W.__gf); W.__gf = setTimeout(fit, 150); });
    document.addEventListener("keydown", ev => { if (ev.key === "Escape") pop.hidden = true; });
    mark(); new MutationObserver(() => { clearTimeout(W.__gm); W.__gm = setTimeout(mark, 120); }).observe(document.body, { childList: true, subtree: true });
  }

  W.SGRegime = { liveFear, fearAt, fearZone, creditZone, creditLive, foldInit, ratesRead, inflationRead, btcCycle, onchainFlows, spxStats, glossInit, PH };
  if (typeof module !== "undefined") module.exports = W.SGRegime;
})(typeof window !== "undefined" ? window : globalThis);
