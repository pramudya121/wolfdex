import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import { BONDING_CURVE_ABI, LAUNCHPAD_FACTORY_ABI } from "@/config/launchpadAbis";
import { factoryAt } from "@/lib/launchpad/chain";
import { getReadProvider } from "@/lib/rpc";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const CHAIN_ID = CHAIN_CONFIG.chainId;
const MAX_BODY_BYTES = 8_192;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 1_000;
const MAX_OFFSET = 2_147_483_647 - MAX_LIMIT;
const MAX_SYNC_PAGES = 10;
const MAX_CURSOR_KEYS = 16;
const MAX_CURSOR_KEY_LENGTH = 64;
const MAX_CURSOR_VALUE_LENGTH = 512;
const PUBLIC_TRADE_COLUMNS =
  "transaction_hash, log_index, block_number, block_timestamp, side, account_address, eth_wei::text, eth_refunded_wei::text, token_amount::text, price_wei::text";
const MAX_BATCH_TXS = 20;
const SECONDS_PER_DAY = 86_400;
const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
const curveInterface = new ethers.utils.Interface(BONDING_CURVE_ABI);
const factoryInterface = new ethers.utils.Interface(LAUNCHPAD_FACTORY_ABI);
const BOUGHT_TOPIC = curveInterface.getEventTopic("Bought").toLowerCase();
const SOLD_TOPIC = curveInterface.getEventTopic("Sold").toLowerCase();

const curveByTokenCache = new Map<string, string>();
const lastExplorerRefresh = new Map<string, number>();
const EXPLORER_REFRESH_COOLDOWN_MS = 5_000;

type TradeRow = {
  chain_id: number;
  curve_address: string;
  token_address: string;
  transaction_hash: string;
  log_index: number;
  block_number: number;
  block_hash: string;
  block_timestamp: number;
  side: "buy" | "sell";
  account_address: string;
  eth_wei: string;
  eth_refunded_wei: string;
  token_amount: string;
  price_wei: string;
};

type ExplorerCursor = Record<string, string | number>;

function isExplorerCursor(value: unknown): value is ExplorerCursor {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.length <= MAX_CURSOR_KEYS &&
    entries.every(
      ([key, item]) =>
        key.length <= MAX_CURSOR_KEY_LENGTH &&
        /^[a-zA-Z0-9_]+$/.test(key) &&
        ((typeof item === "string" && item.length <= MAX_CURSOR_VALUE_LENGTH) ||
          (typeof item === "number" && Number.isSafeInteger(item))),
    )
  );
}

