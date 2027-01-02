BEGIN;

-- NFT Points: every OG Passport NFT earns a flat 2 points per UTC day held.
-- Points are computed on read from the holder registry, so no daily cron is needed.
CREATE OR REPLACE FUNCTION public.nft_points_leaderboard(
  p_limit integer DEFAULT 50,
  p_wallet text DEFAULT NULL
)
RETURNS TABLE (
  rank_position bigint,
  wallet text,
  nfts integer,
  days_held bigint,
  points_per_day numeric,
  total_points numeric,
  points_ahead numeric,
  participants bigint,
  holder_since timestamptz
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH utc_today AS (
    SELECT (now() AT TIME ZONE 'utc')::date AS today
  ),
  scored AS (
    SELECT
      h.wallet,
      h.quantity AS nfts,
      GREATEST(1, (u.today - (h.created_at AT TIME ZONE 'utc')::date) + 1)::bigint AS days_held,
      (h.quantity * 2)::numeric AS points_per_day,
      (h.quantity * 2 * GREATEST(1, (u.today - (h.created_at AT TIME ZONE 'utc')::date) + 1))::numeric AS total_points,
      h.created_at AS holder_since
    FROM public.og_passport_holders h
    CROSS JOIN utc_today u
  ),
  ranked AS (
    SELECT
      s.wallet,
      s.nfts,
      s.days_held,
      s.points_per_day,
      s.total_points,
      s.holder_since,
      ROW_NUMBER() OVER w AS rank_position,
      LAG(s.total_points) OVER w AS points_ahead,
      COUNT(*) OVER () AS participants
    FROM scored s
    WINDOW w AS (ORDER BY s.total_points DESC, s.nfts DESC, s.holder_since ASC, s.wallet ASC)
  )
  SELECT
    r.rank_position,
    r.wallet,
    r.nfts,
    r.days_held,
    r.points_per_day,
    r.total_points,
    r.points_ahead,
    r.participants,
    r.holder_since
  FROM ranked r
  WHERE r.rank_position <= LEAST(GREATEST(p_limit, 1), 100)
     OR r.wallet = lower(p_wallet)
  ORDER BY r.rank_position;
$$;

REVOKE ALL ON FUNCTION public.nft_points_leaderboard(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nft_points_leaderboard(integer, text) TO service_role;

CREATE OR REPLACE FUNCTION public.nft_points_stats()
RETURNS TABLE (
  holders bigint,
  total_nfts bigint,
  points_per_day numeric,
  total_points numeric
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH utc_today AS (
    SELECT (now() AT TIME ZONE 'utc')::date AS today
  )
  SELECT
    COUNT(*)::bigint AS holders,
    COALESCE(SUM(h.quantity), 0)::bigint AS total_nfts,
    COALESCE(SUM(h.quantity * 2), 0)::numeric AS points_per_day,
    COALESCE(
      SUM(
        h.quantity * 2 * GREATEST(1, (u.today - (h.created_at AT TIME ZONE 'utc')::date) + 1)
      ),
      0
    )::numeric AS total_points
  FROM public.og_passport_holders h
  CROSS JOIN utc_today u;
$$;

REVOKE ALL ON FUNCTION public.nft_points_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nft_points_stats() TO service_role;

COMMIT;
