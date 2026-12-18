'use client'

import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import type { DashboardInsights } from '@/types/dashboard'
import { Flame, PiggyBank, TrendingUp, BarChart3 } from 'lucide-react'

/** Spending-free days + savings rate tiles, shown under the wallet cards. */
export function InsightsRow({ insights }: { insights: DashboardInsights }) {
  const t = useT()
  const fmt = useFormatters()

  const showFreeDays = insights.spendingFreeDays > 0
  const showSavings  = insights.totalIncomeIQD > 0
  if (!showFreeDays && !showSavings) return null

  const tile: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: '10px',
    padding: '12px 18px', flex: 1, minWidth: '220px',
  }
  const rate = insights.savingsRate
  const RateIcon = rate >= 20 ? PiggyBank : rate >= 10 ? TrendingUp : BarChart3

  return (
    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
      {showFreeDays && (
        <div className="card" style={tile}>
          <Flame size={24} color="var(--accent-gold)" aria-hidden="true" />
          <div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
              {fmt.num(insights.spendingFreeDays)} {t('يوم')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{t('بدون مصاريف هذا الشهر')}</div>
          </div>
        </div>
      )}

      {showSavings && (
        <div className="card" style={tile}>
          <RateIcon size={24} color={rate >= 20 ? 'var(--accent-green)' : 'var(--text-secondary)'} aria-hidden="true" />
          <div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: rate >= 20 ? 'var(--accent-green)' : 'var(--text-primary)' }}>
              {fmt.pct(rate, 0)}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{t('نسبة الادخار هذا الشهر')}</div>
          </div>
        </div>
      )}
    </div>
  )
}
