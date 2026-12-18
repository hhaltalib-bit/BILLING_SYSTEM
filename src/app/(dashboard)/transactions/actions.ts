'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'
import { revalidatePath } from 'next/cache'
import { WALLET_META, WALLET_ORDER, WALLET_LABELS_AR, DEFAULT_USD_TO_IQD, TRANSACTION_FETCH_LIMIT, PERIOD_FETCH_CAP } from '@/lib/constants'
import { type ActionResult, ok, fail, notAuthenticated, unknownError, ERROR_CODES } from '@/lib/action-result'
import { AddTransactionSchema, UpdateTransactionSchema, firstIssue } from '@/lib/validators'
import { log } from '@/lib/logger'
import type { WalletType } from '@/lib/types'
import type { TxType, Currency, Transaction, Wallet, Category } from '@/types/transaction'

// Adapted to the Part 1 schema (supabase/schema.sql):
//   wallets.type (currency derived from WALLET_META)
//   categories.name_ar / name_en / icon  (no `type` column → every category is 'both')
//   transactions.wallet_from_id / wallet_to_id

type SupabaseServer = Awaited<ReturnType<typeof createServerSupabaseClient>>
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


// ── Fetch ────────────────────────────────────────────────────

// Wallets + categories for the Add Transaction form
async function loadFormData(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, userId: string) {
  // Wallets and categories are independent — fetch in parallel
  const [{ data: walletsData }, categories] = await Promise.all([
    supabase
      .from('wallets')
      .select('id, type, balance')
      .eq('user_id', userId),
    loadCategories(supabase, userId),
  ])

  const wallets: Wallet[] = ((walletsData ?? []) as { id: string; type: WalletType; balance: number | string }[])
    .sort((a, b) => WALLET_ORDER.indexOf(a.type) - WALLET_ORDER.indexOf(b.type))
    .map((w) => ({
      id:          w.id,
      wallet_type: w.type,
      balance:     Number(w.balance),
      currency:    WALLET_META[w.type].currency,
      label:       WALLET_LABELS_AR[w.type] ?? w.type,
    }))

  return { wallets, categories }
}

// Categories: global defaults (user_id IS NULL) + the user's own.
// Order: defaults A–Z, then the user's own A–Z, with "Other" last.
async function loadCategories(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, userId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name_ar, icon, user_id')
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .order('name_ar')
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as { id: string; name_ar: string; icon: string | null; user_id: string | null }[]
  const rank = (c: { name_ar: string; user_id: string | null }) => (c.name_ar === 'أخرى' ? 2 : c.user_id ? 1 : 0)
  return rows
    .sort((a, b) => rank(a) - rank(b) || a.name_ar.localeCompare(b.name_ar, 'ar'))
    .map((c) => ({ id: c.id, name: c.name_ar, type: 'both', icon: c.icon ?? 'tag', is_custom: c.user_id !== null }))
}

/** All categories visible to the user (Settings → Categories). */
export async function getCategories(): Promise<Category[]> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')
  return loadCategories(supabase, user.id)
}

/** Lightweight: only what the Add Transaction modal needs (no transaction list). */
export async function getTransactionFormData(): Promise<{ wallets: Wallet[]; categories: Category[] }> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')
  return loadFormData(supabase, user.id)
}


// Up to this many transactions are loaded for the list, its filters and search.

const TX_SELECT = `
  id, amount, currency, type, note, date, budget_month, is_salary, created_at, balance_applied,
  category_id, wallet_from_id, wallet_to_id,
  categories(name_ar),
  from_wallet:wallets!transactions_wallet_from_id_fkey(type),
  to_wallet:wallets!transactions_wallet_to_id_fkey(type)
`

