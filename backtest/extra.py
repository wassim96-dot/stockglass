#!/usr/bin/env python3
"""Checks around the main result: without one date, medians, capped returns, second calculation, and whether the safety tests and the quality level separate heavy losses (whole companies swapped inside a sector)."""
import json, random, statistics as st, sys, collections
sys.path.insert(0, "scripts"); from forward_test import label_p
F = sys.argv[1] if len(sys.argv) > 1 else "backtest/results.json"; R = [r for r in json.load(open(F)) if r["state"] and r["set"] == "sp500" and r["model"] not in ("needs", "bank", "insurer")]; O = {}
def gaps(h, f=lambda x: x, drop=(), agg=st.mean, rows=R):
    g = {}
    for d in sorted({r["date"] for r in rows}):
        a, b = ([f(r["after"][str(h)]["tr"]) for r in rows if r["date"] == d and r["state"] == s and str(h) in r["after"]] for s in ("below", "price_high"))
        if min(len(a), len(b)) >= 5 and d[:4] not in drop: g[d[:4]] = agg(a) - agg(b)
    return g
for h in range(1, 6):
    a, b, c, e = gaps(h), gaps(h, drop=("2020",)), gaps(h, agg=st.median), gaps(h, f=lambda x: min(x, 3)); O[h] = {"mean": st.mean(a.values()), "without2020": st.mean(b.values()), "median": st.mean(c.values()), "capped300": st.mean(e.values())}; print(h, {k: round(v * 100, 1) for k, v in O[h].items()})
def swap(flag, event, draws=4000):
    """difference in the share of heavy losses between flagged and other rows; p = same labels on other companies of the sector, each with its whole history"""
    X = [r for r in R if "3" in r["after"] and flag(r) is not None]; sec = {r["old"]: r["sector"] for r in X}; E = {(r["old"], r["date"]): event(r) for r in X}; L = [(r["old"], r["date"], flag(r)) for r in X]
    def stat(to):
        a, b = [0, 0], [0, 0]
        for o, d, f in L:
            e = E.get((to[o], d))
            if e is None: continue
            z = a if f else b; z[0] += e; z[1] += 1
        return a[0] / a[1] - b[0] / b[1]
    real = stat({k: k for k in sec}); G = collections.defaultdict(list); [G[v].append(k) for k, v in sorted(sec.items())]; Q = random.Random(5); hit = 0
    for _ in range(draws):
        to = {}
        for g in G.values(): q = g[:]; Q.shuffle(q); to.update(zip(g, q))
        hit += stat(to) >= real
    a = [event(r) for r in X if flag(r)]; b = [event(r) for r in X if not flag(r)]; return {"flagged": sum(a) / len(a), "others": sum(b) / len(b), "n": [len(a), len(b)], "companies": len({r["old"] for r in X if flag(r)}), "p": (1 + hit) / (draws + 1)}
half = lambda r: r["after"]["3"]["tr"] <= -.5; deep = lambda r: r["after"]["3"]["low"] <= -.5
passed = ("below", "in_range", "close", "price_high")
for n, f in (("state unsafe or weak against passed", lambda r: True if r["state"] in ("unsafe", "weak") else False if r["state"] in passed else None), ("unsafe against passed", lambda r: True if r["state"] == "unsafe" else False if r["state"] in passed else None),
             *[(f"test {k} failed", (lambda k: lambda r: None if r["safety"].get(k) is None else not r["safety"][k])(k)) for k in ("oe", "cover", "debt", "due", "dilution")], ("quality low", lambda r: None if not r["quality"] else r["quality"] == "low")):
    O[n] = {"ended half or worse": swap(f, half), "fell by half on the way": swap(f, deep)}; print(n, {k: {a: round(b, 4) if isinstance(b, float) else b for a, b in v.items()} for k, v in O[n].items()})
json.dump(O, open(F.replace("results", "extra"), "w"), indent=1)
