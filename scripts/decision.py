#!/usr/bin/env python3
"""Decision file (engine string below; banks and insurers since 23 Dec 2026): the same engine as StockGlass decision.js (change both together; StockGlass tests/check-copies.mjs compares them).
The stock-verdict skill ships this file as scripts/decision.py. Reasons, conventions and limits: header of decision.js and docs/decision-file.md.
Usage: python3 decision.py input.json [--routes sector-routes.json] [--out decision.json]     (input = the object `decide` reads)
Money in one currency and full units, flows as positive amounts, rates as decimals, dates ISO. Rule-based screen, not investment advice."""
import datetime as dt, json, math, os, re, sys

ENGINE = "2026-12-25 v14 decision file"
DEFAULTS = {"req_low": .08, "req_high": .10, "disc": .09, "g_lt": .04, "g_cap": .20, "g_floor": -.20, "years": 5, "cap": .05, "loss_budget": .02, "cost": .001,
            # v13 (25 Dec 2026, independent audit F01, F04-F07, F14, F20; reasons in references/decision-file.md, "Changes of v13")
            "prem_low": .03, "prem_high": .05, "g_gap": .01, "rate_age": 100, "loss_floor": .50, "loss_floor_fin": .60, "lev_add": .005, "lev_max": .015, "cash_need": .02, "sure": .70, "lease_years": 5,
            "max_age": 200, "max_age_flows": 400, "old_margin": .25, "cover_min": 3, "debt_max": 4, "dilution_max": .03, "max_multiple": 150,
            "cet1_min": .01, "npl_max": .05, "loss_max": .5, "lcr_min": 1.1, "solv_min": 1.5, "solv_us": 2, "combined_max": 1}
STATES = {"close": "Sound business, too close to call", "none": "Cannot conclude", "unsafe": "Fails the safety screen", "weak": "Business quality too low for this method",
          "price_high": "Sound business, price above the required-return range", "in_range": "Sound business, price inside the required-return range",
          "below": "Sound business, price below the required-return range"}
# what each setting may be (v12): anything else, a name that does not exist included, stops the file
BOUNDS = {"req_low": (0, 1), "req_high": (0, 1), "disc": (0, 1), "g_lt": (-.05, .1), "g_cap": (0, 1), "g_floor": (-.9, 0), "years": (5, 5), "cap": (0, 1), "loss_budget": (0, 1), "cost": (0, .05),
          "max_age": (1, 400), "max_age_flows": (1, 800), "old_margin": (0, 1), "cover_min": (0, 100), "debt_max": (0, 100), "dilution_max": (0, 1), "max_multiple": (1, 1000),
          "cet1_min": (0, 1), "npl_max": (0, 1), "loss_max": (0, 10), "lcr_min": (0, 20), "solv_min": (0, 20), "solv_us": (0, 20), "combined_max": (0, 3),
          "prem_low": (0, .3), "prem_high": (0, .3), "g_gap": (0, .05), "rate_age": (1, 400), "loss_floor": (0, 1), "loss_floor_fin": (0, 1), "lev_add": (0, .05), "lev_max": (0, .1), "cash_need": (0, 1), "sure": (.5, 1), "lease_years": (0, 20)}
LEVELS = ("low", "normal", "high")
PRICED = ("below", "in_range", "price_high", "close")   # states with a price range
EVIDENCE = "This label is a description, not a forecast: tested on 364 US companies at ten dates from 2016 to 2025, it did not separate later returns. The safety and quality checks did: companies that failed them lost half their value more often."
Z5 = (-1.2816, -.5244, 0, .5244, 1.2816)   # middle of five equal parts of a normal curve: a fixed grid instead of random draws, so two runs always agree
NO_ROOT = "no price in the range tried gives the required return: no price range"
SPLITS = [1.5, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50]


def ok(v): return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
def pos(v): return ok(v) and v > 0
def _d(s): return dt.date.fromisoformat(str(s)[:10])
def days(a, b): return (_d(b) - _d(a)).days
def age_of(a, b):
    """days between two dates, None when one of them is not a full date"""
    if not re.match(r"\d{4}-\d\d-\d\d", str(a or "")): return None   # same as JS: 20261222 is not a full date here
    try: return days(a, b)
    except (TypeError, ValueError): return None
def r1(v):   # half away from zero, same as JS r1
    s = f"{math.floor(abs(v) * 10 + .5) / 10 * (-1 if v < 0 else 1):.1f}"; return "0.0" if s == "-0.0" else s
def dmy(d): return f"{d[8:10]}/{d[5:7]}/{d[:4]}" if d else ""
def near(xs, f):
    b, bd = None, math.inf
    for x in xs:
        d = f(x)
        if d < bd: b, bd = x, d
    return b
def _num(x):  # number text as JS prints it (10, not 10.0)
    x = round(x, 3); return str(int(x)) if x == int(x) else repr(x)
def _uniq(xs):
    o = []
    for x in xs:
        if x not in o: o.append(x)
    return o


# ---------- data repair ----------
def fix_scale(shares, anchor):
    if not pos(shares) or not pos(anchor): return shares, 1
    f = near((1, 1e3, 1e6, 1e-3, 1e-6), lambda q: abs(math.log(shares * q / anchor))); z = shares / anchor
    return (shares * f, f) if f != 1 and not .012 < z < 80 else (shares, 1)


def split_basis(rows0, known, anchor):
    rows = [dict(r) for r in rows0]; notes = []; tol = .11; n = len(rows)
    K = [s["ratio"] for s in (known or []) if pos(s["ratio"]) and s["ratio"] != 1]; scale = set()
    for r in rows:
        for f in ("dsh", "shares"):
            if ok(r.get(f)):
                v, k = fix_scale(r[f], anchor)
                if k != 1: r[f] = v; scale.add(r["end"][:4])
    if scale: notes.append("share counts filed without their scale, corrected: " + ", ".join(sorted(scale)))
    if not n: return {"rows": rows, "notes": notes, "factors": [], "ok": True, "guessed": []}
    prod = _uniq(K)
    for a in K:
        for b in K:
            if a != b and a * b not in prod: prod.append(a * b)
    # a report restates only what it prints, so a split made after the newest annual report was filed cannot be the reason of a jump between two of its years (v11)
    last_filed = str(rows[-1].get("filed") or (_d(rows[-1]["end"]) + dt.timedelta(days=120)).isoformat())[:10]
    def later(e):   # a split explains a jump only when it came after the older of the two years (v9)
        l = [s["ratio"] for s in (known or []) if pos(s["ratio"]) and s["ratio"] != 1 and e < s["date"] <= last_filed]; return l + [x * y for x in l for y in l if y != x]
    def cnt(r): return r["dsh"] if pos(r.get("dsh")) else r["shares"] if pos(r.get("shares")) else None
    # usual ratios, for a jump the price source does not explain (only when it gave no list; with a list, a jump is a real share issue): believed only while sales did not jump too, and flagged
    def usual(a, b): return [x for x in SPLITS if x >= 2 and (b["rev"] / a["rev"] < 1.4 or b["rev"] / a["rev"] < .5 * x)] if known is None and pos(a.get("rev")) and pos(b.get("rev")) else []
    def hit(q, C):
        if not C or not (q > 1.4 or q < .71): return None
        c = near(C, lambda x: abs(math.log(q / x))); return c if abs(math.log(q / c)) < tol else None
    f = [1.0] * n; done = []; guessed = []; k = 1.0; good = True; L = rows[-1]
    if pos(anchor) and cnt(L):
        q = anchor / cnt(L); late = [s["ratio"] for s in (known or []) if s["date"] > L["end"]]
        C = [x for x in SPLITS if x >= 2] if known is None else late + ([math.prod(late)] if len(late) > 1 else [])
        c = hit(q, C)
        if c: k = c; done.append((L["end"][:4], c))
    f[-1] = k; ref, rr = cnt(L), L
    for i in range(n - 2, -1, -1):
        a = cnt(rows[i])
        if a and ref:
            c = hit(ref / a, later(rows[i]["end"]))
            if not c:
                c = hit(ref / a, usual(rows[i], rr))
                if c: guessed.append(rows[i]["end"][:4])
            if c: k *= c; done.append((rows[i]["end"][:4], c))
        f[i] = k
        if a: ref, rr = a, rows[i]
    # EPS on another basis than the share count of its year: ratios from the price source; without them, jumps found above, or one ratio seen in 2 years or more
    if known is not None: U = [1] + [y for x in prod + [z[1] for z in done] for y in (x, 1 / x)]
    else:
        seen = {}
        for r in rows:
            if ok(r.get("eps")) and ok(r.get("ni")) and pos(r.get("dsh")) and r["eps"] * r["ni"] > 0:
                q = r["eps"] / (r["ni"] / r["dsh"]); c = near(SPLITS, lambda x: abs(math.log(q / x)))
                if c >= 2 and abs(math.log(q / c)) < .12: seen[c] = seen.get(c, 0) + 1
        U = [1] + [y for x in done for y in (x[1], 1 / x[1])] + sorted(c for c in seen if seen[c] >= 2)
    U = _uniq(U)
    for i, r in enumerate(rows):
        if ok(r.get("eps")) and ok(r.get("ni")) and cnt(r) and r["eps"] * r["ni"] > 0:
            q = r["eps"] / (r["ni"] / cnt(r)); c = near(U, lambda x: abs(math.log(q / x)))
            if c != 1 and abs(math.log(q / c)) < .12 and abs(math.log(q)) > .3: r["eps"] /= c; done.append((r["end"][:4], c))
        if pos(r.get("shares")) and pos(r.get("dsh")):
            q = r["shares"] / r["dsh"]; c = near(U, lambda x: abs(math.log(q / x)))
            if c != 1 and abs(math.log(q / c)) < .12 and abs(math.log(q)) > .3: r["shares"] /= c
        if ok(r.get("eps")): r["eps"] /= f[i]
        if ok(r.get("dsh")): r["dsh"] *= f[i]
        if ok(r.get("shares")): r["shares"] *= f[i]
        r["split_factor"] = f[i]
    if done: notes.append("split adjustment, year by year: " + ", ".join(f"{y} ×{_num(c)}" for y, c in done))
    q = anchor / cnt(rows[-1]) if pos(anchor) and cnt(rows[-1]) else 1
    if q > 1.45 or q < .69: good = False
    return {"rows": rows, "notes": notes, "factors": f, "ok": good, "gap": q, "guessed": guessed}


def share_basis(price, shares, ref, tol=.10):
    if not (pos(price) and pos(shares) and pos(ref)): return {"ok": None, "ratio": None}
    q = ref / (price * shares)
    if abs(q - 1) <= tol: return {"ok": True, "ratio": q}
    d = lambda x: min(abs(math.log(q / x)), abs(math.log(q * x))); c = near(SPLITS, d)
    return {"ok": False, "ratio": q, "split": c if d(c) < .10 and c >= 2 else None}


