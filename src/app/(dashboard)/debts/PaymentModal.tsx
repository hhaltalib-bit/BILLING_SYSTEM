'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { NumericInput } from '@/components/ui/NumericInput'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import type { Debt, DebtWallet } from '@/types/debts'
import { addPayment } from './actions'
import { ModalShell, Toggle, inputStyle, labelStyle } from './ModalShell'

type Currency = 'IQD' | 'USD'

interface Props {
  debt: Debt
  wallets: DebtWallet[]
  usdToIqd: number
  onClose: () => void
}

/** Remaining debt expressed in `currency` (rounded down so "pay all" never overshoots). */
function remainingIn(debt: Debt, currency: Currency, usdToIqd: number): number {
  const rem = Math.max(0, debt.amount - debt.amount_paid)
  if (currency === debt.currency) return rem
  if (!(usdToIqd > 0)) return 0
  return currency === 'IQD'
    ? Math.floor(rem * usdToIqd)                  // USD debt, paid in IQD
    : Math.floor((rem / usdToIqd) * 100) / 100    // IQD debt, paid in USD
}

export function PaymentModal({ debt, wallets, usdToIqd, onClose }: Props) {
  const t = useT()
  const fmt = useFormatters()
  const router = useRouter()
  const lent = debt.type === 'lent'
  const accent = lent ? 'var(--accent-blue)' : 'var(--accent-red)'

  const [currency, setCurrency] = useState<Currency>(debt.currency)
  const [amount,   setAmount]   = useState('')
  const [walletId, setWalletId] = useState(() => (wallets.find((w) => w.currency === debt.currency) ?? wallets[0])?.id ?? '')
  const [note,     setNote]     = useState('')
  const [error,    setError]    = useState('')
  const [isPending, startTransition] = useTransition()

  const max = useMemo(() => remainingIn(debt, currency, usdToIqd), [debt, currency, usdToIqd])
  const wallet = wallets.find((w) => w.id === walletId)
  const amt = parseFloat(amount) || 0

  // Borrowed: warn when the wallet would go negative (same-currency case only)
  const lowBalance = !lent && wallet && wallet.currency === currency && amt > wallet.balance

  function changeCurrency(c: Currency) {
    setCurrency(c)
    setAmount('')
    const match = wallets.find((w) => w.currency === c)
    if (match) setWalletId(match.id)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!amt || amt <= 0) { setError(t('أدخل مبلغاً صحيحاً')); return }
    if (amt > max) { setError(t('المبلغ أكبر من المتبقي')); return }

    startTransition(async () => {
      try {
        const res = await addPayment({ debt_id: debt.id, amount: amt, currency, wallet_id: walletId || null, note: note || null })
        if (!res.ok) { setError(t(res.message)); return }
        router.refresh()
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    })
  }

  return (
    <ModalShell title={t(lent ? 'استلام دفعة' : 'تسديد دفعة')} onClose={onClose}>
      {/* Context */}
      <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', marginBottom: '16px' }}>
        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{debt.person_name}</div>
        <div className="text-sm" style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>
          {t('المتبقي')}: <span data-sensitive style={{ color: accent, fontWeight: 600 }}>{fmt.money(Math.max(0, debt.amount - debt.amount_paid), debt.currency)}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label style={labelStyle}>{t('العملة')}</label>
          <Toggle value={currency} onChange={changeCurrency} options={[{ value: 'IQD', label: 'IQD' }, { value: 'USD', label: 'USD' }]} />
          {currency !== debt.currency && (
            <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '6px' }}>
              {t('يُحوّل بسعر الصرف الحالي')}: 1 USD = <span>{fmt.num(usdToIqd)}</span> IQD
            </div>
          )}
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <label style={labelStyle}>{t('المبلغ')}</label>
            <button
              type="button"
              onClick={() => setAmount(String(max))}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: accent, fontSize: '12px', fontWeight: 600 }}
            >
              {t('المبلغ كاملاً')} ({fmt.money(max, currency)})
            </button>
          </div>
          <NumericInput value={amount} onChange={setAmount} placeholder="0" style={inputStyle} autoFocus required />
        </div>

        <div>
          <label style={labelStyle}>{t(lent ? 'سيُضاف إلى' : 'سيُخصم من')}</label>
          <select value={walletId} onChange={(e) => setWalletId(e.target.value)} style={inputStyle}>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {t(w.label)} — {fmt.money(w.balance, w.currency)}
              </option>
            ))}
            <option value="">{t('بدون محفظة (لا يغيّر الرصيد)')}</option>
          </select>
          {lowBalance && (
            <div className="text-xs" style={{ color: 'var(--accent-gold)', marginTop: '6px' }}>
              {t('الرصيد غير كافٍ — سيصبح رصيد المحفظة سالباً')}
            </div>
          )}
        </div>

        <div>
          <label style={labelStyle}>{t('ملاحظة (اختياري)')}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} style={inputStyle} />
        </div>

        {error && <p style={{ color: 'var(--accent-red)', fontSize: '13px' }}>{error}</p>}

        <button type="submit" disabled={isPending} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: 'none', cursor: isPending ? 'not-allowed' : 'pointer', backgroundColor: accent, color: '#fff', fontWeight: 600, opacity: isPending ? 0.7 : 1 }}>
          {isPending ? t('جارٍ الحفظ...') : t('حفظ')}
        </button>
      </form>
    </ModalShell>
  )
}
