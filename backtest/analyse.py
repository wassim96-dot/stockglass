#!/usr/bin/env python3
"""Past-years test: comparison of the states with the real returns (backtest/PROTOCOL.md) → backtest/summary.json"""
import json, math, statistics as st, sys, collections, gzip
sys.path.insert(0, "scripts"); from forward_test import label_p, spearman, sign_flip_p, gap_of
R = [r for r in json.load(open(sys.argv[1] if len(sys.argv) > 1 else "backtest/results.json")) if r["state"]]; US = set(json.load(open("backtest/us50.json"))["draw"])
W = {"AAPL", "AMZN", "BRK-B", "CAT", "CB", "FCFS", "GOOG", "KO", "MA", "MSTR", "NFLX", "USAR", "ADBE", "FICO", "MEDP", "B", "NOVN.SW", "TTE.PA"}
PR = json.load(gzip.open("backtest/data/prices.json.gz")); import bisect
def bench(sym, day, h):
    w = PR[sym]["w"]; D = [x[0] for x in w]; f = lambda d: w[bisect.bisect_right(D, d) - 1][2]; return f(f"{int(day[:4]) + h}{day[4:]}") / f(day) - 1
G = lambda r: r["model"] not in ("needs", "bank", "insurer")
SETS = {"wide": lambda r: r["set"] == "sp500" and G(r), "us50": lambda r: r["set"] == "sp500" and r["old"] in US and G(r), "eu": lambda r: r["set"] == "eu" and G(r), "watch": lambda r: (r["set"] == "watch" or r["sym"] in W) and G(r)}
ST = ("below", "in_range", "close", "price_high", "weak", "unsafe", "none"); ann = lambda t, h: (1 + t) ** (1 / h) - 1 if t > -1 else -1
S = {}
for name, f in SETS.items():
    V = [r for r in R if f(r)]; o = {"companies": len({r["old"] for r in V}), "rows": len(V), "states": dict(collections.Counter(r["state"] for r in V)), "h": {}}
    for h in range(1, 6):
        X = [r for r in V if str(h) in r["after"]]; T = lambda r: r["after"][str(h)]["tr"]; days = sorted({r["date"] for r in X}); q = {}
        for s in ST + ("all",):
            Z = [r for r in X if s == "all" or r["state"] == s]
            if Z: t = [T(r) for r in Z]; q[s] = {"n": len(Z), "mean": st.mean(t), "median": st.median(t), "half": sum(x <= -.5 for x in t) / len(t), "lost": sum(x < 0 for x in t) / len(t), "beat": sum(T(r) > bench("SPY" if r["set"] == "sp500" or r["sym"].isalpha() else "EXSA.DE", r["date"], h) for r in Z) / len(Z)}
        lab = {"below": 1, "price_high": 0}; g = {d: gap_of([(lab.get(r["state"]), T(r)) for r in X if r["date"] == d]) for d in days}; g = {d: v for d, v in g.items() if v is not None}
        cells = {"_": {r["old"]: r["sector"] for r in X}, **{d: {r["old"]: (lab.get(r["state"]), T(r)) for r in X if r["date"] == d} for d in g}}
        ic = {}
        for k in ("exp", "oey"):
            for d in days:
                p = [(r[k], T(r)) for r in X if r["date"] == d and r["state"] in ("below", "in_range", "close", "price_high") and r["exp"] is not None and r["oey"] is not None]
                if len(p) >= 15: ic.setdefault(k, {})[d] = spearman([a for a, _ in p], [b for _, b in p])
        o["h"][h] = {"states": q, "gap": g, "gap_mean": st.mean(g.values()) if g else None, "p_labels": label_p(cells, 4000) if g else None, "right": sum(v > 0 for v in g.values()), "dates": len(g), "ic": ic, "ic_mean": {k: st.mean(v.values()) for k, v in ic.items()}}
    X = [r for r in V if "5" in r["after"] and r["exp"] is not None and r["state"] in ("below", "in_range", "close", "price_high")]; e = [(r["exp"], ann(r["after"]["5"]["tr"], 5)) for r in X]; b = []
    for lo, hi in ((-1, 0), (0, .04), (.04, .08), (.08, .12), (.12, 1)):
        z = [(a, c) for a, c in e if lo <= a < hi]
        if z: b.append({"from": lo, "to": hi, "n": len(z), "said": st.mean(a for a, _ in z), "real": st.mean(c for _, c in z), "median": st.median(c for _, c in z)})
    inside = [r for r in X if (r["scen"].get("severe") is not None)]; o["calib"] = {"n": len(e), "buckets": b, "said": st.mean(a for a, _ in e) if e else None, "real": st.mean(c for _, c in e) if e else None, "between": sum(r["scen"]["severe"] <= ann(r["after"]["5"]["tr"], 5) <= r["scen"]["bull"] for r in inside) / len(inside) if inside else None, "under": sum(ann(r["after"]["5"]["tr"], 5) < r["scen"]["severe"] for r in inside) / len(inside) if inside else None, "over": sum(ann(r["after"]["5"]["tr"], 5) > r["scen"]["bull"] for r in inside) / len(inside) if inside else None}
    Z = [r for r in V if r.get("stress") and "3" in r["after"]]; o["size"] = {"n": len(Z), "beyond": sum(r["after"]["3"]["low"] < r["stress"] for r in Z) / len(Z) if Z else None}
    fl = {}
    for k in ("oe", "cover", "debt", "due", "dilution"):
        for v in (True, False):
            Z = [r for r in V if "3" in r["after"] and r["safety"].get(k) is v]
            if Z: t = [r["after"]["3"]["tr"] for r in Z]; fl[f"{k}:{v}"] = {"n": len(Z), "mean": st.mean(t), "median": st.median(t), "half": sum(x <= -.5 for x in t) / len(t)}
    for q in ("high", "normal", "low"):
        Z = [r for r in V if "3" in r["after"] and r["quality"] == q]
        if Z: t = [r["after"]["3"]["tr"] for r in Z]; fl["quality:" + q] = {"n": len(Z), "mean": st.mean(t), "median": st.median(t), "half": sum(x <= -.5 for x in t) / len(t)}
    o["tests3y"] = fl; S[name] = o
json.dump(S, open(sys.argv[2] if len(sys.argv) > 2 else "backtest/summary.json", "w"), indent=1)
P = lambda x: "  –  " if x is None else f"{x * 100:+6.1f}"
for n, o in S.items():
    print(f"\n== {n}: {o['companies']} companies, {o['rows']} rows {o['states']}")
    for h, q in o["h"].items():
        print(h, "y", " ".join(f"{s}:{P(v['mean'])}/{P(v['median'])} n{v['n']}" for s, v in q["states"].items())); print("    gap", P(q["gap_mean"]), "p", q["p_labels"], f"{q['right']}/{q['dates']}", {d[2:4]: round(v * 100) for d, v in q["gap"].items()}, "ic", {k: round(v, 3) for k, v in q["ic_mean"].items()})
    print("calib", json.dumps(o["calib"])[:900]); print("size", o["size"]); print({k: (v["n"], round(v["mean"] * 100), round(v["median"] * 100), round(v["half"] * 100, 1)) for k, v in o["tests3y"].items()})
