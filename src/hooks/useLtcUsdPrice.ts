import useSWR from 'swr';

const LTC_USD_ENDPOINT = 'https://api.coingecko.com/api/v3/simple/price?ids=litecoin&vs_currencies=usd';
const LTC_USD_REFRESH_MS = 60_000;

interface SimplePriceResponse {
  litecoin?: { usd?: number };
}

async function fetchLtcUsd(): Promise<number> {
  const response = await fetch(LTC_USD_ENDPOINT);
  if (!response.ok) throw new Error(`LTC price request failed with ${response.status}`);
  const body = (await response.json()) as SimplePriceResponse;
  const usd = body.litecoin?.usd;
  if (typeof usd !== 'number' || usd <= 0) throw new Error('LTC price missing from response');
  return usd;
}

/** Litecoin spot price in USD. zkLTC is backed 1:1 by LTC, so this values every native amount. */
export function useLtcUsdPrice() {
  return useSWR('market:ltc-usd', fetchLtcUsd, {
    refreshInterval: LTC_USD_REFRESH_MS,
    revalidateOnFocus: false,
  });
}

/** USD value of one native token, or 0 while the quote is still loading or unavailable. */
export function useNativeUsdPrice(): number {
  const { data } = useLtcUsdPrice();
  return data ?? 0;
}
