/**
 * Reproducible backtest example.
 *
 * Runs the SMA 20/50 crossover strategy over three years of SPY daily bars and
 * writes the full result (config, metrics, every trade) to
 * examples/results/spy-sma-20-50.json.
 *
 *   npm run example:backtest
 *
 * No API key and no network: the bars are committed in
 * examples/data/SPY_1d_2022-01-03_2024-12-31.csv. See docs/backtest-example.md
 * for where the data came from and what the run assumes.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

import { Candle } from '../src/utils/types';
import { backtestEngine } from '../src/backtesting/engine';
import { BacktestConfig } from '../src/backtesting/types';

const ROOT = path.join(__dirname, '..');
const DATA_FILE = 'examples/data/SPY_1d_2022-01-03_2024-12-31.csv';
const OUT_FILE = 'examples/results/spy-sma-20-50.json';

const dataPath = path.join(ROOT, DATA_FILE);
const raw = fs.readFileSync(dataPath, 'utf8').replace(/\r\n/g, '\n');
const lines = raw.trim().split('\n');
const header = lines[0].split(',');

if (header.join(',') !== 'date,open,high,low,close,volume') {
  throw new Error(`unexpected header in ${DATA_FILE}: ${header.join(',')}`);
}

const candles: Candle[] = lines.slice(1).map(line => {
  const [date, open, high, low, close, volume] = line.split(',');
  return { time: date, open: +open, high: +high, low: +low, close: +close, volume: +volume };
});

const config: BacktestConfig = {
  symbol: 'SPY',
  timeframe: '1d',
  from: String(candles[0].time),
  to: String(candles[candles.length - 1].time),
  strategy: 'sma',        // SMA20 crosses SMA50
  initialCapital: 10000,
  positionSize: 0.1,      // 10% of equity per trade
  commission: 0.001,      // 0.1% of notional per side
};

const result = backtestEngine.run(candles, config);

const output = {
  generated_by: 'examples/reproduce-backtest.ts',
  data: {
    file: DATA_FILE,
    sha256: crypto.createHash('sha256').update(raw).digest('hex'),
    bars: candles.length,
    first_bar: String(candles[0].time),
    last_bar: String(candles[candles.length - 1].time),
  },
  config,
  assumptions: {
    execution: 'signals act on the close of the bar that produces them; entry and exit both fill at that close',
    slippage: 'none modelled (no slippage parameter exists in the engine)',
    commission: '0.1% of traded notional, charged on entry and on exit',
    shorting: 'a SELL signal opens a short position, not just an exit',
    stop_loss: 'none',
    take_profit: 'none',
  },
  metrics: result.metrics,
  trades: result.trades,
};

fs.mkdirSync(path.dirname(path.join(ROOT, OUT_FILE)), { recursive: true });
fs.writeFileSync(path.join(ROOT, OUT_FILE), JSON.stringify(output, null, 2) + '\n');

const m = result.metrics;
console.log(`SPY SMA20/50, ${output.data.bars} bars, ${output.data.first_bar} to ${output.data.last_bar}`);
console.log(`total return ${m.totalReturn}%  buy & hold ${m.buyAndHoldReturn}%  max drawdown ${m.maxDrawdown}%`);
console.log(`trades ${m.totalTrades}  win rate ${m.winRate}%  profit factor ${m.profitFactor}  sharpe ${m.sharpeRatio}`);
console.log(`\nid  dir    entry                exit                 pnl        pnl%     bars  reason`);
for (const t of result.trades) {
  const pnl = (t.pnl ?? 0).toFixed(2).padStart(9);
  const pct = (t.pnlPct ?? 0).toFixed(2).padStart(7);
  const entry = `${t.entryTime} @ ${t.entryPrice.toFixed(2)}`;
  const exit = `${t.exitTime} @ ${(t.exitPrice ?? 0).toFixed(2)}`;
  console.log(`${String(t.id).padStart(2)}  ${t.direction.padEnd(6)} ${entry.padEnd(20)} ${exit.padEnd(20)} ${pnl}  ${pct}%  ${String(t.holdingBars).padStart(4)}  ${t.exitReason}`);
}
console.log(`\nwrote ${OUT_FILE}`);
