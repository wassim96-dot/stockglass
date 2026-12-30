#!/usr/bin/env python3
"""Shared context rules for the Market Regime and BTC Cycle panels (27 Nov 2026). Same rules as StockGlass regime.js.

Nothing here changes a score except live_fear(), which recomputes the market-fear reading from today's quotes with the exact
rules of the nightly StockGlass job (scripts/market-fear.mjs), so a live run scores with the live reading and shows the saved
readings (last close, a week ago) for comparison.
  live_fear(hist, live)  fear phase and score for a live row appended to data/market-history.json
  fear_at(hist, back)    score of a saved row (back = 0 last close, 5 = a week ago)
  fear_zone(F), credit_zone(cc)   plain, colour-coded readings vs history (stress, easing, bull run, bearish risk); not forecasts, never a call on a market low
  rates_read(rg), inflation_read(rg)   Market Regime lines from StockGlass data/regime.json
  btc_cycle(asset, funding, fng)       BTC Cycle panel (unscored), from data/crypto-history.json
  onchain_flows(asset, stables, unit)  on-chain flow lines (exchange flows, stablecoin supply; unscored)
"""
import math
from datetime import date as _date
_jround = lambda x: int(__import__("math").floor(x + 0.5))   # JS Math.round (Python round() goes to even: 42.5 -> 42, JS -> 43)

PH = {"calm": (5, "Calm"), "early": (5, "Early fear"), "peak": (5.5, "Peak stress"), "fading": (7.5, "Fading fear (confirmed)"),
      "fading_unconfirmed": (5.5, "Fading fear (unconfirmed)"), "after": (4.5, "After fear")}
STRESS = {"early", "peak", "fading", "fading_unconfirmed"}
GOOD, BAD, WARN, INK = "var(--good)", "var(--bad)", "var(--warn)", "var(--ink2)"
isn = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


# ---------- market fear ----------
def rows_of(hist):
    c = {k: i for i, k in enumerate(hist["columns"])}
    return [{"date": r[c["date"]], "vix": r[c["vix"]], "vix3m": r[c["vix3m"]], "spx": r[c["spx"]], "rvhar": r[c["rvhar"]], "vrp": r[c["vrp"]],
             "credit": r[c["credit"]], "phase": r[c["phase"]], "bear": bool(r[c["bear"]])} for r in hist["rows"] if r[c["vrp"]] is not None]


def _score_at(R, i, vrp=None):
    n = i + 1; win = R[max(0, n - (2520 if n >= 2520 else 1260)):n]; v = R[i]["vrp"] if vrp is None else vrp
    pv = sum(1 for s in win if s["vrp"] < v) / len(win); pk = sum(1 for s in win if s["vix"] < R[i]["vix"]) / len(win)
    prem = 3 + 4 * pv; ph = PH[R[i]["phase"]][0]; score = round(0.3 * prem + 0.7 * ph, 1)
    return {"pv": pv, "pk": pk, "prem": prem, "ph": ph, "score": score, "years": len(win) / 252,
            "label": "Supportive" if score >= 6.5 else "Unsupportive" if score <= 4.5 else "Neutral"}


def fear_at(hist, back=0):
    R = rows_of(hist); i = len(R) - 1 - back
    if i < 300: return None
    s = _score_at(R, i)
    return {"date": R[i]["date"], "vix": R[i]["vix"], "phase": R[i]["phase"], "phase_label": PH[R[i]["phase"]][1], "score": s["score"], "label": s["label"],
            "vix_pct": _jround(s["pk"] * 100), "vrp_pct": _jround(s["pv"] * 100)}


