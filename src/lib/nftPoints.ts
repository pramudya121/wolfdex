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
