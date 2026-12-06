# Reproducible backtest example

One documented run of the backtester, with everything needed to repeat it.

```
npm ci
npm run example:backtest
```

The run needs no API key and no network: the price data is committed in
`examples/data/SPY_1d_2022-01-03_2024-12-31.csv`. The command rewrites
`examples/results/spy-sma-20-50.json` (config, assumptions, metrics and every
trade) and prints the same numbers to the terminal. If the file changes after a
re-run, something in the engine changed.

## The run

| | |
|---|---|
| Symbol | SPY (SPDR S&P 500 ETF) |
| Bar interval | 1 day |
| Date range | 2022-01-03 to 2024-12-31 (753 bars) |
| Strategy id | `sma` (SMA 20 crosses SMA 50) |
| Strategy parameters | fast = 20, slow = 50 (defaults of `smaSignals`) |
| Initial capital | 10,000 |
| Position size | 10% of equity per trade |
| Commission | 0.1% of traded notional, on entry and on exit |
| Slippage | none modelled - the engine has no slippage parameter |
| Execution | signals act on the close of the bar that produces them; entry and exit both fill at that close |
| Shorting | a SELL signal opens a short, it is not just an exit |
| Stop loss / take profit | none |

## Data

Yahoo Finance daily bars for SPY, pulled from its public chart endpoint
(`https://query2.finance.yahoo.com/v8/finance/chart/SPY`, interval `1d`) on
2026-12-06, and stored as `date,open,high,low,close,volume`. Prices are
unadjusted for dividends; SPY had no splits in the window. The CSV's SHA-256 is
recorded in the results file, so a reader can confirm they are running on the
same bars.

## Results

Over the 753 bars the strategy made 15 trades and lost money:

| Metric | Value |
|---|---|
| Total return | -2.33% |
| Buy & hold return | +22.69% |
| Max drawdown | 3.88% |
| Trades | 15 (5 wins, 10 losses) |
| Win rate | 33.3% |
| Profit factor | 0.536 |
| Sharpe (rf = 0, daily returns x sqrt 252) | -0.474 |
| Final capital | 9,767.27 |

| # | Direction | Entry | Exit | P&L | P&L % | Bars |
|---|---|---|---|---|---|---|
| 1 | LONG | 2022-04-04 @ 456.80 | 2022-05-02 @ 414.48 | -93.55 | -9.36% | 19 |
| 2 | SHORT | 2022-05-02 @ 414.48 | 2022-08-02 @ 408.06 | +14.37 | +1.45% | 63 |
| 3 | LONG | 2022-08-02 @ 408.06 | 2022-09-16 @ 385.56 | -55.63 | -5.61% | 32 |
| 4 | SHORT | 2022-09-16 @ 385.56 | 2022-11-11 @ 398.51 | -34.14 | -3.46% | 40 |
| 5 | LONG | 2022-11-11 @ 398.51 | 2023-01-03 @ 380.82 | -44.56 | -4.54% | 34 |
| 6 | SHORT | 2023-01-03 @ 380.82 | 2023-01-30 @ 400.59 | -51.81 | -5.30% | 18 |
| 7 | LONG | 2023-01-30 @ 400.59 | 2023-03-14 @ 391.73 | -22.47 | -2.31% | 30 |
| 8 | SHORT | 2023-03-14 @ 391.73 | 2023-04-14 @ 412.46 | -52.38 | -5.40% | 22 |
| 9 | LONG | 2023-04-14 @ 412.46 | 2023-08-28 @ 442.76 | +69.87 | +7.24% | 93 |
| 10 | SHORT | 2023-08-28 @ 442.76 | 2023-11-20 @ 454.26 | -26.25 | -2.70% | 59 |
| 11 | LONG | 2023-11-20 @ 454.26 | 2024-04-25 @ 503.49 | +103.98 | +10.73% | 107 |
| 12 | SHORT | 2024-04-25 @ 503.49 | 2024-05-20 @ 530.06 | -52.73 | -5.38% | 17 |
| 13 | LONG | 2024-05-20 @ 530.06 | 2024-08-09 @ 532.99 | +4.41 | +0.45% | 56 |
| 14 | SHORT | 2024-08-09 @ 532.99 | 2024-09-03 @ 552.08 | -35.92 | -3.69% | 16 |
| 15 | LONG | 2024-09-03 @ 552.08 | 2024-12-31 @ 586.08 | +58.77 | +6.05% | 84 |

The last trade is closed at the final bar (`END_OF_DATA`), not by a signal.

The 15 entry and exit dates are the 15 SMA 20/50 crossings in the data, and a
test checks them against TA-Lib's own crossings
(`test/indicators.test.ts`).

## Reading it honestly

This is a losing configuration on this sample: 33% win rate, and it gives up
22.7 points of buy & hold. That is the point of publishing it - the numbers are
the engine's output on real bars, not a chosen showcase. One sample of one
symbol with one parameter set is not evidence that any strategy works.

## Running it against another symbol or timeframe

The same engine is exposed over HTTP:

```
POST /api/backtest
{ "symbol": "AAPL", "range": "2Y", "strategy": "sma",
  "initialCapital": 10000, "positionSize": 0.1, "commission": 0.001 }
```

That route fetches bars from Financial Modeling Prep and needs your own API key
in `FMP_API_KEY` (see `.env.example`); the free plan is enough for daily bars.
Data from a provider can be revised, so an API run is reproducible in method,
not necessarily to the cent. The committed CSV path above is the exact one.

## What this does not prove

- No out-of-sample split: the strategy was not tuned here, but nothing prevents
  tuning on this same window.
- No slippage, no borrow cost for shorts, no dividends, no spread.
- Equity curve and Sharpe are computed from bar-to-bar equity, not from trade
  returns.
- Nothing here is live trading or investment advice.
