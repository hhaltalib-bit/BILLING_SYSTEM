'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { History, Trash2, CheckCircle2 } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import type { Debt, DebtStatus } from '@/types/debts'
import { deleteDebt } from './actions'

const STATUS_META: Record<DebtStatus, { label: string; color: string }> = {
  open:    { label: 'مفتوح',  color: 'var(--accent-blue)' },
  partial: { label: 'جزئي',   color: 'var(--accent-gold)' },
  settled: { label: 'مسدّد', color: 'var(--text-secondary)' },
}

interface Props {
  debt: Debt
  onPay: () => void
  onHistory: () => void
}

export function DebtCard({ debt, onPay, onHistory }: Props) {
  const t = useT()
  const fmt = useFormatters()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const settled   = debt.status === 'settled'
  const lent      = debt.type === 'lent'
  const dirColor  = lent ? 'var(--accent-blue)' : 'var(--accent-red)'
  const topColor  = settled ? 'var(--text-secondary)' : dirColor
  const status    = STATUS_META[debt.status]
  const remaining = Math.max(0, debt.amount - debt.amount_paid)
  const pct       = debt.amount > 0 ? Math.min(100, (debt.amount_paid / debt.amount) * 100) : 0
  const money     = (n: number) => fmt.money(n, debt.currency)
  const initials  = debt.person_name.trim().slice(0, 2)

  function handleDelete() {
    if (!confirm(t('حذف هذا الدين؟'))) return
    startTransition(async () => {
      const res = await deleteDebt(debt.id)
      if (!res.ok) { alert(t(res.message)); return }
      router.refresh()
    })
  }

  const badge = (label: string, color: string) => (
    <span style={{
      fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '999px',
      color, border: `1px solid ${color}`, whiteSpace: 'nowrap',
    }}>
      {t(label)}
    </span>
  )

  const btnBase: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
    padding: '8px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  }

  return (
    <div className="card" style={{ borderTop: `3px solid ${topColor}`, opacity: isPending ? 0.6 : 1 }}>
      {/* Person + badges */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <div aria-hidden style={{
          width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: 'var(--s3)', color: topColor, fontWeight: 700, fontSize: '14px',
        }}>
          {initials}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {debt.person_name}
          </div>
          {debt.note && (
            <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {debt.note}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {badge(lent ? 'أقرضت' : 'اقترضت', settled ? 'var(--text-secondary)' : dirColor)}
          {badge(status.label, status.color)}
        </div>
      </div>

      {/* Amount paid of total */}
      <div style={{ marginTop: '16px', display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
        <span data-sensitive style={{ fontWeight: 700, fontSize: '22px', color: status.color }}>{money(debt.amount_paid)}</span>
        <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {t('من')} <span data-sensitive>{money(debt.amount)}</span>
        </span>
      </div>

      {/* Progress */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        style={{ height: '3px', borderRadius: '2px', backgroundColor: 'var(--s4)', marginTop: '10px', overflow: 'hidden' }}
      >
        <div style={{ width: `${pct}%`, height: '100%', backgroundColor: status.color, transition: 'width 0.3s' }} />
      </div>
      <div className="text-xs" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', color: 'var(--text-secondary)' }}>
        <span>{t('المتبقي')}: <span data-sensitive>{money(remaining)}</span></span>
        <span>{fmt.pct(pct, 0)}</span>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: '8px', marginTop: '16px', alignItems: 'center' }}>
        {settled ? (
          <span style={{ ...btnBase, cursor: 'default', flex: 1, color: 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>
            <CheckCircle2 className="w-4 h-4" /> {t('مسدّد')}
          </span>
        ) : (
          <button onClick={onPay} style={{ ...btnBase, flex: 1, border: 'none', backgroundColor: dirColor, color: '#fff' }}>
            {t(lent ? 'استلام دفعة' : 'تسديد دفعة')}
          </button>
        )}
        <button onClick={onHistory} style={{ ...btnBase, background: 'none', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
          <History className="w-4 h-4" /> {t('السجل')}
        </button>
        {debt.status === 'open' && (
          <button
            onClick={handleDelete}
            disabled={isPending}
            aria-label={t('حذف')}
            title={t('حذف')}
            style={{ ...btnBase, padding: '8px 10px', background: 'none', border: '1px solid var(--border-color)', color: 'var(--accent-red)' }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )
}
