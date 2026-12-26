#!/usr/bin/env python3
"""Forward test of the scores (20 Dec 2026, audit of 20 Dec, P2). Protocol: docs/forward-test.md (read it before changing anything here).

Three steps, all offline (saved files only, no network), run by the weekly job after the watchlist run:
  python3 scripts/forward_test.py log      append one row per equity of each saved run (data/runs/<date>.json) to data/forward/log.json:
                                           the scores as published, the engine that made them, simple comparison signals measured on the
                                           same day, then the 4-, 13- and 52-week price returns once those weeks exist in data/bars
                                           (filled once, never rewritten; a row is never deleted or re-scored).
  python3 scripts/forward_test.py universe the pre-registered test (25 Dec 2026, independent audit F03): the decision file (scripts/decision_v13.py) on a fixed list of 200 companies
                                           (data/forward/universe-list.json), one row per company and week in data/forward/universe-log.json, with weekly closes from
                                           scripts/forward_prices.mjs and the accounts in data/edgar/facts.
  python3 scripts/forward_test.py report   data/forward/report.json. Only periods that do not overlap are compared (13 weeks for the main test), with an exact test that flips the sign
                                           of whole periods; the price state also has to beat the same labels put on other stocks of the same sector. The older version
                                           read overlapping 52-week returns with a Newey-West interval: with no skill at all it cried success about 33% of the time at a nominal 1% (first look) and 31% at 4.5% (final look).
  python3 scripts/forward_test.py check    how often the test cries success when there is nothing to find.

Returns are price returns in the listing currency from the weekly closes saved in data/bars (the close of the run's week, then the close
h weeks later); benchmarks: SPY (US), ^STOXX (Europe), ^GSPTSE (Canada). Dividends, taxes, costs and FX are not included: this is a test
of ranking, not a portfolio result. Equities only (funds, indices and crypto are left out).
"""
import json, math, os, random, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
LOG, REPORT = P("data", "forward", "log.json"), P("data", "forward", "report.json")
HORIZONS = (4, 13, 52)                       # weeks
FROZEN = "2026-12-25 v14 decision file"       # the engine of the watchlist figures, for information (docs/forward-test.md, amendments)
OLD = "2026-12-25 v5 independent audit"               # the older 0–10 scores on repaired data: comparison signals only
U_ENGINE = "2026-12-25 v13 decision file"      # the engine frozen for the pre-registered test on the fixed list (amendment of 25/12/2026)
U_H = (13, 52)                               # weeks: the main test, then one for information
MIN_BLOCKS = 4                               # periods that do not overlap, needed before a statistic is shown
LOOKS_B = (8, 12)                            # periods of 13 weeks at which the rule is read: two years, three years
MIN_STATE = 5                                # stocks needed in each of the two states of a week
BENCH = {"US": "SPY", "EU": "_STOXX", "CA": "_GSPTSE"}


def region(sym):
    s = str(sym)
    if s.endswith(".TO") or s.endswith(".V"): return "CA"
    if "." in s and not s.endswith(".B"): return "EU"
    return "US"


_bars = {}
def weekly(sym):
    """Weekly closes of a saved bar file as [(date, close)], oldest first; one point per Monday-based week (the last one)."""
    if sym in _bars: return _bars[sym]
    f = P("data", "bars", sym.replace("^", "_") + ".json"); out = []
    if os.path.exists(f):
        try:
            B = json.load(open(f)); W = B.get("weekly") if isinstance(B.get("weekly"), list) else []
            wk = {}
            for x in W:
                try: d = dt.date.fromisoformat(str(x["d"])[:10]); c = float(x["c"])
                except Exception: continue
                if c > 0: wk[d - dt.timedelta(days=d.weekday())] = (d, c)
            out = [wk[k] for k in sorted(wk)]
        except Exception: out = []
    _bars[sym] = out; return out


