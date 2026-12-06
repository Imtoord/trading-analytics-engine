#!/usr/bin/env python3
"""
Generate test/fixtures/reference-values.json.

Reference values come from TA-Lib (https://ta-lib.org), the de-facto reference
implementation of these indicators, run over the committed example dataset.
Regenerate with:

    pip install TA-Lib
    python3 scripts/generate_reference_values.py

Two indicators have no usable TA-Lib counterpart here and are computed from
their published definitions instead (see the notes in the JSON and in
docs/indicator-tests.md):

  * AROON  - TA-Lib 0.8.4 returns Aroon-Up and Aroon-Down swapped (verified on
             a monotonic series: rising highs give Up=0, Down=100). The
             reference is computed from the published formula instead.
  * VWAP   - TA-Lib has no VWAP function. The reference is computed from the
             published formula (typical price x volume, cumulative).

Every series is stored as a flat array of values starting at bar `startIndex`
of the input CSV (0-based, data rows only), so the test can line each value up
with the same bar.
"""
import csv
import json
import os
import sys

import numpy as np
import talib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(ROOT, "examples", "data", "SPY_1d_2022-01-03_2024-12-31.csv")
OUT_PATH = os.path.join(ROOT, "test", "fixtures", "reference-values.json")

# MACD: TA-Lib seeds the fast EMA at the same bar as the slow EMA, so its MACD
# line differs from a textbook EMA12-EMA26 during warm-up and converges as the
# seed washes out. 60 bars is where the difference drops below 1e-3.
MACD_WARMUP_BARS = 60


def load_csv(path):
    with open(path, newline="") as fh:
        rows = list(csv.DictReader(fh))
    o = np.array([float(r["open"]) for r in rows])
    h = np.array([float(r["high"]) for r in rows])
    l = np.array([float(r["low"]) for r in rows])
    c = np.array([float(r["close"]) for r in rows])
    v = np.array([float(r["volume"]) for r in rows])
    return rows, o, h, l, c, v


def series(arr, skip=0, decimals=6):
    """Trim leading NaN, optionally skip warm-up bars, return {startIndex, values}."""
    arr = np.asarray(arr, dtype=float)
    valid = ~np.isnan(arr)
    first = int(np.argmax(valid))
    if not valid[first:].all():
        raise ValueError("series has holes")
    start = first + skip
    return {
        "startIndex": start,
        "values": [round(float(x), decimals) for x in arr[start:]],
    }


def aroon_reference(high, low, period):
    """Aroon per the published formula.

    Aroon-Up   = ((period - periods since the period-high) / period) * 100
    Aroon-Down = ((period - periods since the period-low)  / period) * 100

    The window is the last period+1 bars, so the most recent bar scores 100 and
    the oldest scores 0. Ties go to the earliest bar in the window.
    """
    n = len(high)
    up = np.full(n, np.nan)
    down = np.full(n, np.nan)
    for i in range(period, n):
        win_h = high[i - period:i + 1]
        win_l = low[i - period:i + 1]
        since_high = period - int(np.argmax(win_h))   # argmax picks earliest max
        since_low = period - int(np.argmin(win_l))
        up[i] = (period - since_high) / period * 100.0
        down[i] = (period - since_low) / period * 100.0
    return up, down


def rolling_vwap_reference(high, low, close, volume, period):
    tp = (high + low + close) / 3.0
    out = np.full(len(close), np.nan)
    for i in range(period - 1, len(close)):
        sl = slice(i - period + 1, i + 1)
        out[i] = np.sum(tp[sl] * volume[sl]) / np.sum(volume[sl])
    return out


def session_vwap_reference(rows, high, low, close, volume):
    """VWAP that resets on each new calendar day (the engine's `vwap`)."""
    tp = (high + low + close) / 3.0
    out = np.full(len(close), np.nan)
    day = None
    cum_tpv = cum_vol = 0.0
    for i, r in enumerate(rows):
        if r["date"][:10] != day:
            day, cum_tpv, cum_vol = r["date"][:10], 0.0, 0.0
        cum_tpv += tp[i] * volume[i]
        cum_vol += volume[i]
        out[i] = cum_tpv / cum_vol
    return out


def main():
    rows, o, h, l, c, v = load_csv(CSV_PATH)

    macd_line, macd_signal, macd_hist = talib.MACD(c, 12, 26, 9)
    bb_up, bb_mid, bb_lo = talib.BBANDS(c, 20, 2, 2, 0)
    stoch_k, stoch_d = talib.STOCH(h, l, c, 14, 3, 0, 3, 0)
    aroon_up, aroon_down = aroon_reference(h, l, 25)

    sma_fast = talib.SMA(c, 20)
    sma_slow = talib.SMA(c, 50)
    crossovers = []
    for i in range(1, len(rows)):
        if any(np.isnan(x) for x in (sma_fast[i], sma_slow[i], sma_fast[i - 1], sma_slow[i - 1])):
            continue
        if sma_fast[i - 1] <= sma_slow[i - 1] and sma_fast[i] > sma_slow[i]:
            crossovers.append({"date": rows[i]["date"], "signal": "BUY"})
        elif sma_fast[i - 1] >= sma_slow[i - 1] and sma_fast[i] < sma_slow[i]:
            crossovers.append({"date": rows[i]["date"], "signal": "SELL"})

    data = {
        "source": {
            "reference_implementation": "TA-Lib %s" % talib.__version__,
            "reference_url": "https://ta-lib.org/",
            "input_file": os.path.relpath(CSV_PATH, ROOT),
            "input_bars": len(rows),
            "input_first_date": rows[0]["date"],
            "input_last_date": rows[-1]["date"],
            "generated_by": "scripts/generate_reference_values.py",
            "notes": {
                "AROON": "TA-Lib 0.8.4 returns Up and Down swapped; computed from the published formula instead.",
                "VWAP": "TA-Lib has no VWAP function; computed from the published formula instead.",
                "MACD": "TA-Lib's EMA warm-up differs from a textbook EMA12/EMA26, so the comparison starts %d bars in." % MACD_WARMUP_BARS,
            },
        },
        "series": {
            "sma20": series(talib.SMA(c, 20)),
            "ema14": series(talib.EMA(c, 14)),
            "rsi14": series(talib.RSI(c, 14)),
            "macd": {
                "line": series(macd_line, MACD_WARMUP_BARS),
                "signal": series(macd_signal, MACD_WARMUP_BARS),
                "histogram": series(macd_hist, MACD_WARMUP_BARS),
            },
            "bollinger20_2": {
                "upper": series(bb_up),
                "middle": series(bb_mid),
                "lower": series(bb_lo),
            },
            "mfi14": series(talib.MFI(h, l, c, v, 14)),
            "stochastic14_3_3": {
                "k": series(stoch_k),
                "d": series(stoch_d),
            },
            "aroon25": {
                "up": series(aroon_up),
                "down": series(aroon_down),
            },
            "rollingVwap20": series(rolling_vwap_reference(h, l, c, v, 20)),
            "vwap": series(session_vwap_reference(rows, h, l, c, v)),
            # The crossover dates the example backtest trades on (strategy 'sma').
            "smaCrossover20_50": crossovers,
        },
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w") as fh:
        json.dump(data, fh, indent=1, sort_keys=False)
        fh.write("\n")
    size = os.path.getsize(OUT_PATH)
    print("wrote %s (%d bytes, %d bars)" % (os.path.relpath(OUT_PATH, ROOT), size, len(rows)))


if __name__ == "__main__":
    sys.exit(main())
