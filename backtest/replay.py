#!/usr/bin/env python3
"""Past-years test: the decision file on each date with the prices, yields and accounts of that date, and the real returns after it → results.json (backtest/PROTOCOL.md)."""
import bisect, datetime as dt, gzip, json, math, os, random, sys
sys.path.insert(0, "scripts"); import decision as D
D8 = dt.date.fromisoformat; gz = lambda f: json.load(gzip.open(f)); PR = gz("backtest/data/prices.json.gz"); PL = gz("backtest/data/prices-left.json.gz"); PR.update(gz("backtest/data/prices-more.json.gz")); KEEP = {"APA", "AVGO", "BLK", "CI", "XOM", "JCI", "KHC", "MDT", "NAVI", "SYY", "DIS", "XRX"}   # still listed under the same symbol after a change of legal entity
BAD = {"DD", "FTI"}   # the source's early prices belong to another company (Dow Chemical, Technip)
from fractions import Fraction
def real_split(q):   # the source also lists spin-offs as splits (3M 1196:1000): only simple ratios change the number of shares
    f = Fraction(q).limit_denominator(20); return abs(float(f) / q - 1) < 1e-4 or q < .02 or q > 50
def series(r):
    """prices of the company of this row, never those of another one that took its symbol"""
    if r["set"] == "sp500" and r["old"] in BAD: return None
    if r["set"] == "sp500" and r["old"] in PL: return PL[r["old"]]
    if r.get("gone") and r["old"] not in KEEP: return None
    return PR.get(r["sym"])
RT = json.load(open("backtest/data/rates.json")); T = D.load_routes("data/sector-routes.json"); ROWS = gz(os.environ.get("IN", "backtest/inputs.json.gz"))
Y = {"USD": "DGS10", "EUR": "IRLTLT01DEM156N", "CHF": "IRLTLT01CHM156N", "GBP": "IRLTLT01GBM156N", "SEK": "IRLTLT01SEM156N", "NOK": "IRLTLT01NOM156N", "DKK": "IRLTLT01DKM156N", "CAD": "IRLTLT01CAM156N"}
FX = {"EUR": ("DEXUSEU", -1), "CHF": ("DEXSZUS", 1), "GBP": ("DEXUSUK", -1), "SEK": ("DEXSDUS", 1), "NOK": ("DEXNOUS", 1), "DKK": ("DEXDNUS", 1), "CAD": ("DEXCAUS", 1)}   # units for a dollar
def last(s, day):
    k = max((x for x in s if x <= day), default=None); return (k, s[k]) if k else None
def yield10(cur, day):
    if cur not in Y: return None
    s = RT[Y[cur]]
    if cur == "USD": k = last(s, day); return {"cur": cur, "y10": k[1] / 100, "date": k[0]}
    ends = {((D8(m).replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)).isoformat(): v for m, v in s.items()}   # a monthly average is known after its month, and published about two weeks later
    k = last(ends, (D8(day) - dt.timedelta(days=15)).isoformat()); return {"cur": cur, "y10": k[1] / 100, "date": k[0]}
def per_usd(cur, day):
    if cur == "USD": return 1.0
    if cur not in FX: return None
    k = last(RT[FX[cur][0]], day); return k[1] if FX[cur][1] > 0 else 1 / k[1]
MONEY = ("rev", "rev_prev", "gross", "op", "ni", "eps", "ocf", "capex", "intang", "sbc", "lease", "leasedebt", "intfin", "int", "dep", "pretax", "tax", "debt", "cash", "equity", "assets", "cl", "div", "buy", "due12", "due24", "wd", "gain", "disc")
def cv(r, k):
    if not r or k == 1: return r
    return {a: b * k if a in MONEY and isinstance(b, (int, float)) else cv(b, k) if a == "prev" else b for a, b in r.items()}
POUND = lambda c: c in ("GBp", "GBX")
def bars(r, day):
    """weekly bars known on the date, or None when the price is missing or older than 13 days"""
    p = series(r)
    if not p: return None, "no price in the source"
    w = p["w"]; i = bisect.bisect_right([x[0] for x in w], day) - 1
    if i < 0 or (D8(day) - D8(w[i][0])).days > 13 or w[0][0] > day: return None, "no price on the date"
    return (p, w, i), None
