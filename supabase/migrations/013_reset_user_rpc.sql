-- ════════════════════════════════════════════════════════════
-- 013 — Atomic operations as RPCs
--   reset_user_data(user)          : the Settings "danger zone" wipe
--   add_to_savings_goal(goal, amt) : saved_amount += amt without a lost update
-- Run once in the Supabase SQL Editor (after 010). Safe to re-run.
--
-- Both are SECURITY DEFINER (they bypass RLS), so each one checks that the
-- caller acts on their own data. NOTE: `auth.uid() != p_user_id` would be
-- NULL — i.e. NOT raise — for an anonymous caller; IS DISTINCT FROM is used.
-- ════════════════════════════════════════════════════════════

-- ── Reset: everything in ONE transaction ─────────────────────
-- Keeps the account, profile name, wallets (balances → 0) and custom
-- categories — same result as the previous step-by-step reset, but a failure
-- now rolls back instead of leaving the data half-deleted.
CREATE OR REPLACE FUNCTION public.reset_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  -- transactions first: they reference wallets / categories
  DELETE FROM public.transactions         WHERE user_id = p_user_id;
  DELETE FROM public.gold_purchases       WHERE user_id = p_user_id;
  DELETE FROM public.budget_limits        WHERE user_id = p_user_id;
  DELETE FROM public.savings_goals        WHERE user_id = p_user_id;
  DELETE FROM public.recurring_expenses   WHERE user_id = p_user_id;
  DELETE FROM public.deleted_transactions WHERE user_id = p_user_id;   -- migration 010

  UPDATE public.wallets  SET balance    = 0 WHERE user_id = p_user_id;
  UPDATE public.profiles SET salary_iqd = 0 WHERE id      = p_user_id;
END $$;

-- ── Add to a savings goal (atomic increment) ─────────────────
-- Returns TRUE if the goal was found (and is the caller's), FALSE otherwise.
CREATE OR REPLACE FUNCTION public.add_to_savings_goal(
  p_goal_id UUID,
  p_amount  NUMERIC,
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be positive' USING ERRCODE = '22023';
  END IF;

  UPDATE public.savings_goals
     SET saved_amount = COALESCE(saved_amount, 0) + p_amount,
         is_completed = COALESCE(saved_amount, 0) + p_amount >= target_amount
   WHERE id = p_goal_id AND user_id = p_user_id;

  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.reset_user_data(UUID)                      FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_to_savings_goal(UUID, NUMERIC, UUID)   FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_user_data(UUID)                    TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_to_savings_goal(UUID, NUMERIC, UUID) TO authenticated;