def live_fear(hist, live):
    """live = {date, vix, vix3m?, spx?, credit? (HYG/IEF price ratio), time?}; missing pieces fall back to the last close."""
    R = rows_of(hist)
    if len(R) < 600 or not live or not isn(live.get("vix")): return None
    if R[-1]["date"] >= live["date"]: R = R[:-1]          # today's close already saved: recompute today from the live quotes
    P = R[-1]
    L = {"date": live["date"], "vix": live["vix"], "vix3m": live["vix3m"] if isn(live.get("vix3m")) else P["vix3m"],
         "spx": live["spx"] if isn(live.get("spx")) else P["spx"], "credit": live["credit"] if isn(live.get("credit")) else P["credit"], "rvhar": P["rvhar"]}
    L["vrp"] = L["vix"] ** 2 - L["rvhar"]
    A = R + [L]; i = len(A) - 1; yr = A[max(0, i - 251):i + 1]
    pct = lambda arr, x: sum(1 for a in arr if a < x) / len(arr)
    stress = bool(L["vix3m"] and L["vix"] / L["vix3m"] > 1) or pct([x["vix"] for x in yr], L["vix"]) >= 0.9
    hi52 = max(x["spx"] for x in yr); ago = A[i - 251]["spx"] if i >= 251 else None
    L["bear"] = L["spx"] < 0.85 * hi52 and ago is not None and L["spx"] < ago
    L["new_low5"] = any(A[at]["spx"] <= min(y["spx"] for y in A[max(0, at - 19):at + 1]) for at in range(i - 4, i + 1))
    cw = [x["credit"] for x in A[i - 19:i + 1] if x["credit"] is not None]
    L["credit_easing"] = None if L["credit"] is None or len(cw) < 10 else L["credit"] > min(cw)
    age, peak, last = 0, 0.0, -999
    for k in range(len(R) - 1, -1, -1):
        if R[k]["phase"] not in STRESS: break
        age += 1; peak = max(peak, R[k]["vix"])
    for k in range(len(R) - 1, -1, -1):
        if R[k]["phase"] in STRESS: last = k; break
    if stress: age = age + 1 if age else 1; peak = L["vix"] if age == 1 else max(peak, L["vix"])
    else: age = 0
    if not stress: L["phase"] = "after" if i - last <= 20 else "calm"
    elif age <= 5 and L["vix"] >= 0.95 * peak: L["phase"] = "early"
    elif L["vix"] <= 0.85 * peak: L["phase"] = "fading" if (L["credit_easing"] is True and not L["new_low5"] and not L["bear"]) else "fading_unconfirmed"
    else: L["phase"] = "peak"
    s = _score_at(A, i); ma200 = sum(x["spx"] for x in A[-200:]) / 200; a24 = A[i - 504]["spx"] if i >= 504 else None
    return {"live": True, "time": live.get("time"), "date": L["date"], "vix": round(L["vix"], 2), "vix3m": round(L["vix3m"], 2) if L["vix3m"] else None,
            "vix_vix3m": round(L["vix"] / L["vix3m"], 3) if L["vix3m"] else None, "rv_expected": L["rvhar"], "vrp": round(L["vrp"], 1),
            "vrp_pct": _jround(s["pv"] * 100), "vix_pct": _jround(s["pk"] * 100), "window_years": round(s["years"], 1), "phase": L["phase"], "phase_label": PH[L["phase"]][1],
            "stress_days": age, "vix_peak": peak if stress else None, "risk_flag": L["phase"] == "early", "premium_score": round(s["prem"], 1), "phase_score": s["ph"],
            "score": s["score"], "label": s["label"],
            "fading_checks": {"credit_easing": L["credit_easing"], "new_low_5d": L["new_low5"], "bear_state": L["bear"]} if L["phase"].startswith("fading") else None,
            "market": {"index": "S&P 500", "above_200d": L["spx"] > ma200, "ret_24m": round((L["spx"] / a24 - 1) * 100, 1) if a24 else None, "bear_state": L["bear"]},
            "live_inputs": {k: isn(live.get(k)) for k in ("vix3m", "spx", "credit")}}


