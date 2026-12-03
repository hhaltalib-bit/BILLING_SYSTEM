'use client'

import { useMemo, useState } from 'react'
import { Plus, Handshake } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import type { Debt, DebtWallet } from '@/types/debts'
import { DebtCard } from './DebtCard'
import { AddDebtModal } from './AddDebtModal'
import { PaymentModal } from './PaymentModal'
import { HistoryModal } from './HistoryModal'

type Filter = 'all' | 'lent' | 'borrowed'

interface Props {
  debts: Debt[]
  wallets: DebtWallet[]
  usdToIqd: number
}

export function DebtsView({ debts, wallets, usdToIqd }: Props) {
  const t = useT()
  const fmt = useFormatters()
  const [filter,     setFilter]     = useState<Filter>('all')
  const [showAdd,    setShowAdd]    = useState(false)
  const [payFor,     setPayFor]     = useState<Debt | null>(null)
  const [historyFor, setHistoryFor] = useState<Debt | null>(null)

  // KPIs in IQD (USD debts converted at the current rate)
  const { owedToMe, iOwe } = useMemo(() => {
    const remainingIqd = (d: Debt) => {
      const rem = Math.max(0, d.amount - d.amount_paid)
      return d.currency === 'USD' ? rem * usdToIqd : rem
    }
    let owedToMe = 0, iOwe = 0
    for (const d of debts) {
      if (d.status === 'settled') continue
      if (d.type === 'lent') owedToMe += remainingIqd(d)
      else iOwe += remainingIqd(d)
    }
    return { owedToMe: Math.round(owedToMe), iOwe: Math.round(iOwe) }
  }, [debts, usdToIqd])
  const net = owedToMe - iOwe
  const hasUsd = debts.some((d) => d.currency === 'USD' && d.status !== 'settled')

  const visible = filter === 'all' ? debts : debts.filter((d) => d.type === filter)

  const kpis = [
    { label: 'لك عند الناس', value: owedToMe, color: 'var(--accent-blue)', prefix: '' },
    { label: 'عليك للناس',   value: iOwe,     color: 'var(--accent-red)',  prefix: '' },
    { label: 'الصافي',       value: net,      color: net >= 0 ? 'var(--accent-green)' : 'var(--accent-red)', prefix: net > 0 ? '+' : net < 0 ? '−' : '' },
  ]

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all',      label: 'الكل' },
    { key: 'lent',     label: 'أقرضت' },
    { key: 'borrowed', label: 'اقترضت' },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between" style={{ gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{t('الديون')}</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{t('تابع ما أقرضته وما اقترضته')}</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '10px', border: 'none', cursor: 'pointer', backgroundColor: 'var(--accent-blue)', color: '#fff', fontWeight: 600, fontSize: '14px' }}
        >
          <Plus className="w-4 h-4" /> {t('إضافة دين')}
        </button>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="card">
            <div className="text-sm" style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}>{t(k.label)}</div>
            <div data-sensitive style={{ fontWeight: 700, fontSize: '22px', color: k.color }}>
              {k.prefix}{fmt.iqd(Math.abs(k.value))}
            </div>
            {hasUsd && (
              <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {t('الديون بالدولار محوّلة بسعر الصرف الحالي')}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Filter tabs */}
      <div role="tablist" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map((tab) => {
          const active = filter === tab.key
          return (
            <button
              key={tab.key}
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.key)}
              style={{
                padding: '8px 16px', borderRadius: '999px', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                border: `1px solid ${active ? 'var(--accent-blue)' : 'var(--border-color)'}`,
                backgroundColor: active ? 'var(--accent-blue)' : 'transparent',
                color: active ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {t(tab.label)}
            </button>
          )
        })}
      </div>

      {/* Cards */}
      {visible.length === 0 ? (
        <div className="card flex flex-col items-center justify-center" style={{ padding: '48px 16px', color: 'var(--text-secondary)', textAlign: 'center' }}>
          <Handshake size={36} strokeWidth={1.5} style={{ marginBottom: '12px' }} />
          <div className="text-sm">{t(debts.length === 0 ? 'لا توجد ديون بعد' : 'لا توجد ديون في هذا القسم')}</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((d) => (
            <DebtCard key={d.id} debt={d} onPay={() => setPayFor(d)} onHistory={() => setHistoryFor(d)} />
          ))}
        </div>
      )}

      {showAdd    && <AddDebtModal onClose={() => setShowAdd(false)} />}
      {payFor     && <PaymentModal debt={payFor} wallets={wallets} usdToIqd={usdToIqd} onClose={() => setPayFor(null)} />}
      {historyFor && <HistoryModal debt={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  )
}
