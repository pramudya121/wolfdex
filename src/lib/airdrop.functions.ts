import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  AIRDROP_TASK_KEYS,
  airdropPointsFor,
  buildRecentUtcDays,
  isAirdropTaskKey,
  todayUtcDate,
  type AirdropTaskKey,
} from "@/lib/airdrop";
import { applyOgMultiplier } from "@/lib/ogPassport";
import { isSameOriginRequest } from "@/lib/launchpad/community";
import { verifyWalletAuthorization } from "@/lib/walletAuthorization";

/**
 * Shared airdrop leaderboard, eligibility scanner, and verified daily claim API.
 * Reads are public (wallet addresses and transactions are already public
 * on-chain); claims require a same-origin signed wallet authorization plus a
 * successful on-chain transaction for that task today, and are capped by the
 * database at one claim per task per UTC day and one claim per transaction.
 */

export const AIRDROP_CLAIM_RESOURCE = "airdrop:daily-tasks";
const LEADERBOARD_LIMIT = 50;
const RECENT_HISTORY_DAYS = 14;
const RECENT_CLAIMS_LIMIT = 20;
const QUERY_TIMEOUT_MS = 6_000;

export interface AirdropLeaderboardEntry {
  rank: number;
  wallet: string;
  totalPoints: number;
  activeDays: number;
  todayPoints: number;
  streakDays: number;
  lastClaimAt: string;
  /** Total points of the wallet ranked directly above, if any. */
  pointsAhead: number | null;
  /** Active airdrop multiplier (1.25 for OG Passport holders, 1 otherwise). */
  multiplier: number;
}

export interface AirdropStats {
  participants: number;
  totalClaims: number;
  totalPoints: number;
  claimsToday: number;
  /** Wallets currently holding the OG Passport and boosting points. */
  holders: number;
}

export interface AirdropClaimProof {
  taskKey: AirdropTaskKey;
  day: string;
  points: number;
  txHash: string;
  createdAt: string;
}

export interface AirdropDaySummary {
  day: string;
  points: number;
  tasksCompleted: number;
}

export type AirdropLeaderboardResult =
  | {
      status: "ok";
      today: string;
      entries: AirdropLeaderboardEntry[];
      me: AirdropLeaderboardEntry | null;
      myCompletedToday: AirdropTaskKey[];
      myTodayClaims: AirdropClaimProof[];
      myRecentClaims: AirdropClaimProof[];
      myRecentDays: AirdropDaySummary[];
      participants: number;
      stats: AirdropStats;
      /** Multiplier applied to the connected wallet (1.25 for OG Passport holders). */
      myMultiplier: number;
      updatedAt: string;
    }
  | { status: "unavailable" };

export type AirdropEligibilityResult =
  | {
      status: "ok";
      ready: Partial<Record<AirdropTaskKey, string>>;
      checkedAt: string;
    }
  | { status: "unavailable" };

export type AirdropClaimResult =
  | {
      status: "claimed";
      points: number;
      basePoints: number;
      multiplier: number;
      txHash: string;
    }
  | {
      status: "already-claimed";
      points: number;
      basePoints: number;
      multiplier: number;
      txHash?: string;
    }
  | { status: "unauthorized" | "unavailable" | "not-verified"; message: string };

interface LeaderboardRow {
  rank_position: number | string;
  wallet: string;
  total_points: number | string;
  active_days: number | string;
  today_points: number | string;
  streak_days: number | string;
  last_claim_at: string;
  points_ahead: number | string | null;
  participants: number | string;
  multiplier: number | string;
}

interface StatsRow {
  participants: number | string;
  total_claims: number | string;
  total_points: number | string;
  claims_today: number | string;
  holders: number | string;
}

const walletSchema = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value.toLowerCase());

/** Matches WalletAuthorization produced by createWalletAuthorization (no `purpose` field). */
export const airdropAuthorizationSchema = z.object({
  address: z.string().max(64),
  resource: z.literal(AIRDROP_CLAIM_RESOURCE),
  origin: z.string().max(300),
  expiresAt: z.number().int().safe(),
  nonce: z.string().regex(/^[0-9a-f]{32}$/i),
  signature: z.string().regex(/^0x[0-9a-f]{130}$/i),
});

export const airdropClaimInputSchema = z.object({
  taskKey: z.enum(AIRDROP_TASK_KEYS),
  authorization: airdropAuthorizationSchema,
});

