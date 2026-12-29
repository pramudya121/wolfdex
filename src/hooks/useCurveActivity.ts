import { useCallback, useEffect } from "react";
import { ethers } from "ethers";
import useSWR, { useSWRConfig } from "swr";
import { CHAIN_CONFIG } from "@/config/contracts";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ACTIVITY_WINDOW_SECONDS,
  fetchCurveActivity,
  syncCurveTrades,
  type CurveActivity,
  type CurveTrade,
} from "@/lib/launchpad/chain";

const ACTIVITY_REFRESH_MS = 60_000;
const LIVE_TRADE_REFRESH_MS = 6_000;
const EXPLORER_SYNC_COOLDOWN_MS = 60_000;

const lastSyncAttemptByCurve = new Map<string, number>();

type ActivityKey = [string, string, string];
type CachedTradesKey = [string, string, string, number];
type CachedTradeRow = {
  transaction_hash: unknown;
  log_index: unknown;
  block_number: unknown;
  block_timestamp: unknown;
  side: unknown;
  account_address: unknown;
  eth_wei: unknown;
  eth_refunded_wei?: unknown;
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

function parseTradeRows(rows: CachedTradeRow[]): CurveTrade[] {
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
        timestamp > 0 &&
        (row.side === "buy" || row.side === "sell") &&
        typeof row.account_address === "string" &&
        ethers.utils.isAddress(row.account_address) &&
        /^\d+$/.test(String(row.eth_wei)) &&
        /^\d+$/.test(String(row.token_amount)) &&
        /^\d+$/.test(String(row.price_wei))
      );
    })
    .map((row): CurveTrade => {
      const refundedRaw = String(row.eth_refunded_wei ?? "0");
      return {
        side: row.side as CurveTrade["side"],
        txHash: (row.transaction_hash as string).toLowerCase(),
        logIndex: Number(row.log_index),
        account: row.account_address as string,
        ethWei: ethers.BigNumber.from(String(row.eth_wei)),
        ethRefundedWei: /^\d+$/.test(refundedRaw)
          ? ethers.BigNumber.from(refundedRaw)
          : ethers.constants.Zero,
        tokenAmount: ethers.BigNumber.from(String(row.token_amount)),
        priceWei: ethers.BigNumber.from(String(row.price_wei)),
        blockNumber: Number(row.block_number),
        timestamp: Number(row.block_timestamp),
      };
    })
    .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
}

