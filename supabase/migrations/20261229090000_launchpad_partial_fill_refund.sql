-- Track native-token refunds emitted by Bought.ethRefunded on partial-fill buys.
BEGIN;

ALTER TABLE public.launchpad_curve_trades
  ADD COLUMN IF NOT EXISTS eth_refunded_wei numeric NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.launchpad_curve_trades'::regclass
      AND conname = 'launchpad_curve_trades_eth_refunded_wei_check'
  ) THEN
    ALTER TABLE public.launchpad_curve_trades
      ADD CONSTRAINT launchpad_curve_trades_eth_refunded_wei_check
      CHECK (eth_refunded_wei >= 0);
  END IF;
END;
$$;

COMMIT;
