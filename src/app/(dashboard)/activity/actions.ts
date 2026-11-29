'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'

// Activity feed = transactions + gold purchases, newest first by created_at
// (when the entry was recorded). Deleted transactions no longer exist in the
// source tables, so deletions come from activity_log (migration 015).

export type ActivityKind = 'income' | 'expense' | 'transfer' | 'gold'

export interface ActivityItem {
  id: string
  kind: ActivityKind
  /** note, else category name, else null (UI falls back to the kind label) */
  description: string | null
  category: string | null
  amount: number
  currency: 'IQD' | 'USD'
  /** gold only: quantity in mithqal */
  mithqal: number | null
  created_at: string
}

const LIMIT = 200

export async function getActivityFeed(): Promise<ActivityItem[]> {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const [txRes, goldRes] = await Promise.all([
    supabase
      .from('transactions')
      .select('id, type, amount, currency, note, created_at, categories(name_ar)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
    supabase
      .from('gold_purchases')
      .select('id, quantity_mithqal, total_paid_iqd, purchase_price_iqd, note, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
  ])
  if (txRes.error) throw new Error(txRes.error.message)
  if (goldRes.error) throw new Error(goldRes.error.message)

  type TxRow = { id: string; type: 'income' | 'expense' | 'transfer'; amount: number | string; currency: 'IQD' | 'USD'; note: string | null; created_at: string; categories: { name_ar: string } | null }
  type GoldRow = { id: string; quantity_mithqal: number | string; total_paid_iqd: number | string | null; purchase_price_iqd: number | string; note: string | null; created_at: string }

  const tx: ActivityItem[] = ((txRes.data ?? []) as unknown as TxRow[]).map((r) => ({
    id:          r.id,
    kind:        r.type,
    description: r.note ?? r.categories?.name_ar ?? null,
    category:    r.categories?.name_ar ?? null,
    amount:      Number(r.amount),
    currency:    r.currency,
    mithqal:     null,
    created_at:  r.created_at,
  }))

  const gold: ActivityItem[] = ((goldRes.data ?? []) as GoldRow[]).map((r) => ({
    id:          r.id,
    kind:        'gold',
    description: r.note,
    category:    null,
    amount:      Number(r.total_paid_iqd ?? r.purchase_price_iqd),
    currency:    'IQD',
    mithqal:     Number(r.quantity_mithqal),
    created_at:  r.created_at,
  }))

  return [...tx, ...gold]
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .slice(0, LIMIT)
}

export interface DeletionDetails {
  amount?: number
  currency?: 'IQD' | 'USD'
  type?: 'income' | 'expense' | 'transfer'
  description?: string | null
  original_date?: string
}

export interface EditSide {
  amount?: number
  currency?: 'IQD' | 'USD'
  type?: 'income' | 'expense' | 'transfer'
  note?: string | null
  date?: string
}

export interface EditDetails {
  before?: EditSide
  after?: EditSide
}

export type LogEntry =
  | { id: string; action_type: 'delete'; entity_id: string | null; details: DeletionDetails | null; performed_at: string }
  | { id: string; action_type: 'edit';   entity_id: string | null; details: EditDetails | null;     performed_at: string }
/** Transaction edits and deletions recorded in activity_log, newest first.
 *  Returns [] (and logs) if the query fails — e.g. migration 015 not run yet. */
export async function getActivityLog(): Promise<LogEntry[]> {
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const supabase = await createServerSupabaseClient()

  const { data: deletions, error } = await supabase
    .from('activity_log')
    .select('id, action_type, entity_id, details, performed_at')
    .eq('user_id', user.id)
    .in('action_type', ['delete', 'edit'])
    .order('performed_at', { ascending: false })
    .limit(100)

  if (error) {
    console.error('[getActivityLog]', error)
    return []
  }

  return (deletions ?? []) as LogEntry[]
}
