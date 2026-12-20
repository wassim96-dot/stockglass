# Forward test of the scores (pre-registered 20/12/2026)

Why: the external audit of 20/12/2026 found no back-test that can show the scores rank future returns (13 hand-picked survivors,
11–13 names a month, US only; StockGlass's own 2012–2026 back-test in `docs/backtest-timing.md` found the same for 2–12 weeks).
Only decisions logged *before* their outcomes can settle it. This file fixes the rules before the first result exists; change it
only by a dated amendment below, never by editing the rules after seeing results.

## What is logged
`scripts/forward_test.py log` (weekly job, after the watchlist run) appends one row per equity of each saved run to
`data/forward/log.json`: run date, symbol, region, sector, engine, long-term score and level (full / provisional / withheld), label,
cap reason, setup score, Minervini check, price, and four comparison signals measured the same day (price vs 40-week average,
12-1 month momentum, earnings yield = 1 / trailing P/E, gross profit / assets). The 4-, 13- and 52-week price returns of the stock
and of its regional benchmark (SPY, ^STOXX, ^GSPTSE) are added when those weeks exist in `data/bars`. A row is never deleted,
re-scored or rewritten; a filled return is never changed. The six runs from 21/11/2026 to 18/12/2026 were back-filled on
20/12/2026 (older engines, outside the frozen cohort).

## Frozen cohort
Engine `2026-12-20 audit v4` (the first engine after the audit fixes). Its rows are the only ones in the two pre-registered tests.
When the engine changes, its rows form a new cohort; a new cohort is tested the same way and never pooled with v4.

## Pre-registered tests (confirmatory, Holm-adjusted together)
1. Long-term score (full scores only) vs the 52-week return in excess of the regional benchmark.
2. Short-term setup score vs the 13-week return in excess of the regional benchmark.

Statistic: for each run week, the Spearman rank correlation across the stocks of that week (at least 10); the mean over weeks;
a Newey–West 95% interval with h − 1 lags (weekly runs, h-week returns overlap); a normal-approximation p-value; Holm over the two
tests. One run per calendar week (a re-run replaces the earlier run of its week). Nothing is shown before 26 matured run weeks.

Decision rule, set now: a score is called useful for ranking only if its mean rank correlation is at least +0.05 **and** its
Holm-adjusted p is below 0.05 **and** it beats the best simple comparison signal at the same horizon. Otherwise it stays a
descriptive profile (as today) and the pages keep saying it is not a forecast.

## Exploratory (reported, never used to promote a score)
The other horizons, the four comparison signals, regions, sectors, label tiers, capped versus uncapped labels.

## Limits
Price returns in the listing currency, no dividends, costs, taxes or FX; the watchlist is chosen by the owner (selection and
survivorship bias); delisted stocks keep their last saved bars. This is a ranking test, not a portfolio result.

## Amendments
- 20/12/2026, before any row of the frozen engine was logged (the log held only older engines): the forward-P/E rule of engine
  `2026-12-20 audit v4` was completed in the same day's follow-up (forward EPS = next-12-month blend of the fiscal-year consensus, `fwdEps`).
  The frozen engine keeps its name; its first rows will come from the next weekly run. No result existed when this was decided.
