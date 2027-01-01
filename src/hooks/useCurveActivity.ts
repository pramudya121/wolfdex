import { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import useSWR, { useSWRConfig } from "swr";
import { CHAIN_CONFIG } from "@/config/contracts";
import { supabase } from "@/integrations/supabase/client";
import {
  ACTIVITY_WINDOW_SECONDS,
  fetchCurveActivity,
  syncCurveTrades,
  type CurveActivity,
  type CurveTrade,
} from "@/lib/launchpad/chain";

const ACTIVITY_REFRESH_MS = 60_000;
const LIVE_TRADE_REFRESH_MS = 6_000;
const PAGE_SIZE = 1_000;
const MAX_PAGES = 10_000;

type ActivityKey = [string, string, string];
type CachedTradesKey = [string, string, string, number];
type ExplorerCursor = Record<string, unknown>;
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

const previewTradesKey = ([, curve, token, chainId]: CachedTradesKey) =>
  ["launchpad:curve-preview-trades", curve, token, chainId] as const;

// Numbers from JSON may already have lost precision. Only accept safe numbers or
// decimal strings, and only convert strings to numbers where the result is safe.
function decimalString(value: unknown): string | null {
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  return null;
}

function safeInteger(value: unknown): number | null {
  const decimal = decimalString(value);
  if (decimal === null) return null;
  const result = Number(decimal);
  return Number.isSafeInteger(result) ? result : null;
}

function canonicalCursorValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (Array.isArray(value)) return value.map(canonicalCursorValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonicalCursorValue(item)]),
    );
  }
  throw new Error("Invalid or unsafe explorer cursor");
}

function parseTradeRows(rows: unknown[]): CurveTrade[] {
  return rows.map((value): CurveTrade => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Invalid trade row");
    }
    const row = value as CachedTradeRow;
    const logIndex = safeInteger(row.log_index);
    const blockNumber = safeInteger(row.block_number);
    const timestamp = safeInteger(row.block_timestamp);
    const ethWei = decimalString(row.eth_wei);
    const refundedWei = decimalString(row.eth_refunded_wei ?? "0");
    const tokenAmount = decimalString(row.token_amount);
    const priceWei = decimalString(row.price_wei);
    if (
      typeof row.transaction_hash !== "string" ||
      !/^0x[0-9a-f]{64}$/i.test(row.transaction_hash) ||
      logIndex === null ||
      blockNumber === null ||
      timestamp === null ||
      timestamp === 0 ||
      (row.side !== "buy" && row.side !== "sell") ||
      typeof row.account_address !== "string" ||
      !ethers.utils.isAddress(row.account_address) ||
      ethWei === null ||
      refundedWei === null ||
      tokenAmount === null ||
      priceWei === null
    ) {
      throw new Error("Invalid or unsafe trade row");
    }
    return {
      side: row.side,
      txHash: row.transaction_hash.toLowerCase(),
      logIndex,
      account: row.account_address,
      ethWei: ethers.BigNumber.from(ethWei),
      ethRefundedWei: ethers.BigNumber.from(refundedWei),
      tokenAmount: ethers.BigNumber.from(tokenAmount),
      priceWei: ethers.BigNumber.from(priceWei),
      blockNumber,
      timestamp,
    };
  });
}

export async function fetchCachedTrades(
  [, , token]: CachedTradesKey,
  signal?: AbortSignal,
  onFirstPage?: (trades: CurveTrade[]) => void,
): Promise<CurveTrade[]> {
  const trades: CurveTrade[] = [];
  const seen = new Set<string>();
  let totalCount: number | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const offset = page * PAGE_SIZE;
    const response = await fetch(
      `/api/public/launchpad-trades?token=${encodeURIComponent(token)}&limit=${PAGE_SIZE}&offset=${offset}`,
      { signal },
    );
    if (!response.ok) throw new Error(`Trade history request failed (${response.status})`);
    const payload = (await response.json()) as { trades?: unknown; totalCount?: unknown } | null;
    const count = safeInteger(payload?.totalCount);
    if (
      !payload ||
      !Array.isArray(payload.trades) ||
      count === null ||
      (totalCount !== null && count !== totalCount)
    ) {
      throw new Error("Invalid or changing trade history response");
    }
    totalCount = count;
    if (payload.trades.length !== Math.min(PAGE_SIZE, Math.max(0, count - offset))) {
      throw new Error("Incomplete trade history page");
    }
    for (const trade of parseTradeRows(payload.trades)) {
      const key = `${trade.txHash}:${trade.logIndex}`;
      if (seen.has(key)) throw new Error("Duplicate trade in paginated history");
      seen.add(key);
      trades.push(trade);
    }
    if (trades.length === count) return mergeTrades(trades);
    // Pages are newest first, so the first one can be shown while older ones load.
    if (page === 0) onFirstPage?.(mergeTrades(trades));
  }
  throw new Error("Trade history pagination limit exceeded");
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

