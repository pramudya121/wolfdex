import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle, CandleVolume } from "@/lib/launchpad/activity";

const UP_COLOR = "#34d399";
const DOWN_COLOR = "#f43f5e";
const AREA_LINE = "#e8c15a";
const TEXT_COLOR = "#9ca3af";
const GRID_COLOR = "rgba(148, 163, 184, 0.08)";
const MIN_RELATIVE_PRICE_SPAN = 0.08; // ±4% floor so tiny 0.2% buys/sells don't fill the whole height

function isAppendOnly<T extends { time: number }>(previous: T[], current: T[]) {
  if (previous.length === 0 || current.length < previous.length) return false;
  for (let index = 0; index < previous.length - 1; index += 1) {
    if (JSON.stringify(previous[index]) !== JSON.stringify(current[index])) return false;
  }
  return current[previous.length - 1].time >= previous[previous.length - 1].time;
}

function formatVolumeCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  if (value >= 1) return value.toFixed(3);
  return value.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}

export interface PriceChartHandle {
  download: () => void;
  fit: () => void;
}
interface PriceChartProps {
  candles: Candle[];
  volumes: CandleVolume[];
  label: string;
  resetKey: string;
  mode?: "candles" | "area";
  formatValue: (value: number) => string;
}

const PriceChart = forwardRef<PriceChartHandle, PriceChartProps>(function PriceChart(
  { candles, volumes, label, resetKey, mode = "candles", formatValue },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLineRef = useRef<IPriceLine | null>(null);
  const formatRef = useRef(formatValue);
  const modeRef = useRef(mode);
  const candlesRef = useRef<Candle[]>(candles);
  const volumesRef = useRef<CandleVolume[]>(volumes);
  const fittedKeyRef = useRef<string | null>(null);
  const previousCandlesRef = useRef<Candle[]>([]);
  const previousVolumesRef = useRef<CandleVolume[]>([]);

  candlesRef.current = candles;
  volumesRef.current = volumes;
  modeRef.current = mode;

  const writeLegend = (candle?: Candle, volume?: number) => {
    const legend = legendRef.current;
    if (!legend) return;
    if (!candle) {
      legend.textContent = "";
      return;
    }
    const fmt = formatRef.current;
    const volText = volume !== undefined ? `  V ${formatVolumeCompact(volume)}` : "";
    if (modeRef.current === "area") {
      legend.textContent = `${fmt(candle.close)}${volText}`;
      return;
    }
    const pct = candle.open > 0 ? ((candle.close - candle.open) / candle.open) * 100 : 0;
    const pctText = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    legend.textContent = `O ${fmt(candle.open)}  H ${fmt(candle.high)}  L ${fmt(candle.low)}  C ${fmt(candle.close)} (${pctText})${volText}`;
  };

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
      fit: () => {
        chartRef.current?.timeScale().fitContent();
      },
    }),
    [],
  );

  useEffect(() => {
    formatRef.current = formatValue;
    chartRef.current?.applyOptions({
      localization: { priceFormatter: (value: number) => formatRef.current(value) },
    });
    const last = candlesRef.current[candlesRef.current.length - 1];
    const lastVol = volumesRef.current[volumesRef.current.length - 1]?.value;
    writeLegend(last, lastVol);
  }, [formatValue]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#101014" },
        textColor: TEXT_COLOR,
        fontSize: 11,
      },
      grid: { vertLines: { color: GRID_COLOR }, horzLines: { color: GRID_COLOR } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.28 } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 12,
        minBarSpacing: 3,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(232, 193, 90, 0.45)", labelBackgroundColor: "#3f351a" },
        horzLine: { color: "rgba(232, 193, 90, 0.45)", labelBackgroundColor: "#3f351a" },
      },
      localization: { priceFormatter: (value: number) => formatRef.current(value) },
    });

    const priceAutoscale = (original: () => AutoscaleInfo | null): AutoscaleInfo | null => {
      const info = original();
      if (!info?.priceRange) return info;
      const { minValue, maxValue } = info.priceRange;
      const mid = (minValue + maxValue) / 2;
      if (!(mid > 0)) return info;
      const currentSpan = maxValue - minValue;
      const minSpan = mid * MIN_RELATIVE_PRICE_SPAN;
      if (currentSpan >= minSpan) return info;
      return {
        ...info,
        priceRange: {
          minValue: Math.max(0, mid - minSpan / 2),
          maxValue: mid + minSpan / 2,
        },
      };
    };

    const priceSeries =
      mode === "candles"
        ? chart.addSeries(CandlestickSeries, {
            upColor: UP_COLOR,
            downColor: DOWN_COLOR,
            borderVisible: true,
            borderUpColor: UP_COLOR,
            borderDownColor: DOWN_COLOR,
            wickUpColor: UP_COLOR,
            wickDownColor: DOWN_COLOR,
            autoscaleInfoProvider: priceAutoscale,
          })
        : chart.addSeries(AreaSeries, {
            lineColor: AREA_LINE,
            lineWidth: 2,
            topColor: "rgba(232, 193, 90, 0.28)",
            bottomColor: "rgba(232, 193, 90, 0.0)",
            autoscaleInfoProvider: priceAutoscale,
          });

    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null): AutoscaleInfo | null => {
        const info = original();
        if (!info?.priceRange) return info;
        return {
          ...info,
          priceRange: {
            minValue: 0,
            maxValue: Math.max(info.priceRange.maxValue, 0.0001),
          },
        };
      },
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

    chart.subscribeCrosshairMove((param) => {
      if (param.time === undefined) {
        const last = candlesRef.current[candlesRef.current.length - 1];
        const lastVol = volumesRef.current[volumesRef.current.length - 1]?.value;
        writeLegend(last, lastVol);
        return;
      }
      const data = param.seriesData.get(priceSeries) as
        | { open?: number; high?: number; low?: number; close?: number; value?: number }
        | undefined;
      const volData = param.seriesData.get(volume) as { value?: number } | undefined;
      if (!data) return;
      if (mode === "candles" && data.open !== undefined && data.close !== undefined) {
        writeLegend(
          {
            time: Number(param.time),
            open: data.open,
            high: data.high ?? data.close,
            low: data.low ?? data.close,
            close: data.close,
          },
          volData?.value,
        );
      } else if (data.value !== undefined) {
        writeLegend(
          {
            time: Number(param.time),
            open: data.value,
            high: data.value,
            low: data.value,
            close: data.value,
          },
          volData?.value,
        );
      }
    });

    chartRef.current = chart;
    seriesRef.current = priceSeries;
    volumeRef.current = volume;
    priceLineRef.current = null;
    fittedKeyRef.current = null;
    previousCandlesRef.current = [];
    previousVolumesRef.current = [];

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volumeRef.current = null;
      priceLineRef.current = null;
      fittedKeyRef.current = null;
      previousCandlesRef.current = [];
      previousVolumesRef.current = [];
    };
  }, [mode]);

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

    if (mode === "candles") {
      const candleSeries = series as ISeriesApi<"Candlestick">;
      if (candleUpdates) {
        for (const candle of candles.slice(Math.max(0, previousCandles.length - 1))) {
          candleSeries.update({ ...candle, time: candle.time as UTCTimestamp });
        }
      } else {
        candleSeries.setData(
          candles.map((candle) => ({ ...candle, time: candle.time as UTCTimestamp })),
        );
      }
    } else {
      const areaSeries = series as ISeriesApi<"Area">;
      if (candleUpdates) {
        for (const candle of candles.slice(Math.max(0, previousCandles.length - 1))) {
          areaSeries.update({ time: candle.time as UTCTimestamp, value: candle.close });
        }
      } else {
        areaSeries.setData(
          candles.map((candle) => ({ time: candle.time as UTCTimestamp, value: candle.close })),
        );
      }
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

    const last = candles[candles.length - 1];
    if (last) {
      const isUp = last.close >= last.open;
      if (priceLineRef.current) {
        try {
          series.removePriceLine(priceLineRef.current);
        } catch {
          // Series may have been recreated.
        }
        priceLineRef.current = null;
      }
      priceLineRef.current = series.createPriceLine({
        price: last.close,
        color: isUp ? UP_COLOR : DOWN_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "",
      });
    }

    previousCandlesRef.current = candles;
    previousVolumesRef.current = volumes;
    writeLegend(last, volumes[volumes.length - 1]?.value);

    const fitKey = `${resetKey}:${mode}`;
    if (candles.length > 0 && fittedKeyRef.current !== fitKey) {
      if (candles.length <= 80) {
        chart.timeScale().fitContent();
      } else {
        chart.timeScale().setVisibleLogicalRange({
          from: candles.length - 80,
          to: candles.length + 3,
        });
      }
      fittedKeyRef.current = fitKey;
    }
  }, [candles, volumes, resetKey, mode]);

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} role="img" aria-label={label} className="h-full w-full" />
      <div
        ref={legendRef}
        aria-live="polite"
        className="pointer-events-none absolute left-3 top-2 z-10 rounded bg-[#101014]/75 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground backdrop-blur-[2px]"
      />
    </div>
  );
});

export default PriceChart;