# ---------- historical zones (context, never scored) ----------
def fear_zone(F):
    if not F: return None
    v, p = F.get("vix"), F.get("vix_pct"); mk = F.get("market") or {}; up, bear = mk.get("above_200d"), mk.get("bear_state"); ph = F.get("phase")
    if ph == "early": z = ["Bearish phase starting", BAD, "Fear has just begun. In past stress episodes the deepest follow-on drops came after the first days of fear."]
    elif ph == "peak" and v is not None and v >= 40: z = ["Panic zone: extreme fear", WARN, "VIX closes above 40 happened in 2008–09, 2010, 2011, 2015, 2020 and 2025; in late 2008 prices still fell much further after the first one. Extreme fear does not mark a turning point by itself."]
    elif ph == "peak": z = ["Stress peak", WARN, "Fear is at a stress level. After past peaks markets often retested their lows; nothing here says the decline is over."]
    elif ph == "fading": z = ["Fear fading, credit stable", GOOD, "Fear is fading with credit stable and no new low, as in the 2009, 2016, 2020 and 2022–23 recoveries; in other episodes the easing did not last. Easing fear does not show that the decline is over."]
    elif ph == "fading_unconfirmed": z = ["Fear easing, credit not confirming", WARN, "Fear is easing, but credit is still widening, the market made a new low or it is in a bear state: in 2008 and 2022 such pauses were followed by new lows."]
    elif ph == "after": z = ["Recovery stage after stress", INK, "Stress ended within the last month; returns right after have been below average."]
    elif up and p is not None and p <= 10: z = ["Late bull: complacency", WARN, "Very low VIX with the market in an uptrend. Sharp corrections have started from such calm (January 2018, July 2024)."]
    elif up and not bear: z = ["Bull-market conditions", GOOD, "Calm volatility with the S&P 500 above its 200-day average: the usual backdrop of bull runs."]
    else: z = ["Quiet downtrend", BAD, "Calm volatility but the S&P 500 below its 200-day average: bear markets have calm stretches too."]
    if bear: z[2] += " Bear state: the S&P 500 is more than 15% below its 52-week high with a negative 12-month return."
    return {"tag": z[0], "col": z[1], "txt": z[2] + " Based on history, not a forecast."}


def credit_zone(cc):
    sp = (cc or {}).get("spreads") or {}; H = sp.get("hy")
    if not H or not isn(H.get("value")): return None
    lv, c4, c1 = H["value"], H.get("chg_4w"), H.get("chg_1w")
    wid = (isn(c4) and c4 >= .4) or (isn(c1) and c1 >= .2); nar = isn(c4) and c4 <= -.4
    if wid and lv < 4.5: z = ["Bearish risk: stress building from tight levels", BAD, f"The high-yield spread ({lv:.2f}%) is widening from a tight level. In 2007, 2015 and early 2022 this came before or with stock declines."]
    elif wid: z = ["Credit stress, still widening", BAD, f"The high-yield spread ({lv:.2f}%) is high and still rising. In 2008, 2011, 2015–16 and 2020 stock declines continued while spreads were still widening."]
    elif nar and lv >= 5: z = ["Spreads turning down from stress", GOOD, f"The high-yield spread ({lv:.2f}%) is falling from a stress level, as it did around the 2009, 2016, 2020 and 2022 market lows; a falling spread can turn up again and does not mark a low by itself."]
    elif nar: z = ["Credit easing", GOOD, "Spreads are narrowing: lenders are calmer, consistent with a healthy or recovering market."]
    elif lv < 3: z = ["Late cycle: very tight spreads", WARN, f"At {lv:.2f}% lenders ask little extra yield: complacency with little cushion (as in 2007, 2021 and late 2024)."]
    elif lv >= 6: z = ["High but stable spreads", WARN, "Stress has paused; spreads have not started to fall."]
    else: z = ["Normal credit conditions", INK, "Spreads near normal levels (long-run average about 5%): no stress signal."]
    Q = sp.get("ccc")
    if Q and isn(Q.get("chg_4w")) and isn(c4) and Q["chg_4w"] >= 1 and Q["chg_4w"] > 2 * c4:
        z[2] += f" The riskiest bonds (CCC, {Q['value']:.2f}%) widen fastest ({Q['chg_4w']:+.2f} pt in 4 weeks): stress is concentrated in weak borrowers."
    elif Q and isn(Q.get("value")) and Q["value"] >= 12:
        z[2] += f" CCC spreads at {Q['value']:.2f}% signal serious stress among weak borrowers."
    return {"tag": z[0], "col": z[1], "txt": z[2] + " Based on history (ICE BofA since 1996), not a forecast."}


