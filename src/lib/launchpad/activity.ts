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

export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Groups trades (ascending by time) into OHLC candles. `scale` converts the native price into the displayed unit. */
export function buildCandles(
  trades: CurveTrade[],
  bucketSeconds: number,
  scale: number,
  baseline?: { price: number; timestamp: number },
): Candle[] {
  if (
    trades.length === 0 &&
    baseline &&
    baseline.price > 0 &&
    baseline.timestamp > 0 &&
    scale > 0
  ) {
    const price = baseline.price * scale;
    const time = Math.floor(baseline.timestamp / bucketSeconds) * bucketSeconds;
    return [{ time, open: price, high: price, low: price, close: price }];
  }

  const buckets = new Map<number, Candle>();
  let previousPrice: number | null = null;
  for (const trade of trades) {
    if (!trade.timestamp) continue;
    const price = Number(ethers.utils.formatEther(trade.priceWei)) * scale;
    const time = Math.floor(trade.timestamp / bucketSeconds) * bucketSeconds;
    const candle = buckets.get(time);
    if (candle) {
      candle.high = Math.max(candle.high, price);
      candle.low = Math.min(candle.low, price);
      candle.close = price;
    } else {
      const open = previousPrice ?? price;
      buckets.set(time, {
        time,
        open,
        high: Math.max(open, price),
        low: Math.min(open, price),
        close: price,
      });
    }
    previousPrice = price;
  }
  return [...buckets.values()].sort((a, b) => a.time - b.time);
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
