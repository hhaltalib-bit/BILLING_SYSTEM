'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'
import { revalidatePath } from 'next/cache'
import { type ActionResult, ok, fail, notAuthenticated, unknownError, ERROR_CODES } from '@/lib/action-result'
import { AddDebtSchema, AddDebtPaymentSchema, firstIssue } from '@/lib/validators'
import { WALLET_META, WALLET_ORDER, WALLET_LABELS_AR, DEFAULT_USD_TO_IQD } from '@/lib/constants'
import { log } from '@/lib/logger'
import type { WalletType } from '@/lib/types'
import type { Debt, DebtPayment, DebtType, DebtWallet } from '@/types/debts'

// Tables and the add_debt_payment RPC: supabase/migrations/016_debts_module.sql.
// Like the other actions, this uses the signed-in user's client (RLS applies).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FUNCTION_NOT_FOUND = 'PGRST202'   // PostgREST: RPC missing (migration 016 not run yet)
const TABLE_NOT_FOUND    = '42P01'
const MIGRATION_MISSING  = 'شغّل ترحيل قاعدة البيانات 016 أولاً'

const DEBT_COLUMNS = 'id, user_id, type, person_name, amount, currency, note, status, amount_paid, created_at, settled_at'

type DebtRow = Omit<Debt, 'amount' | 'amount_paid'> & { amount: number | string; amount_paid: number | string }
const toDebt = (r: DebtRow): Debt => ({ ...r, amount: Number(r.amount), amount_paid: Number(r.amount_paid) })

function revalidateAll() {
  revalidatePath('/debts')
  revalidatePath('/dashboard')
  revalidatePath('/transactions')
}

// ── Read ─────────────────────────────────────────────────────

/** All of the user's debts, newest first. */
export async function getDebts(): Promise<ActionResult<Debt[]>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('debts')
    .select(DEBT_COLUMNS)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) {
    log('error', 'getDebts', 'select failed', error)
    return error.code === TABLE_NOT_FOUND ? fail(ERROR_CODES.UNKNOWN, MIGRATION_MISSING) : unknownError()
  }
  return ok(((data ?? []) as DebtRow[]).map(toDebt))
}

/** Wallets for the payment modal (name + balance) and the current USD→IQD rate. */
export async function getDebtFormData(): Promise<ActionResult<{ wallets: DebtWallet[]; usdToIqd: number }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const supabase = await createServerSupabaseClient()
  const [{ data, error }, { data: settings }] = await Promise.all([
    supabase
      .from('wallets')
      .select('id, type, balance')
      .eq('user_id', user.id),
    supabase
      .from('system_settings')
      .select('usd_to_iqd')
      .eq('id', 1)
      .maybeSingle(),
  ])
  if (error) {
    log('error', 'getDebtFormData', 'select failed', error)
    return unknownError()
  }

  const wallets = ((data ?? []) as { id: string; type: WalletType; balance: number | string }[])
    .sort((a, b) => WALLET_ORDER.indexOf(a.type) - WALLET_ORDER.indexOf(b.type))
    .map((w) => ({
      id:          w.id,
      wallet_type: w.type,
      currency:    WALLET_META[w.type].currency,
      balance:     Number(w.balance),
      label:       WALLET_LABELS_AR[w.type] ?? w.type,
    }))
  return ok({ wallets, usdToIqd: Number(settings?.usd_to_iqd ?? 0) || DEFAULT_USD_TO_IQD })
}

/** Payments recorded against one debt, newest first. */
export async function getDebtPayments(debtId: string): Promise<ActionResult<DebtPayment[]>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!UUID_RE.test(debtId)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('debt_payments')
    .select('id, debt_id, user_id, amount, currency, wallet_id, note, paid_at, amount_in_debt_currency, wallet:wallets(type)')
    .eq('user_id', user.id)
    .eq('debt_id', debtId)
    .order('paid_at', { ascending: false })

  if (error) {
    log('error', 'getDebtPayments', 'select failed', error)
    return unknownError()
  }

  type Row = Omit<DebtPayment, 'amount' | 'amount_in_debt_currency' | 'wallet_type'> & {
    amount: number | string
    amount_in_debt_currency: number | string | null
    wallet: { type: WalletType } | null
  }
  return ok(((data ?? []) as unknown as Row[]).map(({ wallet, ...p }) => ({
    ...p,
    amount:                  Number(p.amount),
    amount_in_debt_currency: Number(p.amount_in_debt_currency ?? p.amount),
    wallet_type:             wallet?.type ?? null,
  })))
}