async function fetchCachedTradesViaApi(token: string): Promise<CurveTrade[] | null> {
  try {
    const response = await fetch(
      `/api/public/launchpad-trades?token=${encodeURIComponent(token)}&limit=1000`,
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as { trades?: CachedTradeRow[] };
    if (!Array.isArray(payload.trades)) return null;
    return parseTradeRows(payload.trades);
  } catch {
    return null;
  }
}

async function fetchCachedTrades([, curve, token, chainId]: CachedTradesKey): Promise<
  CurveTrade[]
> {
  const apiTrades = await fetchCachedTradesViaApi(token);
  if (apiTrades !== null) return apiTrades;

  const db = supabase as unknown as SupabaseClient;
  const rows: CachedTradeRow[] = [];
  const pageSize = 1_000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await db
      .from("launchpad_curve_trades")
      .select(
        "transaction_hash, log_index, block_number, block_timestamp, side, account_address, eth_wei, eth_refunded_wei, token_amount, price_wei",
      )
      .eq("chain_id", chainId)
      .eq("curve_address", curve)
      .order("block_number", { ascending: false })
      .order("log_index", { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as CachedTradeRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return parseTradeRows(rows);
}

function mergeTrades(...groups: CurveTrade[][]): CurveTrade[] {
  const byKey = new Map<string, CurveTrade>();
  for (const trade of groups.flat()) {
    byKey.set(`${trade.txHash.toLowerCase()}:${trade.logIndex}`, trade);
  }
  return [...byKey.values()].sort(
    (a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex,
  );
}

function cachedActivity(trades: CurveTrade[], fullHistory: boolean): CurveActivity {
  const firstTs = trades[0]?.timestamp ?? 0;
  const latestTs = trades.at(-1)?.timestamp ?? 0;
  const spanSeconds =
    firstTs > 0 && latestTs > firstTs ? latestTs - firstTs : ACTIVITY_WINDOW_SECONDS;
  return {
    trades,
    holders: [],
    holderSupply: ethers.BigNumber.from(0),
    holderBlock: null,
    windowSeconds: fullHistory ? Math.max(ACTIVITY_WINDOW_SECONDS, spanSeconds) : spanSeconds,
    headBlock: trades.at(-1)?.blockNumber ?? 0,
    tradesTruncated: !fullHistory,
    partial: true,
    fullHistory,
  };
}

/**
 * Supabase provides the full, fast trade history (backfilled from the block explorer
 * and kept fresh by every buy/sell POST + Realtime), while RPC tops up live blocks.
 */
export const useCurveActivity = (curve?: string | null, token?: string | null) => {
  const { mutate } = useSWRConfig();
  const cached = useSWR(curve && token ? cachedTradesKey(curve, token) : null, fetchCachedTrades, {
    refreshInterval: 30_000,
    revalidateOnFocus: true,
  });
  const activity = useSWR(
    curve && token ? activityKey(curve, token) : null,
    ([, c, t]: ActivityKey) => fetchCurveActivity(c, t),
    { refreshInterval: ACTIVITY_REFRESH_MS },
  );
  const refreshCachedTrades = cached.mutate;

  // Backfill complete historical curve trades into Supabase once per curve cooldown window.
  useEffect(() => {
    if (!curve || !token || typeof window === "undefined") return;
    const key = normalized(curve);
    const lastAttempt = lastSyncAttemptByCurve.get(key) ?? 0;
    if (Date.now() - lastAttempt < EXPLORER_SYNC_COOLDOWN_MS) return;
    lastSyncAttemptByCurve.set(key, Date.now());

    let cancelled = false;
    void fetch("/api/public/launchpad-trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, sync: true }),
    })
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const payload = (await response.json()) as { trades?: CachedTradeRow[] };
        if (Array.isArray(payload.trades) && !cancelled) {
          const syncedTrades = parseTradeRows(payload.trades);
          void refreshCachedTrades((current) => mergeTrades(current ?? [], syncedTrades), {
            revalidate: false,
          });
        }
      })
      .catch(() => {
        lastSyncAttemptByCurve.delete(key);
      });

    return () => {
      cancelled = true;
    };
  }, [curve, token, refreshCachedTrades]);

  useEffect(() => {
    if (!curve) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`launchpad-trades:${normalized(curve)}:${Math.random().toString(36).slice(2)}`)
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
    } catch {
      // Realtime may be unavailable when client env points to a different project.
    }
    return () => {
      if (channel) void supabase.removeChannel(channel);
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

  const addConfirmedTrade = useCallback(
    (trade: CurveTrade) => {
      if (!curve || !token) return;
      void refreshCachedTrades((current) => mergeTrades(current ?? [], [trade]), {
        revalidate: false,
      });
    },
    [curve, token, refreshCachedTrades],
  );

  const cachedTrades = cached.data ?? [];
  const hasCachedData = cached.data !== undefined;
  const mergedTrades = mergeTrades(activity.data?.trades ?? [], cachedTrades);
  const fullHistory = hasCachedData && (cachedTrades.length > 0 || !activity.isLoading);

  const data = activity.data
    ? {
        ...activity.data,
        trades: mergedTrades,
        fullHistory: fullHistory || activity.data.fullHistory,
        windowSeconds: fullHistory
          ? Math.max(ACTIVITY_WINDOW_SECONDS, activity.data.windowSeconds)
          : activity.data.windowSeconds,
        tradesTruncated: fullHistory ? false : activity.data.tradesTruncated,
      }
    : hasCachedData
      ? cachedActivity(mergedTrades, fullHistory)
      : undefined;

  return {
    ...activity,
    data,
    isLoading: !hasCachedData && activity.isLoading,
    isRefreshing: activity.isLoading || cached.isValidating,
    addConfirmedTrade,
    refreshCachedTrades,
  };
};
