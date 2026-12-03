'use client'

import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import { WALLET_LABELS_AR } from '@/lib/constants'
import type { Debt, DebtPayment } from '@/types/debts'
import { getDebtPayments } from './actions'
import { ModalShell } from './ModalShell'

export function HistoryModal({ debt, onClose }: { debt: Debt; onClose: () => void }) {
  const t = useT()
  const fmt = useFormatters()
  const [payments, setPayments] = useState<DebtPayment[] | null>(null)
  const [error,    setError]    = useState('')

  useEffect(() => {
    let cancelled = false
    getDebtPayments(debt.id)
      .then((res) => {
        if (cancelled) return
        if (res.ok) setPayments(res.data)
        else setError(res.message)   // translated at render (t changes identity every render)
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)) })
    return () => { cancelled = true }
  }, [debt.id])

  return (
    <ModalShell title={`${t('سجل الدفعات')} — ${debt.person_name}`} onClose={onClose} maxWidth={480}>
      {error ? (
        <p style={{ color: 'var(--accent-red)', fontSize: '13px' }}>{t(error)}</p>
      ) : payments === null ? (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{t('جارٍ التحميل...')}</p>
      ) : payments.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '24px 0' }}>{t('لا توجد دفعات بعد')}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {payments.map((p) => (
            <li key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ minWidth: 0 }}>
                <div className="text-sm" style={{ color: 'var(--text-primary)' }}>{fmt.date(p.paid_at, true)}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {p.wallet_type ? t(WALLET_LABELS_AR[p.wallet_type]) : t('بدون محفظة')}
                  {p.note && <> · {p.note}</>}
                </div>
              </div>
              <div style={{ textAlign: 'end', flexShrink: 0 }}>
                <div data-sensitive style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{fmt.money(p.amount, p.currency)}</div>
                {p.currency !== debt.currency && (
                  <div data-sensitive className="text-xs" style={{ color: 'var(--text-secondary)' }}>≈ {fmt.money(p.amount_in_debt_currency, debt.currency)}</div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '16px', paddingTop: '12px', borderTop: '2px solid var(--border-color)', fontWeight: 600 }}>
        <span style={{ color: 'var(--text-secondary)' }}>{t('إجمالي المدفوع')}</span>
        <span data-sensitive style={{ color: 'var(--text-primary)' }}>
          {fmt.money(debt.amount_paid, debt.currency)} <span className="text-sm" style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>{t('من')} {fmt.money(debt.amount, debt.currency)}</span>
        </span>
      </div>
    </ModalShell>
  )
}
