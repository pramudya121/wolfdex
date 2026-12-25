BEGIN;

-- One row per wallet, UTC day and task. The primary key caps every wallet at
-- one claim per task per day; points are written by the server from config.
CREATE TABLE public.airdrop_completions (
  wallet text NOT NULL CHECK (wallet ~ '^0x[0-9a-f]{40}$'),
  day date NOT NULL,
  task_key text NOT NULL CHECK (task_key IN ('swap', 'liquidity', 'farming', 'casino', 'domains')),
  points smallint NOT NULL CHECK (points BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet, day, task_key)
);

CREATE INDEX airdrop_completions_day_idx ON public.airdrop_completions (day);

ALTER TABLE public.airdrop_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.airdrop_completions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.airdrop_completions TO service_role;

CREATE OR REPLACE FUNCTION public.airdrop_leaderboard(
  p_limit integer DEFAULT 50,
  p_wallet text DEFAULT NULL
)
RETURNS TABLE (
  rank_position bigint,
  wallet text,
  total_points bigint,
  active_days bigint,
  today_points bigint,
  points_ahead bigint,
  participants bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH totals AS (
    SELECT
      c.wallet,
      SUM(c.points)::bigint AS total_points,
      COUNT(DISTINCT c.day)::bigint AS active_days,
      COALESCE(SUM(c.points) FILTER (WHERE c.day = (now() AT TIME ZONE 'utc')::date), 0)::bigint AS today_points,
      MAX(c.created_at) AS last_claim_at
    FROM public.airdrop_completions c
    GROUP BY c.wallet
  ),
  ranked AS (
    SELECT
      t.*,
      ROW_NUMBER() OVER w AS rank_position,
      LAG(t.total_points) OVER w AS points_ahead,
      COUNT(*) OVER () AS participants
    FROM totals t
    WINDOW w AS (ORDER BY t.total_points DESC, t.active_days DESC, t.last_claim_at ASC, t.wallet ASC)
  )
  SELECT r.rank_position, r.wallet, r.total_points, r.active_days, r.today_points, r.points_ahead, r.participants
  FROM ranked r
  WHERE r.rank_position <= LEAST(GREATEST(p_limit, 1), 100)
     OR r.wallet = lower(p_wallet)
  ORDER BY r.rank_position;
$$;

REVOKE ALL ON FUNCTION public.airdrop_leaderboard(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.airdrop_leaderboard(integer, text) TO service_role;

COMMIT;
