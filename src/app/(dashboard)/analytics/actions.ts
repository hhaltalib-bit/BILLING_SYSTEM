'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'
import { todayISO, addMonths } from '@/lib/budgetMonth'
import { analyticsWindow, type AnalyticsPeriod } from '@/lib/analyticsPeriod'
import { type ActionResult, ok, fail, notAuthenticated, unknownError, ERROR_CODES } from '@/lib/action-result'
import { log } from '@/lib/logger'
import { DEFAULT_USD_TO_IQD } from '@/lib/constants'
import { roundMoney } from '@/lib/utils'

type TxRow = { id: string; type: string; amount: number | string; currency: string; date: string; budget_month: string; category_id: string | null; categories: { name_ar: string } | null }
type MonthTotals = { income: number; expense: number; label: string; key: string }

export interface AnalyticsData {
  monthly: MonthTotals[]
  categoryBreakdown: { name: string; total: number }[]
  totalIncome: number
  totalExpense: number
  usdToIqd: number
  /** true when the period has more rows than FETCH_CAP; the oldest are left out */
  truncated: boolean
}

const PAGE_SIZE = 1_000   // PostgREST's default max rows per response
const FETCH_CAP = 20_000

/** The user's transactions in a budget-month range, oldest first. */
async function loadWindow(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  from: string | null,
  to: string,
): Promise<TxRow[]> {
  const rows: TxRow[] = []
  while (rows.length < FETCH_CAP) {
    let query = supabase
      .from('transactions')
      .select('id, type, amount, currency, date, budget_month, category_id, categories(name_ar)')
      .eq('user_id', userId)
      .lte('budget_month', to)
    if (from) query = query.gte('budget_month', from)
    // Newest first, so the cap drops the oldest rows; id makes the order unique across pages
    const { data, error } = await query
      .order('budget_month', { ascending: false })
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const chunk = (data ?? []) as unknown as TxRow[]
    rows.push(...chunk)
    if (chunk.length < PAGE_SIZE) break
  }
  return rows.reverse()
}

export async function getAnalyticsData(period: AnalyticsPeriod = 'default'): Promise<ActionResult<AnalyticsData>> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()
  const range = analyticsWindow(period, todayISO())
  if (!range) return fail(ERROR_CODES.VALIDATION_ERROR, 'الفترة غير صالحة')
  try {
    return ok(await computeAnalytics(user.id, range, period === 'default'))
  } catch (err) {
    log('error', 'getAnalyticsData', 'load failed', err)
    return unknownError()
  }
}

async function computeAnalytics(
  userId: string,
  { from, to: thisMonthStart }: { from: string | null; to: string },
  isDefault: boolean,
): Promise<AnalyticsData> {
  const supabase = await createServerSupabaseClient()

  // Budget months up to and including the current one. Grouped by
  // transactions.budget_month: a salary paid on Nov 27 counts in December,
  // and next month's salary (already received) is not shown until it starts.

  // Independent — run in parallel
  const [{ data: settings }, txs] = await Promise.all([
    supabase
      .from('system_settings')
      .select('usd_to_iqd')
      .eq('id', 1)
      .maybeSingle(),
    loadWindow(supabase, userId, from, thisMonthStart),
  ])
  const usdToIqd = Number(settings?.usd_to_iqd ?? DEFAULT_USD_TO_IQD)

  const truncated = txs.length >= FETCH_CAP

  // Monthly totals (income vs expense)
  const monthlyMap: Record<string, MonthTotals> = {}
  const monthEntry = (budgetMonth: string): MonthTotals => {
    // budget_month is a plain DATE (YYYY-MM-01) — parse its parts, not as UTC midnight
    const [y, m] = budgetMonth.split('-').map(Number)
    const key = `${y}-${String(m).padStart(2, '0')}`
    const label = new Date(y, m - 1, 1).toLocaleDateString('ar-IQ', { month: 'short', year: '2-digit' })
    if (!monthlyMap[key]) monthlyMap[key] = { income: 0, expense: 0, label, key }
    return monthlyMap[key]
  }
  // A chosen period shows every month of its window, also those without transactions
  if (!isDefault && txs.length > 0) {
    const first = from && !truncated ? from : txs[0].budget_month
    for (let month = first; month <= thisMonthStart; month = addMonths(month, 1)) monthEntry(month)
  }
  txs.forEach((tx) => {
    const entry = monthEntry(tx.budget_month)
    const amt = tx.currency === 'USD' ? Number(tx.amount) * usdToIqd : Number(tx.amount)
    if (tx.type === 'income')  entry.income  += amt
    if (tx.type === 'expense') entry.expense += amt
  })
  const monthly = Object.values(monthlyMap)
    .map((m) => ({ ...m, income: roundMoney(m.income), expense: roundMoney(m.expense) }))

  // Category breakdown (expenses only): the whole window, or this budget month in the default view
  const categoryMap: Record<string, { name: string; total: number }> = {}
  txs
    .filter((tx) => tx.type === 'expense' && (!isDefault || tx.budget_month === thisMonthStart))
    .forEach((tx) => {
      const catName = tx.categories?.name_ar ?? 'أخرى'
      if (!categoryMap[catName]) categoryMap[catName] = { name: catName, total: 0 }
      const amt = tx.currency === 'USD' ? Number(tx.amount) * usdToIqd : Number(tx.amount)
      categoryMap[catName].total += amt
    })
  const categoryBreakdown = Object.values(categoryMap)
    .map((c) => ({ ...c, total: roundMoney(c.total) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)

  // Totals
  const totalIncome  = roundMoney(txs.filter((t) => t.type === 'income').reduce((s, t) => s + (t.currency === 'USD' ? Number(t.amount) * usdToIqd : Number(t.amount)), 0))
  const totalExpense = roundMoney(txs.filter((t) => t.type === 'expense').reduce((s, t) => s + (t.currency === 'USD' ? Number(t.amount) * usdToIqd : Number(t.amount)), 0))

  return { monthly, categoryBreakdown, totalIncome, totalExpense, usdToIqd, truncated }
}
