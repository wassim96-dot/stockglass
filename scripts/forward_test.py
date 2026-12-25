#!/usr/bin/env python3
"""Forward test of the scores (20 Dec 2026, audit of 20 Dec, P2). Protocol: docs/forward-test.md (read it before changing anything here).

Two steps, both offline (saved files only, no network), run by the weekly job after the watchlist run:
  python3 scripts/forward_test.py log      append one row per equity of each saved run (data/runs/<date>.json) to data/forward/log.json:
                                           the scores as published, the engine that made them, simple comparison signals measured on the
                                           same day, then the 4-, 13- and 52-week price returns once those weeks exist in data/bars
                                           (filled once, never rewritten; a row is never deleted or re-scored).
  python3 scripts/forward_test.py report   data/forward/report.json: for each signal and horizon, the mean of the weekly cross-sectional
                                           rank correlations (Spearman) with the return in excess of the regional benchmark (for
                                           the price state: the gap between stocks below and above their range), a Newey-West 95% interval and, for the two pre-registered tests, a Holm-adjusted p-value.
                                           Until enough run dates have matured it says "not yet" and shows no statistic.

Returns are price returns in the listing currency from the weekly closes saved in data/bars (the close of the run's week, then the close
h weeks later); benchmarks: SPY (US), ^STOXX (Europe), ^GSPTSE (Canada). Dividends, taxes, costs and FX are not included: this is a test
of ranking, not a portfolio result. Equities only (funds, indices and crypto are left out).
"""
import json, math, os, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
LOG, REPORT = P("data", "forward", "log.json"), P("data", "forward", "report.json")
HORIZONS = (4, 13, 52)                       # weeks
FROZEN = "2026-12-25 v12 decision file"       # the engine frozen for the pre-registered tests (docs/forward-test.md, amendment of 22/12/2026)
OLD = "2026-12-25 v4 corrected 2"               # the older 0–10 scores on repaired data: comparison signals only
PRIMARY = (("gap", 52), ("exp", 52))         # the two pre-registered tests: price state (below minus above the range) and base-case return, both at 52 weeks
MIN_DATES = 26                               # matured run dates needed before a statistic is shown
LOOKS = (104, 156)                           # weeks with a matured 52-week return at which the decision rule is read: first look, final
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


def nw_se(v, lag):
    n = len(v); m = sum(v) / n; e = [x - m for x in v]; s = sum(x * x for x in e) / n
    for k in range(1, min(lag, n - 1) + 1): s += 2 * (1 - k / (lag + 1)) * sum(e[t] * e[t - k] for t in range(k, n)) / n
    return math.sqrt(max(s, 0) / n)


def norm_p(z):
    return math.erfc(abs(z) / math.sqrt(2))


SAFE = ("below", "in_range", "price_high")   # states with a price verdict: data, safety and quality passed
def signal(r, s):
    if s == "exp": return (r.get("dec") or {}).get("exp") if (r.get("dec") or {}).get("state") in SAFE else None
    if s == "oey": return (r.get("dec") or {}).get("oey")
    return r["base"].get(s) if s in ("trend", "mom", "ey", "gpa") else r.get(s)


def cmd_report():
    L = json.load(open(LOG)) if os.path.exists(LOG) else {"rows": []}
    rows = L["rows"]; out = {"protocol": "docs/forward-test.md", "frozen_engine": FROZEN, "min_dates": MIN_DATES, "looks": LOOKS, "made": dt.date.today().isoformat(), "tests": []}
    # one run per week: when a week has two runs (a re-run), only its latest run counts, so overlapping copies are not two observations
    wk = lambda d: (dt.date.fromisoformat(d) - dt.timedelta(days=dt.date.fromisoformat(d).weekday())).isoformat()
    last = {}
    for r in rows: last[wk(r["run"])] = max(last.get(wk(r["run"]), ""), r["run"])
    rows = [r for r in rows if last[wk(r["run"])] == r["run"]]
    tests = [("gap", h, True) for h in HORIZONS] + [("exp", h, True) for h in HORIZONS] + [("oey", h, True) for h in HORIZONS] + [("lt", h, OLD) for h in HORIZONS] + [("setup", h, OLD) for h in HORIZONS] + [(s, h, False) for s in ("trend", "mom", "ey", "gpa") for h in HORIZONS]
    for s, h, frozen_only in tests:
        by = {}
        for r in rows:
            if frozen_only is True and (r.get("dec") or {}).get("engine") != FROZEN: continue
            if frozen_only == OLD and r.get("engine") != OLD: continue
            if s == "lt" and r.get("lt_level") != "full": continue      # provisional and withheld scores are not part of the long-term test
            x, y, b = {"below": 1, "price_high": 0}.get((r.get("dec") or {}).get("state")) if s == "gap" else signal(r, s), r.get(f"r{h}"), r.get(f"b{h}")
            if x is None or y is None or b is None: continue
            by.setdefault(r["run"], []).append((x, y - b))
        if s == "gap":   # mean excess return of the stocks below their range minus those above it, one value per week
            av = lambda v, k: [c for a, c in v if a == k]
            ics = [sum(av(v, 1)) / len(av(v, 1)) - sum(av(v, 0)) / len(av(v, 0)) for d, v in sorted(by.items()) if min(len(av(v, 1)), len(av(v, 0))) >= MIN_STATE]
        else: ics = [spearman([a for a, _ in v], [c for _, c in v]) for d, v in sorted(by.items()) if len(v) >= 10]
        ics = [c for c in ics if c is not None]
        t = {"signal": s, "horizon_weeks": h, "unit": "excess return, below minus above" if s == "gap" else "rank correlation",
             "cohort": FROZEN if frozen_only is True else OLD if frozen_only else "all engines (signal does not depend on the engine)",
             "primary": (s, h) in PRIMARY, "dates": len(ics), "pairs": sum(len(v) for v in by.values())}
        if len(ics) < MIN_DATES:
            t["status"] = f"not yet: {len(ics)}/{MIN_DATES} matured run dates"
        else:
            m = sum(ics) / len(ics); se = nw_se(ics, max(h - 1, 1))   # weekly runs, h-week returns: h-1 overlapping weeks
            t.update({"status": "ok", "ic": round(m, 4), "low": round(m - 1.96 * se, 4), "high": round(m + 1.96 * se, 4), "p": round(norm_p(m / se), 4) if se else None})
            if t["primary"]: t["look"] = "final" if len(ics) >= LOOKS[1] else "first look" if len(ics) >= LOOKS[0] else f"early view, the rule is read at {LOOKS[0]} weeks"
        out["tests"].append(t)
    prim = sorted([t for t in out["tests"] if t["primary"] and t.get("p") is not None], key=lambda t: t["p"])
    for k, t in enumerate(prim): t["holm_p"] = round(min(1.0, max(t["p"] * (len(PRIMARY) - k), max([q.get("holm_p", 0) for q in prim[:k]] or [0]))), 4)
    os.makedirs(os.path.dirname(REPORT), exist_ok=True); json.dump(out, open(REPORT, "w"), indent=1)
    for t in out["tests"]:
        if t["primary"]: print(f'{t["signal"]} @ {t["horizon_weeks"]}w: {t["status"]}' + (f' {t["unit"]} {t["ic"]:+.3f} [{t["low"]:+.3f}, {t["high"]:+.3f}] Holm p {t.get("holm_p")}' if t["status"] == "ok" else ""))


if __name__ == "__main__":
    {"log": cmd_log, "report": cmd_report}.get((sys.argv[1:] or [""])[0], lambda: sys.exit(__doc__))()
