/**
 * Shared airdrop config and progress math. Kept free of server-only imports so
 * the page can run entirely in the browser for now.
 */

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

/** UTC day key (YYYY-MM-DD) that daily tasks reset on. */
export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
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
