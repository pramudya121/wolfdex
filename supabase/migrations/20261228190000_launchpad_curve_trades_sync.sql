-- Idempotent migration capturing launchpad_curve_trades schema, indexes,
-- RLS policy, and realtime publication in sync with the live Supabase database.
BEGIN;

CREATE TABLE IF NOT EXISTS public.launchpad_curve_trades (
  chain_id integer NOT NULL,
  curve_address text NOT NULL CHECK (curve_address ~ '^0x[0-9a-f]{40}$'),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-f]{40}$'),
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  log_index integer NOT NULL CHECK (log_index >= 0),
  block_number bigint NOT NULL CHECK (block_number >= 0),
  block_hash text NOT NULL CHECK (block_hash ~ '^0x[0-9a-f]{64}$'),
  block_timestamp bigint NOT NULL CHECK (block_timestamp > 0),
  side text NOT NULL CHECK (side = ANY (ARRAY['buy'::text, 'sell'::text])),
  account_address text NOT NULL CHECK (account_address ~ '^0x[0-9a-f]{40}$'),
  eth_wei numeric NOT NULL CHECK (eth_wei >= 0),
  token_amount numeric NOT NULL CHECK (token_amount >= 0),
  price_wei numeric NOT NULL CHECK (price_wei >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, transaction_hash, log_index)
);

CREATE INDEX IF NOT EXISTS launchpad_curve_trades_curve_block_idx
  ON public.launchpad_curve_trades (chain_id, curve_address, block_number DESC, log_index DESC);

CREATE INDEX IF NOT EXISTS launchpad_curve_trades_curve_time_idx
  ON public.launchpad_curve_trades (chain_id, curve_address, block_timestamp DESC, block_number DESC, log_index DESC);

CREATE INDEX IF NOT EXISTS launchpad_curve_trades_chain_time_token_idx
  ON public.launchpad_curve_trades (chain_id, block_timestamp DESC, token_address);

ALTER TABLE public.launchpad_curve_trades ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launchpad_curve_trades FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.launchpad_curve_trades TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.launchpad_curve_trades TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'launchpad_curve_trades'
      AND policyname = 'launchpad_curve_trades_public_read'
  ) THEN
    CREATE POLICY launchpad_curve_trades_public_read
      ON public.launchpad_curve_trades
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.launchpad_curve_trades;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;

COMMIT;
