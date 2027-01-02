/**
 * Shared WolfDex Point NFT rules.
 * Every OG Passport NFT in a wallet earns a flat 2 points per UTC day held.
 * Kept free of server-only imports so client and server can share it.
 */

export const NFT_POINTS_PER_DAY = 2;

export const NFT_PASSPORT_IMAGE =
  "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/WolfDex%20OG%20Passport.PNG-zDzcrxNAXuSZMlSGFb1nBVEJT6X6ai.png";

export interface NftPointsEntry {
  rank: number;
  wallet: string;
  /** OG Passport NFTs held by the wallet. */
  nfts: number;
  /** Inclusive UTC days the wallet has been registered as a holder. */
  daysHeld: number;
  /** NFT points earned per day: nfts x 2. */
  pointsPerDay: number;
  totalPoints: number;
  /** Total points of the holder ranked directly above, if any. */
  pointsAhead: number | null;
  holderSince: string;
}

export interface NftPointsStats {
  holders: number;
  totalNfts: number;
  pointsPerDay: number;
  totalPoints: number;
}

export type NftPointsLockedReason = "wallet" | "not-holder";

export type NftPointsResult =
  | {
      status: "ok";
      today: string;
      entries: NftPointsEntry[];
      me: NftPointsEntry;
      participants: number;
      stats: NftPointsStats;
      updatedAt: string;
    }
  | { status: "locked"; reason: NftPointsLockedReason }
  | { status: "unavailable" };

export function nftPointsPerDay(nfts: number): number {
  if (!Number.isFinite(nfts) || nfts <= 0) return 0;
  return nfts * NFT_POINTS_PER_DAY;
}

export interface NftPointsDailyPoint {
  /** UTC day key (YYYY-MM-DD). */
  date: string;
  /** Points earned on this UTC day. */
  dailyPoints: number;
  /** Points earned from the registration UTC day through this UTC day. */
  cumulativePoints: number;
}

export interface NftPointsDailySeriesInput {
  /** Holder registry timestamp (ISO). The UTC calendar day of this instant is day one. */
  holderSince: string;
  /** Current UTC day key (YYYY-MM-DD). */
  today: string;
  /** Points earned per UTC day while holding. */
  pointsPerDay: number;
  /** Trailing window in UTC days. Omit for the holder's full history. */
  days?: number;
}

const DAY_MS = 86_400_000;
const MAX_SERIES_DAYS = 3_650;
const UTC_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function roundPoints(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Daily accrual history for one holder, mirroring nft_points_leaderboard:
 * pointsPerDay lands on the registration UTC day and every UTC day after it
 * through `today`, counting the registration day.
 */
export function buildNftPointsDailySeries({
  holderSince,
  today,
  pointsPerDay,
  days,
}: NftPointsDailySeriesInput): NftPointsDailyPoint[] {
  if (!UTC_DAY_PATTERN.test(today)) return [];
  const endMs = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(endMs)) return [];

  const since = new Date(holderSince);
  if (Number.isNaN(since.getTime())) return [];
  const sinceDayMs = Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), since.getUTCDate());
  const startMs = Math.min(sinceDayMs, endMs);

  const perDay = Number.isFinite(pointsPerDay) && pointsPerDay > 0 ? roundPoints(pointsPerDay) : 0;

  const fullDays = Math.round((endMs - startMs) / DAY_MS) + 1;
  const offsetDays = Math.max(0, fullDays - MAX_SERIES_DAYS);
  const seriesDays = fullDays - offsetDays;

  const series: NftPointsDailyPoint[] = [];
  for (let index = 0; index < seriesDays; index += 1) {
    const dayNumber = offsetDays + index + 1;
    const date = new Date(endMs - (seriesDays - 1 - index) * DAY_MS).toISOString().slice(0, 10);
    series.push({
      date,
      dailyPoints: perDay,
      cumulativePoints: roundPoints(perDay * dayNumber),
    });
  }

  if (days === undefined) return series;
  const windowSize = Number.isFinite(days) ? Math.floor(days) : 0;
  if (windowSize <= 0 || windowSize >= series.length) return series;
  return series.slice(series.length - windowSize);
}
