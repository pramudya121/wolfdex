-- Idempotent migration capturing the launchpad watchlist and comment tables
-- used by the WolfDex launchpad backend endpoints.
BEGIN;

CREATE TABLE IF NOT EXISTS public.launchpad_watchlists (
  wallet_address text NOT NULL CHECK (wallet_address ~ '^0x[0-9a-f]{40}$'),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-f]{40}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet_address, token_address)
);

CREATE INDEX IF NOT EXISTS launchpad_watchlists_token_idx
  ON public.launchpad_watchlists (token_address);

ALTER TABLE public.launchpad_watchlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launchpad_watchlists FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.launchpad_watchlists TO service_role;

CREATE TABLE IF NOT EXISTS public.launchpad_token_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id integer NOT NULL CHECK (chain_id > 0),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-f]{40}$'),
  author_address text NOT NULL CHECK (author_address ~ '^0x[0-9a-f]{40}$'),
  body text NOT NULL CHECK (char_length(btrim(body)) >= 1 AND char_length(btrim(body)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS launchpad_token_comments_token_created_idx
  ON public.launchpad_token_comments (chain_id, token_address, created_at DESC);

CREATE INDEX IF NOT EXISTS launchpad_token_comments_author_created_idx
  ON public.launchpad_token_comments (author_address, created_at DESC);

ALTER TABLE public.launchpad_token_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launchpad_token_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.launchpad_token_comments TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.launchpad_token_comments TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'launchpad_token_comments'
      AND policyname = 'launchpad_token_comments_public_read'
  ) THEN
    CREATE POLICY launchpad_token_comments_public_read
      ON public.launchpad_token_comments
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
      ALTER PUBLICATION supabase_realtime ADD TABLE public.launchpad_token_comments;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;

COMMIT;
