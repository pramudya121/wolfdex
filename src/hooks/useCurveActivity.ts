import useSWR, { useSWRConfig } from "swr";
import { fetchCurveActivity, syncCurveTrades, type CurveActivity } from "@/lib/launchpad/chain";

const ACTIVITY_REFRESH_MS = 60_000;
const LIVE_TRADE_REFRESH_MS = 4_000;

type ActivityKey = [string, string, string];

const activityKey = (curve: string, token: string): ActivityKey => [
  "launchpad:curve-activity",
  curve,
  token,
];

/**
 * Recent activity (trades and holders) refreshes every minute. A live tape also appends newly confirmed
 * Bought and Sold events into the same cache entry every few seconds, so candles and tables update in real time.
 */
export const useCurveActivity = (curve?: string | null, token?: string | null) => {
  const { mutate } = useSWRConfig();
  const activity = useSWR(
    curve && token ? activityKey(curve, token) : null,
    ([, c, t]: ActivityKey) => fetchCurveActivity(c, t),
    { refreshInterval: ACTIVITY_REFRESH_MS },
  );

  // SWR drops a pending fetch's result when the cache was mutated after it started, so live appends wait until the full fetch settles.
  const liveReady = Boolean(activity.data) && !activity.isValidating;

  useSWR(
    curve && token && liveReady ? ["launchpad:curve-live", curve, token] : null,
    async () => {
      await mutate<CurveActivity>(
        activityKey(curve as string, token as string),
        (current) =>
          current ? syncCurveTrades(current, curve as string, token as string) : current,
        { revalidate: false },
      );
      return Date.now();
    },
    { refreshInterval: LIVE_TRADE_REFRESH_MS, revalidateOnFocus: false },
  );

  return activity;
};
