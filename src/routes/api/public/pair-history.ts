import { createFileRoute } from "@tanstack/react-router";
import { ethers } from "ethers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PAIR_ABI } from "@/config/abis";
import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import { getReadProvider } from "@/lib/rpc";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const CHAIN_ID = 4441;
const SWAP_TOPIC = "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const PAGE_SIZE = 1_000;
const db = supabaseAdmin as unknown as SupabaseClient;

type ExplorerLog = {
  block_number: string | number;
  block_hash: string;
  block_timestamp: string;
  transaction_hash: string;
  index: string | number;
  data: string;
  topics: Array<string | null>;
};

type PageParams = Record<string, string | number>;

class PairNotVerifiedError extends Error {}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function isPair(value: unknown): value is string {
  return typeof value === "string" && /^0x[a-f\d]{40}$/i.test(value);
}

function validSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && parsed.origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isExplorerLog(value: unknown): value is ExplorerLog {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ExplorerLog>;
  return (
    (typeof item.block_number === "string" || typeof item.block_number === "number") &&
    typeof item.block_hash === "string" &&
    /^0x[a-f\d]{64}$/i.test(item.block_hash) &&
    typeof item.block_timestamp === "string" &&
    Number.isFinite(Date.parse(item.block_timestamp)) &&
    typeof item.transaction_hash === "string" &&
    /^0x[a-f\d]{64}$/i.test(item.transaction_hash) &&
    (typeof item.index === "string" || typeof item.index === "number") &&
    typeof item.data === "string" &&
    /^0x(?:[a-f\d]{2})+$/i.test(item.data) &&
    Array.isArray(item.topics) &&
    item.topics[0]?.toLowerCase() === SWAP_TOPIC
  );
}

async function readStored(pair: string, offset: number, recent = false) {
  const { data, error, count } = await db
    .from("pair_swap_events")
    .select("block_number, block_timestamp, transaction_hash, log_index, data, topics", {
      count: recent ? undefined : "exact",
    })
    .eq("chain_id", CHAIN_ID)
    .eq("pair_address", pair)
    .order("block_number", { ascending: !recent })
    .order("log_index", { ascending: !recent })
    .range(offset, offset + (recent ? 99 : PAGE_SIZE - 1));
  if (error) throw error;
  const items = (data ?? []).map((row) => ({
    block_number: row.block_number,
    block_timestamp: new Date(Number(row.block_timestamp) * 1000).toISOString(),
    transaction_hash: row.transaction_hash,
    index: row.log_index,
    data: row.data,
    topics: row.topics as string[],
  }));
  return {
    items,
    totalCount: count ?? items.length,
    nextOffset: items.length === (recent ? 100 : PAGE_SIZE) ? offset + items.length : null,
  };
}

async function syncNextPage(pair: string) {
  const { data: state, error: stateError } = await db
    .from("pair_swap_indexer_state")
    .select("next_page_params, history_complete")
    .eq("chain_id", CHAIN_ID)
    .eq("pair_address", pair)
    .maybeSingle();
  if (stateError) throw stateError;
  if (state?.history_complete) return { items: [], historyComplete: true };
  if (!state) {
    const pairFactory = String(
      await new ethers.Contract(pair, PAIR_ABI, getReadProvider()).factory(),
    );
    if (pairFactory.toLowerCase() !== CONTRACTS.FACTORY.toLowerCase()) {
      throw new PairNotVerifiedError();
    }
  }

  const url = new URL(`${CHAIN_CONFIG.blockExplorer}/api/v2/addresses/${pair}/logs`);
  url.searchParams.set("topic", SWAP_TOPIC);
  const params = (state?.next_page_params ?? null) as PageParams | null;
  for (const [key, value] of Object.entries(params ?? {})) {
    if (/^[a-zA-Z0-9_]+$/.test(key) && (typeof value === "string" || typeof value === "number")) {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Explorer returned ${response.status}`);
  const page = (await response.json()) as {
    items?: unknown[];
    next_page_params?: PageParams | null;
  };
  if (!Array.isArray(page.items) || page.items.length > 1_000) {
    throw new Error("Explorer returned an invalid log page");
  }
  const logs = page.items.filter(isExplorerLog);
  const rows = logs.map((log) => ({
    chain_id: CHAIN_ID,
    pair_address: pair,
    transaction_hash: log.transaction_hash.toLowerCase(),
    log_index: Number(log.index),
    block_number: Number(log.block_number),
    block_hash: log.block_hash.toLowerCase(),
    block_timestamp: Math.floor(Date.parse(log.block_timestamp) / 1000),
    data: log.data.toLowerCase(),
    topics: log.topics.map((topic) => topic?.toLowerCase() ?? null),
  }));
  if (
    rows.some(
      (row) => !Number.isSafeInteger(row.log_index) || !Number.isSafeInteger(row.block_number),
    )
  ) {
    throw new Error("Explorer returned out-of-range block metadata");
  }
  if (rows.length > 0) {
    const { error } = await db.from("pair_swap_events").upsert(rows, {
      onConflict: "chain_id,pair_address,transaction_hash,log_index",
      ignoreDuplicates: true,
    });
    if (error) throw error;
  }

  const nextPageParams = page.next_page_params ?? null;
  const historyComplete = nextPageParams === null;
  const { error: saveStateError } = await db.from("pair_swap_indexer_state").upsert(
    {
      chain_id: CHAIN_ID,
      pair_address: pair,
      next_page_params: nextPageParams,
      history_complete: historyComplete,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "chain_id,pair_address" },
  );
  if (saveStateError) throw saveStateError;
  const items = logs.map(
    ({ block_number, block_timestamp, transaction_hash, index, data, topics }) => ({
      block_number,
      block_timestamp,
      transaction_hash,
      index,
      data,
      topics,
    }),
  );
  return { items, historyComplete };
}

async function handleGet(request: Request) {
  const url = new URL(request.url);
  const pair = url.searchParams.get("pair");
  const offsetParam = url.searchParams.get("offset") ?? "0";
  const offset = Number(offsetParam);
  const recent = url.searchParams.get("recent") === "1";
  if (
    !isPair(pair) ||
    !/^\d+$/.test(offsetParam) ||
    !Number.isSafeInteger(offset) ||
    offset > (recent ? 0 : 10_000_000)
  ) {
    return json(400, { error: "A valid pair and offset are required." });
  }
  try {
    const result = await readStored(pair.toLowerCase(), offset, recent);
    return json(200, result);
  } catch {
    return json(503, { error: "Could not load stored on-chain history." });
  }
}

async function handlePost(request: Request) {
  if (!validSameOrigin(request)) return json(403, { error: "A same-origin request is required." });
  let body: { pair?: unknown };
  try {
    const text = await request.text();
    if (text.length > 2_048) return json(413, { error: "Request is too large." });
    body = JSON.parse(text) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  if (!isPair(body.pair)) return json(400, { error: "A valid pair address is required." });
  try {
    return json(200, await syncNextPage(body.pair.toLowerCase()));
  } catch (error) {
    if (error instanceof PairNotVerifiedError) {
      return json(422, { error: "The address is not a pair from the configured factory." });
    }
    return json(503, { error: "Could not index on-chain Swap events. Please retry." });
  }
}

export const Route = createFileRoute("/api/public/pair-history")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleGet(request),
      POST: ({ request }: { request: Request }) => handlePost(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
