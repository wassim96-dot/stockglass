#!/usr/bin/env python3
"""Builds inputs.json.gz for the "whole page" test (tests/page.mjs, tests/run.mjs). Only needed when the shape of the saved data changes.
Usage, from the repository root:  python3 tests/fixtures/page/build.py [data folder]
Real: prices, SEC and ESEF accounts, market files (the saved copies of 22/12/2026). MADE UP, only to exercise the code that joins sources:
the exchange rate, the daily index lines, the vendor accounts of ENI.MI, TTE.PA and AIR.PA (share counts too), and the fund facts of MEUD.PA. Never quote a figure from here."""
import datetime as dt, gzip, json, os, sys
D = sys.argv[1] if len(sys.argv) > 1 else "data"; J = lambda p: json.load(open(f"{D}/{p}"))
NOW = "2026-12-22T12:00:00Z"; SY = ["AAPL", "NVDA", "MS", "ENI.MI", "TTE.PA", "AIR.PA", "MEUD.PA", "BTC-USD"]
SEC = {"AAPL": "AAPL", "NVDA": "NVDA", "MS": "MS", "ENI.MI": "E", "TTE.PA": "TTE"}
SECT = {"AAPL": ("Technology", "Consumer Electronics"), "NVDA": ("Technology", "Semiconductors"), "MS": ("Financial Services", "Capital Markets"), "ENI.MI": ("Energy", "Oil & Gas Integrated"), "TTE.PA": ("Energy", "Oil & Gas Integrated"), "AIR.PA": ("Industrials", "Aerospace & Defense")}
ts = lambda d: int(dt.datetime.fromisoformat(d + "T16:00:00+00:00").timestamp()); A = {}
def chart(sym, rows, cur, kind, splits=()):
    p = rows[-1]["c"]; col = lambda k: [r.get(k, r["c"]) for r in rows]
    return {"chart": {"result": [{"meta": {"currency": cur, "symbol": sym, "instrumentType": kind, "regularMarketPrice": p, "regularMarketTime": ts(rows[-1]["d"]), "gmtoffset": 0, "exchangeName": "TST", "longName": sym},
        "timestamp": [ts(r["d"]) for r in rows], "events": {"splits": {str(i): {"date": ts(s["date"]), "numerator": s["ratio"], "denominator": 1} for i, s in enumerate(splits or [])}},
        "indicators": {"quote": [{"open": col("o"), "high": col("h"), "low": col("l"), "close": col("c"), "volume": [r.get("v") or 0 for r in rows]}], "adjclose": [{"adjclose": col("c")}]}}], "error": None}}
def bars(f, sym, kind):
    b = J(f"bars/{f}.json"); cur = b.get("currency") or "USD"
    if b.get("daily"): A[f"chart {sym} 2y 1d"] = chart(sym, b["daily"], cur, kind)
    A[f"chart {sym} 5y 1wk"] = chart(sym, b["weekly"], cur, kind); A[f"chart {sym} 10y 3mo"] = chart(sym, b["weekly"][-2:], cur, kind, b.get("splits"))
for s in SY[:-1]: bars(s, s, "ETF" if s == "MEUD.PA" else "EQUITY")
for f in ("SPY", "_STOXX", "XLK", "XLF", "EXH1.DE", "EXH4.DE"): bars(f, f.replace("_", "^"), "INDEX" if f[0] == "_" else "ETF")
line = lambda g: [{"d": r["d"], "c": round(100 * g ** n, 4)} for n, r in enumerate(J("bars/AAPL.json")["daily"])]   # made up: daily index and sector closes are not saved
for f, g in (("SPY", 1.0005), ("^STOXX", 1.0004), ("XLK", 1.0008), ("XLF", 1.0003)): A[f"chart {f} 2y 1d"] = chart(f, line(g), "USD", "ETF")
h = J("crypto-history.json")["assets"]["btc"]; i = h["columns"].index("PriceUSD"); day = [{"d": r[0], "c": r[i]} for r in h["rows"] if r[i]][-1830:]
A["chart BTC-USD 2y 1d"] = chart("BTC-USD", day[-731:], "USD", "CRYPTOCURRENCY"); A["chart BTC-USD 5y 1wk"] = chart("BTC-USD", day[::7], "USD", "CRYPTOCURRENCY")
for f in ("market.json", "market-history.json", "regime.json", "crypto.json", "index-pe.json", "sector-routes.json", "glossary.json"): A["data/" + f] = J(f)
A["data/market-history.json"]["rows"] = A["data/market-history.json"]["rows"][-800:]
tk = J("edgar/tickers.json"); A["data/edgar/tickers.json"] = {t: tk[t] for t in SEC.values()}; A["data/edgar/index.json"] = {"facts": {"updated": "2026-12-22T09:40:00Z"}}
for t in SEC.values():
    A[f"data/edgar/facts/CIK{tk[t]}.json"] = J(f"edgar/facts/CIK{tk[t]}.json")
    if os.path.exists(f"{D}/edgar/sub/CIK{tk[t]}.json"): A[f"data/edgar/sub/CIK{tk[t]}.json"] = J(f"edgar/sub/CIK{tk[t]}.json")
