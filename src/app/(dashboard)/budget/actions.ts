'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'
import { revalidatePath } from 'next/cache'
import { todayISO, monthStartOf } from '@/lib/budgetMonth'
import { DEFAULT_USD_TO_IQD } from '@/lib/constants'
import type { BudgetLimit, SavingsGoal } from '@/types/budget'
import { type ActionResult, ok, fail, notAuthenticated, unknownError, ERROR_CODES } from '@/lib/action-result'
import { AddBudgetLimitSchema, AddSavingsGoalSchema, AddToSavingsGoalSchema, firstIssue } from '@/lib/validators'
import { log } from '@/lib/logger'
import { roundMoney } from '@/lib/utils'

// Adapted to the Part 1 schema (supabase/schema.sql):
//   budget_limits: amount_iqd + month + year  (monthly caps, stored in IQD,
//                  UNIQUE per user/category/month/year)
//   savings_goals: saved_amount
//   categories:    global defaults (user_id IS NULL) + user's own

type SupabaseServer = Awaited<ReturnType<typeof createServerSupabaseClient>>

const FUNCTION_NOT_FOUND = 'PGRST202'   // PostgREST: RPC missing (migration not run yet)

async function getUsdToIqd(supabase: SupabaseServer): Promise<number> {
  const { data } = await supabase
    .from('system_settings')
    .select('usd_to_iqd')
    .eq('id', 1)
    .maybeSingle()
  return Number(data?.usd_to_iqd ?? DEFAULT_USD_TO_IQD)
}

// Current budget month in the users' local calendar (Iraq)
function currentMonth() {
  const start = monthStartOf(todayISO())          // YYYY-MM-01
  const [year, month] = start.split('-').map(Number)
  return { month, year, start }
}

// ── Savings goals (shared by the budget and goals pages) ─────

function fetchSavingsGoals(supabase: SupabaseServer, userId: string) {
  return supabase
    .from('savings_goals')
    .select('id, name, target_amount, saved_amount, currency, deadline, is_completed')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
}

type GoalRow = {
  id: string; name: string; target_amount: number | string; saved_amount: number | string | null
  currency: 'IQD' | 'USD'; deadline: string | null; is_completed: boolean | null
}

function mapSavingsGoals(rows: unknown[] | null): SavingsGoal[] {
  return ((rows ?? []) as GoalRow[]).map((g) => {
    const target = Number(g.target_amount)
    const saved  = Number(g.saved_amount ?? 0)
    return {
      id:             g.id,
      name:           g.name,
      target_amount:  target,
      current_amount: saved,
      currency:       g.currency,
      deadline:       g.deadline ?? null,
      percent:        target > 0 ? Math.min((saved / target) * 100, 100) : 0,
      is_completed:   g.is_completed ?? false,
    }
  })
}

// ── Fetch ────────────────────────────────────────────────────

/** Savings goals only — one query (the goals page needs nothing else). */
export async function getSavingsGoals(): Promise<SavingsGoal[]> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  // Same error handling as getBudgetPageData (empty list on a query error)
  const { data } = await fetchSavingsGoals(supabase, user.id)
  return mapSavingsGoals(data)
}

export async function getBudgetPageData() {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const { month, year, start } = currentMonth()

  // All independent — run in parallel
  const [
    usdToIqd,
    { data: limitsData },
    { data: spendData },
    { data: goalsData },
    { data: catsData },
  ] = await Promise.all([
    getUsdToIqd(supabase),
    // Budget limits for the current month, with category name
    supabase
      .from('budget_limits')
      .select('id, amount_iqd, category_id, categories(name_ar)')
      .eq('user_id', user.id)
      .eq('month', month)
      .eq('year', year),
    // Current budget month spending per category (transactions.budget_month), in IQD
    supabase
      .from('transactions')
      .select('category_id, amount, currency')
      .eq('user_id', user.id)
      .eq('type', 'expense')
      .eq('budget_month', start),
    fetchSavingsGoals(supabase, user.id),
    // Categories for budget form (defaults + user's own)
    supabase
      .from('categories')
      .select('id, name_ar')
      .or(`user_id.is.null,user_id.eq.${user.id}`)
      .order('name_ar'),
  ])

  // Build spending map
  const spendMap: Record<string, number> = {}
  for (const tx of (spendData ?? []) as { category_id: string | null; amount: number | string; currency: 'IQD' | 'USD' }[]) {
    if (!tx.category_id) continue
    const iqd = tx.currency === 'USD' ? Number(tx.amount) * usdToIqd : Number(tx.amount)
    spendMap[tx.category_id] = (spendMap[tx.category_id] ?? 0) + iqd
  }

  type LimitRow = { id: string; amount_iqd: number | string; category_id: string; categories: { name_ar: string } | null }
  const budgetLimits: BudgetLimit[] = ((limitsData ?? []) as unknown as LimitRow[]).map((l) => {
    const limit   = Number(l.amount_iqd)
    const spent   = roundMoney(spendMap[l.category_id] ?? 0)
    const percent = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0
    return {
      id:            l.id,
      category_id:   l.category_id,
      category_name: l.categories?.name_ar ?? l.category_id,
      limit_amount:  limit,
      currency:      'IQD',
      period:        'monthly',
      spent,
      percent,
    }
  })

  const savingsGoals = mapSavingsGoals(goalsData)

  const categories = ((catsData ?? []) as { id: string; name_ar: string }[]).map((c) => ({ id: c.id, name: c.name_ar }))

  return { budgetLimits, savingsGoals, categories }
}

