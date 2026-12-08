# Young Investor

**2270 Financial Modeling · Nova SBE · Group CI**
Vincenzo Bove, Matilde Cigliano, Natan Karol Rubin, Giada Nascimbeni, Raphaël Reuter, Cosmina Serban

An interactive version of the group's investment strategy: a long-term portfolio in euros for European
investors aged 20 to 30, backtested from February 2012 to December 2025 against 100% MSCI World.
You can change the main assumptions and see at once how the performance compares with the benchmark.

- **App:** https://young-investor.streamlit.app
- **Repository:** https://github.com/strykers7988/young-investor
- **Notebook:** `2270_FM_Group_CI_Notebook.ipynb` (submitted separately)

## What the app shows

| Page | Content |
|---|---|
| Briefing | The strategy, the three choices behind it, every month of the backtest, a risk-profile picker, the four funds, the method step by step, the results and reading notes |
| Monitor | The live backtest: change the assumptions and the KPIs, the growth and drawdown charts, the performance table and the comparisons update immediately; download the analysis as a PDF |
| Check against notebook | The app's results at the prospectus assumptions compared with the numbers printed by the notebook (28 checks) |

Assumptions you can change in the monitor:

- **Weights** of the four funds (they must add up to 100%), or one of five risk profiles
- **Rebalancing**: monthly, quarterly, annual or never
- **Transaction cost**, in basis points of the amount traded (0–100 bps)
- **Currency**: results in EUR or in USD
- **Period**: any window between February 2012 and December 2025 (at least 24 months)

**Reset** returns to the prospectus assumptions: 60% URTH, 15% EEM, 15% EUNH.DE, 10% GLD, quarterly
rebalancing, 10 bps, EUR, full period. With these assumptions every figure equals the notebook's:

| | Strategy (net) | Benchmark |
|---|---|---|
| Annualized return | 9.62% | 12.85% |
| Annualized volatility | 9.83% | 13.13% |
| Sharpe ratio | 0.93 | 0.94 |
| Beta | 0.72 | 1.00 |
| Alpha (per year) | 0.20% | – |
| Information ratio | −0.73 | – |
| Maximum drawdown | 15.31% | 20.27% |
| Final value of 1 EUR | 3.55 | 5.26 |

Alpha and the information ratio are measured relative to the benchmark, so for the benchmark itself they are
shown as “–”: alpha is zero by construction and the information ratio would divide by a tracking error of zero.

## Run it locally

Requires Python 3.9 or later and an internet connection (the data are downloaded when the app starts).

```bash
pip install -r requirements.txt
streamlit run app.py
```

The app opens at http://localhost:8501. The first load takes about 10 seconds while the data are downloaded.

## Data

| Series | Source | Use |
|---|---|---|
| URTH, EEM, GLD (USD), EUNH.DE (EUR) | Yahoo Finance via `yfinance`, daily adjusted prices (`auto_adjust=True`) | Fund returns, last price of each month |
| EUR/USD (`EURUSD=X`) | Yahoo Finance | Converts the dollar funds into euros (and the euro fund into dollars for the USD view) |
| ECB deposit facility rate | ECB Data Portal, series `FM.D.U2.EUR.4F.KR.DFR.LEV` | Risk-free rate: rate at the end of the previous month / 100 / 12 |

Sample: daily prices from January 2012 to 31 December 2025, giving 167 monthly returns (February 2012 to December 2025).
`data_source.py` downloads the data with the notebook's own code (Sections 1–3) each time the app starts.
Yahoo Finance often limits requests from shared cloud servers ("Too Many Requests") and then returns empty or
incomplete tables, so the download is retried and checked. If it still fails, the app uses
`data/data_snapshot.json`: the same data, from the same sources, prices to 31 December 2025, so every figure
is unchanged (the check page still shows 28 of 28 matches).

Source: Yahoo Finance, ECB; own calculations.

## Method

The backtest is a line-by-line translation of the notebook's `backtest`, `cumulative`, `drawdown` and
`performance` functions into JavaScript (`site/strategy.js`), so it runs in the browser and updates at once.

Monthly portfolio return and weight drift:

$$R_{p,t} = \sum_i w_{i,t} R_{i,t} \qquad w^{end}_{i,t} = \frac{w_{i,t}(1+R_{i,t})}{1+R_{p,t}}$$

On each rebalancing date the weights return to target; the trade is costed on the turnover:

$$TO_t = \sum_i \left| w^{target}_i - w^{end}_{i,t}\right| \qquad tc_t = TO_t \times c \qquad R^{net}_{p,t} = (1+R_{p,t})(1-tc_t)-1$$

Performance measures, on monthly data (course formula sheet):

| Measure | Formula |
|---|---|
| Annualized return | $\overline{R} \times 12$ |
| Annualized volatility | $\sigma(R)\sqrt{12}$ |
| Sharpe ratio | $\dfrac{E(R-R_f)}{\sigma(R-R_f)}\sqrt{12}$ |
| Beta (not annualized) | $\dfrac{cov(R-R_f,\ R_b-R_f)}{var(R_b-R_f)}$ |
| Alpha | $\left[E(R-R_f)-\beta\,E(R_b-R_f)\right]\times 12$ |
| Information ratio | $\dfrac{E(R-R_b)}{\sigma(R-R_b)}\sqrt{12}$ |
| Drawdown | $\dfrac{HWM_t - V_t}{HWM_t}$, with $V_t=\prod_{s\le t}(1+R_s)$, $V_0=1$ |

The benchmark is 100% URTH held without trading and without costs. The cost of the first purchase is ignored.
Standard deviations are sample standard deviations (ddof = 1), as in pandas.

## Repository structure

```
app.py              Streamlit app: downloads the data, then serves the three pages of the site
data_source.py      The notebook's data code (Sections 1-3): Yahoo Finance prices, EUR/USD, ECB rate
data/data_snapshot.json   Stored copy of the same data, used only if the download fails
requirements.txt    Pinned Python packages
site/
  index.html        Briefing page          briefing.css, briefing.js
  monitor.html      Live monitor           style.css, site.js
  test.html         Check against the notebook
  strategy.js       The notebook's backtest, translated line by line
  footer.css        Shared footer with the disclaimers
  fonts.css, assets/fonts/   EB Garamond (SIL Open Font License)
.streamlit/config.toml       Streamlit theme
```

## Important information

This is an educational project for the course 2270 Financial Modeling at Nova SBE and **not investment advice**.
All results come from a backtest on past prices, not from real trading; past performance is not a reliable
indicator of future results. Transaction costs are simplified (taxes, bid-ask spreads and the first purchase
are not included), three of the four funds are priced in US dollars and carry currency risk for a euro investor,
and third-party data may contain errors.
