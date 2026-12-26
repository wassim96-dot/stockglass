# Decision file v14 (25/12/2026)

What the page, the weekly run, Discovery and the stock-verdict skill say about a stock. Engine: `decision.js` = `scripts/decision.py`
(string `2026-12-25 v14 decision file`). Since 26/12/2026 it is read together with the long-term score (`both` in `view.js`): the two are never averaged, and this file's rules did not change.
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
   Banks and insurers have their own models since v7 (section below). Lenders, property companies, holdings, utilities, renewables and loss-making biotech still need one: "Cannot conclude" with the reason.
3. **Safety**, 6 tests, the first 3 critical: cash earned over 3 years; more cash than debt, or operating profit ≥ 3× interest; net debt ≤ 4 years of EBITDA; debt due
   covered, within 12 months and within 24; share count ≤ +3% a year; no filing warning. A failed test = "Fails the safety screen"; an unknown critical test = "Cannot conclude".
4. **Business quality**, 6 facts → high, normal or low (4 known facts needed). A judgement by fixed rules, not a measure of the moat. In the skill
   a reader can lower it, never raise it, with a written reason (`quality_view`); the card says so.
5. **Price range**: the highest prices that still return the required amount a year over 5 years in the base case: the 10-year yield of the currency plus 3 and plus 5 points (8% and 10% in dollars at a 5% yield). Below, inside or above. Half of the base-case
   selling multiple follows the price, so since v9 the scenario is built again at every price tried: the two ends are the prices at which the state really changes, as long as the accounts stay
   the same. Up to v8 the multiple of the day was held and the printed limit was too close to the price: Mastercard at 654.80 showed 583–636, but the state only changed at 616 (v9: 516–616).
   A new report, another growth rate or other limits move the range. It is a calculation, never a target.
   "Below" and "above" are given only when at least 70% of 625 fixed sets of assumptions agree, else "too close to call"; "inside" needs no majority.
6. **Size**: the largest weight that keeps a severe loss (never taken under 50%) within 2% of the portfolio, never above 5%; none above the range. Then, in the stock-verdict skill, the portfolio check (`scripts/portfolio.py`).

States: `close` Sound business, too close to call · `none` Cannot conclude · `unsafe` Fails the safety screen · `weak` Business quality too low for this method · `price_high` / `in_range` /
`below` Sound business, price above / inside / below the required-return range.

## Rules decided while building it
- **Changes of v14 (25/12/2026, after an independent check of the move to v13; no rule of v13 changes otherwise)**
  - **One reading above the range.** Some files are worked out more than once: on two margins in a year of heavy investment, and with and without pay in shares when it is not published. If the readings disagree and one is only
    "too close to call", the state is `close`. v13 then kept the position size of the kinder reading even when another reading had the price far above its range. Now there is no size as soon as one reading is above the range.
  - **Dates.** A yield dated `20261222`, without dashes, is not a full date in either language.
  - Outside the engine, the page's input: Yahoo's total debt already holds the lease debt (Inditex: 2 million euros of debt in its filing, 35% of its equity at Yahoo; Hermès: 34 million against 12%), so lease debt is added only to debt read from a filing.
    Exchange rates the Federal Reserve lacks (zloty) come from the European Central Bank's table, with its own date; the Australian yield and dollar are read too.
