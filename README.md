# StockGlass

A free, rule-based stock screen that runs in your browser. Type a ticker and StockGlass reads the stock from public data:

- **Decision file (stocks):** checks the data, then safety (6 tests), business quality (6 facts), the price range that would return the 10-year government yield of the currency plus 3 to 5 points a year, and the largest position that keeps a severe case within a set loss. The result is one of seven plain states, and "Cannot conclude" is one of them. Not proven to predict returns: a [forward test](docs/forward-test.md) follows it since 22/12/2026. Method and limits: [docs/decision-file.md](docs/decision-file.md).
- **0–10 scores,** the second method (and the only one for ETFs and coins):
  - **Long-term score (1–3 years):** is this a good business at a sensible price? It covers growth, profitability, financial health, valuation, quality, dividend, technicals and market data.
  - **Trend strength (now, not a forecast):** technicals only since 25/12/2026. Mark Minervini's full check is shown beside it and no longer counts, because it repeated the same trend. In our 2012–2026 backtest neither predicted returns.
- **Both methods together** (since 26/12/2026): the decision file passes when the price is below or inside its range, the long-term score from 7.5 with a full score; a stock that is not safe or of low quality never passes. The two are never averaged. The watchlist, the history, Discovery (★★ both, ★ one) and the weekly review all use this reading. Neither method is proven to predict returns.
- **Market backdrop:** fear (VIX phase, variance risk premium), credit spreads, index trend, interest rates and inflation. This is context only and never part of a score.

Every title, row and line can be tapped for a plain explanation of the measure and its levels.

Rule-based screen on public data, not investment advice.

## Pages

| Page | What it shows |
|---|---|
| `index.html` | The full screen for one stock, ETF, index or coin (`index.html?s=MSFT`). |
| `today.html` | The daily Minervini check of the watchlist (`watchlist.txt`): who meets the template and what changed. |
| `history.html` | Past weekly watchlist runs on both methods: states, ranges, scores and how they moved. |

The site is static (GitHub Pages, no build step). Quotes come from Yahoo Finance through public relays; crypto on-chain data and exchange flows from Coin Metrics Community, stablecoin supply from DefiLlama; statements from SEC EDGAR (a copy saved daily from SEC's bulk file) and, for European watchlist companies, their ESEF annual reports (filings.xbrl.org); credit spreads from FRED (ICE BofA); rates from the US Treasury; inflation from BLS and BEA.

### Data sources and terms

This is a personal, non-commercial project. The data in `data/` is fetched from these sources and stays theirs:

- **FRED**: this product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis ([terms](https://fred.stlouisfed.org/docs/api/terms_of_use.html)). The ICE BofA spread series are © ICE Data Indices; third-party series may be used beyond personal use only with their owner's permission.
- **Yahoo Finance**: prices and fundamentals for personal use; not an official API.
- **Coin Metrics Community**: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), credited on the page.
- **DefiLlama** (stablecoin supply), **OKX** (funding rates), **alternative.me** (Crypto Fear & Greed, credited next to the data): under each site's terms.
- **US Treasury, BLS, BEA, SEC EDGAR** (company statements in `data/sec/` and `data/edgar/`): US government data (public domain).
- **Companies’ own reports**, for listings without a free data source: figures read by hand into `data/reports/`, each with its document and date.
- **ESEF annual reports** via [filings.xbrl.org](https://filings.xbrl.org/) (XBRL International; "at present no restrictions on the ways that the data can be used"), in `data/esef/`.
- **ECB Data Portal** (euro area rates, inflation, CISS stress index): source: ECB statistics.
- **Cboe** (VIX and VIX3M daily history): Cboe Global Markets' published index files, under Cboe's terms.
- **Font**: Inter, self-hosted in `fonts/` (SIL Open Font License 1.1); the pages make no request to Google Fonts.

The pages ask search engines not to list them (noindex) and only data the pages need is saved; each source is credited on the page that shows it.

Rule-based screen, not investment advice.

## Scheduled jobs (GitHub Actions)

| Job | When (Paris time, GitHub often starts late) | What it saves |
|---|---|---|
| Market fear | weekdays after the US close, with backups | `data/market.json`, `data/market-history.json`, then `data/regime.json` (rates, inflation) |
| Daily Minervini | when Market fear finishes, plus one backup | `data/daily/` |
| Crypto data | daily | `data/crypto.json`, `data/crypto-history.json` |
| Weekly watchlist | Friday after the close, Saturday backup | `data/runs/`, `data/latest.json` |
| SEC statements | Tuesday to Saturday morning (and after a "Watchlist: add") | `data/edgar/` (SEC figures the page reads, watchlist + S&P 500/400, from SEC's nightly bulk file), `data/sec/` (watchlist statements for the stock-verdict skill) |
| ESEF statements | Sunday morning | `data/esef/` (annual IFRS figures of European watchlist companies from their ESEF reports) |
| Source check | Monday morning, or by hand | `data/probe.json` + run summary: which sources answer a GitHub runner |
| Clean up merged branches | by hand, and on the 1st of each month | deletes branches already merged into main |

Alerts reach the phone as GitHub issues (no e-mail): a fear-phase change, a stock that starts or stops meeting the Minervini template, or a job that failed. A new alert closes the previous open one of the same kind. Any job can also be started by hand from the Actions tab ("Run workflow").

## Working on it

```bash
node tests/run.mjs                          # offline tests, about 15 s (also run on every pull request)
node tests/run.mjs --skill ../stock-verdict # also checks the copies shared with the stock-verdict skill
python3 -m http.server 8765                 # then open http://localhost:8765/index.html?s=MSFT
```

Changes go through a branch and a pull request; `main` is merged by the owner. The scoring rules are shared with the `stock-verdict` skill and must stay identical: see [CLAUDE.md](CLAUDE.md) for the architecture, the list of shared copies and the known pitfalls.