# ---------- live credit estimate (same rule as creditLive in regime.js) ----------
def credit_live(cc, live):
    """FRED's last spread moved by the bond fund's rate-adjusted return since that date (HYG high yield, LQD investment grade,
    IEF Treasuries): Δ ≈ −return / duration. live = {HYG, LQD, IEF (unadjusted prices), t}. A copy of cc, or None."""
    F = (cc or {}).get("fund_closes"); sp = (cc or {}).get("spreads")
    if not F or not sp or not live or not isn(live.get("IEF")): return None
    D = cc.get("durations") or {"HYG": 3.2, "LQD": 8.3, "IEF": 7.3}; n = len(F["dates"]) - 1
    def r2js(v): return math.floor(v * 100 + 0.5) / 100   # = JS Math.round(v * 100) / 100 (halves round up, negatives too)
    def adj_now(k):
        return live[k] * F[k][n] / F["raw_last"][k] if isn(live.get(k)) and (F.get("raw_last") or {}).get(k) else None
    out = dict(cc, spreads=dict(sp), live={"t": live.get("t")}); anyv = False
    for key, fund in (("hy", "HYG"), ("ig", "LQD")):
        s = sp.get(key)
        if not s or not isn(s.get("value")): continue
        i = -1
        for j in range(n + 1):
            if F["dates"][j] <= s["date"]: i = j
        p1, i1 = adj_now(fund), adj_now("IEF")
        if i < 0 or p1 is None or i1 is None: continue
        ret = (p1 / F[fund][i] - 1) - D[fund] / D["IEF"] * (i1 / F["IEF"][i] - 1); d = -ret * 100 / D[fund]
        out["spreads"][key] = dict(s, value=r2js(s["value"] + d), chg_1w=r2js(s["chg_1w"] + d) if isn(s.get("chg_1w")) else s.get("chg_1w"),
                                   chg_4w=r2js(s["chg_4w"] + d) if isn(s.get("chg_4w")) else s.get("chg_4w"), est=True, delta=r2js(d),
                                   base={"value": s["value"], "date": s["date"]}, stale=False)
        anyv = True
    return out if anyv else None


# ---------- rates and inflation ----------
_pt = lambda v: "∅" if not isn(v) else f"{v:+.2f} pt"
_pc = lambda v: "∅" if not isn(v) else f"{v:+.1f}%"


