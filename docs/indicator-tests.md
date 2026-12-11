# Indicator tests

The indicator maths is the product, so it is tested against numbers this repo
did not produce.

```
npm test
```

The suite runs on Node's built-in test runner (`node --test`) through the
project's existing `ts-node`, so there is no test framework to install and no
config file to keep in sync.

## What is checked

All nine indicators in `src/indicators/` are compared bar by bar against
reference values over 753 real daily bars (SPY, 2022-01-03 to 2024-12-31):

| Indicator | Parameters | Reference |
|---|---|---|
| SMA | 20 | TA-Lib 0.8.4 |
| EMA | 14 | TA-Lib 0.8.4 |
| RSI | 14 | TA-Lib 0.8.4 |
| MACD | 12 / 26 / 9 | TA-Lib 0.8.4 |
| Bollinger Bands | 20, 2 | TA-Lib 0.8.4 |
| MFI | 14 | TA-Lib 0.8.4 |
| Stochastic | 14, 3, 3 | TA-Lib 0.8.4 |
| Aroon | 25 | TA-Lib 0.8.4 (see below) |
| VWAP | resets daily | TA-Lib 0.8.4, VWAP over each day's bars |
| Rolling VWAP | 20 | TA-Lib 0.8.4, VWMA of the typical price |

TA-Lib is the reference implementation these formulas are usually measured
against; its source and docs are at <https://ta-lib.org/>. The test computes
the reference values when it runs, with TA-Lib's TypeScript package
[`ta-lib`](https://www.npmjs.com/package/ta-lib) (a devDependency pinned to
0.8.4), so `npm ci && npm test` reproduces the whole comparison. It needs
Node.js 22.12 or later.

Tolerances are set by how the indicators round their own output: 1e-4 for the
series stored to five decimals (SMA, EMA, Bollinger, VWAP) and 0.01 for the
series rounded to two decimals (RSI, MFI, Stochastic, Aroon). MACD is compared
to 1e-3.

## Two notes on the reference

**Aroon.** When the highest high (or lowest low) of the window occurs on
more than one bar, TA-Lib counts the periods since the most recent of them,
and so does `aroon()`. On this dataset that decides two bars (2023-06-07 and
2023-06-08, a high of 429.62 printed twice). TA-Lib lists Aroon Down before
Aroon Up; the test reads them by name (`outAroonUp`, `outAroonDown`).

**MACD.** TA-Lib seeds its fast EMA on the same bar as the slow EMA, so during
warm-up its MACD line differs from a textbook EMA12 - EMA26 and converges as
the seed washes out. The comparison starts 60 bars after TA-Lib's first MACD
value (bar 93 of the dataset), where the difference is under 1e-3. Over the
compared range the largest difference is on the order of 1e-5.

## Hand-worked cases

Twelve small tests check answers that can be worked out on paper, so the suite
does not rest on the reference library alone: SMA of 1..5, EMA seeding and
smoothing factor, RSI pinned at 100 and 0 for monotonic series, Bollinger bands
collapsing on a flat series, Stochastic %K at the top and bottom of its range,
MFI at 100 and 0, Aroon at 100/0 for a rising high, VWAP arithmetic with a
daily reset, MACD histogram identity, and empty-series behaviour on short
input.

## What this proves, and what it does not

It proves the indicators compute the same numbers as the reference
implementation on real data, and that the SMA 20/50 crossings the backtest
trades on are the crossings TA-Lib finds.

It does not prove the strategies are profitable, that the metrics are free of
modelling error, or anything about live trading. See
[backtest-example.md](backtest-example.md).
