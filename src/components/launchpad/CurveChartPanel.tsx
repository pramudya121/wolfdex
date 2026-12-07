import { useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { useNativeUsdPrice } from '@/hooks/useLtcUsdPrice';
import { buildCandles, CHART_TIMEFRAMES, type ChartTimeframe } from '@/lib/launchpad/activity';
import type { CurveActivity, CurveDetail } from '@/lib/launchpad/chain';
import { fmtUsd, fmtUsdCompact } from '@/lib/launchpad/format';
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
  const usdPerNative = useNativeUsdPrice();
  const symbol = detail.symbol ?? 'TOKEN';
  const trades = activity?.trades;

  // Native trade prices are converted to USD with the LTC/USD quote. Market cap multiplies by the curve's whole-token TOTAL_SUPPLY.
  const scale = useMemo(() => {
    if (usdPerNative <= 0) return 0;
    if (mode === 'price') return usdPerNative;
    const supply = detail.curveTotalSupply ?? detail.totalSupply;
    return supply ? usdPerNative * Number(ethers.utils.formatUnits(supply, detail.decimals)) : 0;
  }, [mode, usdPerNative, detail.curveTotalSupply, detail.totalSupply, detail.decimals]);

  const candles = useMemo(
    () => (scale > 0 ? buildCandles(trades ?? [], timeframe.seconds, scale) : []),
    [trades, timeframe.seconds, scale],
  );

  const latest = candles[candles.length - 1];
  const formatLatest = mode === 'mcap' ? fmtUsdCompact : fmtUsd;
  const chartLabel = `${symbol} ${mode === 'mcap' ? 'market cap' : 'price'} in USD, ${timeframe.label} candles`;
  const resetKey = `${mode}:${timeframe.label}`;

  return (
    <section aria-label="Price chart" className="wolf-card rounded-2xl p-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {mode === 'mcap' ? 'Market cap' : 'Last price'} · USD
            </p>
            {activity && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                Live
              </span>
            )}
          </div>
          <p className="text-xl font-bold font-mono mt-0.5">
            {latest ? formatLatest(latest.close) : activity ? '—' : 'Loading…'}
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
        <PriceChart
          candles={candles}
          label={chartLabel}
          resetKey={resetKey}
          formatValue={mode === 'mcap' ? fmtUsdCompact : (value) => fmtUsd(value)}
        />
        {activity && usdPerNative <= 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            USD price unavailable right now
          </div>
        )}
        {activity && usdPerNative > 0 && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            No trades in the last 24 hours
          </div>
        )}
      </div>
    </section>
  );
}