for s in ("ENI.MI", "TTE.PA", "AIR.PA"):
    e = J(f"esef/{s}.json"); A[f"data/esef/{s}.json"] = {k: e.get(k) for k in ("symbol", "entity", "lei", "currency", "annual")}
A["data/esef/index.json"] = {"updated": "2026-12-20T07:00:00Z"}
for s, (a, b) in SECT.items(): A[f"search {s}"] = {"quotes": [{"symbol": s, "longname": s, "quoteType": "EQUITY", "sectorDisp": a, "industryDisp": b}]}
for r in ("5d", "1mo", "10d"): A[f"chart USDEUR=X {r} 1d"] = chart("USDEUR=X", [{"d": "2026-12-18", "c": .85}, {"d": "2026-12-21", "c": .85}], "EUR", "CURRENCY")   # made up
def accounts(cur, series):   # {"annualTotalRevenue": {date: value}}
    return {"timeseries": {"result": [{"meta": {"type": [k]}, k: [{"asOfDate": d, "currencyCode": cur, "reportedValue": {"raw": v}} for d, v in z.items()]} for k, z in series.items()]}}
sg = J(f"edgar/facts/CIK{tk['TTE']}.json")["sg_d"]["annual"][-5:]   # made up: the vendor repeats the filing's operating cash flow and net income and adds an investment of 60% and a pre-tax profit of 1.7 times it
A["accounts TTE.PA"] = accounts("USD", {"annualTotalRevenue": {r["end"]: r["rev"] for r in sg}, "annualNetIncome": {r["end"]: r["ni"] for r in sg}, "annualOperatingCashFlow": {r["end"]: r["ocf"] for r in sg}, "annualCapitalExpenditure": {r["end"]: -.6 * r["ocf"] for r in sg}, "annualPretaxIncome": {r["end"]: 1.7 * r["ni"] for r in sg if r["end"] != "2022-12-31"}, "annualOrdinarySharesNumber": {sg[-1]["end"]: 2.2e9}, "quarterlyTotalDebt": {"2026-09-30": 60e9}, "quarterlyCashCashEquivalentsAndShortTermInvestments": {"2026-09-30": 28e9}})
A["accounts ENI.MI"] = accounts("EUR", {"annualTotalRevenue": {"2025-12-31": 82.151e9}, "annualOrdinarySharesNumber": {"2025-12-31": 2.9e9}, "quarterlyTotalDebt": {"2026-09-30": 28e9}, "quarterlyCashCashEquivalentsAndShortTermInvestments": {"2026-09-30": 16e9}})
ae = [r for r in J("esef/AIR.PA.json")["annual"] if r.get("ocf")][-5:]; la = ae[-1]; Q = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]   # made up: an investment of 40% of operating cash flow, and four vendor quarters after the last annual report
A["accounts AIR.PA"] = accounts("EUR", {"annualTotalRevenue": {r["end"]: r["rev"] for r in ae}, "annualNetIncome": {r["end"]: r["ni"] for r in ae}, "annualOperatingCashFlow": {r["end"]: r["ocf"] for r in ae}, "annualCapitalExpenditure": {r["end"]: -.4 * r["ocf"] for r in ae}, "annualEBITDA": {la["end"]: 9e9}, "annualOrdinarySharesNumber": {la["end"]: 7.9e8}, "annualTotalDebt": {la["end"]: 12e9}, "annualCashCashEquivalentsAndShortTermInvestments": {la["end"]: 14e9},
    "quarterlyTotalRevenue": dict(zip(Q, (25e9, 14e9, 17e9, 18e9))), "quarterlyNetIncome": dict(zip(Q, (2e9, 8e8, 13e8, 12e8))), "quarterlyOperatingIncome": dict(zip(Q, (25e8, 9e8, 16e8, 15e8))), "quarterlyReconciledDepreciation": dict(zip(Q, (8e8, 7e8, 7e8, 8e8))),
    "quarterlyTotalDebt": dict(zip(Q, (12e9, 12e9, 12e9, 125e8))), "quarterlyCashCashEquivalentsAndShortTermInvestments": dict(zip(Q, (14e9, 9e9, 8e9, 75e8)))})
