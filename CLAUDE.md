# StockGlass

Static GitHub Pages site (no build step) plus GitHub Actions jobs that save market data to `data/`. Companion of the
`stock-verdict` skill: the same scoring rules run in the browser here and in Python there.

## Owner rules
- Never commit to `main`: branch, push, open a PR (`gh api repos/wassim96-dot/stockglass/pulls ...`); the owner merges.
  If a PR was already merged, start a new branch from `origin/main` and cherry-pick.
- Phone alerts only (GitHub issues opened by the jobs → mobile app). No e-mail notifications.
- Labels never turn into buy/sell advice; pages end with "rule-based screen, not investment advice".

## Both methods (26 Dec 2026, owner's request)
Every list and page reads the decision file AND the long-term score together. One rule, `both(state, lt, prov)` in view.js (`SGView.both`, also read by history.html, today.html and
discovery.mjs) = `both_read` in scripts/weekly_review.py (check-copies): decision file passes = state `below` / `in_range`; score passes = full score ≥ 7.5 (`BOTH_MIN`, Discovery's limit until
22 Dec 2026), never a provisional one; `unsafe` / `weak` never pass, whatever the score. Readings: Passes both · Decision file only · Long-term score only · Passes neither · Not enough data.
- Never average the two, never add a weight: a display rule outside both engines, so no engine string and no registered test changes. Not proven to predict returns: say so wherever it is shown.
- Trend strength and Minervini are shown beside it, in neither rule. Funds, indices and coins have no decision file: their scores alone.
- Page: card `both` (`bothCard`) first, then the score tiles, then the decision. Discovery: ★★ both, ★ one. Weekly review and history: the reading on each card, its counts in the review's filter.
- StockGlass Lite (private artifact) = `scripts/lite_page.py`, made from the last weekly run and Discovery's files; the "Watchlist review" task republishes it every Saturday.

