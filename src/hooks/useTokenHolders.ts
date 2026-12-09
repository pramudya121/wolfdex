import { useCallback, useEffect, useState } from "react";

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

export function useTokenHolders(tokenAddress: string | null) {
  const [holders, setHolders] = useState<TokenHolder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOnce = useCallback(
    async (forceRefresh = false) => {
      if (!tokenAddress || !/^0x[a-f\d]{40}$/i.test(tokenAddress)) {
        setHolders([]);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/public/token-holders?token=${encodeURIComponent(tokenAddress)}${forceRefresh ? "&refresh=1" : ""}`,
        );
        if (!response.ok) throw new Error(`Holder data request failed (${response.status})`);
        const payload = (await response.json()) as HolderResponse;
        const rows = (payload.holders ?? []).flatMap((row) => {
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
        setHolders(rows);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load top holders");
      } finally {
        setLoading(false);
      }
    },
    [tokenAddress],
  );

  useEffect(() => {
    setHolders([]);
    void fetchOnce();
  }, [fetchOnce]);

  return { holders, loading, error, refresh: () => fetchOnce(true) };
}
