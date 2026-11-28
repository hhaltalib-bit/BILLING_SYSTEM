-- ════════════════════════════════════════════════════════════
-- 011 — Indexes, transaction-shape constraints, is_admin() hardening,
--       RLS policies with initPlan-cached auth.uid()
-- Run once in the Supabase SQL Editor (after 002–010). Safe to re-run.
-- ════════════════════════════════════════════════════════════

-- ── INDEXES ──────────────────────────────────────────────────

-- Main list / recent-transactions query: WHERE user_id ORDER BY date, created_at
CREATE INDEX IF NOT EXISTS idx_tx_user_date
  ON public.transactions(user_id, date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tx_user_category
  ON public.transactions(user_id, category_id);

-- Foreign-key indexes (deleting a wallet / category otherwise scans transactions)
CREATE INDEX IF NOT EXISTS idx_tx_wallet_from
  ON public.transactions(wallet_from_id) WHERE wallet_from_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tx_wallet_to
  ON public.transactions(wallet_to_id) WHERE wallet_to_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_budget_limits_category
  ON public.budget_limits(category_id);
-- (budget_limits(user_id, month, year) already exists as idx_budget_u)

-- Superseded / low-selectivity single-column indexes
DROP INDEX IF EXISTS public.idx_tx_date;   -- no user_id prefix; replaced by idx_tx_user_date
DROP INDEX IF EXISTS public.idx_tx_type;   -- 3 distinct values, never used alone

-- ── CONSTRAINTS ──────────────────────────────────────────────
-- The app already writes rows this way; the database now enforces it, so a
-- client writing directly through the REST API cannot create malformed rows.
--
-- NOT VALID: enforced for every new/updated row, but existing rows are not
-- re-checked (an old malformed row would otherwise make this migration fail).
-- To check existing data and then validate:
--   SELECT id, type, wallet_from_id, wallet_to_id FROM public.transactions
--    WHERE NOT ((type = 'income'   AND wallet_to_id IS NOT NULL AND wallet_from_id IS NULL)
--            OR (type = 'expense'  AND wallet_from_id IS NOT NULL AND wallet_to_id IS NULL)
--            OR (type = 'transfer' AND wallet_from_id IS NOT NULL AND wallet_to_id IS NOT NULL
--                                  AND wallet_from_id <> wallet_to_id));
--   ALTER TABLE public.transactions VALIDATE CONSTRAINT chk_tx_wallet_shape;

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS chk_tx_wallet_shape;
ALTER TABLE public.transactions ADD CONSTRAINT chk_tx_wallet_shape CHECK (
  (type = 'income'   AND wallet_to_id IS NOT NULL AND wallet_from_id IS NULL) OR
  (type = 'expense'  AND wallet_from_id IS NOT NULL AND wallet_to_id IS NULL) OR
  (type = 'transfer' AND wallet_from_id IS NOT NULL AND wallet_to_id IS NOT NULL
                     AND wallet_from_id <> wallet_to_id)
) NOT VALID;

-- (amount > 0 is already enforced by the column CHECK in schema.sql)

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS chk_tx_exchange_rate;
ALTER TABLE public.transactions ADD CONSTRAINT chk_tx_exchange_rate
  CHECK (exchange_rate IS NULL OR exchange_rate > 0) NOT VALID;

ALTER TABLE public.savings_goals DROP CONSTRAINT IF EXISTS chk_goal_saved_nonneg;
ALTER TABLE public.savings_goals ADD CONSTRAINT chk_goal_saved_nonneg
  CHECK (saved_amount IS NULL OR saved_amount >= 0) NOT VALID;

-- ── is_admin(): pin search_path ──────────────────────────────
-- SECURITY DEFINER without a fixed search_path can be tricked into resolving
-- `profiles` to an attacker-created object.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- ── RLS: (select auth.uid()) is evaluated once per query ─────
-- instead of once per row. Same rules as before; WITH CHECK made explicit.

DROP POLICY IF EXISTS tx_own ON public.transactions;
CREATE POLICY tx_own ON public.transactions
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS tx_admin ON public.transactions;
CREATE POLICY tx_admin ON public.transactions
  FOR SELECT USING ((select public.is_admin()));

DROP POLICY IF EXISTS wallets_own ON public.wallets;
CREATE POLICY wallets_own ON public.wallets
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS gold_own ON public.gold_purchases;
CREATE POLICY gold_own ON public.gold_purchases
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_own_read ON public.profiles;
CREATE POLICY profiles_own_read ON public.profiles
  FOR SELECT USING ((select auth.uid()) = id);

-- Role changes stay blocked by the profiles_lock_role TRIGGER (migration 002).
-- A WITH CHECK that sub-selects from profiles would raise
-- "infinite recursion detected in policy" — do not add one.
DROP POLICY IF EXISTS profiles_own_update ON public.profiles;
CREATE POLICY profiles_own_update ON public.profiles
  FOR UPDATE USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);
