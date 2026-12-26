# Forward test (pre-registered 20/12/2026, tests replaced 22/12/2026: read the Amendments first)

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
- 22/12/2026, new engine and new pre-registered tests (audit of 22/12/2026). At this date no row of any frozen engine had a 52- or 13-week
  return, so no result was known. The audit's own back-test (US, 5.7 years) found no ranking power in the long-term score (rank
  correlation −0.03 with the next 52 weeks) or the setup score, and the page now decides with the decision file (`decision.js`).
  1. **Frozen engine** from the first weekly run after the merge: `2026-12-22 v5 decision file`. The cohort `2026-12-20 audit v4` is closed
     without a result: its inputs held split and share-count faults that this release repairs.
  2. **Pre-registered tests (Holm together), both at 52 weeks, excess of the regional benchmark:** (a) price state: mean return of the stocks
     "below" their required-return range minus those "above" it, per week, at least 5 stocks in each; (b) the base-case return (`exp`), rank
     correlation among stocks that passed data, safety and quality.
  3. **When the rule is read:** first look at 104 matured weekly runs, final at 156. Before that the page shows "early view" (from 26 weeks).
     Useful only if the Holm-adjusted p is below 0.01 at the first look or below 0.045 at the final one, the sign is positive, and the
     result beats the earnings yield (`ey`) and owner-earnings yield (`oey`) at the same horizon. Otherwise the price state stays descriptive.
  4. **Comparison only:** the older scores on repaired data (`2026-12-22 v4 repaired`), earnings yield, owner-earnings yield, momentum,
     trend, gross profit / assets, and the equal-weighted watchlist (the zero of every excess gap).
  5. Known limits of this test: one watchlist, overlapping 52-week returns (about 2 or 3 independent years at the final look), so a true but
     small effect can stay undetected.
- 22/12/2026, input repairs after the clean-up audit (no rule, limit or weight changed, so both engine names stay). At this date one run of the frozen
  engine was logged (22/12/2026) and no return had matured, so no result was known.
  - v5 inputs: IFRS "finance costs" no longer count as interest (Eni and AB InBev had read "Fails the safety screen" for that reason alone); renamed or
    missed tags for short-term securities are read (NVIDIA, Zscaler, Qualys, Cirrus Logic…); IFRS depreciation from the cash-flow statement (AB InBev, SAP,
    Ferrari); investment and pre-tax profit that a filing does not tag come from the vendor when both sources agree within 5% (TotalEnergies).
  - v4 comparison scores: EBITDA of the same 12 months as the other figures; return on capital and gross profit / assets (`gpa`) use the capital of the
    same dates as the profit.
  - The rows of 22/12/2026 stay in the log as they were. One run counts per calendar week, so the next run of that week (Friday 25/12/2026) replaces
    them in the test when this change is merged before it.
- 22/12/2026, second part of the same audit (no rule, limit or weight changed; still one logged run and no matured return).
  - v4 comparison scores: a company whose filing cover counts one share class only is valued on the diluted share count of its accounts (Heico, the only case found on
    22/12/2026: price/sales 3.4× → 9.2×). The decision file already did this by its own rule and gets the same inputs as before.
  - The 1-month and 1-year price changes shown next to a run are calendar days now. They are display figures: no score and no signal of this test reads them.
- 22/12/2026, accounts added (no rule, limit or weight changed; no matured return). Stocks that ended in "Cannot conclude" for want of accounts get them from the
  companies' own reports (`data/reports/`), from SEC accounts of the same company (Logitech) or from an ESEF copy in another currency (Aker BP). They enter the test
  from the first weekly run after the merge. The v4 comparison scores do not read these figures.
- 23/12/2026, engine `2026-12-23 v6 decision file` replaces v5 (one run logged, on 22/12/2026; no return had matured, so no result was known). Owner's rule: always the
  newest report. The debt tests read the profit, depreciation and interest of the newest 12 months even when that report lacks sales or cash flow; before, one missing line sent the
  whole file back to the last full year (Sonoco: 2.7× and "below the range" instead of 5.6× and "Fails the safety screen"). No limit or weight changed. The test
  starts again with v6; the v5 rows stay in the log as they were.
- 23/12/2026, engine `2026-12-23 v7 decision file` replaces v6 (no v6 run was logged; no return had matured, so no result was known). Banks and insurers get their own models: price to
  (tangible) book against the return on it, with capital, loan-loss, solvency and claims tests (`docs/decision-file.md`). Before, they all read "Cannot conclude", so they were in no group of
  this test; they enter it from the first weekly run after the merge. No rule, limit or weight changed for any other company. The limits were set before the companies were run.