def count(cover, ttm, L, spl):
    """shares outstanding known on the date: the cover of the newest filing, else the diluted count; a figure filed without its scale is put back on the scale of the others"""
    if cover and D.days(cover[0], max(L["end"], (ttm or L)["end"])) > 400: cover = None   # Visa: the only count without a share class is of 2010
    q = ttm if (ttm or {}).get("dsh") else L; ne = L["ni"] / L["eps"] if L.get("ni") and L.get("eps") and L["ni"] / L["eps"] > 0 else None
    C = [x * f for x in ((cover or [0, 0])[1], q.get("dsh"), L.get("dsh"), L.get("shares"), ne) if x and x > 0 for f in [1e6 if x < 2e4 else 1e3 if x < 2e6 else 1e-6 if x > 5e13 else 1e-3 if x > 5e10 else 1]]
    if not C: return None, None
    ref = sorted(C)[len(C) // 2] if len(C) > 2 else max(C); fx = lambda v: D.fix_scale(v, ref)[0] if v and (v < 2e6 or v > 5e10) else v
    dsh, cv_ = fx(q.get("dsh")), fx(cover[1]) if cover else None; end, sh = (cover[0], cv_) if cover else (L["end"], None)
    if not sh or dsh and not .75 < sh / dsh < 1.33: 
        k = math.prod([s["ratio"] for s in spl if s["date"] > q["end"]] or [1])
        if not (sh and dsh and k != 1 and .75 < sh / (dsh * k) < 1.33): end, sh = q["end"], dsh   # one share class on the cover → the diluted count
    if not sh: end, sh = L["end"], fx(L.get("shares")) or ne
    if not sh: return None, None
    k = math.prod([s["ratio"] for s in spl if s["date"] > end] or [1]); old = fx(L.get("dsh")) or fx(L.get("shares")); k0 = math.prod([s["ratio"] for s in spl if s["date"] > L["end"]] or [1])
    if k != 1 and old and abs(math.log(sh / (old * k0))) < .25: k = 1   # the count on the cover is already after the split
    return end, sh * k
def make(r):
    b, why = bars(r, r["date"])
    if not b: return None, why
    p, w, i = b; day = r["date"]; g = r["g"]; cur = "GBP" if POUND(p["cur"]) else p["cur"]; later = math.prod([s["ratio"] for s in p["splits"] if s["date"] > w[i][0]] or [1])
    px = w[i][1] * later / (100 if POUND(p["cur"]) else 1); spl = [s for s in p["splits"] if real_split(s["ratio"]) and s["date"] <= day and s["date"] >= f"{int(day[:4]) - 10}{day[4:]}"]
    acc = g.get("currency"); a, z = per_usd(acc, day), per_usd(cur, day); k = 1 if acc == cur else z / a if a and z else None
    A = g["annual"]; L = A[-1]; ttm = g.get("ttm"); spl = [s for s in spl if s["date"] <= w[i][0]]
    end, sh = count(r["cover"], ttm, L, spl)
    W = w[max(0, i - 156):i + 1]; n = 12 if p.get("monthly") else 52; R = [] if n == 12 else [math.log(y[1] / x[1]) for x, y in zip(W, W[1:]) if 4 <= (D8(y[0]) - D8(x[0])).days <= 10]; m = sum(R) / len(R) if R else 0
    vol = math.sqrt(sum((x - m) ** 2 for x in R) / (len(R) - 1) * 52) if len(R) >= 140 else None
    d = {"ticker": r["sym"], "sector": r["sector"], "industry": r["industry"], "today": day, "price": px, "price_date": w[i][0], "shares": sh, "annual": [cv(x, k) for x in A] if k else A, "ttm": cv(ttm, k) if k else ttm, "balance": cv(g.get("balance"), k) if k else None,
         "latest": cv(g.get("latest"), k) if k else None, "splits": spl, "ifrs": bool(g.get("ifrs")), "currency_ok": k is not None, "filing_flags": None, "rate": yield10(cur, day), "vol3y": vol, "settings": {}}
    if acc != cur: d["rate_acc"] = yield10(acc, day) or {"cur": acc}
    return d, None
def after(r, day):
    """total and price return after 1 to 5 years, worst fall from the entry price, and whether the share left the market"""
    (p, w, i), _ = bars(r, day); D0 = [x[0] for x in w]; o = {}; newest = "2026-12-14"
    for h in (1, 2, 3, 4, 5):
        t = f"{int(day[:4]) + h}{day[4:]}"
        if t > "2026-12-20": break
        j = bisect.bisect_right(D0, t) - 1; gone = (D8(t) - D8(w[j][0])).days > 21; seg = w[i:j + 1]
        o[h] = {"tr": w[j][2] / w[i][2] - 1, "pr": w[j][1] / w[i][1] - 1, "low": min(x[1] for x in seg) / w[i][1] - 1, **({"last": w[j][0]} if gone else {})}
    return o
def main(out="backtest/results.json"):
    res = []
    for r in ROWS:
        d, why = make(r); base = {**{k: r[k] for k in ("sym", "sector", "industry", "set", "date")}, "old": r.get("old") or r["sym"], "gone": bool(r.get("gone"))}
        if not d: res.append({**base, "state": None, "why": why}); continue
        o = D.decide(d, T); P = o["price"] or {}; b = o["base"] or {}
        res.append({**base, "cur": (d["rate"] or {}).get("cur"), "price": d["price"], "mcap": d["price"] * d["shares"] if d["shares"] else None, "state": o["state"], "reasons": o["reasons"], "route": (o["route"] or {}).get("key"), "model": (o["route"] or {}).get("model"), "low": P.get("low"), "high": P.get("high"),
            "exp": P.get("expected"), "p": (P.get("chance") or {}).get("p"), "oey": P.get("oe_yield"), "growth": P.get("growth_used"), "mult": P.get("multiple"), "quality": (o["quality"] or {}).get("level"), "safety": {s["k"]: s["pass"] for s in o["safety"]}, "size": (o["size"] or {}).get("max_weight"),
            "stress": (o["size"] or {}).get("stress_loss"), "end": b.get("end"), "scen": {s["name"]: s.get("ann") for s in o["scenarios"]}, "gaps": len(o["gaps"]), "after": after(r, r["date"])})
    json.dump(res, open(out, "w")); return res
if __name__ == "__main__":
    import collections; R = main(*sys.argv[1:2]); print(len(R), collections.Counter(r["state"] for r in R)); print(collections.Counter(r.get("why") for r in R if r["state"] is None))
