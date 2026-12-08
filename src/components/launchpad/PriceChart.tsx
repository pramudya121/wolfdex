import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/launchpad/activity";

const UP_COLOR = "#34d399";
const DOWN_COLOR = "#f43f5e";
const TEXT_COLOR = "#9ca3af";
const GRID_COLOR = "rgba(148, 163, 184, 0.08)";

function isAppendOnly<T extends { time: number }>(previous: T[], current: T[]) {
  if (previous.length === 0 || current.length < previous.length) return false;
  for (let index = 0; index < previous.length - 1; index += 1) {
    if (JSON.stringify(previous[index]) !== JSON.stringify(current[index])) return false;
  }
  return current[previous.length - 1].time === previous[previous.length - 1].time;
}

export interface PriceChartHandle {
  download: () => void;
}
interface PriceChartProps {
  candles: Candle[];
  volumes: { time: number; value: number; color: string }[];
  label: string;
  resetKey: string;
  formatValue: (value: number) => string;
}

const PriceChart = forwardRef<PriceChartHandle, PriceChartProps>(function PriceChart(
  { candles, volumes, label, resetKey, formatValue },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const formatRef = useRef(formatValue);
  const fittedKeyRef = useRef<string | null>(null);
  const previousCandlesRef = useRef<Candle[]>([]);
  const previousVolumesRef = useRef<PriceChartProps["volumes"]>([]);

  useImperativeHandle(
    ref,
    () => ({
      download: () => {
        const canvas = chartRef.current?.takeScreenshot();
        if (!canvas) return;
        const link = document.createElement("a");
        link.download = "token-price-chart.png";
        link.href = canvas.toDataURL("image/png");
        link.click();
      },
    }),
    [],
  );

  useEffect(() => {
    formatRef.current = formatValue;
    chartRef.current?.applyOptions({
      localization: { priceFormatter: (value: number) => formatRef.current(value) },
    });
  }, [formatValue]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createChart(container, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#101014" }, textColor: TEXT_COLOR },
      grid: { vertLines: { color: GRID_COLOR }, horzLines: { color: GRID_COLOR } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.25 } },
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
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    volumeRef.current = volume;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volumeRef.current = null;
      fittedKeyRef.current = null;
      previousCandlesRef.current = [];
      previousVolumesRef.current = [];
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;
    const referencePrice = Math.abs(candles[candles.length - 1]?.close ?? 0);
    const minMove =
      referencePrice > 0
        ? Math.max(1e-18, 10 ** (Math.floor(Math.log10(referencePrice)) - 5))
        : 1e-12;
    series.applyOptions({
      priceFormat: {
        type: "custom",
        minMove,
        formatter: (value: number) => formatRef.current(value),
      },
    });
    const previousCandles = previousCandlesRef.current;
    const previousVolumes = previousVolumesRef.current;
    const candleUpdates = isAppendOnly(previousCandles, candles);
    if (candleUpdates) {
      for (const candle of candles.slice(Math.max(0, previousCandles.length - 1))) {
        series.update({ ...candle, time: candle.time as UTCTimestamp });
      }
    } else {
      series.setData(candles.map((candle) => ({ ...candle, time: candle.time as UTCTimestamp })));
    }

    const volumeSeries = volumeRef.current;
    if (volumeSeries) {
      if (isAppendOnly(previousVolumes, volumes)) {
        for (const volume of volumes.slice(Math.max(0, previousVolumes.length - 1))) {
          volumeSeries.update({ ...volume, time: volume.time as UTCTimestamp });
        }
      } else {
        volumeSeries.setData(
          volumes.map((volume) => ({ ...volume, time: volume.time as UTCTimestamp })),
        );
      }
    }
    previousCandlesRef.current = candles;
    previousVolumesRef.current = volumes;
    if (candles.length > 0 && fittedKeyRef.current !== resetKey) {
      chart.timeScale().setVisibleLogicalRange({
        from: candles.length - 96,
        to: candles.length + 4,
      });
      fittedKeyRef.current = resetKey;
    }
  }, [candles, volumes, resetKey]);

  return <div ref={containerRef} role="img" aria-label={label} className="absolute inset-0" />;
});

export default PriceChart;
