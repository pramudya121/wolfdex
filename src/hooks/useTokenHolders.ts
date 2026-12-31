import useSWR from "swr";

export interface TokenHolder {
  address: string;
  balanceRaw: string;
  rank: number;
}

interface HolderResponse {
  holders?: Array<{
    holder_address: string;
    balance_raw: string | number;
    rank: number;
  }>;
}

async function fetchHolders(token: string, forceRefresh = false): Promise<TokenHolder[]> {
  const params = new URLSearchParams({ token });
  if (forceRefresh) params.set("refresh", "1");
  const response = await fetch(`/api/public/token-holders?${params.toString()}`);
  if (!response.ok) throw new Error(`Holder data request failed (${response.status})`);
  const payload = (await response.json()) as HolderResponse;
  return (payload.holders ?? []).flatMap((row) => {
    const balanceRaw = String(row.balance_raw);
    if (
      !/^0x[a-f\d]{40}$/i.test(row.holder_address) ||
      !/^\d+$/.test(balanceRaw) ||
      !Number.isInteger(row.rank) ||
      row.rank < 1
    )
      return [];
    return [{ address: row.holder_address, balanceRaw, rank: row.rank }];
  });
}

export function useTokenHolders(tokenAddress: string | null | undefined) {
  const token = tokenAddress?.toLowerCase() ?? "";
  const { data, error, isLoading, mutate } = useSWR(
    /^0x[a-f\d]{40}$/.test(token) ? ["top-holders", token] : null,
    ([, address]: [string, string]) => fetchHolders(address),
    { refreshInterval: 60_000, revalidateOnFocus: true },
  );

  return {
    holders: data ?? [],
    loading: isLoading,
    error: error instanceof Error ? error.message : error ? "Could not load top holders" : null,
    refresh: () => mutate(fetchHolders(token, true), { revalidate: false }),
  };
}
