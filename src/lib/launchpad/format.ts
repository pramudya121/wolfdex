import { ethers, type BigNumber } from "ethers";
import { CHAIN_CONFIG } from "@/config/contracts";

export function fmtAmount(value: number | string, maxDigits = 4): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const floor = 10 ** -maxDigits;
  if (n !== 0 && Math.abs(n) < floor) {
    return `<${floor.toLocaleString("en-US", { maximumFractionDigits: maxDigits })}`;
  }
  return n.toLocaleString("en-US", { maximumFractionDigits: maxDigits });
}

export function fmtEth(wei: BigNumber | null | undefined, maxDigits = 4): string {
  if (!wei) return "—";
  return `${fmtAmount(ethers.utils.formatEther(wei), maxDigits)} ${CHAIN_CONFIG.symbol}`;
}

/** Compact native-currency amount for dense lists, e.g. 1.12K zkLTC. */
export function fmtCompactEth(wei: BigNumber | null | undefined): string {
  if (!wei) return "—";
  const value = Number(ethers.utils.formatEther(wei));
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const symbol = CHAIN_CONFIG.symbol;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B ${symbol}`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M ${symbol}`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K ${symbol}`;
  return `${fmtAmount(value, abs < 1 ? 6 : 4)} ${symbol}`;
}

export function fmtTokens(
  raw: BigNumber | null | undefined,
  decimals: number,
  maxDigits = 2,
): string {
  if (!raw) return "—";
  return fmtAmount(ethers.utils.formatUnits(raw, decimals), maxDigits);
}

export function fmtPercentFromBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return "—";
  return `${(bps / 100).toFixed(2)}%`;
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  if (seconds <= 0) return "0s";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const parts = [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`].filter(
    Boolean,
  );
  return parts.length ? parts.join(" ") : `${seconds}s`;
}

export function fmtDate(unixSeconds: number | null | undefined): string {
  if (!unixSeconds) return "—";
  return new Date(unixSeconds * 1000).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Converts a native wei amount to USD. Returns null until the native USD price is known. */
export function weiToUsd(wei: BigNumber | null | undefined, usdPerNative: number): number | null {
  if (!wei || !(usdPerNative > 0)) return null;
  return Number(ethers.utils.formatEther(wei)) * usdPerNative;
}

/** USD with precision that keeps sub-dollar token prices readable, e.g. $0.00001080. */
export function fmtUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs === 0) return "$0.00";
  const digits = abs >= 1 ? 2 : Math.min(12, Math.ceil(-Math.log10(abs)) + 3);
  return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Compact USD for market cap and liquidity, e.g. $1.25K. */
export function fmtUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(2)}K`;
  return fmtUsd(value);
}

export function shortAddress(address?: string | null): string {
  if (!address) return "—";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function sameAddress(a?: string | null, b?: string | null): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

export function explorerAddressUrl(address: string): string {
  return `${CHAIN_CONFIG.blockExplorer}/address/${address}`;
}

/** Parses a decimal amount into base units. Returns null for empty, invalid, or zero input. */
export function parseAmount(input: string, decimals: number): BigNumber | null {
  const trimmed = input.trim();
  if (!trimmed || !/^\d*\.?\d*$/.test(trimmed) || trimmed === ".") return null;
  try {
    const value = ethers.utils.parseUnits(trimmed, decimals);
    return value.gt(0) ? value : null;
  } catch {
    return null;
  }
}

/** Parses a non-negative whole number (bps, seconds, counts). Returns null when invalid. */
export function parseWholeNumber(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

/** Parses an admin native-token amount where zero is valid. Returns null when empty or invalid. */
export function parseEthInput(input: string): BigNumber | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    return ethers.utils.parseEther(trimmed);
  } catch {
    return null;
  }
}

export function daysToSeconds(days: string): number | null {
  const parsed = Number(days.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 86_400);
}
