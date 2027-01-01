import { createFileRoute } from "@tanstack/react-router";
import { BigNumber, ethers } from "ethers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { multicall } from "@/lib/multicall";
import { getReadProvider } from "@/lib/rpc";

const CHAIN_ID = CHAIN_CONFIG.chainId;
const SNAPSHOT_TTL_MS = 60_000;
const MAX_HOLDERS = 50;
const MAX_CANDIDATES = 150;
const db = supabaseAdmin as unknown as SupabaseClient;

const FACTORY_ABI = [
  "function getTokenInfo(address token) view returns (address curve, address creator)",
];
const ERC20_BALANCE_ABI = ["function balanceOf(address account) view returns (uint256)"];

type HolderRow = {
  holder_address: string;
  balance_raw: string;
  rank: number;
  fetched_at: string;
};

type SnapshotInput = {
  holder_address: string;
  balance_raw: string;
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=20, stale-while-revalidate=60",
    },
  });
}

function isAddress(value: unknown): value is string {
  return typeof value === "string" && /^0x[a-f\d]{40}$/i.test(value);
}

function normalizeRows(rows: Array<Record<string, unknown>>): HolderRow[] {
  return rows.flatMap((row, index) => {
    const address = typeof row.holder_address === "string" ? row.holder_address.toLowerCase() : "";
    const balance = row.balance_raw == null ? "" : String(row.balance_raw);
    const rank = Number.isInteger(row.rank) ? Number(row.rank) : index + 1;
    const fetchedAt =
      typeof row.fetched_at === "string" ? row.fetched_at : new Date().toISOString();
    if (!/^0x[a-f\d]{40}$/.test(address) || !/^\d+$/.test(balance) || rank < 1) return [];
    return [{ holder_address: address, balance_raw: balance, rank, fetched_at: fetchedAt }];
  });
}

async function readSnapshot(token: string): Promise<HolderRow[]> {
  const { data, error } = await db
    .from("token_holder_snapshots")
    // Cast numeric to text so large balances never lose precision or become scientific notation.
    .select("holder_address, balance_raw::text, rank, fetched_at")
    .eq("chain_id", CHAIN_ID)
    .eq("token_address", token)
    .order("rank", { ascending: true })
    .limit(MAX_HOLDERS);
  if (error) throw error;
  return normalizeRows((data ?? []) as Array<Record<string, unknown>>);
}

async function storeSnapshot(token: string, holders: SnapshotInput[]): Promise<HolderRow[]> {
  if (holders.length === 0) return [];
  const fetchedAt = new Date().toISOString();
  const records = holders.slice(0, MAX_HOLDERS).map((holder, index) => ({
    chain_id: CHAIN_ID,
    token_address: token,
    holder_address: holder.holder_address.toLowerCase(),
    balance_raw: holder.balance_raw,
    rank: index + 1,
    fetched_at: fetchedAt,
  }));
  const { error } = await db
    .from("token_holder_snapshots")
    .upsert(records, { onConflict: "chain_id,token_address,holder_address" });
  if (error) throw error;
  const currentAddresses = records.map((row) => row.holder_address).join(",");
  const { error: pruneError } = await db
    .from("token_holder_snapshots")
    .delete()
    .eq("chain_id", CHAIN_ID)
    .eq("token_address", token)
    .not("holder_address", "in", `(${currentAddresses})`);
  if (pruneError) throw pruneError;
  return records.map((row) => ({
    holder_address: row.holder_address,
    balance_raw: row.balance_raw,
    rank: row.rank,
    fetched_at: row.fetched_at,
  }));
}

function parseExplorerHolders(items: unknown[]): SnapshotInput[] {
  return items.slice(0, MAX_HOLDERS).flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const holder = item as { address?: { hash?: unknown }; value?: unknown };
    const address =
      typeof holder.address?.hash === "string" ? holder.address.hash.toLowerCase() : "";
    const balance =
      typeof holder.value === "string" || typeof holder.value === "number"
        ? String(holder.value)
        : "";
    if (!/^0x[a-f\d]{40}$/.test(address) || !/^\d+$/.test(balance) || balance.length > 78)
      return [];
    return [{ holder_address: address, balance_raw: balance }];
  });
}

