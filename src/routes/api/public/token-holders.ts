import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAIN_CONFIG } from "@/config/contracts";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const CHAIN_ID = CHAIN_CONFIG.chainId;
const SNAPSHOT_TTL_MS = 5 * 60_000;
const db = supabaseAdmin as unknown as SupabaseClient;

type HolderRow = {
  holder_address: string;
  balance_raw: string | number;
  rank: number;
  fetched_at: string;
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

function isAddress(value: string | null): value is string {
  return !!value && /^0x[a-f\d]{40}$/i.test(value);
}

async function readSnapshot(token: string) {
  const { data, error } = await db
    .from("token_holder_snapshots")
    .select("holder_address, balance_raw, rank, fetched_at")
    .eq("chain_id", CHAIN_ID)
    .eq("token_address", token)
    .order("rank", { ascending: true })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as HolderRow[];
}

async function loadSnapshot(token: string, forceRefresh = false) {
  const cached = await readSnapshot(token);
  const freshAt = cached[0]?.fetched_at ? Date.parse(cached[0].fetched_at) : 0;
  if (!forceRefresh && cached.length > 0 && Date.now() - freshAt < SNAPSHOT_TTL_MS) {
    return { holders: cached, source: "supabase" };
  }

  const explorerUrl = new URL(`/api/v2/tokens/${token}/holders`, CHAIN_CONFIG.blockExplorer);
  explorerUrl.searchParams.set("items_count", "50");
  const response = await fetch(explorerUrl, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Explorer returned ${response.status}`);
  const payload = (await response.json()) as { items?: unknown[] };
  if (!Array.isArray(payload.items))
    throw new Error("Explorer returned an invalid holder response");

  const fetchedAt = new Date().toISOString();
  const rows = payload.items.slice(0, 50).flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const holder = item as { address?: { hash?: unknown }; value?: unknown };
    const address =
      typeof holder.address?.hash === "string" ? holder.address.hash.toLowerCase() : "";
    const balance =
      typeof holder.value === "string" || typeof holder.value === "number"
        ? String(holder.value)
        : "";
    if (!/^0x[a-f\d]{40}$/.test(address) || !/^\d+$/.test(balance) || balance.length > 78)
      return [];
    return [
      {
        chain_id: CHAIN_ID,
        token_address: token,
        holder_address: address,
        balance_raw: balance,
        rank: index + 1,
        fetched_at: fetchedAt,
      },
    ];
  });
  if (rows.length === 0) {
    if (cached.length > 0) return { holders: cached, source: "supabase-stale" };
    return { holders: [], source: "explorer" };
  }
  const { error } = await db.from("token_holder_snapshots").upsert(rows, {
    onConflict: "chain_id,token_address,holder_address",
  });
  if (error) throw error;
  const currentAddresses = rows.map((row) => row.holder_address).join(",");
  const { error: pruneError } = await db
    .from("token_holder_snapshots")
    .delete()
    .eq("chain_id", CHAIN_ID)
    .eq("token_address", token)
    .not("holder_address", "in", `(${currentAddresses})`);
  if (pruneError) throw pruneError;
  return {
    holders: rows.map(({ holder_address, balance_raw, rank, fetched_at }) => ({
      holder_address,
      balance_raw,
      rank,
      fetched_at,
    })),
    source: "explorer",
  };
}

async function handleGet(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!isAddress(token)) return json(400, { error: "A valid token address is required." });
  const forceRefresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return json(200, await loadSnapshot(token.toLowerCase(), forceRefresh));
  } catch {
    try {
      const cached = await readSnapshot(token.toLowerCase());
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
