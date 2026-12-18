'use client'

import { useState, useEffect } from 'react'
import { getAnalyticsData, type AnalyticsData } from './actions'
import { ANALYTICS_PERIODS, type AnalyticsPeriod } from '@/lib/analyticsPeriod'
import { useFormatters } from '@/lib/useFormatters'
import { TrendingUp, TrendingDown, BarChart3, CircleX } from 'lucide-react'
import { useT } from '@/lib/i18n'

import { useAppStore } from '@/store/useAppStore'
import { IconLabel } from '@/components/ui/IconLabel'

// key is YYYY-MM; format in the active UI language (server label is always Arabic)
function monthLabel(key: string, lang: 'ar' | 'en'): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(lang === 'en' ? 'en-US' : 'ar-IQ', { month: 'short', year: '2-digit' })
}

export default function AnalyticsPage() {
  const fmt = useFormatters()
  const t = useT()
  const lang = useAppStore((s) => s.lang)
  const [period,    setPeriod]    = useState<AnalyticsPeriod>('default')
  const [data,      setData]      = useState<AnalyticsData | null>(null)   // null = loading or failed
  const [error,     setError]     = useState('')

  useEffect(() => {
    let cancelled = false   // ignore a response that arrives after the period changed
    getAnalyticsData(period).then((result) => {
      if (cancelled) return
      if (result.ok) setData(result.data)
      else setError(result.message)
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)) })
    return () => { cancelled = true }
  }, [period])

  function changePeriod(next: AnalyticsPeriod) {
    if (next === period) return
    setPeriod(next)
    setData(null)
    setError('')
  }

  const periodLabel = t(ANALYTICS_PERIODS.find((p) => p.value === period)!.label)
  const monthly = data?.monthly ?? []
  const catData = data?.categoryBreakdown ?? []
  const manyMonths = monthly.length > 7   // scroll sideways instead of squeezing the bars
  const maxBar = Math.max(...monthly.flatMap((m) => [m.income, m.expense]), 1)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}><IconLabel icon={BarChart3} size={22}>{t('التحليلات')}</IconLabel></h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{periodLabel}</p>
        {error && <p className="text-sm mt-2" style={{ color: 'var(--accent-red)' }}><IconLabel icon={CircleX}>{t(error)}</IconLabel></p>}
      </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '13px' }}>
          {t('الفترة')}
          <select
            value={period}
            onChange={(e) => changePeriod(e.target.value as AnalyticsPeriod)}
            style={{
              padding: '8px 12px', borderRadius: '8px',
              border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-primary)',
              color: 'var(--text-primary)', fontSize: '13px',
            }}
          >
            {ANALYTICS_PERIODS.map((p) => <option key={p.value} value={p.value}>{t(p.label)}</option>)}
          </select>
        </label>
      </div>

      {!data && !error && (
        <div className="flex items-center justify-center h-64" role="status" style={{ color: 'var(--text-secondary)' }}>
          {t('جارٍ التحميل...')}
        </div>
      )}

      {data && (<>
      {data.truncated && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {t('الفترة طويلة: الأرقام محسوبة من آخر 20,000 حركة فقط')}
        </p>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4">
        <div className="card">
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp className="w-5 h-5" style={{ color: 'var(--accent-green)' }} />
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{t('إجمالي الدخل')}</span>
          </div>
          <div className="text-xl font-bold" data-sensitive style={{ color: 'var(--accent-green)' }}>
            {fmt.iqd(data.totalIncome)}
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-2 mb-1">
            <TrendingDown className="w-5 h-5" style={{ color: 'var(--accent-red)' }} />
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{t('إجمالي المصاريف')}</span>
          </div>
          <div className="text-xl font-bold" data-sensitive style={{ color: 'var(--accent-red)' }}>
            {fmt.iqd(data.totalExpense)}
          </div>
        </div>
      </div>

      {/* Monthly Bar Chart */}
      {monthly.length > 0 && (
        <div className="card">
          <h2 className="font-bold mb-4" style={{ color: 'var(--text-primary)' }}>{t('الدخل مقابل المصاريف شهرياً')}</h2>
          <div className="flex items-end gap-4" style={{ height: manyMonths ? '200px' : '180px', overflowX: 'auto' }}>
            {monthly.map((m, i) => (
              <div key={i} className="flex flex-col items-center gap-1" style={{ minWidth: '56px', height: '100%', justifyContent: 'flex-end', flexShrink: manyMonths ? 0 : undefined }}>
                <div className="flex items-end gap-1" style={{ height: '150px', width: '100%', justifyContent: 'center' }}>
                  <div
                    title={`${t('دخل')}: ${fmt.iqd(m.income)}`}
                    style={{ width: '20px', borderRadius: '4px 4px 0 0', backgroundColor: 'var(--accent-green)', height: `${(m.income / maxBar) * 140}px`, minHeight: '2px', opacity: 0.85 }}
                  />
                  <div
                    title={`${t('صرف')}: ${fmt.iqd(m.expense)}`}
                    style={{ width: '20px', borderRadius: '4px 4px 0 0', backgroundColor: 'var(--accent-red)', height: `${(m.expense / maxBar) * 140}px`, minHeight: '2px', opacity: 0.85 }}
                  />
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', textAlign: 'center', whiteSpace: manyMonths ? 'nowrap' : undefined }}>{monthLabel(m.key, lang)}</div>
              </div>
            ))}
          </div>
          <div className="flex gap-4 mt-3">
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '2px', backgroundColor: 'var(--accent-green)' }} /> {t('دخل')}
            </div>
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '2px', backgroundColor: 'var(--accent-red)' }} /> {t('مصاريف')}
            </div>
          </div>
        </div>
      )}

      {/* Category Breakdown */}
      {catData.length > 0 && (
        <div className="card">
          <h2 className="font-bold mb-4" style={{ color: 'var(--text-primary)' }}>
            {period === 'default' ? t('المصاريف حسب الفئة (هذا الشهر)') : `${t('المصاريف حسب الفئة')} (${periodLabel})`}
          </h2>
          <div className="space-y-3">
            {catData.map((cat, i) => {
              const maxCat = catData[0]?.total ?? 1
              const pct = (cat.total / maxCat) * 100
              const colors = ['var(--accent-blue)', 'var(--accent-gold)', 'var(--accent-green)', 'var(--accent-red)', '#8b5cf6', '#f97316', '#06b6d4', '#84cc16']
              return (
                <div key={i}>
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--text-primary)' }}>{t(cat.name)}</span>
                    <span data-sensitive style={{ color: 'var(--text-secondary)' }}>{fmt.iqd(cat.total)}</span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '3px', backgroundColor: 'var(--bg-primary)' }}>
                    <div style={{ height: '100%', width: `${pct}%`, borderRadius: '3px', backgroundColor: colors[i % colors.length] }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {monthly.length === 0 && catData.length === 0 && (
        <div className="card text-center py-16" style={{ color: 'var(--text-secondary)' }}>
          <div className="mb-4 flex justify-center" aria-hidden="true"><BarChart3 size={48} /></div>
          <div className="text-lg font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>{t('لا توجد بيانات بعد')}</div>
          <p className="text-sm">{t('أضف بعض المعاملات لرؤية التحليلات')}</p>
        </div>
      )}
      </>)}
    </div>
  )
}