async function loadTransactions(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  range?: { from: string; to: string },   // inclusive YYYY-MM-DD; no row limit when set
  page?: { offset: number; size: number },
): Promise<Transaction[]> {
  let query = supabase
    .from('transactions')
    .select(TX_SELECT)
    .eq('user_id', userId)
  if (range) query = query.gte('date', range.from).lte('date', range.to)
  query = query
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
  // Paged reads need a unique last sort key, or ties could repeat or skip rows between pages
  const { data: txData, error } = await (page
    ? query.order('id').range(page.offset, page.offset + page.size - 1)
    : query.limit(range ? 10_000 : TRANSACTION_FETCH_LIMIT))
  if (error) throw new Error(error.message)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase nested joins have complex inferred types
  return (txData ?? []).map((tx: any) => ({
    id:               tx.id,
    amount:           Number(tx.amount),
    currency:         tx.currency as Currency,
    type:             tx.type as TxType,
    note:             tx.note ?? null,
    category_id:      tx.category_id ?? null,
    category_name:    tx.categories?.name_ar ?? null,
    from_wallet_id:   tx.wallet_from_id ?? null,
    to_wallet_id:     tx.wallet_to_id ?? null,
    from_wallet_type: tx.from_wallet?.type ?? null,
    to_wallet_type:   tx.to_wallet?.type   ?? null,
    date:             tx.date ?? String(tx.created_at).slice(0, 10),
    budget_month:     tx.budget_month ?? `${String(tx.date ?? tx.created_at).slice(0, 7)}-01`,
    is_salary:        !!tx.is_salary,
    created_at:       tx.created_at,
    balance_applied:  !!tx.balance_applied,
  }))
}

/** Transactions for the global search (Ctrl+K), loaded lazily when it opens. */
export async function getSearchTransactions(): Promise<Transaction[]> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')
  return loadTransactions(supabase, user.id)
}

export async function getTransactionsPageData() {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const [{ wallets, categories }, transactions] = await Promise.all([
    loadFormData(supabase, user.id),
    loadTransactions(supabase, user.id),
  ])
  return { wallets, categories, transactions }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const PERIOD_PAGE_SIZE = 1_000   // PostgREST's default max rows per response

/** The user's transactions dated from..to (inclusive YYYY-MM-DD), newest first,
 *  at most PERIOD_FETCH_CAP rows. */
export async function getTransactionsInRange(from: string, to: string): Promise<ActionResult<Transaction[]>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to) || from > to) return fail(ERROR_CODES.VALIDATION_ERROR, 'تاريخ غير صالح')

  const supabase = await createServerSupabaseClient()
  try {
    const rows: Transaction[] = []
    while (rows.length < PERIOD_FETCH_CAP) {
      const chunk = await loadTransactions(supabase, user.id, { from, to }, { offset: rows.length, size: PERIOD_PAGE_SIZE })
      rows.push(...chunk)
      if (chunk.length < PERIOD_PAGE_SIZE) break
    }
    return ok(rows)
  } catch (err) {
    log('error', 'getTransactionsInRange', 'load failed', err)
    return unknownError()
  }
}

/** Everything the monthly PDF needs: all of the month's transactions (not the
 *  list's TRANSACTION_FETCH_LIMIT window) and the current USD→IQD rate. */
