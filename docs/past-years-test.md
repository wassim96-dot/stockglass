# Past-years test of the decision file (26/12/2026)

Question: run on a past date with only what had been filed by then, do the states match what the shares returned over the next 1 to 5 years?
Rules written before any result, code and data: branch `backtest-past-years` (`backtest/PROTOCOL.md`; never merge). Engine v14, default settings, nothing tuned.

**Method.** 30 June of 2016 to 2025 (again on 31 December of 2016 to 2024 as a check). Accounts: SEC filings with a filing date up to the day, through the job's own code. Price of the day, 10-year yield known on the day.
Returns with dividends, in the currency of the price. Wide list: the S&P 500 of 26/06/2016 whose sector has a general model (364 companies with a price, bought and bankrupt ones included);
50 of them drawn at random; 45 European companies with SEC accounts (35 got at least one verdict); the watchlist, for information only, because it was chosen in 2026.

**1. The price state is not shown to work.** Mean return below the range minus above it, wide list:

| Years later | Below | Above | Gap | p (labels swapped inside the sector) | Dates with the right sign |
|---|---|---|---|---|---|
| 1 | +21.6% | +12.8% | +5.6 points | 0.05 | 6 of 10 |
| 2 | +34.9% | +23.5% | +8.8 | 0.06 | 7 of 9 |
| **3 (main test)** | +45.3% | +38.6% | **+7.3** | **0.30** | 6 of 8 |
| 4 | +67.7% | +56.9% | +5.2 | 0.61 | 5 of 7 |
| 5 | +88.9% | +80.1% | +5.4 | 0.70 | 2 of 6 |

The gap is the average of the yearly gaps, so it is not the difference of the two columns. Most of it comes from June 2020: without that date 3 years give +4.2 points and 5 years −2.2. From 31 December the 3-year gap is +4.3 (p 0.60).
In the draw of 50 and in Europe the sign is the other way round (3 years: −26 and −17 points, not significant either).

**2. Safety and quality do separate heavy losses.** Shares that had lost half their value or more after 3 years: 9.1% of those that failed (unsafe or low quality) against 3.5% of those that passed (p 0.0005; from 31 December 8.2% against 2.5%).
Best single tests: operating profit over interest (13.2% against 3.9%), net debt (12.9% against 4.1%), low quality (11.7% against 4.0%). The mean 3-year return is the same in both groups (41%), the median is not (21% against 33%): a few failed companies did extremely well
(Western Digital and Micron after June 2023, Netflix after June 2022). Europe is too small to confirm it.

**3. The base-case return is too low and does not rank.** Over 5 years it said +3.6% a year on average, the shares made +9.7% (a strong decade for the US market). Rank correlation with the real return 0.02. 55% ended above the bull case, 5% under the severe case.
It is a cautious yardstick for the price, not a forecast. No assumption was changed: fitting them to one good decade would be hindsight.

**4. The size held.** The price fell further than the loss the size is built on in 7.6% of the cases within 3 years (31 December: 5.8%).

**Limits.** One decade, mostly rising; dates overlap, so ten dates hold about three independent 3-year periods. No price for 6 companies of the 2016 list (DuPont, Diamond Offshore, FMC Technologies, Fox, Mallinckrodt, Praxair; two of them went bankrupt). A company that left the market keeps its last price. Prices of companies that left are monthly.
European accounts in the SEC data start in 2018. Late-filing checks were not replayed. Banks, insurers, property and utilities are outside.

**Faults found and corrected:** the sales tags used until 2018 (46 companies lacked sales in some year, 12 still do); spin-offs that Yahoo lists as splits; in the input of the forward test, share counts without their scale, years old, or split twice.
