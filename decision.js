/* Decision file (first version 22 Dec 2026, now v13), loaded by index.html, history.html and the tests; scripts/decision.py is the same engine in Python (the
   stock-verdict skill ships that file). Change both copies together: tests/check-copies.mjs compares them on fixtures and on random inputs.
   Why: in the audit of 22 Dec 2026 the 0–10 long-term score did not rank returns (rank correlation −0.03 with the next 52 weeks, 5.7 years, US
   stocks). The decision file puts ordered tests in its place: data → sector route → safety (one failure ends the file) → quality (three levels) →
   price range for a required return → size limit. Nothing is added up, so a strong point never hides a fatal one.
   Conventions: money in ONE currency and full units, flows positive as reported (capex, sbc, div, buy: positive amounts), rates as decimals,
   dates ISO. Banks and insurers (v7) read d.financial instead, format in docs/decision-file.md. Rows: {end, rev, op, ni, eps, dsh, shares, ocf, capex, intang, sbc, lease, intfin, int, dep, pretax, tax, debt, cash, equity, div, buy}.
   A missing critical input gives a reason, never a default. The unknown is tried at its least favourable value where a bound exists.
   Limits (3× cover, 4× debt, 3% dilution, the scenario fade, the 50% floor of the severe loss) are judgements, not fitted values; the price state is not proven to
   predict returns. Rule-based screen, not investment advice. */
