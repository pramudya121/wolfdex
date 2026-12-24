import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AIRDROP_STORAGE_KEY,
  airdropPointsFor,
  computeAirdropProgress,
  sanitizeDayLog,
  todayUtcDate,
  type AirdropDayLog,
  type AirdropProgress,
  type AirdropTaskKey,
} from "@/lib/airdrop";

/**
 * Daily airdrop task progress, stored per wallet in this browser for now.
 * Completions are keyed by UTC day so tasks reset at midnight UTC while
 * lifetime totals and active days carry over.
 */

type AirdropStore = Record<string, AirdropDayLog>;

function readStore(): AirdropStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AIRDROP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const store: AirdropStore = {};
    for (const [address, log] of Object.entries(parsed)) {
      const sanitized = sanitizeDayLog(log);
      if (Object.keys(sanitized).length > 0) store[address.toLowerCase()] = sanitized;
    }
    return store;
  } catch {
    return {};
  }
}

function writeStore(store: AirdropStore) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AIRDROP_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked — progress stays in memory for this session */
  }
}

function msUntilNextUtcMidnight() {
  const now = new Date();
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1000, nextMidnight - now.getTime());
}

export function useAirdropTasks(walletAddress: string | null | undefined) {
  const wallet = walletAddress?.toLowerCase() ?? null;
  const [dayLog, setDayLog] = useState<AirdropDayLog | null>(null);
  const [today, setToday] = useState(() => todayUtcDate());

  const sync = useCallback(() => {
    setToday(todayUtcDate());
    setDayLog(wallet ? (readStore()[wallet] ?? {}) : null);
  }, [wallet]);

  // Hydration-safe: only read localStorage after mount.
  useEffect(() => {
    sync();
  }, [sync]);

  // Keep multiple tabs in step and roll the list over when the UTC day turns.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === AIRDROP_STORAGE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);

    let timerId = 0;
    const scheduleRollover = () => {
      timerId = window.setTimeout(() => {
        setToday(todayUtcDate());
        scheduleRollover();
      }, msUntilNextUtcMidnight() + 500);
    };
    scheduleRollover();

    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearTimeout(timerId);
    };
  }, [sync]);

  const progress = useMemo<AirdropProgress | undefined>(
    () => (dayLog ? computeAirdropProgress(dayLog, today) : undefined),
    [dayLog, today],
  );

  const completeTask = useCallback(
    (taskKey: AirdropTaskKey) => {
      if (!wallet) {
        toast.error("Connect your wallet first");
        return;
      }
      const store = readStore();
      const date = todayUtcDate();
      const current = store[wallet] ?? {};
      const doneToday = current[date] ?? [];

      if (doneToday.includes(taskKey)) {
        setToday(date);
        setDayLog(current);
        return;
      }

      const nextLog: AirdropDayLog = { ...current, [date]: [...doneToday, taskKey] };
      writeStore({ ...store, [wallet]: nextLog });
      setToday(date);
      setDayLog(nextLog);

      const points = airdropPointsFor(taskKey);
      toast.success(`+${points} point${points === 1 ? "" : "s"} claimed for today`);
    },
    [wallet],
  );

  return {
    progress,
    loading: wallet !== null && dayLog === null,
    completeTask,
  };
}
