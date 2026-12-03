-- ════════════════════════════════════════════════════════════
-- 016 — Debts & loans
-- Run once in the Supabase SQL Editor (after 004, 005 and 011). Safe to re-run.
--
--   debts          — one row per loan: 'lent' (they owe me) or
--                    'borrowed' (I owe them), with a running amount_paid
--   debt_payments  — partial payments, one row each
--   add_debt_payment(...) — records a payment atomically: locks the debt,
--                    inserts the payment, updates amount_paid / status and,
--                    when a wallet is chosen, writes a ledger transaction
--                    (income for 'lent', expense for 'borrowed'). The wallet
--                    balance then moves through the existing trigger
--                    (migration 004) — balances are never edited directly.
-- ════════════════════════════════════════════════════════════

-- ── Tables ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.debts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('lent', 'borrowed')),
  person_name   TEXT NOT NULL,
  amount        NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  currency      TEXT NOT NULL DEFAULT 'IQD' CHECK (currency IN ('IQD', 'USD')),
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'settled')),
  amount_paid   NUMERIC(15,2) NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.debt_payments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id       UUID NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount        NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  currency      TEXT NOT NULL DEFAULT 'IQD' CHECK (currency IN ('IQD', 'USD')),
  wallet_id     UUID REFERENCES public.wallets(id) ON DELETE SET NULL,
  note          TEXT,
  paid_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additions beyond the base spec:
--   amount_in_debt_currency — what this payment took off the debt (after
--                             converting a USD payment on an IQD debt, etc.)
--   exchange_rate           — the IQD-per-USD rate used, when converted
--   transaction_id          — the ledger row that moved the wallet balance
ALTER TABLE public.debt_payments
  ADD COLUMN IF NOT EXISTS amount_in_debt_currency NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS exchange_rate           NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS transaction_id          UUID REFERENCES public.transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_debts_user_created  ON public.debts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_debt_payments_debt  ON public.debt_payments(debt_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_debt_payments_user  ON public.debt_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_payments_wallet ON public.debt_payments(wallet_id) WHERE wallet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_debt_payments_tx    ON public.debt_payments(transaction_id) WHERE transaction_id IS NOT NULL;

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.debts         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_own_debts ON public.debts;
CREATE POLICY users_own_debts ON public.debts
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS users_own_debt_payments ON public.debt_payments;
CREATE POLICY users_own_debt_payments ON public.debt_payments
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- ── Record a payment (atomic) ────────────────────────────────
-- SECURITY INVOKER: runs with the caller's RLS, so it can only see and touch
-- the caller's own debts, wallets and transactions. The exchange rate is read
-- here from system_settings, never taken from the client.
--
-- Errors (message → meaning), mapped to UI strings by the server action:
--   not_authenticated, debt_not_found, debt_settled, wallet_not_found,
--   exceeds_remaining, invalid_amount, invalid_currency
CREATE OR REPLACE FUNCTION public.add_debt_payment(
  p_debt_id   UUID,
  p_amount    NUMERIC,
  p_currency  TEXT,
  p_wallet_id UUID DEFAULT NULL,
  p_note      TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_debt       public.debts;
  v_rate       NUMERIC;
  v_converted  NUMERIC;
  v_remaining  NUMERIC;
  v_new_paid   NUMERIC;
  v_wallet_cur TEXT;
  v_tx_id      UUID;
  v_payment_id UUID;
  v_note       TEXT := NULLIF(btrim(p_note), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF p_currency NOT IN ('IQD', 'USD') THEN
    RAISE EXCEPTION 'invalid_currency' USING ERRCODE = '22023';
  END IF;

  -- Lock the debt so two concurrent payments cannot both pass the check
  SELECT * INTO v_debt FROM public.debts
   WHERE id = p_debt_id AND user_id = v_uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'debt_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_debt.status = 'settled' THEN
    RAISE EXCEPTION 'debt_settled' USING ERRCODE = '22023';
  END IF;

  SELECT usd_to_iqd INTO v_rate FROM public.system_settings WHERE id = 1;
  IF v_rate IS NULL OR v_rate <= 0 THEN
    v_rate := 1310;   -- DEFAULT_USD_TO_IQD in src/lib/constants.ts
  END IF;

  -- Payment amount expressed in the debt's currency
  IF p_currency = v_debt.currency THEN
    v_converted := p_amount;
  ELSIF p_currency = 'USD' THEN
    v_converted := round(p_amount * v_rate, 2);   -- USD → IQD
  ELSE
    v_converted := round(p_amount / v_rate, 2);   -- IQD → USD
  END IF;

  v_remaining := v_debt.amount - v_debt.amount_paid;
  -- 1-unit tolerance absorbs rounding when converting between currencies
  IF v_converted > v_remaining + (CASE WHEN p_currency = v_debt.currency THEN 0 ELSE 1 END) THEN
    RAISE EXCEPTION 'exceeds_remaining' USING ERRCODE = '22023';
  END IF;
  v_converted := LEAST(v_converted, v_remaining);
  v_new_paid  := v_debt.amount_paid + v_converted;

  -- Optional wallet: write a ledger row; the 004 trigger moves the balance.
  IF p_wallet_id IS NOT NULL THEN
    SELECT upper(right(type, 3)) INTO v_wallet_cur
      FROM public.wallets WHERE id = p_wallet_id AND user_id = v_uid;
    IF v_wallet_cur IS NULL THEN
      RAISE EXCEPTION 'wallet_not_found' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.transactions (
      user_id, type, amount, currency, wallet_from_id, wallet_to_id,
      note, exchange_rate, date, balance_applied
    ) VALUES (
      v_uid,
      CASE WHEN v_debt.type = 'lent' THEN 'income' ELSE 'expense' END,
      p_amount,
      p_currency,
      CASE WHEN v_debt.type = 'borrowed' THEN p_wallet_id END,
      CASE WHEN v_debt.type = 'lent'     THEN p_wallet_id END,
      CASE WHEN v_debt.type = 'lent' THEN 'تسديد دين من ' ELSE 'تسديد دين إلى ' END
        || v_debt.person_name || COALESCE(' — ' || v_note, ''),
      CASE WHEN v_wallet_cur <> p_currency THEN v_rate END,
      (now() AT TIME ZONE 'Asia/Baghdad')::date,
      TRUE
    ) RETURNING id INTO v_tx_id;
  END IF;

  INSERT INTO public.debt_payments (
    debt_id, user_id, amount, currency, wallet_id, note,
    amount_in_debt_currency, exchange_rate, transaction_id
  ) VALUES (
    v_debt.id, v_uid, p_amount, p_currency, p_wallet_id, v_note,
    v_converted,
    CASE WHEN p_currency <> v_debt.currency THEN v_rate END,
    v_tx_id
  ) RETURNING id INTO v_payment_id;

  UPDATE public.debts
     SET amount_paid = v_new_paid,
         status      = CASE WHEN v_new_paid >= amount THEN 'settled' ELSE 'partial' END,
         settled_at  = CASE WHEN v_new_paid >= amount THEN now() END
   WHERE id = v_debt.id;

  RETURN v_payment_id;
END $$;

REVOKE ALL ON FUNCTION public.add_debt_payment(UUID, NUMERIC, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_debt_payment(UUID, NUMERIC, TEXT, UUID, TEXT) TO authenticated;