def ttm(quarters, fields):
    q = sorted([r for r in quarters if r and r.get("end")], key=lambda r: r["end"])[-4:]
    if len(q) < 4 or any(not 80 <= days(a["end"], b["end"]) <= 100 for a, b in zip(q, q[1:])): return None
    return {"end": q[-1]["end"], **{f: sum(x[f] for x in q) if all(ok(x.get(f)) for x in q) else None for f in fields}}


def growth(rows, f, n):
    R = [r for r in rows if pos(r.get(f))]
    if not R: return None
    L = R[-1]
    if L is not rows[-1]: return None   # the newest year must have the figure: never an old growth rate
    P = next((r for r in R if abs(days(r["end"], L["end"]) - 365.25 * n) <= 40), None)
    return (L[f] / P[f]) ** (1 / n) - 1 if P else None


# ---------- sector route ----------
NOT_FIN = re.compile(r"\b(software|technology|internet|semiconductors?|saas|it services|edp services|data processing)\b")
BLANK = re.compile(r"^(|unknown|n/?a|none|null|other|misc(ellaneous)?|-+|∅)$")   # words that say nothing about the business (v11)
def route(table, sym, sector, industry, lender=None):
    """A text that names software or technology never opens the bank, insurer or lender route ("insurance software", v10)."""
    T = (table or {}).get("routes") or []; s = str(sym or "").upper()
    if not T: return None
    if lender: return next((r for r in T if r["key"] == "lenders"), None)   # an explicit flag wins over the ticker list (v11)
    no = lambda r: lender is False and r["key"] == "lenders"   # said not to be a lender: neither its ticker nor its words make it one (v12)
    for r in T:
        if s in r["tickers"] and not no(r): return r
    def text(t):
        x = str(t or "").lower().strip(); return "" if BLANK.search(x) else x
    for t in (industry, sector):
        x = text(t)
        if not x: continue
        for r in T[:-1]:
            if re.search(r["rx"], x) and not no(r) and not (NOT_FIN.search(x) and (r["model"] in ("bank", "insurer") or r["key"] == "lenders")): return r
    return T[-1] if text(sector) or text(industry) else None


# ---------- owner earnings, price arithmetic ----------
def owner_earnings(r, sbc=None):
    if not r or not ok(r.get("ocf")) or not ok(r.get("capex")): return None
    s = r["sbc"] if ok(r.get("sbc")) else sbc
    if not ok(s): return None
    return r["ocf"] - abs(r["capex"]) - abs(r.get("intang") or 0) - abs(s) - abs(r.get("lease") or 0) - abs(r.get("intfin") or 0)


def fade(g0, lt, p, n): return [lt + (g0 - lt) * p ** t for t in range(1, n + 1)]
def dcf(oe0, g, r, lt):
    v, oe, d = 0.0, oe0, 1.0
    for x in g: oe *= 1 + x; d /= 1 + r; v += oe * d
    return v + oe * (1 + lt) / (r - lt) * d


def implied_growth(mult, r, lt):
    """The starting growth with which the same fading path as the base case (15 years, 80% of the gap kept a year) pays r at this multiple (v13): comparable with the growth used."""
    if not pos(mult): return None
    lo, hi = -.30, .60; f = lambda g: dcf(1, fade(g, lt, .80, 15), r, lt) - mult
    if f(lo) > 0: return lo
    if f(hi) < 0: return hi
    for _ in range(80):
        m = (lo + hi) / 2
        if f(m) < 0: lo = m
        else: hi = m
    return (lo + hi) / 2


def path(price, shares, rev, margin, dps0, s, cost, tax=0):
    if not min(rev, shares, price, margin) > 0: return None
    m0 = price * shares / (rev * margin); n = len(s["growth"]); out = []; R, N, D, cash, paid = rev, shares, dps0, 0.0, 0.0
    for i, g in enumerate(s["growth"]):
        t = i + 1; R *= 1 + g; mg = margin + (s["margin_end"] - margin) * t / n; oe = max(R * mg, 0); mult = m0 + (s["exit_multiple"] - m0) * t / n; val = oe * mult
        dv = min(D * N * (1 + g), oe); left = oe - dv; dps = dv / N; N = max(N * val / (val + left), N * .85) if val > 0 else N; D = dps; p = val / N; paid += dps; cash += max(left - .15 * (val + left), 0) / N if val > 0 else 0   # above the 15% limit the money stays in cash (v9)
        tot = ((p + cash) * (1 - cost) + paid) / (price * (1 + cost + tax)); out.append({"year": t, "oe": oe, "price": p, "ann": tot ** (1 / t) - 1 if tot > 0 else -1})
    return out


def max_price(target, shares, rev, margin, dps, base, cost, tax=0):
    """The price at which the base case returns the target (v9): the scenario is rebuilt at every price tried, because its exit multiple follows the price. So the state changes exactly at
    this price; up to v8 the exit multiple of the day was held and the limit shown was too close to the price. base = function multiple -> base scenario."""
    oe = rev * margin; lo, hi = .01 * oe / shares, 400 * oe / shares
    ann = lambda m: path(m, shares, rev, margin, dps, base(m * shares / oe), cost, tax)[-1]["ann"]
    for _ in range(80):
        m = (lo + hi) / 2
        if ann(m) > target: lo = m
        else: hi = m
    m = (lo + hi) / 2; return m if abs(ann(m) - target) <= 1e-6 else None   # no price in the range tried gives this return: say so, never print the edge (v11)


