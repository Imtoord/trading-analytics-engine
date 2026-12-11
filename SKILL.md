---
name: trading-analytics-engine
description: Technical analysis and backtesting backend for Node.js - nine indicators (SMA, EMA, RSI, MACD, Bollinger, VWAP, MFI, Stochastic, Aroon), 18 signal strategies, a bar-by-bar backtest engine with trade lists and metrics. Indicators are tested against TA-Lib reference values; a reproducible backtest example is included.
---

# Trading Analytics Engine

A TypeScript/Node.js backend that computes technical indicators, turns them into
trading signals, and backtests strategies on historical bars. It ships as a
library you call from your own code plus an Express API you can run as a
service.

## What you get

- **Nine indicators** in `src/indicators/`: SMA, EMA, RSI, MACD, Bollinger
  Bands, VWAP (session and rolling), MFI, Stochastic, Aroon. Each takes a plain
  `Candle[]` (`time`, `open`, `high`, `low`, `close`, `volume`) and returns
  `{ time, value }` points.
- **18 strategies** in `src/backtesting/signalGenerator.ts`: single-indicator
  crossings (RSI, RSI-50, SMA, EMA, MACD, Bollinger, Stochastic, MFI, Aroon),
  combinations that require two or three indicators to agree, and a buy & hold
  benchmark (`no_signal`).
- **Backtest engine** (`src/backtesting/engine.ts`): bar-by-bar simulation with
  position sizing, commission, optional stop loss and take profit, long and
  short, a trade list, an equity curve with drawdown, and 25 metrics (return,
  CAGR, Sharpe, Sortino, Calmar, profit factor, expectancy, win/loss streaks,
  buy & hold comparison).
- **HTTP API** (`src/routes/`): `/api/backtest`, `/api/backtest/compare` (runs
  every strategy and returns a comparison table), `/api/backtest/strategies`,
  market data and quote routes, plus WebSocket streaming.

## Run it

```bash
npm ci
cp .env.example .env      # add your own FMP_API_KEY and MONGODB_URI if you use the API routes
npm run dev               # http://localhost:3000
npm run build             # tsc -> dist/
```

The indicators and the backtest engine are pure functions over `Candle[]`; you
do not need the API, a database or an API key to use them.

```ts
import { sma, rsi } from './src/indicators';
import { backtestEngine } from './src/backtesting/engine';

const rsi14 = rsi(candles, 14);
const result = backtestEngine.run(candles, {
  symbol: 'SPY', timeframe: '1d', from: '2022-01-03', to: '2024-12-31',
  strategy: 'sma', initialCapital: 10000, positionSize: 0.1, commission: 0.001,
});
console.log(result.metrics.totalReturn, result.trades);
```

## Verify it

```bash
npm test                    # 21 tests: indicators vs TA-Lib reference values
npm run example:backtest    # one documented run, no API key needed
```

The test suite compares all nine indicators bar by bar against TA-Lib 0.8.4 over
753 real SPY daily bars, and checks the SMA 20/50 crossings the example trades
on against TA-Lib's own crossings. Details:
[docs/indicator-tests.md](docs/indicator-tests.md).

The example backtest runs SMA 20/50 on SPY daily bars from 2022-01-03 to
2024-12-31 with 0.1% commission, no slippage and bar-close execution, and
publishes the full trade list and metrics in
`examples/results/spy-sma-20-50.json`. How to repeat it exactly:
[docs/backtest-example.md](docs/backtest-example.md).

## What is and is not proven

Proven: the indicator maths matches the reference implementation on real data,
and the example backtest is a real engine run whose inputs are committed, so you
can reproduce it to the cent.

Not proven: that any strategy is profitable. The published example is a losing
run (SMA 20/50 on SPY 2022-2024 returns -2.33% against +22.69% buy & hold).
There is no out-of-sample split, no slippage model, no borrow cost, and nothing
here is live trading. Treat the metrics as measurements of a simulation, not as
a track record.
