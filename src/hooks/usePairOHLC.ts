import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";
import { ERC20_ABI, PAIR_ABI } from "@/config/abis";
import { getReadProvider } from "@/lib/rpc";
import { subscribeBlocks } from "@/lib/liveBlocks";

/**
 * Per-pair OHLC candles built from the pair's `Swap` events.
 *
 * Strategy:
 *  1. Load persisted on-chain Swap logs from Supabase and resume the shared
 *     explorer indexer until the pair's complete history has been stored.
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
const pairDecimalsRequests = new Map<string, Promise<[number, number]>>();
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
  return `wolfdex.ohlc.${pair.toLowerCase()}.${interval}.${invert ? "1" : "0"}.v6`;
}

async function getPairTokenDecimals(
  pairAddress: string,
  provider: ethers.providers.Provider,
): Promise<[number, number]> {
  const key = pairAddress.toLowerCase();
  const cached = pairDecimalsRequests.get(key);
  if (cached) return cached;

  const request = (async (): Promise<[number, number]> => {
    const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
    const [token0, token1] = await Promise.all([pair.token0(), pair.token1()]);
    const readDecimals = async (address: string): Promise<number> => {
      try {
        const value = await new ethers.Contract(address, ERC20_ABI, provider).decimals();
        const decimals = Number(value);
        return Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : 18;
      } catch {
        return 18;
      }
    };
    return Promise.all([readDecimals(token0), readDecimals(token1)]);
  })();

  pairDecimalsRequests.set(key, request);
  try {
    return await request;
  } catch (error) {
    if (pairDecimalsRequests.get(key) === request) pairDecimalsRequests.delete(key);
    throw error;
  }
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

type PricePoint = { t: number; price: number; vol: number; blockNumber: number; logIndex: number };

function makePricePoint(
  timestamp: number,
  amount0In: ethers.BigNumber,
  amount1In: ethers.BigNumber,
  amount0Out: ethers.BigNumber,
  amount1Out: ethers.BigNumber,
  token0Decimals: number,
  token1Decimals: number,
  invert: boolean,
  blockNumber: number,
  logIndex: number,
): PricePoint | null {
  const raw0 = amount0In.gte(amount0Out) ? amount0In.sub(amount0Out) : amount0Out.sub(amount0In);
  const raw1 = amount1In.gte(amount1Out) ? amount1In.sub(amount1Out) : amount1Out.sub(amount1In);
  if (raw0.isZero() || raw1.isZero()) return null;

  const amount0 = Number(ethers.utils.formatUnits(raw0, token0Decimals));
  const amount1 = Number(ethers.utils.formatUnits(raw1, token1Decimals));
  if (!Number.isFinite(amount0) || !Number.isFinite(amount1) || amount0 <= 0 || amount1 <= 0)
    return null;

  const price = amount1 / amount0;
  const final = invert ? 1 / price : price;
  const volume = invert ? amount0 : amount1;
  if (!Number.isFinite(final) || final <= 0) return null;
  return { t: timestamp, price: final, vol: volume, blockNumber, logIndex };
}

async function toPoints(
  logs: ethers.Event[],
  provider: ethers.providers.Provider,
  token0Decimals: number,
  token1Decimals: number,
  invert: boolean,
): Promise<PricePoint[]> {
  const blockNums = Array.from(new Set(logs.map((log) => log.blockNumber)));
  const tsMap = new Map<number, number>();
  const CHUNK = 10;
  for (let i = 0; i < blockNums.length; i += CHUNK) {
    const slice = blockNums.slice(i, i + CHUNK);
    const blocks = await Promise.all(slice.map((block) => provider.getBlock(block)));
    slice.forEach((block, index) => {
      if (!blocks[index]) throw new Error(`Failed to load block ${block}`);
      tsMap.set(block, blocks[index].timestamp);
    });
  }

  const points: PricePoint[] = [];
  for (const log of logs) {
    const timestamp = tsMap.get(log.blockNumber);
    if (!timestamp) continue;
    const point = makePricePoint(
      timestamp,
      log.args!.amount0In as ethers.BigNumber,
      log.args!.amount1In as ethers.BigNumber,
      log.args!.amount0Out as ethers.BigNumber,
      log.args!.amount1Out as ethers.BigNumber,
      token0Decimals,
      token1Decimals,
      invert,
      log.blockNumber,
      log.logIndex,
    );
    if (point) points.push(point);
  }
  return points;
}

interface ExplorerLog {
  block_timestamp: string;
  block_number: string | number;
  index: string | number;
  data: string;
  topics: Array<string | null>;
}

function toExplorerPoints(
  logs: ExplorerLog[],
  token0Decimals: number,
  token1Decimals: number,
  invert: boolean,
): PricePoint[] {
  const points: PricePoint[] = [];
  for (const log of logs) {
    if (log.topics[0]?.toLowerCase() !== SWAP_TOPIC.toLowerCase()) continue;
    const [amount0In, amount1In, amount0Out, amount1Out] = ethers.utils.defaultAbiCoder.decode(
      ["uint256", "uint256", "uint256", "uint256"],
      log.data,
    ) as [ethers.BigNumber, ethers.BigNumber, ethers.BigNumber, ethers.BigNumber];
    const timestamp = Math.floor(Date.parse(log.block_timestamp) / 1000);
    if (!Number.isFinite(timestamp)) continue;
    const point = makePricePoint(
      timestamp,
      amount0In,
      amount1In,
      amount0Out,
      amount1Out,
      token0Decimals,
      token1Decimals,
      invert,
      Number(log.block_number),
      Number(log.index),
    );
    if (point) points.push(point);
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
    const pts = buckets
      .get(b)!
      .sort((a, b) => a.t - b.t || a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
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

function resampleCandles(candles: Candle[], interval: number): Candle[] {
  if (interval <= 60 || candles.length === 0) return candles;
  const buckets = new Map<number, Candle>();
  for (const candle of candles) {
    const t = Math.floor(candle.t / interval) * interval;
    const previous = buckets.get(t);
    if (!previous) {
      buckets.set(t, { ...candle, t });
      continue;
    }
    buckets.set(t, {
      t,
      open: previous.open,
      high: Math.max(previous.high, candle.high),
      low: Math.min(previous.low, candle.low),
      close: candle.close,
      volume: previous.volume + candle.volume,
    });
  }
  return [...buckets.values()];
}

export function usePairOHLC(
  pairAddress: string | null,
  options?: { interval?: number; invert?: boolean },
) {
  const requestedInterval = options?.interval ?? 3600;
  const interval = 60;
  const invert = options?.invert ?? false;

  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestBlock, setLatestBlock] = useState(0);
  const loadingRef = useRef(false);

  /** Load all indexed Swap events, then use the RPC for small live catch-up ranges. */
  const backfillHistory = useCallback(
    async (head: number, cached: CacheEntry | null, tokenDecimals: [number, number]) => {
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
        let merged: Candle[] = cached?.candles ?? [];

        if (!historyComplete) {
          type StoredPage = {
            items?: ExplorerLog[];
            totalCount?: number;
            nextOffset?: number | null;
          };
          const readPage = async (offset: number): Promise<StoredPage> => {
            const response = await fetch(
              `/api/public/pair-history?pair=${encodeURIComponent(pairAddress)}&offset=${offset}`,
            );
            if (!response.ok) throw new Error(`Stored history request failed (${response.status})`);
            return (await response.json()) as StoredPage;
          };
          const firstPage = await readPage(0);
          const pageCount = Math.ceil(
            (firstPage.totalCount ?? firstPage.items?.length ?? 0) / 1_000,
          );
          const storedPages = [firstPage];
          for (let pageStart = 1; pageStart < pageCount; pageStart += 5) {
            const offsets = Array.from(
              { length: Math.min(5, pageCount - pageStart) },
              (_, index) => (pageStart + index) * 1_000,
            );
            storedPages.push(...(await Promise.all(offsets.map(readPage))));
          }
          for (const storedPage of storedPages) {
            const storedItems = storedPage.items ?? [];
            if (storedItems.length === 0) continue;
            merged = mergeCandles(
              merged,
              bucketize(
                toExplorerPoints(storedItems, tokenDecimals[0], tokenDecimals[1], invert),
                interval,
              ),
            );
            setCandles(merged);
          }
        }

        while (!historyComplete) {
          const response = await fetch("/api/public/pair-history", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pair: pairAddress }),
          });
          if (!response.ok) throw new Error(`Explorer history request failed (${response.status})`);
          const page = (await response.json()) as {
            items?: ExplorerLog[];
            historyComplete?: boolean;
          };
          const pageCandles = bucketize(
            toExplorerPoints(page.items ?? [], tokenDecimals[0], tokenDecimals[1], invert),
            interval,
          );
          merged = mergeCandles(merged, pageCandles, true);
          historyComplete = page.historyComplete === true;
          nextPageParams = null;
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
            const chunk = bucketize(
              await toPoints(logs, provider, tokenDecimals[0], tokenDecimals[1], invert),
              interval,
            );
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
          const tokenDecimals = await getPairTokenDecimals(pairAddress, provider);
          try {
            const response = await fetch(
              `/api/public/pair-history?pair=${encodeURIComponent(pairAddress)}&recent=1`,
            );
            if (response.ok) {
              const recent = (await response.json()) as { items?: ExplorerLog[] };
              const recentCandles = bucketize(
                toExplorerPoints(recent.items ?? [], tokenDecimals[0], tokenDecimals[1], invert),
                interval,
              );
              if (recentCandles.length > 0) {
                setCandles((current) => mergeCandles(current, recentCandles));
              }
            }
          } catch {
            // Continue with the existing explorer and RPC history sources.
          }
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
              setCandles(
                bucketize(
                  await toPoints(recentLogs, provider, tokenDecimals[0], tokenDecimals[1], invert),
                  interval,
                ),
              );
            }
          }

          const result = await backfillHistory(head, currentCache, tokenDecimals);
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
        for (let cursor = from + 1; cursor <= head; ) {
          const end = Math.min(cursor + LOG_CHUNK_BLOCKS - 1, head);
          const logs = await pair.queryFilter(pair.filters.Swap(), cursor, end);
          if (logs.length > 0) {
            const tokenDecimals = await getPairTokenDecimals(pairAddress, provider);
            const fresh = bucketize(
              await toPoints(logs, provider, tokenDecimals[0], tokenDecimals[1], invert),
              interval,
            );
            setCandles((prev) => {
              const merged = mergeCandles(prev, fresh);
              writeCache({
                candles: merged,
                fetchedAt: Date.now(),
                indexedThrough: end,
                nextPageParams: null,
                historyComplete: true,
                pair: pairAddress,
                interval,
                invert,
              });
              return merged;
            });
          }
          headRef.current = end;
          setLatestBlock(end);
          cursor = end + 1;
        }
      } catch {
        /* keep current candles; next block retries */
      } finally {
        busy = false;
      }
    });
  }, [pairAddress, interval, invert]);

  const visibleCandles = useMemo(
    () => resampleCandles(candles, requestedInterval),
    [candles, requestedInterval],
  );

  return { candles: visibleCandles, loading, error, latestBlock, refresh: () => fetchOnce(true) };
}
