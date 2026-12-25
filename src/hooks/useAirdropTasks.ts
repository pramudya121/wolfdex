import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { mutate as mutateSWR } from "swr";
import type { ethers } from "ethers";
import { AIRDROP_CLAIM_RESOURCE, claimAirdropTask } from "@/lib/airdrop.functions";
import { createWalletAuthorization, type WalletAuthorization } from "@/lib/walletAuthorization";
import { AIRDROP_LEADERBOARD_KEY } from "@/hooks/useAirdropLeaderboard";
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

const CLAIM_AUTH_KEY = "wolfdex.airdrop.claim-auth.v1";

/** One signature unlocks claims for this tab session until it expires. */
function readCachedAuthorization(wallet: string): WalletAuthorization | null {
  try {
    const raw = window.sessionStorage.getItem(CLAIM_AUTH_KEY);
    if (!raw) return null;
    const auth = JSON.parse(raw) as WalletAuthorization;
    const valid =
      auth.address?.toLowerCase() === wallet &&
      auth.origin === window.location.origin &&
      auth.expiresAt - 60_000 > Date.now();
    return valid ? auth : null;
  } catch {
    return null;
  }
}

function cacheAuthorization(auth: WalletAuthorization | null) {
  try {
    if (auth) window.sessionStorage.setItem(CLAIM_AUTH_KEY, JSON.stringify(auth));
    else window.sessionStorage.removeItem(CLAIM_AUTH_KEY);
  } catch {
    /* storage blocked — the wallet will be asked to sign again */
  }
}

function msUntilNextUtcMidnight() {
  const now = new Date();
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1000, nextMidnight - now.getTime());
}

export function useAirdropTasks(
  walletAddress: string | null | undefined,
  signer: ethers.Signer | null,
) {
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

  const [claiming, setClaiming] = useState<AirdropTaskKey | null>(null);

  const recordLocally = useCallback(
    (taskKey: AirdropTaskKey) => {
      if (!wallet) return;
      const store = readStore();
      const date = todayUtcDate();
      const current = store[wallet] ?? {};
      const doneToday = current[date] ?? [];
      const nextLog: AirdropDayLog = doneToday.includes(taskKey)
        ? current
        : { ...current, [date]: [...doneToday, taskKey] };
      if (nextLog !== current) writeStore({ ...store, [wallet]: nextLog });
      setToday(date);
      setDayLog(nextLog);
    },
    [wallet],
  );

  const completeTask = useCallback(
    async (taskKey: AirdropTaskKey) => {
      if (!wallet || !signer) {
        toast.error("Connect your wallet first");
        return;
      }
      if (claiming) return;
      setClaiming(taskKey);
      try {
        let authorization = readCachedAuthorization(wallet);
        if (!authorization) {
          try {
            authorization = await createWalletAuthorization(
              signer,
              wallet,
              "airdrop-claim",
              window.location.origin,
              AIRDROP_CLAIM_RESOURCE,
            );
            cacheAuthorization(authorization);
          } catch {
            toast.error("Signature needed to rank on the leaderboard");
            return;
          }
        }

        const result = await claimAirdropTask({ data: { taskKey, authorization } }).catch(() => ({
          status: "unavailable" as const,
          message: "Leaderboard is offline right now.",
        }));

        if (result.status === "unauthorized") {
          cacheAuthorization(null);
          toast.error(`${result.message} Please try again.`);
          return;
        }

        const points = airdropPointsFor(taskKey);
        if (result.status === "claimed") {
          recordLocally(taskKey);
          toast.success(`Transaction verified — +${points} point${points === 1 ? "" : "s"}`);
        } else if (result.status === "already-claimed") {
          recordLocally(taskKey);
          toast.info("Already claimed today");
        } else if (result.status === "not-verified") {
          toast.error(result.message);
        } else {
          toast.error(
            "message" in result ? result.message : "Verification is unavailable right now.",
          );
        }
        void mutateSWR((key) => Array.isArray(key) && key[0] === AIRDROP_LEADERBOARD_KEY);
      } finally {
        setClaiming(null);
      }
    },
    [wallet, signer, claiming, recordLocally],
  );

  return {
    progress,
    loading: wallet !== null && dayLog === null,
    claiming,
    completeTask,
  };
}
