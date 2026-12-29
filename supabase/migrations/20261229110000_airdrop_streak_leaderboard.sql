BEGIN;

-- Extend airdrop_leaderboard with active consecutive UTC day streaks and last
-- claim timestamp while keeping access restricted to service_role.
DROP FUNCTION IF EXISTS public.airdrop_leaderboard(integer, text);

CREATE FUNCTION public.airdrop_leaderboard(
  p_limit integer DEFAULT 50,
  p_wallet text DEFAULT NULL
)
RETURNS TABLE (
  rank_position bigint,
  wallet text,
  total_points bigint,
  active_days bigint,
  today_points bigint,
  streak_days bigint,
  last_claim_at timestamptz,
  points_ahead bigint,
  participants bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH utc_today AS (
    SELECT (now() AT TIME ZONE 'utc')::date AS today
  ),
  totals AS (
    SELECT
      c.wallet,
      SUM(c.points)::bigint AS total_points,
      COUNT(DISTINCT c.day)::bigint AS active_days,
      COALESCE(SUM(c.points) FILTER (WHERE c.day = u.today), 0)::bigint AS today_points,
      MAX(c.created_at) AS last_claim_at
    FROM public.airdrop_completions c
    CROSS JOIN utc_today u
    GROUP BY c.wallet
  ),
  distinct_days AS (
    SELECT
      d.wallet,
      d.day,
      (d.day - (ROW_NUMBER() OVER (PARTITION BY d.wallet ORDER BY d.day ASC))::integer) AS grp
    FROM (
      SELECT DISTINCT c.wallet, c.day
      FROM public.airdrop_completions c
      CROSS JOIN utc_today u
      WHERE c.day <= u.today
    ) d
  ),
  streaks AS (
    SELECT
      r.wallet,
      MAX(r.run_length)::bigint AS streak_days
    FROM (
      SELECT
        d.wallet,
        MAX(d.day) AS run_end,
        COUNT(*)::bigint AS run_length
      FROM distinct_days d
      GROUP BY d.wallet, d.grp
    ) r
    CROSS JOIN utc_today u
    WHERE r.run_end >= (u.today - 1)
    GROUP BY r.wallet
  ),
  ranked AS (
    SELECT
      t.wallet,
      t.total_points,
      t.active_days,
      t.today_points,
      COALESCE(s.streak_days, 0)::bigint AS streak_days,
      t.last_claim_at,
      ROW_NUMBER() OVER w AS rank_position,
      LAG(t.total_points) OVER w AS points_ahead,
      COUNT(*) OVER () AS participants
    FROM totals t
    LEFT JOIN streaks s ON s.wallet = t.wallet
    WINDOW w AS (ORDER BY t.total_points DESC, t.active_days DESC, t.last_claim_at ASC, t.wallet ASC)
  )
  SELECT
    r.rank_position,
    r.wallet,
    r.total_points,
    r.active_days,
    r.today_points,
    r.streak_days,
    r.last_claim_at,
    r.points_ahead,
    r.participants
  FROM ranked r
  WHERE r.rank_position <= LEAST(GREATEST(p_limit, 1), 100)
     OR r.wallet = lower(p_wallet)
  ORDER BY r.rank_position;
$$;

REVOKE ALL ON FUNCTION public.airdrop_leaderboard(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.airdrop_leaderboard(integer, text) TO service_role;

COMMIT;
