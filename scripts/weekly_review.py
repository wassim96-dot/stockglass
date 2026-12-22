#!/usr/bin/env python3
"""Watchlist Review: analyses the saved weekly runs over three horizons (since the start, last month, last week)
   and writes review.html (published as the "Watchlist Review" artifact) and review.json (the facts behind the written analysis).
   Usage: python3 scripts/weekly_review.py [--notes-start F] [--notes-month F] [--notes-week F] [--out DIR]
   Page (22 Dec 2026, owner's layout "A with B's rows"): counts per state, what changed this week, the owner's stocks (--owned), stocks close to
   a range limit, then one folded group per state with one line per ticker (name, range, price, 1 week); a line opens its full analysis
   (interpretation from --interp, prices with dates, chart, groups, what moved, key figures, context); market cards folded below.
   --owned is private: give it on the command line, never save holdings in this public repository.
   The --notes-* options are still accepted but no longer shown (the horizon facts stay in review.json)."""
import json, os, re, html, argparse, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
for h in ("start", "month", "week"): ap.add_argument(f"--notes-{h}")
ap.add_argument("--notes", help="(old option) same as --notes-week"); ap.add_argument("--out", default=ROOT)
ap.add_argument("--interp", help="JSON {ticker: 'one or two sentences'} written from review.json → tickers; shown on each ticker's card")
ap.add_argument("--owned", default="", help="comma-separated tickers the owner holds (private: command line only)")
A = ap.parse_args(); OWNED = {x.strip().upper() for x in A.owned.split(",") if x.strip()}
RUNS = json.load(open(os.path.join(ROOT, "data/runs/index.json")))["runs"]
DATA = {d: {r["sym"]: r for r in json.load(open(os.path.join(ROOT, f"data/runs/{d}.json")))["results"]} for d in RUNS}
cur_d = RUNS[-1]; CUR = DATA[cur_d]; D = dt.date.fromisoformat
# 22 Dec 2026: a clean start. Runs made before the decision file keep their prices, but their scores and indicators (older engine, inputs with split
# and share-count faults) are not compared with the new ones: they are blanked here, never deleted from data/runs.
V5 = lambda d: any(isinstance(r.get("decision"), dict) for r in DATA[d].values())
NEWGEN = V5(cur_d)
if NEWGEN:
    for _d in RUNS:
        if not V5(_d):
            for _r in DATA[_d].values(): _r.update(long_term={}, timing={}, groups={}, metrics={}, trend_template=None)
def DEC(r):   # the range counts only when safety and quality are passed: else it stays in the saved run and is not shown
    d = (r or {}).get("decision")
    if not isinstance(d, dict): return None
    return d if d["state"] in ("below", "in_range", "price_high") else {**d, "price": None, "size": None}
DORD = {"below": 0, "in_range": 1, "price_high": 2, "weak": 3, "unsafe": 4, "none": 5}
DTXT = {"below": "Below range", "in_range": "In range", "price_high": "Above range", "weak": "Low quality", "unsafe": "Not safe", "none": "No conclusion"}
DCOL = {"below": "var(--good)", "in_range": "var(--tm)", "price_high": "var(--warn)", "weak": "var(--warn)", "unsafe": "var(--bad)", "none": "var(--ink3)"}
def fd(d):   # 12 Dec 2026: every date reads dd/mm/yyyy (same as the pages and the skill); text that is not a date is kept
    try: return D(str(d)[:10]).strftime("%d/%m/%Y")
    except Exception: return str(d) if d is not None else ""
# market fear (VIX, variance risk premium): daily series from scripts/market-fear.mjs; each run file also keeps its reading
try: _mh = json.load(open(os.path.join(ROOT, "data/market-history.json"))); MH, MHC = _mh["rows"], _mh.get("columns") or []
except Exception: MH, MHC = [], []
try: CRY = json.load(open(os.path.join(ROOT, "data/crypto.json")))
except Exception: CRY = None
RUNMKT = {d: json.load(open(os.path.join(ROOT, f"data/runs/{d}.json"))).get("market") for d in RUNS}
PH3 = {"calm": (5, "Calm"), "early": (5, "Early fear"), "peak": (5.5, "Peak stress"), "fading": (7.5, "Fading fear (confirmed)"),
       "fading_unconfirmed": (5.5, "Fading fear (unconfirmed)"), "after": (4.5, "After fear")}
FKEYS = ("date", "vix", "vix_vix3m", "vrp", "vrp_pct", "vix_pct", "score", "label", "note", "phase", "phase_label", "window_years", "risk_flag", "premium_score", "phase_score")
def fear_at(d):
    """Market-fear reading on (or just before) date d: the run file's own reading when it is version 3, else recomputed
    from the daily history (0.3 x (3 + 4 x HAR premium percentile over 10 years) + 0.7 x phase score)."""
    m = RUNMKT.get(d)
    if m and m.get("vix") is not None and m.get("premium_score") is not None: return {k: m.get(k) for k in FKEYS}
    rows = [r for r in MH if r[0] <= d]
    if len(rows) < 250 or (D(d) - D(rows[-1][0])).days > 7: return None
    c = {k: i for i, k in enumerate(MHC)}; iv = c.get("vrp", 5); iph = c.get("phase", 6)
    w = [r for r in rows[-(2520 if len(rows) >= 2520 else 1260):] if r[iv] is not None]; x = rows[-1]
    pv = sum(1 for r in w if r[iv] < x[iv]) / len(w); pk = sum(1 for r in w if r[1] < x[1]) / len(w)
    ph = x[iph] if len(x) > iph and x[iph] in PH3 else None
    prem = 3 + 4 * pv; sc = round(0.3 * prem + 0.7 * PH3[ph][0], 1) if ph else round(prem, 1)
    return {"date": x[0], "vix": x[1], "vix_vix3m": round(x[1] / x[2], 3) if x[2] else None, "vrp": x[iv], "vrp_pct": round(pv * 100), "vix_pct": round(pk * 100), "score": sc,
            "label": "Supportive" if sc >= 6.5 else "Unsupportive" if sc <= 4.5 else "Neutral", "note": (m or {}).get("note") if (m or {}).get("premium_score") is not None else None,
            "phase": ph, "phase_label": PH3[ph][1] if ph else None, "window_years": round(len(w) / 252, 1), "risk_flag": ph == "early",
            "premium_score": round(prem, 1), "phase_score": PH3[ph][0] if ph else None}
num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)
e = lambda s: html.escape(str(s if s is not None else ""))
KIND = {"fund": "ETF", "index": "Index", "crypto": "Crypto"}
kind = lambda r: r.get("kind") or ("index" if r["sym"].startswith("^") else "crypto" if r["sym"].endswith("-USD") else "equity")
sc = lambda r, k: (r or {}).get(k, {}).get("score") if r else None
lab = lambda r, k: ((r or {}).get(k) or {}).get("label")
def tier(l):
    l = (l or "").lower()
    for t, i in (("strong", 4), ("favourable", 3), ("mostly favourable", 3), ("mixed", 2), ("neutral", 2), ("weak", 1), ("unfavourable", 1), ("poor", 0)):
        if l.startswith(t): return i
    return None
def slope(ys):  # least-squares slope per week
    p = [(i, y) for i, y in enumerate(ys) if num(y)]
    if len(p) < 3: return None
    n = len(p); mx = sum(i for i, _ in p) / n; my = sum(y for _, y in p) / n
    den = sum((i - mx) ** 2 for i, _ in p)
    return sum((i - mx) * (y - my) for i, y in p) / den if den else None
def streak(ys):  # consecutive weekly rises (+n) or falls (−n) ending now
    v = [y for y in ys if num(y)]; s = 0
    for a, b in zip(v[-2::-1], v[:0:-1]):
        d = b - a
        if abs(d) < .05: break
        if s == 0: s = 1 if d > 0 else -1
        elif (d > 0) == (s > 0): s += 1 if s > 0 else -1
        else: break
    return s

def horizon(base_d, label, key):
    """Compare the latest run with base_d, using every run in between for trends."""
    if base_d is None: return {"key": key, "label": label, "available": False}
    win = [d for d in RUNS if D(base_d) <= D(d) <= D(cur_d)]; BASE = DATA[base_d]; out = []
    for s, r in CUR.items():
        b = BASE.get(s); seq = [DATA[d].get(s) for d in win]
        lt = [sc(x, "long_term") for x in seq]; tm = [sc(x, "timing") for x in seq]
        ltv = [v for v in lt if num(v)]
        x = {"sym": s, "name": r.get("name"), "kind": kind(r), "lt": sc(r, "long_term"), "tm": sc(r, "timing"), "ltl": lab(r, "long_term"), "tml": lab(r, "timing"),
             "dlt": None, "dtm": None, "dpx": None, "lt_min": min(ltv) if ltv else None, "lt_max": max(ltv) if ltv else None,
             "lt_avg": round(sum(ltv) / len(ltv), 2) if ltv else None, "slope": slope(lt), "streak": streak(lt), "labels": [], "ind": [], "cross": None, "new": b is None}
        if b:
            if num(x["lt"]) and num(sc(b, "long_term")): x["dlt"] = round(x["lt"] - sc(b, "long_term"), 1)
            if num(x["tm"]) and num(sc(b, "timing")): x["dtm"] = round(x["tm"] - sc(b, "timing"), 1)
            if num(r.get("price")) and num(b.get("price")) and b["price"] > 0 and r.get("cur") == b.get("cur"): x["dpx"] = round((r["price"] / b["price"] - 1) * 100, 1)
            for k, n in (("long_term", "long-term"), ("timing", "timing")):
                if tier(lab(b, k)) is not None and tier(lab(r, k)) is not None and tier(lab(b, k)) != tier(lab(r, k)):
                    x["labels"].append({"what": n, "was": lab(b, k), "now": lab(r, k), "up": tier(lab(r, k)) > tier(lab(b, k))})
            for k, m in (r.get("metrics") or {}).items():
                q = (b.get("metrics") or {}).get(k) or {}
                if not m.get("ctx") and num(m.get("sc")) and num(q.get("sc")) and abs(m["sc"] - q["sc"]) >= 2:
                    path = [((y or {}).get("metrics") or {}).get(k, {}).get("sc") for y in seq]
                    p = [v for v in path if num(v)]
                    steady = len(p) >= 4 and (all(b2 >= a2 for a2, b2 in zip(p, p[1:])) or all(b2 <= a2 for a2, b2 in zip(p, p[1:])))
                    x["ind"].append({"k": k, "l": m.get("l", k), "was": q.get("d"), "now": m.get("d"), "dsc": round(m["sc"] - q["sc"], 1), "steady": steady})
            x["ind"] = sorted(x["ind"], key=lambda i: -abs(i["dsc"]))[:4]
            ev, ew = ((r.get("metrics") or {}).get("e200") or {}).get("v"), ((b.get("metrics") or {}).get("e200") or {}).get("v")
            if num(ev) and num(ew) and (ev >= 0) != (ew >= 0): x["cross"] = "above" if ev >= 0 else "below"
        out.append(x)
    def avg(rows, k, kd=None):
        v = [sc(r, k) for r in rows.values() if (kd is None or kind(r) == kd) and num(sc(r, k))]
        return round(sum(v) / len(v), 2) if v else None
    kinds = sorted({kind(r) for r in CUR.values()}, key=["equity", "fund", "index", "crypto"].index)
    def avg_px(kd):
        v = [x["dpx"] for x in out if x["kind"] == kd and num(x["dpx"])]
        return round(sum(v) / len(v), 1) if v else None
    agg = {kd: {"lt_was": avg(BASE, "long_term", kd), "lt_now": avg(CUR, "long_term", kd), "tm_was": avg(BASE, "timing", kd), "tm_now": avg(CUR, "timing", kd), "px": avg_px(kd)} for kd in kinds}
    # price and long-term score moving in opposite directions (price up while the business score falls, or the reverse)
    div = [x for x in out if num(x["dpx"]) and num(x["dlt"]) and ((x["dpx"] >= 3 and x["dlt"] <= -.3) or (x["dpx"] <= -3 and x["dlt"] >= .3))]
    path = [{"d": d, "lt": avg(DATA[d], "long_term"), "tm": avg(DATA[d], "timing")} for d in win]
    tiers_was = [tier(lab(r, "long_term")) for r in BASE.values()]; tiers_now = [tier(lab(r, "long_term")) for r in CUR.values()]
    cnt = lambda T: {n: sum(1 for t in T if t == i) for i, n in ((4, "Strong"), (3, "Favourable"), (2, "Mixed"), (1, "Weak"), (0, "Poor"))}
    top = lambda k, rev=True, n=5: sorted([x for x in out if num(x[k]) and abs(x[k]) >= .05], key=lambda x: x[k], reverse=rev)[:n]
    return {"key": key, "label": label, "available": True, "from": base_d, "to": cur_d, "weeks": len(win) - 1, "runs": len(win),
            "lt_up": top("dlt"), "lt_down": top("dlt", False), "tm_up": top("dtm"), "tm_down": top("dtm", False),
            "px_up": top("dpx"), "px_down": top("dpx", False), "price_vs_score": sorted(div, key=lambda x: -abs(x["dpx"]))[:8],
            "steady_up": sorted([x for x in out if num(x["slope"]) and x["slope"] >= .1], key=lambda x: -x["slope"])[:5] if len(win) >= 3 else [],
            "steady_down": sorted([x for x in out if num(x["slope"]) and x["slope"] <= -.1], key=lambda x: x["slope"])[:5] if len(win) >= 3 else [],
            "labels": [x for x in out if x["labels"]], "indicators": sorted([x for x in out if x["ind"]], key=lambda x: -max(abs(i["dsc"]) for i in x["ind"]))[:10],
            "crossings": [x for x in out if x["cross"]], "averages": agg, "path": path, "tiers_was": cnt(tiers_was), "tiers_now": cnt(tiers_now),
            "added": sorted(set(CUR) - set(BASE)), "removed": sorted(set(BASE) - set(CUR)), "rows": out}

