# Past-years test of the decision file (written 26/12/2026, before any result was computed)

Question: when the decision file is run on a past date, with only what had been filed by then, do its states match what the shares returned over the next 1, 2, 3, 4 and 5 years?

1. **Engine.** `2026-12-25 v14 decision file`, `scripts/decision.py` of main at 0a09d3de, default settings. No threshold is changed because of a result. A programming or data fault may be corrected; it is then listed, with the result before and after.
2. **Dates.** 30 June of 2016 to 2025 (ten dates). At the end of June European annual reports (December year ends) are filed and under the engine's 200-day limit. Horizons end by 30 June 2026, so 1 year has ten dates, 5 years six (2016–2021).
3. **Accounts.** SEC XBRL facts with `filed` on or before the date, through the job's own `toStatements` and `decisionRows`. Restatements filed later are not seen. Watchlist companies in Europe that do not file with the SEC: their ESEF reports, from 2021, with the publication date assumed at 30 April (the data give no filing date).
4. **Companies.**
   - US 50: drawn at random (seed 20261226) from the S&P 500 members of 30/06/2016 (Wikipedia page as it stood then) whose sector has a general model. Members that later failed or were bought stay in.
   - Europe: a list of European companies that file accounts with the SEC, written before any result (`EU` in `fetch.mjs`), all sizes and outcomes; those without a general model drop out by the engine's own rule.
   - Watchlist: the shares of `watchlist.txt`. These were chosen in 2026, knowing how they did: shown apart, never as evidence.
   - Wide check: every S&P 500 member of 30/06/2016 with a general model.
5. **Price and return.** Entry: last close of the week that ends on or before the date, unadjusted for later splits. Return: with dividends reinvested, in the currency of the price. A company that left the market keeps its last price to the end of the horizon.
   Companies without any price in the free source are counted and reported, never dropped silently.
6. **Rate.** 10-year yield of the currency known on the date (US daily; others the previous month's average).
7. **What is tested.**
   - Main: mean return of `below` minus mean return of `price_high`, 3 years, wide check. Others (1, 2, 4, 5 years; US 50; Europe) for information.
   - Base case: rank correlation between its yearly return and the real one, and its average error at 5 years.
   - Safety and quality: returns and share of companies that lost half their value or more, `unsafe` and low quality against the rest.
   - Size: how often the real fall went beyond the loss the size is built on.
8. **Statistics.** One gap per date. Dates overlap at 2 years and more, so significance comes from swapping whole company histories inside a sector (`label_p` of `scripts/forward_test.py`) and from the count of dates with the right sign; never from the number of rows.
   Ten yearly dates hold only three periods of 3 years that do not overlap: a clear answer is unlikely, and "not shown" is a result.
