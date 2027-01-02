import useSWR from "swr";
import { getOgPassportStatus } from "@/lib/ogPassport.functions";
import type { OgPassportStatusResult } from "@/lib/ogPassport";

export const OG_PASSPORT_STATUS_KEY = "og-passport-status";

export function ogPassportStatusKey(
  wallet: string | null | undefined,
  verifyOnchain: boolean,
): readonly [string, string | null, boolean] {
  return [OG_PASSPORT_STATUS_KEY, wallet?.toLowerCase() ?? null, verifyOnchain];
}

export function useOgPassportStatus(wallet: string | null | undefined, verifyOnchain = false) {
  const address = wallet?.toLowerCase() ?? null;
  const { data, isLoading, isValidating, mutate } = useSWR<OgPassportStatusResult>(
    ogPassportStatusKey(address, verifyOnchain),
    ([, walletAddress, verify]: readonly [string, string | null, boolean]) =>
      getOgPassportStatus({
        data: { wallet: walletAddress, verifyOnchain: Boolean(verify) },
      }),
    { refreshInterval: 60_000, revalidateOnFocus: true, keepPreviousData: true },
  );

  const status = data?.status === "ok" ? data : null;

  return {
    status,
    isHolder: status?.isHolder ?? false,
    multiplier: status?.isHolder ? status.multiplier : 1,
    holderCount: status?.holderCount ?? 0,
    unavailable: data?.status === "unavailable",
    loading: isLoading,
    refreshing: isValidating,
    refresh: () => mutate(),
  };
}