type ExplorerLogItem = {
  block_number?: string | number;
  block_hash?: string;
  block_timestamp?: string;
  transaction_hash?: string;
  index?: string | number;
  data?: string;
  topics?: Array<string | null>;
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * Proxies and preview hosts can rewrite the request origin, so an exact
 * Origin match rejects legitimate same-origin writes. Cross-site browser
 * requests are already blocked by the CORS preflight for JSON bodies; the
 * Fetch Metadata header is the remaining signal to refuse them.
 */
function isCrossSiteRequest(request: Request) {
  return request.headers.get("sec-fetch-site") === "cross-site";
}

async function readBody(request: Request) {
  const declaredSize = request.headers.get("content-length");
  if (declaredSize && (!/^\d+$/.test(declaredSize) || Number(declaredSize) > MAX_BODY_BYTES))
    return null;
  const text = await request.text();
  return text.length <= MAX_BODY_BYTES ? text : null;
}

function normalizeCurve(value: unknown): string | null {
  const curve = typeof value === "string" ? value : "";
  if (!ethers.utils.isAddress(curve) || curve === ethers.constants.AddressZero) return null;
  return ethers.utils.getAddress(curve);
}

/**
 * Server runtimes that cannot reach the chain through ethers (edge/serverless
 * builds drop the Node http transport) still have global fetch, so read the
 * factory directly over JSON-RPC before giving up.
 */
async function readCurveOverRpc(token: string): Promise<string | null> {
  try {
    const response = await fetch(CHAIN_CONFIG.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [
          {
            to: CONTRACTS.LAUNCHPAD_FACTORY,
            data: factoryInterface.encodeFunctionData("getTokenInfo", [token]),
          },
          "latest",
        ],
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { result?: unknown };
    if (typeof payload.result !== "string" || payload.result.length <= 2) return null;
    const decoded = factoryInterface.decodeFunctionResult("getTokenInfo", payload.result);
    return normalizeCurve(decoded.curve ?? decoded[0]);
  } catch {
    return null;
  }
}

async function getCurveForToken(token: string) {
  const cacheKey = token.toLowerCase();
  const cached = curveByTokenCache.get(cacheKey);
  if (cached) return cached;

  let curve = await readCurveOverRpc(token);
  if (!curve) {
    try {
      const info = await factoryAt().getTokenInfo(token);
      curve = normalizeCurve(info.curve ?? info[0]);
    } catch {
      curve = null;
    }
  }
  if (!curve) return null;

  curveByTokenCache.set(cacheKey, curve);
  if (curveByTokenCache.size > 500) {
    const oldest = curveByTokenCache.keys().next().value;
    if (oldest) curveByTokenCache.delete(oldest);
  }
  return curve;
}

/** Falls back to previously indexed trades when the chain lookup is unavailable. */
async function resolveCurveForToken(token: string): Promise<string | null> {
  const fromChain = await getCurveForToken(token);
  if (fromChain) return fromChain;
  try {
    const { data } = await db
      .from("launchpad_curve_trades")
      .select("curve_address")
      .eq("chain_id", CHAIN_ID)
      .eq("token_address", token.toLowerCase())
      .order("block_number", { ascending: false })
      .limit(1);
    const row = Array.isArray(data)
      ? (data[0] as { curve_address?: unknown } | undefined)
      : undefined;
    return normalizeCurve(row?.curve_address);
  } catch {
    return null;
  }
}

function parseCurveLogToRow(
  log: { topics: string[]; data: string; logIndex: number },
  context: {
    curve: string;
    token: string;
    transactionHash: string;
    blockNumber: number;
    blockHash: string;
    blockTimestamp: number;
  },
): TradeRow | null {
  try {
    const parsed = curveInterface.parseLog({ topics: log.topics, data: log.data });
    const values = parsed.args;
    if (parsed.name === "Bought") {
      const refunded = values.ethRefunded as ethers.BigNumber;
      const ethSpent = (values.ethIn as ethers.BigNumber).sub(refunded);
      const tokenAmount = values.tokensOut as ethers.BigNumber;
      if (ethSpent.lte(0) || tokenAmount.lte(0)) return null;
      return {
        chain_id: CHAIN_ID,
        curve_address: context.curve.toLowerCase(),
        token_address: context.token.toLowerCase(),
        transaction_hash: context.transactionHash.toLowerCase(),
        log_index: log.logIndex,
        block_number: context.blockNumber,
        block_hash: context.blockHash.toLowerCase(),
        block_timestamp: context.blockTimestamp,
        side: "buy",
        account_address: String(values.buyer).toLowerCase(),
        eth_wei: ethSpent.toString(),
        eth_refunded_wei: refunded.toString(),
        token_amount: tokenAmount.toString(),
        price_wei: String(values.price),
      };
    }
    if (parsed.name === "Sold") {
      const tokenAmount = values.tokensIn as ethers.BigNumber;
      const ethOut = values.ethOut as ethers.BigNumber;
      if (ethOut.lte(0) || tokenAmount.lte(0)) return null;
      return {
        chain_id: CHAIN_ID,
        curve_address: context.curve.toLowerCase(),
        token_address: context.token.toLowerCase(),
        transaction_hash: context.transactionHash.toLowerCase(),
        log_index: log.logIndex,
        block_number: context.blockNumber,
        block_hash: context.blockHash.toLowerCase(),
        block_timestamp: context.blockTimestamp,
        side: "sell",
        account_address: String(values.seller).toLowerCase(),
        eth_wei: ethOut.toString(),
        eth_refunded_wei: "0",
        token_amount: tokenAmount.toString(),
        price_wei: String(values.price),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function stripPublicTrade(row: TradeRow) {
  return {
    transaction_hash: row.transaction_hash,
    log_index: row.log_index,
    block_number: row.block_number,
    block_timestamp: row.block_timestamp,
    side: row.side,
    account_address: row.account_address,
    eth_wei: row.eth_wei,
    eth_refunded_wei: row.eth_refunded_wei,
    token_amount: row.token_amount,
    price_wei: row.price_wei,
  };
}

async function readSummary(request: Request) {
  const url = new URL(request.url);
  const tokensParam = url.searchParams.get("tokens") ?? "";
  const tokens = [
    ...new Set(
      tokensParam
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter((item) => ethers.utils.isAddress(item))
        .slice(0, 60),
    ),
  ];
  if (tokens.length === 0) return json(200, { windows: {} });

  const since = Math.floor(Date.now() / 1_000) - SECONDS_PER_DAY;
  try {
    const { data, error } = await db
      .from("launchpad_curve_trades")
      .select("token_address, price_wei::text, block_number, log_index, block_timestamp")
      .eq("chain_id", CHAIN_ID)
      .in("token_address", tokens)
      .gte("block_timestamp", since)
      .order("block_number", { ascending: true })
      .order("log_index", { ascending: true })
      .limit(5_000);
    if (error) throw error;

    const windows: Record<string, { trades24h: number; firstPriceWei: string | null }> = {};
    for (const row of data ?? []) {
      const token = String(row.token_address).toLowerCase();
      const entry = windows[token];
      if (!entry) {
        windows[token] = { trades24h: 1, firstPriceWei: String(row.price_wei) };
      } else {
        entry.trades24h += 1;
      }
    }
    return json(200, { windows });
  } catch {
    return json(503, { error: "Could not read trade summary." });
  }
}

async function readTrades(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("summary") === "1") {
    return readSummary(request);
  }
  const token = url.searchParams.get("token") ?? "";
  if (!ethers.utils.isAddress(token))
    return json(400, { error: "A valid token address is required." });
  const offsetParam = url.searchParams.get("offset") ?? "0";
  const offset = Number(offsetParam);
  if (!/^\d+$/.test(offsetParam) || !Number.isSafeInteger(offset) || offset > MAX_OFFSET) {
    return json(400, { error: "A valid offset is required." });
  }
  const rawLimit = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_LIMIT)
    : DEFAULT_LIMIT;
  try {
    const normalizedToken = ethers.utils.getAddress(token);
    const curve = await resolveCurveForToken(normalizedToken);
    // The indexed history must outlive browser state, so fold in the newest explorer page before reading.
    if (curve) await refreshNewestTradesFromExplorer(normalizedToken, curve).catch(() => undefined);
    // Reverse trades by token as well, so a missing chain lookup cannot blank stored history.
    const { data, error, count } = await db
      .from("launchpad_curve_trades")
      .select(PUBLIC_TRADE_COLUMNS, { count: "exact" })
      .eq("chain_id", CHAIN_ID)
      .eq(
        curve ? "curve_address" : "token_address",
        curve ? curve.toLowerCase() : normalizedToken.toLowerCase(),
      )
      .order("block_number", { ascending: false })
      .order("log_index", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    if (count === null) throw new Error("Trade count unavailable");
    return json(200, { trades: data ?? [], totalCount: count });
  } catch {
    return json(503, { error: "Could not read launchpad trades." });
  }
}

async function syncFromExplorer(
  token: string,
  curve: string,
  cursor: ExplorerCursor | null,
  maxPages = MAX_SYNC_PAGES,
  readBack = true,
) {
  const rows: TradeRow[] = [];
  let nextParams: ExplorerCursor | null = cursor;
  let historyComplete = false;

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(`/api/v2/addresses/${curve}/logs`, CHAIN_CONFIG.blockExplorer);
    for (const [key, value] of Object.entries(nextParams ?? {})) {
      url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Explorer returned ${response.status}`);
    const payload = (await response.json()) as {
      items?: ExplorerLogItem[];
      next_page_params?: unknown;
    };
    if (!Array.isArray(payload.items)) throw new Error("Invalid explorer response");

    for (const item of payload.items) {
      const cleanTopics = Array.isArray(item.topics)
        ? item.topics.filter((t): t is string => typeof t === "string" && t.length > 0)
        : [];
      const topic0 = cleanTopics[0]?.toLowerCase();
      if (topic0 !== BOUGHT_TOPIC && topic0 !== SOLD_TOPIC) continue;
      const blockNumber = Number(item.block_number);
      const logIndex = Number(item.index);
      const timestamp = Math.floor(Date.parse(String(item.block_timestamp ?? "")) / 1_000);
      if (
        typeof item.transaction_hash !== "string" ||
        !/^0x[0-9a-f]{64}$/i.test(item.transaction_hash) ||
        typeof item.block_hash !== "string" ||
        !/^0x[0-9a-f]{64}$/i.test(item.block_hash) ||
        typeof item.data !== "string" ||
        !/^0x(?:[0-9a-f]{2})+$/i.test(item.data) ||
        !Number.isSafeInteger(blockNumber) ||
        blockNumber < 0 ||
        !Number.isSafeInteger(logIndex) ||
        logIndex < 0 ||
        !Number.isFinite(timestamp) ||
        timestamp <= 0
      ) {
        continue;
      }
      const parsed = parseCurveLogToRow(
        { topics: cleanTopics, data: item.data, logIndex },
        {
          curve,
          token,
          transactionHash: item.transaction_hash,
          blockNumber,
          blockHash: item.block_hash,
          blockTimestamp: timestamp,
        },
      );
      if (parsed) rows.push(parsed);
    }

    const nextCursor = payload.next_page_params ?? null;
    if (nextCursor === null) {
      nextParams = null;
      historyComplete = true;
      break;
    }
    if (!isExplorerCursor(nextCursor)) throw new Error("Invalid explorer cursor");
    nextParams = nextCursor;
  }

  if (rows.length > 0) {
    const { error } = await db.from("launchpad_curve_trades").upsert(rows, {
      onConflict: "chain_id,transaction_hash,log_index",
      ignoreDuplicates: true,
    });
    if (error) throw error;
  }

  let stored: unknown[] = [];
  if (readBack) {
    const { data, error: readError } = await db
      .from("launchpad_curve_trades")
      .select(PUBLIC_TRADE_COLUMNS)
      .eq("chain_id", CHAIN_ID)
      .eq("curve_address", curve.toLowerCase())
      .order("block_number", { ascending: false })
      .order("log_index", { ascending: false })
      .limit(MAX_LIMIT);
    if (readError) throw readError;
    stored = data ?? [];
  }

  return {
    indexed: rows.length,
    historyComplete,
    nextCursor: nextParams,
    trades: stored,
  };
}

/** Keeps the stored history current without waiting for a browser sync request. */
async function refreshNewestTradesFromExplorer(token: string, curve: string) {
  const key = `${CHAIN_ID}:${curve.toLowerCase()}`;
  const now = Date.now();
  if (now - (lastExplorerRefresh.get(key) ?? 0) < EXPLORER_REFRESH_COOLDOWN_MS) return;
  lastExplorerRefresh.set(key, now);
  if (lastExplorerRefresh.size > 500) {
    const oldest = lastExplorerRefresh.keys().next().value;
    if (oldest) lastExplorerRefresh.delete(oldest);
  }
  try {
    await syncFromExplorer(token, curve, null, 1, false);
  } catch (error) {
    lastExplorerRefresh.delete(key);
    throw error;
  }
}

async function indexTransactions(
  provider: ethers.providers.Provider,
  token: string,
  curve: string,
  hashes: string[],
) {
  const uniqueHashes = [...new Set(hashes.map((hash) => hash.toLowerCase()))].slice(
    0,
    MAX_BATCH_TXS,
  );
  const blockTimestampMap = new Map<number, { hash: string; timestamp: number }>();
  const rows: TradeRow[] = [];

  for (const transactionHash of uniqueHashes) {
    const receipt = await provider.getTransactionReceipt(transactionHash);
    if (!receipt || receipt.status !== 1) continue;
    if (receipt.to?.toLowerCase() !== curve.toLowerCase()) continue;

    let blockMeta = blockTimestampMap.get(receipt.blockNumber);
    if (!blockMeta) {
      const block = await provider.getBlock(receipt.blockNumber);
      if (!block || !/^0x[0-9a-f]{64}$/i.test(block.hash)) continue;
      blockMeta = { hash: block.hash.toLowerCase(), timestamp: block.timestamp };
      blockTimestampMap.set(receipt.blockNumber, blockMeta);
    }

    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== curve.toLowerCase()) continue;
      const parsed = parseCurveLogToRow(
        { topics: log.topics, data: log.data, logIndex: log.logIndex },
        {
          curve,
          token,
          transactionHash: receipt.transactionHash,
          blockNumber: receipt.blockNumber,
          blockHash: blockMeta.hash,
          blockTimestamp: blockMeta.timestamp,
        },
      );
      if (parsed) rows.push(parsed);
    }
  }

  return rows;
}

async function indexTransaction(request: Request) {
  if (isCrossSiteRequest(request)) {
    return json(403, { error: "A same-origin request is required." });
  }
  const bodyText = await readBody(request);
  if (bodyText === null) return json(413, { error: "Request is too large." });
  let body: {
    transactionHash?: unknown;
    transactionHashes?: unknown;
    token?: unknown;
    sync?: unknown;
    nextCursor?: unknown;
  };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(400, { error: "Invalid request body." });
  }
  if (body.nextCursor != null && !isExplorerCursor(body.nextCursor)) {
    return json(400, { error: "A valid explorer cursor is required." });
  }
  if (typeof body.token !== "string" || !ethers.utils.isAddress(body.token)) {
    return json(400, { error: "A valid token address is required." });
  }

  try {
    const token = ethers.utils.getAddress(body.token);
    const curve = await resolveCurveForToken(token);
    if (!curve) return json(404, { error: "Token is not registered with the launchpad factory." });

    if (body.sync === true) {
      return json(200, await syncFromExplorer(token, curve, body.nextCursor ?? null));
    }

    const hashList: string[] = [];
    if (typeof body.transactionHash === "string") {
      if (!/^0x[0-9a-f]{64}$/i.test(body.transactionHash)) {
        return json(400, { error: "A valid transaction hash is required." });
      }
      hashList.push(body.transactionHash);
    } else if (Array.isArray(body.transactionHashes)) {
      for (const candidate of body.transactionHashes.slice(0, MAX_BATCH_TXS)) {
        if (typeof candidate === "string" && /^0x[0-9a-f]{64}$/i.test(candidate)) {
          hashList.push(candidate);
        }
      }
    }

    if (hashList.length === 0) {
      return json(400, { error: "A valid transaction hash or sync flag is required." });
    }

    const provider = getReadProvider();
    const isSingle = typeof body.transactionHash === "string";
    if (isSingle) {
      const receipt = await provider.getTransactionReceipt(hashList[0]);
      if (!receipt) return json(404, { error: "Trade transaction was not found." });
      if (receipt.status !== 1) return json(422, { error: "Trade transaction did not succeed." });
      if (receipt.to?.toLowerCase() !== curve.toLowerCase()) {
        return json(422, { error: "Transaction was not sent to the verified bonding curve." });
      }
    }

    const rows = await indexTransactions(provider, token, curve, hashList);
    if (rows.length === 0) {
      return isSingle
        ? json(422, { error: "Transaction contains no verified bonding-curve trade event." })
        : json(200, { indexed: 0, trades: [] });
    }

    const { error } = await db.from("launchpad_curve_trades").upsert(rows, {
      onConflict: "chain_id,transaction_hash,log_index",
      ignoreDuplicates: true,
    });
    if (error) throw error;
    return json(200, { indexed: rows.length, trades: rows.map(stripPublicTrade) });
  } catch {
    return json(503, { error: "Could not verify or store this bonding-curve trade." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-trades")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => readTrades(request),
      POST: ({ request }: { request: Request }) => indexTransaction(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
