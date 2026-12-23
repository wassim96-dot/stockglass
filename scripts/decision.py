#!/usr/bin/env python3
"""Decision file v5 (22 Dec 2026): the same engine as StockGlass decision.js (change both together; StockGlass tests/check-copies.mjs compares them).
The stock-verdict skill ships this file as scripts/decision.py. Reasons, conventions and limits: header of decision.js and docs/decision-file.md.
Usage: python3 decision.py input.json [--routes sector-routes.json] [--out decision.json]     (input = the object `decide` reads)
Money in one currency and full units, flows as positive amounts, rates as decimals, dates ISO. Rule-based screen, not investment advice."""
import datetime as dt, json, math, os, re, sys

ENGINE = "2026-12-23 v6 decision file"
DEFAULTS = {"req_low": .08, "req_high": .10, "g_lt": .04, "g_cap": .20, "years": 5, "cap": .05, "loss_budget": .02, "cost": .001,
            "max_age": 200, "max_age_flows": 400, "cover_min": 3, "debt_max": 4, "dilution_max": .03, "max_multiple": 150}
STATES = {"none": "Cannot conclude", "unsafe": "Fails the safety screen", "weak": "Business quality too low for this method",
          "price_high": "Sound business, price above the required-return range", "in_range": "Sound business, price inside the required-return range",
          "below": "Sound business, price below the required-return range"}
SPLITS = [1.5, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50]


def ok(v): return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
def pos(v): return ok(v) and v > 0
def _d(s): return dt.date.fromisoformat(str(s)[:10])
def days(a, b): return (_d(b) - _d(a)).days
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
            c = hit(ref / a, prod)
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
def route(table, sym, sector, industry):
    T = (table or {}).get("routes") or []; s = str(sym or "").upper()
    if not T: return None
    for r in T:
        if s in r["tickers"]: return r
    for t in (industry, sector):
        x = str(t or "").lower()
        if not x.strip(): continue
        for r in T[:-1]:
            if re.search(r["rx"], x): return r
    return T[-1] if str(sector or industry or "").strip() else None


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


def implied_growth(mcap, oe0, r, lt, years=10):
    if not pos(oe0) or not pos(mcap): return None
    lo, hi = -.30, .60; f = lambda g: dcf(oe0, [g] * years, r, lt) - mcap
    if f(lo) > 0: return lo
    if f(hi) < 0: return hi
    for _ in range(80):
        m = (lo + hi) / 2
        if f(m) < 0: lo = m
        else: hi = m
    return (lo + hi) / 2


def path(price, shares, rev, margin, dps0, s, cost):
    if not min(rev, shares, price, margin) > 0: return None
    m0 = price * shares / (rev * margin); n = len(s["growth"]); out = []; R, N, D, cash = rev, shares, dps0, 0.0
    for i, g in enumerate(s["growth"]):
        t = i + 1; R *= 1 + g; mg = margin + (s["margin_end"] - margin) * t / n; oe = max(R * mg, 0); mult = m0 + (s["exit_multiple"] - m0) * t / n; val = oe * mult
        dv = min(D * N * (1 + g), oe); left = oe - dv; p0 = val / N; nb = left / p0 if p0 > 0 else 0; dps = dv / N; N = max(N - nb, N * .85); D = dps; p = val / N; cash += dps
        tot = (p + cash) * (1 - cost) / (price * (1 + cost)); out.append({"year": t, "oe": oe, "price": p, "ann": tot ** (1 / t) - 1 if tot > 0 else -1})
    return out


def max_price(target, shares, rev, margin, dps, s, cost):
    lo, hi, n = .01 * rev * margin / shares, 400 * rev * margin / shares, len(s["growth"])
    for _ in range(80):
        m = (lo + hi) / 2
        if path(m, shares, rev, margin, dps, s, cost)[n - 1]["ann"] > target: lo = m
        else: hi = m
    return (lo + hi) / 2


