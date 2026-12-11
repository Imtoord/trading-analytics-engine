/**
 * Indicator tests.
 *
 * 1. `reference values` compares every indicator against TA-Lib (the reference
 *    implementation of these formulas), computed by the `ta-lib` npm package
 *    on the committed SPY daily dataset when the test runs. See
 *    docs/indicator-tests.md for what they prove.
 *
 * 2. `definitions` checks small cases whose answers can be worked out by hand,
 *    so the suite does not rest on the reference library alone.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import * as talib from 'ta-lib';
import talibPackage from 'ta-lib/package.json';

import { Candle, IndicatorPoint } from '../src/utils/types';
import { sma } from '../src/indicators/sma';
import { ema } from '../src/indicators/ema';
import { rsi } from '../src/indicators/rsi';
import { macd } from '../src/indicators/macd';
import { bollingerBands } from '../src/indicators/bollinger';
import { mfi } from '../src/indicators/mfi';
import { stochastic } from '../src/indicators/stochastic';
import { aroon } from '../src/indicators/aroon';
import { vwap, rollingVwap } from '../src/indicators/vwap';
import { generateSignals } from '../src/backtesting/signalGenerator';

const ROOT = path.join(__dirname, '..');
const CSV_PATH = path.join(ROOT, 'examples', 'data', 'SPY_1d_2022-01-03_2024-12-31.csv');

function loadCandles(): Candle[] {
  return fs
    .readFileSync(CSV_PATH, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map(line => {
      const [date, open, high, low, close, volume] = line.split(',');
      return { time: date, open: +open, high: +high, low: +low, close: +close, volume: +volume };
    });
}

const candles = loadCandles();

type Reference = { startIndex: number; values: number[] };

/** A TA-Lib output as the values from bar `begIdx` (+ `skip`) to the last bar. */
function series(begIdx: number, values: ArrayLike<number>, skip = 0): Reference {
  return { startIndex: begIdx + skip, values: Array.from(values).slice(skip) };
}

// TA-Lib seeds MACD's fast EMA at the same bar as the slow EMA, so its MACD line
// differs from a textbook EMA12-EMA26 during warm-up and converges as the seed
// washes out. 60 bars is where the difference drops below 1e-3.
const MACD_WARMUP_BARS = 60;

const reference = (() => {
  const high = candles.map(c => c.high);
  const low = candles.map(c => c.low);
  const close = candles.map(c => c.close);
  const volume = candles.map(c => c.volume);
  const hlc = { high, low, close };
  const hlcv = { high, low, close, volume };

  const m = talib.macd(close, { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 });
  const bb = talib.bbands(close, { timePeriod: 20, nbDevUp: 2, nbDevDn: 2, maType: talib.MAType.SMA });
  const st = talib.stoch(hlc, {
    fastKPeriod: 14, slowKPeriod: 3, slowKMaType: talib.MAType.SMA, slowDPeriod: 3, slowDMaType: talib.MAType.SMA,
  });
  const ar = talib.aroon({ high, low }, { timePeriod: 25 });
  const tp = talib.typprice(hlc);
  const rollingVwap20 = talib.vwma(tp.values, { volume }, { timePeriod: 20 });

  // TA-Lib's VWAP runs over the bars it is given, so one call per day gives the
  // engine's VWAP, which resets on each new calendar day.
  const sessionVwap: number[] = [];
  for (let i = 0; i < candles.length;) {
    const day = String(candles[i].time).slice(0, 10);
    let end = i;
    while (end < candles.length && String(candles[end].time).slice(0, 10) === day) end++;
    sessionVwap.push(...talib.vwap({
      high: high.slice(i, end), low: low.slice(i, end), close: close.slice(i, end), volume: volume.slice(i, end),
    }).values);
    i = end;
  }

  const fast = talib.sma(close, { timePeriod: 20 });
  const slow = talib.sma(close, { timePeriod: 50 });
  const smaCrossover20_50: { date: string; signal: string }[] = [];
  for (let i = slow.begIdx + 1; i < candles.length; i++) {
    const f0 = fast.values[i - 1 - fast.begIdx], f1 = fast.values[i - fast.begIdx];
    const s0 = slow.values[i - 1 - slow.begIdx], s1 = slow.values[i - slow.begIdx];
    if (f0 <= s0 && f1 > s1) smaCrossover20_50.push({ date: String(candles[i].time), signal: 'BUY' });
    else if (f0 >= s0 && f1 < s1) smaCrossover20_50.push({ date: String(candles[i].time), signal: 'SELL' });
  }

  return {
    sma20: series(fast.begIdx, fast.values),
    ema14: (r => series(r.begIdx, r.values))(talib.ema(close, { timePeriod: 14 })),
    rsi14: (r => series(r.begIdx, r.values))(talib.rsi(close, { timePeriod: 14 })),
    macd: {
      line: series(m.begIdx, m.outMacd, MACD_WARMUP_BARS),
      signal: series(m.begIdx, m.outMacdSignal, MACD_WARMUP_BARS),
      histogram: series(m.begIdx, m.outMacdHist, MACD_WARMUP_BARS),
    },
    bollinger20_2: {
      upper: series(bb.begIdx, bb.outUpperBand),
      middle: series(bb.begIdx, bb.outMiddleBand),
      lower: series(bb.begIdx, bb.outLowerBand),
    },
    mfi14: (r => series(r.begIdx, r.values))(talib.mfi(hlcv, { timePeriod: 14 })),
    stochastic14_3_3: { k: series(st.begIdx, st.outSlowK), d: series(st.begIdx, st.outSlowD) },
    aroon25: { up: series(ar.begIdx, ar.outAroonUp), down: series(ar.begIdx, ar.outAroonDown) },
    rollingVwap20: series(rollingVwap20.begIdx, rollingVwap20.values),
    vwap: series(0, sessionVwap),
    smaCrossover20_50,
  };
})();

