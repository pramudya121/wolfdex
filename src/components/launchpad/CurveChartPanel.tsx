import { useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";
import { Camera, Maximize2, Minimize2, ScanSearch } from "lucide-react";
import { CHAIN_CONFIG } from "@/config/contracts";
import { useNativeUsdPrice } from "@/hooks/useLtcUsdPrice";
import {
  buildCandlesWithVolume,
  changeClass,
  changePercentSince,
  CHART_TIMEFRAMES,
  formatChange,
  formatChartValue,
  nowSeconds,
  pickDefaultTimeframe,
  type ChartTimeframe,
} from "@/lib/launchpad/activity";
import type { CurveActivity, CurveDetail } from "@/lib/launchpad/chain";
import { fmtUsd, fmtUsdCompact, weiToUsd } from "@/lib/launchpad/format";
import PriceChart, { type PriceChartHandle } from "./PriceChart";

type ChartMode = "price" | "mcap";
type ChartCurrency = "usd" | "native";
type ChartDisplay = "candles" | "area";

function toggleClass(active: boolean) {
  return `rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${active ? "bg-wolf-red text-white" : "text-muted-foreground hover:bg-wolf-surface hover:text-foreground"}`;
}

export default function CurveChartPanel({
  detail,
  activity,
  activityUnavailable,
}: {
  detail: CurveDetail;
  activity: CurveActivity | undefined;
  activityUnavailable: boolean;
}) {
  const [mode, setMode] = useState<ChartMode>("price");
  const [currency, setCurrency] = useState<ChartCurrency>("native");
  const [display, setDisplay] = useState<ChartDisplay>("candles");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>(CHART_TIMEFRAMES[1]);
  const [timeframeManuallyPicked, setTimeframeManuallyPicked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const chartRef = useRef<PriceChartHandle>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const syncFullscreen = () => setExpanded(document.fullscreenElement === panelRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const usdPerNative = useNativeUsdPrice();
  const symbol = detail.symbol ?? "TOKEN";
  const trades = activity?.trades;
  const feeBps =
    detail.protocolFeeBps !== null && detail.creatorFeeBps !== null
      ? detail.protocolFeeBps + detail.creatorFeeBps
      : null;

  useEffect(() => {
    if (!timeframeManuallyPicked && trades && trades.length >= 2) {
      setTimeframe(pickDefaultTimeframe(trades));
    }
  }, [trades, timeframeManuallyPicked]);

  const unit = currency === "usd" ? "USD" : CHAIN_CONFIG.symbol;
  const unitScale = currency === "usd" ? usdPerNative : 1;
  const supply = detail.curveTotalSupply ?? detail.totalSupply;
  const supplyValue = supply ? Number(ethers.utils.formatUnits(supply, detail.decimals)) : 0;
  const scale = mode === "price" ? unitScale : unitScale * supplyValue;
  const baselinePrice = detail.priceWei ? Number(ethers.utils.formatEther(detail.priceWei)) : 0;
  const baselineTimestamp =
    detail.launchTime && detail.launchTime > 0 ? detail.launchTime : nowSeconds();

  const { candles, volumes } = useMemo(
    () =>
      scale > 0
        ? buildCandlesWithVolume(trades ?? [], timeframe.seconds, scale, {
            baseline: { price: baselinePrice, timestamp: baselineTimestamp },
            feeBps,
            tokenDecimals: detail.decimals,
            volumeScale: unitScale,
          })
        : { candles: [], volumes: [] },
    [
      trades,
      timeframe.seconds,
      scale,
      baselinePrice,
      baselineTimestamp,
      feeBps,
      detail.decimals,
      unitScale,
    ],
  );

  const formatValue = (value: number) =>
    currency === "usd"
      ? mode === "mcap"
        ? fmtUsdCompact(value)
        : fmtUsd(value)
      : `${formatChartValue(value)} ${CHAIN_CONFIG.symbol}`;

  const currentNative = detail.priceWei ? Number(ethers.utils.formatEther(detail.priceWei)) : null;
  const current = currentNative !== null && scale > 0 ? currentNative * scale : null;
  const hasFullDay =
    Boolean(activity) &&
    (activity!.fullHistory || (!activity!.partial && activity!.windowSeconds >= 86_400));
  const change = hasFullDay
    ? changePercentSince(activity!.trades, detail.priceWei, nowSeconds() - 86_400)
    : null;
  const marketCap = weiToUsd(detail.virtualMarketCapWei, usdPerNative);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === panelRef.current) await document.exitFullscreen();
      else if (panelRef.current) await panelRef.current.requestFullscreen();
    } catch {
      // Fullscreen can be blocked by the browser or embedding page.
    }
  };

  const priceTone =
    change === null ? "text-foreground" : change >= 0 ? "text-emerald-400" : "text-rose-400";

  return (
    <section
      ref={panelRef}
      aria-label="Price chart"
      className="wolf-card flex min-w-0 flex-col overflow-hidden rounded-2xl bg-background fullscreen:h-screen fullscreen:rounded-none"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-wolf-border/40 px-4 py-3 text-xs">
        <span className="font-semibold uppercase text-muted-foreground">MCAP</span>
        <span className="font-mono font-bold">{fmtUsdCompact(marketCap)}</span>
        <span className={`font-semibold ${changeClass(change)}`}>{formatChange(change)}</span>
        <span className="ml-auto text-muted-foreground">
          {activity?.fullHistory ? "Supabase synced · Virtual curve" : "24h · Virtual curve"}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-wolf-border/40 px-4 py-3">
        <div className="flex items-baseline gap-2">
          <span className={`font-mono text-sm font-bold ${priceTone}`}>
            {current !== null ? formatValue(current) : "—"}
          </span>
          <span className="text-xs text-muted-foreground">
            {unit} / {mode === "price" ? symbol : "market cap"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chart value"
            className="flex rounded-lg bg-wolf-surface/70 p-0.5"
          >
            {(["price", "mcap"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={toggleClass(mode === option)}
              >
                {option === "price" ? "Price" : "MCap"}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="Chart currency"
            className="flex rounded-lg bg-wolf-surface/70 p-0.5"
          >
            {(["usd", "native"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={currency === option}
                onClick={() => setCurrency(option)}
                className={toggleClass(currency === option)}
              >
                {option === "usd" ? "USD" : CHAIN_CONFIG.symbol}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="Chart style"
            className="flex rounded-lg bg-wolf-surface/70 p-0.5"
          >
            {(["candles", "area"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={display === option}
                onClick={() => setDisplay(option)}
                className={toggleClass(display === option)}
              >
                {option === "candles" ? "Candles" : "Area"}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="Candle interval"
            className="flex flex-wrap items-center gap-0.5"
          >
            {CHART_TIMEFRAMES.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={timeframe.label === option.label}
                onClick={() => {
                  setTimeframeManuallyPicked(true);
                  setTimeframe(option);
                }}
                className={toggleClass(timeframe.label === option.label)}
              >
                {option.label.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Fit chart"
            title="Fit all candles"
            onClick={() => chartRef.current?.fit()}
            className="rounded-md p-2 text-muted-foreground hover:bg-wolf-surface hover:text-foreground"
          >
            <ScanSearch className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Download chart image"
            title="Download chart image"
            onClick={() => chartRef.current?.download()}
            className="rounded-md p-2 text-muted-foreground hover:bg-wolf-surface hover:text-foreground"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={expanded ? "Exit fullscreen chart" : "Fullscreen chart"}
            title={expanded ? "Exit fullscreen" : "Fullscreen"}
            onClick={() => void toggleFullscreen()}
            className="rounded-md p-2 text-muted-foreground hover:bg-wolf-surface hover:text-foreground"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <div className={`relative min-h-[320px] flex-1 ${expanded ? "h-auto" : "h-[380px]"}`}>
        <PriceChart
          ref={chartRef}
          candles={candles}
          volumes={volumes}
          mode={display}
          label={`${symbol} ${mode} in ${unit}, ${timeframe.label} ${display}`}
          resetKey={`${detail.curve}:${mode}:${currency}:${timeframe.label}`}
          formatValue={formatValue}
        />
        {activity && currency === "usd" && usdPerNative <= 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            USD price unavailable right now. Select {CHAIN_CONFIG.symbol} to view native prices.
          </div>
        )}
        {activity &&
          (currency === "native" || usdPerNative > 0) &&
          mode === "mcap" &&
          !supplyValue && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              Token supply is unavailable.
            </div>
          )}
        {activity && scale > 0 && candles.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            {activity.partial
              ? "No trades in this recent snapshot"
              : "No trades in the available activity window"}
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-wolf-border/40 px-4 py-2 text-xs text-muted-foreground">
        <span>
          Volume in {unit} · {trades?.length ?? 0} verified trades
        </span>
        <span>
          {activity
            ? activity.fullHistory
              ? `Synced in Supabase · ${candles.length} candles`
              : activity.partial
                ? "Cached trades · syncing history…"
                : activity.windowSeconds < 86_400
                  ? `Bounded RPC snapshot · last ${Math.max(1, Math.floor(activity.windowSeconds / 3_600))}h`
                  : activity.tradesTruncated
                    ? `Partial history · latest ${activity.trades.length} trades`
                    : "History: last 24 hours"
            : activityUnavailable
              ? "Activity unavailable"
              : "Loading activity…"}
        </span>
      </div>
    </section>
  );
}
