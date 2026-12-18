'use client'

import { useT } from '@/lib/i18n'
import { todayISO, monthStartOf, addMonths } from '@/lib/budgetMonth'
import type { Category, Transaction } from '@/types/transaction'
import { ArrowRight, X } from 'lucide-react'
import { IconLabel } from '@/components/ui/IconLabel'
import { CategoryIcon } from '@/components/ui/CategoryIcon'

export interface FilterState {
  dateFrom: string               // YYYY-MM-DD or ''
  dateTo: string                 // YYYY-MM-DD or ''
  type: 'all' | 'income' | 'expense' | 'transfer'
  categoryId: string             // '' = all
}

export const EMPTY_FILTERS: FilterState = { dateFrom: '', dateTo: '', type: 'all', categoryId: '' }

export function hasActiveFilters(f: FilterState): boolean {
  return !!(f.dateFrom || f.dateTo || f.type !== 'all' || f.categoryId)
}

/** Dates are compared as YYYY-MM-DD strings (the transaction's own date, inclusive). */
export function applyFilters(transactions: Transaction[], f: FilterState): Transaction[] {
  return transactions.filter((tx) => {
    if (f.type !== 'all' && tx.type !== f.type) return false
    if (f.categoryId && tx.category_id !== f.categoryId) return false
    if (f.dateFrom && tx.date < f.dateFrom) return false
    if (f.dateTo && tx.date > f.dateTo) return false
    return true
  })
}

/** 'latest' = the already-loaded list; a number = from the 1st of the month that many months ago, to today. */
export type Period = 'latest' | 0 | 1 | 2 | 3 | 4 | 6

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'latest', label: 'آخر 500 حركة' },
  { value: 0,        label: 'هذا الشهر' },
  { value: 1,        label: 'قبل شهر' },
  { value: 2,        label: 'قبل شهرين' },
  { value: 3,        label: 'قبل 3 أشهر' },
  { value: 4,        label: 'قبل 4 أشهر' },
  { value: 6,        label: 'قبل 6 أشهر' },
]

/** Inclusive, cumulative date range in Baghdad time: (2) on 2026-12-17 → 2026-10-01..2026-12-17 */
export function periodRange(monthsBack: Exclude<Period, 'latest'>): { from: string; to: string } {
  const to = todayISO()
  return { from: addMonths(monthStartOf(to), -monthsBack), to }
}

interface Props {
  period: Period
  onPeriodChange: (period: Period) => void
  filters: FilterState
  categories: Category[]
  onChange: (filters: FilterState) => void
  onClear: () => void
}

export function TransactionFilters({ period, onPeriodChange, filters, categories, onChange, onClear }: Props) {
  const t = useT()

  const inputStyle: React.CSSProperties = {
    padding: '8px 12px', borderRadius: '8px',
    border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)', fontSize: '13px',
  }

  return (
    <div
      role="group"
      aria-label={t('تصفية الحركات')}
      style={{
        display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center',
        padding: '14px', backgroundColor: 'var(--bg-primary)',
        borderRadius: '12px', marginBottom: '12px',
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '13px' }}>
        {t('الفترة')}
        <select
          value={period}
          onChange={(e) => onPeriodChange(e.target.value === 'latest' ? 'latest' : Number(e.target.value) as Period)}
          style={inputStyle}
        >
          {PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
        </select>
      </label>

      <input
        type="date"
        value={filters.dateFrom}
        max={filters.dateTo || undefined}
        onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
        title={t('من تاريخ')}
        aria-label={t('من تاريخ')}
        style={inputStyle}
      />
      <ArrowRight size={13} aria-hidden="true" style={{ color: 'var(--text-secondary)' }} />
      <input
        type="date"
        value={filters.dateTo}
        min={filters.dateFrom || undefined}
        onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
        title={t('إلى تاريخ')}
        aria-label={t('إلى تاريخ')}
        style={inputStyle}
      />

      <select
        value={filters.type}
        onChange={(e) => onChange({ ...filters, type: e.target.value as FilterState['type'] })}
        aria-label={t('النوع')}
        style={inputStyle}
      >
        <option value="all">{t('كل الأنواع')}</option>
        <option value="income">{t('دخل')}</option>
        <option value="expense">{t('صرف')}</option>
        <option value="transfer">{t('تحويل')}</option>
      </select>

      {categories.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
        <CategoryIcon icon={categories.find((c) => c.id === filters.categoryId)?.icon ?? 'tag'} />
        <select
          value={filters.categoryId}
          onChange={(e) => onChange({ ...filters, categoryId: e.target.value })}
          aria-label={t('الفئة')}
          style={inputStyle}
        >
          <option value="">{t('كل الفئات')}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
        </select>
        </div>
      )}

      {hasActiveFilters(filters) && (
        <button
          type="button"
          onClick={onClear}
          style={{
            padding: '8px 14px', borderRadius: '8px',
            border: '1px solid var(--border-color)', backgroundColor: 'transparent',
            color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '13px',
          }}
        >
          <IconLabel icon={X} size={14}>{t('مسح الفلاتر')}</IconLabel>
        </button>
      )}
    </div>
  )
}
