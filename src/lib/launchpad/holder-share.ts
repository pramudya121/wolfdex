import type { BigNumber } from "ethers";

/** Share of a supplied on-chain denominator, without converting token units to floating point. */
export function formatHolderShare(
  balance: BigNumber,
  supply: BigNumber | null | undefined,
): string {
  if (!supply || supply.isZero()) return "—";
  const scaled = balance.mul(1_000_000).div(supply);
  if (balance.gt(0) && scaled.isZero()) return "<0.0001%";
  const digits = scaled.toString().padStart(5, "0");
  return `${digits.slice(0, -4)}.${digits.slice(-4)}%`;
}
