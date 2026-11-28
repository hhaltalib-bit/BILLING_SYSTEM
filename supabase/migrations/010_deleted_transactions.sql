-- ════════════════════════════════════════════════════════════
-- 010 — Server-side undo for deleted transactions
-- Run once in the Supabase SQL Editor (after 004 and 005). Safe to re-run.
--
-- Before: deleteTransaction returned the deleted row to the browser and
-- restoreTransaction re-inserted WHATEVER the browser sent back — a user
-- could edit exchange_rate / is_salary / balance_applied and mint money in
-- their wallets.
--
-- Now the snapshot never leaves the database:
--   delete_transaction_with_undo(id) → deletes the row and stores a copy,
--                                      returns an undo id (one statement block,
--                                      atomic)
--   restore_deleted_transaction(undo) → re-inserts the stored copy
--
-- Users can only READ their own snapshots; nobody can INSERT/UPDATE them
-- through the API (no policy), so a forged snapshot cannot be restored.
-- ════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.deleted_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_id      UUID NOT NULL,
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_data JSONB NOT NULL,
  deleted_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at       TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '5 minutes')
);

ALTER TABLE public.deleted_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deleted_tx_own        ON public.deleted_transactions;
DROP POLICY IF EXISTS deleted_tx_own_select ON public.deleted_transactions;
CREATE POLICY deleted_tx_own_select ON public.deleted_transactions
  FOR SELECT USING ((select auth.uid()) = user_id);

CREATE INDEX IF NOT EXISTS idx_deleted_tx_user    ON public.deleted_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_deleted_tx_expires ON public.deleted_transactions(expires_at);

-- ── Delete + keep an undo copy ────────────────────────────────
-- Returns the undo id, or NULL if the transaction does not exist / is not
-- the caller's. The balance trigger (004) reverses the wallet effect.
CREATE OR REPLACE FUNCTION public.delete_transaction_with_undo(p_transaction_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  UUID := auth.uid();
  v_row  public.transactions;
  v_undo UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- Opportunistic cleanup of this user's expired snapshots
  DELETE FROM public.deleted_transactions
   WHERE user_id = v_uid AND expires_at < now();

  DELETE FROM public.transactions
   WHERE id = p_transaction_id AND user_id = v_uid
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.deleted_transactions (original_id, user_id, transaction_data)
  VALUES (v_row.id, v_uid, to_jsonb(v_row))
  RETURNING id INTO v_undo;

  RETURN v_undo;
END $$;

-- ── Restore from the stored copy ─────────────────────────────
-- Returns TRUE on success, FALSE if the snapshot is missing, expired or not
-- the caller's. The row comes back with its original id/date/budget_month and
-- balance_applied flag, so the balance trigger re-applies exactly what was
-- reversed.
CREATE OR REPLACE FUNCTION public.restore_deleted_transaction(p_undo_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  UUID := auth.uid();
  v_data JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.deleted_transactions
   WHERE id = p_undo_id AND user_id = v_uid AND expires_at > now()
  RETURNING transaction_data INTO v_data;

  IF v_data IS NULL THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.transactions
  SELECT (jsonb_populate_record(NULL::public.transactions, v_data)).*;

  RETURN TRUE;
END $$;

REVOKE ALL ON FUNCTION public.delete_transaction_with_undo(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_deleted_transaction(UUID)  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_transaction_with_undo(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_deleted_transaction(UUID)  TO authenticated;
