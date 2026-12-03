'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { NumericInput } from '@/components/ui/NumericInput'
import { useT } from '@/lib/i18n'
import type { DebtType } from '@/types/debts'
import { addDebt } from './actions'
import { ModalShell, Toggle, inputStyle, labelStyle } from './ModalShell'

export function AddDebtModal({ onClose }: { onClose: () => void }) {
  const t = useT()
  const router = useRouter()
  const [type,     setType]     = useState<DebtType>('lent')
  const [name,     setName]     = useState('')
  const [amount,   setAmount]   = useState('')
  const [currency, setCurrency] = useState<'IQD' | 'USD'>('IQD')
  const [note,     setNote]     = useState('')
  const [error,    setError]    = useState('')
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) { setError(t('أدخل اسم الشخص')); return }
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) { setError(t('أدخل مبلغاً صحيحاً')); return }

    startTransition(async () => {
      try {
        const res = await addDebt({ type, person_name: name, amount: amt, currency, note: note || null })
        if (!res.ok) { setError(t(res.message)); return }
        router.refresh()
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    })
  }

  return (
    <ModalShell title={t('إضافة دين')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Toggle
          value={type}
          onChange={setType}
          options={[
            { value: 'lent',     label: t('أقرضت (أعطيت فلوس)'), color: 'var(--accent-blue)' },
            { value: 'borrowed', label: t('اقترضت (أخذت فلوس)'), color: 'var(--accent-red)' },
          ]}
        />

        <div>
          <label style={labelStyle}>{t('اسم الشخص')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} style={inputStyle} autoFocus required />
        </div>

        <div className="flex gap-3">
          <div style={{ flex: 1 }}>
            <label style={labelStyle}>{t('المبلغ')}</label>
            <NumericInput value={amount} onChange={setAmount} placeholder="0" style={inputStyle} required />
          </div>
          <div style={{ width: '130px' }}>
            <label style={labelStyle}>{t('العملة')}</label>
            <Toggle value={currency} onChange={setCurrency} options={[{ value: 'IQD', label: 'IQD' }, { value: 'USD', label: 'USD' }]} />
          </div>
        </div>

        <div>
          <label style={labelStyle}>{t('ملاحظة (اختياري)')}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} style={inputStyle} />
        </div>

        {error && <p style={{ color: 'var(--accent-red)', fontSize: '13px' }}>{error}</p>}

        <button type="submit" disabled={isPending} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: 'none', cursor: isPending ? 'not-allowed' : 'pointer', backgroundColor: 'var(--accent-blue)', color: '#fff', fontWeight: 600, opacity: isPending ? 0.7 : 1 }}>
          {isPending ? t('جارٍ الحفظ...') : t('حفظ')}
        </button>
      </form>
    </ModalShell>
  )
}
