'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { TransactionRow } from './TransactionRow'
import { DeleteTransactionModal } from './DeleteTransactionModal'
import { EditTransactionModal } from './EditTransactionModal'
import type { Transaction, Category, Wallet } from '@/types/transaction'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import { TransactionFilters, EMPTY_FILTERS, applyFilters, hasActiveFilters, periodRange, type FilterState, type Period } from './TransactionFilters'
import { getTransactionsInRange } from '@/app/(dashboard)/transactions/actions'
import { PERIOD_FETCH_CAP } from '@/lib/constants'
import { CircleX, RotateCw } from 'lucide-react'
import { IconLabel } from '@/components/ui/IconLabel'

interface Props {
  transactions: Transaction[]
  wallets: Wallet[]
  categories: Category[]
  /** transaction to scroll to and highlight (from the global search) */
  highlightId?: string | null
  /** changes on every new highlight request, even for the same id */
  highlightKey?: string
}

export function TransactionsList({ transactions: latest, wallets, categories, highlightId = null, highlightKey = '' }: Props) {
  const t = useT()
  const fmt = useFormatters()
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS)
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null)
  const [editTarget,   setEditTarget]   = useState<Transaction | null>(null)

  // ── Period: 'latest' shows the list loaded by the page; any other period is
  // fetched for its date range (it may reach past the latest rows) ──
  const [period,      setPeriod]      = useState<Period>('latest')
  const [periodRows,  setPeriodRows]  = useState<Transaction[] | null>(null)   // null = not loaded yet
  const [periodError, setPeriodError] = useState('')
  const [reloadKey,   setReloadKey]   = useState(0)
  const periodLoading = period !== 'latest' && periodRows === null && !periodError
  const transactions = useMemo(() => (period === 'latest' ? latest : periodRows ?? []), [period, latest, periodRows])

  function changePeriod(next: Period) {
    if (next === period) return
    setPeriod(next)
    setPeriodRows(null)
    setPeriodError('')
  }

  useEffect(() => {
    if (period === 'latest') return
    let cancelled = false   // ignore a response that arrives after the period changed
    const { from, to } = periodRange(period)
    getTransactionsInRange(from, to)
      .then((result) => {
        if (cancelled) return
        if (result.ok) { setPeriodRows(result.data); setPeriodError('') }
        else setPeriodError(result.message)
      })
      .catch((err) => { if (!cancelled) setPeriodError(err instanceof Error ? err.message : String(err)) })
    return () => { cancelled = true }
  }, [period, reloadKey])

  // Refresh the period's rows after an add, edit, delete or undo
  useEffect(() => {
    const onChanged = () => setReloadKey((k) => k + 1)
    window.addEventListener('finova:data-changed', onChanged)
    return () => window.removeEventListener('finova:data-changed', onChanged)
  }, [])

  function changeFilters(next: FilterState) {
    // Editing the dates by hand goes back to custom filtering of the loaded list
    if (next.dateFrom !== filters.dateFrom || next.dateTo !== filters.dateTo) changePeriod('latest')
    setFilters(next)
  }

  // Recomputed only when the list or the filters change — not on every render
  // (e.g. when a row is highlighted or a modal opens).
  const filtered = useMemo(
    () => (hasActiveFilters(filters) ? applyFilters(transactions, filters) : transactions),
    [transactions, filters],
  )

  // ── Highlight a transaction picked in the global search ──
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const [flashId, setFlashId] = useState<string | null>(null)
  const handledKey = useRef('')

  useEffect(() => {
    if (!highlightId || handledKey.current === highlightKey) return
    if (!transactions.some((tx) => tx.id === highlightId)) {
      // the row is outside the selected period but in the latest list: go back to it
      if (period !== 'latest' && !periodLoading && latest.some((tx) => tx.id === highlightId)) { setPeriod('latest'); setPeriodError('') }
      return   // wait for data
    }
    handledKey.current = highlightKey
    // make sure the row is not hidden by the current filters
    if (!applyFilters(transactions, filters).some((tx) => tx.id === highlightId)) setFilters(EMPTY_FILTERS)
    setFlashId(highlightId)
  }, [highlightId, highlightKey, transactions, filters, period, periodLoading, latest])

  useEffect(() => {
    if (!flashId) return
    rowRefs.current.get(flashId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = setTimeout(() => setFlashId(null), 4000)
    return () => clearTimeout(timer)
  }, [flashId])

  // The transactions page (and the search cache) reload on this event.
  function changed() {
    window.dispatchEvent(new Event('finova:data-changed'))
  }

  return (
    <div className="card">
      <TransactionFilters
        period={period}
        onPeriodChange={changePeriod}
        filters={filters}
        categories={categories}
        onChange={changeFilters}
        onClear={() => setFilters(EMPTY_FILTERS)}
      />

      {periodError && (
        <div className="text-sm flex items-center justify-between gap-3" role="alert" style={{ color: 'var(--accent-red)', marginBottom: '8px' }}>
          <IconLabel icon={CircleX}>{t(periodError)}</IconLabel>
          <button
            onClick={() => { setPeriodError(''); setReloadKey((k) => k + 1) }}
            aria-label={t('إعادة المحاولة')}
            style={{ background: 'none', border: '1px solid currentColor', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', color: 'inherit' }}
          >
            <RotateCw size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {period !== 'latest' && transactions.length >= PERIOD_FETCH_CAP && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}>
          {t('تُعرض آخر 5,000 حركة في هذه الفترة')}
        </p>
      )}

      {/* Result count */}
      {(period === 'latest' || periodRows) && <p className="text-xs" style={{ color: 'var(--text-secondary)', marginBottom: '8px' }} aria-live="polite">
        {filtered.length === transactions.length
          ? `${fmt.num(transactions.length)} ${t('حركة')}`
          : `${fmt.num(filtered.length)} ${t('من')} ${fmt.num(transactions.length)} ${t('حركة')}`}
      </p>}

      {/* Rows */}
      {periodLoading ? (
        <div className="text-center py-10" role="status" style={{ color: 'var(--text-secondary)' }}>
          {t('جارٍ التحميل...')}
        </div>
      ) : period !== 'latest' && !periodRows ? null : filtered.length === 0 ? (
        <div className="text-center py-10" style={{ color: 'var(--text-secondary)' }}>
          {transactions.length > 0 ? t('لا توجد نتائج') : t('لا توجد معاملات')}
        </div>
      ) : (
        filtered.map((tx) => (
          <TransactionRow
            key={tx.id}
            ref={(el) => { if (el) rowRefs.current.set(tx.id, el); else rowRefs.current.delete(tx.id) }}
            tx={tx}
            highlighted={tx.id === flashId}
            onEdit={setEditTarget}
            onDelete={setDeleteTarget}
          />
        ))
      )}

      {deleteTarget && (
        <DeleteTransactionModal
          transaction={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={changed}
        />
      )}
      {editTarget && (
        <EditTransactionModal
          transaction={editTarget}
          wallets={wallets}
          categories={categories}
          onClose={() => setEditTarget(null)}
          onSuccess={changed}
        />
      )}
    </div>
  )
}