prev_d = RUNS[-2] if len(RUNS) > 1 else None
month_base = None
if prev_d:
    older = [d for d in RUNS[:-1] if (D(cur_d) - D(d)).days >= 26]
    month_base = older[-1] if older else RUNS[0]
H = {"start": horizon(RUNS[0] if len(RUNS) > 1 else None, "Since the start", "start"),
     "month": horizon(month_base, "Last month", "month"),
     "week": horizon(prev_d, "Last week", "week")}
if H["month"]["available"] and (D(cur_d) - D(month_base)).days < 26: H["month"]["short"] = True

# current-state lists (not tied to a horizon)
alerts = []
for s, r in CUR.items():
    f = []
    ne = r.get("next_earnings")
    if ne and ne.get("date"):
        days = (D(ne["date"]) - D(cur_d)).days
        if 0 <= days <= 14: f.append(f"earnings on {fd(ne['date'])}" + ("" if ne.get("confirmed") else " (est.)"))
    if r.get("warning"): f.append("data warning: " + r["warning"])
    if f: alerts.append({"sym": s, "name": r.get("name"), "kind": kind(r), "flags": f})
wk = {x["sym"]: x for x in (H["week"].get("rows") or [])}; st = {x["sym"]: x for x in (H["start"].get("rows") or [])}
def prov(r): return bool((r or {}).get("long_term", {}).get("provisional")) if isinstance((r or {}).get("long_term"), dict) else False   # 12 Dec 2026: score on 40-70% data
watch = []
for s, r in CUR.items():
    lt, tm = sc(r, "long_term"), sc(r, "timing")
    if num(lt) and lt >= 6.2 and not prov(r) and num(tm) and (tm >= 6.2 or (num((wk.get(s) or {}).get("dtm")) and wk[s]["dtm"] >= 1)):
        watch.append({"sym": s, "name": r.get("name"), "kind": kind(r), "lt": lt, "tm": tm, "ltl": lab(r, "long_term"),
                      "streak": (st.get(s) or {}).get("streak") or 0})
watch = sorted(watch, key=lambda x: -(x["lt"] + x["tm"]))[:6]
if NEWGEN:   # names to look at first: the state changed since last week, else sound businesses inside or below their range
    watch, _pd = [], (DATA[prev_d] if prev_d else {})
    for s, r in CUR.items():
        dc, pv_ = DEC(r), DEC(_pd.get(s))
        if not dc: continue
        ch_ = pv_ is not None and pv_["state"] != dc["state"]
        if ch_ or dc["state"] in ("below", "in_range"):
            watch.append({"sym": s, "name": r.get("name"), "kind": kind(r), "state": dc["state"], "label": dc["label"], "was": pv_["label"] if ch_ else None, "expected": (dc.get("price") or {}).get("expected")})
    watch.sort(key=lambda x: (x["was"] is None, DORD[x["state"]], -(x["expected"] if num(x["expected"]) else -9)))
# ---------- one card per ticker: scores, their changes, groups and the indicator changes behind them ----------
KEYF = {"fund": ["ter", "aum", "ipe", "top10", "mdd", "cagr3"], "index": ["mdd", "sharpe", "cagr3", "e200", "mom"], "crypto": ["mdd", "sharpe", "cagr3", "e200", "mom"],
        "equity": ["peFwd", "fcfY", "roic", "op", "revCagr3", "e200"]}
def base_of(k): return H[k].get("from") if H[k]["available"] else None
def ind_moves(r, b, n=3):
    if not b: return [], []
    ch = []
    for k, m in (r.get("metrics") or {}).items():
        q = (b.get("metrics") or {}).get(k) or {}
        if not m.get("ctx") and num(m.get("sc")) and num(q.get("sc")) and abs(m["sc"] - q["sc"]) >= .5:
            ch.append([m.get("l", k), q.get("d"), m.get("d"), round(m["sc"] - q["sc"], 1)])
    ch.sort(key=lambda x: -abs(x[3]))
    return [x for x in ch if x[3] > 0][:n], [x for x in ch if x[3] < 0][:n]
TK = []
for s, r in CUR.items():
    kd = kind(r); d = {}
    for hk in ("week", "month", "start"):
        bd = base_of(hk); b = DATA[bd].get(s) if bd else None
        d[hk] = {"lt": round(sc(r, "long_term") - sc(b, "long_term"), 1) if b and num(sc(r, "long_term")) and num(sc(b, "long_term")) else None,
                 "tm": round(sc(r, "timing") - sc(b, "timing"), 1) if b and num(sc(r, "timing")) and num(sc(b, "timing")) else None,
                 "px": round((r["price"] / b["price"] - 1) * 100, 1) if b and num(r.get("price")) and num(b.get("price")) and b["price"] > 0 and r.get("cur") == b.get("cur") else None,
                 "label_was": lab(b, "long_term") if b and lab(b, "long_term") != lab(r, "long_term") else None}
    wb = DATA[base_of("week")].get(s) if base_of("week") else None; sb = DATA[base_of("start")].get(s) if base_of("start") else None
    gr = {}
    for g, o in (r.get("groups") or {}).items():
        if not num((o or {}).get("lt")): continue
        gw = ((wb or {}).get("groups") or {}).get(g) or {}; gs = ((sb or {}).get("groups") or {}).get(g) or {}
        gr[o.get("n") or g] = [o["lt"], round(o["lt"] - gw["lt"], 1) if num(gw.get("lt")) else None, round(o["lt"] - gs["lt"], 1) if num(gs.get("lt")) else None]
    scored = [(m.get("l", k), m.get("d"), m["sc"]) for k, m in (r.get("metrics") or {}).items() if num(m.get("sc")) and not m.get("ctx")]
    up_w, dn_w = ind_moves(r, wb); up_s, dn_s = ind_moves(r, sb)
    M = r.get("metrics") or {}
    pp = [(dd, DATA[dd][s]["price"]) for dd in RUNS if s in DATA[dd] and num(DATA[dd][s].get("price")) and DATA[dd][s].get("cur") == r.get("cur")]
    pv = [v for _, v in pp]
    px = {"now": r.get("price"), "cur": r.get("cur"), "d1": r.get("chg_1d"), "w1": r.get("chg_1w"), "m1": r.get("chg_1m"), "y1": r.get("chg_1y"),
          "runs": [[dd, v] for dd, v in pp], "lo": min(pv) if pv else None, "hi": max(pv) if pv else None,
          "from_hi": round((pv[-1] / max(pv) - 1) * 100, 1) if len(pv) > 1 and max(pv) > 0 else None}
    TK.append({"sym": s, "name": r.get("name"), "kind": kd, "price": r.get("price"), "cur": r.get("cur"), "px": px,
               "lt": sc(r, "long_term"), "tm": sc(r, "timing"), "ltl": lab(r, "long_term"), "tml": lab(r, "timing"), "chg": d, "groups": gr,
               "strong": [[a, b2] for a, b2, _ in sorted(scored, key=lambda x: -x[2])[:3]], "weak": [[a, b2] for a, b2, c in sorted(scored, key=lambda x: x[2])[:3] if c < 5],
               "ind_week": {"up": up_w, "down": dn_w}, "ind_start": {"up": up_s, "down": dn_s},
               "key": {M[k].get("l", k): M[k].get("d") for k in KEYF[kd] if k in M and M[k].get("d") not in (None, "∅")},
               "warning": r.get("warning"), "earnings": (r.get("next_earnings") or {}).get("date"), "direction": (r.get("timing") or {}).get("direction"), "crypto": r.get("crypto"), "trend_template": r.get("trend_template"),
               "decision": DEC(r), "decision_was": (lambda q: {"date": base_of("week"), "state": q["state"], "label": q["label"], "price": q.get("price")} if q else None)(DEC(wb))})
# IBD-style relative-strength rank inside the watchlist (stocks only, version-2 template files): percentile 1-99 of the
# weighted return (40% 3-month, 20% each 6/9/12-month), the closest free stand-in for Minervini's RS rank >= 70. Context, not scored.
_rw = [(t, t["trend_template"]["rs_w"]["w"]) for t in TK if isinstance(t.get("trend_template"), dict) and (t["trend_template"].get("rs_w") or {}).get("w") is not None]
if len(_rw) >= 10:
    _vals = sorted(v for _, v in _rw)
    for t, v in _rw:
        t["trend_template"] = dict(t["trend_template"], rs_rank=max(1, min(99, round(99 * sum(1 for x in _vals if x < v) / (len(_vals) - 1)))) if len(_vals) > 1 else None)