def spread_of(anns, mid):
    """share of the assumption sets that pay at least the middle of the required return, and the 10th and 90th of 100 results"""
    a = sorted(anns); n = len(a); return {"p": sum(x >= mid for x in a) / n, "lo": a[n // 10], "hi": a[n - 1 - n // 10], "n": n}


def sure_state(state, P, c):
    """a label on one side of the range needs 70% of the assumption sets on that side (v13); in between: too close to call"""
    if state == "below" and P["p"] < c["sure"]: return "close"
    if state == "price_high" and P["p"] > 1 - c["sure"]: return "close"
    return state


def size_of(low, vol, floor, c):
    """Largest position (v13): the loss it is sized on is the largest of the model's severe case, the 1-in-20 three-year fall at the stock's own volatility, and a floor. No volatility, no size."""
    if not pos(vol): return None
    stat = 1 - math.exp(-1.645 * vol * math.sqrt(3)); L = max(-low, stat, floor)
    return {"max_weight": min(c["cap"], c["loss_budget"] / L), "stress_loss": -L, "model_loss": low, "vol_loss": -stat, "vol": vol, "floor": floor}


def scenarios(g, margin, mult, r, c):
    lt = c["g_lt"]; g0 = max(min(g, c["g_cap"]), c["g_floor"]); just = lambda p: dcf(1, fade(g0, lt, p, 15)[5:], r, lt); floor = (1 + lt) / (r - lt); n = c["years"]; bx = min((min(mult, 60) + just(.80)) / 2, mult)
    pb, pu = (.50, .95) if g0 >= lt else (.95, .50)   # under the long-run rate, keeping the gap is the bad case (v9): the bear case must never beat the base case
    gb = fade(g0, lt, pb, n); mb = min(floor, bx)   # the severe case is never kinder than the bear case: when sales already fall faster than its own path, it takes theirs (v12)
    return [{"name": "severe", "growth": [min(a, b) for a, b in zip([-.10, 0, .02, .03, .03], gb)], "margin_end": margin * .70, "exit_multiple": min(12, mult, mb)},
            {"name": "bear", "growth": gb, "margin_end": margin * .88, "exit_multiple": mb},
            {"name": "base", "growth": fade(g0, lt, .80, n), "margin_end": margin, "exit_multiple": bx},
            {"name": "bull", "growth": fade(g0, lt, pu, n), "margin_end": margin * 1.04, "exit_multiple": max(min(mult, 60), bx)}]


# ---------- quality ----------
def ebit(r): return r["op"] if ok(r.get("op")) else r["pretax"] + abs(r["int"]) if ok(r.get("pretax")) and ok(r.get("int")) else None
def _med(a):
    s = sorted(a); n = len(s); return s[(n - 1) // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


def in_row(R):   # three full years that follow each other: three figures with a year missing between them are not "3 years" (v9)
    return len(R) == 3 and all(330 <= days(a["end"], b["end"]) <= 400 for a, b in zip(R, R[1:]))


def quality(A, oe_of, guess=False):
    L5 = A[-5:]; F = []
    def add(k, label, p, value, unit): F.append({"k": k, "label": label, "pass": None if p is None else bool(p), "value": value if ok(value) else None, "unit": unit})
    roic, om, light, seen = [], [], 0, 0
    for r in L5:
        op = ebit(r)
        if ok(op) and pos(r.get("rev")): om.append(op / r["rev"])
        if ok(op) and ok(r.get("debt")) and ok(r.get("equity")) and ok(r.get("cash")):
            seen += 1; ic = r["debt"] + r["equity"] - r["cash"]; tx = min(max(r["tax"] / r["pretax"], 0), .40) if pos(r.get("pretax")) and ok(r.get("tax")) else .25
            if ic <= 0: light += op > 0
            else: roic.append(op * (1 - tx) / ic)
    rm = _med(roic) if roic else None; lm = light > seen / 2
    add("roic", "Return on invested capital at least 10% (5-year median)", None if seen < 3 or lm or len(roic) < 3 else rm >= .10, None if lm else rm, "little capital needed" if lm else "%")
    mean = sum(om) / len(om) if om else None
    add("steady", "Operating margin steady: worst of 5 years at least 60% of the average", None if len(om) < 4 else mean > 0 and min(om) >= .6 * mean, None if len(om) < 4 or not mean > 0 else min(om) / mean, "ratio")
    oe = [v for v in map(oe_of, L5) if ok(v)]
    add("cash", "Positive owner earnings every year", None if len(oe) < 4 else all(v > 0 for v in oe), sum(v > 0 for v in oe) if oe else None, f"of {len(oe)}")
    c3 = [r for r in A[-3:] if ok(r.get("ocf")) and ok(r.get("capex")) and ok(r.get("ni"))]; ni3 = sum(r["ni"] for r in c3); fc3 = 0
    for r in c3: fc3 = fc3 + r["ocf"] - abs(r["capex"])
    add("conversion", "Profits turn into cash: at least 80% over 3 years", None if not in_row(c3) else ni3 > 0 and fc3 / ni3 >= .8, None if not in_row(c3) or not ni3 > 0 else fc3 / ni3, "%")
    g5 = growth(A, "rev", 5); g5 = growth(A, "rev", 4) if g5 is None else g5; add("growth", "Sales grow faster than 2.5% a year", None if g5 is None else g5 >= .025, g5, "%/yr")
    d3 = growth(A, "dsh", 3); d3 = growth(A, "shares", 3) if d3 is None else d3; add("shares", "Share count not rising (at most 0.5% a year)", None if d3 is None or guess else d3 <= .005, d3, "%/yr")
    K = [x for x in F if x["pass"] is not None]; p = sum(x["pass"] for x in K); R0 = F[0]
    level = None if len(K) < 4 else "low" if (R0["pass"] is False and (rm is None or rm < .06)) or (p <= len(K) // 3 and not R0["pass"]) else "high" if R0["pass"] and p >= len(K) - 1 else "normal"
    return {"level": level, "passed": p, "known": len(K), "facts": F}


# ---------- banks and insurers (v7, 23 Dec 2026): reasons, limits and sources in docs/decision-file.md ----------
def pb_of(ret, r, g, p): return max(1 + (ret - r) * p / (1 + r) / (1 - p * (1 + g) / (1 + r)), .1)   # price to book that pays r when the return starts at ret and drifts to r, keeping p of the gap each year


FIN_LIMITS = {"cet1": (0, 1), "cet1_req": (0, 1), "npl": (0, 1), "lcr": (0, 20), "solvency": (0, 20), "cr": (.2, 3), "pyd": (-1, 1), "ci": (0, 3), "cor": (-.2, .2), "ret": (-1, 1)}   # possible values, not limits of a test


def fin_path(price, shares, book, payout, s, g, cost, tax=0):
    m0 = price * shares / book; n = len(s["returns"]); out = []; B, N, cash, paid = book, shares, 0.0, 0.0
    for i, ret in enumerate(s["returns"]):
        t = i + 1; ni = B * ret; dist = max(ni - B * g, 0) if ni > 0 else 0; dv = min(payout * max(ni, 0), dist); B = B + ni - dist
        val = B * (m0 + (s["exit_multiple"] - m0) * t / n); left = dist - dv; paid += dv / N; N = max(N * val / (val + left), N * .85) if val > 0 else N; cash += max(left - .15 * (val + left), 0) / N if val > 0 else 0; p = val / N   # shares are bought back at the price before the payout leaves
        tot = ((p + cash) * (1 - cost) + paid) / (price * (1 + cost + tax)); out.append({"year": t, "price": p, "ann": tot ** (1 / t) - 1 if tot > 0 else -1})
    return out


def fin_scenarios(ret, mult, r, g):
    way = lambda a, p: [r + (a - r) * p ** t for t in range(1, 6)]; bear, bull = ret * .88, ret * 1.04; pb = .8 if bear >= r else .95; pu = .95 if bull >= r else .8   # a return under the required one: keeping the gap is the bad case (v9)
    bx = min(mult, (min(mult, 4) + pb_of(r + (ret - r) * .9 ** 5, r, g, .9)) / 2)
    wb = way(bear, pb); mb = min(bx, pb_of(r + (bear - r) * pb ** 5, r, g, pb))   # the severe case is never kinder than the bear case (v12)
    return [{"name": "severe", "returns": [min(a, b) for a, b in zip([0, ret * .3, ret * .5, ret * .6, ret * .7], wb)], "exit_multiple": min(mult, .5, mb)},
            {"name": "bear", "returns": wb, "exit_multiple": mb},
            {"name": "base", "returns": way(ret, .9), "exit_multiple": bx},
            {"name": "bull", "returns": way(bull, pu), "exit_multiple": min(mult, 4)}]


def cross(P, gaps):
    """second range, from the cash flows alone (v13): said when it puts the price on the other side"""
    x = P["price"]; side = lambda lo, hi: "below" if x < lo else "above" if x > hi else "inside"
    P["cf_state"] = side(P["cf_low"], P["cf_high"]); a = side(P["low"], P["high"])
    if P["cf_state"] != a: gaps.append(f"depends on the exit price: the price is {a} the range shown, but {P['cf_state']} the range from the cash flows alone")


def financial(d, c, kind, out, end, doubt):
    F = d.get("financial"); bank = kind == "bank"; gaps, notes = out["gaps"], out["notes"]; mid = (c["req_low"] + c["req_high"]) / 2; today = d["today"]; price = d["price"]; g = c["g_lt"]; tax = d.get("buy_tax") or 0
    need = "own capital requirement, capital ratio and loan losses" if bank else "solvency ratio, combined ratio and reserve development"
    if not F or F.get("kind") != kind: return end("none", f"no {'bank' if bank else 'insurer'} figures for this company yet: {need} are only in its own reports")
    A = sorted([dict(r) for r in F.get("annual") or [] if r and r.get("end")], key=lambda r: r["end"]); ytd, old, G = F.get("ytd"), F.get("ytd_prev"), F.get("reg") or {}
    if not A: return end("none", "no annual statements")
    # figures typed by hand: a block without its date or a ratio typed as a percentage stops the file
    undated = next((n for b, n in ((F.get("balance"), "balance sheet"), (ytd, "profit of this year"), (old, "profit of the same months a year earlier"), (F.get("reg"), "capital figures")) if b and not b.get("end") and any(map(ok, b.values()))), None)
    if undated: return end("none", f"no date on the {undated}")
    odd = next((k for k, (lo, hi) in FIN_LIMITS.items() if any(ok(r.get(k)) and not lo <= r[k] <= hi for r in [*A, G])), None)
    if odd: return end("none", f"a ratio in the figures is not possible ({odd}): wrong unit")
    if ytd and not ytd.get("end"): ytd = None
    if old and not old.get("end"): old = None
    L = A[-1]; own = lambda r: None if not r else r["tangible"] if bank and ok(r.get("tangible")) else None if not ok(r.get("equity")) else r["equity"] if not bank else r["equity"] - abs(r["intang"]) if ok(r.get("intang")) else None
    late = lambda e: math.prod([1.0] + [s["ratio"] for s in d.get("splits") or [] if s["date"] > e])
    cnt = lambda r: r["shares"] * late(r["end"]) if r and pos(r.get("shares")) else None
    bal = F.get("balance") if own(F.get("balance")) is not None and F["balance"]["end"] >= L["end"] else L; book = own(bal); N = cnt(bal) or cnt(L)
    gain = lambda r: r["gain"] if ok(r.get("gain")) else 0   # after-tax gain on businesses sold inside the profit: left out of the return, because it comes once
    # last 12 months = year + this year to date - the same months a year earlier, only when they line up
    line = bool(ytd and old and ytd["end"] > L["end"] and abs(days(old["end"], ytd["end"]) - 365) <= 8 and days(L["end"], ytd["end"]) < 360)
    T = {"end": ytd["end"], **{k: L[k] + ytd[k] - old[k] if ok(L.get(k)) and ok(ytd.get(k)) and ok(old.get(k)) else None for k in ("ni", "prov", "ppop")}, "gain": gain(L) + gain(ytd) - gain(old)} if line else L
    if not ok(T.get("ni")): T = L
    new = max(bal["end"], T["end"]); ce = G.get("end")
    if days(new, today) > c["max_age"] or days(T["end"], today) > c["max_age_flows"]: return end("none", f"accounts too old: profit to {dmy(T['end'])}, balance sheet {dmy(bal['end'])}")
    if ce and days(ce, today) > (c["max_age"] if bank else c["max_age_flows"]): return end("none", f"accounts too old: capital figures of {dmy(ce)}")
    if ce and days(ce, today) > c["max_age"]: gaps.append(f"old data: the solvency figure is of {dmy(ce)}, published once a year")
    if days(T["end"], today) > c["max_age"]: gaps.append(f"old data: profit only to {dmy(T['end'])}")
    if not pos(book): return end("none", "book value of the shareholders is missing or negative")
    if d.get("per_adr"): N = d["shares"]
    elif not N: return end("none", "no share count in the company's reports")
    elif not .8 <= N / d["shares"] <= 1.25 and not (pos(d.get("mcap_ref")) and .8 <= price * N / d["mcap_ref"] <= 1.25): return end("none", "the reports' share count and today's differ by more than 25% and no split explains it")
    # return on (tangible) equity of each year: profit / average of opening and closing equity, else the figure the company publishes
    def ret_of(i):
        a, b = own(A[i - 1]) if i else None, own(A[i])
        if ok(A[i].get("ni")) and pos(a) and pos(b) and abs(days(A[i - 1]["end"], A[i]["end"]) - 365.25) <= 10: return (A[i]["ni"] - max(gain(A[i]), 0)) / ((a + b) / 2)
        return A[i]["ret"] if ok(A[i].get("ret")) else None
    R5 = [ret_of(i) for i in range(len(A))][-5:]; Y = [x for x in R5 if x is not None]; o1 = own(L); word = "tangible equity" if bank else "equity"
    o0 = own(A[-2]) if len(A) > 1 else None; back = 365 - days(L["end"], T["end"]); span = days(A[-2]["end"], L["end"]) if len(A) > 1 else 0
    op_ = o1 + (o0 - o1) * back / span if pos(o0) and pos(o1) and span and 0 <= back <= span else o1   # book at the start of the same 12 months, between the two year ends (v10)
    rT = (T["ni"] - max(gain(T), 0)) / ((op_ + book) / 2) if T is not L and pos(o1) else R5[-1]; avg = sum(Y) / len(Y) if Y else None
    ret = None if len(Y) < 3 or R5[-1] is None else (1 + min(avg, rT)) * (d.get("_kx") or 1) - 1; basis = None if ret is None else f"average of {len(Y)} years" if avg <= rT + 1e-12 else "latest 12 months, lower than the average"
    if ret is not None and len(Y) < 5: gaps.append(f"only {len(Y)} years of return on {word}: no full cycle")
    mcap = price * N; mult = mcap / book
    if not .05 <= mult <= 15 or (pos(o1) and not 1 / 3 <= book / o1 <= 3) or any(ok(x) and abs(x) > 1 for x in [*Y, rT]): return end("none", "price, book value and profit do not fit together: wrong unit or currency in the figures")
    loose = ytd if ytd and ytd["end"] > L["end"] and T is L and ok(ytd.get("ni")) else None   # a newer profit that cannot be turned into 12 months: a loss still fails the test
    if loose: gaps.append(f"profit to {dmy(loose['end'])} not used: the same months a year earlier are missing")
    if any(gain(r) > 0 for r in [*A[-5:], T]): notes.append("one-time gains on businesses sold are left out of the return, not out of the profit shown")
    out["base"] = {"end": T["end"], "bal_end": bal["end"], "reg_end": ce, "kind": kind, "book": book, "profit": T.get("ni"), "ret_latest": rT, "ret_avg": avg, "years": len(Y), "ret": ret, "basis": basis, "shares": N, "mcap": mcap}
    # safety
    S = out["safety"]
    def add(k, label, critical, p, value, limit, unit, note=None): S.append({"k": k, "label": label, "critical": critical, "pass": p, "value": value if ok(value) else None, "limit": limit, "unit": unit, "note": note})
    p3 = [r["ni"] for r in A[-3:] if ok(r.get("ni"))] + ([T["ni"]] if T is not L else [loose["ni"]] if loose and loose["ni"] <= 0 else []); full = in_row([r for r in A[-3:] if ok(r.get("ni"))])
    dl = None; dN = [cnt(r) for r in A]; q = next((i for i, r in enumerate(A) if abs(days(r["end"], L["end"]) - 1095.75) <= 40), None)
    jump = any(a and b and not .7 < b / a < 1.4 for a, b in zip(dN[-4:], dN[-3:])) and d.get("splits") is None
    if q is not None and dN[q] and dN[-1] and not jump: dl = (dN[-1] / dN[q]) ** (1 / 3) - 1
    def recent(k): return [r[k] for r in A[-3:] if ok(r.get(k))] + ([G[k]] if ok(G.get(k)) else [])
    if bank:
        room = G["cet1"] - G["cet1_req"] if ok(G.get("cet1")) and ok(G.get("cet1_req")) else None
        add("capital", "Core capital at least 1 point above the bank's own requirement", True, None if room is None else room >= c["cet1_min"] - 1e-9, room, c["cet1_min"], "pt", None if room is None else f"CET1 {r1(G['cet1'] * 100)}% against {r1(G['cet1_req'] * 100)}% required")
    else:
        sb = G.get("solvency_basis"); known = sb in ("Solvency II", "US statutory"); us = sb == "US statutory"; lim = c["solv_us"] if us else c["solv_min"]; v = G.get("solvency")   # a ratio on another basis has no limit here (v9)
        add("solvency", f"Own funds at least {_num(lim)} times the legal requirement", True, lim <= v if ok(v) and known else None, v, lim, "×", sb if known else "the basis of the ratio is not stated: European and American ratios have different limits" if sb is None else f"{sb}: no limit is set for this measure")
    add("profit", "Profit for shareholders in each of the last 3 years", True, False if any(v <= 0 for v in p3) else True if full else None, sum(v > 0 for v in p3) if p3 else None, len(p3), f"of {len(p3)}")
    if bank:
        P = next((r for r in (T, ytd, L) if r and ok(r.get("prov")) and ok(r.get("ppop"))), None); v = P["prov"] / P["ppop"] if P and P["ppop"] > 0 else None
        add("losses", "Loan losses take at most half of the profit before them", True, None if not P else P["ppop"] > 0 and v <= c["loss_max"], v, c["loss_max"], "%")
        v = G.get("npl"); add("npl", "Bad loans at most 5% of loans", False, v <= c["npl_max"] if ok(v) else None, v, c["npl_max"], "%")
        v = G.get("lcr"); add("lcr", "Liquid assets at least 110% of a 30-day outflow", False, v >= c["lcr_min"] if ok(v) else None, v, c["lcr_min"], "%")
    else:
        cr = recent("cr"); v = sum(cr) / len(cr) if len(cr) >= 2 else None
        add("combined", "Claims and costs below premiums (combined ratio under 100%)", True, None if v is None else v < c["combined_max"], v, c["combined_max"], "%")
        rd = recent("pyd"); v = sum(rd) / len(rd) if len(rd) >= 2 else None
        add("reserves", "Old claims did not cost more than was set aside", True, None if v is None else v >= 0, v, 0, "%", None if v is None else "share of premiums released from earlier years" if v >= 0 else "share of premiums added for earlier years")
    add("dilution", "Share count grows at most 3% a year (3 years)", False, None if dl is None else dl <= c["dilution_max"], dl, c["dilution_max"], "%/yr", "share counts jump and no split explains it" if jump else None)
    fg = d.get("filing_flags"); add("filings", "No restatement, going-concern or late-filing warning", False, None if fg is None else len(fg) == 0, None, None, "", "; ".join(fg) if fg else None)
    low1 = lambda s: s[0].lower() + s[1:]
    gaps.extend("not checked: " + low1(x["label"]) for x in S if x["pass"] is None and not x["critical"])
    # quality
    Q = []
    def fact(k, label, p, value, unit): Q.append({"k": k, "label": label, "pass": None if p is None else bool(p), "value": value if ok(value) else None, "unit": unit})
    fact("ret", f"Return on {word} at least 10% (average of 3 to 5 years)", None if len(Y) < 3 else avg >= .10, avg, "%")
    fact("steady", "Return steady: worst year at least 60% of the average", None if len(Y) < 4 else avg > 0 and min(Y) >= .6 * avg, min(Y) / avg if len(Y) >= 4 and avg > 0 else None, "ratio")
    if bank:
        v = [r["ci"] for r in A[-3:] if ok(r.get("ci"))]; v = sum(v) / 3 if len(v) == 3 else None; fact("cost", "Costs at most 55% of income (3-year average)", None if v is None else v <= .55, v, "%")
        v = [r["cor"] for r in A[-5:] if ok(r.get("cor"))]; v = sum(v) / len(v) if len(v) >= 3 else None; fact("risk", "Loan losses at most 0.5% of loans a year (average of 3 to 5 years)", None if v is None else v <= .005, v, "%2")
    else:
        v = [r["cr"] for r in A[-5:] if ok(r.get("cr"))]; v = sum(v) / len(v) if len(v) >= 3 else None; fact("under", "Combined ratio at most 95% (average of 3 to 5 years)", None if v is None else v <= .95, v, "%")
        v = [r["pyd"] for r in A[-5:] if ok(r.get("pyd"))]; fact("release", "Old claims cost no more than set aside, every year", None if len(v) < 3 else all(x >= 0 for x in v), sum(x >= 0 for x in v) if v else None, f"of {len(v)}")
    ps = [own(r) / n if n and own(r) is not None else None for r, n in zip(A, dN)]; gb = None
    for n in (5, 4, 3):
        i = next((i for i, r in enumerate(A) if abs(days(r["end"], L["end"]) - 365.25 * n) <= 40), None)
        if gb is None and i is not None and pos(ps[i]) and pos(ps[-1]) and not jump: gb = (ps[-1] / ps[i]) ** (1 / n) - 1
    fact("book", f"{'Tangible book' if bank else 'Book'} value a share grows at least 2.5% a year", None if gb is None else gb >= .025, gb, "%/yr")
    fact("shares", "Share count not rising (at most 0.5% a year)", None if dl is None else dl <= .005, dl, "%/yr")
    K = [x for x in Q if x["pass"] is not None]; p = sum(x["pass"] for x in K); q0 = Q[0]["pass"]
    lv = None if len(K) < 4 else "low" if (q0 is False and avg < .06) or (p <= len(K) // 3 and not q0) else "high" if q0 and p >= len(K) - 1 else "normal"
    out["quality"] = {"level": lv, "passed": p, "known": len(K), "facts": Q}; qv = d.get("quality_view") or {}
    if lv and qv.get("level") in LEVELS and qv.get("why"):
        if LEVELS.index(qv["level"]) <= LEVELS.index(lv): out["quality"].update(rule_level=lv, level=qv["level"], why=qv["why"])
        else: gaps.append("the quality level set by hand is above the rules' level: not used")
    # price
    if ret is not None and ret > 0:
        pay = [r["dps"] * r["shares"] / (r["ni"] - max(gain(r), 0)) for r in A[-3:] if ok(r.get("dps")) and pos(r.get("shares")) and ok(r.get("ni")) and r["ni"] - max(gain(r), 0) > 0]; pay = min(sum(pay) / len(pay), 1) if pay else 0
        if not pay: gaps.append("dividends not found: all payouts are counted as buybacks")
        sc = fin_scenarios(ret, mult, c["disc"], g); ann_at = lambda m: fin_path(m, N, book, pay, fin_scenarios(ret, m * N / book, c["disc"], g)[2], g, c["cost"], tax)[-1]["ann"]
        def top(target):
            lo, hi = .01 * book / N, 40 * book / N
            for _ in range(80):
                m = (lo + hi) / 2
                if ann_at(m) > target: lo = m
                else: hi = m
            m = (lo + hi) / 2; return m if abs(ann_at(m) - target) <= 1e-6 else None
        for s in sc:
            w = fin_path(price, N, book, pay, s, g, c["cost"], tax); out["scenarios"].append({**s, "ann": w[-1]["ann"], "price_end": w[-1]["price"], "low": min(x["price"] for x in w) / price - 1})
        # the return on book with which the base case pays the middle of the two limits at today's price
        lo, hi = 0, 5
        for _ in range(80):
            m = (lo + hi) / 2
            if fin_path(price, N, book, pay, fin_scenarios(m, mult, c["disc"], g)[2], g, c["cost"], tax)[-1]["ann"] < mid: lo = m
            else: hi = m
        need1 = (lo + hi) / 2
        out["price"] = {"price": price, "low": top(c["req_high"]), "high": top(c["req_low"]), "multiple": mult, "oe_yield": None, "growth_used": None, "growth_3y": None, "growth_5y": None, "implied": None, "implied_low": None, "implied_high": None,
                        "kind": kind, "need": need1, "delivered": ret, "earn_yield": ret * book / mcap, "payout": pay, "rare": need1 > max(Y), "expected": out["scenarios"][2]["ann"]}
        spr = [fin_path(price, N, book, pay, fin_scenarios(ret * (1 + .10 * a), mult, max(c["disc"] + .01 * b, g + .0075 * e + .015), g + .0075 * e)[2], g + .0075 * e, c["cost"], tax)[-1]["ann"] for a in Z5 for b in Z5 for e in Z5]
        cf = lambda r: pb_of(ret, r, g, .9) * book / N / (1 + c["cost"] + tax)
        out["price"].update(chance=spread_of(spr, mid), cf_low=cf(c["req_high"]), cf_high=cf(c["req_low"]), req_low=c["req_low"], req_high=c["req_high"], excess_cash=None)
        out["size"] = size_of(min(s["low"] for s in out["scenarios"]), d.get("vol3y"), c["loss_floor_fin"], c)
        if out["size"] is None: doubt.append("the 3-year volatility of the stock is not known")
        out["tests"] = [{"k": "ret", "limit": sc[1]["returns"][0], "now": rT}, *({"k": x["k"], "limit": x["limit"], "now": x["value"]} for x in S if x["k"] in ("capital", "losses", "solvency", "combined"))]
    notes.append(("US rules book expected loan losses for the whole life of a loan at once, European rules do so only after the risk has risen: do not compare the two directly" if bank else "US rules and IFRS 17 measure an insurer's equity and profit differently: do not compare the two directly") if F.get("standard") == "US GAAP"
                 else ("tangible book, return and loan losses come from the bank's own reports" if bank else "book value under IFRS 17 leaves out the unearned profit of life contracts (CSM): the return on book looks higher for a life insurer"))
    # verdict
    bad = [x for x in S if x["pass"] is False]
    if bad: return end("unsafe", [x["label"] + ": not met" + (f" ({x['note']})" if x["note"] else "") for x in bad])
    un = [x for x in S if x["critical"] and x["pass"] is None]
    if un: return end("none", ["not enough data: " + low1(x["label"]) for x in un])
    q = out["quality"]
    if not q["level"]: return end("none", f"only {q['known']} of the 6 quality facts are known (4 needed)")
    if q["level"] == "low": return end("weak", q.get("why") or f"{q['passed']} of {q['known']} quality facts met")
    if not out["price"]: return end("none", f"fewer than 3 years of return on {word}" if len(Y) < 3 else f"the return on {word} of the last year is not known" if ret is None else f"the return on {word} is zero or negative without one-time gains: no price range")
    if out["price"]["low"] is None or out["price"]["high"] is None: return end("none", NO_ROOT)
    cross(out["price"], gaps)
    return end(sure_state("below" if price < out["price"]["low"] else "price_high" if price > out["price"]["high"] else "in_range", out["price"]["chance"], c))


# ---------- the file ----------
def decide(d, table):
    c = {**DEFAULTS, **(d.get("settings") or {})}; today = d["today"]; why, gaps, notes = [], [], list(d.get("notes") or []); mid = None
    out = {"engine": ENGINE, "state": "none", "label": STATES["none"], "reasons": why, "gaps": gaps, "notes": notes, "route": None, "base": None, "safety": [], "inputs": None, "oneoff": None, "latest": d.get("latest"), "quality": None,
           "price": None, "scenarios": [], "size": None, "nosize": None, "settings": c, "rate": None, "evidence": EVIDENCE, "tests": []}
    # no position size without a price state (v9), nor when the result leans on older or incomplete figures than the newest report (v11): the reasons are in nosize
    doubt = []
    def end(s, r=None):
        if r: why.extend(r if isinstance(r, list) else [r])
        out["state"] = s; out["label"] = STATES[s]
        if s in ("none", "unsafe", "weak"): out["size"] = None
        elif s == "price_high": out["size"] = None; out["nosize"] = ["the price is above the range: the base case pays less than the required return"]
        elif s == "close" and out["price"] and ok(out["price"]["high"]) and d["price"] > out["price"]["high"]: out["size"] = None; out["nosize"] = ["the price is above the range, though too close to call"]   # under the range it keeps its size, as a price inside it does: a lower price never costs the size
        elif doubt: out["size"] = None; out["nosize"] = doubt
        return out
    wrong = next((k for k in sorted(c) if k not in BOUNDS or not ok(c[k]) or not BOUNDS[k][0] <= c[k] <= BOUNDS[k][1]), None)
    if wrong: return end("none", f"the limits set by hand must be numbers in a possible range, over 5 years: check {wrong}")
    c["years"] = DEFAULTS["years"]   # 5.0 counts as 5
    # (v13) growth for ever and the required return belong to a currency: both follow the 10-year government yield of the currency of the price, to 0.1 point. A limit set by the reader is left as it is
    own = set(d.get("settings") or {}); rt = d.get("rate") or {}; y = rt.get("y10"); seen = age_of(rt.get("date"), today); no_rate = None
    if ok(y) and -.03 <= y <= .30 and seen is not None and -1 <= seen <= c["rate_age"]:
        y = math.floor(y * 1000 + .5) / 1000
        if "g_lt" not in own: c["g_lt"] = max(min(c["g_lt"], y - c["g_gap"]), 0)
        if "req_low" not in own: c["req_low"] = min(y + c["prem_low"], c["req_high"]) if "req_high" in own else y + c["prem_low"]   # one limit set by the reader: the other still follows the yield
        if "req_high" not in own: c["req_high"] = max(y + c["prem_high"], c["req_low"])
        if "disc" not in own: c["disc"] = y + (c["prem_low"] + c["prem_high"]) / 2
        out["rate"] = {"cur": rt.get("cur"), "y10": y, "date": str(rt["date"])[:10]}
    elif not {"g_lt", "req_low", "req_high", "disc"} <= own: no_rate = f"the 10-year government yield{' for ' + str(rt['cur']) if rt.get('cur') else ''} is {'too old' if ok(y) and seen is not None and seen > c['rate_age'] else 'not known'}: growth and required return depend on the currency"
    # accounts in another currency than the price: their growth holds that currency's inflation, so it is moved by the gap between the two yields before it meets a required return in the currency of the price
    ra = d.get("rate_acc"); kx = 1.0
    if ra is not None:
        ya, sa = ra.get("y10"), age_of(ra.get("date"), today)
        if out["rate"] and ok(ya) and -.03 <= ya <= .30 and sa is not None and -1 <= sa <= c["rate_age"]:
            kx = (1 + y) / (1 + math.floor(ya * 1000 + .5) / 1000)
            if abs(kx - 1) > .0005: notes.append(f"the accounts are in {ra.get('cur')} and the price in {rt.get('cur')}: growth{' and return' if d.get('financial') else ''} are {r1(abs(kx - 1) * 100)} points a year {'lower' if kx < 1 else 'higher'} here than in the accounts, the gap between the two government yields")
        else: gaps.append(f"no dated 10-year yield for {ra.get('cur') or 'the currency of the accounts'}: growth in that currency cannot be compared with a return in {rt.get('cur') or 'the currency of the price'}"); doubt.append("growth and required return are in two currencies")
    d = {**d, "_auto": not own & {"req_low", "req_high"}, "_y": y if out["rate"] else 0, "_kx": kx}
    mid = (c["req_low"] + c["req_high"]) / 2
    if not (c["disc"] - c["g_lt"] >= .01 - 1e-9 and c["req_low"] - c["g_lt"] >= .01 - 1e-9 and c["req_low"] <= c["req_high"] <= 1 and 0 < c["cap"] <= 1 and 0 <= c["loss_budget"] <= 1 and 0 <= c["cost"] <= .05):
        return end("none", f"the limits set by hand do not work: the required return must start at {r1((c['g_lt'] + .01) * 100)}% a year or more, the second limit must not be under the first, and the two position limits lie between 0 and 100%")
    pday = str(d["price_date"])[:10] if d.get("price_date") else None; page = days(pday, d["today"]) if pday else 0
    old_price = f"the price is of {dmy(pday)}: too old to compare with a range" if page > 10 else f"the price is dated {dmy(pday)}, after the day of the run" if page < -1 else None   # (v10, v11) said once the route is known
    if "price_date" in d and not pday: doubt.append("the price has no date")
    if page == -1: doubt.append("the price is dated a day after the run")   # a time zone can explain one day, never prove it (v12)
    A0 = sorted([dict(r) for r in d.get("annual") or [] if r and r.get("end")], key=lambda r: r["end"])
    R0 = route(table, d.get("ticker"), d.get("sector"), d.get("industry"), d.get("lender"))   # a sector that needs its own model is said first
    if R0 and R0["model"] == "needs" and not R0.get("if_profitable"):
        out["route"] = {"key": R0["key"], "name": R0["name"], "model": R0["model"], "cyclical": R0["cyclical"], "look": R0["look"], "caution": R0.get("caution")}; return end("none", R0["caution"])
    if R0 and R0["model"] in ("bank", "insurer"):   # their own model: equity only, no cash flow and no debt ratio
        out["route"] = {"key": R0["key"], "name": R0["name"], "model": R0["model"], "cyclical": R0["cyclical"], "look": R0["look"], "caution": R0.get("caution")}
        if not pos(d.get("price")): why.append("no price")
        if not pos(d.get("shares")): why.append("no share count")
        if d.get("currency_ok") is False: why.append("accounts and price are in different currencies and no dated rate was found")
        if old_price: why.append(old_price)
        if no_rate: why.append(no_rate)
        return end("none") if why else financial(d, c, R0["model"], out, end, doubt)
    fok = lambda r: bool(r) and pos(r.get("rev")) and ok(r.get("ocf")) and ok(r.get("capex"))
    N0 = A0[-1] if A0 else None   # the newest annual report as published, also when it lacks sales or cash flow
    if any(map(fok, A0)):
        while not fok(A0[-1]): A0.pop()   # a newer year that lacks sales or cash flow: the last complete year is used, its age decides
    if N0 and A0 and A0[-1]["end"] < N0["end"]: gaps.append(f"old data: the report of the year to {dmy(N0['end'])} has no complete sales and cash flow in the free sources, so the 3-year tests stop a year earlier"); doubt.append("the newest annual report is incomplete")
    if not pos(d.get("price")): why.append("no price")
    if not pos(d.get("shares")): why.append("no share count")
    if not A0: why.append("no annual statements")
    if no_rate: why.append(no_rate)
    if d.get("currency_ok") is False: why.append("accounts and price are in different currencies and no dated rate was found")
    if why: return end("none")
    price, shares, ref = d["price"], d["shares"], d.get("mcap_ref"); sb = share_basis(price, shares, ref)
    if sb["ok"] is False:
        if sb["split"]: shares = ref / price; notes.append(f"share count on another split basis ({_num(sb['split'])}:1): market value used")
        elif sb["ratio"] > 1: shares = ref / price; gaps.append(f"the market value is {r1((sb['ratio'] - 1) * 100)}% above shares × price (probably other share classes): the larger, more cautious value is used"); doubt.append("shares × price and the market value differ by more than 10%")
        elif sb["ratio"] >= .6: gaps.append(f"share count {r1((1 / sb['ratio'] - 1) * 100)}% above the market value's: the larger, more cautious count is used"); doubt.append("shares × price and the market value differ by more than 10%")
        else: return end("none", "shares × price and the market value disagree by more than 40%")
    # one share class counted instead of all (Heico: 55 of 139 million): the diluted count of the newest accounts is used when today's count is well under it
    whole = False; n1 = None; t_ = d.get("ttm"); q = t_ if t_ and pos(t_.get("dsh")) and t_["end"] > A0[-1]["end"] else A0[-1]
    if d.get("splits") is not None and not d.get("per_adr") and pos(q.get("dsh")):
        n0 = fix_scale(q["dsh"], shares)[0]; n1 = n0
        for s in d["splits"]:
            if s["date"] > q["end"]: n1 *= s["ratio"]
        near1 = lambda x: .85 * x <= shares <= 1.45 * x
        if not near1(n0) and not near1(n1) and shares < n1: shares = n1; whole = True; gaps.append("today's share count looks like one share class only: the diluted count of the accounts is used")
    B = split_basis(A0, d.get("splits"), None if d.get("per_adr") else shares); A = B["rows"]; L = A[-1]; notes.extend(B["notes"]); out["rows"] = A
    if not B["ok"] and not d.get("per_adr"): return end("none", "today's share count and the accounts' differ by more than 45% and no split explains it")
    # (v13) options, restricted shares and convertibles already issued: the newest year's diluted average over its basic average, applied to today's count
    if not d.get("per_adr") and not whole and len(A) > 1 and pos(L.get("dsh")) and pos(L.get("shares")) and pos(A[-2].get("shares")) and 330 <= days(A[-2]["end"], L["end"]) <= 400:
        q = L["dsh"] / ((L["shares"] + A[-2]["shares"]) / 2) - 1
        if .0005 < q <= .10: shares *= 1 + q; notes.append(f"options and similar rights add {r1(q * 100)}% to the share count")
        elif q > .10:   # that much is seldom options: shares issued during the year, a merger, a wrong count. Today's count holds those already, so the newest diluted count is used when it is higher
            nd = n1 if n1 else L["dsh"]
            if nd > shares * 1.10: doubt.append("the diluted share count is far above today's")
            if nd > shares: gaps.append(f"the accounts' diluted share count is {r1((nd / shares - 1) * 100)}% above today's: the diluted count is used"); shares = nd
    T = d["ttm"] if fok(d.get("ttm")) and d["ttm"]["end"] > L["end"] else None; P = T or (L if fok(L) else None)
    # (23 Dec 2026, owner's rule) always the newest report: profit, depreciation and interest come from the newest 12 months (or year) that has a profit,
    # even when that report lacks sales or cash flow; one missing line never sends the whole file back to an older report
    E = next(iter(sorted([r for r in (d.get("ttm"), N0, P, L) if r and r.get("end") and ebit(r) is not None], key=lambda r: r["end"], reverse=True)), P)
    if not P: return end("none", "missing in the free sources: " + ", ".join(n for k, n in (("rev", "sales"), ("ocf", "operating cash flow"), ("capex", "investment")) if not ok(L.get(k))))
    for i in range(max(1, len(A) - 5), len(A)):
        a, b = A[i - 1].get("rev"), A[i].get("rev")
        if pos(a) and pos(b) and (b / a < .7 or b / a > 1.7): gaps.append(f"sales changed by {r1((b / a - 1) * 100)}% in {A[i]['end'][:4]}: a sale, a merger or a restatement can break the series")
    bal = None   # the newest balance sheet that has the debt, whatever its cash flow lacks (v9)
    for r in (d.get("balance"), P, N0, L):
        if r and r.get("end") and r["end"] <= today and ok(r.get("debt")) and (bal is None or r["end"] > bal["end"]): bal = r
    # the newest balance sheet without its total debt (v11): what it does say (parts falling due, cash) is kept, and an older total counts only with a margin.
    # Both reports without any debt line: still no debt line, checked in core against the other liabilities of the newest one. An older total of zero says nothing about today (v12): the same check, and no size
    NB = d["balance"] if (d.get("balance") or {}).get("end") and d["balance"]["end"] <= today else None; newer = bool(bal and NB and NB["end"] > bal["end"])
    def most(k): return max((r[k] for r in (NB, bal) if r and ok(r.get(k))), default=None)
    if bal and days(bal["end"], today) > c["max_age_flows"]: return end("none", f"accounts too old: the newest total debt is of {dmy(bal['end'])}")
    if newer and bal["debt"] == 0 and not pos(most("due12")) and not pos(most("due24")): 
        if not bal.get("nodebt"): gaps.append(f"old data: the balance sheet of {dmy(NB['end'])} does not give the total debt; there was none on {dmy(bal['end'])}, so its other liabilities are checked instead"); doubt.append("the newest report does not give the total debt")
        bal = {**NB, "debt": 0, "nodebt": 1}
    elif newer or (bal and days(bal["end"], today) > c["max_age"] and days(P["end"], today) <= c["max_age"]):
        cs = [r["cash"] for r in (bal, NB if newer else bal) if ok(r.get("cash"))]; mg = r1(c["old_margin"] * 100)
        gaps.append(f"old data: the balance sheet of {dmy(NB['end'])} does not give the total debt; the debt of {dmy(bal['end'])} is used and must pass with {mg}% more" if newer else f"old data: the newest balance sheet is of {dmy(bal['end'])}; its debt must pass with {mg}% more")
        if newer: bal = {**bal, "due12": most("due12"), "due24": most("due24"), "cash": min(cs) if cs else None, "debt": max(bal["debt"], most("due12") or 0, most("due24") or 0)}
        bal = {**bal, "stale": True}; doubt.append("the newest report does not give the total debt")
    fl = days(P["end"], today); any_ = min(fl, days(bal["end"], today) if bal and bal.get("end") else 1e9)
    if fl > c["max_age_flows"] or any_ > c["max_age"]: return end("none", f"accounts too old: cash flow to {dmy(P['end'])}, {fl} days")
    if fl > c["max_age"] and E["end"] <= P["end"]: gaps.append(f"old data: sales and cash flow only to {dmy(P['end'])} ({fl} days old), a half-year report should be newer")
    if fl > c["max_age"] or E["end"] > P["end"]: doubt.append("sales or cash flow are older than the newest report")
    if E["end"] > P["end"]: gaps.append(f"old data in the price range: sales or cash flow stop at {dmy(P['end'])}; the debt tests use profit to {dmy(E['end'])}")
    be = (d.get("balance") or {}).get("end")
    if be and be > E["end"] and (_d(be) - _d(E["end"])).days > 45: gaps.append(f"old data: the balance sheet is of {dmy(be)} but the newest usable profit is to {dmy(E['end'])}")
    if d.get("ifrs") and not ok(P.get("lease")): gaps.append("lease repayments not found (IFRS books them outside operating cash flow): owner earnings may be too high"); doubt.append("lease repayments are not known")
    R = route(table, d.get("ticker"), d.get("sector"), d.get("industry"), d.get("lender"))
    if not R: return end("none", "sector unknown: no method can be chosen")
    known = [abs(r["sbc"]) / r["rev"] for r in A + ([T] if T else []) if ok(r.get("sbc")) and pos(r.get("rev"))]; hi_s = max(known) if known else R["sbc_allowance"]
    oe_at = lambda m: lambda r: owner_earnings(r, m * r["rev"] if r and ok(r.get("rev")) else None)
    if R.get("if_profitable"):
        s3 = [oe_at(hi_s)(r) for r in A[-3:]]
        if len(s3) >= 3 and all(map(ok, s3)) and sum(s3) > 0: R = next(x for x in table["routes"] if x["key"] == R["if_profitable"])
    out["route"] = {"key": R["key"], "name": R["name"], "model": R["model"], "cyclical": R["cyclical"], "look": R["look"], "caution": R.get("caution")}
    if R["model"] == "needs": return end("none", R["caution"])
    if old_price: return end("none", old_price)
    if ok(R.get("g_lt")): c["g_lt"] = min(c["g_lt"], R["g_lt"])   # concessions end: lower long-run growth
    unknown = not ok(P.get("sbc")) or any(not ok(r.get("sbc")) for r in A[-3:]); bound = [hi_s] + ([0] if unknown and not known else [])
    y3 = str(int(L["end"][:4]) - 3); guess = any(y >= y3 for y in B["guessed"]) or (not B["ok"] and not d.get("per_adr"))   # an unconfirmed split in the last 3 years: dilution cannot be read
    # a year of unusually heavy investment (latest margin under half of the 3-year average): tried on both margins as well
    def one(m):
        a = core(d, c, R, A, P, bal, shares, mid, oe_at(m), guess, False, E); b = a["base"]; heavy = not R["cyclical"] and pos(b["margin_3y"]) and b["margin_latest"] < .5 * b["margin_3y"]
        return [a, core(d, c, R, A, P, bal, shares, mid, oe_at(m), guess, True, E)] if heavy else [a]
    W0 = [one(m) for m in bound]; V0 = W0[0]; X = V0[-1]; run = [v[-1] for v in W0]
    for k in ("base", "safety", "inputs", "quality", "price", "scenarios", "size", "tests", "settings"): out[k] = X[k]
    out["oneoff"] = X.get("oneoff"); doubt.extend(X["doubt"])
    gaps.extend(X["gaps"]); X["base"]["sbc_known"] = not unknown; X["base"]["sbc_allowance"] = hi_s if unknown else None
    if unknown:
        if known: notes.append(f"pay in shares missing in some years: the highest known share of sales used ({r1(hi_s * 100)}%)")
        else: gaps.append(f"pay in shares not published in the data: tried at 0 and at {r1(hi_s * 100)}% of sales")
    if R.get("caution"): notes.append(R["caution"])
    # (v14) worked out on several readings and one of them has the price above its range: whatever the others say, no largest position
    if X["state"] != "price_high" and any(q["state"] == "price_high" for v in W0 for q in v): doubt.append("one of the readings puts the price above its range")
    if len(V0) > 1:
        a, b = V0[0], X["base"]; b["heavy"] = True
        gaps.append(f"heavy investment: owner earnings are {r1(b['margin_latest'] * 100)}% of sales over the latest 12 months against {r1(b['margin_3y'] * 100)}% on the 3-year average; the figures shown use the average")
        if a["state"] != X["state"] and "close" in (a["state"], X["state"]) and a["state"] in PRICED and X["state"] in PRICED: return end("close", [*X["why"], "a year of heavy investment moves the result"])
        if a["state"] != X["state"] and (X["state"] != "price_high" or a["state"] == "unsafe"):   # the thinner margin can only make the price look dearer
            return end("none", ["a year of heavy investment decides the result", f"on the 3-year average: {STATES[X['state']]}; on the latest 12 months: {'no price range' if a['state'] == 'none' else STATES[a['state']]}"])
    if len(run) > 1 and run[1]["state"] != X["state"] and "close" in (run[1]["state"], X["state"]) and run[1]["state"] in PRICED and X["state"] in PRICED: return end("close", [*X["why"], "pay in shares is not published in the data and moves the result"])
    if len(run) > 1 and run[1]["state"] != X["state"]:
        return end("none", ["pay in shares is not published in the data and it decides the result", f"with {r1(hi_s * 100)}% of sales: {STATES[X['state']]}; without: {STATES[run[1]['state']]}"])
    return end(X["state"], X["why"])


def new_growth(d, A):
    """Newest growth of sales (v9): the last 12 months against the 12 before; else the newest half-year or nine months against the same a year earlier; else the last full year.
    The scenarios never start above it: a 3-year average can hide sales that have stopped growing (Novo Nordisk, 23 Dec 2026)."""
    L = A[-1]; K = A[-2] if len(A) > 1 else None; N, T = d.get("latest"), d.get("ttm")
    if T and T.get("end") and T["end"] > L["end"] and pos(T.get("rev")) and pos(T.get("rev_prev")): return {"v": T["rev"] / T["rev_prev"] - 1, "p": "last 12 months"}
    if N and N.get("prev") and (N.get("months") or 0) >= 6 and N["end"] > L["end"] and pos(N.get("rev")) and pos(N["prev"].get("rev")): return {"v": N["rev"] / N["prev"]["rev"] - 1, "p": "newest nine months" if N["months"] == 9 else "newest half-year"}
    if K and pos(L.get("rev")) and pos(K.get("rev")) and 330 <= days(K["end"], L["end"]) <= 400: return {"v": L["rev"] / K["rev"] - 1, "p": "last full year"}
    return None


def core(d, c, R, A, P, bal, shares, mid, oe_of, guess, avg, E):
    why, gaps = [], []; o = {"state": "none", "why": why, "gaps": gaps, "base": None, "safety": [], "quality": None, "price": None, "scenarios": [], "size": None, "tests": [], "doubt": [], "settings": c}
    oeP = oe_of(P); Y = [r for r in A if ok(oe_of(r)) and pos(r.get("rev"))]; last3 = Y[-3:]; low1 = lambda s: s[0].lower() + s[1:]; LA = A[-1]; price = d["price"]
    m3 = sum(oe_of(r) for r in last3) / sum(r["rev"] for r in last3) if len(last3) >= 2 else None
    m5 = sum(oe_of(r) / r["rev"] for r in Y[-5:]) / min(len(Y), 5) if len(Y) >= 4 else None; mP = oeP / P["rev"]; cyc = R["cyclical"] and m5 is not None
    margin = m5 if cyc else (m3 if avg else min(mP, m3)) if m3 is not None else mP
    basis = "5-year average, cyclical sector" if cyc else "3-year average, heavy investment now" if avg else "3-year average, lower than the latest" if m3 is not None and m3 < mP else "latest 12 months"
    if R["cyclical"] and m5 is None: gaps.append("fewer than 4 years of cash flow: the margin could not be averaged over a cycle")
    ab = lambda k: abs(P[k]) if ok(P.get(k)) else None
    o["base"] = {"end": P["end"], "rev": P["rev"], "ocf": P["ocf"], "capex": abs(P["capex"]), "intang": ab("intang"), "sbc": ab("sbc"), "lease": ab("lease"), "oe": oeP, "margin_latest": mP, "margin_3y": m3,
                 "margin_5y": m5, "margin": margin, "basis": basis, "oe_used": margin * P["rev"], "shares": shares, "mcap": shares * price}
    S = o["safety"]
    def add(k, label, critical, p, value, limit, unit, note=None): S.append({"k": k, "label": label, "critical": critical, "pass": p, "value": value if ok(value) else None, "limit": limit, "unit": unit, "note": note})
    oe3 = sum(oe_of(r) for r in last3) if len(last3) == 3 else None; add("oe", "Earns cash after investment and stock pay (3 years)", True, None if oe3 is None or (oe3 > 0 and not in_row(last3)) else oe3 > 0, oe3, 0, "money", "a year is missing between the three" if oe3 is not None and oe3 > 0 and not in_row(last3) else None)
    debt = bal["debt"] if bal else None; cash = bal["cash"] if bal and ok(bal.get("cash")) else 0
    # (v13) IFRS profit leaves the rent out, so the lease debt belongs in the debt tests; not in the data: five years of repayments
    ld = 0; lp = next((abs(r["lease"]) for r in (P, LA) if ok(r.get("lease"))), None); LD = next((r["leasedebt"] for r in (bal, d.get("balance"), LA) if r and ok(r.get("leasedebt"))), None)
    if d.get("ifrs") and ok(debt) and not bal.get("nodebt"):
        if LD is not None: ld = abs(LD)
        elif lp and lp > .01 * P["rev"]: ld = c["lease_years"] * lp; gaps.append(f"lease debt not in the data: {_num(c['lease_years'])} years of lease repayments are counted instead")
    nd = debt + ld - cash if ok(debt) else None
    op = ebit(E); more = 1 if not pos(debt) or not ok(LA.get("debt")) else max(debt / LA["debt"], 1) if LA["debt"] > 0 else None
    old = not ok(E.get("int")) and ok(LA.get("int")) and more is not None; ir = abs(E["int"]) if ok(E.get("int")) else abs(LA["int"]) * more if old else None
    if d.get("ifrs") and pos(debt) and ir is not None and ir < .01 * debt:   # debt raised late in the year, or another line (v11: also in the engine)
        ir = None
        if nd > 0: gaps.append("interest under 1% of the debt: read as not published")
    op_old = ok(op) and days(E["end"], P["end"]) > 45; int_old = old and ir is not None and pos(nd) and E["end"] > LA["end"]; stale = bool(bal and bal.get("stale"))
    if int_old: gaps.append(f"interest not in the newest report: the figure of the year to {dmy(LA['end'])} is used" + (", raised as much as the debt" if more > 1.005 else ""))   # v9: never an old, smaller interest on a larger debt
    if op_old and pos(nd): gaps.append(f"old data: operating profit is not in the newest report; the profit to {dmy(E['end'])} is used and must pass {r1(c['old_margin'] * 100)}% lower")
    if bal and not ok(bal.get("cash")): gaps.append("cash not found: debt is read without subtracting any cash")
    dep = abs(E["dep"]) if ok(E.get("dep")) else abs(LA["dep"]) if ok(LA.get("dep")) else None
    def debt_tests(D, op, ir):
        nd = D - cash if ok(D) else None; ebitda = op + (dep or 0) if ok(op) else None; cov = cn = cv = dv = dp = dn = None
        if D == 0: cov, cn = True, "no debt"
        elif ok(nd) and nd <= 0: cov, cn = True, "more cash than debt"
        elif pos(ir) and ok(op): cv = op / ir; cov = cv >= c["cover_min"]
        elif ok(op) and ok(D):
            cv = op / (.10 * D)
            if cv >= c["cover_min"]: cov, cn = True, "interest not published: passes even at 10% interest on all debt"
            else: cv = None
        if ok(nd) and nd <= 0: dp, dn = True, "net cash"
        elif ok(nd) and ok(ebitda):
            if ebitda <= 0: dp, dn = False, "no operating profit before depreciation"
            else:
                dv = nd / ebitda; dp = dv <= c["debt_max"]
                if not dp and dep is None: dp, dn = None, "depreciation not found"
        return cov, cn, cv, dp, dv, dn
    cov, cn, cv, dp, dv, dn = debt_tests(debt + ld if ok(debt) else None, op, ir)
    # older figures may fail a test; they pass it only with a margin (v11): 25% more debt, 25% less profit, at least 10% interest
    if (stale or op_old or int_old) and pos(nd):
        X = debt_tests(debt * (1 + c["old_margin"] if stale else 1) + ld, op * (1 - c["old_margin"]) if op_old and op > 0 else op, max(ir or 0, .10 * debt) if int_old or stale else ir); t = "passes on older figures, but not with a margin for what the newest report leaves out"
        if cov is True and X[0] is not True: cov, cn = None, t
        if dp is True and X[3] is not True: dp, dn = None, t
        if not stale: o["doubt"].append("the newest report has no operating profit" if op_old else "the newest report has no interest")
    # no debt line in the filing is not proof of no debt (Textron and NVR use their own tags): all other long-term liabilities (all liabilities when the short-term part is not given) are counted as debt, and the tests must still pass (v11)
    if debt == 0 and bal.get("nodebt"):
        X = debt_tests(max(bal["assets"] - bal["equity"] - (bal["cl"] if ok(bal.get("cl")) else 0), 0), op, None) if all(ok(bal.get(k)) for k in ("assets", "equity")) else None
        if X and X[0] is True and X[3] is True: cn = dn = "no debt line in the filing; passes even with all other long-term liabilities counted as debt"
        else: cov = dp = cv = dv = None; cn = dn = "no debt line in the filing, and its other long-term liabilities could hide one" if X else "no debt line in the filing, and nothing to check it with"
    add("cover", "More cash than debt, or operating profit at least 3 times interest", True, cov, cv, c["cover_min"], "×", cn)
    add("debt", "Net debt at most 4 years of profit before depreciation", True, dp, dv, c["debt_max"], "×", dn)
    # (23 Dec 2026) the figures behind the two debt tests: the older scores read these too, one source for both
    o["inputs"] = {"end": E["end"], "bal_end": bal.get("end") if bal else None, "debt": debt + ld if ok(debt) else None, "leasedebt": ld, "cash": bal["cash"] if bal and ok(bal.get("cash")) else None, "op": op if ok(op) else None, "dep": dep, "int": ir}
    # (23 Dec 2026, owner's pick) one-off items: a warning only. What the two debt tests would read without write-downs and gains on businesses sold; no test,
    # state or price uses it. A gain beside a discontinued business is probably outside operating profit: shown, not taken off
    wd = E["wd"] if ok(E.get("wd")) and E["wd"] > 0 else 0; gain = E["gain"] if ok(E.get("gain")) else 0; outside = gain != 0 and ok(E.get("disc")) and abs(E["disc"]) > .1 * abs(gain); net1 = (0 if outside else gain) - wd
    if ok(op) and ok(E.get("op")) and (wd or gain):
        op2 = op - net1; e2 = op2 + (dep or 0); T1 = ok(nd) and nd > 0; v1 = op2 / ir if T1 and pos(ir) else None; v2 = nd / e2 if T1 and e2 > 0 else None; chg = []
        if v1 is not None and cov is not None and (v1 >= c["cover_min"]) != cov: chg.append("cover")
        if T1 and dp is not None and (v2 is not None and v2 <= c["debt_max"]) != dp: chg.append("debt")
        if chg or abs(net1) >= .1 * abs(op): o["oneoff"] = {"end": E["end"], "wd": wd, "gain": gain, "gain_outside": outside, "net": net1, "op": op2, "cover": v1, "debt": v2, "changes": chg}
    # parts falling due: both dates are tested (v9). One date alone (v11): the 24-month amount passes when one year of cash earnings covers all of it, fails when two do not, and in between the
    # file cannot conclude; with no date at all, the whole debt covered within a year is a pass. The ratio shown is the tighter one
    oeY = max(margin * P["rev"], 0); d1 = bal["due12"] if bal and ok(bal.get("due12")) else 0 if debt == 0 else None; d24 = bal["due24"] if bal and ok(bal.get("due24")) else None; d2 = None if d24 is None else max(d24, d1 or 0)
    one_, two_ = cash + oeY, cash + 2 * oeY; all_ = debt * (1 + c["old_margin"] if stale else 1) if pos(debt) else None
    label = "Debt due in 24 months covered by cash and owner earnings"; dpass = val = note = None; crit = False
    if debt == 0 and bal.get("nodebt") and not pos(d1) and not pos(d2):   # no debt line (v12): a loan can sit in the short-term liabilities (Trex keeps its credit line there), so all of them must be covered within a year
        label = "Debt due in 12 months covered by cash and owner earnings"; w = bal["cl"] if ok(bal.get("cl")) else bal["assets"] - bal["equity"] if all(ok(bal.get(k)) for k in ("assets", "equity")) else None
        if cov is True and w is not None and w <= one_: dpass = True; note = "no debt line in the filing; all short-term liabilities are covered by cash and one year of owner earnings"
        else: note = "no debt line in the filing, and its short-term liabilities could hold a loan that cash and one year of owner earnings do not cover"
    elif d1 is not None and d2 is not None:
        dpass = one_ >= d1 and two_ >= d2; val = min(one_ / d1 if d1 > 0 else math.inf, two_ / d2 if d2 > 0 else math.inf)
        if one_ < d1: note = "the part due within 12 months is not covered by cash and one year of owner earnings"
        elif d2 == 0: note = "nothing due"
    elif d2 is not None:
        dpass = True if d2 <= one_ else False if d2 > two_ else None; val = (one_ if dpass is True else two_) / d2 if d2 > 0 else None
        if d2 == 0: note = "nothing due"
        elif dpass is None: crit = True; val = None; note = "the part due within 12 months is not published, and one year of cash earnings does not cover the whole"
    elif d1 is not None:
        label = "Debt due in 12 months covered by cash and owner earnings"; dpass = one_ >= d1; val = one_ / d1 if d1 > 0 else None
        if d1 == 0: note = "nothing due"
        if dpass and all_ is not None and all_ <= two_: label = "Debt due in 24 months covered by cash and owner earnings"
        elif dpass and all_ is not None: gaps.append("the part of the debt due in the second year is not published"); o["doubt"].append("the debt due in the second year is not known")
    elif all_ is not None and all_ <= one_: dpass = True; val = one_ / all_; note = "dates not published: all the debt is covered by cash and one year of owner earnings"
    if dpass is None and not crit and ok(debt): o["doubt"].append("the filing has no debt line, and its short-term liabilities could hold a loan" if debt == 0 else "the dates of the debt are not published, and one year of cash earnings does not cover all of it")   # one more missing figure never gives back a size (v12)
    add("due", label, crit, dpass, val, 1, "×", note)
    dl = growth(A, "dsh", 3); dl = growth(A, "shares", 3) if dl is None else dl
    add("dilution", "Share count grows at most 3% a year (3 years)", False, None if dl is None or guess else dl <= c["dilution_max"], dl, c["dilution_max"], "%/yr",
        "share counts jump and no split explains it" if guess else None)
    fg = d.get("filing_flags"); add("filings", "No restatement, going-concern or late-filing warning", False, None if fg is None else len(fg) == 0, None, None, "", "; ".join(fg) if fg else None)
    gaps.extend("not checked: " + low1(x["label"]) for x in S if x["pass"] is None and not x["critical"])
    if fg is None and d.get("filings_open"): o["doubt"].append("the late-filing and restatement check was not done")   # it can be done for every US listing (v12: the input says so); European companies have no such list
    o["quality"] = quality(A, oe_of, guess); qv = d.get("quality_view") or {}
    if o["quality"]["level"] and qv.get("level") in LEVELS and qv.get("why"):   # a reader's own judgement, with its reason; the facts stay as measured, and four known facts are still needed (v9). It may lower the level, never raise it (v13)
        if LEVELS.index(qv["level"]) <= LEVELS.index(o["quality"]["level"]): o["quality"].update(rule_level=o["quality"]["level"], level=qv["level"], why=qv["why"])
        else: gaps.append("the quality level set by hand is above the rules' level: not used")
    kx = d.get("_kx") or 1; cx = lambda v: None if v is None else (1 + v) * kx - 1; seen3, seen5 = growth(A, "rev", 3), growth(A, "rev", 5); g3, g5 = cx(seen3), cx(seen5); gl = g5 if g3 is None else min(g3, g5) if R["cyclical"] and g5 is not None else g3; gn = new_growth(d, A); gn = gn and {**gn, "v": cx(gn["v"]), "seen": gn["v"]}; g = min(gl, gn["v"]) if gl is not None and gn else gl; g0 = None if g is None else max(min(g, c["g_cap"]), c["g_floor"]); mcap = shares * price
    # (v13) cash left after all debt, leases and 2% of sales belongs to the shareholders: it counts at face value, and what is left of the price must earn the required return without the interest of that cash. (Asking 8-10% of the cash itself would make a rich company look dearer than an indebted one.) Debt raises the required return
    tax = d.get("buy_tax") or 0; rc = max(d.get("_y") or 0, 0) * .75; fresh = bool(bal) and ok(debt) and ok(bal.get("cash")) and not bal.get("stale") and not bal.get("nodebt")
    xs = max(cash - debt - ld - c["cash_need"] * P["rev"], 0) if fresh else 0
    lev = min(max((dv or 0) - 1, 0) * c["lev_add"], c["lev_max"]) if d.get("_auto") and dp is True and ok(dv) else 0
    if lev: c = o["settings"] = {**c, "req_low": c["req_low"] + lev, "req_high": c["req_high"] + lev, "disc": c["disc"] + lev}; mid += lev
    if margin > 0 and g is not None:
        if g < gl - .005: gaps.append(f"sales have slowed: the price range starts from {r1(g * 100)}% growth ({gn['p']}), not from the {r1(gl * 100)}% a year of the last {5 if g3 is None else 3 if gl == g3 else 5} years")
        if g < c["g_floor"] - 1e-9: gaps.append(f"sales fell by {r1(-g * 100)}%: the calculation starts from a fall of {r1(-c['g_floor'] * 100)}%, so the range may still be too kind"); o["doubt"].append("sales fell faster than the calculation allows for")
        dps = abs(P["div"]) / shares if ok(P.get("div")) else abs(LA["div"]) / shares if ok(LA.get("div")) else 0
        def view(m_, xs):   # the whole price calculation, with a margin and an amount of spare cash
            oe = m_ * P["rev"]; k = min(xs, .9 * mcap); kp = k / shares; net = price - kp; mult = net * shares / oe
            at = lambda m: scenarios(g, m_, m, c["disc"], c); sc = at(mult); mp = lambda t: max_price(t, shares, P["rev"], m_, dps, lambda m: at(m)[2], c["cost"], tax); lo, hi = (None if v is None else v + xs / shares for v in (mp(c["req_high"]), mp(c["req_low"])))
            S_ = []
            for s in sc:
                p = path(net, shares, P["rev"], m_, dps, s, c["cost"], tax); S_.append({**s, "ann": p[-1]["ann"], "price_end": p[-1]["price"] + kp, "low": (min(x["price"] for x in p) + kp) / price - 1})
            def draw(a, b, e, h):   # one set of assumptions: long-run growth, starting growth, margin, rate of the exit multiple
                ds = c["disc"] + .01 * h; ck = {**c, "g_lt": min(c["g_lt"] + .0075 * a, ds - .015)}; mg = m_ * (1 + .10 * e)
                return path(net, shares, P["rev"], mg, dps, scenarios(g + .03 * b, mg, net * shares / (mg * P["rev"]), ds, ck)[2], c["cost"], tax)[-1]["ann"]
            cf = lambda r: (dcf(1, fade(g0, c["g_lt"], .80, 15), r, c["g_lt"]) * oe / (1 + c["cost"] + tax) + xs) / shares
            return {"oe": oe, "kp": kp, "mult": mult, "sc": sc, "lo": lo, "hi": hi, "S": S_, "draws": [draw(a, b, e, h) for a in Z5 for b in Z5 for e in Z5 for h in Z5], "cf": (cf(c["req_high"]), cf(c["req_low"]))}
        # Spare cash apart at face value, or left inside the business as reported: the reading that is better for the share is kept. Its interest is worth more than the cash itself at a high multiple,
        # so with the first reading alone a growing company with more cash would look dearer. Taking the better of the two in every case, more cash never lowers the range.
        W = [view(margin, 0)]; m_ = margin - xs * rc / P["rev"]
        if xs > 0 and m_ > 0: W.append(view(m_, xs))
        V = max(W, key=lambda v: v["S"][2]["ann"]); top_ = lambda f: None if any(f(v) is None for v in W) else max(map(f, W)); lo, hi = top_(lambda v: v["lo"]), top_(lambda v: v["hi"]); draws = [max(x) for x in zip(*(v["draws"] for v in W))]
        oe, kp, mult, sc = V["oe"], V["kp"], V["mult"], V["sc"]; base = sc[2]; o["scenarios"].extend(V["S"]); ch = spread_of(draws, mid)
        ig = implied_growth(mult, mid, c["g_lt"]); ten = math.prod(1 + x for x in fade(ig, c["g_lt"], .80, 10)) ** .1 - 1
        o["price"] = {"price": price, "low": lo, "high": hi, "multiple": mult, "oe_yield": oe / mcap, "growth_used": g0, "growth_3y": seen3, "growth_5y": seen5, "growth_now": gn["seen"] if gn else None, "growth_fx": kx - 1 if kx != 1 else None, "implied": ig,
                      "implied_low": implied_growth(mult, c["req_low"], c["g_lt"]), "implied_high": implied_growth(mult, c["req_high"], c["g_lt"]), "implied_edge": "low" if ig <= -.2999 else "high" if ig >= .5999 else None, "implied_ten": ten, "rare": ten > .18, "expected": o["scenarios"][2]["ann"],
                      "chance": ch, "cf_low": top_(lambda v: v["cf"][0]), "cf_high": top_(lambda v: v["cf"][1]), "req_low": c["req_low"], "req_high": c["req_high"], "lev_add": lev, "excess_cash": kp}
        o["size"] = size_of(min(s["low"] for s in o["scenarios"]), d.get("vol3y"), c["loss_floor"], c)
        if o["size"] is None: o["doubt"].append("the 3-year volatility of the stock is not known")
        o["tests"] = [{"k": "growth", "limit": base["growth"][0] / 2, "now": g}, {"k": "margin", "limit": sc[1]["margin_end"], "now": mP},
                      {"k": "debt", "limit": c["debt_max"], "now": dv} if dv is not None else {"k": "cover", "limit": c["cover_min"], "now": cv} if cv is not None else {"k": "dilution", "limit": c["dilution_max"], "now": dl}]
    bad = [x for x in S if x["pass"] is False]
    if bad: o["state"] = "unsafe"; why.extend(x["label"] + ": not met" + (f" ({x['note']})" if x["note"] else "") for x in bad); return o
    un = [x for x in S if x["critical"] and x["pass"] is None]
    if un: why.extend("not enough data: " + low1(x["label"]) for x in un); return o
    q = o["quality"]
    if not q["level"]: why.append(f"only {q['known']} of the 6 quality facts are known (4 needed)"); return o
    if q["level"] == "low": o["state"] = "weak"; why.append(q.get("why") or f"{q['passed']} of {q['known']} quality facts met"); return o
    if o["price"] and o["price"]["multiple"] > c["max_multiple"]: why.append(f"owner earnings are only {r1(margin * 100)}% of sales and the price is {math.floor(o['price']['multiple'] + .5)} times them: too thin for a price range"); return o
    if not o["price"]: why.append("fewer than 3 years of sales history" if margin > 0 else "owner earnings of the period are zero or negative: no price range"); return o
    if o["price"]["low"] is None or o["price"]["high"] is None: why.append(NO_ROOT); return o
    if xs > .5 * mcap: why.append(f"spare cash is {r1(xs / mcap * 100)}% of the market value: the price then says that the cash is not free, is being spent or is not all there, and this method cannot tell"); return o
    cross(o["price"], gaps)
    o["state"] = sure_state("below" if price < o["price"]["low"] else "price_high" if price > o["price"]["high"] else "in_range", o["price"]["chance"], c); return o


def entry_dates(today, parts):
    t = _d(today); return [(t + dt.timedelta(days=math.floor(i * 84 / max(parts - 1, 1) + .5))).isoformat() for i in range(parts)]


def load_routes(p=None):
    here = os.path.dirname(os.path.abspath(__file__))
    for q in ([p] if p else [os.path.join(here, "..", "data", "sector-routes.json"), os.path.join(here, "..", "assets", "sector-routes.json")]):
        if os.path.exists(q): return json.load(open(q, encoding="utf-8"))
    raise SystemExit("sector-routes.json not found")


if __name__ == "__main__":
    a = sys.argv[1:]; opt = lambda k: a[a.index(k) + 1] if k in a else None
    if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0)
    res = decide(json.load(open(a[0], encoding="utf-8")), load_routes(opt("--routes"))); s = json.dumps(res, ensure_ascii=False, indent=1)
    open(opt("--out"), "w", encoding="utf-8").write(s) if opt("--out") else print(s)
