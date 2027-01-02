BEGIN;

-- WolfDex OG Passport holders earn a permanent 1.25x multiplier on every
-- verified airdrop point. Rows are written by the server only.
CREATE TABLE public.og_passport_holders (
  wallet text PRIMARY KEY CHECK (wallet ~ '^0x[0-9a-f]{40}$'),
  source text NOT NULL DEFAULT 'snapshot' CHECK (source IN ('snapshot', 'mint', 'onchain-sync')),
  tx_hash text CHECK (tx_hash IS NULL OR tx_hash ~ '^0x[0-9a-f]{64}$'),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100),
  multiplier numeric(4,2) NOT NULL DEFAULT 1.25 CHECK (multiplier > 0 AND multiplier <= 10),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A mint transaction can only ever register one holder.
CREATE UNIQUE INDEX og_passport_holders_tx_hash_key
  ON public.og_passport_holders (tx_hash)
  WHERE tx_hash IS NOT NULL;

ALTER TABLE public.og_passport_holders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.og_passport_holders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.og_passport_holders TO service_role;

-- Snapshot of the 22 OG Passport holders on the current Base contract (tokenId 0).
INSERT INTO public.og_passport_holders (wallet, source, quantity) VALUES
  ('0x3fedf433f82332bf096b66161645d0d15d1fc884', 'snapshot', 1),
  ('0x02147dfa162845997c10cc73a47c75a7abd26893', 'snapshot', 1),
  ('0x1d9e4e66bdee948989f2f56e418bf8741356fd5d', 'snapshot', 1),
  ('0xebe3e9790bf09fe1191b3b67c0bc8d3fcfbe0701', 'snapshot', 1),
  ('0x71db4acb731236ba67482bee3268a80b9cff2943', 'snapshot', 1),
  ('0x357ea97712f89cc0c931dc2f7e81158676aceb3a', 'snapshot', 1),
  ('0x8bf55815240c846d50f0ac1cc31e361f8079eb36', 'snapshot', 1),
  ('0x7b8f0b8e09ca522ad3418fb89b9176f1bc74644c', 'snapshot', 1),
  ('0xa191b2de32dab8b6bbc98d56fa9013197d2a02c5', 'snapshot', 1),
  ('0x4f0e27e126b08d19d83933b562e977f647c5717b', 'snapshot', 1),
  ('0x4514a73e6cb11305589a731fcecd37954aebe714', 'snapshot', 1),
  ('0x01ae07f137df957cacd5a02474019968c0eedb8c', 'snapshot', 1),
  ('0xd9de9a4381560e93b1518445bd12a9e513680ad3', 'snapshot', 1),
  ('0xca84c8e5061d8d79187bf7dfc9ad1cc4a6daef74', 'snapshot', 1),
  ('0x261e46ebca340f41d4bfa448402dca8757597f93', 'snapshot', 1),
  ('0x36d5a865bdad6e39d1335acbedd413892fccebf3', 'snapshot', 1),
  ('0x98b5277d7d7d49491f3205e2841a694b2a07d2c2', 'snapshot', 1),
  ('0x503b20b4342261a205830fd55794788463bde74b', 'snapshot', 1),
  ('0x20693cc64751626216c4c8cfd603386c01531091', 'snapshot', 1),
  ('0x4740affc70ada450b2a4299fc3b1b6f31c96fb75', 'snapshot', 1),
  ('0xd3a3a3eb122a1c773c1830ae1c4f9743abe9a2c7', 'snapshot', 1),
  ('0x60cdcd48e5b8108ee9777aee5abc3dec4e51cd4d', 'snapshot', 1)
ON CONFLICT (wallet) DO NOTHING;

-- Append-only feed of point/holder changes that the airdrop UI subscribes to
-- over Supabase Realtime. It carries only data already shown on the public
-- leaderboard, so anon can read it while writes stay server-side.
CREATE TABLE public.airdrop_point_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wallet text NOT NULL CHECK (wallet ~ '^0x[0-9a-f]{40}$'),
  event_type text NOT NULL CHECK (event_type IN ('claim', 'holder')),
  task_key text CHECK (task_key IS NULL OR task_key IN ('swap', 'liquidity', 'farming', 'casino', 'domains')),
  points numeric(10,2),
  multiplier numeric(4,2) NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX airdrop_point_events_created_at_idx
  ON public.airdrop_point_events (created_at DESC);

