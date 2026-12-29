/**
 * TerminalChart — a professional trading-terminal chart (candlesticks +
 * volume) powered by lightweight-charts, fed by on-chain Swap events.
 *
 * SSR-safe: the library is dynamically imported inside useEffect, so the
 * module is never evaluated on the server.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, IPriceLine, UTCTimestamp } from "lightweight-charts";
import { usePairOHLC, type Candle } from "@/hooks/usePairOHLC";

const INTERVALS: { label: string; value: number }[] = [
  { label: "1m", value: 60 },
  { label: "5m", value: 300 },
  { label: "15m", value: 900 },
  { label: "1h", value: 3600 },
  { label: "4h", value: 14400 },
  { label: "1d", value: 86400 },
];

const RANGES: { label: string; seconds: number }[] = [
  { label: "1H", seconds: 3_600 },
  { label: "4H", seconds: 14_400 },
  { label: "1D", seconds: 86_400 },
  { label: "7D", seconds: 604_800 },
  { label: "30D", seconds: 2_592_000 },
  { label: "All", seconds: 0 },
];

const UP = "#22c07a";
const DOWN = "#e5484d";
const GOLD = "#e8c15a";

/** Sensible precision for the price axis (handles sub-cent memecoins). */
function pricePrecision(p: number): number {
  if (p >= 1000) return 2;
  if (p >= 1) return 4;
  if (p >= 0.01) return 6;
  if (p >= 0.000001) return 8;
  return 12;
}

/** Fixed-point price text; avoids exponent notation that toPrecision produces for tiny prices. */
function formatPrice(p: number): string {
  return p.toFixed(pricePrecision(p));
}