# data coverage of this run (11 Dec 2026, audit N03): how many long-term scores the coverage gate withheld, the median effective
# coverage, and the scored (weighted) indicators missing most often across stocks. Context lines (weight 0) and n/a are left out.
def coverage_of(rows):
    eq = [r for r in rows.values() if r.get("kind", "equity") == "equity" and not r.get("crypto") and r.get("metrics")]
    if not eq: return None
    held = [r["sym"] for r in eq if (r.get("long_term") or {}).get("label") == "Insufficient data"]
    provl = [r["sym"] for r in eq if (r.get("long_term") or {}).get("provisional")]   # (12 Dec 2026) scored on 40-70% of the data
    sector = [r["sym"] for r in eq if (r.get("long_term") or {}).get("label") == "Not scored (sector model)"]   # banks, insurers, REITs (M15)
    covs = sorted(x for x in ((r.get("long_term") or {}).get("coverage") for r in eq) if num(x))
    miss = {}
    for r in eq:
        for k, m in r["metrics"].items():
            if not isinstance(m, dict) or m.get("ctx"): continue
            ent = miss.setdefault(k, [m.get("l") or k, 0, 0]); ent[2] += 1
            if m.get("v") is None and m.get("sc") is None and m.get("d") == "∅": ent[1] += 1
    top = sorted(((l, round(100 * a / n)) for l, a, n in miss.values() if n and a), key=lambda x: -x[1])[:8]
    # (M14, 12 Dec 2026) correlation of the scored indicators across this run's stocks: pairs above 0.8 point at double counting
    import math
    vals = {}
    for r in eq:
        for k, m in r["metrics"].items():
            if isinstance(m, dict) and not m.get("ctx") and num(m.get("v")): vals.setdefault(k, {})[r["sym"]] = m["v"]
    def rho(a, b):
        ks = [x for x in a if x in b]
        if len(ks) < 20: return None
        def rank(d):
            o = sorted(ks, key=lambda x: d[x]); rk = {}
            for i, x in enumerate(o): rk[x] = i
            return [rk[x] for x in ks]
        ra, rb = rank(a), rank(b); ma, mb = sum(ra) / len(ra), sum(rb) / len(rb)
        sa = math.sqrt(sum((x - ma) ** 2 for x in ra)); sb = math.sqrt(sum((x - mb) ** 2 for x in rb))
        return sum((x - ma) * (y - mb) for x, y in zip(ra, rb)) / (sa * sb) if sa and sb else None
    keys = sorted(vals); lab = {k: (next(iter(r["metrics"][k].get("l") for r in eq if k in r["metrics"]), k)) for k in keys}
    pairs = []
    for i, a in enumerate(keys):
        for b in keys[i + 1:]:
            c = rho(vals[a], vals[b])
            if c is not None and abs(c) > .8: pairs.append((lab[a], lab[b], round(c, 2)))
    pairs.sort(key=lambda x: -abs(x[2]))
    return {"stocks": len(eq), "scored": sum(1 for r in eq if num((r.get("long_term") or {}).get("score"))), "withheld": held, "provisional": provl, "sector_model": sector, "correlated": pairs[:8], "median_coverage": covs[len(covs) // 2] if covs else None, "most_missing": top}
COV = coverage_of(CUR)
_dc = {}
for _r in CUR.values():
    if DEC(_r): _dc[DEC(_r)["state"]] = _dc.get(DEC(_r)["state"], 0) + 1
facts = {"date": cur_d, "engine": next((DEC(r)["engine"] for r in CUR.values() if DEC(r)), None), "states": _dc, "first_run": RUNS[0], "coverage": COV, "runs": len(RUNS), "count": len(CUR), "watch": watch, "alerts": alerts,
         "horizons": {k: {kk: vv for kk, vv in v.items() if kk != "rows"} for k, v in H.items()}, "tickers": TK,
         "crypto_cycle": ({a: {k: v for k, v in (r or {}).items()} for a, r in (CRY.get("assets") or {}).items()} | {"fng": CRY.get("fng")}) if CRY else None,
         "market_fear": {"now": fear_at(cur_d), **{hk: fear_at(H[hk]["from"]) if H[hk]["available"] else None for hk in ("week", "month", "start")},
                         "method": "Fear score = 0.3 × (3 + 4 × percentile over 10 years of the variance risk premium, VIX² − HAR-forecast realised variance of the S&P 500) + 0.7 × fear-phase score (calm 5, early fear 5 with a risk flag, peak stress 5.5, fading fear 7.5 when confirmed by credit, no new 20-day low and no bear state, else 5.5, after fear 4.5). Each stock uses 5 + (score − 5) × clip(beta, 0.5, 1.5), 10% of entry timing (not crypto). Holdout-tested on 2007–2016. Labels: Supportive ≥ 6.5, Unsupportive ≤ 4.5."}}
os.makedirs(A.out, exist_ok=True)
json.dump(facts, open(os.path.join(A.out, "review.json"), "w"), indent=1, ensure_ascii=False)

# ---------- page ----------
def col(s):  # same tier colours as Stock Verdict History
    if not num(s): return "var(--ink3)"
    return "var(--good)" if s >= 7.5 else "var(--ok)" if s >= 6.2 else "var(--warn)" if s >= 4.5 else "#ff9a6b" if s >= 3 else "var(--bad)"
dl = lambda v: "" if not num(v) or abs(v) < .05 else f'<span class="d {"u" if v > 0 else "n"}">{"▲" if v > 0 else "▼"}{abs(v):.1f}</span>'
pc = lambda v: "" if not num(v) else f'<span class="d {"u" if v >= 0 else "n"}">{v:+.1f}%</span>'
f1 = lambda v: f"{v:.1f}" if num(v) else "∅"
badge = lambda x: f'<span class="k">{KIND[x["kind"]]}</span>' if x["kind"] in KIND else ""
def ul(items, empty): return "<ul>" + ("".join(items) or f'<li class="mt">{empty}</li>') + "</ul>"
def li(x, right, sub=None): return f'<li><b>{e(x["sym"])}</b>{badge(x)} <span class="nm">{e(sub if sub is not None else x["name"])}</span><span class="r">{right}</span></li>'
def credit_read(cc):
    """Credit check (context only, never scored), version 2: ICE BofA option-adjusted spreads (FRED) as the main measure, bond funds vs
    Treasuries with the interest-rate effect removed as backup, the 10-year Treasury yield and a stocks-vs-credit line. Older files
    (no "version") only have plain fund ratios. Same rules as creditRead() in StockGlass index.html. Returns None without data."""
    _dmy = lambda d: f"{str(d)[8:10]}/{str(d)[5:7]}/{str(d)[:4]}" if d else ""   # 12 Dec 2026: dd/mm/yyyy, same as the pages
    if not cc: return None
    pc = lambda v: "∅" if v is None else f"{v:+.2f}%"
    pt = lambda v: "∅" if v is None else f"{v:+.2f} pt"
    def tone(c1, c4, t1, t4, up):
        if c1 is None and c4 is None: return None
        def f(c, t):
            if c is None: return "neu"
            if (c >= t) if up else (c <= -t): return "neg"
            if (c <= -t) if up else (c >= t): return "pos"
            return "neu"
        w, s = f(c4, t4), f(c1, t1)
        return s if w == "neu" else ("mix" if s != "neu" and s != w else w)
    W = {"pos": "lenders are calmer", "neg": "lenders are more worried", "neu": "little change", "mix": "the last week goes against the 4-week trend"}
    lvl = lambda x: "" if x.get("pct_3y") is None else "; already high versus the last 3 years" if x["pct_3y"] >= 80 else "; low versus the last 3 years" if x["pct_3y"] <= 20 else ""
    sp = cc.get("spreads") or {}; HY, IG, A, B = sp.get("hy"), sp.get("ig"), cc.get("hy_adj"), cc.get("ig_adj"); CQ = sp.get("ccc")
    L, C = [], []
    for X, nm, t1, t4, extra in ((HY, "High-yield credit spread", .2, .4, ""), (IG, "Investment-grade credit spread", .05, .1, " (the bonds of large, solid companies such as the AI hyperscalers sit here)"),
                                 (CQ, "CCC credit spread", .5, 1, None)):
        if not X or X.get("value") is None: continue
        k = tone(X.get("chg_1w"), X.get("chg_4w"), t1, t4, True)
        if extra is None:   # CCC: its own wording, no 3-year level note (same as creditRead in StockGlass)
            why = ("the riskiest borrowers pay sharply more: stress shows here first" if k == "neg" else "spread narrowing: weak borrowers find money more easily" if k == "pos"
                   else W[k]) + ("; above 12% = serious stress" if X["value"] >= 12 else "")
        else:
            why = ("spread widening: " + W["neg"] + extra if k == "neg" else "spread narrowing: " + W["pos"] if k == "pos" else W[k]) + lvl(X)
        L.append((nm, f'{X["value"]:.2f}% · {pt(X.get("chg_1w"))} over 1 week, {pt(X.get("chg_4w"))} over 4 weeks · higher than {X.get("pct_3y")}% of the last 3 years' + (f' (last value, {_dmy(X.get("date"))})' if X.get("stale") else ""),
                  k, why))
        C.append(k)
    if A or B:
        ka = tone(A.get("chg_1w"), A.get("chg_4w"), .5, 1, False) if A else None
        kb = tone(B.get("chg_1w"), B.get("chg_4w"), .25, .5, False) if B else None
        ks = [x for x in (ka, kb) if x]
        k = "neg" if "neg" in ks else "pos" if ks and all(x == "pos" for x in ks) else "mix" if "mix" in ks else "neu"
        L.append(("Bond funds vs Treasuries (rate-adjusted)", " · ".join(x for x in (f'high-yield {pc(A.get("chg_1w"))} / {pc(A.get("chg_4w"))}' if A else None,
                  f'investment-grade {pc(B.get("chg_1w"))} / {pc(B.get("chg_4w"))}' if B else None) if x) + " (1 / 4 weeks)", k,
                  "corporate bonds lag Treasuries even after removing the rate effect" if k == "neg" else "corporate bonds beat Treasuries after removing the rate effect" if k == "pos" else W[k]))
        if not HY and not IG: C.append(k)
    if not cc.get("version"):
        for key, nm, t1, t4, extra in (("hy", "High-yield bonds vs Treasuries (HYG/IEF, not rate-adjusted)", .5, 1, "; part of a move can come from interest rates"), ("ig", "Investment-grade bonds vs Treasuries (LQD/IEF)", .25, .5, "")):
            X = cc.get(key)
            if not X: continue
            k = tone(X.get("chg_1w"), X.get("chg_4w"), t1, t4, False)
            if k: L.append((nm, f'{pc(X.get("chg_1w"))} over 1 week, {pc(X.get("chg_4w"))} over 4 weeks', k, W[k] + extra)); C.append(k)
    S, U = cc.get("spx") or {}, cc.get("ust10")
    if U and U.get("chg_1w") is not None:
        y = U["chg_1w"]; k = ("neg" if (S.get("chg_1w") is not None and S["chg_1w"] < 0) else "pos") if y <= -.15 else "neg" if y >= .15 else "neu"
        L.append(("10-year Treasury yield", f'{U["value"]:.2f}% · {pt(U.get("chg_1w"))} over 1 week, {pt(U.get("chg_4w"))} over 4 weeks', k,
                  ("falling while stocks fall: safe-haven buying, investors moving into Treasuries" if k == "neg" else "falling: lower rates support stock valuations") if y <= -.15
                  else "rising: higher rates weigh on stock valuations" if y >= .15 else "little change in rates"))
    if S.get("chg_1w") is not None:
        s1 = S["chg_1w"]; w1 = HY.get("chg_1w") if HY else None
        a1 = A.get("chg_1w") if A else (cc.get("hy") or {}).get("chg_1w")
        weak = (w1 >= .1) if w1 is not None else (a1 is not None and a1 <= -.3)
        firm = (w1 <= -.1) if w1 is not None else (a1 is not None and a1 >= .3)
        k, w = (("neg", "stocks rising while credit weakens: the bond market does not confirm the rally") if s1 >= 1 and weak
                else ("mix", "stocks falling while credit holds: the selling is not confirmed by credit") if s1 <= -1 and firm else ("neu", "stocks and credit tell the same story"))
        L.append(("Stocks vs credit", f"S&P 500 {pc(s1)} over 1 week" + (f", high-yield spread {pt(w1)}" if w1 is not None else f", high-yield bonds {pc(a1)}" if a1 is not None else ""), k, w))
    bad = "neg" in C
    st = ("Widening", "var(--bad)") if bad else ("Easing", "var(--good)") if C and all(t == "pos" for t in C) else ("Mixed", "var(--warn)") if "mix" in C else ("Stable", "var(--ink2)")
    meaning = ("Bond investors are more cautious than stock investors right now. Credit stress has tended to come before or with weaker stocks; if it spreads to high-yield bonds, the fading-fear check turns negative and the fear score stays low." if bad
               else "Credit markets back the stock market: lenders are calm, which has tended to go with steadier stocks." if st[0] == "Easing" else "No clear message from credit markets.")
    note = ("Spreads: ICE BofA option-adjusted spreads (FRED). Fund prices also move with interest rates (high-yield fund ≈ 3 years of duration, investment-grade ≈ 8, Treasuries ≈ 7), so the fund line removes that effect; spreads measure credit risk directly."
            if cc.get("version") else "Bond-fund ratios with dividends; part of their moves can come from interest rates.")
    return {"status": st[0], "col": st[1], "lines": L, "date": cc.get("date"), "meaning": meaning, "note": note}

RD_COL = {"pos": ("Positive", "var(--good)"), "neg": ("Negative", "var(--bad)"), "neu": ("Neutral", "var(--ink2)"), "mix": ("Mixed", "var(--warn)")}
def rd(k, w): return f' → <b style="color:{RD_COL[k][1]}">{RD_COL[k][0]}</b><span class="sub">: {w}.</span>'

def card(title, body, note=""): return f'<section class="c"><h3>{title}</h3>{body}{f"<p class=sub>{note}</p>" if note else ""}</section>'
def spark(path):
    pts = [(i, p["lt"], p["tm"]) for i, p in enumerate(path)]
    if len(pts) < 2: return ""
    vals = [v for p in pts for v in p[1:] if num(v)]
    if not vals: return ""
    lo, hi = min(vals) - .3, max(vals) + .3
    W, Hh = 300, 60; n = len(pts) - 1; y = lambda v: Hh - 6 - (v - lo) / (hi - lo) * (Hh - 12)
    line = lambda j, c: '<path d="' + "".join(("M" if i == 0 else "L") + f"{6 + i * (W - 12) / n:.1f} {y(p[j]):.1f}" for i, p in enumerate(pts) if num(p[j])) + f'" fill="none" stroke="{c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
    return f'<svg class="sp" viewBox="0 0 {W} {Hh}" preserveAspectRatio="none" role="img" aria-label="Average scores over time"><line x1="0" x2="{W}" y1="{y(5):.1f}" y2="{y(5):.1f}" stroke="rgba(150,190,240,.25)" stroke-dasharray="3 4"/>{line(1, "var(--lt)")}{line(2, "var(--tm)")}</svg><p class="sub"><span style="color:var(--lt)">— average long-term</span> · <span style="color:var(--tm)">— average timing</span> · scale {lo + .3:.1f}–{hi - .3:.1f}</p>'
HZ_ORDER = (("start", "Since the start"), ("month", "Last month"), ("week", "Last week"))
def hz_groups():
    """Horizons grouped by their first run, longest first; each group = (keys, labels). An unavailable horizon stays alone."""
    out = []
    for k, nm in HZ_ORDER:
        if H[k]["available"] and out and H[out[-1][0][0]]["available"] and H[out[-1][0][0]]["from"] == H[k]["from"]:
            out[-1][0].append(k); out[-1][1].append(nm)
        else: out.append(([k], [nm]))
    return out
def sections_html():
    html_ = ""
    for keys, names in hz_groups():
        nts, seen = [], set()
        for k in keys:
            t = notes_for(k).strip()
            if t and t not in seen: seen.add(t); nts.append(t)
        last = keys[-1]   # the shortest horizon of the group: its data are the same as the others'
        html_ += section(H[last], label=" · ".join(names), also=[k for k in keys if k != last], nt="\n".join(nts))
    return html_
def nav_html():
    return "".join(f'<a href="#{keys[-1]}">{" · ".join(names)}</a>' for keys, names in hz_groups())
def notes_for(k):
    f = getattr(A, f"notes_{k}") or (A.notes if k == "week" else None)
    return open(f, encoding="utf-8").read() if f and os.path.exists(f) else ""
KN = {"equity": "Stocks", "fund": "ETFs", "index": "Indices", "crypto": "Crypto"}
def section(h, label=None, also=(), nt=None):
    k = h["key"]; nt = notes_for(k) if nt is None else nt
    label = label or h["label"]; anchors = "".join(f'<span id="{a}"></span>' for a in also)
    if not h["available"]:
        why = "Needs at least two weekly runs." if k != "month" else "Needs at least two weekly runs; a full month of history from four weeks on."
        return f'<section class="hz" id="{k}"><h2>{h["label"]}</h2>{f"<div class=c>{nt}</div>" if nt else ""}<p class="sub">{why} Data so far: {len(RUNS)} run{"s" if len(RUNS) != 1 else ""} since {fd(RUNS[0])}.</p></section>'
    sub = f'{fd(h["from"])} → {fd(h["to"])} · {h["weeks"]} week{"s" if h["weeks"] != 1 else ""}' + (" · history shorter than a month so far" if h.get("short") else "")
    mv = lambda xs, key, sco: [li(x, dl(x[key]) + f' <i style="color:{col(x[sco])}">{f1(x[sco])}</i>') for x in xs]
    pxl = lambda xs: [li(x, pc(x["dpx"])) for x in xs]
    labs = [li(x, "", "; ".join(f'{l["what"]}: {l["was"]} → {l["now"]}' for l in x["labels"])) for x in h["labels"]]
    inds = [li(x, "", "; ".join(f'{i["l"]} {i["was"]} → {i["now"]} ({i["dsc"]:+.1f}{", steady" if i["steady"] else ""})' for i in x["ind"])) for x in h["indicators"]]
    cross = [li(x, "", f'moved {x["cross"]} its 200-day average') for x in h["crossings"]]
    aver = "".join(f'<tr><td>{KN[kd]}</td><td>{f1(a["lt_was"])} → <b style="color:{col(a["lt_now"])}">{f1(a["lt_now"])}</b></td><td>{f1(a["tm_was"])} → <b style="color:{col(a["tm_now"])}">{f1(a["tm_now"])}</b></td><td>{pc(a.get("px")) or "–"}</td></tr>' for kd, a in h["averages"].items())
    tw, tn = h["tiers_was"], h["tiers_now"]
    tiers = " · ".join(f'{n} {tw[n]}→{tn[n]}' for n in tn if tw[n] or tn[n])
    body = f'<div class="c"><h3>Watchlist averages</h3><div class="tw"><table><tr><th></th><th>Long-term</th><th>Timing</th><th>Avg price</th></tr>{aver}</table></div><p class="sub">Long-term labels: {tiers}</p>{spark(h["path"]) if h["runs"] > 2 else ""}</div>'
    grid = (card("Long-term score up", ul(mv(h["lt_up"], "dlt", "lt"), "No rise.")) + card("Long-term score down", ul(mv(h["lt_down"], "dlt", "lt"), "No fall."))
            + card("Timing up", ul(mv(h["tm_up"], "dtm", "tm"), "No rise.")) + card("Timing down", ul(mv(h["tm_down"], "dtm", "tm"), "No fall."))
            + card("Best price change", ul(pxl(h["px_up"]), "∅")) + card("Worst price change", ul(pxl(h["px_down"]), "∅")))
    if h.get("price_vs_score"):
        grid += card("Price and score diverging", ul([li(x, f'price {pc(x["dpx"])} · LT {dl(x["dlt"])}') for x in h["price_vs_score"]], ""), "Price moved 3%+ one way while the long-term score moved 0.3+ the other way.")
    if h["runs"] >= 3:
        grid += card("Steadily improving", ul([li(x, f'{x["slope"]:+.2f}/wk <i style="color:{col(x["lt"])}">{f1(x["lt"])}</i>') for x in h["steady_up"]], "None yet."), "Long-term score trend per week (least-squares slope over every run).")
        grid += card("Steadily weakening", ul([li(x, f'{x["slope"]:+.2f}/wk <i style="color:{col(x["lt"])}">{f1(x["lt"])}</i>') for x in h["steady_down"]], "None."))
    grid += card("Label changes", ul(labs, "No label changed.")) + card("Indicators that moved most", ul(inds, "No scored indicator moved by 2+ points."), "Score change out of 10; “steady” = moved the same way in every run of the period.")
    if cross: grid += card("200-day average crossings", ul(cross, ""))
    extra = ""
    if h["added"] or h["removed"]: extra = f'<p class="sub">{"Added: " + ", ".join(h["added"]) + ". " if h["added"] else ""}{"Removed: " + ", ".join(h["removed"]) + "." if h["removed"] else ""}</p>'
    fa, fb = fear_at(h["from"]), fear_at(h["to"])
    fl = (f'<p class="sub">Market fear: VIX {fa["vix"]:.1f} → {fb["vix"]:.1f} · fear score {fa["score"]:.1f} → {fb["score"]:.1f} ({e(fb["label"]).lower()}' + (f'; phase {e(fa.get("phase_label") or "?").lower()} → {e(fb["phase_label"]).lower()}' if fb.get("phase_label") else "") + ')</p>' if fa and fb else "")
    return f'<section class="hz" id="{k}">{anchors}<h2>{label} <span class="sub">{sub}</span></h2>{f"<div class=c>{nt}</div>" if nt else ""}{fl}{body}<div class="g2">{grid}</div>{extra}</section>'

wkrows = {x["sym"]: x for x in (H["week"].get("rows") or [])}; strows = {x["sym"]: x for x in (H["start"].get("rows") or [])}
tables = ""
for kd, n in KN.items():
    xs = sorted([(s, r) for s, r in CUR.items() if kind(r) == kd], key=lambda t: (prov(t[1]), -(sc(t[1], "long_term") if num(sc(t[1], "long_term")) else -1)))   # provisional scores after full ones
    if not xs: continue
    tr = "".join(f'<tr><td><b>{e(s)}</b><small>{e(r.get("name"))}</small></td><td style="color:{col(sc(r, "long_term"))}">{f1(sc(r, "long_term"))}{"<small> prov.</small>" if prov(r) else ""}{dl((wkrows.get(s) or {}).get("dlt"))}</td>'
                 f'<td style="color:{col(sc(r, "timing"))}">{f1(sc(r, "timing"))}{dl((wkrows.get(s) or {}).get("dtm"))}</td><td>{dl((strows.get(s) or {}).get("dlt")) or "–"}</td><td>{(f"{r['price']:,.2f}" if num(r.get("price")) else "∅")}<small>{e(r.get("cur") or "")}</small></td><td>{pc(r.get("chg_1w"))}</td><td>{pc((strows.get(s) or {}).get("dpx")) or "–"}</td></tr>' for s, r in xs)
    tables += f'<section class="c"><h3>{n} <span class="sub">{len(xs)}</span></h3><div class="tw"><table><tr><th></th><th>Long-term</th><th>Timing</th><th>LT since start</th><th>Price</th><th>1 week</th><th>Price since start</th></tr>{tr}</table></div></section>'
watch_html = "" if NEWGEN else ul([li(x, f'<i style="color:{col(x["lt"])}">{f1(x["lt"])}</i> <i style="color:{col(x["tm"])}">{f1(x["tm"])}</i>', f'{x["name"]} · {x["ltl"]}' + (f' · improving {x["streak"]} weeks' if x["streak"] >= 2 else "")) for x in watch],
                "No name combines a favourable long-term score with favourable timing this week.")
alert_html = ul([li(x, "", "; ".join(x["flags"])) for x in alerts], "Nothing notable.")
INTERP = {}
if A.interp and os.path.exists(A.interp):
    try: INTERP = {k.upper(): v for k, v in json.load(open(A.interp, encoding="utf-8")).items()}
    except Exception: INTERP = {}
def tcard(t):
    c = t["chg"]; parts = []
    def ch(hk, nm):
        x = c[hk]; bits = [f"long-term {dl(x['lt'])}" if num(x["lt"]) and abs(x["lt"]) >= .05 else "", f"timing {dl(x['tm'])}" if num(x["tm"]) and abs(x["tm"]) >= .05 else "", f"price {pc(x['px'])}" if num(x["px"]) else ""]
        bits = [b for b in bits if b]
        return f'<span class="hz2"><em>{nm}</em> {" · ".join(bits) if bits else "<span class=sub>no change</span>"}</span>' if (H[hk]["available"]) else ""
    hz, seen = "", set()   # one chip per distinct period (week, month and start can share the same first run)
    for hk, nm in (("week", "Week"), ("month", "Month"), ("start", "Since start")):
        if H[hk]["available"] and H[hk]["from"] in seen: continue
        if H[hk]["available"]: seen.add(H[hk]["from"])
        if hk == "month" and H["start"]["available"] and H["month"]["available"] and H["start"]["from"] == H["month"]["from"]: nm = "Since start"
        hz += ch(hk, nm)
    grs = sorted(t["groups"].items(), key=lambda g: -g[1][0])
    gtxt = " · ".join(f'{e(n)} <b style="color:{col(v[0])}">{v[0]:.1f}</b>{dl(v[1])}' for n, v in grs)
    def mv(lst, cls): return "; ".join(f'{e(a)} {e(b)} → {e(n)}' for a, b, n, _ in lst)
    iw, ist = t["ind_week"], t["ind_start"]
    chg = ""
    if iw["up"] or iw["down"]:
        chg += f'<p class="ic"><em>This week</em> {"<span class=u>▲ " + mv(iw["up"], "u") + "</span>" if iw["up"] else ""}{" " if iw["up"] and iw["down"] else ""}{"<span class=n>▼ " + mv(iw["down"], "n") + "</span>" if iw["down"] else ""}</p>'
    if (ist["up"] or ist["down"]) and H["start"]["available"] and H["start"]["runs"] > 2:
        chg += f'<p class="ic"><em>Since start</em> {"<span class=u>▲ " + mv(ist["up"], "u") + "</span>" if ist["up"] else ""}{" " if ist["up"] and ist["down"] else ""}{"<span class=n>▼ " + mv(ist["down"], "n") + "</span>" if ist["down"] else ""}</p>'
    key = " · ".join(f'{e(k)} <b>{e(v)}</b>' for k, v in t["key"].items())
    lbl = e(t["ltl"] or "") + (f' <span class="sub">(was {e(c["week"]["label_was"])})</span>' if c["week"]["label_was"] else "")
    # small "not scored" windows, one per subject (cycle, direction, Minervini template, earnings, warning)
    def tone(l):
        l = str(l or "")
        return "var(--good)" if l.startswith(("Long", "🟢")) else "var(--bad)" if l.startswith(("Short setups", "🔴")) else "var(--warn)" if ("risky" in l or l.startswith("🟡")) else "var(--ink2)"
    def mw(title, val, col, sub="", hz=""):
        return f'<div class="mw"><i>{e(title)}</i><b style="color:{col}">{val}</b>{f"<small>{sub}</small>" if sub else ""}{f"<em>{hz}</em>" if hz else ""}</div>'
    notes = []
    if t.get("crypto") and t["crypto"].get("phase_label"):
        cy = t["crypto"]; notes.append(mw("Crypto cycle", e(cy["phase_label"]) + (f", day {cy['phase_days']}" if cy.get("phase_days") else ""), "var(--ink)", f"MVRV {cy['mvrv']:.2f}" if cy.get("mvrv") is not None else "Bitcoin's cycle", "scored · long and short term"))
    if t.get("direction"): notes.append(mw("Direction", e(t["direction"]), tone(t["direction"]), "not scored", "short term · 2–12 wk"))
    TT = t.get("trend_template")
    if TT: notes.append(mw("Minervini template", f'{e(TT.get("verdict") or "")} {TT["passed"]}/{TT["total"]}' + (f' · full {TT["full_passed"]}/{TT["full_total"]}' if TT.get("full_total") else ""), "var(--good)" if TT.get("verdict") == "🟢" else "var(--bad)" if TT.get("verdict") == "🔴" else "var(--warn)",
                           (f'RS rank {TT["rs_rank"]} in watchlist · ' if TT.get("rs_rank") is not None else "")
                           + (("stop > 10%: too volatile" if TT.get("stop_over_10") else "stop guide −" + f'{TT["stop_pct"]:.1f}%') + " · " if TT.get("stop_pct") is not None else "")
                           + ("200-day falling · " if TT.get("falling_200") else "") + "not scored", "short term · 2–12 wk"))
    if t["earnings"]: notes.append(mw("Next earnings", e(t["earnings"]), "var(--ink)", "date · not scored", "short term · 2–12 wk"))
    if t["warning"]: notes.append(mw("Warning", "⚠ " + e(t["warning"]), "var(--bad)"))
    it = INTERP.get(t["sym"].upper())
    P = t["px"]
    def fp(v): return "∅" if not num(v) else (f"{v:,.0f}" if v >= 1000 else f"{v:,.2f}" if v >= 1 else f"{v:.4f}")
    pmk = " · ".join(f"{nm} {pc(P[k])}" for k, nm in (("w1", "1 week"), ("m1", "1 month"), ("y1", "1 year")) if num(P[k]))
    pline = f'<p class="pl"><em>Price</em> <b>{fp(P["now"])}</b> {e(P["cur"] or "")}{" · " + pmk if pmk else ""}</p>' if num(P["now"]) else ""
    pspark = ""
    if len(P["runs"]) >= 2:
        vs = [v for _, v in P["runs"]]; lo, hi = min(vs), max(vs); rg = (hi - lo) or 1; n = len(vs) - 1
        d = "".join(("M" if i == 0 else "L") + f"{4 + i * 292 / n:.1f} {30 - (v - lo) / rg * 24:.1f}" for i, v in enumerate(vs))
        lts = [sc(DATA[dd].get(t["sym"]), "long_term") for dd, _ in P["runs"]]; lv = [v for v in lts if num(v)]
        d2 = ""
        if len(lv) >= 2:
            l0, l1 = min(lv) - .2, max(lv) + .2
            d2 = "".join(("M" if i == 0 else "L") + f"{4 + i * 292 / n:.1f} {30 - (v - l0) / (l1 - l0) * 24:.1f}" for i, v in enumerate(lts) if num(v))
        pspark = (f'<svg class="ps" viewBox="0 0 300 34" preserveAspectRatio="none" role="img" aria-label="Price and long-term score at each weekly run"><path d="{d}" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round"/>'
                  + (f'<path d="{d2}" fill="none" stroke="var(--lt)" stroke-width="1.5" stroke-dasharray="4 3" stroke-linejoin="round"/>' if d2 else "")
                  + f'</svg><p class="sub ps2">— price at each run, {fp(lo)}–{fp(hi)}{" · " + format(P["from_hi"], "+.1f") + "% from the high" if num(P["from_hi"]) and P["from_hi"] < 0 else ""} · <span style="color:var(--lt)">- - long-term score</span></p>')
    return (f'<article class="tc" id="t-{e(t["sym"])}"><div class="th"><div class="tn"><b>{e(t["sym"])}</b>{badge(t)}<small>{e(t["name"])}</small></div>'
            f'<div class="ts"><span><i>LT</i><b style="color:{col(t["lt"])}">{f1(t["lt"])}</b>{dl(c["week"]["lt"])}</span><span><i>Timing</i><b style="color:{col(t["tm"])}">{f1(t["tm"])}</b>{dl(c["week"]["tm"])}</span></div></div>'
            f'<p class="tl">{lbl}{" · " + e(t["tml"]) if t["tml"] else ""}</p>'
            + pline + pspark + (f'<p class="it">{e(it)}</p>' if it else "")
            + (f'<p class="hzl">{hz}</p>' if hz else "") + f'<p class="gl">{gtxt}</p>' + chg
            + (f'<p class="kl">{key}</p>' if key else "") + (f'<div class="mws">{"".join(notes)}</div>' if notes else "") + "</article>")
cards = ""
for kd, n in KN.items():
    ts = sorted([t for t in TK if t["kind"] == kd], key=lambda t: -(t["lt"] if num(t["lt"]) else -1))
    if ts: cards += f'<h3 class="kh" id="each-{kd}">{n} <span class="sub">{len(ts)}</span></h3><div class="tg">' + "".join(tcard(t) for t in ts) + "</div>"
interp_note = "" if INTERP else '<p class="sub">The written interpretation for each ticker is added by the Friday evening review.</p>'
FN = fear_at(cur_d); fear_card = ""
if FN:
    fc = "var(--good)" if FN["score"] >= 6.5 else "var(--bad)" if FN["score"] <= 4.5 else "var(--warn)"
    chg = []
    for hk, nm in (("week", "1 week"), ("start", "since start")):
        if hk == "start" and H["week"]["available"] and H["start"]["available"] and H["start"]["from"] == H["week"]["from"]: continue
        fb = fear_at(H[hk]["from"]) if H[hk]["available"] else None
        if fb: chg.append(f'VIX {nm} {FN["vix"] - fb["vix"]:+.1f}')
    try:
        from regime import fear_zone as _fz
        _mkt = json.load(open(os.path.join(ROOT, "data", "market.json"))).get("market")
        _z = _fz(dict(FN, market=FN.get("market") or _mkt))
    except Exception:
        _z = None
    _zl = f'<p style="border-left:3px solid {_z["col"]};padding-left:8px"><b style="color:{_z["col"]}">Vs history: {e(_z["tag"])}</b>. {e(_z["txt"])}</p>' if _z else ""
    fear_card = card("Market fear (VIX)", f'<p><b style="color:{fc}">{e(FN["label"])}</b> · score <b style="color:{fc}">{FN["score"]:.1f}</b>/10</p>' + _zl
        + (f'<p>Fear phase: <b>{e(FN["phase_label"])}</b>' + (f' ({FN["phase_score"]}/10)' if FN.get("phase_score") is not None else "") + (" · high-risk entry" if FN.get("risk_flag") else "") + (f' · premium {FN["premium_score"]}/10' if FN.get("premium_score") is not None else "") + '</p>' if FN.get("phase_label") else "")
        + f'<p>VIX {FN["vix"]:.1f}, higher than {FN["vix_pct"]}% of the last {round(FN.get("window_years") or 5)} years' + (f' · VIX/VIX3M {FN["vix_vix3m"]:.2f}' if FN.get("vix_vix3m") else "") + f'. Variance risk premium higher than {FN["vrp_pct"]}% of the last {round(FN.get("window_years") or 5)} years.'
        + (f' {" · ".join(chg)}.' if chg else "") + "</p>" + (f'<p class="sub">{e(FN["note"])}</p>' if FN.get("note") else ""),
        "Fear score = 0.3 premium (HAR variance risk premium, 10-year rank, mapped to 3–7) + 0.7 fear phase; scaled by each stock’s beta, 10% of entry timing (not crypto). Early fear is a high-risk entry, not the bottom; confirmed fading fear (credit easing, no new low, no bear market) was the best phase in both 2007–2016 and 2016–2026.")
credit_card = ""
try:
    _mk = json.load(open(os.path.join(ROOT, "data", "market.json")))
except Exception:
    _mk = {}
CRD = credit_read(_mk.get("credit_check"))
if CRD and CRD["lines"]:
    credit_card = card(f'Credit markets <span style="color:{CRD["col"]};font-size:13px">· {CRD["status"]}</span>',
        (lambda z: f'<p style="border-left:3px solid {z["col"]};padding-left:8px"><b style="color:{z["col"]}">Vs history: {e(z["tag"])}</b>. {e(z["txt"])}</p>' if z else "")(__import__("regime").credit_zone(_mk.get("credit_check")))
        + "".join(f'<p><b>{e(h)}</b>: {e(t)}{rd(k, e(w))}</p>' for h, t, k, w in CRD["lines"]) + f'<p>{e(CRD["meaning"])}</p>',
        f'Context, not scored · short and long term · close of {e(fd(CRD["date"]) if CRD["date"] else "?")}. {e(CRD["note"])} The fading-fear check still uses the plain high-yield/Treasury fund ratio.')
crypto_card = ""
if CRY and CRY.get("assets"):
    def _cl(a, nm):
        r = (CRY["assets"] or {}).get(a)
        if not r or not r.get("phase"): return ""
        lab = CRY["phases"][r["phase"]]["label"]
        ag, pa = r.get("phase_age") or {}, r.get("past_accumulation") or {}
        return (f'<p><b>{nm}</b>: {e(lab)}' + (f', day {ag["days"]} (since {e(fd(ag["since"]))}, price {ag["change_since_start"]:+.0f}% since)' if ag.get("days") else "")
                + (f' · MVRV {r["mvrv"]:.2f} · average cost {r["realized_price"]:,.0f} USD · price {r["price"]:,.0f}' if r.get("mvrv") is not None else "")
                + (f' · past accumulation phases lasted {pa["min_days"]}–{pa["max_days"]} days (median {pa["median_days"]})' if r.get("phase") == "accumulation" and pa.get("median_days") else "") + "</p>")
    btc = CRY["assets"].get("btc") or {}
    crypto_card = card("Crypto cycle", _cl("btc", "Bitcoin") + _cl("eth", "Ethereum")
        + (f'<p class="sub">{e(CRY["phases"][btc["phase"]]["note"])}</p>' if btc.get("phase") else "")
        + (f'<p class="sub">Crypto Fear &amp; Greed {CRY["fng"]["value"]} ({e(fd(CRY["fng"]["date"]))}), context only.</p>' if CRY.get("fng") else ""),
        "Phase from on-chain data (Coin Metrics): accumulation = price below holders' average cost (MVRV ≤ 1), distribution = MVRV in the top 10% of 4 years, else bull or bear by the 200-day average. Scored in the crypto long-term and timing scores; other coins use Bitcoin's phase.")
# ---- page (5 Dec 2026, owner's layout v2): search · one mini card per ticker (full analysis behind "Full analysis") · folded market cards ----
KB = {"fund": "ETF", "index": "Index", "crypto": "Crypto"}
# one name per sector: the runs mix Yahoo's names (Healthcare, Consumer Cyclical…) and Nasdaq's (Health Care, Consumer Discretionary…)
SECT = {"Health Care": "Healthcare", "Finance": "Financial Services", "Financials": "Financial Services", "Consumer Discretionary": "Consumer Cyclical",
        "Consumer Staples": "Consumer Defensive", "Telecommunications": "Communication Services", "Information Technology": "Technology",
        "Materials": "Basic Materials", "Miscellaneous": "Other"}
sector_of = lambda t: KB.get(t["kind"]) or SECT.get((CUR.get(t["sym"]) or {}).get("sector") or "", (CUR.get(t["sym"]) or {}).get("sector")) or "Other"
def bd(v, suf="", dec=1):   # change badge: ▲/▼ pill, "–" when no change
    if not num(v) or abs(v) < .05: return '<span class="bd z">–</span>'
    return f'<span class="bd {"u" if v > 0 else "n"}">{"▲" if v > 0 else "▼"} {abs(v):.{dec}f}{suf}</span>'
def pb(v): return '<span class="bd z">–</span>' if not num(v) else f'<span class="bd {"u" if v >= 0 else "n"}">{v:+.1f}%</span>'.replace("-", "−")
def fpx(v): return "∅" if not num(v) else (f"{v:,.0f}" if v >= 1000 else f"{v:,.2f}" if v >= 1 else f"{v:.4f}")
dm = lambda d: D(d).strftime("%d/%m/%Y")
def rpx(v): return "∅" if not num(v) else f"{v:,.0f}" if v >= 100 else f"{v:,.1f}" if v >= 10 else f"{v:,.2f}"   # range limits: no false precision
def short(n, sym):   # a name that fits one line: legal forms and "Holdings" left out
    n = re.sub(r"\s+Soci[ée]t[ée].*$", "", str(n or sym)); n = re.sub(r"\s*\((publ|The)\)", "", n, flags=re.I); o = None
    while o != n:
        o = n; n = re.sub(r"[\s,]+(Inc|Incorporated|Corp|Corporation|Company|Co|Ltd|Limited|LLC|PLC|N\.?V|S\.?A|S\.?p\.?A|S\.?E|A\.?G|A\.?S\.?A?|AB|KGaA|S\.?C\.?A|SGPS|Holdings?|Aktiengesellschaft)\.?$", "", n, flags=re.I).strip()
    return n or str(sym)
def wk1(t):   # 1-week price change from the price source, else against the previous run
    v = t["px"].get("w1"); R_ = t["px"]["runs"]
    return v if num(v) else (R_[-1][1] / R_[-2][1] - 1) * 100 if len(R_) >= 2 and R_[-2][1] else None
FAIL = {"oe": "cash earned", "cover": "interest cover", "debt": "debt", "due": "debt due", "dilution": "share count", "filings": "late or flagged filing"}
def rng(t): q = (t.get("decision") or {}).get("price") or {}; return f'<span class="nw">{rpx(q["low"])}–{rpx(q["high"])}</span>' if num(q.get("low")) else None
def line(t, sub, tag="summary", dot=False, mark=True):   # name and one detail · price · 1 week: the same three columns everywhere on the page
    dc = t.get("decision"); w = wk1(t); own = '<em class="own">owned</em>' if mark and t["sym"].upper() in OWNED else ""
    d_ = f'<u style="background:{DCOL[dc["state"]]}"></u>' if dot and dc else ""
    body = (f'<span class="n"><b>{d_}<q>{e(short(t["name"], t["sym"]))}</q>{own}</b><small>{sub}</small></span><span class="p">{fpx(t["price"])}<small>{e(t["cur"] or "")}</small></span>'
            f'<span class="c" style="color:{"var(--ink3)" if not num(w) or abs(w) < .05 else "var(--good)" if w > 0 else "var(--bad)"}">{"–" if not num(w) else f"{w:+.1f}%".replace("-", "−")}</span>')
    return f'<summary class="ln">{body}</summary>' if tag == "summary" else f'<button type="button" class="ln" data-go="t-{e(t["sym"])}">{body}</button>'
def sub_of(t):   # the one detail of a line inside its group
    dc, s_ = t.get("decision"), e(t["sym"])
    if not dc:
        cy = (t.get("crypto") or {}).get("phase_label"); return s_ + (f' · {e(cy)}' if cy else "") + (f' · long-term {f1(t["lt"])}, setup {f1(t["tm"])}' if num(t["lt"]) else f' · setup {f1(t["tm"])}' if num(t["tm"]) else " · no score")
    if rng(t): return f"{s_} · range {rng(t)}"
    if dc["state"] == "unsafe": return s_ + " · " + e(", ".join(FAIL[k] for k, v in (dc.get("safety") or {}).items() if v[0] is False))
    if dc["state"] == "weak": q = dc.get("quality") or {}; return f'{s_} · {q.get("passed", 0)} of {q.get("known", 0)} quality facts'
    return s_
def mcard(t):
    sym, c = t["sym"], t["chg"]; r = CUR.get(sym) or {}; P = t["px"]; runs = P["runs"]
    chip = sector_of(t)
    # three prices: when added (first run with this ticker), last week (previous run), now
    added = runs[0] if runs else None; now = runs[-1] if runs else None
    prev = runs[-2] if len(runs) >= 2 and runs[-2][0] != (added or [None])[0] else None
    if len(runs) == 2: prev = runs[0]
    w1 = (now[1] / runs[-2][1] - 1) * 100 if len(runs) >= 2 and runs[-2][1] else None
    sa = (now[1] / added[1] - 1) * 100 if len(runs) >= 2 and added[1] else None
    cell = lambda nm, x, cur="": f'<div><i>{nm}</i><em>{dm(x[0]) if x else "–"}</em><b>{fpx(x[1]) if x else "–"}</b>{f"<small>{e(cur)}</small>" if cur else ""}</div>'
    dc, dw = t.get("decision"), t.get("decision_was")
    dp = (dc or {}).get("price") or {}; pct = lambda v: "∅" if not num(v) else f"{v * 100:+.1f}%".replace("-", "−")
    head = (f'<div class="hd"><span class="nm">{e(t["name"] or "")}</span>' + (f'<span class="chip">{e(chip)}</span>' if chip else "") + "</div>"
            + ("" if dc else f'<div class="sc"><div class="st"><i>Long-term</i><div class="v"><b style="color:{col(t["lt"])}">{f1(t["lt"])}</b>{bd(c["week"]["lt"])}</div></div>'
            f'<div class="st"><i>Timing</i><div class="v"><b style="color:{col(t["tm"])}">{f1(t["tm"])}</b>{bd(c["week"]["tm"])}</div></div></div>')
            + f'<div class="pr">{cell("Added", added)}{cell("Last run", prev)}{cell("Now", now, P.get("cur") or "")}</div>'
            f'<div class="ch"><span>Since last run{pb(w1)}</span><span>Since added{pb(sa)}</span></div>')
    # ---- full analysis (the former big card, regrouped) ----
    lw = c["week"].get("label_was")
    labs = (f'<div class="lb"><span style="color:{col(t["lt"])}">{e(t["ltl"] or "")}</span>' + (f'<span style="color:{col(t["tm"])}">{e(t["tml"])}</span>' if t["tml"] else "")
            + (f'<span class="was">was {e(lw)}</span>' if lw else "") + "</div>")
    it = INTERP.get(sym.upper())
    sec = lambda h, body, cls="": f'<section class="sec {cls}"><h4>{h}</h4>{body}</section>'
    out = [] if dc else [labs]
    if dc:
        kv = lambda k, v: f'<div class="kv"><i>{k}</i><b>{v}</b></div>'; bs, sz, ql = dc.get("base") or {}, dc.get("size") or {}, dc.get("quality") or {}; sf = dc.get("safety") or {}
        nm_ = {"oe": "cash earned", "cover": "interest cover", "debt": "debt", "due": "debt due", "dilution": "share count", "filings": "filings"}
        bad_ = [nm_[k] for k, v in sf.items() if v[0] is False]; unk_ = [nm_[k] for k, v in sf.items() if v[0] is None]
        out.append(sec("Decision file", f'<p class="ds" style="color:{DCOL[dc["state"]]}">{e(dc["label"])}</p>' + (f'<p class="leg">{e(". ".join(dc["reasons"]))}.</p>' if dc.get("reasons") else "") + '<div class="kg">'
            + kv("Base case, a year", pct(dp.get("expected"))) + kv("Growth the price assumes", pct(dp.get("implied"))) + kv("Sales growth delivered", pct(dp.get("growth")))
            + kv("Price ÷ owner earnings", f'{dp["multiple"]:.1f}×' if num(dp.get("multiple")) else "∅") + kv("Quality", f'{e(ql.get("level") or "∅")} ({ql.get("passed", 0)} of {ql.get("known", 0)})' if ql else "∅")
            + kv("Safety", (f'{sum(v[0] is True for v in sf.values())} of {len(sf)} met' + (f'; not met: {", ".join(bad_)}' if bad_ else "") + (f'; unknown: {", ".join(unk_)}' if unk_ else "")) if sf else "∅")
            + kv("Largest position", f'{sz["max_weight"] * 100:.1f}%' if num(sz.get("max_weight")) else "∅") + kv("Accounts to", e(fd(bs["end"])) if bs.get("end") else "∅") + "</div>"))
    if it: out.append(sec("This week", f'<p class="note">{e(it)}</p>'))
    if len(runs) >= 2:
        vs = [v for _, v in runs]; lo, hi = min(vs), max(vs); rg = (hi - lo) or 1; n = len(vs) - 1
        d = "".join(("M" if k == 0 else "L") + f"{4 + k * 292 / n:.1f} {36 - (v - lo) / rg * 30:.1f}" for k, v in enumerate(vs))
        lts = [sc(DATA[dd].get(sym), "long_term") for dd, _ in runs]; lv = [v for v in lts if num(v)]; d2 = ""
        if len(lv) >= 2:
            l0, l1 = min(lv) - .2, max(lv) + .2
            d2 = "".join(("M" if k == 0 else "L") + f"{4 + k * 292 / n:.1f} {36 - (v - l0) / (l1 - l0) * 30:.1f}" for k, v in enumerate(lts) if num(v))
        out.append(sec("Price at each run", f'<svg viewBox="0 0 300 40" preserveAspectRatio="none" role="img" aria-label="Price and long-term score at each run"><path d="{d}" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round"/>'
                       + (f'<path d="{d2}" fill="none" stroke="var(--lt)" stroke-width="1.5" stroke-dasharray="4 3"/>' if d2 else "")
                       + f'</svg><p class="leg">— price {fpx(lo)}–{fpx(hi)}{" · " + format(P["from_hi"], "+.1f") + "% from the high" if num(P.get("from_hi")) and P["from_hi"] < 0 else ""} · <span style="color:var(--lt)">- - long-term score</span></p>'))
    if t["groups"]:
        G = sorted(t["groups"].items(), key=lambda g: -(g[1][0] if num(g[1][0]) else -1))
        out.append(sec("Older score by group" if dc else "Score by group", "".join(f'<div class="gr"><span>{e(nm)}</span><b style="color:{col(v[0])}">{f1(v[0])}</b>{bd(v[1])}<i><s style="width:{(v[0] or 0) * 10:.0f}%;background:{col(v[0])}"></s></i></div>' for nm, v in G)))
    mv = lambda L: "".join(f'<div class="mr"><span>{e(a)}</span><em>{e(b)} → {e(nn)}</em>{bd(dd)}</div>' for a, b, nn, dd in L) or '<p class="leg">No indicator moved meaningfully.</p>'
    iw, ist = t["ind_week"], t["ind_start"]
    if iw["up"] or iw["down"] or ist["up"] or ist["down"]:
        out.append(sec("What moved", '<div class="tabs" role="tablist"><button type="button" class="on" data-t="w">This week</button><button type="button" data-t="s">Since added</button></div>'
                       f'<div class="tp" data-p="w">{mv(iw["down"] + iw["up"])}</div><div class="tp hid" data-p="s">{mv(ist["down"] + ist["up"])}</div>'))
    if t["key"]: out.append(sec("Key figures", '<div class="kg">' + "".join(f'<div class="kv"><i>{e(k)}</i><b>{e(v)}</b></div>' for k, v in t["key"].items()) + "</div>"))
    swl = lambda L: "".join(f'<li><span>{e(a)}</span><b>{e(b)}</b></li>' for a, b in L)
    if t.get("strong") or t.get("weak"):
        out.append('<section class="sec sw">' + (f'<div><h5 style="color:var(--good)">Strongest</h5><ul>{swl(t["strong"])}</ul></div>' if t.get("strong") else "")
                   + (f'<div><h5 style="color:var(--bad)">Weakest</h5><ul>{swl(t["weak"])}</ul></div>' if t.get("weak") else "") + "</section>")
    def tone(l):
        l = str(l or "")
        return "var(--good)" if l.startswith(("Long", "🟢")) else "var(--bad)" if l.startswith(("Short setups", "🔴")) else "var(--warn)" if ("risky" in l or l.startswith("🟡")) else "var(--ink2)"
    tile = lambda ti, val, colr, sub="": f'<div><i>{e(ti)}</i><b style="color:{colr}">{val}</b>{f"<small>{sub}</small>" if sub else ""}</div>'
    cx = []
    if t.get("crypto") and t["crypto"].get("phase_label"):
        cy = t["crypto"]; cx.append(tile("Crypto cycle", e(cy["phase_label"]) + (f", day {cy['phase_days']}" if cy.get("phase_days") else ""), "var(--ink)", (f"MVRV {cy['mvrv']:.2f}" if cy.get("mvrv") is not None else "Bitcoin's cycle") + " · scored"))
    TT = t.get("trend_template")
    if TT: cx.append(tile("Minervini template", f'{e(TT.get("verdict") or "")} {TT["passed"]}/{TT["total"]}' + (f' · full {TT["full_passed"]}/{TT["full_total"]}' if TT.get("full_total") else ""),
                          "var(--good)" if TT.get("verdict") == "🟢" else "var(--bad)" if TT.get("verdict") == "🔴" else "var(--warn)",
                          " · ".join(x for x in [f'RS rank {TT["rs_rank"]}' if TT.get("rs_rank") is not None else "",  "200-day falling" if TT.get("falling_200") else ""] if x)))
    if t.get("direction") and not dc: cx.append(tile("Direction", e(t["direction"]), tone(t["direction"]), "short term · 2–12 wk"))
    if dc and num(t["lt"]): cx.append(tile("Older scores", f'{f1(t["lt"])} · {f1(t["tm"])}', "var(--ink2)", "long-term · setup, comparison only"))
    if t["earnings"]: cx.append(tile("Next earnings", e(fd(t["earnings"]) if len(str(t["earnings"])) == 10 else t["earnings"]), "var(--ink)", "short term · 2–12 wk"))
    if t["warning"]: cx.append(tile("Warning", "⚠ " + e(t["warning"]), "var(--bad)"))
    if cx: out.append(sec("Context · not scored", '<div class="cx">' + "".join(cx) + "</div>"))
    q = e((sym + " " + (t["name"] or "") + " " + chip).lower())
    was_ = f'<span class="leg">Last week: {DTXT[dw["state"]].lower()}</span>' if dc and dw and dw["state"] != dc["state"] else ""
    return (f'<details class="mc" id="t-{e(sym)}" data-q="{q}" data-s="{e(chip or "Other")}">{line(t, sub_of(t))}<div class="ex">{was_}{head}{"".join(out)}</div></details>')
def _ord(t):   # decision state first, then the base-case return; funds, indices and crypto after the stocks by their score
    q = t.get("decision")
    return (0, DORD[q["state"]], -((q.get("price") or {}).get("expected") if num((q.get("price") or {}).get("expected")) else -9)) if q else (1, 0, -(t["lt"] if num(t["lt"]) else -1))
ALL = sorted(TK, key=_ord)
def fold(title, body):
    return f'<details class="fc"><summary><span class="ht">{title}</span><span class="chev" aria-hidden="true"></span></summary>{body}</details>'
def refold(html_):   # the market cards are built with card(); turn each into a folded <details>
    if not html_: return ""
    t0 = html_.index("<h3>") + 4; t1 = html_.index("</h3>")
    return fold(html_[t0:t1], html_[t1 + 5:-len("</section>")])
# ---- the page's order: counts, changes, the owner's stocks, close to a limit, then one group per state ----
HDR = '<div class="ln lh"><span class="n">Stock</span><span class="p">Price</span><span class="c">1 week</span></div>'; HD2 = f'<div class="two">{HDR}{HDR}</div>'
STK = [t for t in ALL if t.get("decision")]; REST = [t for t in ALL if not t.get("decision")]
cnt = lambda *k: sum(1 for t in STK if t["decision"]["state"] in k)
def box(title, body, sub=""): return f'<section class="bx"><h2>{title}</h2>{f"<p class=sub>{sub}</p>" if sub else ""}{body}</section>'
def limit(t):   # distance to the nearest limit of the range, in % of that limit; sound businesses only
    q = t["decision"].get("price") or {}
    if not num(q.get("low")) or not num(t["price"]): return None
    pn = q.get("price") if num(q.get("price")) else t["price"]; lo, hi = q["low"], q["high"]
    if pn < lo: return (1 - pn / lo) * 100, "{} below the range"
    if pn > hi: return (pn / hi - 1) * 100, "{} above the range"
    a_, b_ = (pn / lo - 1) * 100, (1 - pn / hi) * 100
    return (a_, "Inside, {} over the low end") if a_ <= b_ else (b_, "Inside, {} under the high end")
def pc1(v): return "under 1%" if v < 1 else f"{v:.0f}%"
top_ = pair_ = ""
if STK:
    tl = lambda n, txt, go, colr: f'<button type="button" class="tl" data-open="{go}"><b style="color:{colr}">{n}</b><span>{txt}</span></button>'
    top_ = ('<div class="tls">' + tl(cnt("below", "in_range"), "below or inside the range", "g-below", "var(--good)") + tl(cnt("price_high"), "above the range", "g-price_high", "var(--warn)")
            + tl(cnt("unsafe", "weak"), "not safe or low quality", "g-unsafe", "var(--bad)") + tl(cnt("none"), "no conclusion", "g-none", "var(--ink2)") + "</div>")
    chg_ = [t for t in STK if t.get("decision_was") and t["decision_was"]["state"] != t["decision"]["state"]]
    seen_ = any(t.get("decision_was") for t in STK)
    top_ += box("What changed this week", HDR + "".join(line(t, f'{DTXT[t["decision_was"]["state"]]} → {DTXT[t["decision"]["state"]].lower()}', "b", True) for t in chg_) if chg_
                else f'<p class="none">{"No stock changed state." if seen_ else "This is the first run with states: changes appear from the next one."}</p>')
def why_none(t):   # the no-conclusion stocks by the reason that would have to be solved
    r0 = (t["decision"]["reasons"] or ["?"])[0]
    return ("Needs its own sector model" if r0.startswith("Needs") else "A figure is missing in the free sources" if r0.startswith(("missing in", "no share", "no price", "no annual")) else "Accounts too old" if r0.startswith("accounts too old")
            else "Pay in shares decides the result" if r0.startswith("pay in shares") else "Heavy investment decides the result" if r0.startswith(("a year of heavy", "owner earnings")) else "Other: too few facts or figures that disagree")
WHY = {"Needs its own sector model": "sector model needed", "A figure is missing in the free sources": "a figure is missing", "Accounts too old": "accounts too old", "Pay in shares decides the result": "pay in shares unknown",
       "Heavy investment decides the result": "heavy investment"}
if OWNED:
    own_ = [t for t in ALL if t["sym"].upper() in OWNED]; miss_ = sorted(OWNED - {t["sym"].upper() for t in ALL})
    if own_: pair_ += box("Your stocks", HDR + "".join(line(t, (DTXT[t["decision"]["state"]] + (f' · {rng(t)}' if rng(t) else f': {WHY.get(why_none(t), "figures disagree" if "differ" in " ".join(t["decision"]["reasons"]) or "disagree" in " ".join(t["decision"]["reasons"]) else "too little data")}' if t["decision"]["state"] == "none" else "")) if t.get("decision") else sub_of(t), "b", True, False) for t in own_)
                         + (f'<p class="leg">Not on the watchlist: {e(", ".join(miss_))}.</p>' if miss_ else ""))
if STK:
    near_ = sorted(((limit(t), t) for t in STK if limit(t) and limit(t)[0] <= 5), key=lambda x: x[0][0])
    pair_ += box("Close to a range limit", HDR + "".join(line(t, (lambda x: x[:1].upper() + x[1:])(l[1].format(pc1(l[0]))), "b", True) for l, t in near_[:8]) if near_ else '<p class="none">No sound business is within 5% of a limit.</p>',
                f'Within 5% of a limit{f", the 8 closest of {len(near_)}" if len(near_) > 8 else ""}. The range moves with the price at each run.' if near_ else "")
top_ += f'<div class="pair">{pair_}</div>' if pair_ else ""
def two(L): return f'<div class="two">{"".join(mcard(t) for t in L)}</div>'   # one column on a phone, two on a wide screen
def grp(k, title, L, body=None): return "" if not L else f'<details class="gp" id="g-{k}"><summary><span class="ht">{title}</span><b>{len(L)}</b><span class="chev" aria-hidden="true"></span></summary>{HD2}{body if body is not None else two(L)}</details>'
_nn = {}
for t in STK:
    if t["decision"]["state"] == "none": _nn.setdefault(why_none(t), []).append(t)
_by = lambda k: [t for t in STK if t["decision"]["state"] == k]
none_body = "".join(f'<h3 class="wy">{e(k)}<b>{len(v)}</b></h3>' + two(sorted(v, key=lambda t: short(t["name"], t["sym"]).lower())) for k, v in sorted(_nn.items(), key=lambda x: (x[0].startswith("Other"), -len(x[1]))))
cards = ("".join(grp(k, ti, _by(k)) for k, ti in (("below", "Below the range"), ("in_range", "Inside the range"), ("price_high", "Above the range"), ("weak", "Low quality"), ("unsafe", "Not safe")))
         + grp("none", "No conclusion", _by("none"), none_body)
         + (grp("rest", "ETFs, indices and coins", REST) if STK else grp("rest", "All", REST)))
cov_card = ""
if COV:
    _w = COV["withheld"]; _p = COV.get("provisional") or []
    _st = facts["states"]; _nc = {}
    for _t in TK:
        if _t.get("decision") and _t["decision"]["state"] == "none": _k = (_t["decision"]["reasons"] or ["?"])[0].split(":")[0]; _nc.setdefault(_k, []).append(_t["sym"])
    cov_card = card("Data coverage", (("<p>" + ", ".join(f'{DTXT[k]}: <b>{_st[k]}</b>' for k in DORD if k in _st) + ".</p>" + "".join(f'<p class=sub>No conclusion, {e(k[0].lower() + k[1:])}: {e(", ".join(v[:14]))}{"…" if len(v) > 14 else ""}.</p>' for k, v in sorted(_nc.items(), key=lambda x: -len(x[1])))) if _st else "")
                    + f'<p>{COV["scored"]} of {COV["stocks"]} stocks have a long-term score (older engine)'
                    + (f'; <b>{len(_w)}</b> withheld for insufficient data ({e(", ".join(_w[:12]))}{"…" if len(_w) > 12 else ""})' if _w else "")
                    + (f'; <b>{len(_p)}</b> of them provisional (40–70% of the data, listed after full scores)' if _p else "")
                    + (f'. Median data coverage {round(COV["median_coverage"] * 100)}%' if num(COV["median_coverage"]) else "") + ".</p>"
                    + ("<p class=sub>Scored indicators missing most often: " + e(", ".join(f"{l} {p}%" for l, p in COV["most_missing"])) + ".</p>" if COV["most_missing"] else "")
                    + (f'<p class=sub>Banks, insurers and REITs without a long-term score (sector model not built): {e(", ".join(COV["sector_model"][:12]))}.</p>' if COV.get("sector_model") else "")
                    + ("<p class=sub>Scored indicators that rank alike across these stocks (rank correlation above 0.8): " + e("; ".join(f"{a} / {b} {c:+.2f}" for a, b, c in COV["correlated"])) + ".</p>" if COV.get("correlated") else ""),
                    "A full long-term score needs 70% data coverage, half of profitability, valuation and financial health, and 12 scored indicators; from 40% (with profitability and valuation present) it is shown as provisional.")
# forward test (20 Dec 2026, audit P2, docs/forward-test.md): the pre-registered tests from data/forward/report.json, "not yet" until enough weeks matured
fwd_card = ""
try: _FT = json.load(open(os.path.join(ROOT, "data/forward/report.json")))
except Exception: _FT = None
if _FT:
    _lines = []
    for _t in _FT.get("tests", []):
        if not _t.get("primary"): continue
        _nm = {"gap": "Price state (below minus above the range)", "exp": "Base-case return", "lt": "Long-term score", "setup": "Short-term setup score"}.get(_t["signal"], _t["signal"])
        _lines.append(f'<p>{e(_nm)} vs the next {_t["horizon_weeks"]} weeks: ' + (f'{_t.get("unit") or "rank correlation"} {_t["ic"]:+.3f} (95% {_t["low"]:+.3f} to {_t["high"]:+.3f}, Holm p {_t.get("holm_p")}), {_t["dates"]} weeks; {_t.get("look") or ""}.' if _t.get("status") == "ok" else e(_t.get("status") or "")) + "</p>")
    fwd_card = card("Forward test", "".join(_lines) + f'<p class=sub>Frozen engine {e(_FT.get("frozen_engine") or "")}; simple comparison signals (200-day trend, 12-1 momentum, earnings yield, gross profit/assets) are in report.json. Price returns vs the regional index, no costs or dividends.</p>',
                    "Each weekly run is logged with its scores; returns are added when 4, 13 and 52 weeks have passed. Pre-registered on 22/12/2026: price state and base-case return at 52 weeks; shown from 26 matured weeks, judged at 104 and 156. A test of the method, not a portfolio result.")
_sec = {}
for t in ALL:
    k = sector_of(t); _sec[k] = _sec.get(k, 0) + 1
sector_opts = '<option value="">All sectors</option>' + "".join(f'<option value="{e(k)}">{e(k)}</option>' for k, n in sorted(_sec.items(), key=lambda x: (x[0] in KB.values(), x[0])))
page = f"""<title>Watchlist Review</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
:root{{--bg:#12243d;--ink:#eef5ff;--ink2:#b7c9e2;--ink3:#8199ba;--ln:rgba(150,190,240,.2);--good:#3ddc97;--ok:#9be36b;--warn:#ffb84a;--bad:#ff6b81;--lt:#3ddc97;--tm:#5aa9ff;--acc:#9fd0ff;color-scheme:dark}}
*{{box-sizing:border-box}}[hidden],.hid{{display:none!important}}
body{{margin:0;font:15px/1.45 Inter,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg);background-image:linear-gradient(160deg,#10203a 0%,#152a49 55%,#183153 100%);background-attachment:fixed;min-height:100vh;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}}
.w{{max-width:1080px;margin:0 auto;padding-block:16px 36px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}}
h1{{font-size:22px;font-weight:800;letter-spacing:-.02em;margin:0}}h2{{font-size:17px;font-weight:800;margin:22px 0 8px}}
.sub{{color:var(--ink3);font-size:13px;font-weight:500}}.top{{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}}
.bar{{position:sticky;top:0;z-index:5;display:flex;gap:8px;align-items:center;padding:10px 0;margin-bottom:4px;background:#12243d}}
.bar input{{flex:1;min-width:0;font:inherit;font-size:16px;color:var(--ink);background:rgba(255,255,255,.08);border:1px solid rgba(160,200,245,.3);border-radius:12px;padding:9px 12px;outline:none}}.bar input:focus{{border-color:var(--acc)}}.bar input::placeholder{{color:var(--ink3)}}
.bar select{{flex:0 1 150px;min-width:0;font:inherit;font-size:16px;color:var(--ink);background:rgba(255,255,255,.08);border:1px solid rgba(160,200,245,.3);border-radius:12px;padding:9px 8px;outline:none}}.bar select option{{background:#152a49}}
.bar{{flex-wrap:wrap}}.bar input{{flex-basis:160px}}
.bt{{font:inherit;font-size:13px;font-weight:700;color:var(--ink);background:rgba(255,255,255,.08);border:1px solid var(--ln);border-radius:99px;padding:8px 12px;white-space:nowrap;cursor:pointer}}
.bx,.gp,details.fc{{background:rgba(70,104,155,.32);border:1px solid rgba(160,200,245,.2);border-radius:16px}}
.bx{{padding:12px 14px 6px;margin-bottom:10px}}.bx h2{{margin:0 0 2px;font-size:17px;font-weight:700}}.bx .sub{{margin:0 0 4px}}.bx .leg{{margin:4px 0 8px}}
.tls{{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}}.tl{{display:flex;flex-direction:column;font:inherit;color:var(--ink2);text-align:left;background:rgba(70,104,155,.32);border:1px solid rgba(160,200,245,.2);border-radius:14px;padding:9px 12px;min-height:44px;cursor:pointer;font-size:14px;line-height:1.3}}.tl b{{display:block;font-size:26px;font-weight:700;line-height:1.15}}
.ln{{display:grid;grid-template-columns:minmax(0,1fr) 92px 68px;gap:8px;align-items:center;width:100%;min-height:52px;padding:6px 0;border:0;border-top:1px solid var(--ln);background:none;color:var(--ink);font:inherit;font-size:16px;text-align:left;cursor:pointer;list-style:none}}.ln::-webkit-details-marker{{display:none}}
.ln .n b{{display:flex;align-items:center;gap:7px;font-weight:600;min-width:0}}.ln q{{quotes:none;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}.ln small{{display:block;font-size:13.5px;font-weight:400;color:var(--ink2);line-height:1.35}}
.ln .p,.ln .c{{text-align:right;white-space:nowrap}}.ln .p small{{color:var(--ink3);font-size:12.5px}}.ln .c{{font-weight:600}}.ln u{{flex:none;width:9px;height:9px;border-radius:50%}}.own{{flex:none;font-style:normal;font-size:12.5px;font-weight:600;color:var(--acc);border:1px solid rgba(159,208,255,.45);border-radius:99px;padding:0 7px}}
.lh{{min-height:0;padding:4px 0;border-top:0;font-size:13px;color:var(--ink3);cursor:default}}.lh .c{{font-weight:400}}
.gp{{padding:0 14px;margin-bottom:8px;scroll-margin-top:66px}}.gp>summary{{list-style:none;display:flex;align-items:center;gap:8px;min-height:52px;cursor:pointer;font-size:17px;font-weight:700}}.gp>summary::-webkit-details-marker{{display:none}}.gp[open]{{padding-bottom:4px}}
.nw{{white-space:nowrap}}.none{{padding:4px 0 8px;margin:0}}.two+.two .lh{{display:none}}.two>.lh+.lh{{display:none}}
.wy{{display:flex;justify-content:space-between;font-size:14px;font-weight:600;color:var(--acc);margin:12px 0 4px}}
.mc{{min-width:0;scroll-margin-top:70px}}.mc[open]>.ln{{border-bottom:0}}.mc.flash>.ln{{background:rgba(159,208,255,.14)}}
@media(max-width:620px){{.tls{{grid-template-columns:1fr 1fr}}}}@media(min-width:900px){{.pair,.two{{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;align-items:start}}.pair{{column-gap:10px}}.two>.lh+.lh{{display:grid}}.two>.mc[open]{{grid-column:1/-1}}.ex{{grid-template-columns:1fr 1fr;align-items:start}}}}
.hd{{display:flex;align-items:center;gap:8px}}.hd b{{font-size:17px;font-weight:800;white-space:nowrap}}.hd .nm{{color:var(--ink2);font-size:14px;flex:1 1 0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
.chip{{font-size:12.5px;font-weight:600;color:var(--ink2);border:1px solid var(--ln);background:rgba(255,255,255,.06);border-radius:99px;padding:1px 8px;white-space:nowrap;max-width:45%;overflow:hidden;text-overflow:ellipsis}}
.sc{{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}}.st{{background:rgba(255,255,255,.05);border:1px solid var(--ln);border-radius:12px;padding:7px 10px}}
.st i,.pr i,.sec>h4{{display:block;font-style:normal;font-size:12.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink3)}}
.st .v{{display:flex;align-items:baseline;gap:8px}}.st .v b{{font-size:22px;font-weight:800;line-height:1.15}}.st .dv{{flex-wrap:wrap;gap:2px 8px}}.st .dv b{{font-size:17px;line-height:1.35}}.ds{{font-size:15px;font-weight:700;margin:0 0 4px}}.ds+.leg{{margin:0 0 8px}}
.bd{{font-size:12.5px;font-weight:700;border-radius:99px;padding:1px 7px;white-space:nowrap}}.bd.u{{color:var(--good);background:rgba(61,220,151,.14)}}.bd.n{{color:var(--bad);background:rgba(255,107,129,.14)}}.bd.z{{color:var(--ink3);background:rgba(255,255,255,.06)}}
.pr{{display:grid;grid-template-columns:repeat(3,1fr);margin-top:10px;border-top:1px solid var(--ln);padding-top:8px}}.pr div{{padding:0 6px;min-width:0}}.pr div+div{{border-left:1px solid var(--ln)}}.pr div:first-child{{padding-left:0}}
.pr em{{display:block;font-style:normal;font-size:12.5px;color:var(--ink3)}}.pr b{{font-size:15px;font-weight:700}}.pr small{{font-size:12.5px;color:var(--ink3);margin-left:3px}}
.ch{{display:flex;gap:6px 10px;margin-top:8px;flex-wrap:wrap}}.ch>span{{font-size:12.5px;color:var(--ink3)}}.ch .bd{{margin-left:5px}}
.ex{{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:4px 0 16px}}.ex>*{{min-width:0}}.pr,.sc{{margin-top:0}}.ex .ch{{margin-top:0}}.sec>h4{{margin:0 0 6px}}
.lb{{display:flex;gap:6px;flex-wrap:wrap}}.lb span{{font-size:12.5px;font-weight:600;border-radius:99px;padding:2px 9px;border:1px solid var(--ln)}}.lb .was{{color:var(--ink3)}}
.note{{font-size:14px;line-height:1.5;background:rgba(255,255,255,.05);border:1px solid var(--ln);border-left:3px solid var(--tm);border-radius:10px;padding:8px 10px;margin:0}}
.leg{{font-size:12.5px;color:var(--ink3);margin:2px 0 0}}svg{{width:100%;height:40px;display:block}}
.gr{{display:grid;grid-template-columns:1fr auto 52px;align-items:center;column-gap:8px;padding:4px 0;font-size:14px}}.gr b{{font-weight:800}}.gr .bd{{justify-self:end}}
.gr i{{grid-column:1/-1;height:3px;border-radius:2px;background:rgba(255,255,255,.08);margin-top:3px}}.gr s{{display:block;height:100%;border-radius:2px;opacity:.8}}
.tabs{{display:inline-flex;background:rgba(255,255,255,.06);border:1px solid var(--ln);border-radius:9px;padding:2px;margin-bottom:4px}}.tabs button{{font:inherit;font-size:12.5px;font-weight:700;padding:4px 10px;border:0;border-radius:7px;color:var(--ink3);background:none;cursor:pointer}}.tabs .on{{background:rgba(255,255,255,.12);color:var(--ink)}}
.mr{{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:8px;padding:5px 0;border-bottom:1px solid var(--ln);font-size:14px}}.mr:last-child{{border:0}}.mr em{{font-style:normal;font-size:13px;color:var(--ink2)}}.mr .bd{{grid-row:1/3;grid-column:2}}
.kg{{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}}.kv,.cx div{{background:rgba(255,255,255,.05);border:1px solid var(--ln);border-radius:10px;padding:6px 9px;min-width:0}}.kv i,.cx i{{display:block;font-style:normal;font-size:12.5px;color:var(--ink3);line-height:1.3}}.kv b{{font-size:15px;font-weight:700}}
.sw{{display:grid;gap:10px}}.sw h5{{margin:0 0 2px;font-size:12.5px;font-weight:700}}.sw ul{{list-style:none;margin:0;padding:0}}.sw li{{display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:3px 0;border-bottom:1px solid var(--ln)}}.sw li:last-child{{border:0}}.sw li span{{color:var(--ink2);min-width:0}}.sw li b{{white-space:nowrap}}
.cx{{display:grid;grid-template-columns:1fr 1fr;gap:6px}}.cx b{{display:block;font-size:14px;font-weight:700;line-height:1.3}}.cx small{{display:block;font-size:12.5px;color:var(--ink3)}}
.fs{{display:grid;gap:8px;margin-top:4px}}details.fc{{padding:0 14px}}details.fc summary{{list-style:none;display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;font-size:17px;font-weight:800}}details.fc summary::-webkit-details-marker{{display:none}}
details.fc[open]{{padding-bottom:12px}}.ht{{flex:1 1 0}}.ht span{{font-size:13px}}details.fc p{{margin:.3em 0 .6em;max-width:72ch}}details.fc p.sub{{font-size:13px}}
.chev{{width:44px;height:44px;display:grid;place-items:center;margin-right:-10px}}.chev::before{{content:"";width:9px;height:9px;border-right:2px solid var(--ink2);border-bottom:2px solid var(--ink2);transform:rotate(45deg);margin-top:-4px}}details[open]>summary .chev::before{{transform:rotate(-135deg);margin-top:4px}}
.none{{color:var(--ink2)}}a{{color:var(--acc)}}.ft{{color:var(--ink3);font-size:13px;margin-top:16px}}
</style>
<div class="w">
<div class="top"><h1>Watchlist review</h1><span class="sub">{fd(cur_d)} · {len(CUR)} tickers · {len(RUNS)} weekly run{"s" if len(RUNS) != 1 else ""} since {fd(RUNS[0])}</span></div>
<div class="bar"><input id="q" type="search" placeholder="Search a stock" autocomplete="off" aria-label="Search a stock"><select id="sf" aria-label="Filter by sector">{sector_opts}</select></div>
<div id="top">{top_}</div>
<div id="cards">{cards}</div><p class="none hid" id="nn">No ticker matches.</p>
<h2>Market</h2><div class="fs">{refold(fear_card)}{refold(credit_card)}{refold(crypto_card)}{refold(cov_card)}{refold(fwd_card)}</div>
<p class="ft">Tap a line for its full analysis. The range is what returns 8–10% a year in the base case; the state is not proven to predict returns. Long-term and timing are the older scores. Every indicator's history: <a href="https://wassim96-dot.github.io/stockglass/history.html" target="_blank" rel="noopener">StockGlass watchlist history</a>. Rule-based screen on public data, not investment advice.</p>
</div>
<script>
(function(){{
  var all=function(q,r){{return [].slice.call((r||document).querySelectorAll(q))}},$=function(i){{return document.getElementById(i)}},cards=all('.mc'),groups=all('.gp'),was=null;
  all('.tabs').forEach(function(w){{var c=w.closest('.mc');all('button',w).forEach(function(b){{b.onclick=function(){{var k=b.getAttribute('data-t');
    all('button',w).forEach(function(x){{x.classList.toggle('on',x===b)}});all('.tp',c).forEach(function(p){{p.classList.toggle('hid',p.getAttribute('data-p')!==k)}})}}}})}});
  all('[data-go]').forEach(function(b){{b.onclick=function(){{var c=$(b.getAttribute('data-go'));if(!c)return;c.closest('.gp').open=true;c.open=true;c.scrollIntoView({{block:'start'}});c.classList.add('flash');setTimeout(function(){{c.classList.remove('flash')}},1500)}}}});
  all('[data-open]').forEach(function(b){{b.onclick=function(){{var g=$(b.getAttribute('data-open'))||(b.getAttribute('data-open')==='g-below'?$('g-in_range'):b.getAttribute('data-open')==='g-unsafe'?$('g-weak'):null);if(g){{g.open=true;g.scrollIntoView({{block:'start'}})}}}}}});
  var q=$('q'),sf=$('sf');
  function filt(){{var v=q.value.trim().toLowerCase(),f=sf.value,on=!!(v||f),n=0;
    if(on&&!was)was=groups.map(function(g){{return g.open}});
    cards.forEach(function(c){{var m=(!v||c.getAttribute('data-q').indexOf(v)>-1)&&(!f||c.getAttribute('data-s')===f);c.classList.toggle('hid',!m);if(m)n++}});
    groups.forEach(function(g,i){{var k=all('.mc:not(.hid)',g).length;g.classList.toggle('hid',!k);g.querySelector('summary b').textContent=k;g.open=on?!!k:was?was[i]:g.open;all('.wy',g).forEach(function(h){{h.classList.toggle('hid',on)}})}});
    if(!on)was=null;$('top').classList.toggle('hid',on);$('nn').classList.toggle('hid',n>0)}}
  q.addEventListener('input',filt);sf.addEventListener('change',filt);
}})();
</script>"""
open(os.path.join(A.out, "review.html"), "w", encoding="utf-8").write(page)
print(f"review.html + review.json written: {fd(cur_d)}, {len(RUNS)} runs since {fd(RUNS[0])}; horizons: " + ", ".join(f'{k} {"from " + v["from"] if v["available"] else "n/a"}' for k, v in H.items()))