(function (W) {
  "use strict";
  const ENGINE = "2026-12-25 v14 decision file";
  const DEFAULTS = { req_low: .08, req_high: .10, disc: .09, g_lt: .04, g_cap: .20, g_floor: -.20, years: 5, cap: .05, loss_budget: .02, cost: .001,
    /* v13 (25 Dec 2026, independent audit; reasons in docs/decision-file.md, "Changes of v13") */
    prem_low: .03, prem_high: .05, g_gap: .01, rate_age: 100, loss_floor: .50, loss_floor_fin: .60, lev_add: .005, lev_max: .015, cash_need: .02, sure: .70, lease_years: 5,
    max_age: 200, max_age_flows: 400, old_margin: .25, cover_min: 3, debt_max: 4, dilution_max: .03, max_multiple: 150,
    cet1_min: .01, npl_max: .05, loss_max: .5, lcr_min: 1.1, solv_min: 1.5, solv_us: 2, combined_max: 1 };
  const STATES = { close: "Sound business, too close to call", none: "Cannot conclude", unsafe: "Fails the safety screen", weak: "Business quality too low for this method",
    price_high: "Sound business, price above the required-return range", in_range: "Sound business, price inside the required-return range",
    below: "Sound business, price below the required-return range" };
  const LEVELS = ["low", "normal", "high"], PRICED = ["below", "in_range", "price_high", "close"];   // quality levels, worst first; states with a price range
  const EVIDENCE = "This label is a description, not a forecast: tested on 364 US companies at ten dates from 2016 to 2025, it did not separate later returns. The safety and quality checks did: companies that failed them lost half their value more often.";
  const Z5 = [-1.2816, -.5244, 0, .5244, 1.2816];   // middle of five equal parts of a normal curve: a fixed grid instead of random draws, so two runs always agree
  const NO_ROOT = "no price in the range tried gives the required return: no price range";
  const SPLITS = [1.5, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50];
  const ok = v => typeof v === "number" && isFinite(v);
  const DAY = 864e5, days = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  /* days between two dates, null when one of them is not a full date */
  const ageOf = (a, b) => { const x = String(a || "").slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(x)) return null; const t = Date.parse(x + "T00:00:00Z"); return isNaN(t) || new Date(t).toISOString().slice(0, 10) !== x ? null : days(x, b); };
  const r1 = v => (Math.floor(Math.abs(v) * 10 + .5) / 10 * (v < 0 ? -1 : 1)).toFixed(1).replace(/^-0\.0$/, "0.0");   // same rounding as Python's r1
  const dmy = d => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : "";
  const near = (list, f) => { let b = null, bd = Infinity; for (const x of list) { const d = f(x); if (d < bd) { bd = d; b = x; } } return b; };

  /* ---------- data repair ---------- */
  /* XBRL share counts filed in thousands or millions without the scale; anchor = market value / price */
  function fixScale(shares, anchor) {
    if (!(shares > 0) || !(anchor > 0)) return [shares ?? null, 1];
    const f = near([1, 1e3, 1e6, 1e-3, 1e-6], q => Math.abs(Math.log(shares * q / anchor))), z = shares / anchor;
    return f !== 1 && !(z > .012 && z < 80) ? [shares * f, f] : [shares, 1];
  }
  /* rows (oldest → newest) brought to one split basis, the price's. known = [{date, ratio}] from the price source, or null when unknown.
     SEC files mix filed and restated years, so each year is tested: (1) scale, (2) EPS against net income ÷ diluted shares of the same year,
     (3) jumps of the diluted share count from year to year, (4) newest year against today's share count. */
  function splitBasis(rows0, known, anchor) {
    const rows = rows0.map(r => ({ ...r })), notes = [], tol = .11, n = rows.length, K = (known || []).map(s => s.ratio).filter(x => x > 0 && x !== 1);
    const scale = new Set();
    for (const r of rows) for (const f of ["dsh", "shares"]) if (ok(r[f])) { const [v, k] = fixScale(r[f], anchor); if (k !== 1) { r[f] = v; scale.add(r.end.slice(0, 4)); } }
    if (scale.size) notes.push("share counts filed without their scale, corrected: " + [...scale].sort().join(", "));
    if (!n) return { rows, notes, factors: [], ok: true, guessed: [] };
    const prod = new Set(K); for (const a of K) for (const b of K) if (a !== b) prod.add(a * b);
    /* a report restates only what it prints, so a split made after the newest annual report was filed cannot be the reason of a jump between two of its years (v11) */
    const lastFiled = String(rows[n - 1].filed || new Date(Date.parse(rows[n - 1].end + "T00:00:00Z") + 120 * DAY).toISOString()).slice(0, 10);
    const later = e => (known || []).filter(s => s.ratio > 0 && s.ratio !== 1 && s.date > e && s.date <= lastFiled).map(s => s.ratio), cnt = r => ok(r.dsh) && r.dsh > 0 ? r.dsh : ok(r.shares) && r.shares > 0 ? r.shares : null;
    /* usual ratios, for a jump the price source does not explain (only when it gave no list; with a list, a jump is a real share issue): believed only while sales did not jump too, and flagged */
    const usual = (a, b) => known == null && a.rev > 0 && b.rev > 0 ? SPLITS.filter(x => x >= 2 && (b.rev / a.rev < 1.4 || b.rev / a.rev < .5 * x)) : [];
    const hit = (q, C) => { if (!C.length || !(q > 1.4 || q < .71)) return null; const c = near(C, x => Math.abs(Math.log(q / x))); return Math.abs(Math.log(q / c)) < tol ? c : null; };
    const f = new Array(n).fill(1), done = [], guessed = []; let k = 1, good = true;
    { const L = rows[n - 1], q = anchor > 0 && cnt(L) ? anchor / cnt(L) : null;   // the newest statements against today's shares
      if (q) { const late = (known || []).filter(s => s.date > L.end).map(s => s.ratio), C = known == null ? SPLITS.filter(x => x >= 2) : late.concat(late.length > 1 ? [late.reduce((p, x) => p * x, 1)] : []);
        const c = hit(q, C); if (c) { k = c; done.push([L.end.slice(0, 4), c]); } } f[n - 1] = k; }
    let ref = cnt(rows[n - 1]), rr = rows[n - 1];
    for (let i = n - 2; i >= 0; i--) { const a = cnt(rows[i]);
      if (a && ref) { const l = later(rows[i].end); let c = hit(ref / a, [...l, ...l.flatMap(x => l.filter(y => y !== x).map(y => x * y))]);   /* a split explains a jump only when it came after the older of the two years (v9) */
        if (!c) { c = hit(ref / a, usual(rows[i], rr)); if (c) guessed.push(rows[i].end.slice(0, 4)); } if (c) { k *= c; done.push([rows[i].end.slice(0, 4), c]); } }
      f[i] = k; if (a) { ref = a; rr = rows[i]; } }
    /* EPS on another basis than the share count of its year: ratios from the price source; without them, jumps found above, or one ratio seen in 2 years or more */
    let U; if (known != null) U = [1, ...[...prod, ...done.map(x => x[1])].flatMap(x => [x, 1 / x])];
    else { const seen = {}; for (const r of rows) if (ok(r.eps) && ok(r.ni) && r.dsh > 0 && r.eps * r.ni > 0) { const q = r.eps / (r.ni / r.dsh), c = near(SPLITS, x => Math.abs(Math.log(q / x))); if (c >= 2 && Math.abs(Math.log(q / c)) < .12) seen[c] = (seen[c] || 0) + 1; }
      U = [1, ...done.flatMap(x => [x[1], 1 / x[1]]), ...Object.keys(seen).filter(c => seen[c] >= 2).map(Number)]; }
    U = [...new Set(U)];
    rows.forEach((r, i) => {
      if (ok(r.eps) && ok(r.ni) && cnt(r) && r.eps * r.ni > 0) { const q = r.eps / (r.ni / cnt(r)), c = near(U, x => Math.abs(Math.log(q / x)));
        if (c !== 1 && Math.abs(Math.log(q / c)) < .12 && Math.abs(Math.log(q)) > .3) { r.eps /= c; done.push([r.end.slice(0, 4), c]); } }
      if (ok(r.shares) && r.dsh > 0 && r.shares > 0) { const q = r.shares / r.dsh, c = near(U, x => Math.abs(Math.log(q / x))); if (c !== 1 && Math.abs(Math.log(q / c)) < .12 && Math.abs(Math.log(q)) > .3) r.shares /= c; }
      if (ok(r.eps)) r.eps /= f[i]; if (ok(r.dsh)) r.dsh *= f[i]; if (ok(r.shares)) r.shares *= f[i]; r.split_factor = f[i]; });
    if (done.length) notes.push("split adjustment, year by year: " + done.map(([y, c]) => `${y} ×${+c.toFixed(3)}`).join(", "));
    const q = anchor > 0 && cnt(rows[n - 1]) ? anchor / cnt(rows[n - 1]) : 1;
    if (q > 1.45 || q < .69) good = false;   // still not on the price's basis (other share classes, ADR, or a split the data does not show)
    return { rows, notes, factors: f, ok: good, gap: q, guessed };
  }
  /* shares × price against an independent market value */
  function shareBasis(price, shares, ref, tol = .10) {
    if (!(price > 0 && shares > 0 && ref > 0)) return { ok: null, ratio: null };
    const q = ref / (price * shares); if (Math.abs(q - 1) <= tol) return { ok: true, ratio: q };
    const c = near(SPLITS, x => Math.min(Math.abs(Math.log(q / x)), Math.abs(Math.log(q * x)))), nr = Math.min(Math.abs(Math.log(q / c)), Math.abs(Math.log(q * c))) < .10;
    return { ok: false, ratio: q, split: nr && c >= 2 ? c : null };
  }
  /* four consecutive quarters (80–100 days apart), the same four for every field */
  function ttm(quarters, fields) {
    const q = quarters.filter(r => r && r.end).sort((a, b) => a.end < b.end ? -1 : 1).slice(-4); if (q.length < 4) return null;
    for (let i = 1; i < 4; i++) { const g = days(q[i - 1].end, q[i].end); if (g < 80 || g > 100) return null; }
    const o = { end: q[3].end }; for (const f of fields) o[f] = q.every(x => ok(x[f])) ? q.reduce((s, x) => s + x[f], 0) : null; return o;
  }
  /* growth between the newest row and the one n years before it (±40 days), decimal */
  function growth(rows, f, n) {
    const R = rows.filter(r => ok(r[f]) && r[f] > 0); if (!R.length) return null; const L = R[R.length - 1]; if (L !== rows[rows.length - 1]) return null;   // the newest year must have the figure: never an old growth rate
    const P = R.find(r => Math.abs(days(r.end, L.end) - 365.25 * n) <= 40); return P ? Math.pow(L[f] / P[f], 1 / n) - 1 : null;
  }

  /* one concept per series (audit P0-03): list of {id, pts: {end: value}} → the best one first, then those that may fill its gaps. Best = newest year,
     then clearly more years, then the larger latest value. A filler must agree within 2% in every shared year; with no shared year it must join
     the series without a jump (×1/1.6 to ×1.6). Mastercard's 5-year sales growth is 16.5%, not the 6.8% a mix of two concepts gave. */
  function oneSeries(list, dates) {
    const D = dates || [...new Set(list.flatMap(x => Object.keys(x.pts)))].sort().reverse(), has = (x, e) => ok(x.pts[e]);
    const A = list.map(x => ({ ...x, first: D.findIndex(e => has(x, e)), n: D.filter(e => has(x, e)).length })).filter(x => x.first >= 0); if (!A.length) return [];
    const val = x => Math.abs(x.pts[D[x.first]]); A.sort((a, b) => a.first - b.first || (Math.abs(a.n - b.n) >= 2 ? b.n - a.n : val(b) - val(a) || b.n - a.n));
    const M = A[0], fills = x => { const sh = D.filter(e => has(M, e) && has(x, e)); if (sh.length) return sh.every(e => Math.abs(x.pts[e] / M.pts[e] - 1) <= .02);
      const a = D.find(e => has(x, e)), ms = D.filter(e => has(M, e)), b = ms[ms.length - 1], q = a < b ? M.pts[b] / x.pts[a] : null; return q != null && q > 1 / 1.6 && q < 1.6; };
    return [M, ...A.slice(1).filter(fills)];
  }

  /* ---------- sector route ---------- */
  /* a text that names software or technology never opens the bank, insurer or lender route ("insurance software", v10) */
  const NOT_FIN = /\b(software|technology|internet|semiconductors?|saas|it services|edp services|data processing)\b/;
  const BLANK = /^(|unknown|n\/?a|none|null|other|misc(ellaneous)?|-+|∅)$/;   // words that say nothing about the business (v11)
  /* what each setting may be (v12): anything else, a name that does not exist included, stops the file */
  const BOUNDS = { req_low: [0, 1], req_high: [0, 1], disc: [0, 1], g_lt: [-.05, .1], g_cap: [0, 1], g_floor: [-.9, 0], years: [5, 5], cap: [0, 1], loss_budget: [0, 1], cost: [0, .05],
    max_age: [1, 400], max_age_flows: [1, 800], old_margin: [0, 1], cover_min: [0, 100], debt_max: [0, 100], dilution_max: [0, 1], max_multiple: [1, 1000],
    cet1_min: [0, 1], npl_max: [0, 1], loss_max: [0, 10], lcr_min: [0, 20], solv_min: [0, 20], solv_us: [0, 20], combined_max: [0, 3],
    prem_low: [0, .3], prem_high: [0, .3], g_gap: [0, .05], rate_age: [1, 400], loss_floor: [0, 1], loss_floor_fin: [0, 1], lev_add: [0, .05], lev_max: [0, .1], cash_need: [0, 1], sure: [.5, 1], lease_years: [0, 20] };
  function route(table, sym, sector, industry, lender) {
    const T = (table && table.routes) || []; if (!T.length) return null; const s = String(sym || "").toUpperCase();
    if (lender === true) return T.find(r => r.key === "lenders") || null;   // an explicit flag wins over the ticker list (v11)
    const no = r => lender === false && r.key === "lenders";   // said not to be a lender: neither its ticker nor its words make it one (v12)
    for (const r of T) if (r.tickers.includes(s) && !no(r)) return r;
    const text = t => { const x = String(t || "").toLowerCase().trim(); return BLANK.test(x) ? "" : x; };
    for (const t of [industry, sector]) { const x = text(t); if (!x) continue; for (const r of T.slice(0, -1)) if (new RegExp(r.rx).test(x) && !no(r) && !(NOT_FIN.test(x) && (r.model === "bank" || r.model === "insurer" || r.key === "lenders"))) return r; }
    return text(sector) || text(industry) ? T[T.length - 1] : null;
  }

  /* ---------- owner earnings, price arithmetic ---------- */
  /* cash left for shareholders after all investment and after paying staff in shares; IFRS: also lease repayments and interest booked under financing */
  function ownerEarnings(r, sbc) {
    if (!r || !ok(r.ocf) || !ok(r.capex)) return null; const s = ok(r.sbc) ? r.sbc : sbc; if (!ok(s)) return null;
    return r.ocf - Math.abs(r.capex) - Math.abs(r.intang || 0) - Math.abs(s) - Math.abs(r.lease || 0) - Math.abs(r.intfin || 0);
  }
  const fade = (g0, lt, p, n) => { const o = []; for (let t = 1; t <= n; t++) o.push(lt + (g0 - lt) * Math.pow(p, t)); return o; };
  function dcf(oe0, g, r, lt) { let v = 0, oe = oe0, d = 1; for (const x of g) { oe *= 1 + x; d /= 1 + r; v += oe * d; } return v + oe * (1 + lt) / (r - lt) * d; }
  /* the starting growth with which the same fading path as the base case (15 years, 80% of the gap kept a year) pays r at this multiple (v13): comparable with the growth used */
  function impliedGrowth(mult, r, lt) {
    if (!(ok(mult) && mult > 0)) return null; let lo = -.30, hi = .60; const f = g => dcf(1, fade(g, lt, .80, 15), r, lt) - mult;
    if (f(lo) > 0) return lo; if (f(hi) < 0) return hi; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2;
  }
  /* year by year: sales, owner earnings, dividends, buybacks with what is left (at the price before that money leaves), price on a straight line in the multiple */
  function path(price, shares, rev, margin, dps0, s, cost, tax = 0) {
    if (!(Math.min(rev, shares, price, margin) > 0)) return null; const m0 = price * shares / (rev * margin), n = s.growth.length, out = []; let R = rev, N = shares, D = dps0, cash = 0, paid = 0;
    s.growth.forEach((g, i) => { const t = i + 1; R *= 1 + g; const mg = margin + (s.margin_end - margin) * t / n, oe = Math.max(R * mg, 0), mult = m0 + (s.exit_multiple - m0) * t / n, val = oe * mult;
      const dv = Math.min(D * N * (1 + g), oe), left = oe - dv, dps = dv / N; N = val > 0 ? Math.max(N * val / (val + left), N * .85) : N; D = dps; const p = val / N; paid += dps; cash += val > 0 ? Math.max(left - .15 * (val + left), 0) / N : 0;   /* above the 15% limit the money stays in cash (v9) */
      const tot = ((p + cash) * (1 - cost) + paid) / (price * (1 + cost + tax)); out.push({ year: t, oe, price: p, ann: tot > 0 ? Math.pow(tot, 1 / t) - 1 : -1 }); });
    return out;
  }
  /* the price at which the base case returns the target (v9): the scenario is rebuilt at every price tried, because its exit multiple follows the price. So the state
     changes exactly at this price; up to v8 the exit multiple of the day was held and the limit shown was too close to the price */
  function maxPrice(target, shares, rev, margin, dps, base, cost, tax = 0) {
    const oe = rev * margin, ann = m => { const w = path(m, shares, rev, margin, dps, base(m * shares / oe), cost, tax); return w[w.length - 1].ann; }; let lo = .01 * oe / shares, hi = 400 * oe / shares;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (ann(m) > target) lo = m; else hi = m; }
    const m = (lo + hi) / 2; return Math.abs(ann(m) - target) <= 1e-6 ? m : null;   /* no price in the range tried gives this return: say so, never print the edge (v11) */
  }
  /* share of the assumption sets that pay at least the middle of the required return, and the 10th and 90th of 100 results */
  function spreadOf(anns, mid) { const a = [...anns].sort((x, y) => x - y), n = a.length, k = Math.floor(n / 10); return { p: a.filter(x => x >= mid).length / n, lo: a[k], hi: a[n - 1 - k], n }; }
  /* a label on one side of the range needs 70% of the assumption sets on that side (v13); in between: too close to call */
  const sureState = (state, P, c) => (state === "below" && P.p < c.sure) || (state === "price_high" && P.p > 1 - c.sure) ? "close" : state;
  /* largest position (v13): the loss it is sized on is the largest of the model's severe case, the 1-in-20 three-year fall at the stock's own volatility, and a floor. No volatility, no size */
  function sizeOf(low, vol, floor, c) {
    if (!(ok(vol) && vol > 0)) return null; const stat = 1 - Math.exp(-1.645 * vol * Math.sqrt(3)), L = Math.max(-low, stat, floor);
    return { max_weight: Math.min(c.cap, c.loss_budget / L), stress_loss: -L, model_loss: low, vol_loss: -stat, vol, floor };
  }
  /* second range, from the cash flows alone (v13): said when it puts the price on the other side */
  function cross(P, gaps) {
    const side = (lo, hi) => P.price < lo ? "below" : P.price > hi ? "above" : "inside", a = side(P.low, P.high); P.cf_state = side(P.cf_low, P.cf_high);
    if (P.cf_state !== a) gaps.push(`depends on the exit price: the price is ${a} the range shown, but ${P.cf_state} the range from the cash flows alone`);
  }
  /* mechanical assumptions, all judgements: growth fades from the delivered rate (at most 20%) to g_lt, keeping 95 / 80 / 50% of the gap each
     year; exit multiple = today's (bull), midway to the justified one (base), the no-growth-premium one (bear); severe = a crash year */
  function scenarios(g, margin, mult, r, c) {
    const lt = c.g_lt, g0 = Math.max(Math.min(g, c.g_cap), c.g_floor), just = p => dcf(1, fade(g0, lt, p, 15).slice(5), r, lt), floor = (1 + lt) / (r - lt), n = c.years, bx = Math.min((Math.min(mult, 60) + just(.80)) / 2, mult);
    const [pb, pu] = g0 >= lt ? [.50, .95] : [.95, .50];   // under the long-run rate, keeping the gap is the bad case (v9): the bear case must never beat the base case
    const gb = fade(g0, lt, pb, n), mb = Math.min(floor, bx);   // the severe case is never kinder than the bear case: when sales already fall faster than its own path, it takes theirs (v12)
    return [{ name: "severe", growth: [-.10, 0, .02, .03, .03].map((a, i) => Math.min(a, gb[i])), margin_end: margin * .70, exit_multiple: Math.min(12, mult, mb) },
      { name: "bear", growth: gb, margin_end: margin * .88, exit_multiple: mb },
      { name: "base", growth: fade(g0, lt, .80, n), margin_end: margin, exit_multiple: bx },
      { name: "bull", growth: fade(g0, lt, pu, n), margin_end: margin * 1.04, exit_multiple: Math.max(Math.min(mult, 60), bx) }];
  }

  /* ---------- quality: six facts, three levels ---------- */
  /* three full years that follow each other: three figures with a year missing between them are not "3 years" (v9) */
  const inRow = R => R.length === 3 && R.every((r, i) => !i || (days(R[i - 1].end, r.end) >= 330 && days(R[i - 1].end, r.end) <= 400));
  function quality(A, oeOf, guess) {
    const L5 = A.slice(-5), F = [], add = (k, label, pass, value, unit) => F.push({ k, label, pass: pass == null ? null : !!pass, value: ok(value) ? value : null, unit });
    const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    const roic = [], om = []; let light = 0, seen = 0;
    for (const r of L5) { const op = ebit(r);
      if (ok(op) && r.rev > 0) om.push(op / r.rev);
      if (ok(op) && ok(r.debt) && ok(r.equity) && ok(r.cash)) { seen++; const ic = r.debt + r.equity - r.cash, tx = r.pretax > 0 && ok(r.tax) ? Math.min(Math.max(r.tax / r.pretax, 0), .40) : .25; if (ic <= 0) { if (op > 0) light++; } else roic.push(op * (1 - tx) / ic); } }
    const rm = roic.length ? med(roic) : null, lightMost = light > seen / 2;
    add("roic", "Return on invested capital at least 10% (5-year median)", seen < 3 || lightMost || roic.length < 3 ? null : rm >= .10, lightMost ? null : rm, lightMost ? "little capital needed" : "%");
    const mean = om.length ? om.reduce((a, b) => a + b, 0) / om.length : null;
    add("steady", "Operating margin steady: worst of 5 years at least 60% of the average", om.length < 4 ? null : mean > 0 && Math.min(...om) >= .6 * mean, om.length < 4 || !(mean > 0) ? null : Math.min(...om) / mean, "ratio");
    const oe = L5.map(oeOf).filter(ok); add("cash", "Positive owner earnings every year", oe.length < 4 ? null : oe.every(v => v > 0), oe.length ? oe.filter(v => v > 0).length : null, "of " + oe.length);
    const c3 = A.slice(-3).filter(r => ok(r.ocf) && ok(r.capex) && ok(r.ni)), ni3 = c3.reduce((s, r) => s + r.ni, 0), fc3 = c3.reduce((s, r) => s + r.ocf - Math.abs(r.capex), 0);
    add("conversion", "Profits turn into cash: at least 80% over 3 years", !inRow(c3) ? null : ni3 > 0 && fc3 / ni3 >= .8, !inRow(c3) || !(ni3 > 0) ? null : fc3 / ni3, "%");
    const g5 = growth(A, "rev", 5) ?? growth(A, "rev", 4); add("growth", "Sales grow faster than 2.5% a year", g5 == null ? null : g5 >= .025, g5, "%/yr");
    const d3 = growth(A, "dsh", 3) ?? growth(A, "shares", 3); add("shares", "Share count not rising (at most 0.5% a year)", d3 == null || guess ? null : d3 <= .005, d3, "%/yr");
    const K = F.filter(x => x.pass != null), p = K.filter(x => x.pass).length, R0 = F[0];
    const level = K.length < 4 ? null : (R0.pass === false && rm < .06) || (p <= Math.floor(K.length / 3) && !R0.pass) ? "low" : R0.pass && p >= K.length - 1 ? "high" : "normal";
    return { level, passed: p, known: K.length, facts: F };
  }
  const ebit = r => ok(r.op) ? r.op : ok(r.pretax) && ok(r.int) ? r.pretax + Math.abs(r.int) : null;

  /* ---------- banks and insurers (v7, 23 Dec 2026): reasons, limits and sources in docs/decision-file.md ---------- */
  /* price to book that pays r when the return starts at ret and drifts to r, keeping p of the gap each year */
  const pbOf = (ret, r, g, p) => Math.max(1 + (ret - r) * p / (1 + r) / (1 - p * (1 + g) / (1 + r)), .1);
  const FIN_LIMITS = { cet1: [0, 1], cet1_req: [0, 1], npl: [0, 1], lcr: [0, 20], solvency: [0, 20], cr: [.2, 3], pyd: [-1, 1], ci: [0, 3], cor: [-.2, .2], ret: [-1, 1] };   // possible values, not limits of a test
  function finPath(price, shares, book, payout, s, g, cost, tax = 0) {
    const m0 = price * shares / book, n = s.returns.length, out = []; let B = book, N = shares, cash = 0, paid = 0;
    s.returns.forEach((ret, i) => { const t = i + 1, ni = B * ret, dist = ni > 0 ? Math.max(ni - B * g, 0) : 0, dv = Math.min(payout * Math.max(ni, 0), dist); B = B + ni - dist;
      const val = B * (m0 + (s.exit_multiple - m0) * t / n), left = dist - dv; paid += dv / N; N = val > 0 ? Math.max(N * val / (val + left), N * .85) : N; if (val > 0) cash += Math.max(left - .15 * (val + left), 0) / N; const p = val / N,   /* shares are bought back at the price before the payout leaves */
        tot = ((p + cash) * (1 - cost) + paid) / (price * (1 + cost + tax)); out.push({ year: t, price: p, ann: tot > 0 ? Math.pow(tot, 1 / t) - 1 : -1 }); });
    return out;
  }
  function finScenarios(ret, mult, r, g) {
    const way = (a, p) => [1, 2, 3, 4, 5].map(t => r + (a - r) * Math.pow(p, t)), bear = ret * .88, bull = ret * 1.04, pb = bear >= r ? .8 : .95, pu = bull >= r ? .95 : .8;   // a return under the required one: keeping the gap is the bad case (v9)
    const bx = Math.min(mult, (Math.min(mult, 4) + pbOf(r + (ret - r) * Math.pow(.9, 5), r, g, .9)) / 2);
    const wb = way(bear, pb), mb = Math.min(bx, pbOf(r + (bear - r) * Math.pow(pb, 5), r, g, pb));   // the severe case is never kinder than the bear case (v12)
    return [{ name: "severe", returns: [0, ret * .3, ret * .5, ret * .6, ret * .7].map((a, i) => Math.min(a, wb[i])), exit_multiple: Math.min(mult, .5, mb) },
      { name: "bear", returns: wb, exit_multiple: mb },
      { name: "base", returns: way(ret, .9), exit_multiple: bx },
      { name: "bull", returns: way(bull, pu), exit_multiple: Math.min(mult, 4) }];
  }
  function financial(d, c, kind, out, end, doubt) {
    const F = d.financial, bank = kind === "bank", { gaps, notes } = out, mid = (c.req_low + c.req_high) / 2, today = d.today, price = d.price, g = c.g_lt, tax = d.buy_tax || 0, pos = v => ok(v) && v > 0, sum = a => a.reduce((x, y) => x + y, 0), avgOf = a => sum(a) / a.length;
    const need = bank ? "own capital requirement, capital ratio and loan losses" : "solvency ratio, combined ratio and reserve development";
    if (!F || F.kind !== kind) return end("none", `no ${bank ? "bank" : "insurer"} figures for this company yet: ${need} are only in its own reports`);
    const A = (F.annual || []).filter(r => r && r.end).map(r => ({ ...r })).sort((a, b) => a.end < b.end ? -1 : 1), ytd = F.ytd, old = F.ytd_prev, G = F.reg || {};
    if (!A.length) return end("none", "no annual statements");
    /* figures typed by hand: a block without its date or a ratio typed as a percentage stops the file */
    const undated = [[F.balance, "balance sheet"], [ytd, "profit of this year"], [old, "profit of the same months a year earlier"], [F.reg, "capital figures"]].find(([b]) => b && !b.end && Object.values(b).some(ok));
    if (undated) return end("none", `no date on the ${undated[1]}`);
    const odd = Object.keys(FIN_LIMITS).find(k => [...A, G].some(r => ok(r[k]) && !(r[k] >= FIN_LIMITS[k][0] && r[k] <= FIN_LIMITS[k][1])));
    if (odd) return end("none", `a ratio in the figures is not possible (${odd}): wrong unit`);
    const L = A[A.length - 1], own = r => !r ? null : bank && ok(r.tangible) ? r.tangible : !ok(r.equity) ? null : !bank ? r.equity : ok(r.intang) ? r.equity - Math.abs(r.intang) : null;
    const late = e => (d.splits || []).filter(s => s.date > e).reduce((p, s) => p * s.ratio, 1), cnt = r => r && pos(r.shares) ? r.shares * late(r.end) : null;
    const bal = own(F.balance) != null && F.balance.end >= L.end ? F.balance : L, book = own(bal); let N = cnt(bal) || cnt(L);
    const gain = r => ok(r.gain) ? r.gain : 0;   // after-tax gain on businesses sold inside the profit: left out of the return, because it comes once
    /* last 12 months = year + this year to date - the same months a year earlier, only when they line up */
    const line = !!(ytd && old && ytd.end > L.end && Math.abs(days(old.end, ytd.end) - 365) <= 8 && days(L.end, ytd.end) < 360);
    let T = L; if (line) { T = { end: ytd.end }; for (const k of ["ni", "prov", "ppop"]) T[k] = ok(L[k]) && ok(ytd[k]) && ok(old[k]) ? L[k] + ytd[k] - old[k] : null; T.gain = gain(L) + gain(ytd) - gain(old); }
    if (!ok(T.ni)) T = L;
    const nw = bal.end > T.end ? bal.end : T.end, ce = G.end ?? null;
    if (days(nw, today) > c.max_age || days(T.end, today) > c.max_age_flows) return end("none", `accounts too old: profit to ${dmy(T.end)}, balance sheet ${dmy(bal.end)}`);
    if (ce && days(ce, today) > (bank ? c.max_age : c.max_age_flows)) return end("none", `accounts too old: capital figures of ${dmy(ce)}`);
    if (ce && days(ce, today) > c.max_age) gaps.push(`old data: the solvency figure is of ${dmy(ce)}, published once a year`);
    if (days(T.end, today) > c.max_age) gaps.push(`old data: profit only to ${dmy(T.end)}`);
    if (!pos(book)) return end("none", "book value of the shareholders is missing or negative");
    if (d.per_adr) N = d.shares;
    else if (!N) return end("none", "no share count in the company's reports");
    else if (!(N / d.shares >= .8 && N / d.shares <= 1.25) && !(pos(d.mcap_ref) && price * N / d.mcap_ref >= .8 && price * N / d.mcap_ref <= 1.25)) return end("none", "the reports' share count and today's differ by more than 25% and no split explains it");
    /* return on (tangible) equity of each year: profit / average of opening and closing equity, else the figure the company publishes */
    const retOf = i => { const a = i ? own(A[i - 1]) : null, b = own(A[i]);
      if (ok(A[i].ni) && pos(a) && pos(b) && Math.abs(days(A[i - 1].end, A[i].end) - 365.25) <= 10) return (A[i].ni - Math.max(gain(A[i]), 0)) / ((a + b) / 2);
      return ok(A[i].ret) ? A[i].ret : null; };
    const R5 = A.map((_, i) => retOf(i)).slice(-5), rl = R5[R5.length - 1], Y = R5.filter(x => x != null), o1 = own(L), word = bank ? "tangible equity" : "equity";
    const Kb = A[A.length - 2], o0 = Kb ? own(Kb) : null, back = 365 - days(L.end, T.end), span = Kb ? days(Kb.end, L.end) : 0;
    const op_ = pos(o0) && pos(o1) && span && back >= 0 && back <= span ? o1 + (o0 - o1) * back / span : o1;   // book at the start of the same 12 months, between the two year ends (v10)
    const rT = T !== L && pos(o1) ? (T.ni - Math.max(gain(T), 0)) / ((op_ + book) / 2) : rl, avg = Y.length ? avgOf(Y) : null;
    const ret = Y.length < 3 || rl == null ? null : (1 + Math.min(avg, rT)) * (d._kx || 1) - 1, basis = ret == null ? null : avg <= rT + 1e-12 ? `average of ${Y.length} years` : "latest 12 months, lower than the average";
    if (ret != null && Y.length < 5) gaps.push(`only ${Y.length} years of return on ${word}: no full cycle`);
    const mcap = price * N, mult = mcap / book;
    if (!(mult >= .05 && mult <= 15) || (pos(o1) && !(book / o1 >= 1 / 3 && book / o1 <= 3)) || [...Y, rT].some(x => ok(x) && Math.abs(x) > 1)) return end("none", "price, book value and profit do not fit together: wrong unit or currency in the figures");
    const loose = ytd && ytd.end > L.end && T === L && ok(ytd.ni) ? ytd : null;   // a newer profit that cannot be turned into 12 months: a loss still fails the test
    if (loose) gaps.push(`profit to ${dmy(loose.end)} not used: the same months a year earlier are missing`);
    if ([...A.slice(-5), T].some(r => gain(r) > 0)) notes.push("one-time gains on businesses sold are left out of the return, not out of the profit shown");
    out.base = { end: T.end, bal_end: bal.end, reg_end: ce, kind, book, profit: T.ni ?? null, ret_latest: rT, ret_avg: avg, years: Y.length, ret, basis, shares: N, mcap };
    /* safety */
    const S = out.safety, add = (k, label, critical, pass, value, limit, unit, note) => S.push({ k, label, critical, pass, value: ok(value) ? value : null, limit, unit, note: note || null });
    const a3 = A.slice(-3).map(r => r.ni).filter(ok), p3 = [...a3, ...(T !== L ? [T.ni] : loose && loose.ni <= 0 ? [loose.ni] : [])], full = inRow(A.slice(-3).filter(r => ok(r.ni))), dN = A.map(cnt), q = A.findIndex(r => Math.abs(days(r.end, L.end) - 1095.75) <= 40), nl = dN[dN.length - 1];
    const l4 = dN.slice(-4), jump = d.splits == null && l4.some((b, i) => i && l4[i - 1] && b && !(b / l4[i - 1] > .7 && b / l4[i - 1] < 1.4)); let dl = null;
    if (q >= 0 && dN[q] && nl && !jump) dl = Math.pow(nl / dN[q], 1 / 3) - 1;
    const recent = k => [...A.slice(-3).map(r => r[k]).filter(ok), ...(ok(G[k]) ? [G[k]] : [])]; let v;
    if (bank) {
      const room = ok(G.cet1) && ok(G.cet1_req) ? G.cet1 - G.cet1_req : null;
      add("capital", "Core capital at least 1 point above the bank's own requirement", true, room == null ? null : room >= c.cet1_min - 1e-9, room, c.cet1_min, "pt", room == null ? null : `CET1 ${r1(G.cet1 * 100)}% against ${r1(G.cet1_req * 100)}% required`);
    } else {
      const sb = G.solvency_basis, known = sb === "Solvency II" || sb === "US statutory", lim = sb === "US statutory" ? c.solv_us : c.solv_min; v = G.solvency;   // a ratio on another basis has no limit here (v9)
      add("solvency", `Own funds at least ${lim} times the legal requirement`, true, ok(v) && known ? v >= lim : null, v, lim, "×", known ? sb : sb == null ? "the basis of the ratio is not stated: European and American ratios have different limits" : `${sb}: no limit is set for this measure`);
    }
    add("profit", "Profit for shareholders in each of the last 3 years", true, p3.some(x => x <= 0) ? false : full ? true : null, p3.length ? p3.filter(x => x > 0).length : null, p3.length, `of ${p3.length}`);
    if (bank) {
      const P = [T, ytd, L].find(r => r && ok(r.prov) && ok(r.ppop)); v = P && P.ppop > 0 ? P.prov / P.ppop : null;
      add("losses", "Loan losses take at most half of the profit before them", true, !P ? null : P.ppop > 0 && v <= c.loss_max, v, c.loss_max, "%");
      v = G.npl; add("npl", "Bad loans at most 5% of loans", false, ok(v) ? v <= c.npl_max : null, v, c.npl_max, "%");
      v = G.lcr; add("lcr", "Liquid assets at least 110% of a 30-day outflow", false, ok(v) ? v >= c.lcr_min : null, v, c.lcr_min, "%");
    } else {
      const cr = recent("cr"); v = cr.length >= 2 ? avgOf(cr) : null;
      add("combined", "Claims and costs below premiums (combined ratio under 100%)", true, v == null ? null : v < c.combined_max, v, c.combined_max, "%");
      const rd = recent("pyd"); v = rd.length >= 2 ? avgOf(rd) : null;
      add("reserves", "Old claims did not cost more than was set aside", true, v == null ? null : v >= 0, v, 0, "%", v == null ? null : v >= 0 ? "share of premiums released from earlier years" : "share of premiums added for earlier years");
    }
    add("dilution", "Share count grows at most 3% a year (3 years)", false, dl == null ? null : dl <= c.dilution_max, dl, c.dilution_max, "%/yr", jump ? "share counts jump and no split explains it" : null);
    const fg = d.filing_flags; add("filings", "No restatement, going-concern or late-filing warning", false, fg == null ? null : fg.length === 0, null, null, "", fg && fg.length ? fg.join("; ") : null);
    const low1 = s => s.charAt(0).toLowerCase() + s.slice(1); gaps.push(...S.filter(x => x.pass == null && !x.critical).map(x => "not checked: " + low1(x.label)));
    /* quality */
    const Q = [], fact = (k, label, pass, value, unit) => Q.push({ k, label, pass, value: ok(value) ? value : null, unit }), nums = (k, n) => A.slice(-n).map(r => r[k]).filter(ok), least = Y.length ? Math.min(...Y) : null;
    fact("ret", `Return on ${word} at least 10% (average of 3 to 5 years)`, Y.length < 3 ? null : avg >= .10, avg, "%");
    fact("steady", "Return steady: worst year at least 60% of the average", Y.length < 4 ? null : avg > 0 && least >= .6 * avg, Y.length >= 4 && avg > 0 ? least / avg : null, "ratio");
    if (bank) {
      let x = nums("ci", 3); v = x.length === 3 ? avgOf(x) : null; fact("cost", "Costs at most 55% of income (3-year average)", v == null ? null : v <= .55, v, "%");
      x = nums("cor", 5); v = x.length >= 3 ? avgOf(x) : null; fact("risk", "Loan losses at most 0.5% of loans a year (average of 3 to 5 years)", v == null ? null : v <= .005, v, "%2");
    } else {
      let x = nums("cr", 5); v = x.length >= 3 ? avgOf(x) : null; fact("under", "Combined ratio at most 95% (average of 3 to 5 years)", v == null ? null : v <= .95, v, "%");
      x = nums("pyd", 5); fact("release", "Old claims cost no more than set aside, every year", x.length < 3 ? null : x.every(y => y >= 0), x.length ? x.filter(y => y >= 0).length : null, `of ${x.length}`);
    }
    const ps = A.map((r, i) => dN[i] && own(r) != null ? own(r) / dN[i] : null), pl = ps[ps.length - 1]; let gb = null;
    for (const n of [5, 4, 3]) { const i = A.findIndex(r => Math.abs(days(r.end, L.end) - 365.25 * n) <= 40); if (gb == null && i >= 0 && pos(ps[i]) && pos(pl) && !jump) gb = Math.pow(pl / ps[i], 1 / n) - 1; }
    fact("book", `${bank ? "Tangible book" : "Book"} value a share grows at least 2.5% a year`, gb == null ? null : gb >= .025, gb, "%/yr");
    fact("shares", "Share count not rising (at most 0.5% a year)", dl == null ? null : dl <= .005, dl, "%/yr");
    const K = Q.filter(x => x.pass != null), p = K.filter(x => x.pass).length, q0 = Q[0].pass;
    const lv = K.length < 4 ? null : (q0 === false && avg < .06) || (p <= Math.floor(K.length / 3) && !q0) ? "low" : q0 && p >= K.length - 1 ? "high" : "normal";
    out.quality = { level: lv, passed: p, known: K.length, facts: Q }; const qv = d.quality_view || {};
    if (lv && LEVELS.includes(qv.level) && qv.why) { if (LEVELS.indexOf(qv.level) <= LEVELS.indexOf(lv)) Object.assign(out.quality, { rule_level: lv, level: qv.level, why: qv.why }); else gaps.push("the quality level set by hand is above the rules' level: not used"); }
    /* price */
    if (ret != null && ret > 0) {
      const py = A.slice(-3).filter(r => ok(r.dps) && pos(r.shares) && ok(r.ni) && r.ni - Math.max(gain(r), 0) > 0).map(r => r.dps * r.shares / (r.ni - Math.max(gain(r), 0))), pay = py.length ? Math.min(avgOf(py), 1) : 0;
      if (!pay) gaps.push("dividends not found: all payouts are counted as buybacks");
      const sc = finScenarios(ret, mult, c.disc, g), annAt = m => finPath(m, N, book, pay, finScenarios(ret, m * N / book, c.disc, g)[2], g, c.cost, tax)[4].ann, top = target => { let lo = .01 * book / N, hi = 40 * book / N;
        for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (annAt(m) > target) lo = m; else hi = m; } const m = (lo + hi) / 2; return Math.abs(annAt(m) - target) <= 1e-6 ? m : null; };
      for (const s of sc) { const w = finPath(price, N, book, pay, s, g, c.cost, tax); out.scenarios.push({ ...s, ann: w[4].ann, price_end: w[4].price, low: Math.min(...w.map(x => x.price)) / price - 1 }); }
      /* the return on book with which the base case pays the middle of the two limits at today's price */
      let lo = 0, hi = 5; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (finPath(price, N, book, pay, finScenarios(m, mult, c.disc, g)[2], g, c.cost, tax)[4].ann < mid) lo = m; else hi = m; } const need1 = (lo + hi) / 2;
      out.price = { price, low: top(c.req_high), high: top(c.req_low), multiple: mult, oe_yield: null, growth_used: null, growth_3y: null, growth_5y: null, implied: null, implied_low: null, implied_high: null,
        kind, need: need1, delivered: ret, earn_yield: ret * book / mcap, payout: pay, rare: need1 > Math.max(...Y), expected: out.scenarios[2].ann };
      const spr = Z5.flatMap(a => Z5.flatMap(b => Z5.map(e => finPath(price, N, book, pay, finScenarios(ret * (1 + .10 * a), mult, Math.max(c.disc + .01 * b, g + .0075 * e + .015), g + .0075 * e)[2], g + .0075 * e, c.cost, tax)[4].ann)));
      const cf = r => pbOf(ret, r, g, .9) * book / N / (1 + c.cost + tax);
      Object.assign(out.price, { chance: spreadOf(spr, mid), cf_low: cf(c.req_high), cf_high: cf(c.req_low), req_low: c.req_low, req_high: c.req_high, excess_cash: null });
      out.size = sizeOf(Math.min(...out.scenarios.map(s => s.low)), d.vol3y, c.loss_floor_fin, c); if (!out.size) doubt.push("the 3-year volatility of the stock is not known");
      out.tests = [{ k: "ret", limit: sc[1].returns[0], now: rT }, ...S.filter(x => ["capital", "losses", "solvency", "combined"].includes(x.k)).map(x => ({ k: x.k, limit: x.limit, now: x.value }))];
    }
    notes.push(F.standard === "US GAAP" ? (bank ? "US rules book expected loan losses for the whole life of a loan at once, European rules do so only after the risk has risen: do not compare the two directly" : "US rules and IFRS 17 measure an insurer's equity and profit differently: do not compare the two directly")
      : bank ? "tangible book, return and loan losses come from the bank's own reports" : "book value under IFRS 17 leaves out the unearned profit of life contracts (CSM): the return on book looks higher for a life insurer");
    /* verdict */
    const bad = S.filter(x => x.pass === false); if (bad.length) return end("unsafe", bad.map(x => x.label + ": not met" + (x.note ? ` (${x.note})` : "")));
    const un = S.filter(x => x.critical && x.pass == null); if (un.length) return end("none", un.map(x => "not enough data: " + low1(x.label)));
    const qo = out.quality; if (!qo.level) return end("none", `only ${qo.known} of the 6 quality facts are known (4 needed)`);
    if (qo.level === "low") return end("weak", qo.why || `${qo.passed} of ${qo.known} quality facts met`);
    if (!out.price) return end("none", Y.length < 3 ? `fewer than 3 years of return on ${word}` : ret == null ? `the return on ${word} of the last year is not known` : `the return on ${word} is zero or negative without one-time gains: no price range`);
    if (out.price.low == null || out.price.high == null) return end("none", NO_ROOT);
    cross(out.price, gaps);
    return end(sureState(price < out.price.low ? "below" : price > out.price.high ? "price_high" : "in_range", out.price.chance, c));
  }

  /* ---------- the file ---------- */
  function decide(d, table) {
    const c = { ...DEFAULTS, ...(d.settings || {}) }, today = d.today, why = [], gaps = [], notes = [...(d.notes || [])];
    const out = { engine: ENGINE, state: "none", label: STATES.none, reasons: why, gaps, notes, route: null, base: null, safety: [], inputs: null, oneoff: null, latest: d.latest || null, quality: null, price: null, scenarios: [], size: null, nosize: null, settings: c, rate: null, evidence: EVIDENCE, tests: [] };
    /* no position size without a price state (v9), nor when the result leans on older or incomplete figures than the newest report (v11): the reasons are in nosize */
    const doubt = [], end = (s, r) => { if (r) why.push(...[].concat(r)); out.state = s; out.label = STATES[s]; if (["none", "unsafe", "weak"].includes(s)) out.size = null;
      else if (s === "price_high") { out.size = null; out.nosize = ["the price is above the range: the base case pays less than the required return"]; }
      else if (s === "close" && out.price && ok(out.price.high) && d.price > out.price.high) { out.size = null; out.nosize = ["the price is above the range, though too close to call"]; }   /* under the range it keeps its size, as a price inside it does: a lower price never costs the size */
      else if (doubt.length) { out.size = null; out.nosize = doubt; } return out; };
    const wrong = Object.keys(c).sort().find(k => !BOUNDS[k] || !ok(c[k]) || c[k] < BOUNDS[k][0] || c[k] > BOUNDS[k][1]); if (wrong) return end("none", `the limits set by hand must be numbers in a possible range, over 5 years: check ${wrong}`);
    /* (v13) growth for ever and the required return belong to a currency: both follow the 10-year government yield of the currency of the price, to 0.1 point. A limit set by the reader is left as it is */
    const own = new Set(Object.keys(d.settings || {})), rt = d.rate || {}, yo = v => ok(v) && v >= -.03 && v <= .30, near3 = v => Math.floor(v * 1000 + .5) / 1000, fresh = a => a != null && a >= -1 && a <= c.rate_age, seen = ageOf(rt.date, today); let y = rt.y10, noRate = null;
    if (yo(y) && fresh(seen)) { y = near3(y);
      if (!own.has("g_lt")) c.g_lt = Math.max(Math.min(c.g_lt, y - c.g_gap), 0);
      if (!own.has("req_low")) c.req_low = own.has("req_high") ? Math.min(y + c.prem_low, c.req_high) : y + c.prem_low;   // one limit set by the reader: the other still follows the yield
      if (!own.has("req_high")) c.req_high = Math.max(y + c.prem_high, c.req_low);
      if (!own.has("disc")) c.disc = y + (c.prem_low + c.prem_high) / 2;
      out.rate = { cur: rt.cur ?? null, y10: y, date: String(rt.date).slice(0, 10) }; }
    else if (!["g_lt", "req_low", "req_high", "disc"].every(k => own.has(k))) noRate = `the 10-year government yield${rt.cur ? " for " + rt.cur : ""} is ${ok(y) && seen != null && seen > c.rate_age ? "too old" : "not known"}: growth and required return depend on the currency`;
    /* accounts in another currency than the price: their growth holds that currency's inflation, so it is moved by the gap between the two yields before it meets a required return in the currency of the price */
    const ra = d.rate_acc; let kx = 1;
    if (ra) { if (out.rate && yo(ra.y10) && fresh(ageOf(ra.date, today))) { kx = (1 + y) / (1 + near3(ra.y10));
        if (Math.abs(kx - 1) > .0005) notes.push(`the accounts are in ${ra.cur} and the price in ${rt.cur}: growth${d.financial ? " and return" : ""} are ${r1(Math.abs(kx - 1) * 100)} points a year ${kx < 1 ? "lower" : "higher"} here than in the accounts, the gap between the two government yields`); }
      else { gaps.push(`no dated 10-year yield for ${ra.cur || "the currency of the accounts"}: growth in that currency cannot be compared with a return in ${rt.cur || "the currency of the price"}`); doubt.push("growth and required return are in two currencies"); } }
    d = { ...d, _auto: !own.has("req_low") && !own.has("req_high"), _y: out.rate ? y : 0, _kx: kx }; const mid = (c.req_low + c.req_high) / 2;
    if (!(c.disc - c.g_lt >= .01 - 1e-9 && c.req_low - c.g_lt >= .01 - 1e-9 && c.req_high >= c.req_low && c.req_high <= 1 && c.cap > 0 && c.cap <= 1 && c.loss_budget >= 0 && c.loss_budget <= 1 && c.cost >= 0 && c.cost <= .05))
      return end("none", `the limits set by hand do not work: the required return must start at ${r1((c.g_lt + .01) * 100)}% a year or more, the second limit must not be under the first, and the two position limits lie between 0 and 100%`);
    const pday = d.price_date ? String(d.price_date).slice(0, 10) : null, page = pday ? days(pday, d.today) : 0;
    const oldPrice = page > 10 ? `the price is of ${dmy(pday)}: too old to compare with a range` : page < -1 ? `the price is dated ${dmy(pday)}, after the day of the run` : null;   // (v10, v11) said once the route is known
    if ("price_date" in d && !pday) doubt.push("the price has no date");
    if (page === -1) doubt.push("the price is dated a day after the run");   // a time zone can explain one day, never prove it (v12)
    /* 1. data */
    const A0 = (d.annual || []).filter(r => r && r.end).map(r => ({ ...r })).sort((a, b) => a.end < b.end ? -1 : 1), L0 = A0[A0.length - 1];
    /* a sector that needs its own model is said first: more useful than a list of missing lines */
    const R0 = route(table, d.ticker, d.sector, d.industry, d.lender);
    if (R0 && R0.model === "needs" && !R0.if_profitable) { out.route = { key: R0.key, name: R0.name, model: R0.model, cyclical: R0.cyclical, look: R0.look, caution: R0.caution || null }; return end("none", R0.caution); }
    if (R0 && (R0.model === "bank" || R0.model === "insurer")) {   // their own model: equity only, no cash flow and no debt ratio
      out.route = { key: R0.key, name: R0.name, model: R0.model, cyclical: R0.cyclical, look: R0.look, caution: R0.caution || null };
      if (!(d.price > 0)) why.push("no price");
      if (!(d.shares > 0)) why.push("no share count");
      if (d.currency_ok === false) why.push("accounts and price are in different currencies and no dated rate was found");
      if (oldPrice) why.push(oldPrice);
      if (noRate) why.push(noRate);
      return why.length ? end("none") : financial(d, c, R0.model, out, end, doubt);
    }
    const flowsOk = r => r && ok(r.rev) && r.rev > 0 && ok(r.ocf) && ok(r.capex);
    const N0 = L0;   // the newest annual report as published, also when it lacks sales or cash flow
    if (A0.some(flowsOk)) while (!flowsOk(A0[A0.length - 1])) A0.pop();   // a newer year that lacks sales or cash flow: the last complete year is used, its age decides
    if (N0 && A0.length && A0[A0.length - 1].end < N0.end) { gaps.push(`old data: the report of the year to ${dmy(N0.end)} has no complete sales and cash flow in the free sources, so the 3-year tests stop a year earlier`); doubt.push("the newest annual report is incomplete"); }
    if (!(d.price > 0)) why.push("no price"); if (!(d.shares > 0)) why.push("no share count"); if (!L0) why.push("no annual statements");
    if (noRate) why.push(noRate);
    if (d.currency_ok === false) why.push("accounts and price are in different currencies and no dated rate was found");
    if (why.length) return end("none");
    let shares = d.shares; const sb = shareBasis(d.price, shares, d.mcap_ref);
    if (sb.ok === false) { if (sb.split) { shares = d.mcap_ref / d.price; notes.push(`share count on another split basis (${sb.split}:1): market value used`); } else if (sb.ratio > 1) { shares = d.mcap_ref / d.price; gaps.push(`the market value is ${r1((sb.ratio - 1) * 100)}% above shares × price (probably other share classes): the larger, more cautious value is used`); doubt.push("shares × price and the market value differ by more than 10%"); } else if (sb.ratio >= .6) { gaps.push(`share count ${r1((1 / sb.ratio - 1) * 100)}% above the market value's: the larger, more cautious count is used`); doubt.push("shares × price and the market value differ by more than 10%"); } else return end("none", "shares × price and the market value disagree by more than 40%"); }
    /* one share class counted instead of all (Heico: 55 of 139 million): the diluted count of the newest accounts is used when today's count is well under it */
    let whole = false, n1 = null;
    { const q = d.ttm && d.ttm.dsh > 0 && d.ttm.end > L0.end ? d.ttm : L0;
      if (d.splits && !d.per_adr && q.dsh > 0) { const n0 = fixScale(q.dsh, shares)[0]; n1 = d.splits.filter(s => s.date > q.end).reduce((a, s) => a * s.ratio, n0); const near1 = x => shares >= .85 * x && shares <= 1.45 * x;
        if (!near1(n0) && !near1(n1) && shares < n1) { shares = n1; whole = true; gaps.push("today's share count looks like one share class only: the diluted count of the accounts is used"); } } }
    const B = splitBasis(A0, d.splits ?? null, d.per_adr ? null : shares), A = B.rows, L = A[A.length - 1]; notes.push(...B.notes); out.rows = A;
    if (!B.ok && !d.per_adr) return end("none", "today's share count and the accounts' differ by more than 45% and no split explains it");
    /* (v13) options, restricted shares and convertibles already issued: the newest year's diluted average over its basic average, applied to today's count */
    { const K = A[A.length - 2], up = v => ok(v) && v > 0;
      if (!d.per_adr && !whole && K && up(L.dsh) && up(L.shares) && up(K.shares) && days(K.end, L.end) >= 330 && days(K.end, L.end) <= 400) { const q = L.dsh / ((L.shares + K.shares) / 2) - 1;
        if (q > .0005 && q <= .10) { shares *= 1 + q; notes.push(`options and similar rights add ${r1(q * 100)}% to the share count`); }
        else if (q > .10) { const nd = n1 || L.dsh;   // that much is seldom options: shares issued during the year, a merger, a wrong count. Today's count holds those already, so the newest diluted count is used when it is higher
          if (nd > shares * 1.10) doubt.push("the diluted share count is far above today's");
          if (nd > shares) { gaps.push(`the accounts' diluted share count is ${r1((nd / shares - 1) * 100)}% above today's: the diluted count is used`); shares = nd; } } } }
    const T = flowsOk(d.ttm) && d.ttm.end > L.end ? d.ttm : null, P = T || (flowsOk(L) ? L : null);
    /* (23 Dec 2026, owner's rule) always the newest report: profit, depreciation and interest come from the newest 12 months (or year) that has a profit,
       even when that report lacks sales or cash flow; one missing line never sends the whole file back to an older report */
    const E = [d.ttm, N0, P, L].filter(r => r && r.end && ebit(r) != null).sort((a, b) => a.end < b.end ? 1 : a.end > b.end ? -1 : 0)[0] || P;
    if (!P) return end("none", "missing in the free sources: " + [["rev", "sales"], ["ocf", "operating cash flow"], ["capex", "investment"]].filter(x => !ok(L[x[0]])).map(x => x[1]).join(", "));
    for (let i = Math.max(1, A.length - 5); i < A.length; i++) { const a = A[i - 1].rev, b = A[i].rev; if (a > 0 && b > 0 && (b / a < .7 || b / a > 1.7)) gaps.push(`sales changed by ${r1((b / a - 1) * 100)}% in ${A[i].end.slice(0, 4)}: a sale, a merger or a restatement can break the series`); }
    let bal = [d.balance, P, N0, L].filter(r => r && r.end && ok(r.debt) && r.end <= today).reduce((a, r) => !a || r.end > a.end ? r : a, null);   // the newest balance sheet that has the debt, whatever its cash flow lacks (v9)
    /* the newest balance sheet without its total debt (v11): what it does say (parts falling due, cash) is kept, and an older total counts only with a margin.
       Both reports without any debt line: still no debt line, checked in core against the other liabilities of the newest one. An older total of zero says nothing about today (v12): the same check, and no size */
    const NB = d.balance && d.balance.end && d.balance.end <= today ? d.balance : null, newer = !!(bal && NB && NB.end > bal.end), most = k => { const v = [NB, bal].filter(r => r && ok(r[k])).map(r => r[k]); return v.length ? Math.max(...v) : null; };
    if (bal && days(bal.end, today) > c.max_age_flows) return end("none", `accounts too old: the newest total debt is of ${dmy(bal.end)}`);
    if (newer && bal.debt === 0 && !(most("due12") > 0) && !(most("due24") > 0)) { if (!bal.nodebt) { gaps.push(`old data: the balance sheet of ${dmy(NB.end)} does not give the total debt; there was none on ${dmy(bal.end)}, so its other liabilities are checked instead`); doubt.push("the newest report does not give the total debt"); }
      bal = { ...NB, debt: 0, nodebt: 1 }; }
    else if (newer || bal && days(bal.end, today) > c.max_age && days(P.end, today) <= c.max_age) { const cs = [bal, newer ? NB : bal].map(r => r.cash).filter(ok);
      gaps.push(newer ? `old data: the balance sheet of ${dmy(NB.end)} does not give the total debt; the debt of ${dmy(bal.end)} is used and must pass with ${r1(c.old_margin * 100)}% more` : `old data: the newest balance sheet is of ${dmy(bal.end)}; its debt must pass with ${r1(c.old_margin * 100)}% more`);
      if (newer) bal = { ...bal, due12: most("due12"), due24: most("due24"), cash: cs.length ? Math.min(...cs) : null, debt: Math.max(bal.debt, most("due12") || 0, most("due24") || 0) }; bal = { ...bal, stale: true }; doubt.push("the newest report does not give the total debt"); }
    const fl = days(P.end, today), any = Math.min(fl, bal && bal.end ? days(bal.end, today) : 1e9);
    if (fl > c.max_age_flows || any > c.max_age) return end("none", `accounts too old: cash flow to ${dmy(P.end)}, ${fl} days`);
    if (fl > c.max_age && E.end <= P.end) gaps.push(`old data: sales and cash flow only to ${dmy(P.end)} (${fl} days old), a half-year report should be newer`);
    if (fl > c.max_age || E.end > P.end) doubt.push("sales or cash flow are older than the newest report");
    if (E.end > P.end) gaps.push(`old data in the price range: sales or cash flow stop at ${dmy(P.end)}; the debt tests use profit to ${dmy(E.end)}`);
    const be = d.balance && d.balance.end; if (be && be > E.end && (Date.parse(be) - Date.parse(E.end)) / 864e5 > 45) gaps.push(`old data: the balance sheet is of ${dmy(be)} but the newest usable profit is to ${dmy(E.end)}`);
    if (d.ifrs && !ok(P.lease)) gaps.push("lease repayments not found (IFRS books them outside operating cash flow): owner earnings may be too high");
    if (d.ifrs && !ok(P.lease)) doubt.push("lease repayments are not known");
    /* 2. sector route */
    let R = route(table, d.ticker, d.sector, d.industry, d.lender); if (!R) return end("none", "sector unknown: no method can be chosen");
    const known = A.concat(T ? [T] : []).filter(r => ok(r.sbc) && r.rev > 0).map(r => Math.abs(r.sbc) / r.rev), hiS = known.length ? Math.max(...known) : R.sbc_allowance;
    const oeAt = m => r => ownerEarnings(r, r && ok(r.rev) ? m * r.rev : null);
    if (R.if_profitable) { const s3 = A.slice(-3).map(oeAt(hiS)); if (s3.length >= 3 && s3.every(ok) && s3.reduce((a, b) => a + b, 0) > 0) R = table.routes.find(x => x.key === R.if_profitable); }
    out.route = { key: R.key, name: R.name, model: R.model, cyclical: R.cyclical, look: R.look, caution: R.caution || null };
    if (R.model === "needs") return end("none", R.caution);
    if (oldPrice) return end("none", oldPrice);
    if (ok(R.g_lt)) c.g_lt = Math.min(c.g_lt, R.g_lt);   // concessions end: lower long-run growth
    /* 3–5 are run twice when pay in shares is unknown: without it and with a cautious allowance; the file concludes only if both agree */
    const unknown = !ok(P.sbc) || A.slice(-3).some(r => !ok(r.sbc)), bound = [hiS].concat(unknown && !known.length ? [0] : []);
    const y3 = String(+L.end.slice(0, 4) - 3), guess = B.guessed.some(y => y >= y3) || (!B.ok && !d.per_adr);   // an unconfirmed split in the last 3 years: dilution cannot be read
    /* a year of unusually heavy investment (latest margin under half of the 3-year average): tried on both margins as well */
    const one = m => { const a = core(d, c, R, A, P, bal, shares, mid, oeAt(m), guess, false, E), b = a.base, heavy = !R.cyclical && b.margin_3y > 0 && b.margin_latest < .5 * b.margin_3y; return heavy ? [a, core(d, c, R, A, P, bal, shares, mid, oeAt(m), guess, true, E)] : [a]; };
    const W0 = bound.map(one), V0 = W0[0], X = V0[V0.length - 1], run = W0.map(v => v[v.length - 1]); doubt.push(...X.doubt); Object.assign(out, { base: X.base, safety: X.safety, inputs: X.inputs, oneoff: X.oneoff || null, quality: X.quality, price: X.price, scenarios: X.scenarios, size: X.size, tests: X.tests, settings: X.settings });
    gaps.push(...X.gaps); if (X.base) { X.base.sbc_known = !unknown; X.base.sbc_allowance = unknown ? hiS : null; }
    if (unknown) (known.length ? notes : gaps).push(known.length ? `pay in shares missing in some years: the highest known share of sales used (${r1(hiS * 100)}%)` : `pay in shares not published in the data: tried at 0 and at ${r1(hiS * 100)}% of sales`);
    if (R.caution) notes.push(R.caution);
    /* (v14) worked out on several readings and one of them has the price above its range: whatever the others say, no largest position */
    if (X.state !== "price_high" && W0.some(v => v.some(q => q.state === "price_high"))) doubt.push("one of the readings puts the price above its range");
    if (V0.length > 1) { const a = V0[0], b = X.base; b.heavy = true; gaps.push(`heavy investment: owner earnings are ${r1(b.margin_latest * 100)}% of sales over the latest 12 months against ${r1(b.margin_3y * 100)}% on the 3-year average; the figures shown use the average`);
      const both = q => q.state !== X.state && (q.state === "close" || X.state === "close") && PRICED.includes(q.state) && PRICED.includes(X.state);
      if (both(a)) return end("close", [...X.why, "a year of heavy investment moves the result"]);
      if (a.state !== X.state && (X.state !== "price_high" || a.state === "unsafe")) return end("none", ["a year of heavy investment decides the result", `on the 3-year average: ${STATES[X.state]}; on the latest 12 months: ${a.state === "none" ? "no price range" : STATES[a.state]}`]); }
    if (run.length > 1 && run[1].state !== X.state && (run[1].state === "close" || X.state === "close") && PRICED.includes(run[1].state) && PRICED.includes(X.state)) return end("close", [...X.why, "pay in shares is not published in the data and moves the result"]);
    if (run.length > 1 && run[1].state !== X.state) return end("none", ["pay in shares is not published in the data and it decides the result", `with ${r1(hiS * 100)}% of sales: ${STATES[X.state]}; without: ${STATES[run[1].state]}`]);
    return end(X.state, X.why);
  }

  /* newest growth of sales (v9): the last 12 months against the 12 before; else the newest half-year or nine months against the same a year earlier; else the last full year.
     The scenarios never start above it: a 3-year average can hide sales that have stopped growing (Novo Nordisk, 23 Dec 2026) */
  function newGrowth(d, A) {
    const L = A[A.length - 1], K = A[A.length - 2], N = d.latest, T = d.ttm;
    if (T && T.end > L.end && T.rev > 0 && T.rev_prev > 0) return { v: T.rev / T.rev_prev - 1, p: "last 12 months" };
    if (N && N.prev && N.months >= 6 && N.end > L.end && N.rev > 0 && N.prev.rev > 0) return { v: N.rev / N.prev.rev - 1, p: N.months === 9 ? "newest nine months" : "newest half-year" };
    if (K && L.rev > 0 && K.rev > 0 && days(K.end, L.end) >= 330 && days(K.end, L.end) <= 400) return { v: L.rev / K.rev - 1, p: "last full year" };
    return null;
  }

  function core(d, c, R, A, P, bal, shares, mid, oeOf, guess, avg, E) {
    const why = [], gaps = [], o = { state: "none", why, gaps, base: null, safety: [], quality: null, price: null, scenarios: [], size: null, tests: [], doubt: [], settings: c };
    const oeP = oeOf(P), Y = A.filter(r => ok(oeOf(r)) && r.rev > 0), last3 = Y.slice(-3), mg = R0 => R0.reduce((s, r) => s + oeOf(r), 0) / R0.reduce((s, r) => s + r.rev, 0);
    const m3 = last3.length >= 2 ? mg(last3) : null, m5 = Y.length >= 4 ? Y.slice(-5).reduce((s, r) => s + oeOf(r) / r.rev, 0) / Math.min(Y.length, 5) : null, mP = oeP / P.rev;
    const margin = R.cyclical && m5 != null ? m5 : m3 != null ? (avg ? m3 : Math.min(mP, m3)) : mP, basis = R.cyclical && m5 != null ? "5-year average, cyclical sector" : avg ? "3-year average, heavy investment now" : m3 != null && m3 < mP ? "3-year average, lower than the latest" : "latest 12 months";
    if (R.cyclical && m5 == null) gaps.push("fewer than 4 years of cash flow: the margin could not be averaged over a cycle");
    o.base = { end: P.end, rev: P.rev, ocf: P.ocf, capex: Math.abs(P.capex), intang: ok(P.intang) ? Math.abs(P.intang) : null, sbc: ok(P.sbc) ? Math.abs(P.sbc) : null, lease: ok(P.lease) ? Math.abs(P.lease) : null,
      oe: oeP, margin_latest: mP, margin_3y: m3, margin_5y: m5, margin, basis, oe_used: margin * P.rev, shares, mcap: shares * d.price };
    /* safety: pass true / false / null (unknown); the first three are critical */
    const S = o.safety, add = (k, label, critical, pass, value, limit, unit, note) => S.push({ k, label, critical, pass, value: ok(value) ? value : null, limit, unit, note: note || null });
    const oe3 = last3.length === 3 ? last3.reduce((s, r) => s + oeOf(r), 0) : null; add("oe", "Earns cash after investment and stock pay (3 years)", true, oe3 == null || (oe3 > 0 && !inRow(last3)) ? null : oe3 > 0, oe3, 0, "money", oe3 > 0 && !inRow(last3) ? "a year is missing between the three" : null);
    const debt = bal ? bal.debt : null, cash = bal && ok(bal.cash) ? bal.cash : 0, LA = A[A.length - 1], lp = [P, LA].filter(x => ok(x.lease)).map(x => Math.abs(x.lease))[0], LD = [bal, d.balance, LA].filter(x => x && ok(x.leasedebt)).map(x => Math.abs(x.leasedebt))[0];
    /* (v13) IFRS profit leaves the rent out, so the lease debt belongs in the debt tests; not in the data: five years of repayments */
    let ld = 0; if (d.ifrs && ok(debt) && !bal.nodebt) { if (LD != null) ld = LD; else if (lp && lp > .01 * P.rev) { ld = c.lease_years * lp; gaps.push(`lease debt not in the data: ${+c.lease_years.toFixed(3)} years of lease repayments are counted instead`); } }
    const nd = ok(debt) ? debt + ld - cash : null, op = ebit(E), more = !(debt > 0) || !ok(LA.debt) ? 1 : LA.debt > 0 ? Math.max(debt / LA.debt, 1) : null, old = !ok(E.int) && ok(LA.int) && more != null;
    let ir = ok(E.int) ? Math.abs(E.int) : old ? Math.abs(LA.int) * more : null;
    if (d.ifrs && debt > 0 && ir != null && ir < .01 * debt) { ir = null; if (nd > 0) gaps.push("interest under 1% of the debt: read as not published"); }   // debt raised late in the year, or another line (v11: also in the engine)
    const opOld = ok(op) && days(E.end, P.end) > 45, intOld = old && ir != null && nd > 0 && E.end > LA.end, stale = !!(bal && bal.stale);
    if (intOld) gaps.push(`interest not in the newest report: the figure of the year to ${dmy(LA.end)} is used${more > 1.005 ? ", raised as much as the debt" : ""}`);   // v9: never an old, smaller interest on a larger debt
    if (opOld && nd > 0) gaps.push(`old data: operating profit is not in the newest report; the profit to ${dmy(E.end)} is used and must pass ${r1(c.old_margin * 100)}% lower`);
    if (bal && !ok(bal.cash)) gaps.push("cash not found: debt is read without subtracting any cash");
    const dep = ok(E.dep) ? Math.abs(E.dep) : ok(LA.dep) ? Math.abs(LA.dep) : null;
    const debtTests = (D, op, ir) => { const nd = ok(D) ? D - cash : null, ebitda = ok(op) ? op + (dep || 0) : null; let cov = null, cn = null, cv = null, dv = null, dp = null, dn = null;
      if (D === 0) { cov = true; cn = "no debt"; } else if (ok(nd) && nd <= 0) { cov = true; cn = "more cash than debt"; }
      else if (ir > 0 && ok(op)) { cv = op / ir; cov = cv >= c.cover_min; } else if (ok(op) && ok(D)) { cv = op / (.10 * D); if (cv >= c.cover_min) { cov = true; cn = "interest not published: passes even at 10% interest on all debt"; } else cv = null; }
      if (ok(nd) && nd <= 0) { dp = true; dn = "net cash"; } else if (ok(nd) && ok(ebitda)) { if (ebitda <= 0) { dp = false; dn = "no operating profit before depreciation"; } else { dv = nd / ebitda; dp = dv <= c.debt_max; if (!dp && dep == null) { dp = null; dn = "depreciation not found"; } } }
      return { cov, cn, cv, dp, dv, dn }; };
    const DT = debtTests(ok(debt) ? debt + ld : null, op, ir); let { cov, cn, cv, dp, dv, dn } = DT;
    /* older figures may fail a test; they pass it only with a margin (v11): 25% more debt, 25% less profit, at least 10% interest */
    if ((stale || opOld || intOld) && nd > 0) { const X = debtTests(debt * (stale ? 1 + c.old_margin : 1) + ld, opOld && op > 0 ? op * (1 - c.old_margin) : op, intOld || stale ? Math.max(ir || 0, .10 * debt) : ir), t = "passes on older figures, but not with a margin for what the newest report leaves out";
      if (cov === true && X.cov !== true) { cov = null; cn = t; } if (dp === true && X.dp !== true) { dp = null; dn = t; } if (!stale) o.doubt.push(opOld ? "the newest report has no operating profit" : "the newest report has no interest"); }
    /* no debt line in the filing is not proof of no debt (Textron and NVR use their own tags): all other long-term liabilities (all liabilities when the short-term part is not given) are counted as debt, and the tests must still pass (v11) */
    if (debt === 0 && bal.nodebt) { const most = [bal.assets, bal.equity].every(ok) ? Math.max(bal.assets - bal.equity - (ok(bal.cl) ? bal.cl : 0), 0) : null, X = most == null ? null : debtTests(most, op, null);
      if (X && X.cov === true && X.dp === true) { cn = dn = "no debt line in the filing; passes even with all other long-term liabilities counted as debt"; } else { cov = dp = null; cv = dv = null; cn = dn = X ? "no debt line in the filing, and its other long-term liabilities could hide one" : "no debt line in the filing, and nothing to check it with"; } }
    add("cover", "More cash than debt, or operating profit at least 3 times interest", true, cov, cv, c.cover_min, "×", cn);
    add("debt", "Net debt at most 4 years of profit before depreciation", true, dp, dv, c.debt_max, "×", dn);
    /* (23 Dec 2026) the figures behind the two debt tests: the older scores read these too, one source for both */
    o.inputs = { end: E.end, bal_end: bal ? bal.end || null : null, debt: ok(debt) ? debt + ld : null, leasedebt: ld, cash: bal && ok(bal.cash) ? bal.cash : null, op: ok(op) ? op : null, dep, int: ir };
    /* (23 Dec 2026, owner's pick) one-off items: a warning only. What the two debt tests would read without write-downs and gains on businesses sold; no test,
       state or price uses it. A gain beside a discontinued business is probably outside operating profit: shown, not taken off */
    { const wd = ok(E.wd) && E.wd > 0 ? E.wd : 0, gain = ok(E.gain) ? E.gain : 0, out = gain !== 0 && ok(E.disc) && Math.abs(E.disc) > .1 * Math.abs(gain), net = (out ? 0 : gain) - wd;
      if (ok(op) && ok(E.op) && (wd || gain)) { const op2 = op - net, e2 = op2 + (dep || 0), T = ok(nd) && nd > 0, v1 = T && ir > 0 ? op2 / ir : null, v2 = T && e2 > 0 ? nd / e2 : null, chg = [];
        if (v1 != null && cov != null && v1 >= c.cover_min !== cov) chg.push("cover"); if (T && dp != null && (v2 != null && v2 <= c.debt_max) !== dp) chg.push("debt");
        if (chg.length || Math.abs(net) >= .1 * Math.abs(op)) o.oneoff = { end: E.end, wd, gain, gain_outside: out, net, op: op2, cover: v1, debt: v2, changes: chg }; } }
    /* parts falling due: both dates are tested (v9). One date alone (v11): the 24-month amount passes when one year of cash earnings covers all of it, fails when two do not, and in between the
       file cannot conclude; with no date at all, the whole debt covered within a year is a pass. The ratio shown is the tighter one */
    { const oeY = Math.max(margin * P.rev, 0), d1 = bal && ok(bal.due12) ? bal.due12 : debt === 0 ? 0 : null, d24 = bal && ok(bal.due24) ? bal.due24 : null, d2 = d24 == null ? null : Math.max(d24, d1 || 0), one = cash + oeY, two = cash + 2 * oeY, all = ok(debt) && debt > 0 ? debt * (stale ? 1 + c.old_margin : 1) : null;
      const l24 = "Debt due in 24 months covered by cash and owner earnings", l12 = "Debt due in 12 months covered by cash and owner earnings"; let label = l24, pass = null, val = null, note = null, crit = false;
      if (debt === 0 && bal.nodebt && !(d1 > 0) && !(d2 > 0)) { label = l12; const w = ok(bal.cl) ? bal.cl : [bal.assets, bal.equity].every(ok) ? bal.assets - bal.equity : null;   // no debt line (v12): a loan can sit in the short-term liabilities (Trex keeps its credit line there), so all of them must be covered within a year
        if (cov === true && w != null && w <= one) { pass = true; note = "no debt line in the filing; all short-term liabilities are covered by cash and one year of owner earnings"; } else note = "no debt line in the filing, and its short-term liabilities could hold a loan that cash and one year of owner earnings do not cover"; }
      else if (d1 != null && d2 != null) { pass = one >= d1 && two >= d2; val = Math.min(d1 > 0 ? one / d1 : Infinity, d2 > 0 ? two / d2 : Infinity); if (one < d1) note = "the part due within 12 months is not covered by cash and one year of owner earnings"; else if (d2 === 0) note = "nothing due"; }
      else if (d2 != null) { pass = d2 <= one ? true : d2 > two ? false : null; val = d2 > 0 ? (pass === true ? one : two) / d2 : null; if (d2 === 0) note = "nothing due"; else if (pass == null) { crit = true; val = null; note = "the part due within 12 months is not published, and one year of cash earnings does not cover the whole"; } }
      else if (d1 != null) { label = l12; pass = one >= d1; val = d1 > 0 ? one / d1 : null; if (d1 === 0) note = "nothing due"; 
        if (pass && all != null && all <= two) label = l24; else if (pass && all != null) { gaps.push("the part of the debt due in the second year is not published"); o.doubt.push("the debt due in the second year is not known"); } }
      else if (all != null && all <= one) { pass = true; val = one / all; note = "dates not published: all the debt is covered by cash and one year of owner earnings"; }
      if (pass == null && !crit && ok(debt)) o.doubt.push(debt === 0 ? "the filing has no debt line, and its short-term liabilities could hold a loan" : "the dates of the debt are not published, and one year of cash earnings does not cover all of it");   // one more missing figure never gives back a size (v12)
      add("due", label, crit, pass, isFinite(val) ? val : null, 1, "×", note); }
    const dl = growth(A, "dsh", 3) ?? growth(A, "shares", 3); add("dilution", "Share count grows at most 3% a year (3 years)", false, dl == null || guess ? null : dl <= c.dilution_max, dl, c.dilution_max, "%/yr", guess ? "share counts jump and no split explains it" : null);
    const fg = d.filing_flags; add("filings", "No restatement, going-concern or late-filing warning", false, fg == null ? null : fg.length === 0, null, null, "", fg && fg.length ? fg.join("; ") : null);
    if (fg == null && d.filings_open) o.doubt.push("the late-filing and restatement check was not done");   // it can be done for every US listing (v12: the input says so); European companies have no such list
    S.filter(x => x.pass == null && !x.critical).forEach(x => gaps.push("not checked: " + x.label.charAt(0).toLowerCase() + x.label.slice(1)));
    o.quality = quality(A, oeOf, guess);
    { const v = d.quality_view; if (v && o.quality.level && LEVELS.includes(v.level) && v.why) {   // a reader's own judgement, with its reason; the facts stay as measured, and four known facts are still needed (v9). It may lower the level, never raise it (v13)
        if (LEVELS.indexOf(v.level) <= LEVELS.indexOf(o.quality.level)) Object.assign(o.quality, { rule_level: o.quality.level, level: v.level, why: v.why }); else gaps.push("the quality level set by hand is above the rules' level: not used"); } }
    /* price arithmetic is shown whenever it can be computed, the state decides whether it counts */
    const kx = d._kx || 1, cx = v => v == null ? null : (1 + v) * kx - 1, seen3 = growth(A, "rev", 3), seen5 = growth(A, "rev", 5), g3 = cx(seen3), g5 = cx(seen5), gl = g3 == null ? g5 : R.cyclical && g5 != null ? Math.min(g3, g5) : g3, gn0 = newGrowth(d, A), gn = gn0 && { ...gn0, v: cx(gn0.v), seen: gn0.v };
    const g = gl != null && gn != null ? Math.min(gl, gn.v) : gl, g0 = g == null ? null : Math.max(Math.min(g, c.g_cap), c.g_floor), price = d.price, mcap = shares * price;
    /* (v13) cash left after all debt, leases and 2% of sales belongs to the shareholders: it counts at face value, and what is left of the price must earn the required return without the interest
       of that cash. Debt raises the required return */
    const tax = d.buy_tax || 0, rc = Math.max(d._y || 0, 0) * .75, clear = !!bal && ok(debt) && ok(bal.cash) && !bal.stale && !bal.nodebt, xs = clear ? Math.max(cash - debt - ld - c.cash_need * P.rev, 0) : 0;
    const lev = d._auto && dp === true && ok(dv) ? Math.min(Math.max((dv || 0) - 1, 0) * c.lev_add, c.lev_max) : 0;
    if (lev) { c = o.settings = { ...c, req_low: c.req_low + lev, req_high: c.req_high + lev, disc: c.disc + lev }; mid += lev; }
    if (margin > 0 && g != null) {
      if (g < gl - .005) gaps.push(`sales have slowed: the price range starts from ${r1(g * 100)}% growth (${gn.p}), not from the ${r1(gl * 100)}% a year of the last ${g3 == null ? 5 : gl === g3 ? 3 : 5} years`);
      if (g < c.g_floor - 1e-9) { gaps.push(`sales fell by ${r1(-g * 100)}%: the calculation starts from a fall of ${r1(-c.g_floor * 100)}%, so the range may still be too kind`); o.doubt.push("sales fell faster than the calculation allows for"); }
      const dps = ok(P.div) ? Math.abs(P.div) / shares : ok(LA.div) ? Math.abs(LA.div) / shares : 0, last = w => w[w.length - 1];
      const view = (m_, xs) => {   // the whole price calculation, with a margin and an amount of spare cash
        const oe = m_ * P.rev, k = Math.min(xs, .9 * mcap), kp = k / shares, net = price - kp, mult = net * shares / oe, at = m => scenarios(g, m_, m, c.disc, c), sc = at(mult), add = xs / shares;
        const mp = t => { const v = maxPrice(t, shares, P.rev, m_, dps, m => at(m)[2], c.cost, tax); return v == null ? null : v + add; }, lo = mp(c.req_high), hi = mp(c.req_low);
        const S_ = sc.map(s => { const w = path(net, shares, P.rev, m_, dps, s, c.cost, tax); return { ...s, ann: last(w).ann, price_end: last(w).price + kp, low: (Math.min(...w.map(x => x.price)) + kp) / price - 1 }; });
        const draw = (a, b, e, h) => {   // one set of assumptions: long-run growth, starting growth, margin, rate of the exit multiple
          const ds = c.disc + .01 * h, ck = { ...c, g_lt: Math.min(c.g_lt + .0075 * a, ds - .015) }, mg = m_ * (1 + .10 * e); return last(path(net, shares, P.rev, mg, dps, scenarios(g + .03 * b, mg, net * shares / (mg * P.rev), ds, ck)[2], c.cost, tax)).ann; };
        const cf = r => (dcf(1, fade(g0, c.g_lt, .80, 15), r, c.g_lt) * oe / (1 + c.cost + tax) + xs) / shares, draws = []; for (const a of Z5) for (const b of Z5) for (const e of Z5) for (const h of Z5) draws.push(draw(a, b, e, h));
        return { oe, kp, mult, sc, lo, hi, S: S_, draws, cf: [cf(c.req_high), cf(c.req_low)] }; };
      /* spare cash apart at face value, or left inside the business as reported: the reading that is better for the share is kept. Its interest is worth more than the cash itself at a high multiple,
         so with the first reading alone a growing company with more cash would look dearer. Taking the better of the two in every case, more cash never lowers the range */
      const W_ = [view(margin, 0)], m_ = margin - xs * rc / P.rev; if (xs > 0 && m_ > 0) W_.push(view(m_, xs));
      const V = W_.reduce((a, v) => v.S[2].ann > a.S[2].ann ? v : a), top = f => W_.some(v => f(v) == null) ? null : Math.max(...W_.map(f)), lo = top(v => v.lo), hi = top(v => v.hi), draws = W_[0].draws.map((_, i) => Math.max(...W_.map(v => v.draws[i])));
      const { oe, kp, mult, sc } = V, base = sc[2], ig = impliedGrowth(mult, mid, c.g_lt), ten = Math.pow(fade(ig, c.g_lt, .80, 10).reduce((p, x) => p * (1 + x), 1), .1) - 1; o.scenarios = V.S;
      o.price = { price, low: lo, high: hi, multiple: mult, oe_yield: oe / mcap, growth_used: g0, growth_3y: seen3, growth_5y: seen5, growth_now: gn ? gn.seen : null, growth_fx: kx !== 1 ? kx - 1 : null, implied: ig,
        implied_low: impliedGrowth(mult, c.req_low, c.g_lt), implied_high: impliedGrowth(mult, c.req_high, c.g_lt), implied_edge: ig <= -.2999 ? "low" : ig >= .5999 ? "high" : null, implied_ten: ten, rare: ten > .18, expected: o.scenarios[2].ann,
        chance: spreadOf(draws, mid), cf_low: top(v => v.cf[0]), cf_high: top(v => v.cf[1]), req_low: c.req_low, req_high: c.req_high, lev_add: lev, excess_cash: kp };
      o.size = sizeOf(Math.min(...o.scenarios.map(s => s.low)), d.vol3y, c.loss_floor, c); if (!o.size) o.doubt.push("the 3-year volatility of the stock is not known");
      o.tests = [{ k: "growth", limit: base.growth[0] / 2, now: g }, { k: "margin", limit: sc[1].margin_end, now: mP }, dv != null ? { k: "debt", limit: c.debt_max, now: dv } : cv != null ? { k: "cover", limit: c.cover_min, now: cv } : { k: "dilution", limit: c.dilution_max, now: dl }];
    }
    const bad = S.filter(x => x.pass === false); if (bad.length) { o.state = "unsafe"; why.push(...bad.map(x => x.label + ": not met" + (x.note ? " (" + x.note + ")" : ""))); return o; }
    const un = S.filter(x => x.critical && x.pass == null); if (un.length) { why.push(...un.map(x => "not enough data: " + x.label.charAt(0).toLowerCase() + x.label.slice(1))); return o; }
    if (!o.quality.level) { why.push(`only ${o.quality.known} of the 6 quality facts are known (4 needed)`); return o; }
    if (o.quality.level === "low") { o.state = "weak"; why.push(o.quality.why || `${o.quality.passed} of ${o.quality.known} quality facts met`); return o; }
    if (o.price && o.price.multiple > c.max_multiple) { why.push(`owner earnings are only ${r1(margin * 100)}% of sales and the price is ${Math.round(o.price.multiple)} times them: too thin for a price range`); return o; }
    if (!o.price) { why.push(margin > 0 ? "fewer than 3 years of sales history" : "owner earnings of the period are zero or negative: no price range"); return o; }
    if (o.price.low == null || o.price.high == null) { why.push(NO_ROOT); return o; }
    if (xs > .5 * mcap) { why.push(`spare cash is ${r1(xs / mcap * 100)}% of the market value: the price then says that the cash is not free, is being spent or is not all there, and this method cannot tell`); return o; }
    cross(o.price, gaps);
    o.state = sureState(price < o.price.low ? "below" : price > o.price.high ? "price_high" : "in_range", o.price.chance, c); return o;
  }
  /* entry plan: whole amount at once, or equal parts on fixed dates within 12 weeks (no order without an end date) */
  const entryDates = (today, parts) => { const o = []; for (let i = 0; i < parts; i++) o.push(new Date(Date.parse(today + "T00:00:00Z") + Math.round(i * 84 / Math.max(parts - 1, 1)) * DAY).toISOString().slice(0, 10)); return o; };

  W.SGDecision = { ENGINE, DEFAULTS, STATES, PRICED, EVIDENCE, SPLITS, fixScale, splitBasis, shareBasis, ttm, growth, oneSeries, route, ownerEarnings, fade, dcf, impliedGrowth, path, maxPrice, spreadOf, sizeOf, scenarios, finPath, finScenarios, newGrowth, quality, decide, entryDates, r1, dmy };
  if (typeof module !== "undefined") module.exports = W.SGDecision;
})(typeof window !== "undefined" ? window : globalThis);
