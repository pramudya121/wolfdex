/**
 * Shared airdrop config, streak helpers, and explorer link utilities.
 * Kept free of server-only imports so both client and server can share it.
 */

import { CHAIN_CONFIG } from "@/config/contracts";

export const AIRDROP_TASK_KEYS = ["swap", "liquidity", "farming", "casino", "domains"] as const;

export type AirdropTaskKey = (typeof AIRDROP_TASK_KEYS)[number];

export interface AirdropTask {
  key: AirdropTaskKey;
  label: string;
  points: number;
  description: string;
  href: "/swap" | "/liquidity" | "/farming" | "/casino" | "/domains";
  cta: string;
}

export const AIRDROP_TASKS: readonly AirdropTask[] = [
  {
    key: "swap",
    label: "Swap",
    points: 1,
    description: "Make at least one token swap on WolfDex.",
    href: "/swap",
    cta: "Open Swap",
  },
  {
    key: "liquidity",
    label: "Liquidity",
    points: 1,
    description: "Add liquidity to any pool.",
    href: "/liquidity",
    cta: "Open Liquidity",
  },
  {
    key: "farming",
    label: "Farming",
    points: 1,
    description: "Stake in a Wolf farm or harvest rewards.",
    href: "/farming",
    cta: "Open Farming",
  },
  {
    key: "casino",
    label: "Casino",
    points: 1,
    description: "Play a round in the Wolf Casino.",
    href: "/casino",
    cta: "Open Casino",
  },
  {
    key: "domains",
    label: "Domains",
    points: 2,
    description: "Register or manage a .wolf domain.",
    href: "/domains",
    cta: "Open Domains",
  },
];

export const AIRDROP_DAILY_POINTS = AIRDROP_TASKS.reduce((sum, task) => sum + task.points, 0);

export interface AirdropProgress {
  date: string;
  completedToday: AirdropTaskKey[];
  todayPoints: number;
  totalPoints: number;
  activeDays: number;
}

/** Completed task keys keyed by UTC day (YYYY-MM-DD) for one wallet. */
export type AirdropDayLog = Record<string, AirdropTaskKey[]>;

export const AIRDROP_STORAGE_KEY = "wolfdex.airdrop.v1";

export function airdropPointsFor(taskKey: AirdropTaskKey): number {
  return AIRDROP_TASKS.find((task) => task.key === taskKey)?.points ?? 0;
}

export function isAirdropTaskKey(value: string): value is AirdropTaskKey {
  return (AIRDROP_TASK_KEYS as readonly string[]).includes(value);
}

/** Formats boosted point totals, keeping at most two decimals (e.g. 2.5, 7.25). */
export function formatAirdropPoints(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** UTC day key (YYYY-MM-DD) that daily tasks reset on. */
export function todayUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Returns the last `count` UTC day keys ending at `endDate` (oldest first). */
export function buildRecentUtcDays(count: number, endDate = todayUtcDate()): string[] {
  const safeCount = Math.max(0, Math.min(366, Math.floor(count)));
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(endMs) || safeCount === 0) return [];
  const days: string[] = [];
  for (let offset = safeCount - 1; offset >= 0; offset -= 1) {
    days.push(new Date(endMs - offset * 86_400_000).toISOString().slice(0, 10));
  }
  return days;
}

/** Formats a block-explorer transaction URL for a verified proof hash. */
export function explorerTxUrl(txHash: string): string {
  return `${CHAIN_CONFIG.blockExplorer}/tx/${encodeURIComponent(txHash)}`;
}

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Keeps only valid day keys and known task keys when reading stored data. */
export function sanitizeDayLog(raw: unknown): AirdropDayLog {
  if (!raw || typeof raw !== "object") return {};
  const log: AirdropDayLog = {};
  for (const [day, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!DAY_KEY_PATTERN.test(day) || !Array.isArray(value)) continue;
    const keys = AIRDROP_TASK_KEYS.filter((key) => value.includes(key));
    if (keys.length > 0) log[day] = keys;
  }
  return log;
}

export function computeAirdropProgress(log: AirdropDayLog, date = todayUtcDate()): AirdropProgress {
  const doneKeys = new Set(log[date] ?? []);
  const completedToday = AIRDROP_TASKS.filter((task) => doneKeys.has(task.key)).map(
    (task) => task.key,
  );
  const todayPoints = completedToday.reduce((sum, key) => sum + airdropPointsFor(key), 0);

  let totalPoints = 0;
  let activeDays = 0;
  for (const keys of Object.values(log)) {
    if (keys.length === 0) continue;
    activeDays += 1;
    for (const key of keys) totalPoints += airdropPointsFor(key);
  }

  return { date, completedToday, todayPoints, totalPoints, activeDays };
}