function toEntry(row: LeaderboardRow): AirdropLeaderboardEntry {
  return {
    rank: Number(row.rank_position),
    wallet: row.wallet,
    totalPoints: Number(row.total_points),
    activeDays: Number(row.active_days),
    todayPoints: Number(row.today_points),
    streakDays: Number(row.streak_days ?? 0),
    lastClaimAt: row.last_claim_at,
    pointsAhead: row.points_ahead === null ? null : Number(row.points_ahead),
    multiplier: Number(row.multiplier ?? 1) || 1,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export const getAirdropLeaderboard = createServerFn({ method: "GET" })
  .inputValidator((input: { wallet?: string | null }) => ({
    wallet: input?.wallet ? walletSchema.parse(input.wallet) : null,
  }))
  .handler(async ({ data }): Promise<AirdropLeaderboardResult> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);
      const today = todayUtcDate();
      const recentDays = buildRecentUtcDays(RECENT_HISTORY_DAYS, today);
      const earliestDay = recentDays[0] ?? today;

      const [board, statsRes, recent, holderRes] = await Promise.all([
        supabaseAdmin
          .rpc("airdrop_leaderboard", {
            p_limit: LEADERBOARD_LIMIT,
            p_wallet: data.wallet ?? undefined,
          })
          .abortSignal(signal),
        supabaseAdmin.rpc("airdrop_stats").abortSignal(signal),
        data.wallet
          ? supabaseAdmin
              .from("airdrop_completions")
              .select("task_key, day, points, tx_hash, created_at")
              .eq("wallet", data.wallet)
              .gte("day", earliestDay)
              .order("created_at", { ascending: false })
              .limit(100)
              .abortSignal(signal)
          : Promise.resolve({
              data: [] as {
                task_key: string;
                day: string;
                points: number;
                tx_hash: string;
                created_at: string;
              }[],
              error: null,
            }),
        data.wallet
          ? supabaseAdmin
              .from("og_passport_holders")
              .select("multiplier")
              .eq("wallet", data.wallet)
              .abortSignal(signal)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (board.error) throw board.error;
      if (statsRes.error) throw statsRes.error;
      if (recent.error) throw recent.error;
      if (holderRes.error) throw holderRes.error;

      const rows = ((board.data ?? []) as LeaderboardRow[]).map(toEntry);
      const participants = Number((board.data as LeaderboardRow[] | null)?.[0]?.participants ?? 0);
      const statsRow = (statsRes.data as StatsRow[] | null)?.[0];
      const stats: AirdropStats = {
        participants: Number(statsRow?.participants ?? participants),
        totalClaims: Number(statsRow?.total_claims ?? 0),
        totalPoints: Number(statsRow?.total_points ?? 0),
        claimsToday: Number(statsRow?.claims_today ?? 0),
        holders: Number(statsRow?.holders ?? 0),
      };
      const holderMultiplier = Number(holderRes.data?.multiplier ?? 1);
      const myMultiplier =
        Number.isFinite(holderMultiplier) && holderMultiplier > 0 ? holderMultiplier : 1;
      const me = data.wallet ? (rows.find((row) => row.wallet === data.wallet) ?? null) : null;

      const allRecentClaims: AirdropClaimProof[] = [];
      for (const row of recent.data ?? []) {
        if (!isAirdropTaskKey(row.task_key)) continue;
        allRecentClaims.push({
          taskKey: row.task_key,
          day: row.day,
          points: applyOgMultiplier(Number(row.points), myMultiplier),
          txHash: row.tx_hash,
          createdAt: row.created_at,
        });
      }

      const myTodayClaims = allRecentClaims.filter((claim) => claim.day === today);
      const doneKeys = new Set(myTodayClaims.map((claim) => claim.taskKey));

      const dayBuckets = new Map<string, { points: number; tasksCompleted: number }>();
      for (const claim of allRecentClaims) {
        const current = dayBuckets.get(claim.day) ?? { points: 0, tasksCompleted: 0 };
        current.points += claim.points;
        current.tasksCompleted += 1;
        dayBuckets.set(claim.day, current);
      }

      const myRecentDays: AirdropDaySummary[] = recentDays.map((day) => ({
        day,
        points: dayBuckets.get(day)?.points ?? 0,
        tasksCompleted: dayBuckets.get(day)?.tasksCompleted ?? 0,
      }));

      return {
        status: "ok",
        today,
        entries: rows.filter((row) => row.rank <= LEADERBOARD_LIMIT),
        me,
        myCompletedToday: AIRDROP_TASK_KEYS.filter((key) => doneKeys.has(key)),
        myTodayClaims,
        myRecentClaims: allRecentClaims.slice(0, RECENT_CLAIMS_LIMIT),
        myRecentDays,
        participants,
        stats,
        myMultiplier,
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

/**
 * Read-only single-pass scanner that detects which unclaimed tasks already have
 * an unused eligible on-chain transaction today. Claiming still requires a
 * wallet signature and fresh server-side verification.
 */
export const getAirdropEligibility = createServerFn({ method: "GET" })
  .inputValidator((input: { wallet: string }) => ({
    wallet: walletSchema.parse(input.wallet),
  }))
  .handler(async ({ data }): Promise<AirdropEligibilityResult> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const day = todayUtcDate();
      const todayClaims = await supabaseAdmin
        .from("airdrop_completions")
        .select("task_key, tx_hash")
        .eq("wallet", data.wallet)
        .eq("day", day)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (todayClaims.error) throw todayClaims.error;

      const claimedKeys = new Set((todayClaims.data ?? []).map((row) => row.task_key));
      const unclaimedKeys = AIRDROP_TASK_KEYS.filter((key) => !claimedKeys.has(key));
      if (unclaimedKeys.length === 0) {
        return { status: "ok", ready: {}, checkedAt: new Date().toISOString() };
      }

      const usedTxHashes = new Set(
        (todayClaims.data ?? []).map((row) => row.tx_hash.toLowerCase()),
      );
      const { findAllTaskTransactions } = await import("@/lib/airdropOnchain");
      const scan = await findAllTaskTransactions(data.wallet, unclaimedKeys, day, usedTxHashes);
      if (scan.status === "unavailable") return { status: "unavailable" };

      return {
        status: "ok",
        ready: scan.matches,
        checkedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error(
        "[airdrop] eligibility check failed:",
        error instanceof Error ? error.message : error,
      );
      return { status: "unavailable" };
    }
  });

export const claimAirdropTask = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => airdropClaimInputSchema.parse(input))
  .handler(async ({ data }): Promise<AirdropClaimResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    if (!isSameOriginRequest(request)) {
      return { status: "unauthorized", message: "A signed same-origin request is required." };
    }
    const origin = request.headers.get("origin")!;

    const signer = verifyWalletAuthorization(
      data.authorization,
      "airdrop-claim",
      origin,
      AIRDROP_CLAIM_RESOURCE,
    );
    if (!signer) {
      return { status: "unauthorized", message: "Wallet signature is invalid or expired." };
    }

    const basePoints = airdropPointsFor(data.taskKey);
    const wallet = signer.toLowerCase();
    const day = todayUtcDate();
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);
      const [todayClaims, holderRes] = await Promise.all([
        supabaseAdmin
          .from("airdrop_completions")
          .select("task_key, tx_hash")
          .eq("wallet", wallet)
          .eq("day", day)
          .abortSignal(signal),
        supabaseAdmin
          .from("og_passport_holders")
          .select("multiplier")
          .eq("wallet", wallet)
          .abortSignal(signal)
          .maybeSingle(),
      ]);
      if (todayClaims.error) throw todayClaims.error;
      if (holderRes.error) throw holderRes.error;

      const rawMultiplier = Number(holderRes.data?.multiplier ?? 1);
      const multiplier = Number.isFinite(rawMultiplier) && rawMultiplier > 0 ? rawMultiplier : 1;
      const points = applyOgMultiplier(basePoints, multiplier);

      const existing = (todayClaims.data ?? []).find((row) => row.task_key === data.taskKey);
      if (existing) {
        return {
          status: "already-claimed",
          points,
          basePoints,
          multiplier,
          txHash: existing.tx_hash,
        };
      }

      const usedTxHashes = new Set(
        (todayClaims.data ?? []).map((row) => row.tx_hash.toLowerCase()),
      );

      const { findTaskTransaction } = await import("@/lib/airdropOnchain");
      const proof = await findTaskTransaction(wallet, data.taskKey, day, usedTxHashes);
      if (proof.status === "not-found") {
        return {
          status: "not-verified",
          message:
            "No unused successful transaction for this task found today. Complete it on-chain first.",
        };
      }
      if (proof.status === "unavailable") {
        return {
          status: "unavailable",
          message: "Could not reach the block explorer to verify. Try again shortly.",
        };
      }

      // Base points are stored; the holder multiplier is applied when totals are
      // read so a new OG Passport boosts past and future claims consistently.
      const { data: inserted, error } = await supabaseAdmin
        .from("airdrop_completions")
        .upsert(
          { wallet, day, task_key: data.taskKey, points: basePoints, tx_hash: proof.txHash },
          { onConflict: "wallet,day,task_key", ignoreDuplicates: true },
        )
        .select("task_key")
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (error) {
        if (isUniqueViolation(error)) {
          return {
            status: "not-verified",
            message:
              "That transaction was already used to prove another task. Complete a new transaction to claim.",
          };
        }
        throw error;
      }
      return inserted && inserted.length > 0
        ? { status: "claimed", points, basePoints, multiplier, txHash: proof.txHash }
        : { status: "already-claimed", points, basePoints, multiplier };
    } catch (error) {
      console.error("[airdrop] claim failed:", error instanceof Error ? error.message : error);
      return { status: "unavailable", message: "Leaderboard is offline right now." };
    }
  });
