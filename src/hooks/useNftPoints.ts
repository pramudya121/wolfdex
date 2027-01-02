import useSWR from "swr";
import { getNftPointsLeaderboard } from "@/lib/nftPoints.functions";
import type { NftPointsResult } from "@/lib/nftPoints";

export const NFT_POINTS_KEY = "nft-points-leaderboard";

export function nftPointsKey(wallet: string | null | undefined) {
  return [NFT_POINTS_KEY, wallet?.toLowerCase() ?? null] as const;
}

/**
 * Loads the holder-only Point NFT board. Requests stay off until the connected
 * wallet is confirmed as an OG Passport holder.
 */
export function useNftPoints(wallet: string | null | undefined, enabled: boolean) {
  const { data, isLoading, isValidating, mutate } = useSWR<NftPointsResult>(
    enabled ? nftPointsKey(wallet) : null,
    ([, address]: readonly [string, string | null]) =>
      getNftPointsLeaderboard({ data: { wallet: address } }),
    { refreshInterval: 60_000, revalidateOnFocus: true, keepPreviousData: true },
  );

  return {
    result: data ?? null,
    board: data?.status === "ok" ? data : null,
    loading: isLoading,
    refreshing: isValidating,
    refresh: () => mutate(),
  };
}
