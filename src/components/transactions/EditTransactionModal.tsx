'use client'

import { useEffect, useMemo, useState } from 'react'
import { updateTransaction } from '@/app/(dashboard)/transactions/actions'
import { NumericInput } from '@/components/ui/NumericInput'
import { showUndoToast } from '@/lib/useUndoToast'
import { useT } from '@/lib/i18n'
import type { Transaction, Category, Wallet, TxType, Currency } from '@/types/transaction'
import { Pencil, Info, Save } from 'lucide-react'
import { IconLabel } from '@/components/ui/IconLabel'
import { CategoryIcon } from '@/components/ui/CategoryIcon'

interface Props {
  transaction: Transaction
  wallets: Wallet[]
  categories: Category[]
  onClose: () => void
  onSuccess: () => void
}

const TYPE_LABELS: Record<TxType, string> = { expense: 'صرف', income: 'دخل', transfer: 'تحويل' }
const TYPE_COLORS: Record<TxType, string> = { expense: 'var(--accent-red)', income: 'var(--accent-green)', transfer: 'var(--accent-blue)' }

export function EditTransactionModal({ transaction: tx, wallets, categories, onClose, onSuccess }: Props) {
  const t = useT()
  const [type, setType]             = useState<TxType>(tx.type)
  const [amount, setAmount]         = useState(String(tx.amount))
  const [currency, setCurrency]     = useState<Currency>(tx.currency)
  // income lands IN to_wallet; expense / transfer leave from_wallet
  const [walletId, setWalletId]     = useState((tx.type === 'income' ? tx.to_wallet_id : tx.from_wallet_id) ?? wallets[0]?.id ?? '')
  const [toWalletId, setToWalletId] = useState(tx.type === 'transfer' ? (tx.to_wallet_id ?? '') : '')
  const [categoryId, setCategoryId] = useState(tx.category_id ?? '')
  const [note, setNote]             = useState(tx.note ?? '')
  const [date, setDate]             = useState(tx.date)
  const [loading, setLoading]       = useState(false)
  const [error, setError]           = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !loading) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [loading, onClose])

  const filteredCats = useMemo(() => categories.filter((c) => c.type === type || c.type === 'both'), [categories, type])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const value = Number(amount)
    if (!amount || !(value > 0)) { setError(t('أدخل مبلغاً صحيحاً')); return }
    if (!date) { setError(t('تاريخ غير صالح')); return }
    if (type === 'transfer' && !toWalletId) { setError(t('اختر محفظة الوجهة')); return }
    setLoading(true)
    setError('')
    try {
      const result = await updateTransaction(tx.id, {
        type,
        amount:       value,
        currency,
        wallet_id:    walletId,
        to_wallet_id: type === 'transfer' ? toWalletId : null,
        category_id:  type === 'transfer' ? null : (categoryId || null),
        note,
        date,
      })
      if (result.ok) {
        showUndoToast(t('تم تعديل الحركة بنجاح'))
        onSuccess()
        onClose()
        return
      }
      setError(`${t('فشل تعديل الحركة')}: ${t(result.message)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
    setLoading(false)
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 14px', borderRadius: '10px',
    border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)', fontSize: '15px', boxSizing: 'border-box',
  }
  const labelStyle: React.CSSProperties = { display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '6px' }
  const field: React.CSSProperties = { marginBottom: '14px' }

  return (
    <div
      className="modal-overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: '16px' }}
      onClick={(e) => e.target === e.currentTarget && !loading && onClose()}
    >
      <form
        onSubmit={handleSave}
        className="card modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={t('تعديل الحركة')}
        style={{ width: '100%', maxWidth: '460px', maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' }}
      >
        <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '20px', color: 'var(--text-primary)' }}><IconLabel icon={Pencil} size={20}>{t('تعديل الحركة')}</IconLabel></h2>

        {/* Type */}
        <div style={{ display: 'flex', gap: '8px', ...field }} role="group" aria-label={t('النوع')}>
          {(['expense', 'income', 'transfer'] as TxType[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setType(k)}
              aria-pressed={type === k}
              style={{
                flex: 1, padding: '8px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px',
                fontWeight: type === k ? 700 : 400,
                backgroundColor: type === k ? TYPE_COLORS[k] : 'var(--bg-primary)',
                color: type === k ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {t(TYPE_LABELS[k])}
            </button>
          ))}
        </div>

        {/* Amount + currency */}
        <div style={{ display: 'flex', gap: '12px', ...field }}>
          <div style={{ flex: 1 }}>
            <label htmlFor="edit-tx-amount" style={labelStyle}>{t('المبلغ')}</label>
            <NumericInput id="edit-tx-amount" value={amount} onChange={setAmount} placeholder="0" style={inputStyle} required />
          </div>
          <div style={{ width: '90px' }}>
            <label htmlFor="edit-tx-currency" style={labelStyle}>{t('العملة')}</label>
            <select id="edit-tx-currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} style={inputStyle}>
              <option value="IQD">IQD</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        {/* Wallet */}
        <div style={field}>
          <label htmlFor="edit-tx-wallet" style={labelStyle}>{type === 'transfer' ? t('من محفظة') : t('المحفظة')}</label>
          <select id="edit-tx-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} style={inputStyle} required>
            {wallets.map((w) => <option key={w.id} value={w.id}>{t(w.label)}</option>)}
          </select>
        </div>

        {type === 'transfer' && (
          <div style={field}>
            <label htmlFor="edit-tx-to-wallet" style={labelStyle}>{t('إلى محفظة')}</label>
            <select id="edit-tx-to-wallet" value={toWalletId} onChange={(e) => setToWalletId(e.target.value)} style={inputStyle} required>
              <option value="">{t('— اختر —')}</option>
              {wallets.filter((w) => w.id !== walletId).map((w) => <option key={w.id} value={w.id}>{t(w.label)}</option>)}
            </select>
          </div>
        )}

        {/* Category (not for transfers — same rule as the Add modal) */}
        {type !== 'transfer' && (
          <div style={field}>
            <label htmlFor="edit-tx-category" style={labelStyle}>{t('الفئة')}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
            <CategoryIcon icon={categories.find((c) => c.id === categoryId)?.icon ?? 'tag'} size={18} />
            <select id="edit-tx-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} style={inputStyle}>
              <option value="">{t('بدون فئة')}</option>
              {filteredCats.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
            </select>
            </div>
          </div>
        )}

        <div style={field}>
          <label htmlFor="edit-tx-note" style={labelStyle}>{t('الملاحظة')}</label>
          <input id="edit-tx-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('اختياري')} style={inputStyle} />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label htmlFor="edit-tx-date" style={labelStyle}>{t('التاريخ')}</label>
          <input id="edit-tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} required />
        </div>

        {tx.balance_applied && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '16px', backgroundColor: 'var(--bg-primary)', padding: '10px 14px', borderRadius: '8px' }}>
            <IconLabel icon={Info} size={16}>{t('تغيير المبلغ أو المحفظة أو النوع يُعدّل رصيد المحافظ تلقائياً.')}</IconLabel>
          </p>
        )}

        {error && <p role="alert" style={{ color: 'var(--accent-red)', marginBottom: '12px', fontSize: '14px' }}>{error}</p>}

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="submit"
            disabled={loading}
            style={{
              flex: 1, padding: '12px', borderRadius: '10px', border: 'none',
              backgroundColor: 'var(--accent-blue)', color: '#fff', opacity: loading ? 0.7 : 1,
              fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontSize: '15px',
            }}
          >
            {loading ? t('جارٍ الحفظ...') : <IconLabel icon={Save} size={16}>{t('حفظ التعديلات')}</IconLabel>}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              flex: 1, padding: '12px', borderRadius: '10px',
              border: '1px solid var(--border-color)', backgroundColor: 'transparent',
              color: 'var(--text-secondary)', cursor: loading ? 'not-allowed' : 'pointer', fontSize: '15px',
            }}
          >
            {t('إلغاء')}
          </button>
        </div>
      </form>
    </div>
  )
}
