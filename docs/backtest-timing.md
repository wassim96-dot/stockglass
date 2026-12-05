# Backtest: short-term scores, 2012–2026 (28 Nov 2026)

Kept here when draft PR #59 was closed (5 Dec 2026). All code, data and results stay on the branch
`backtest-timing` (commit `08c3b9a677`): `backtest/HYPOTHESES*.md` (written before
any result), `run.py`, `setup.py`, `setup3.py`, `stats*.json`, `charts/*.csv`, `results.csv`.

## Set-up
- 98 US stocks (100 drawn at random, about 9 per sector, seed 20261128; survivors only), every month-end from Jan 2012 to
  Aug 2026: 176 months, 17,248 scores.
- Point in time: each score uses prices and market-fear history up to its date only; the skill's own `score.py`, unchanged.
- Measured: excess return vs SPY over the next 4, 8 and 12 weeks; Spearman IC per month, Newey–West t, Holm correction.
- Valuation and fundamentals left out (no point-in-time data).

## Results
| Test | What was tested | Result |
|---|---|---|
| 1 | Entry-timing score (technicals + market fear) | IC −0.004 / −0.006 / −0.010 at 4 / 8 / 12 weeks; all Holm p = 1.00 |
| 1 | Labels ordered (Favourable > … > Poor) | No order; best − worst label spread not significant |
| 1 | Score beyond 12-1 momentum | No (coefficient t −0.6 at 4 weeks); the score ranked stocks 84% like momentum |
| 1 | Market-fear blend helps | No (IC with fear −0.006 vs −0.006 without) |
| 2 | Minervini setup score (trend template, RS, volatility contraction, volume) | IC −0.011 on the 92-month holdout, p 0.51 |
| 2 | Market-direction gate | Months with the gate "on" did not do better (+1.7% vs +3.3% mean) |
| 3 | Our full Minervini check + technicals, no fear or valuation (today's short-term setup) | IC −0.009 on the holdout, p 0.73 |
| 3 | Same score by band | Higher bands had **smaller dips**: worst drawdown over 8 weeks −5.6% for ≥ 7 vs −8.1% for < 4; returns flat |

## What it changed
- No score predicted 2–12 week returns. Since 28 Nov 2026 the short-term setup (0.5 × Minervini full check + 0.5 ×
  technicals) is shown as **trend quality (smaller dips)**, never as a forecast; market fear and valuation are context only.
- Same rule in the stock-verdict skill (methodology §5r).

Rule-based screen, not investment advice.