- **Changes of v13 (25/12/2026, after the independent audit of that day, 27 findings; F-numbers are its own)**
  - **Position size (F01).** The severe case was mildest for the cheapest shares, so they got the largest weight. The loss used is now the largest of: the model's severe case; the share's own 1-in-20 fall over 3 years
    (1 − exp(−1.645 × yearly volatility × √3), from its weekly closes); 50% (60% for banks and insurers). No size above the range (too close to call or not), nor without the volatility. The 50% floor is a choice.
  - **Currency (F04).** Required return = 10-year yield + 3 to + 5 points; growth for ever = yield − 1 point, between 0 and 4%; the yield is dated, at most 100 days old, rounded to 0.1 point. The audit suggested growth equal
    to the yield; one point less keeps the same distance between return and growth in every currency, otherwise euro and franc shares would look cheaper for no business reason. A limit the reader sets stays as it is.
  - **Range of outcomes (F05).** Starting growth, long-run growth, margin and the rate behind the exit multiple are each tried at 5 values (625 cases, no random draw). `chance` = share of the cases that reach the middle of the required return, with the 10–90% band.
    Under 70% on the side of "below" or "above" → `close`. "Inside the range" is exempt: its return is around the middle by definition, so its share is often between 30 and 70%. It measures how much the answer depends on assumptions; it is not the probability of a gain.
  - **Accounts in another currency (F04, second check).** Sales growth and a bank's return hold the inflation of the accounts' currency, so they are moved by the gap between the two yields before they meet a required return
    in the currency of the price. Before this step the same dollar company looked cheap when quoted in francs. No yield for the accounts' currency → a gap and no size.
    Growth for ever stops at 4%, so a share in a currency with a yield above 5% (zloty in 2026) is judged a little more strictly than the same company in dollars.
  - **Cash and debt (F06).** Cash beyond debt and 2% of sales counts at face value and its interest leaves the owner earnings, or it stays inside the business as reported: the better reading for the share counts, so more cash never lowers the range; net debt adds up to 1.5 points to the required return (0.5 point for each year of EBITDA above the first). A first version that
    also asked a return on the cash made cash-rich companies look dearer than indebted ones, and was dropped. Spare cash above half of the market value → "Cannot conclude": the market then doubts the cash, and this method cannot tell why.
  - **Second range from cash flows alone (F14).** `cf_low`–`cf_high` value 15 fading years and then long-run growth, without any selling price. It is cautious by construction: it charges the required return for ever, while the main range sells at a multiple worked out at the middle rate, so even a company
    growing at the long-run rate shows two different ranges (about 5% apart at the low end, 20% at the high end); the audit's 1% test does not apply. When the two ranges disagree, a gap says that the result depends on the exit price. It never changes the state.
  - **Growth the price assumes (F13)** is solved on the same fading path as the delivered growth, so the two can be compared; `implied_ten` is the constant 10-year figure.
  - **Lease debt (F15).** IFRS profit leaves the rent out, so lease liabilities count as debt; when they are not in the data, five times the yearly repayments, with a gap.
  - **Options and convertibles (F20).** The share count is raised by diluted ÷ average basic shares of the newest accounts up to 10%. More than that is seldom options (a merger, shares issued during the year): then the newest diluted count is used when it is above today's, with a gap,
    and without a size when it is more than 10% above.
  - **French share-purchase tax (F24)**: 0.4% on the companies of `assets/ftt-fr.json`, paid at purchase, so it lowers the range.
  - **Profit per share (F23)** keeps 6 significant digits; only the page rounds.
  - `quality_view` can only lower the level. A reader's opinion must not buy a better label (F19).
  - `evidence`: every file carries the sentence that the label did not separate returns in the back-test (F02).
- **Changes of v12 (25/12/2026, after a third external audit, of v11; no state and no range changed on 126 stocks, 15 lose their largest position)**
  - **Both debt dates missing counts like one missing.** v11 withheld the size when one date was unknown and gave it when both were: removing a figure helped. Now, when no due date is published and one year of cash earnings plus cash does not
    cover all the debt, there is no size (Siemens, KLA, Verisign, Medpace, Deutsche Telekom…).
  - **No debt line: the short-term liabilities are checked too.** v11 looked only at the long-term ones. Trex carries its credit line in short-term liabilities without a debt tag ($170 million on 30/09/2026): its file read "no debt" and gave a size.
    They must now be covered by one year of cash earnings plus cash, else the due-date test is unknown and there is no size. 14 of the 74 US companies saved without a debt line lose their size this way.
  - Newest balance sheet without its total debt and an older one that says zero: the zero was carried over unchecked. It is now tested like a missing debt line, printed as a gap, and gives no size.
  - **The severe case is never kinder than the bear case.** With sales falling fast it could end higher, because its multiple fell less. Each step now takes the lower of the two, for banks and insurers too, and the size uses the worst low of all four cases.
  - Settings: each limit must be a known name, a number, and inside a possible range (`BOUNDS`); the message names the wrong one. A horizon of 5.0 is 5. The size stops at a fall of exactly 20%: no half-point tolerance.
  - A price dated one day after the run (a time zone can explain it, nothing proves it) gives no size; two days or more stop the file.
  - `filings_open`: for a US listing the late-filing check can be done, so a missing check gives no size. Elsewhere it stays a printed gap.
  - `lender: false` in the input keeps a company out of the lender route in spite of its ticker or its words.
