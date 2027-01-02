BEGIN;

-- Shared updated_at trigger helper (SECURITY INVOKER, fixed search_path)
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- 1. aggregator_routers (public read, server-only owner-signed writes)
CREATE TABLE IF NOT EXISTS public.aggregator_routers (
  address text PRIMARY KEY CHECK (address ~ '^0x[0-9a-fA-F]{40}$'),
  label text NOT NULL DEFAULT 'External Router' CHECK (char_length(label) BETWEEN 1 AND 64),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.aggregator_routers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aggregator_routers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.aggregator_routers TO anon, authenticated;
GRANT ALL ON public.aggregator_routers TO service_role;

DROP POLICY IF EXISTS routers_public_read ON public.aggregator_routers;
CREATE POLICY routers_public_read
  ON public.aggregator_routers
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 2. domain_requests (public validated insert only; no public read of emails)
CREATE TABLE IF NOT EXISTS public.domain_requests (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  domain_name text NOT NULL CHECK (char_length(domain_name) BETWEEN 3 AND 63 AND domain_name ~ '^[a-z0-9-]+$'),
  email text NOT NULL CHECK (char_length(email) BETWEEN 5 AND 255 AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  wallet_address text CHECK (wallet_address IS NULL OR wallet_address ~ '^0x[0-9a-fA-F]{40}$'),
  message text CHECK (message IS NULL OR char_length(message) <= 1000),
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.domain_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.domain_requests FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.domain_requests TO anon, authenticated;
GRANT ALL ON public.domain_requests TO service_role;

DROP POLICY IF EXISTS domain_requests_public_insert ON public.domain_requests;
CREATE POLICY domain_requests_public_insert
  ON public.domain_requests
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(domain_name) BETWEEN 3 AND 63
    AND domain_name ~ '^[a-z0-9-]+$'
    AND char_length(email) BETWEEN 5 AND 255
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND (wallet_address IS NULL OR wallet_address ~ '^0x[0-9a-fA-F]{40}$')
    AND (message IS NULL OR char_length(message) <= 1000)
    AND status = 'new'
  );

DROP TRIGGER IF EXISTS update_domain_requests_updated_at ON public.domain_requests;
CREATE TRIGGER update_domain_requests_updated_at
  BEFORE UPDATE ON public.domain_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. ecosystem_dapps (public read, server-only owner-signed writes)
CREATE TABLE IF NOT EXISTS public.ecosystem_dapps (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
  url text NOT NULL CHECK (char_length(url) <= 300 AND url ~* '^https://'),
  logo_url text CHECK (logo_url IS NULL OR (char_length(logo_url) <= 500 AND logo_url ~* '^https://')),
  description text CHECK (description IS NULL OR char_length(description) <= 280),
  category text NOT NULL DEFAULT 'DeFi' CHECK (char_length(category) BETWEEN 1 AND 32),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ecosystem_dapps_sort_created_idx
  ON public.ecosystem_dapps (sort_order ASC, created_at ASC);

ALTER TABLE public.ecosystem_dapps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ecosystem_dapps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ecosystem_dapps TO anon, authenticated;
GRANT ALL ON public.ecosystem_dapps TO service_role;

DROP POLICY IF EXISTS ecosystem_public_read ON public.ecosystem_dapps;
CREATE POLICY ecosystem_public_read
  ON public.ecosystem_dapps
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP TRIGGER IF EXISTS update_ecosystem_dapps_updated_at ON public.ecosystem_dapps;
CREATE TRIGGER update_ecosystem_dapps_updated_at
  BEFORE UPDATE ON public.ecosystem_dapps
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 4. page_visibility (public read, server-only owner/manager-signed writes)
CREATE TABLE IF NOT EXISTS public.page_visibility (
  page_key text PRIMARY KEY CHECK (char_length(page_key) BETWEEN 1 AND 128),
  is_hidden boolean NOT NULL DEFAULT false,
  updated_by text CHECK (updated_by IS NULL OR updated_by ~ '^0x[0-9a-fA-F]{40}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.page_visibility ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.page_visibility FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.page_visibility TO anon, authenticated;
GRANT ALL ON public.page_visibility TO service_role;

DROP POLICY IF EXISTS page_visibility_public_read ON public.page_visibility;
CREATE POLICY page_visibility_public_read
  ON public.page_visibility
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP TRIGGER IF EXISTS update_page_visibility_updated_at ON public.page_visibility;
CREATE TRIGGER update_page_visibility_updated_at
  BEFORE UPDATE ON public.page_visibility
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 5. market_metrics (public snapshot cache with realtime updates; no DELETE)
CREATE TABLE IF NOT EXISTS public.market_metrics (
  token_address text PRIMARY KEY CHECK (token_address ~ '^0x[0-9a-f]{40}$'),
  pair_address text CHECK (pair_address IS NULL OR pair_address ~ '^0x[0-9a-fA-F]{40}$'),
  price double precision NOT NULL DEFAULT 0 CHECK (price >= 0 AND price < 'Infinity'::double precision),
  price_usd double precision NOT NULL DEFAULT 0 CHECK (price_usd >= 0 AND price_usd < 'Infinity'::double precision),
  liquidity double precision NOT NULL DEFAULT 0 CHECK (liquidity >= 0 AND liquidity < 'Infinity'::double precision),
  liquidity_usd double precision NOT NULL DEFAULT 0 CHECK (liquidity_usd >= 0 AND liquidity_usd < 'Infinity'::double precision),
  change_24h double precision NOT NULL DEFAULT 0 CHECK (change_24h > '-Infinity'::double precision AND change_24h < 'Infinity'::double precision),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS market_metrics_updated_at_idx
  ON public.market_metrics (updated_at DESC);

ALTER TABLE public.market_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_metrics FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.market_metrics TO anon, authenticated;
GRANT ALL ON public.market_metrics TO service_role;

DROP POLICY IF EXISTS market_metrics_public_read ON public.market_metrics;
CREATE POLICY market_metrics_public_read
  ON public.market_metrics
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS market_metrics_public_insert ON public.market_metrics;
CREATE POLICY market_metrics_public_insert
  ON public.market_metrics
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    token_address ~ '^0x[0-9a-f]{40}$'
    AND (pair_address IS NULL OR pair_address ~ '^0x[0-9a-fA-F]{40}$')
    AND price >= 0 AND price < 'Infinity'::double precision
    AND price_usd >= 0 AND price_usd < 'Infinity'::double precision
    AND liquidity >= 0 AND liquidity < 'Infinity'::double precision
    AND liquidity_usd >= 0 AND liquidity_usd < 'Infinity'::double precision
    AND change_24h > '-Infinity'::double precision AND change_24h < 'Infinity'::double precision
  );

DROP POLICY IF EXISTS market_metrics_public_update ON public.market_metrics;
CREATE POLICY market_metrics_public_update
  ON public.market_metrics
  FOR UPDATE
  TO anon, authenticated
  USING (token_address ~ '^0x[0-9a-f]{40}$')
  WITH CHECK (
    token_address ~ '^0x[0-9a-f]{40}$'
    AND (pair_address IS NULL OR pair_address ~ '^0x[0-9a-fA-F]{40}$')
    AND price >= 0 AND price < 'Infinity'::double precision
    AND price_usd >= 0 AND price_usd < 'Infinity'::double precision
    AND liquidity >= 0 AND liquidity < 'Infinity'::double precision
    AND liquidity_usd >= 0 AND liquidity_usd < 'Infinity'::double precision
    AND change_24h > '-Infinity'::double precision AND change_24h < 'Infinity'::double precision
  );

DROP TRIGGER IF EXISTS update_market_metrics_updated_at ON public.market_metrics;
CREATE TRIGGER update_market_metrics_updated_at
  BEFORE UPDATE ON public.market_metrics
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'market_metrics'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.market_metrics;
  END IF;
END;
$$;

-- 6. Harden SECURITY DEFINER trigger functions so they are not callable via Data API RPC
REVOKE EXECUTE ON FUNCTION public.record_airdrop_claim_event() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_og_passport_holder_event() FROM PUBLIC, anon, authenticated;

COMMIT;