def scenarios(g, margin, mult, r, c):
    lt = c["g_lt"]; g0 = max(min(g, c["g_cap"]), -.05); just = lambda p: dcf(1, fade(g0, lt, p, 15)[5:], r, lt); floor = (1 + lt) / (r - lt); n = c["years"]
    return [{"name": "severe", "growth": [-.10, 0, .02, .03, .03], "margin_end": margin * .70, "exit_multiple": min(12, mult)},
            {"name": "bear", "growth": fade(g0, lt, .50, n), "margin_end": margin * .88, "exit_multiple": min(floor, mult)},
            {"name": "base", "growth": fade(g0, lt, .80, n), "margin_end": margin, "exit_multiple": min((min(mult, 60) + just(.80)) / 2, mult)},
            {"name": "bull", "growth": fade(g0, lt, .95, n), "margin_end": margin * 1.04, "exit_multiple": min(mult, 60)}]


# ---------- quality ----------
def ebit(r): return r["op"] if ok(r.get("op")) else r["pretax"] + abs(r["int"]) if ok(r.get("pretax")) and ok(r.get("int")) else None
def _med(a):
    s = sorted(a); n = len(s); return s[(n - 1) // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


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
    add("roic", "Return on invested capital at least 10% (5-year median)", None if seen < 3 else lm or (rm is not None and rm >= .10), None if lm else rm, "little capital needed" if lm else "%")
    mean = sum(om) / len(om) if om else None
    add("steady", "Operating margin steady: worst of 5 years at least 60% of the average", None if len(om) < 4 else mean > 0 and min(om) >= .6 * mean, None if len(om) < 4 or not mean > 0 else min(om) / mean, "ratio")
    oe = [v for v in map(oe_of, L5) if ok(v)]
    add("cash", "Positive owner earnings every year", None if len(oe) < 4 else all(v > 0 for v in oe), sum(v > 0 for v in oe) if oe else None, f"of {len(oe)}")
    c3 = [r for r in A[-3:] if ok(r.get("ocf")) and ok(r.get("capex")) and ok(r.get("ni"))]; ni3 = sum(r["ni"] for r in c3); fc3 = 0
    for r in c3: fc3 = fc3 + r["ocf"] - abs(r["capex"])
    add("conversion", "Profits turn into cash: at least 80% over 3 years", None if len(c3) < 3 else ni3 > 0 and fc3 / ni3 >= .8, None if len(c3) < 3 or not ni3 > 0 else fc3 / ni3, "%")
    g5 = growth(A, "rev", 5); g5 = growth(A, "rev", 4) if g5 is None else g5; add("growth", "Sales grow faster than 2.5% a year", None if g5 is None else g5 >= .025, g5, "%/yr")
    d3 = growth(A, "dsh", 3); d3 = growth(A, "shares", 3) if d3 is None else d3; add("shares", "Share count not rising (at most 0.5% a year)", None if d3 is None or guess else d3 <= .005, d3, "%/yr")
    K = [x for x in F if x["pass"] is not None]; p = sum(x["pass"] for x in K); R0 = F[0]
    level = None if len(K) < 4 else "low" if (R0["pass"] is False and (rm is None or rm < .06)) or (p <= len(K) // 3 and not R0["pass"]) else "high" if R0["pass"] and p >= len(K) - 1 else "normal"
    return {"level": level, "passed": p, "known": len(K), "facts": F}


# ---------- the file ----------
def decide(d, table):
    c = {**DEFAULTS, **(d.get("settings") or {})}; today = d["today"]; why, gaps, notes = [], [], list(d.get("notes") or []); mid = (c["req_low"] + c["req_high"]) / 2
    out = {"engine": ENGINE, "state": "none", "label": STATES["none"], "reasons": why, "gaps": gaps, "notes": notes, "route": None, "base": None, "safety": [], "inputs": None, "oneoff": None, "latest": d.get("latest"), "quality": None,
           "price": None, "scenarios": [], "size": None, "settings": c, "tests": []}
    def end(s, r=None):
        if r: why.extend(r if isinstance(r, list) else [r])
        out["state"] = s; out["label"] = STATES[s]; return out
    A0 = sorted([dict(r) for r in d.get("annual") or [] if r and r.get("end")], key=lambda r: r["end"])
    R0 = route(table, d.get("ticker"), d.get("sector"), d.get("industry"))   # a sector that needs its own model is said first
    if R0 and R0["model"] == "needs" and not R0.get("if_profitable"):
        out["route"] = {"key": R0["key"], "name": R0["name"], "model": R0["model"], "cyclical": R0["cyclical"], "look": R0["look"], "caution": R0.get("caution")}; return end("none", R0["caution"])
    fok = lambda r: bool(r) and pos(r.get("rev")) and ok(r.get("ocf")) and ok(r.get("capex"))
    N0 = A0[-1] if A0 else None   # the newest annual report as published, also when it lacks sales or cash flow
    if any(map(fok, A0)):
        while not fok(A0[-1]): A0.pop()   # a newer year that lacks sales or cash flow: the last complete year is used, its age decides
    if not pos(d.get("price")): why.append("no price")
    if not pos(d.get("shares")): why.append("no share count")
    if not A0: why.append("no annual statements")
    if d.get("currency_ok") is False: why.append("accounts and price are in different currencies and no dated rate was found")
    if why: return end("none")
    price, shares, ref = d["price"], d["shares"], d.get("mcap_ref"); sb = share_basis(price, shares, ref)
    if sb["ok"] is False:
        if sb["split"]: shares = ref / price; notes.append(f"share count on another split basis ({_num(sb['split'])}:1): market value used")
        elif sb["ratio"] > 1: shares = ref / price; notes.append("share count lower than the market value implies (other share classes): market value used")
        elif sb["ratio"] >= .6: gaps.append(f"share count {r1((1 / sb['ratio'] - 1) * 100)}% above the market value's: the larger, more cautious count is used")
        else: return end("none", "shares × price and the market value disagree by more than 40%")
    # one share class counted instead of all (Heico: 55 of 139 million): the diluted count of the newest accounts is used when today's count is well under it
    t_ = d.get("ttm"); q = t_ if t_ and pos(t_.get("dsh")) and t_["end"] > A0[-1]["end"] else A0[-1]
    if d.get("splits") is not None and not d.get("per_adr") and pos(q.get("dsh")):
        n0 = fix_scale(q["dsh"], shares)[0]; n1 = n0
        for s in d["splits"]:
            if s["date"] > q["end"]: n1 *= s["ratio"]
        near1 = lambda x: .85 * x <= shares <= 1.45 * x
        if not near1(n0) and not near1(n1) and shares < n1: shares = n1; gaps.append("today's share count looks like one share class only: the diluted count of the accounts is used")
    B = split_basis(A0, d.get("splits"), None if d.get("per_adr") else shares); A = B["rows"]; L = A[-1]; notes.extend(B["notes"]); out["rows"] = A
    if not B["ok"] and not d.get("per_adr"): return end("none", "today's share count and the accounts' differ by more than 45% and no split explains it")
    T = d["ttm"] if fok(d.get("ttm")) and d["ttm"]["end"] > L["end"] else None; P = T or (L if fok(L) else None)
    # (23 Dec 2026, owner's rule) always the newest report: profit, depreciation and interest come from the newest 12 months (or year) that has a profit,
    # even when that report lacks sales or cash flow; one missing line never sends the whole file back to an older report
    E = next(iter(sorted([r for r in (d.get("ttm"), N0, P, L) if r and r.get("end") and ebit(r) is not None], key=lambda r: r["end"], reverse=True)), P)
    if not P: return end("none", "missing in the free sources: " + ", ".join(n for k, n in (("rev", "sales"), ("ocf", "operating cash flow"), ("capex", "investment")) if not ok(L.get(k))))
    for i in range(max(1, len(A) - 5), len(A)):
        a, b = A[i - 1].get("rev"), A[i].get("rev")
        if pos(a) and pos(b) and (b / a < .7 or b / a > 1.7): gaps.append(f"sales changed by {r1((b / a - 1) * 100)}% in {A[i]['end'][:4]}: a sale, a merger or a restatement can break the series")
    b = d.get("balance"); bal = b if b and b.get("end") and b["end"] >= P["end"] and ok(b.get("debt")) else P if ok(P.get("debt")) else L if ok(L.get("debt")) else b if b and ok(b.get("debt")) else None
    fl = days(P["end"], today); any_ = min(fl, days(bal["end"], today) if bal and bal.get("end") else 1e9)
    if fl > c["max_age_flows"] or any_ > c["max_age"]: return end("none", f"accounts too old: cash flow to {dmy(P['end'])}, {fl} days")
    if fl > c["max_age"] and E["end"] <= P["end"]: gaps.append(f"old data: sales and cash flow only to {dmy(P['end'])} ({fl} days old), a half-year report should be newer")
    if E["end"] > P["end"]: gaps.append(f"old data in the price range: sales or cash flow stop at {dmy(P['end'])}; the debt tests use profit to {dmy(E['end'])}")
    be = (d.get("balance") or {}).get("end")
    if be and be > E["end"] and (_d(be) - _d(E["end"])).days > 45: gaps.append(f"old data: the balance sheet is of {dmy(be)} but the newest usable profit is to {dmy(E['end'])}")
    if d.get("ifrs") and not ok(P.get("lease")): gaps.append("lease repayments not found (IFRS books them outside operating cash flow): owner earnings may be too high")
    R = route(table, d.get("ticker"), d.get("sector"), d.get("industry"))
    if not R: return end("none", "sector unknown: no method can be chosen")
    known = [abs(r["sbc"]) / r["rev"] for r in A + ([T] if T else []) if ok(r.get("sbc")) and pos(r.get("rev"))]; hi_s = max(known) if known else R["sbc_allowance"]
    oe_at = lambda m: lambda r: owner_earnings(r, m * r["rev"] if r and ok(r.get("rev")) else None)
    if R.get("if_profitable"):
        s3 = [oe_at(hi_s)(r) for r in A[-3:]]
        if len(s3) >= 3 and all(map(ok, s3)) and sum(s3) > 0: R = next(x for x in table["routes"] if x["key"] == R["if_profitable"])
    out["route"] = {"key": R["key"], "name": R["name"], "model": R["model"], "cyclical": R["cyclical"], "look": R["look"], "caution": R.get("caution")}
    if R["model"] == "needs": return end("none", R["caution"])
    if ok(R.get("g_lt")): c["g_lt"] = R["g_lt"]   # concessions end: lower long-run growth
    unknown = not ok(P.get("sbc")) or any(not ok(r.get("sbc")) for r in A[-3:]); bound = [hi_s] + ([0] if unknown and not known else [])
    y3 = str(int(L["end"][:4]) - 3); guess = any(y >= y3 for y in B["guessed"]) or (not B["ok"] and not d.get("per_adr"))   # an unconfirmed split in the last 3 years: dilution cannot be read
    # a year of unusually heavy investment (latest margin under half of the 3-year average): tried on both margins as well
    def one(m):
        a = core(d, c, R, A, P, bal, shares, mid, oe_at(m), guess, False, E); b = a["base"]; heavy = not R["cyclical"] and pos(b["margin_3y"]) and b["margin_latest"] < .5 * b["margin_3y"]
        return [a, core(d, c, R, A, P, bal, shares, mid, oe_at(m), guess, True, E)] if heavy else [a]
    W0 = [one(m) for m in bound]; V0 = W0[0]; X = V0[-1]; run = [v[-1] for v in W0]
    for k in ("base", "safety", "inputs", "quality", "price", "scenarios", "size", "tests"): out[k] = X[k]
    out["oneoff"] = X.get("oneoff")
    gaps.extend(X["gaps"]); X["base"]["sbc_known"] = not unknown; X["base"]["sbc_allowance"] = hi_s if unknown else None
    if unknown:
        if known: notes.append(f"pay in shares missing in some years: the highest known share of sales used ({r1(hi_s * 100)}%)")
        else: gaps.append(f"pay in shares not published in the data: tried at 0 and at {r1(hi_s * 100)}% of sales")
    if R.get("caution"): notes.append(R["caution"])
    if len(V0) > 1:
        a, b = V0[0], X["base"]; b["heavy"] = True
        gaps.append(f"heavy investment: owner earnings are {r1(b['margin_latest'] * 100)}% of sales over the latest 12 months against {r1(b['margin_3y'] * 100)}% on the 3-year average; the figures shown use the average")
        if a["state"] != X["state"] and X["state"] != "price_high":   # the thinner margin can only make the price look dearer
            return end("none", ["a year of heavy investment decides the result", f"on the 3-year average: {STATES[X['state']]}; on the latest 12 months: {'no price range' if a['state'] == 'none' else STATES[a['state']]}"])
    if len(run) > 1 and run[1]["state"] != X["state"]:
        return end("none", ["pay in shares is not published in the data and it decides the result", f"with {r1(hi_s * 100)}% of sales: {STATES[X['state']]}; without: {STATES[run[1]['state']]}"])
    return end(X["state"], X["why"])


def core(d, c, R, A, P, bal, shares, mid, oe_of, guess, avg, E):
    why, gaps = [], []; o = {"state": "none", "why": why, "gaps": gaps, "base": None, "safety": [], "quality": None, "price": None, "scenarios": [], "size": None, "tests": []}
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
    oe3 = sum(oe_of(r) for r in last3) if len(last3) == 3 else None; add("oe", "Earns cash after investment and stock pay (3 years)", True, None if oe3 is None else oe3 > 0, oe3, 0, "money")
    debt = bal["debt"] if bal else None; cash = bal["cash"] if bal and ok(bal.get("cash")) else 0; nd = debt - cash if ok(debt) else None
    op = ebit(E); ir = abs(E["int"]) if ok(E.get("int")) else abs(LA["int"]) if ok(LA.get("int")) else None
    if bal and not ok(bal.get("cash")): gaps.append("cash not found: debt is read without subtracting any cash")
    cov = cn = cv = None
    if debt == 0: cov, cn = True, "no debt"
    elif ok(nd) and nd <= 0:
        cov, cn = True, "more cash than debt"
    elif pos(ir) and ok(op): cv = op / ir; cov = cv >= c["cover_min"]
    elif ok(op) and ok(debt):
        cv = op / (.10 * debt)
        if cv >= c["cover_min"]: cov, cn = True, "interest not published: passes even at 10% interest on all debt"
        else: cv = None
    add("cover", "More cash than debt, or operating profit at least 3 times interest", True, cov, cv, c["cover_min"], "×", cn)
    dep = abs(E["dep"]) if ok(E.get("dep")) else abs(LA["dep"]) if ok(LA.get("dep")) else None; ebitda = op + (dep or 0) if ok(op) else None; dv = dp = dn = None
    if ok(nd) and nd <= 0: dp, dn = True, "net cash"
    elif ok(nd) and ok(ebitda):
        if ebitda <= 0: dp, dn = False, "no operating profit before depreciation"
        else:
            dv = nd / ebitda; dp = dv <= c["debt_max"]
            if not dp and dep is None: dp, dn = None, "depreciation not found"
    add("debt", "Net debt at most 4 years of profit before depreciation", True, dp, dv, c["debt_max"], "×", dn)
    # (23 Dec 2026) the figures behind the two debt tests: the older scores read these too, one source for both
    o["inputs"] = {"end": E["end"], "bal_end": bal.get("end") if bal else None, "debt": debt if ok(debt) else None, "cash": bal["cash"] if bal and ok(bal.get("cash")) else None, "op": op if ok(op) else None, "dep": dep, "int": ir}
    # (23 Dec 2026, owner's pick) one-off items: a warning only. What the two debt tests would read without write-downs and gains on businesses sold; no test,
    # state or price uses it. A gain beside a discontinued business is probably outside operating profit: shown, not taken off
    wd = E["wd"] if ok(E.get("wd")) and E["wd"] > 0 else 0; gain = E["gain"] if ok(E.get("gain")) else 0; outside = gain != 0 and ok(E.get("disc")) and abs(E["disc"]) > .1 * abs(gain); net1 = (0 if outside else gain) - wd
    if ok(op) and ok(E.get("op")) and (wd or gain):
        op2 = op - net1; e2 = op2 + (dep or 0); T1 = ok(nd) and nd > 0; v1 = op2 / ir if T1 and pos(ir) else None; v2 = nd / e2 if T1 and e2 > 0 else None; chg = []
        if v1 is not None and cov is not None and (v1 >= c["cover_min"]) != cov: chg.append("cover")
        if T1 and dp is not None and (v2 is not None and v2 <= c["debt_max"]) != dp: chg.append("debt")
        if chg or abs(net1) >= .1 * abs(op): o["oneoff"] = {"end": E["end"], "wd": wd, "gain": gain, "gain_outside": outside, "net": net1, "op": op2, "cover": v1, "debt": v2, "changes": chg}
    d1 = bal["due12"] if bal and ok(bal.get("due12")) else 0 if debt == 0 else None; d2 = bal["due24"] if bal and ok(bal.get("due24")) else None; oeY = max(margin * P["rev"], 0)
    need = d2 if d2 is not None else d1; yrs = 2 if d2 is not None else 1
    add("due", "Debt due in 24 months covered by cash and owner earnings" if need is None or d2 is not None else "Debt due in 12 months covered by cash and owner earnings", False,
        None if need is None else cash + yrs * oeY >= need, (cash + yrs * oeY) / need if pos(need) else None, 1, "×", "nothing due" if need == 0 else None)
    dl = growth(A, "dsh", 3); dl = growth(A, "shares", 3) if dl is None else dl
    add("dilution", "Share count grows at most 3% a year (3 years)", False, None if dl is None or guess else dl <= c["dilution_max"], dl, c["dilution_max"], "%/yr",
        "share counts jump and no split explains it" if guess else None)
    fg = d.get("filing_flags"); add("filings", "No restatement, going-concern or late-filing warning", False, None if fg is None else len(fg) == 0, None, None, "", "; ".join(fg) if fg else None)
    gaps.extend("not checked: " + low1(x["label"]) for x in S if x["pass"] is None and not x["critical"])
    o["quality"] = quality(A, oe_of, guess); qv = d.get("quality_view") or {}
    if qv.get("level") in ("high", "normal", "low") and qv.get("why"):   # a reader's own judgement, with its reason; the facts stay as measured
        o["quality"].update(rule_level=o["quality"]["level"], level=qv["level"], why=qv["why"])
    g3, g5 = growth(A, "rev", 3), growth(A, "rev", 5); g = g5 if g3 is None else min(g3, g5) if R["cyclical"] and g5 is not None else g3; mcap = shares * price
    if margin > 0 and g is not None:
        oe = margin * P["rev"]; mult = mcap / oe; dps = abs(P["div"]) / shares if ok(P.get("div")) else abs(LA["div"]) / shares if ok(LA.get("div")) else 0
        sc = scenarios(g, margin, mult, mid, c); base = sc[2]; mp = lambda t: max_price(t, shares, P["rev"], margin, dps, base, c["cost"]); hi, lo = mp(c["req_low"]), mp(c["req_high"])
        for s in sc:
            p = path(price, shares, P["rev"], margin, dps, s, c["cost"]); o["scenarios"].append({**s, "ann": p[-1]["ann"], "price_end": p[-1]["price"], "low": min(x["price"] for x in p) / price - 1})
        ig = implied_growth(mcap, oe, mid, c["g_lt"])
        o["price"] = {"price": price, "low": lo, "high": hi, "multiple": mult, "oe_yield": oe / mcap, "growth_used": g, "growth_3y": g3, "growth_5y": g5, "implied": ig,
                      "implied_low": implied_growth(mcap, oe, c["req_low"], c["g_lt"]), "implied_high": implied_growth(mcap, oe, c["req_high"], c["g_lt"]), "rare": ig > .18, "expected": o["scenarios"][2]["ann"]}
        ls = o["scenarios"][0]["low"]; o["size"] = {"max_weight": c["cap"] if ls >= 0 else min(c["cap"], c["loss_budget"] / abs(ls)), "stress_loss": ls}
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
    o["state"] = "below" if price < o["price"]["low"] else "price_high" if price > o["price"]["high"] else "in_range"; return o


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
