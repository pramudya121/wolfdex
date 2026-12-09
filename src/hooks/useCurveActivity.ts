import { useEffect } from "react";
import { ethers } from "ethers";
import useSWR, { useSWRConfig } from "swr";
import { CHAIN_CONFIG } from "@/config/contracts";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ACTIVITY_WINDOW_SECONDS,
  fetchCurveActivity,
  fetchRecentCurveActivity,
  syncCurveTrades,
  type CurveActivity,
  type CurveTrade,
} from "@/lib/launchpad/chain";

const ACTIVITY_REFRESH_MS = 60_000;
const LIVE_TRADE_REFRESH_MS = 4_000;

type ActivityKey = [string, string, string];
type RecentActivityKey = [string, string, string];
type CachedTradesKey = [string, string, string, number];
type CachedTradeRow = {
  transaction_hash: unknown;
  log_index: unknown;
  block_number: unknown;
  block_timestamp: unknown;
  side: unknown;
  account_address: unknown;
  eth_wei: unknown;
  token_amount: unknown;
  price_wei: unknown;
};

const normalized = (value: string) => value.toLowerCase();
const activityKey = (curve: string, token: string): ActivityKey => [
  "launchpad:curve-activity",
  normalized(curve),
  normalized(token),
];
const cachedTradesKey = (curve: string, token: string): CachedTradesKey => [
  "launchpad:curve-cached-trades",
  normalized(curve),
  normalized(token),
  CHAIN_CONFIG.chainId,
];

async function fetchCachedTrades([, curve, _token, chainId]: CachedTradesKey): Promise<
  CurveTrade[]
> {
  const db = supabase as unknown as SupabaseClient;
  const { data, error } = await db
    .from("launchpad_curve_trades")
    .select(
      "transaction_hash, log_index, block_number, block_timestamp, side, account_address, eth_wei, token_amount, price_wei",
    )
    .eq("chain_id", chainId)
    .eq("curve_address", curve)
    .order("block_number", { ascending: false })
    .order("log_index", { ascending: false })
    .limit(50);
  if (error) throw error;
  const rows = (data ?? []) as unknown as CachedTradeRow[];

  return rows
    .filter((row) => {
      const block = Number(row.block_number);
      const timestamp = Number(row.block_timestamp);
      return (
        typeof row.transaction_hash === "string" &&
        /^0x[0-9a-f]{64}$/i.test(row.transaction_hash) &&
        Number.isSafeInteger(Number(row.log_index)) &&
        Number(row.log_index) >= 0 &&
        Number.isSafeInteger(block) &&
        Number.isFinite(timestamp) &&
        (row.side === "buy" || row.side === "sell") &&
        typeof row.account_address === "string" &&
        ethers.utils.isAddress(row.account_address) &&
        /^\d+$/.test(String(row.eth_wei)) &&
        /^\d+$/.test(String(row.token_amount)) &&
        /^\d+$/.test(String(row.price_wei)) &&
        Number(chainId) === CHAIN_CONFIG.chainId &&
        Boolean(curve)
      );
    })
    .map(
      (row): CurveTrade => ({
        side: row.side as CurveTrade["side"],
        txHash: (row.transaction_hash as string).toLowerCase(),
        logIndex: Number(row.log_index),
        account: row.account_address as string,
        ethWei: ethers.BigNumber.from(String(row.eth_wei)),
        tokenAmount: ethers.BigNumber.from(String(row.token_amount)),
        priceWei: ethers.BigNumber.from(String(row.price_wei)),
        blockNumber: Number(row.block_number),
        timestamp: Number(row.block_timestamp),
      }),
    )
    .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
}

function mergeTrades(...groups: CurveTrade[][]): CurveTrade[] {
  const byKey = new Map<string, CurveTrade>();
  for (const trade of groups.flat()) byKey.set(`${trade.txHash}:${trade.logIndex}`, trade);
  return [...byKey.values()]
    .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex)
    .slice(-1_000);
}

function cachedActivity(trades: CurveTrade[]): CurveActivity {
  return {
    trades,
    holders: [],
    holderSupply: ethers.BigNumber.from(0),
    holderBlock: null,
    windowSeconds: ACTIVITY_WINDOW_SECONDS,
    headBlock: trades.at(-1)?.blockNumber ?? 0,
    tradesTruncated: true,
    partial: true,
  };
}

/** Supabase provides an immediate trade snapshot and live inserts while RPC builds the full activity/holder snapshot. */
export const useCurveActivity = (curve?: string | null, token?: string | null) => {
  const { mutate } = useSWRConfig();
  const activity = useSWR(
    curve && token ? activityKey(curve, token) : null,
    ([, c, t]: ActivityKey) => fetchCurveActivity(c, t),
    { refreshInterval: ACTIVITY_REFRESH_MS },
  );
  const recent = useSWR(
    curve && token ? ["launchpad:curve-recent", normalized(curve), normalized(token)] : null,
    ([, c, t]: RecentActivityKey) => fetchRecentCurveActivity(c, t),
    { revalidateOnFocus: false },
  );
  const cached = useSWR(curve && token ? cachedTradesKey(curve, token) : null, fetchCachedTrades, {
    refreshInterval: 30_000,
    revalidateOnFocus: true,
  });
  const refreshCachedTrades = cached.mutate;

  useEffect(() => {
    if (!curve) return;
    const channel = supabase
      .channel(`launchpad-trades:${normalized(curve)}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "launchpad_curve_trades",
          filter: `curve_address=eq.${normalized(curve)}`,
        },
        () => void refreshCachedTrades(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [curve, refreshCachedTrades]);

  useSWR(
    curve && token ? ["launchpad:curve-live", normalized(curve), normalized(token)] : null,
    async () => {
      await mutate<CurveActivity>(
        activityKey(curve as string, token as string),
        (current) =>
          current ? syncCurveTrades(current, curve as string, token as string) : current,
        { revalidate: false },
      );
      return Date.now();
    },
    { refreshInterval: LIVE_TRADE_REFRESH_MS, revalidateOnFocus: false },
  );

  const cachedTrades = cached.data ?? [];
  const recentTrades = recent.data?.trades ?? [];
  const data = activity.data
    ? { ...activity.data, trades: mergeTrades(activity.data.trades, cachedTrades, recentTrades) }
    : cachedTrades.length > 0
      ? { ...cachedActivity(cachedTrades), trades: mergeTrades(cachedTrades, recentTrades) }
      : recent.data
        ? { ...recent.data, trades: mergeTrades(recentTrades, cachedTrades) }
        : undefined;

  return {
    ...activity,
    data,
    isLoading: activity.isLoading,
  };
};
