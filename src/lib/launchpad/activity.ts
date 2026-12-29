import { BigNumber, ethers } from "ethers";
import type { CurveTrade } from "./chain";

export const CHART_TIMEFRAMES = [
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
  { label: "15m", seconds: 900 },
  { label: "1h", seconds: 3_600 },
  { label: "4h", seconds: 14_400 },
  { label: "1d", seconds: 86_400 },
] as const;

export type ChartTimeframe = (typeof CHART_TIMEFRAMES)[number];

export const CHANGE_WINDOWS = [
  { label: "5m", seconds: 300 },
  { label: "1h", seconds: 3_600 },
  { label: "4h", seconds: 14_400 },
  { label: "24h", seconds: 86_400 },
] as const;

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface CandleVolume {
  time: number;
  value: number;
  color: string;
}

export interface BuildCandlesOptions {
  baseline?: { price: number; timestamp: number };
  feeBps?: number | null;
  tokenDecimals?: number;
  volumeScale?: number;
}

export const nowSeconds = () => Math.floor(Date.now() / 1000);

/**
 * Recovers the exact pre-trade spot price (in native units per token) for a constant-product
 * bonding-curve trade using its post-trade spot price and executed amounts.
 */
export function estimatePreTradePrice(
  trade: Pick<CurveTrade, "side" | "ethWei" | "tokenAmount" | "priceWei">,
  feeBps: number | null | undefined,
  tokenDecimals = 18,
): number | null {
  const eth = Number(ethers.utils.formatEther(trade.ethWei));
  const tok = Number(ethers.utils.formatUnits(trade.tokenAmount, tokenDecimals));
  const p1 = Number(ethers.utils.formatEther(trade.priceWei));
  if (
    !(eth > 0 && tok > 0 && p1 > 0) ||
    !Number.isFinite(eth) ||
    !Number.isFinite(tok) ||
    !Number.isFinite(p1)
  ) {
    return null;
  }
  const safeFeeBps =
    typeof feeBps === "number" && Number.isFinite(feeBps) && feeBps >= 0 && feeBps < 5_000
      ? feeBps
      : 0;
  const feeMult = 1 - safeFeeBps / 10_000;
  if (feeMult <= 0) return null;

  if (trade.side === "buy") {
    const dx = eth * feeMult;
    const denom = p1 * tok - dx;
    if (denom <= 0) return null;
    const y1 = (dx * tok) / denom;
    const x1 = p1 * y1;
    const p0 = (x1 - dx) / (y1 + tok);
    return Number.isFinite(p0) && p0 > 0 && p0 < p1 ? p0 : null;
  }

  const dx = eth / feeMult;
  const denom = dx - p1 * tok;
  if (denom <= 0) return null;
  const y1 = (dx * tok) / denom;
  if (y1 <= tok) return null;
  const x1 = p1 * y1;
  const p0 = (x1 + dx) / (y1 - tok);
  return Number.isFinite(p0) && p0 > p1 ? p0 : null;
}

/** Picks an initial interval that frames the token's trade history cleanly without overcrowding. */
export function pickDefaultTimeframe(trades: CurveTrade[] | undefined): ChartTimeframe {
  if (!trades || trades.length < 2) return CHART_TIMEFRAMES[1]; // 5m
  const first = trades[0]?.timestamp ?? 0;
  const last = trades[trades.length - 1]?.timestamp ?? 0;
  const span = Math.max(0, last - first);
  if (span > 4 * 86_400) return CHART_TIMEFRAMES[4]; // 4h
  if (span > 12 * 3_600) return CHART_TIMEFRAMES[3]; // 1h
  if (span > 2 * 3_600) return CHART_TIMEFRAMES[2]; // 15m
  if (span > 30 * 60) return CHART_TIMEFRAMES[1]; // 5m
  return CHART_TIMEFRAMES[0]; // 1m
}

