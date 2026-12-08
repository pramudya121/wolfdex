import { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import { PAIR_ABI } from "@/config/abis";
import { CHAIN_CONFIG } from "@/config/contracts";
import { getReadProvider } from "@/lib/rpc";
import { subscribeBlocks } from "@/lib/liveBlocks";

/**
 * Per-pair OHLC candles built from the pair's `Swap` events.
 *
 * Strategy:
 *  1. Page through the explorer's indexed on-chain Swap logs to backfill
 *     the complete pair history, saving the pagination cursor as it goes.
 *  2. Derive token0/token1 prices and aggregate swaps into interval candles.
 *  3. Catch up from the read-only RPC and subscribe to new blocks for live updates.
 *  4. Cache candles and indexing progress so chart re-opens can resume quickly.
 *
 * The recent pass paints the chart while historical pages are being indexed.
 */

export interface Candle {
  t: number; // unix seconds (bucket start)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // in token1 units (the "quote" token)
}

/** Recent pass gives the chart something to paint while older blocks are indexed. */
const FAST_LOOKBACK = 1500;
/** Keep live catch-up eth_getLogs requests below public-RPC range limits. */
const LOG_CHUNK_BLOCKS = 2000;
const CACHE_TTL = 90_000;
const historyRequests = new Map<string, Promise<{ candles: Candle[]; indexedThrough: number }>>();
const SWAP_TOPIC = ethers.utils.id("Swap(address,uint256,uint256,uint256,uint256,address)");

type PageCursor = Record<string, string | number>;

interface CacheEntry {
  candles: Candle[];
  fetchedAt: number;
  indexedThrough: number;
  nextPageParams: PageCursor | null;
  historyComplete: boolean;
  pair: string;
  interval: number;
  invert: boolean;
}

function cacheKey(pair: string, interval: number, invert: boolean) {
  return `wolfdex.ohlc.${pair.toLowerCase()}.${interval}.${invert ? "1" : "0"}.v3`;
}

function readCache(pair: string, interval: number, invert: boolean): CacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(cacheKey(pair, interval, invert));
    if (!raw) return null;
    const c = JSON.parse(raw) as CacheEntry;
    if (
      !Array.isArray(c.candles) ||
      !Number.isFinite(c.fetchedAt) ||
      !Number.isFinite(c.indexedThrough) ||
      typeof c.historyComplete !== "boolean"
    )
      return null;
    return c;
  } catch {
    return null;
  }
}

function writeCache(c: CacheEntry) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(cacheKey(c.pair, c.interval, c.invert), JSON.stringify(c));
  } catch {
    /* quota */
  }
}

type PricePoint = { t: number; price: number; vol: number };

async function toPoints(
  logs: ethers.Event[],
  provider: ethers.providers.Provider,
  invert: boolean,
): Promise<PricePoint[]> {
  // Batch block timestamp lookups (10 at a time) — most RPCs are
  // fast for getBlock but we still avoid serial waterfalls.
  const blockNums = Array.from(new Set(logs.map((l) => l.blockNumber)));
  const tsMap = new Map<number, number>();
  const CHUNK = 10;
  for (let i = 0; i < blockNums.length; i += CHUNK) {
    const slice = blockNums.slice(i, i + CHUNK);
    const blocks = await Promise.all(slice.map((b) => provider.getBlock(b).catch(() => null)));
    slice.forEach((b, idx) => {
      if (blocks[idx]) tsMap.set(b, blocks[idx]!.timestamp);
    });
  }

  // Build per-swap price points
  const points: PricePoint[] = [];
  for (const log of logs) {
    const ts = tsMap.get(log.blockNumber);
    if (!ts) continue;
    const a0In = log.args!.amount0In as ethers.BigNumber;
    const a1In = log.args!.amount1In as ethers.BigNumber;
    const a0Out = log.args!.amount0Out as ethers.BigNumber;
    const a1Out = log.args!.amount1Out as ethers.BigNumber;
    // Net token0 / token1 movement: positive = into pool
    const t0 = parseFloat(ethers.utils.formatEther(a0In.sub(a0Out)));
    const t1 = parseFloat(ethers.utils.formatEther(a1In.sub(a1Out)));
    if (t0 === 0 || t1 === 0) continue;
    // price of token0 in token1: -t1/t0 if direction reverses, magnitude is what we want
    const price = Math.abs(t1) / Math.abs(t0);
    const final = invert ? (price === 0 ? 0 : 1 / price) : price;
    const vol = invert ? Math.abs(t0) : Math.abs(t1);
    if (!isFinite(final) || final <= 0) continue;
    points.push({ t: ts, price: final, vol });
  }

  return points;
}

