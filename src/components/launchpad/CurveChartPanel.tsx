import { useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { CHAIN_CONFIG } from '@/config/contracts';
import { buildCandles, CHART_TIMEFRAMES, formatChartValue, type ChartTimeframe } from '@/lib/launchpad/activity';
import type { CurveActivity, CurveDetail } from '@/lib/launchpad/chain';
import PriceChart from './PriceChart';

type ChartMode = 'price' | 'mcap';

const MODES: { value: ChartMode; label: string }[] = [
  { value: 'price', label: 'Price' },
  { value: 'mcap', label: 'MCap' },
];
const DEFAULT_TIMEFRAME = CHART_TIMEFRAMES[1];

function toggleClass(active: boolean) {
  return `px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
    active ? 'bg-wolf-red/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
  }`;
}

export default function CurveChartPanel({ detail, activity }: { detail: CurveDetail; activity: CurveActivity | undefined }) {
  const [mode, setMode] = useState<ChartMode>('price');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>(DEFAULT_TIMEFRAME);
  const symbol = detail.symbol ?? 'TOKEN';
  const trades = activity?.trades;

  const scale = useMemo(
    () =>
      mode === 'mcap' && detail.totalSupply
        ? Number(ethers.utils.formatUnits(detail.totalSupply, detail.decimals))
        : 1,
    [mode, detail.totalSupply, detail.decimals],
  );
  const candles = useMemo(
    () => buildCandles(trades ?? [], timeframe.seconds, scale),
    [trades, timeframe.seconds, scale],
  );

  const latest = candles[candles.length - 1];
  const unit = mode === 'mcap' ? CHAIN_CONFIG.symbol : `${CHAIN_CONFIG.symbol} / ${symbol}`;
  const chartLabel = `${symbol} ${mode === 'mcap' ? 'market cap' : 'price'} candles, ${timeframe.label} interval`;

  return (
    <section aria-label="Price chart" className="wolf-card rounded-2xl p-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            {mode === 'mcap' ? 'Market cap' : 'Last price'} · {unit}
          </p>
          <p className="text-xl font-bold font-mono mt-0.5">
            {latest ? formatChartValue(latest.close) : activity ? '—' : 'Loading…'}
          </p>
        </div>
        <div role="group" aria-label="Chart value" className="inline-flex rounded-lg bg-wolf-surface p-1">
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => setMode(option.value)}
              className={toggleClass(mode === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Candle interval" className="flex flex-wrap gap-1 mt-3">
        {CHART_TIMEFRAMES.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={timeframe.label === option.label}
            onClick={() => setTimeframe(option)}
            className={toggleClass(timeframe.label === option.label)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="relative mt-3 h-[340px]">
        <PriceChart candles={candles} label={chartLabel} />
        {activity && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            No trades in the last 7 days
          </div>
        )}
      </div>
    </section>
  );
}