raw = lambda v: {"raw": v}   # made up, except the launch date Yahoo gave on 22/12/2026 (0.35 years before that day)
A["summary MEUD.PA"] = {"quoteSummary": {"result": [{"price": {"longName": "Test fund"}, "summaryDetail": {"totalAssets": raw(9e9), "navPrice": raw(320.0)}, "defaultKeyStatistics": {"category": "Europe Large-Cap", "legalType": "Exchange Traded Fund", "fundInceptionDate": raw(ts("2026-08-17")), "annualReportExpenseRatio": raw(.0007)},
    "topHoldings": {"holdings": [{"symbol": f"H{n}", "holdingName": f"Holding {n}", "holdingPercent": raw(.02)} for n in range(10)], "sectorWeightings": [{"technology": raw(.2)}, {"healthcare": raw(.15)}], "equityHoldings": {"priceToEarnings": raw(.06), "priceToBook": raw(.4)}}}]}}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inputs.json.gz")
with open(out, "wb") as f: f.write(gzip.compress(json.dumps({"now": NOW, "symbols": SY, "answers": A}, separators=(",", ":")).encode(), 9, mtime=0))

# ---------- the same figures by hand: plain arithmetic on the raw inputs, written without looking at the page's code paths ----------
E = {}; put = lambda sym, where, v, how: E.setdefault(sym, []).append([where, v, how])
B = lambda s: J(f"bars/{s}.json"); px = {s: B(s)["daily"][-1]["c"] for s in SY[:-1]}
def us(t):
    f = J(f"edgar/facts/CIK{tk[t]}.json"); d = f["sg_d"]; c = max((x for x in f["facts"]["dei"]["EntityCommonStockSharesOutstanding"]["units"]["shares"] if x["val"] > 0), key=lambda x: x["filed"]) if "EntityCommonStockSharesOutstanding" in f["facts"].get("dei", {}) else {"val": None}
    return d, c["val"]
