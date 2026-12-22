# StockGlass

Static GitHub Pages site (no build step) plus GitHub Actions jobs that save market data to `data/`. Companion of the
`stock-verdict` skill: the same scoring rules run in the browser here and in Python there.

## Owner rules
- Never commit to `main`: branch, push, open a PR (`gh api repos/wassim96-dot/stockglass/pulls ...`); the owner merges.
  If a PR was already merged, start a new branch from `origin/main` and cherry-pick.
- Phone alerts only (GitHub issues opened by the jobs → mobile app). No e-mail notifications.
- Labels never turn into buy/sell advice; pages end with "rule-based screen, not investment advice".

## Decision file v5 (22 Dec 2026): read `docs/decision-file.md` before touching a rule
The main reading of a stock is a state, not a score: data → sector route → safety → quality → price range at the required return → size.
- Engine `decision.js` (`window.SGDecision`) = `scripts/decision.py`; routes `data/sector-routes.json`. Page: `decInput()` builds the input from
  `S`, `decide_()`, `decisionCard()` in `#decw`, `decSnap()` = what a run keeps (`decision` in `data/runs/*.json`, and in the skill's record).
- The 0–10 scores (engine `2026-12-22 v4 repaired`) are kept folded in `#oldw` for comparison and for the forward test. Price check withdrawn.
- Changing any rule or threshold needs a new engine string: the forward test is frozen on `2026-12-22 v5 decision file`.
- Discovery: a star = state `below` or `in_range`; near miss = at most 15% above the range. Its score threshold is gone.
- Weekly review and history page: runs before v5 are kept but their scores are not compared with v5 runs.
- Weekly review layout (22 Dec 2026, owner's pick): counts per state, what changed, the owner's stocks, close to a range limit (≤ 5%), then one folded
  group per state with one line per ticker (`line()`: name + detail · price · 1 week, same columns everywhere) that opens its analysis (`mcard`).
  `--owned` lists the owner's tickers on the command line only: holdings are private and this repository is public, never save them here.
- `sec-statements.yml` / `esef-statements.yml` also start on a push to main that changes their script, and rebuild every file when the saved
  format is older (`sg_v` 4, `PARSER_V` 4). `data/edgar/gaps.json` lists what each company does not tag, and `securities_lost` when its short-term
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
python3 scripts/forward_test.py log|report           # forward test: data/forward/log.json, report.json (docs/forward-test.md)
gh workflow run market-fear.yml --ref <branch>       # test a job on a branch (it commits data to that branch)
```
Jobs (cron in UTC; GitHub starts them 6–10 hours late, so each has backups and a once-per-period guard):
`market-fear.yml` (weekdays after the US close, then regime step), `crypto-data.yml` (daily), `daily-minervini.yml`
(starts when a scheduled or hand-started market-fear run finishes, via `workflow_run` + a job `if:`, plus one backup cron), `weekly-watchlist.yml` (Friday/Saturday), `index-pe.yml` (3rd and 17th of each month: index valuations), `sec-statements.yml` (Tue–Sat: SEC bulk file → `data/edgar/` + `data/sec/`; also started by a "Watchlist: add"), `esef-statements.yml` (Sunday: `data/esef/`), `probe.yml` (Monday or by hand: one request per source from a runner → `data/probe.json` + run summary), the weekly job also runs `forward_test.py` (log + report, offline, never blocks the save), `cleanup-branches.yml` (manual or monthly: deletes branches fully merged into main;
Claude Code sessions cannot delete branches or change repo settings).
Phase alerts go through `scripts/send-alerts.sh` (5 retries; never blocks the save; a new alert closes the older open
issue of the same kind, the title up to the first ":"; "Job failed" issues are closed by hand). A failed or timed-out job opens one
issue per job per day (`scripts/job-failed.sh`, last step `if: failure()`; only issues opened by github-actions count as "already reported"; script steps have their own `timeout-minutes`
so that step still runs). A push that fails 3 times fails the step. Optional secret `FRED_API_KEY` (free) → FRED's API.

## Architecture
- `index.html`: the whole app (single file): fetch quotes, compute indicators and the two scores (long-term; short-term setup =
  0.5 × Minervini full check + 0.5 × technicals, `setupScore`; fear, valuation and EPS surprise are context since 28 Nov 2026; Technicals out of the long-term score since 6 Dec 2026),
  page functions that collect the data (see "Page design A" below). `today.html`: daily Minervini page. `history.html`: watchlist history, same mini cards as the Watchlist Review (7 Dec 2026: search + sector filter, long-term/timing with weekly change, prices when added / last week / now with dd/mm/yyyy dates, "Full analysis" opens groups, context and the indicator table; sector names merged with `SECT`, same map as weekly_review.py).
- **Page design A (22 Dec 2026, owner's pick; `view.js` + `view.css`, byte-equal in the skill's `assets/`)**: index.html and the skill's verdict page only collect data; `view.js` (`window.SGView`)
  holds every text, colour and danger rule. A change of wording, colour or layout goes in view.js / view.css, then copy both to the skill.
  - Shapes: row `{n name, t one short line, v value, c colour, d date, k glossary key, x extra text behind ⓘ, h hollow, u link, w measured}` (built with `row()`); card `{id, t title, s subtitle, chip, c, head, rows,
    folds, tiles, html, note, shut}`; fold `{id, n, s, c, t, rows, html, note, op}`. `SGView.create(root, {ns, gloss, onLimit})` → `set([[id, side, card]…])`, `update(id, card)`, `toggleAll()`. Every card and fold has a +/− button; the
    viewer's choices stay in localStorage `sg_view_<ns>` (`shut` = closed at first). The weakest score group starts open.
  - Colours: `s` strong green ▲, `a` average amber ●, `w` weak red ▼, `d` danger purple ◆, `n` none; a hollow mark = shown, not in the score. Purple only for: a failed safety test, a losing severe case, and signs
    that came with bear markets, recessions or serious stress (listed in the comment at the top of view.js; tested in run.mjs).
  - index.html functions: `idCard` (price, 1D–1Y, 1-year range, 200-week average against the price), `decCard` (limits above the decision, six safety checks, quality, scenarios, what would change it), `nextCard`, `mktCard`, `btcCard`,
    `prevCard` (older scores, Minervini, Aurelion, gates), `scoresCard` + `scoreRows`, `aboutCard` (funds, coins), `srcCard`; `compose()` orders them, `render()` draws. The skill's twin is `assets/page.js`.
  - Text ≥ 13 px, contrast ≥ 4.5:1 in dark and light, one line per name at 390 px, no overflow from 320 px (tests check sizes, contrast, names and glossary keys). Every row has a date and an explanation.
- `regime.js`: shared module for both pages: `liveFear` (today's quotes on the saved history, same rules as
  market-fear.mjs), `fearAt`, `fearZone`/`creditZone` (history phrases), `creditLive`, `ratesRead`, `inflationRead`, `btcCycle`, `spxStats` (S&P 500 trend figures), and `glossInit` / `foldInit` for the older pages.
- `scripts/lib/sane.mjs` (29 Nov 2026): plausibility checks before saving relay data: market-fear refuses a series that disagrees
  with the saved history (>2% of days off by >1%, VIX outside 5–150, S&P 500 ±25% in a day) and exits 1 (previous data kept,
  failure alert); daily-minervini keeps a price >60% from the previous day out of the alerts (`suspect`).
- Nasdaq statements (11 Dec 2026): `ndFinTask` / `parseNdFin` (index.html) read api.nasdaq.com/api/company/SYM/financials (4 fiscal years, thousands of dollars) → `S.ndf`; `merge()` puts them after SEC (SEC wins) and before Yahoo. Needed because SEC answers "Request Rate Threshold Exceeded" to Cloudflare and Vercel and Yahoo withholds revenue/EPS without a sign-in. 4 years: 5-year CAGRs stay empty. A year without EPS or weighted shares gets net income ÷ year-end shares (`epsC=2`).
- SEC files on the site (11 Dec 2026, replaces the Vercel SEC API and live SEC calls): `scripts/sec-bulk.mjs` (in `sec-statements.yml`) reads SEC's nightly
  `companyfacts.zip` (downloaded only when its Last-Modified changed; `force` input or a "Watchlist: add" downloads anyway) and writes `data/edgar/tickers.json`
  (ticker → CIK), `data/edgar/facts/CIK##########.json` (watchlist SEC filers + `data/universe/us.txt`; only the concepts in index.html's `SM`/`IM` lists, read
  from index.html at run time, plus own-namespace revenue, cover share count and RPO; annual forms, one point per period, 11 years; same shape as SEC's answer)
  and `data/edgar/sub/CIK##########.json` (watchlist filing lists, data.sec.gov submissions, 3 years). Files are rewritten only when their content changes.
  The page (`siteJSON` in index.html: `cikOf`, `secTask`, `filingTask`) reads these first, SEC live only as a fallback. `sec-statements.mjs` reads the same
  extracted files (`SEC_FACTS_DIR`) and skips a rewrite when only `updated` would change. The job alerts only when `data/edgar/index.json` facts are > 7 days old.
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
- Financial stress (11 Dec 2026, context only): market-regime.mjs adds `stress` to data/regime.json: `us` = FRED STLFSI4 (since 1993), `ea` = ECB CISS
  (`CISS/D.U2.Z0Z.4F.EC.SS_CIN.IDX`, since 1999); value, 4-week change, rank against the whole history (`pct`). Page: "Financial stress" section of the Market
  backdrop (glossary `fin_stress`, `stlfsi`, `ciss`; the skill's glossary copy needs the same keys).
- SEC API (11 Dec 2026, OFF since the same day: `SEC_API=""` in index.html; the Vercel project can be deleted): `sec-api/api/sec.js`, a Vercel function (project `stockglass-sec`, root directory `sec-api`, redeploys itself on merges that touch `sec-api/`; `vercel.json` skips the rest) that answers only SEC's company_tickers, companyfacts (annual forms + share count + RPO, 5 fields per point) and submissions files, with the SEC User-Agent and a CDN cache. `SEC_API` in index.html: `race()` tries it first for sec.gov, then the relays. Not a general relay (Vercel and Deno forbid proxies). SEC refuses Cloudflare and Vercel alike (403 "Request Rate Threshold Exceeded", shared cloud addresses; tested 11 Dec); the page then falls back.
- Relay SEC (11 Dec 2026): sec.gov hosts get the job's "name + e-mail" User-Agent (`SEC_UA`, GitHub no-reply), else SEC answers 403; Yahoo fundamentals-timeseries also gets the crumb.
- Relay v2 (10 Dec 2026): `relay/worker.js` adds Yahoo's cookie + crumb to quoteSummary/quote calls (renewed on 401), a browser User-Agent switched on 429, and an in-memory cache of status-200 answers only (`x-relay-cache: hit|miss`). The owner pastes it into the Cloudflare editor; nothing deploys it automatically. `yAnalystTask` (index.html) calls quoteSummary (earningsTrend, earningsHistory, calendarEvents, financialData) through the own relay only: consensus EPS, 90-day revisions ("What analysts expect"), mean target, last two EPS surprises, next earnings date and forward P/E — for European listings, and for US stocks only where Nasdaq left a gap.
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
- today.html and history.html still use the older layout: `regime.js` `foldInit` (cards fold to their title, storage ns `today2`), `glossInit` (tap-to-explain popover, `tint()` value colours, `.gx` hidden details), 12.5 px tags ·
  13 notes · 15 rows · 17 titles. index.html and the skill no longer use them (22 Dec 2026).
- Recession watch (22 Dec 2026, context only): market-regime.mjs adds `recession` to data/regime.json: `t10y3m` (Treasury 10-year minus 3-month, FRED as fallback), `sahm` (FRED SAHMREALTIME, else computed from the BLS unemployment
  rate by `scripts/lib/recession.mjs` `sahmFrom`; October 2025 was never collected, so one missing past month is accepted), `prob` (FRED RECPROUSM156N; when FRED refuses, the previous value with its own date, first value `FIRST_PROB`).
  view.js leaves out a figure that is too old (15 days for the curve, 150 days for the monthly ones). Glossary keys `t10y3m`, `sahm`, `recprob`.
- On-chain flows (29 Nov 2026, context only): crypto-data.mjs adds Coin Metrics FlowInExNtv / FlowOutExNtv / SplyExNtv and DefiLlama
  total stablecoin supply (`stables`, million USD, 4 years); `onchainFlows(A, stables, unit)` gives the "On-chain flows" lines in the BTC
  Cycle card (exchange net flow 7 days vs 3 years, coins on exchanges, stablecoin supply; ETH lines as "… · ETH"). Nansen positioning and
  cohort flows exist only in the skill (connector at run time). The job drops a trailing day that lacks MVRV (Coin Metrics publishes price first).
- SEC statements (4 Dec 2026, skill only): `scripts/sec-statements.mjs` (weekly `sec-statements.yml`) reads EDGAR XBRL companyfacts for
  watchlist SEC filers (`SEC_ALIAS` maps foreign symbols to US tickers) → `data/sec/<TICKER>.json` in Alpha Vantage field names +
  `data/sec/index.json`; the skill reads them with `sec_statements.py` / `build_input.py --sec`. SEC wants a "name + e-mail"
  User-Agent (optional secret `SEC_UA`; default uses the GitHub no-reply address) and refuses some GitHub runner IPs ("Request Rate
  Threshold Exceeded"): a refused run keeps the previous files.
- Watchlist chip (4 Dec 2026): "+ Watchlist" / "− Watchlist" in the header (`wlChip`, index.html) opens a pre-filled issue
  "Watchlist: add|remove SYM"; `watchlist-edit.yml` (issues opened by the repo owner only, title passed through env) runs
  `scripts/watchlist-edit.mjs` (strict symbol pattern; adds under "# --- Added from the page ---", removes the symbol's line),
  commits watchlist.txt, comments and closes the issue. No token in the page.
- Aurelion card (4 Dec 2026, context only, not scored): `aurelionCheck` (rules, `AU_FX`/`AU_FIN`/`AU_CYC`) + `aurelionCard` in index.html,
  mounted in `#aucw` right after the two score cards; inputs `S.auIn` (fundamentals pass) + Minervini (`S.tt`). 7 checks (funds itself,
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
| `creditRead` (credit window) | `today.html`, `scripts/weekly_review.py` (`credit_read`); index.html and the skill read the same rules from `view.js` |
| fear / zones / rates / inflation / BTC cycle / on-chain flows (`onchainFlows`) / S&P 500 trend (`spxStats`) | `regime.js` ↔ `scripts/regime.py` (copy of skill `scripts/regime.py`) |
| page look, texts, colours, danger rules | `view.js`, `view.css` = skill `assets/view.js`, `assets/view.css` (byte-equal) |
| glossary | `data/glossary.json` = skill `assets/glossary.json` |
| weights (`WI_S`, `LW_S`), scoring bands | `index.html` ↔ skill `scripts/score.py` (`WI`, `LENS`) |
| short-term setup score (`setupScore`, `SETUP_W`, labels `TM_T_S`/`TM_T_F`) | `index.html` ↔ skill `scripts/score.py` (`setup_score`, `TM_TIERS`/`TM_TIERS_ETF`; rounding = JS `Math.round`) |
| Long-term volatility (`ltVol`, `LV_W`, `LV_ABS`, `LV_REL`) | `index.html` ↔ skill `scripts/ltvol.py` (`lt_vol`); fixtures in `lvFixtures()` |
| Aurelion card rules (`aurelionCheck`, `AU_FX`, `AU_FIN`, `AU_CYC`) | `index.html` ↔ skill `scripts/score.py` (`aurelion_check`); fixtures in `auFixtures()` |
| RSI context line under RSI 14 (`rsiSeries`, `rsiNote`: weekly RSI 14 + 14-day path) | `index.html` ↔ skill `scripts/score.py` (`rsi_series`, `rsi_note`); fixtures in `rsiFixtures()` |
| Weekly Bollinger context line under Bollinger %B (`bollNote`: weekly %B, 20-week band ±2σ, not scored) | `index.html` ↔ skill `scripts/score.py` (`boll_note`); fixtures in `rsiFixtures()` |
| Bar windows (`barWin`: 12-1 momentum, 1-month return, 1-year volatility) and weekly beta (`weeklyBeta`) | `index.html` ↔ skill `scripts/score.py` (`bar_windows`, `weekly_beta`); fixtures in `barFixtures()`, `betaFixtures()` |
| Coverage gate (`GATE`, `gateCore`) | `index.html` ↔ skill `scripts/score.py` (`GATE`, `gate_core`); fixtures in `gateFixtures()` |
| Periods and Piotroski (`spanCagr`, `yoyGrowth`, `piotroskiF`) | `index.html` ↔ skill `scripts/score.py` (`span_cagr`, `yoy_growth`, `piotroski_f`); fixtures in `periodFixtures()`, `piotroskiFixtures()` |
| ROIC (`roicCore`) | `index.html` ↔ skill `scripts/score.py` (`roic_core`); fixtures in `roicFixtures()` |
| Position size from the stop (`stopGuide`), bank/insurer/lender routing (`finKindCore`, `NOT_FIN_RX`), top long-term label guard (`ltTierPick`, `LT_STRONG_VAL`), forward EPS (`fwdEps`) | `index.html` ↔ skill `scripts/score.py` (`stop_guide`, `fin_kind_core`, `lt_tier_pick`, `fwd_eps`); fixtures in `auditFixtures()` |
| 200-week average context line (`w200Core`, `W200_SC`; weight 0) | `index.html` ↔ skill `scripts/score.py` (`w200_core`); fixtures in `auditFixtures()` (synthetic + saved bars) |
| Decision file (`decide`, `splitBasis`, `shareBasis`, `ttm`, `route`…) | `decision.js` ↔ `scripts/decision.py` = skill `scripts/decision.py` (byte-equal); fixtures in `decisionFixtures()` |
| Sector routes | `data/sector-routes.json` = skill `assets/sector-routes.json` (byte-equal) |
| Decision card rows and words (`decisionCard`, `DEC_CHIP`), run record (`decSnap`) | `index.html` ↔ skill `scripts/decision_card.py`, `score.py decision_record` |
| Minervini v2 | `index.html` between `/* @tt-begin` and `/* @tt-end */`; reused by `daily-minervini.mjs` |

`tests/check-copies.mjs` runs every copy on the same inputs (saved data + values on both sides of each threshold) and must
show no difference; `tests/run.mjs` also replays the nightly job (`build()` on the saved history: every phase and bear
state since 2009) and the live page (`liveFear` on the last 60 days). Two differences are by design and documented in the
checker: `WI_S.surprise` keeps a timing weight the skill moves to its third score (unused since 28 Nov 2026: the mkt group is not in `TIMING_S`); the page
names the 200-day indicator `e200`, the skill `s200`. A new rule copy → add its inputs to `fixtures()`.

## Gotchas
- Backtests (`docs/backtest-timing.md`; code and data on branch `backtest-timing`, never merge or delete): no score predicted 2–12 week returns in 2012–2026; the setup
  score is shown as trend quality (smaller dips), never as a forecast. Minervini's full check also differs slightly by data: the
  page uses daily bars for the RS line and the sector ETF, the skill weekly bars.
- Yahoo refuses GitHub's servers and browsers' CORS: always go through the relays (`race`/`yCh` in index.html; jina,
  allorigins, codetabs, corsproxy in the scripts).
- FRED (credit spreads, CCC) often times out or refuses from GitHub (jina 401, codetabs 522, allorigins 403/500): one
  pass per run through `lib/net.mjs`, last good value kept up to 5 days (`stale: true`). Rates come from home.treasury.gov CSV; inflation from the BLS API, then
  DBnomics (BEA PCE), FRED last. The FRED ICE series now only keep 3 years.
- SEC concepts (11 Dec 2026, `ser()` in index.html): per period the first concept of the list that has it wins (union), not the first concept with any data; revenue also tries the company's own namespace (`OWN_REV`, as in sec-statements.mjs). Before, a concept used only in old reports emptied every recent year (Fox: revenue, margins, growth, P/S).
- EPS fallback (10 Dec 2026, `merge()` in index.html): SEC EPS tags Diluted → BasicAndDiluted → Basic; a year still without EPS gets net income ÷ diluted weighted shares (`dsh`), flagged `epsC` (P/E shows "EPS computed"). ROIC: debt + equity − cash ≤ 0 → operating capital (assets − cash − current liabilities); both ≤ 0 with operating profit > 0 → "n/m (neg. capital)", not scored.
- ADR ratio (11 Dec 2026, index.html fundamentals): a foreign filer's EPS is per ordinary share, the US quote per ADR (Genmab showed P/E 3.6× for ~36×).
  With Nasdaq's market value, k = (mcap ÷ net income) ÷ (price ÷ EPS); outside 0.55–1.8 the EPS is divided by k (`S.adrK`, note on the P/E line).
- No invented numbers (11 Dec 2026, audit PR 1 of 14; same in the skill): a missing input stays missing, never 0, an older year, a default or a model. ROIC needs debt + equity + cash and a reported tax rate (tax ÷ pretax, no 25%); EV needs debt and cash; quick ratio needs inventory; negative equity → ROE "n/m"; dividend fallback = latest fiscal year only; momentum needs a measured volatility (no 30%); forward P/E = consensus only (no trailing EPS × growth); payout yield without issuance = "gross", shown, not scored; cost of capital needs a beta and `rfFor(cur)` (saved 10-year yield of the currency, ≤ 10 days: US Treasury for USD, AAA euro curve for EUR; else left out; ERP stays the dated Damodaran reference). Tests: run.mjs "No invented numbers"; skill hard cases 8–15.
- Formula checks (11 Dec 2026, audit PR 2 of 14; same in the skill): Beneish GMI = gross margin t−1 ÷ t (positive margins only); a flat price window leaves ADX/DI undefined and `rsiC` returns null for unchanged prices (the RSI context-line copy `rsiSeries` is unchanged); zero/negative P/E (also Nasdaq's) → "n/m"; net debt/EBITDA "n/m" when EBITDA ≤ 0, "net cash" scores only with operating profit > 0; no debt → interest cover "na"; interest cover and the ROIC tax rate use `same()` (trailing 12 months when both parts exist). Tests: run.mjs "Formula bugs"; skill hard cases 16–21.
- EPS and trailing 12 months (11 Dec 2026, audit PR 3 of 14; same in the skill): EPS = reported diluted, else net income ÷ diluted weighted shares (`epsC` 1), else ÷ year-end shares (`epsC` 2; skill `eps_basis` reported/weighted/shares_end); EPS growth and YoY compare one basis only. IFRS net income = attributable to owners first. `sec-statements.mjs` adds `dilutedEPS` / `dilutedAverageShares` (reported periods only: per-share and share counts are never year-to-date differences). Trailing 12 months = four consecutive quarters (80–100 days apart), every field on the same quarter ends, never older than the latest fiscal year; the skill keeps an odd quarterly operating income as reported (flagged, no pretax swap) and `--merge` drops stale trailing fields. Tests: run.mjs "EPS and trailing 12 months"; skill selftest build_input, hard cases 22–23.
- Coverage gate (11 Dec 2026, audit PR 4 of 14; same in the skill): the long-term score is null ("Insufficient data", reasons in `S.gate.reasons` / batch `long_term.withheld`) unless effective coverage ≥ 70% (Σ weight × coverage of groups ≥ 40%, over groups that apply: all-n/a groups such as bank leverage do not count), stocks have profitability, valuation and health each ≥ 50% observed, and ≥ 12 observed indicators carry long-term weight (funds 10, crypto 8, indices 8). Both score paths (`calc`, `calcFund`) go through `ltGate`. On the 4 Dec batch this withholds about 16 of 101 equities, mostly banks and insurers (their sector models are PR 11). The weekly review shows a "Data coverage" card (withheld count, most-missing scored indicators; review.json `coverage`). Tests: run.mjs "Coverage gate", check-copies gateCore; skill hard cases 24–25.
- Provisional scores (12 Dec 2026, same in the skill): below the full gate, a long-term score is still published as provisional when effective
  coverage ≥ 40%, profitability and valuation each ≥ `MIN_COV` and ≥ half the indicator minimum (`GATE.prov`, `provCore`; `gateCore` returns
  `level` full/provisional/none, `ok` = score published). Page: grey ring, label + "· provisional", "data X%" under each Score-by-group bar and in
  each group card footer (glossary `data_pct`); batch `long_term.provisional`, `why_provisional`, `group_data`. Weekly review lists provisional
  scores after full ones and never in "watch"; Discovery never alerts or stars them. Tests: run.mjs "Coverage gate"; skill hard case 45.
- Statements, providers and currency (11 Dec 2026, audit PRs 5–6 of 14; same rule in the skill's build_input.py): `merge()` builds each fiscal year with `stmtMerge`: per statement (income, balance sheet, cash flow, and the Yahoo-first debt / cash / interest / EBITDA group, `ST_G`/`ST_ORDER`) the first source with the anchor (revenue, assets, OCF) supplies the whole statement; another source fills a gap only when the anchors agree within 2% (share counts fill freely). Revenue, operating profit, net income, equity, OCF and capex more than 5% (and 1% of revenue) apart → left empty, listed in `S.conflicts` (Sources & method `#stsrc`, batch `conflicts`). Yahoo's statement currency (`S.yfCur`, from `currencyCode`) ≠ quote currency → converted at `fxTask`'s dated Yahoo `XXXYYY=X` close (`S.fx`), else Yahoo statements are left out (`S.curNote`). SEC facts are read in USD, Nasdaq tables are USD, ESEF only in the listing currency. The ADR ratio stays inferred from Nasdaq's market value (`S.adrK`). Skill only: historical mode drops undated / later scalar inputs (`input_dates`, `dropped_inputs`); `meta.statement_currency`/`fx`/`ads_ratio`. Tests: run.mjs "Statements: providers, conflicts, currency"; skill hard cases 26–31, selftest N05/N06.
- Periods and methods (11 Dec 2026, audit PRs 7–8 of 14; same in the skill): CAGRs come from fiscal year-end dates (`spanCagr`: base n years ± 1 month before, no missing year, ends 330–400 days apart; 5-year falls back to 4 years shown "(4y)"); YoY and asset growth need the year just before (`yoyGrowth`). `ltVol` needs 95% of each window (`LV_MIN3` 150, `LV_MIN1` 51) and takes dated weekly closes, joined by week (Monday key; `dIso` adds 12 h for the exchange time zone). Implied FCF growth uses the cost of equity (`ke`), not WACC. Piotroski = original nine tests (`piotroskiF`: beginning-of-year assets, long-term debt `ltd` ÷ average assets, shares not up), all nine or "x/9 tests" unscored; `ltd` comes from SEC (`LongTermDebtNoncurrent`), Nasdaq ("long-term debt", no longer deleted) and Yahoo (`LongTermDebt`), and sits in the balance-sheet group of `stmtMerge`. A dividend derived from the statements is marked estimated; a payer at 0 reads "0% (suspended …)". Avoid apostrophes in comments inside copied functions: `extract()` in check-copies treats them as quotes. Tests: run.mjs "Periods and methods", check-copies spanCagr/yoyGrowth/piotroskiF + dated ltVol; skill hard cases 32–35, selftest M16/N14.
- Weights, confidence, financials (12 Dec 2026, audit PRs 9–11 of 14; same in the skill): one earnings multiple (`pe` and `peFwd` both 0.625 in `WI_S`; when both are observed `pe` gets weight 0 for that stock); valuation stress off (`VAL_K=0`, code path kept for the validation study); `dilut` in Quality and `LW_S.mkt` 0 (market group = context only); data confidence uses `gscore(k,j,true)` (indicators flagged `est:1` — EPS from year-end shares, ADR-adjusted EPS, dividends derived from statements — count as missing) while the gate keeps them; banks, insurers (`S.isFin`) and REITs (`S.isReit`) get no generic long-term score (`GATE.sector`, label "Not scored (sector model)", batch label the same, weekly review lists them); `roicCore` is the one ROIC definition (copy-checked). Prices (M18): `adjOrRaw` keeps one basis per series (adjusted for every bar, else raw with `adj:false`; volatility rows say "unadjusted prices"); daily momentum and RS are labelled price returns. The weekly review reports scored indicators with rank correlation above 0.8 (review.json `coverage.correlated`). Process (N12): a formula change lands in both engines and in a copy-checked function or a parity fixture in the same PR. Tests: run.mjs "Weights, confidence, financials", check-copies roicCore + gateCore sector kinds; skill hard cases 36–40 (36 = hand-calculated company).
- ETF units, cyclicals, ages, docs (12 Dec 2026, audit PRs 12–14 of 14; same in the skill): the fund-size row says it is Yahoo's fund total (currency as reported; the skill scores fund-level AUM in the quote currency only, `etf.aum_scope`/`aum_currency`/`aum_fx`); `sharpe` is a "Sharpe proxy" (fixed reference cash rate per currency in `CASH`, none → left out, no 3% default); `CYC_RX` cyclicals get "P/E on n-year average earnings" and "peak-cycle risk" (latest > 1.5× the average) on the P/E line, scores unchanged; `freshSpreads` hides credit spreads older than `SPREAD_MAX_DAYS` (7) and says so, `credWhen` adds "N days old" from 3 days; Score by group shows effective weights (`EW`: lens weight × coverage, sums to 100%) and drops zero-weight groups for stocks; downside volatility = semideviation over all weeks. docs/backtest-timing.md states its survivorship bias (M20). Skill: historical rows need `filed` (no 90-day lag, M11), methodology weight table generated by `scripts/weights_table.py` (selftest checks it, m01), US sector fund for a non-USD listing noted (N18). Tests: run.mjs "ETF, cyclicals, ages, weights"; skill hard cases 41–44, selftest m01.
- Data supply (12 Dec 2026): (1) `yAnalystTask` asks quoteSummary directly in the weekly run (`DIRECT`; run-watchlist.mjs adds Yahoo's crumb
  on the runner, as for fund data), then the own relay (the 12 Dec run had 0/129 forward P/E: the relay got no consensus). (2) No Nasdaq
  `ForwardPE1Yr` → forward P/E = price ÷ consensus EPS (`S.est`) of the first fiscal year after the latest reported one. (3) `stmtMerge`: a
  conflict between a filing (`FILING`: SEC, ESEF) and a vendor keeps the filing figure (conflict listed, `kept`); vendor vs vendor stays
  empty (same in the skill's build_input.py, `--drop-conflicts`). (4) ESEF parser 2 (`PARSER_V`): cash, borrowings → debt (total, else
  current + non-current, never one part), long-term debt, interest expense; filings read by parser 1 are read again once.
- Fresh figures and dates (12 Dec 2026, same in the skill): half-year reporters get trailing 12 months = latest fiscal year + current
  half − the same half a year earlier (`merge()` in index.html, `T.basis` "half-years"; skill `build_input.py` `half_ttm`, `--half` release
  file): periods must line up (fiscal year 175–190 days after the earlier half, halves 355–375 days apart), the vendor's two halves must add
  up to the year (±2%), revenue plausible. Every group score shows when it was measured (`grpTime`/`GRP_T` → Score by group bar, group card
  footer, batch `group_dates`; skill `group_dates`). Every date reads dd/mm/yyyy (`DMY`/`DMYT` in index.html, `dW`/`tW` today.html, `fmtD`
  history.html, `fd` weekly_review.py, skill `dmy`); copied functions (`creditRead`/`credit_read`, `merge`) format dates inline because the
  copy checker runs them alone. Tests: run.mjs "Half-years and dates"; skill selftest half-years, hard case 46.
- One date per ratio, one price (18 Dec 2026, audit of 16 Dec P01/P02/P17; same in the skill, methodology §5w): the Yahoo quarterly balance
  sheet keeps only fields of its newest date (`B.end`); `bal()` in index.html gives net debt, EV, debt/equity, current/quick and P/B all
  parts from `B` when it is newer than the fiscal year and complete for that ratio, else all from the fiscal year (returns on capital
  stay on the fiscal year). P/E = price ÷ EPS first (`peOwn`), Nasdaq P/E only as fallback; Nasdaq market value vs shares × price and
  Nasdaq P/E vs our P/E are cross-checks in `S.qWarn` (Sources & method). Consumer and specialty lenders (`LENDER_RX`, `LENDERS`
  symbol list: Yahoo files them under "Credit Services" with Visa/Mastercard) get `GATE.sector.lender` ("Not scored (sector model)").
  Health group date adds "balance sheet dd/mm/yyyy". Batch rows carry `engine` ("2026-12-18 period-aware"). Python copies round like
  JS `Math.round` (`_jround` in regime.py: 42.5 → 43). Tests: run.mjs "Half-years and dates" (balance, P/E, lenders), check-copies gateCore lender.
- Average capital and labels (18 Dec 2026, audit PR B; same in the skill, methodology §5x): ROE, ROIC (`roicCore` on averaged parts) and gross
  profit/assets use `avgCap` (index.html): the balance sheets nearest the start and end of the profit's period (trailing 12 months `T.end` or the
  fiscal year), within 100 days, averaged; else ending capital, said on the row. A setup score without the Minervini check reads "· technicals
  only" (batch `timing.technicals_only`). Batch `engine` "2026-12-18 period-aware v2". Skill only: year-to-date quarterly cash flows give no
  trailing FCF; a consensus over 30 days old is shown, not scored (the page fetches its consensus live). Tests: run.mjs avgCap, technicals only.
- Saved data for the skill (12 Dec 2026): the weekly batch exports per stock `batchFiles()` (index.html: ~320 daily bars with the exchange
  trading day from `S.gmtOff`, weekly closes `S.wk`, sector fund `S.secWk`, analyst snapshot from `S.est`/`S.nd`/`S.rev`/`S.surp`/`S.nextEarn`)
  and weekly SPY/^STOXX/^GSPTSE; `scripts/lib/save-files.mjs` (`saveFiles`, called by run-watchlist.mjs, not for Discovery) writes
  `data/bars/<SYM>.json` + `index.json` (funds, benchmarks; "^" → "_") and `data/analyst/<SYM>.json` (latest + one `history` row per run);
  a stock with < 60 daily and < 53 weekly bars keeps its previous file. The skill reads them with `sg_bars.py` / `sg_analyst.py`.
  ESEF: names the filings list does not match go to GLEIF (`gleifCandidates`, api.gleif.org fuzzy name search); a candidate LEI is
  accepted only when it files at filings.xbrl.org (`pickByLei`). Tests: run.mjs "Saved price history and analyst snapshot", ESEF GLEIF.
- Indicator audit (18 Dec 2026, V / AIR.PA / CIBR; same in the skill where it applies): market value = shares × our price (`S.mcapSrc`; Nasdaq's
  value only for ADRs or when it is > 10% higher = other share classes; 2–10% gaps listed in `S.qWarn`); sector fund text = Yahoo's sector and
  industry first (`secTxt`, `SECTOR_FIX` for V/MA/PYPL/AXP; Nasdaq filed Visa under Consumer Discretionary → XLY), real estate and utilities
  matched before industrials and energy; EPS from share counts = net income ÷ average of opening and closing shares (`epsAvg`; skill
  `eps_basis` "shares_avg"); gross profit = GrossProfit, else revenue − cost of revenue from the filing (`SM.cor`, ESEF `CostOfSales`,
  sec-statements `costOfRevenue`); a SEC copy with neither (`noGross`, copies with `sg_v` ≥ 2) is never filled with a vendor's gross; no gross
  → gross profit/assets row = operating profit / assets with its own bands (as the skill); beta = `weeklyBeta` (2 years of weekly returns,
  same in the skill; the old 5-day steps gave Visa 0.20), Nasdaq beta only without it, the same beta feeds the cost of capital; momentum,
  1-month return and volatility = `barWin` (bars, not calendar days); raise streak "≥ n y (data limit)"; weekly series keep one point per
  Monday-based week (`wkDedupe`: Yahoo added the latest quote as a second point in 162 of 169 saved files). ESEF parser 3 lists look-alike
  concepts of empty fields of the newest filing in `data/esef/index.json` `gaps` (Airbus tags operating profit, capex and debt its own way;
  filings.xbrl.org is not reachable from Claude sessions). Tests: run.mjs "Indicator audit 18 Dec 2026", check-copies barWin/weeklyBeta.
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
- Credit spreads (FRED, end of day, 1–2 days late) are estimated live: `creditLive` (regime.js) = `credit_live` (regime.py)
  moves FRED's last value by HYG / LQD vs IEF since that date (needs `credit_check.fund_closes`, saved by market-fear).
- Never clear a fetch timeout before reading the body (`clearTimeout` then `await r.text()` hung the daily job for 30 min).
- The page only uses the CDN/relay hosts it already uses; no new external hosts without checking CSP/CORS.
- Search engines (11 Dec 2026): index.html, today.html and history.html carry `<meta name="robots" content="noindex, nofollow, noarchive">`; a new page
  needs it too. A robots.txt here would do nothing (a project site's robots.txt would have to sit at wassim96-dot.github.io/robots.txt).
- JS `toFixed` and Python `format` round an exact half differently (-0.125 → -0.13 vs -0.12); real data almost never
  hits it, test inputs must avoid it.
