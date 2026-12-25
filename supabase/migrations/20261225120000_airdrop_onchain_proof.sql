BEGIN;

-- Every claim must now be backed by a verified on-chain transaction. Claims
-- recorded before verification existed have no proof, so they are removed.
DELETE FROM public.airdrop_completions;

ALTER TABLE public.airdrop_completions
  ADD COLUMN tx_hash text NOT NULL CHECK (tx_hash ~ '^0x[0-9a-f]{64}$');

-- A single transaction can prove only one task claim.
CREATE UNIQUE INDEX airdrop_completions_tx_hash_key ON public.airdrop_completions (tx_hash);

COMMIT;
