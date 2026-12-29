BEGIN;

-- Aggregate global airdrop participation stats for the public leaderboard header.
-- Access stays restricted to service_role (called only via server functions).
CREATE OR REPLACE FUNCTION public.airdrop_stats()
RETURNS TABLE (
  participants bigint,
  total_claims bigint,
  total_points bigint,
  claims_today bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    COUNT(DISTINCT c.wallet)::bigint AS participants,
    COUNT(*)::bigint AS total_claims,
    COALESCE(SUM(c.points), 0)::bigint AS total_points,
    COUNT(*) FILTER (WHERE c.day = (now() AT TIME ZONE 'utc')::date)::bigint AS claims_today
  FROM public.airdrop_completions c;
$$;

REVOKE ALL ON FUNCTION public.airdrop_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.airdrop_stats() TO service_role;

COMMIT;