interface ExplorerLog {
  block_timestamp: string;
  data: string;
  topics: Array<string | null>;
}

function toExplorerPoints(logs: ExplorerLog[], invert: boolean): PricePoint[] {
  const points: PricePoint[] = [];
  for (const log of logs) {
    if (log.topics[0]?.toLowerCase() !== SWAP_TOPIC.toLowerCase()) continue;
    const [a0In, a1In, a0Out, a1Out] = ethers.utils.defaultAbiCoder.decode(
      ["uint256", "uint256", "uint256", "uint256"],
      log.data,
    ) as [ethers.BigNumber, ethers.BigNumber, ethers.BigNumber, ethers.BigNumber];
    const t0 = parseFloat(ethers.utils.formatEther(a0In.sub(a0Out)));
    const t1 = parseFloat(ethers.utils.formatEther(a1In.sub(a1Out)));
    if (t0 === 0 || t1 === 0) continue;
    const price = Math.abs(t1) / Math.abs(t0);
    const final = invert ? 1 / price : price;
    const vol = invert ? Math.abs(t0) : Math.abs(t1);
    const timestamp = Math.floor(Date.parse(log.block_timestamp) / 1000);
    if (!Number.isFinite(final) || final <= 0 || !Number.isFinite(timestamp)) continue;
    points.push({ t: timestamp, price: final, vol });
  }
  return points;
}

function bucketize(points: PricePoint[], interval: number): Candle[] {
  const buckets = new Map<number, PricePoint[]>();
  for (const p of points) {
    const bucket = Math.floor(p.t / interval) * interval;
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket)!.push(p);
  }
  const out: Candle[] = [];
  const sortedBuckets = [...buckets.keys()].sort((a, b) => a - b);
  for (const b of sortedBuckets) {
    const pts = buckets.get(b)!.sort((a, b) => a.t - b.t);
    const open = pts[0].price;
    const close = pts[pts.length - 1].price;
    let high = open,
      low = open,
      vol = 0;
    for (const p of pts) {
      if (p.price > high) high = p.price;
      if (p.price < low) low = p.price;
      vol += p.vol;
    }
    out.push({ t: b, open, high, low, close, volume: vol });
  }
  return out;
}

