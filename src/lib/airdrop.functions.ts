import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AIRDROP_TASK_KEYS,
  airdropPointsFor,
  todayUtcDate,
  type AirdropTaskKey,
} from "@/lib/airdrop";
import { verifyWalletAuthorization } from "@/lib/walletAuthorization";

/**
 * Shared airdrop leaderboard. Reads are public (wallet addresses are already
 * public on-chain); claims require a signature from the claiming wallet plus a
 * successful on-chain transaction for that task today, and are capped by the
 * database at one claim per task per UTC day and one claim per transaction.
 */

export const AIRDROP_CLAIM_RESOURCE = "airdrop:daily-tasks";
const LEADERBOARD_LIMIT = 50;
const QUERY_TIMEOUT_MS = 6_000;

export interface AirdropLeaderboardEntry {
  rank: number;
  wallet: string;
  totalPoints: number;
  activeDays: number;
  todayPoints: number;
  /** Total points of the wallet ranked directly above, if any. */
  pointsAhead: number | null;
}

export type AirdropLeaderboardResult =
  | {
      status: "ok";
      entries: AirdropLeaderboardEntry[];
      me: AirdropLeaderboardEntry | null;
      myCompletedToday: AirdropTaskKey[];
      participants: number;
      updatedAt: string;
    }
  | { status: "unavailable" };

export type AirdropClaimResult =
  | { status: "claimed"; points: number; txHash: string }
  | { status: "already-claimed"; points: number }
  | { status: "unauthorized" | "unavailable" | "not-verified"; message: string };

interface LeaderboardRow {
  rank_position: number | string;
  wallet: string;
  total_points: number | string;
  active_days: number | string;
  today_points: number | string;
  points_ahead: number | string | null;
  participants: number | string;
}

const walletSchema = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value.toLowerCase());

const authorizationSchema = z.object({
  address: z.string().max(64),
  purpose: z.literal("airdrop-claim"),
  resource: z.literal(AIRDROP_CLAIM_RESOURCE),
  origin: z.string().max(300),
  expiresAt: z.number().int(),
  nonce: z.string().max(80),
  signature: z.string().max(200),
});

async function getDb(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The generated types are refreshed after the migration is applied.
  return supabaseAdmin as unknown as SupabaseClient;
}

function toEntry(row: LeaderboardRow): AirdropLeaderboardEntry {
  return {
    rank: Number(row.rank_position),
    wallet: row.wallet,
    totalPoints: Number(row.total_points),
    activeDays: Number(row.active_days),
    todayPoints: Number(row.today_points),
    pointsAhead: row.points_ahead === null ? null : Number(row.points_ahead),
  };
}

export const getAirdropLeaderboard = createServerFn({ method: "GET" })
  .inputValidator((input: { wallet?: string | null }) => ({
    wallet: input?.wallet ? walletSchema.parse(input.wallet) : null,
  }))
  .handler(async ({ data }): Promise<AirdropLeaderboardResult> => {
    try {
      const db = await getDb();
      const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);

      const [board, today] = await Promise.all([
        db
          .rpc("airdrop_leaderboard", { p_limit: LEADERBOARD_LIMIT, p_wallet: data.wallet })
          .abortSignal(signal),
        data.wallet
          ? db
              .from("airdrop_completions")
              .select("task_key")
              .eq("wallet", data.wallet)
              .eq("day", todayUtcDate())
              .abortSignal(signal)
          : Promise.resolve({ data: [] as { task_key: string }[], error: null }),
      ]);
      if (board.error) throw board.error;
      if (today.error) throw today.error;

      const rows = ((board.data ?? []) as LeaderboardRow[]).map(toEntry);
      const participants = Number((board.data as LeaderboardRow[] | null)?.[0]?.participants ?? 0);
      const me = data.wallet ? (rows.find((row) => row.wallet === data.wallet) ?? null) : null;
      const doneKeys = new Set((today.data ?? []).map((row) => row.task_key));

      return {
        status: "ok",
        entries: rows.filter((row) => row.rank <= LEADERBOARD_LIMIT),
        me,
        myCompletedToday: AIRDROP_TASK_KEYS.filter((key) => doneKeys.has(key)),
        participants,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error(
        "[airdrop] leaderboard unavailable:",
        error instanceof Error ? error.message : error,
      );
      return { status: "unavailable" };
    }
  });

export const claimAirdropTask = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({ taskKey: z.enum(AIRDROP_TASK_KEYS), authorization: authorizationSchema })
      .parse(input),
  )
  .handler(async ({ data }): Promise<AirdropClaimResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = getRequest().headers.get("origin");
    if (!origin) {
      return { status: "unauthorized", message: "A signed same-origin request is required." };
    }

    const signer = verifyWalletAuthorization(
      data.authorization,
      "airdrop-claim",
      origin,
      AIRDROP_CLAIM_RESOURCE,
    );
    if (!signer) {
      return { status: "unauthorized", message: "Wallet signature is invalid or expired." };
    }

    const points = airdropPointsFor(data.taskKey);
    const wallet = signer.toLowerCase();
    const day = todayUtcDate();
    try {
      const db = await getDb();
      const existing = await db
        .from("airdrop_completions")
        .select("task_key")
        .eq("wallet", wallet)
        .eq("day", day)
        .eq("task_key", data.taskKey)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (existing.error) throw existing.error;
      if ((existing.data ?? []).length > 0) return { status: "already-claimed", points };

      const { findTaskTransaction } = await import("@/lib/airdropOnchain");
      const proof = await findTaskTransaction(wallet, data.taskKey, day);
      if (proof.status === "not-found") {
        return {
          status: "not-verified",
          message:
            "No successful transaction for this task found today. Complete it on-chain first.",
        };
      }
      if (proof.status === "unavailable") {
        return {
          status: "unavailable",
          message: "Could not reach the block explorer to verify. Try again shortly.",
        };
      }

      const { data: inserted, error } = await db
        .from("airdrop_completions")
        .upsert(
          { wallet, day, task_key: data.taskKey, points, tx_hash: proof.txHash },
          { onConflict: "wallet,day,task_key", ignoreDuplicates: true },
        )
        .select("task_key")
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (error) throw error;
      return inserted && inserted.length > 0
        ? { status: "claimed", points, txHash: proof.txHash }
        : { status: "already-claimed", points };
    } catch (error) {
      console.error("[airdrop] claim failed:", error instanceof Error ? error.message : error);
      return { status: "unavailable", message: "Leaderboard is offline right now." };
    }
  });
