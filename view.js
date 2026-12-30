/* StockGlass page view, "No cards" (23 Dec 2026). One copy of the look and of the colour rules, used by index.html and, byte-equal,
   by the stock-verdict skill (assets/view.js + view.css, inlined in its page). The caller gives data, this file makes the cards:
     SGView.identity(x)        name, price, price line with six periods, one-year range, 200-week average
     SGView.decision(d, o)     decision file (decide() of decision.js / decision.py) with its folds
     SGView.both / bothCard     what the decision file and the long-term score say together (26 Dec 2026)
     SGView.nextReport(x)      next results date and what analysts expect
     SGView.market(x)          fear, credit, trend, rates, inflation, recession watch, euro area
     SGView.bitcoin(x)         bitcoin cycle and on-chain data
     SGView.minervini / aurelion   the two older checks, as folds (tiles in scores); checks = both in one word, for a list
     SGView.past(x)            today's valuation and margins against the company's own last year and 5 years (shown, never scored)
     SGView.scores(x)          score tiles; a tap opens the group's indicators under its row
     SGView.create(root, o)    draws sections, keeps what is open (localStorage), opens explanations
   Colours are a reading, never advice: s strong, a average, w weak, d danger (purple), n no reading.
   Danger rules (owner's OK, 22 Dec 2026): a failed safety test, the severe scenario when it loses money, Altman Z under 1.8, Beneish M above −1.78,
   net debt over 4 years of profit, interest covered less than 1.5 times, a fall of 50% or more; S&P 500 15% or more under its one-year high or in a
   bear state, VIX above its 3-month level or at 30, CCC spread at 12% or high yield at 8%, 10-year under 3-month rates, Sahm rule at 0.50,
   recession probability at 50%, financial stress in the top tenth; bitcoin 40% or more under its record, in stress, capitulation or euphoria. */