/** Groups trades (sorted ascending) into OHLC candles and direction-matched proportional volume bars. */
export function buildCandlesWithVolume(
  trades: CurveTrade[],
  bucketSeconds: number,
  scale: number,
  options: BuildCandlesOptions = {},
): { candles: Candle[]; volumes: CandleVolume[] } {
  const { baseline, feeBps, tokenDecimals = 18, volumeScale = 1 } = options;
  if (!(scale > 0) || !(bucketSeconds > 0)) {
    return { candles: [], volumes: [] };
  }

  const ordered = [...trades]
    .filter((trade) => trade.timestamp > 0)
    .sort(
      (a, b) =>
        a.timestamp - b.timestamp || a.blockNumber - b.blockNumber || a.logIndex - b.logIndex,
    );

  if (ordered.length === 0) {
    if (baseline && baseline.price > 0 && baseline.timestamp > 0) {
      const price = baseline.price * scale;
      const time = Math.floor(baseline.timestamp / bucketSeconds) * bucketSeconds;
      return {
        candles: [{ time, open: price, high: price, low: price, close: price }],
        volumes: [{ time, value: 0, color: "rgba(52, 211, 153, 0.45)" }],
      };
    }
    return { candles: [], volumes: [] };
  }

  const buckets = new Map<number, { candle: Candle; volume: number }>();
  let previousPrice: number | null = null;

  for (let i = 0; i < ordered.length; i += 1) {
    const trade = ordered[i];
    const price = Number(ethers.utils.formatEther(trade.priceWei)) * scale;
    if (!Number.isFinite(price) || price <= 0) continue;

    const tradeVolume = Number(ethers.utils.formatEther(trade.ethWei)) * volumeScale;
    const safeVolume = Number.isFinite(tradeVolume) && tradeVolume > 0 ? tradeVolume : 0;
    const time = Math.floor(trade.timestamp / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(time);

    if (existing) {
      existing.candle.high = Math.max(existing.candle.high, price);
      existing.candle.low = Math.min(existing.candle.low, price);
      existing.candle.close = price;
      existing.volume += safeVolume;
    } else {
      let open = previousPrice;
      if (open === null) {
        const preNative = estimatePreTradePrice(trade, feeBps, tokenDecimals);
        open =
          preNative !== null
            ? preNative * scale
            : baseline && baseline.price > 0
              ? baseline.price * scale
              : price;
      }
      buckets.set(time, {
        candle: {
          time,
          open,
          high: Math.max(open, price),
          low: Math.min(open, price),
          close: price,
        },
        volume: safeVolume,
      });
    }
    previousPrice = price;
  }

  const sortedEntries = [...buckets.values()].sort((a, b) => a.candle.time - b.candle.time);
  const candles = sortedEntries.map((entry) => entry.candle);
  const volumes: CandleVolume[] = sortedEntries.map((entry) => ({
    time: entry.candle.time,
    value: entry.volume,
    color:
      entry.candle.close >= entry.candle.open
        ? "rgba(52, 211, 153, 0.55)"
        : "rgba(244, 63, 94, 0.55)",
  }));

  return { candles, volumes };
}

/** Groups trades (ascending by time) into OHLC candles. `scale` converts the native price into the displayed unit. */
export function buildCandles(
  trades: CurveTrade[],
  bucketSeconds: number,
  scale: number,
  baseline?: { price: number; timestamp: number },
  feeBps?: number | null,
  tokenDecimals = 18,
): Candle[] {
  return buildCandlesWithVolume(trades, bucketSeconds, scale, {
    baseline,
    feeBps,
    tokenDecimals,
  }).candles;
}

/** Percentage change from the first trade at or after `sinceTimestamp` to the current price. */
export function changePercentSince(
  trades: CurveTrade[],
  currentPriceWei: BigNumber | null,
  sinceTimestamp: number,
): number | null {
  if (!currentPriceWei) return null;
  const first = trades.find((trade) => trade.timestamp >= sinceTimestamp);
  if (!first || first.priceWei.isZero()) return null;
  return (
    Number(currentPriceWei.sub(first.priceWei).mul(10_000).div(first.priceWei).toString()) / 100
  );
}

export function tradesSince(trades: CurveTrade[], sinceTimestamp: number): CurveTrade[] {
  return trades.filter((trade) => trade.timestamp >= sinceTimestamp);
}

export function volumeWei(trades: CurveTrade[]): BigNumber {
  return trades.reduce((sum, trade) => sum.add(trade.ethWei), BigNumber.from(0));
}

export function formatChange(percent: number | null): string {
  if (percent === null) return "—";
  return `${percent > 0 ? "+" : ""}${percent.toFixed(2)}%`;
}

export function changeClass(percent: number | null): string {
  if (percent === null || percent === 0) return "text-muted-foreground";
  return percent > 0 ? "text-emerald-400" : "text-rose-400";
}

export function timeAgo(timestamp: number, now = nowSeconds()): string {
  if (!timestamp) return "—";
  const diff = Math.max(0, now - timestamp);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3_600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3_600)}h ago`;
  return `${Math.floor(diff / 86_400)}d ago`;
}

export function formatChartValue(value: number): string {
  return value.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}