// ── Write ────────────────────────────────────────────────────

export interface AddDebtInput {
  type: DebtType
  person_name: string
  amount: number
  currency: 'IQD' | 'USD'
  note?: string | null
}

export async function addDebt(rawInput: AddDebtInput): Promise<ActionResult<Debt>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddDebtSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('debts')
    .insert({
      user_id:     user.id,
      type:        input.type,
      person_name: input.person_name,
      amount:      input.amount,
      currency:    input.currency,
      note:        input.note?.trim() || null,
      status:      'open',
      amount_paid: 0,
    })
    .select(DEBT_COLUMNS)
    .single()

  if (error) {
    log('error', 'addDebt', 'insert failed', error)
    return error.code === TABLE_NOT_FOUND ? fail(ERROR_CODES.UNKNOWN, MIGRATION_MISSING) : unknownError()
  }
  revalidatePath('/debts')
  return ok(toDebt(data as DebtRow))
}

export interface AddPaymentInput {
  debt_id: string
  amount: number
  currency: 'IQD' | 'USD'
  wallet_id?: string | null
  note?: string | null
}

// Messages raised by public.add_debt_payment → UI strings
const RPC_ERRORS: Record<string, { code: keyof typeof ERROR_CODES; message: string }> = {
  debt_not_found:    { code: 'NOT_FOUND',        message: 'الدين غير موجود' },
  wallet_not_found:  { code: 'NOT_FOUND',        message: 'المحفظة غير موجودة' },
  debt_settled:      { code: 'VALIDATION_ERROR', message: 'هذا الدين مسدّد بالكامل' },
  exceeds_remaining: { code: 'VALIDATION_ERROR', message: 'المبلغ أكبر من المتبقي' },
  invalid_amount:    { code: 'VALIDATION_ERROR', message: 'أدخل مبلغاً صحيحاً' },
  invalid_currency:  { code: 'VALIDATION_ERROR', message: 'عملة غير صالحة' },
}

/**
 * Records a payment. One RPC does it atomically (migration 016): payment row,
 * debt amount_paid/status, and — when a wallet is chosen — a ledger
 * transaction whose trigger moves the wallet balance (lent → added,
 * borrowed → deducted). The exchange rate is read inside the database.
 */
export async function addPayment(rawInput: AddPaymentInput): Promise<ActionResult<{ payment: DebtPayment; debt: Debt }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddDebtPaymentSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()
  const { data: paymentId, error } = await supabase.rpc('add_debt_payment', {
    p_debt_id:   input.debt_id,
    p_amount:    input.amount,
    p_currency:  input.currency,
    p_wallet_id: input.wallet_id || null,
    p_note:      input.note?.trim() || null,
  })

  if (error) {
    if (error.code === FUNCTION_NOT_FOUND) return fail(ERROR_CODES.UNKNOWN, MIGRATION_MISSING)
    const known = RPC_ERRORS[error.message]
    if (known) return fail(ERROR_CODES[known.code], known.message)
    log('error', 'addPayment', 'add_debt_payment failed', error)
    return unknownError()
  }

  const [{ data: debtRow }, payments] = await Promise.all([
    supabase.from('debts').select(DEBT_COLUMNS).eq('id', input.debt_id).eq('user_id', user.id).single(),
    getDebtPayments(input.debt_id),
  ])
  const payment = payments.ok ? payments.data.find((p) => p.id === paymentId) : undefined

  revalidateAll()
  if (!debtRow || !payment) return unknownError()   // saved, but could not be read back
  return ok({ payment, debt: toDebt(debtRow as DebtRow) })
}

/** Delete a debt. Only allowed while it has no payments (status 'open'). */
export async function deleteDebt(debtId: string): Promise<ActionResult> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!UUID_RE.test(debtId)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('debts')
    .delete()
    .eq('id', debtId)
    .eq('user_id', user.id)
    .eq('status', 'open')
    .eq('amount_paid', 0)
    .select('id')

  if (error) {
    log('error', 'deleteDebt', 'delete failed', error)
    return unknownError()
  }
  if (!data || data.length === 0) {
    return fail(ERROR_CODES.VALIDATION_ERROR, 'لا يمكن حذف دين عليه دفعات')
  }
  revalidatePath('/debts')
  return ok()
}