- **Changes of v11 (25/12/2026, after a second external audit, of v10; no state changed on 126 stocks)**
  - **No debt line is not proof of no debt.** Textron, NVR and KB Home use their own tags for their debt, so v10 read zero and passed them. The file now marks such a filing (`nodebt`), and both debt tests must still
    pass with every other long-term liability counted as debt at 10% interest; else "Cannot conclude". Of the 76 US companies saved without a debt line, 4 lose their conclusion (Textron, KB Home, NVR, Dick's); Arista, Garmin or Lululemon keep theirs.
  - Newest balance sheet without its total debt: what it does say (parts falling due, lower cash) counts, and the older total must pass with 25% more. Older interest passes at 10% of the debt, older operating profit with 25% less.
    A total debt older than 400 days → "Cannot conclude".
  - Debt due with one date missing: the 24-month amount passes when one year of cash earnings covers all of it, fails when two years do not, and stops the file in between. The 12-month part alone is not a pass for the second year.
  - No largest position when the result leans on older or incomplete figures (`nosize` lists why); the card says "Not given" with the reason. A missing filing check stays a printed gap.
  - A price dated after the run stops the file; a price without a date gives no size. The share count × price more than 10% away from the market value is a printed gap and gives no size.
  - The multiple the business is sold at in 5 years is worked out at 9%, no longer at the owner's own required return: asking for more lowers the price to pay, not the forecast.
  - Falling sales start the scenarios from the real fall, down to −20% a year (the floor was −5%); beyond it, no size.
  - The price solver gives nothing when no price fits, instead of the edge of its search. Limits typed as text, a horizon other than 5 years or a cost over 5% stop the file. The bull case never sells at a lower multiple than the base case.
  - A split after the newest annual report was filed cannot explain a jump between two of its years.
  - A company the input marks as not a lender is not one because of its ticker. An insurer's solvency ratio without its basis is unknown.
  - Growth the price needs reads "over 60%" or "under −30%" at the ends of its scale.
- **Changes of v10 (25/12/2026, the rest of the first audit; no state changed on 126 stocks)**
  - The cost of the final sale is taken from the selling price only, not from the dividends already received.
  - Banks and insurers: the return of the last 12 months is measured on the capital at the start of those 12 months (between the two year ends), not on the capital of the last year end. The cost ratio of a bank counts as a fact only with three years.
  - A price older than 10 days gives no range: "Cannot conclude".
  - Heavy investment year: when only the lower, latest margin fails a safety test, the file says "Cannot conclude" at any price. Before, a high price hid the doubt behind "price above the range".
  - An industry that names software or technology never opens the bank, insurer or lender route; a company marked as a lender always takes the lender route.
  - Data: Ageas's 2022 return was on its operating result, the other years on net profit; it is left out (range 65–75 instead of 66–76).
  - Data: Novartis's debt read 28.7 bn$ instead of 33.5 bn$ at the end of 2025: commercial paper is tagged apart from its bonds (`bondsOnly` in sec-statements.mjs, saved format `sg_v` 8).
- **Changes of v9 (25/12/2026, after the external audit of 23/12/2026; each one reproduced first)**
  - The range is solved with the multiple rebuilt at each price (step 5).
  - Starting growth is never above the newest growth: last 12 months against the 12 before, else the newest half-year or nine months, else the last full year. A 3-year average hid sales that had stopped growing
    (Novo Nordisk). The card says when this counts. It can only lower the range.
  - Debt due: the part due within 12 months must be covered by cash and one year of owner earnings, as well as the 24 months by two years.
  - A split explains a jump in the share count only when it is dated after the older of the two years.
  - The newest balance sheet that has the debt is used even when its cash flow is missing; never one dated after the day of the run. When the newest report has no interest, the last full year's is raised as much as the debt.
  - "3 years" means three years in a row: with one missing between them the fact or the critical cash test is unknown (three figures that add up to a loss still fail).
  - Negative capital: return on capital is unknown, not met. Only a company that needs little capital with a positive one is judged by that rule.
  - When growth is under the long-run rate (or a bank's return under the required one), the bear case takes the slower recovery and the bull case the faster one: before, bear could beat base.
  - Money left after the 15% yearly limit on buybacks stays in cash and counts in the return.
  - No position size for "none", "unsafe" and "weak". A reader's quality level counts only when 4 facts are known. Limits set by hand that cannot work (a required return within 1 point of long-run growth) → "Cannot conclude".
  - Insurers: a solvency ratio on a basis other than Solvency II or US statutory is unknown. A bank exactly 1.0 point above its requirement passes (a rounding error failed it).
- **Owner earnings** = operating cash flow − all investment (software and other intangibles too) − pay in shares − IFRS lease repayments and
  interest booked under financing.
- **Margin** = the lower of the latest 12 months and the 3-year average. Cyclical sectors: 5-year average (4 years at least) and the lower of
  3- and 5-year sales growth.
- **Buybacks (23/12/2026, v8)**: what is left of owner earnings after dividends buys shares at the price before that money leaves the company, at most 15% of the shares a year. Up to v7 the
  price after it was used: too many shares disappeared and returns came out slightly too high. Hand check in the tests: a flat business at 10 times its earnings returns exactly 10% a year.
- **Heavy investment year** (latest margin under half of the 3-year average, not cyclical): tried on both margins. It concludes only if both agree
  or if the kinder one already says the price is above the range. The figures shown use the average.
- **Pay in shares unknown**: tried at 0 and at the route's allowance (near the 90th percentile of its US sector); concludes only if both agree.
  Known in some years only: the highest known share of sales.
- **Interest** is interest expense, else interest on borrowings, else interest paid; never the gross "finance costs" of IFRS accounts, which hold currency
  and derivative losses (22/12/2026). For IFRS filers, interest under 1% of the year-end debt (debt raised late in the year, Genmab 2025) counts as unknown. **Interest unknown**: passes only if it would pass at 10% interest on all debt. **Cash unknown**: counted as 0. **No debt**: only when no
  borrowing concept is tagged in the latest year and interest is at most 0.5% of sales; since v11 it must also survive the check of the other long-term liabilities.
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
- **Splits**: only a split dated after the older year counts (v9). Every year brought to today's basis (`splitBasis`) with the price source's list, else, only when the source gave no list at all, with usual ratios
  flagged as guessed. With a list, a jump it does not explain is a real share issue.
  A guess in the last 3 years: the share-count test is unknown, never "met". A plain factor is wrong when a year was already restated (Alphabet 2020).
- **One revenue concept** per company (`oneSeries`): a second one fills a gap only when it agrees in the years both have.
- **Long-run growth** after the fade: the 10-year yield minus 1 point, at most 4% (4% in dollars at a 5% yield); 1% for concessions (airports, motorways), which end.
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

## Banks and insurers (v7, 23/12/2026)
A bank's debt is its raw material and its cash flow says little, so owner earnings, net debt and interest cover do not apply. The question is the same (what return does this price
give), asked on the shareholders' book value: **tangible equity** for a bank (equity without goodwill and other intangibles), **equity** for an insurer. Same steps, same states, same limits.

**Figures**: `data/financials/<SYMBOL>.json`, read by hand in the company's own reports, each file with its documents and dates. Free data sources have none of the capital, solvency or
claims figures. No file, or a critical figure the company does not publish → "Cannot conclude". **No job refreshes these files**: after each new report a session reads it. A bank's
figures over 200 days old stop the file; an insurer's solvency may be 400 days old (some publish it once a year), with an "old data" line. Accounts in another currency: one dated rate.
**Typing errors**: a block without its date, a ratio that is not possible (14.6 for 14.6%), a price to book outside 0.05–15, equity that jumps threefold in a few months or a return over 100% → "Cannot conclude",
wrong unit. This year's profit without the same months a year earlier is not used and the card says so, but a loss in it still fails the profit test.

**Safety** (critical tests in bold)
| Bank | Insurer |
|---|---|
| **Core capital (CET1) at least 1 point above the bank's own requirement** | **Own funds at least 1.5× the legal requirement** (Solvency II; 2× for a US statutory ratio) |
| **Profit for shareholders in each of the last 3 years and in the last 12 months** | the same |
| **Loan losses take at most half of the profit before them** | **Combined ratio under 100%** (average of 3 years and this year) |
| Bad loans at most 5% of loans | **Claims of earlier years did not cost more than was set aside** (average of 3 years and this year, 2 figures needed) |
| Liquid assets at least 110% of a 30-day outflow (LCR) | |
| Share count at most +3% a year; no filing warning | the same |

**Quality**, 6 facts, 4 needed: return on (tangible) equity ≥ 10% on average over 3 to 5 years · worst year at least 60% of that average (4 years needed) · book value a share ≥ +2.5% a year ·
share count not rising · bank: costs ≤ 55% of income, loan losses ≤ 0.5% of loans a year · insurer: combined ratio ≤ 95%, no year with a reserve shortfall. High, normal and low as in the general model.

**Price range**
- **Return used** = the lower of the 3- to 5-year average and the last 12 months, on average equity. One good year never sets it. After-tax one-time gains that the company reports outside its
  own underlying profit are taken out (`gain`), because they come once; losses stay in.
- **Base case**: the return drifts toward the middle of the required return (9% in dollars at a 5% yield) and keeps 90% of the gap each year. Capital grows at the long-run rate (4% in dollars at a 5% yield), the rest is paid out: dividends in the usual share of
  profit, buybacks for the remainder, at the price before the payout leaves. Sold after 5 years halfway between today's price to book and the one that the faded return is worth, never above today's.
- **Price to book a return is worth** (`pb_of`): exactly 1.0 when the return equals the required one. Hand check in the tests: a bank earning 9% bought at its book value returns 9% a year less costs.
- **Bear**: return 12% lower, keeps 80% of the gap. **Bull**: 4% higher, keeps 95%, same multiple (the two swap when the return is under the required one, v9). **Severe**: no profit in year 1, then 30, 50, 60 and 70% of the usual return, sold at 0.5× book.
- **"Return the price needs"**: the return on book that, put in the base case instead of the one used, makes it pay 9% a year at today's price. Same calculation as the range, so the two
  cannot contradict each other.

**Where the limits come from**
- What sinks banks is thin capital, bad loans, weak earnings and liquidity (Chicago Fed 2003 and the CAMELS literature); insurers fail mostly on reserves and prices set too low, then on fast
  growth (A.M. Best). Price to book rises with the return on equity and with capital above the requirement: [BIS working paper 1144](https://www.bis.org/publ/work1144.htm),
  [Damodaran, ch. 21](https://pages.stern.nyu.edu/~adamodar/pdfiles/val3ed/c21.pdf).
- 1 point of capital: close to the ECB's own guidance on top of the requirement (about 1.1%). 5% bad loans: from there the
  [EBA guidelines](https://www.eba.europa.eu/publications-and-media/press-releases/eba-publishes-final-guidance-management-non-performing-and-forborne-exposures) ask a bank for a reduction plan.
- 1.5× solvency is well under the European median (218% for groups, EIOPA October 2026): it finds a thin insurer, not an average one.
- 0.5× book in the severe case: European and US banks fell from about 2 to 0.5 between 2007 and March 2009
  ([Banco de España](https://www.bde.es/f/webbde/Secciones/Publicaciones/InformesBoletinesRevistas/InformesEstabilidadFinancera/19/ficheros/fsr_2019_2_Box2_1.pdf)); euro-area banks reached just over
  0.3 in spring 2020 ([ECB](https://www.ecb.europa.eu/press/financial-stability-publications/fsr/html/ecb.fsr202005~1b75555f66.en.html)). For insurers the same number is a judgement, without a source.
- **Judgements, not findings**: 10%, 60%, 55%, 0.5%, 2.5%, half of the profit, the 90% a year kept, the long-run growth, the bear and bull steps. They were set before the 13 companies were run and were not changed after. One
  calculation was corrected after the first runs, when a hand check failed: buybacks at the price before the payout (ranges moved by under 1%, no state changed).
  The independent review of 23/12/2026 then changed the definition of "return the price needs", asked for 2 figures on old claims instead of 1, and added the typing checks; no range and no state changed.

**Limits of these models**
- After several very good years for banks, a return that drifts back toward 9% makes most of them look dear. If today's returns last, the range is too low; the bull case shows that reading.
- US rules book expected loan losses for the whole life of a loan, European rules only once the risk has risen; IFRS 17 keeps the unearned profit of life contracts (CSM) outside equity, so a life
  insurer's return on book looks high. The card says so. Do not compare the two sides of the Atlantic directly.
- Loan concentration, bond losses not yet booked, uninsured deposits and the quality of an insurer's own model are not measured. A bank can pass every test and fail in days (2023).
- Morgan Stanley uses the bank model, which says less about an investment bank. PZU owns two banks whose loans are not tested. PKO's Tier 1 requirement stands in for its CET1 one, because it has no
  other Tier 1 capital. Berkshire Hathaway stays a holding, without a model.
- Chubb publishes no solvency ratio for the group: "Cannot conclude" until it does.

## What is not proven
- **Test on past years (26/12/2026, `docs/past-years-test.md` in StockGlass):** 364 US companies on ten dates from 2016 to 2025, with only what was filed by then. Below the range minus above it: +7.3 points over 3 years, p = 0.30, not shown. Safety and quality did separate:
  9.1% of the companies that failed had lost half their value after 3 years, against 3.5% of those that passed (p 0.0005). The base-case return was 6 points a year too low and did not rank the companies.
- The state has not been shown to predict returns. In the audit's backtest the gap between "below" and "above" was 3.3 points a year with t = 1.6,
  which can be luck. The forward test (`docs/forward-test.md` in StockGlass) follows v13 (a frozen copy) on a fixed list of 200 US companies, over 13-week periods that do not overlap, read after two and three years. Even a real gap of
  8 points a year would be recognised in only about 1 of 4 cases by then, so "not proven" may stay the honest answer for long.
- The 3 and 5 points over the yield, 5%, 2%, the 50% floor, the 70% needed for a label, the portfolio limits, every threshold, the four scenarios and the fade rates are choices, not findings. Some can be changed on the page
  ("Your limits", kept in that browser; the weekly run keeps the defaults).
- European accounts: annual reports only (ESEF) unless a file in `data/reports/` exists, so many files are older than 200 days or miss pay in shares, and end in "Cannot conclude".

## Points of the three external audits (23 and 25/12/2026) kept as they are, on purpose
- **Half of the selling multiple follows today's price** (F28; since v13 the range from cash flows alone is printed beside it), and owner earnings are an estimate of the cash owners could take, not a promise (F30). Both are the method itself.
- **The size limits one bad case, not a total loss** (F34): the card says that a total loss costs the whole position. Holdings are compared with each other only in `scripts/portfolio.py` (v13).
- **Dividends received earn nothing until the sale** (F36): the cautious side, a few tenths of a point a year at most.
- **Funds and coins**: one score mixes what a fund holds and how it is built (F42); accumulation episodes are few (F45). The Sharpe figure is a proxy and says so (F48).
- **Scores**: the cost of debt keeps its limits (F52), growth hurdles, correlated factors, labels and news fading are choices without proof (F53, F54, F60, F63). They are context or a folded comparison.
- **The checker of the written analysis** looks a figure up among all results (F65): it catches a wrong number or sign, not a right number quoted for the wrong thing.
- **One required return for every stock of a currency** (plus up to 1.5 points for debt), no cost of capital per company: a choice the owner can change, not a measured fact. The same goes for the fade rates, the exit multiple and the 5-year horizon.
- **A split between two annual reports can explain a jump in the share count** (F06). Filings restate only the recent years, so refusing it would fail Netflix, ServiceNow and KLA, whose splits are real. A company that issued exactly as
  many shares as a split would, at the same moment, is not told apart; the market-value check is the safeguard.
- **One missing 8-hour funding payment** does not cancel a week of 21 (F47). **An early "accumulation" reading** still stands without funding, which is context there (N10).
- **A proxy for a coin's valuation** (Bitcoin's cycle) gives a provisional score at most, never a top label (F42).
- **Weights and bands of the older 0–10 scores**: they are a folded comparison, frozen for the forward test.
- **Piotroski's test on new shares** reads the share count, not the cash raised: most filings do not tag it.
- **No calendar of exchange holidays**: the age limits (10 days for a price, 200 for accounts) are wide enough to absorb them.
- **Where each figure comes from** is printed per statement and per source, not per cell.

## Point-in-time archive
`data/runs/` (weekly states), `data/sec/`, `data/edgar/`, `data/esef/` and `data/bars/` are committed by the jobs: git history is the archive of what was
known on each date. Never rewrite it. Runs before v5 are kept, but their scores are not compared with v5 runs.

## Copies and tests
Changing a rule = both engines, the fixtures in `tests/check-copies.mjs` (`decisionFixtures`), `tests/fixtures/decision-cases.json` (real SEC rows of
8 companies), the skill's `scripts/decision.py` and `assets/sector-routes.json` (byte-equal), this file, and a **new engine string**: the forward
test is frozen on the current one, so a change starts a new series. Banks and insurers: `financialFixtures` there, and the section "Banks and insurers" of `tests/run.mjs`
(results worked out by hand, and a check of every file in `data/financials/`).
