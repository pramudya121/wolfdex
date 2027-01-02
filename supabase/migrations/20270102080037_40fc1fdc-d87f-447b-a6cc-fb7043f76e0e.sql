GRANT SELECT ON public.token_holder_snapshots TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'token_holder_snapshots'
      AND policyname = 'token_holder_snapshots_public_read'
  ) THEN
    CREATE POLICY token_holder_snapshots_public_read
      ON public.token_holder_snapshots
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END;
$$;