(function (W) {
  "use strict";
  const isN = v => typeof v === "number" && isFinite(v);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DMY = x => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(x || "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(x || ""); };
  const num = (v, d = 1) => !isN(v) ? "∅" : (v < 0 && +Math.abs(v).toFixed(d) > 0 ? "−" : "") + Math.abs(v).toFixed(d);
  const sgn = (v, d = 1) => !isN(v) ? "∅" : (+Math.abs(v).toFixed(d) === 0 ? "" : v > 0 ? "+" : "−") + Math.abs(v).toFixed(d);
  const pct = (v, s, d = 1) => isN(v) ? (s ? sgn(v * 100, d) : num(v * 100, d)) + "%" : "∅";
  const CUR = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", CHF: "CHF ", CAD: "C$", AUD: "A$", HKD: "HK$", INR: "₹", KRW: "₩", SEK: "kr ", NOK: "kr ", DKK: "kr ", PLN: "zł " };
  const money = (v, c, d) => { if (!isN(v)) return "∅"; if (c === "GBp" || c === "GBX") return v.toFixed(2) + "p"; const a = Math.abs(v), n = d ?? (a > 0 && a < 1 ? 4 : 2);
    return (v < 0 ? "−" : "") + (CUR[c] || (c ? esc(c) + " " : "")) + a.toLocaleString("en-US", { minimumFractionDigits: n, maximumFractionDigits: n }); };
  const price = (v, c) => money(v, c, isN(v) && Math.abs(v) >= 100 ? 0 : undefined);
  const big = (v, c) => { if (!isN(v)) return "∅"; const a = Math.abs(v), t = a >= 1e12 ? (a / 1e12).toFixed(2) + " tn" : a >= 1e9 ? (a / 1e9).toFixed(a >= 1e11 ? 0 : 1) + " bn" : (a / 1e6).toFixed(0) + " m"; return (v < 0 ? "−" : "") + (c ? CUR[c] || esc(c) + " " : "") + t; };
  const band = s => !isN(s) ? "n" : s >= 7 ? "s" : s >= 4 ? "a" : "w";
  const MARK = { s: "▲", a: "●", w: "▼", d: "◆" }, HOLLOW = { s: "△", a: "○", w: "▽", d: "◇" }, SAY = { s: "strong", a: "average", w: "weak", d: "danger" };
  const KIND = { pos: "s", neg: "w", neu: "a", mix: "a" };
  /* row: n name · t one plain line · v value · c colour · d date · k glossary key · x own explanation (text or list) · h shown, not counted · u link · p cells [label, value] under the line */
  const row = (n, t, v, c, d, k, x, o) => ({ n, t, v, c: c || "n", d: d || "", k, x, ...(o || {}) });
  const worst = rows => ["d", "w", "a", "s"].find(c => rows.some(r => r.c === c)) || "n";

  /* ---------- names: [short name, one plain line] for every indicator of the page and of the skill ---------- */
  const NAMES = {
    revCagr5: ["Revenue, 5 years", "Average sales growth a year"], revCagr3: ["Revenue, 3 years", "Same, more recent view"], epsCagr5: ["Profit per share, 5 years", "Average EPS growth a year"],
    fcfCagr5: ["Free cash flow, 5 years", "Growth of cash left after investing"], revYoY: ["Revenue, 1 year", "Sales growth in one year"], epsYoY: ["Profit per share, 1 year", "EPS change in one year"],
    gross: ["Gross margin", "Left after making the product"], op: ["Operating margin", "Core profit per 100 of sales"], net: ["Net margin", "Final profit per 100 of sales"], fcfM: ["Free cash flow margin", "Cash kept per 100 of sales"],
    roe: ["ROE", "Profit on shareholders’ money"], roe5: ["ROE, 5-year average", "Same, averaged over 5 years"], roic: ["ROIC", "Profit on all money invested"], gpa: ["Gross profit / assets", "How hard the assets work"],
    ndEbitda: ["Net debt / EBITDA", "Years of profit to repay debt"], intCov: ["Interest cover", "Profit divided by interest"], de: ["Debt / equity", "Debt against owners’ money"], current: ["Current ratio", "Can it pay this year’s bills?"], quick: ["Quick ratio", "Same, without inventory"],
    pe: ["P/E", "Years of profit you pay"], peFwd: ["Forward P/E", "Same, with next year’s profit"], peg: ["PEG", "P/E divided by growth"], ps: ["Price / sales", "Market value over yearly sales"], pfcf: ["Price / free cash flow", "Years of cash you pay"],
    evEbitda: ["EV / EBITDA", "Whole business over core profit"], fcfY: ["Free cash flow yield", "Cash return for the price"], impG: ["Growth it assumes", "Cash growth needed, forever"], shY: ["Net payout yield", "Dividends and net buybacks"], pb: ["Price / book", "Price over accounting value"],
    piotroski: ["Piotroski F", "Health checks passed, out of 9"], beneish: ["Beneish M", "Risk of dressed-up accounts"], altman: ["Altman Z", "Bankruptcy risk"], conv: ["Cash / net income", "Does profit turn into cash?"], gmStab: ["Gross margin swings", "Movement over 5 years"],
    assetG: ["Asset growth", "How fast the company expands"], capexAb: ["Unusual investment", "Spending against its own habit"], spread: ["ROIC minus WACC", "Return above the cost of money"], dilut: ["Share count, a year", "Falling is good for owners"],
    divY: ["Dividend yield", "Yearly dividend over price"], payout: ["Payout ratio", "Share of profit paid out"], divCagr: ["Dividend growth, 5 years", "Average rise a year"], streak: ["Years of raises", "Raises in a row"],
    rsi: ["RSI 14", "Speed of recent moves, 0–100"], macd: ["MACD", "Short trend against long trend"], adx: ["Trend strength", "ADX: under 20, no clear trend"], boll: ["Position in its band", "Bollinger: 0 is low, 1 is high"],
    e200: ["Against 200-day average", "Distance from the long trend"], w200: ["Against 200-week average", "The very long trend, 4 years"], stack: ["Trend checks", "Price and averages in order"], mom: ["Momentum, 12 months", "Return for the risk taken"],
    vol: ["Volatility", "Size of price swings a year"], hi52: ["Against 52-week high", "Distance from the year’s top"], rev1m: ["Last month", "A fall often bounces"], ext50: ["Stretch from 50-day", "In days of normal movement"], rvol: ["Trading volume", "Last month against before"], rs: ["Relative strength, 1 year", "Return against its market"],
    vol3y: ["Swings, 3 years", "Size of price swings a year"], vol1y: ["Swings, 1 year", "Same, last 52 weeks only"], dvol3y: ["Bad swings, 3 years", "Only the falling weeks count"], mdd3y: ["Worst fall, 3 years", "From a top to the next low"],
    upside: ["Analysts’ target", "Average target over the price"], beta: ["Beta", "Moves with the market, 1 is equal"], surprise: ["Last two results", "Against analysts’ forecasts"], revision: ["Forecast change, 90 days", "Analysts’ profit per share"],
    ter: ["Yearly fee (TER)", "Taken from the fund each year"], turn: ["Turnover", "Share of the fund traded a year"], td: ["Tracking difference", "Fund return minus index return"], te: ["Tracking error", "How closely it follows its index"], bas: ["Bid-ask spread", "Cost of buying and selling"],
    aum: ["Fund size", "Small funds close more often"], age: ["Fund age", "Length of the real record"], adv: ["Traded a day", "Average value, last 3 months"], prem: ["Price against assets", "Gap to the net asset value"], nhold: ["Number of holdings", "More is more spread out"], repl: ["Replication", "How the fund copies its index"],
    top10: ["Top 10 holdings", "Share of the 10 largest"], maxsect: ["Largest sector", "Share of the biggest sector"], ipe: ["P/E of holdings", "Years of profit you pay"], ifpe: ["Forward P/E of index", "Same, with next year’s profit"], pedev: ["P/E against its past", "Versus its 10-year average"], eyg: ["Profit yield minus bonds", "Extra return over bonds"],
    ipb: ["P/B of holdings", "Price over accounting value"], idy: ["Dividend yield", "Paid over the last 12 months"], mdd: ["Worst fall, 3 years", "From a top to the next low"], sharpe: ["Sharpe, 3 years", "Return for each unit of risk"], cagr3: ["Return, 3 years", "Average a year"], cagr5: ["Return, 5 years", "Average a year"], vol3: ["Swings, 3 years", "Size of price swings a year"], beta3: ["Beta, 3 years", "Moves with its benchmark"],
    cyc: ["Cycle, 1 year", "Where the coin stands"], cycT: ["Cycle, 3 months", "Same, for the short term"], mvrv: ["Price ÷ holders’ cost", "Under 1, holders lose on average"], mvrvP: ["Same, against 4 years", "Rank: 0 is low, 100 is high"], adg: ["Active addresses, 1 year", "Use of the network"], fund: ["Cost of leverage", "What bettors on a rise pay"], cfng: ["Crypto Fear and Greed", "0 is extreme fear"]
  };
  NAMES.s200 = NAMES.e200;
  const SHORT = { "Financial health": "Health", "Long-term volatility": "Volatility", "Market & sentiment": "Market", "Size & liquidity": "Size", "Valuation (holdings)": "Valuation", "Risk & return": "Risk", "Cycle & on-chain": "Cycle", "Diversification": "Spread", "Structure": "Structure", "Cost & tracking": "Cost", "Diversification & structure": "Spread", "Valuation (index)": "Valuation" };
  /* the value alone goes on the card; what follows it ("(4y)", "· avg ↑6.1%", "gross") goes into the explanation */
  function splitValue(d) {
    d = String(d ?? "∅").trim(); if (d === "∅" || d === "") return ["No data", ""];
    const m = /^(?:(bear|bull)\s+)?([+\-−≥≤~≈]?\s?[$€£]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%\/yr|%|×|pt|bn|tn|M|y|th pct|\/\d+))?)(?![\w.])(.*)$/.exec(d);
    if (!m) { const i = d.search(/\s*[(·]/); return i > 0 ? [d.slice(0, i), d.slice(i).trim()] : [d.length > 14 ? d.slice(0, 13) + "…" : d, d.length > 14 ? d : ""]; }
    return [m[2].replace(/^-/, "−").replace(/\s?th pct/, ""), [m[1], m[3].replace(/^[\s·]+/, "").trim()].filter(Boolean).join(" ")];
  }
  /* an indicator that crosses a danger limit turns purple, whatever its score */
  const DANGER = { altman: v => v < 1.8, beneish: v => v > -1.78, ndEbitda: v => v > 4, intCov: v => v < 1.5, mdd3y: v => v <= -50, mdd: v => v <= -50 };
  /* m: {k, d display text, v raw value, sc score or null, ctx shown only, na, when, own definition, vs yardstick, alt line in place of the plain one, extra [lines]} */
  function indicator(m) {
    const N = NAMES[m.k] || [m.label || m.k, ""], [v0, rest] = m.na ? ["n/a", ""] : splitValue(m.d), v = m.na || /^n\//i.test(v0) ? v0.toLowerCase() : v0.replace(/^[a-z]/, x => x.toUpperCase()), none = m.na || v === "No data";
    /* what changes the meaning of the number is on the card, never only behind the explanation */
    let nm = N[0], sub = N[1]; const yr = /\((\d+)y\)/.exec(rest), dir = m.k === "adx" && /[↑↓]/.exec(rest);
    if (yr) nm = nm.replace(/\d+( years|-year)/, yr[1] + "$1");
    if (m.k === "shY" && /gross/.test(rest)) [nm, sub] = ["Gross payout yield", "New shares issued not deducted"];
    if (m.k === "gpa" && /op\. profit/.test(rest)) [nm, sub] = ["Operating profit / assets", "No gross profit is published"];
    if (m.vs) sub = `Return against ${m.vs}`;   /* the yardstick (22 Dec 2026): a sector fund or the broad index */
    if (m.alt) sub = m.alt;                     /* the decision reads another figure for the same thing */
    if (dir) sub = `ADX, ${dir[0] === "↑" ? "rising" : "falling"} direction; under 20 weak`;
    if (m.k === "macd" && /^(bull|bear)/.test(rest)) sub = rest.startsWith("bull") ? "Short trend above long trend" : "Short trend below long trend";
    const c = none ? "n" : isN(m.v) && DANGER[m.k] && DANGER[m.k](m.v) ? "d" : m.k === "adx" && parseFloat(v) < 20 ? "a" : band(m.sc);   /* under 20 there is no trend to call strong or weak */
    const p = none ? null : m.past;
    return row(nm, sub, v, c, m.when, m.k, [m.own, rest ? "Detail: " + rest.replace(/^\(|\)$/g, "") + "." : "", ...(p ? [p.x] : []), ...(m.extra || [])].filter(Boolean), { h: !!m.ctx && !none, w: m.w, ...(p ? { p: p.p } : {}) });
  }

  /* ---------- now against its own past (27 Dec 2026, owner's request) ----------
     Shown on the row, in no score and no colour: on 322 US companies (2018 to 2023, 3 years after) being dear or cheap against one's own past said nothing about the return.
     x: {hist: rows of histRows (f filing date, e period end, eps, rev, fcf, eb, nd, eq, sh; share figures as filed), annual: fiscal years oldest first (used for the margins, and for the
     prices when there is no hist: read between two year ends), ttm, balance: the last 12 months and newest balance sheet, used with annual, wk: [[ISO date, close without dividends]…], splits, price, day,
     vals: {pe, ps, pfcf, evEbitda, fcfY, pb, gross, op, net, fcfM, roic, ndEbitda, de} as shown, fin: bank or insurer} → {key: {m1, m5, gap, p: cells of the row, x: explanation}}
     Typical = the median. A week counts from the day the accounts were filed. At least 44 of 52 weeks and 208 of 261 with a usable figure, else that part is left out */
  const PAST = { pe: ["×", 1], ps: ["×", 1], pfcf: ["×", 1], evEbitda: ["×", 1], fcfY: ["%", 1, 1], pb: ["×", 1] }, PAST_Y = { gross: ["%", "pt"], op: ["%", "pt"], net: ["%", "pt"], fcfM: ["%", "pt"], roic: ["%", "pt"], ndEbitda: ["×", "×"], de: ["%", "pt"] };
  const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return !n ? null : n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
  const DMS = 864e5, addDays = (d, n) => new Date(Date.parse(d) + n * DMS).toISOString().slice(0, 10), gapDays = (a, b) => (Date.parse(b) - Date.parse(a)) / DMS;
  function past(x) {
    const out = {}, V = x.vals || {}, day = x.day, px = x.price, A = (x.annual || []).filter(r => r && r.end);
    const fcfOf = r => isN(r.fcf) ? r.fcf : isN(r.ocf) && isN(r.capex) ? r.ocf - Math.abs(r.capex) : null, ebOf = r => isN(r.ebitda) ? r.ebitda : isN(r.op) && isN(r.dep) ? r.op + r.dep : null;
    const H0 = (x.hist || []).filter(r => r && r.f && r.e && r.f <= day), byYear = H0.length < 5;
    /* yearly rows can stand on the share basis of today or of their own year: a split since then counts only when the share count jumped with it */
    const zl = A[A.length - 1], cnt = r => isN(r.dsh) ? r.dsh : r.eps && isN(r.ni) ? r.ni / r.eps : r.shares, basis = r => { const q = (x.splits || []).filter(s => s.date > r.end && s.date <= zl.end && s.ratio > 0).reduce((a, s) => a * s.ratio, 1), j = cnt(zl) / cnt(r); return q !== 1 && j > 0 && Math.abs(Math.log(j / q)) < Math.abs(Math.log(j)) ? q : 1; };
    /* the last 12 months, when they are newer than the last year, are one more report */
    const tt = x.ttm && x.ttm.end && zl && x.ttm.end > zl.end ? { ...x.ttm, debt: (x.balance || {}).debt ?? zl.debt, cash: (x.balance || {}).cash ?? zl.cash, equity: (x.balance || {}).equity ?? zl.equity, dsh: x.ttm.dsh ?? (x.ttm.eps && x.ttm.ni ? null : zl.dsh), shares: zl.shares } : null;
    const H = (byYear ? [...A, ...(tt ? [tt] : [])].map(r => { const k = basis(r), sh = cnt(r); return { e: r.end, eps: isN(r.eps) ? r.eps / k : null, rev: r.rev, fcf: fcfOf(r), eb: ebOf(r), nd: isN(r.debt) && isN(r.cash) ? r.debt - r.cash : null, eq: r.equity, sh: sh > 0 ? sh * k : null, k: 1 }; })
      : H0.map(r => ({ ...r, k: (x.splits || []).filter(s => s.date > r.f && s.ratio > 0).reduce((a, s) => a * s.ratio, 1) }))).sort((a, b) => byYear ? (a.e < b.e ? -1 : 1) : a.f < b.f ? -1 : a.f > b.f ? 1 : a.e < b.e ? -1 : 1);
    /* with reports by quarter: the last one filed by that day. With yearly accounts only: the line between two year ends, 75 days earlier (the time to publish); a year-old profit held for
       twelve months made the past look dearer than it was (Apple: 41.6 for 36.3). A loss at either end = no figure between them */
    const at = d => { if (!byYear) { let r = null; for (const h of H) { if (h.f > d) break; r = h; } return r && gapDays(r.e, d) <= 400 ? r : null; }
      const t = addDays(d, -75), i = H.findIndex(h => h.e > t); if (i === 0 || !H.length) return null; if (i < 0) { const z = H[H.length - 1]; return gapDays(z.e, d) <= 520 ? z : null; }
      const a = H[i - 1], b = H[i], w = gapDays(a.e, t) / gapDays(a.e, b.e), mix = k => isN(a[k]) && isN(b[k]) && (k === "nd" || k === "fcf" || a[k] > 0 && b[k] > 0) ? a[k] + (b[k] - a[k]) * w : null; if (gapDays(a.e, b.e) > 380) return null;
      return { eps: mix("eps"), rev: mix("rev"), fcf: mix("fcf"), eb: mix("eb"), nd: mix("nd"), eq: mix("eq"), sh: mix("sh"), k: 1 }; };
    const last = byYear && H.length ? H[H.length - 1] : null;
    /* a multiple with a loss, or without its inputs, does not exist (null); a cash yield can be negative */
    const mult = (d, p, r = at(d)) => { if (!r || !(p > 0)) return {}; const m = r.sh > 0 ? p * r.sh * r.k : null, ev = m && isN(r.nd) ? m + r.nd : null, pos = (a, b) => a > 0 && b > 0 ? a / b : null;
      return { pe: r.eps > 0 ? p * r.k / r.eps : null, ps: pos(m, r.rev), pfcf: pos(m, r.fcf), evEbitda: pos(ev, r.eb), fcfY: m && isN(r.fcf) ? r.fcf / m * 100 : null, pb: pos(m, r.eq) }; };
    if (H.length && px > 0 && day) {
      const W = (x.wk || []).filter(w => w[1] > 0 && w[0] <= day && gapDays(w[0], day) <= 1830), S = W.map(w => [gapDays(w[0], day) <= 366, mult(w[0], w[1])]), now = mult(day, px, last || at(day));
      for (const [k, [u, d, pts]] of Object.entries(PAST)) {
        const v = V[k], n0 = now[k]; if (!isN(v) || v === 0 || !isN(n0) || n0 === 0 || (x.fin ? !["pe", "pb"].includes(k) : k === "pb")) continue;
        /* the page may count shares another way (cover page against diluted): the past is put on the basis of the figure shown; more than 10% apart = not the same thing, left out */
        const b = v / n0; if (!(Math.abs(b - 1) <= .1)) continue;
        const y5 = S.map(s => s[1][k]).filter(isN), y1 = S.filter(s => s[0]).map(s => s[1][k]).filter(isN), m1 = y1.length >= 44 ? median(y1) * b : null, m5 = y5.length >= 208 ? median(y5) * b : null;
        if (m1 == null && m5 == null) continue; const gap = m5 == null ? null : pts ? v - m5 : m5 > 0 ? (v / m5 - 1) * 100 : null, gt = pts ? " pt" : "%", f = z => num(z, d) + u;
        out[k] = { m1, m5, gap, weeks: y5.length, p: [["1y", m1 == null ? "∅" : f(m1)], ["5y", m5 == null ? "∅" : f(m5)], ["vs 5y", gap == null ? "∅" : sgn(gap, pts ? 1 : 0) + gt]],
          x: `Against its own past: ${[m1 == null ? "" : `usually ${f(m1)} over the last year`, m5 == null ? "5 years are not measured (too little history, or losses)" : `${m1 == null ? "usually " : ""}${f(m5)} over 5 years`].filter(Boolean).join(", ")}${gap == null ? "" : `, so today is ${Math.abs(gap).toFixed(pts ? 1 : 0)}${pts ? " points" : "%"} ${gap >= 0 ? "higher" : "lower"} than its 5-year level`}. ${k === "fcfY" ? "Here lower means a dearer price. " : ""}Middle value of ${m5 == null ? y1.length : y5.length} weeks, ${byYear ? "read between the yearly accounts (no quarterly history here)" : "each with the accounts published by then"}. Shown only: in our test it did not tell which shares did better later.` };
      }
    }
    /* margins, return on capital and debt: the last 5 fiscal years, today's figure against their middle value */
    const Y = A.slice(-5), Y0 = A.slice(-6), okY = Y.length >= 4 && gapDays(Y[0].end, Y[Y.length - 1].end) <= 365.25 * (Y.length - 1) + 20, per = (f, base) => Y.map(r => isN(f(r)) && base(r) > 0 ? f(r) / base(r) : null);
    if (okY && !x.fin) {
      const ic = r => isN(r.debt) && isN(r.equity) && isN(r.cash) && r.equity > 0 ? r.debt + r.equity - r.cash : null, rev = r => r.rev, T = {
        gross: per(r => r.gross, rev).map(v => v == null ? null : v * 100), op: per(r => r.op, rev).map(v => v == null ? null : v * 100), net: per(r => r.ni, rev).map(v => v == null ? null : v * 100), fcfM: per(fcfOf, rev).map(v => v == null ? null : v * 100),
        roic: Y.map(r => { const j = Y0.indexOf(r), a = j > 0 ? ic(Y0[j - 1]) : null, c = ic(r), t = r.pretax > 0 && isN(r.tax) ? Math.min(.4, Math.max(0, r.tax / r.pretax)) : null, m = a != null && c != null ? (a + c) / 2 : c; return isN(r.op) && t != null && m > 0 && a > 0 && c > 0 ? r.op * (1 - t) / m * 100 : null; }),
        ndEbitda: Y.map(r => ebOf(r) > 0 && isN(r.debt) && isN(r.cash) ? (r.debt - r.cash) / ebOf(r) : null), de: Y.map(r => isN(r.debt) && r.equity > 0 ? r.debt / r.equity * 100 : null) };
      for (const [k, [u, g]] of Object.entries(PAST_Y)) { const v = V[k], a = T[k].filter(isN); if (!isN(v) || a.length < 4) continue; const m5 = median(a), gap = v - m5; if (["gross", "op", "net", "fcfM"].includes(k) && Math.max(Math.abs(v), Math.abs(m5)) > 100) continue;   /* hardly any sales: a margin says nothing */
        const d = k === "de" ? 0 : 1, dg = d;
        out[k] = { m1: null, m5, gap, p: [["", ""], ["5y", num(m5, d) + u], ["vs 5y", sgn(gap, dg) + (g === "pt" ? " pt" : g)]], x: `Against its own past: usually ${num(m5, d)}${u} (middle value of the last ${a.length} fiscal years), today ${num(Math.abs(gap), dg)}${g === "pt" ? " points" : g} ${gap >= 0 ? "higher" : "lower"}. Shown only, not in the score.` }; }
    }
    return out;
  }

  /* ---------- identity band ---------- */
  const DAYS = { "1D": 1, "1W": 7, "1M": 30, "6M": 182, "1Y": 365, "5Y": 1826 }, LONG = { "1D": "Last day", "1W": "Last week", "1M": "Last month", "6M": "Last 6 months", "1Y": "Last year", "5Y": "Last 5 years" };
  /* path of one period in a 358 × 88 box, x by date; null when the history does not start close to the period's first day, or when it does not
     agree with the change shown (another direction, or more than 5 points apart; 1 point for a day or a week). L: [[ms, close], …] oldest first; the last point is the price now */
  function first(L, days) {   /* the point the period starts from. 5 years: weekly closes that can begin up to 12 days after that day (the source sends five years, no more) */
    if (!days || L.length < 2) return -1; const to = L[L.length - 1][0] - days * 864e5; let i = -1; L.forEach((p, j) => { if (p[0] <= to) i = j; });
    if (i < 0 && days > 1000 && L[0][0] - to <= 12 * 864e5) i = 0; return i < 0 || to - L[i][0] > (days < 10 ? 5 : 12) * 864e5 ? -1 : i;
  }
  /* change over 5 years (27 Dec 2026, owner's request): plain price against plain price like the other periods, dividends left out. L: weekly closes without dividends;
     null when they do not go back 5 years, or when the newest one is too far from the price (another unit, a split since then) */
  function five(L, now) { const i = first(L, DAYS["5Y"]), z = L.length ? L[L.length - 1][1] : 0; return i < 0 || !(now > 0) || !(L[i][1] > 0) || !(z > 0) || Math.abs(now / z - 1) > .5 ? null : (now / L[i][1] - 1) * 100; }
  function wave(L, now, days, chg) {
    const i = first(L, days); if (i < 0) return null; const end = L[L.length - 1][0]; let v = L.slice(i).map(p => [p[0], p[1]]); if (isN(now)) v[v.length - 1][1] = now;
    if (!isN(chg)) return null; const own = (v[v.length - 1][1] / v[0][1] - 1) * 100;
    if (Math.abs(own - chg) > (days < 10 ? 1 : 5) || (own * chg < 0 && Math.abs(chg) >= .5)) return null;
    const st = Math.max(1, Math.ceil(v.length / 130)), t0 = v[0][0]; v = v.filter((_, j) => j === 0 || (v.length - 1 - j) % st === 0); return { v, t0, end };
  }
  /* price chart (23 Dec 2026): one line, a dot on the last price, dates underneath, one contour; no grid, no level line, no fill.
     The line is drawn in a 100 x 100 box and stretched; the dot and the dates are HTML so they never stretch */
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function chart(w, label) {
    const c = w.v.map(p => p[1]), lo = Math.min(...c), hi = Math.max(...c), sp = w.end - w.t0, days = sp / 864e5;
    const X = t => 3 + (t - w.t0) / sp * 93, Y = v => 12 + 70 * (1 - (hi > lo ? (v - lo) / (hi - lo) : .5)), at = w.v.map(([t, y]) => X(t).toFixed(2) + " " + Y(y).toFixed(2)).join(" L"), T = [];
    if (days > 1000) for (let y = new Date(w.t0).getUTCFullYear() + 1, t; (t = Date.UTC(y, 0, 1)) <= w.end; y++) T.push([t, String(y)]);   /* 5 years: a year stands at its 1 January */
    else if (days > 100) { const st = days > 250 ? 3 : 1, d = new Date(w.t0); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); for (; d.getTime() <= w.end; d.setUTCMonth(d.getUTCMonth() + st)) T.push([d.getTime(), MON[d.getUTCMonth()]]); }
    else { const n = days > 10 ? 4 : Math.min(4, w.v.length - 1); for (let k = 0; k <= n; k++) { const q = w.v[Math.round(k * (w.v.length - 1) / n)][0]; T.push([q, new Date(q).toISOString().slice(5, 10).split("-").reverse().join("/")]); } }
    return `<div class="v-gr"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${label}"><path d="M${at}"/></svg><i style="left:96%;top:${Y(c[c.length - 1]).toFixed(2)}%"></i></div><div class="v-dt" aria-hidden="true">${T.filter(([t]) => X(t) > 2 && X(t) < 97).reduceRight((k, q) => k.length && X(k[0][0]) - X(q[0]) < (days > 1000 ? 14 : 19) ? k : [q, ...k], []).map(([t, n]) => `<span style="left:${Math.min(93, Math.max(7, X(t))).toFixed(1)}%">${n}</span>`).join("")}</div>`;
  }
  function identity(x) {
    const c = x.cur, tone = v => !isN(v) ? "n" : Math.abs(v) < .5 ? "a" : v > 0 ? "s" : "w";
    const tw = (n, v) => `${esc(n)}<b class="c${tone(v)}">${isN(v) ? sgn(v, Math.abs(v) < 99.95 ? 1 : 0) + "%" : "∅"}</b>`, ok = l => (l || []).filter(p => isN(p[0]) && isN(p[1])), L = ok(x.line), L5 = ok(x.line5);
    const P = [...(x.perf || []), ...(x.line5 ? [["5Y", five(L5, x.price)]] : [])], wv = new Map(P.map(([n, v]) => [n, wave(n === "5Y" ? L5 : L, x.price, DAYS[n], v)]));
    /* the price line of each period; {p:1Y} and {h:1Y} are filled in when the card is drawn (the period last tapped, else the longest one with a line, 5 years last) */
    const pf = !P.length ? "" : ![...wv.values()].some(Boolean) ? `<div class="v-pf">${P.map(([n, v]) => `<div>${tw(n, v)}</div>`).join("")}</div>`
      : `<div class="v-ch" data-long="${esc(P.map(p => p[0]).filter(n => wv.get(n)).sort((a, b) => (a === "5Y" ? 0 : DAYS[a]) - (b === "5Y" ? 0 : DAYS[b])).pop())}">${P.map(([n, v]) => { const w = wv.get(n); return `<div class="c${tone(v)}" {h:${n}}>${w ? chart(w, `Price line, ${(LONG[n] || n).toLowerCase()}`) : `<div class="e">${n === "5Y" ? "Needs 5 years of prices" : "No price line for this period"}</div>`}</div>`; }).join("")}<div class="v-pf">${P.map(([n, v]) => `<button data-p="${esc(n)}" aria-pressed="{p:${n}}">${tw(n, v)}</button>`).join("")}</div></div>`;
    let bars = "";
    if (isN(x.lo) && isN(x.hi) && x.hi > x.lo && isN(x.price)) {
      const p = Math.min(100, Math.max(0, (x.price - x.lo) / (x.hi - x.lo) * 100)).toFixed(1);
      bars += `<div class="v-bar"><div>1-year low and high</div><div class="l"><b>${price(x.lo, c)}</b><b>${price(x.hi, c)}</b></div><div class="t" role="img" aria-label="The price is ${Math.round(p)}% of the way from its one-year low to its one-year high"><i class="b${p >= 60 ? "s" : p >= 30 ? "a" : "w"}" style="left:0;width:${p}%"></i><u style="left:${p}%"></u></div><div class="f">${Math.round(p)}% of the way up</div></div>`;
    }
    const w = x.w200;
    if (w && isN(w.dist)) {
      /* the average sits in the middle of the bar; each half covers 60%, so a longer distance stops at the edge */
      const s = Math.max(-1, Math.min(1, w.dist / 60)) * 50, k = w.dist > 0 && w.slope > 0 ? "s" : w.dist < 0 && (w.slope == null || w.slope < 0) ? "w" : w.slope == null && w.dist > 0 ? "s" : "a";
      bars += `<div class="v-bar"><div>200-week average</div><div class="l"><b>${price(w.sma, c)}</b><b class="c${k}">${sgn(w.dist)}%</b></div><div class="t" role="img" aria-label="The price is ${num(Math.abs(w.dist))}% ${w.dist >= 0 ? "above" : "below"} its 200-week average"><i class="b${k}" style="left:${Math.min(50, 50 + s).toFixed(1)}%;width:${Math.abs(s).toFixed(1)}%"></i><em></em><u style="left:${(50 + s).toFixed(1)}%"></u></div><div class="f">${isN(w.slope) ? `Average ${sgn(w.slope)}%, 13 wk` : `Price is ${w.dist >= 0 ? "above" : "below"} it`}</div></div>`;
    } else if (x.w200none) bars += `<div class="v-bar"><div>200-week average</div><div class="f">${esc(x.w200none)}</div></div>`;
    return `<div class="v-l1"><div class="v-nm"><div><h1>${esc(x.name)}</h1><small>${esc(x.sub || "")}</small></div><div><div class="px">${isN(x.price) ? money(x.price, c) : "∅"}</div><small>${esc(x.when || "")}</small></div></div>${x.chips ? `<div class="v-chips">${x.chips}</div>` : ""}</div>${pf}${bars ? `<div class="v-l2">${bars}</div>` : ""}`;
  }

  /* ---------- decision file ---------- */
  /* "Now" beside the decision's figures (23 Dec 2026, owner's request): the newest 12 months, or the last full year, next to the average or the test. x = the input of
     decision.js (decInput here, `decision_input` in the skill). For reading only: no test, state, price or colour uses it. A figure that is not there stays out.
       g sales growth {v, l "now" or a year, p what is compared} · om, avg operating margin and its 5-year average · roic · conv · sh share count {v, y} · was {y, cover, debt} the year before · fin {y, ci, cor, cr} */
  function decNow(x) {
    if (!x) return null;
    const gap = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5, yr = r => r.end.slice(0, 4), S = L => (L || []).filter(r => r && r.end).slice().sort((a, b) => a.end < b.end ? -1 : 1), whole = (a, b) => a && b && gap(a.end, b.end) >= 330 && gap(a.end, b.end) <= 400;
    const cut = (a, b) => (x.splits || []).some(z => z.date > a.end && z.date <= b.end), cnt = A => { const b = A[A.length - 1], a = A[A.length - 2]; if (!whole(a, b) || cut(a, b)) return null;
      for (const f of ["dsh", "shares"]) if (a[f] > 0 && b[f] > 0) { const v = b[f] / a[f] - 1; return Math.abs(v) <= .25 ? { v, y: yr(b) } : null; } return null; };
    if (x.financial) { const A = S(x.financial.annual), L = A[A.length - 1]; return L ? { sh: cnt(A), fin: { y: yr(L), ci: L.ci, cor: L.cor, cr: L.cr } } : null; }
    const A = S(x.annual), L = A[A.length - 1]; if (!L) return null;
    const T = x.ttm && x.ttm.end > L.end ? x.ttm : null, P = T || L, fresh = e => !x.today || gap(e, x.today) <= 200, now = fresh(P.end) ? "now" : `to ${DMY(P.end).slice(3)}`, N = x.latest, o = { end: P.end, l: now };
    const ebit = r => isN(r.op) ? r.op : isN(r.pretax) && isN(r.int) ? r.pretax + Math.abs(r.int) : null;
    /* sales growth: 12 months against the 12 months before, else the newest quarter or half-year against the same a year earlier, else the last full year */
    const B = A[A.length - 2];
    if (T && T.rev > 0 && T.rev_prev > 0) o.g = { v: T.rev / T.rev_prev - 1, l: now, p: `the 12 months to ${DMY(T.end)} against the 12 months before` };
    else if (N && N.prev && N.rev > 0 && N.prev.rev > 0 && N.end >= P.end && N.end > L.end) o.g = { v: N.rev / N.prev.rev - 1, l: fresh(N.end) ? "now" : `to ${DMY(N.end).slice(3)}`, p: `the ${{ 6: "half-year", 9: "nine months" }[N.months] || "quarter"} to ${DMY(N.end)} against the same ${{ 6: "half-year", 9: "months" }[N.months] || "quarter"} a year earlier` };
    else if (whole(B, L) && L.rev > 0 && B.rev > 0) o.g = { v: L.rev / B.rev - 1, l: !T && fresh(L.end) ? "now" : `in ${yr(L)}`, p: `the year to ${DMY(L.end)} against the year before` };
    const op = ebit(P), m = A.slice(-5).filter(r => isN(ebit(r)) && r.rev > 0).map(r => ebit(r) / r.rev); if (isN(op) && P.rev > 0) o.om = op / P.rev; if (m.length >= 4) o.avg = m.reduce((a, b) => a + b, 0) / m.length;
    const b = x.balance && x.balance.end >= P.end ? x.balance : T ? null : L;   /* capital of the same date as the profit, else no figure */
    if (b && isN(op) && [b.debt, b.equity, b.cash].every(isN)) { const ic = b.debt + b.equity - b.cash, tx = P.pretax > 0 && isN(P.tax) ? Math.min(Math.max(P.tax / P.pretax, 0), .4) : .25; if (ic > 0) o.roic = op * (1 - tx) / ic; }
    if (isN(P.ocf) && isN(P.capex) && P.ni > 0) o.conv = (P.ocf - Math.abs(P.capex)) / P.ni;
    o.years = A.slice(-5).filter(r => isN(ebit(r)) && [r.debt, r.equity, r.cash].every(isN)).length;   /* years behind the return on capital: a young listing has fewer than five */
    o.sh = cnt(A);
    /* the two debt tests as they were at the end of the last full year that ended at least six months before */
    const W0 = A.filter(r => gap(r.end, P.end) >= 170).pop();
    if (W0) { const e = ebit(W0), nd = isN(W0.debt) && isN(W0.cash) ? W0.debt - W0.cash : null, w = { y: yr(W0) }; if (nd > 0 && isN(e)) { if (Math.abs(W0.int || 0) > 0) w.cover = e / Math.abs(W0.int); if (isN(W0.dep) && e + Math.abs(W0.dep) > 0) w.debt = nd / (e + Math.abs(W0.dep)); } else if (isN(nd) && nd <= 0) w.net = 1; o.was = w; }
    return o;
  }
  const CHIP = { close: ["Too close to call", "a"], below: ["Below range", "s"], in_range: ["In range", "a"], price_high: ["Above range", "w"], weak: ["Low quality", "w"], unsafe: ["Not safe", "d"], none: ["No conclusion", "n"] };
  const SAFE = { oe: ["Cash generated", () => "3 years after stock pay"], cover: ["Interest coverage", (c, w) => `At least ${num(c.cover_min, 0)}×${w ? w.net ? `; net cash in ${w.y}` : isN(w.cover) ? `; in ${w.y} ${num(w.cover)}×` : " or net cash" : " or net cash"}`], debt: ["Debt to profit", (c, w) => `At most ${num(c.debt_max, 0)}×${w ? w.net ? `; net cash in ${w.y}` : isN(w.debt) ? `; in ${w.y} ${num(w.debt)}×` : "" : ""}`],
    due: ["Debt coverage", () => "Debt due within 24 months"], dilution: ["Share count", c => `Growth capped at ${num(c.dilution_max * 100, 0)}% a year`], filings: ["Filings", () => "No late reports or warnings"],
    /* banks and insurers */
    capital: ["Capital above its minimum", c => `At least ${num(c.cet1_min * 100, 0)} point above its own rule`], losses: ["Bad loans are absorbed", c => `At most ${pct(c.loss_max, 0, 0)} of profit before them`], npl: ["Few bad loans", c => `At most ${pct(c.npl_max, 0, 0)} of all loans`], lcr: ["Cash for a bank run", c => `At least ${pct(c.lcr_min, 0, 0)} of a 30-day outflow`],
    profit: ["Profit every year", () => "Last 3 years and last 12 months"], solvency: ["Capital above its minimum", () => "Own funds against the legal minimum"], combined: ["Premiums cover the claims", () => "Claims and costs under 100%"], reserves: ["Enough set aside", () => "Old claims, share of premiums"] };
  const QUAL = { roic: ["Return on capital", "At least 10%, middle of 5 years"], steady: ["Steady margin", "Worst year at least 60% of average"], cash: ["Cash every year", "Years with positive owner earnings"], conversion: ["Profit becomes cash", "At least 80% over 3 years"], growth: ["Sales growth", "More than 2.5% a year"], shares: ["Share count", "At most +0.5% a year"] };
  const FQUAL = { ret: ["Return on equity", "At least 10%, 3 to 5 years"], steady: ["Steady return", "Worst year at least 60% of average"], cost: ["Costs against income", "At most 55% over 3 years"], risk: ["Loan losses a year", "At most 0.5% of loans"], under: ["Combined ratio", "At most 95%, 3 to 5 years"], release: ["Honest reserves", "Years without a shortfall"], book: ["Book value a share", "At least +2.5% a year"], shares: QUAL.shares };
  const TEST = { growth: ["Sales growth", t => `Review below ${pct(t.limit)} a year`, t => pct(t.now, 1), t => t.now >= t.limit], margin: ["Cash kept from sales", t => `Review below ${pct(t.limit)}`, t => pct(t.now), t => t.now >= t.limit],
    debt: ["Net debt", t => `Review above ${num(t.limit)} years of profit`, t => num(t.now) + "×", t => t.now <= t.limit], cover: ["Interest cover", t => `Review below ${num(t.limit)} times`, t => num(t.now) + "×", t => t.now >= t.limit], dilution: ["Share count", t => `Review above ${pct(t.limit)} a year`, t => pct(t.now, 1), t => t.now <= t.limit],
    ret: ["Return on equity", t => `Review below ${pct(t.limit)}`, t => pct(t.now), t => t.now >= t.limit], capital: ["Capital above its rule", t => `Review below ${num(t.limit * 100, 0)} point`, t => sgn(t.now * 100) + " pt", t => t.now >= t.limit], losses: ["Bad loans against profit", t => `Review above ${pct(t.limit, 0, 0)}`, t => pct(t.now), t => t.now <= t.limit],
    solvency: ["Own funds", t => `Review below ${num(t.limit)} times the minimum`, t => num(t.now, 2) + "×", t => t.now >= t.limit], combined: ["Combined ratio", t => `Review from ${pct(t.limit, 0, 0)}`, t => pct(t.now), t => t.now < t.limit] };
  const factValue = (x, cur) => !isN(x.value) ? null : x.unit === "×" ? num(x.value, x.k === "solvency" ? 2 : 1) + "×" : x.unit === "pt" ? sgn(x.value * 100) + " pt" : x.unit === "%2" ? pct(x.value, 0, 2) : x.unit === "money" ? big(x.value, cur) : /^%/.test(x.unit || "") ? pct(x.value, x.unit === "%/yr", Math.abs(x.value) >= .5 ? 0 : 1) : x.unit === "ratio" ? pct(x.value, 0, 0) : /^of /.test(x.unit || "") ? `${x.value} ${x.unit}` : String(x.value);
  /* d.now = decNow(input). o: {cur, price_date, year: price change over a year in %, filed, edit: can change the limits, editing: [labels]} */
  function decision(d, o) {
    if (!d) return null; o = o || {};
    const c = o.cur || (d.when && d.when.cur), P = d.price, b = d.base, z = d.size, T = d.settings || {}, use = ["below", "in_range", "price_high", "close"].includes(d.state), pr = v => pct(v, 0, Math.abs(v * 100 - Math.round(v * 100)) < .049 ? 0 : 1), pd = o.price_date || "", ad = b ? DMY(b.end) : "", iv = d.inputs || {}, fin = b && b.kind, bk = fin === "bank" ? "tangible book" : "book", sd = k => ({ cover: iv.end && DMY(iv.end), debt: iv.end && DMY(iv.end), due: iv.bal_end && DMY(iv.bal_end), ...(fin && b.reg_end ? { capital: DMY(b.reg_end), solvency: DMY(b.reg_end), npl: DMY(b.reg_end), lcr: DMY(b.reg_end) } : {}) }[k] || ad);
    const [chip, cc] = CHIP[d.state] || CHIP.none, sc = n => (d.scenarios || []).find(s => s.name === n) || {};
    const ret = v => !isN(v) ? "n" : v >= T.req_high ? "s" : v >= T.req_low ? "a" : "w", g = P && (P.growth_3y ?? P.growth_5y), gx = isN(g) && P && isN(P.growth_fx) ? (1 + g) * (1 + P.growth_fx) - 1 : g, rows = [];
    const W_ = d.now || {}, G = W_.g, F_ = W_.fin || {}, nl = W_.l || "now", mix = (...a) => a.find(z => z && z.length <= 38) || a[a.length - 1], more = (a, b) => b ? `${a}; ${b}` : a, shr = W_.sh ? `in ${W_.sh.y} ${pct(W_.sh.v, 1)}` : "", gn = G ? `${G.l} ${pct(G.v, 1)}` : "";
    if (P && use) {
      rows.push(row("Expected return", isN(o.year) ? `A year for 5 years; past year ${sgn(o.year, Math.abs(o.year) >= 100 ? 0 : 1)}%` : "A year, base case over 5 years", pct(P.expected, 1), ret(P.expected), pd, "dec_scen", isN(o.year) ? "The past year is the change of the price alone. It is history: it does not predict the next years." : ""));
      const H = P.chance; if (H) rows.push(row("Chance of enough return", `8 of 10 cases: ${pct(H.lo, 1, 0)} to ${pct(H.hi, 1, 0)} a year`, pct(H.p, 0, 0), H.p >= .7 ? "s" : H.p <= .3 ? "w" : "a", pd, "dec_chance", `${H.n} sets of assumptions around the base case; this share of them pays at least ${pr((T.req_low + T.req_high) / 2)} a year. “Below” and “above” need at least 70% on their side, else the label is “too close to call”; “inside the range” needs no such majority, because the return is then around the middle by definition. It measures how much the result depends on the assumptions, not how often such stocks do well.`));
      if (isN(P.cf_low) && isN(P.cf_high)) rows.push(row("Range from cash alone", P.cf_state === "below" ? "The price is below it" : P.cf_state === "above" ? "The price is above it" : "The price is inside it", `${price(P.cf_low, c)} – ${price(P.cf_high, c)}`, P.cf_state === "below" ? "s" : P.cf_state === "above" ? "w" : "a", pd, "dec_cf", "The same business valued on its cash flows only, without any selling price that follows today's market."));
      if (P.excess_cash > 0) rows.push(row("Spare cash a share", "After all debt, leases, 2% of sales", money(P.excess_cash, c), "n", ad, "dec_cash"));
      if (fin) {
        const ex = sc("base").exit_multiple; rows.push(row("Return the price needs", isN(b.ret_latest) && isN(b.ret_avg) ? `Now earns ${pct(b.ret_latest)}, average ${pct(b.ret_avg)}` : `On ${fin === "bank" ? "tangible " : ""}equity; it earns ${pct(P.delivered)}`, pct(P.need), P.need <= P.delivered ? "s" : P.need <= P.delivered + .02 ? "a" : "w", pd, "dec_need", `The return on ${bk} it would have to earn, instead of the one used, for the base case to pay ${pr((T.req_low + T.req_high) / 2)} a year.${P.rare ? " Higher than in any of its last 5 years." : ""}`));
        rows.push(row(`Price ÷ ${bk}`, isN(ex) ? `Today; base case sells at ${num(ex, 2)}×` : "Price against shareholders’ equity", num(P.multiple, 2) + "×", !isN(ex) ? "n" : P.multiple <= ex * 1.02 ? "s" : P.multiple <= ex * 1.1 ? "a" : "w", pd, "dec_book", `Green when the base case does not need a lower multiple at the sale. Profit is ${pct(P.earn_yield)} of the price at the return used.`));
      } else {
      rows.push(row("Growth the price needs", G && isN(g) ? `Sales ${gn}, ${isN(P.growth_3y) ? 3 : 5} years ${pct(g, 1)}` : `At the start${isN(g) ? `; sales grew ${pct(g)}` : ""}`, (P.implied_edge === "low" ? "under " : P.implied_edge === "high" ? "over " : "") + pct(P.implied), !isN(gx) || !isN(P.implied) ? "n" : P.implied <= gx ? "s" : P.implied <= gx + .02 ? "a" : "w", pd, "dec_implied", [`Growth in the first year that the price needs, fading each year towards ${pr(T.g_lt)}, as in the base case.${isN(P.implied_ten) ? ` That is ${pct(P.implied_ten, 1)} a year over 10 years.` : ""}`, G ? `Sales changed by ${pct(G.v, 1)} in ${G.p}${isN(g) ? `, and by ${pct(g, 1)} a year over the last ${isN(P.growth_3y) ? 3 : 5} full years. The colour compares with ${isN(P.growth_fx) ? `${pct(gx, 1)}, this longer figure in the currency of the price` : "this longer figure"}` : ""}.` : "", P.rare ? "Only about 1 firm in 10 has kept such growth for 10 years." : ""]));
      const ex = sc("base").exit_multiple; rows.push(row("Price ÷ owner earnings", isN(ex) ? `Today; base case sells at ${num(ex)}×` : "Years of real profit you pay", num(P.multiple) + "×", !isN(ex) ? "n" : P.multiple <= ex * 1.02 ? "s" : P.multiple <= ex * 1.1 ? "a" : "w", pd, "dec_oe", `Green when the base case does not need a lower multiple at the sale. Owner-earnings yield ${pct(P.oe_yield)}.${P.excess_cash > 0 ? " Spare cash is taken off the price first; the returns shown are those of the business." : ""}`));
      }
    }
    if (fin && isN(b.ret_latest)) rows.push(row("Profit for shareholders", `12 months; ${pct(b.ret_latest)} of ${bk}`, big(b.profit, c), b.profit <= 0 || b.ret_latest < .06 ? "w" : b.ret_latest >= .10 ? "s" : "a", ad, "dec_ret", `Return on ${bk}: ${pct(b.ret_latest)} in the last 12 months, ${pct(b.ret_avg)} on average over ${b.years} years. ${isN(b.ret) ? `The price range uses ${pct(b.ret)} (${b.basis}).` : ""} Green from 10%, red under 6%.`));
    if (b && isN(b.oe_used)) { const every = ((d.quality || {}).facts || []).find(f => f.k === "cash");
      rows.push(row("Owner earnings", /^5-year average/.test(b.basis || "") && isN(b.margin_latest) ? mix(`${big(b.oe_used, c)}; cycle average, now ${pct(b.margin_latest)}`, `Cycle average; now ${pct(b.margin_latest)}`) : isN(b.margin_latest) && isN(b.margin_3y) ? mix(`${big(b.oe_used, c)}; ${nl} ${pct(b.margin_latest)}, 3 years ${pct(b.margin_3y)}`, `Now ${pct(b.margin_latest)}, 3 years ${pct(b.margin_3y)}`) : `Cash for owners: ${big(b.oe_used, c)} a year`, pct(b.margin), b.oe_used <= 0 ? "w" : every && every.pass ? "s" : "a", ad, "dec_oe", `Cash for owners: ${big(b.oe_used, c)} a year, ${pct(b.margin)} of sales (${b.basis}).${isN(b.margin_latest) ? ` Newest 12 months: ${pct(b.margin_latest)} of sales.` : ""} Green when positive every year.${b.sbc_known === false ? " Pay in shares is an estimate." : ""}`)); }
    const N = d.latest, V = N && N.prev; if (V) { const n = isN(N.op) && isN(V.op) ? "op" : "rev", a = N[n], p = V[n], per = N.months === 6 ? "half-year" : N.months === 9 ? "nine months" : "quarter", w = n === "op" ? "Operating profit" : "Sales";
      if (isN(a) && isN(p)) rows.push(row(`Newest ${per}`, `${w}; year ago ${big(p, c)}`, big(a, c), a < 0 ? "w" : a >= p ? "s" : "a", DMY(N.end), null, `${w} as reported in the newest ${per} against the same ${N.months === 9 ? "months" : per} a year earlier${n === "op" && N.rev > 0 && V.rev > 0 ? `; sales ${pct(N.rev / V.rev - 1, 1)}` : ""}. One-off items such as write-downs are included. Shown for information: no test reads ${N.months === 9 ? "them" : `one ${per}`} alone, because seasons would distort it.`)); }
    const O = d.oneoff; if (O) { const parts = [O.wd > 0 ? `write-downs of ${big(O.wd, c)}` : "", O.gain ? `a ${O.gain > 0 ? "gain" : "loss"} of ${big(Math.abs(O.gain), c)} on businesses sold${O.gain_outside ? " (probably outside operating profit, so not counted here)" : ""}` : ""].filter(Boolean).join(" and "), nums = [isN(O.debt) ? `debt ${num(O.debt)}×` : "", isN(O.cover) ? `cover ${num(O.cover)}×` : ""].filter(Boolean).join(", ");
      rows.push(row("One-off items", nums ? `Without: ${nums}` : `Profit without: ${big(O.op, c)}`, (O.net > 0 ? "+" : "") + big(O.net, c), "a", DMY(O.end), null, `Pay attention: operating profit of the 12 months includes ${parts}. Without them it would be ${big(O.op, c)}. A write-down takes no cash now, but it means an earlier purchase was worth less than was paid.${O.gain && !O.gain_outside ? " A gain can also be booked outside operating profit: check the report." : ""} Shown for information: no test and no price uses it.`)); }
    if (z && use) { const q = z.max_weight / T.cap; rows.push(row("Largest position", `Of your portfolio; your cap is ${pct(T.cap, 0, 0)}`, pct(z.max_weight), q >= .8 ? "s" : q >= .4 ? "a" : "w", pd, "dec_size", `Sized on a fall of ${pct(Math.abs(z.stress_loss), 0, 0)}, so that it costs at most ${pct(T.loss_budget)} of the portfolio. ${z.floor == null ? "" : `That fall is the largest of three: the severe case (${pct(Math.abs(Math.min(z.model_loss ?? 0, 0)), 0, 0)}), a 1-in-20 fall over 3 years at this stock’s own swings (${pct(Math.abs(z.vol_loss ?? 0), 0, 0)}) and a floor of ${pct(z.floor, 0, 0)}. `}Other positions are not known here. A total loss would cost the whole position.`)); }
    else if (use && (d.nosize || []).length) rows.push(row("Largest position", d.state === "price_high" ? "The price is above the range" : d.state === "close" && d.price && d.price.price > d.price.high ? "Too close to call, above the range" : "Figures too old or incomplete for one", "Not given", "n", pd, "dec_size", `No size is worked out because ${d.nosize.join("; ")}.`));
    const folds = [], guess = b && b.sbc_known === false && d.state === "none" && isN(b.sbc_allowance);   /* the result depends on pay in shares that the company does not publish */
    if ((d.safety || []).length) {
      const cr = F_.cr, safeT = (k, S) => k === "oe" && isN(b && b.oe) ? `3 years; ${nl} ${big(b.oe, c)} a year` : k === "dilution" && shr ? `At most ${num(T.dilution_max * 100, 0)}% a year; ${shr}` : k === "profit" && b && isN(b.profit) ? `Last 3 years; 12 months ${big(b.profit, c)}` : k === "combined" && isN(cr) ? `Average under 100%; in ${F_.y} ${pct(cr)}` : S[1](T, W_.was);
      const sure = x => !(guess && x.pass === false && x.k === "oe");
      const r = d.safety.map(x => { const S = SAFE[x.k] || [x.label, () => ""], v = factValue(x, c);
        return row(S[0], sure(x) ? safeT(x.k, S) : `If pay in shares is ${pct(b.sbc_allowance, 0, 0)} of sales`, x.pass == null ? "Unknown" : v != null && x.k !== "filings" ? v : x.pass ? (x.k === "filings" ? "Clean" : "Met") : x.k === "filings" ? "Warning" : "Not met", x.pass ? "s" : x.pass === false && sure(x) ? "d" : "a", x.k === "filings" ? o.filed || ad : sd(x.k), null, [`Test: ${x.label}.`, x.note ? x.note.charAt(0).toUpperCase() + x.note.slice(1) + "." : "", x.critical ? "Critical test: a failure ends the file." : ""]); });
      const bad = d.safety.filter(x => x.pass === false && sure(x)), un = d.safety.filter(x => x.pass == null || !sure(x)).length;
      folds.push({ id: "safety", n: "Safety checks", s: `${d.safety.length - bad.length - un} of ${d.safety.length}`, c: bad.length ? "d" : un ? "a" : "s", t: bad.length ? `${bad.length} failed: ${(SAFE[bad[0].k] || [""])[0].toLowerCase()}` : un ? `${un} unknown, none failed` : "No direct cause of a permanent loss", rows: r });
    }
    const Q = d.quality, qualT = (k, t) => { const v = { roic: isN(W_.roic) && more(`Middle of ${W_.years || 5} years`, `${nl} ${pct(W_.roic, 0, 0)}`), steady: fin ? isN(b.ret_latest) && isN(b.ret_avg) && `Now ${pct(b.ret_latest)}, average ${pct(b.ret_avg)}` : isN(W_.om) && isN(W_.avg) && `Margin ${nl} ${pct(W_.om)}, average ${pct(W_.avg)}`,
      cash: isN(b && b.oe) && more("Good years", `${nl} ${big(b.oe, c)}`), conversion: isN(W_.conv) && more("Over 3 years", `${nl} ${pct(W_.conv, 0, 0)}`), growth: gn && more(((Q || {}).facts || []).some(f => f.k === "growth" && f.pass == null) ? "Needs 5 fiscal years" : "Average a year", gn), shares: shr && more("A year over 3 years", shr),
      ret: isN(b && b.ret_latest) && more("3 to 5 years", `now ${pct(b.ret_latest)}`), cost: isN(F_.ci) && `Average of 3 years; in ${F_.y} ${pct(F_.ci, 0, 0)}`, risk: isN(F_.cor) && `Average; in ${F_.y} ${pct(F_.cor, 0, 2)}`, under: isN(F_.cr) && `Average; in ${F_.y} ${pct(F_.cr)}` }[k]; return v || t; };
    if (Q) folds.push({ id: "quality", n: "Business quality", s: `${Q.passed} of ${Q.known}`, c: Q.level === "high" ? "s" : Q.level === "low" ? "w" : "a", t: Q.level ? `${Q.level.charAt(0).toUpperCase() + Q.level.slice(1)}, by six fixed rules` : "Not enough facts",
      rows: (Q.facts || []).map(x => row(((fin ? FQUAL : QUAL)[x.k] || [x.label])[0], qualT(x.k, ((fin ? FQUAL : QUAL)[x.k] || ["", ""])[1]), x.pass == null ? "Unknown" : x.k === "steady" && x.value < 0 ? "Loss year" : factValue(x, c) ?? (x.pass ? "Met" : "Not met"), x.pass ? "s" : x.pass === false ? "w" : "n", ad, null, [`Rule: ${x.label}.`, x.k === "steady" && x.value < 0 ? "At least one of these years had a loss, so the comparison with the average has no useful number." : ""])), note: (guess ? `Pay in shares is not published: worked out here with ${pct(b.sbc_allowance, 0, 0)} of sales. ` : "") + (Q.why ? `Set by hand: ${Q.why} (the rules alone say ${Q.rule_level || "nothing"}). ` : "") + (d.route && d.route.look ? "Read the business yourself. Look at: " + d.route.look : "") });
    if ((d.scenarios || []).length && use) folds.push({ id: "scen", n: "Four scenarios", s: "5 years", c: ret(sc("base").ann), t: "Return a year from today’s price",
      rows: ["bull", "base", "bear", "severe"].map(sc).filter(s => s.name).map(s => row({ bull: "Bull", base: "Base", bear: "Bear", severe: "Severe" }[s.name], s.returns ? `Earns ${pct(s.returns[0])}, sold at ${num(s.exit_multiple, 2)}×` : `Sales ${pct(s.growth[0], 1)}, sold at ${num(s.exit_multiple)}×`, pct(s.ann, 1), s.name === "severe" && s.ann < 0 ? "d" : ret(s.ann), pd, "dec_scen", s.returns ? `Return on ${bk} ${pct(s.returns[0])} in year 1 and ${pct(s.returns[4])} in year 5; ${bk} grows ${pr(T.g_lt)} a year when the profit allows it, the rest is paid out; sold after 5 years at ${num(s.exit_multiple, 2)} times ${bk}. An assumption, not a forecast.` : `Sales ${pct(s.growth[0], 1)} in year 1 and ${pct(s.growth[4], 1)} in year 5; ${pct(s.margin_end)} of sales kept; sold after 5 years at ${num(s.exit_multiple)} times owner earnings. An assumption, not a forecast.`)), note: fin ? isN(b.ret_latest) ? `To compare, now: it earns ${pct(b.ret_latest)} and costs ${num(P.multiple, 2)}× ${bk}.` : "" : G ? `To compare, now: sales ${pct(G.v, 1)} (${G.p}) and a price of ${num(P.multiple)}× owner earnings.` : "" });
    if ((d.tests || []).length && use) { const r = d.tests.map(t => { const X = TEST[t.k]; return row(X[0], t.k === "growth" && gn ? `Review below ${pct(t.limit)}; ${gn}` : X[1](t), isN(t.now) ? X[2](t) : "Unknown", !isN(t.now) ? "n" : X[3](t) ? "s" : "w", ad, "dec_tests"); }), out = r.filter(x => x.c === "w").length;
      folds.push({ id: "tests", n: "What would change it", s: `${r.length} limits`, c: out ? "w" : "s", t: out ? `${out} already past the limit` : "All inside their limits", rows: r }); }
    if (P && !use) folds.push({ id: "calc", n: "Price calculation", s: "Not used", c: "n", t: "Shown only for information", rows: [row("Range", `For ${pr(T.req_low)} to ${pr(T.req_high)} a year`, `${price(P.low, c)} – ${price(P.high, c)}`, "n", pd, "dec_range"), row("Base case return", "A year over 5 years", pct(P.expected, 1), "n", pd, "dec_scen")] });
    const nt = [...(d.gaps || []).map(x => "Gap: " + x), ...(d.notes || []), ...(o.notes || [])];
    if (nt.length) folds.push({ id: "notes", n: "Gaps and notes", s: String(nt.length), c: "n", t: "Where the figures come from", html: `<ul>${nt.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` });
    const lim = `${pr(T.req_low).replace("%", "")}–${pr(T.req_high)} a year, ${pct(T.cap, 0, 0)} a stock, ${pct(T.loss_budget, 0, 0)} loss`;
    const lims = isN(T.req_low) ? (o.edit ? `<button class="v-lm" data-f="limits" aria-expanded="{limits}"><span>${lim}</span><b>{limword}</b></button><div class="v-ls" data-b="limits" {limhid}>${[["req_low", "Lowest return you accept", "% a year, sets the top of the range", T.req_low], ["req_high", "Return you aim for", "% a year, sets the bottom", T.req_high], ["cap", "Most in one stock", "% of your portfolio", T.cap], ["loss_budget", "Loss you accept, severe case", "% of your portfolio", T.loss_budget]].map(([k, n, t, v]) => `<label><span><b>${n}</b>${t}</span><input data-k="${k}" inputmode="decimal" value="${+(v * 100).toFixed(2)}"></label>`).join("")}<p>They change the range and the size, never the safety and quality checks. Saved in this browser only; the weekly run uses the 10-year government yield plus 3 to 5 points, 5% and 2%.</p></div>` : `<div class="v-lm"><span>${lim}</span></div>`) : "";
    let head = `<p class="v-st">${esc(d.label)}</p>`;
    if ((d.reasons || []).length) head += `<p class="v-why">${esc(d.reasons.map(x => (x.charAt(0).toUpperCase() + x.slice(1)).replace(/\.$/, "")).join(". "))}.</p>`;
    const old = (d.gaps || []).filter(x => /^old data/.test(x)); if (old.length) head += `<p class="v-why">${old.map(x => esc(x.charAt(0).toUpperCase() + x.slice(1))).join(". ")}.</p>`;
    if (d.oneoff && (d.oneoff.changes || []).length) head += `<p class="v-why">Pay attention: one-off items decide ${d.oneoff.changes.length > 1 ? "both debt checks" : d.oneoff.changes[0] === "debt" ? "the debt check" : "the interest check"}. See the line “One-off items”.</p>`;
    if (P && use) {
      const lo = Math.min(P.low, P.price) * .85, hi = Math.max(P.high, P.price) * 1.12, x = v => (v - lo) / (hi - lo) * 100, a = x(P.low), e = x(P.high), p = x(P.price), m = (a + e) / 2, k = cc, lab = v => Math.min(76, Math.max(24, v));
      head += `<div class="v-ru" role="img" aria-label="Range ${price(P.low, c)} to ${price(P.high, c)}. Price ${money(P.price, c)}, ${P.price < P.low ? "below" : P.price > P.high ? "above" : "inside"} the range."><b class="c${k}" style="left:${lab(p).toFixed(1)}%">${money(P.price, c)} today</b><u style="left:${p.toFixed(1)}%"></u><div><i style="width:${a.toFixed(1)}%"></i><i style="width:${Math.max(1.5, e - a).toFixed(1)}%"></i><i></i></div>${m > 32 ? `<span class="cs" style="left:0">below</span>` : ""}<em class="ca" style="left:${lab(m).toFixed(1)}%">${price(P.low, c)} – ${price(P.high, c)}</em>${m < 68 ? `<span class="cw" style="right:0">above</span>` : ""}</div>`;
    }
    return { id: "dec", t: "Decision", s: d.route ? d.route.name : "", chip, c: cc, head: head + lims, rows, folds, note: `${d.evidence || "Not proven to predict returns."} Rule-based screen, not investment advice.` };
  }

  /* ---------- both methods (26 Dec 2026, owner's request) ----------
     One reading from the decision file (state) and the long-term score. The same rule everywhere: this page, Discovery, the history, the Minervini page,
     the skill, and scripts/weekly_review.py `both_read` (checked by tests/check-copies.mjs).
       decision file passes = price below or inside the range · score passes = a full score of 7.5 or more (Discovery's limit until 22/12/2026)
       a failed safety test or low quality blocks the score: the past-years test shows that these two checks separate heavy losses
     No weight, no average of the two: they do not measure the same thing. Not proven to predict returns. */
  const BOTH_MIN = 7.5, BOTH = { both: ["Passes both", "s"], dec: ["Decision file only", "a"], score: ["Long-term score only", "a"], neither: ["Passes neither", "w"], none: ["Not enough data", "n"] }, BOTH_ORDER = ["both", "dec", "score", "neither", "none"];
  function both(state, lt, prov) {
    const a = !state || state === "none" ? null : state === "below" || state === "in_range", stop = state === "unsafe" || state === "weak", b = !isN(lt) || prov ? null : lt >= BOTH_MIN;
    const k = stop ? "neither" : a && b ? "both" : a ? "dec" : b ? "score" : a === null && b === null ? "none" : "neither";
    return { k, dec: a, score: b, blocked: stop && b === true, t: BOTH[k][0], c: BOTH[k][1] };
  }
  /* x: {d decision, lt, prov, label, tm, tmLabel, date, why reason when there is no long-term score}
     Four tiles in the order of the watchlist cards (26 Dec 2026, owner's pick): g = the tile's label; a tap opens the row's line, date and explanation */
  function bothCard(x) {
    const d = x.d || {}, r = both(d.state, x.lt, x.prov), [t, c] = CHIP[d.state] || CHIP.none, P = d.price, cur = d.when && d.when.cur, use = P && ["below", "in_range", "price_high", "close"].includes(d.state), D = x.date || "";
    const rows = [row("Decision file", use && isN(P.low) ? `Range ${price(P.low, cur)} – ${price(P.high, cur)}` : "Safety, quality, then price", t, c, D, "dec_file", "Passes when the price is below or inside the range.", { g: "Decision" }),
      row("Long-term score", !isN(x.lt) ? "No score for this company" : x.prov ? "Provisional, does not count here" : `Passes from ${num(BOTH_MIN)} out of 10`, !isN(x.lt) ? "None" : num(x.lt), !isN(x.lt) || x.prov ? "n" : x.lt >= BOTH_MIN ? "s" : band(x.lt) === "w" ? "w" : "a", D, "score_lt", [x.label ? x.label + "." : "", ...[].concat(x.why || [])], { g: "Long-term" }),
      row("Price range", use ? "Prices that give the required return" : "Only for a safe and good enough company", use ? P && isN(P.low) ? `${price(P.low, cur)} – ${price(P.high, cur)}` : "Not saved" : "None", "n", D, "dec_range", "", { g: "Price range", ...(isN(x.px) ? { q: "Price " + money(x.px, cur) } : {}) }),
      row("Trend strength", x.tmLabel || "For information", isN(x.tm) ? num(x.tm) : "None", band(x.tm), D, "score_t", "For information: it is in neither method's rule.", { h: isN(x.tm), g: "Trend" })];
    return { id: "both", grid: 1, t: "Both methods", s: D, chip: { dec: "Decision only", score: "Score only" }[r.k] || r.t, c: r.c, rows, folds: [], note: (r.blocked ? `The long-term score passes, but a stock that is ${d.state === "unsafe" ? "not safe" : "of low quality"} does not count as passed. ` : "") + "The two are not averaged. Neither is proven to predict returns." };
  }

  /* ---------- next report ---------- */
  /* x: {date ISO, confirmed, today ISO, seen dd/mm/yyyy, eps:{v,n,cur}, rev:{fy,pct}, target:{v,pct,n}, surprise, outlook:{url,date}, backlog:{v,cur,date}, extra:[rows], folds:[]} */
  function nextReport(x) {
    const r = [], days = x.date && x.today ? Math.round((Date.parse(x.date.slice(0, 10)) - Date.parse(x.today.slice(0, 10))) / 864e5) : null, D = x.seen || "";
    if (days != null && days >= 0) r.push(row("Date", `In ${days} day${days === 1 ? "" : "s"}${x.confirmed ? ", confirmed" : ", not confirmed yet"}`, DMY(x.date), days <= 84 ? "a" : "n", D, "w_earn", days <= 84 ? "Amber: the report falls inside the next 12 weeks and can move the price a lot, either way." : ""));
    if (x.eps && isN(x.eps.v)) r.push(row("Profit forecast, this quarter", `Per share${x.eps.n ? `, ${x.eps.n} analysts` : ""}`, money(x.eps.v, x.eps.cur), "n", D, "fw_est"));
    if (x.rev && isN(x.rev.pct)) r.push(row("Forecast change, 90 days", `Analysts’ profit per share${x.rev.fy ? ` for ${x.rev.fy}` : ""}`, sgn(x.rev.pct) + "%", x.rev.pct >= 1 ? "s" : x.rev.pct > -1 ? "a" : "w", D, "revision", "Green from +1%, red from −1%."));
    if (x.target && isN(x.target.pct)) r.push(row("Analysts’ target", `${isN(x.target.v) ? `Average ${price(x.target.v, x.target.cur)} against the price` : "Average target against the price"}`, sgn(x.target.pct) + "%", x.target.pct >= 15 ? "s" : x.target.pct >= 0 ? "a" : "w", D, "upside", "Targets follow the price more than they lead it: context only."));
    if (isN(x.surprise)) r.push(row("Last two results", "Against analysts’ forecasts", sgn(x.surprise) + "%", x.surprise >= 3 ? "s" : x.surprise > -1 ? "a" : "w", D, "surprise"));
    if (x.backlog && isN(x.backlog.v)) r.push(row("Sales already signed", "Contracts not delivered yet", big(x.backlog.v, x.backlog.cur), "n", DMY(x.backlog.date), "fw_backlog"));
    if (x.outlook && x.outlook.url) r.push(row("Company outlook", `Results release of ${DMY(x.outlook.date)}`, "Open", "l", DMY(x.outlook.date), "fw_guid", "", { u: x.outlook.url }));
    r.push(...(x.extra || [])); if (!r.length && !(x.folds || []).length) return null;
    return { id: "next", t: "Next report", s: "Date and what analysts expect", chip: days != null && days >= 0 ? `${days} day${days === 1 ? "" : "s"}` : "", c: days != null && days <= 84 ? "a" : "n", rows: r, folds: x.folds || [] };
  }

  /* ---------- market backdrop ---------- */
  const tone = (c1, c4, t1, t4) => { const f = (c, t) => c == null ? "neu" : c >= t ? "neg" : c <= -t ? "pos" : "neu", w = f(c4, t4), s = f(c1, t1); return w === "neu" ? s : s !== "neu" && s !== w ? "mix" : w; };
  /* x: {F fear reading, cc credit check, RG data/regime.json, rates [[name,text,kind]], infl [[…]] (regime.js ratesRead / inflationRead), live: {hy, sp, t}, spx: {dist200, from_high, last, date}, local: {name, dist, label Supportive/Mixed/Hostile, text, date}} */
  function market(x) {
    const F = x.F, cc = x.cc || {}, RG = x.RG || {}, sp = cc.spreads || {}, folds = [], fd = F ? (F.live && x.when ? x.when : DMY(F.date)) : "", M = F && F.market, U = x.spx || {};
    const wk = v => isN(v) ? `${sgn(v, 2)} point over 4 weeks` : "";
    if (F && isN(F.score)) {
      const r = [];
      if (isN(F.vix)) r.push(row("VIX", isN(F.vix_pct) ? `Above ${F.vix_pct}% of days in 10 years` : "Expected swings", num(F.vix), F.vix >= 30 ? "d" : F.vix_pct >= 80 ? "w" : "a", fd, "vix"));
      if (isN(F.vix_vix3m)) r.push(row("VIX against 3 months", "Above 1 means stress right now", num(F.vix_vix3m, 2), F.vix_vix3m > 1 ? "d" : F.vix_vix3m > .95 ? "a" : "s", fd, "vix3m"));
      if (isN(F.premium_score)) r.push(row("Reward for risk", "Variance risk premium, out of 10", num(F.premium_score), F.premium_score >= 6 ? "s" : F.premium_score > 4 ? "a" : "w", fd, "vrp"));
      const G = F.cnn_fear_greed; if (G && isN(G.score)) r.push(row("Fear and Greed", "CNN index, 0 fear to 100 greed", num(G.score, 0), G.score < 25 ? "w" : "a", DMY(G.date) || fd, null, "CNN Fear and Greed index. Extremes in either direction are a warning, so it is never green."));
      const k = F.fading_checks; if (k) r.push(row("Is fear really fading?", "Credit, new lows and trend agree", k.bear_state ? "No" : k.credit_easing && !k.new_low_5d ? "Yes" : "Not yet", k.bear_state ? "w" : k.credit_easing && !k.new_low_5d ? "s" : "a", fd, "fade_checks"));
      if (F.week && isN(F.week.score)) r.push(row("A week ago", String(F.week.phase_label || ""), num(F.week.score), F.week.score >= 6.5 ? "s" : F.week.score >= 4 ? "a" : "w", DMY(F.week.date), "fear_compare"));
      const T = { calm: "No market stress", early: "Fear has just begun", peak: "Fear is at a peak", fading: "Fear is fading, confirmed", fading_unconfirmed: "Fear is easing, not confirmed", after: "Calming after a stress episode" };
      folds.push({ id: "fear", n: "Fear", s: `${num(F.score)} / 10`, c: r.some(z => z.c === "d") || F.phase === "peak" ? "d" : F.phase === "early" ? "w" : F.score >= 6.5 ? "s" : F.score >= 4 ? "a" : "w", t: T[F.phase] || F.phase_label || "", rows: r, k: "w_fear", note: F.zone_txt || "" });
    }
    { const r = [], S = (k, n, key, t1, t4, lim) => { const s = sp[k]; if (!s || !isN(s.value)) return; const kd = tone(s.chg_1w, s.chg_4w, t1, t4), c = s.value >= lim ? "d" : kd === "neg" ? "w" : kd === "pos" && !(s.pct_3y >= 80) ? "s" : "a";
        r.push(row(n, k === "ccc" ? "Above 12% is serious stress" : isN(s.pct_3y) ? `Above ${s.pct_3y}% of the last 3 years` : "Extra interest over Treasuries", num(s.value, 2) + "%", c, s.est ? "live estimate" : DMY(s.date), key, ["Red when rising fast, green when falling, amber when steady or already high; purple from the stress limit.", wk(s.chg_4w) ? `Change: ${sgn(s.chg_1w, 2)} point in a week, ${wk(s.chg_4w)}.` : "", s.est && s.base ? `Estimate: FRED’s ${num(s.base.value, 2)}% of ${DMY(s.base.date)}, moved by the bond funds since.` : "", s.stale ? "Last published value." : "", s.age >= 3 ? `${s.age} days old.` : ""])); };
      S("ccc", "Weakest borrowers (CCC)", "ccc", .5, 1, 12); S("hy", "High-yield spread", "hy", .2, .4, 8); S("ig", "Solid companies’ spread", "ig", .05, .1, 4);
      const A = cc.hy_adj || cc.hy; if (A && isN(A.chg_4w)) { r.push(row("Risky bonds, 4 weeks", `Against Treasuries${isN(A.chg_1w) ? `; week ${sgn(A.chg_1w)}%` : ""}`, sgn(A.chg_4w) + "%", A.chg_4w <= -1 ? "w" : A.chg_4w >= 1 ? "s" : "a", DMY(cc.date), "fund_adj", `Green from +1% over 4 weeks, red from −1%.${cc.hy_adj ? "" : " Plain fund ratio: part of the move can come from interest rates."}`)); }
      const L = x.live; if (L && isN(L.hy)) r.push(row("Risky bonds, today", L.stale ? "Last session, against Treasuries" : "Live, against Treasuries", sgn(L.hy, 2) + "%", L.hy <= -.3 ? "w" : L.hy >= .3 ? "s" : "a", L.t || "", "live_cr"));
      const s1 = cc.spx && cc.spx.chg_1w, h1 = sp.hy && sp.hy.chg_1w; if (isN(s1) && isN(h1)) { const bad = s1 >= 1 && h1 >= .1; r.push(row("Stocks and credit", "Do they tell the same story?", bad ? "Conflict" : "Agree", bad ? "w" : "s", DMY(cc.date), "stk_cr", `S&P 500 ${sgn(s1)}% and high-yield spread ${sgn(h1, 2)} point over a week.`)); }
      if (r.length && !Object.values(sp).some(s => s && isN(s.value))) { const c = r[0].c; folds.push({ id: "credit", n: "Credit", s: c === "w" ? "Worsening" : "Steady", c: c === "w" ? "w" : "a", t: "From bond funds only, no spreads", rows: r, k: "w_credit" }); }
      else if (r.length) { const w = r.filter(z => z.c === "w").length, d = r.filter(z => z.c === "d"), only = d.length === 1 && d[0].n.startsWith("Weakest") && !w;
        folds.push({ id: "credit", n: "Credit", s: d.length ? only ? "Weak tail" : "Stress" : w ? "Worsening" : r.filter(z => z.c === "s").length > r.length / 2 ? "Healthy" : "Stable", c: d.length ? "d" : w ? "w" : r.filter(z => z.c === "s").length > r.length / 2 ? "s" : "a", t: only ? "Calm for most, stress for the weakest" : d.length ? "Lenders are worried" : w ? "Lenders ask for more" : "Lenders are calm", rows: r, k: "w_credit" }); }
      else if (cc.hidden) folds.push({ id: "credit", n: "Credit", s: "Too old", c: "n", t: "Last values are over 7 days old", rows: [], html: `<p>Hidden: ${esc(cc.hidden.join(", "))}.</p>` }); }
    { const r = [], ud = DMY(U.date) || fd, bear = M && M.bear_state;
      if (isN(U.dist200)) r.push(row("Against 200-day average", isN(U.last) ? `S&P 500 at ${Math.round(U.last).toLocaleString("en-US")}` : "S&P 500", sgn(U.dist200) + "%", U.dist200 < 0 ? "w" : U.dist200 < 3 ? "a" : "s", ud, "ma200"));
      else if (M) r.push(row("Against 200-day average", "S&P 500", M.above_200d ? "Above" : "Below", M.above_200d ? "s" : "w", ud, "ma200"));
      if (isN(U.from_high)) r.push(row("Below the 1-year high", "−15% near bear market, −20% bear", sgn(U.from_high) + "%", U.from_high <= -15 || bear ? "d" : U.from_high <= -10 ? "w" : U.from_high <= -5 ? "a" : "s", ud, null, "Distance of the S&P 500 from its highest close of the last year. A fall of 20% is the usual definition of a bear market; this turns purple from 15%."));
      if (M && isN(M.ret_24m)) r.push(row("Over 2 years", "S&P 500", sgn(M.ret_24m) + "%", M.ret_24m < 0 ? bear ? "d" : "w" : M.ret_24m < 5 ? "a" : "s", ud, "w_regime"));
      const Z = x.local, lc = Z && ({ Supportive: "s", Mixed: "a", Hostile: "w" })[Z.label];
      if (Z && Z.label) r.push(row("Market of this asset", isN(Z.dist) ? `${sgn(Z.dist)}% to its 200-day average` : "Against its averages", Z.label, lc || "n", Z.date || ud, "w_regime", [`${Z.name}.`, Z.text]));
      if (r.length && !isN(U.dist200) && !M) folds.push({ id: "trend", n: "Trend", s: Z.label, c: lc || "n", t: "The market of this asset", rows: r, k: "w_regime" });
      else if (r.length) { const c = worst(r.slice(0, 2)), up = isN(U.dist200) ? U.dist200 >= 0 : M && M.above_200d;
        folds.push({ id: "trend", n: "Trend", s: c === "d" ? bear || U.from_high <= -20 ? "Bear market" : "Near bear" : up ? "Uptrend" : "Below average", c: c === "d" ? "d" : up ? "s" : "w", t: up ? "S&P 500 above its 200-day average" : "S&P 500 under its 200-day average", rows: r, k: "w_regime" }); } }
    { const R = RG.rates || {}, kd = n => { const l = (x.rates || []).find(z => z[0].startsWith(n)); return l ? KIND[l[2]] || "a" : "a"; }, r = [], ch = v => isN(v.chg_1w) ? `${sgn(v.chg_1w, 2)} point in a week` : "";
      if (R.y10) { const v = R.y10, k = isN(v.chg_1w) && v.chg_1w >= .15 || isN(v.chg_4w) && v.chg_4w >= .25 ? "w" : isN(v.chg_4w) && v.chg_4w <= -.25 ? "s" : "a"; r.push(row("US 10-year", ch(v), num(isN(x.y10live) ? x.y10live : v.value, 2) + "%", k, isN(x.y10live) ? "live" : DMY(v.date), "ust10")); }
      if (R.y2) r.push(row("US 2-year", ch(R.y2), num(R.y2.value, 2) + "%", kd("2-year"), DMY(R.y2.date), "us2y"));
      if (R.real10) r.push(row("US 10-year after inflation", "Above 2% is a brake for stocks", num(R.real10.value, 2) + "%", kd("10-year real"), DMY(R.real10.date), "real10"));
      if (r.length) { const c = worst(r), hi = R.real10 && R.real10.value >= 2, up = r[0].c === "w"; folds.push({ id: "rates", n: "Interest rates", s: hi && up ? "High, rising" : hi ? "High" : c === "w" ? "Rising" : c === "s" ? "Falling" : "Steady", c, t: c === "w" ? "They weigh on what stocks are worth" : "No strong pressure on stocks", rows: r }); } }
    { const I = RG.inflation || {}, r = [["cpce", "Core PCE", "The one the Fed follows"], ["pce", "PCE", "All prices"], ["ccpi", "Core CPI", "Without food and energy"], ["cpi", "CPI", "All consumer prices"], ["ppi", "Producer prices", "What companies charge each other"]].filter(z => I[z[0]]).map(([k, n, t]) => { const v = I[k], hot = k === "ppi" ? 4 : 3.5, cool = k === "ppi" ? 2 : 2.5, p = v.ann3m;
        return row(n, isN(p) ? `Last 3 months: ${sgn(p)}% a year` : t, isN(v.yoy) ? num(v.yoy) + "%" : "No data", !isN(p) ? "n" : p >= hot ? "w" : p <= cool ? "s" : "a", v.month || x.regime_date || "", k, `${t}. The value is the change over a year; the colour follows the last 3 months at a yearly pace (red from ${hot}%, green under ${cool}%).`); });
      if (r.length) { const w = r.filter(z => z.c === "w").length, s = r.filter(z => z.c === "s").length; folds.push({ id: "infl", n: "Inflation", s: w >= 3 ? "Running hot" : s >= 3 ? "Cooling" : "Mixed", c: w >= 3 ? "w" : s >= 3 ? "s" : "a", t: `Last 3 months: ${w} of ${r.length} run hot`, rows: r, k: "inf_trend" }); } }
    { const C = { ...(RG.recession || {}) }, R = RG.rates || {}, X = (RG.stress || {}).us, r = [], now = Date.parse(RG.updated || "");
      for (const k of ["t10y3m", "sahm", "prob"]) if (C[k] && now - Date.parse(C[k].date) > (k === "t10y3m" ? 15 : 150) * 864e5) C[k] = null;   /* too old: left out, not shown as current */
      if (C.t10y3m && isN(C.t10y3m.value)) r.push(row("10-year minus 3-month", "Below 0 has come before recessions", sgn(C.t10y3m.value, 2), C.t10y3m.value < 0 ? "d" : C.t10y3m.value < .25 ? "a" : "s", DMY(C.t10y3m.date), "t10y3m"));
      else if (R.y10 && R.y2) { const s = R.y10.value - R.y2.value; r.push(row("10-year minus 2-year", "Below 0 has come before recessions", sgn(s, 2), s < 0 ? "d" : s < .25 ? "a" : "s", DMY(R.y10.date), "curve")); }
      if (C.sahm && isN(C.sahm.value)) r.push(row("Sahm rule", "0.50 signals a recession", num(C.sahm.value, 2), C.sahm.value >= .5 ? "d" : C.sahm.value >= .3 ? "w" : C.sahm.value >= .2 ? "a" : "s", C.sahm.month || DMY(C.sahm.date), "sahm"));
      if (C.prob && isN(C.prob.value)) r.push(row("Recession probability", "From jobs, income, output, sales", num(C.prob.value) + "%", C.prob.value >= 50 ? "d" : C.prob.value >= 20 ? "w" : C.prob.value >= 10 ? "a" : "s", C.prob.month || DMY(C.prob.date), "recprob"));
      if (X && isN(X.value)) r.push(row("Financial stress", "US index, 0 is normal", num(X.value, 2), X.pct >= 90 ? "d" : X.pct >= 80 ? "w" : X.pct >= 60 ? "a" : "s", DMY(X.date), "stlfsi", isN(X.pct) ? `Higher than ${X.pct}% of readings since ${String(X.since || "").slice(0, 4)}.` : ""));
      if (r.length) { const c = worst(r), n = r.filter(z => z.c === "d").length; folds.push({ id: "recession", n: "Recession watch", s: n ? `${n} signal${n > 1 ? "s" : ""}` : c === "w" ? "Getting closer" : c === "a" ? "Watch" : "No signal", c, t: `${r.length} classic signs, checked together`, rows: r }); } }
    { const E = RG.eu || {}, er = E.rates || {}, ei = E.inflation || {}, X = (RG.stress || {}).ea, r = [];
      if (ei.hicp && isN(ei.hicp.yoy)) r.push(row("Inflation", "Above 3% is pressure on the ECB", num(ei.hicp.yoy) + "%", ei.hicp.yoy >= 3 ? "w" : ei.hicp.yoy <= 2.2 ? "s" : "a", ei.hicp.month || x.regime_date || "", "hicp"));
      if (ei.chicp && isN(ei.chicp.yoy)) r.push(row("Core inflation", isN(ei.chicp.prev_yoy) ? `${num(ei.chicp.prev_yoy)}% the month before` : "Without food and energy", num(ei.chicp.yoy) + "%", ei.chicp.yoy >= 3 ? "w" : ei.chicp.yoy <= 2.2 ? "s" : "a", ei.chicp.month || x.regime_date || "", "chicp"));
      if (er.dfr) r.push(row("ECB deposit rate", !er.dfr.chg_4w ? "Unchanged over 4 weeks" : wk(er.dfr.chg_4w), num(er.dfr.value, 2) + "%", er.dfr.chg_4w > 0 ? "w" : er.dfr.chg_4w < 0 ? "s" : "a", DMY(er.dfr.date), "eu_dfr"));
      if (er.y10) r.push(row("10-year yield", wk(er.y10.chg_4w), num(er.y10.value, 2) + "%", er.y10.chg_4w >= .25 ? "w" : er.y10.chg_4w <= -.25 ? "s" : "a", DMY(er.y10.date), "eu10"));
      if (X && isN(X.value)) r.push(row("Financial stress", "ECB index, 0 to 1", num(X.value, 2), X.pct >= 90 ? "d" : X.pct >= 80 ? "w" : X.pct >= 60 ? "a" : "s", DMY(X.date), "ciss"));
      if (r.length) { const c = worst(r); folds.push({ id: "euro", n: "Euro area", s: c === "d" ? "Stress" : r[0].c === "w" ? "Prices high" : c === "w" ? "Under pressure" : c === "s" ? "Calm" : "Mixed", c, t: er.dfr && !er.dfr.chg_4w ? "ECB rate unchanged over 4 weeks" : "Rates, prices and stress", rows: r, k: "eu_area" }); } }
    if (!folds.length) return null;
    /* one word for the whole market: danger first, then the same rule as before (fear, credit, trend) */
    const by = i => folds.find(f => f.id === i) || {}, bad = F && F.score <= 4.5 || by("credit").c === "w" || by("trend").c === "w", good = F && F.score >= 6.5 && by("credit").c !== "a" && by("trend").c === "s";
    const danger = ["fear", "trend", "recession"].some(i => by(i).c === "d") || by("credit").s === "Stress";
    return { id: "market", t: "Market backdrop", s: "The whole market, in no score", chip: danger ? "Danger" : bad && good ? "Mixed" : bad ? "Stress" : good ? "Calm" : "Mixed", c: danger ? "d" : bad && good ? "a" : bad ? "w" : good ? "s" : "a", rows: [], folds, k: "p_regime" };
  }

  /* ---------- bitcoin ---------- */
  /* x: {B: btcCycle(), flows: onchainFlows(btc), eflows: onchainFlows(eth), eth: btcCycle(eth), fng_date, funding_date, when: live time} */
  const BC = { "Euphoria warning": "d", "Capitulation": "d", "Stress": "d", "Defensive (downtrend)": "w", "Early high-risk setup": "a", "Confirmed recovery": "s", "Bull expansion": "s", "Neutral": "a" };
  function bitcoin(x) {
    const B = x.B, n = B && B.n; if (!n) return null; const D = x.when || DMY(B.date), rows = [], more = [];
    rows.push(row("Below its record high", `Record ${price(n.ath, "USD")}`, sgn(n.dd) + "%", n.dd <= -40 ? "d" : n.dd <= -20 ? "w" : n.dd <= -10 ? "a" : "s", D, "ddath"));
    rows.push(row("Against 200-day average", `Average ${price(n.ma200, "USD")}`, sgn((B.price / n.ma200 - 1) * 100) + "%", B.price >= n.ma200 ? "s" : "w", D, "ma200"));
    rows.push(row("Last 30 days", n.mom90 > 0 ? "90-day momentum is up" : "90-day momentum is down", sgn(n.ret30 * 100) + "%", n.mom90 > 0 ? "s" : "w", D, "mom90"));
    if (isN(n.mvrv)) rows.push(row("Price ÷ holders’ cost", "Under 1, holders lose on average", num(n.mvrv, 3), n.mvrv < 1 || n.mvrvP <= .1 ? "s" : n.mvrvP >= .9 ? "d" : "a", D, "mvrv", `Average cost of all coins ${price(B.price / n.mvrv, "USD")}. Higher than ${Math.round(n.mvrvP * 100)}% of history. Past bottoms came under 1, but often weeks or months after it was first reached.`));
    if (isN(n.mvrv7)) rows.push(row("Same, 7-day average", "A week at a time, less noise", num(n.mvrv7, 3), n.mvrv7 < 1 ? "s" : n.mvrvP >= .9 ? "d" : "a", D, "mvrv", "Average of the last 7 daily values. Shown only: the cycle state reads the daily value."));
    more.push(row("Swings, 30 days", `Higher than ${Math.round(n.volP * 100)}% of the last year`, num(n.vol, 0) + "%", n.volP >= .8 ? "w" : "a", D, "vol30"));
    if (isN(n.fng)) more.push(row("Crypto Fear and Greed", "0 is extreme fear", num(n.fng, 0), n.fng >= 80 ? "w" : "a", DMY(x.fng_date) || D, "cfng"));
    if (isN(n.funding)) more.push(row("Cost of leverage", n.funding > 30 ? "Crowded bets on a rise" : n.funding < 0 ? "Bettors on a fall pay" : "A year: no excess", sgn(n.funding) + "%", n.funding > 30 ? "w" : n.funding < 0 ? "s" : "a", DMY(x.funding_date) || D, "btc_ffng"));
    const f = x.flows && x.flows.n, fd = x.flows ? DMY(x.flows.date) : "";
    /* own7 / own30: exchanges moved coins between their own wallets, so the change says nothing about buying (amber, with a warning) */
    const ow = v => isN(v) ? `Exchanges reorganised their own wallets: ${num(v)}% of the coins they hold changed label without a matching move in or out. The change is then no sign of buying or selling, and the average cost of all coins is less exact, because moved coins are counted again at the price of the day.` : "";
    if (f && isN(f.net_pct)) more.push(row(f.net_pct < 0 ? "Coins leaving, 7 days" : "Coins arriving, 7 days", isN(f.own7) ? "Exchanges’ own moves: unclear" : f.net_pct < 0 ? "Left exchanges: less to sell" : "On exchanges: more to sell", sgn(f.net_pct) + "%", isN(f.own7) ? "a" : f.net_rank >= .9 ? "w" : f.net_rank <= .1 ? "s" : "a", fd, "oc_exflow", ["Share of the coins held on exchanges. Colour only when unusual against the last 3 years.", ow(f.own7)]));
    if (f && isN(f.bal30)) more.push(row("On exchanges, 30 days", isN(f.own30) ? "Exchanges’ own moves: unclear" : f.bal30 < 0 ? "Falling: less supply to sell" : "Rising: more supply to sell", sgn(f.bal30) + "%", isN(f.own30) ? "a" : f.bal30 <= -2 ? "s" : f.bal30 >= 2 ? "w" : "a", fd, "oc_exbal", ow(f.own30)));
    if (f && isN(f.stable30)) more.push(row("Stablecoins, 30 days", "Money waiting in crypto", sgn(f.stable30) + "%", f.stable30 <= -2 ? "w" : "a", DMY(x.flows.stables_date) || fd, "oc_stable"));
    if (x.eth) more.push(row("Ether", "Cycle state", x.eth.state.replace(" (downtrend)", "").replace(" high-risk setup", " setup"), BC[x.eth.state] || "a", DMY(x.eth.date), "btc_state"));
    return { id: "btc", t: "Bitcoin cycle", s: `${price(B.price, "USD")}, ${D}`, chip: B.state.replace(" (downtrend)", "").replace(" high-risk setup", " setup"), c: BC[B.state] || "a", rows, k: "p_btc",
      folds: [{ id: "more", n: "More bitcoin data", s: `${more.length} lines`, c: "n", t: "Swings, mood, coins, ether", rows: more, note: B.note }, ...(x.folds || [])] };
  }

  /* ---------- Minervini (28 Nov 2026) and Aurelion (4 Dec 2026) checks as folds; keys tt_* and au_* of the glossary ----------
     T: {ma: {p, s50, s150, s200}, blocks: [[name, ok]], rules: [[name, ok]], slope: {m1, m5}, fall, aL, bH, rsW, X: {rsHigh, rsLead, ext, extPct, max1d, upVol, upDay, dry,
     turn, turnEur, sector: {n, w}}, full: {passed, total, ratio, notMeasured, read}, verdict: [text]} · o: {date, cur, market, dir: {label, note}} */
  function minervini(T, o) {
    if (!T) return []; o = o || {}; const X = T.X || {}, M = T.ma || {}, R = T.rules, sl = T.slope || {}, D = o.date || "", mk = (k, n, t, ok, v, x) => row(n, t, v, ok == null ? "n" : ok ? "s" : "w", D, k, x), cmp = (a, b) => a != null && b != null ? (a > b ? ">" : "<") : "?";
    const B = [mk("tt_stack", "Averages in order", "Price, 50, 150 and 200-day", T.blocks[0][1], T.blocks[0][1] ? "Yes" : "No", `Price ${cmp(M.p, M.s50)} 50-day ${cmp(M.s50, M.s150)} 150-day ${cmp(M.s150, M.s200)} 200-day (wanted: price > 50 > 150 > 200).`),
      mk("tt_rising", "200-day average rising", "Change over one month", T.blocks[1][1], sl.m1 != null ? sgn(sl.m1) + "%" : "No data", `${sl.m5 != null ? `${sgn(sl.m5)}% over 5 months; 4 to 5 months of rise preferred.` : ""}${T.fall ? " A falling 200-day average disqualifies the stock on its own." : ""}`),
      mk("tt_low", "Above its 52-week low", "At least 25%", R[5][1], T.aL != null ? "+" + T.aL.toFixed(0) + "%" : "No data"), mk("tt_high", "Below its 52-week high", "At most 25%", R[6][1], T.bH != null ? "−" + T.bH.toFixed(0) + "%" : "No data"),
      mk("tt_rs", "Relative strength", "Points against its market, 1 year", R[7][1], T.rsW != null ? sgn(T.rsW) : "No data", `Weighted return (40% on 3 months, 20% each on 6, 9 and 12 months) against ${o.market || "the market"}; stands in for his ranking of 70 or more.`)];
    if (X.rsHigh != null) B.push(mk("tt_rsline", "Strength line at its high", "Stock ÷ market, over a year", X.rsHigh, X.rsHigh ? "Yes" : "No", X.rsLead ? "Before the price itself: the leadership sign he looks for." : ""));
    if (X.ext != null) B.push(mk("tt_ext", "Close to its 50-day average", "0 to 4 daily ranges above it", X.extPct >= 0 && X.ext <= 4, sgn(X.extPct) + "%", `${X.ext.toFixed(1)} times the daily range from the 50-day average.`));
    if (X.max1d != null) B.push(mk("tt_spike", "No one-day jump", "Largest daily gain, last month", X.max1d < 10, sgn(X.max1d) + "%", "Jumps of 10% or more tended to lag afterwards (Bali and others, 2011)."));
    if (X.upVol != null || X.dry != null) { const u = X.upVol != null && X.upVol >= 1.4; B.push(mk("tt_vol", "Volume support", u ? "Last rising day, against 50 days" : "10 days against 50 days", u || X.dry != null && X.dry < .75, (u || X.dry == null ? X.upVol.toFixed(1) : X.dry.toFixed(2)) + "×",
      [X.upVol != null ? `Last rising day ${DMY(X.upDay)} on ${X.upVol.toFixed(1)} times the 50-day volume.` : "", X.dry != null ? `10-day volume ${X.dry.toFixed(2)} times the 50-day.` : "", "Passes from 1.4 times on a rising day, or under 0.75 when volume dries up."])); }
    if (X.turn != null) B.push(mk("tt_liq", "Enough trading", "At least €1 million a day", X.turnEur != null ? X.turnEur >= 1e6 : null, X.turnEur != null ? big(X.turnEur, "EUR") : big(X.turn, o.cur)));
    if (X.sector) B.push(mk("tt_sector", "Leading sector", "Points against the market", X.sector.w >= 0, sgn(X.sector.w), `${X.sector.n} against ${o.market || "the market"}, same weighting.`));
    const P = T.stop; if (P && isN(P.pct)) B.push(row("Stop-loss guide", P.over ? "Beyond his 10% maximum loss" : `${num(P.pct)}% below the price`, money(P.level, o.cur), P.over ? "w" : "n", D, "tt_stop", P.over ? `Twice the average daily range is ${num(P.pct)}%: too wide for his rules unless the price calms down.`
      : `Twice the 20-day average daily range, inside his 10% maximum.${isN(P.size) ? ` His rule of 1.25% at risk per position gives at most ${num(Math.floor(P.size + 1e-9), 0)}% of the portfolio, assuming the stop fills at its level; a gap can lose more.` : ""}`));
    const Z = o.dir; if (Z && Z.label) B.push(row("Direction", "Trend, momentum and timing", Z.label.split(" ").slice(0, 2).join(" "), /^Long/.test(Z.label) ? "s" : /^Short setups|risky/.test(Z.label) ? "w" : "a", D, "w_dir", Z.label + ": " + Z.note));
    const f = T.full; return [{ id: "tt", n: "Minervini check", s: `${f.passed} of ${f.total}`, c: f.ratio >= .85 ? "s" : f.ratio >= .6 ? "a" : "w", t: /^Meets|^Template met/.test(T.verdict[0].replace(/^[^A-Za-z]+/, "")) ? "Trend template met" : /^Partial/.test(T.verdict[0].replace(/^[^A-Za-z]+/, "")) ? "Trend template partly met" : "Trend template not met", rows: B,
      note: `${T.verdict[0].replace(/^[^A-Za-z]+/, "")} ${f.notMeasured ? `${f.notMeasured} point${f.notMeasured > 1 ? "s" : ""} not measured, left out of the count. ` : ""}${f.read || ""}`.trim() }];
  }
  const AUN = { au_self: ["Funds itself", "Cash flow and balance sheet"], au_roic: ["Return on capital", "At least 12%"], au_conv: ["Profit becomes cash", "At least 90%"], au_fcfy: ["Free cash flow yield", "At least 6%"], au_growth: ["Sales growth", "At least 5%, one bad year at most"],
    au_expect: ["Low expectations", "2 points under past growth"], au_recov: ["Recovery visible", "Two of three signs"], au_hurdle: ["+150% in 5 years needs", "Cash per share growth a year"] };
  /* the two checks in one word for a tile (26 Dec 2026): Minervini = the full check, points met of those measured (11), never the 5 template blocks; Aurelion = points met of 7, or why it
     does not apply (its method is for non-financial companies of $0.25 to 15 bn). T, A = trend_template and aurelion as a run saves them. Copy: checks_read in scripts/weekly_review.py */
  const auWord = na => { const m = /\$([\d.]+) bn, outside/.exec(na || ""); return /^banks/.test(na || "") ? "Financial" : m ? +m[1] >= 1 ? "Too big" : "Too small" : "No data"; };
  const checks = (T, A) => { const f = T && T.full_total ? T.full_passed / T.full_total : null; return [
    { n: "Minervini", v: f == null ? "No data" : `${T.full_passed}/${T.full_total}`, c: f == null ? "n" : f >= .85 ? "s" : f >= .6 ? "a" : "w" },
    { n: "Aurelion", v: !A ? "No data" : A.na ? auWord(A.na) : `${A.met}/${A.total}`, c: !A || A.na ? "n" : A.met >= 6 ? "s" : A.met >= 4 ? "a" : "w" }]; };
  function aurelion(A, D) {
    if (!A) return []; if (A.na) return [{ id: "au", n: "Aurelion check", s: auWord(A.na), c: "n", t: "Not made for this company", rows: [], html: `<p>Not applicable: ${esc(A.na)}.</p>` }];
    const r = x => { const N = AUN[x.k] || [x.label, ""]; return row(N[0], N[1], String(x.value).replace(/\/yr.*$| EBITDA$/, "").replace(/^-/, "−").replace("∅", "No data"), x.pass == null ? "n" : x.pass ? "s" : "w", D, x.k, x.detail); };
    return [{ id: "au", n: "Aurelion check", s: `${A.met} of ${A.total}`, c: A.tone === "good" ? "s" : A.tone === "warn" ? "a" : "w", t: A.stage.split(/[:,]/)[0].replace(/\s*·\s*/, ", "), rows: [...A.rows.map(r), ...(A.hurdle ? [r(A.hurdle)] : [])],
      note: `${A.stage}. Inspired by Aurelion Research’s published approach; the limits are ours.${A.cyclical ? " Cyclical: cash flow averaged over 5 years." : ""}` }];
  }

  /* ---------- scores ---------- */
  /* x: {groups: [{k, n, s score, sub, rows, note}], checks: folds of minervini() and aurelion(), gates: fold of the screening gates, stock, title, s} : tiles, then the opened groups.
     The two checks have their own tile (26 Dec 2026, owner's request), before the market group, and the gates the last one: points met, never a score out of 10; a stock always shows the three */
  const scores = x => { const C = Object.fromEntries((x.checks || []).map(f => [f.id, f])), none = (id, n) => ({ id, n, s: "No data", c: "n", t: "Not enough data for this check", rows: [] });
    const tile = f => { const m = /^(\d+) of (\d+)$/.exec(f.s); return { k: f.id, n: f.id === "gates" ? "Gates" : f.n.replace(" check", ""), s: null, alt: m ? `${m[1]}/${m[2]}` : f.s, bar: m && +m[2] ? m[1] / m[2] * 10 : 0, c: f.c, sub: f.t, rows: f.rows, html: f.html, note: [f.note, "In neither method and in no score."].filter(Boolean).join(" ") }; };
    const T = [C.tt || x.stock && none("tt", "Minervini check"), C.au || x.stock && none("au", "Aurelion check")].filter(Boolean).map(tile), Z = [x.gates || x.stock && none("gates", "Screening gates")].filter(Boolean).map(tile);
    const G = x.groups, i = G.findIndex(g => g.k === "mkt"), at = i < 0 ? G.length : i; return { id: "scores", t: x.title || "Scores out of 10", s: x.s || "", tiles: [...G.slice(0, at), ...T, ...G.slice(at), ...Z], rows: [], folds: [] }; };

  /* ---------- drawing ---------- */
  const INFO = '<svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke-width="1.4" aria-hidden="true"><circle cx="8.5" cy="8.5" r="7.3"/><path d="M8.5 7.6v4.2M8.5 5v.3" stroke-linecap="round"/></svg>';
  const PM = open => `<svg class="v-pm" viewBox="0 0 22 22" fill="none" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="11"/><path d="${open ? "M6.5 11h9" : "M11 6.5v9M6.5 11h9"}"/></svg>`;
  function create(root, o) {
    o = o || {}; const KEY = "sg_view_" + (o.ns || "page"), D = root.ownerDocument, OPEN = o.open || ["both", "scores"], shut = c => !OPEN.includes(c.id);   /* (26 Dec 2026, owner's request) both methods and the score tiles open at first, every other card closed; o.open = another list, for a small page whose cards are already behind a tap (StockGlass Lite) */
     let G = o.gloss || {}, st = {}, info = null, cards = {}, order = [];
    try { st = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { st = {}; }
    if (st.ver !== 2) { for (const k of Object.keys(st)) if (/^(card|rows)\./.test(k)) delete st[k]; st.ver = 2; }   /* choices made under the older opening state are forgotten once */
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private window: not remembered */ } };
    root.classList.add("v"); root.innerHTML = '<div class="v-top"></div><div class="v-l"></div><div class="v-r"><div class="v-m"></div><div class="v-e"></div></div>';
    const [top, left, right] = root.children, [mid, end] = right.children, NEWS = /^news\./, ses = {}, box = id => NEWS.test(id) ? ses : st, isOpen = (id, def) => id in box(id) ? !!box(id)[id] : def;   /* inside News everything shows on every visit: its folds are not remembered, its card is */
    const explain = r => { const g = r.k && G[r.k], own = [].concat(r.x || []).filter(Boolean), cap = t => { t = String(t).replace(/^(?:higher|lower)\s*=\s*/i, ""); return t.charAt(0).toUpperCase() + t.slice(1); };
      return [...(g ? [esc(g.w)] : []), ...own.map(esc), ...(g && g.hi ? [`<b>Higher:</b> ${esc(cap(g.hi))}`] : []), ...(g && g.lo ? [`<b>Lower:</b> ${esc(cap(g.lo))}`] : []), ...(g && g.lv ? [`<b>Levels to know:</b> ${esc(g.lv)}`] : []), ...(!g && !own.length ? [esc(r.t)] : []), ...(r.w ? [`<span class="w">Measured: ${esc(r.w)}</span>`] : [])].map(t => `<p>${t}</p>`).join(""); };
    const drawRow = (r, id) => { const on = info === id, v = r.u ? `<a href="${esc(r.u)}" target="_blank" rel="noopener">${esc(r.v)}</a>` : esc(r.v);
      return `<div class="v-r_"${r.k ? ` data-k="${esc(r.k)}"` : ""}><div class="a"><span class="n">${esc(r.n)}</span><button class="v-i" data-i="${esc(id)}" aria-expanded="${on}" aria-label="Explain ${esc(r.n)}">${INFO}</button><span class="m c${r.c}"${MARK[r.c] ? ` role="img" aria-label="${SAY[r.c]}"` : ' aria-hidden="true"'}>${r.h ? HOLLOW[r.c] || "" : r.c === "d" ? MARK.d : ""}</span><span class="v_ c${r.c}">${v}</span></div><div class="b"><span>${esc(r.t)}</span><span>${esc(r.d)}</span></div>${r.p ? `<div class="p">${r.p.map(([l, z]) => `<span>${l ? `${esc(l)} <b>${esc(z)}</b>` : ""}</span>`).join("")}</div>` : ""}${on ? `<div class="v-x">${explain(r)}</div>` : ""}</div>`; };
    /* the indexes of one title: thin lines between them */
    const drawRows = (rows, id) => (rows || []).length ? `<div class="v-rg">${rows.map((r, i) => drawRow(r, id + "." + (r.k || i) + i)).join("")}</div>` : "";
    /* four tiles like a watchlist card: label and value; the tapped one opens its line, date and explanation under its pair */
    const drawGrid = (rows, id) => { let h = ""; for (let i = 0; i < rows.length; i += 2) { const R = rows.slice(i, i + 2).map((r, j) => ({ r, k: id + "." + (r.k || i + j) + (i + j) })), o2 = R.find(x => x.k === info);
      h += `<div class="v-mg">${R.map(({ r, k }) => `<button data-i="${esc(k)}" aria-expanded="${info === k}" aria-label="${esc(r.n)}: ${esc(r.v)}${r.q ? `, ${esc(r.q)}` : ""}${SAY[r.c] ? `, ${SAY[r.c]}` : ""}. Explain"><span class="l">${esc(r.g || r.n)}${INFO}</span><b class="c${r.c}${String(r.v).length > 13 ? " lg" : ""}">${esc(r.v)}</b>${r.q ? `<span class="q">${esc(r.q)}</span>` : ""}</button>`).join("")}</div>${o2 ? `<div class="v-tp"><p class="v-ti">${esc(o2.r.t)}, ${esc(o2.r.d)}</p><div class="v-x v-xg">${explain(o2.r)}</div></div>` : ""}`; }
      return `<div class="v-ta">${h}</div>`; };
    const drawFold = (f, id) => { const k = id + "." + f.id, open = isOpen(k, !!f.op);
      return `<div class="v-g"><button class="v-f" data-o="${esc(k)}" data-def="${f.op ? 1 : 0}" aria-expanded="${open}"><span class="a"><b>${esc(f.n)}</b><span class="s c${f.c}">${esc(f.s)}</span>${PM(open)}</span><span class="t"><span>${esc(f.t)}</span><span class="v-q" aria-hidden="true">${(f.rows || []).filter(r => MARK[r.c]).map(r => `<i class="b${r.c}"></i>`).join("")}</span></span></button>${open ? `<div>${drawRows(f.rows, k)}${f.html ? `<div class="v-t">${f.html}</div>` : ""}${f.note ? `<p class="v-p">${esc(f.note)}</p>` : ""}</div>` : ""}</div>`; };
    /* tabs (23 Dec 2026): a tap opens one group under its row of names, a second tap closes it, another name replaces it */
    const TABN = { "Safety checks": "Safety", "Business quality": "Quality", "Four scenarios": "Scenarios", "What would change it": "Limits", "Gaps and notes": "Notes", "Price calculation": "Price", "What the company says": "Company", "Outlook, last reports": "Outlook", "Reports filed": "Reports", "What it means": "Meaning", "Recent news": "News", "Coming up": "Ahead",
      "Open stories": "Stories", "Sector and market": "Sector", "Dates ahead": "Dates", "The business": "Business", "Technical analysis": "Technical", "Technical signals": "Signals", "Next 2 to 12 weeks": "Weeks ahead", "Main risks": "Risks", "Notes of this run": "Notes", "Minervini check": "Minervini", "Aurelion check": "Aurelion", "Other funds, same index": "Peers", "Fund checks": "Checks", "Screening gates": "Gates", "Interest rates": "Rates", "Recession watch": "Recession", "More bitcoin data": "More data" };
    const tabOf = (c, L) => L.some(f => f.id === st["tab." + c.id]) ? st["tab." + c.id] : "";   /* all closed at first */
    const tabs = (c, L) => { const on = tabOf(c, L), n = L.length, w = c.tiles ? 2 : n <= 4 ? n : 3; let h = "";
      for (let i = 0; i < n; i += w) { const R = L.slice(i, i + w), f = R.find(f => f.id === on); h += c.tiles ? `<div class="v-tg">${R.map(f => { const v = f.bar != null ? f.bar : parseFloat(f.s); return `<button data-t="${esc(f.id)}" aria-expanded="${f.id === on}"><span class="a"><span>${esc(SHORT[f.n] || f.n)}</span><b class="c${f.c}${/^[A-Z][a-z ]{4,}/.test(f.s) ? " wd" : ""}">${esc(f.s)}</b></span><span class="u"><i class="b${f.c}" style="width:${v > 0 ? Math.max(2, v * 10) : 0}%"></i></span></button>`; }).join("")}</div>` : `<div class="v-tb" style="--cols:${w}">${R.map(f => `<button data-t="${esc(f.id)}" aria-expanded="${f.id === on}" class="u${f.c || "n"}"><span>${esc(TABN[f.n] || SHORT[f.n] || f.n)}</span><b class="${f.s ? "c" + (f.c || "n") : "cl"}">${esc(f.s || "Read")}</b></button>`).join("")}</div>`;
        if (f) h += `<div class="v-tp">${f.t ? `<p class="v-ti">${esc(f.t)}</p>` : ""}${drawRows(f.rows, c.id + "." + f.id)}${f.html ? `<div class="v-t">${f.html}</div>` : ""}${f.note ? `<p class="v-p">${esc(f.note)}</p>` : ""}</div>`; }
      return `<div class="v-ta">${h}</div>`; };
    const scoreTabs = c => c.tiles.map(t => ({ id: t.k, n: t.n, s: isN(t.s) ? num(t.s) : t.alt || "∅", c: t.c || band(t.s), t: t.sub, rows: t.rows, html: t.html, bar: t.bar, note: t.note }));
    function draw(c) {
      const open = isOpen("card." + c.id, !shut(c)), on = "card." + c.id;
      let h = `<button class="v-h" data-o="${on}" data-def="${shut(c) ? 0 : 1}" aria-expanded="${open}"><h2>${esc(c.t)}${c.s ? `<small>${esc(c.s)}</small>` : ""}</h2>${c.chip ? `<span class="v-chip b${c.c}">${esc(c.chip)}</span>` : ""}${PM(open)}</button>`;
      if (!open) return c.head ? `<div class="v-j v-jd">${h}</div>` : h;
      const own = !c.grid && (c.rows || []).length > 0, join = c.head ? "v-j v-jd" : own ? "v-j" : "";   /* the title and what stands directly under it */
      if (c.head) { const l = !!st["limits"]; h += `<div class="v-dc">${c.head.replace("{limits}", l).replace("{limword}", l ? "Close" : "Change").replace("{limhid}", l ? "" : "hidden")}</div>`; }
      if (c.head) { const o2 = isOpen("rows." + c.id, false); h = `<div class="${join}">${h}</div>${own ? `<div class="v-j v-kf"><button class="v-h" data-o="rows.${c.id}" data-def="0" aria-expanded="${o2}"><h2>Key figures<small>Return, growth, price and size</small></h2>${PM(o2)}</button>${o2 ? drawRows(c.rows, c.id) : ""}</div>` : ""}`; } else if (own) h = `<div class="${join}">${h}${drawRows(c.rows, c.id)}</div>`;
      if (c.grid) h += drawGrid(c.rows, c.id);
      if (c.tiles) h += tabs(c, scoreTabs(c)) + `<div class="v-lg"><span class="cs">strong</span><span class="ca">average</span><span class="cw">weak</span><span class="cd">danger</span><span>△ ○ ▽ shown, not in the score</span></div>`;
      if (c.id === "news") h += (c.folds || []).map(f => drawFold({ ...f, op: 1 }, c.id)).join(""); else if (["market", "btc", "memory"].includes(c.id)) h += (c.folds || []).map(f => drawFold({ ...f, op: 0 }, c.id)).join(""); else if ((c.folds || []).length) h += tabs(c, c.folds);
      if (c.html) h += `<div class="v-t">${c.html}</div>`;
      if (c.note) h += `<p class="v-p">${esc(c.note)}</p>`;
      return h;
    }
    const put = (el, html) => { if (el.__h !== html) { el.innerHTML = html; el.__h = html; } };
    const period = h => { const all = [...h.matchAll(/\{p:(\w+)\}/g)].map(m => m[1]), on = all.includes(st.per) ? st.per : (/data-long="(\w+)"/.exec(h) || [])[1]; return h.replace(/\{([ph]):(\w+)\}/g, (_, k, n) => k === "p" ? n === on : n === on ? "" : "hidden"); };
    function paint(only) {
      order.forEach(([id, side], i) => { if (only && id !== only) return; const c = cards[id]; let el = root.querySelector(`section[data-c="${id}"]`);
        if (!c) { if (el) el.remove(); return; }
        if (!el) { el = D.createElement("section"); el.dataset.c = id; }
        const host = c.identity != null ? top : side === "r" ? mid : side === "e" ? end : left;
        const next = order.slice(i + 1).map(([k]) => host.querySelector(`section[data-c="${k}"]`)).find(Boolean) || null; if (el.parentElement !== host) host.insertBefore(el, next);
        el.style.order = i; if (c.identity != null) el.className = "v-id";
        if (el.contains(D.activeElement) && D.activeElement.tagName === "INPUT") return;   // never redraw a card while a limit is being typed
        const f = el.contains(D.activeElement) ? D.activeElement : null, sel = f && ["data-i", "data-t", "data-o", "data-f", "data-p"].map(a => f.getAttribute(a) != null ? `[${a}="${CSS.escape(f.getAttribute(a))}"]` : null).find(Boolean);
        put(el, c.identity != null ? period(c.identity) : draw(c)); if (sel) { const b = el.querySelector(sel); if (b) b.focus({ preventScroll: true }); } });
    }
    root.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b || !root.contains(b)) return; const id = (b.closest("section") || {}).dataset?.c, d = b.dataset, at = b.getBoundingClientRect().top, me = ["t", "o", "i"].filter(k => d[k] != null).map(k => `[data-${k}="${CSS.escape(d[k])}"]`)[0];
      if (d.i != null) info = info === d.i ? null : d.i;
      else if (d.p != null) { st.per = d.p; save(); }
      else if (d.f === "limits") { st.limits = !st.limits; save(); }
      else if (d.o != null) { const S = box(d.o); S[d.o] = !(d.o in S ? S[d.o] : d.def === "1"); save(); }
      else if (d.t != null) { const c = cards[id], L = c.tiles ? scoreTabs(c) : c.folds; st["tab." + id] = tabOf(c, L) === d.t ? "" : d.t; info = null; save(); }
      else return;
      paint(id); if (me) { const e = root.querySelector(`section[data-c="${id}"] ${me}`), dy = e ? e.getBoundingClientRect().top - at : 0; if (Math.abs(dy) > 1) W.scrollBy({ top: dy, behavior: "instant" }); }
    });
    if (o.onLimit) root.addEventListener("change", ev => { const i = ev.target.closest("input[data-k]"); if (!i) return; i.blur(); o.onLimit(i.dataset.k, parseFloat(String(i.value).replace(",", "."))); });
    return {
      /* list: [[id, side, card or {identity: html} or null], …] in the phone's reading order; cards left out are removed. On a wide screen side "l" = left column,
         "r" = right column, "e" = right column, under every "r" card (market and bitcoin stand below the older scores there, above them on a phone) */
      set(list) { const ids = new Set(list.map(l => l[0])); root.querySelectorAll("section[data-c]").forEach(e => { if (!ids.has(e.dataset.c)) e.remove(); }); order = list.map(l => [l[0], l[1]]); cards = Object.fromEntries(list.map(l => [l[0], l[2]])); paint(); },
      update(id, card) { cards[id] = card; paint(id); },
      gloss(g) { G = g || {}; paint(); },
      /* fold or open every card but the two that start open (the button in the page's top bar) */
      toggleAll() { const ids = order.map(x => x[0]).filter(i => cards[i] && cards[i].identity == null && !OPEN.includes(i)), any = ids.some(i => isOpen("card." + i, false)); if (!any) OPEN.forEach(i => { box("card." + i)["card." + i] = true; }); ids.forEach(i => { box("card." + i)["card." + i] = !any; }); save(); paint(); return !any; },
      anyOpen: () => order.some(([i]) => cards[i] && cards[i].identity == null && !OPEN.includes(i) && isOpen("card." + i, false)), cards: () => cards
    };
  }
  W.SGView = { create, identity, five, decision, decNow, both, bothCard, BOTH, BOTH_ORDER, BOTH_MIN, nextReport, market, bitcoin, minervini, aurelion, checks, scores, past, indicator, row, band, splitValue, NAMES, SHORT, CHIP, BC, DMY, num, sgn, money, price, big, worst };
  if (typeof module !== "undefined") module.exports = W.SGView;
})(typeof window !== "undefined" ? window : globalThis);
