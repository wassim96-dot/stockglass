# Decision file v6 (23/12/2026)

What the page, the weekly run, Discovery and the stock-verdict skill say about a stock. Engine: `decision.js` = `scripts/decision.py`
(string `2026-12-23 v6 decision file`). It replaces the 0–10 scores as the main reading; those stay folded, for comparison only.
It answers four questions in order and stops at the first one that fails. **Rule-based screen, not investment advice.**

## Why the scores were replaced (audit of 22/12/2026)
- In the audit's test over 5.7 years the long-term score did not rank returns; the price check called 56 of 69 stocks "Positive", so it did not discriminate.
- Data faults moved scores more than the business did: splits (Netflix EPS −16.1% a year instead of +33.0%), share counts filed without their
  scale (McDonald's), two revenue concepts in one series (Mastercard 6.8% instead of 16.5%), quarters added up over the wrong periods.
- One number hid three different questions: is the data good, is the company sound, is the price acceptable.

## The steps
1. **Data.** Price, share count, annual accounts, one currency. A statement at most 200 days old (cash flow at most 400, with a printed gap).
   `shares × price` within 10% of an independent market value, unless a split or several share classes explain it; a share count up to two thirds
   larger is used as it is (the cautious side) with a printed gap, more than that stops the file. A newer report without sales or cash flow
   still gives its profit, depreciation and interest to the debt tests; the price range then uses the last complete period, with an "old data" warning.
2. **Sector route** (`data/sector-routes.json`, 34 routes): the model that fits, what to look at, a cautious allowance for pay in shares.
   Banks, insurers, lenders, property companies, holdings, utilities, renewables and loss-making biotech need their own model: "Cannot conclude" with the reason.
3. **Safety**, 6 tests, the first 3 critical: cash earned over 3 years; more cash than debt, or operating profit ≥ 3× interest; net debt ≤ 4 years of EBITDA; debt due
   covered; share count ≤ +3% a year; no filing warning. A failed test = "Fails the safety screen"; an unknown critical test = "Cannot conclude".
4. **Business quality**, 6 facts → high, normal or low (4 known facts needed). A judgement by fixed rules, not a measure of the moat. In the skill
   a reader can overrule it with a written reason (`quality_view`); the card says so.
5. **Price range**: the highest prices that still return 10% and 8% a year over 5 years in the base case, with the base-case selling multiple of that day
   held fixed. Below, inside or above. Half of that multiple follows the day's price, so the range moves the same way as the price at each run:
   Walmart at 122 had a range of 41–45; at 45 the range would be 31–34. Read the state, and use the range for that day only, never as a price to wait for.
6. **Size**: the largest weight that keeps a severe case within 2% of the portfolio, never above 5%.

States: `none` Cannot conclude · `unsafe` Fails the safety screen · `weak` Business quality too low for this method · `price_high` / `in_range` /
`below` Sound business, price above / inside / below the required-return range.

## Rules decided while building it
- **Owner earnings** = operating cash flow − all investment (software and other intangibles too) − pay in shares − IFRS lease repayments and
  interest booked under financing.
- **Margin** = the lower of the latest 12 months and the 3-year average. Cyclical sectors: 5-year average (4 years at least) and the lower of
  3- and 5-year sales growth.
- **Heavy investment year** (latest margin under half of the 3-year average, not cyclical): tried on both margins. It concludes only if both agree
  or if the kinder one already says the price is above the range. The figures shown use the average.
- **Pay in shares unknown**: tried at 0 and at the route's allowance (near the 90th percentile of its US sector); concludes only if both agree.
  Known in some years only: the highest known share of sales.
- **Interest** is interest expense, else interest on borrowings, else interest paid; never the gross "finance costs" of IFRS accounts, which hold currency
  and derivative losses (22/12/2026). For IFRS filers, interest under 1% of the year-end debt (debt raised late in the year, Genmab 2025) counts as unknown. **Interest unknown**: passes only if it would pass at 10% interest on all debt. **Cash unknown**: counted as 0. **No debt**: only when no
  borrowing concept is tagged in the latest year and interest is at most 0.5% of sales.
- **One source for debt (23/12/2026)**: the older scores' net debt / EBITDA, interest cover, EV/EBITDA and debt / equity read the debt, cash, operating profit,
  depreciation and interest this file tested (`inputs`). Before, Sonoco showed 6.0× on one card and 2.7× on the other.
- **Newest report first (23/12/2026, owner's rule, v6)**: debt, cash and share count from the newest report; profit, depreciation and interest from the 12 months
  ending with it (four quarters, or two half-years); the last full year only when nothing newer is usable, with an "old data" line on the card. One missing line
  never sends the whole file back to an older report. The 3- and 5-year averages and growth rates stay on full years. The card also shows the newest quarter (or
  half-year) beside the same one a year earlier; no test reads it. One-off items (write-downs, gains on sales) are NOT removed from profit.
- **One-off items (23/12/2026, owner's pick)**: a line to pay attention to, never a rule. Shown when write-downs and gains on businesses sold are at least 10% of operating profit or would
  change a debt test, with what both tests would read without them. Overlapping write-down tags: the largest one. A gain in a period with a discontinued business (over 10% of the
  gain) is probably outside operating profit: shown, not taken off (Sonoco 2025: 978 m$, mostly the packaging business already reported apart). SEC filers only. No state changes, so the engine string stays.
- **Not tagged in the filing** (TotalEnergies: investment, operating and pre-tax profit): the vendor's figure of the same year, only when both sources agree
  within 5% on operating cash flow (for investment) or net income (for pre-tax profit); named in the notes.
- **Splits**: every year brought to today's basis (`splitBasis`) with the price source's list, else, only when the source gave no list at all, with usual ratios
  flagged as guessed. With a list, a jump it does not explain is a real share issue.
  A guess in the last 3 years: the share-count test is unknown, never "met". A plain factor is wrong when a year was already restated (Alphabet 2020).
- **One revenue concept** per company (`oneSeries`): a second one fills a gap only when it agrees in the years both have.
- **Long-run growth** 4% a year after the fade; 1% for concessions (airports, motorways), which end.
- **Too thin**: a price above 150 times owner earnings (Amazon in an investment peak) gives no range: "Cannot conclude". The limit is a choice.
- **Debt**: a report that tags only its short-term debt, when recent annual reports have long-term debt, is not used; the last full balance sheet is.
- **Share classes**: when today's count is well under the diluted count of the newest accounts (Heico: one class of two), the accounts' count is used,
  with a printed gap. Any other difference above 45% that no split explains stops the file.
- **Series breaks**: a yearly sales change under −30% or over +70% in the last 5 years prints a gap (sale, merger or restatement).
- **Range shown only when it counts**: for "none", "unsafe" and "weak" the price calculation is folded, marked "not used for this result".
- **Home listings of SEC filers** (Novartis, GSK, Enbridge…): SEC accounts of the same company, converted at one dated rate.
- **Company reports read by hand** (`data/reports/`, 22/12/2026): for stocks no free data source covers. Order: SEC, SEC of the same company, then the newer of the
  report file and the ESEF copy. Last 12 months = year + current period − the same period a year earlier, only when they line up; intangibles, lease repayments and
  interest that a short report leaves out are taken from the last full year, with a note; when only the newest report shows such a cost (Aker BP), that part is counted, with a note. Accounts in another currency: one dated rate (also for ESEF copies).
- **Late filings**: a notice of late filing fails the filing test even when the report arrived a few days later; the reason names it.
- **Quality low** = return on capital known and under 6%, or at most a third of the facts met and the return fact not met.
  **High** = return fact met and at most one fact missed.

## What is not proven
- The state has not been shown to predict returns. In the audit's backtest the gap between "below" and "above" was 3.3 points a year with t = 1.6,
  which can be luck. The forward test (`docs/forward-test.md`) follows it from 22/12/2026, with looks after 104 and 156 weeks.
- 8–10%, 5%, 2%, every threshold, the four scenarios and the fade rates are choices, not findings. The first four can be changed on the page
  ("Your limits", kept in that browser; the weekly run keeps the defaults).
- European accounts: annual reports only (ESEF) unless a file in `data/reports/` exists, so many files are older than 200 days or miss pay in shares, and end in "Cannot conclude".

## Point-in-time archive
`data/runs/` (weekly states), `data/sec/`, `data/edgar/`, `data/esef/` and `data/bars/` are committed by the jobs: git history is the archive of what was
known on each date. Never rewrite it. Runs before v5 are kept, but their scores are not compared with v5 runs.

## Copies and tests
Changing a rule = both engines, the fixtures in `tests/check-copies.mjs` (`decisionFixtures`), `tests/fixtures/decision-cases.json` (real SEC rows of
8 companies), the skill's `scripts/decision.py` and `assets/sector-routes.json` (byte-equal), this file, and a **new engine string**: the forward
test is frozen on the current one, so a change starts a new series.
