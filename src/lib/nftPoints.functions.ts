import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { todayUtcDate } from "@/lib/airdrop";
import type { NftPointsEntry, NftPointsResult, NftPointsStats } from "@/lib/nftPoints";

/**
 * Point NFT leaderboard. Access is holder-only: the server checks the OG Passport
 * holder registry before running the ranking query, so wallets that do not hold
 * the passport never receive board data.
 */

const LEADERBOARD_LIMIT = 50;
const QUERY_TIMEOUT_MS = 6_000;

interface LeaderboardRow {
  rank_position: number | string;
  wallet: string;
  nfts: number | string;
  days_held: number | string;
  points_per_day: number | string;
  total_points: number | string;
  points_ahead: number | string | null;
  participants: number | string;
  holder_since: string;
}

interface StatsRow {
  holders: number | string;
  total_nfts: number | string;
  points_per_day: number | string;
  total_points: number | string;
}

const walletSchema = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value.toLowerCase());

function toEntry(row: LeaderboardRow): NftPointsEntry {
  return {
    rank: Number(row.rank_position),
    wallet: row.wallet,
    nfts: Number(row.nfts),
    daysHeld: Number(row.days_held),
    pointsPerDay: Number(row.points_per_day),
    totalPoints: Number(row.total_points),
    pointsAhead: row.points_ahead === null ? null : Number(row.points_ahead),
    holderSince: row.holder_since,
  };
}

export const getNftPointsLeaderboard = createServerFn({ method: "GET" })
  .validator((input: { wallet?: string | null }) => ({
    wallet: input?.wallet ? walletSchema.parse(input.wallet) : null,
  }))
  .handler(async ({ data }): Promise<NftPointsResult> => {
    if (!data.wallet) return { status: "locked", reason: "wallet" };

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);

      const holderRes = await supabaseAdmin
        .from("og_passport_holders")
        .select("wallet")
        .eq("wallet", data.wallet)
        .abortSignal(signal)
        .maybeSingle();
      if (holderRes.error) throw holderRes.error;
      if (!holderRes.data) return { status: "locked", reason: "not-holder" };

      const [board, statsRes] = await Promise.all([
        supabaseAdmin
          .rpc("nft_points_leaderboard", {
            p_limit: LEADERBOARD_LIMIT,
            p_wallet: data.wallet,
          })
          .abortSignal(signal),
        supabaseAdmin.rpc("nft_points_stats").abortSignal(signal),
      ]);
      if (board.error) throw board.error;
      if (statsRes.error) throw statsRes.error;

      const rows = ((board.data ?? []) as LeaderboardRow[]).map(toEntry);
      const me = rows.find((row) => row.wallet === data.wallet) ?? null;
      if (!me) return { status: "locked", reason: "not-holder" };

      const participants = Number((board.data as LeaderboardRow[] | null)?.[0]?.participants ?? 0);
      const statsRow = (statsRes.data as StatsRow[] | null)?.[0];
      const stats: NftPointsStats = {
        holders: Number(statsRow?.holders ?? participants),
        totalNfts: Number(statsRow?.total_nfts ?? 0),
        pointsPerDay: Number(statsRow?.points_per_day ?? 0),
        totalPoints: Number(statsRow?.total_points ?? 0),
      };

      return {
        status: "ok",
        today: todayUtcDate(),
        entries: rows.filter((row) => row.rank <= LEADERBOARD_LIMIT),
        me,
        participants,
        stats,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error(
        "[nft-points] leaderboard unavailable:",
        error instanceof Error ? error.message : error,
      );
      return { status: "unavailable" };
    }
  });
