# Trading Analytics Engine

Backend engine for financial market analysis.

Calculates technical indicators, generates trading signals, and runs backtesting on historical data.

Designed for scalable fintech platforms and algorithmic trading tools.

---

## Features

### Technical Indicators

- SMA
- EMA
- RSI
- MACD
- Bollinger Bands
- VWAP
- MFI
- Stochastic
- Aroon

### Backtesting

- test strategies on historical data
- evaluate signal performance
- measure win rate
- calculate drawdown
- compute Sharpe ratio

### Signal Generation

- buy signals
- sell signals
- crossover signals
- momentum signals

### Architecture

- modular indicator system
- reusable strategies
- scalable backend structure
- clean TypeScript types

---

## Tech Stack

<p>
<img src="https://skillicons.dev/icons?i=nodejs,ts,mongodb,docker" />
</p>

---

## Verify the numbers

```bash
npm ci
npm test                    # indicators vs TA-Lib reference values
npm run example:backtest    # one documented backtest run, no API key needed
```

`npm test` runs 22 tests on Node's built-in test runner. All nine indicators are
compared bar by bar against TA-Lib 0.8.4 over 753 real SPY daily bars, and the
SMA 20/50 crossings are checked against TA-Lib's crossings. How the reference
values were produced, and where TA-Lib itself is not usable as a reference:
[docs/indicator-tests.md](docs/indicator-tests.md).

`npm run example:backtest` runs the SMA 20/50 strategy over SPY daily bars from
2022-01-03 to 2024-12-31, with 0.1% commission per side, no slippage and
bar-close execution, and writes every trade and metric to
`examples/results/spy-sma-20-50.json`. The bars are committed, so the run needs
no API key and repeats exactly:
[docs/backtest-example.md](docs/backtest-example.md).

That example is a losing run: -2.33% against +22.69% for buy & hold, 15 trades,
33.3% win rate. It is published because it is what the engine actually produced.

### What is and is not proven

The indicators match the reference implementation, and the example backtest is a
real run on committed data. Nothing here proves a strategy is profitable: there
is no out-of-sample split, no slippage or borrow cost, and no live trading.

---

## Example Use Cases

Analyze stocks or crypto data.

Test strategy performance.

Generate trading signals.

Build fintech analytics tools.

Integrate with real-time market data providers.

---

## Example Result

From `npm run example:backtest` (SPY, daily, 2022-01-03 to 2024-12-31):

```json
{
 "symbol": "SPY",
 "strategy": "sma",
 "totalReturn": -2.33,
 "buyAndHoldReturn": 22.69,
 "maxDrawdown": 3.88,
 "totalTrades": 15,
 "winRate": 33.3,
 "profitFactor": 0.536,
 "sharpeRatio": -0.474
}
```

---

signal values

1 = buy
-1 = sell
0 = neutral

---

## Project layout

```
src
  indicators/        sma, ema, rsi, macd, bollinger, vwap, mfi, stochastic, aroon
  backtesting/       engine, signalGenerator (18 strategies), types
  strategies/        RSI and SMA crossover strategy classes
  routes/            backtest, market, quote, history endpoints
  providers/         Financial Modeling Prep client
  websocket/         live price broadcasting and history cache
  services/          candle aggregation, date ranges
  database/          mongoose models and connection
test/                indicator tests and reference fixtures
examples/            reproducible backtest script, data and results
docs/                how the tests and the example work
scripts/             reference value generator (TA-Lib)
```
