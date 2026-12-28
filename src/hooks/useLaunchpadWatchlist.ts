import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import useSWR from "swr";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { WATCHLIST_RESOURCE } from "@/lib/launchpad/community";
import { createWalletAuthorization, type WalletAuthorization } from "@/lib/walletAuthorization";

const LOCAL_STORAGE_KEY = "wolfdex.launchpad.watchlist.v1";
const AUTH_EXPIRY_BUFFER_MS = 30_000;

// In-memory cache keyed by origin + lowercase wallet so users sign once per hour
// instead of facing a wallet prompt on every watchlist star click.
const authCache = new Map<string, WalletAuthorization>();

function readLocalWatchlist(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && ethers.utils.isAddress(item))
      .map((item) => item.toLowerCase());
  } catch {
    return [];
  }
}

function writeLocalWatchlist(tokens: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

async function fetchRemoteWatchlist(wallet: string): Promise<string[]> {
  const response = await fetch(
    `/api/public/launchpad-watchlist?wallet=${encodeURIComponent(wallet.toLowerCase())}`,
  );
  const payload = (await response.json().catch(() => ({}))) as {
    tokens?: unknown;
    error?: string;
  };
  if (!response.ok || !Array.isArray(payload.tokens)) {
    throw new Error(payload.error || "Could not load watchlist.");
  }
  return payload.tokens
    .filter((item): item is string => typeof item === "string" && ethers.utils.isAddress(item))
    .map((item) => item.toLowerCase());
}

async function getWatchlistAuthorization(
  signer: { signMessage(message: string): Promise<string> },
  address: string,
): Promise<WalletAuthorization> {
  const origin = window.location.origin;
  const cacheKey = `${origin}:${address.toLowerCase()}`;
  const cached = authCache.get(cacheKey);
  if (cached && cached.expiresAt - AUTH_EXPIRY_BUFFER_MS > Date.now()) {
    return cached;
  }
  const authorization = await createWalletAuthorization(
    signer,
    address,
    "launchpad-watchlist",
    origin,
    WATCHLIST_RESOURCE,
  );
  authCache.set(cacheKey, authorization);
  return authorization;
}

export function useLaunchpadWatchlist() {
  const { wallet } = useDexContext();
  const address = wallet.address && ethers.utils.isAddress(wallet.address) ? wallet.address : null;
  const [localTokens, setLocalTokens] = useState<string[]>([]);
  const [pendingTokens, setPendingTokens] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    setLocalTokens(readLocalWatchlist());
  }, []);

  const remote = useSWR<string[]>(
    address ? ["launchpad:watchlist", address.toLowerCase()] : null,
    ([, addr]: [string, string]) => fetchRemoteWatchlist(addr),
    { revalidateOnFocus: false },
  );

  const tokens = useMemo(
    () => (address ? (remote.data ?? []) : localTokens),
    [address, remote.data, localTokens],
  );
  const watchedSet = useMemo(() => new Set(tokens), [tokens]);

  const toggleWatch = useCallback(
    async (tokenAddress: string) => {
      if (!ethers.utils.isAddress(tokenAddress)) return;
      const key = tokenAddress.toLowerCase();
      const nextWatched = !watchedSet.has(key);

      if (!address || !wallet.signer) {
        setLocalTokens((previous) => {
          const next = new Set(previous);
          if (nextWatched) next.add(key);
          else next.delete(key);
          const list = [...next];
          writeLocalWatchlist(list);
          return list;
        });
        return;
      }

      if (pendingTokens.has(key)) return;
      setPendingTokens((previous) => new Set(previous).add(key));

      const previousList = remote.data ?? [];
      const optimisticList = nextWatched
        ? [...new Set([key, ...previousList])]
        : previousList.filter((item) => item !== key);

      try {
        const authorization = await getWatchlistAuthorization(wallet.signer, address);
        void remote.mutate(optimisticList, { revalidate: false });

        const response = await fetch("/api/public/launchpad-watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: ethers.utils.getAddress(tokenAddress),
            watched: nextWatched,
            authorization,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) {
          if (response.status === 401) {
            authCache.delete(`${window.location.origin}:${address.toLowerCase()}`);
          }
          throw new Error(payload.error || "Could not update watchlist.");
        }
        toast.success(nextWatched ? "Added to watchlist" : "Removed from watchlist");
      } catch (error) {
        void remote.mutate(previousList, { revalidate: false });
        const message = error instanceof Error ? error.message : "Could not save watchlist change.";
        toast.error(message);
      } finally {
        setPendingTokens((previous) => {
          const next = new Set(previous);
          next.delete(key);
          return next;
        });
      }
    },
    [address, wallet.signer, watchedSet, pendingTokens, remote],
  );

  const isWatched = useCallback(
    (tokenAddress: string) => watchedSet.has(tokenAddress.toLowerCase()),
    [watchedSet],
  );

  return {
    watchlist: watchedSet,
    isWatched,
    toggleWatch,
    isSynced: Boolean(address),
    isLoading: Boolean(address && remote.isLoading),
    isUpdating: (tokenAddress: string) => pendingTokens.has(tokenAddress.toLowerCase()),
  };
}