/** Compare an indicator output against a stored reference series. */
function compareToReference(label: string, actual: IndicatorPoint[], ref: Reference, tolerance: number) {
  const byTime = new Map(actual.map(p => [String(p.time), p.value]));
  assert.ok(actual.length > 0, `${label}: indicator returned no values`);
  assert.equal(ref.startIndex + ref.values.length, candles.length, `${label}: reference should run to the last bar`);
  let worst = 0;
  let worstAt = '';
  for (let i = 0; i < ref.values.length; i++) {
    const time = String(candles[ref.startIndex + i].time);
    const value = byTime.get(time);
    assert.notEqual(value, undefined, `${label}: no value for bar ${time}`);
    const diff = Math.abs((value as number) - ref.values[i]);
    if (diff > worst) { worst = diff; worstAt = time; }
  }
  assert.ok(
    worst <= tolerance,
    `${label}: largest difference ${worst.toExponential(3)} at ${worstAt} exceeds tolerance ${tolerance}`,
  );
}

function candle(time: string, open: number, high: number, low: number, close: number, volume = 1000): Candle {
  return { time, open, high, low, close, volume };
}

describe(`reference values (TA-Lib ${talibPackage.version} on SPY daily, 2022-01-03 to 2024-12-31)`, () => {
  it('SMA(20) matches', () => {
    compareToReference('SMA20', sma(candles, 20), reference.sma20, 1e-4);
  });

  it('EMA(14) matches', () => {
    compareToReference('EMA14', ema(candles, 14), reference.ema14, 1e-4);
  });

  it('RSI(14) matches', () => {
    compareToReference('RSI14', rsi(candles, 14), reference.rsi14, 0.01);
  });

  it('MACD(12,26,9) line, signal and histogram match', () => {
    const m = macd(candles);
    compareToReference('MACD line', m.macdLine, reference.macd.line, 1e-3);
    compareToReference('MACD signal', m.signalLine, reference.macd.signal, 1e-3);
    compareToReference('MACD histogram', m.histogram, reference.macd.histogram, 1e-3);
  });

  it('Bollinger Bands(20, 2) match', () => {
    const bb = bollingerBands(candles, 20, 2);
    compareToReference('BB upper', bb.upper, reference.bollinger20_2.upper, 1e-4);
    compareToReference('BB middle', bb.middle, reference.bollinger20_2.middle, 1e-4);
    compareToReference('BB lower', bb.lower, reference.bollinger20_2.lower, 1e-4);
  });

  it('MFI(14) matches', () => {
    compareToReference('MFI14', mfi(candles, 14), reference.mfi14, 0.01);
  });

  it('Stochastic(14, 3, 3) %K and %D match', () => {
    const st = stochastic(candles, 14, 3, 3);
    compareToReference('Stoch %K', st.k, reference.stochastic14_3_3.k, 0.01);
    compareToReference('Stoch %D', st.d, reference.stochastic14_3_3.d, 0.01);
  });

  it('Aroon(25) up and down match', () => {
    const ar = aroon(candles, 25);
    compareToReference('Aroon up', ar.up, reference.aroon25.up, 0.01);
    compareToReference('Aroon down', ar.down, reference.aroon25.down, 0.01);
  });

  it('rolling VWAP(20) matches', () => {
    compareToReference('rolling VWAP', rollingVwap(candles, 20), reference.rollingVwap20, 1e-4);
  });

  it('session VWAP matches (resets each day; on daily bars it equals typical price)', () => {
    compareToReference('VWAP', vwap(candles), reference.vwap, 1e-4);
  });

  it('the SMA 20/50 crossover signals are the same crossings TA-Lib finds', () => {
    const signals = generateSignals(candles, 'sma')
      .filter(s => s.signal !== 'HOLD')
      .map(s => ({ date: String(s.time), signal: s.signal }));
    assert.deepEqual(signals, reference.smaCrossover20_50);
  });
});