d, sh = us("NVDA"); T, b1, b0, p = d["ttm"], d["balance"], d["annual"][-1], px["NVDA"]; as0 = max((x for x in J(f"edgar/facts/CIK{tk['NVDA']}.json")["facts"]["us-gaap"]["Assets"]["units"]["USD"] if x["end"] == b0["end"]), key=lambda x: x["filed"])["val"]
eb = T["op"] + T["dep"]; cap = lambda b: b["debt"] + b["equity"] - b["cash"]; roic = T["op"] * (1 - T["tax"] / T["pretax"]) / ((cap(b0) + cap(b1)) / 2) * 100
put("NVDA", "metrics.evEbitda.v", (p * sh + b1["debt"] - b1["cash"]) / eb, "(price × cover-page shares + debt − cash at 25/10/2026) ÷ (operating profit + depreciation, 12 months to 25/10/2026)")
put("NVDA", "metrics.ndEbitda.v", (b1["debt"] - b1["cash"]) / eb, "(debt − cash incl. marketable debt securities) ÷ 12-month EBITDA")
put("NVDA", "metrics.roic.v", roic, "12-month operating profit after tax ÷ average of debt + equity − cash at 25/01/2026 and 25/10/2026")
put("NVDA", "metrics.gpa.v", T["gross"] / ((as0 + b1["assets"]) / 2) * 100, "12-month gross profit ÷ average total assets at the same two dates")
put("NVDA", "metrics.pe.v", p / (T["ni"] / T["dsh"]), "price ÷ (12-month net income ÷ diluted shares)")
put("NVDA", "metrics.intCov.v", T["op"] / T["int"], "12-month operating profit ÷ interest")
def cal(rows, n): t = (dt.date.fromisoformat(rows[-1]["d"]) - dt.timedelta(days=n)).isoformat(); return (rows[-1]["c"] / [r["c"] for r in rows if r["d"] <= t][-1] - 1) * 100
put("NVDA", "tiles.1M", cal(B("NVDA")["daily"], 30), "tile on the page: last close ÷ close 30 calendar days earlier"); put("NVDA", "tiles.1Y", cal(B("NVDA")["daily"], 365), "tile on the page: 365 calendar days")
put("NVDA", "chg_1m", cal(B("NVDA")["daily"], 30), "weekly run: the same 30 calendar days as the tile"); put("NVDA", "chg_1y", cal(B("NVDA")["daily"], 365), "weekly run: the same 365 calendar days as the tile"); put("AIR.PA", "chg_1w", cal(B("AIR.PA")["daily"], 7), "weekly run: 7 calendar days")
d, sh = us("AAPL"); r1, r0, p = d["annual"][-1], d["annual"][-2], px["AAPL"]
put("AAPL", "metrics.evEbitda.v", (p * sh + r1["debt"] - r1["cash"]) / (r1["op"] + r1["dep"]), "fiscal year to 26/09/2026, no newer quarter")
put("AAPL", "metrics.roic.v", r1["op"] * (1 - r1["tax"] / r1["pretax"]) / ((cap(r1) + cap(r0)) / 2) * 100, "operating profit after tax ÷ average capital of the two year-ends")
d, _ = us("E"); r = d["annual"][-1]; put("ENI.MI", "decision.safety.cover.1", r["op"] / r["int"], "operating profit ÷ interest paid, 2025: 5,010 ÷ 1,269 m€, not ÷ 8,170 of gross finance expense")
put("ENI.MI", "decision.safety.debt.1", (28e9 - 16e9 + 5 * r["lease"]) / (r["op"] + r["dep"]), "(vendor's newer debt − cash (made up) + 5 × lease repayments of 1,250 m€, no lease debt in the file) ÷ EBITDA 2025")
d, _ = us("TTE"); r = d["annual"][-1]; last3 = d["annual"][-3:]; ebit = 1.7 * r["ni"] + r["int"]
put("TTE.PA", "decision.safety.cover.1", ebit / r["int"], "(vendor's pre-tax profit + interest) ÷ interest"); put("TTE.PA", "decision.safety.debt.1", (60e9 - 28e9) / ebit, "(debt − cash) ÷ operating profit, both converted at one rate")
put("TTE.PA", "decision.safety.oe.1", sum(.4 * x["ocf"] - .02 * x["rev"] for x in last3) * .85, "3 years of operating cash flow − vendor's investment (60%) − 2% of sales for pay in shares, in euros at 0.85")
eb = 25e8 + 9e8 + 16e8 + 15e8 + 8e8 + 7e8 + 7e8 + 8e8; put("AIR.PA", "metrics.evEbitda.v", (px["AIR.PA"] * 7.9e8 + 125e8 - 75e8) / eb, "(price × shares + newest debt − cash) ÷ the four vendor quarters' operating profit + depreciation")
put("AIR.PA", "metrics.ndEbitda.v", 5e9 / eb, "newest debt − cash ÷ the same EBITDA"); put("AIR.PA", "metrics.pe.v", px["AIR.PA"] / la["eps"], "price ÷ earnings per share of the annual report (the vendor gives none for the quarters)")
put("AIR.PA", "metrics.fcfY.v", .6 * la["ocf"] / (px["AIR.PA"] * 7.9e8) * 100, "operating cash flow of the annual report less 40% investment ÷ market value")
f0 = B("MEUD.PA")["weekly"][0]["d"]; put("MEUD.PA", "metrics.age.v", (dt.date(2026, 12, 22) - dt.date.fromisoformat(f0)).days / 365.25, "years since the first price, 19/02/2024, not since Yahoo's launch date"); put("MEUD.PA", "metrics.ter.v", .07, "0.07% a year"); put("MEUD.PA", "metrics.top10.v", 20, "ten holdings of 2%")
import math
c = [x["c"] for x in day]; lr = [math.log(a / b) for a, b in zip(c[-365:], c[-366:-1])]; m = sum(lr) / 365; vol = math.sqrt(sum((x - m) ** 2 for x in lr) / 365) * math.sqrt(365) * 100
put("BTC-USD", "chg_1w", (c[-1] / c[-8] - 1) * 100, "7 days"); put("BTC-USD", "chg_1m", (c[-1] / c[-31] - 1) * 100, "30 days"); put("BTC-USD", "chg_1y", (c[-1] / c[-366] - 1) * 100, "365 days")
put("BTC-USD", "metrics.vol.v", vol, "population sd of 365 daily log returns × √365"); put("BTC-USD", "metrics.mom.v", (c[-31] / c[-366] - 1) * 100 / vol, "price 30 days ago ÷ price 365 days ago − 1, over volatility"); put("BTC-USD", "metrics.hi52.v", (c[-1] / max(c[-365:]) - 1) * 100, "below the highest close of 365 days")
json.dump({"note": "Hand calculations by build.py from inputs.json.gz; tolerance 0.6%", "states": {"AAPL": "price_high", "NVDA": "unsafe", "MS": "none", "ENI.MI": "price_high", "TTE.PA": "price_high"}, "values": E}, open(out.replace("inputs.json.gz", "expected.json"), "w"), indent=1, ensure_ascii=False)
print(len(A), "answers,", os.path.getsize(out) // 1024, "KB")
