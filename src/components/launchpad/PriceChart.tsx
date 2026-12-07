import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '@/lib/launchpad/activity';

const UP_COLOR = '#34d399';
const DOWN_COLOR = '#f43f5e';
const TEXT_COLOR = '#9ca3af';
const GRID_COLOR = 'rgba(148, 163, 184, 0.08)';

interface PriceChartProps {
  candles: Candle[];
  label: string;
  /** Changing this key (timeframe or mode) refits the time scale. Live updates keep the user's zoom. */
  resetKey: string;
  formatValue: (value: number) => string;
}

export default function PriceChart({ candles, label, resetKey, formatValue }: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const formatRef = useRef(formatValue);
  const fittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    formatRef.current = formatValue;
  }, [formatValue]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createChart(container, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: TEXT_COLOR },
      grid: { vertLines: { color: GRID_COLOR }, horzLines: { color: GRID_COLOR } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      localization: { priceFormatter: (value: number) => formatRef.current(value) },
    });
    chartRef.current = chart;
    seriesRef.current = chart.addSeries(CandlestickSeries, {
      upColor: UP_COLOR,
      downColor: DOWN_COLOR,
      wickUpColor: UP_COLOR,
      wickDownColor: DOWN_COLOR,
      borderVisible: false,
    });
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      fittedKeyRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;
    series.setData(
      candles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })),
    );
    if (candles.length > 0 && fittedKeyRef.current !== resetKey) {
      chart.timeScale().fitContent();
      fittedKeyRef.current = resetKey;
    }
  }, [candles, resetKey]);

  return <div ref={containerRef} role="img" aria-label={label} className="absolute inset-0" />;
}