function formatVolume(v: number): string {
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export default function TerminalChart({
  pairAddress,
  baseSymbol,
  quoteSymbol,
  spotPrice = null,
  defaultInvert = false,
  height = 380,
  compactOnMobile = false,
  defaultInterval = 300,
}: {
  pairAddress: string;
  baseSymbol?: string;
  quoteSymbol?: string;
  spotPrice?: number | null;
  defaultInvert?: boolean;
  height?: number;
  compactOnMobile?: boolean;
  defaultInterval?: number;
}) {
  const [interval, setInterval] = useState(defaultInterval);
  const [range, setRange] = useState(86_400);
  const [invert, setInvert] = useState(defaultInvert);
  const [mode, setMode] = useState<"candles" | "area">("candles");
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  useEffect(() => {
    setInvert(defaultInvert);
  }, [defaultInvert]);
  const {
    candles: allCandles,
    loading,
    error,
    refresh,
  } = usePairOHLC(pairAddress, { interval, invert });

  const candles = useMemo(() => {
    if (range === 0 || allCandles.length === 0) return allCandles;
    const cutoff = allCandles[allCandles.length - 1].t - range;
    const win = allCandles.filter((c) => c.t >= cutoff);
    return win.length > 0 ? win : allCandles;
  }, [allCandles, range]);

  const lastPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;
  const firstPrice = candles.length > 0 ? candles[0].open : 0;
  const change = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

  // Whether candles exist yet — the chart container renders only when true.
  const hasData = candles.length > 0;

  const base = invert ? quoteSymbol : baseSymbol;
  const quote = invert ? baseSymbol : quoteSymbol;
  const currentSpotPrice = spotPrice && spotPrice > 0 ? (invert ? 1 / spotPrice : spotPrice) : null;
  const displayedPrice = lastPrice > 0 ? lastPrice : currentSpotPrice;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLineRef = useRef<IPriceLine | null>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const lastFitKeyRef = useRef<string | null>(null);

  // Create (or recreate on mode change) the chart. The library is imported
  // dynamically so SSR never evaluates it.
  useEffect(() => {
    let disposed = false;
    let chart: IChartApi | null = null;
    setReady(false);

    if (!hasData) return;

    (async () => {
      const LC = await import("lightweight-charts");
      const el = containerRef.current;
      if (disposed || !el) return;

      chart = LC.createChart(el, {
        autoSize: true,
        layout: {
          background: { color: "transparent" },
          textColor: "#a49fb8",
          fontSize: 10,
          attributionLogo: false,
        },
        grid: {
          vertLines: { color: "rgba(148,140,180,0.16)" },
          horzLines: { color: "rgba(148,140,180,0.16)" },
        },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.26 } },
        timeScale: {
          borderVisible: false,
          barSpacing: 10,
          minBarSpacing: 4,
          timeVisible: interval < 86400,
          secondsVisible: false,
        },
        crosshair: {
          mode: LC.CrosshairMode.Normal,
          vertLine: { color: "rgba(232,193,90,0.55)", labelBackgroundColor: "#5c4a1a" },
          horzLine: { color: "rgba(232,193,90,0.55)", labelBackgroundColor: "#5c4a1a" },
        },
        localization: { priceFormatter: formatPrice },
      });

      const precision = pricePrecision(lastPrice || 1);
      const priceAutoscale = (
        original: () => import("lightweight-charts").AutoscaleInfo | null,
      ) => {
        const info = original();
        if (!info?.priceRange) return info;
        const { minValue, maxValue } = info.priceRange;
        const mid = (minValue + maxValue) / 2;
        if (!(mid > 0)) return info;
        const minSpan = mid * 0.06;
        if (maxValue - minValue >= minSpan) return info;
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
          ? chart.addSeries(LC.CandlestickSeries, {
              upColor: UP,
              downColor: DOWN,
              borderUpColor: UP,
              borderDownColor: DOWN,
              wickUpColor: UP,
              wickDownColor: DOWN,
              priceFormat: { type: "price", precision, minMove: Math.pow(10, -precision) },
              autoscaleInfoProvider: priceAutoscale,
            })
          : chart.addSeries(LC.AreaSeries, {
              lineColor: GOLD,
              lineWidth: 2,
              topColor: "rgba(232,193,90,0.30)",
              bottomColor: "rgba(232,193,90,0)",
              priceFormat: { type: "price", precision, minMove: Math.pow(10, -precision) },
              autoscaleInfoProvider: priceAutoscale,
            });

      const volSeries = chart.addSeries(LC.HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
        color: "rgba(233,64,168,0.40)",
        autoscaleInfoProvider: (
          original: () => import("lightweight-charts").AutoscaleInfo | null,
        ) => {
          const info = original();
          if (!info?.priceRange) return info;
          return {
            ...info,
            priceRange: { minValue: 0, maxValue: Math.max(info.priceRange.maxValue, 0.0001) },
          };
        },
      });
      volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

      chart.subscribeCrosshairMove((param) => {
        const legend = legendRef.current;
        if (!legend) return;
        const data = param.seriesData.get(priceSeries) as
          | { open?: number; close?: number; high?: number; low?: number; value?: number }
          | undefined;
        if (!data || param.time === undefined) {
          const last = candlesRef.current[candlesRef.current.length - 1];
          legend.textContent = last ? ohlcText(last, mode) : "";
          return;
        }
        const volume = (param.seriesData.get(volSeries) as { value?: number } | undefined)?.value;
        const priceText =
          mode === "candles" && data.open !== undefined
            ? `O ${formatPrice(data.open)}  H ${formatPrice(data.high!)}  L ${formatPrice(data.low!)}  C ${formatPrice(data.close!)}`
            : formatPrice(data.value ?? 0);
        legend.textContent =
          volume !== undefined ? `${priceText}  V ${formatVolume(volume)}` : priceText;
      });

      if (disposed) {
        chart.remove();
        return;
      }
      chartRef.current = chart;
      priceRef.current = priceSeries;
      volRef.current = volSeries;
      priceLineRef.current = null;
      setReady(true);
    })();

    return () => {
      disposed = true;
      chart?.remove();
      chartRef.current = null;
      priceRef.current = null;
      volRef.current = null;
      priceLineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, hasData, interval]);

  // Feed data into the chart whenever candles change (live updates included).
  const candlesRef = useRef<Candle[]>([]);
  candlesRef.current = candles;
  const volColor = (c: Candle) =>
    c.close >= c.open ? "rgba(34,192,122,0.45)" : "rgba(229,72,77,0.45)";

  useEffect(() => {
    const chart = chartRef.current;
    const priceSeries = priceRef.current;
    const volSeries = volRef.current;
    if (!chart || !priceSeries || !volSeries || candles.length === 0) return;

    priceSeries.setData(
      candles.map((c) =>
        mode === "candles"
          ? { time: c.t as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close }
          : { time: c.t as UTCTimestamp, value: c.close },
      ) as never,
    );
    volSeries.setData(
      candles.map((c) => ({
        time: c.t as UTCTimestamp,
        value: c.volume,
        color: volColor(c),
      })) as never,
    );

    const last = candles[candles.length - 1];
    if (priceLineRef.current) {
      try {
        priceSeries.removePriceLine(priceLineRef.current);
      } catch {
        /* series may be fresh */
      }
      priceLineRef.current = null;
    }
    priceLineRef.current = priceSeries.createPriceLine({
      price: last.close,
      color: GOLD,
      lineWidth: 1,
      lineStyle: 2, // dashed
      axisLabelVisible: true,
      title: "",
    });

    const fitKey = `${pairAddress}:${interval}:${range}:${mode}`;
    if (lastFitKeyRef.current !== fitKey) {
      chart.timeScale().fitContent();
      lastFitKeyRef.current = fitKey;
    }
    const legend = legendRef.current;
    if (legend) legend.textContent = ohlcText(last, mode);
  }, [candles, ready, mode, pairAddress, interval, range]);

  const setParamInterval = (v: number) => {
    setInterval(v);
    if (v >= 86400) setRange((r) => (r === 0 ? r : Math.max(r, 86_400)));
  };
  const placeholderStyle = fullscreen
    ? { minHeight: "calc(100vh - 12rem)" }
    : compactOnMobile
      ? undefined
      : { minHeight: height };
  const placeholderClassName = `rounded-xl bg-wolf-surface/40 border border-wolf-border/30 flex items-center justify-center text-center text-xs text-muted-foreground ${compactOnMobile && !fullscreen ? "min-h-[300px] sm:min-h-[420px] lg:min-h-[500px]" : ""}`;

  return (
    <div className={fullscreen ? "fixed inset-0 z-50 overflow-auto bg-background p-4" : "w-full"}>
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <div aria-label="Current token price">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Token price · {lastPrice > 0 ? "last trade" : "pool spot"}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-2xl font-bold font-mono text-wolf-gold">
              {displayedPrice !== null ? formatPrice(displayedPrice) : "—"}
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {quote ?? "QUOTE"} per {base ?? "BASE"}
            </span>
            {candles.length > 1 && (
              <span
                className={`text-xs font-bold font-mono ${change >= 0 ? "text-wolf-green" : "text-wolf-red"}`}
              >
                {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
              </span>
            )}
          </div>
          <div ref={legendRef} className="text-[10px] font-mono text-muted-foreground h-3" />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 rounded-lg bg-wolf-surface/60 p-0.5">
            {RANGES.map((opt) => (
              <button
                key={opt.label}
                type="button"
                aria-pressed={range === opt.seconds}
                onClick={() => setRange(opt.seconds)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                  range === opt.seconds
                    ? "bg-wolf-pink text-white"
                    : "text-muted-foreground hover:text-wolf-pink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-wolf-surface/60 p-0.5">
            {INTERVALS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={interval === opt.value}
                onClick={() => setParamInterval(opt.value)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                  interval === opt.value
                    ? "bg-wolf-gold text-wolf-dark"
                    : "text-muted-foreground hover:text-wolf-gold"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMode((m) => (m === "candles" ? "area" : "candles"))}
            className="px-2 py-1 rounded text-[10px] font-bold bg-wolf-surface text-muted-foreground hover:text-wolf-gold transition-colors"
            aria-pressed={mode === "candles"}
            title="Toggle chart type"
          >
            {mode === "candles" ? "Candles" : "Area"}
          </button>
          <button
            type="button"
            onClick={() => setInvert((v) => !v)}
            className="px-2 py-1 rounded text-[10px] font-bold bg-wolf-surface text-muted-foreground hover:text-wolf-pink transition-colors"
            aria-label="Invert price orientation"
            aria-pressed={invert}
            title="Invert price"
          >
            ⇅
          </button>
          <button
            onClick={() => chartRef.current?.timeScale().fitContent()}
            disabled={!ready}
            className="px-2 py-1 rounded text-[10px] font-bold bg-wolf-surface text-muted-foreground hover:text-wolf-gold transition-colors disabled:opacity-50"
            title="Fit all candles in view"
          >
            Fit
          </button>
          <button
            onClick={() => setFullscreen((f) => !f)}
            aria-pressed={fullscreen}
            className="px-2 py-1 rounded text-[10px] font-bold bg-wolf-surface text-muted-foreground hover:text-wolf-pink transition-colors"
            title={fullscreen ? "Exit fullscreen (Esc)" : "Expand chart"}
          >
            {fullscreen ? "✕ Exit" : "⛶ Expand"}
          </button>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh price history"
            className="px-2 py-1 rounded text-[10px] font-bold bg-wolf-surface text-muted-foreground hover:text-wolf-cyan transition-colors disabled:opacity-50"
          >
            {loading ? "Loading" : "Refresh"}
          </button>
        </div>
      </div>

      {/* Chart body */}
      {error ? (
        <div className="rounded-xl bg-wolf-surface/40 border border-wolf-red/30 p-6 text-center text-xs text-wolf-red">
          Failed to load price history: {error}
        </div>
      ) : loading && candles.length === 0 ? (
        <div className={`${placeholderClassName} p-12`} style={placeholderStyle}>
          Indexing on-chain Swap events…
        </div>
      ) : candles.length === 0 ? (
        <div className={`${placeholderClassName} p-12`} style={placeholderStyle}>
          No swaps in the recent window — check back after some trades land.
        </div>
      ) : (
        <div className="rounded-xl bg-wolf-surface/30 border border-wolf-border/30 p-1 relative">
          <div
            ref={containerRef}
            style={
              fullscreen
                ? { height: "calc(100vh - 12rem)" }
                : compactOnMobile
                  ? undefined
                  : { height }
            }
            className={`w-full min-w-0 ${compactOnMobile && !fullscreen ? "h-[300px] sm:h-[420px] lg:h-[500px]" : ""}`}
          />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-[10px] text-muted-foreground bg-wolf-surface/60 rounded-xl">
              Loading terminal…
            </div>
          )}
          <div
            role="status"
            aria-live="polite"
            className="text-[9px] text-muted-foreground text-center pt-1"
          >
            {loading
              ? `Indexing historical swaps · ${candles.length} candles loaded`
              : `On-chain Swap events · ${candles.length} candles · live per block`}
          </div>
        </div>
      )}
    </div>
  );
}

function ohlcText(c: Candle, mode: "candles" | "area"): string {
  const volume = `V ${formatVolume(c.volume)}`;
  if (mode === "area") return `${formatPrice(c.close)}  ${volume}`;
  return `O ${formatPrice(c.open)}  H ${formatPrice(c.high)}  L ${formatPrice(c.low)}  C ${formatPrice(c.close)}  ${volume}`;
}
