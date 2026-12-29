import useSWR from "swr";
import { getAirdropEligibility, type AirdropEligibilityResult } from "@/lib/airdrop.functions";

export const AIRDROP_ELIGIBILITY_KEY = "airdrop-eligibility";

export function useAirdropEligibility(wallet: string | null | undefined, enabled = true) {
  const normalized = wallet?.toLowerCase() ?? null;
  const { data, isLoading, isValidating, mutate } = useSWR<AirdropEligibilityResult>(
    enabled && normalized ? ([AIRDROP_ELIGIBILITY_KEY, normalized] as const) : null,
    ([, address]: readonly [string, string]) =>
      getAirdropEligibility({ data: { wallet: address } }),
    { revalidateOnFocus: false, dedupingInterval: 15_000, keepPreviousData: true },
  );

  return {
    ready: data?.status === "ok" ? data.ready : {},
    checkedAt: data?.status === "ok" ? data.checkedAt : null,
    unavailable: data?.status === "unavailable",
    scanning: isLoading || isValidating,
    scan: () => mutate(),
  };
}