def rates_read(rg):
    R = (rg or {}).get("rates") or {}; L = []
    y2, r10, y10 = R.get("y2"), R.get("real10"), R.get("y10")
    if y2:
        c = y2.get("chg_4w"); k = "neu" if not isn(c) else "neg" if c >= .25 else "pos" if c <= -.25 else "neu"
        L.append(("2-year Treasury yield", f'{y2["value"]:.2f}% · {_pt(y2.get("chg_1w"))} over 1 week, {_pt(c)} over 4 weeks', k,
                  "markets price higher Fed rates (hawkish): a headwind" if k == "neg" else "markets price lower Fed rates; if stocks fall too, a growth scare" if k == "pos" else "little change in expected Fed rates"))
    if r10:
        c = r10.get("chg_4w"); hi = r10["value"] >= 2
        k = ("neg" if hi else "neu") if not isn(c) else "neg" if c >= .25 else "pos" if c <= -.25 else "neg" if hi else "neu"
        w = ("rising real rates weigh on valuations, most on growth stocks" if isn(c) and c >= .25 else "falling real rates support valuations" if isn(c) and c <= -.25
             else "above 2%: restrictive for valuations" if hi else "no strong pressure on valuations") + (" (level above 2% = restrictive)" if hi and isn(c) and abs(c) >= .25 else "")
        L.append(("10-year real yield", f'{r10["value"]:.2f}% · {_pt(r10.get("chg_1w"))} over 1 week, {_pt(c)} over 4 weeks', k, w))
    if y10 and y2:
        sl = round(y10["value"] - y2["value"], 2)
        L.append(("Yield curve (10-year − 2-year)", _pt(sl), "neg" if sl < 0 else "neu",
                  "inverted: a classic recession warning, with long lags" if sl < 0 else "flat to slightly positive" if sl < .5 else "positive: normal shape"))
    return L


def inflation_read(rg):
    I = (rg or {}).get("inflation") or {}; L = []
    for key, nm, hot, cool in (("cpce", "Core PCE inflation", 3.5, 2.5), ("pce", "PCE inflation", 3.5, 2.5), ("ccpi", "Core CPI", 3.5, 2.5), ("cpi", "CPI inflation", 3.5, 2.5), ("ppi", "PPI (producer prices)", 4, 2)):
        x = I.get(key)
        if not x: continue
        a3, yy = x.get("ann3m"), x.get("yoy")
        k = "neu" if not isn(a3) else "neg" if a3 >= hot else "pos" if a3 <= cool else "neu"
        acc = None if not (isn(a3) and isn(yy)) else "accelerating" if a3 > yy + .3 else "decelerating" if a3 < yy - .3 else "steady"
        p2 = lambda v: "∅" if not isn(v) else f"{v:+.2f}%"
        t = f'{x["month"]}: {p2(x.get("mom"))} on the month' + (f', {_pc(yy)} on the year' if isn(yy) else ", yearly change not published") + \
            (f', 3-month pace {_pc(a3)}/yr' if isn(a3) else "") + (f' (previous month {p2(x.get("prev_mom"))})' if isn(x.get("prev_mom")) else "")
        L.append((nm, t, k, ("running hot: keeps pressure on rates" if k == "neg" else "cooling: room for lower rates" if k == "pos" else "near the upper end of normal") + (f"; {acc}" if acc else "")))
    return L


# ---------- BTC cycle (unscored) ----------
def week7(v):
    """The settlements of the last 7 days (25 Dec 2026, audit F47): a contract can settle every 8, 4 or 1 hours, so the days count, not the number of payments."""
    e = v[-1][0] if v else 0; w = [x for x in v or [] if x[0] > e - 7 * 864e5]
    return w if len(w) >= 7 and v[0][0] <= e - 6.6 * 864e5 and w[0][0] <= e - 5.9 * 864e5 and all(b[0] - a[0] <= 1.1 * 864e5 for a, b in zip(w, w[1:])) else None   # at least one payment a day, no missing day


