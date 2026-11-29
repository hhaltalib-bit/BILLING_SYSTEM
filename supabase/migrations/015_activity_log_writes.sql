-- ════════════════════════════════════════════════════════════
-- 015 — Record transaction deletions in activity_log
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- The table already exists (schema.sql) but nothing wrote to it.
-- schema.sql has `action TEXT NOT NULL` with no default; give it one so
-- inserts that only set action_type still succeed.
-- ════════════════════════════════════════════════════════════

ALTER TABLE public.activity_log
  ADD COLUMN IF NOT EXISTS action_type  TEXT NOT NULL DEFAULT 'delete',
  ADD COLUMN IF NOT EXISTS entity_type  TEXT NOT NULL DEFAULT 'transaction',
  ADD COLUMN IF NOT EXISTS entity_id    UUID,
  ADD COLUMN IF NOT EXISTS details      JSONB,
  ADD COLUMN IF NOT EXISTS performed_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.activity_log
  ALTER COLUMN action SET DEFAULT 'delete';

-- Index for the per-user, newest-first listing
CREATE INDEX IF NOT EXISTS idx_activity_log_user_date
  ON public.activity_log(user_id, performed_at DESC);

-- RLS: users read and add their own entries only. No UPDATE/DELETE policy,
-- so the log stays append-only through the API (same rule as audit_log, 012).
DROP POLICY IF EXISTS activity_log_own        ON public.activity_log;
DROP POLICY IF EXISTS activity_log_own_select ON public.activity_log;
DROP POLICY IF EXISTS activity_log_own_insert ON public.activity_log;
CREATE POLICY activity_log_own_select ON public.activity_log
  FOR SELECT USING ((select auth.uid()) = user_id);
CREATE POLICY activity_log_own_insert ON public.activity_log
  FOR INSERT WITH CHECK ((select auth.uid()) = user_id);