def week_index(W, day):
    """Index of the week that holds `day` (the run's week), or None."""
    mon = day - dt.timedelta(days=day.weekday())
    for i, (d, _) in enumerate(W):
        if d - dt.timedelta(days=d.weekday()) == mon: return i
    return None


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def baselines(W, i, M):
    """Comparison signals on the run day: price vs its 40-week average (≈ 200-day), 12-1 month momentum, earnings yield, gross profit/assets."""
    b = {"trend": None, "mom": None, "ey": None, "gpa": None}
    if i is not None and i >= 39:
        sma = sum(c for _, c in W[i - 39:i + 1]) / 40; b["trend"] = round(W[i][1] / sma - 1, 6)
    if i is not None and i >= 52: b["mom"] = round(W[i - 4][1] / W[i - 52][1] - 1, 6)
    pe = num(((M or {}).get("pe") or {}).get("v")); b["ey"] = round(1 / pe, 6) if pe and pe > 0 else None
    b["gpa"] = num(((M or {}).get("gpa") or {}).get("v"))
    return b


def fill_returns(row):
    """Fill r<h> / b<h> once the week h weeks after the run exists for the stock and its benchmark. Never rewrites a filled value."""
    day = dt.date.fromisoformat(row["run"]); W, B = weekly(row["sym"]), weekly(BENCH[row["region"]])
    i, j = week_index(W, day), week_index(B, day)
    for h in HORIZONS:
        if row.get(f"r{h}") is not None: continue
        if i is not None and j is not None and i + h < len(W) and j + h < len(B):
            # the future week must be h weeks later on the calendar, not h saved points later (gaps)
            if (W[i + h][0] - W[i][0]).days // 7 == h and (B[j + h][0] - B[j][0]).days // 7 == h:
                row[f"r{h}"] = round(W[i + h][1] / W[i][1] - 1, 6); row[f"b{h}"] = round(B[j + h][1] / B[j][1] - 1, 6)


