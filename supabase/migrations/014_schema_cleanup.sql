-- ════════════════════════════════════════════════════════════
-- 014 — created_at is never NULL
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- schema.sql declared `created_at TIMESTAMPTZ DEFAULT NOW()` without NOT NULL.
-- Backfill first (SET NOT NULL fails if any NULL is left), then enforce.
-- ════════════════════════════════════════════════════════════

UPDATE public.transactions   SET created_at = now() WHERE created_at IS NULL;
UPDATE public.wallets        SET created_at = now() WHERE created_at IS NULL;
UPDATE public.gold_purchases SET created_at = now() WHERE created_at IS NULL;

ALTER TABLE public.transactions
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL;

ALTER TABLE public.wallets
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL;

ALTER TABLE public.gold_purchases
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL;