/** Merge freshly built candles into an existing series (same bucket ⇒ combine). */
function mergeCandles(base: Candle[], extra: Candle[], extraIsOlder = false): Candle[] {
  if (extra.length === 0) return base;
  const map = new Map(base.map((c) => [c.t, { ...c }]));
  for (const c of extra) {
    const prev = map.get(c.t);
    if (!prev) map.set(c.t, c);
    else
      map.set(c.t, {
        t: c.t,
        open: extraIsOlder ? c.open : prev.open,
        close: extraIsOlder ? prev.close : c.close,
        high: Math.max(prev.high, c.high),
        low: Math.min(prev.low, c.low),
        volume: prev.volume + c.volume,
      });
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}

export function usePairOHLC(
  pairAddress: string | null,
  options?: { interval?: number; invert?: boolean },
) {
  const interval = options?.interval ?? 3600; // 1h candles by default
  const invert = options?.invert ?? false;

  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestBlock, setLatestBlock] = useState(0);
  const loadingRef = useRef(false);

  /** Load all indexed Swap events, then use the RPC for small live catch-up ranges. */
  const backfillHistory = useCallback(
    async (head: number, cached: CacheEntry | null) => {
      if (!pairAddress) return;
      const requestKey = cacheKey(pairAddress, interval, invert);
      const pending = historyRequests.get(requestKey);
      if (pending) return pending;
      const request = (async () => {
        const provider = getReadProvider();
        const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
        let indexedThrough = Math.min(cached?.indexedThrough ?? head, head);
        let nextPageParams = cached?.nextPageParams ?? null;
        let historyComplete = cached?.historyComplete ?? false;
        let merged = cached?.candles ?? [];

        while (!historyComplete) {
          const url = new URL(`${CHAIN_CONFIG.blockExplorer}/api/v2/addresses/${pairAddress}/logs`);
          url.searchParams.set("topic", SWAP_TOPIC);
          for (const [key, value] of Object.entries(nextPageParams ?? {})) {
            url.searchParams.set(key, String(value));
          }
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Explorer history request failed (${response.status})`);
          const page = (await response.json()) as {
            items?: ExplorerLog[];
            next_page_params?: PageCursor | null;
          };
          const pageCandles = bucketize(toExplorerPoints(page.items ?? [], invert), interval);
          merged = mergeCandles(merged, pageCandles, true);
          nextPageParams = page.next_page_params ?? null;
          historyComplete = nextPageParams === null;
          writeCache({
            candles: merged,
            fetchedAt: Date.now(),
            indexedThrough,
            nextPageParams,
            historyComplete,
            pair: pairAddress,
            interval,
            invert,
          });
          setCandles(merged);
        }

        let cursor = indexedThrough + 1;
        while (cursor <= head) {
          const end = Math.min(cursor + LOG_CHUNK_BLOCKS - 1, head);
          const logs = await pair.queryFilter(pair.filters.Swap(), cursor, end);
          if (logs.length > 0) {
            const chunk = bucketize(await toPoints(logs, provider, invert), interval);
            merged = mergeCandles(merged, chunk);
          }
          indexedThrough = end;
          cursor = end + 1;
          writeCache({
            candles: merged,
            fetchedAt: Date.now(),
            indexedThrough,
            nextPageParams: null,
            historyComplete: true,
            pair: pairAddress,
            interval,
            invert,
          });
          setCandles(merged);
        }
        return { candles: merged, indexedThrough };
      })();
      historyRequests.set(requestKey, request);
      try {
        return await request;
      } finally {
        if (historyRequests.get(requestKey) === request) historyRequests.delete(requestKey);
      }
    },
    [pairAddress, interval, invert],
  );

  const fetchOnce = useCallback(
    async (force = false) => {
      if (!pairAddress) return;
      const cached = readCache(pairAddress, interval, invert);
      if (cached) setCandles(cached.candles);
      loadingRef.current = true;
      setLoading(true);
      setError(null);
      let retries = 0;
      const attempt = async (): Promise<boolean> => {
        try {
          const provider = getReadProvider();
          const head = await provider.getBlockNumber();
          setLatestBlock(head);
          const currentCache = readCache(pairAddress, interval, invert);
          if (
            !force &&
            currentCache &&
            currentCache.historyComplete &&
            currentCache.indexedThrough >= head &&
            Date.now() - currentCache.fetchedAt <= CACHE_TTL
          ) {
            setCandles(currentCache.candles);
            return true;
          }

          if (!currentCache || currentCache.candles.length === 0) {
            const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
            const from = Math.max(0, head - FAST_LOOKBACK);
            const recentLogs = await pair.queryFilter(pair.filters.Swap(), from, head);
            if (recentLogs.length > 0) {
              setCandles(bucketize(await toPoints(recentLogs, provider, invert), interval));
            }
          }

          const result = await backfillHistory(head, currentCache);
          if (result) {
            writeCache({
              candles: result.candles,
              fetchedAt: Date.now(),
              indexedThrough: result.indexedThrough,
              nextPageParams: null,
              historyComplete: true,
              pair: pairAddress,
              interval,
              invert,
            });
            setCandles(result.candles);
          }
          return true;
        } catch (e: unknown) {
          if (retries < 2) {
            retries += 1;
            await new Promise((r) => setTimeout(r, 2500 * retries));
            return attempt();
          }
          setError(e instanceof Error ? e.message : "Failed to load price history");
          return false;
        }
      };
      try {
        await attempt();
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [pairAddress, interval, invert, backfillHistory],
  );

  // When pair/interval/invert changes, clear stale candles before refetch
  // so the chart shows a clean loading state instead of mismatched data.
  useEffect(() => {
    setCandles([]);
    fetchOnce(false);
  }, [fetchOnce]);

  // Live: on each new block, pull only the Swap logs since the last read
  // and fold them into the series — the last candle updates in place.
  const headRef = useRef(0);
  headRef.current = latestBlock;
  useEffect(() => {
    if (!pairAddress) return;
    let busy = false;
    return subscribeBlocks(async (head) => {
      const from = headRef.current;
      if (loadingRef.current || busy || from === 0 || head <= from) return;
      busy = true;
      try {
        const provider = getReadProvider();
        const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
        const logs = await pair.queryFilter(pair.filters.Swap(), from + 1, head);
        headRef.current = head;
        setLatestBlock(head);
        if (logs.length === 0) return;
        const fresh = bucketize(await toPoints(logs, provider, invert), interval);
        setCandles((prev) => {
          const merged = mergeCandles(prev, fresh);
          writeCache({
            candles: merged,
            fetchedAt: Date.now(),
            indexedThrough: head,
            nextPageParams: null,
            historyComplete: true,
            pair: pairAddress,
            interval,
            invert,
          });
          return merged;
        });
      } catch {
        /* keep current candles; next block retries */
      } finally {
        busy = false;
      }
    });
  }, [pairAddress, interval, invert]);

  return { candles, loading, error, latestBlock, refresh: () => fetchOnce(true) };
}