export async function getMonthExportData(month: string): Promise<ActionResult<{ transactions: Transaction[]; usdToIqd: number }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  const mm = match ? Number(match[2]) : 0
  if (!match || mm < 1 || mm > 12) return fail(ERROR_CODES.VALIDATION_ERROR, 'تاريخ غير صالح')

  const lastDay = new Date(Date.UTC(Number(match[1]), mm, 0)).getUTCDate()
  const supabase = await createServerSupabaseClient()
  try {
    const [transactions, { data: settings }] = await Promise.all([
      loadTransactions(supabase, user.id, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` }),
      supabase.from('system_settings').select('usd_to_iqd').eq('id', 1).maybeSingle(),
    ])
    return ok({ transactions, usdToIqd: Number(settings?.usd_to_iqd ?? 0) || DEFAULT_USD_TO_IQD })
  } catch (err) {
    log('error', 'getMonthExportData', 'load failed', err)
    return unknownError()
  }
}

// ── Add Transaction ──────────────────────────────────────────

export interface AddTransactionInput {
  type: TxType
  amount: number
  currency: Currency
  from_wallet_id: string
  to_wallet_id?: string
  category_id?: string
  note?: string
}

export async function addTransaction(rawInput: AddTransactionInput): Promise<ActionResult<{ id: string }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddTransactionSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()

  // The modal always sends the selected wallet as `from_wallet_id`.
  // Income flows INTO that wallet, so store it as wallet_to_id.
  const walletFrom = input.type === 'income' ? null : input.from_wallet_id
  const walletTo   = input.type === 'income' ? input.from_wallet_id
                   : input.type === 'transfer' ? (input.to_wallet_id ?? null)
                   : null

  if (input.type === 'transfer' && !walletTo) return fail(ERROR_CODES.VALIDATION_ERROR, 'اختر محفظة الوجهة')
  if (input.type === 'transfer' && walletFrom === walletTo) return fail(ERROR_CODES.VALIDATION_ERROR, 'اختر محفظتين مختلفتين')

  // Guard: every referenced wallet must exist and belong to this user, and the
  // category must be a global default or the user's own (FK checks alone
  // would accept another user's ids).
  const walletIds = [walletFrom, walletTo].filter((id): id is string => !!id)
  const [{ data: owned }, categoryOk] = await Promise.all([
    supabase
      .from('wallets')
      .select('id, type')
      .eq('user_id', user.id)
      .in('id', walletIds),
    categoryVisible(supabase, user.id, input.category_id),
  ])
  if ((owned ?? []).length !== new Set(walletIds).size) return fail(ERROR_CODES.NOT_FOUND, 'المحفظة غير موجودة')
  if (!categoryOk) return fail(ERROR_CODES.NOT_FOUND, 'الفئة غير موجودة')

  // If any wallet's currency differs from the transaction currency, the DB
  // trigger converts with exchange_rate — store today's rate on the row so
  // a later delete reverses exactly what was applied.
  const needsRate = (owned as { id: string; type: WalletType }[])
    .some((w) => WALLET_META[w.type].currency !== input.currency)
  let exchangeRate: number | null = null
  if (needsRate) {
    const { data: settings } = await supabase
      .from('system_settings')
      .select('usd_to_iqd')
      .eq('id', 1)
      .maybeSingle()
    exchangeRate = Number(settings?.usd_to_iqd ?? 0) || DEFAULT_USD_TO_IQD
  }

  const { data: inserted, error } = await supabase.from('transactions').insert({
    exchange_rate:   exchangeRate,
    balance_applied: true,   // DB trigger (migration 004) applies it to wallet balances
    user_id:        user.id,
    type:           input.type,
    amount:         input.amount,
    currency:       input.currency,
    wallet_from_id: walletFrom,
    wallet_to_id:   walletTo,
    category_id:    input.category_id  || null,
    note:           input.note?.trim() || null,
  }).select('id').single()

  if (error) {
    log('error', 'addTransaction', 'insert failed', error)
    return unknownError()
  }
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  return ok({ id: (inserted as { id: string }).id })
}

/** Category id is empty (none), a global default, or one of the user's own. */
async function categoryVisible(supabase: SupabaseServer, userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return true
  const { data } = await supabase
    .from('categories')
    .select('id')
    .eq('id', categoryId)
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .maybeSingle()
  return !!data
}

// ── Delete Transaction (with server-side undo) ───────────────
// Migration 010: the deleted row is copied into deleted_transactions inside
// the database and only an opaque undo id reaches the browser. The wallet
// balance reversal is done by the DB trigger (migration 004).

const FUNCTION_NOT_FOUND = 'PGRST202'   // PostgREST: RPC missing (migration 010 not run yet)

export async function deleteTransaction(id: string): Promise<ActionResult<{ undoId: string | null }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!UUID_RE.test(id)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')

  const supabase = await createServerSupabaseClient()

  // Snapshot for the activity log, read before the row disappears.
  // Any transaction of the user's can be deleted — no date / balance filter.
  const { data: snapshot } = await supabase
    .from('transactions')
    .select('amount, currency, type, note, date, created_at, categories(name_ar)')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()

  const { data: undoId, error } = await supabase.rpc('delete_transaction_with_undo', { p_transaction_id: id })

  if (error?.code === FUNCTION_NOT_FOUND) {
    // Until migration 010 is applied: plain delete, no undo offered.
    log('warn', 'deleteTransaction', 'delete_transaction_with_undo missing — run migration 010; deleting without undo')
    const { data: deleted, error: delErr } = await supabase
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id')
    if (delErr) {
      log('error', 'deleteTransaction', 'delete failed', delErr)
      return unknownError()
    }
    if (!deleted || deleted.length === 0) return fail(ERROR_CODES.NOT_FOUND, 'المعاملة غير موجودة')
    await logDeletion(supabase, user.id, id, snapshot as DeletedTxSnapshot | null)
    revalidatePath('/transactions')
    revalidatePath('/dashboard')
    revalidatePath('/activity')
    return ok({ undoId: null })
  }
  if (error) {
    log('error', 'deleteTransaction', 'rpc failed', error)
    return unknownError()
  }
  if (!undoId) return fail(ERROR_CODES.NOT_FOUND, 'المعاملة غير موجودة')

  await logDeletion(supabase, user.id, id, snapshot as DeletedTxSnapshot | null)
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/activity')
  return ok({ undoId: undoId as string })
}

type DeletedTxSnapshot = {
  amount: number | string
  currency: Currency
  type: TxType
  note: string | null
  date: string | null
  created_at: string
  categories: { name_ar: string } | null
}

/** Record a deletion in activity_log (migration 015). Never fails the delete —
 *  the row is already gone, so a logging error is only reported. */
async function logDeletion(supabase: SupabaseServer, userId: string, transactionId: string, tx: DeletedTxSnapshot | null) {
  const { error } = await supabase.from('activity_log').insert({
    user_id:     userId,
    action:      'delete',
    action_type: 'delete',
    entity_type: 'transaction',
    entity_id:   transactionId,
    details: tx ? {
      amount:        Number(tx.amount),
      currency:      tx.currency,
      type:          tx.type,
      description:   tx.note ?? tx.categories?.name_ar ?? null,
      original_date: tx.date ?? tx.created_at,
    } : null,
    performed_at: new Date().toISOString(),
  })
  if (error) log('error', 'deleteTransaction', 'activity log failed', error)
}

// ── Restore (Undo delete) ────────────────────────────────────
// Re-inserts the copy the database kept (never data from the browser): same
// id, date, budget month and balance_applied flag, so the DB trigger
// re-applies exactly the balance effect that the delete reversed.

export async function restoreTransaction(undoId: string): Promise<ActionResult> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!UUID_RE.test(undoId)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')

  const supabase = await createServerSupabaseClient()
  const { data: restored, error } = await supabase.rpc('restore_deleted_transaction', { p_undo_id: undoId })

  if (error) {
    log('error', 'restoreTransaction', 'rpc failed', error)
    return unknownError()
  }
  if (!restored) return fail(ERROR_CODES.NOT_FOUND, 'انتهت مهلة التراجع')

  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  return ok()
}

// ── Update Transaction ───────────────────────────────────────
// Every field is editable. The balance trigger (migration 004) reverses the
// old row's wallet effect and applies the new one in the same statement, and
// the budget-month trigger (005) re-derives budget_month when the date changes.

export interface UpdateTransactionInput {
  type:          TxType
  amount:        number
  currency:      Currency
  wallet_id:     string          // income: wallet it goes into; else wallet it leaves
  to_wallet_id?: string | null   // transfer only
  note?:         string | null   // null / '' clears the note
  category_id?:  string | null   // null clears the category
  date:          string          // YYYY-MM-DD
}

export async function updateTransaction(transactionId: string, rawInput: UpdateTransactionInput): Promise<ActionResult<{ id: string }>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  if (!UUID_RE.test(transactionId)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')

  const parsed = UpdateTransactionSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()

  // Read the existing row first (ownership + the "before" side of the log)
  const { data: existing, error: fetchError } = await supabase
    .from('transactions')
    .select('amount, currency, type, note, date, exchange_rate')
    .eq('id', transactionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (fetchError) {
    log('error', 'updateTransaction', 'fetch failed', fetchError)
    return unknownError()
  }
  if (!existing) return fail(ERROR_CODES.NOT_FOUND, 'المعاملة غير موجودة')
  const before = existing as { amount: number | string; currency: Currency; type: TxType; note: string | null; date: string; exchange_rate: number | string | null }

  // Same wallet mapping as addTransaction
  const walletFrom = input.type === 'income' ? null : input.wallet_id
  const walletTo   = input.type === 'income' ? input.wallet_id
                   : input.type === 'transfer' ? (input.to_wallet_id || null)
                   : null
  if (input.type === 'transfer' && !walletTo) return fail(ERROR_CODES.VALIDATION_ERROR, 'اختر محفظة الوجهة')
  if (input.type === 'transfer' && walletFrom === walletTo) return fail(ERROR_CODES.VALIDATION_ERROR, 'اختر محفظتين مختلفتين')

  const categoryId = input.type === 'transfer' ? null : (input.category_id || null)
  const walletIds = [walletFrom, walletTo].filter((id): id is string => !!id)
  const [{ data: owned }, categoryOk] = await Promise.all([
    supabase.from('wallets').select('id, type').eq('user_id', user.id).in('id', walletIds),
    categoryVisible(supabase, user.id, categoryId),
  ])
  if ((owned ?? []).length !== new Set(walletIds).size) return fail(ERROR_CODES.NOT_FOUND, 'المحفظة غير موجودة')
  if (!categoryOk) return fail(ERROR_CODES.NOT_FOUND, 'الفئة غير موجودة')

  // Cross-currency → keep the rate already on the row, else today's rate
  const needsRate = (owned as { id: string; type: WalletType }[])
    .some((w) => WALLET_META[w.type].currency !== input.currency)
  let exchangeRate: number | null = null
  if (needsRate) {
    exchangeRate = Number(before.exchange_rate ?? 0) || null
    if (!exchangeRate) {
      const { data: settings } = await supabase.from('system_settings').select('usd_to_iqd').eq('id', 1).maybeSingle()
      exchangeRate = Number(settings?.usd_to_iqd ?? 0) || DEFAULT_USD_TO_IQD
    }
  }

  const note = input.note?.trim() ? input.note.trim() : null
  const { data: updated, error } = await supabase
    .from('transactions')
    .update({
      type:           input.type,
      amount:         input.amount,
      currency:       input.currency,
      wallet_from_id: walletFrom,
      wallet_to_id:   walletTo,
      exchange_rate:  exchangeRate,
      category_id:    categoryId,
      note,
      date:           input.date,
    })
    .eq('id', transactionId)
    .eq('user_id', user.id)
    .select('id')

  if (error) {
    log('error', 'updateTransaction', 'update failed', error)
    return unknownError()
  }
  if (!updated || updated.length === 0) return fail(ERROR_CODES.NOT_FOUND, 'المعاملة غير موجودة')

  // Activity log (migration 015) — never fails the edit
  const { error: logErr } = await supabase.from('activity_log').insert({
    user_id:     user.id,
    action:      'edit',
    action_type: 'edit',
    entity_type: 'transaction',
    entity_id:   transactionId,
    details: {
      before: { amount: Number(before.amount), currency: before.currency, type: before.type, note: before.note, date: before.date },
      after:  { amount: input.amount, currency: input.currency, type: input.type, note, date: input.date },
    },
    performed_at: new Date().toISOString(),
  })
  if (logErr) log('error', 'updateTransaction', 'activity log failed', logErr)

  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/activity')
  return ok({ id: transactionId })
}

// ── Categories (custom) ──────────────────────────────────────

const CATEGORY_NAME_MAX = 30

/** Create a custom category for the current user. Names are unique per user
 *  (case-insensitive), including against the shared defaults. */
export async function addCategory(name: string, icon: string): Promise<{ success: boolean; category?: Category; error?: string }> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const clean = name.trim().replace(/\s+/g, ' ')
  if (!clean) return { success: false, error: 'أدخل اسم الفئة' }
  if (clean.length > CATEGORY_NAME_MAX) return { success: false, error: 'اسم الفئة طويل جداً' }
  const emoji = (icon || '📦').trim().slice(0, 8)

  const existing = await loadCategories(supabase, user.id)
  const lower = clean.toLocaleLowerCase()
  if (existing.some((c) => c.name.toLocaleLowerCase() === lower)) return { success: false, error: 'الفئة موجودة مسبقاً' }

  const { data, error } = await supabase
    .from('categories')
    .insert({ user_id: user.id, name_ar: clean, name_en: clean, icon: emoji, is_default: false })
    .select('id')
    .single()
  if (error) return { success: false, error: error.message }

  revalidatePath('/transactions')
  revalidatePath('/settings')
  return { success: true, category: { id: (data as { id: string }).id, name: clean, type: 'both', icon: emoji, is_custom: true } }
}

/** Delete one of the user's own categories (defaults cannot be deleted).
 *  Transactions / recurring payments using it become "no category" (migration 006);
 *  budget limits for it are removed (ON DELETE CASCADE). */
export async function deleteCategory(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: deleted, error } = await supabase
    .from('categories')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)      // own categories only — never the shared defaults
    .select('id')
  if (error) return { success: false, error: error.message }
  if (!deleted || deleted.length === 0) return { success: false, error: 'الفئة غير موجودة' }

  revalidatePath('/transactions')
  revalidatePath('/settings')
  revalidatePath('/budget')
  revalidatePath('/dashboard')
  return { success: true }
}
