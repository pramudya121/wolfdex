import useSWR from "swr";
import type { TokenHolder } from "@/hooks/useTokenHolders";

const REFRESH_INTERVAL_MS = 60_000;

type HolderResponse = {
  holders?: Array<{
    holder_address: string;
    balance_raw: string | number;
    rank: number;
  }>;
};

async function fetchHolders(tokenAddress: string, forceRefresh = false): Promise<TokenHolder[]> {
  const params = new URLSearchParams({ token: tokenAddress });
  if (forceRefresh) params.set("refresh", "1");
  const response = await fetch(`/api/public/token-holders?${params.toString()}`);
  if (!response.ok) throw new Error(`Holder data request failed (${response.status})`);
  const payload = (await response.json()) as HolderResponse;

  return (payload.holders ?? []).flatMap((holder) => {
    const balanceRaw = String(holder.balance_raw);
    if (
      !/^0x[a-f\d]{40}$/i.test(holder.holder_address) ||
      !/^\d+$/.test(balanceRaw) ||
      !Number.isInteger(holder.rank) ||
      holder.rank < 1
    ) {
      return [];
    }
    return [{ address: holder.holder_address, balanceRaw, rank: holder.rank }];
  });
}

export function useLaunchpadHolders(tokenAddress: string) {
  const token = tokenAddress.toLowerCase();
  const { data, error, isLoading, mutate } = useSWR(
    token ? ["launchpad:top-holders", token] : null,
    ([, address]: [string, string]) => fetchHolders(address),
    { refreshInterval: REFRESH_INTERVAL_MS, revalidateOnFocus: true },
  );

  return {
    holders: data ?? [],
    loading: isLoading,
    error: error instanceof Error ? error.message : error ? "Could not load top holders." : null,
    refresh: () => mutate(fetchHolders(token, true), { revalidate: false }),
  };
}