- 23/12/2026, engine `2026-12-23 v8 decision file` replaces v7 (no v7 run was logged; no return had matured, so no result was known). A calculation error is corrected: in the general model, buybacks
  now happen at the price before the money leaves the company, as in the bank and insurer models. On the rows of 22/12/2026 (70 stocks whose saved range could be reproduced) both ends of the range move
  down by 0% to 3.1% (median 0.3%) and the base-case return by 0 to 1.1 points a year (median 0.05); one stock changes side of its range (AB InBev, from inside to just above). No limit or weight changed.
- 23/12/2026, shorter watchlist (no rule, limit or weight changed; no v8 run was logged and no 52-week return had matured, so no result was known). The owner cut the list from 155 to 37 lines
  (32 stocks) before the first v8 run. On the saved run of 22/12/2026, 9 of them are below their range and 7 above it; the price-state test needs at least 5 in each, so a week with
  fewer does not count. Fewer stocks a week make a real effect harder to detect. The rows of removed stocks stay in the log; their later returns stay empty once their prices are no longer saved.
- 25/12/2026, engine `2026-12-25 v9 decision file` replaces v8 (no v8 run was logged; no return had matured, so no result was known). An external audit found calculation faults, each reproduced before it was
  changed; the list is in `docs/decision-file.md`, "Changes of v9". Two of them are rules, not repairs: starting growth is never above the newest growth, and the debt due within 12 months is tested on its own.
  Same inputs, v8 against v9, on 126 stocks: four states change (RMS.PA and AENA.MC from inside to above, LNTH from below to above, CP.TO from low quality to unsafe). On the 65 stocks with a range and the same
  starting growth, the range is wider and its nearer limit further from the price, because it now marks the prices where the state changes; 20 stocks start from a lower growth. No other limit or weight changed. The test starts again with v9; if this is merged after the run of 25/12/2026, that run counts for v8 only.
- 25/12/2026, second change of the day: engine `2026-12-25 v10 decision file` replaces v9 (no v9 run was logged; no return had matured, so no result was known). It corrects the rest of the faults the
  external audit found in the engine; the list is in `docs/decision-file.md`, "Changes of v10". Same inputs, v9 against v10, on 126 stocks: no state changes; on the 85 stocks with a range it moves up by 0 to 1.0%
  (median 0.02%), because the cost of the final sale is no longer taken from the dividends. Ageas moves from inside to just above its range, from a correction of its data (its 2022 return was on another basis).
  The comparison scores (`2026-12-22 v4 repaired`) keep their weights, bands and name, but some of their inputs are corrected: growth rates that ended a year early, weekly figures across missing weeks, the 3-year rank of
  credit spreads, the forward P/E of companies whose forecasts are in another currency than their quote. No weight or limit changed. The test starts with v10; if this is merged after the run of 25/12/2026, that run counts for the older engine only.
- 25/12/2026, third change of the day: engine `2026-12-25 v11 decision file` replaces v10 (no v10 run was logged; no return had matured, so no result was known). A second external audit retested v10; what could be
  reproduced is corrected, and the list is in `docs/decision-file.md`, "Changes of v11". Same inputs, v10 against v11, on 126 stocks: no state changes; the range is lower for two (BESI −8.1%, VACN −16.5%, their sales
  are falling) and unchanged for the others; 10 no longer get a largest position, because a key figure is missing. Among the 76 US companies saved without a debt line, 4 now read "Cannot conclude".
  The comparison scores change name, `2026-12-25 v4 corrected`, because some of their formulas changed today (weights are the same): only runs under that name count for them.
  The test starts with v11; if this is merged after the run of 25/12/2026, that run counts for the older engine only.
- 25/12/2026, fourth change of the day: engine `2026-12-25 v12 decision file` replaces v11 (no v11 run was logged; no return had matured, so no result was known). A third external audit retested v11; what could be
  reproduced is corrected, and the list is in `docs/decision-file.md`, "Changes of v12". Same inputs, v11 against v12, on 126 stocks: no state and no price range changes; 15 no longer get a largest position (25 without one in total),
  because the dates of their debt are not published. The comparison scores are now named `2026-12-25 v4 corrected 2`: same weights, stricter rules for missing data. The test starts with v12; if this is merged after the run of
  25/12/2026, that run counts for the engine it was made with only.
