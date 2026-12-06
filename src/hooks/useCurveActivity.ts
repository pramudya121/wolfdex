import useSWR from 'swr';
import { fetchCurveActivity } from '@/lib/launchpad/chain';

const ACTIVITY_REFRESH_MS = 30_000;

export const useCurveActivity = (curve?: string | null, token?: string | null) =>
  useSWR(
    curve && token ? ['launchpad:curve-activity', curve, token] : null,
    ([, c, t]: [string, string, string]) => fetchCurveActivity(c, t),
    { refreshInterval: ACTIVITY_REFRESH_MS },
  );
