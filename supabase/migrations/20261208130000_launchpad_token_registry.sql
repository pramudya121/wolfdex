BEGIN;

CREATE TABLE public.launchpad_tokens (
  address text PRIMARY KEY CHECK (address ~ '^0x[0-9A-Fa-f]{40}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 32),
  symbol text NOT NULL CHECK (char_length(symbol) BETWEEN 2 AND 11),
  decimals integer NOT NULL DEFAULT 18 CHECK (decimals BETWEEN 0 AND 36),
  logo_url text,
  creator text CHECK (creator IS NULL OR creator ~ '^0x[0-9A-Fa-f]{40}$'),
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX launchpad_tokens_created_at_idx
  ON public.launchpad_tokens (created_at DESC);

ALTER TABLE public.launchpad_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launchpad_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.launchpad_tokens TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.launchpad_tokens TO service_role;

CREATE POLICY launchpad_tokens_public_read
  ON public.launchpad_tokens
  FOR SELECT
  TO anon, authenticated
  USING (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.launchpad_tokens;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;

COMMIT;
