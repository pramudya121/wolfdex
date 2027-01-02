/**
 * Shared WolfDex OG Passport airdrop-boost rules.
 * Kept free of server-only imports so client and server can share it.
 */

export const OG_PASSPORT_POINT_MULTIPLIER = 1.25;

export type OgPassportSource = "snapshot" | "mint" | "onchain-sync";

export interface OgPassportStatus {
  wallet: string | null;
  isHolder: boolean;
  multiplier: number;
  holderCount: number;
  source: OgPassportSource | null;
  recordedAt: string | null;
}

export type OgPassportStatusResult =
  | ({ status: "ok" } & OgPassportStatus)
  | { status: "unavailable" };

export type OgPassportRecordResult =
  | { status: "recorded" | "already-holder"; multiplier: number }
  | { status: "not-verified" | "unauthorized" | "unavailable"; message: string };

export function isOgPassportSource(value: unknown): value is OgPassportSource {
  return value === "snapshot" || value === "mint" || value === "onchain-sync";
}

/** Rounds boosted points to two decimals (e.g. 2 base points → 2.5 with 1.25×). */
export function applyOgMultiplier(points: number, multiplier: number): number {
  if (!Number.isFinite(points) || !Number.isFinite(multiplier)) return points;
  return Math.round(points * multiplier * 100) / 100;
}