async function fetchExplorerHolders(token: string): Promise<SnapshotInput[] | null> {
  try {
    const explorerUrl = new URL(`/api/v2/tokens/${token}/holders`, CHAIN_CONFIG.blockExplorer);
    explorerUrl.searchParams.set("items_count", String(MAX_HOLDERS));
    const response = await fetch(explorerUrl, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return null;
    const payload = (await response.json()) as { items?: unknown };
    if (!Array.isArray(payload.items)) return null;
    return parseExplorerHolders(payload.items);
  } catch {
    return null;
  }
}

/**
 * Reads live balances for every wallet that has traded or held this token.
 * Explorer indexing can lag behind a fresh trade, so this keeps the top
 * holders accurate even before the explorer catches up.
 */
async function fetchChainHolders(
  token: string,
  seedAddresses: string[],
): Promise<SnapshotInput[] | null> {
  try {
    const provider = getReadProvider();
    const factory = new ethers.Contract(CONTRACTS.LAUNCHPAD_FACTORY, FACTORY_ABI, provider);
    let curve = "";
    try {
      const info = await factory.getTokenInfo(ethers.utils.getAddress(token));
      const raw = info.curve ?? info[0];
      curve = typeof raw === "string" ? raw.toLowerCase() : "";
    } catch {
      curve = "";
    }

    const candidates = new Set<string>();
    for (const address of seedAddresses) {
      if (isAddress(address)) candidates.add(address.toLowerCase());
    }

    const { data, error } = await db
      .from("launchpad_curve_trades")
      .select("account_address")
      .eq("chain_id", CHAIN_ID)
      .eq("token_address", token)
      .order("block_number", { ascending: false })
      .limit(1_000);
    if (!error) {
      for (const row of data ?? []) {
        const address = (row as { account_address?: unknown }).account_address;
        if (isAddress(address)) candidates.add(address.toLowerCase());
      }
    }

    const addresses = [...candidates]
      .filter((address) => address !== ethers.constants.AddressZero && address !== curve)
      .slice(0, MAX_CANDIDATES);
    if (addresses.length === 0) return [];

    const results = await multicall<string>(
      addresses.map((address) => ({
        target: token,
        abi: ERC20_BALANCE_ABI,
        functionName: "balanceOf",
        args: [address],
      })),
    );

    return addresses
      .map((address, index) => {
        const result = results[index];
        if (!result?.success || result.result == null) return null;
        try {
          return { holder_address: address, balance: BigNumber.from(result.result) };
        } catch {
          return null;
        }
      })
      .filter((entry): entry is { holder_address: string; balance: BigNumber } => entry !== null)
      .filter((entry) => entry.balance.gt(0))
      .sort((a, b) => (a.balance.gt(b.balance) ? -1 : a.balance.lt(b.balance) ? 1 : 0))
      .slice(0, MAX_HOLDERS)
      .map((entry) => ({
        holder_address: entry.holder_address,
        balance_raw: entry.balance.toString(),
      }));
  } catch {
    return null;
  }
}

async function loadSnapshot(token: string, forceRefresh = false) {
  const cached = await readSnapshot(token);
  const freshAt = cached[0]?.fetched_at ? Date.parse(cached[0].fetched_at) : 0;
  if (!forceRefresh && cached.length > 0 && Date.now() - freshAt < SNAPSHOT_TTL_MS) {
    return { holders: cached, source: "supabase" };
  }

  const explorerHolders = await fetchExplorerHolders(token);
  const seeds = [
    ...cached.map((row) => row.holder_address),
    ...(explorerHolders ?? []).map((row) => row.holder_address),
  ];
  const chainHolders = await fetchChainHolders(token, seeds);

  if (chainHolders && chainHolders.length > 0) {
    const stored = await storeSnapshot(token, chainHolders).catch(() => null);
    return { holders: stored ?? chainHolders, source: "chain" };
  }
  if (explorerHolders && explorerHolders.length > 0) {
    const stored = await storeSnapshot(token, explorerHolders).catch(() => null);
    return { holders: stored ?? explorerHolders, source: "explorer" };
  }
  if (cached.length > 0) return { holders: cached, source: "supabase-stale" };
  return { holders: [], source: "empty" };
}

async function handleGet(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!isAddress(token)) return json(400, { error: "A valid token address is required." });
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const normalizedToken = token.toLowerCase();
  try {
    return json(200, await loadSnapshot(normalizedToken, forceRefresh));
  } catch {
    try {
      const cached = await readSnapshot(normalizedToken);
      if (cached.length > 0) return json(200, { holders: cached, source: "supabase-stale" });
    } catch {
      // Return a controlled error when neither the explorer nor cache can serve data.
    }
    return json(503, { error: "Top holder data is temporarily unavailable." });
  }
}

export const Route = createFileRoute("/api/public/token-holders")({
  server: { handlers: { GET: ({ request }: { request: Request }) => handleGet(request) } },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