- 25/12/2026, fifth change of the day: a new pre-registered test on a fixed list (independent audit, F03 and F04). No run of any frozen engine had a matured 13- or 52-week return, so no result was known.
  1. **Why.** The statistic used until now read 52-week returns that overlap almost entirely, with a Newey-West interval. In 20,000 simulated histories without any skill it called success in about 33% of the cases at
     the 1% limit of the first look, and in 31% at the 4.5% limit of the final one. It is withdrawn. The watchlist (32 stocks) is also too short for the five stocks a side that the test needs.
  2. **List.** `data/forward/universe-list.json`: 200 S&P 500 companies drawn at random (seed 20261225) among those with a general model, nine years of SEC accounts and a share count that can be read. Never changed.
     A company that leaves the market stays in the test: its last known price counts, and the row says so (`r13_last`).
  3. **Engine.** `2026-12-25 v13 decision file`, a frozen copy in `scripts/decision_v13.py`. The page itself still runs v12; the watchlist figures under v12 stay in the report for information.
  4. **Main test.** Mean return over 13 weeks of the companies below their range minus those above it, at least 5 on each side. Periods do not overlap: the first run, then each first run at least 13 weeks later.
     Two p-values, and both must pass: (a) exact sign test on whole periods (how often random signs average as far from zero); (b) the same labels put on other companies of the same sector, each keeping its whole history.
     (b) alone is not enough: it calls success in about a third of the cases when a style happens to be in favour, so (a) decides and (b) can only refuse.
  5. **Rule.** Read twice and never again: on the first 8 periods (two years; both p below 0.01) and on the first 12 (three years; both below 0.045). A pass at the first reading stands. Later periods do not change the answer. Useful only if the gap is
     positive too, and if the base-case return ranks the companies better than the plain owner-earnings yield over the same periods. Otherwise the price state stays descriptive.
  6. **Checked before the first run** (`scripts/sim_forward_test.py`, made-up histories where the style behind the labels swings by 3 points a quarter). Without any skill, 1,000 histories: the sign test alone is under 5% in 4.8%, the
     whole rule says "useful" in 2.0%. If a style in favour tends to stay in favour (30% of a quarter carries over): 8.7% and 4.2%. **What it can miss** (400 histories each): a real gap of 8 points a year is recognised in
     about 23%, one of 16 points in about 72%. "Not proven" is therefore a likely answer even if a small effect exists.
  7. For information only: 52-week periods, base-case return, owner-earnings yield, the watchlist.
- 25/12/2026, sixth change of the day: the page, the weekly run and Discovery move from engine v12 to `2026-12-25 v14 decision file` (`decision.js` = `scripts/decision.py`): the rules of the frozen v13 copy, except that
  no largest position is given when one of several readings has the price above its range (states and base-case returns are the same, and the test uses only those).
  No return of any engine had matured and the registered test had not made its first run, so no result was known. Its list, its engine copy `scripts/decision_v13.py`, its two p-values and its reading dates stay as they are.
  **One correction of the registered rule, before its first run:** "the base-case return ranks the companies better than the plain owner-earnings yield" compared two different groups, because the base case left out companies that are
  "too close to call" and the yield also counted companies without a verdict. Both are now ranked on the same companies: those with a price verdict, `close` included.
  The watchlist figures, shown for information only, start again under v14; its new state "too close to call" (`close`) belongs to neither side of the price-state comparison. The comparison scores are now named
  `2026-12-25 v5 independent audit` (short-term score = technicals only, volatility measured on one scale). Same saved inputs of 22/12/2026, v12 against v14, on the 142 watchlist shares of that day with a saved price file:
  of the 54 that get a verdict, three change state (NFLX from below to too close to call, AGS.BR from above to inside, HEI from no conclusion to above). Shares above their range no longer get a largest position.
- 26/12/2026: **one correction of the input of the registered test, before its first run** (`u_count` in `scripts/forward_test.py`; engine copy, list, p-values and reading dates unchanged). A test on past dates (`docs/past-years-test.md`) showed three traps in the share count: a figure
  filed without its scale, a cover count many years old, and a split counted twice. On today's data one company of the 200 is touched: Ares, whose only count is of 2019, now reads "Cannot conclude". A spin-off of more than 40% no longer counts as a split.
  That past-years test used v14, whose states are those of v13: it is not part of the registered test and does not change its rule.
- 26/12/2026, display only: the pages, the weekly review and Discovery read the decision file and the long-term score together (`both` in view.js). No engine, limit, weight, input, list or reading date of the registered
  test changes, and the combined reading is not a registered test. Both parts are already logged for the watchlist (`log.json`: state, long-term score, level), so it can be computed later from those rows.
