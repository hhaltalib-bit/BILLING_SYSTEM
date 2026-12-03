import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/getUser'
import { T } from '@/components/ui/T'
import { getDebts, getDebtFormData } from './actions'
import { DebtsView } from './DebtsView'

export default async function DebtsPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const [debtsRes, formRes] = await Promise.all([getDebts(), getDebtFormData()])

  if (!debtsRes.ok) {
    return (
      <div className="card" style={{ color: 'var(--accent-red)' }}>
        <T>{debtsRes.message}</T>
      </div>
    )
  }

  return (
    <DebtsView
      debts={debtsRes.data}
      wallets={formRes.ok ? formRes.data.wallets : []}
      usdToIqd={formRes.ok ? formRes.data.usdToIqd : 0}
    />
  )
}
