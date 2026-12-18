'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { getTransactionsPageData, getMonthExportData } from './actions'
import { TransactionsList } from '@/components/transactions/TransactionsList'
import { AddTransactionModal } from '@/components/transactions/AddTransactionModal'
import type { Wallet, Category, Transaction } from '@/types/transaction'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import { todayISO } from '@/lib/budgetMonth'
import { Plus, FileText, CircleX, RotateCw } from 'lucide-react'
import { IconLabel } from '@/components/ui/IconLabel'

// useSearchParams() needs a Suspense boundary in the App Router
export default function TransactionsPage() {
  return (
    <Suspense fallback={null}>
      <TransactionsPageInner />
    </Suspense>
  )
}

function TransactionsPageInner() {
  const t = useT()
  const searchParams = useSearchParams()
  // ?highlight=<id>&at=<nonce> — set by the global search (Ctrl+K)
  const highlightId  = searchParams.get('highlight')
  const highlightKey = searchParams.get('at') ?? highlightId ?? ''
  const [wallets,      setWallets]      = useState<Wallet[]>([])
  const [categories,   setCategories]   = useState<Category[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [showModal,    setShowModal]    = useState(false)
  const [modalKey,     setModalKey]     = useState(0)
  const [loading,      setLoading]      = useState(true)
  const [loadError,    setLoadError]    = useState('')
  const fmt = useFormatters()
  // PDF export: month picker defaults to the current month (Iraq time)
  const [exportMonth,  setExportMonth]  = useState(() => todayISO().slice(0, 7))
  const [exporting,    setExporting]    = useState(false)
  const [exportError,  setExportError]  = useState('')

  async function handleExport() {
    if (!/^\d{4}-\d{2}$/.test(exportMonth) || exporting) return
    setExporting(true)
    setExportError('')
    try {
      // Fetch the whole month from the server — the list holds only the latest rows
      const result = await getMonthExportData(exportMonth)
      if (!result.ok) { setExportError(t(result.message)); return }
      // Dynamically imported to keep jsPDF out of the page bundle
      const { exportMonthlyPDF } = await import('@/lib/export/exportMonthlyPDF')
      await exportMonthlyPDF({
        transactions: result.data.transactions,
        month:        fmt.month(`${exportMonth}-01`),
        monthKey:     exportMonth,
        usdToIqd:     result.data.usdToIqd,
        lang:         fmt.lang,
        t,
      })
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err))
    } finally {
      setExporting(false)
    }
  }

  const load = useCallback(async () => {
    try {
      const data = await getTransactionsPageData()
      setWallets(data.wallets)
      setCategories(data.categories)
      setTransactions(data.transactions)
      setLoadError('')
    } catch (err) {
      // Surface failures instead of leaving the page silently stale
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Reload when a transaction is added from the topbar modal
  useEffect(() => {
    const onChanged = () => { load() }
    window.addEventListener('finova:data-changed', onChanged)
    return () => window.removeEventListener('finova:data-changed', onChanged)
  }, [load])

  function openModal() {
    setModalKey((k) => k + 1) // fresh modal state on every open
    setShowModal(true)
  }

  function handleClose() {
    setShowModal(false)
    load() // refresh after adding
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" style={{ color: 'var(--text-secondary)' }}>
        {t('جارٍ التحميل...')}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {t('المعاملات')}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('سجل الدخل والصرف والتحويلات')}
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-2">
        <input
          type="month"
          value={exportMonth}
          onChange={(e) => setExportMonth(e.target.value)}
          aria-label={t('شهر التقرير')}
          style={{
            padding: '8px 12px',
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            fontSize: '14px',
          }}
        />
        <button
          onClick={handleExport}
          disabled={exporting || !exportMonth}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            cursor: exporting ? 'wait' : 'pointer',
            opacity: exporting ? 0.7 : 1,
            fontSize: '14px',
            fontWeight: 500,
          }}
        >
          <FileText size={16} aria-hidden="true" /> {exporting ? t('جارٍ التصدير...') : t('تصدير PDF')}
        </button>
        <button
          onClick={openModal}
          style={{
            display:         'flex',
            alignItems:      'center',
            gap:             '8px',
            padding:         '10px 18px',
            borderRadius:    '10px',
            border:          'none',
            cursor:          'pointer',
            backgroundColor: 'var(--accent-blue)',
            color:           '#fff',
            fontWeight:      600,
            fontSize:        '14px',
          }}
        >
          <Plus className="w-4 h-4" />
          {t('إضافة معاملة')}
        </button>
        </div>
      </div>

      {exportError && (
        <div className="card text-sm" role="alert" style={{ color: 'var(--accent-red)' }}><IconLabel icon={CircleX}>{exportError}</IconLabel></div>
      )}

      {loadError && (
        <div className="card text-sm flex items-center justify-between gap-3" style={{ color: 'var(--accent-red)' }}>
          <IconLabel icon={CircleX}>{loadError}</IconLabel>
          <button onClick={() => load()} aria-label={t('إعادة المحاولة')} style={{ background: 'none', border: '1px solid currentColor', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', color: 'inherit' }}>
            <RotateCw size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Transactions List */}
      <TransactionsList transactions={transactions} wallets={wallets} categories={categories} highlightId={highlightId} highlightKey={highlightKey} />

      {/* Modal */}
      {showModal && (
        <AddTransactionModal
          key={modalKey}
          wallets={wallets}
          categories={categories}
          onClose={handleClose}
        />
      )}
    </div>
  )
}
