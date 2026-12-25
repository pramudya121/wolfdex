import useSWR from "swr";
import { getAirdropLeaderboard, type AirdropLeaderboardResult } from "@/lib/airdrop.functions";

export const AIRDROP_LEADERBOARD_KEY = "airdrop-leaderboard";

export function airdropLeaderboardKey(wallet: string | null | undefined) {
  return [AIRDROP_LEADERBOARD_KEY, wallet?.toLowerCase() ?? null] as const;
}

export function useAirdropLeaderboard(wallet: string | null | undefined) {
  const { data, isLoading, isValidating, mutate } = useSWR<AirdropLeaderboardResult>(
    airdropLeaderboardKey(wallet),
    ([, address]: readonly [string, string | null]) =>
      getAirdropLeaderboard({ data: { wallet: address } }),
    { refreshInterval: 60_000, revalidateOnFocus: true, keepPreviousData: true },
  );

  return {
    board: data?.status === "ok" ? data : null,
    unavailable: data?.status === "unavailable",
    loading: isLoading,
    refreshing: isValidating,
    refresh: () => mutate(),
  };
}
