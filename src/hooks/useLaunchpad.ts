import useSWR from 'swr';
import { BigNumber } from 'ethers';
import {
  fetchAntiBotCheck,
  fetchAntiBotState,
  fetchCurveDetail,
  fetchCurveUserState,
  fetchFactoryInfo,
  fetchFeeManagerState,
  fetchLaunchpadTokens,
  fetchLpLockerState,
  fetchReferralState,
  fetchTokenAllowance,
  fetchTokenBalance,
  fetchTokenMeta,
  ownerOf,
  quoteCurve,
  type TradeSide,
} from '@/lib/launchpad/chain';

const LIVE_REFRESH_MS = 15_000;

export const useLaunchpadTokens = () =>
  useSWR('launchpad:tokens', fetchLaunchpadTokens, { refreshInterval: 30_000 });

export const useFactoryInfo = () =>
  useSWR('launchpad:factory', fetchFactoryInfo, { refreshInterval: 60_000 });

export const useCurveDetail = (token?: string) =>
  useSWR(
    token ? ['launchpad:curve', token] : null,
    ([, t]: [string, string]) => fetchCurveDetail(t),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useContractOwner = (address?: string | null) =>
  useSWR(address ? ['launchpad:owner', address] : null, ([, a]: [string, string]) => ownerOf(a));

export const useTokenMeta = (token?: string | null) =>
  useSWR(token ? ['launchpad:token-meta', token] : null, ([, t]: [string, string]) => fetchTokenMeta(t));

export const useTokenBalance = (token?: string | null, account?: string | null) =>
  useSWR(
    token && account ? ['launchpad:balance', token, account] : null,
    ([, t, a]: [string, string, string]) => fetchTokenBalance(t, a),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useTokenAllowance = (token?: string | null, owner?: string | null, spender?: string | null) =>
  useSWR(
    token && owner && spender ? ['launchpad:allowance', token, owner, spender] : null,
    ([, t, o, s]: [string, string, string, string]) => fetchTokenAllowance(t, o, s),
  );

export const useCurveUserState = (curve?: string | null, account?: string | null) =>
  useSWR(
    curve && account ? ['launchpad:curve-user', curve, account] : null,
    ([, c, a]: [string, string, string]) => fetchCurveUserState(c, a),
    { refreshInterval: LIVE_REFRESH_MS },
  );

export const useCurveQuote = (curve: string | undefined, side: TradeSide, amount: BigNumber | null, feeBps: number) =>
  useSWR(
    curve && amount && amount.gt(0) ? ['launchpad:quote', curve, side, amount.toString(), feeBps] : null,
    ([, c, s, a, fee]: [string, string, TradeSide, string, number]) => quoteCurve(c, s, BigNumber.from(a), fee),
    { keepPreviousData: true },
  );

export const useAntiBotCheck = (account?: string | null, ethWei?: BigNumber | null) =>
  useSWR(
    account && ethWei && ethWei.gt(0) ? ['launchpad:antibot-check', account, ethWei.toString()] : null,
    ([, a, v]: [string, string, string]) => fetchAntiBotCheck(a, BigNumber.from(v)),
  );

export const useFeeManagerState = (account?: string | null) =>
  useSWR(['launchpad:fees', account ?? ''], ([, a]: [string, string]) => fetchFeeManagerState(a || null));

export const useReferralState = (account?: string | null) =>
  useSWR(['launchpad:referral', account ?? ''], ([, a]: [string, string]) => fetchReferralState(a || null));

export const useLpLockerState = (account?: string | null) =>
  useSWR(['launchpad:lp-locker', account ?? ''], ([, a]: [string, string]) => fetchLpLockerState(a || null));

export const useAntiBotState = (account?: string | null) =>
  useSWR(['launchpad:antibot', account ?? ''], ([, a]: [string, string]) => fetchAntiBotState(a || null));