def btc_cycle(A, funding=None, fng=None):
    if not A or not A.get("rows"): return None
    c = {k: i for i, k in enumerate(A["columns"])}
    R = [r for r in A["rows"] if r[c["PriceUSD"]]]
    if len(R) < 400: return None
    P = [r[c["PriceUSD"]] for r in R]; M = [r[c["CapMVRVCur"]] for r in R]; n = len(P) - 1; px = P[n]
    ma = lambda k, i=n: sum(P[i - k + 1:i + 1]) / k
    sd = lambda a: (lambda m: math.sqrt(sum((x - m) ** 2 for x in a) / len(a)))(sum(a) / len(a))
    m200, m50 = ma(200), ma(50)
    lr = [math.log(P[j] / P[j - 1]) for j in range(n - 89, n + 1)]
    s90 = sd(lr); mom90 = math.log(px / P[n - 90]) / (s90 * math.sqrt(90)) if s90 > 1e-9 else 0; mom30 = px / P[n - 30] - 1
    ath = max(P); dd = (px / ath - 1) * 100
    v30 = lambda k: sd([math.log(P[j] / P[j - 1]) for j in range(k - 29, k + 1)]) * math.sqrt(365) * 100
    vol = v30(n); vh = [v30(k) for k in range(n - 364, n + 1, 7)]; volp = sum(1 for x in vh if x < vol) / len(vh)
    mv = M[n]; mh = [x for x in M[:n + 1] if x is not None]; mvp = sum(1 for x in mh if x < mv) / len(mh) if mv is not None else None
    m7 = [x for x in M[-7:] if isinstance(x, (int, float)) and x > 0]; mv7 = sum(m7) / 7 if mv is not None and len(m7) == 7 else None   # 7-day average (27 Dec 2026, owner request): shown only, no rule reads it
    above10 = all(P[j] > ma(200, j) for j in range(n - 9, n + 1))
    stressed1y = False
    for j in range(n - 365, n - 10, 5):
        pk = max(P[:j + 1])
        if (P[j] / pk - 1 <= -0.4 and P[j] < ma(200, j)) or (M[j] is not None and M[j] < 1): stressed1y = True; break
    f = week7(funding); fa = sum(x[1] for x in f) / 7 * 365 * 100 if f else None
    valZ = mv is not None and (mv < 1 or mvp <= .1); stress = dd <= -40 and px < m200; capit = stress and volp >= .8; euph = mvp is not None and mvp >= .9
    early = valZ and mom30 > 0 and not (isn(fa) and fa > 30); recov = above10 and mom90 > 0 and stressed1y
    defen = px < m200 and mom90 < 0; expan = px > m200 and m50 > m200 and not euph
    S = (["Euphoria warning", BAD, "Risk-management warning", "MVRV is in the top 10% of its history: holders sit on huge profits. Past cycle tops came in such zones, though each peak was lower than the last."] if euph
         else ["Capitulation", WARN, "Context", "Deep drawdown below the trend with a volatility spike: forced selling. Capitulations came near past lows, but often weeks or months before the final low."] if capit
         else ["Early high-risk setup", GOOD, "Early high-risk entry setup", f"Valuation zone with the price turning up over 30 days and {'no leverage excess' if isn(fa) else 'leverage not checked (no funding data)'}. Early: prices fell further after some past setups."] if early
         else ["Confirmed recovery", GOOD, "Confirmed recovery signal", "Price above its 200-day average for 10 days with positive 90-day momentum after a stress period: how the 2019 and 2023 recoveries looked."] if recov
         else ["Stress", WARN, "Risk warning", f"Price {abs(dd):.0f}% below its high and under its 200-day average. Past bear markets fell 75–85% from the top; stress is not yet the bottom."] if stress
         else ["Defensive (downtrend)", BAD, "Risk reduction", "Below the 200-day average with negative momentum: the trend points down."] if defen
         else ["Bull expansion", GOOD, "Trend state", "Above the 200-day average with the 50-day above the 200-day: the healthy part of the cycle."] if expan
         else ["Neutral", INK, "Trend state", "No extreme valuation or trend condition."])
    L = [("MVRV", f"{mv:.2f} · higher than {_jround(mvp * 100)}% of history · realized price {_jround(px / mv):,} $" if mv is not None else "∅",
          "neu" if mv is None else "pos" if valZ else "neg" if euph else "neu",
          "no on-chain data" if mv is None else "below 1: holders at a loss on average, the zone of past bottoms" if mv < 1 else "euphoric zone of past tops" if euph else "between bottom and top zones"),
         ("Valuation zone", "yes" if valZ else "no", "pos" if valZ else "neu", "attractive valuation zone, not an entry signal by itself" if valZ else "no deep-value signal"),
         ("200-day average", f"{_jround(m200):,} $ · price {abs(px / m200 - 1) * 100:.1f}% {'above' if px >= m200 else 'below'}; 50-day {'above' if m50 >= m200 else 'below'} the 200-day",
          "pos" if px >= m200 else "neg", "bull trend" if px >= m200 else "bear trend"),
         ("90-day momentum", f"{mom90:+.2f} (volatility-scaled) · 30-day return {_pc(mom30 * 100)}", "pos" if mom90 > 0 else "neg", "momentum up" if mom90 > 0 else "momentum down"),
         ("Drawdown from all-time high", f"{dd:.1f}% (high {_jround(ath):,} $)", "neg" if dd <= -40 else "neu", "as deep as past bear-market lows" if dd <= -75 else "stress territory" if dd <= -40 else "moderate"),
         ("30-day volatility", f"{vol:.0f}%/yr · higher than {_jround(volp * 100)}% of the last year", "mix" if volp >= .8 else "neu", "volatility spike" if volp >= .8 else "normal"),
         ("Funding & sentiment", (f"funding {fa:+.1f}%/yr" if isn(fa) else "funding ∅") + (f" · Fear & Greed {fng}" if fng is not None else ""),
          "neg" if isn(fa) and fa > 30 else "pos" if isn(fa) and fa < 0 else "neu",
          "crowded leveraged longs" if isn(fa) and fa > 30 else "shorts pay longs: pessimism" if isn(fa) and fa < 0 else "no leverage excess" if isn(fa) else "leverage not checked")]
    return {"date": R[n][0], "price": px, "state": S[0], "col": S[1], "type": S[2],
            "note": S[3] + " Labels describe, they do not predict; only trend and MVRV have published evidence.", "lines": L,
            "flags": {"valuation_zone": valZ, "stress": stress, "capitulation": capit, "early_setup": early, "confirmed_recovery": recov,
                      "defensive": defen, "expansion": expan, "euphoria": euph},
            "n": {"ath": ath, "dd": dd, "ma200": m200, "ma50": m50, "ret30": mom30, "mom90": mom90, "vol": vol, "volP": volp, "mvrv": mv, "mvrv7": mv7, "mvrvP": mvp,
                  "funding": fa, "fng": fng}}   # the same figures as numbers (22 Dec 2026, for view.js)