## Decision file v14 (25 Dec 2026): read `docs/decision-file.md` before touching a rule
One of the two methods read together (section above). It gives a state, not a score: data → sector route → safety → quality → price range at the required return → size.
- Engine `decision.js` (`window.SGDecision`) = `scripts/decision.py`; routes `data/sector-routes.json`. Page: `decInput()` builds the input from
  `S`, `decide_()`, `decCard()` (drawn by view.js), `decSnap()` = what a run keeps (`decision` in `data/runs/*.json`, and in the skill's record).
- The 0–10 scores (engine `2026-12-25 v5 independent audit`) are in the cards "Both methods" and "Scores out of 10", read together with the decision file since 26 Dec 2026. Price check withdrawn.
- Past-years test (26 Dec 2026, `docs/past-years-test.md`; code and data on branch `backtest-past-years`, never merge or delete): v14 on 30 June 2016–2025. Price state: not shown (+7.3 points over 3 years, p 0.30). Safety + quality separate heavy losses (9.1% against 3.5%, p 0.0005).
  Never tune the engine on it. Left behind: `realSplit` (index.html, forward_prices.mjs: a spin-off listed as a split creates no share), `u_count` (share count of the forward test), old sales tags in `MAP` and `SM`.
- v14 (25 Dec 2026, independent check of the move to v13; "Changes of v14"): several readings (heavy investment, unknown pay in shares) and one of them `price_high` → no size. Page: `noL` in `decInput()` (Yahoo's debt already holds
  the leases: `leasedebt` 0); `fx.more` in `data/rates.json` = the ECB table for currencies the H.10 lacks.
- v13 (25 Dec 2026, the independent audit, F01–F27; "Changes of v13"): required return = 10-year yield of the price's currency + 3 to + 5 points (`rate`, from `data/rates.json`, at most 100 days old; `rate_acc` for the
  accounts' currency); 625 fixed sets of assumptions (`spreadOf`) → `price.chance`, and under 70% outside the range = state `close`; size on max(severe case, 1-in-20 fall over 3 years from `vol3y`, 50% / 60%), none above the
  range; spare cash counted once, the better of two readings (`view()`); lease debt (`leasedebt`) in the debt tests; share count up to 10% apart; French tax on share purchases (`buyTax`, `data/ftt-fr.json`).
  Page: `X13` in `decInput()`, `fxTo()` (dated rates; null when older than 30 days). `scripts/decision_v13.py` is the test's frozen copy: a later engine changes `decision.js` and `scripts/decision.py`, never that file.
- v12 (25 Dec 2026, a third external audit; "Changes of v12"): no due date at all and debt not covered within a year → no size; `nodebt` also checks the short-term liabilities (Trex: credit line there, no debt tag); an older zero debt is
  tested, never carried; severe case never above the bear case, size from the worst of the four; `BOUNDS` = every setting known, a number, in range; price dated a day ahead → no size; `filings_open` (US listing) without the check → no size;
  `lender: false`. **Rule behind it: a missing figure must never give a better result than any value it could have.** Same PR, outside the engine: `MIN_DAYS` (coin rank and phase need a year of known ratios), a ratio ≤ 0 is missing,
  no crash of the stop panel on a flat price, a fund's possible score range printed, sec-bulk keeps refreshing files of companies that left the watchlist.
- v11 (25 Dec 2026, a second external audit; "Changes of v11"): `nodebt` (no debt line in the filing: both debt tests must pass with the other long-term liabilities as debt; `sg_v` 9); older debt, interest and profit pass only
  with a margin (`old_margin`); debt due with a missing date; `nosize` = why there is no largest position (card: "Not given"); exit multiple at `disc` 9%, not at the owner's required return; growth floor −20% (`g_floor`);
  price dated after the run → none. Same PR, outside the engine: `gateLimit` keeps a second reason and `limited` (no top label for a fund without valuation, a coin on Bitcoin's cycle); unknown fund valuation counts as 5;
  `SETUP_MIN` (Minervini counts from 8 of 11 points); `week7` needs every day; coin rank needs 95% of its history at any length; 40-F has no deadline here; no ratio against a sector that does not move (`ltVol`).
- v10 (25 Dec 2026, the rest of the first audit; "Changes of v10"): exit cost only on the selling price; bank and insurer 12-month return on the opening capital; a bank's cost ratio needs 3 years; `price_date` over 10 days old →
  "Cannot conclude"; heavy investment year with only the latest margin unsafe → "Cannot conclude" at any price; `NOT_FIN` in `route()`; input `lender`.
  Same PR, outside the engine: `gateLimit` (a fund without its valuation, a coin on Bitcoin's cycle: provisional at most); `estIn` (forecasts in another currency than the quote are converted at `S.fx` or left out, `eps_currency` in
  `data/analyst`); weekly returns only between weeks that follow each other (`ltVol`, `weeklyBeta`); `week7` (funding = the payments of 7 days, whatever their number); credit rank only from 680 of 756 days; "fading" only when credit
  easing is measured; Novartis debt (`bondsOnly`, `sg_v` 8). Kept on purpose, with reasons, at the end of `docs/decision-file.md`.
- v9 (25 Dec 2026, after an external audit; full list in `docs/decision-file.md`, "Changes of v9"): `maxPrice` takes a function multiple → base scenario, so the two limits are the prices where the state changes;
  `newGrowth` caps the starting growth with the newest one (`price.growth_now`, gap "sales have slowed"); debt due within 12 months tested on its own; splits count only after the older year (`later`); `inRow` = three years
  that follow each other; interest raised with the debt; no size for none / unsafe / weak. 20-F / 40-F deadlines are 4 months (`mAdd`, skill `months_after`).
- Buybacks (v8, 23 Dec 2026): `path()` buys at the price before the money leaves (`N·val / (val + left)`), as `finPath()` always did; v7 used the price after it and overstated returns.
- Banks and insurers (v7, 23 Dec 2026): own models (`financial()` in both engines; routes with `model` bank / insurer): price to (tangible) book against the return on it. Input `data/financials/<SYMBOL>.json`
  (`kind`, `annual`, `ytd` / `ytd_prev` = year to date, `balance`, `reg` = capital / solvency, `sources`, `notes`; full units, ratios as decimals), read by hand in the company's reports. **No job refreshes them**: after each new
  report a session updates the file (bank figures over 200 days old → "Cannot conclude"). A figure not seen in an official document stays out. Page: `finTask` → `finInput` (currency); skill: `financial_statements.py`.
- One-off items (23 Dec 2026, owner's pick: a warning, never a rule): `oneoff` in the decision's output shows write-downs and gains on businesses sold when they are at least 10% of
  operating profit or change a debt test. No test, state or price reads them, so the engine string stays. SEC filers only (`one_offs` in sec-statements.mjs).
- "Now" beside the figures (23 Dec 2026, owner's request; display only, no engine change): `decNow(input)` in view.js works out the newest sales growth, margin, return on capital, cash conversion, last year's share
  count and debt tests from the input of the decision (`S.dec.now`; skill: `decision_input` in result.json); `decision()` writes them in each row's small line. Never a value, colour or state. Sales growth = 12 months against the
  12 months before (`ttm.rev_prev`, eight quarters, `sg_v` 7), else the newest quarter / half-year, else the last year, and the ⓘ says which.
- Changing any rule or threshold needs a new engine string and a dated line in `docs/forward-test.md`; the registered test runs on its own frozen copy (`scripts/decision_v13.py`).
- Discovery: ★★ = passes both methods, ★ = one (`passes`); near miss = at most 15% above the range or a full long-term score of 6.5–7.4, those with both in reach first.
- Weekly review and history page: runs before v5 are kept but their scores are not compared with v5 runs.
- **Today against its own past (27 Dec 2026, owner's request; display only, in no score, no colour, no engine string): `past()` in view.js**, the only copy (index.html `pastOf()` and the skill's page.js hand it the data). Third line of an
  index row (`p` = three cells: 1y, 5y, vs 5y): P/E, P/S, P/FCF, EV/EBITDA, FCF yield (P/B for banks and insurers only) and, 5 years only, margins, ROIC, net debt / EBITDA, debt / equity. Middle value (median) of the weeks; multiples in %, yields and
  margins in points. Weekly closes without dividends (`S.wk[].p`) over the accounts published by that week: `hist` in `data/edgar/facts` (`histRows` in sec-statements.mjs, `sg_v` 11: one row per 10-Q / 10-K of the last 6 years, as filed, splits applied
  by the reader). No `hist` (Europe, SEC live): read between the yearly accounts, and the explanation says so. Left out, never guessed: under 44 of 52 or 208 of 261 weeks, a loss, or a figure of ours more than 10% away from the one shown (share class, currency).
  Forward P/E and PEG have no free history. Why it is not scored: 322 companies of the S&P 500 of 2016, 23 quarters 2018–2023, 3 years after: rank correlation 0.01 for the P/E against its own 5 years, 0.08 for the plain P/E inside its sector.
- Watchlist card "six tiles" (26 Dec 2026, owner's pick, Minervini and Aurelion added the same evening, replaces the lines and groups of 22 Dec 2026; the same card in `mcard`, weekly_review.py, and `card`, history.html): ticker + name + sector, the reading of the
  two methods, short notes (why it does not pass, from → to, close to a limit), tiles Decision · Long-term · Price range · Trend · Minervini · Aurelion (funds, indices, coins: the two scores), Added / Last run / Now, 1 week, since added, "Full analysis".
  Page #12243d, card #24406a, tile #1a3054, no outlines, text ≥ 13 px; colours as `CHIP` in view.js. The review has one filter: readings with their counts, "This week" (your stocks, changed, close to a limit:
  range ≤ 5%, score ≤ 0.2), sectors. A stock whose page failed in a run reads "No figures in this run" (`lost()`), never as a fund.
  `--owned` lists the owner's tickers on the command line only: holdings are private and this repository is public, never save them here.
- `sec-statements.yml` / `esef-statements.yml` also start on a push to main that changes their script, and rebuild every file when the saved
  format is older (`sg_v` 11, `PARSER_V` 5). `data/edgar/gaps.json` lists what each company does not tag, and `securities_lost` when its short-term
  investments vanish from the newest balance sheet (a renamed tag: add it to `shortTermInvestments` in sec-statements.mjs).
- Clean-up audit (22 Dec 2026): interest is never IFRS `FinanceCosts`; `T.ebitda` = 12-month operating profit + depreciation; `vendorFill` (index.html) completes
  what a filing does not tag; coins use a 365-day year (`YB()`, skill `bar_windows(c, 365, 30)`); a fund is at least as old as its first price.
- Whole-page test: `tests/page.mjs` runs index.html in Node on `tests/fixtures/page/inputs.json.gz`; `expected.json` holds figures worked out by hand in
  `build.py`. A new figure on the page → add its hand calculation there; never copy the page's own result into it.
- Splits come from the chart answer (`events=div,split`), kept in `data/bars/*.json` (`splits`).

## Commands
```bash
node tests/run.mjs                     # offline tests, ~15 s: syntax, data files, replays, the whole page on 8 frozen symbols, copies (CI on PRs)
node tests/run.mjs --skill ../stock-verdict   # also the skill's copies (regime.py, glossary, view.js, view.css, weights)
node tests/check-copies.mjs [--skill DIR]     # only the copy check, with the first differing input per function
# serve and test the pages offline (outside requests aborted; mock Yahoo answers to test the live path)
python3 -m http.server 8765            # then open http://localhost:8765/index.html (or today.html)
node scripts/market-fear.mjs           # VIX phase/score + credit check → data/market.json, market-history.json
node scripts/market-regime.mjs         # rates + inflation → data/regime.json (context only)
node scripts/crypto-data.mjs           # Coin Metrics / OKX / alternative.me → data/crypto.json, crypto-history.json
node scripts/daily-minervini.mjs       # daily light Minervini check → data/daily/
python3 scripts/weekly_review.py --out /tmp/review   # weekly review page (needs data/runs)
python3 scripts/lite_page.py --out /tmp/review       # StockGlass Lite page (artifact), both methods
python3 scripts/forward_test.py log|universe|report|check   # forward test (what it can find: scripts/sim_forward_test.py): watchlist log, the fixed list of 200 (engine frozen in scripts/decision_v13.py: never edit it), report, false-alarm check
node scripts/forward_prices.mjs                      # weekly closes of the fixed list → data/forward/universe.json
node scripts/rates.mjs                               # dated 10-year yields and exchange rates → data/rates.json (read by the skill's market_rates.py)
gh workflow run market-fear.yml --ref <branch>       # test a job on a branch (it commits data to that branch)
```
Jobs (cron in UTC; GitHub starts them 6–10 hours late, so each has backups and a once-per-period guard):
`market-fear.yml` (weekdays after the US close, then regime step), `crypto-data.yml` (daily), `daily-minervini.yml`
(starts when a scheduled or hand-started market-fear run finishes, via `workflow_run` + a job `if:`, plus one backup cron), `weekly-watchlist.yml` (Friday/Saturday), `index-pe.yml` (3rd and 17th of each month: index valuations), `sec-statements.yml` (Tue–Sat: SEC bulk file → `data/edgar/` + `data/sec/`; also started by a "Watchlist: add"), `esef-statements.yml` (Sunday: `data/esef/`; the other mornings and every evening only what is still owed), `probe.yml` (Monday or by hand: one request per source from a runner → `data/probe.json` + run summary), the weekly job also runs `forward_test.py` (log + report, offline, never blocks the save), `cleanup-branches.yml` (manual or monthly: deletes branches fully merged into main;
Claude Code sessions cannot delete branches or change repo settings).
Phase alerts go through `scripts/send-alerts.sh` (5 retries; never blocks the save; a new alert closes the older open
issue of the same kind, the title up to the first ":"; "Job failed" issues are closed by hand). A failed or timed-out job opens one
issue per job per day (`scripts/job-failed.sh`, last step `if: failure()`; only issues opened by github-actions count as "already reported"; script steps have their own `timeout-minutes`
so that step still runs). A push that fails 3 times fails the step. Optional secret `FRED_API_KEY` (free) → FRED's API.

## Architecture
- `index.html`: the whole app (single file): fetch quotes, compute indicators and the two scores (long-term; trend strength =
  technicals only since 25 Dec 2026, `setupScore`; fear, valuation and EPS surprise are context since 28 Nov 2026; Technicals out of the long-term score since 6 Dec 2026),
  page functions that collect the data (see "Page look" below). `today.html`: daily Minervini page. `history.html`: watchlist history, same cards as the Watchlist Review ("six tiles" above; search + sector filter, any week, sort, CSV, dd/mm/yyyy dates, "Full analysis" opens groups, context and the indicator table; sector names merged with `SECT`, same map as weekly_review.py).
- **Page look "No cards" (23 Dec 2026, owner's pick, replaces "Calendar tiles"; `view.js` + `view.css`, byte-equal in the skill's `assets/`)**: index.html and the skill's verdict page only collect data; `view.js` (`window.SGView`)
  holds every text, colour and danger rule. A change of wording, colour or layout goes in view.js / view.css, then copy both to the skill.
  - Look: titles, indexes and texts stand on the page and **never have a ground of their own**; thin lines (`--sep`) separate rows and sections (all tested). Only tiles (chart, two ranges, scores: `--card`), buttons (`--band`)
    and the inside of the chart (`--plot`, lighter than its tile, contour `--head`) have one; `--gold` = selected. Navy stays: graphite was tried and refused. Text sizes are Apple's only: 28 · 22 · 20 · 17 · 15 · 13 px.
    Price chart: one line, a dot, one contour, dates below, six period buttons (5Y since 27 Dec 2026, owner's request: `line5`, weekly closes WITHOUT dividends = `S.wk[].p`, saved as `p` in data/bars; opens on 1Y; three per row under 375 px); no grid, level line, price scale or fill (`identity({line: [[ms, close]…]})`; last tap remembered; left out when the history does not cover
    the period or does not agree with the change shown).
  - **Opening state (26 Dec 2026, owner's request, replaces every earlier one): only `both` and `scores` start open (`OPEN` in `create()`), every other card closed, news too; no card sets its own.** Order: identity, both, scores, then the
    rest. "Open all / Close all" leaves the two alone; a small page gives its own list (`o.open`, StockGlass Lite: `both`, `fig`); `st.ver` 2 forgets once the choices saved under the older state.
  - **Steady loading (26 Dec 2026, owner's request): the page never shows another layout while its sources answer** (index.html `waitList`, `viewRead`, `viewSave`, `heldList`, `compose`). A symbol opened in the last 7 days (12 kept,
    localStorage `sg2_page_<SYM>`): its last finished page at once, "Updating…" + the time it was made, replaced in one go; "Not updated" when no source answers. Else the final layout with empty places, never a half-computed score.
    A page saved by another version of index.html or view.js is never drawn (`VIEW_ID`). A new card → add its empty place to `waitList` (tested: "steady loading" in run.mjs, `runPage({open})`).
  - "Both methods" = four tiles in the order of the watchlist cards (`grid: 1`, `drawGrid`; 26 Dec 2026, owner's request): Decision · Long-term · Price range · Trend, label over value (row field `g`), the current price under the range (`q`); a tap opens the row's line, date and
    explanation under its pair.
  - The card "Previous scores" is gone (26 Dec 2026, owner's request): the screening gates (`gatesFold`) are the last tile of "Scores out of 10", the data confidence stands behind the Long-term tile; in the skill the third score stands in "News and events".
  - Minervini and Aurelion are tiles of "Scores out of 10" (`scores({checks, gates, stock})`). Minervini = the FULL check (points met of 11, 10 when one is not measured), never the 5 template blocks; Aurelion = points
    of 7, or "Too big" / "Too small" / "Financial" (`auWord`: $0.25–15 bn, no financials). In no score and in neither method. Lists read both through `SGView.checks` = `checks_read` (weekly_review.py).
  - Groups inside a section are tabs (`tabs()`, state `tab.<card>`): one open at a time, under the row tapped, a second tap closes it; score tiles work the same (two per row). Stacked folds (`drawFold`) only in news, memory,
    market and btc. After a tap `create()` scrolls so that what was tapped keeps its place. The decision's rows are "Key figures" (`rows.dec`). Closed at first: key figures and every group; once its card is opened, news shows in full.
  - Shapes: row `{n name, t one short line, v value, c colour, d date, k glossary key, x extra text behind ⓘ, h hollow, u link, w measured, g label on a tile, p cells of the past}` (built with `row()`); card `{id, t title, s subtitle, chip, c, head, rows,
    folds, tiles, grid, html, note}`; fold `{id, n, s, c, t, rows, html, note, op}`. `SGView.create(root, {ns, gloss, onLimit})` → `set([[id, side, card]…])`, `update(id, card)`, `toggleAll()`. Every section and fold has a +/− button; the
    viewer's choices stay in localStorage `sg_view_<ns>`.
  - Colours: `s` strong green ▲, `a` average amber ●, `w` weak red ▼, `d` danger purple ◆, `n` none; a hollow mark = shown, not in the score. Purple only for: a failed safety test, a losing severe case, and signs
    that came with bear markets, recessions or serious stress (listed in the comment at the top of view.js; tested in run.mjs).
  - index.html functions: `idCard` (price, 1D–5Y, 1-year range, 200-week average against the price), `decCard` (limits above the decision, six safety checks, quality, scenarios, what would change it), `nextCard`, `mktCard`, `btcCard`,
    `scoresCard` + `scoreRows` + `gatesFold`, `aboutCard` (funds, coins), `srcCard`; `compose()` orders them, `render()` draws. The skill's twin is `assets/page.js`.
  - PC layout from 1000 px (23 Dec 2026, owner's pick): left (`"l"`) = the decision and the next report; right = the scores (`"r"`), then market, bitcoin and other context (`"e"`, always under every
    `"r"` card). The list handed to `set()` stays in the phone's reading order. The top bar uses the same two columns. The skill's `page.js` uses the same sides.
  - Text ≥ 13 px, contrast ≥ 4.5:1 in dark and light, one line per name at 390 px, no overflow from 320 px (tests check sizes, contrast, names and glossary keys). Every row has a date and an explanation.
- `regime.js`: shared module for both pages: `liveFear` (today's quotes on the saved history, same rules as
  market-fear.mjs), `fearAt`, `fearZone`/`creditZone` (history phrases), `creditLive`, `ratesRead`, `inflationRead`, `btcCycle`, `spxStats` (S&P 500 trend figures), and `glossInit` / `foldInit` for the older pages.
- `scripts/lib/sane.mjs` (29 Nov 2026): plausibility checks before saving relay data: market-fear refuses a series that disagrees
  with the saved history (>2% of days off by >1%, VIX outside 5–150, S&P 500 ±25% in a day) and exits 1 (previous data kept,
  failure alert); daily-minervini keeps a price >60% from the previous day out of the alerts (`suspect`).
- Nasdaq statements (11 Dec 2026): `ndFinTask` / `parseNdFin` (index.html) read api.nasdaq.com/api/company/SYM/financials (4 fiscal years, thousands of dollars) → `S.ndf`; `merge()` puts them after SEC (SEC wins) and before Yahoo. Needed because SEC answers "Request Rate Threshold Exceeded" to Cloudflare and Vercel and Yahoo withholds revenue/EPS without a sign-in. 4 years: 5-year CAGRs stay empty. A year without EPS or weighted shares gets net income ÷ year-end shares (`epsC=2`).
- SEC files on the site (11 Dec 2026, replaces live SEC calls): `scripts/sec-bulk.mjs` (in `sec-statements.yml`) reads SEC's nightly
  `companyfacts.zip` (downloaded only when its Last-Modified changed; `force` input or a "Watchlist: add" downloads anyway) and writes `data/edgar/tickers.json`
  (ticker → CIK), `data/edgar/facts/CIK##########.json` (watchlist SEC filers + `data/universe/us.txt`; only the concepts in index.html's `SM`/`IM` lists, read
  from index.html at run time, plus own-namespace revenue, cover share count and RPO; annual forms, one point per period, 11 years; same shape as SEC's answer)
  and `data/edgar/sub/CIK##########.json` (watchlist filing lists, data.sec.gov submissions, 3 years). Files are rewritten only when their content changes.
  The page (`siteJSON` in index.html: `cikOf`, `secTask`, `filingTask`) reads these first, SEC live only as a fallback. `sec-statements.mjs` reads the same
  extracted files (`SEC_FACTS_DIR`) and skips a rewrite when only `updated` would change. The job alerts only when `data/edgar/index.json` facts are > 7 days old.
- Company reports read by hand (22 Dec 2026): `data/reports/<SYMBOL>.json` for stocks with no free data source: `annual`, `half` {cur, prev} (year to date), `balance`, `sources`
  (title, https address, date), `src` = the row's document, `notes`, `read`, `warning` (auditors refused to certify: fails the filing test). Full units, accounts' currency, costs positive, consolidated; a figure not seen in an official
  document stays out. No job refreshes them: after each new annual or half-year report a session reads it (accounts over 200 days old lead back to "Cannot conclude").
  Page: `reportTask` → `reportAccounts` (with the ESEF copy, newer period wins) → `S.rep`, read by the decision file only, never by the older scores.
  Skill: `report_statements.py`, same arithmetic. Test: run.mjs "Figures read from company reports".
- ESEF statements (11 Dec 2026): `scripts/esef-statements.mjs` (weekly `esef-statements.yml`) → `data/esef/<SYMBOL>.json` for European watchlist symbols
  (suffix → country, `COUNTRY`; Switzerland has no ESEF): filings.xbrl.org JSON:API (`filter[country]`, `include=entity`, 4 pages of 1000), symbol matched to an
  entity by name tokens (watchlist comment, `data/universe/eu.txt` name, ticker root; `data/esef/lei-manual.json` overrides), xBRL-JSON of the last 5 annual
  filings → page fields (`FIELDS`: totals without dimensions, 340–390-day periods, instants at year end; newest filing wins per year). Read filings are kept
  in the file (`filings[].rows`), never downloaded twice. Page: `esefTask` + `merge()` (after SEC/Nasdaq, before Yahoo) only when `currency === S.cur`.
  `data/esef/index.json` lists matches (check them), `unmatched` and `stale` (latest report > ~2 years old there: file removed, not used).
  filings.xbrl.org is slow (list page 5–40 s, one report ~8 MB / ~12 s, tested 11 Dec 2026): a run stops starting companies after
  `ESEF_BUDGET_MIN` (24) minutes, prints `more=yes` and the workflow starts a follow-up run (only if it saved something). The ticker
  root is matched only as a whole entity name (AIR ≠ Air Liquide). A name not found in the listing country is looked up in the
  Netherlands (Airbus, Ferrari, Ferrovial file there).
  Outages (27 Dec 2026): the site is often down for hours (its front server accepts, then cuts the connection; `fetch failed` with a TLS or timeout code). A failed company is tried again in up to 3 passes; reports are kept one by
  one (`filings[].pv` = the parser that really read it); a run that read nothing writes nothing. `symbols[].read` = last complete reading (the page's "copy saved" date), `updated` = last run that read something. A list that
  could not be read never means "not found". An outage is a warning in the run; the job fails (phone alert) only on the full run when a company has not been read for 21 days. The weekday-morning and evening crons read only what `owed()` lists (two starts 12 hours apart: GitHub starts jobs up to 15 hours late, so an hour between them means nothing).
- Financial stress (11 Dec 2026, context only): market-regime.mjs adds `stress` to data/regime.json: `us` = FRED STLFSI4 (since 1993), `ea` = ECB CISS
  (`CISS/D.U2.Z0Z.4F.EC.SS_CIN.IDX`, since 1999); value, 4-week change, rank against the whole history (`pct`). Page: "Financial stress" section of the Market
  backdrop (glossary `fin_stress`, `stlfsi`, `ciss`; the skill's glossary copy needs the same keys).
- Relay v3 (22 Dec 2026): `relay/worker.js` adds Yahoo's cookie + crumb to quoteSummary, quote and timeseries calls (renewed once on 401), sends one fixed User-Agent, passes a 429 on as it is
  (owner's rule: never work around a refusal), and keeps status-200 answers in memory (`x-relay-cache`). SEC hosts get the "name + e-mail" User-Agent. The owner pastes it into the Cloudflare
  editor; nothing deploys it. `yAnalystTask` (index.html) asks quoteSummary through it: consensus EPS, revisions, target, surprises, next date.
- Own relay (29 Nov 2026): `relay/worker.js` (Cloudflare Worker, allow-list of hosts) at one address in `MY_PROXY`
  (index.html: tried first, public relays raced only if it fails) and `OWN_RELAY` (net.mjs, env `SG_RELAY` overrides: route `own`
  before the public relays for Yahoo and FRED).
- `scripts/lib/net.mjs`: all job network code: `fetchText` (timeout covers the body), `Routes` (direct + relays, a route
  failing 4× is dropped for the run, the working one moves first), `yahooChart`, `fred` (API key or CSV via relays; after
  one series fails on every route the rest are skipped for the run). New fetches in scripts go through it.
- Time tags: every reading shows when it was measured: the row's `d` on index.html, grey "🕒" on today.html (`tsTag`). A new reading on a page → give it a date.
  Indicator rows (11 Dec 2026): `indTime(m)` gives each row its date from what the indicator uses (`IND_T` by group, `IND_K` per key: P price,
  W weekly closes, F fiscal year / last 12 months + source and "copy saved <date>" (`savedAt` reads data/edgar|esef/index.json) or "fetched hh:mm",
  S years to, D dividends, E consensus time `S.anaT`, U fund data, C crypto file) plus "calc hh:mm" (`S.calcT`). Same in the
  skill: score.py `data_dates` → `assets/page.js` `wh` (dates only: the skill runs on a snapshot). A new indicator → add its key if its group's code is wrong.
- today.html still uses the older layout: `regime.js` `foldInit` (cards fold to their title, storage ns `today2`), `glossInit` (tap-to-explain popover, `tint()` value colours, `.gx` hidden details), 12.5 px tags ·
  13 notes · 15 rows · 17 titles. index.html and the skill no longer use them (22 Dec 2026).
- Recession watch (22 Dec 2026, context only): market-regime.mjs adds `recession` to data/regime.json: `t10y3m` (Treasury 10-year minus 3-month, FRED as fallback), `sahm` (FRED SAHMREALTIME, else computed from the BLS unemployment
  rate by `scripts/lib/recession.mjs` `sahmFrom`; October 2025 was never collected, so one missing past month is accepted), `prob` (FRED RECPROUSM156N; when FRED refuses, the previous value with its own date, first value `FIRST_PROB`).
  view.js leaves out a figure that is too old (15 days for the curve, 150 days for the monthly ones). Glossary keys `t10y3m`, `sahm`, `recprob`.
- On-chain flows (29 Nov 2026, context only): crypto-data.mjs adds Coin Metrics FlowInExNtv / FlowOutExNtv / SplyExNtv and DefiLlama
  total stablecoin supply (`stables`, million USD, 4 years); `onchainFlows(A, stables, unit)` gives the "On-chain flows" lines in the BTC
  Cycle card (exchange net flow 7 days vs 3 years, coins on exchanges, stablecoin supply; ETH lines as "… · ETH"). Own wallets (30 Dec 2026): `own7` / `own30` = the change of the coins held that inflow minus outflow does
  not explain, summed over the window; from `OWN_MIN` = 1% the line is amber and says so (Binance moved about 506,000 BTC to new addresses from 6 to 12 Dec 2026; BTC since 2011: 0.7% of days over 7 days). Nansen positioning and
  cohort flows exist only in the skill (connector at run time). The job drops a trailing day that lacks MVRV (Coin Metrics publishes price first).
- SEC statements (4 Dec 2026, skill only): `scripts/sec-statements.mjs` (weekly `sec-statements.yml`) reads EDGAR XBRL companyfacts for
  watchlist SEC filers (`SEC_ALIAS` maps foreign symbols to US tickers) → `data/sec/<TICKER>.json` in Alpha Vantage field names +
  `data/sec/index.json`; the skill reads them with `sec_statements.py` / `build_input.py --sec`. SEC wants a "name + e-mail"
  User-Agent (optional secret `SEC_UA`; default uses the GitHub no-reply address) and refuses some GitHub runner IPs ("Request Rate
  Threshold Exceeded"): a refused run keeps the previous files.
- Watchlist chip (4 Dec 2026): "+ Watchlist" / "− Watchlist" under the name (`wlHTML`, index.html) opens a pre-filled issue
  "Watchlist: add|remove SYM"; `watchlist-edit.yml` (issues opened by the repo owner only, title passed through env) runs
  `scripts/watchlist-edit.mjs` (strict symbol pattern; adds under "# --- Added from the page ---", removes the symbol's line),
  commits watchlist.txt, comments and closes the issue. No token in the page.
- Aurelion card (4 Dec 2026, context only, not scored): `aurelionCheck` (rules, `AU_FIN`/`AU_CYC`; dollars through `fxTo`) in index.html,
  shown as a tile of `scoresCard`; inputs `S.auIn` (fundamentals pass) + Minervini (`S.tt`). 7 checks (funds itself,
  ROIC ≥ 12%, FCF/NI ≥ 90% over ≤ 5 yrs, FCF yield ≥ 6%, revenue ≥ 5%/yr with ≤ 1 down year, reverse-DCF growth ≤ delivered − 2 pt,
  2 of 3 recovery signs), stage (trap / 1–4 / none), five-year hurdle (FCF/share growth for +150% at min(P/FCF, 20×)). $0.25–15 bn
  only; financials n/a; cyclicals use 5-yr average FCF. Thresholds are ours (skill methodology §5p). Glossary `p_aurelion`, `au_*`.
- Long-term volatility (6 Dec 2026): `ltVol` (rules `LV_W`/`LV_ABS`/`LV_REL`) in index.html replaces Technicals in the long-term score
  (`LW_S.ltvol` 7.5, `tech` 0; `vol` is timing-only). Four measures from weekly closes (`wkTask`, now also run for stocks): volatility 3y
  (.45) and 1y (.15), downside volatility 3y (.2), max drawdown 3y (.2); each = ½ level band + ½ band of the ratio to the sector fund over
  the same weeks (`secWkTask`: SPDR sector ETFs, `SECTOR_ETF_EU` iShares STOXX 600 sector funds on Xetra, else SPY / ^STOXX / ^GSPTSE
  labelled "market"). Score by group lists the long-term groups, then "Short-term scores" (Technicals, Minervini). Skill: `scripts/ltvol.py`, methodology §5u.
- Euro area (10 Dec 2026, context only): market-regime.mjs adds `eu` to data/regime.json from the ECB Data Portal API (no key, reuse with attribution): deposit facility rate, AAA 2-year and 10-year spot yields (1w/4w changes), HICP and core HICP annual rates (HICP dataset since Feb 2026, old ICP keys as fallback; the latest month wins). Shown as a "Euro area" section of the Market backdrop (index.html only; glossary keys `eu_area`, `eu_dfr`, `eu2y`, `eu10`, `hicp`, `chicp` — the skill's glossary copy needs the same keys).
- Index valuations (10 Dec 2026): `scripts/index-pe.mjs` (monthly `index-pe.yml`) → `data/index-pe.json` from Siblis Research's free API (no key, 500 calls/day, month-end snapshots only, non-commercial with attribution): trailing/forward P/E, CAPE, dividend yield for STOXX 600, CAC 40, DAX, FTSE 100, US large cap, NASDAQ 100, US small cap, World, ACWI, EM. Points are only added, so a 10-year baseline builds up over time. The page matches an ETF by name (`idxFor`, sector/factor funds skipped): `ipe` falls back to the index P/E when Yahoo has no holdings P/E, and the fund facts table shows an "Index valuation" row. No EURO STOXX 50 in the free list.
- Short interest (18 Dec 2026, skill only): the skill reads FINRA short interest, a live stockanalysis quote and earnings-call transcripts through Firecrawl (`firecrawl_finance.py`, US listings, free credits); the page here does not. Its glossary key `short_int` lives in `data/glossary.json` too (copy rule).
- `data/glossary.json`: tap-to-explain texts. `data/regime.json`: rates/inflation. `data/market*.json`: fear + credit.

## Rules copied in several places: change all copies together
| Logic | Copies |
|---|---|
| coin cycle phase (`phaseSeries` = one day, `steadyPhase` = shown, scored and alerted: changes only after `HOLD` = 7 days in a row outside the old phase, 27 Dec 2026, owner's request; `phase_wait` says when the newest day differs; MVRV stays daily, with its 7-day average `mvrv_7d` / `mvrv7` beside it, shown only) | `scripts/crypto-cycle.mjs` ↔ skill `scripts/crypto_reading.py` (`steady_phase`); check-copies `--skill` compares every saved day |
| `creditRead` (credit window) | `today.html`, `scripts/weekly_review.py` (`credit_read`); index.html and the skill read the same rules from `view.js` |
| fear / zones / rates / inflation / BTC cycle / on-chain flows (`onchainFlows`) / S&P 500 trend (`spxStats`) | `regime.js` ↔ `scripts/regime.py` (copy of skill `scripts/regime.py`); `week7` also in `scripts/crypto-cycle.mjs` |
| both methods (`both`, `BOTH_MIN`) | `view.js` ↔ `scripts/weekly_review.py` and skill `scripts/score.py` (`both_read`); fixtures in check-copies |
| Minervini and Aurelion in one word (`checks`, `auWord`) | `view.js` ↔ `scripts/weekly_review.py` (`checks_read`); fixtures in check-copies |
| page look, texts, colours, danger rules | `view.js`, `view.css` = skill `assets/view.js`, `assets/view.css` (byte-equal) |
| glossary | `data/glossary.json` = skill `assets/glossary.json` |
| weights (`WI_S`, `LW_S`), scoring bands | `index.html` ↔ skill `scripts/score.py` (`WI`, `LENS`) |
| trend strength (`setupScore`, `SETUP_W` = 0 for the Minervini half since 25 Dec 2026, labels `TM_T_S`/`TM_T_F`) | `index.html` ↔ skill `scripts/score.py` (`setup_score`, `TM_TIERS`/`TM_TIERS_ETF`; rounding = JS `Math.round`) |
| Long-term volatility (`ltVol`, `LV_W`, `LV_ABS`, `LV_REL`) | `index.html` ↔ skill `scripts/ltvol.py` (`lt_vol`); fixtures in `lvFixtures()` |
| Aurelion card rules (`aurelionCheck`, `AU_FIN`, `AU_CYC`) | `index.html` ↔ skill `scripts/score.py` (`aurelion_check`); fixtures in `auFixtures()` |
| RSI context line under RSI 14 (`rsiSeries`, `rsiNote`: weekly RSI 14 + 14-day path) | `index.html` ↔ skill `scripts/score.py` (`rsi_series`, `rsi_note`); fixtures in `rsiFixtures()` |
| Weekly Bollinger context line under Bollinger %B (`bollNote`: weekly %B, 20-week band ±2σ, not scored) | `index.html` ↔ skill `scripts/score.py` (`boll_note`); fixtures in `rsiFixtures()` |
| Bar windows (`barWin`: 12-1 momentum, 1-month return, 1-year volatility) and weekly beta (`weeklyBeta`) | `index.html` ↔ skill `scripts/score.py` (`bar_windows`, `weekly_beta`); fixtures in `barFixtures()`, `betaFixtures()` |
| Coverage gate (`GATE`, `gateCore`, `gateLimit`) | `index.html` ↔ skill `scripts/score.py` (`GATE`, `gate_core`, `gate_limit`); fixtures in `gateFixtures()` |
| Periods and Piotroski (`spanCagr`, `yoyGrowth`, `piotroskiF`) | `index.html` ↔ skill `scripts/score.py` (`span_cagr`, `yoy_growth`, `piotroski_f`); fixtures in `periodFixtures()`, `piotroskiFixtures()` |
| ROIC (`roicCore`) | `index.html` ↔ skill `scripts/score.py` (`roic_core`); fixtures in `roicFixtures()` |
| Position size from the stop (`stopGuide`), bank/insurer/lender routing (`finKindCore`, `NOT_FIN_RX`), top long-term label guard (`ltTierPick`, `LT_STRONG_VAL`), forward EPS (`fwdEps`) | `index.html` ↔ skill `scripts/score.py` (`stop_guide`, `fin_kind_core`, `lt_tier_pick`, `fwd_eps`); fixtures in `auditFixtures()` |
| US share-class symbol (`clsSym`: BRK.B or BRK/B → BRK-B; also `parseTitle` in watchlist-edit.mjs) | `index.html` ↔ skill `scripts/symbols.py` (`cls_sym`); fixtures in `auditFixtures()` |
| 200-week average context line (`w200Core`, `W200_SC`; weight 0) | `index.html` ↔ skill `scripts/score.py` (`w200_core`); fixtures in `auditFixtures()` (synthetic + saved bars) |
| Decision file (`decide`, `splitBasis`, `shareBasis`, `ttm`, `route`…) | `decision.js` ↔ `scripts/decision.py` = skill `scripts/decision.py` (byte-equal); fixtures in `decisionFixtures()` |
| Sector routes | `data/sector-routes.json` = skill `assets/sector-routes.json` (byte-equal) |
| Decision record of a run (`decSnap`) | `index.html` ↔ skill `scripts/score.py` (`decision_record`); rows and words come from `view.js` on both sides |
| Minervini v2 | `index.html` between `/* @tt-begin` and `/* @tt-end */`; reused by `daily-minervini.mjs` |

`tests/check-copies.mjs` runs every copy on the same inputs (saved data + values on both sides of each threshold) and must
show no difference; `tests/run.mjs` also replays the nightly job (`build()` on the saved history: every phase and bear
state since 2009) and the live page (`liveFear` on the last 60 days). Two differences are by design and documented in the
checker: `WI_S.surprise` keeps a timing weight the skill moves to its third score (unused since 28 Nov 2026: the mkt group is not in `TIMING_S`); the page
names the 200-day indicator `e200`, the skill `s200`. A new rule copy → add its inputs to `fixtures()`.

## Gotchas
- Backtests (`docs/backtest-timing.md`; code and data on branch `backtest-timing`, never merge or delete): no score predicted 2–12 week returns in 2012–2026; the setup
  score is shown as trend strength, never as a forecast. Minervini's full check also differs slightly by data: the
  page uses daily bars for the RS line and the sector ETF, the skill weekly bars.
- Yahoo refuses GitHub's servers and browsers' CORS: always go through the relays (`race`/`yCh` in index.html; jina,
  allorigins, codetabs, corsproxy in the scripts).
- FRED (credit spreads, CCC) often times out or refuses from GitHub (jina 401, codetabs 522, allorigins 403/500): one
  pass per run through `lib/net.mjs`, last good value kept up to 5 days (`stale: true`). Rates come from home.treasury.gov CSV; inflation from the BLS API, then
  DBnomics (BEA PCE), FRED last. The FRED ICE series now only keep 3 years.
- **Rules the audits of 10–18 Dec 2026 left behind** (same in the skill; full text, reasons and tests in `docs/changes.md`, read it before touching one of these):
  - A missing input stays missing: never 0, an older year, a default or a model. Negative equity, EBITDA or earnings → "n/m"; no debt → interest cover "na".
  - Statements (`stmtMerge`): one source supplies a whole statement of a year; another fills a gap only when the anchors agree within 2% (share counts fill freely). A gap above 5% is a conflict: the
    filing (SEC, ESEF) wins, between two vendors the field stays empty (`S.conflicts`). Other currency → converted at a dated close (`fxTask`), else left out.
  - SEC concepts: per period the first concept of the list that has it (`ser()`), and the company's own revenue concept (`OWN_REV`).
  - EPS: reported diluted, else net income ÷ diluted weighted shares (`epsC` 1), else ÷ average or year-end shares (`epsC` 2); growth compares one basis only. ADR: EPS rescaled by `S.adrK`.
  - Trailing 12 months: four consecutive quarters, or year + half − same half a year earlier; never older than the latest fiscal year. One newest balance sheet for a whole ratio (`bal()`);
    returns on capital use average capital (`avgCap`). One price: market value = shares × our quote; Nasdaq's value stays for ADRs and when it is over 10% higher (other share classes).
  - Growth from fiscal year-end dates (`spanCagr`, `yoyGrowth`); Piotroski only with all nine tests; implied growth uses the cost of equity.
  - Coverage gate (`gateCore`): full score from 70% of the data, provisional from 40%, else "Insufficient data"; banks, insurers, REITs and lenders are "Not scored (sector model)".
  - One earnings multiple counts (forward P/E, else trailing); valuation stress off; market group and fear are context. Cyclicals get a peak-cycle note, no other score.
  - Credit spreads older than 7 days are hidden (`freshSpreads`). ESEF look-alike concepts of empty fields are listed in `data/esef/index.json` `gaps`.
  - Every date reads dd/mm/yyyy. Avoid apostrophes in comments inside copied functions (`extract()` in check-copies reads them as quotes).
- Clean-up audit, second part (22 Dec 2026): the weekly run's 1 week, 1 month and 1 year are calendar days (`perfOf`, as the tiles); scored momentum keeps trading days (`barWin`). One share
  class on the cover page → the diluted count of the accounts (`classShares`, Heico); the decision file still gets the published count (`S.mcapD`). Relative strength names its yardstick
  (`S.bench.s`): sector fund for US and Canadian listings, STOXX 600 for Europe, same in the skill. Since 23 Dec 2026 the old interest cover, net debt / EBITDA, EV/EBITDA and debt / equity read the figures the decision tested (`S.dec.inputs`; skill: `DI_` in score.py).
  `load()` must reset every `S` field that only some kinds of asset set (funds and coins once kept the previous stock's). Alerts tell what followed in the past, never what to do.
- Saved data for the skill (12 Dec 2026): the weekly batch exports per stock `batchFiles()` (index.html: ~320 daily bars with the exchange
  trading day from `S.gmtOff`, weekly closes `S.wk`, sector fund `S.secWk`, analyst snapshot from `S.est`/`S.nd`/`S.rev`/`S.surp`/`S.nextEarn`)
  and weekly SPY/^STOXX/^GSPTSE; `scripts/lib/save-files.mjs` (`saveFiles`, called by run-watchlist.mjs, not for Discovery) writes
  `data/bars/<SYM>.json` + `index.json` (funds, benchmarks; "^" → "_") and `data/analyst/<SYM>.json` (latest + one `history` row per run);
  a stock with < 60 daily and < 53 weekly bars keeps its previous file. The skill reads them with `sg_bars.py` / `sg_analyst.py`.
  ESEF: names the filings list does not match go to GLEIF (`gleifCandidates`, api.gleif.org fuzzy name search); a candidate LEI is
  accepted only when it files at filings.xbrl.org (`pickByLei`). Tests: run.mjs "Saved price history and analyst snapshot", ESEF GLEIF.
- Audit of 20 Dec 2026 (external review "Stock Verdict audit"; same in the skill, engine "2026-12-20 audit v4"): position size = 1.25% ÷ stop
  distance, none above a 10% stop (`stopGuide`; the old cap showed 12% for a 20% stop = 2.4% risk); text says the size assumes the stop fills.
  Sector routing `finKindCore`: Yahoo's sector + industry first (Nasdaq text only without them), technology/software words never route to the
  bank/insurer or lender model ("insurance software"); same 14 financials as before on the 18 Dec batch. One earnings slot: with the trailing
  P/E only, `peFwd` gets weight 0 (not counted missing). "Strong long-term profile" needs a full score and valuation ≥ 4/10 (`ltTierPick`),
  else the next label with "(Held below “Strong”: …)" and batch `capped`; its explanation no longer claims a reasonable price. Price check
  under the long-term label (withdrawn 22 Dec 2026) (`priceCheck`: reverse-DCF FCF growth vs FCF 5y, else revenue 5y/3y, ±2 points; context; batch `price_check`;
  glossary `price_check`). Minervini full check: `notMeasured` points listed apart, never failed (batch `full_not_measured`). Skill only:
  duplicate news count once (`event_id`, else date + title), undated historical bars dropped and said. Forward test (`scripts/forward_test.py`,
  weekly job, `data/forward/`, review card "Forward test"): rules fixed in `docs/forward-test.md`; never edit them after results.
  Same day, follow-up: forward P/E = price ÷ `fwdEps` (next-12-month blend of the fiscal-year consensus in `S.est`: FY1 weighted by the share
  of it still ahead, FY1 alone only when at least half is ahead, else none), Nasdaq's ready ForwardPE1Yr only without estimates (before,
  "the first fiscal year after the latest reported" was used, i.e. a year almost over in December); history-zone texts (`fearZone`,
  `creditZone`, = regime.py) and the direction note no longer call stress peaks or easing fear a market bottom. Skill only: dated ERP in
  historical runs, catalyst weight by evidence, decision journal (private, in the Stock Verdict History artifact, never in this repo).
  Tests: run.mjs "Audit 20 Dec 2026", check-copies audit fixtures; skill hard cases 53–62.
- 200-week average (20 Dec 2026, same in the skill, methodology §5z): Technicals row "vs 200-week average" = price ÷ mean of the last 200
  weekly closes (`S.wk`, one per Monday week) and the mean's 13-week change ("avg ↑x%"); Positive above a rising mean, Negative below a falling
  one, else Mixed; colour only, weight 0 everywhere (engine v4 frozen for the forward test: scoring it needs a dated amendment in
  docs/forward-test.md first). < 200 weekly closes → ∅. Tests: run.mjs "Audit 20 Dec 2026", check-copies w200Core; skill hard case 63.
- Oct 2025 CPI was never collected: year-on-year values can be `null`; code must show "not published", not 0.
- History rows store the dividend-adjusted HYG/IEF ratio; live code uses the raw price ratio (fine for today's row).
- Jobs commit `data/*`: before a PR, merge `origin/main` into the branch to avoid data conflicts. Each job commits only
  its own files (weekly: `data/runs`, `data/latest.json`). A source that fails keeps its previous data (crypto history,
  funding, fear & greed; spreads ≤ 5 days): never write a file that lost data the page needs.
- Scheduled jobs never save an unfinished US session: `lastUsClose()` (lib/net.mjs; 16:15 New York) cuts later bars in
  market-fear and daily-minervini. A manual market-fear run (`MANUAL_RUN=1` from workflow_dispatch) keeps the live session
  on purpose and marks it `intraday` (the pages say "intraday hh:mm (manual run)", never "close").
- Profit per share in ESEF files (23 Dec 2026): some companies tag it in thousandths, cents or millions. `epsScale` (esef-statements.mjs, in `mergeFilings`) compares it with net income ÷ the usual share
  count: a power of ten (≥ 100) is corrected, anything else 50 times off or with the wrong sign is left out; real splits up to 1:50 stay. The raw value stays in `filings[].rows`, the file lists the change
  in `eps_scale`. A wrong newest year read as a "share-class mismatch" and blocked the decision (Maire).
- Saved bars never hold an unfinished day (23 Dec 2026): `sesOpen` (Yahoo's `currentTradingPeriod`, + 15 min for the closing auction; never for coins) → `batchFiles` leaves out that day and its week
  for the stock, the sector fund and the index (`unfinished_day_left_out`). Files saved before that: the skill's `sg_bars.py` applies the same rule from the time of saving.
- 1-day change (23 Dec 2026): Yahoo can leave the previous session empty in the daily chart while the market is open. `dayHole` sees it, `prevTask` takes the previous close from the day's quote (`S.prevC`; 0 = unknown → ∅).
  Never compare with the bar before the hole: SanDisk read −5.9% over two days.
- Credit spreads (FRED, end of day, 1–2 days late) are estimated live: `creditLive` (regime.js) = `credit_live` (regime.py)
  moves FRED's last value by HYG / LQD vs IEF since that date (needs `credit_check.fund_closes`, saved by market-fear).
- Never clear a fetch timeout before reading the body (`clearTimeout` then `await r.text()` hung the daily job for 30 min).
- The page only uses the CDN/relay hosts it already uses; no new external hosts without checking CSP/CORS.
- Search engines (11 Dec 2026): index.html, today.html and history.html carry `<meta name="robots" content="noindex, nofollow, noarchive">`; a new page
  needs it too. A robots.txt here would do nothing (a project site's robots.txt would have to sit at wassim96-dot.github.io/robots.txt).
- JS `toFixed` and Python `format` round an exact half differently (-0.125 → -0.13 vs -0.12); real data almost never
  hits it, test inputs must avoid it.