ALTER TABLE public.airdrop_point_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.airdrop_point_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.airdrop_point_events TO anon, authenticated;
GRANT SELECT, INSERT ON public.airdrop_point_events TO service_role;

CREATE POLICY airdrop_point_events_public_read
  ON public.airdrop_point_events
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.record_airdrop_claim_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_multiplier numeric(4,2);
BEGIN
  SELECT h.multiplier INTO v_multiplier
  FROM public.og_passport_holders h
  WHERE h.wallet = NEW.wallet;
  v_multiplier := COALESCE(v_multiplier, 1);

  INSERT INTO public.airdrop_point_events (wallet, event_type, task_key, points, multiplier)
  VALUES (NEW.wallet, 'claim', NEW.task_key, ROUND(NEW.points * v_multiplier, 2), v_multiplier);

  RETURN NEW;
END;
$$;

CREATE TRIGGER airdrop_completions_point_event
  AFTER INSERT ON public.airdrop_completions
  FOR EACH ROW
  EXECUTE FUNCTION public.record_airdrop_claim_event();

CREATE OR REPLACE FUNCTION public.record_og_passport_holder_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.airdrop_point_events (wallet, event_type, multiplier)
  VALUES (NEW.wallet, 'holder', NEW.multiplier);
  RETURN NEW;
END;
$$;

CREATE TRIGGER og_passport_holders_point_event
  AFTER INSERT ON public.og_passport_holders
  FOR EACH ROW
  EXECUTE FUNCTION public.record_og_passport_holder_event();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'airdrop_point_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.airdrop_point_events;
  END IF;
END;
$$;

-- Leaderboard now applies the holder multiplier to lifetime and daily totals
-- and reports each wallet's active multiplier.
DROP FUNCTION IF EXISTS public.airdrop_leaderboard(integer, text);

CREATE FUNCTION public.airdrop_leaderboard(
  p_limit integer DEFAULT 50,
  p_wallet text DEFAULT NULL
)
RETURNS TABLE (
  rank_position bigint,
  wallet text,
  total_points numeric,
  active_days bigint,
  today_points numeric,
  streak_days bigint,
  last_claim_at timestamptz,
  points_ahead numeric,
  participants bigint,
  multiplier numeric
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
      ROUND(SUM(c.points) * COALESCE(h.multiplier, 1), 2) AS total_points,
      COUNT(DISTINCT c.day)::bigint AS active_days,
      ROUND(
        COALESCE(SUM(c.points) FILTER (WHERE c.day = u.today), 0)
          * COALESCE(h.multiplier, 1),
        2
      ) AS today_points,
      MAX(c.created_at) AS last_claim_at,
      COALESCE(h.multiplier, 1)::numeric(4,2) AS multiplier
    FROM public.airdrop_completions c
    CROSS JOIN utc_today u
    LEFT JOIN public.og_passport_holders h ON h.wallet = c.wallet
    GROUP BY c.wallet, h.multiplier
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
      t.multiplier,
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
    r.participants,
    r.multiplier
  FROM ranked r
  WHERE r.rank_position <= LEAST(GREATEST(p_limit, 1), 100)
     OR r.wallet = lower(p_wallet)
  ORDER BY r.rank_position;
$$;

REVOKE ALL ON FUNCTION public.airdrop_leaderboard(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.airdrop_leaderboard(integer, text) TO service_role;

-- Global stats now sum boosted points and expose the live holder count.
DROP FUNCTION IF EXISTS public.airdrop_stats();

CREATE FUNCTION public.airdrop_stats()
RETURNS TABLE (
  participants bigint,
  total_claims bigint,
  total_points numeric,
  claims_today bigint,
  holders bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    COUNT(DISTINCT c.wallet)::bigint AS participants,
    COUNT(*)::bigint AS total_claims,
    ROUND(COALESCE(SUM(c.points * COALESCE(h.multiplier, 1)), 0), 2) AS total_points,
    COUNT(*) FILTER (WHERE c.day = (now() AT TIME ZONE 'utc')::date)::bigint AS claims_today,
    (SELECT COUNT(*) FROM public.og_passport_holders)::bigint AS holders
  FROM public.airdrop_completions c
  LEFT JOIN public.og_passport_holders h ON h.wallet = c.wallet;
$$;

REVOKE ALL ON FUNCTION public.airdrop_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.airdrop_stats() TO service_role;

COMMIT;
