import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { mutate as mutateSWR } from "swr";
import type { ethers } from "ethers";
import { AIRDROP_CLAIM_RESOURCE, claimAirdropTask } from "@/lib/airdrop.functions";
import { createWalletAuthorization, type WalletAuthorization } from "@/lib/walletAuthorization";
import { AIRDROP_LEADERBOARD_KEY } from "@/hooks/useAirdropLeaderboard";
import { AIRDROP_ELIGIBILITY_KEY } from "@/hooks/useAirdropEligibility";
import { formatAirdropPoints, type AirdropTaskKey } from "@/lib/airdrop";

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
      auth.resource === AIRDROP_CLAIM_RESOURCE &&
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

/**
 * Handles signed, server-verified airdrop claims and refreshes leaderboard data
 * after each claim and at each UTC day rollover.
 */
export function useAirdropTasks(
  walletAddress: string | null | undefined,
  signer: ethers.Signer | null,
) {
  const wallet = walletAddress?.toLowerCase() ?? null;
  const [claiming, setClaiming] = useState<AirdropTaskKey | null>(null);

  // Refresh server-side task status when the UTC day turns.
  useEffect(() => {
    let timerId = 0;
    const scheduleRollover = () => {
      timerId = window.setTimeout(() => {
        void mutateSWR(
          (key) =>
            Array.isArray(key) &&
            (key[0] === AIRDROP_LEADERBOARD_KEY || key[0] === AIRDROP_ELIGIBILITY_KEY),
        );
        scheduleRollover();
      }, msUntilNextUtcMidnight() + 500);
    };
    scheduleRollover();
    return () => window.clearTimeout(timerId);
  }, []);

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
            toast.error("Signature needed to verify and claim points");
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

        if (result.status === "claimed") {
          const boosted = result.multiplier > 1;
          toast.success(
            `Transaction verified — +${formatAirdropPoints(result.points)} point${
              result.points === 1 ? "" : "s"
            }${boosted ? ` (${result.multiplier}× OG Passport boost)` : ""}`,
          );
        } else if (result.status === "already-claimed") {
          toast.info("Already claimed today");
        } else if (result.status === "not-verified") {
          toast.error(result.message);
        } else {
          toast.error(result.message);
        }
        await mutateSWR(
          (key) =>
            Array.isArray(key) &&
            (key[0] === AIRDROP_LEADERBOARD_KEY || key[0] === AIRDROP_ELIGIBILITY_KEY),
        );
      } finally {
        setClaiming(null);
      }
    },
    [wallet, signer, claiming],
  );

  return { claiming, completeTask };
}