// ── Add Budget Limit ─────────────────────────────────────────

export async function addBudgetLimit(rawInput: {
  category_id: string
  limit_amount: number
  currency: 'IQD' | 'USD'
  period: 'monthly' | 'weekly'
}): Promise<ActionResult> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddBudgetLimitSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data
  if (input.period !== 'monthly') return fail(ERROR_CODES.VALIDATION_ERROR, 'الميزانية الأسبوعية غير مدعومة حالياً')

  const supabase = await createServerSupabaseClient()

  // The category must be a global default or one of the user's own
  const [usdToIqd, { data: category }] = await Promise.all([
    getUsdToIqd(supabase),
    supabase
      .from('categories')
      .select('id')
      .eq('id', input.category_id)
      .or(`user_id.is.null,user_id.eq.${user.id}`)
      .maybeSingle(),
  ])
  if (!category) return fail(ERROR_CODES.NOT_FOUND, 'الفئة غير موجودة')

  const amountIqd = input.currency === 'USD' ? input.limit_amount * usdToIqd : input.limit_amount
  const { month, year } = currentMonth()

  const { error } = await supabase.from('budget_limits').insert({
    user_id:     user.id,
    category_id: input.category_id,
    amount_iqd:  roundMoney(amountIqd),
    month,
    year,
  })

  if (error) {
    if (error.code === '23505') return fail(ERROR_CODES.DUPLICATE, 'يوجد حد لهذه الفئة في هذا الشهر بالفعل')
    log('error', 'addBudgetLimit', 'insert failed', error)
    return unknownError()
  }
  revalidatePath('/budget')
  return ok()
}

// ── Delete Budget Limit ───────────────────────────────────────

export async function deleteBudgetLimit(id: string) {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const { error } = await supabase.from('budget_limits').delete().eq('id', id).eq('user_id', user.id)
  if (error) throw new Error(error.message)
  revalidatePath('/budget')
}

// ── Add Savings Goal ─────────────────────────────────────────

export async function addSavingsGoal(rawInput: {
  name: string
  target_amount: number
  currency: 'IQD' | 'USD'
  deadline?: string
}): Promise<ActionResult> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddSavingsGoalSchema.safeParse(rawInput)
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()
  const { error } = await supabase.from('savings_goals').insert({
    user_id:       user.id,
    name:          input.name,
    target_amount: input.target_amount,
    currency:      input.currency,
    deadline:      input.deadline ?? null,
    saved_amount:  0,
  })

  if (error) {
    log('error', 'addSavingsGoal', 'insert failed', error)
    return unknownError()
  }
  revalidatePath('/budget')
  revalidatePath('/goals')
  return ok()
}

// ── Add to Savings Goal ───────────────────────────────────────
// Atomic: one UPDATE ... SET saved_amount = saved_amount + amount inside the
// add_to_savings_goal RPC (migration 013), so two concurrent additions can
// not overwrite each other.

export async function addToSavingsGoal(goalId: string, amount: number): Promise<ActionResult> {
  const user = await getAuthUser()
  if (!user) return notAuthenticated()

  const parsed = AddToSavingsGoalSchema.safeParse({ goal_id: goalId, amount })
  if (!parsed.success) return fail(ERROR_CODES.VALIDATION_ERROR, firstIssue(parsed.error))
  const input = parsed.data

  const supabase = await createServerSupabaseClient()
  const { data: found, error } = await supabase.rpc('add_to_savings_goal', {
    p_goal_id: input.goal_id,
    p_amount:  input.amount,
    p_user_id: user.id,
  })

  if (error?.code === FUNCTION_NOT_FOUND) {
    // Until migration 013 is applied: the previous read-then-write update.
    log('warn', 'addToSavingsGoal', 'add_to_savings_goal missing — run migration 013; using non-atomic update')
    const { data: goal } = await supabase
      .from('savings_goals')
      .select('saved_amount, target_amount')
      .eq('id', input.goal_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!goal) return fail(ERROR_CODES.NOT_FOUND, 'الهدف غير موجود')

    const newAmount = roundMoney(Number(goal.saved_amount ?? 0) + input.amount)
    const { error: upErr } = await supabase
      .from('savings_goals')
      .update({ saved_amount: newAmount, is_completed: newAmount >= Number(goal.target_amount) })
      .eq('id', input.goal_id)
      .eq('user_id', user.id)
    if (upErr) {
      log('error', 'addToSavingsGoal', 'update failed', upErr)
      return unknownError()
    }
  } else if (error) {
    log('error', 'addToSavingsGoal', 'rpc failed', error)
    return unknownError()
  } else if (!found) {
    return fail(ERROR_CODES.NOT_FOUND, 'الهدف غير موجود')
  }

  revalidatePath('/budget')
  revalidatePath('/goals')
  return ok()
}

// ── Delete Savings Goal ───────────────────────────────────────

export async function deleteSavingsGoal(id: string) {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const { error } = await supabase.from('savings_goals').delete().eq('id', id).eq('user_id', user.id)
  if (error) throw new Error(error.message)
  revalidatePath('/budget')
}