def cmd_log():
    runs = json.load(open(P("data", "runs", "index.json")))["runs"]
    L = json.load(open(LOG)) if os.path.exists(LOG) else {"protocol": "docs/forward-test.md", "frozen_engine": FROZEN, "rows": []}; L["frozen_engine"] = FROZEN
    have = {(r["run"], r["sym"]) for r in L["rows"]}; added = 0
    for d in runs:
        try: R = json.load(open(P("data", "runs", f"{d}.json")))
        except Exception: continue
        for x in R.get("results", []):
            if (x.get("kind") or "equity") != "equity" or (d, x["sym"]) in have: continue
            lt, tm = x.get("long_term") or {}, x.get("timing") or {}
            dc = x.get("decision") or {}; dp = dc.get("price") or {}
            W = weekly(x["sym"]); i = week_index(W, dt.date.fromisoformat(d))
            L["rows"].append({"run": d, "sym": x["sym"], "region": region(x["sym"]), "sector": x.get("sector"), "engine": lt.get("engine"),
                              "lt": num(lt.get("score")), "lt_level": "withheld" if lt.get("score") is None else ("provisional" if lt.get("provisional") else "full"),
                              "lt_label": lt.get("label"), "capped": lt.get("capped"), "setup": num(tm.get("score")), "mchk": num(tm.get("minervini_check")),
                              "price": num(x.get("price")),
                              "dec": {"engine": dc.get("engine"), "state": dc.get("state"), "route": dc.get("route"), "quality": (dc.get("quality") or {}).get("level"), "exp": num(dp.get("expected")),
                                      "implied": num(dp.get("implied")), "oey": num(dp.get("oe_yield"))} if dc else None,
                              "base": baselines(W, i, x.get("metrics")),
                              **{f"{k}{h}": None for h in HORIZONS for k in "rb"}})
            have.add((d, x["sym"])); added += 1
    filled = 0
    for r in L["rows"]:
        before = sum(r.get(f"r{h}") is not None for h in HORIZONS); fill_returns(r); filled += sum(r.get(f"r{h}") is not None for h in HORIZONS) - before
    L["updated"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    tmp = LOG + ".tmp"; json.dump(L, open(tmp, "w"), separators=(",", ":")); os.replace(tmp, LOG)
    print(f"forward log: {len(L['rows'])} rows ({added} new), {filled} returns filled")


def ranks(a):
    o = sorted(range(len(a)), key=lambda k: a[k]); r = [0.0] * len(a); i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and a[o[j + 1]] == a[o[i]]: j += 1
        for k in range(i, j + 1): r[o[k]] = (i + j) / 2 + 1
        i = j + 1
    return r


def spearman(x, y):
    rx, ry = ranks(x), ranks(y); n = len(x); mx, my = sum(rx) / n, sum(ry) / n
    sxy = sum((a - mx) * (b - my) for a, b in zip(rx, ry)); sx = math.sqrt(sum((a - mx) ** 2 for a in rx)); sy = math.sqrt(sum((b - my) ** 2 for b in ry))
    return sxy / (sx * sy) if sx and sy else None


def sign_flip_p(v):
    """Two-sided exact p: how often blocks of the same size with random signs average as far from zero. Needs no formula for overlapping returns, because the blocks do not overlap."""
    v = [float(x) for x in v]; n = len(v); t = abs(sum(v)) - 1e-12
    if not n: return None
    if n <= 16:
        s = [0.0]
        for x in v: s = [y + x for y in s] + [y - x for y in s]
        return sum(abs(y) >= t for y in s) / len(s)
    R = random.Random(7); m = 20000; return (1 + sum(abs(sum(x if R.random() < .5 else -x for x in v)) >= t for _ in range(m))) / (m + 1)


def pick_blocks(days, h):
    """Run days whose h-week returns do not overlap: the first run, then the first run at least h weeks after the last one kept. Only the calendar decides, never a result."""
    out = []
    for d in sorted(days):
        if not out or (dt.date.fromisoformat(monday(d)) - dt.date.fromisoformat(monday(out[-1]))).days >= 7 * h: out.append(d)   # weeks, not days: returns run from week to week
    return out


def gap_of(v):
    """Mean return of the stocks below their range minus that of the stocks above it. v = [(state 1 or 0, return)]"""
    a, b = [y for x, y in v if x == 1], [y for x, y in v if x == 0]
    return sum(a) / len(a) - sum(b) / len(b) if min(len(a), len(b)) >= MIN_STATE else None


def label_p(cells, draws=4000):
    """Second check of the gap: would the same labels on other stocks of the same sector do as well? cells = {day: {sym: (state or None, return or None)}}, sector = {sym: sector} in cells["_"].
    A stock keeps its whole history when it is swapped, so labels that last for months do not count as many observations."""
    sec = cells["_"]; days = [d for d in cells if d != "_"]; G = {}
    for s in sorted(sec): G.setdefault(sec[s], []).append(s)
    def stat(to):
        g = [gap_of([(lab, cells[d][to[s]][1]) for s, (lab, _) in cells[d].items() if lab in (0, 1) and to[s] in cells[d] and cells[d][to[s]][1] is not None]) for d in days]; g = [x for x in g if x is not None]
        return sum(g) / len(g) if g else 0.0
    real = abs(stat({s: s for s in sec})) - 1e-12; R = random.Random(11); hit = 0
    for _ in range(draws):
        to = {}
        for g in G.values(): q = g[:]; R.shuffle(q); to.update(zip(g, q))
        hit += abs(stat(to)) >= real
    return (1 + hit) / (draws + 1)


T975 = (12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086)
def interval(v):
    n = len(v); m = sum(v) / n
    if n < 2: return m, None, None
    se = math.sqrt(sum((x - m) ** 2 for x in v) / (n - 1) / n); q = T975[n - 2] if n - 2 < len(T975) else 1.96 + 2.5 / (n - 1)
    return m, m - q * se, m + q * se


SAFE = ("below", "in_range", "close", "price_high")   # states with a price verdict: data, safety and quality passed
def signal(r, s):
    if s == "exp": return (r.get("dec") or {}).get("exp") if (r.get("dec") or {}).get("state") in SAFE else None
    if s == "oey": return (r.get("dec") or {}).get("oey")
    return r["base"].get(s) if s in ("trend", "mom", "ey", "gpa") else r.get(s)


# ---------- the fixed list of 200 companies: the pre-registered test (25 Dec 2026, independent audit F03) ----------
U_LIST, U_PRICES, U_LOG = (P("data", "forward", f) for f in ("universe-list.json", "universe.json", "universe-log.json"))


def u_count(ann, ttm, cov, seen, day):
    """Shares outstanding on `day` (26/12/2026, past-years test): the cover of the newest filing, else the diluted count of the accounts. Three traps found on past dates: a figure filed
    without its scale (Coca-Cola: 4,340 "shares" in 2018, McDonald's 730 in 2024), a cover count many years old (Visa: 2010), and a split counted twice when the cover is already after it."""
    last = ann[-1] if ann else {}; q = ttm if num((ttm or {}).get("dsh")) else last; pos = lambda v: v if num(v) and v > 0 else None
    end, sh = max(cov) if cov else (None, None)
    if end and (dt.date.fromisoformat(q.get("end") or day) - dt.date.fromisoformat(end)).days > 400: end, sh = None, None
    ne = last["ni"] / last["eps"] if pos(last.get("eps")) and pos(last.get("ni")) else None
    full = lambda v: v and v * (1e6 if v < 2e4 else 1e3 if v < 2e6 else 1e-6 if v > 5e13 else 1e-3 if v > 5e10 else 1); C = sorted(full(v) for v in map(pos, (sh, q.get("dsh"), last.get("dsh"), last.get("shares"), ne)) if v)
    if not C: return None, None
    ref = C[len(C) // 2] if len(C) > 2 else C[-1]; fx = lambda v: v if not v or 2e6 <= v <= 5e10 else min((v * f for f in (1e3, 1e6, 1e-3, 1e-6, 1)), key=lambda z: abs(math.log(z / ref)))
    sh, dsh = fx(pos(sh)), fx(pos(q.get("dsh"))); late = lambda e: math.prod([r for d, r in seen if e and d > e] or [1])
    if not sh or dsh and not .75 < sh / dsh < 1.33 and not (late(q.get("end")) != 1 and .75 < sh / (dsh * late(q["end"])) < 1.33): end, sh = q.get("end"), dsh   # the filing cover counts one share class only: the diluted count
    if not sh: end, sh = last.get("end"), fx(pos(last.get("shares")))
    if not sh: return None, None
    k, old = late(end), fx(pos(last.get("dsh")))
    if k != 1 and old and end and end > last["end"] and abs(math.log(sh / (old * late(last["end"])))) < .25: k = 1   # the cover is already after the split
    return end, sh * k


def u_input(x, g, dei, wk, splits, rate, day):
    """What decision.py reads for one company, from the saved SEC copy and the weekly closes. None when the price or the accounts are missing."""
    W = sorted((w, c) for w, c in wk.items() if w <= day)
    if not g or not g.get("annual") or not W or (dt.date.fromisoformat(day) - dt.date.fromisoformat(W[-1][0])).days > 13: return None
    px = W[-1][1]; fri = (dt.date.fromisoformat(W[-1][0]) + dt.timedelta(days=4)).isoformat()
    ann = [dict(r) for r in g["annual"] if not r.get("filed") or r["filed"] <= day]; last = ann[-1] if ann else {}
    bal, ttm = g.get("balance") or None, g.get("ttm") or None
    cov = [(e.get("end"), e["val"]) for e in (((dei or {}).get("EntityCommonStockSharesOutstanding") or {}).get("units") or {}).get("shares", []) if e.get("val") and e.get("end")]
    _, sh = u_count(ann, ttm, cov, [(q["seen"], q["ratio"]) for q in splits if q["sym"] == x["sym"]], day)
    r = [math.log(b[1] / a[1]) for a, b in zip(W[-157:], W[-156:]) if (dt.date.fromisoformat(b[0]) - dt.date.fromisoformat(a[0])).days == 7]; m = sum(r) / len(r) if r else 0
    vol = math.sqrt(sum((v - m) ** 2 for v in r) / (len(r) - 1) * 52) if len(r) >= 140 else None
    return {"ticker": x["sym"], "sector": x["sector"], "industry": x["industry"], "today": day, "price": px, "price_date": min(fri, day), "shares": sh, "annual": ann, "ttm": ttm, "balance": bal, "splits": None, "ifrs": bool(g.get("ifrs")),
            "currency_ok": g.get("currency") == "USD", "filing_flags": None, "rate": {"cur": "USD", "y10": rate["v"] / 100, "date": rate["date"]} if rate else None, "vol3y": vol, "settings": {}}


def cmd_universe(day=None):
    """One row per company of the fixed list and week, with the engine of scripts/decision_v13.py. A row is never rewritten; returns are filled once."""
    import decision_v13 as DX
    day = day or dt.date.today().isoformat(); L, U = json.load(open(U_LIST)), json.load(open(U_PRICES)); RT = json.load(open(P("data", "rates.json")))["y10"].get("USD"); T = DX.load_routes(P("data", "sector-routes.json"))
    if DX.ENGINE != U_ENGINE: sys.exit(f"the engine in scripts/decision_v13.py is {DX.ENGINE}, the test is frozen on {U_ENGINE}")
    G = json.load(open(U_LOG)) if os.path.exists(U_LOG) else {"protocol": "docs/forward-test.md", "engine": U_ENGINE, "rows": []}
    mon = monday(day); n = 0
    if not any(monday(r["run"]) == mon for r in G["rows"]):   # one run per calendar week: the first one stays
        for x in L["stocks"]:
            f = P("data", "edgar", "facts", f"CIK{x['cik']}.json"); d = None
            if os.path.exists(f): j = json.load(open(f)); d = u_input(x, j.get("sg_d"), (j.get("facts") or {}).get("dei"), U["weeks"].get(x["sym"]) or {}, U.get("splits") or [], RT, day)
            if not d: continue
            o = DX.decide(d, T); p = o.get("price") or {}
            G["rows"].append({"run": day, "week": max(w for w in U["weeks"][x["sym"]] if w <= day), "sym": x["sym"], "sector": x["sector"], "state": o["state"], "exp": num(p.get("expected")), "oey": num(p.get("oe_yield")), "price": d["price"], **{f"r{h}": None for h in U_H}}); n += 1
    full = 0; newest = max(U["weeks"].get("SPY") or {"": 0})
    for r in G["rows"]:
        w = U["weeks"].get(r["sym"]) or {}; a = w.get(r["week"])
        for h in U_H:
            b = w.get((dt.date.fromisoformat(r["week"]) + dt.timedelta(weeks=h)).isoformat())
            if r[f"r{h}"] is None and a and b: r[f"r{h}"] = round(b / a - 1, 6); full += 1
            elif r[f"r{h}"] is None and a and newest >= (dt.date.fromisoformat(r["week"]) + dt.timedelta(weeks=h + 4)).isoformat():   # no price four weeks after the period although the market has one: left the market
                k = max(x for x in w if r["week"] <= x < (dt.date.fromisoformat(r["week"]) + dt.timedelta(weeks=h)).isoformat()); r[f"r{h}"] = round(w[k] / a - 1, 6); r[f"r{h}_last"] = k; full += 1   # its last price counts, the stock is never dropped
    G["updated"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"); tmp = U_LOG + ".tmp"; json.dump(G, open(tmp, "w"), separators=(",", ":")); os.replace(tmp, U_LOG)
    print(f"fixed list: {n} new rows, {full} returns filled, {len(G['rows'])} rows")


monday = lambda d: (dt.date.fromisoformat(d) - dt.timedelta(days=dt.date.fromisoformat(d).weekday())).isoformat()


def u_tests(rows, cap=None):
    """The pre-registered test (price state, 13 weeks) and its companions, from the rows of the fixed list."""
    by = {}
    for r in rows: by.setdefault(r["run"], []).append(r)
    out = []
    for s, h in [(a, b) for b in U_H for a in ("gap", "exp", "oey")]:
        done = [d for d, v in by.items() if sum(r[f"r{h}"] is not None for r in v) >= .8 * len(v)]; days = [d for d in pick_blocks(by, h) if d in done]; vals = []; cells = {"_": {r["sym"]: r["sector"] for r in rows}}
        for d in days:
            v = [r for r in by[d] if r[f"r{h}"] is not None]
            if s == "gap":
                lab = {"below": 1, "price_high": 0}; g = gap_of([(lab.get(r["state"]), r[f"r{h}"]) for r in v])
                if g is not None: vals.append(g); cells[d] = {r["sym"]: (lab.get(r["state"]), r[f"r{h}"]) for r in v}
            else:
                q = [(r[s], r[f"r{h}"]) for r in v if r["state"] in SAFE and r.get("exp") is not None and r.get("oey") is not None]; g = spearman([a for a, _ in q], [b for _, b in q]) if len(q) >= 20 else None
                if g is not None: vals.append(g)
        main = h == U_H[0]; seen = len(vals)   # the 13-week figures are read twice only: on the first 8 periods, then on the first 12, and never again
        if main and seen >= LOOKS_B[0]: n = cap or (LOOKS_B[1] if seen >= LOOKS_B[1] else LOOKS_B[0]); vals = vals[:n]; cells = {"_": cells["_"], **{d: cells[d] for d in [d for d in cells if d != "_"][:n]}}
        t = {"list": "fixed list of 200", "signal": s, "horizon_weeks": h, "unit": "return, below minus above" if s == "gap" else "rank correlation", "cohort": U_ENGINE, "primary": s == "gap" and h == U_H[0], "blocks": len(vals), "finished": seen, "dates": len(vals)}
        if len(vals) < MIN_BLOCKS: t["status"] = f"not yet: {len(vals)}/{MIN_BLOCKS} periods of {h} weeks finished"
        else:
            m, lo, hi = interval(vals); t.update(status="ok", ic=round(m, 4), low=round(lo, 4), high=round(hi, 4), p=round(sign_flip_p(vals), 4))
            if s == "gap": t["p_labels"] = round(label_p(cells), 4)
            if t["primary"]: t["look"] = "final" if len(vals) >= LOOKS_B[1] else "first look" if len(vals) >= LOOKS_B[0] else f"early view, the rule is read after {LOOKS_B[0]} periods"
        out.append(t)
    p = out[0]
    if p["status"] == "ok" and p["look"] in ("first look", "final"): p["passed"] = verdict(p, next(t for t in out if t["signal"] == "exp" and t["horizon_weeks"] == U_H[0]), next(t for t in out if t["signal"] == "oey" and t["horizon_weeks"] == U_H[0]))
    if p.get("look") == "final" and not cap:   # a pass at the first look stands: it is worked out again from the same first 8 periods, which are never rewritten
        p["passed_first_look"] = bool(u_tests(rows, LOOKS_B[0])[0].get("passed")); p["passed"] = p["passed"] or p["passed_first_look"]
    return out


def verdict(gap, exp, oey):
    """The rule of docs/forward-test.md: both p-values under the limit of this look, the right sign, and the base-case return ranks better than the plain owner-earnings yield."""
    lim = .01 if gap["look"] == "first look" else .045
    return bool(gap["ic"] > 0 and gap["p"] < lim and gap["p_labels"] < lim and exp.get("ic") is not None and oey.get("ic") is not None and exp["ic"] > oey["ic"])


def cmd_report():
    L = json.load(open(LOG)) if os.path.exists(LOG) else {"rows": []}; UR = json.load(open(U_LOG))["rows"] if os.path.exists(U_LOG) else []
    rows = L["rows"]; out = {"protocol": "docs/forward-test.md", "frozen_engine": U_ENGINE, "watchlist_engine": FROZEN, "min_blocks": MIN_BLOCKS, "looks": LOOKS_B, "made": dt.date.today().isoformat(), "tests": u_tests(UR)}
    # the watchlist, for information: one run per week (the latest), and only periods that do not overlap
    last = {}
    for r in rows: last[monday(r["run"])] = max(last.get(monday(r["run"]), ""), r["run"])
    rows = [r for r in rows if last[monday(r["run"])] == r["run"]]
    tests = [(s, h, True) for s in ("gap", "exp", "oey") for h in HORIZONS] + [(s, h, OLD) for s in ("lt", "setup") for h in HORIZONS] + [(s, h, False) for s in ("trend", "mom", "ey", "gpa") for h in HORIZONS]
    for s, h, cohort in tests:
        by = {}
        for r in rows:
            if cohort is True and (r.get("dec") or {}).get("engine") != FROZEN: continue
            if cohort == OLD and r.get("engine") != OLD: continue
            if s == "lt" and r.get("lt_level") != "full": continue      # provisional and withheld scores are not part of the long-term test
            x, y, b = {"below": 1, "price_high": 0}.get((r.get("dec") or {}).get("state")) if s == "gap" else signal(r, s), r.get(f"r{h}"), r.get(f"b{h}")
            if x is None or y is None or b is None: continue
            by.setdefault(r["run"], []).append((x, y - b))
        days = pick_blocks(by, h); v = [gap_of(by[d]) if s == "gap" else spearman([a for a, _ in by[d]], [c for _, c in by[d]]) if len(by[d]) >= 10 else None for d in days]; v = [x for x in v if x is not None]
        t = {"list": "watchlist", "signal": s, "horizon_weeks": h, "unit": "excess return, below minus above" if s == "gap" else "rank correlation", "cohort": FROZEN if cohort is True else OLD if cohort else "all engines (signal does not depend on the engine)",
             "primary": False, "blocks": len(v), "dates": len(v), "pairs": sum(len(by[d]) for d in days)}
        if len(v) < MIN_BLOCKS: t["status"] = f"not yet: {len(v)}/{MIN_BLOCKS} periods of {h} weeks finished"
        else: m, lo, hi = interval(v); t.update(status="ok", ic=round(m, 4), low=round(lo, 4), high=round(hi, 4), p=round(sign_flip_p(v), 4))
        out["tests"].append(t)
    os.makedirs(os.path.dirname(REPORT), exist_ok=True); json.dump(out, open(REPORT, "w"), indent=1)
    for t in out["tests"]:
        if t["primary"]: print(f'{t["signal"]} @ {t["horizon_weeks"]}w: {t["status"]}' + (f' {t["unit"]} {t["ic"]:+.3f} [{t["low"]:+.3f}, {t["high"]:+.3f}] p {t["p"]}, labels p {t["p_labels"]}, {t["look"]}' if t["status"] == "ok" else ""))


def cmd_check(n=1000):
    """False alarms when the engine has no skill at all: groups of about 60 stocks a side whose style is in and out of favour from period to period. Prints the share of worlds in which the test would cry success at 5%.
    The full simulation (labels, sectors, styles, both p-values, power) is scripts/sim_forward_test.py."""
    R = random.Random(3); bad = 0; K = 12
    for _ in range(n):
        v = []
        for _ in range(K):   # a period: the label group carries a style whose return changes from period to period
            style = R.gauss(0, .03); v.append(style + R.gauss(0, .08 * math.sqrt(2 / 60)))
        bad += sign_flip_p(v) < .05
    print(f"no skill, {n} worlds, {K} periods: {bad / n:.1%} false alarms at 5%"); return bad / n


if __name__ == "__main__":
    {"log": cmd_log, "universe": cmd_universe, "report": cmd_report, "check": cmd_check}.get((sys.argv[1:] or [""])[0], lambda: sys.exit(__doc__))()
