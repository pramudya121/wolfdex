import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { BigNumber } from "ethers";
import {
  fetchAntiBotCheck,
  fetchAntiBotState,
  fetchCurveDetail,
  fetchCurveTradeWindows,
  fetchCurveUserState,
  fetchFactoryInfo,
  fetchFeeManagerState,
  MARKET_PAGE_SIZE,
  fetchLaunchpadTokens,
  fetchLpLockerState,
  fetchReferralState,
  fetchTokenAllowance,
  fetchTokenBalance,
  fetchTokenMeta,
  ownerOf,
  quoteCurve,
  type TradeSide,
  type LaunchTokenSummary,
} from "@/lib/launchpad/chain";

const LIVE_REFRESH_MS = 15_000;

export function useLaunchpadTokens() {
  const swr = useSWRInfinite<LaunchTokenSummary[]>(
    (pageIndex, previousPage) =>
      previousPage && previousPage.length < MARKET_PAGE_SIZE
        ? null
        : ["launchpad:tokens", pageIndex],
    ([, pageIndex]: readonly [string, number]) =>
      fetchLaunchpadTokens(pageIndex * MARKET_PAGE_SIZE),
    {
      refreshInterval: 15_000,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
    },
  );
  const data = swr.data?.flat();
  const lastPage = swr.data?.at(-1);

  return {
    ...swr,
    data,
    hasMore: lastPage?.length === MARKET_PAGE_SIZE,
    isLoadingMore: swr.isValidating && swr.size > (swr.data?.length ?? 0),
    loadMore: () => swr.setSize(swr.size > (swr.data?.length ?? 0) ? swr.size : swr.size + 1),
  };
}

export const useLaunchpadTradeWindows = (tokens?: LaunchTokenSummary[]) => {
  const key = tokens?.map((token) => token.token.toLowerCase()).join(",");
  return useSWR(
    key ? ["launchpad:trade-windows", key] : null,
    async () => {
      const candidates = (tokens ?? []).filter(
        (token) => token.priceWei && token.curve !== "0x0000000000000000000000000000000000000000",
      );
      const windows = await fetchCurveTradeWindows(
        candidates.map((token) => ({ curve: token.curve, currentPrice: token.priceWei! })),
      );
      return Object.fromEntries(
        candidates.map((token) => [
          token.token.toLowerCase(),
          windows[token.curve.toLowerCase()] ?? null,
        ]),
      );
    },
    { refreshInterval: 60_000, revalidateOnFocus: false },
  );
};

export const useFactoryInfo = () =>
  useSWR("launchpad:factory", fetchFactoryInfo, { refreshInterval: 60_000 });

export const useCurveDetail = (token?: string) =>
  useSWR(
    token ? ["launchpad:curve", token] : null,
    ([, t]: [string, string]) => fetchCurveDetail(t),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useContractOwner = (address?: string | null) =>
  useSWR(address ? ["launchpad:owner", address] : null, ([, a]: [string, string]) => ownerOf(a), {
    refreshInterval: LIVE_REFRESH_MS,
  });

export const useTokenMeta = (token?: string | null) =>
  useSWR(token ? ["launchpad:token-meta", token] : null, ([, t]: [string, string]) =>
    fetchTokenMeta(t),
  );

export const useTokenBalance = (token?: string | null, account?: string | null) =>
  useSWR(
    token && account ? ["launchpad:balance", token, account] : null,
    ([, t, a]: [string, string, string]) => fetchTokenBalance(t, a),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useTokenAllowance = (
  token?: string | null,
  owner?: string | null,
  spender?: string | null,
) =>
  useSWR(
    token && owner && spender ? ["launchpad:allowance", token, owner, spender] : null,
    ([, t, o, s]: [string, string, string, string]) => fetchTokenAllowance(t, o, s),
  );

export const useCurveUserState = (curve?: string | null, account?: string | null) =>
  useSWR(
    curve && account ? ["launchpad:curve-user", curve, account] : null,
    ([, c, a]: [string, string, string]) => fetchCurveUserState(c, a),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useCurveQuote = (
  curve: string | undefined,
  side: TradeSide,
  amount: BigNumber | null,
  feeBps: number | null,
) =>
  useSWR(
    curve && amount && amount.gt(0) && feeBps !== null
      ? ["launchpad:quote", curve, side, amount.toString(), feeBps]
      : null,
    ([, c, s, a, fee]: [string, string, TradeSide, string, number]) =>
      quoteCurve(c, s, BigNumber.from(a), fee),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useAntiBotCheck = (account?: string | null, ethWei?: BigNumber | null) =>
  useSWR(
    account && ethWei && ethWei.gt(0)
      ? ["launchpad:antibot-check", account, ethWei.toString()]
      : null,
    ([, a, v]: [string, string, string]) => fetchAntiBotCheck(a, BigNumber.from(v)),
  );

export const useFeeManagerState = (account?: string | null) =>
  useSWR(["launchpad:fees", account ?? ""], ([, a]: [string, string]) =>
    fetchFeeManagerState(a || null),
  );

export const useReferralState = (account?: string | null) =>
  useSWR(["launchpad:referral", account ?? ""], ([, a]: [string, string]) =>
    fetchReferralState(a || null),
  );

export const useLpLockerState = (account?: string | null) =>
  useSWR(["launchpad:lp-locker", account ?? ""], ([, a]: [string, string]) =>
    fetchLpLockerState(a || null),
  );

export const useAntiBotState = (account?: string | null) =>
  useSWR(["launchpad:antibot", account ?? ""], ([, a]: [string, string]) =>
    fetchAntiBotState(a || null),
  );
