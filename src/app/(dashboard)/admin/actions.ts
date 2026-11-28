'use server'

import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/supabase/getUser'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import type { AdminUser } from '@/types/admin'
import { type ActionResult, ok, fail, unknownError, ERROR_CODES } from '@/lib/action-result'
import { log } from '@/lib/logger'

async function requireAdmin() {
  const supabase = await createServerSupabaseClient()
  const user = await getAuthUser()
  if (!user) throw new Error('Not authenticated')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') throw new Error('غير مصرح — مسؤولون فقط')
  return { supabase, user }
}

export async function getAdminPageData() {
  await requireAdmin()

  // Use service role key to read all users (bypasses RLS)
  const supabaseAdmin = createAdminClient()

  // Admin check above must pass first; the rest are independent — run in parallel.
  // Emails come from auth.users (admin-only via service role).
  // listUsers is paginated (50/page by default) — 1000 covers a personal app.
  // wallets has no `currency` column (it's derived from `type`) — just count rows.
  const [
    { data: profiles },
    { data: authUsers },
    { count: txCount },
    { count: goldCount },
    { count: walletCount },
  ] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('id, full_name, role, salary_iqd, created_at')
      .order('created_at', { ascending: false }),
    supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
    supabaseAdmin.from('transactions').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('gold_purchases').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('wallets').select('id', { count: 'exact', head: true }),
  ])

  const emailMap = new Map(authUsers?.users?.map((u) => [u.id, u.email]) ?? [])

  type ProfileRow = { id: string; full_name: string | null; role: string; salary_iqd: number | string | null; created_at: string }
  const users: AdminUser[] = ((profiles ?? []) as ProfileRow[]).map((p) => ({
    id:         p.id,
    email:      emailMap.get(p.id) ?? '—',
    full_name:  p.full_name,
    role:       p.role as 'admin' | 'user',
    salary_iqd: Number(p.salary_iqd ?? 0),
    created_at: p.created_at,
  }))

  return {
    users,
    stats: {
      userCount:        users.length,
      transactionCount: txCount ?? 0,
      goldCount:        goldCount ?? 0,
      walletCount:      walletCount ?? 0,
    },
  }
}

export async function setUserRole(targetUserId: string, role: 'admin' | 'user'): Promise<ActionResult> {
  let admin: Awaited<ReturnType<typeof requireAdmin>>
  try {
    admin = await requireAdmin()
  } catch {
    return fail(ERROR_CODES.NOT_AUTHENTICATED, 'غير مصرح — مسؤولون فقط')
  }
  const { supabase, user } = admin

  // Server actions are public endpoints — validate input at runtime
  if (role !== 'admin' && role !== 'user') return fail(ERROR_CODES.VALIDATION_ERROR, 'بيانات غير صالحة')
  if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) return fail(ERROR_CODES.VALIDATION_ERROR, 'معرّف غير صالح')
  if (targetUserId === user.id && role !== 'admin') {
    return fail(ERROR_CODES.VALIDATION_ERROR, 'لا يمكنك إزالة صلاحية المسؤول عن حسابك')
  }

  const supabaseAdmin = createAdminClient()

  const { data: before } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', targetUserId)
    .maybeSingle()
  if (!before) return fail(ERROR_CODES.NOT_FOUND, 'المستخدم غير موجود')

  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ role })
    .eq('id', targetUserId)

  if (error) {
    log('error', 'setUserRole', 'update failed', error)
    return unknownError()
  }

  // Audit trail (migration 012). Called with the ADMIN's own session so the
  // database records who did it (auth.uid()); the service-role client has no user.
  const { error: auditErr } = await supabase.rpc('log_admin_action', {
    p_action:         'SET_USER_ROLE',
    p_target_user_id: targetUserId,
    p_details:        { from_role: before.role, to_role: role },
  })
  if (auditErr) log('error', 'setUserRole', 'audit log write failed (run migration 012?)', auditErr)

  revalidatePath('/admin')
  return ok()
}