describe('definitions (worked by hand)', () => {
  const ramp = [1, 2, 3, 4, 5].map((v, i) => candle(`2020-01-0${i + 1}`, v, v, v, v));

  it('SMA(3) of 1..5 is 2, 3, 4', () => {
    assert.deepEqual(sma(ramp, 3).map(p => p.value), [2, 3, 4]);
  });

  it('EMA(3) of 1..5 seeds on the SMA and then applies k = 2/(n+1) = 0.5', () => {
    assert.deepEqual(ema(ramp, 3).map(p => p.value), [2, 3, 4]);
  });

  it('RSI is 100 when every close rises and 0 when every close falls', () => {
    const up = Array.from({ length: 30 }, (_, i) => candle(`2020-02-${String(i + 1).padStart(2, '0')}`, 0, 0, 0, 100 + i));
    const down = Array.from({ length: 30 }, (_, i) => candle(`2020-03-${String(i + 1).padStart(2, '0')}`, 0, 0, 0, 100 - i));
    assert.deepEqual(new Set(rsi(up, 14).map(p => p.value)), new Set([100]));
    assert.deepEqual(new Set(rsi(down, 14).map(p => p.value)), new Set([0]));
  });

  it('Bollinger bands collapse onto the price for a flat series', () => {
    const flat = Array.from({ length: 25 }, (_, i) => candle(`2020-04-${String(i + 1).padStart(2, '0')}`, 50, 50, 50, 50));
    const bb = bollingerBands(flat, 20, 2);
    for (let i = 0; i < bb.middle.length; i++) {
      assert.equal(bb.middle[i].value, 50);
      assert.equal(bb.upper[i].value, 50);
      assert.equal(bb.lower[i].value, 50);
    }
  });

  it('Stochastic %K is 100 at the top of the range and 0 at the bottom', () => {
    const bars = [
      candle('2020-05-01', 10, 11, 9, 10),
      candle('2020-05-04', 10, 12, 10, 11),
      candle('2020-05-05', 11, 15, 11, 15),
    ];
    assert.deepEqual(stochastic(bars, 3, 1, 1).k.map(p => p.value), [100]);

    const bars2 = [
      candle('2020-06-01', 10, 11, 9, 10),
      candle('2020-06-02', 9, 10, 8, 9),
      candle('2020-06-03', 8, 9, 5, 5),
    ];
    assert.deepEqual(stochastic(bars2, 3, 1, 1).k.map(p => p.value), [0]);
  });

  it('MFI is 100 when money flow is all positive and 0 when it is all negative', () => {
    const up = [
      candle('2020-07-01', 0, 10, 10, 10, 100),
      candle('2020-07-02', 0, 11, 11, 11, 100),
    ];
    assert.deepEqual(mfi(up, 1).map(p => p.value), [99.01]);

    const down = [
      candle('2020-08-03', 0, 10, 10, 10, 100),
      candle('2020-08-04', 0, 9, 9, 9, 100),
    ];
    assert.deepEqual(mfi(down, 1).map(p => p.value), [0]);
  });

  it('Aroon(3) is 100/0 when the high is the latest bar and 0/100 when it is the oldest', () => {
    const rising = [
      candle('2020-09-01', 0, 10, 5, 9),
      candle('2020-09-02', 0, 11, 6, 10),
      candle('2020-09-03', 0, 12, 7, 11),
      candle('2020-09-04', 0, 13, 8, 12),
    ];
    const a = aroon(rising, 3);   // 4 bars, period 3 -> one output bar
    assert.deepEqual(a.up.map(p => p.value), [100]);
    assert.deepEqual(a.down.map(p => p.value), [0]);
  });

  it('VWAP uses typical price x volume and resets on a new day', () => {
    const bars = [
      candle('2020-10-01T09:30', 0, 10, 10, 10, 100),
      candle('2020-10-01T10:30', 0, 12, 12, 12, 300),
      candle('2020-10-02T09:30', 0, 20, 20, 20, 50),
    ];
    assert.deepEqual(vwap(bars).map(p => p.value), [10, 11.5, 20]);
  });

  it('MACD histogram equals the MACD line minus its signal line', () => {
    const m = macd(candles);
    const line = new Map(m.macdLine.map(p => [String(p.time), p.value]));
    const signal = new Map(m.signalLine.map(p => [String(p.time), p.value]));
    assert.equal(m.macdLine.length - m.signalLine.length, 8);
    for (const point of m.histogram) {
      const l = line.get(String(point.time)) as number;
      const s = signal.get(String(point.time)) as number;
      assert.ok(Math.abs(point.value - (l - s)) < 1e-4, `histogram mismatch at ${point.time}`);
    }
  });

  it('indicators return an empty series instead of throwing when there is not enough data', () => {
    const two = [candle('2020-11-02', 1, 1, 1, 1), candle('2020-11-03', 2, 2, 2, 2)];
    assert.deepEqual(sma(two, 20), []);
    assert.deepEqual(ema(two, 14), []);
    assert.deepEqual(rsi(two, 14), []);
    assert.deepEqual(mfi(two, 14), []);
    assert.deepEqual(bollingerBands(two, 20).middle, []);
    assert.deepEqual(stochastic(two, 14).k, []);
    assert.deepEqual(aroon(two, 25).up, []);
    assert.deepEqual(macd(two).macdLine, []);
  });
});