# ---------- on-chain flows (29 Nov 2026, context only, same rules as regime.js onchainFlows) ----------
def _sg(x): return ("+" if x >= 0 else "−")
def _js_round(x): return int(math.floor(x + 0.5))   # = JS Math.round
OWN_MIN = 1   # (30 Dec 2026) % of the coins held whose daily change the flows do not explain, summed over the window: exchanges reorganising their own wallets, so the line reads neutral
def onchain_flows(A, stables=None, unit=None):
    L = []; N = {"net_pct": None, "net_rank": None, "bal30": None, "own7": None, "own30": None, "stable30": None}; date = None; unit = unit or "coins"
    if A and A.get("rows") and "FlowInExNtv" in A["columns"]:
        c = {k: i for i, k in enumerate(A["columns"])}
        R = [r for r in A["rows"] if r[c["FlowInExNtv"]] is not None and r[c["FlowOutExNtv"]] is not None and (r[c["SplyExNtv"]] or 0) > 0]
        if len(R) >= 400:
            n = len(R) - 1
            net = lambda j: sum(R[k][c["FlowInExNtv"]] - R[k][c["FlowOutExNtv"]] for k in range(j - 6, j + 1))
            x = lambda j: net(j) / R[j][c["SplyExNtv"]] * 100
            xn = x(n); h = [x(j) for j in range(max(6, n - 1094), n + 1)]
            p = sum(1 for v in h if v < xn) / len(h); nv = net(n); ex = R[n][c["SplyExNtv"]]; sp = R[n][c["SplyCur"]] if "SplyCur" in c else None
            ch = (ex / R[n - 30][c["SplyExNtv"]] - 1) * 100 if n >= 30 else None; date = R[n][0]
            def day_(k):
                try: return (_date.fromisoformat(R[k][0]) - _date.fromisoformat(R[k - 1][0])).days
                except ValueError: return None
            def own(w):
                s = 0.0
                for k in range(max(1, n - w + 1), n + 1):
                    if day_(k) == 1: s += abs(R[k][c["SplyExNtv"]] - R[k - 1][c["SplyExNtv"]] - (R[k][c["FlowInExNtv"]] - R[k][c["FlowOutExNtv"]])) / R[k][c["SplyExNtv"]] * 100
                return s
            o7, o30 = own(7), own(30); O7, O30 = o7 >= OWN_MIN, o30 >= OWN_MIN; OWN_TXT = "exchanges reorganised their own wallets: not a sign of buying or selling"
            N.update(net_pct=xn, net_rank=p, bal30=ch, own7=o7 if O7 else None, own30=o30 if O30 else None)
            L.append(("Exchange net flow (7 days)", f"{_sg(nv)}{_js_round(abs(nv)):,} {unit} ({_sg(xn)}{abs(xn):.2f}% of exchange balances) · higher than {_js_round(p * 100)}% of the last 3 years",
                      "neu" if O7 else "neg" if p >= .9 else "pos" if p <= .1 else "neu",
                      OWN_TXT if O7 else "unusually large inflows: more coins ready to be sold" if p >= .9 else "unusually large outflows: fewer coins ready to be sold" if p <= .1 else "normal range"))
            if ch is not None:
                L.append(("Coins on exchanges", f"{_js_round(ex):,} {unit}" + (f" · {ex / sp * 100:.1f}% of supply" if sp else "") + f" · {_sg(ch)}{abs(ch):.1f}% over 30 days",
                          "neu" if O30 else "pos" if ch <= -2 else "neg" if ch >= 2 else "neu",
                          OWN_TXT if O30 else "exchange balances falling: less supply ready to sell" if ch <= -2 else "exchange balances rising: more supply ready to sell" if ch >= 2 else "stable"))
    if stables and len(stables) > 91:
        m = len(stables) - 1; v = stables[m][1]; c30 = (v / stables[m - 30][1] - 1) * 100; c90 = (v / stables[m - 90][1] - 1) * 100; N["stable30"] = c30
        L.append(("Stablecoin supply", f"{v / 1000:.0f} bn $ · {_sg(c30)}{abs(c30):.1f}% over 30 days, {_sg(c90)}{abs(c90):.1f}% over 90 days",
                  "mix" if c30 <= -2 else "neu",
                  "money leaving crypto; supply follows demand rather than leading prices" if c30 <= -2 else "more cash parked in crypto; on its own this has not predicted prices" if c30 >= 2 else "flat"))
        if not date: date = stables[m][0]
    return {"date": date, "stables_date": stables[-1][0] if stables else None, "lines": L, "n": N} if L else None

# ---------- S&P 500 trend in numbers (22 Dec 2026, context only, same rules as regime.js spxStats) ----------
def spx_stats(hist, live=None):
    R = [(r["date"], r["spx"]) for r in rows_of(hist) if isn(r.get("spx")) and r["spx"] > 0]
    if live and isn(live.get("spx")) and live["spx"] > 0 and live.get("date"):
        R = [r for r in R if r[0] < live["date"]] + [(live["date"], live["spx"])]
    if len(R) < 252: return None
    d, v = R[-1]; m = sum(x for _, x in R[-200:]) / 200; h = max(x for _, x in R[-252:])
    return {"date": d, "last": v, "dist200": (v / m - 1) * 100, "from_high": (v / h - 1) * 100}