/** The API supplies indexed trades, while RPC tops up live blocks and holders. */
export const useCurveActivity = (curve?: string | null, token?: string | null) => {
  const { mutate } = useSWRConfig();
  const historyKey = curve && token ? `${normalized(curve)}:${normalized(token)}` : null;
  const [completedHistoryKey, setCompletedHistoryKey] = useState<string | null>(null);
  const cached = useSWR(
    curve && token ? cachedTradesKey(curve, token) : null,
    (key: CachedTradesKey) =>
      fetchCachedTrades(key, undefined, (trades) => {
        // Writing to the fetcher's own key would make SWR discard the full result.
        void mutate(previewTradesKey(key), trades, { revalidate: false });
      }),
    { refreshInterval: 30_000, revalidateOnFocus: true },
  );
  const preview = useSWR<CurveTrade[]>(
    curve && token ? previewTradesKey(cachedTradesKey(curve, token)) : null,
    null,
  );
  // Keep receipt-confirmed trades in a separate cache that GET revalidation cannot replace.
  const confirmed = useSWR<CurveTrade[]>(
    curve && token
      ? ["launchpad:curve-confirmed-trades", normalized(curve), normalized(token)]
      : null,
    null,
  );
  const activity = useSWR(
    curve && token ? activityKey(curve, token) : null,
    ([, c, t]: ActivityKey) => fetchCurveActivity(c, t),
    { refreshInterval: ACTIVITY_REFRESH_MS },
  );
  const refreshCachedTrades = cached.mutate;
  const addToConfirmedTrades = confirmed.mutate;

  // Each response may index another explorer page. Only a successful GET after
  // the final response proves that the entire indexed history has been read.
  useEffect(() => {
    if (!curve || !token || !historyKey || typeof window === "undefined") return;
    const controller = new AbortController();
    let cancelled = false;
    setCompletedHistoryKey(null);

    void (async () => {
      let nextCursor: ExplorerCursor | null = null;
      const seenCursors = new Set<string>();
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const response = await fetch("/api/public/launchpad-trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, sync: true, ...(nextCursor ? { nextCursor } : {}) }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Explorer sync failed (${response.status})`);
        const payload = (await response.json()) as {
          trades?: unknown;
          nextCursor?: unknown;
          historyComplete?: unknown;
        } | null;
        if (cancelled) return;
        if (
          !payload ||
          !Array.isArray(payload.trades) ||
          typeof payload.historyComplete !== "boolean"
        ) {
          throw new Error("Invalid explorer sync response");
        }
        const syncedTrades = parseTradeRows(payload.trades);
        await refreshCachedTrades((current) => mergeTrades(current ?? [], syncedTrades), {
          revalidate: false,
        });
        if (cancelled) return;
        const fetchedTrades = await fetchCachedTrades(
          cachedTradesKey(curve, token),
          controller.signal,
        );
        if (cancelled) return;
        await refreshCachedTrades(fetchedTrades, { revalidate: false });
        if (cancelled) return;
        if (payload.historyComplete) {
          setCompletedHistoryKey(historyKey);
          return;
        }
        if (
          !payload.nextCursor ||
          typeof payload.nextCursor !== "object" ||
          Array.isArray(payload.nextCursor)
        ) {
          throw new Error("Missing explorer cursor");
        }
        nextCursor = payload.nextCursor as ExplorerCursor;
        const cursorKey = JSON.stringify(canonicalCursorValue(nextCursor));
        if (seenCursors.has(cursorKey)) throw new Error("Repeated explorer cursor");
        seenCursors.add(cursorKey);
      }
      throw new Error("Explorer sync pagination limit exceeded");
    })().catch(() => {
      // Keep any cached/RPC trades visible as partial on failure or cancellation.
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [curve, token, historyKey, refreshCachedTrades]);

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

  // Writing an undefined snapshot for an unloaded key makes SWR drop the
  // in-flight activity response, so live sync only runs once activity exists.
  const activityRef = useRef<CurveActivity | undefined>(activity.data);
  activityRef.current = activity.data;
  const activityMutateRef = useRef(activity.mutate);
  activityMutateRef.current = activity.mutate;

  useSWR(
    curve && token ? ["launchpad:curve-live", normalized(curve), normalized(token)] : null,
    async () => {
      const current = activityRef.current;
      if (!current) return Date.now();
      try {
        const next = await syncCurveTrades(current, curve as string, token as string);
        if (next !== current) {
          await activityMutateRef.current(next, { revalidate: false });
        }
      } catch {
        // Keep the last good snapshot; the next tick retries.
      }
      return Date.now();
    },
    { refreshInterval: LIVE_TRADE_REFRESH_MS, revalidateOnFocus: false },
  );

  const addConfirmedTrade = useCallback(
    (trade: CurveTrade) => {
      if (!curve || !token) return;
      void addToConfirmedTrades((current) => mergeTrades(current ?? [], [trade]), {
        revalidate: false,
      });
    },
    [curve, token, addToConfirmedTrades],
  );

  // The preview only stands in until a complete (or explorer-synced) result exists,
  // so it can never restore trades that a later refresh has removed.
  const availableTrades = cached.data ?? preview.data;
  const cachedTrades = availableTrades ?? [];
  const hasCachedData = availableTrades !== undefined || confirmed.data !== undefined;
  const mergedTrades = mergeTrades(confirmed.data ?? [], activity.data?.trades ?? [], cachedTrades);
  const fullHistory = historyKey !== null && completedHistoryKey === historyKey;

  const data = activity.data
    ? {
        ...activity.data,
        trades: mergedTrades,
        fullHistory,
        windowSeconds: fullHistory
          ? Math.max(ACTIVITY_WINDOW_SECONDS, activity.data.windowSeconds)
          : activity.data.windowSeconds,
        tradesTruncated: !fullHistory,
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
